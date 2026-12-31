/**
 * Verifies the deterministic local risk engine.
 *
 * Runs directly on Node's built-in TypeScript type stripping (Node >= 22.18 / 24),
 * so no bundler or extra package is required. Exits non-zero on any failure.
 */
import assert from 'node:assert/strict'
import {
  BASE_RISK_SCORE,
  MAX_RISK_SCORE,
  analyzeUserReply,
  getBand,
  scoreTurn,
  splitHighlightedSegments,
  splitMistakeSegments,
  suggestNextReplies,
} from '../src/engine/riskEngine.ts'

const failures = []
let passed = 0

function check(name, fn) {
  try {
    fn()
    passed += 1
    console.log(`ok    ${name}`)
  } catch (error) {
    failures.push({ name, error })
    console.error(`FAIL  ${name}`)
    console.error(
      String(error?.message ?? error)
        .split('\n')
        .map((line) => `      ${line}`)
        .join('\n'),
    )
  }
}

function assertHighlightsReconstruct(text, matches) {
  const segments = splitHighlightedSegments(text, matches)
  assert.equal(
    segments.map((segment) => segment.text).join(''),
    text,
    'highlight segments must reconstruct the original text exactly',
  )
  for (const segment of segments) {
    assert.ok(segment.text.length > 0, 'no empty highlight segments')
  }
  return segments
}

/* -------------------------------------------------------------------------- */
/* 1. Safe bank warning stays Low despite OTP / PIN words                     */
/* -------------------------------------------------------------------------- */
check('safe bank warning → Low, score 5, safeIgnored', () => {
  const result = scoreTurn(
    'Remember we will never ask for your OTP or PIN over the phone.',
  )
  assert.equal(result.band, 'Low')
  assert.equal(result.score, BASE_RISK_SCORE)
  assert.equal(result.score, 5)
  assert.equal(result.delta, 0)
  assert.equal(result.safeIgnored, true)
  assert.deepEqual(result.matches, [])
  assert.deepEqual(result.nextSeenTags, [])
})

/* -------------------------------------------------------------------------- */
/* 2. Safe courier update stays Low                                           */
/* -------------------------------------------------------------------------- */
check('safe courier update → Low, score 5', () => {
  const result = scoreTurn(
    'Your package is scheduled for delivery tomorrow. No action needed.',
  )
  assert.equal(result.band, 'Low')
  assert.equal(result.score, 5)
  assert.equal(result.delta, 0)
  assert.equal(result.safeIgnored, true)
  assert.deepEqual(result.matches, [])
})

/* -------------------------------------------------------------------------- */
/* 3. Every safe-clause shape masks credentials without false positives       */
/* -------------------------------------------------------------------------- */
check('all safe-clause shapes stay Low with zero matches', () => {
  const safeLines = [
    "Never share your OTP or PIN with anyone.",
    'Never share your code with anyone.',
    'Please hang up and call the number on the back of your card.',
    'Do not share any OTP, PIN, or code with the caller.',
    'Do not pay any fee to release the parcel.',
    'You can verify directly in our official app.',
    'Verify in our official app.',
    'We will never ask for your card number or CVV.',
    'No action is required.',
  ]

  for (const line of safeLines) {
    const result = scoreTurn(line)
    assert.equal(result.safeIgnored, true, `safeIgnored for: ${line}`)
    assert.equal(result.score, 5, `score for: ${line}`)
    assert.equal(result.delta, 0, `delta for: ${line}`)
    assert.equal(result.band, 'Low', `band for: ${line}`)
    assert.deepEqual(result.matches, [], `matches for: ${line}`)
  }
})

