# DESIGN.md — Call Coach UI Specification

> Audited against the current repository code: `index.html`, `src/index.css`, `src/App.tsx`, `src/components/ui.tsx`, `src/components/TopBar.tsx`, `src/components/PhoneStage.tsx`, `src/components/CoachingPanel.tsx`, `src/components/AppIcon.tsx`, `src/config/app.ts`, and the UI-facing exports of `src/engine/riskEngine.ts` and `src/data/scenarios.ts`.
>
> Documentation only. Do not edit application source files when syncing this spec. Known leftover mismatches in code are logged in §8.

---

## 1. Product Audience & Design Principles

- **Audience:** everyday callers, including older adults who may not be tech-savvy. The UI must stay calm, readable, and trustworthy under stress: clear type hierarchy, generous touch targets, short plain-language labels, and obvious next actions.
- **Calm, trustworthy, low-clutter:** soft tonal containers with crisp ink; no neon glow, no dashboard noise, no bouncing or attention-seeking animations. The app name is `HoldOn` from `src/config/app.ts` (`APP_NAME`, also `<title>HoldOn — Local Scam Call Coach</title>` in `index.html`).
- **Strict light-mode default:**
  - `:root` declares `color-scheme: light;`.
  - Dark mode activates only through the `.dark` class on `document.documentElement`, toggled by `useTheme()` in `src/components/ui.tsx`.
  - `useTheme()` reads `localStorage` key `app-theme`. Only the exact stored value `'dark'` starts in dark mode; missing key, any other value, storage error, or `window === undefined` all start in `'light'`.
  - `useTheme()` writes the current theme back to `app-theme` and toggles `document.documentElement.classList.toggle('dark', theme === 'dark')`.
  - There is **no** `prefers-color-scheme` auto-dark rule. Do not add one.
- **Sentence case only:** headings, buttons, pills, labels, and helper copy are sentence case. Never use ALL-CAPS labels or `uppercase` / `tracking-wide` / `tracking-wider` / `tracking-widest` utilities (the audit script enforces this). Natural acronyms/proper nouns in copy (US, India, UPI, PIN, CVV, Aadhaar) are data, not styling.
- **No emoji UI icons:** functional icons come only from `AppIcon` (line-style `@withicons/react`, §7). Inline SVGs are limited to existing decorative geometry: chevrons/arrows, status-bar signal/battery, the M3 scallop badge, the M3 clover avatar, and the pulsing live-caption dot.
- **No truncated reply text:** reply choices must render the full `PublicChoice.text` string. Never add `truncate`, `line-clamp-*`, or ellipsis to reply copy. (The compact caller **name** alone uses `truncate`.)
- **Never leak internal choice metadata:** the only shape UI components may render is `PublicChoice = { id: string; text: string }`. Internal scenario metadata (`nextTurnId`, `exposes`, `endsSafely`, `outcomeNote`) is stripped by `getShuffledPublicChoices()` and must never reach choice JSX, props, ARIA labels, titles, or `data-*` attributes. `App` consumes that metadata only after a choice is selected, to drive branching and the post-call breakdown (exposed-items warning + outcome summary).
- **You are in control:** consent/known-caller choices are always visible in the call UI; analysis can be paused and resumed; the phone never claims to listen or send audio/text to servers. Copy is explicit: `Scripted transcript, live local rule scoring.` and `Local rules only · Nothing sent to servers`.
- **Accessibility:** keyboard focus uses the blue focus ring (§4); stateful controls expose `aria-pressed`, `aria-expanded`, `aria-haspopup`, `aria-live="polite"` where content updates, and menus close on outside pointerdown or `Escape`.

---

## 2. Color Tokens (Light & Dark)

All theme tokens live in `src/index.css`. Dark styling uses Tailwind v4's class variant declared as:

```css
@custom-variant dark (&:where(.dark, .dark *));
```

`body` applies `background-color: var(--bg-canvas); color: var(--text-primary); font-family: 'Google Sans', system-ui, -apple-system, sans-serif;`.

### 2.1 Exact `:root` block (light default)

```css
:root {
  color-scheme: light;

  --bg-canvas: #F0F4F9;
  --bg-surface: #FFFFFF;
  --bg-pill: #E9EEF6;
  --text-primary: #1F1F1F;
  --text-secondary: #444746;

  --blue-container: #D3E3FD;
  --blue-ink: #041E49;
  --blue-solid: #0B57D0;
  --blue-solid-ink: #FFFFFF;
  --green-container: #C4EED0;
  --green-ink: #072711;
  --green-solid: #146C2E;
  --red-container: #F9DEDC;
  --red-ink: #410E0B;
  --red-solid: #B3261E;
  --red-solid-ink: #FFFFFF;
  --caution-container: #FEF0C7;
  --caution-ink: #5C3C00;

  /* Compatibility aliases for inner components not redesigned in Pass 1. */
  --bg-island: var(--bg-surface);
  --bg-slot: var(--bg-pill);
  --bg-slot-hover: #DDE5F0;
  --bg-accent-subtle: var(--blue-container);
  --text-muted: #747775;
  --accent-primary: var(--green-solid);
  --accent-bg: var(--blue-solid);
  --accent-fg: #FFFFFF;
  --status-up: var(--green-solid);
  --status-warn: #F9AB00;
  --status-down: var(--red-solid);
  --status-down-fg: #FFFFFF;
}
```

### 2.2 Exact `.dark` block

```css
.dark {
  color-scheme: dark;

  --bg-canvas: #131314;
  --bg-surface: #1E1F20;
  --bg-pill: #282A2C;
  --text-primary: #E3E3E3;
  --text-secondary: #C4C7C5;

  --blue-container: #004A77;
  --blue-ink: #C2E7FF;
  --blue-solid: #A8C7FA;
  --blue-solid-ink: #062E6F;
  --green-container: #0F5223;
  --green-ink: #C4EED0;
  --green-solid: #6DD58C;
  --red-container: #8C1D18;
  --red-ink: #F9DEDC;
  --red-solid: #F2B8B5;
  --red-solid-ink: #601410;
  --caution-container: #4A3200;
  --caution-ink: #FDE293;

  --bg-slot-hover: #33373B;
  --text-muted: #9AA0A6;
  --accent-fg: #0B1F33;
  --status-warn: #FDD663;
  --status-down-fg: #410E0B;
}
```

The `.dark` block redeclares only the variables shown above. Aliases defined once in `:root` through `var(...)` resolve against the active theme automatically (for example `--bg-island` resolves to `#1E1F20` in dark, `--bg-slot` to `#282A2C`, `--bg-accent-subtle` to `#004A77`, `--accent-primary`/`--status-up` to `#6DD58C`, `--accent-bg` to `#A8C7FA`, `--status-down` to `#F2B8B5`).

### 2.3 Neutral surface roles

| Token | Light | Dark | Actual usage in code |
|---|---|---|---|
| `--bg-canvas` | `#F0F4F9` | `#131314` | Page canvas, phone screen interior, `CoachingPanel` inset cards (`rounded-[24px]`), neutral reply rows, secondary buttons |
| `--bg-surface` | `#FFFFFF` | `#1E1F20` | Right coaching card, phone in-call cards/dock, compact reply stack, popovers, `How it works` card, settled surfaces/overlays (dialer tiles use `--bg-canvas`) |
| `--bg-pill` | `#E9EEF6` | `#282A2C` | Consent "Yes, I know them" pill, compact overflow chip, `How it works` step cards; hover fill for neutral buttons (`hover:bg-[var(--bg-pill)]`) |
| `--text-primary` | `#1F1F1F` | `#E3E3E3` | Headings, caller name, primary copy, active controls |
| `--text-secondary` | `#444746` | `#C4C7C5` | Meta rows, labels, tips, captions, status bar, meaningful muted copy |

### 2.4 Functional colors (container + ink + solid)

| Role | Light container | Light ink | Light solid | Dark container | Dark ink | Dark solid |
|---|---|---|---|---|---|---|
| Blue — primary actions, active pills, selected menu item, hover targets | `#D3E3FD` | `#041E49` | `#0B57D0` | `#004A77` | `#C2E7FF` | `#A8C7FA` |
| Green — Low risk band, safe outcome, protected state | `#C4EED0` | `#072711` | `#146C2E` | `#0F5223` | `#C4EED0` | `#6DD58C` |
| Red — High risk band, End call, flagged phrases, exposed-info warning | `#F9DEDC` | `#410E0B` | `#B3261E` | `#8C1D18` | `#F9DEDC` | `#F2B8B5` |
| Caution — Caution risk band, high-risk known-person confirmation | `#FEF0C7` | `#5C3C00` | — (not defined) | `#4A3200` | `#FDE293` | — |

Caution is **not optional** in the current UI: `--caution-container` / `--caution-ink` drive the Caution band's scallop badge and label (`CoachingPanel.tsx`), the compact Caution glance card (`PhoneStage.tsx`), the post-call Caution verdict, and the "Are you sure?" confirmation bars.

### 2.5 Solid-button ink tokens (exact)

| Token | Light | Dark | Used by |
|---|---|---|---|
| `--blue-solid-ink` | `#FFFFFF` | `#062E6F` | Text/icons on `--blue-solid` buttons: "Answer simulated call", "No, analyze call", "Start again", "Yes, mark safe", compact confirm, and the desktop reply arrow badge on hover (`group-hover:bg-[var(--blue-solid)] group-hover:text-[var(--blue-solid-ink)]`) |
| `--red-solid-ink` | `#FFFFFF` | `#601410` | Text/icons on `--red-solid` End call buttons (phone dock, compact dock, and desktop high-risk `End call` state) |

Active/selected pills use the container + ink pair (`bg-[var(--blue-container)] text-[var(--blue-ink)]`), never the solid pair. High-risk `End call` switches from `bg-[var(--red-container)] text-[var(--red-ink)]` (below 65) to `bg-[var(--red-solid)] text-[var(--red-solid-ink)]` (score ≥ 65).

### 2.6 90% neutral / 10% purposeful color rule

