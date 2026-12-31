#!/usr/bin/env python3
"""Offline, low-RAM pure-Python + NumPy tiny-ML trainer for HoldOn.

Trains an L2-regularized Logistic Regression classifier over L2-normalized
word (1-2) n-grams (weight 1.0, excluding UNIGRAM_STOPWORDS as standalone
unigrams while keeping them inside bigrams) and word-bounded char (4-5) n-grams
on words of length >= 5 (weight 0.5), strips standalone spoken fillers, weights
scam-dialogue (75%) vs india-spam-sms (25%), prunes to the top K features
(2500 / 3000) under 65 KB raw JSON, quantizes weights to int8 with p99.5
clipping, calibrates dual low-FPR thresholds (<= 2.0% and <= 0.5%) strictly
on val.jsonl, and exports src/engine/modelWeights.json.
"""

from __future__ import annotations

import gzip
import json
import math
import re
import resource
import unicodedata
from array import array
from collections import defaultdict
from pathlib import Path
from typing import Dict, List, Sequence, Set, Tuple

import numpy as np

SEED = 42
MIN_DF = 3
MAX_CANDIDATE_VOCAB = 25000
L2_GRID = [3e-4, 1e-3, 3e-3, 1e-2]
TOP_K_CANDIDATES = [2500, 3000]
MAX_JSON_BYTES = 65 * 1024
CHAR_SCALE = 0.5
CLIP_PERCENTILE = 99.5
SCAM_DIALOGUE_WEIGHT_SHARE = 0.75
INDIA_SMS_WEIGHT_SHARE = 0.25
TARGET_VAL_FPR = 0.020
TARGET_VAL_HIGH_FPR = 0.005

# Shared with src/engine/mlClassifier.ts: excluded as standalone unigrams, kept in bigrams.
UNIGRAM_STOPWORDS: frozenset[str] = frozenset(
    {
        "i", "me", "my", "we", "our", "us", "you", "your", "yours",
        "he", "him", "his", "she", "her", "it", "its", "it's",
        "they", "them", "their",
        "the", "a", "an",
        "is", "am", "are", "was", "were", "be", "been", "being",
        "do", "does", "did", "have", "has", "had",
        "will", "would", "shall", "should", "can", "could", "may", "might", "must",
        "and", "or", "but", "so", "if", "then", "than",
        "that", "this", "these", "those",
        "to", "of", "in", "on", "at", "for", "with", "by", "from", "as",
        "about", "into", "out", "up", "down",
        "just", "also", "very", "well", "really",
        "hi", "hello", "hey", "okay", "ok", "yes", "no", "yeah", "ha",
        "thank", "thanks", "please", "sir", "ma'am", "madam", "mr", "mrs", "ms",
        "says", "said", "say", "got", "get", "getting", "take", "taking",
        "need", "needs", "now", "here", "there",
        "what", "when", "where", "who", "how", "why",
        "all", "any", "some", "more", "one", "two", "only", "still",
        "right", "let", "know", "going", "want",
    }
)

ML_DIR = Path(__file__).resolve().parent
REPO_ROOT = ML_DIR.parents[1]
SPLITS_DIR = ML_DIR / "data" / "splits"
MODEL_OUT = REPO_ROOT / "src" / "engine" / "modelWeights.json"

# Sentinels kept in Private Use Area during normalization so literal '_' cannot collide.
_URL_SENTINEL = "\ue000"
_NUM_SENTINEL = "\ue001"

_URL_RE = re.compile(
    r"(?:https?://|www\.)\S+"
    r"|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\."
    r"(?:com|in|org|net|gov|edu|co|ly|io|me|info|biz|app|xyz|uk|us|ai|link|click|online|site|live|shop)"
    r"(?:/\S*)?"
)
_NUM_RE = re.compile(r"\d{4,}")
_CURLY_APOS_RE = re.compile(r"[\u2018\u2019\u02bc]")
_KEEP_CHARS_RE = re.compile(r"[^a-z\u0900-\u097f' \ue000\ue001]")
_FILLER_RE = re.compile(r"\b(?:uh+|um+|erm+|hmm+|ah+|oh+)\b")
_SPACE_RE = re.compile(r"\s+")


