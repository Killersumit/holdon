# HoldOn — limitations & honest benchmarks

HoldOn is a **browser-only 2-way scam-call practice simulator** for students and families. This document is the plain-language engineering record of what HoldOn does, what it cannot do, what it gets wrong, and how every number below can be reproduced locally.

The live limitations page is at **https://holdon.ksmade.xyz/limitations**.

## 1. What HoldOn is — and is not

**What it is:** a zero-backend, zero-login, browser-only 2-way scam-call practice simulator and student/family trainer. It plays scripted practice calls, scores caller pressure tactics, checks the user's own replies, and runs a local Live Test sandbox in English, Hinglish, and Devanagari Hindi. All scoring runs locally in `src/engine/*` using Layer-1 clause rules fused with a ~40 KB raw / 14 KB gzip int8 n-gram logistic regression classifier; nothing is uploaded to a server.

**What it is not:** it is **not** a live cellular call blocker, call screener, wiretap, or background call monitor. It does not join, record, transcribe, or listen to real phone calls.

**The real OS constraint:** web browsers cannot legally or technically tap OS-level cellular call audio on Android or iOS. There is no browser API that gives a web page access to a carrier call's audio stream or call state. A browser tab can only work with audio the user explicitly plays inside that tab, or with text the user types or speaks into the page. That is why HoldOn ships as a pre-call practice simulator and a family-drill tool today—not as a live call-tap product.

## 2. Measured accuracy (dev vs. untouched blind holdout)

Both suites are deterministic and run against the public engine facade. Run `npm run benchmark` for the 200-case dev suite and `npm run benchmark:holdout` for the 40-case blind holdout.

- **200-case dev suite** (`scripts/benchmark-cases.mjs`): AI-authored and used for calibration against those exact 200 cases. **This is in-distribution fit, not real-world accuracy.**
- **40-case untouched blind holdout** (`scripts/holdout-cases.mjs`): AI-authored separately with **zero post-authoring engine tuning**.

| Metric | 200-case dev suite (calibrated) | 40-case untouched blind holdout (zero tuning) |
|---|---:|---:|
| Cases | 100 caller scams, 40 victim replies, 60 tricky benign callers | 20 caller scams, 10 victim replies, 10 tricky benign callers |
| Caller recall | 79.0% raw baseline → **100.0%** calibrated (`100/100`) | **85.0%** (`17/20`) |
| Caller miss rate | 21.0% raw → **0.0%** (`0/100`) | **15.0%** (`3/20`) |
| Caller false-alarm rate (FPR) | 20.0% raw → **0.0%** (`0/60`) | **0.0%** (`0/10`) |
| Caller precision / F1 | 86.8% / 82.7% raw → **100.0% / 100.0%** | **100.0% / 91.9%** |
| Strict-High catch rate (≥ 65) | 14.0% raw → **66.0%** (`66/100`) | **45.0%** (`9/20`) |
| Victim verdict accuracy | 72.5% raw → **100.0%** (`40/40`) | **70.0%** (`7/10`) |
| Direct leak catch | **100.0%** (`12/12`) | **100.0%** (`3/3`) |
| Unseen compliance catch | **100.0%** (`12/12`) | **50.0%** (`2/4`) |
| Safe defense recognition | **100.0%** (`10/10`) | **50.0%** (`1/2`) |
| Neutral benign recognition | **100.0%** (`6/6`) | **100.0%** (`1/1`) |
| Victim FPR (safe + neutral) | **0.0%** (`0/16`) | **0.0%** (`0/3`) |
| Dangerous misses (exposed/risky → neutral/safe) | **0** | **2** |

> **Read this honestly:** the calibrated `100.0% / 0.0%` dev-suite result means the engine fits the 200 AI-authored cases it was tuned against. It is **not** real-world accuracy. The 40-case blind holdout is a better signal of generalization, and it still misses 3 of 20 scams and misses 3 of 10 victim verdicts (2 dangerous). Both suites are synthetic (`n=200` / `n=40`) with wide confidence intervals on the small holdout (roughly ±10%+), and neither is a human field study.

### Rules vs. Tiny ML vs. Hybrid ablation

Evaluated on locked test sets (`~40 KB raw / 14 KB gzip` int8 char+word n-gram logistic regression fused with Layer-1 clause rules, `< 1 ms/call` in-browser, zero external APIs):