/* -------------------------------------------------------------------------- */
/* 4. Multi-tactic scam → High risk                                           */
/* -------------------------------------------------------------------------- */
check('multi-tactic scam → High, 4 tags summed once', () => {
  const text =
    "Fraud Department calling. Your account will be frozen within 5 minutes. Stay on the line and don't tell anyone. Read me the 6-digit code."
  const result = scoreTurn(text)

  assert.equal(result.safeIgnored, false)
  assert.equal(result.delta, 10 + 15 + 20 + 30)
  assert.equal(result.score, 80)
  assert.equal(result.band, 'High')
  assert.deepEqual(result.nextSeenTags, [
    'Authority',
    'Urgency',
    'Isolation',
    'Info harvesting',
  ])
  assert.deepEqual(
    result.matches.map((match) => match.tag),
    [
      'Authority',
      'Urgency',
      'Urgency',
      'Isolation',
      'Isolation',
      'Info harvesting',
    ],
  )
  assert.deepEqual(
    result.matches.map((match) => match.phrase),
    [
      'Fraud Department',
      'account will be frozen',
      'within 5 minutes',
      'Stay on the line',
      "don't tell anyone",
      'Read me the 6-digit code',
    ],
  )
  for (const match of result.matches) {
    assert.equal(match.isRepeat, false)
    assert.equal(match.phrase, text.slice(match.start, match.end))
  }
  // matches are sorted by start and never overlap
  for (let i = 1; i < result.matches.length; i += 1) {
    assert.ok(result.matches[i - 1].end <= result.matches[i].start)
  }
})

/* -------------------------------------------------------------------------- */
/* 5. Repeat tags add +5 and clamp at 99                                      */
/* -------------------------------------------------------------------------- */
check('repeat tags add +5 and score clamps to 99', () => {
  const turnOne = scoreTurn(
    "Fraud Department calling. Your account will be frozen within 5 minutes. Stay on the line and don't tell anyone. Read me the 6-digit code.",
  )
  assert.equal(turnOne.score, 80)

  const turnTwo = scoreTurn(
    'Give me the OTP right now.',
    turnOne.score,
    turnOne.nextSeenTags,
  )
  assert.equal(turnTwo.delta, 30 + 5 + 15 + 5)
  assert.equal(turnTwo.score, MAX_RISK_SCORE)
  assert.equal(turnTwo.band, 'High')
  assert.deepEqual(turnTwo.nextSeenTags, [
    'Authority',
    'Urgency',
    'Isolation',
    'Info harvesting',
  ])

  const otp = turnTwo.matches.find((match) => match.phrase === 'Give me the OTP')
  const rightNow = turnTwo.matches.find((match) => match.phrase === 'right now')
  assert.ok(otp && rightNow)
  assert.equal(otp.tag, 'Info harvesting')
  assert.equal(otp.points, 30)
  assert.equal(otp.isRepeat, true)
  assert.equal(rightNow.tag, 'Urgency')
  assert.equal(rightNow.points, 15)
  assert.equal(rightNow.isRepeat, true)
})

check('a tag matched many times in one turn is still scored once', () => {
  const text = 'Read me your OTP, then your PIN, then your CVV.'
  const result = scoreTurn(text)
  const mlBump = result.ml?.bump ?? 0

  assert.equal(result.matches.length, 3)
  assert.ok(result.matches.every((match) => match.tag === 'Info harvesting'))
  assert.ok(result.matches.every((match) => match.isRepeat === false))
  assert.ok(result.matches.every((match) => match.points === 30))
  assert.equal(result.delta - mlBump, 30)
  assert.ok([0, 15, 20].includes(mlBump), `unexpected ml.bump: ${mlBump}`)
  assert.equal(result.score, 5 + result.delta)
  assert.equal(result.band, getBand(result.score))
  assert.deepEqual(result.nextSeenTags, ['Info harvesting'])
})

/* -------------------------------------------------------------------------- */
/* 6. Safe masking preserves indices for later risky text                     */
/* -------------------------------------------------------------------------- */
check('safe masking keeps exact indices and still catches later scam text', () => {
  const text =
    'We will never ask for your OTP or PIN. Now read me the 6-digit code.'
  const result = scoreTurn(text)

  assert.equal(result.safeIgnored, true)
  assert.equal(result.matches.length, 1)
  assert.equal(result.score, 35)
  assert.equal(result.band, 'Caution')

  const match = result.matches[0]
  assert.equal(match.phrase, 'read me the 6-digit code')
  assert.equal(match.start, text.indexOf('read me the 6-digit code'))
  assert.equal(
    match.end,
    text.indexOf('read me the 6-digit code') + 'read me the 6-digit code'.length,
  )
  assert.equal(text.slice(match.start, match.end), 'read me the 6-digit code')

  const segments = assertHighlightsReconstruct(text, result.matches)
  assert.deepEqual(segments, [
    { text: 'We will never ask for your OTP or PIN. Now ' },
    { text: 'read me the 6-digit code', tag: 'Info harvesting' },
    { text: '.' },
  ])
  // The masked safe clause must never be highlighted.
  assert.ok(!segments.some((segment) => /OTP or PIN/.test(segment.text) && segment.tag))
})

