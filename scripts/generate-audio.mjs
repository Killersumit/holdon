#!/usr/bin/env node
/**
 * Generates the 12 pre-rendered scenario voice clips (mono MP3) with Kokoro-82M
 * (kokoro-onnx int8) straight from `src/data/scenarios.ts`, so audio can never
 * drift from the on-screen transcripts.
 *
 * Everything temporary (venv, ONNX model, voices bin, manifest, wavs, worker)
 * lives OUTSIDE the repo in /tmp/kokoro-tts.
 *
 * Usage:
 *   node scripts/generate-audio.mjs
 *
 * Prerequisites (one-time, done outside the repo):
 *   uv venv --python 3.12 /tmp/kokoro-tts/venv
 *   uv pip install --python /tmp/kokoro-tts/venv/bin/python kokoro-onnx soundfile
 *   /tmp/kokoro-tts/kokoro-v1.0.int8.onnx
 *   /tmp/kokoro-tts/voices-v1.0.bin
 */

import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, '..')
const SCENARIOS_FILE = path.join(REPO_ROOT, 'src/data/scenarios.ts')
const PUBLIC_DIR = path.join(REPO_ROOT, 'public')
const TMP_DIR = '/tmp/kokoro-tts'
const VENV_PYTHON = path.join(TMP_DIR, 'venv/bin/python')
const MODEL_PATH = path.join(TMP_DIR, 'kokoro-v1.0.int8.onnx')
const VOICES_PATH = path.join(TMP_DIR, 'voices-v1.0.bin')
const MANIFEST_PATH = path.join(TMP_DIR, 'manifest.json')
const WORKER_PATH = path.join(TMP_DIR, 'synthesize.py')

const MIN_BYTES = 5 * 1024

/** Distinct voice per on-screen speaker (with safe fallbacks if unavailable). */
const SPEAKER_VOICES = {
  'SafeHarbor Bank': { voice: 'am_michael', fallbacks: ['am_michael', 'am_puck', 'am_onyx', 'af_heart'] },
  'SwiftShip Desk': { voice: 'af_sarah', fallbacks: ['af_sarah', 'af_nicole', 'af_heart', 'bf_emma'] },
  'Officer Khan': { voice: 'bm_george', fallbacks: ['bm_george', 'bm_fable', 'am_onyx', 'am_michael'] },
  'Student Aid Office': { voice: 'af_bella', fallbacks: ['af_bella', 'af_heart', 'af_nova', 'bf_isabella'] },
}
const DEFAULT_VOICE = { voice: 'af_heart', fallbacks: ['af_heart', 'am_michael', 'am_puck'] }

function fail(message) {
  console.error(`\n[generate-audio] ERROR: ${message}`)
  process.exit(1)
}

/** Load turns directly from scenarios.ts (native TS import on Node 22.18+/24). */
async function loadTurns() {
  const source = fs.readFileSync(SCENARIOS_FILE, 'utf8')
  try {
    const mod = await import(`${pathToFileURL(SCENARIOS_FILE).href}?t=${Date.now()}`)
    if (Array.isArray(mod.SCENARIOS)) {
      return mod.SCENARIOS.flatMap((scenario) =>
        scenario.turns.map((turn) => ({
          scenarioId: scenario.id,
          turnId: turn.id,
          audioSrc: turn.audioSrc,
          speakerName: turn.speakerName,
          transcript: turn.transcript,
        })),
      )
    }
  } catch {
    // Fall through to lightweight source parser below.
  }

  // Fallback parser: read each turn's speakerName / audioSrc / transcript literals.
  const evalLiteral = (lit) => Function(`"use strict"; return (${lit})`)()
  const strLit = `(?:'(?:\\\\.|[^'\\\\])*'|"(?:\\\\.|[^"\\\\])*"|\`(?:\\\\.|[^\`\\\\])*\`)`
  const re = new RegExp(
    `speakerName:\\s*(${strLit})\\s*,\\s*speakerRole:\\s*${strLit}\\s*,\\s*audioSrc:\\s*(${strLit})\\s*,\\s*transcript:\\s*(${strLit})`,
    'g',
  )
  const turns = []
  for (const match of source.matchAll(re)) {
    turns.push({
      scenarioId: 'unknown',
      turnId: 'unknown',
      speakerName: evalLiteral(match[1]),
      audioSrc: evalLiteral(match[2]),
      transcript: evalLiteral(match[3]),
    })
  }
  if (turns.length === 0) throw new Error('Could not extract any turns from src/data/scenarios.ts')
  return turns
}

