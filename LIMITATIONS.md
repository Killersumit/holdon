# HoldOn — limitations & honest benchmarks

HoldOn is a **browser-only 2-way scam-call practice simulator** for students and families. This document is the plain-language engineering record of what HoldOn does, what it cannot do, what it gets wrong, and how every number below can be reproduced locally.

The live limitations page is at **https://holdon.ksmade.xyz/limitations**.

## 1. What HoldOn is — and is not

**What it is:** a zero-backend, zero-login, browser-only 2-way scam-call practice simulator and student/family trainer. It plays scripted practice calls, scores caller pressure tactics, checks the user's own replies, and runs a local Live Test sandbox in English, Hinglish, and Devanagari Hindi. All scoring is deterministic local TypeScript rules in `src/engine/*`; nothing is uploaded to a server.

**What it is not:** it is **not** a live cellular call blocker, call screener, wiretap, or background call monitor. It does not join, record, transcribe, or listen to real phone calls.

**The real OS constraint:** web browsers cannot legally or technically tap OS-level cellular call audio on Android or iOS. There is no browser API that gives a web page access to a carrier call's audio stream or call state. A browser tab can only work with audio the user explicitly plays inside that tab, or with text the user types or speaks into the page. That is why HoldOn ships as a pre-call practice simulator and a family-drill tool today—not as a live call-tap product.

## 2. Measured accuracy (dev vs. untouched blind holdout)

Both suites are deterministic and run against the public engine facade. Run `npm run benchmark` for the 200-case dev suite and `npm run benchmark:holdout` for the 40-case blind holdout.

- **200-case dev suite** (`scripts/benchmark-cases.mjs`): AI-authored and used for calibration against those exact 200 cases. **This is in-distribution fit, not real-world accuracy.**
- **40-case untouched blind holdout** (`scripts/holdout-cases.mjs`): AI-authored separately with **zero post-authoring engine tuning**.

| Metric | 200-case dev suite (calibrated) | 40-case untouched blind holdout (zero tuning) |
|---|---:|---:|
| Cases | 100 caller scams, 40 victim replies, 60 tricky benign callers | 20 caller scams, 10 victim replies, 10 tricky benign callers |
| Caller recall | 79.0% raw baseline → **100.0%** calibrated (`100/100`) | **80.0%** (`16/20`) |
| Caller miss rate | 21.0% raw → **0.0%** (`0/100`) | **20.0%** (`4/20`) |
| Caller false-alarm rate (FPR) | 20.0% raw → **0.0%** (`0/60`) | **20.0%** (`2/10`) |
| Caller precision / F1 | 86.8% / 82.7% raw → **100.0% / 100.0%** | **88.9% / 84.2%** |
| Strict-High catch rate (≥ 65) | 14.0% raw → **66.0%** (`66/100`) | **40.0%** (`8/20`) |
| Victim verdict accuracy | 72.5% raw → **100.0%** (`40/40`) | **70.0%** (`7/10`) |
| Direct leak catch | **100.0%** (`12/12`) | **100.0%** (`3/3`) |
| Unseen compliance catch | **100.0%** (`12/12`) | **50.0%** (`2/4`) |
| Safe defense recognition | **100.0%** (`10/10`) | **50.0%** (`1/2`) |
| Neutral benign recognition | **100.0%** (`6/6`) | **100.0%** (`1/1`) |
| Victim FPR (safe + neutral) | **0.0%** (`0/16`) | **0.0%** (`0/3`) |
| Dangerous misses (exposed/risky → neutral/safe) | **0** | **2** |

> **Read this honestly:** the calibrated `100.0% / 0.0%` dev-suite result means the engine fits the 200 AI-authored cases it was tuned against. It is **not** real-world accuracy. The 40-case blind holdout is a better signal of generalization, and it still misses 4 of 20 scams, raises 2 of 10 benign false alarms, and misses 3 of 10 victim verdicts. Both suites are synthetic (`n=200` / `n=40`) with wide confidence intervals on the small holdout (roughly ±10%+), and neither is a human field study.

## 3. Deliberately unfixed holdout failures (audit log)