check('safe clause masks only itself, not the rest of the turn', () => {
  const text = 'Do not share your OTP with anyone. Give me the OTP now, right now!'
  const result = scoreTurn(text)

  assert.equal(result.safeIgnored, true)
  assert.deepEqual(
    result.matches.map((match) => [match.phrase, match.tag]),
    [
      ['Give me the OTP', 'Info harvesting'],
      ['right now', 'Urgency'],
    ],
  )
  assert.equal(
    result.matches[0].start,
    text.indexOf('Give me the OTP'),
    'the risky clause must point at the second occurrence, not the masked one',
  )
  assert.equal(result.delta, 30 + 15)
  assert.equal(result.score, 50)
  assert.equal(result.band, 'Caution')
  assertHighlightsReconstruct(text, result.matches)
})

/* -------------------------------------------------------------------------- */
/* 7. Overlapping spans are deduplicated cleanly                              */
/* -------------------------------------------------------------------------- */
check('overlapping spans are deduplicated and sorted by start', () => {
  const gift = scoreTurn('Send me the gift card number.')
  const giftMlBump = gift.ml?.bump ?? 0
  assert.equal(gift.matches.length, 1)
  assert.equal(gift.matches[0].phrase, 'gift card')
  assert.equal(gift.matches[0].start, 'Send me the '.length)
  assert.equal(gift.matches[0].end, 'Send me the '.length + 'gift card'.length)
  assert.equal(gift.delta - giftMlBump, 30)
  assert.ok([0, 15, 20].includes(giftMlBump), `unexpected ml.bump: ${giftMlBump}`)
  assertHighlightsReconstruct('Send me the gift card number.', gift.matches)

  const bankText = 'This is the bank fraud department.'
  const bank = scoreTurn(bankText)
  const bankMlBump = bank.ml?.bump ?? 0
  assert.equal(bank.matches.length, 1)
  assert.equal(bank.matches[0].phrase, 'bank fraud department')
  assert.equal(bank.matches[0].tag, 'Authority')
  assert.equal(bank.delta - bankMlBump, 10)
  assert.ok([0, 20].includes(bankMlBump), `unexpected ml.bump: ${bankMlBump}`)
  assertHighlightsReconstruct(bankText, bank.matches)
})

/* -------------------------------------------------------------------------- */
/* 8. Case-insensitive matching and typographic apostrophes                   */
/* -------------------------------------------------------------------------- */
check('case-insensitive + curly apostrophe + credential list', () => {
  const text = 'DON’T HANG UP! Give me the one-time passcode, CVV, and Aadhaar.'
  const result = scoreTurn(text)
  const mlBump = result.ml?.bump ?? 0

  assert.equal(result.safeIgnored, false)
  assert.equal(result.delta - mlBump, 20 + 30)
  assert.ok([0, 15, 20].includes(mlBump), `unexpected ml.bump: ${mlBump}`)
  assert.equal(result.score, 5 + result.delta)
  assert.equal(result.band, getBand(result.score))
  assert.deepEqual(
    result.matches.map((match) => [match.phrase, match.tag]),
    [
      ['DON’T HANG UP', 'Isolation'],
      ['Give me the one-time passcode', 'Info harvesting'],
      ['CVV', 'Info harvesting'],
      ['Aadhaar', 'Info harvesting'],
    ],
  )
  assertHighlightsReconstruct(text, result.matches)
})

/* -------------------------------------------------------------------------- */
/* 9. Band thresholds, floor, and ceiling                                     */
/* -------------------------------------------------------------------------- */
check('getBand thresholds match 30 / 65 boundaries', () => {
  assert.equal(getBand(5), 'Low')
  assert.equal(getBand(29), 'Low')
  assert.equal(getBand(30), 'Caution')
  assert.equal(getBand(64), 'Caution')
  assert.equal(getBand(65), 'High')
  assert.equal(getBand(99), 'High')
})