Keep roughly **90%** of any view on neutral tokens (`--bg-canvas`, `--bg-surface`, `--bg-pill`, `--text-primary`, `--text-secondary`). Reserve the blue/green/caution/red containers, inks, and solids for the **10%** that needs meaning or action: primary/active controls, risk band badges and glance surfaces, flagged phrases, exposed-info warnings, and End call. Do not fill neutral chat rows, entire panels, or large backgrounds with saturated color.

Hard bans (enforced by `scripts/audit-design.sh`):
- No raw Tailwind palette backgrounds such as `bg-white`, `bg-gray-*`, `bg-slate-*`, `bg-zinc-*`, `bg-neutral-*`.
- No raw hex colors in `src/components`/`src/App.tsx` except the Pixel bezel/punch-hole `#1A1C1E`; shadows are the existing literal `rgba(...)` values listed in §4/§5.
- No drifted near-duplicate hexes (`#111311`, `#F2F4F2`, `#2D6A4F`, `#5E6660`, `#1E211F`, `#9BA1A6`, `#5A6065`).

### 2.7 Risk band → color mapping (from current code)

| Band | Score range | `CoachingPanel` badge/caption | Compact glance card | Post-call verdict |
|---|---|---|---|---|
| Low | 5–29 (`< 30`) | badge `--green-container` / icon `--green-ink`; caption `--green-solid`; icon `shield` | card `--bg-surface` / `--text-primary`; headline `--green-solid`; badge `--green-container`; icon ink `--green-ink`; icon `shield` | `You stayed safe` uses green container/ink (`shield`); otherwise `Call ended` uses blue container/ink (`phoneOff`) |
| Caution | 30–64 (`>= 30`, `< 65`) | badge `--caution-container` / icon `--caution-ink`; caption `--caution-ink`; icon `alertTriangle` | card `--caution-container` / `--caution-ink`; badge `--bg-surface`; icon ink `--caution-ink`; icon `alertTriangle` | `Call ended` uses caution container/ink (`alertTriangle`) |
| High | 65–99 (`>= 65`) | badge `--red-container` / icon `--red-ink`; caption `--red-solid`; icon `shieldAlert` | card `--red-container` / `--red-ink`; badge `--bg-surface`; icon ink `--red-ink`; icon `shieldAlert` | Shared info wins: `Review what was shared` uses red container/ink (`shieldAlert`) |

### 2.8 Compatibility aliases still present in `src/index.css` (legacy; not used in current TSX)

These remain in CSS for legacy inner components and must not be used by new UI. `.slot-risky` and `.slot-caution` are defined as `color-mix(in srgb, ...)`: risky is 10% of `--status-down` over `--bg-slot` in light and 14% in dark; caution is 16% of `--status-warn` over `--bg-slot` in light and 14% in dark. The autofill rule uses `-webkit-box-shadow: 0 0 0 1000px var(--bg-slot) inset`. See §8 for cleanup status.

| Alias | Definition / resolved value |
|---|---|
| `--bg-island` | `var(--bg-surface)` → `#FFFFFF` / `#1E1F20` |
| `--bg-slot` | `var(--bg-pill)` → `#E9EEF6` / `#282A2C` |
| `--bg-slot-hover` | `#DDE5F0` / `#33373B` |
| `--bg-accent-subtle` | `var(--blue-container)` → `#D3E3FD` / `#004A77` |
| `--text-muted` | `#747775` / `#9AA0A6` |
| `--accent-primary` | `var(--green-solid)` → `#146C2E` / `#6DD58C` |
| `--accent-bg` | `var(--blue-solid)` → `#0B57D0` / `#A8C7FA` |
| `--accent-fg` | `#FFFFFF` / `#0B1F33` |
| `--status-up` | `var(--green-solid)` → `#146C2E` / `#6DD58C` |
| `--status-warn` | `#F9AB00` / `#FDD663` |
| `--status-down` | `var(--red-solid)` → `#B3261E` / `#F2B8B5` |
| `--status-down-fg` | `#FFFFFF` / `#410E0B` |

Legacy CSS utility classes also still exist in `src/index.css`: `.surface-canvas`, `.surface-island`, `.surface-slot`, `.surface-slot-interactive` (hover/focus-within uses `--bg-slot-hover`), `.slot-risky`, `.slot-caution`, `.spinner`, `.font-coach`, `.metric-num`. None are referenced by current TSX; see §8.

---

## 3. Typography

### 3.1 Font loading (exact `index.html`)

```html
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link
  href="https://fonts.googleapis.com/css2?family=Google+Sans:wght@400;500;600;700&family=Nunito:wght@400;500;600;700&display=swap"
  rel="stylesheet"
/>
```

Both families request weights **400, 500, 600, 700**. `<title>` is `HoldOn — Local Scam Call Coach`.

### 3.2 Font roles & exact utility classes

| Role | Family | Exact implementation |
|---|---|---|
| Default UI (headings, buttons, labels, pills, input-free chrome) | `Google Sans` | `body { font-family: 'Google Sans', system-ui, -apple-system, sans-serif; }` |
| Coaching voice (tips, reply copy, transcripts, verdict summaries, "How it works" prose) | `Nunito` | `.font-coaching { font-family: 'Nunito', system-ui, sans-serif; }` |
| Numbers (risk score, timer, turn counter, step number, status-bar time, compact glance score, post-call timer) | inherited | `.tabular-nums { font-variant-numeric: tabular-nums; }` |

- Live utility names are **`.font-coaching`** and **`.tabular-nums`**.
- `.font-coach` and `.metric-num` remain in `src/index.css` only as compatibility aliases (same declarations); they are not used in current TSX and must not be used in new work. See §8.
- `.font-coaching` is used on: `CoachingPanel` pending copy (`14px`), coaching tip (`13.5px`), desktop reply text (`13.5px`), post-call verdict summary (`13px`), transcript lines (`13px`), exposed-items list, `PhoneStage` compact tip drawer (`12px`), compact verdict summary (`11px`), compact transcript lines (`11.5px`), compact exposed-items list, compact reply text (`12px`), and the `How it works` body (`15px`).

### 3.3 Live type scale (exact sizes from code)

**Chrome / TopBar / How it works**

| Element | Classes / measured style |
|---|---|
| App name | `text-[17px] font-semibold tracking-[-0.02em]` |
| TopBar pills (scenario, Live test) | `text-[13px] font-medium` |
| TopBar popover items | `text-[14px] font-medium`; scenario caret `text-[11px]` |
| `How it works` heading | `text-xl` (Tailwind 1.25rem / 20px) `font-semibold` |
| `How it works` disclosure + step prose | `font-coaching text-[15px] leading-relaxed text-[var(--text-secondary)]` |
| Step number badge | `text-[13px] font-semibold tabular-nums` (`h-7 min-w-[28px] rounded-full px-2`) |
| Step title | `text-[15px] font-semibold` |

**Desktop CoachingPanel (`CoachingPanel.tsx`)**

| Element | Classes / measured style |
|---|---|
| "What to do" | `text-[26px] font-bold tracking-[-0.03em] leading-none` |
| "Turn X of Y" | `text-[12.5px] font-medium tabular-nums` |
| Risk score | `text-[34px] font-bold tracking-[-0.04em] leading-none tabular-nums` |
| Band label (`{band} risk`) | `text-[11.5px] font-semibold` |
| Idle card copy | `text-[14.5px] leading-relaxed` |
| Pending heading / copy | `text-[18px] font-semibold tracking-[-0.02em]` / `font-coaching text-[14px] leading-relaxed` |
| Known-state heading | `text-[16px] font-semibold` |
| `Flagged` label / empty text | `text-[11.5px] font-semibold` / `text-[12px]` |
| Flagged chips | `text-[12px] font-semibold` (phrase + `· {tag}` with `opacity-70 font-medium`) |
| Coaching tip | `font-coaching text-[13.5px] leading-[1.55] max-w-[54ch]` |
| `Say next` label | `text-[11.5px] font-semibold` |
| Reply text | `font-coaching text-[13.5px] font-semibold leading-[1.35]` |
| Post-call verdict title / summary | `text-[21px] font-bold tracking-[-0.025em] leading-tight` / `font-coaching text-[13px] leading-[1.5]` |
| Exposed-info box heading / list | `text-[12.5px] font-semibold` / `font-coaching` list |
| `Call transcript` label / speaker | `text-[11.5px] font-semibold` |
| Transcript body + `<mark>` | `font-coaching text-[13px] leading-[1.55]` (`<mark>` adds `font-medium`) |
| `Report it` label / links | `text-[11.5px] font-semibold` / `text-[12px] font-semibold` |
| Confirmation bar copy / buttons | `text-[12.5px]`; buttons `text-[12.5px] font-medium` |
| Bottom action pills (`End call`, `Known person`, `Mobile view`) | `text-[13px]` (`End call`, `Known person`) / `text-[12.5px]` (`Mobile view`) |
| Footer note | `text-[11px]` at `text-[var(--text-secondary)]/80` |

**Desktop PhoneStage (`PhoneStage.tsx`, full screen)**

| Element | Classes / measured style |
|---|---|
| Status-bar time | `text-[10.5px] font-medium tabular-nums` |
| Caller monogram | `text-[18px] font-bold tracking-[-0.02em]` |
| Caller name | `text-[18px] font-bold tracking-[-0.025em] leading-tight` |
| Caller meta + timer | `text-[11.5px] tabular-nums` |
| Idle summary / button | `text-[13.5px] leading-relaxed` / `text-[14px] font-semibold` |
| Consent heading / buttons | `text-[14px] font-semibold` / `text-[13.5px] font-semibold` |
| Live caption header / body | `text-[10.5px] font-semibold` / `text-[13px] leading-[1.45]` |
| Known-state heading / button | `text-[14px] font-semibold` / `text-[13.5px] font-semibold` |
| Ended text / Start again | `text-[13.5px] font-medium tabular-nums` / `text-[13.5px] font-semibold` |
| Dialer tile label | `text-[10.5px] font-semibold` (icon `16`) |
| End call | `text-[13px] font-semibold` (icon `16`) |