function buildManifest(turns) {
  return turns.map((turn) => {
    const mapping = SPEAKER_VOICES[turn.speakerName] ?? DEFAULT_VOICE
    return {
      ...turn,
      voice: mapping.voice,
      fallbackVoices: mapping.fallbacks,
    }
  })
}

function writePythonWorker() {
  const code = `#!/usr/bin/env python3
"""Temporary Kokoro-82M (kokoro-onnx int8) synthesizer for scripts/generate-audio.mjs."""
import json
import os
import subprocess
import sys

import soundfile as sf
from kokoro_onnx import Kokoro

TMP_DIR = "/tmp/kokoro-tts"
MODEL_PATH = os.path.join(TMP_DIR, "kokoro-v1.0.int8.onnx")
VOICES_PATH = os.path.join(TMP_DIR, "voices-v1.0.bin")
MANIFEST_PATH = os.path.join(TMP_DIR, "manifest.json")
PUBLIC_DIR = sys.argv[1]

with open(MANIFEST_PATH, "r", encoding="utf-8") as fh:
    manifest = json.load(fh)

kokoro = Kokoro(MODEL_PATH, VOICES_PATH)
try:
    available = set(kokoro.get_voices())
except Exception as exc:  # never crash on voice enumeration
    print(f"[generate-audio] WARN: get_voices() failed ({exc}); proceeding without validation", flush=True)
    available = set()

print(f"[generate-audio] Kokoro voices available: {len(available)}", flush=True)

for item in manifest:
    desired = item["voice"]
    voice = desired
    if available and desired not in available:
        voice = next((v for v in item.get("fallbackVoices", []) if v in available), None)
        if voice is None:
            voice = next((v for v in ("af_heart", "am_michael") if v in available), sorted(available)[0])
        print(f"[generate-audio] WARN: voice '{desired}' missing; using fallback '{voice}' for {item['speakerName']}", flush=True)

    samples, sample_rate = kokoro.create(
        item["transcript"],
        voice=voice,
        speed=1.12,
        lang="en-us",
        sentence_pause=0.18,
        clause_pause=0.06,
    )

    rel = item["audioSrc"].lstrip("/")
    out_path = os.path.join(PUBLIC_DIR, rel)
    os.makedirs(os.path.dirname(out_path), exist_ok=True)

    wav_path = os.path.join(TMP_DIR, f"tmp-{item['turnId']}.wav")
    sf.write(wav_path, samples, sample_rate)

    cmd = [
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
        "-i", wav_path,
        "-ac", "1", "-ar", "24000", "-b:a", "64k",
        "-af", "loudnorm=I=-16:TP=-1.5:LRA=11",
        out_path,
    ]
    result = subprocess.run(cmd, capture_output=True, text=True)
    if result.returncode != 0:
        print(json.dumps({"ok": False, "audioSrc": item["audioSrc"], "error": result.stderr.strip()}), flush=True)
        sys.exit(1)

    try:
        os.remove(wav_path)
    except OSError:
        pass

    print(json.dumps({
        "ok": True,
        "audioSrc": item["audioSrc"],
        "speakerName": item["speakerName"],
        "voice": voice,
        "attemptedVoice": desired,
        "bytes": os.path.getsize(out_path),
        "durationSec": round(len(samples) / float(sample_rate), 2),
    }), flush=True)
`
  fs.writeFileSync(WORKER_PATH, code, 'utf8')
}

function probeDurationSec(filePath) {
  const res = spawnSync(
    'ffprobe',
    ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', filePath],
    { encoding: 'utf8' },
  )
  if (res.status !== 0) return null
  const value = Number.parseFloat(res.stdout.trim())
  return Number.isFinite(value) ? value : null
}

function printTable(rows) {
  const headers = ['File', 'Speaker', 'Voice', 'Size', 'Duration']
  const data = rows.map((r) => [
    r.file,
    r.speaker,
    r.voice,
    `${(r.bytes / 1024).toFixed(1)} KB`,
    r.durationSec == null ? 'n/a' : `${r.durationSec.toFixed(2)}s`,
  ])
  const widths = headers.map((h, i) => Math.max(h.length, ...data.map((row) => row[i].length)))
  const line = (cells) => cells.map((cell, i) => cell.padEnd(widths[i])).join('  ')
  console.log('')
  console.log(line(headers))
  console.log(widths.map((w) => '-'.repeat(w)).join('  '))
  for (const row of data) console.log(line(row))
}