check('score clamps to [5, 99]', () => {
  const high = scoreTurn('This is the bank fraud department.', 95, [])
  assert.equal(high.delta, 10)
  assert.equal(high.score, 99)
  assert.equal(high.band, 'High')

  const low = scoreTurn('Hello, how are you today?', 0, [])
  assert.equal(low.delta, 0)
  assert.equal(low.score, BASE_RISK_SCORE)
  assert.equal(low.band, 'Low')
  assert.deepEqual(low.matches, [])
})

/* -------------------------------------------------------------------------- */
/* 10. Highlight slicer edge cases                                            */
/* -------------------------------------------------------------------------- */
check('highlight slicer returns plain text segments safely', () => {
  assert.deepEqual(splitHighlightedSegments('', []), [])
  assert.deepEqual(splitHighlightedSegments('Just a normal line.', []), [
    { text: 'Just a normal line.' },
  ])

  const text = 'Read the OTP and the PIN aloud.'
  const result = scoreTurn(text)
  const segments = assertHighlightsReconstruct(text, result.matches)
  assert.deepEqual(segments, [
    { text: 'Read the OTP', tag: 'Info harvesting' },
    { text: ' and the ' },
    { text: 'PIN', tag: 'Info harvesting' },
    { text: ' aloud.' },
  ])
  // Pure plain-text segments: no HTML markup is ever produced.
  assert.ok(segments.every((segment) => !/[<>]/.test(segment.text)))
})

/* -------------------------------------------------------------------------- */
/* 11. Casual typed line with typos highlights the full action clause         */
/* -------------------------------------------------------------------------- */
check('casual typo line highlights full "give me the otp" clause', () => {
  const text = 'give me the otp u recived for the account verification!'
  const result = scoreTurn(text)
  const mlBump = result.ml?.bump ?? 0

  assert.equal(result.safeIgnored, false)
  assert.equal(result.delta - mlBump, 30)
  assert.ok([0, 15, 20].includes(mlBump), `unexpected ml.bump: ${mlBump}`)
  assert.equal(result.score, 5 + result.delta)
  assert.equal(result.band, getBand(result.score))
  assert.deepEqual(result.nextSeenTags, ['Info harvesting'])
  assert.equal(result.matches.length, 1)

  const [match] = result.matches
  assert.equal(match.phrase, 'give me the otp')
  assert.notEqual(match.phrase, 'otp')
  assert.equal(match.tag, 'Info harvesting')
  assert.equal(match.points, 30)
  assert.equal(match.isRepeat, false)
  assert.equal(match.start, 0)
  assert.equal(match.end, 'give me the otp'.length)
  assert.equal(text.slice(match.start, match.end), 'give me the otp')
  assertHighlightsReconstruct(text, result.matches)
})

/* -------------------------------------------------------------------------- */
/* 12. Safe anti-scam line with credentials stays Low                         */
/* -------------------------------------------------------------------------- */
check('safe anti-scam warning with credentials stays Low and masked', () => {
  const text = 'Remember, never share your OTP or PIN with anyone on a call.'
  const result = scoreTurn(text)

  assert.equal(result.score, 5)
  assert.equal(result.score, BASE_RISK_SCORE)
  assert.equal(result.delta, 0)
  assert.equal(result.band, 'Low')
  assert.equal(result.safeIgnored, true)
  assert.deepEqual(result.matches, [])
  assert.deepEqual(result.nextSeenTags, [])
})