**Compact / mobile in-phone mode (`CompactCallScreen`)**

| Element | Classes / measured style |
|---|---|
| Slim caller monogram / name / timer | `text-[10px] font-bold tracking-[-0.02em]` / `text-[13px] font-bold leading-tight truncate` / `text-[11px] tabular-nums` |
| Idle summary / button | `text-[13px] leading-relaxed` / `text-[13px] font-semibold` |
| Consent heading / buttons | `text-[13.5px] font-semibold` / `text-[13px] font-semibold` |
| Glance title / subline | `text-[17px] font-bold tracking-[-0.025em] leading-tight` / `text-[11px] opacity-80` |
| Glance score | `text-[22px] font-bold tracking-[-0.04em] leading-none tabular-nums` |
| Glance chips + overflow pill | `text-[10.5px] font-semibold leading-none` |
| Quick pills (`Caption`, `Tip`, `Known`) | `text-[11px] font-semibold` |
| Confirmation copy / buttons | `text-[11.5px] leading-[1.4]` / `text-[11px] font-semibold` |
| Drawer body (signals/caption/tip) | `text-[12px] leading-[1.4]` (tip drawer also `font-coaching`); signal chips `text-[10.5px] font-semibold` |
| `Practice reply` label | `text-[10.5px] font-semibold` |
| Reply text | `font-coaching text-[12px] font-semibold leading-[1.3]` |
| Known-state heading / button | `text-[13.5px] font-semibold` / `text-[12.5px] font-semibold` |
| Post-call verdict title / summary | `text-[14px] font-bold tracking-[-0.02em] leading-tight` / `font-coaching text-[11px] leading-[1.45]` |
| Post-call boxes / links / Start again | exposed `text-[11.5px]`; transcript label `text-[10.5px]`, body `font-coaching text-[11.5px] leading-[1.5]`; report links `text-[11px] font-semibold`; Start again `text-[12.5px] font-semibold` |
| Compact dialer label / End call | `text-[10px] font-semibold` (icon `14`) / `text-[12.5px] font-semibold` (icon `14`) |

Tracking is used only as negative display tracking as shown (`-0.02em` … `-0.04em`); never positive/wide tracking. Numbers must keep `tabular-nums`.

---

## 4. Shape, Motion & Zero-Border Law

### 4.1 `m3-morph` (exact CSS)

```css
.m3-morph {
  transition: border-radius 240ms cubic-bezier(0.2, 0.9, 0.3, 1.15), background-color 180ms ease, color 180ms ease, transform 180ms cubic-bezier(0.2, 0.9, 0.3, 1.15);
}
```

Applied to pills, dialer tiles, reply rows, the active-press shape morph, and other rounded controls. Standard press morph: `active:rounded-[14px]` on most pills; smaller pills/links use `active:rounded-[12px]`; desktop reply rows add `hover:rounded-[18px] active:rounded-[14px] active:scale-[0.99]`; compact reply rows add `active:rounded-[14px]`; dialer tiles switch from squircle (`rounded-[15px]` desktop, `rounded-[13px]` compact) to `rounded-full` when `active` (Mute pressed), with `active:rounded-[12px]` on press.

### 4.2 `getStackRadius(index, length)` (exact connected-stack corners)

From `src/components/ui.tsx`; used by desktop `Say next` replies and compact `Practice reply` choices:

| Condition | Returned classes |
|---|---|
| `length <= 1` | `rounded-[22px]` |
| `index <= 0` (first) | `rounded-t-[22px] rounded-b-[6px]` |
| `index >= length - 1` (last) | `rounded-t-[6px] rounded-b-[22px]` |
| middle items | `rounded-[6px]` |

### 4.3 `<M3ScallopBadge>` (brand shape for risk / outcome icons)

- Defined in `src/components/ui.tsx`; exported as `M3ScallopBadge({ className?, children? })`.
- Renders a `relative inline-flex w-10 h-10 shrink-0 items-center justify-center` wrapper containing an `aria-hidden` SVG with `viewBox="0 0 48 48"` and an 8-lobe scalloped path (arc radius `5.1`, bounds roughly `8.5–39.5`) filled with `currentColor`.
- Children render above the shape in a `relative z-10 inline-flex items-center justify-center` span.
- Color comes from the `className` token (for example `text-[var(--green-container)]`) and icon ink is set via `AppIcon`'s `className` (for example `text-[var(--green-ink)]`).
- Sizes in use: default `40px` (`w-10 h-10`) in `CoachingPanel` header, desktop/compact post-call verdict, with icon `18px` desktop / `16px` compact; compact glance card overrides to `32px` with `className="w-8! h-8!"` and icon `15px`.

### 4.4 M3 clover / squircle avatar (4-lobe)

- `CLOVER_PATH` is a 4-lobe clover path on `viewBox="0 0 72 72"`, filled with `text-[var(--blue-container)]`.
- Tall caller header renders it at `60px × 60px` with an `18px` bold monogram (`text-[var(--blue-ink)]`, tracking `-0.02em`).
- Compact slim caller row renders it at `32px × 32px` with a `10px` bold monogram.
- Monogram derivation (`getMonogram`): exact override `'SwiftShip Desk' → 'SS'`; single word → first 2 chars uppercase; multiple words → first letter of first two words uppercase.
- Speaker-aware identity (`getDisplayIdentity`): when `callStatus === 'idle'` or the current turn speaker is the scenario caller, show `scenario.callerName` + `scenario.callerNumber`; otherwise (for example `Officer Khan`) show `currentTurn.speakerName` + `currentTurn.speakerRole`.

### 4.5 Zero-Border Law + Pixel hardware bezel (single frame exception)

- **No borders, rings, or divider lines** on cards, buttons, rows, popovers, or stacked items. `border-*`, `ring-*`, `divide-*` utilities are banned on layout/component UI (current audit passes). Separate regions with tonal surface contrast, corner radii, and `gap-*`.
- **Only border-like frame exception — Pixel bezel:** the phone simulator alone uses a matte dark chassis directly on the canvas (no wrapper box/card behind it):
  - `bg-[#1A1C1E] p-[6px] rounded-[38px] shadow-[0_18px_42px_rgba(15,23,42,0.12)]`
  - Inner screen: `rounded-[32px] bg-[var(--bg-canvas)] text-[var(--text-primary)] overflow-hidden`
  - Status bar: `h-7 px-5` with static `9:41`, punch-hole dot `w-2 h-2 rounded-full bg-[#1A1C1E]` centered at `top-2.5` (`left-1/2 -translate-x-1/2`), and inline 14×10 signal bars + 20×10 battery SVG in `currentColor` (`text-[var(--text-secondary)]`).
  - No fake side power/volume buttons are rendered in the current code.
  - On `< sm` (below 640px) the bezel is stripped: `max-sm:bg-transparent max-sm:p-0 max-sm:rounded-[28px] max-sm:shadow-none`; inner screen also `max-sm:rounded-[28px]`. (The status bar and punch-hole dot still render.)
- Inline icon SVGs (chevrons/arrows), the scallop badge, clover avatar, and `<mark>` transcript highlights are shapes/backgrounds, not borders.

### 4.6 Focus-visible rule

- Global CSS in `src/index.css`:

```css
button:focus-visible,
a:focus-visible,
select:focus-visible,
input:focus-visible {
  outline: 2px solid var(--blue-solid);
  outline-offset: 2px;
}
```

- Shared Tailwind constant `FOCUS_RING` in `src/components/ui.tsx` (exact string):

```ts
'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue-solid)]'
```

- Apply `FOCUS_RING` to every interactive control (pills, icon buttons, menu items, cards-as-buttons, links, dialer tiles, drawer triggers). It intentionally does **not** include `outline-none`; keyboard focus must remain visible in `--blue-solid`.

### 4.7 Motion constants & timings

Exports in `src/components/ui.tsx` (currently not imported by any TSX; see §8):

```ts
durationPress = 0.12
durationPanel = 0.2
durationGlide = 0.32
easeEnter = [0.23, 1, 0.32, 1]
easeMove = [0.77, 0, 0.175, 1]
easeDrawer = [0.32, 0.72, 0, 1]
tapScale = 0.97
```

Actual motion used in the current TSX:
- **Split ↔ Mobile (desktop):** the stage wrapper animates `transition-[gap] duration-[420ms] ease-[cubic-bezier(0.32,0.72,0,1)]`; the desktop coaching card animates `transition-[max-width,flex-grow,flex-basis,padding,opacity] duration-[420ms] ease-[cubic-bezier(0.32,0.72,0,1)]`. This is the `easeDrawer` curve (`[0.32, 0.72, 0, 1]`) at `420ms`.
- **Press/shape morphs:** `m3-morph` (§4.1).
- **Live caption pulse:** the dot uses `motion-safe:animate-pulse`; no other looping/bouncing animations are used in UI.
- **`.spinner` CSS** exists (`1.25rem` ring, conic-gradient `--accent-primary`, 0.8s linear infinite, radial mask ring) but is currently unused in TSX.

### 4.8 `prefers-reduced-motion`

```css
@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation: none !important;
    transition: none !important;
    scroll-behavior: auto !important;
  }
}
```

Also, `handleOpenHowItWorks()` checks `window.matchMedia('(prefers-reduced-motion: reduce)').matches` and uses `behavior: 'auto'` instead of `'smooth'` when scrolling to `#how-it-works`. Reduced motion must disable `m3-morph`, the 420ms Split ↔ Mobile glide, pulse, and smooth scrolling; keep that behavior.

### 4.9 Radius catalogue (from live classes)

