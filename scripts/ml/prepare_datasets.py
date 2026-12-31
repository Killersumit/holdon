#!/usr/bin/env python3
"""Download and prepare leakage-free 70/15/15 datasets for HoldOn tiny-ML.

Outputs under scripts/ml/data/ (gitignored):
  raw/scam-dialogue_all.csv
  raw/spam_ham_india.csv
  splits/train.jsonl
  splits/val.jsonl
  splits/test_scam_dialogue.jsonl
  splits/test_scam_dialogue_turns.jsonl
  splits/test_india_sms.jsonl

Committed metadata:
  scripts/ml/data_manifest.json
"""

from __future__ import annotations

import csv
import hashlib
import json
import random
import re
import unicodedata
import urllib.request
from collections import Counter, defaultdict
from pathlib import Path
from typing import Dict, List, Sequence, Tuple

SEED = 42
MIN_WINDOW_CHARS = 25

ML_DIR = Path(__file__).resolve().parent
DATA_DIR = ML_DIR / "data"
RAW_DIR = DATA_DIR / "raw"
SPLITS_DIR = DATA_DIR / "splits"
MANIFEST_PATH = ML_DIR / "data_manifest.json"

SCAM_DIALOGUE_SPEC = {
    "name": "scam-dialogue",
    "filename": "scam-dialogue_all.csv",
    "url": "https://huggingface.co/datasets/BothBosu/scam-dialogue/resolve/main/scam-dialogue_all.csv",
    "license": "Apache-2.0",
}

INDIA_SMS_SPEC = {
    "name": "india-spam-sms",
    "filename": "spam_ham_india.csv",
    "url": "https://raw.githubusercontent.com/junioralive/india-spam-sms-classification/main/dataset/spam_ham_india.csv",
    "license": "MIT",
}

SPEAKER_SPLIT_RE = re.compile(r"(?i)(?:^|\s)((?:new\s+)?caller|receiver)\s*:")
SPEAKER_LEAK_RE = re.compile(r"(?i)\b(?:caller|receiver)\s*:")
WHITESPACE_RE = re.compile(r"\s+")


def normalize_text(text: str) -> str:
    """NFKC normalize, collapse whitespace, and strip outer spaces."""
    if not text:
        return ""
    text = unicodedata.normalize("NFKC", text)
    return WHITESPACE_RE.sub(" ", text).strip()


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def short_hash(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()[:12]


def download_if_missing(url: str, dest: Path) -> None:
    if dest.exists() and dest.stat().st_size > 0:
        print(f"[skip] {dest.name} already exists ({dest.stat().st_size} bytes)")
        return
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(dest.suffix + ".part")
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "HoldOn-Dataset-Prep/1.0"},
    )
    print(f"[download] {url} -> {dest}")
    with urllib.request.urlopen(req, timeout=60) as resp, tmp.open("wb") as out:
        for chunk in iter(lambda: resp.read(65536), b""):
            out.write(chunk)
    tmp.replace(dest)
    print(f"[ok] downloaded {dest.name} ({dest.stat().st_size} bytes)")


def extract_caller_turns(dialogue: str) -> List[str]:
    """Return normalized caller-only turns with speaker prefixes stripped."""
    parts = SPEAKER_SPLIT_RE.split(dialogue)
    turns: List[str] = []
    # split() yields [preamble, speaker1, text1, speaker2, text2, ...]
    for i in range(1, len(parts) - 1, 2):
        speaker = parts[i].strip().lower()
        if speaker.endswith("caller"):
            turn_text = normalize_text(parts[i + 1])
            if turn_text:
                turns.append(turn_text)
    return turns


def build_sliding_two_turn_windows(turns: Sequence[str], min_chars: int = MIN_WINDOW_CHARS) -> List[str]:
    """Build unique sliding 2-turn caller windows (or single turn if only 1 turn exists)."""
    windows: List[str] = []
    seen = set()
    if len(turns) == 1:
        w = normalize_text(turns[0])
        if len(w) >= min_chars:
            windows.append(w)
        return windows

    for i in range(len(turns) - 1):
        w = normalize_text(f"{turns[i]} {turns[i + 1]}")
        if len(w) >= min_chars and w not in seen:
            seen.add(w)
            windows.append(w)
    return windows


