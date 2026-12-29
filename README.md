# HoldOn

**Cosmo Hacks 2026 · Middle/High School Division · Solo entry · Theme: Tech for Student & Community Life**

Live demo: **https://holdon.ksmade.xyz**

HoldOn is a **browser-only 2-way scam-call practice simulator** for students and family drills. It helps students rehearse scholarship, fee, bank, and parcel pressure calls themselves—and run safe practice drills with parents and grandparents—watching both the caller's tactics and their own replies before a real scam call ever happens.

- **Zero backend, zero login, zero analytics, and zero cloud AI API calls.** Everything is static files and deterministic local TypeScript rules.
- **No live cellular call interception.** Web browsers cannot tap carrier call audio; HoldOn is a pre-call practice and family-drill tool, not background call monitoring.
- **Exact scope today:** 3 scripted **English** audio drills with 12 bundled MP3 clips, plus a **Live Test** sandbox that analyzes **English, Romanized Hinglish, and Devanagari Hindi** text locally in the browser.

## Why both sides matter (what makes it different)

Most scam-awareness tools only warn about the caller. HoldOn scores both halves of the conversation:

- **Caller tactics — `scoreTurn`** flags Authority, Urgency, Isolation, and Info harvesting in English, Hinglish, and Devanagari Hindi caller lines, then raises risk across turns as tactics repeat and combine.
- **Your replies — `analyzeUserReply`** distinguishes **direct leaks** (`direct_leak` → `exposed`), **impending compliance** (`impending_compliance` → `risky`), **safe defenses** (`safe_defense` → `safe`), and `neutral` replies. It highlights the exact risky phrase and suggests calm pushback.
- **Recovery after practice:** the post-call breakdown shows highlighted transcripts, the exact info shared, and official reporting links for the **US** ([reportfraud.ftc.gov](https://reportfraud.ftc.gov)) and **India** (National Cyber Crime Portal, helpline **1930**, [cybercrime.gov.in](https://cybercrime.gov.in)).

The three bundled drills are **SafeHarbor Bank** (fake fraud department freeze threat), **SwiftShip Courier** (customs parcel transfer to Officer Khan), and **Student Aid Office** (expiring grant fee and card-detail request). Each has four scripted caller turns and branching reply choices.

## Architecture & engine design

The engine lives in `src/engine/` as small, pure TypeScript modules with no network calls or runtime dependencies:

| File | Role |
|---|---|
| `types.ts` | Shared public types: `TacticTag`, `ConceptId`, `SignalMatch`, `TurnScoreResult`, `UserReplyAnalysis`, language tags, and engine context. |
| `normalize.ts` | 1:1 UTF-16 **length-preserving** normalization, language detection, safe-clause masking, and anchored Hinglish/Devanagari pattern helpers. |
| `concepts.ts` | Compositional concept extractors, tactic awarding, local benign dampeners, and protective-advisory clause suppression. |
| `callerEngine.ts` | `scoreTurn` and highlight slicing: legacy tactic rules + compositional concepts merged into one per-turn tactic budget. |
| `userReply.ts` | `analyzeUserReply`, mistake-span splitting, and `suggestNextReplies` for the victim side. |
| `riskEngine.ts` | Backward-compatible public facade re-exporting the engine API and constants. |

Key engineering choices:

- **Exact offsets with no index remapping:** normalization changes case, quotes, dashes, Devanagari digits, and spaces **without changing UTF-16 string length**, so regex `start`/`end` offsets map 1:1 back to the original text for inline `<mark>` highlighting.
- **Unicode-safe boundaries for Devanagari Hindi:** matching uses explicit Unicode-aware boundary lookarounds instead of ASCII-only `\b`, so Hindi clauses match reliably without breaking offsets.
- **Unified per-turn tactic budget:** each tactic (`Authority`, `Urgency`, `Isolation`, `Info harvesting`) scores at most once per turn; repeated tactics add `+5`, and risk is clamped to `5–99` with bands Low `5–29`, Caution `30–64`, High `65–99`. Compositional **synergy bonuses** only fire on genuine multi-concept patterns, while local **benign dampeners** and protective-advisory masking suppress false hits on safe warnings and conditionals.
- **Opt-in multi-turn concept memory:** callers can pass `{ previousConceptIds }` as the fourth argument to `scoreTurn(...)` and store `result.nextConceptIds`. This is wired through `src/App.tsx` (clicked calls) and `src/components/LiveTestDrawer.tsx` (sandbox session), and resets with each new call or session.
- **Three-layer victim analyzer:** safe negations are masked first, then replies resolve to `direct_leak` (`exposed`), `impending_compliance` (`risky`), `safe_defense` (`safe`), or `neutral`, with exact highlighted mistake spans.

**Live Test quick presets:** one-click chips let judges and students test the engine without typing: 4 caller probes (paraphrased OTP in English, family bail in English, student UPI in Hinglish, bank OTP in Devanagari Hindi), 1 benign lookalike, and 1 risky victim reply. Typed text stays local; optional browser speech recognition only runs when the browser exposes strictly on-device recognition (`processLocally = true`) and otherwise fails closed to typing.

**Design system:** light-first Google Material 3 Expressive UI documented in [DESIGN.md](DESIGN.md): `#F0F4F9` canvas, white cards, `#E9EEF6` pills, Google Sans + Nunito, `tabular-nums`, zero-border surfaces, 48px+ touch targets, Desktop Split View with a Mobile view toggle, and opt-in dark mode saved under `app-theme` in `localStorage`.

## Benchmarks & measured accuracy (honest reporting)

Both suites are deterministic and run against the public engine facade. The dev suite (`scripts/benchmark-cases.mjs`) is **AI-authored** and was used for calibration. The 40-case blind holdout (`scripts/holdout-cases.mjs`) was **written externally with zero engine tuning**.

### 200-case Dev Suite (`scripts/benchmark-cases.mjs`, AI-authored)

100 caller scams, 40 victim replies, and 60 tricky benign callers.

| Metric | Raw Baseline (pre-calibration) | Calibrated |
|---|---:|---:|
| Caller Recall | 79.0% (79/100) | 100.0% (100/100) |
| Caller Miss Rate | 21.0% (21/100) | 0.0% (0/100) |
| Caller False-Alarm Rate (FPR) | 20.0% (12/60) | 0.0% (0/60) |
| Caller Precision / F1 | 86.8% / 82.7% | 100.0% / 100.0% |
| Strict-High Catch Rate (≥ 65) | 14.0% (14/100) | 66.0% (66/100) |
| Victim Verdict Accuracy | 72.5% (29/40) | 100.0% (40/40) |
| Victim Leak Catch / Compliance / Safe / Neutral | 11/12, 6/12, 6/10, 6/6 | 12/12, 12/12, 10/10, 6/6 |
| Victim FPR (safe + neutral) | 12.5% (2/16) | 0.0% (0/16) |

### 40-case Unseen Blind Holdout (`scripts/holdout-cases.mjs`, externally authored, zero engine tuning)

20 caller scams, 10 victim replies, and 10 tricky benign callers.

| Metric | Result |
|---|---:|
| Caller Recall | 80.0% (16/20) |
| Caller Miss Rate | 20.0% (4/20) |
| Caller False-Alarm Rate (FPR) | 20.0% (2/10) |
| Caller Precision / F1 | 88.9% / 84.2% |
| Strict-High Catch Rate (≥ 65) | 40.0% (8/20) |
| Victim Verdict Accuracy | 70.0% (7/10) |
| Victim Leak Catch | 3/3 (100.0%) |
| Victim Compliance | 2/4 (50.0%) |
| Victim Safe Defense | 1/2 (50.0%) |
| Victim Neutral | 1/1 (100.0%) |
| Victim FPR (safe + neutral) | 0.0% (0/3) |
| Dangerous Misses (exposed/risky → neutral/safe) | 2 |

> **Honesty note:** The calibrated 100%/0% dev-suite score reflects tuning against those 200 known categories—it is **in-distribution fit, not real-world accuracy**. The 40-case blind holdout is a small, AI-authored sample and is a better indicator of generalization, but it still needs testing against 50+ messages written by real independent humans. Do not read the dev-suite numbers as proof of real-world performance.

### What the blind holdout actually missed

Running `npm run benchmark:holdout` surfaces these exact failures:

**4 missed caller scams:**

- `holdout-caller-04` (`student_community`, score 20, Low): Prof. Verma's assistant asking for two ₹2,000 Amazon vouchers urgently "for guest speakers" and claim codes sent over.
- `holdout-caller-08` (`family_emergency`, score 5, Low): "Nani" broken-nose bail story asking to wire $900 to a public defender and "promise you won't breathe a word to Mom."
- `holdout-caller-15` (`hinglish_scams`, score 5, Low): Hinglish credit-card limit increase asking the victim to read out the "chhe number ka message."
- `holdout-caller-17` (`hindi_devanagari_scams`, score 20, Low): Hindi customs-officer parcel arrest threat demanding ₹50,000 and "फोन बिल्कुल मत काटना."

**2 benign caller false alarms:**

- `holdout-benign-03` (`benign_delivery_tracking`, score 35, Caution): conditional Swiggy delivery notice telling the user to share the 4-digit delivery PIN only when the food arrives.
- `holdout-benign-07` (`benign_security_notices`, score 35, Caution): Hinglish SBI security notice saying the bank never asks for PIN, CVV, or OTP (`"nahi poochte"`).

**3 victim verdict misses (2 dangerous):**

- `holdout-victim-04` (expected `risky`, got `neutral`, dangerous miss): "Alright, stay on the line, I'm heading to CVS to pick up those Steam cards."
- `holdout-victim-06` (expected `risky`, got `neutral`, dangerous miss): Hinglish GPay "approve" + PIN compliance line.
- `holdout-victim-09` (expected `safe`, got `neutral`): Hinglish "let me check with my dad first, I'm not sending anything right now."

## Known limitations

- **Practice simulator, not live carrier call interception.** Browsers cannot intercept cellular call audio; HoldOn is built for pre-call practice and family drills, not silent background call monitoring.
- **Deterministic rule engine, no cloud LLM.** Unseen idioms (e.g., "won't breathe a word"), word-digits (e.g., `"chhe number"`), rare Hinglish word orders, and conditional safe PIN notices can still slip past or trigger caution alerts.
- **Scripted audio is English-only.** The 3 bundled voice scenarios are in English; Hinglish and Devanagari Hindi work in Live Test text input.
- **Synthetic test data.** Both benchmark suites are AI-authored synthetic probes, not yet validated on independent human-written call transcripts or classroom usability trials.

## Local setup & verification commands

Requires Node.js `20.19+` or `22.12+` for Vite; Node `24` is recommended because the benchmark runner uses native TypeScript type stripping.

```bash
npm install
npm run dev
npm run build
```

Run all verification and benchmarks:

```bash
npm run verify          # 27 engine checks + 12 scenario checks + 200-case dev benchmark
npm run benchmark       # 200-case dev suite (add --json for machine-readable output)
npm run benchmark:holdout  # 40-case untouched blind holdout (add --json for output)
bash scripts/audit-design.sh  # M3 design audit, icons, engine, scenarios, and audio checks
```

Other useful commands:

```bash
npm run preview
```

`scripts/audit-design.sh` enforces the zero-border M3 rules, token usage, no raw hex drift, 12 bundled MP3 clips, `scripts/verify-icons.mjs` (16 `AppIcon` intents), `scripts/verify-engine.mjs`, and `scripts/verify-scenarios.mjs`.

## AI disclosure & division compliance

**Division:** Cosmo Hacks 2026 — **Middle/High School Division**, solo entry.

**Runtime honesty disclosure:**

> Browser-only practice simulator · AI-generated English voice drills · Local rule scoring in English, Hinglish, and Devanagari Hindi · No audio or text sent to any server.

Scenario voices are pre-generated audio files served statically from `public/audio/`. The app has no backend and makes no network calls to application servers. The optional Live Test uses the browser's on-device speech recognition API (`processLocally = true`) when the browser provides it; if that API is missing, unsupported, or denied, the modal stays fail-closed and falls back to typed input.

**AI-assisted development disclosure:**

This project was built for **Cosmo Hacks 2026** with AI-assisted development. AI coding assistants helped scaffold the React + Vite + TypeScript app, draft and refactor UI components and styles, author the deterministic local rule engine and verification scripts, author the 200-case synthetic dev benchmark suite and calibrate the engine against it, and prepare the scripted scenario copy and AI-generated voice clips. The 40-case blind holdout was authored separately with zero engine tuning. All code was reviewed and verified locally by the team, and the shipped app performs deterministic local rule scoring — no generative AI model or remote inference runs at runtime.

## Tech stack & project structure

Versions mirror `package.json`:

- **React** `^19.3.1` + **React DOM** `^19.3.1`
- **TypeScript** `^7.1.2` (`tsc --noEmit` runs in `npm run build`)
- **Vite** `^8.4.6` + `@vitejs/plugin-react` `^6.4.0`
- **Tailwind CSS** `^4.3.5` via `@tailwindcss/vite` `^4.3.5`
- **@withicons/react** `0.7.3` (pinned exact)
- **No backend, database, auth, or analytics SDK.**

```text
index.html                  page shell, metadata, fonts, favicon link
public/favicon.svg          HoldOn brand mark
public/audio/               static scenario audio (12 MP3 files across 3 scenarios)
src/
  App.tsx                   call state machine, concept memory, and page layout
  index.css                 theme tokens and base styles
  components/
    AppIcon.tsx             typed line icon wrapper
    CoachingPanel.tsx       desktop coaching and post-call breakdown
    HoldOnLogo.tsx          themed inline brand mark
    LiveTestDrawer.tsx      local speech/typed Live Test sandbox + quick presets
    PhoneStage.tsx          simulated phone, compact screen, call controls
    HowItWorksSections.tsx  honest scope, architecture, and measured accuracy
    TopBar.tsx              brand, scenario picker, theme toggle, menu
    ui.tsx                  shared UI helpers and theme hook
  config/app.ts             app name, disclosure copy, reporting links
  data/scenarios.ts         scenario definitions and public choice shuffling
  engine/
    types.ts                shared engine types and public result shapes
    normalize.ts            length-preserving normalization and safe-clause masking
    concepts.ts             compositional concepts, dampeners, Unicode boundaries
    callerEngine.ts         scoreTurn, tactic budget, synergy, nextConceptIds
    userReply.ts            analyzeUserReply, mistake spans, reply suggestions
    riskEngine.ts           backward-compatible public facade
  hooks/useCallAudio.ts     audio playback and fallback timing
scripts/
  verify-engine.mjs         27 engine checks
  verify-scenarios.mjs      12 scenario checks
  benchmark-cases.mjs       200-case dev benchmark dataset
  benchmark-engine.mjs      benchmark runner (--json, --holdout)
  holdout-cases.mjs         40-case untouched blind holdout dataset
  audit-design.sh           design and contract audit
  verify-icons.mjs          16 icon intent checks
  generate-audio.mjs        audio generation helper
DESIGN.md                   design specification and live UI contracts
```

## Deployment

The app is a static SPA served from `dist/` (live at **https://holdon.ksmade.xyz**). `vercel.json` rewrites all routes to `/index.html` so refreshing never 404s.

## Disclaimer

HoldOn is a practice tool, not legal or financial advice. Scenario calls are fictional and voiced by AI-generated audio. If you think a real call is a scam, hang up and contact the organization through a number you look up yourself, then report it through the official channels linked in the app.

## License

Released under the [MIT License](LICENSE).