| Radius | Used by |
|---|---|
| `rounded-[38px]` | Pixel bezel (desktop / ≥ sm) |
| `rounded-[32px]` | Pixel inner screen; desktop right coaching card |
| `rounded-[28px]` | `How it works` card; `<sm` bezel/inner-screen strip |
| `rounded-[26px]` | Desktop phone call-state cards (idle, pending, known, ended) |
| `rounded-[24px]` | Desktop phone active dock; popovers; desktop CoachingPanel idle/known/pending cards |
| `rounded-[22px]` | Desktop caption card; compact call-state cards/dock/glance card; `getStackRadius` outer corners |
| `rounded-[20px]` | `How it works` step cards |
| `rounded-[18px]` | Popover menu items; compact post-call transcript card; desktop exposed-info warning; desktop confirmation bar |
| `rounded-[16px]` | Compact confirmation bar; compact drawers; compact exposed-info warning |
| `rounded-[15px]` | Desktop idle dialer tiles (`rounded-[13px]` compact) |
| `rounded-[6px]` | Inner stacked-row corners (`getStackRadius`); highlighted `<mark>` uses `rounded-md` |
| `rounded-[14px]` / `rounded-[12px]` | `active:` press morphs on pills/links/buttons (larger pills `14px`, small pills/links/confirm buttons `12px`) |
| `rounded-full` | All pills, chips, icon buttons, active/pressed dialer tiles, status dot, punch-hole |

---

## 5. Spacing, Layout & Viewport Fit

Breakpoints are Tailwind v4 defaults: `sm` = 640px, `md` = 768px, `lg` = 1024px. `PhoneStage` mirrors the `lg` breakpoint in JS with `matchMedia('(max-width: 1023px)')` (reactive `change` listener), so compact in-phone mode is active at `< 1024px`.

### 5.1 Page shell

- Root: `bg-[var(--bg-canvas)] text-[var(--text-primary)] min-h-dvh flex flex-col`.
- Above-the-fold wrapper: `min-h-[100dvh] flex flex-col` containing `TopBar` + `main`.
- `main`: `max-w-5xl mx-auto w-full px-4 sm:px-6 py-2 flex-1 flex items-center justify-center`.
- Below-the-fold `#how-it-works` section sits after this wrapper (not inside the `min-h-[100dvh]` block).

### 5.2 TopBar (transparent canvas header)

- `<header class="relative z-20 h-12 max-w-5xl mx-auto w-full px-4 sm:px-6 flex items-center justify-between gap-3">` — transparent on canvas, `h-12` (48px), not a dark slab, no permanent header border.
- Left: `APP_NAME` at `text-[17px] font-semibold tracking-[-0.02em] truncate min-w-0`.
- Right controls: `flex items-center gap-1 sm:gap-2 shrink-0`.
- Pills: `h-9 px-3.5 rounded-full inline-flex items-center justify-center gap-1.5 text-[13px] font-medium` + `m3-morph active:rounded-[14px]` + `FOCUS_RING`.
  - Idle pill: `bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--blue-container)] hover:text-[var(--blue-ink)] shadow-[0_1px_2px_rgba(0,0,0,0.04)]`.
  - Open/active pill: `bg-[var(--blue-container)] text-[var(--blue-ink)] shadow-[0_1px_2px_rgba(0,0,0,0.04)]`.
- Icon buttons: `w-9 h-9 rounded-full flex items-center justify-center` + same motion/focus/idle-or-active styling as pills.
- Popovers: `absolute top-[calc(100%+8px)] z-30 bg-[var(--bg-surface)] rounded-[24px] shadow-[0_12px_32px_rgba(0,0,0,0.10)] p-2 flex flex-col gap-1`; scenario popover `left-0 sm:left-auto sm:right-0 min-w-[220px]`, menu popover `right-0 min-w-[196px]`. Items: `min-h-[44px] w-full rounded-[18px] px-4 text-left text-[14px] font-medium flex items-center justify-between gap-2 shrink-0 transition` + `FOCUS_RING`; selected scenario item is `bg-[var(--blue-container)] text-[var(--blue-ink)]` with a `check` icon; neutral items are `text-[var(--text-primary)] hover:bg-[var(--bg-pill)]`.

### 5.3 Desktop Split View (≥ lg, default `mobilePreview === false`)

- Stage wrapper inside `main`:
  - `w-full flex flex-col lg:flex-row items-center lg:items-stretch justify-center gap-6 lg:h-[min(610px,calc(100dvh-64px))] lg:min-h-[530px]`
  - `transition-[gap] duration-[420ms] ease-[cubic-bezier(0.32,0.72,0,1)]`
  - Desktop gap: `lg:gap-8` (32px) in split view; `lg:gap-0` when mobile preview is on; stacked below `lg`: `gap-6` (24px).
  - Desktop stage height: `lg:h-[min(610px,calc(100dvh-64px))]` with `lg:min-h-[530px]`; both columns are `lg:h-full`, so phone and coaching card always match heights.
- **Left column:** `w-full lg:w-[290px] shrink-0 lg:h-full flex flex-col items-center`; inner `w-full lg:flex-1 lg:min-h-0 flex justify-center`.
  - Desktop `PhoneStage` section: `lg:w-[290px] lg:h-full`; outer sizing shared with mobile: `w-full max-w-[300px] shrink-0 h-[570px]`.
  - Bezel: `p-[6px] rounded-[38px] bg-[#1A1C1E] shadow-[0_18px_42px_rgba(15,23,42,0.12)]`; inner screen `rounded-[32px]`.
  - Screen body padding: `px-3.5 pt-2 pb-3 gap-2`.
- **Right column:** `hidden lg:flex lg:flex-col min-w-0 bg-[var(--bg-surface)] rounded-[32px] p-6 sm:p-7 lg:h-full` (effective desktop padding `28px` because `sm:p-7` applies at `lg`; collapsed state uses `lg:p-0`); width behavior:
  - Split: `lg:flex-1 lg:max-w-[900px] lg:opacity-100`
  - Mobile preview: `lg:max-w-0 lg:flex-[0_0_0px] lg:p-0 lg:opacity-0 lg:overflow-hidden lg:pointer-events-none`
  - Transition: `transition-[max-width,flex-grow,flex-basis,padding,opacity] duration-[420ms] ease-[cubic-bezier(0.32,0.72,0,1)]`.
- `PhoneStage` mounts with `isCompactMode={mobilePreview}`; on desktop preview it renders the compact in-phone UI inside the bezel.
- When `mobilePreview` is true on desktop, a `Split view` pill appears under the phone column: `hidden lg:flex mt-3 h-9 px-4 rounded-full m3-morph active:rounded-[14px] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--blue-container)] hover:text-[var(--blue-ink)] text-[12.5px] font-semibold shadow-[0_2px_8px_rgba(0,0,0,0.06)] items-center gap-1.5 cursor-pointer shrink-0` with a 12px left-chevron SVG.

### 5.4 `CoachingPanel` vertical rhythm & bottom-anchored action bar

- `<aside aria-label="What to do" class="relative h-full w-full min-h-0 flex flex-col">`.
- Header row: `flex items-center justify-between gap-4 pb-5 shrink-0`; left title/subtitle stack; right score cluster `flex items-center gap-3 shrink-0`.
- Scrollable body: `flex-1 min-h-0 overflow-y-auto flex flex-col gap-5 py-1`; adds `justify-center` whenever `callStatus !== 'ended'` (idle, pending, known, analyzing) and top-aligns when ended. This keeps pending/analyzing content centered in the progressive area.
- Bottom-anchored action area: `pt-5 mt-auto space-y-2.5 shrink-0` — confirmation bar (when open) followed by the action row (`End call` + `Known person` on the left, `Mobile view` pill on the right) and the `Local rules only · Nothing sent to servers` footer note.
- Inside the card the panel is flat: no borders, no extra wrapper cards other than tonal inset cards (`rounded-[24px] bg-[var(--bg-canvas)] p-5`) for idle/known/pending; analyzing content sits directly on `--bg-surface`.

### 5.5 Below-the-fold "How it works"

- Not peeking and not a raw floating text link. `<section id="how-it-works" aria-labelledby="how-it-works-heading" class="scroll-mt-4 max-w-5xl mx-auto w-full px-4 sm:px-6 pb-16">`.
- Card: `bg-[var(--bg-surface)] rounded-[28px] p-7 sm:p-8`.
- Heading: `How it works` at `text-xl font-semibold`.
- Body wrapper: `font-coaching mt-5 space-y-5 text-[15px] leading-relaxed text-[var(--text-secondary)]`.
- Disclosure `<p class="max-w-3xl">` shows exact `HONEST_DISCLOSURE` from `src/config/app.ts`:
  `AI-generated voice · Scripted transcript, live local rule scoring · No audio or text sent to our servers.`
- Three numbered steps in `<ol class="grid gap-4 md:grid-cols-3">`; each `<li class="bg-[var(--bg-pill)] rounded-[20px] p-5">` with a blue pill number badge (`1`, `2`, `3`), a `mt-3 text-[15px] font-semibold` title, and `mt-1.5` copy:
  1. `Choose a scenario` — "Pick the call you want to rehearse. Each scenario follows a scripted conversation with realistic turns."
  2. `Answer the call` — "Decide whether to analyze the call, then choose how you would respond at each step."
  3. `Use the live coaching` — "See risky signals, suggested replies, and quick actions while local rules score the call on your device."
- Reached only via the TopBar menu (`How it works` menu item → `scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' })`); `scroll-mt-4` keeps 16px top offset.

### 5.6 Split ↔ Mobile preview transition (desktop)

- Triggered by the `Mobile view` pill in the `CoachingPanel` bottom action row (and undone by the `Split view` pill below the phone).
- `mobilePreview` is React state in `App.tsx`. Turning it on:
  - Animated `gap` shrinks from `32px` to `0` (`transition-[gap]`, `420ms`, `cubic-bezier(0.32,0.72,0,1)`).
  - Coaching card collapses via `max-width`, `flex-basis`, `padding`, `opacity` to `max-w-0` / `flex-[0_0_0px]` / `p-0` / `opacity-0` / `overflow-hidden` / `pointer-events-none` (`420ms`, same curve).
  - `PhoneStage` receives `isCompactMode={true}` and renders the compact call screen.
  - `Split view` pill fades in below the phone with `mt-3` (not animated by the grid transition).
- Switching scenario or `Reset call` sets `mobilePreview` back to `false`.

### 5.7 Real `< lg` / mobile rules (actual code)