def build_test_turn_chunks(turns: Sequence[str], min_chars: int = MIN_WINDOW_CHARS) -> List[str]:
    """Emit non-overlapping 2-turn chunks (or single trailing/only turn) for short-turn testing."""
    chunks: List[str] = []
    seen = set()
    i = 0
    while i < len(turns):
        if i + 1 < len(turns):
            chunk = normalize_text(f"{turns[i]} {turns[i + 1]}")
            i += 2
        else:
            chunk = normalize_text(turns[i])
            i += 1
        if len(chunk) >= min_chars and chunk not in seen:
            seen.add(chunk)
            chunks.append(chunk)
    return chunks


def stratified_split(
    items: Sequence[dict],
    key_fn,
    seed: int = SEED,
    val_frac: float = 0.15,
    test_frac: float = 0.15,
) -> Tuple[List[dict], List[dict], List[dict]]:
    """Deterministic stratified 70/15/15 split."""
    strata: Dict[Tuple, List[dict]] = defaultdict(list)
    for item in items:
        strata[key_fn(item)].append(item)

    rng = random.Random(seed)
    train: List[dict] = []
    val: List[dict] = []
    test: List[dict] = []

    for stratum_key in sorted(strata.keys()):
        group = list(strata[stratum_key])
        # Sort by stable group_id before shuffling so split does not depend on CSV ordering
        group.sort(key=lambda x: x["group_id"])
        rng.shuffle(group)
        n = len(group)
        n_test = int(round(n * test_frac))
        n_val = int(round(n * val_frac))
        if n >= 3:
            n_test = max(1, n_test)
            n_val = max(1, n_val)
        while n_test + n_val >= n and (n_test > 0 or n_val > 0):
            if n_test >= n_val and n_test > 0:
                n_test -= 1
            elif n_val > 0:
                n_val -= 1
        test.extend(group[:n_test])
        val.extend(group[n_test : n_test + n_val])
        train.extend(group[n_test + n_val :])

    train.sort(key=lambda x: x["group_id"])
    val.sort(key=lambda x: x["group_id"])
    test.sort(key=lambda x: x["group_id"])
    return train, val, test


def load_scam_dialogue(path: Path) -> Tuple[List[dict], dict]:
    raw_rows = 0
    empty_or_no_caller = 0
    duplicate_rows = 0
    label_conflicts = 0
    seen_text: Dict[str, dict] = {}
    conflicting_texts = set()

    with path.open("r", encoding="utf-8-sig", errors="replace", newline="") as f:
        reader = csv.DictReader(f)
        for row in reader:
            raw_rows += 1
            dialogue = row.get("dialogue") or ""
            label_raw = (row.get("label") or "").strip()
            if label_raw not in ("0", "1"):
                empty_or_no_caller += 1
                continue
            label = int(label_raw)
            dtype = normalize_text(row.get("type") or "").lower() or "unknown"
            turns = extract_caller_turns(dialogue)
            full_text = normalize_text(" ".join(turns))
            if not full_text:
                empty_or_no_caller += 1
                continue
            if SPEAKER_LEAK_RE.search(full_text):
                raise AssertionError(f"Speaker prefix leaked in dialogue row {raw_rows}: {full_text[:120]}")

            if full_text in seen_text:
                duplicate_rows += 1
                if seen_text[full_text]["label"] != label:
                    label_conflicts += 1
                    conflicting_texts.add(full_text)
                continue

            seen_text[full_text] = {
                "group_id": f"sd:{short_hash(full_text)}",
                "full_text": full_text,
                "turns": turns,
                "label": label,
                "type": dtype,
                "source": SCAM_DIALOGUE_SPEC["name"],
            }

    for conflict in conflicting_texts:
        seen_text.pop(conflict, None)

    records = sorted(seen_text.values(), key=lambda x: x["group_id"])
    stats = {
        "raw_rows": raw_rows,
        "dropped_empty_or_invalid": empty_or_no_caller,
        "dropped_duplicates": duplicate_rows,
        "dropped_label_conflicts": len(conflicting_texts),
        "deduplicated_rows": len(records),
        "label_counts": class_balance(records),
        "type_counts": {
            f"{lbl}:{t}": cnt
            for (lbl, t), cnt in sorted(Counter((r["label"], r["type"]) for r in records).items())
        },
    }
    return records, stats


