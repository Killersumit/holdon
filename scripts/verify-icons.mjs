import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const require = createRequire(import.meta.url)
const pkg = JSON.parse(
  readFileSync(require.resolve('@withicons/react/package.json'), 'utf8'),
)

const root = await import('@withicons/react')
const line = await import('@withicons/react/line')

/** Required intent -> accepted real export names, in preference order. */
const REQUIRED_INTENTS = {
  phone: ['Phone'],
  phoneOff: ['PhoneOff'],
  mic: ['Mic', 'Microphone'],
  volume: ['Volume'],
  volumeOff: ['VolumeOff'],
  shield: ['Shield'],
  shieldAlert: ['ShieldAlert'],
  alertTriangle: ['AlertTriangle'],
  smartphone: ['Smartphone'],
  menu: ['Menu'],
  sun: ['Sun'],
  moon: ['Moon'],
  close: ['Close'],
  check: ['Check'],
  replay: ['Replay', 'RotateCcw', 'Refresh'],
  captions: ['Captions', 'MessageSquare'],
}

const failures = []
const verified = []

for (const [intent, candidates] of Object.entries(REQUIRED_INTENTS)) {
  const exportName = candidates.find((name) => root[name])
  if (!exportName) {
    failures.push(`${intent}: none of ${candidates.join(', ')} are exported`)
    continue
  }

  if (root[exportName] !== line[exportName]) {
    failures.push(`${intent}: ${exportName} from root does not match @withicons/react/line`)
  }

  const markup = renderToStaticMarkup(
    React.createElement(root[exportName], { size: 18 }),
  )
  const isLineStyle =
    markup.includes('fill="none"') &&
    markup.includes('stroke="currentColor"') &&
    markup.includes('stroke-width="1.75"') &&
    markup.includes('stroke-linecap="round"') &&
    markup.includes('stroke-linejoin="round"') &&
    markup.includes('aria-hidden="true"')

  if (!isLineStyle) {
    failures.push(`${intent}: ${exportName} did not render the line style`)
  }

  verified.push({ intent, exportName })
}

console.log(`@withicons/react ${pkg.version}`)
console.log(
  'Style: line — named exports from the package root are pre-bound to the line style.',
)
console.log(
  'Pattern: import { Phone } from \'@withicons/react\' (no variant prop). Generic <Icon name="phone" variant="line" /> is equivalent.',
)
console.log(
  'Probe: fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"',
)
console.log('')
console.log('Intent          Export')
console.log('--------------  ----------------')
for (const { intent, exportName } of verified) {
  console.log(`${intent.padEnd(14)}  ${exportName}`)
}

if (failures.length > 0) {
  console.error('\nIcon verification failed:')
  for (const failure of failures) console.error(`- ${failure}`)
  process.exit(1)
}

console.log(`\nVerified ${verified.length}/${Object.keys(REQUIRED_INTENTS).length} icon intents.`)
process.exit(0)