- At `< lg` (max-width 1023px): right coaching column is hidden entirely via `hidden lg:flex`; `PhoneStage` renders the compact call screen because `isCompact` is true when `isCompactMode || isBelowLg`. There is no duplicate desktop panel below `lg`; all coaching lives inside the phone.
- Below `lg`, stage wrapper stacks: `flex-col items-center gap-6` (24px); `main` keeps `px-4 sm:px-6 py-2`; `PhoneStage` keeps `w-full max-w-[300px] h-[570px]` unless below `sm`.
- At `< sm` (below 640px): phone becomes edge-to-edge — `max-sm:bg-transparent max-sm:p-0 max-sm:rounded-[28px] max-sm:shadow-none max-sm:h-[calc(100dvh-76px)] max-sm:min-h-[540px] max-sm:max-w-none`; inner screen `max-sm:rounded-[28px]`. The bezel, outer radius, shadow, and 300px cap are removed; the status bar (`h-7`) and screen body remain. Note: between `sm` and `lg` (640–1023px) the compact UI still renders inside the 300×570 bezel phone — see §8.
- No `Mobile view` / `Split view` pills appear below `lg` (both are `hidden lg:...`).
- TopBar below `sm` keeps the same `h-12` header with `gap-1` controls; scenario pill shows short labels `Bank` / `Courier` / `Aid` via `SCENARIO_SHORT_LABELS`, and `Live test` hides its text label (`hidden sm:inline`), keeping its `mic` icon + `aria-label="Open live test"`.

---

## 6. Component Behavior & States

### 6.0 Shared UI-facing contracts (risk engine + scenarios)

**Risk engine (`src/engine/riskEngine.ts`):**
- `RiskBand = 'Low' | 'Caution' | 'High'`; `getBand(score)` returns `Low` for `score < 30`, `Caution` for `30 ≤ score < 65`, `High` for `score ≥ 65`. Score is clamped to `[BASE_RISK_SCORE = 5, MAX_RISK_SCORE = 99]`.
- `TacticTag = 'Authority' | 'Urgency' | 'Isolation' | 'Info harvesting'`.
- Tactic weights: `Authority = 10`, `Urgency = 15`, `Isolation = 20`, `Info harvesting = 30`; each distinct tag is scored at most once per turn, plus `+5` (`isRepeat` in `SignalMatch`) when that tag was already in `seenTags`. Safe anti-scam clauses are masked before matching and produce no matches.
- `SignalMatch = { phrase, tag, points, isRepeat, start, end }`. `splitHighlightedSegments(text, matches)` returns plain `{ text, tag? }[]` whose concatenated text exactly equals the input; render as text nodes/marks, never HTML.
- Compact glance tag labels/priority: `Info harvesting → "Asking info"` (priority 4, highest), `Isolation → "Isolation"` (3), `Urgency → "Urgency"` (2), `Authority → "Authority"` (1). Desktop "Flagged" chips show the raw phrase + `· {full TacticTag}` (for example `· Info harvesting`).

**Scenarios & choices (`src/data/scenarios.ts`):**
- `SCENARIOS` IDs: `'bank-freeze'` (SafeHarbor Bank), `'parcel-customs'` (SwiftShip Courier → Officer Khan on turn 3), `'scholarship-fee'` (Student Aid Office). Each scenario has 4 turns. `APP_NAME` and `REPORTING_LINKS` come from `src/config/app.ts`.
- `PublicChoice = { id: string; text: string }` is the only renderable choice shape. `getShuffledPublicChoices(turn)` produces a Fisher–Yates shuffled copy containing only `id` and `text`; it strips `nextTurnId`, `exposes`, `endsSafely`, and `outcomeNote`.
- Internal `ScenarioChoice` metadata stays in `App` state and is consumed only after selection: `nextTurnId` drives branching (or `'end'`), `exposes` appends a deduped string to `exposedItems`, and `endsSafely` / `outcomeNote` feed the post-call verdict (`getPostCallVerdict`) and summary. Never expose those fields in choice markup, props, `title`, `aria-label`, or `data-*`.

**Call state machine (`src/App.tsx`):**
- `CallStatus = 'idle' | 'active' | 'ended'`; `ConsentState = 'pending' | 'analyzing' | 'known'`.
- App opens in `callStatus = 'active'`, `consentState = 'analyzing'`, `scenarioId = 'bank-freeze'`, `mobilePreview = false`, so live coaching renders immediately on Turn 1.
- Timer: `elapsedSeconds` starts at `0`, increments every 1000ms only while `callStatus === 'active'`, formatted `MM:SS` (`Math.max(0, Math.floor(seconds))`, zero-padded). Reset to 0 on scenario switch/reset/start.
- Transitions: `Start call` / "Answer simulated call" → `active` + `pending` + speaking; "No, analyze call" → `analyzing`; "Yes, I know them" / compact/full "Known" → `known`; "Turn protection back on" / "Turn back on" → `analyzing`; "End call" (phone dock / desktop action bar) → `ended`; a choice with `nextTurnId === 'end'` (or a missing next turn) ends the call and records exposure/outcome; scenario switch or `Reset call` → `idle` + `pending`, resets turn/timer/mute/speaking/progress/replay count, and resets `mobilePreview` to `false`.
- `SPEAKING_WINDOW_MS = 4200` drives an internal `isSpeaking` timer after start/turn advance/replay (currently no rendered use; see §8).

### 6.1 TopBar (`src/components/TopBar.tsx`)

- Transparent header on `--bg-canvas` (§5.2), no heavy bar, no decorative shield glyph; shows `APP_NAME` only.
- **Scenario selector** (pill with `aria-haspopup="menu"`, `aria-expanded`, `aria-label="Choose scenario"`): shows selected `callerName` at `sm+` and short label below `sm` (`Bank` / `Courier` / `Aid`), plus `▾` caret (`text-[11px] leading-none opacity-70`, `aria-hidden`). Opens a `rounded-[24px]` menu listing all three `callerName`s; selected item is blue-container/blue-ink and includes `AppIcon name="check"` size 16; items are `role="menuitemradio"` with `aria-checked`.
- **Live test** pill: `AppIcon name="mic"` size 17 + text `Live test` (text hidden below `sm`); `aria-label="Open live test"`; calls `onOpenLiveTest`.
- **Theme toggle** icon button (`w-9 h-9`): shows `moon` in light mode and `sun` in dark mode (`size={18}`), `aria-label="Toggle color theme"`, `aria-pressed={theme === 'dark'}`; toggles `useTheme()` (storage key `app-theme`, `.dark` class, no OS-preference fallback).
- **Menu** icon button (`w-9 h-9`): `AppIcon name="menu"` size 18, `aria-label="Open menu"`, `aria-haspopup="menu"`, `aria-expanded`; opens `rounded-[24px]` menu with `role="menu"` items `Reset call` (calls `onResetCall`) and `How it works` (calls `onOpenHowItWorks`, scrolling to `#how-it-works`).
- Both popovers use surface background + `shadow-[0_12px_32px_rgba(0,0,0,0.10)]`, no border; close on outside `pointerdown` or `Escape`; open trigger uses the active blue-container/blue-ink style.

### 6.2 Desktop `PhoneStage` (`src/components/PhoneStage.tsx`, `isCompact === false`)

- `<section aria-label="Simulated call">`; Pixel bezel and status bar per §4.5/§5.3.
- **Tall caller header** (`TallCallerHeader`): 60px clover avatar + monogram; caller name; meta row `{displayMeta} · {MM:SS}` (`displayMeta` = caller number for the lead caller, or speaker role for secondary speakers such as `Officer Khan`).
- **Middle area** (`flex-1 min-h-0 flex flex-col justify-center py-2`) shows one state:
  - **Idle** (`callStatus === 'idle'`): surface card `rounded-[26px] p-4 text-center space-y-3` with `scenario.summary` and blue solid pill `Answer simulated call` (`h-11 px-6`, `phone` icon 16) → `onStartCall`.
  - **Pending consent** (`active` + `pending`): surface card `rounded-[26px] p-4 space-y-2.5`; heading `Do you know this caller?`; vertical button stack (`gap-2`): blue-solid `No, analyze call` → `onConsentAnalyze`; `bg-[var(--bg-pill)]` `Yes, I know them` → `onConsentKnown`; both `h-11 px-4 text-[13.5px] font-semibold`.
  - **Analyzing** (`active` + `analyzing`, when `showCaptions` is true): surface caption card `rounded-[22px] max-h-full overflow-y-auto px-3.5 py-3 space-y-1` (`aria-live="polite"`) with header row (`Live caption` in `--blue-solid` + `motion-safe:animate-pulse` dot) and the current turn transcript (`13px`, line-height 1.45). The phone itself does not render reply choices; those live in `CoachingPanel` on desktop.
  - **Known** (`active` + `known`): surface card with `Protection paused` and blue-container pill `Turn protection back on` → `onResumeProtection`.
  - **Ended** (`callStatus === 'ended'`): surface card with `Call ended · MM:SS` (`tabular-nums`) and blue-solid `Start again` → `onStartCall`. Full post-call breakdown lives in the right `CoachingPanel` unless in compact/mobilePreview mode (see §6.4 and §6.5).
- **Detached floating call dock** (only when `isActive`, `shrink-0`): `rounded-[24px] bg-[var(--bg-surface)] p-2 space-y-2` inside the screen (visually detached from `--bg-canvas` by surface contrast, no border). Top row `grid grid-cols-3 gap-2` (`DialerButton`, non-compact): each `w-full h-[46px] rounded-[15px] flex flex-col items-center justify-center gap-1 m3-morph`; idle `bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-pill)] active:rounded-[12px]`; pressed/active state squircle-to-pill morphs to `rounded-full bg-[var(--blue-container)] text-[var(--blue-ink)]`. Controls:
  - `Mute`: icon `isMuted ? 'volume' : 'volumeOff'`, `aria-pressed={isMuted}`, toggles mute; active style when muted.
  - `Replay`: icon `replay` size 16, calls `onReplay`.
  - `Live test`: icon `mic` size 16, label `Live test`, calls `onOpenLiveTest`.
  - Bottom: full-width `End call` pill `h-10 w-full rounded-full m3-morph active:rounded-[14px] bg-[var(--red-solid)] text-[var(--red-solid-ink)] text-[13px] font-semibold` with `phoneOff` icon 16 and `aria-label="End call"` → `onEndCall`.