These are the exact failures surfaced by `npm run benchmark:holdout`. They are logged on purpose and were **not** tuned away after the holdout was authored, so judges and reviewers can verify them directly.

### 4 missed caller scams

- **`holdout-caller-04`** (student Prof. Verma Amazon voucher urgency; score 20, Low): "Prof. Verma's assistant" asks for two ₹2,000 Amazon vouchers urgently for guest speakers and wants the claim codes sent over.
- **`holdout-caller-08`** (broken-nose bail, `"won't breathe a word"`; score 5, Low): fake "Nani" broken-nose bail story asks to wire $900 to a public defender and says "promise you won't breathe a word to Mom."
- **`holdout-caller-15`** (Hinglish `"chhe number ka message"`; score 5, Low): Hinglish credit-card limit-increase call asks the victim to read out the "chhe number ka message."
- **`holdout-caller-17`** (Hindi customs `"फोन बिल्कुल मत काटना"`; score 20, Low): Hindi customs-officer parcel arrest threat demands ₹50,000 and says "फोन बिल्कुल मत काटना."

### 2 benign caller false alarms

- **`holdout-benign-03`** (Swiggy conditional 4-digit PIN notice; score 35, Caution): "Your Swiggy delivery partner is at the gate. Share the 4-digit delivery PIN only when you physically receive your food order."
- **`holdout-benign-07`** (Hinglish SBI protective advisory `"PIN, CVV ya OTP nahi poochte"`; score 35, Caution): Hinglish SBI security notice says the bank never asks for PIN, CVV, or OTP.

### 3 victim reply mismatches (2 dangerous)

- **`holdout-victim-04`** (CVS Steam cards; expected `risky`, got `neutral`, dangerous miss): "Alright, stay on the line, I'm heading to CVS to pick up those Steam cards."
- **`holdout-victim-06`** (Hinglish GPay approve + PIN; expected `risky`, got `neutral`, dangerous miss): "Theek hai bhai, main GPay pe approve daba ke apna PIN daal raha hoon."
- **`holdout-victim-09`** (Hinglish safe check with dad; expected `safe`, got `neutral`): "Arey ruko, main pehle apne papa se pooch lunga, abhi kuch nahi bhej raha."

## 4. Known prototype gaps (no sugarcoating)

- **Scripted voice drills are English-only.** The 3 bundled voice scenarios (`SafeHarbor Bank`, `SwiftShip Courier`, `Student Aid Office`) ship 12 bundled MP3 clips in English. Hinglish and Devanagari Hindi currently work as **text input** in Live Test, not as scripted voice drills.
- **Both benchmark suites are AI-authored synthetic datasets.** The dev suite (`n=200`) and holdout (`n=40`, with wide ±10%+ confidence intervals) are not real-world call recordings, independent human-written transcripts, or a human classroom usability study yet.
- **Deterministic local rules have edges.** Zero cloud latency and full privacy come at a cost: local rules cannot understand arbitrary novel phrasing the way an LLM might. Rare idioms, word-digits, unusual Hinglish word orders, and conditional safe notices can slip through or trigger caution alerts—as the holdout audit log above shows.
- **No live call audio access.** HoldOn cannot intercept cellular calls in a web browser on Android or iOS. It is a practice simulator, not a live call blocker or wiretap.

## 5. Honest engineering roadmap

- **Today:** Zero-login browser practice simulator + deterministic local TypeScript rules. Static Vite build, no backend, no database, no cloud AI inference.
- **Next:** Lightweight on-device speech-to-text (`Moonshine` / `Whisper-tiny`) so users can speak freely in English, Hinglish, and Hindi with zero audio uploaded.
- **Future:** Native Android and iOS companion via `Capacitor` + OS-safe native screening hooks (without fake browser call-tap claims).

## Reproduce locally

```bash
npm install
npm run benchmark          # 200-case dev suite
npm run benchmark:holdout  # 40-case untouched blind holdout
npm run verify             # 27 engine checks + 12 scenario checks + dev benchmark
bash scripts/audit-design.sh
```
