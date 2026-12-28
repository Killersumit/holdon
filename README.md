# HoldOn

HoldOn is a local scam call coach that helps everyday callers, including older adults, pause and spot phone scam pressure tactics before money or personal details are shared. Everything runs in the browser: no backend, no login, and no audio or text uploaded anywhere.

## Why HoldOn

Phone scams rely on speed, authority, and urgency. People who are not tech-savvy are often the most targeted, and they rarely get a safe place to rehearse the moment before it happens. HoldOn gives them that practice: scripted voice calls play on the device, replies are chosen at each turn, and deterministic local rules explain the pressure tactics as they appear. Nothing leaves the browser.

## Features

- **Three branching voice scenarios** with four turns each and scripted caller audio:
  - SafeHarbor Bank — a fake fraud department threatens an account freeze unless you act now.
  - SwiftShip Courier — a parcel held at customs, with a transfer to Officer Khan demanding ID or a UPI fee.
  - Student Aid Office — a grant that expires today unless you pay a processing fee and share card details.
- **Deterministic local `scoreTurn` engine** — base score `5`, clamped to `5–99`, with fixed weights for Authority, Urgency, Isolation, and Info harvesting. Each tactic is scored at most once per turn, repeated tactics add `+5`, and a safe anti-scam warning filter masks phrases such as "never share your OTP" before matching. Risk bands: Low `5–29`, Caution `30–64`, High `65–99`.
- **Consent-first UX** — starting a new call asks "Do you know this caller?" before analysis, lets you pause and resume protection at any time, keeps a sticky exposed-info warning visible when you have shared sensitive details, and adds a confirmation gate before marking a high-risk caller as safe.
- **Split view, mobile preview, and real mobile layout** — the desktop split view pairs the phone with a live coaching panel; Mobile preview collapses to the in-phone coaching UI; below `lg` the app renders the compact mobile call screen directly.
- **Live test modal** — practice with your own words through the browser's on-device Web Speech API when available, or type text directly. It fails closed: if browser speech recognition is unavailable or denied, no audio is captured and typed practice still works.
- **Post-call breakdown and reporting** — full transcript with highlighted risky phrases, the exact info you shared, and reporting links for the US (FTC) and India (National Cyber Crime Portal, 1930).
- **Light and dark themes** — light is the default; dark mode is opt-in and saved under `app-theme` in `localStorage`.

## Tech stack

Versions mirror `package.json`:

- **React** `^19.3.1` + **React DOM** `^19.3.1` — UI and state.
- **TypeScript** `^7.1.2` — strict type checking (`tsc --noEmit` runs as part of the build).
- **Vite** `^8.4.6` with `@vitejs/plugin-react` `^6.4.0` — dev server and production bundling.
- **Tailwind CSS** `^4.3.5` via `@tailwindcss/vite` `^4.3.5` — styling with CSS custom-property theme tokens.
- **@withicons/react** `0.7.3` (pinned exact) — line icon set.
- **No backend, database, auth, or analytics SDK.** Scenario audio is static and local scoring is pure TypeScript.

## Honest disclosure

> AI-generated voice · Scripted transcript, live local rule scoring · No audio or text sent to our servers.

Scenario voices are pre-generated audio files served statically from `public/audio/`. The app has no backend and makes no network calls to application servers. The optional Live test uses the browser's on-device speech recognition API (`processLocally = true`) when the browser provides it; if that API is missing, unsupported, or denied, the modal stays fail-closed and falls back to typed input.

## AI-assisted development disclosure

This project was built for **Cosmo Hacks 2026** with AI-assisted development. AI coding assistants helped scaffold the React + Vite + TypeScript app, draft and refactor UI components and styles, author the deterministic local rule engine and verification scripts, and prepare the scripted scenario copy and AI-generated voice clips. All code was reviewed and verified locally by the team, and the shipped app performs deterministic local rule scoring — no generative AI model or remote inference runs at runtime.

## Local setup and verification

Requires Node.js `20.19+` or `22.12+` (Node `24` is recommended for the verification scripts).

```bash
npm install
npm run dev
```

Run the design audit and engine checks:

```bash
bash scripts/audit-design.sh
```

The audit enforces the zero-border M3 rules, token usage, and no raw hex drift, then runs:

- `scripts/verify-icons.mjs` — checks all 16 `AppIcon` intents.
- `scripts/verify-engine.mjs` — checks scoring weights, safe-clause masking, repeat handling, clamping, bands, and highlight reconstruction.
- `scripts/verify-scenarios.mjs` — checks scenario structure, branching, public choice projection, and score trajectories.

Build for production and preview the built bundle locally:

```bash
npm run build
npm run preview
```

## Deployment

The app is a static SPA. Deploy the repository to Vercel (or any static host) and serve the generated `dist/` directory. `vercel.json` rewrites all routes to `/index.html` so refreshing the page never 404s.

## Next steps (native)

A browser web app cannot intercept live carrier calls. A native Android or iOS version would pair this same local UI and rule engine with on-device speech-to-text and a lightweight quantized classifier, so live calls could be scored entirely on the phone without sending audio or text to a server.

## Project structure

```text
index.html                  page shell, metadata, fonts, favicon link
public/favicon.svg          HoldOn brand mark
public/audio/               static scenario audio (12 MP3 files)
src/
  App.tsx                   call state machine and page layout
  index.css                 theme tokens and base styles
  components/
    AppIcon.tsx             typed line icon wrapper
    CoachingPanel.tsx       desktop coaching and post-call breakdown
    HoldOnLogo.tsx          themed inline brand mark
    LiveTestDrawer.tsx      local speech and typed Live test modal
    PhoneStage.tsx          simulated phone, compact screen, call controls
    TopBar.tsx              brand, scenario picker, theme toggle, menu
    ui.tsx                  shared UI helpers and theme hook
  config/app.ts             app name, disclosure copy, reporting links
  data/scenarios.ts         scenario definitions and public choice shuffling
  engine/riskEngine.ts      local scoring and highlighted transcript segments
  hooks/useCallAudio.ts     audio playback and fallback timing
scripts/                    design audit and verification scripts
DESIGN.md                   design specification and live UI contracts
```

## Design

The interface follows Material 3 Expressive guidance: soft tonal surfaces, zero borders on UI, sentence-case copy, generous touch targets, visible keyboard focus rings, and reduced-motion support. Full tokens, typography, spacing, and component contracts live in [DESIGN.md](DESIGN.md).

## Disclaimer

HoldOn is a practice tool, not legal or financial advice. Scenario calls are fictional and voiced by AI-generated audio. If you think a real call is a scam, hang up and contact the organization through a number you look up yourself, then report it through the official channels linked in the app.

## License

Released under the [MIT License](LICENSE).
