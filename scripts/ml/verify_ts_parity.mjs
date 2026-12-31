/**
 * Verifies exact numerical parity between Python (scripts/ml/train_tiny_ml.py)
 * and TypeScript (src/engine/mlClassifier.ts) on 20 samples from val.jsonl.
 *
 * Exits non-zero if max absolute logit difference >= 1e-5.
 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { classifyCallerText } from '../../src/engine/mlClassifier.ts'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, '../..')
const valPath = path.join(__dirname, 'data/splits/val.jsonl')
const weightsPath = path.join(repoRoot, 'src/engine/modelWeights.json')

const lines = fs
  .readFileSync(valPath, 'utf-8')
  .split('\n')
  .map((l) => l.trim())
  .filter(Boolean)

// Pick 20 evenly spaced samples across val.jsonl (covers both sources and labels).
const sampleTexts = []
const step = Math.max(1, Math.floor(lines.length / 20))
for (let i = 0; i < lines.length && sampleTexts.length < 20; i += step) {
  sampleTexts.push(JSON.parse(lines[i]).text)
}
assert.equal(sampleTexts.length, 20)

const pyScript = `
import json, sys, math
sys.path.insert(0, ${JSON.stringify(__dirname)})
import train_tiny_ml as trainer

payload = json.loads(sys.stdin.read())
model = json.load(open(${JSON.stringify(weightsPath)}, encoding="utf-8"))
vocab = model["vocab"]
scale = float(model["scale"])
bias = float(model["bias"])
char_scale = float(model["charScale"])

out = []
for text in payload:
    feats = trainer.extract_features(text)
    active = []
    sum_sq = 0.0
    for f in feats:
        qv = vocab.get(f)
        if qv is not None:
            raw = char_scale if f.startswith("c:") else 1.0
            active.append((qv, raw))
            sum_sq += raw * raw
    inv_norm = (1.0 / math.sqrt(sum_sq)) if sum_sq > 0.0 else 0.0
    logit = bias + sum(qv * scale * raw * inv_norm for qv, raw in active)
    sig = float(trainer.sigmoid(logit))
    out.append({"logit": logit, "signal": sig})

print(json.dumps(out))
`

const pyRaw = execFileSync('python3', ['-c', pyScript], {
  input: JSON.stringify(sampleTexts),
  encoding: 'utf-8',
})
const pyResults = JSON.parse(pyRaw)

let maxLogitDiff = 0
let maxSignalDiff = 0

for (let i = 0; i < sampleTexts.length; i += 1) {
  const ts = classifyCallerText(sampleTexts[i])
  const py = pyResults[i]
  const logitDiff = Math.abs(ts.logit - py.logit)
  const signalDiff = Math.abs(ts.signal - py.signal)
  if (logitDiff > maxLogitDiff) maxLogitDiff = logitDiff
  if (signalDiff > maxSignalDiff) maxSignalDiff = signalDiff
  console.log(
    `  [${String(i + 1).padStart(2, '0')}] py_logit=${py.logit.toFixed(8)}  ts_logit=${ts.logit.toFixed(8)}  ` +
      `diff=${logitDiff.toExponential(2)}  cues=[${ts.topCues.map((c) => c.cue).join(', ')}]`,
  )
}

console.log(`\nMax logit diff:  ${maxLogitDiff.toExponential(4)}`)
console.log(`Max signal diff: ${maxSignalDiff.toExponential(4)}`)
assert.ok(maxLogitDiff < 1e-5, `logit parity failed: ${maxLogitDiff} >= 1e-5`)
console.log('PARITY OK (< 1e-5)')