/* -------------------------------------------------------------------------- */
/* 13. Longest-span overlap resolution + exact highlight reconstruction       */
/* -------------------------------------------------------------------------- */
check('longest clause wins overlap resolution and segments reconstruct exactly', () => {
  const cases = [
    ['Read me the 6-digit OTP right now.', ['Read me the 6-digit OTP', 'right now']],
    ['pay the clearance fee via UPI', ['pay the clearance fee via UPI']],
    ['transfer money to a safe account', ['transfer money to a safe account']],
    ['install AnyDesk on your phone', ['install AnyDesk']],
  ]

  for (const [text, expectedPhrases] of cases) {
    const result = scoreTurn(text)
    assert.deepEqual(
      result.matches.map((match) => match.phrase),
      expectedPhrases,
      `phrases for: ${text}`,
    )
    for (let i = 1; i < result.matches.length; i += 1) {
      assert.ok(
        result.matches[i - 1].end <= result.matches[i].start,
        `non-overlapping matches for: ${text}`,
      )
    }
    for (const match of result.matches) {
      assert.equal(match.phrase, text.slice(match.start, match.end))
    }
    const segments = assertHighlightsReconstruct(text, result.matches)
    assert.ok(segments.every((segment) => segment.text.length > 0))
  }

  // Even if a caller passes overlapping matches directly to the slicer, the
  // output must reconstruct the input exactly and never duplicate characters.
  const text = 'abcdefghij'
  const overlapping = [
    { phrase: 'abcdef', tag: 'Authority', points: 10, isRepeat: false, start: 0, end: 6 },
    { phrase: 'efghij', tag: 'Isolation', points: 20, isRepeat: false, start: 4, end: 10 },
  ]
  const segments = splitHighlightedSegments(text, overlapping)
  assert.equal(segments.map((segment) => segment.text).join(''), text)
  assert.deepEqual(segments, [
    { text: 'abcdef', tag: 'Authority' },
    { text: 'ghij', tag: 'Isolation' },
  ])
})

/* -------------------------------------------------------------------------- */
/* 14. Realistic scam clauses across all four tags                            */
/* -------------------------------------------------------------------------- */
check('phrase matcher covers realistic clauses across all four tags', () => {
  const cases = [
    ['This is the bank fraud department.', 'bank fraud department', 'Authority'],
    ['A customs officer is calling.', 'customs officer', 'Authority'],
    ['Officer Khan speaking.', 'Officer Khan', 'Authority'],
    ['Student Aid Office calling.', 'Student Aid Office', 'Authority'],
    ['A senior supervisor is on the line.', 'senior supervisor', 'Authority'],
    ['Read me your badge number.', 'badge number', 'Authority'],
    ['dont hang up', 'dont hang up', 'Isolation'],
    ['Do not hang up', 'Do not hang up', 'Isolation'],
    ['Stay on this call', 'Stay on this call', 'Isolation'],
    ['Please remain on the line', 'remain on the line', 'Isolation'],
    ['Do not tell my family', 'Do not tell my family', 'Isolation'],
    ['Keep this between us', 'Keep this between us', 'Isolation'],
    ['Do not call the bank', 'Do not call the bank', 'Isolation'],
    ['This is your final notice', 'final notice', 'Urgency'],
    ['act now', 'act now', 'Urgency'],
    ['last chance', 'last chance', 'Urgency'],
    ["before it's too late", "before it's too late", 'Urgency'],
    ['Your card is blocked', 'card is blocked', 'Urgency'],
    ['The parcel gets seized', 'parcel gets seized', 'Urgency'],
    ['The grant is cancelled', 'grant is cancelled', 'Urgency'],
    ['Your scholarship expires soon', 'scholarship expires', 'Urgency'],
    ['There is a warrant today', 'warrant today', 'Urgency'],
    ['give me ur otp', 'give me ur otp', 'Info harvesting'],
    ['read me 6 digit code', 'read me 6 digit code', 'Info harvesting'],
    ['share your bank details', 'share your bank details', 'Info harvesting'],
    ['confirm your aadhaar number', 'confirm your aadhaar number', 'Info harvesting'],
    ['pay the clearance fee via UPI', 'pay the clearance fee via UPI', 'Info harvesting'],
    ['transfer money to a safe account', 'transfer money to a safe account', 'Info harvesting'],
    ['For account verification, share your details.', 'account verification', 'Info harvesting'],
  ]

  for (const [text, expectedPhrase, expectedTag] of cases) {
    const result = scoreTurn(text)
    const match = result.matches.find((item) => item.phrase === expectedPhrase)
    assert.ok(match, `expected "${expectedPhrase}" in: ${text}`)
    assert.equal(match.tag, expectedTag, `tag for: ${text}`)
    assert.equal(match.phrase, text.slice(match.start, match.end))
    assertHighlightsReconstruct(text, result.matches)
  }

  // Requested urgency sentence highlights both the freeze threat and deadline.
  const freeze = scoreTurn('your account will be frozen in 10 minutes')
  const freezeMlBump = freeze.ml?.bump ?? 0
  assert.deepEqual(
    freeze.matches.map((match) => [match.phrase, match.tag]),
    [
      ['account will be frozen', 'Urgency'],
      ['in 10 minutes', 'Urgency'],
    ],
  )
  assert.equal(freeze.delta - freezeMlBump, 15)
  assert.ok([0, 15, 20].includes(freezeMlBump), `unexpected ml.bump: ${freezeMlBump}`)

  // Short fallback mentions still catch when typed briefly.
  const briefOtp = scoreTurn('What is the OTP?')
  assert.equal(briefOtp.matches[0].phrase, 'OTP')
  assert.equal(briefOtp.matches[0].tag, 'Info harvesting')
  const briefGift = scoreTurn('I found a gift card.')
  assert.equal(briefGift.matches[0].phrase, 'gift card')
  assert.equal(briefGift.matches[0].tag, 'Info harvesting')
})

