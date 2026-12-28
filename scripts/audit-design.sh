#!/usr/bin/env bash
set -uo pipefail
SRC="src"; status=0

audit() {
  local label="$1" pattern="$2" hits
  hits=$(grep -rnE "$pattern" "$SRC" --include='*.tsx' --include='*.ts' --include='*.css' || true)
  if [ -n "$hits" ]; then
    printf 'FAIL  %s\n' "$label"; printf '%s\n' "$hits" | head -12; status=1
  else
    printf 'ok    %s\n' "$label"
  fi
}

audit_in() {
  local label="$1" pattern="$2"; shift 2
  local hits
  hits=$(grep -rnE "$pattern" "$@" || true)
  if [ -n "$hits" ]; then
    printf 'FAIL  %s\n' "$label"; printf '%s\n' "$hits" | head -12; status=1
  else
    printf 'ok    %s\n' "$label"
  fi
}

audit "no ALL-CAPS / wide tracking"          'uppercase|tracking-widest|tracking-wider'
audit "no border / ring / divide utilities"  'className=[{]?["`][^"`]*(\bborder|\bring|\bdivide)-'
audit "no raw white / Tailwind gray bg"      '\bbg-(white|gray-|slate-|zinc-|neutral-)([^/]|$)'
audit "no near-duplicate drifted hexes"      '#(111311|F2F4F2|2D6A4F|5E6660|1E211F|9BA1A6|5A6065)'
audit "no deprecated legacy tokens/classes"  '(--(bg-island|bg-slot|bg-slot-hover|bg-accent-subtle|text-muted|accent-primary|accent-bg|accent-fg|status-up|status-warn|status-down|status-down-fg)\b|\.(surface-canvas|surface-island|surface-slot|surface-slot-interactive|slot-risky|slot-caution|spinner|font-coach|metric-num)\b)'
audit "no raw HTML injection"                'dangerouslySetInnerHTML|innerHTML|outerHTML'
audit "no eval / Function"                   '\beval\(|new Function\('
audit "no 3D phone tilt"                     'rotateY|perspective-\['
audit "no probability wording"               'scam probability|probability:'

audit_in "no choice metadata identifiers"    '\b(exposes|endsSafely|nextTurnId|outcomeNote)\b' \
  "$SRC/components/CoachingPanel.tsx" "$SRC/components/PhoneStage.tsx"

bad_choice_props=$(
  grep -rhoE -- 'choice\.[A-Za-z_][A-Za-z0-9_]*' \
    "$SRC/components/CoachingPanel.tsx" "$SRC/components/PhoneStage.tsx" \
    | sort -u | grep -vE '^choice\.(id|text)$' || true
)
if [ -n "$bad_choice_props" ]; then
  printf 'FAIL  choice markup only uses id/text\n%s\n' "$bad_choice_props"; status=1
else
  printf 'ok    choice markup only uses id/text\n'
fi

root_block=$(awk '/^:root[[:space:]]*\{/ {f=1} f {print} f && /^\}/ {exit}' "$SRC/index.css")
dark_block=$(awk '/^\.dark[[:space:]]*\{/ {f=1} f {print} f && /^\}/ {exit}' "$SRC/index.css")

tokens_ok=1
for token in --bg-canvas --bg-surface --bg-pill --text-primary --text-secondary \
             --blue-container --blue-ink --blue-solid --blue-solid-ink \
             --green-container --green-ink --green-solid \
             --red-container --red-ink --red-solid --red-solid-ink \
             --caution-container --caution-ink; do
  if ! grep -qF -- "$token:" <<< "$root_block"; then
    printf 'FAIL  token %s missing in :root\n' "$token"; status=1; tokens_ok=0
  fi
  if ! grep -qF -- "$token:" <<< "$dark_block"; then
    printf 'FAIL  token %s missing in .dark\n' "$token"; status=1; tokens_ok=0
  fi
done
[ "$tokens_ok" -eq 1 ] && printf 'ok    live M3 tokens present in :root and .dark\n'

classes_ok=1
for cls in font-coaching tabular-nums m3-morph; do
  if ! grep -qE "^[[:space:]]*\.${cls}[[:space:]]*\{" "$SRC/index.css"; then
    printf 'FAIL  .%s missing in index.css\n' "$cls"; status=1; classes_ok=0
  fi
done
[ "$classes_ok" -eq 1 ] && printf 'ok    live utilities (.font-coaching, .tabular-nums, .m3-morph) present\n'

if grep -qF -- '-webkit-box-shadow: 0 0 0 1000px var(--bg-canvas) inset' "$SRC/index.css"; then
  printf 'ok    autofill wired to --bg-canvas\n'
else
  printf 'FAIL  autofill not wired to --bg-canvas\n'; status=1
fi

audio_ok=1; audio_count=0
while IFS= read -r audio_path; do
  [ -n "$audio_path" ] || continue
  audio_count=$((audio_count + 1))
  if [ ! -f "public${audio_path}" ]; then
    printf 'FAIL  missing audio file public%s\n' "$audio_path"; status=1; audio_ok=0
  fi
done < <(grep -oE '/audio/[A-Za-z0-9_./-]+\.mp3' "$SRC/data/scenarios.ts" | sort -u)
if [ "$audio_count" -ne 12 ]; then
  printf 'FAIL  expected 12 scenario audio paths, found %s\n' "$audio_count"; status=1; audio_ok=0
fi
[ "$audio_ok" -eq 1 ] && printf 'ok    all 12 scenario audio files exist in public/\n'

node scripts/verify-icons.mjs || status=1
node scripts/verify-engine.mjs || status=1
node scripts/verify-scenarios.mjs || status=1

printf '\nresult: %s\n' "$([ "$status" -eq 0 ] && echo pass || echo "violations found")"
exit "$status"