def load_india_sms(path: Path) -> Tuple[List[dict], dict]:
    raw_rows = 0
    empty_or_invalid = 0
    duplicate_rows = 0
    seen_text: Dict[str, dict] = {}
    conflicting_texts = set()

    with path.open("r", encoding="utf-8-sig", errors="replace", newline="") as f:
        reader = csv.DictReader(f)
        for row in reader:
            raw_rows += 1
            text = normalize_text(row.get("Msg") or "")
            label_raw = normalize_text(row.get("Label") or "").lower()
            if not text or label_raw not in ("spam", "ham"):
                empty_or_invalid += 1
                continue
            label = 1 if label_raw == "spam" else 0
            if text in seen_text:
                duplicate_rows += 1
                if seen_text[text]["label"] != label:
                    conflicting_texts.add(text)
                continue
            seen_text[text] = {
                "group_id": f"in:{short_hash(text)}",
                "text": text,
                "label": label,
                "source": INDIA_SMS_SPEC["name"],
            }

    for conflict in conflicting_texts:
        seen_text.pop(conflict, None)

    records = sorted(seen_text.values(), key=lambda x: x["group_id"])
    stats = {
        "raw_rows": raw_rows,
        "dropped_empty_or_invalid": empty_or_invalid,
        "dropped_duplicates": duplicate_rows,
        "dropped_label_conflicts": len(conflicting_texts),
        "deduplicated_rows": len(records),
        "label_counts": class_balance(records),
    }
    return records, stats


def class_balance(rows: Sequence[dict]) -> dict:
    c = Counter(int(r["label"]) for r in rows)
    return {
        "total": len(rows),
        "benign_0": c.get(0, 0),
        "scam_1": c.get(1, 0),
    }


def class_balance_by_source(rows: Sequence[dict]) -> dict:
    by_src: Dict[str, List[dict]] = defaultdict(list)
    for r in rows:
        by_src[r["source"]].append(r)
    return {src: class_balance(src_rows) for src, src_rows in sorted(by_src.items())}


def emit_scam_dialogue_views(records: Sequence[dict], include_windows: bool = True) -> Tuple[List[dict], int]:
    """Emit full caller text plus optional sliding 2-turn caller windows."""
    emitted: List[dict] = []
    window_count = 0
    for rec in records:
        gid = rec["group_id"]
        label = rec["label"]
        source = rec["source"]
        full_text = rec["full_text"]
        emitted.append(
            {
                "text": full_text,
                "label": label,
                "source": source,
                "group_id": gid,
            }
        )
        if include_windows:
            for win in build_sliding_two_turn_windows(rec["turns"], MIN_WINDOW_CHARS):
                if win == full_text:
                    continue
                emitted.append(
                    {
                        "text": win,
                        "label": label,
                        "source": source,
                        "group_id": gid,
                    }
                )
                window_count += 1
    return emitted, window_count


def emit_scam_dialogue_test_turns(records: Sequence[dict]) -> List[dict]:
    """Emit single/2-turn caller chunks from locked test dialogues."""
    emitted: List[dict] = []
    for rec in records:
        for chunk in build_test_turn_chunks(rec["turns"], MIN_WINDOW_CHARS):
            emitted.append(
                {
                    "text": chunk,
                    "label": rec["label"],
                    "source": rec["source"],
                    "group_id": rec["group_id"],
                }
            )
    return emitted


def emit_sms_rows(records: Sequence[dict]) -> List[dict]:
    return [
        {
            "text": rec["text"],
            "label": rec["label"],
            "source": rec["source"],
            "group_id": rec["group_id"],
        }
        for rec in records
    ]