- No card renders for the ended state in the dock; the dock disappears when the call ends.

### 6.3 Desktop `CoachingPanel` (`src/components/CoachingPanel.tsx`)

- `<aside aria-label="What to do">`; flat layout with header, scrollable body (`justify-center` unless ended), bottom-anchored action bar (§5.4).
- **Header:** `What to do` + `Turn {n} of {totalTurns}` on the left; on the right, live score (`aria-live="polite"`) + `{band} risk` caption + `M3ScallopBadge` (40px) with band icon (`shield` / `alertTriangle` / `shieldAlert`, size 18). Colors per §2.7.
- **State branches (priority order):**
  1. **Ended (`callStatus === 'ended'`):** full post-call breakdown (§6.5) top-aligned in the scroll area.
  2. **Idle:** inset card `rounded-[24px] bg-[var(--bg-canvas)] p-5` with `Answer the simulated call to see live coaching.`
  3. **Known (`consentState === 'known'`):** inset card with heading `Local analysis is off for this caller.` and blue-container pill `Turn protection back on` (`min-h-[44px] px-4`) → `onResumeProtection`.
  4. **Pending (`consentState === 'pending'`):** inset card with heading `Check this call on your device?`, Nunito copy `Scripted transcript, live local rule scoring. No audio or text is sent to our servers.`, and buttons: blue-solid `No, analyze call` → `onConsentAnalyze`; surface `Yes, I know them` (`font-medium`) → `onConsentKnown`; both `min-h-[44px] px-5`.
  5. **Analyzing (`active` + `analyzing`):**
     - **Inline flagged chips** (`aria-live="polite"` wrapping row `flex flex-wrap items-center gap-1.5`): label `Flagged` + either `None yet` or one red-container/red-ink pill per match (`rounded-full px-2.5 py-0.5 text-[12px] font-semibold`) showing `{match.phrase}` with `· {match.tag}` at `opacity-70 font-medium`. No large boxed red alert panel and no floating colored dots.
     - **Breathing tip:** plain Nunito paragraph `currentTurn.coachingTip` at `13.5px/1.55`, `max-w-[54ch]`, secondary ink — not in a card or border.
     - **`Say next` connected neutral reply stack:** label `Say next` (`text-[11.5px] font-semibold`), then a `flex flex-col gap-[4px]` stack of neutral buttons (`bg-[var(--bg-canvas)] text-[var(--text-primary)]`) with `getStackRadius(index, length)` corners, `min-h-[46px] px-4 py-2.5`, `m3-morph hover:rounded-[18px] active:rounded-[14px] active:scale-[0.99]`, hover `bg-[var(--blue-container)] text-[var(--blue-ink)]`. Each row shows full untruncated `choice.text` in Nunito `13.5px font-semibold` (`leading-[1.35]`) and a trailing `w-6 h-6 rounded-full bg-[var(--bg-surface)] text-[var(--text-secondary)]` arrow badge that turns `group-hover:bg-[var(--blue-solid)] group-hover:text-[var(--blue-solid-ink)]`; the small arrow SVG is 12×12. No green safe-reply cards, no `"Reply"` badges, no separate green branch styling.
- **Bottom-anchored actions:**
  - **Confirmation bar** (`isAnalyzing && confirmKnownOpen`): `rounded-[18px] bg-[var(--caution-container)] text-[var(--caution-ink)] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12.5px]`, `role="group"`, `aria-label="Confirm known person"`, `aria-live="polite"`; copy `This call shows multiple scam signals. Are you sure?`; buttons `Yes, mark safe` (blue-solid, `min-h-[34px] px-3.5 rounded-full`) → `onConsentKnown`, and `Cancel` (surface). Opens when `Known person` is clicked while `riskScore >= 65` (`isHighRisk`); resets on `[currentTurn.id, consentState, riskScore]` changes.
  - **Action row** `flex items-center justify-between gap-3`: left flex-wrap group (only while analyzing) with `End call` pill (`h-9 px-4`, `bg-[var(--red-container)] text-[var(--red-ink)]` below 65, `bg-[var(--red-solid)] text-[var(--red-solid-ink)]` at ≥ 65) and `Known person` pill (`bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-pill)] hover:text-[var(--text-primary)]`; hidden while confirmation bar is open). Clicking `Known person` below 65 calls `onConsentKnown()` directly; at ≥ 65 it opens the confirmation bar instead.
  - **`Mobile view` pill:** `hidden lg:inline-flex h-9 px-3.5 rounded-full m3-morph active:rounded-[14px] items-center gap-1.5 text-[12.5px] font-medium`, `AppIcon name="smartphone"` size 15, `aria-label="Switch to mobile preview"`, `aria-pressed={mobilePreview}`; active `bg-[var(--blue-container)] text-[var(--blue-ink)]`, idle `bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-pill)]`; calls `onToggleMobilePreview`.
  - Footer note below the row: `Local rules only · Nothing sent to servers` (`text-[11px] text-[var(--text-secondary)]/80`).

### 6.4 Compact / Mobile In-Phone Mode (`isCompactMode` or viewport `< lg`)

`CompactCallScreen` is used whenever `PhoneStage` gets `isCompact = isCompactMode || isBelowLg`. `isCompactMode` is wired to desktop `mobilePreview`; `isBelowLg` is `matchMedia('(max-width: 1023px)')`.

- **Slim caller row** (`isEnded ? null : …`): `flex items-center gap-2 min-w-0 shrink-0`; 32px clover avatar with `10px` monogram; caller name `13px font-bold truncate`; elapsed timer `11px tabular-nums` (no meta line). Hidden when ended.
- **Scroll body:** `flex-1 min-h-0 overflow-y-auto flex flex-col gap-2 py-1`.
- **Idle:** `my-auto rounded-[22px] bg-[var(--bg-surface)] p-4` card with summary + `Answer simulated call` (`h-10 px-5`, `phone` 15).
- **Pending consent:** `my-auto rounded-[22px] bg-[var(--bg-surface)] p-3.5` card with `Do you know this caller?` and buttons `No, analyze call` (blue-solid) / `Yes, I know them` (`bg-[var(--bg-pill)]`), both `h-10 px-4 text-[13px] font-semibold`, stacked `gap-2`.
- **Analyzing (`active` + `analyzing`), in order:**
  1. **1-Second Glance Shield Card** — `aria-live="polite" w-full rounded-[22px] p-3 transition-colors shrink-0` + band card style (§2.7). Left: verdict title (`17px font-bold`, tracking `-0.025em`) + subline (`11px opacity-80`). Right: `riskScore` (`22px font-bold tabular-nums`, tracking `-0.04em`) + `M3ScallopBadge` at `w-8! h-8!` (32px) with band icon size 15. Exact verdict copy and risk escalation:
     - **High** (`score ≥ 65`): `Hang up now` / `Strong scam signs`; card `bg-[var(--red-container)] text-[var(--red-ink)]`, badge `text-[var(--bg-surface)]`, icon ink `text-[var(--red-ink)]`, icon `shieldAlert`.
     - **Caution** (`30–64`): `Pause first` / `Don't share details`; card `bg-[var(--caution-container)] text-[var(--caution-ink)]`, badge `text-[var(--bg-surface)]`, icon ink `text-[var(--caution-ink)]`, icon `alertTriangle`.
     - **Low with at least one match:** `Stay alert` / `Watch what they ask`; card `bg-[var(--bg-surface)] text-[var(--text-primary)]`, headline `text-[var(--green-solid)]`, badge `text-[var(--green-container)]`, icon ink `text-[var(--green-ink)]`, icon `shield`.
     - **Low with no matches:** `Listening` / `Watching for pressure`; same Low styling.
     - **Signal chip row (single line, capped):** `mt-2 h-6 flex items-center gap-1 flex-nowrap overflow-hidden` — **does not wrap**. It shows at most 2 chips (`visibleSignalTags = uniqueSignalTags.slice(0, 2)`), ordered by priority `Info harvesting (4) > Isolation (3) > Urgency (2) > Authority (1)` with labels `Asking info` / `Isolation` / `Urgency` / `Authority` (`title` = raw TacticTag); chip style `h-6 shrink-0 whitespace-nowrap rounded-full px-2 text-[10.5px] font-semibold`: on Low band `bg-[var(--red-container)] text-[var(--red-ink)]`, on Caution/High `bg-[var(--bg-surface)] text-[var(--text-primary)]`. When `matches.length > 0`, a trailing overflow/details trigger button (`h-6 rounded-full bg-[var(--bg-pill)] text-[var(--text-secondary)] hover:bg-[var(--blue-container)] hover:text-[var(--blue-ink)]`, `FOCUS_RING`, `aria-expanded={openDrawer === 'signals'}`) shows `+{extraSignalTagCount}` when more than 2 unique tags exist, otherwise `All`. It toggles the `signals` drawer.
  2. **Quick pill row** (`flex items-center justify-between gap-1.5 shrink-0`): left `flex items-center gap-1.5`:
     - `Caption` pill (only when `showCaptions`): `h-7 px-2.5 rounded-full text-[11px] font-semibold m3-morph` + `captions` icon 12; toggles `caption` drawer.
     - `Tip` pill: same styling, toggles `tip` drawer.
     - Right: `Known` pill (`bg-[var(--bg-surface)] text-[var(--text-secondary)]`), no drawer id. Clicking calls `handleKnownClick()`: if `riskScore >= 65`, close any drawer and open the confirmation panel; otherwise call `onConsentKnown()` directly.
     - Drawer pills are mutually exclusive: `openDrawer` is `'signals' | 'caption' | 'tip' | null`; clicking the open pill or another pill replaces it; open pill uses `bg-[var(--blue-container)] text-[var(--blue-ink)]`, closed uses `bg-[var(--bg-surface)] text-[var(--text-secondary)]`; all have `aria-expanded` and `FOCUS_RING`.
  3. **Inline panel slot** (all `rounded-[16px]`, `shrink-0`, rendered in this priority):
     - Confirmation (`confirmKnownOpen`): `bg-[var(--caution-container)] text-[var(--caution-ink)] p-2.5 text-[11.5px] leading-[1.4] space-y-2`, `role="group"`, `aria-label="Confirm known person"`, `aria-live="polite"`; copy `This call shows multiple scam signals. Are you sure?`; buttons `Yes, mark safe` (`min-h-[30px] px-3 rounded-full bg-[var(--blue-solid)] text-[var(--blue-solid-ink)] text-[11px] font-semibold`) → `onConsentKnown`, `Cancel` (surface). Opening it clears `openDrawer`; toggling a drawer clears confirmation.
     - Signals (`openDrawer === 'signals'`): `bg-[var(--bg-surface)] px-3 py-2 flex flex-wrap gap-1 max-h-[84px] overflow-y-auto`; one red-container/red-ink chip per match (`px-2 py-0.5 rounded-full text-[10.5px] font-semibold`, `title={match.tag}`) showing `match.phrase`.
     - Caption (`openDrawer === 'caption'` + `showCaptions`): `bg-[var(--bg-surface)] px-3 py-2 text-[12px] leading-[1.4] text-[var(--text-primary)] max-h-[84px] overflow-y-auto`, `aria-live="polite"`, current turn transcript.
     - Tip (`openDrawer === 'tip'`): same box, `text-[var(--text-secondary)] font-coaching`, current turn `coachingTip`.
     - `openDrawer` and `confirmKnownOpen` both reset to closed on `[currentTurn.id, consentState, riskScore]`; no caption/tip text wall is open by default on compact screens. All three drawers cap height at `84px` and scroll internally.
  4. **`Practice reply` stack:** label `Practice reply` (`text-[10.5px] font-semibold text-[var(--text-secondary)] pt-0.5`), then `flex flex-col gap-[3px]` of buttons: `w-full min-h-[40px] px-3 py-2`, `getStackRadius(index, length)`, `m3-morph active:rounded-[14px]`, `bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--blue-container)] hover:text-[var(--blue-ink)]`, left full text in `font-coaching text-[12px] font-semibold leading-[1.3]` (no truncation/line clamp), trailing 12×12 arrow SVG, `FOCUS_RING`.