async function main() {
  // --- Preflight checks -----------------------------------------------------
  if (!fs.existsSync(SCENARIOS_FILE)) fail(`Missing ${SCENARIOS_FILE}`)
  if (!fs.existsSync(VENV_PYTHON)) {
    fail(
      `Missing venv at ${VENV_PYTHON}. Create it with:\n` +
        `  mkdir -p /tmp/kokoro-tts && uv venv --python 3.12 /tmp/kokoro-tts/venv\n` +
        `  uv pip install --python /tmp/kokoro-tts/venv/bin/python kokoro-onnx soundfile`,
    )
  }
  if (!fs.existsSync(MODEL_PATH) || fs.statSync(MODEL_PATH).size === 0) {
    fail(
      `Missing/empty model at ${MODEL_PATH}. Download with:\n` +
        `  curl -fL -o /tmp/kokoro-tts/kokoro-v1.0.int8.onnx https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.int8.onnx`,
    )
  }
  if (!fs.existsSync(VOICES_PATH) || fs.statSync(VOICES_PATH).size === 0) {
    fail(
      `Missing/empty voices file at ${VOICES_PATH}. Download with:\n` +
        `  curl -fL -o /tmp/kokoro-tts/voices-v1.0.bin https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin`,
    )
  }
  for (const bin of ['ffmpeg', 'ffprobe']) {
    const check = spawnSync(bin, ['-version'], { stdio: 'ignore' })
    if (check.error || check.status !== 0) fail(`'${bin}' is not installed or not on PATH.`)
  }

  // --- Read turns straight from src/data/scenarios.ts -----------------------
  const turns = await loadTurns()
  if (turns.length === 0) fail('No turns found in src/data/scenarios.ts')

  const seen = new Set()
  for (const turn of turns) {
    if (seen.has(turn.audioSrc)) fail(`Duplicate audioSrc in scenarios.ts: ${turn.audioSrc}`)
    seen.add(turn.audioSrc)
    if (!turn.transcript?.trim()) fail(`Empty transcript for ${turn.audioSrc}`)
  }

  const manifest = buildManifest(turns)
  fs.mkdirSync(TMP_DIR, { recursive: true })
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2), 'utf8')
  console.log(`[generate-audio] Extracted ${manifest.length} turns from src/data/scenarios.ts`)

  // --- Synthesize via temporary Python worker outside the repo --------------
  writePythonWorker()
  const py = spawnSync(VENV_PYTHON, [WORKER_PATH, PUBLIC_DIR], {
    encoding: 'utf8',
    env: { ...process.env, OMP_NUM_THREADS: process.env.OMP_NUM_THREADS ?? '2' },
    maxBuffer: 16 * 1024 * 1024,
  })
  if (py.stdout) process.stdout.write(py.stdout)
  if (py.stderr) process.stderr.write(py.stderr)
  if (py.error) fail(`Failed to launch Kokoro worker: ${py.error.message}`)
  if (py.status !== 0) fail(`Kokoro synthesis failed with exit code ${py.status}`)

  const results = py.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith('{'))
    .map((line) => JSON.parse(line))
  const failed = results.filter((r) => !r.ok)
  if (failed.length > 0) fail(`Synthesis failed for: ${failed.map((r) => r.audioSrc).join(', ')}`)

  // --- Verify every audioSrc exists and is > 5 KB ---------------------------
  const rows = []
  const missing = []
  const tooSmall = []
  for (const turn of manifest) {
    const rel = turn.audioSrc.replace(/^\/+/, '')
    const outPath = path.join(PUBLIC_DIR, rel)
    if (!fs.existsSync(outPath)) {
      missing.push(turn.audioSrc)
      continue
    }
    const bytes = fs.statSync(outPath).size
    if (bytes <= MIN_BYTES) tooSmall.push(`${turn.audioSrc} (${bytes} bytes)`)
    const result = results.find((r) => r.audioSrc === turn.audioSrc)
    const durationSec = probeDurationSec(outPath) ?? result?.durationSec ?? null
    rows.push({
      file: `public/${rel}`,
      speaker: turn.speakerName,
      voice: result?.voice ?? turn.voice,
      bytes,
      durationSec,
    })
  }

  printTable(rows)

  if (missing.length || tooSmall.length) {
    if (missing.length) console.error(`\nMissing outputs: ${missing.join(', ')}`)
    if (tooSmall.length) console.error(`Outputs <= 5 KB: ${tooSmall.join(', ')}`)
    process.exit(1)
  }

  // Clean up any leftover temp wav files.
  for (const entry of fs.readdirSync(TMP_DIR)) {
    if (entry.endsWith('.wav')) fs.rmSync(path.join(TMP_DIR, entry), { force: true })
  }

  console.log(
    `\n[generate-audio] OK: ${rows.length}/${manifest.length} clips generated, all > ${MIN_BYTES / 1024} KB.`,
  )
}

main().catch((err) => fail(err?.stack ?? String(err)))