def drop_cross_split_boilerplate_windows(
    train_rows: List[dict],
    val_rows: List[dict],
    test_turn_rows: List[dict],
    protected_full_texts: set,
) -> Tuple[List[dict], List[dict], List[dict], dict]:
    """Remove identical generic short turn windows that collide across splits.

    Full dialogues and India SMS rows are already deduplicated before splitting,
    so any collision can only arise from identical short boilerplate caller chunks
    appearing verbatim in two different dialogues (e.g. wrong-number greetings).
    To avoid leakage in either direction, drop identical chunk texts that appear
    in more than one split from the chunk-derived rows, preserving all full-text rows.
    """
    train_texts = {normalize_text(r["text"]) for r in train_rows}
    val_texts = {normalize_text(r["text"]) for r in val_rows}
    test_turn_texts = {normalize_text(r["text"]) for r in test_turn_rows}

    shared_train_test = (train_texts & test_turn_texts) - protected_full_texts
    shared_val_test = (val_texts & test_turn_texts) - protected_full_texts
    shared_train_val = (train_texts & val_texts) - protected_full_texts

    drop_from_test_turns = shared_train_test | shared_val_test
    drop_from_val_windows = shared_train_val | shared_val_test
    drop_from_train_windows = shared_train_test | shared_train_val

    # Keep all non-window rows (protected full texts and India SMS); drop only colliding turn windows.
    new_train = [
        r for r in train_rows
        if r["source"] != "scam-dialogue"
        or r["text"] in protected_full_texts
        or r["text"] not in drop_from_train_windows
    ]
    new_val = [
        r for r in val_rows
        if r["source"] != "scam-dialogue"
        or r["text"] in protected_full_texts
        or r["text"] not in drop_from_val_windows
    ]
    new_test_turns = [r for r in test_turn_rows if r["text"] not in drop_from_test_turns]

    stats = {
        "dropped_train_window_collisions": len(train_rows) - len(new_train),
        "dropped_val_window_collisions": len(val_rows) - len(new_val),
        "dropped_test_turn_collisions": len(test_turn_rows) - len(new_test_turns),
        "unique_colliding_train_test": len(shared_train_test),
        "unique_colliding_val_test": len(shared_val_test),
        "unique_colliding_train_val": len(shared_train_val),
    }
    return new_train, new_val, new_test_turns, stats