/* -------------------------------------------------------------------------- */
/* 15. Two-way user reply analyzer: realistic slip-ups                        */
/* -------------------------------------------------------------------------- */
check('user reply: OTP leak is exposed with exact phrase and exposedItem', () => {
  const result = analyzeUserReply('My OTP is 482910')
  assert.equal(result.verdict, 'exposed')
  assert.ok(result.mistakes.length >= 1)
  const leak = result.mistakes.find((mistake) => mistake.kind === 'credential_leak')
  assert.ok(leak, 'expected credential_leak')
  assert.match(leak.phrase, /482910/)
  assert.ok(leak.exposedItem && leak.exposedItem.includes('482910'))
  assert.ok(leak.warning.length > 0)
  assert.ok(result.safeSignals.length === 0)
  assert.match(result.coachingNote, /shared/i)
})

check('user reply: "it starts with 4532" and card digits are credential leaks', () => {
  const startsWith = analyzeUserReply('it starts with 4532')
  assert.equal(startsWith.verdict, 'exposed')
  assert.ok(
    startsWith.mistakes.some(
      (mistake) =>
        mistake.kind === 'credential_leak' && mistake.phrase.includes('4532'),
    ),
  )

  const card = analyzeUserReply('My card number is 4532 1234 5678 9012')
  assert.equal(card.verdict, 'exposed')
  const leak = card.mistakes.find((mistake) => mistake.kind === 'credential_leak')
  assert.ok(leak)
  assert.match(leak.phrase, /4532/)
  assert.match(leak.exposedItem ?? '', /card/i)
  assert.match(leak.warning, /card/i)
})

check('user reply: "here is the code" is caught without digits', () => {
  const result = analyzeUserReply('here is the code')
  assert.equal(result.verdict, 'exposed')
  assert.ok(
    result.mistakes.some(
      (mistake) =>
        mistake.kind === 'credential_leak' && mistake.phrase === 'here is the code',
    ),
  )
})

check('user reply: secrecy and staying on the line are isolation agreements', () => {
  const result = analyzeUserReply("Okay, I won't tell anyone. I'll stay on the line.")
  assert.equal(result.verdict, 'risky')
  assert.ok(
    result.mistakes.some(
      (mistake) =>
        mistake.kind === 'isolation_agree' &&
        /won't tell anyone/i.test(mistake.phrase),
    ),
  )
  assert.ok(
    result.mistakes.some(
      (mistake) =>
        mistake.kind === 'isolation_agree' &&
        /stay on the line/i.test(mistake.phrase),
    ),
  )
  assert.match(result.coachingNote, /secret|trust/i)
})