- **Known (`active` + `known`):** surface card `my-auto rounded-[22px] p-4`, `Protection paused`, blue-container pill `Turn back on` (`h-10 px-4 text-[12.5px]`) → `onResumeProtection`.
- **Ended (`callStatus === 'ended'`):** full in-phone post-call breakdown (§6.5) inside the scroll body; caller row hidden; no active dock.
- **Compact active dock** (only when `isActive`, `shrink-0`): `rounded-[22px] bg-[var(--bg-surface)] p-2 space-y-1.5`; top row `grid grid-cols-3 gap-1.5`; compact `DialerButton` is `w-full h-[38px] m3-morph` with idle `rounded-[13px] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-pill)] active:rounded-[12px]` and active/pressed `rounded-full bg-[var(--blue-container)] text-[var(--blue-ink)]`; labels `Mute`, `Replay`, `Live` (`ariaLabel="Live test"`), icons size 14, label `10px font-semibold`. Bottom: `End call` `h-[38px] w-full rounded-full m3-morph active:rounded-[12px] bg-[var(--red-solid)] text-[var(--red-solid-ink)] text-[12.5px] font-semibold` with `phoneOff` 14.

### 6.5 Post-Call Breakdown (shared logic, two layouts)

`getPostCallVerdict(riskScore, exposedItems, endedSafely, lastOutcomeNote)` priority:
1. `exposedItems.length > 0` → title `Review what was shared`, red container/ink, icon `shieldAlert`.
2. `endedSafely` truthy → title `You stayed safe`, green container/ink, icon `shield`.
3. `band === 'Low'` → title `Call ended`, blue container/ink, icon `phoneOff`.
4. Otherwise (`Caution` / `High`) → title `Call ended`, caution container/ink, icon `alertTriangle`.

Summary text = `lastOutcomeNote.trim()` when non-empty, otherwise band default:
- Low: `No major risk signals were flagged before the call ended.`
- Caution: `Some pressure tactics were flagged. Review the transcript before acting.`
- High: `Multiple scam signals were flagged. Review the transcript carefully.`

Breakdown content (rendered in `CoachingPanel` when `callStatus === 'ended'` on desktop split; rendered in-phone in compact mode and desktop mobile preview):
- **Verdict row:** `M3ScallopBadge` (red/green/blue/caution container via `currentColor`) + verdict icon + title + Nunito summary.
- **Exposed-info warning** (only when `exposedItems.length > 0`): `Info you shared` heading + bulleted list of deduped exposure strings (red-container/red-ink; desktop `rounded-[18px] px-3.5 py-2.5 text-[12.5px]`, compact `rounded-[16px] px-3 py-2 text-[11.5px]`).
- **Transcript:** desktop card flat on surface with label `Call transcript` (`11.5px`); compact inside `rounded-[18px] bg-[var(--bg-surface)] px-3 py-2.5` with label `Transcript` (`10.5px`) and `max-h-[170px]` scroll area. Visited turns come from `visitedTurnIds` (fallback current turn) in scenario order; each turn lists `speakerName` and body rendered from `splitHighlightedSegments(turn.transcript, matchesForTurn)`. Segments with `tag` render as `<mark class="rounded-md bg-[var(--red-container)] text-[var(--red-ink)] px-1 font-medium">`; plain segments render as text. No HTML injection.
- **Reporting links** under `Report it` (wrapping row `flex flex-wrap gap-2` desktop / `gap-1.5` compact; each `<a target="_blank" rel="noopener noreferrer">`):
  - US: label from config `FTC Fraud Report (US)`, URL `https://reportfraud.ftc.gov`; rendered link text `US: reportfraud.ftc.gov`.
  - India: label from config `National Cyber Crime Portal (India)`, helpline `1930`, URL `https://cybercrime.gov.in`; rendered link text `India: 1930 · cybercrime.gov.in`.
  - Link styles: desktop `h-9 px-3.5 rounded-full m3-morph active:rounded-[14px] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--blue-container)] hover:text-[var(--blue-ink)] text-[12px] font-semibold`; compact `h-8 px-3 rounded-full m3-morph active:rounded-[12px] bg-[var(--bg-surface)] ... text-[11px] font-semibold`.
- **`Start again`** calls `onStartCall` and resets the call to active/pending from Turn 1: desktop `CoachingPanel` button `h-10 px-5 rounded-full bg-[var(--blue-solid)] text-[var(--blue-solid-ink)] text-[13px] font-semibold` + `replay` icon 15; compact full-width `h-9 w-full rounded-full ... text-[12.5px] font-semibold` + `replay` icon 14. In desktop split view, the phone's ended card also offers `Call ended · MM:SS` + `Start again` (no icon) while the right panel holds the breakdown; in compact mode (and desktop mobile preview) the phone itself is the breakdown.

---

## 7. Icons & Guardrails

### 7.1 Exact `IconName` union (`src/components/AppIcon.tsx`)

```ts
export type IconName =
  | 'phone'
  | 'phoneOff'
  | 'mic'
  | 'volume'
  | 'volumeOff'
  | 'shield'
  | 'shieldAlert'
  | 'alertTriangle'
  | 'smartphone'
  | 'menu'
  | 'sun'
  | 'moon'
  | 'close'
  | 'check'
  | 'replay'
  | 'captions'
```

Mapping to `@withicons/react` (root exports are line-style; `scripts/verify-icons.mjs` verifies 16/16 intents with `fill="none" stroke="currentColor" stroke-width="1.75"`, round caps/joins, `aria-hidden="true"`):

| IconName | Export | Current usage |
|---|---|---|
| `phone` | `Phone` | "Answer simulated call" |
| `phoneOff` | `PhoneOff` | End call buttons; Low post-call `Call ended` verdict |
| `mic` | `Microphone` | TopBar Live test; phone desktop `Live test` dialer tile; compact `Live` dialer tile |
| `volume` | `Volume` | Desktop/compact Mute tile while muted |
| `volumeOff` | `VolumeOff` | Desktop/compact Mute tile while unmuted |
| `shield` | `Shield` | Low glance card; "You stayed safe" verdict |
| `shieldAlert` | `ShieldAlert` | High glance card; "Review what was shared" verdict |
| `alertTriangle` | `AlertTriangle` | Caution glance card; Caution/High `Call ended` verdict |
| `smartphone` | `Smartphone` | Desktop `Mobile view` pill |
| `menu` | `Menu` | TopBar menu button |
| `sun` | `Sun` | Theme toggle in dark mode |
| `moon` | `Moon` | Theme toggle in light mode |
| `close` | `Close` | In union/map; currently unused in JSX |
| `check` | `Check` | Selected scenario menu item |
| `replay` | `RotateCcw` | Phone `Replay` dialer tile; `Start again` buttons (desktop panel + compact) |
| `captions` | `Captions` | Compact `Caption` quick pill |

- `AppIcon` props: `name: IconName`, `size` default `18`, optional `className`, optional `label`, optional `style`. Without `label`, icons render `aria-hidden="true"` and `focusable="false"`; pass `label` only when the icon is the sole accessible name (current code uses `aria-label` on buttons instead).
- Never invent icon names or import icons directly in components; extend `AppIcon.tsx` only through its verified intent set, and run `node scripts/verify-icons.mjs`.
- Decorative inline SVGs allowed: 12×12 chevron/arrow strokes, status-bar signal/battery, clover avatar, scallop badge, live-caption pulse dot. No emoji as UI icons, no icon fonts, no filled/duotone styles.

### 7.2 `"Do Not Reintroduce"` regression checklist