def normalize_for_model(text: str) -> str:
    """Deterministic text normalizer mirrored 1-to-1 in src/engine/mlClassifier.ts."""
    s = unicodedata.normalize("NFKC", text).lower()
    s = _CURLY_APOS_RE.sub("'", s)
    s = _URL_RE.sub(f" {_URL_SENTINEL} ", s)
    s = _NUM_RE.sub(f" {_NUM_SENTINEL} ", s)
    s = _KEEP_CHARS_RE.sub(" ", s)
    s = _FILLER_RE.sub(" ", s)
    s = _SPACE_RE.sub(" ", s).strip()
    if not s:
        return ""
    s = s.replace(_URL_SENTINEL, "__url__").replace(_NUM_SENTINEL, "__num__")
    return s


def extract_features(text: str) -> Set[str]:
    """Extract word 1-2 n-grams and char 4-5 n-grams on words with length >= 5.

    Prefixes:
      - Word 1-2 n-grams: plain token(s), weight 1.0 (e.g. 'otp', 'your otp', '__url__')
      - Char 4-5 n-grams: prefixed with 'c:', bounded with '<' and '>',
        only for non-placeholder tokens of length >= 5, weight CHAR_SCALE (0.5).
    """
    norm = normalize_for_model(text)
    if not norm:
        return set()

    tokens: List[str] = []
    for raw_tok in norm.split(" "):
        tok = raw_tok.strip("'")
        if tok and not _FILLER_RE.fullmatch(tok):
            tokens.append(tok)

    if not tokens:
        return set()

    feats: Set[str] = set()
    n_tok = len(tokens)
    for i, tok in enumerate(tokens):
        if tok not in UNIGRAM_STOPWORDS:
            feats.add(tok)
        if i + 1 < n_tok:
            feats.add(f"{tok} {tokens[i + 1]}")
        if tok == "__url__" or tok == "__num__" or len(tok) < 5:
            continue
        padded = f"<{tok}>"
        plen = len(padded)
        for n in (4, 5):
            if n > plen:
                break
            limit = plen - n + 1
            for j in range(limit):
                feats.add(f"c:{padded[j : j + n]}")
    return feats


