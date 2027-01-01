# HoldOn

**Zero-login, browser-only 2-way scam-call practice simulator for students and families.**

**Cosmo Hacks 2026 · Middle & High School Division · _Tech for Student or Community Life_ · Solo entry by Sumit Singh**

- Live app: **https://holdon.ksmade.xyz**
- Limitations & blind-holdout audit page: **https://holdon.ksmade.xyz/limitations**
- Full engineering transparency doc: [LIMITATIONS.md](./LIMITATIONS.md)

## Why HoldOn (student-first)

Students getting their first debit card, bank account, or UPI app face fake fee, bank, and parcel calls—and often end up as the home tech support for parents and grandparents. HoldOn works as a **2-minute flight simulator in a browser tab**: ready for a digital-literacy class, a cyber-safety club, or solo phone practice before a real scam call ever happens.

HoldOn is a practice simulator, **not** a live cellular call blocker or wiretap. Browsers cannot legally or technically tap OS-level cellular call audio on Android or iOS. Everything runs locally in the browser with **zero backend, zero login, zero analytics, and zero cloud AI API calls**.

## Key features (100% honest to the live app)

- **Consent-first privacy gate** — starts with `Do you know this caller?`. Tapping `Yes, I know them` stops all analysis immediately before any transcript is scored; `No, analyze call` starts local hybrid rules + tiny ML scoring.
- **2-way local analysis** — caller pressure tactics (`Authority`, `Urgency`, `Isolation`, `Info harvesting`) fused with a ~40 KB raw / 14 KB gzip int8 n-gram logistic regression classifier (`mlClassifier.ts`), plus a 3-layer victim reply checker that classifies replies as `exposed`, `risky`, `safe`, or `neutral`, highlights the exact risky phrase, and suggests calm pushback.
- **2-min self-check mode** — 4 original subtle student/family practice calls (scam vs. benign lookalikes) with live local engine readouts and personal best saved only in `localStorage`.
- **Shuffled zero-spoiler reply choices** — public choices expose only `{ id, text }`, so internal branch metadata never leaks into the UI. Panic-proof high-risk controls switch `End call` to solid red and gate `Known person` behind a confirmation lock at risk `≥ 65`.
- **4 bundled voice drills (16 MP3 clips)** — 3 English scenarios (`SafeHarbor Bank`, `SwiftShip Courier`, `Student Aid Office`) plus 1 Hinglish student hostel/exam UPI drill (`Campus Accounts Desk`), with Desktop Split View, a `420ms` Mobile Glance Shield toggle, and a Post-Call Breakdown with official reporting links for the **US** ([reportfraud.ftc.gov](https://reportfraud.ftc.gov)) and **India** (helpline **1930**, [cybercrime.gov.in](https://cybercrime.gov.in)).
- **Multilingual Live Test** — analyzes **English, Hinglish, and Devanagari Hindi** text locally in the browser, with **6 one-tap preset pills** (including Student UPI Hinglish, paraphrased OTP, benign delivery tracking, and a risky gift-card reply). Typed text stays local; optional browser speech recognition only runs when the browser exposes strictly on-device recognition (`processLocally = true`) and otherwise fails closed to typing.
- **Material 3 Expressive light-first UI** — documented in [DESIGN.md](./DESIGN.md), with the Zero-Border Law, strict live CSS tokens, sentence-case copy, `Google Sans` + `Nunito`, `tabular-nums`, 48px+ touch targets, and a zero-backend static Vite build (`npm run build`).

## Architecture overview

The local scoring engine lives in `src/engine/` as small, pure TypeScript modules with no network calls or runtime dependencies:

| File | Role |
|---|---|
| `src/engine/types.ts` | Shared public types: `TacticTag`, `ConceptId`, `SignalMatch`, `TurnScoreResult`, `UserReplyAnalysis`, language tags, and engine context. |
| `src/engine/normalize.ts` | 1:1 UTF-16 **length-preserving** normalization, language detection, safe-clause masking, and anchored Hinglish/Devanagari pattern helpers so highlight offsets map back to original text. |
| `src/engine/concepts.ts` | Compositional concept extractors, tactic awarding, local benign dampeners, and protective-advisory clause suppression. |
| `src/engine/callerEngine.ts` | `scoreTurn` merges Layer-1 tactic rules, compositional concepts, and the tiny local ML classifier into one per-turn tactic budget, adds repeat `+5` and synergy bonuses, and clamps risk to `5–99`. |
| `src/engine/mlClassifier.ts` | Pure TypeScript int8 char+word n-gram logistic regression scorer reading `modelWeights.json` (~40 KB raw / 14 KB gzip). |
| `src/engine/userReply.ts` | `analyzeUserReply`, mistake-span splitting, and `suggestNextReplies` for the victim side. |
| `src/engine/riskEngine.ts` | Backward-compatible public facade re-exporting the engine API and constants. |

App components and data:

```text
index.html                      page shell, metadata, fonts, favicon link
public/audio/                   16 bundled static MP3 clips across 4 scenarios (3 EN + 1 Hinglish)
src/
  App.tsx                       call state machine, concept memory, lightweight pathname routing
  index.css                     M3 light/dark tokens and base styles
  config/app.ts                 app name, disclosure copy, reporting links
  data/scenarios.ts             4 scenario definitions and public choice shuffling
  data/selfCheck.ts             4-call 2-min self-check items and localStorage helpers
  components/
    AblationTable.tsx           verified Rules vs. Tiny ML vs. Hybrid ablation table
    AppIcon.tsx                 typed line icon wrapper (16 verified intents)
    CoachingPanel.tsx           desktop coaching and post-call breakdown
    HoldOnLogo.tsx              themed inline brand mark
    HowItWorksSections.tsx      honest scope, architecture, ablation table, self-check CTA
    LimitationsPage.tsx         /limitations benchmarks, ablation table, holdout audit log
    LiveTestDrawer.tsx          local speech/typed Live Test sandbox + 6 quick presets
    PhoneStage.tsx              simulated phone, compact glance screen, call controls
    SelfCheckDrawer.tsx         localStorage 2-min self-check modal with live engine readout
    TopBar.tsx                  brand link, scenario picker, theme toggle, menu
    ui.tsx                      FOCUS_RING, M3ScallopBadge, band copy helpers, theme hook
  hooks/useCallAudio.ts         audio playback and fallback timing
scripts/
  verify-engine.mjs             31 engine checks
  verify-scenarios.mjs          15 scenario checks
  benchmark-cases.mjs           200-case dev benchmark dataset
  benchmark-engine.mjs          benchmark runner (--json, --holdout)
  holdout-cases.mjs             40-case untouched blind holdout dataset
  audit-design.sh               design and contract audit
  verify-icons.mjs              16 icon intent checks
LIMITATIONS.md                  plain-language limits and holdout failures
DESIGN.md                       design specification and live UI contracts
vercel.json                     SPA rewrite so /limitations serves index.html
```

Engine design notes:

- **Exact offsets with no index remapping:** normalization changes case, quotes, dashes, Devanagari digits, and spaces without changing UTF-16 string length, so regex `start`/`end` offsets map 1:1 back to the original text for inline `<mark>` highlighting.
- **Unicode-safe boundaries for Devanagari Hindi:** matching uses explicit Unicode-aware boundary lookarounds instead of ASCII-only `\b`.
- **Unified per-turn tactic budget:** each tactic scores at most once per turn; repeated tactics add `+5`; risk bands are Low `5–29`, Caution `30–64`, High `65–99`. Compositional synergy bonuses only fire on genuine multi-concept patterns, while benign dampeners and protective-advisory masking suppress safe warnings and conditionals.
- **Opt-in multi-turn concept memory:** `scoreTurn(..., { previousConceptIds })` returns `nextConceptIds`, wired through both scripted calls and the Live Test sandbox.
- **Three-layer victim analyzer:** safe negations are masked first, then replies resolve to `direct_leak` (`exposed`), `impending_compliance` (`risky`), `safe_defense` (`safe`), or `neutral`.

## Benchmarks & honest limitations

Both suites are deterministic local scripts. The dev suite (`scripts/benchmark-cases.mjs`) is **AI-authored** and used for calibration; the 40-case blind holdout (`scripts/holdout-cases.mjs`) was **authored separately with zero post-authoring engine tuning**.

| Metric | 200-case dev suite (calibrated) | 40-case untouched blind holdout (zero tuning) |
|---|---:|---:|
| Caller recall | 79.0% raw → **100.0%** (`100/100`) | **85.0%** (`17/20`) |
| Caller miss rate | 21.0% raw → **0.0%** (`0/100`) | **15.0%** (`3/20`) |
| Caller false-alarm rate (FPR) | 20.0% raw → **1.7%** (`1/60`) | **0.0%** (`0/10`) |
| Caller precision / F1 | 86.8% / 82.7% raw → **99.0% / 99.5%** | **100.0% / 91.9%** |
| Strict-High catch rate (≥ 65) | 14.0% raw → **74.0%** (`74/100`) | **45.0%** (`9/20`) |
| Victim verdict accuracy | 72.5% raw → **100.0%** (`40/40`) | **70.0%** (`7/10`) |
| Direct leak catch | **100.0%** (`12/12`) | **100.0%** (`3/3`) |
| Unseen compliance catch | **100.0%** (`12/12`) | **50.0%** (`2/4`) |
| Victim FPR (safe + neutral) | **0.0%** (`0/16`) | **0.0%** (`0/3`) |
| Dangerous misses | **0** | **2** |

The calibrated 100%/1.7% dev-suite result is **in-distribution fit against 200 AI-authored cases, not real-world accuracy**. The 40-case holdout is a better generalization signal, and it still misses 3 caller scams and misses 3 victim verdicts (2 dangerous)—all listed openly in [LIMITATIONS.md](./LIMITATIONS.md#3-deliberately-unfixed-holdout-failures-audit-log) and on the [/limitations page](https://holdon.ksmade.xyz/limitations). Both datasets are synthetic (`n=200` / `n=40`, with wide ±10%+ confidence intervals on the holdout), not real-world call recordings or a human classroom study yet. See [LIMITATIONS.md](./LIMITATIONS.md#rules-vs-tiny-ml-vs-hybrid-ablation) for the locked Rules vs. Tiny ML vs. Hybrid ablation across all 5 test sets.

Known gaps without sugarcoating:

- **Practice simulator, not a live call tap.** Browsers cannot intercept cellular call audio; HoldOn is for pre-call practice and family drills, not silent background call monitoring.
- **Hybrid local rules + tiny ML, no cloud LLM.** Unseen idioms (for example "won't breathe a word"), word-digits (`"chhe number ka message"`), Devanagari ML coverage (`0.0%` Tiny ML on Hindi script), and conditional safe notices can still slip past or trigger caution alerts.
- **Devanagari Hindi voice drills are not bundled yet.** The 4 bundled voice scenarios (3 English + 1 Hinglish student hostel/exam UPI drill) use 16 MP3s; Devanagari Hindi currently works as text input in Live Test.

See [LIMITATIONS.md](./LIMITATIONS.md) for the full audit log and honest roadmap.

## Local development & verification

Requires Node.js `20.19+` or `22.12+` for Vite; Node `24` is recommended because the benchmark runner uses native TypeScript type stripping.

```bash
npm install
npm run dev
npm run build
```

Run verification and benchmarks:

```bash
npm run verify             # 31 engine checks + 15 scenario checks + 200-case dev benchmark
npm run benchmark          # 200-case dev suite (add --json for machine-readable output)
npm run benchmark:holdout  # 40-case untouched blind holdout (add --json for output)
bash scripts/audit-design.sh  # M3 token/zero-border audit, 16 icons, engine, scenarios, 16 audio files
```

Other useful commands:

```bash
npm run preview
```

`scripts/audit-design.sh` enforces the Zero-Border Law, token usage, no raw hex drift, 16 bundled MP3 clips, `scripts/verify-icons.mjs`, `scripts/verify-engine.mjs`, and `scripts/verify-scenarios.mjs`.

## Roadmap (Today → Next → Future)

- **Today:** zero-login browser practice simulator + local hybrid engine (Layer-1 clause rules fused with a ~40 KB raw / 14 KB gzip int8 n-gram logistic regression model). Static Vite build, no backend, no database, no cloud AI inference.
- **Next:** lightweight on-device speech-to-text (`Moonshine` / `Whisper-tiny`) so users can speak freely in English, Hinglish, and Hindi with zero audio uploaded.
- **Future:** native Android and iOS companion via `Capacitor` + OS-safe native screening hooks (without fake browser call-tap claims).

## AI disclosure & license

**Runtime disclosure:**

> Browser-only practice simulator · AI-generated English & Hinglish voice drills · Local rules + tiny ML scoring in English, Hinglish, and Devanagari Hindi · No audio or text sent to any server.

**AI-assisted development disclosure:** AI coding tools helped scaffold the React + Vite + TypeScript app, draft and refactor UI components and styles, author the local hybrid scoring engine and verification scripts, generate the scripted scenario MP3s and demo video narration, and author the synthetic benchmark cases. The 200-case dev suite was used for calibration; the 40-case blind holdout was authored separately with zero engine tuning. All outputs were reviewed and verified locally. **Live HoldOn detection uses 0 cloud AI**: the shipped app performs local rules + tiny ML scoring with no generative model or remote inference at runtime.

**License:** Released under the [MIT License](./LICENSE). HoldOn is a practice tool, not legal or financial advice. Scenario calls are fictional. If you think a real call is a scam, hang up, contact the organization through a number you look up yourself, and report it through the official channels linked in the app.