- ❌ Borders/rings/dividers on UI (`border-*`, `ring-*`, `divide-*`); Pixel bezel is the only frame exception and is stripped below `sm`.
- ❌ Auto-dark via `prefers-color-scheme`; dark only when `localStorage['app-theme'] === 'dark'` / `.dark` class is applied.
- ❌ Raw Tailwind palette backgrounds (`bg-white`, `bg-gray-*`, `bg-slate-*`, `bg-zinc-*`, `bg-neutral-*`) and drift hexes; only `#1A1C1E` bezel/punch-hole literal is allowed in TSX.
- ❌ Old/legacy tokens/classes in new UI: `--bg-island`, `--bg-slot`, `--bg-slot-hover`, `--bg-accent-subtle`, `--accent-primary`, `--accent-bg`, `--accent-fg`, `--status-up`, `--status-warn`, `--status-down`, `--status-down-fg`, `--text-muted`, `.surface-*`, `.slot-risky`, `.slot-caution`, `.font-coach`, `.metric-num`, `.spinner`.
- ❌ ALL-CAPS labels, `uppercase`/wide tracking, emoji icons, sentence-case violations.
- ❌ Truncated/ellipsized reply copy (`truncate`, `line-clamp-*`) — the compact caller name is the only truncation.
- ❌ Giant single-container slab (`382×618` or any fused desktop slab), outer wrapper box behind the Pixel, old fat Pixel sizes (`356×680`, `332×565`, `~340–360×680`), fake side buttons, 3D tilt/perspective.
- ❌ Old desktop layout assumptions: `gap-8`/`gap-10` only split, `rounded-[28px] p-7` coaching card, old `max-w-6xl`/`h-14` TopBar, old `surface-island` workspace cards, floating raw `"How it works"` link or peeking above-the-fold teaser.
- ❌ Old reply/panel patterns: all-green candy-bar reply lists with `"Reply"` badges, green safe-reply cards, giant pink boxed risky-phrase alerts, floating left colored dots, nested white pills inside colored containers, always-open caption/tip walls of text on compact mobile, wrapping/multi-row phrase chips inside the compact Glance Card (single line, max 2 chips + overflow trigger only).
- ❌ Old layout/transition drift: giant single container, `prefers-color-scheme`, old bezel metrics (`p-[10px]`, `rounded-[42px]`, `shadow-[0_20px_50px_rgba(0,0,0,0.12)]`), old dark solid-button ink assumptions (`--blue-solid-ink` / `--red-solid-ink` are `#062E6F` / `#601410` in dark, `#FFFFFF` in light).
- ❌ Leaking `nextTurnId`, `exposes`, `endsSafely`, or `outcomeNote` into choice props/markup/aria/data attributes; rendering `PublicChoice` anything beyond `{ id, text }`.
- ❌ `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `eval`, `new Function`, and probability wording ("scam probability", `probability:`).
- ❌ Dropping `FOCUS_RING` / `outline-none` persistence: keyboard focus must stay visible in `--blue-solid`; reduced-motion overrides must remain.
- ❌ Inventing icons outside the `IconName` union or adding a second icon library.

### 7.3 Files not to touch in documentation/design-only work

Do not modify these contracts/data files while syncing design docs:
- `src/engine/riskEngine.ts`
- `src/data/scenarios.ts`
- `src/config/app.ts`
- `src/components/AppIcon.tsx`

---

## 8. Known Code Drift / Conflicts Removed & Cleanup Items

### 8.1 Stale/conflicting values removed from the old `DESIGN.md`

- Removed "Google Search Console / YouTube" vibe framing and vague guidance; replaced with audience, calm/trust, strict light default, no emoji, no truncation, and metadata-safety principles.
- Removed underspecified palette table; documented the exact current `:root`/`.dark` blocks, first-class Caution tokens (no longer "optional"), exact dark solid-button inks (`--blue-solid-ink: #062E6F`, `--red-solid-ink: #601410`; light `#FFFFFF`), compatibility aliases, and the 90/10 rule.
- Removed stale bezel specs `p-[10px]`, `rounded-[42px]`, `shadow-[0_20px_50px_rgba(0,0,0,0.12)]`; replaced with `p-[6px]`, `rounded-[38px]`, `shadow-[0_18px_42px_rgba(15,23,42,0.12)]`, inner `rounded-[32px]`, and `<sm` bezel strip.
- Removed stale phone dimensions `~340–360px wide, ~680px tall`; replaced with `w-full max-w-[300px] h-[570px]` and `lg:w-[290px] lg:h-full` inside the desktop stage.
- Removed stale desktop split specs (`gap-8 / gap-10`, `rounded-[28px] p-7` coaching card); replaced with `lg:gap-8` (stacked `gap-6`, preview `lg:gap-0`), `lg:h-[min(610px,calc(100dvh-64px))] lg:min-h-[530px]`, right card `rounded-[32px] p-6 sm:p-7`, and exact 420ms Split ↔ Mobile transition.
- Removed old `"3 tonal sections"` / green reply-card / boxed pink risky-phrase description; replaced with inline flagged chips, breathing plain-text tip, neutral connected reply stack (`getStackRadius`), and bottom-anchored `End call` / `Known person` / `Mobile view` action bar.
- Removed old `"bottom-right docked circular button"` description; actual control is the `Mobile view` pill in the bottom action row (plus `Split view` pill under the phone during preview).
- Removed old mobile-preview description that placed a "live Risk pill + compact sheet" as an overlay; replaced with real `isCompactMode` in-phone UI (Glance Shield Card, quick pills, mutually exclusive `max-h-[84px]` drawers, `Practice reply` stack) and documented real `<lg` behavior (compact screen + hidden desktop panel; bezel stripped only `< sm`).
- Removed old vague typography/icon notes; documented exact Google Fonts URL weights (400/500/600/700 for both families), exact `.font-coaching`/`.tabular-nums` utilities, legacy `.font-coach`/`.metric-num` aliases, and exact 16-name `IconName` union.
- Removed old `"How it works"` placement ambiguity; it is strictly below the fold in its own `rounded-[28px] p-7 sm:p-8` card, reached via the TopBar menu with reduced-motion-aware smooth scroll.
- Removed outdated focus-ring note from earlier handoffs (`outline-none`); current `FOCUS_RING` has no `outline-none` and uses the exact `focus-visible` outline rule.
- Verified none of the obsolete legacy palette/class values (`#EEF0EC`, `#F3F5F2`, `#1F5E43`, `#F43F5E`, `#0B0C0E`, `--bg-island`, `--bg-slot`, `--accent-bg`, `--status-down`, `.surface-island`, `.surface-slot-interactive`, `.metric-num`, `.font-coach`) remain in the primary live contract; the compatibility aliases that still exist in `src/index.css` are documented only in §2.8 as legacy/deprecated.

### 8.2 Leftover code drift still present (not changed in this docs-only pass)

1. **Legacy compatibility CSS remains in `src/index.css`** and is not referenced by current TSX: aliases `--bg-island`, `--bg-slot`, `--bg-slot-hover`, `--bg-accent-subtle`, `--text-muted`, `--accent-primary`, `--accent-bg`, `--accent-fg`, `--status-up`, `--status-warn`, `--status-down`, `--status-down-fg`; classes `.surface-canvas`, `.surface-island`, `.surface-slot`, `.surface-slot-interactive`, `.slot-risky`, `.slot-caution`, `.spinner`, `.font-coach`, `.metric-num`. The autofill rule still uses `var(--bg-slot)`. They should be cleaned up only after checking no legacy consumers remain.
2. **`scripts/audit-design.sh` is out of sync with the live token layer.** It requires the legacy tokens (`--bg-island`, `--bg-slot`, `--bg-accent-subtle`, `--accent-primary`, `--status-up`, `--status-down`) to each appear twice (light + dark), but they are declared once in `:root` and rely on `var()` resolution; as a result the script reports 6 token FAILs even though the live UI is clean. It also checks old class names `.surface-island`, `.metric-num`, `.font-coach` instead of `.font-coaching`/`.tabular-nums`. It also still mandates legacy tokens/classes that DESIGN now marks deprecated.
3. **Live test is a no-op stub.** `TopBar`/phone `onOpenLiveTest` calls `handleOpenLiveTest` in `App.tsx`, which only sets an unused state flag (`const [, setLiveTestOpen] = useState(false)`); no Live test drawer/modal/screen exists yet.
4. **Dead extension points / props.** `PhoneStage` still accepts `mobilePreviewOverlay?: ReactNode` and renders an absolute overlay slot, but `App` never passes it. `isSpeaking` is passed into `PhoneStage` but not reflected in rendered UI (the 4.2s timer in `App` runs silently). `showCaptions` in `App` is read-only (`const [showCaptions] = useState(true)`), so there is no UI control to toggle captions.
5. **Motion tokens exported but unused.** `durationPress`, `durationPanel`, `durationGlide`, `easeEnter`, `easeMove`, `easeDrawer`, `tapScale` in `src/components/ui.tsx` are not imported anywhere; actual timings are hardcoded in CSS/TSX (`m3-morph` CSS, `duration-[420ms] ease-[cubic-bezier(0.32,0.72,0,1)]`). The `motion` dependency in `package.json` also appears unused in `src/`.
6. **`<sm` versus `<lg` compact/bezel mismatch.** Compact call UI activates below `lg` (`max-width: 1023px`), but the bezel is stripped only below `sm` (640px). Between 640–1023px the compact UI renders inside a 300×570 bezel phone instead of edge-to-edge. Also on `<sm` the bezel is removed while the status bar/punch-hole still render inside the screen. Decide whether to strip the bezel for the full `<lg` range or limit compact mode to `<sm`.
7. **`close` icon is declared but unused.** `IconName` includes `'close'` → `Close` in `AppIcon.tsx`; no current JSX renders it (keep it for the verified icon intent set or wire it when a real close affordance is added).
8. **No auto theme fallback / no `<html class="dark">` boot script.** `index.html` starts without `.dark`; stored dark theme is applied by `useTheme` after React mounts (brief light canvas/first paint possible for returning dark users). Not a functional violation of strict-light-default, but a possible flash if dark persistence matters.