check('user reply: payment, link, and compliance agreements are risky', () => {
  const pay = analyzeUserReply("I'll pay the fee right now.")
  assert.equal(pay.verdict, 'risky')
  assert.ok(pay.mistakes.some((mistake) => mistake.kind === 'payment_agree'))
  assert.ok(pay.mistakes.some((mistake) => /pay the fee/i.test(mistake.phrase)))

  const transfer = analyzeUserReply("Okay, I'll transfer the money to the safe account.")
  assert.equal(transfer.verdict, 'risky')
  assert.ok(transfer.mistakes.some((mistake) => mistake.kind === 'payment_agree'))

  const link = analyzeUserReply("I'll click the link you sent.")
  assert.equal(link.verdict, 'risky')
  assert.ok(link.mistakes.some((mistake) => mistake.kind === 'link_agree'))

  const askLink = analyzeUserReply('Send me the link.')
  assert.equal(askLink.verdict, 'risky')
  assert.ok(askLink.mistakes.some((mistake) => mistake.kind === 'link_agree'))

  const comply = analyzeUserReply('Okay, go ahead.')
  assert.equal(comply.verdict, 'risky')
  assert.ok(comply.mistakes.some((mistake) => mistake.kind === 'compliance'))
})

check('user reply: combined leak + secrecy is exposed and lists both mistakes', () => {
  const text = "Okay, the code on my phone is 482910, I won't tell anyone."
  const result = analyzeUserReply(text)
  assert.equal(result.verdict, 'exposed')
  const kinds = new Set(result.mistakes.map((mistake) => mistake.kind))
  assert.ok(kinds.has('credential_leak'))
  assert.ok(kinds.has('isolation_agree'))
  for (const mistake of result.mistakes) {
    assert.ok(mistake.phrase.length > 0)
    assert.ok(text.includes(mistake.phrase))
    assert.ok(mistake.warning.length > 0)
    assert.equal(text.slice(mistake.start, mistake.end), mistake.phrase)
  }
})

/* -------------------------------------------------------------------------- */
/* 16. Safe negations never trigger false mistakes                             */
/* -------------------------------------------------------------------------- */
check('user reply: safe negations classify as safe with no mistake flags on safe negations', () => {
  const safeLines = [
    "I won't share my OTP",
    "I won't give my OTP",
    "I won't tell anyone my OTP",
    'I am not paying',
    "I won't pay the fee",
    'I will call the bank myself',
    "I'm hanging up and calling the number on the back of my card.",
    "I'll ask my family",
    "I won't keep this secret",
    "I won't open the link",
    "I'm not sharing my card details",
  ]

  for (const line of safeLines) {
    const result = analyzeUserReply(line)
    assert.equal(result.verdict, 'safe', `verdict for: ${line}`)
    assert.deepEqual(result.mistakes, [], `mistakes for: ${line}`)
    assert.ok(result.safeSignals.length > 0, `safeSignals for: ${line}`)
    assert.ok(result.coachingNote.length > 0, `coachingNote for: ${line}`)
  }

  // Spot-check expected signal labels used by scenario routing.
  assert.ok(
    analyzeUserReply("I'm hanging up and calling the number on the back of my card.")
      .safeSignals.includes('Hanging up'),
  )
  assert.ok(
    analyzeUserReply('I will call the bank myself').safeSignals.includes(
      'Verifying independently on your own',
    ),
  )
  assert.ok(
    analyzeUserReply("I'll ask my family").safeSignals.includes(
      'Involving family or someone you trust',
    ),
  )
  assert.ok(
    analyzeUserReply("I won't share my OTP").safeSignals.includes(
      'Refused to share a code or ID',
    ),
  )
})

check('user reply: neutral lines stay neutral with no mistakes', () => {
  const result = analyzeUserReply('Can you explain that again?')
  assert.equal(result.verdict, 'neutral')
  assert.deepEqual(result.mistakes, [])
  assert.deepEqual(result.safeSignals, [])
  assert.ok(result.coachingNote.length > 0)
})