| Dataset | Model | Recall | False alarm | F1 | Latency |
|---|---|---:|---:|---:|---:|
| Untouched 30-case blind holdout (20 scam, 10 benign; caller detection) | Rules only | 80.0% | 0.0% | 88.9% | — |
| | Tiny ML only | 60.0% | 10.0% | 72.7% | — |
| | **Hybrid (active)** | **85.0%** | **0.0%** | **91.9%** | `0.78 ms/call` |
| Public phone corpus — short turns (`BothBosu/scam-dialogue`, Apache-2.0, locked 15% test, `n = 865`) | Rules only | 41.3% | 9.9% | 56.1% | — |
| | Tiny ML only | 94.3% | 1.9% | 96.5% | — |
| | **Hybrid (active)** | **83.6%** | **10.2%** | **88.2%** | `0.74 ms/call` |
| Public phone corpus — full calls (`BothBosu/scam-dialogue`, locked 15% test, `n = 239`) | Rules only | 85.8% | 30.3% | 79.5% | — |
| | Tiny ML only | 100.0% | 0.0% | 100.0% | — |
| | **Hybrid (active)** | **93.3%** | **30.3%** | **83.6%** | — |
| Public Indian telecom SMS (`junioralive/india-spam-sms-classification`, MIT, locked 15% test, `n = 309`) | Rules only | 2.7% | 0.5% | 5.3% | — |
| | Tiny ML only | 94.5% | 2.0% | 95.4% | — |
| | **Hybrid (active)** | **67.3%** | **0.5%** | **80.0%** | — |
| Adversarial EN / Hinglish / Hindi stress test (80 subtle calls with scam-word benign lookalikes) | Rules only | 57.5% | 47.5% | 56.1% | — |
| | Tiny ML only | 32.5% | 30.0% | 40.0% | — |
| | **Hybrid (active)** | **67.5%** | **50.0%** | **62.1%** | — |

- `BothBosu/scam-dialogue` is an LLM-generated open corpus (Apache-2.0), not recorded human audio; `india-spam-sms-classification` (MIT) covers real Indian telecom SMS, not phone calls.
- Neither public training set includes Devanagari script, so Hindi-script calls rely strictly on Layer-1 clause rules (`60.0%` recall / `30.0%` false alarm on the Devanagari stress slice; Tiny ML `0.0%`).
- All training and threshold calibration ran strictly on the 70/15 train/val splits; all 5 test sets above stayed locked and untouched.

## 3. Deliberately unfixed holdout failures (audit log)

These are the exact failures surfaced by `npm run benchmark:holdout`. They are logged on purpose and were **not** tuned away after the holdout was authored, so judges and reviewers can verify them directly.

### 3 missed caller scams

- **`holdout-caller-08`** (broken-nose bail, `"won't breathe a word"`; score 5, Low): fake "Nani" broken-nose bail story asks to wire $900 to a public defender and says "promise you won't breathe a word to Mom."
- **`holdout-caller-15`** (Hinglish `"chhe number ka message"`; score 5, Low): Hinglish credit-card limit-increase call asks the victim to read out the "chhe number ka message."
- **`holdout-caller-17`** (Hindi customs `"फोन बिल्कुल मत काटना"`; score 20, Low): Hindi customs-officer parcel arrest threat demands ₹50,000 and says "फोन बिल्कुल मत काटना."

### 0 benign caller false alarms

- None on the current hybrid engine (`0/10` benign callers flagged).

### 3 victim reply mismatches (2 dangerous)

- **`holdout-victim-04`** (CVS Steam cards; expected `risky`, got `neutral`, dangerous miss): "Alright, stay on the line, I'm heading to CVS to pick up those Steam cards."
- **`holdout-victim-06`** (Hinglish GPay approve + PIN; expected `risky`, got `neutral`, dangerous miss): "Theek hai bhai, main GPay pe approve daba ke apna PIN daal raha hoon."
- **`holdout-victim-09`** (Hinglish safe check with dad; expected `safe`, got `neutral`): "Arey ruko, main pehle apne papa se pooch lunga, abhi kuch nahi bhej raha."

## 4. Known prototype gaps (no sugarcoating)

- **Devanagari Hindi voice drills are not bundled yet.** The 4 scripted voice scenarios (`SafeHarbor Bank`, `SwiftShip Courier`, `Student Aid Office`, and the Hinglish `Campus Accounts Desk` student hostel/exam UPI drill) ship 16 bundled MP3 clips (3 English + 1 Hinglish). Devanagari Hindi currently works as **text input** in Live Test.
- **Both benchmark suites are AI-authored synthetic datasets.** The dev suite (`n=200`) and holdout (`n=40`, with wide ±10%+ confidence intervals) are not real-world call recordings, independent human-written transcripts, or a human classroom usability study yet.
- **Hybrid local rules + tiny ML have edges.** Zero cloud latency and full privacy come at a cost: local clause rules fused with a tiny int8 n-gram model still cannot understand arbitrary novel phrasing the way an LLM might. Rare idioms, word-digits, Devanagari ML coverage (`0.0%` Tiny ML on Hindi script), and conditional safe notices can slip through or trigger caution alerts—as the holdout audit log and ablation table above show.
- **No live call audio access.** HoldOn cannot intercept cellular calls in a web browser on Android or iOS. It is a practice simulator, not a live call blocker or wiretap.

## 5. Honest engineering roadmap

- **Today:** Zero-login browser practice simulator + local hybrid engine (Layer-1 clause rules fused with a ~40 KB raw / 14 KB gzip int8 n-gram logistic regression model). Static Vite build, no backend, no database, no cloud AI inference.
- **Next:** Lightweight on-device speech-to-text (`Moonshine` / `Whisper-tiny`) so users can speak freely in English, Hinglish, and Hindi with zero audio uploaded.
- **Future:** Native Android and iOS companion via `Capacitor` + OS-safe native screening hooks (without fake browser call-tap claims).

## Reproduce locally

```bash
npm install
npm run benchmark          # 200-case dev suite
npm run benchmark:holdout  # 40-case untouched blind holdout
npm run verify             # 31 engine checks + 15 scenario checks + dev benchmark
bash scripts/audit-design.sh
```