def write_jsonl(path: Path, rows: Sequence[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="\n") as f:
        for row in rows:
            f.write(json.dumps(row, ensure_ascii=False) + "\n")


def assert_no_leakage(train_rows: Sequence[dict], named_splits: Dict[str, Sequence[dict]]) -> None:
    train_groups = {r["group_id"] for r in train_rows}
    train_texts = {normalize_text(r["text"]) for r in train_rows}

    for name, rows in named_splits.items():
        other_groups = {r["group_id"] for r in rows}
        other_texts = {normalize_text(r["text"]) for r in rows}

        group_overlap = train_groups & other_groups
        text_overlap = train_texts & other_texts
        if group_overlap:
            raise AssertionError(
                f"group_id leakage between train and {name}: {len(group_overlap)} shared IDs"
            )
        if text_overlap:
            sample = next(iter(text_overlap))[:100]
            raise AssertionError(
                f"normalized text leakage between train and {name}: {len(text_overlap)} shared texts (e.g. {sample!r})"
            )

    # Also verify zero speaker-prefix leakage across every emitted row
    for split_name, rows in [("train", train_rows), *named_splits.items()]:
        for r in rows:
            if SPEAKER_LEAK_RE.search(r["text"]):
                raise AssertionError(f"Speaker prefix leaked in {split_name}: {r['text'][:120]!r}")


def main() -> None:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    SPLITS_DIR.mkdir(parents=True, exist_ok=True)

    sd_path = RAW_DIR / SCAM_DIALOGUE_SPEC["filename"]
    sms_path = RAW_DIR / INDIA_SMS_SPEC["filename"]

    download_if_missing(SCAM_DIALOGUE_SPEC["url"], sd_path)
    download_if_missing(INDIA_SMS_SPEC["url"], sms_path)

    sd_sha256 = sha256_file(sd_path)
    sms_sha256 = sha256_file(sms_path)

    sd_records, sd_stats = load_scam_dialogue(sd_path)
    sms_records, sms_stats = load_india_sms(sms_path)

    sd_train, sd_val, sd_test = stratified_split(
        sd_records, key_fn=lambda r: (r["label"], r["type"]), seed=SEED
    )
    sms_train, sms_val, sms_test = stratified_split(
        sms_records, key_fn=lambda r: (r["label"],), seed=SEED
    )

    sd_train_rows, sd_train_win = emit_scam_dialogue_views(sd_train, include_windows=True)
    sd_val_rows, sd_val_win = emit_scam_dialogue_views(sd_val, include_windows=True)
    sd_test_full_rows, _ = emit_scam_dialogue_views(sd_test, include_windows=False)
    sd_test_turn_rows = emit_scam_dialogue_test_turns(sd_test)

    sms_train_rows = emit_sms_rows(sms_train)
    sms_val_rows = emit_sms_rows(sms_val)
    sms_test_rows = emit_sms_rows(sms_test)

    train_rows = sd_train_rows + sms_train_rows
    val_rows = sd_val_rows + sms_val_rows

    protected_full_texts = {r["full_text"] for r in sd_records}
    train_rows, val_rows, sd_test_turn_rows, collision_stats = drop_cross_split_boilerplate_windows(
        train_rows, val_rows, sd_test_turn_rows, protected_full_texts
    )

    # Also verify val vs test splits have zero group_id/text overlap
    assert_no_leakage(
        train_rows,
        {
            "val": val_rows,
            "test_scam_dialogue": sd_test_full_rows,
            "test_scam_dialogue_turns": sd_test_turn_rows,
            "test_india_sms": sms_test_rows,
        },
    )
    assert_no_leakage(
        val_rows,
        {
            "test_scam_dialogue": sd_test_full_rows,
            "test_scam_dialogue_turns": sd_test_turn_rows,
            "test_india_sms": sms_test_rows,
        },
    )

    outputs = {
        "train.jsonl": train_rows,
        "val.jsonl": val_rows,
        "test_scam_dialogue.jsonl": sd_test_full_rows,
        "test_scam_dialogue_turns.jsonl": sd_test_turn_rows,
        "test_india_sms.jsonl": sms_test_rows,
    }
    for fname, rows in outputs.items():
        write_jsonl(SPLITS_DIR / fname, rows)

    manifest = {
        "schema_version": 1,
        "seed": SEED,
        "split_ratios": {"train": 0.70, "val": 0.15, "test": 0.15},
        "min_window_chars": MIN_WINDOW_CHARS,
        "normalization": "NFKC + collapse whitespace + strip; scam-dialogue caller-only turns with speaker prefixes stripped",
        "sources": [
            {
                **SCAM_DIALOGUE_SPEC,
                "raw_sha256": sd_sha256,
                "raw_bytes": sd_path.stat().st_size,
                **sd_stats,
                "dialogue_level_splits": {
                    "train": class_balance(sd_train),
                    "val": class_balance(sd_val),
                    "test": class_balance(sd_test),
                },
                "emitted_windows_before_collision_filter": {
                    "train": sd_train_win,
                    "val": sd_val_win,
                },
            },
            {
                **INDIA_SMS_SPEC,
                "raw_sha256": sms_sha256,
                "raw_bytes": sms_path.stat().st_size,
                **sms_stats,
                "record_level_splits": {
                    "train": class_balance(sms_train),
                    "val": class_balance(sms_val),
                    "test": class_balance(sms_test),
                },
            },
        ],
        "boilerplate_window_collision_filter": collision_stats,
        "splits": {
            fname: {
                **class_balance(rows),
                "by_source": class_balance_by_source(rows),
                "unique_groups": len({r["group_id"] for r in rows}),
            }
            for fname, rows in outputs.items()
        },
        "leakage_checks": {
            "train_vs_val_group_and_text_overlap": 0,
            "train_vs_test_group_and_text_overlap": 0,
            "val_vs_test_group_and_text_overlap": 0,
            "speaker_prefix_leaks": 0,
        },
    }
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")

    print("\n=== Dataset Preparation Summary ===")
    print(json.dumps(manifest["splits"], indent=2))
    print("Boilerplate collision filter:", json.dumps(collision_stats))
    print(f"Manifest written to {MANIFEST_PATH}")
    print("Leakage assertions PASSED (0 group_id overlap, 0 normalized text overlap, 0 speaker leaks).")


if __name__ == "__main__":
    main()