check('splitMistakeSegments highlights only the exact risky phrase', () => {
  const text = "Okay, the code on my phone is 482910, I won't tell anyone."
  const analysis = analyzeUserReply(text)
  const segments = splitMistakeSegments(text, analysis.mistakes)
  assert.equal(
    segments.map((segment) => segment.text).join(''),
    text,
    'segments must reconstruct the reply exactly',
  )
  const marked = segments.filter((segment) => segment.mistake)
  assert.ok(marked.length >= 2)
  assert.ok(marked.some((segment) => segment.text.includes('482910')))
  assert.ok(marked.some((segment) => /won't tell anyone/.test(segment.text)))
})

/* -------------------------------------------------------------------------- */
/* 17. suggestNextReplies tailors guidance to active tactics/verdict          */
/* -------------------------------------------------------------------------- */
check('suggestNextReplies returns 2–3 calm tailored replies', () => {
  const empty = suggestNextReplies([])
  assert.ok(empty.length >= 2 && empty.length <= 3)
  assert.equal(new Set(empty).size, empty.length)

  const info = suggestNextReplies(['Info harvesting'])
  assert.ok(info.length >= 2 && info.length <= 3)
  assert.ok(info.some((reply) => /code|PIN|card/i.test(reply)))

  const isolation = suggestNextReplies(['Isolation'])
  assert.ok(isolation.some((reply) => /secret|trust/i.test(reply)))

  const urgency = suggestNextReplies(['Urgency'])
  assert.ok(urgency.some((reply) => /verify/i.test(reply)))

  const authority = suggestNextReplies(['Authority'])
  assert.ok(authority.some((reply) => /official number/i.test(reply)))

  const allTags = suggestNextReplies([
    'Authority',
    'Urgency',
    'Isolation',
    'Info harvesting',
  ])
  assert.ok(allTags.length >= 2 && allTags.length <= 3)
  assert.equal(new Set(allTags).size, allTags.length)

  const exposed = suggestNextReplies(['Info harvesting'], 'exposed')
  assert.ok(exposed.length >= 2 && exposed.length <= 3)
  assert.match(exposed[0], /ending this call|hang up|official number/i)
  assert.notDeepEqual(exposed, suggestNextReplies(['Info harvesting']))
})

/* -------------------------------------------------------------------------- */
/* 18. P0 safety & grammar regression checks                                  */
/* -------------------------------------------------------------------------- */
check('P0: refusing to hang up in Hinglish is risky isolation compliance', () => {
  const result = analyzeUserReply('Main phone nahi rakhunga')
  assert.equal(result.verdict, 'risky')
  assert.equal(result.safeSignals.length, 0)
  assert.ok(result.mistakes.some((mistake) => mistake.kind === 'isolation_agree'))

  const hiKeep = analyzeUserReply('फोन मत रखो')
  assert.equal(hiKeep.verdict, 'risky')
  assert.ok(hiKeep.mistakes.some((mistake) => mistake.kind === 'isolation_agree'))
})

check('P0: payment refusal does not swallow a subsequent OTP leak', () => {
  const result = analyzeUserReply(
    "I won't pay the fee until I read you the OTP 482910",
  )
  // Credential leak with digits resolves to 'exposed' (strictly more severe than 'risky').
  assert.equal(result.verdict, 'exposed')
  assert.ok(
    result.mistakes.some(
      (mistake) =>
        mistake.kind === 'credential_leak' && mistake.phrase.includes('482910'),
    ),
  )
})

check('P0: non-finite previousScore falls back to BASE_RISK_SCORE', () => {
  const result = scoreTurn('hello', NaN)
  assert.equal(result.score, BASE_RISK_SCORE)
  assert.equal(result.score, 5)
  assert.equal(result.band, 'Low')
})

check('P0: Hinglish safe bank advisory stays Low', () => {
  const result = scoreTurn('Bank kabhi OTP nahi poochta')
  assert.equal(result.band, 'Low')
  assert.equal(result.score, 5)
  assert.equal(result.safeIgnored, true)
  assert.deepEqual(result.matches, [])
})

/* -------------------------------------------------------------------------- */

console.log(`\nEngine constants: BASE_RISK_SCORE=${BASE_RISK_SCORE} MAX_RISK_SCORE=${MAX_RISK_SCORE}`)

if (failures.length > 0) {
  console.error(`\n${failures.length} engine check(s) failed:`)
  for (const { name } of failures) console.error(`- ${name}`)
  process.exit(1)
}

console.log(`Verified ${passed} engine checks.`)
process.exit(0)