def load_jsonl(path: Path) -> List[dict]:
    rows: List[dict] = []
    with path.open("r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line:
                rows.append(json.loads(line))
    return rows


def build_candidate_vocab(rows: Sequence[dict], min_df: int = MIN_DF, max_vocab: int = MAX_CANDIDATE_VOCAB) -> List[str]:
    """Build vocab strictly from train.jsonl, capped by source-weighted chi-square."""
    counts: Dict[str, List[int]] = {}
    cell_totals = [0, 0, 0, 0]

    for row in rows:
        src = row["source"]
        lbl = int(row["label"])
        cell = (0 if src == "scam-dialogue" else 2) + lbl
        cell_totals[cell] += 1
        for feat in extract_features(row["text"]):
            c = counts.get(feat)
            if c is None:
                c = [0, 0, 0, 0]
                counts[feat] = c
            c[cell] += 1

    candidates: List[Tuple[str, List[int], int]] = []
    for feat, c in counts.items():
        df = c[0] + c[1] + c[2] + c[3]
        if df >= min_df:
            candidates.append((feat, c, df))
    del counts

    if len(candidates) <= max_vocab:
        candidates.sort(key=lambda x: (-x[2], x[0]))
        return [feat for feat, _, _ in candidates]

    def weighted_chi2(c: List[int]) -> float:
        score = 0.0
        for neg_i, pos_i, share in (
            (0, 1, SCAM_DIALOGUE_WEIGHT_SHARE),
            (2, 3, INDIA_SMS_WEIGHT_SHARE),
        ):
            n0 = float(cell_totals[neg_i])
            n1 = float(cell_totals[pos_i])
            if n0 == 0 or n1 == 0:
                continue
            r0 = c[neg_i] / n0
            r1 = c[pos_i] / n1
            p = 0.5 * (r0 + r1)
            denom = p * (1.0 - p)
            if denom > 0.0:
                diff = r1 - r0
                score += share * (diff * diff) / denom
        return score

    scored = [(weighted_chi2(c), df, feat) for feat, c, df in candidates]
    scored.sort(key=lambda x: (-x[0], -x[1], x[2]))
    return [feat for _, _, feat in scored[:max_vocab]]


class SparseWeightedDataset:
    """Compact CSR sparse matrix with weighted binary features + L2 row normalization."""

    def __init__(
        self,
        rows: Sequence[dict],
        vocab_to_idx: Dict[str, int],
        char_scale: float = CHAR_SCALE,
    ) -> None:
        self.n = len(rows)
        self.v = len(vocab_to_idx)
        self.char_scale = char_scale
        self.labels = np.array([int(r["label"]) for r in rows], dtype=np.float32)
        self.sources = [r["source"] for r in rows]

        indptr = np.zeros(self.n + 1, dtype=np.int32)
        idx_arr = array("i")
        val_arr = array("f")

        for i, row in enumerate(rows):
            feats = extract_features(row["text"])
            active_pairs = []
            sum_sq = 0.0
            for f in feats:
                idx = vocab_to_idx.get(f)
                if idx is not None:
                    raw_val = char_scale if f.startswith("c:") else 1.0
                    active_pairs.append((idx, raw_val))
                    sum_sq += raw_val * raw_val
            if active_pairs:
                active_pairs.sort(key=lambda p: p[0])
                inv_norm = 1.0 / math.sqrt(sum_sq)
                for idx, raw_val in active_pairs:
                    idx_arr.append(idx)
                    val_arr.append(raw_val * inv_norm)
            indptr[i + 1] = len(idx_arr)

        self.indptr = indptr
        self.indices = np.frombuffer(idx_arr, dtype=np.int32).copy()
        self.values = np.frombuffer(val_arr, dtype=np.float32).copy()
        del idx_arr, val_arr

    def sample_weights_source_weighted(self) -> np.ndarray:
        """Assign 75% total weight to scam-dialogue and 25% to india-spam-sms (class-balanced inside each source)."""
        cell_counts: Dict[Tuple[str, int], int] = defaultdict(int)
        for s, y in zip(self.sources, self.labels):
            cell_counts[(s, int(y))] += 1

        present_sources = {s for s, _ in cell_counts.keys()}
        if "scam-dialogue" in present_sources and "india-spam-sms" in present_sources:
            source_shares = {
                "scam-dialogue": SCAM_DIALOGUE_WEIGHT_SHARE,
                "india-spam-sms": INDIA_SMS_WEIGHT_SHARE,
            }
        else:
            share = 1.0 / max(1, len(present_sources))
            source_shares = {s: share for s in present_sources}

        sw = np.empty(self.n, dtype=np.float32)
        for i, (s, y) in enumerate(zip(self.sources, self.labels)):
            yi = int(y)
            n_src_classes = sum(1 for (src, _lbl) in cell_counts.keys() if src == s)
            cell_share = source_shares[s] / max(1, n_src_classes)
            sw[i] = (self.n * cell_share) / cell_counts[(s, yi)]
        return sw

    def predict_logits(self, w: np.ndarray, bias: float, batch_size: int = 512) -> np.ndarray:
        out = np.full(self.n, bias, dtype=np.float64)
        if len(self.indices) == 0:
            return out
        indptr = self.indptr
        indices = self.indices
        values = self.values
        for start in range(0, self.n, batch_size):
            end = min(start + batch_size, self.n)
            p0 = int(indptr[start])
            p1 = int(indptr[end])
            if p0 == p1:
                continue
            lengths = np.diff(indptr[start : end + 1])
            row_local = np.repeat(np.arange(end - start, dtype=np.int32), lengths)
            flat_idx = indices[p0:p1]
            flat_val = values[p0:p1].astype(np.float64, copy=False)
            out[start:end] += np.bincount(
                row_local,
                weights=w[flat_idx] * flat_val,
                minlength=end - start,
            )
        return out

    def predict_signals(self, w: np.ndarray, bias: float) -> np.ndarray:
        return sigmoid(self.predict_logits(w, bias))


def sigmoid(z: np.ndarray) -> np.ndarray:
    z_clip = np.clip(z, -40.0, 40.0)
    return 1.0 / (1.0 + np.exp(-z_clip))


def train_logistic_regression(
    ds: SparseWeightedDataset,
    l2: float,
    seed: int = SEED,
    epochs: int = 80,
    lr: float = 0.05,
    batch_size: int = 512,
) -> Tuple[np.ndarray, float]:
    """Train L2-regularized Logistic Regression with pure NumPy Adam."""
    rng = np.random.default_rng(seed)
    w = np.zeros(ds.v, dtype=np.float64)
    bias = 0.0
    m_w = np.zeros(ds.v, dtype=np.float64)
    v_w = np.zeros(ds.v, dtype=np.float64)
    m_b = 0.0
    v_b = 0.0
    beta1 = 0.9
    beta2 = 0.999
    eps = 1e-8

    sw = ds.sample_weights_source_weighted().astype(np.float64)
    y = ds.labels.astype(np.float64)
    indptr = ds.indptr
    indices = ds.indices
    values = ds.values.astype(np.float64)

    t = 0
    order = np.arange(ds.n, dtype=np.int32)
    for epoch in range(epochs):
        rng.shuffle(order)
        step_lr = lr * (0.5 * (1.0 + math.cos(math.pi * epoch / max(1, epochs))))
        step_lr = max(step_lr, lr * 0.05)
        for start in range(0, ds.n, batch_size):
            batch = order[start : start + batch_size]
            bsz = len(batch)
            b_sw = sw[batch]
            sw_sum = float(b_sw.sum())
            if sw_sum <= 0.0:
                continue

            starts = indptr[batch]
            ends = indptr[batch + 1]
            lengths = ends - starts
            nnz_b = int(lengths.sum())

            if nnz_b > 0:
                offsets = np.cumsum(lengths) - lengths
                pos = np.arange(nnz_b, dtype=np.int32)
                row_local = np.repeat(np.arange(bsz, dtype=np.int32), lengths)
                flat_pos = starts[row_local] + (pos - offsets[row_local])
                flat_idx = indices[flat_pos]
                flat_val = values[flat_pos]
                z = np.bincount(row_local, weights=w[flat_idx] * flat_val, minlength=bsz) + bias
            else:
                z = np.full(bsz, bias, dtype=np.float64)

            p = sigmoid(z)
            err = (p - y[batch]) * (b_sw / sw_sum)

            if nnz_b > 0:
                grad_w = np.bincount(flat_idx, weights=err[row_local] * flat_val, minlength=ds.v) + l2 * w
            else:
                grad_w = l2 * w
            grad_b = float(err.sum())

            t += 1
            b1_corr = 1.0 - beta1 ** t
            b2_corr = 1.0 - beta2 ** t

            m_w = beta1 * m_w + (1.0 - beta1) * grad_w
            v_w = beta2 * v_w + (1.0 - beta2) * (grad_w * grad_w)
            w -= step_lr * (m_w / b1_corr) / (np.sqrt(v_w / b2_corr) + eps)

            m_b = beta1 * m_b + (1.0 - beta1) * grad_b
            v_b = beta2 * v_b + (1.0 - beta2) * (grad_b * grad_b)
            bias -= step_lr * (m_b / b1_corr) / (math.sqrt(v_b / b2_corr) + eps)

    return w, float(bias)


def roc_auc_score(y_true: np.ndarray, y_score: np.ndarray) -> float:
    """Exact ROC-AUC (Mann-Whitney U with average ranks for ties)."""
    y = y_true.astype(np.int8)
    n_pos = int(y.sum())
    n_neg = len(y) - n_pos
    if n_pos == 0 or n_neg == 0:
        return float("nan")
    order = np.argsort(y_score, kind="mergesort")
    sorted_scores = y_score[order]
    sorted_y = y[order]

    ranks = np.empty(len(y_score), dtype=np.float64)
    i = 0
    n = len(sorted_scores)
    while i < n:
        j = i + 1
        while j < n and sorted_scores[j] == sorted_scores[i]:
            j += 1
        ranks[i:j] = 0.5 * (i + 1 + j)
        i = j
    rank_sum_pos = float(ranks[sorted_y == 1].sum())
    return (rank_sum_pos - n_pos * (n_pos + 1) / 2.0) / (n_pos * n_neg)


def compute_metrics(y_true: np.ndarray, signals: np.ndarray, threshold: float) -> dict:
    y = y_true.astype(np.int8)
    pred = (signals >= threshold).astype(np.int8)
    tp = int(np.sum((pred == 1) & (y == 1)))
    fp = int(np.sum((pred == 1) & (y == 0)))
    tn = int(np.sum((pred == 0) & (y == 0)))
    fn = int(np.sum((pred == 0) & (y == 1)))

    prec = tp / (tp + fp) if (tp + fp) > 0 else 0.0
    rec = tp / (tp + fn) if (tp + fn) > 0 else 0.0
    fpr = fp / (fp + tn) if (fp + tn) > 0 else 0.0
    f1 = (2.0 * prec * rec / (prec + rec)) if (prec + rec) > 0 else 0.0
    auc = roc_auc_score(y, signals)
    return {
        "threshold": float(threshold),
        "precision": prec,
        "recall": rec,
        "fpr": fpr,
        "f1": f1,
        "roc_auc": auc,
        "tp": tp,
        "fp": fp,
        "tn": tn,
        "fn": fn,
    }


def calibrate_low_fpr_threshold(y_true: np.ndarray, signals: np.ndarray, max_fpr: float) -> float:
    """Choose the lowest threshold on val.jsonl achieving FPR <= max_fpr (maximizing recall)."""
    y = y_true.astype(np.int8)
    n_pos = int(np.sum(y == 1))
    n_neg = int(np.sum(y == 0))
    if n_neg == 0 or n_pos == 0:
        return 0.50

    order = np.argsort(signals, kind="mergesort")
    sp = signals[order]
    sy = y[order]

    cum_neg = np.concatenate(([0], np.cumsum(sy == 0)))
    _, first_idx = np.unique(sp, return_index=True)
    fp = n_neg - cum_neg[first_idx]
    fpr = fp / float(n_neg)

    valid = np.where(fpr <= max_fpr + 1e-12)[0]
    if len(valid) == 0:
        return float(round(min(1.0, float(sp[-1]) + 1e-6), 6))
    best_i = int(valid[0])
    # Round up to 6 decimals so rounding never pulls an extra false positive above the cutoff.
    return min(1.0, math.ceil(float(sp[first_idx[best_i]]) * 1e6) / 1e6)


def quantize_int8(
    vocab: Sequence[str],
    w: np.ndarray,
    bias: float,
    clip_percentile: float = CLIP_PERCENTILE,
) -> Tuple[Dict[str, int], float, float, np.ndarray, Dict[str, int], float]:
    """Symmetric int8 quantization [-127, 127] clipped at percentile 99.5."""
    abs_w = np.abs(w)
    clip_val = float(np.percentile(abs_w, clip_percentile)) if len(w) > 0 else 0.0
    if clip_val <= 0.0:
        clip_val = float(np.max(abs_w)) if len(w) > 0 else 1.0
    scale = round((clip_val / 127.0) if clip_val > 0.0 else 1.0, 8)
    q_bias = round(float(bias), 6)

    w_clipped = np.clip(w, -clip_val, clip_val)
    q_all = np.clip(np.rint(w_clipped / scale), -127, 127).astype(np.int8)

    q_vocab: Dict[str, int] = {}
    q_vocab_idx: Dict[str, int] = {}
    for feat, qv in zip(vocab, q_all):
        iv = int(qv)
        if iv != 0:
            q_vocab_idx[feat] = len(q_vocab)
            q_vocab[feat] = iv

    q_weights = np.array([q_vocab[f] * scale for f in q_vocab.keys()], dtype=np.float64)
    return q_vocab, float(scale), float(q_bias), q_weights, q_vocab_idx, clip_val


def format_json_payload(
    q_vocab: Dict[str, int],
    scale: float,
    bias: float,
    threshold: float,
    high_threshold: float,
    char_scale: float = CHAR_SCALE,
) -> bytes:
    payload = {
        "version": 1,
        "format": "int8-ngram-lr",
        "charScale": char_scale,
        "scale": round(scale, 8),
        "bias": round(bias, 6),
        "threshold": round(threshold, 6),
        "highThreshold": round(high_threshold, 6),
        "vocab": q_vocab,
    }
    return json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")


def print_metrics_line(label: str, m: dict) -> None:
    print(
        f"  {label:<30} thr={m['threshold']:.4f}  "
        f"P={m['precision']:.4f}  R={m['recall']:.4f}  FPR={m['fpr']:.4f}  "
        f"F1={m['f1']:.4f}  AUC={m['roc_auc']:.4f}  "
        f"[TP={m['tp']} FP={m['fp']} TN={m['tn']} FN={m['fn']}]"
    )


def main() -> None:
    train_rows = load_jsonl(SPLITS_DIR / "train.jsonl")
    val_rows = load_jsonl(SPLITS_DIR / "val.jsonl")
    test_sd_rows = load_jsonl(SPLITS_DIR / "test_scam_dialogue.jsonl")
    test_sd_turns_rows = load_jsonl(SPLITS_DIR / "test_scam_dialogue_turns.jsonl")
    test_sms_rows = load_jsonl(SPLITS_DIR / "test_india_sms.jsonl")

    print(
        f"Loaded splits: train={len(train_rows)}, val={len(val_rows)}, "
        f"test_sd={len(test_sd_rows)}, test_sd_turns={len(test_sd_turns_rows)}, test_sms={len(test_sms_rows)}"
    )
    print(
        f"Config: charScale={CHAR_SCALE}, sourceWeights=({SCAM_DIALOGUE_WEIGHT_SHARE:.2f} sd / {INDIA_SMS_WEIGHT_SHARE:.2f} sms), "
        f"clipP={CLIP_PERCENTILE}, targetValFPR=({TARGET_VAL_FPR:.3f}, {TARGET_VAL_HIGH_FPR:.3f}), maxJSON={MAX_JSON_BYTES}B"
    )

    cand_vocab = build_candidate_vocab(train_rows, min_df=MIN_DF, max_vocab=MAX_CANDIDATE_VOCAB)
    cand_v2i = {f: i for i, f in enumerate(cand_vocab)}
    print(f"Candidate vocab (train-only, min_df>={MIN_DF}, cap={MAX_CANDIDATE_VOCAB}): {len(cand_vocab)}")

    train_full = SparseWeightedDataset(train_rows, cand_v2i, CHAR_SCALE)
    val_full = SparseWeightedDataset(val_rows, cand_v2i, CHAR_SCALE)
    print(
        f"Sparse train nnz={len(train_full.indices)} (avg {len(train_full.indices)/max(1, train_full.n):.1f} feats/doc)"
    )

    # 1. Tune L2 strictly on val.jsonl
    print("\n=== L2 Hyperparameter Sweep (strictly on val.jsonl) ===")
    best_l2 = L2_GRID[0]
    best_val_key = (-1.0, -1.0)
    best_full_model: Tuple[np.ndarray, float] = (np.zeros(len(cand_vocab)), 0.0)
    for l2 in L2_GRID:
        w, b = train_logistic_regression(train_full, l2=l2, seed=SEED)
        val_signals = val_full.predict_signals(w, b)
        thr_cal = calibrate_low_fpr_threshold(val_full.labels, val_signals, TARGET_VAL_FPR)
        m_cal = compute_metrics(val_full.labels, val_signals, thr_cal)
        m_050 = compute_metrics(val_full.labels, val_signals, 0.50)
        print(
            f"  l2={l2:<7g} val_AUC={m_050['roc_auc']:.4f}  "
            f"F1@0.50={m_050['f1']:.4f} (FPR={m_050['fpr']:.4f})  "
            f"R@2.0%({thr_cal:.4f})={m_cal['recall']:.4f} (FPR={m_cal['fpr']:.4f})"
        )
        key = (m_cal["roc_auc"], m_cal["recall"])
        if key > best_val_key:
            best_val_key = key
            best_l2 = l2
            best_full_model = (w, b)

    print(f"Selected best l2={best_l2:g} (val AUC={best_val_key[0]:.4f}, R@2.0%={best_val_key[1]:.4f})")

    w_full, _ = best_full_model
    del train_full, val_full

    # 2. Prune to top K by |weight|, refit under pruned L2 norm, quantize to int8 (p99.5 clip), pick best <= 65 KB
    print("\n=== Top-K Pruning + Refit + int8 Quantization (selection strictly on val.jsonl) ===")
    ranked_idx = np.argsort(-np.abs(w_full), kind="mergesort")

    best_candidate = None
    for k in TOP_K_CANDIDATES:
        k_eff = min(k, len(cand_vocab))
        top_vocab = [cand_vocab[int(i)] for i in ranked_idx[:k_eff]]
        top_v2i = {f: i for i, f in enumerate(top_vocab)}

        train_k = SparseWeightedDataset(train_rows, top_v2i, CHAR_SCALE)
        val_k = SparseWeightedDataset(val_rows, top_v2i, CHAR_SCALE)
        w_k, b_k = train_logistic_regression(train_k, l2=best_l2, seed=SEED)

        q_vocab, scale, q_bias, q_w, q_v2i, clip_val = quantize_int8(
            top_vocab, w_k, b_k, CLIP_PERCENTILE
        )
        val_q = SparseWeightedDataset(val_rows, q_v2i, CHAR_SCALE)

        val_signals_f32 = val_k.predict_signals(w_k, b_k)
        val_signals_q = val_q.predict_signals(q_w, q_bias)

        thr_f32 = calibrate_low_fpr_threshold(val_k.labels, val_signals_f32, TARGET_VAL_FPR)
        thr_q = calibrate_low_fpr_threshold(val_q.labels, val_signals_q, TARGET_VAL_FPR)
        high_thr_q = max(
            thr_q,
            calibrate_low_fpr_threshold(val_q.labels, val_signals_q, TARGET_VAL_HIGH_FPR),
        )

        raw_bytes = format_json_payload(q_vocab, scale, q_bias, thr_q, high_thr_q, CHAR_SCALE)
        raw_size = len(raw_bytes)
        gz_size = len(gzip.compress(raw_bytes, compresslevel=9))

        m_q_cal = compute_metrics(val_q.labels, val_signals_q, thr_q)
        m_q_high = compute_metrics(val_q.labels, val_signals_q, high_thr_q)
        m_q_050 = compute_metrics(val_q.labels, val_signals_q, 0.50)
        n_clipped = int(np.sum(np.abs(w_k) > clip_val))
        n_sat_pos = sum(1 for v in q_vocab.values() if v == 127)
        n_sat_neg = sum(1 for v in q_vocab.values() if v == -127)
        fits = raw_size <= MAX_JSON_BYTES
        print(
            f"  K={k_eff} (nz={len(q_vocab)}, clip={clip_val:.4f}, n_clip={n_clipped}, sat=+127:{n_sat_pos}/-127:{n_sat_neg})  "
            f"raw={raw_size}B ({raw_size/1024:.2f}KB)  gz={gz_size}B ({gz_size/1024:.2f}KB)  <=65KB={fits}\n"
            f"    val_q_AUC={m_q_050['roc_auc']:.4f}  "
            f"thr(<=2.0%)={thr_q:.4f} R={m_q_cal['recall']:.4f} FPR={m_q_cal['fpr']:.4f}  "
            f"highThr(<=0.5%)={high_thr_q:.4f} R={m_q_high['recall']:.4f} FPR={m_q_high['fpr']:.4f}"
        )

        if fits:
            cand_key = (m_q_cal["roc_auc"], m_q_cal["recall"], -raw_size)
            if best_candidate is None or cand_key > best_candidate["key"]:
                best_candidate = {
                    "key": cand_key,
                    "k": k_eff,
                    "top_vocab": top_vocab,
                    "top_v2i": top_v2i,
                    "w_k": w_k,
                    "b_k": b_k,
                    "thr_f32": thr_f32,
                    "q_vocab": q_vocab,
                    "q_v2i": q_v2i,
                    "q_w": q_w,
                    "scale": scale,
                    "q_bias": q_bias,
                    "thr_q": thr_q,
                    "high_thr_q": high_thr_q,
                    "clip_val": clip_val,
                    "raw_bytes": raw_bytes,
                    "raw_size": raw_size,
                    "gz_size": gz_size,
                }
        del train_k, val_k, val_q

    if best_candidate is None:
        raise RuntimeError("No candidate model fit within the 65 KB raw JSON budget.")

    MODEL_OUT.parent.mkdir(parents=True, exist_ok=True)
    MODEL_OUT.write_bytes(best_candidate["raw_bytes"])
    print(
        f"\nExported K={best_candidate['k']} (non-zero int8={len(best_candidate['q_vocab'])}) "
        f"-> {MODEL_OUT}"
    )
    print(
        f"Artifact size: raw={best_candidate['raw_size']} bytes ({best_candidate['raw_size']/1024:.2f} KB), "
        f"gzip={best_candidate['gz_size']} bytes ({best_candidate['gz_size']/1024:.2f} KB)"
    )
    print(
        f"Quantization params: charScale={CHAR_SCALE}, scale={best_candidate['scale']:.8f}, "
        f"bias={best_candidate['q_bias']:.6f}, clipP99.5={best_candidate['clip_val']:.4f}, "
        f"threshold(FPR<=2.0%)={best_candidate['thr_q']:.6f}, "
        f"highThreshold(FPR<=0.5%)={best_candidate['high_thr_q']:.6f}"
    )

    # 3. Per-source validation check
    val_q_check = SparseWeightedDataset(val_rows, best_candidate["q_v2i"], CHAR_SCALE)
    val_sig_check = val_q_check.predict_signals(best_candidate["q_w"], best_candidate["q_bias"])
    print("\n=== Val Per-Source Check (int8) ===")
    for src in ("scam-dialogue", "india-spam-sms"):
        mask = np.array([s == src for s in val_q_check.sources], dtype=bool)
        print_metrics_line(
            f"val[{src}] @ thr",
            compute_metrics(val_q_check.labels[mask], val_sig_check[mask], best_candidate["thr_q"]),
        )
        print_metrics_line(
            f"val[{src}] @ highThr",
            compute_metrics(val_q_check.labels[mask], val_sig_check[mask], best_candidate["high_thr_q"]),
        )

    # 4. ONE-SHOT evaluation on val + locked test splits (read-only reporting)
    eval_splits = [
        ("val.jsonl", val_rows),
        ("test_scam_dialogue.jsonl", test_sd_rows),
        ("test_scam_dialogue_turns.jsonl", test_sd_turns_rows),
        ("test_india_sms.jsonl", test_sms_rows),
    ]

    print("\n=== ONE-SHOT EVALUATION (float32 vs int8 quantized) ===")
    for split_name, rows in eval_splits:
        ds_f32 = SparseWeightedDataset(rows, best_candidate["top_v2i"], CHAR_SCALE)
        ds_q = SparseWeightedDataset(rows, best_candidate["q_v2i"], CHAR_SCALE)
        sig_f32 = ds_f32.predict_signals(best_candidate["w_k"], best_candidate["b_k"])
        sig_q = ds_q.predict_signals(best_candidate["q_w"], best_candidate["q_bias"])

        print(f"\n[{split_name}] (n={len(rows)}, benign={int(np.sum(ds_q.labels==0))}, scam={int(np.sum(ds_q.labels==1))})")
        print_metrics_line("float32 @ val FPR<=2.0%", compute_metrics(ds_f32.labels, sig_f32, best_candidate["thr_f32"]))
        print_metrics_line("int8    @ val FPR<=2.0%", compute_metrics(ds_q.labels, sig_q, best_candidate["thr_q"]))
        print_metrics_line("int8    @ val FPR<=0.5%", compute_metrics(ds_q.labels, sig_q, best_candidate["high_thr_q"]))

    # 5. Top 20 positive & top 20 negative n-grams from exported int8 model
    q_items = sorted(best_candidate["q_vocab"].items(), key=lambda kv: (-kv[1], kv[0]))
    scale = best_candidate["scale"]
    word_count = sum(1 for k in best_candidate["q_vocab"] if not k.startswith("c:"))
    char_count = len(best_candidate["q_vocab"]) - word_count
    print(f"\nVocab breakdown: word_1_2={word_count}, char_4_5={char_count}")

    print("\n=== Top 20 Positive (Scam/Spam) N-grams (int8 / reconstructed float) ===")
    for rank, (feat, qv) in enumerate(q_items[:20], 1):
        print(f"  {rank:2d}. {feat!r:<24} int8={qv:+4d}  w≈{qv*scale:+.4f}")

    neg_items = sorted(best_candidate["q_vocab"].items(), key=lambda kv: (kv[1], kv[0]))
    print("\n=== Top 20 Negative (Benign/Ham) N-grams (int8 / reconstructed float) ===")
    for rank, (feat, qv) in enumerate(neg_items[:20], 1):
        print(f"  {rank:2d}. {feat!r:<24} int8={qv:+4d}  w≈{qv*scale:+.4f}")

    peak_rss_mb = read_peak_rss_mb()
    print(f"\nPeak RSS (VmHWM): {peak_rss_mb:.2f} MB")


def read_peak_rss_mb() -> float:
    """Read true process peak RSS (VmHWM on Linux; avoids inherited fork ru_maxrss)."""
    status_path = Path("/proc/self/status")
    if status_path.exists():
        for line in status_path.read_text(encoding="utf-8", errors="ignore").splitlines():
            if line.startswith("VmHWM:"):
                return int(line.split()[1]) / 1024.0
    return resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024.0


if __name__ == "__main__":
    main()
