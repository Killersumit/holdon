/**
 * Zero-dependency pure-TypeScript int8 n-gram Logistic Regression classifier.
 *
 * Mirrors scripts/ml/train_tiny_ml.py 1-to-1:
 *   - NFKC normalization, lowercasing, curly apostrophe fold
 *   - URL / 4+ digit placeholders (__url__, __num__)
 *   - Spoken filler stripping (uh/um/erm/hmm/ah/oh)
 *   - Word 1-2 n-grams (weight 1.0, excluding UNIGRAM_STOPWORDS as standalone unigrams)
 *   - Word-bounded char 4-5 n-grams on non-placeholder words >= 5 chars (weight charScale)
 *   - L2 document normalization over active in-vocab features
 */

import modelWeights from './modelWeights.json' with { type: 'json' }

export type MlCue = {
  cue: string
  contribution: number
}

export type MlClassificationResult = {
  signal: number
  logit: number
  triggered: boolean
  strong: boolean
  topCues: MlCue[]
}

const URL_SENTINEL = '\ue000'
const NUM_SENTINEL = '\ue001'

const URL_RE =
  /(?:https?:\/\/|www\.)\S+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|in|org|net|gov|edu|co|ly|io|me|info|biz|app|xyz|uk|us|ai|link|click|online|site|live|shop)(?:\/\S*)?/g
const NUM_RE = /\d{4,}/g
const CURLY_APOS_RE = /[\u2018\u2019\u02bc]/g
const KEEP_CHARS_RE = /[^a-z\u0900-\u097f' \ue000\ue001]/g
const FILLER_RE = /\b(?:uh+|um+|erm+|hmm+|ah+|oh+)\b/g
const FILLER_TOKEN_RE = /^(?:uh+|um+|erm+|hmm+|ah+|oh+)$/
const SPACE_RE = /\s+/g

const CHAR_SCALE = modelWeights.charScale
const SCALE = modelWeights.scale
const BIAS = modelWeights.bias
const THRESHOLD = modelWeights.threshold
const HIGH_THRESHOLD = modelWeights.highThreshold

// Shared with scripts/ml/train_tiny_ml.py: excluded as standalone unigrams, kept in bigrams.
const UNIGRAM_STOPWORDS = new Set<string>([
  'i', 'me', 'my', 'we', 'our', 'us', 'you', 'your', 'yours',
  'he', 'him', 'his', 'she', 'her', 'it', 'its', "it's",
  'they', 'them', 'their',
  'the', 'a', 'an',
  'is', 'am', 'are', 'was', 'were', 'be', 'been', 'being',
  'do', 'does', 'did', 'have', 'has', 'had',
  'will', 'would', 'shall', 'should', 'can', 'could', 'may', 'might', 'must',
  'and', 'or', 'but', 'so', 'if', 'then', 'than',
  'that', 'this', 'these', 'those',
  'to', 'of', 'in', 'on', 'at', 'for', 'with', 'by', 'from', 'as',
  'about', 'into', 'out', 'up', 'down',
  'just', 'also', 'very', 'well', 'really',
  'hi', 'hello', 'hey', 'okay', 'ok', 'yes', 'no', 'yeah', 'ha',
  'thank', 'thanks', 'please', 'sir', "ma'am", 'madam', 'mr', 'mrs', 'ms',
  'says', 'said', 'say', 'got', 'get', 'getting', 'take', 'taking',
  'need', 'needs', 'now', 'here', 'there',
  'what', 'when', 'where', 'who', 'how', 'why',
  'all', 'any', 'some', 'more', 'one', 'two', 'only', 'still',
  'right', 'let', 'know', 'going', 'want',
])

// Map avoids prototype-key collisions (e.g., "constructor", "toString", "__proto__").
const VOCAB = new Map<string, number>(Object.entries(modelWeights.vocab))

export function normalizeForModel(text: string): string {
  let s = text.normalize('NFKC').toLowerCase()
  s = s.replace(CURLY_APOS_RE, "'")
  s = s.replace(URL_RE, ` ${URL_SENTINEL} `)
  s = s.replace(NUM_RE, ` ${NUM_SENTINEL} `)
  s = s.replace(KEEP_CHARS_RE, ' ')
  s = s.replace(FILLER_RE, ' ')
  s = s.replace(SPACE_RE, ' ').trim()
  if (!s) return ''
  return s.replaceAll(URL_SENTINEL, '__url__').replaceAll(NUM_SENTINEL, '__num__')
}

export function extractModelFeatures(text: string): Set<string> {
  const norm = normalizeForModel(text)
  const feats = new Set<string>()
  if (!norm) return feats

  const tokens: string[] = []
  for (const rawTok of norm.split(' ')) {
    const tok = rawTok.replace(/^'+|'+$/g, '')
    if (tok && !FILLER_TOKEN_RE.test(tok)) {
      tokens.push(tok)
    }
  }
  if (tokens.length === 0) return feats

  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i]
    if (!UNIGRAM_STOPWORDS.has(tok)) {
      feats.add(tok)
    }
    if (i + 1 < tokens.length) {
      feats.add(`${tok} ${tokens[i + 1]}`)
    }
    if (tok === '__url__' || tok === '__num__' || tok.length < 5) {
      continue
    }
    const padded = `<${tok}>`
    const plen = padded.length
    for (const n of [4, 5]) {
      if (n > plen) break
      const limit = plen - n + 1
      for (let j = 0; j < limit; j += 1) {
        feats.add(`c:${padded.slice(j, j + n)}`)
      }
    }
  }

  return feats
}

function sigmoid(z: number): number {
  const clipped = z < -40 ? -40 : z > 40 ? 40 : z
  return 1 / (1 + Math.exp(-clipped))
}

function formatCueLabel(feature: string): string {
  return feature
    .replaceAll('__url__', 'link')
    .replaceAll('__num__', 'code/number')
}

export function classifyCallerText(text: string): MlClassificationResult {
  const feats = extractModelFeatures(text)
  const active: Array<{ feat: string; qWeight: number; rawVal: number }> = []
  let sumSq = 0

  for (const feat of feats) {
    const qWeight = VOCAB.get(feat)
    if (qWeight === undefined) continue
    const rawVal = feat.startsWith('c:') ? CHAR_SCALE : 1
    active.push({ feat, qWeight, rawVal })
    sumSq += rawVal * rawVal
  }

  const invNorm = sumSq > 0 ? 1 / Math.sqrt(sumSq) : 0
  let logit = BIAS

  const wordPositive: MlCue[] = []
  const charPositive: Array<{ cue: string; contribution: number }> = []

  for (const item of active) {
    const contrib = item.qWeight * SCALE * item.rawVal * invNorm
    logit += contrib
    if (contrib > 0) {
      if (item.feat.startsWith('c:')) {
        const cleaned = item.feat.slice(2).replace(/[<>]/g, '')
        if (cleaned.length > 0) {
          charPositive.push({ cue: cleaned, contribution: contrib })
        }
      } else {
        wordPositive.push({
          cue: formatCueLabel(item.feat),
          contribution: contrib,
        })
      }
    }
  }

  wordPositive.sort(
    (a, b) => b.contribution - a.contribution || a.cue.localeCompare(b.cue),
  )
  charPositive.sort(
    (a, b) => b.contribution - a.contribution || a.cue.localeCompare(b.cue),
  )

  const topCues: MlCue[] = []
  for (const item of wordPositive) {
    if (topCues.length >= 3) break
    if (!topCues.some((chosen) => chosen.cue === item.cue)) {
      topCues.push(item)
    }
  }
  if (topCues.length < 3) {
    for (const item of charPositive) {
      if (topCues.length >= 3) break
      const overlaps = topCues.some(
        (chosen) =>
          chosen.cue.includes(item.cue) || item.cue.includes(chosen.cue),
      )
      if (!overlaps) {
        topCues.push(item)
      }
    }
  }

  const signal = sigmoid(logit)
  return {
    signal,
    logit,
    triggered: signal >= THRESHOLD,
    strong: signal >= HIGH_THRESHOLD,
    topCues,
  }
}

export const MODEL_THRESHOLDS = {
  threshold: THRESHOLD,
  highThreshold: HIGH_THRESHOLD,
} as const
