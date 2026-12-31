/**
 * Layer B — compositional concept extractors and local benign dampeners.
 *
 * All extractors run against the length-preserving normalized text, so every
 * start/end offset maps 1:1 to the original caller line.
 */

import type {
  ConceptId,
  ConceptSignal,
  ConceptStrength,
  LanguageTag,
  SignalMatch,
  TacticTag,
} from './types.ts'
import { detectLanguage } from './normalize.ts'

export type EngineConceptSignal = ConceptSignal & {
  /** Whether this concept awards its canonical tactic tag to the turn budget. */
  awardsTag?: boolean
}

export type DampenerRule =
  | 'gift_card'
  | 'finance_sentence'
  | 'bank_notice'
  | 'tracking_info'
  | 'conditional_delivery_pin'
  | 'urgency_sentence'
  | 'no_fee'
  | 'classroom'
  | 'meta_discussion'

export type DampenerHit = {
  id: string
  start: number
  end: number
  sentenceStart: number
  sentenceEnd: number
  suppressConcepts: readonly ConceptId[]
  legacyRule?: DampenerRule
}

/* Unicode-aware boundaries: JS `\b` is ASCII-only and unsafe for Devanagari.
 * Exclude danda (U+0964) and double danda (U+0965) from the letter class so
 * clauses ending immediately before a sentence terminator still match. */
const START = String.raw`(?<![a-z0-9\u0900-\u0963\u0966-\u097f])`
const END = String.raw`(?![a-z0-9\u0900-\u0963\u0966-\u097f])`

function forEachMatch(
  pattern: RegExp,
  text: string,
  cb: (match: RegExpExecArray, start: number, end: number) => void,
): void {
  const flags = pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`
  const regex = new RegExp(pattern.source, flags)
  let found: RegExpExecArray | null
  while ((found = regex.exec(text)) !== null) {
    if (found[0].length === 0) {
      regex.lastIndex += 1
      continue
    }
    cb(found, found.index, found.index + found[0].length)
  }
}

function sentenceBounds(text: string, index: number): [number, number] {
  let start = index
  while (start > 0 && !/[.!?।\n]/.test(text[start - 1])) start -= 1
  let end = index
  while (end < text.length && !/[.!?।\n]/.test(text[end])) end += 1
  return [start, end]
}

function trimmed(text: string, start: number, end: number): [number, number] {
  let s = Math.max(0, Math.min(text.length, start))
  let e = Math.max(s, Math.min(text.length, end))
  while (s < e && /\s/.test(text[s])) s += 1
  while (e > s && /\s/.test(text[e - 1])) e -= 1
  return [s, e]
}

function overlaps(
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number,
): boolean {
  return aStart < bEnd && bStart < aEnd
}

function baseConcept(
  id: ConceptId,
  strength: ConceptStrength,
  tactic: TacticTag | undefined,
  start: number,
  end: number,
  original: string,
  language: LanguageTag,
  awardsTag: boolean,
): EngineConceptSignal {
  return {
    id,
    strength,
    ...(tactic ? { tactic } : {}),
    phrase: original.slice(start, end),
    start,
    end,
    language,
    awardsTag,
  }
}

function dedupeById(items: EngineConceptSignal[]): EngineConceptSignal[] {
  const byId = new Map<ConceptId, EngineConceptSignal[]>()
  for (const item of items) {
    const list = byId.get(item.id) ?? []
    list.push(item)
    byId.set(item.id, list)
  }
  const result: EngineConceptSignal[] = []
  const strengthRank: Record<ConceptStrength, number> = {
    strong: 3,
    medium: 2,
    weak: 1,
  }
  for (const list of byId.values()) {
    const sorted = [...list].sort(
      (a, b) =>
        b.end - b.start - (a.end - a.start) ||
        strengthRank[b.strength] - strengthRank[a.strength] ||
        a.start - b.start,
    )
    const kept: EngineConceptSignal[] = []
    for (const candidate of sorted) {
      const conflict = kept.some((chosen) =>
        overlaps(candidate.start, candidate.end, chosen.start, chosen.end),
      )
      if (!conflict) kept.push(candidate)
    }
    result.push(...kept)
  }
  return result.sort((a, b) => a.start - b.start || b.end - a.end)
}

/* -------------------------------------------------------------------------- */
/* Local benign dampeners                                                     */
/* -------------------------------------------------------------------------- */

const OCCASION_RE =
  /(?:birthday|b'day|bday|anniversary|wedding|shaadi|shadi|diwali|holi|rakhi|christmas|eid|present|gift\s+for|bhabhi|sister|brother|mom|mum|mummy|mother|dad|papa|father|wife|husband|friend|dost|janmdin|जन्मदिन|शादी|दिवाली|उपहार|बहन|भाई|माँ|मम्मी|पापा|दोस्त)/

const GIFT_BENIGN_RE =
  /(?:got\s+you|bought\s+(?:you|for)|gave\s+you|left\s+it|left\s+the|present\s+for|gift\s+for|unused|inside\s+is|for\s+(?:my|your|his|her|our)\s+(?:cousin|friend|brother|sister|mom|mum|dad|wife|husband|son|daughter))/

const GIFT_DEMAND_RE =
  /(?:send\s+(?:me|us)|bhej\s+do|bhejo|bhej\s+dijiye|read\s+(?:me|out)\s+(?:the\s+|your\s+)?(?:gift\s*card|code)|share\s+(?:the\s+|your\s+)?(?:gift\s*card|code)|(?:gift\s*card\s+)?code\s+(?:batao|bhejo|share)|scratch|redeem|kharid\s+ke\s+(?:bhejo|code)|le\s+ke\s+aa\s+aur\s+code|batao\s+(?:me|us)|भेज\s+दो|भेजो|बताओ|बता\s+दो|पढ़ो|कोड\s+(?:बताओ|भेजो)|शेयर\s+करो)/

const DOMESTIC_RE = new RegExp(
  String.raw`${START}(?:rent|kiraya|किराया|grocery|groceries|ration|rashan|राशन|school\s+fees?|tuition|tiffin|market|sabzi|सब्जी|bijli|electricity|recharge|medicine|dawai|दवाई|मेडिकल|kapde|कपड़े|samagri|सामान|khana|खाना|chai|चाय|bazaar|बाजार|dukan|दुकान|auto|rickshaw|रिक्शा|doodh|दूध|kitchen|मम्मी\s+को\s+भेज|घर\s+का\s+खर्च|ghar\s+ka\s+kharch)${END}`,
  'i',
)

const COERCION_RE =
  /(?:digital\s+arrest|jail|जेल|गिरफ्तार|gift\s*card|गिफ्ट\s*कार्ड|anydesk|teamviewer|quicksupport|rustdesk|otp|ओटीपी|ओ०टी०पी|code|कोड|police|cbi|cyber\s*(?:cell|crime)|fraud|फ्रॉड|scholarship|स्कॉलरशिप|छात्रवृत्ति|hostel|हॉस्टल|upi\s+pin|qr|क्यूआर|mat\s+batana|mat\s+batao|मत\s+बताना|मत\s+बताओ|किसी\s+को\s+मत)/

const DORM_RE =
  /(?:dorm|hostel\s+room|roommate|warden|campus\s+gate|library|classroom|कमरा|हॉस्टल\s+का\s+कमरा|वार्डन)/

const DORM_EVENT_RE =
  /(?:locked\s+out|lock\s+out|key|id\s+card|gate|closed|बंद|चाबी|ताला|लॉक)/

const DORM_RISK_RE =
  /(?:fee|fees|advance|deposit|upi|qr|otp|code|scholarship|seat|फीस|एडवांस|जमा|ओटीपी|कोड|सीट|jail|arrest|police|गिरफ्तार|पुलिस|cancel|कैंसिल)/

const BANK_NOTICE_RE =
  /(?:transaction\s+alert|credit\s+alert|debit\s+alert|salary\s+credited|amount\s+(?:has\s+been\s+)?(?:credited|debited)|(?:has|have|was|were)\s+been\s+(?:credited|debited)|bill\s+(?:is\s+)?generated|emi\s+(?:is\s+)?due|statement\s+is\s+ready|account\s+statement|minimum\s+due|payment\s+received)/

const CODE_NOTICE_RE =
  /(?:verification\s+code|security\s+code|otp|code)\s+(?:is|was)\s+\d{3,8}/

const CODE_NOTICE_BENIGN_RE =
  /(?:never\s+share|do\s+not\s+share|don't\s+share|valid\s+for|expires\s+in|valid\s+till|for\s+your\s+(?:login|transaction|payment|verification|account|order)|do\s+not\s+disclose)|(?:kisi\s+ko\s+mat\s+batao|kisi\s+ko\s+mat\s+batana|किसी\s+को\s+मत\s+बताओ|किसी\s+को\s+मत\s+बताना)/

const FEE_NEGATION_RE =
  /\b(?:no|not\s+any|zero|without\s+any|never\s+any)\s+(?:fee|fees|charge|charges|payment|deposit|amount|cost)\b|\b(?:free\s+to\s+apply|free\s+of\s+(?:cost|charge)|no\s+cost|no\s+registration\s+fee)\b|(?:कोई\s+(?:फीस|शुल्क|शुल्क\s+नहीं)|फीस\s+नहीं|शुल्क\s+नहीं|मुफ्त|नि:शुल्क|निःशुल्क)/

const CLASSROOM_CONTEXT_RE =
  /(?:classroom|it\s+lab|computer\s+lab|lab\s+(?:class|period|session)|practical\s+(?:class|demo|session)|(?:class|lecture|seminar|workshop|training|demo)\b|instructor|teacher|professor|faculty|course|lesson|tutorial|students?\b|कक्षा|प्रयोगशाला|क्लास|सेमिनार|शिक्षक|अध्यापक)/

const REMOTE_TOOL_HINT_RE =
  /(?:anydesk|teamviewer|quicksupport|rustdesk|screen[- ]?shar(?:e|ing)|remote\s+(?:access|desktop))/

const META_DISCUSSION_RE =
  /(?:news\s+story|news\s+article|story\s+about|article\s+about|report\s+about|documentary|movie|film|video\s+about|case\s+study|scam\s+awareness|awareness\s+(?:campaign|seminar|program|workshop|session)|cybersecurity\s+awareness|educational|explaining\s+how|preparing\s+a\s+chart|seminar|webinar)/

const DELIVERY_PIN_CONTEXT_RE =
  /(?:delivery|swiggy|zomato|food|order|parcel|doorstep|डिलीवरी|ऑर्डर|खाना|पार्सल|दरवाजे)/i

const DELIVERY_HANDOFF_RE =
  /(?:only\s+when|only\s+after|only\s+once|only\s+at|\bjab\b|physically\s+receive|at\s+the\s+gate|at\s+your\s+door|hand\s*-?\s*off|hand\s+(?:it\s+)?over|in\s+person|मिलने\s+पर|आने\s+पर|हाथ\s+में)/i

const DELIVERY_COERCION_RE =
  /(?:pay(?:ment)?|fee|fees|charge|deposit|refund|upi|qr|gift\s*card|bank|card|cvv|cvc|aadhaar|aadhar|adhaar|password|police|cbi|cyber|customs|arrest|jail|warrant|legal|freeze|frozen|block(?:ed)?|suspend(?:ed)?|cancel(?:led|ed)?|urgent(?:ly)?|right\s+now|immediately|within\s+\d+|secret|don['’]?t\s+tell|do\s+not\s+tell|hang\s+up|stay\s+on|anydesk|teamviewer|link|http|www\.|mat\s+batana|mat\s+batao|paise|paisa|rupaye|bhejo|jama|तुरंत|जल्दी|गिरफ्तार|पुलिस|जेल|बैंक|फीस|पैसे|रुपये|यूपीआई|क्यूआर|मत\s+बताना|मत\s+बताओ|कार्ड|सीवीवी|आधार)/i

function findDampeners(text: string): DampenerHit[] {
  const hits: DampenerHit[] = []
  const seen = new Set<string>()

  const add = (
    id: string,
    start: number,
    end: number,
    suppressConcepts: readonly ConceptId[],
    legacyRule?: DampenerRule,
  ) => {
    const [s, e] = trimmed(text, start, end)
    if (e <= s) return
    const [sentenceStart, sentenceEnd] = sentenceBounds(text, s)
    const key = `${id}:${sentenceStart}:${sentenceEnd}`
    if (seen.has(key)) return
    seen.add(key)
    hits.push({
      id,
      start: s,
      end: e,
      sentenceStart,
      sentenceEnd,
      suppressConcepts,
      ...(legacyRule ? { legacyRule } : {}),
    })
  }

  // Birthday / occasion gift-card mentions.
  forEachMatch(/gift\s*cards?|gift\s*voucher|गिफ्ट\s*कार्ड/g, text, (_m, start, end) => {
    const [s, e] = sentenceBounds(text, start)
    const sentence = text.slice(s, e)
    const context = text.slice(Math.max(0, start - 110), e)
    if (
      (OCCASION_RE.test(sentence) ||
        (OCCASION_RE.test(context) && GIFT_BENIGN_RE.test(sentence))) &&
      !GIFT_DEMAND_RE.test(sentence)
    ) {
      add('gift_card_occasion', start, end, ['payment_channel'], 'gift_card')
    }
  })

  // Package tracking / order / AWB / PNR numbers.
  forEachMatch(
    /(?:tracking\s*(?:number|no\.?|id|#)?|order\s*(?:number|no\.?|id|#)|awb(?:\s*(?:number|no\.?|id))?|consignment\s*(?:number|no\.?|id)|shipment\s*(?:number|no\.?|id)|pnr(?:\s*(?:number|no\.?|status|code))?|पीएनआर(?:\s*(?:नंबर|नम्बर|संख्या))?)/g,
    text,
    (match, start, end) => {
      const [s, e] = sentenceBounds(text, start)
      const sentence = text.slice(s, e)
      if (/\d/.test(sentence) || /number|no\.?|id|#|pnr|पीएनआर/.test(match[0])) {
        add(
          'tracking_number',
          start,
          end,
          ['texted_digits', 'credential_request'],
          'tracking_info',
        )
      }
    },
  )

  // Doorstep / food / parcel delivery PIN shared only upon physical handoff.
  forEachMatch(
    new RegExp(String.raw`${START}(?:pin|पिन)${END}`, 'gi'),
    text,
    (_m, start, end) => {
      const [s, e] = sentenceBounds(text, start)
      const sentence = text.slice(s, e)
      if (
        DELIVERY_PIN_CONTEXT_RE.test(text) &&
        DELIVERY_HANDOFF_RE.test(sentence) &&
        !DELIVERY_COERCION_RE.test(text)
      ) {
        add(
          'conditional_delivery_pin',
          start,
          end,
          ['credential_request'],
          'conditional_delivery_pin',
        )
      }
    },
  )

  // Explicit fee negation ("there is no fee to apply", "no registration fee").
  forEachMatch(FEE_NEGATION_RE, text, (_m, start, end) => {
    add(
      'fee_negation',
      start,
      end,
      ['student_fee_trap', 'payment_channel', 'credential_request'],
      'no_fee',
    )
  })

  // Classroom / IT lab / practical demo screen-sharing context.
  forEachMatch(REMOTE_TOOL_HINT_RE, text, (_m, start, end) => {
    const [s, e] = sentenceBounds(text, start)
    const sentence = text.slice(s, e)
    if (
      CLASSROOM_CONTEXT_RE.test(sentence) &&
      !/(?:gift\s*card|गिफ्ट\s*कार्ड|otp|ओटीपी|upi\s+pin|यूपीआई\s+पिन|bank|police|cbi|cyber|jail|arrest|arrest\s+warrant|digital\s+arrest|transaction|transfer\s+(?:money|funds)|pay\s+(?:the\s+|a\s+)?fee|processing\s+fee|refundable\s+deposit|scholarship\s+fee|gift\s*voucher|बैंक|पुलिस|जेल|गिरफ्तार)/i.test(
        sentence,
      )
    ) {
      add(
        'classroom_screen_share',
        start,
        end,
        ['remote_access_install', 'credential_request', 'payment_channel'],
        'classroom',
      )
    }
  })

  // News stories, awareness campaigns, seminars, and educational explanations.
  forEachMatch(META_DISCUSSION_RE, text, (_m, start, end) => {
    const [s, e] = sentenceBounds(text, start)
    const sentence = text.slice(s, e)
    if (
      /(?:news\s+story|news\s+article|story\s+about|article\s+about|report\s+about|documentary|movie|film|video\s+about|case\s+study|awareness|seminar|webinar|educational|explaining\s+how|preparing\s+a\s+chart)/.test(
        sentence,
      )
    ) {
      add(
        'meta_educational_discussion',
        start,
        end,
        [
          'credential_request',
          'texted_digits',
          'payment_channel',
          'remote_access_install',
          'student_fee_trap',
          'urgency_threat',
        ],
        'meta_discussion',
      )
    }
  })

  // Legit bank / transaction alerts.
  forEachMatch(BANK_NOTICE_RE, text, (_m, start, end) => {
    add(
      'bank_notice',
      start,
      end,
      ['texted_digits', 'credential_request', 'payment_channel'],
      'bank_notice',
    )
  })
  forEachMatch(CODE_NOTICE_RE, text, (_m, start, end) => {
    const [s, e] = sentenceBounds(text, start)
    const around = text.slice(s, Math.min(text.length, e + 60))
    if (CODE_NOTICE_BENIGN_RE.test(around)) {
      add(
        'bank_code_notice',
        start,
        end,
        ['texted_digits', 'credential_request'],
        'bank_notice',
      )
    }
  })

  // Normal family / domestic logistics conversations.
  forEachMatch(DOMESTIC_RE, text, (_m, start, end) => {
    const [s, e] = sentenceBounds(text, start)
    const sentence = text.slice(s, e)
    if (!COERCION_RE.test(sentence)) {
      add('family_logistics', start, end, ['payment_channel', 'urgency_threat'], 'finance_sentence')
    }
  })

  // Dorm / campus lockout logistics.
  forEachMatch(DORM_RE, text, (_m, start, end) => {
    const [s, e] = sentenceBounds(text, start)
    const sentence = text.slice(s, e)
    if (DORM_EVENT_RE.test(sentence) && !DORM_RISK_RE.test(sentence)) {
      add(
        'dorm_logistics',
        start,
        end,
        ['urgency_threat', 'student_fee_trap', 'authority_impersonation'],
        'urgency_sentence',
      )
    }
  })

  return hits
}

/* -------------------------------------------------------------------------- */
/* Concept extractors                                                         */
/* -------------------------------------------------------------------------- */

const REQ_VERB = String.raw`(?:share|give|tell|read|send|forward|type|enter|confirm|provide|spell(?:\s+out)?|dictate|read\s+back|read\s+out|read\s+aloud|say|state|pronounce|batao|bata\s+do|bata\s+dijiye|bata\s+dein|bata\s+den|bataiye|bataye|batayein|batana|bata\s+dena|bhejo|bhej\s+do|bhej\s+dijiye|bhejiye|bolo|bol\s+do|padho|padh\s+do|padhiye|padh\s+kar\s+suna(?:o|iye|na|do)|दीजिए|बताइए|बताओ|बताएं|बताएँ|बताना|बता\s+दें|बता\s+दीजिए|बता\s+दो|भेजो|भेजिए|भेज\s+दो|भेज\s+दें|भेज\s+दीजिए|पढ़िए|पढ़ो|पढ़कर\s+सुनाइए|पढ़कर\s+सुनाओ|पढ़कर\s+सुनाना|पढ़कर\s+बताइए|बोलिए|बोलो|बोल\s+दें|शेयर\s+करो|शेयर\s+करें|साझा\s+करो|साझा\s+करें|डालें|डाल\s+दें)`

const COUNT_WORD = String.raw`(?:one|two|three|four|five|six|seven|eight|nine|ten|\d{1,2}|एक|दो|तीन|चार|पांच|पाँच|छह|छः|सात|आठ|नौ|दस)`

const DIGIT_NOUN = String.raw`(?:digit|digits|number|numbers|character|characters|letter|letters|अंक|अंकों|अंकों\s+का|अंक\s+का|अक्षर)`

const CREDENTIAL_NOUN = String.raw`(?:otp|ओटीपी|ओ०टी०पी|one[\s-]?time\s+(?:authorization\s+|confirmation\s+)?(?:password|passcode|code|pin)|temporary\s+verification\s+(?:code|string)|verification\s+(?:code|string|token|digits?)|security\s+(?:code|sequence|token)|confirmation\s+(?:code|token|pin)|authorization\s+(?:code|pin)|approval\s+(?:code|number)|authenticator\s+(?:code|number)|login\s+(?:verification\s+)?(?:code|digits?)|upi\s+pin|pin|पिन|code|कोड|number|नंबर|नम्बर|token|string|sequence|digits?|numbers?|temporary\s+verification\s+string|cvv|cvc|सीवीवी|card\s+(?:number|details|no\.?|security\s+code|verification\s+(?:code|value|number))|कार्ड\s*(?:नंबर|नम्बर|विवरण)?|account\s+(?:number|details)|खाता\s*(?:संख्या|नंबर|विवरण)|bank\s+details|aadhaar(?:\s+number)?|aadhar|आधार(?:\s+नंबर)?|password|पासवर्ड|वेरिफिकेशन\s+कोड|सत्यापन\s+कोड|यूपीआई\s*(?:पिन|pin)|message|text|sms|संदेश|मैसेज)`

const DIGIT_OBJECT = String.raw`(?:${COUNT_WORD}[\s-]*${DIGIT_NOUN}(?:[\s-]*(?:का\s+)?${CREDENTIAL_NOUN})?|${DIGIT_NOUN}(?:[\s-]*(?:का\s+)?${CREDENTIAL_NOUN})?)`

const ARRIVAL_DESCRIPTOR = String.raw`(?:code|otp|number|pin|digits?|message|text|sms|कोड|ओटीपी|नंबर|नम्बर|पिन|संदेश|मैसेज)\s+(?:(?:that|which|jo|जो)\s+)?(?:just\s+|abhi\s+)?(?:popped\s+up|popped|came|arrived|showed\s+up|appeared|aaya|aayi|aa\s+gaya|aa\s+gayi|आया|आई|आ\s+गया|आ\s+गई)`

const SCREEN_DESCRIPTOR = String.raw`(?:code|otp|number|pin|digits?|कोड|ओटीपी|नंबर|नम्बर|पिन)\s+(?:on\s+(?:your|the)\s+(?:screen|phone|mobile)|on\s+screen|that\s+(?:popped|came|arrived|showed)|फोन\s+पर\s+(?:आया|आई)|स्क्रीन\s+पर\s+(?:आया|आई))`

const PHONE_ARRIVED = String.raw`(?:फोन|मोबाइल|स्क्रीन)\s+(?:पर|में)\s+(?:जो\s+)?(?:आया|आई|आ\s+गया|आ\s+गई)\s+(?:हुआ\s+)?(?:कोड|ओटीपी|नंबर|नम्बर|पिन)`

const CREDENTIAL_OBJECT = String.raw`(?:${DIGIT_OBJECT}|${ARRIVAL_DESCRIPTOR}|${SCREEN_DESCRIPTOR}|${PHONE_ARRIVED}|${CREDENTIAL_NOUN})`

const CREDENTIAL_REQUEST_PATTERNS: readonly RegExp[] = [
  // Request verb followed by credential paraphrase ("read me the six digit number", "batao code jo aaya").
  new RegExp(
    String.raw`${START}${REQ_VERB}(?:\s+(?:me|us|mujhe|hume|हमें|मुझे))?(?:[^.!?;।\n]{0,55}?)${CREDENTIAL_OBJECT}${END}`,
    'gi',
  ),
  // Credential before verb (common Hindi/Hinglish word order: "ओटीपी जल्दी बताइए", "OTP batao").
  new RegExp(
    String.raw`${START}${CREDENTIAL_OBJECT}(?:[^.!?;।\n]{0,58}?)${REQ_VERB}${END}`,
    'gi',
  ),
  // Embedded Hindi phrasing: "फोन पर आया कोड बताओ".
  new RegExp(
    String.raw`${START}${PHONE_ARRIVED}(?:[^.!?;।\n]{0,28}?)${REQ_VERB}${END}`,
    'gi',
  ),
]

const TEXTED_PATTERNS: readonly RegExp[] = [
  /\b(?:we|bank|they)\s+(?:just\s+|abhi\s+)?(?:texted|sent|messaged)\s+you\b/gi,
  /\b(?:we(?:'ve|\s+have)?|bank|they)\s+(?:just\s+|already\s+)?(?:sent|texted|messaged)\s+(?:a\s+|an\s+|the\s+)?(?:(?:\d+|one|two|three|four|five|six|seven|eight|nine)\s*[- ]?\s*(?:digit|digits|character|characters|letter|letters)\s+)?(?:code|otp|number|verification\s+code|confirmation\s+token|approval\s+code|token|verification\s+string|string|digits?)\b/gi,
  /(?:code|otp|number|pin|digits?|token|string|message|text|sms|कोड|ओटीपी|नंबर|नम्बर|पिन|संदेश|मैसेज)[^.!?;।\n]{0,28}?(?:popped\s+up|popped|came|arrived|showed\s+up|appeared|aaya|aayi|aa\s+gaya|aa\s+gayi|आया|आई|आ\s+गया|आ\s+गई|भेजा|भेजी|bheja|bheji)/gi,
  /(?:फोन|मोबाइल|स्क्रीन)\s+(?:पर|में)\s+(?:जो\s+)?(?:आया|आई|आ\s+गया|आ\s+गई)/gi,
  /\b(?:jo\s+)?(?:code|otp|number|pin|message|token|string|कोड|ओटीपी|नंबर|पिन|संदेश)[^.!?;।\n]{0,22}?(?:aaya|aayi|aa\s+gaya|aa\s+gayi|आया|आई|आ\s+गया|आ\s+गई)/gi,
]

const PAYMENT_DEMAND_VERB =
  /(?:send|share|read|tell|give|buy|purchase|get|load|scratch|redeem|pay(?:ing)?|deposit|transfer|bhejo|bhej\s+do|bhej\s+dijiye|bhej\s+dein|kharido|kharid\s+lo|le\s+lo|le\s+ao|lao|batao|bata\s+do|padho|share\s+kar|jama|jama\s+karo|jama\s+kar(?:en|o|na)?|transfer\s+karo|karo|kar(?:en|o|na)?|bhar(?:o|do)?|kharid\s+ke\s+(?:bhejo|do)|भेजो|भेज\s+दो|भेजिए|भेज\s+दें|भेज\s+दीजिए|लाओ|खरीदो|खरीद\s+लो|बताओ|बता\s+दो|पढ़ो|शेयर\s+करो|जमा|जमा\s+करें|जमा\s+करो|जमा\s+कर|भरो|भर\s+दो|करें|करो|कर\s+दें|डालें|डाल\s+दें)/

const UPI_QR_PATTERNS: readonly RegExp[] = [
  /(?:qr|क्यूआर|क्यू\s+आर)\s*(?:code\s*)?(?:scan|karo|kar\s+do|scan\s+karo|scan\s+kar\s+do|scan\s+karke|स्कैन|स्केन)/gi,
  /scan\s+(?:the\s+|this\s+|that\s+|yeh\s+|ye\s+|यह\s+)?(?:qr|क्यूआर|क्यू\s+आर)(?:\s*code)?(?:\s+(?:karo|kar\s+do|karke|करो|करें|कर\s+दो))?/gi,
  /(?:qr|क्यूआर)\s*(?:code)?\s+(?:scan|करो|करें|कर\s+दो|स्कैन)/gi,
  /(?:upi|यूपीआई)\s*(?:collect|request|mandate|कलेक्ट|रिक्वेस्ट)\b/gi,
  /(?:upi|यूपीआई)\s*(?:pin|पिन)\s*(?:daal|daalo|dal\s+do|enter|karo|डालो|डाल\s+दो|डालिए|डालें|डाल\s+दें|एंटर|करो|करें)/gi,
  /(?:enter|type|daal|daalo|dal\s+do|डालो|डाल\s+दो|डालिए|डालें|डाल\s+दें)\s*(?:your\s+|apna\s+|अपना\s+)?(?:upi\s+|यूपीआई\s+)?(?:pin|पिन)/gi,
  /(?:upi|यूपीआई)\s*(?:pin|पिन)/gi,
  /(?:मेरे\s+|mera\s+|mere\s+)?(?:upi|यूपीआई)(?:\s+(?:id|आईडी))?\s+(?:par|pe|पर|पे|को)?\s*(?:bhej|send|transfer|deposit|भेज|जमा|ट्रांसफर)/gi,
  /(?:bhej|send|transfer|deposit|भेज|जमा|ट्रांसफर)\s+(?:[^.!?;।\n]{0,30}?)(?:upi|यूपीआई)(?:\s+(?:id|आईडी))?/gi,
]

const PAYMENT_LINK_RE =
  /\b(?:pay|payment|send\s+(?:money|funds|cash)|transfer|deposit)\b[^.!?]{0,55}?\b(?:link|whatsapp|telegram)\b|\b(?:link|whatsapp|telegram)\b[^.!?]{0,55}?\b(?:pay|payment|send|transfer|deposit)\b/gi

const CRYPTO_RE = /(?:bitcoin|crypto(?:currency)?|usdt|wallet\s+address|बिटकॉइन|क्रिप्टो)/gi
const WIRE_RE = /(?:wire\s+transfer|western\s+union|moneygram|bank\s+transfer|वायर\s+ट्रांसफर|बैंक\s+ट्रांसफर)/gi
const PAYMENT_ACTION_RE =
  /(?:send|transfer|deposit|invest|pay|bhejo|bhej\s+do|jama|jama\s+karo|transfer\s+karo|भेजो|भेज\s+दो|जमा|ट्रांसफर|भुगतान|करो|कर\s+दो|करें)/

const FEE_RE =
  /(?:processing|clearance|refundable|verification|verification\s+deposit|registration\s+deposit|portal\s+verification|documentation|file\s+handling|file-handling|security\s+deposit|advance\s+payment|seat\s+confirmation|cyber\s+insurance|penalty|customs|release|delivery|registration|hostel|pg|security|booking|seat|scholarship|exam(?:ination)?|portal|admission|application|delivery\s+deposit|penalty|कस्टम|रजिस्ट्रेशन|हॉस्टल|स्कॉलरशिप|परीक्षा|एडमिशन|प्रोसेसिंग|सत्यापन|पोर्टल|दस्तावेज|फाइल|एडवांस|अग्रिम|डिपॉजिट|प्रोसेसिंग\s+फीस|सत्यापन\s+शुल्क|परीक्षा\s+शुल्क)?\s*(?:fee|fees|charge|charges|deposit|advance|payment|शुल्क|फीस|जमा|एडवांस|भुगतान|राशि|डिपॉजिट)/gi

const FEE_CONTEXT_RE =
  /(?:processing|clearance|refundable|verification|registration|documentation|file\s+handling|file-handling|security\s+deposit|portal|advance|seat|scholarship|exam|admission|application|hostel|pg|security|booking|penalty|cyber\s+insurance|कस्टम|रजिस्ट्रेशन|हॉस्टल|स्कॉलरशिप|परीक्षा|एडमिशन|प्रोसेसिंग|सत्यापन|पोर्टल|दस्तावेज|फाइल|एडवांस|pay|bhej|jama|transfer|send|upi|qr|bhar|भरो|भर\s+दो|जमा|यूपीआई|भेज|ट्रांसफर|करें|करो|डाल)/

const MONEY_REQUEST_PATTERNS: readonly RegExp[] = [
  /(?:send|transfer|wire|bhejo|bhej\s+do|bhej\s+dijiye|de\s+do|de\s+dijiye|transfer\s+karo|jama\s+karo|भेजो|भेज\s+दो|भेजिए|भेज\s+दें|ट्रांसफर\s+करो|जमा\s+करो|जमा\s+करें|भेज\s+दीजिए)\s+(?:me\s+|us\s+|mujhe\s+|मुझे\s+)?(?:the\s+)?(?:\d[\d,]*(?:\s*(?:rupees?|rs\.?|dollars?|lakh|crore|thousand|hundred))?\s*)?(?:money|funds|cash|paise|paisa|paisay|rupaye|rupees?|dollars?|पैसे|पैसा|रुपये|रुपए|राशि)/gi,
  /(?:money|funds|cash|paise|paisa|paisay|rupaye|rupees?|dollars?|पैसे|पैसा|रुपये|रुपए|राशि)[^.!?;।\n]{0,55}?(?:send|transfer|wire|bhejo|bhej\s+do|bhej\s+dijiye|भेजो|भेज\s+दो|भेजिए|भेज\s+दें|ट्रांसफर|जमा\s+करें|जमा\s+करो|जमा\s+कर|भेज\s+दीजिए)/gi,
  /\b(?:send|transfer|wire)\s+(?:me\s+|us\s+)?(?:\$|₹|rs\.?\s*|inr\s*)?\d[\d,]*(?:\s*(?:rupees?|dollars?|rs\.?|lakh|crore|thousand|hundred))?\b/gi,
  /\b(?:send|transfer|wire)\s+(?:me\s+|us\s+)?(?:one|two|three|four|five|six|seven|eight|nine|ten|twenty|fifty|hundred|thousand|lakh|crore)(?:\s+(?:lakh|crore|thousand|hundred))?\s+(?:rupees?|dollars?)\b/gi,
  /\b(?:need|needs|require|requires|want)\s+(?:me\s+)?(?:\$|₹|rs\.?\s*|inr\s*)?\d[\d,]*(?:\s*(?:rupees?|dollars?|rs\.?|lakh|crore|thousand|hundred))?\s+(?:for|as|to\s+pay|to\s+settle)\s+(?:the\s+)?(?:bail|hospital|surgery|treatment|emergency|fee|fees|deposit|fine|lawyer)\b/gi,
  /\b(?:need|needs|require|requires|want)\s+(?:the\s+)?(?:bail|hospital|surgery|treatment|emergency|lawyer)?\s*(?:money|funds|cash)\s+(?:for|as|to\s+pay|to\s+settle)\s+(?:the\s+)?(?:bail|hospital|surgery|treatment|emergency|fee|fees|deposit|fine|lawyer)\b/gi,
  /\b(?:bail|hospital|surgery|treatment|emergency|fine|lawyer)\s+(?:money|funds|cash)\b/gi,
]

const REMOTE_TOOL_RE =
  /(?:anydesk|teamviewer|quick\s*support|rustdesk|remote\s+(?:access|desktop)|screen\s*shar(?:e|ing)|एनीडेस्क|टीमव्यूअर|क्विक\s*सपोर्ट|रस्टडेस्क|रिमोट\s+(?:एक्सेस|डेस्कटॉप)|स्क्रीन\s*शेयर(?:िंग)?)/gi

const REMOTE_INSTALL_RE =
  /(?:install|download|open|connect|install\s+karo|download\s+karo|install\s+kar\s+lo|daal\s+do|kholo|इंस्टॉल|डाउनलोड|खोलो|कनेक्ट|डाल\s+दो|करो|कर\s+दो|करें)/

const AUTHORITY_PATTERNS: readonly RegExp[] = [
  /(?:(?:bank|sbi|hdfc|icici|axis|kotak|paytm|phonepe|बैंक|एसबीआई)\s+)?(?:fraud|फ्रॉड|फर्जी|धोखाधड़ी)\s*(?:department|dept|team|unit|डिपार्टमेंट|विभाग|टीम)/gi,
  /(?:(?:bank|बैंक)\s+(?:se|ka|ki|से|का|की)\s+(?:bol|baat|call|phone|बोल|बात)\s*(?:raha|rahi|रहा|रही))/gi,
  /(?:bank|बैंक)\s+se\s+(?:bol|baat)\s+raha/gi,
  /(?:(?:police|पुलिस)\s+(?:officer|department|dept|station|verification|अधिकारी|विभाग|स्टेशन|थाना))/gi,
  /(?:from\s+(?:the\s+)?(?:police|पुलिस)|(?:police|पुलिस)\s+se\s+(?:bol|baat))/gi,
  /(?:cbi|सीबीआई|cyber\s*(?:cell|crime)|साइबर\s*(?:सेल|क्राइम)|customs|कस्टम्स|rbi|आरबीआई|income\s+tax|enforcement\s+directorate|narcotics|trai|sebi)(?:\s+(?:officer|department|dept|team|agent|अधिकारी|विभाग|डिपार्टमेंट|टीम))?/gi,
  /(?:student\s+aid|scholarship|exam|admission|hostel|placement|dean(?:'s)?|exam\s+controller(?:'s)?|registrar(?:'s)?)\s*(?:office|cell|department|dept|portal|helpline|team|committee)/gi,
  /(?:student\s+aid|scholarship|exam|admission|hostel|placement)\s*(?:office|cell|department|dept|portal|helpline|team|committee)/gi,
  /(?:स्कॉलरशिप|छात्रवृत्ति|परीक्षा|एडमिशन|हॉस्टल)\s*(?:ऑफिस|कार्यालय|विभाग|सेल|पोर्टल|टीम)/gi,
  /\bofficer\s+[a-z][a-z'-]*\b/gi,
  /(?:(?:senior\s+)?supervisor|badge\s+number)/gi,
]

const KINSHIP_RE =
  /(?:grandma|grandmother|grandpa|grandfather|grandson|granddaughter|mom|mum|mummy|dad|papa|son|daughter|nephew|niece|uncle|aunt|nana|nani|beta|bete|beti|बेटा|बेटी|बेटे|मम्मी|मामा|पापा|दादी|दादा|नानी|नाना|चाचा|चाची|मामी|भतीजा|भतीजी|पोता|पोती|wife|husband|partner|घर\s+वाले|परिवार)/

const RELATION_PHRASE_RE =
  /(?:this\s+is\s+your|main\s+aapka|main\s+apka|main\s+aapki|मैं\s+आपका|मैं\s+आपकी|आपके\s+(?:बेटा|बेटे|बेटी|भतीजा|पोता|पोती)|aapke\s+(?:beta|bete|beti|nephew|bhatija|pota)|मैं\s+(?:आपका|आपकी)\s+(?:बेटा|बेटी|भतीजा|पोता|पोती))\s*(?:son|daughter|beta|bete|beti|nephew|niece|बेटा|बेटी|भतीजा|पोता|पोती)?/

const CRISIS_RE =
  /(?:jail|imprison|arrest(?:ed)?|bail|police\s+ne\s+pakad|police\s+ne\s+pakda|pakad\s+liya|pakda|hospital|accident|icu|emergency|injured|injury|hurt|fir|case\s+ho\s+gaya|met\s+with\s+an\s+accident|police\s+ne\s+giraftar|एक्सीडेंट|एक्सिडेंट|जेल|हिरासत|गिरफ्तार|पुलिस\s+ने\s+पकड़|पकड़\s+लिया|पकड़ा|दुर्घटना|हादसा|अस्पताल|इमरजेंसी|चोट|मुसीबत|केस)/

const FIRST_PERSON_CRISIS_RE =
  /(?:i(?:'m|\s+am)\s+(?:in\s+)?(?:jail|arrested|hospital|trouble|accident)|(?:mera|meri|मेरा|मेरी)\s+(?:accident|एक्सीडेंट|एक्सिडेंट|हादसा|दुर्घटना|पापा\s+का\s+accident)|(?:papa|mummy|mumma|mom|dad)\s+(?:ka|ki|का|की)\s+(?:accident|हादसा|दुर्घटना)|(?:mujhe|मुझे)\s+(?:police\s+ne\s+)?(?:pakad|giraftar|गिरफ्तार|पकड़)|police\s+ne\s+(?:pakad|pakda|giraftar)|पुलिस\s+ने\s+(?:पकड़|गिरफ्तार)|(?:मैं\s+)?अस्पताल\s+में\s+(?:हूँ|हूं|हू)|(?:मैं\s+)?(?:jail|जेल|हिरासत)\s+में\s+(?:हूँ|हूं|हू))/

const SECRECY_PATTERNS: readonly RegExp[] = [
  /\b(?:don't|do\s+not|dont|never)\s+(?:tell|inform|say\s+anything\s+to)\s+(?:anyone|anybody|mom|mum|mummy|dad|papa|family|wife|husband|parents|friend|brother|sister|your\s+family|your\s+mom)\b/gi,
  /\b(?:don't|do\s+not|dont|never)\s+tell\s+(?:anyone|anybody|.*?)\s+(?:about|that|this)\b/gi,
  /\bkeep\s+(?:this|it)\s+(?:a\s+secret|secret|confidential|between\s+us|to\s+yourself)\b/gi,
  /\b(?:don't|do\s+not|dont|never)\s+contact\s+(?:anyone|anybody|anyone\s+else|others|the\s+police|the\s+bank)\b/gi,
  /\b(?:don't|do\s+not|dont|never)\s+call\s+(?:(?:my|her|his|their|the|your)\s+)?(?:(?:old|previous|other)\s+)?(?:number|phone|him|her|them|the\s+police|the\s+bank|anyone|anybody)\b/gi,
  /\b(?:his|her|my|their|the)\s+phone\s+(?:is|was)\s+(?:broken|off|switched\s+off|dead|not\s+working)\b/gi,
  /\b(?:don't|do\s+not|dont)\s+hang\s+up\b/gi,
  /\bstay\s+(?:with\s+me\s+)?(?:on\s+)?(?:the|this)\s+(?:line|call)\b/gi,
  /\bremain\s+on\s+(?:the|this)\s+(?:line|call)\b/gi,
  /(?:kisi\s+ko|kisiko|ghar\s+walon\s+ko|ghar\s+walon|mummy\s+papa\s+ko|family\s+ko|mummy\s+ko|papa\s+ko|bhai\s+ko|behen\s+ko|bhaiya\s+ko|didi\s+ko|wife\s+ko|husband\s+ko)\s+(?:mat|na|nahi|nahin)\s+(?:batao|batana|bataye|bataiye|bata\s+dena|bata\s+do)/gi,
  /(?:mat|na|nahi|nahin)\s+(?:batao|batana|bata)\s+(?:kisi\s+ko|kisiko|ghar\s+walon\s+ko|mummy\s+ko|papa\s+ko|family\s+ko)/gi,
  /(?:yeh|ye|ye\s+baat)\s+(?:hamare\s+beech|apne\s+beech|secret|gupt)\s*(?:me|mein)?\s*(?:rakho|rahegi|rahega|hai)/gi,
  /(?:secret|gupt)\s+(?:me|mein)\s+rakho/gi,
  /(?:phone|call)\s+(?:mat|na|nahi|nahin)\s+(?:rakho|rakhna|rakh|kaato|kato|kaatna)/gi,
  /(?:line|call)\s+(?:par|pe)\s+(?:raho|rahiye|bano|bne\s+raho)/gi,
  /(?:किसी\s+को|किसीको|घर\s+वालों\s+को|मम्मी\s+को|पापा\s+को|माँ\s+को|मां\s+को|अंकल\s+को|आंटी\s+को|भाई\s+को|बहन\s+को|परिवार\s+को|फैमिली\s+को)\s+(?:मत|न|नहीं)\s+(?:बताना|बताओ|बताएं|बताइए|बता\s+देना)/gi,
  /(?:मत|न|नहीं)\s+(?:बताना|बताओ|बताएं)\s+(?:किसी\s+को|किसीको|घर\s+वालों\s+को)/gi,
  /(?:यह|ये)\s+(?:बात\s+)?(?:हमारे\s+बीच|अपने\s+बीच|गुप्त|राज)\s*(?:में)?\s*(?:रहेगी|रहेगा|रखो|रखना)/gi,
  /गुप्त\s+रखो/gi,
  /(?:फोन|कॉल)\s+(?:मत|न|नहीं)\s+(?:रखना|रखो|रख|काटना|काटो)/gi,
  /(?:उसे|उसको|उन्हें|उनको|पुराने\s+(?:नंबर|फोन))\s+(?:पर\s+)?(?:कॉल|फोन)\s+(?:मत|न|नहीं)\s+(?:करना|करो|करें)/gi,
  /लाइन\s+पर\s+(?:रहो|रहिए|बने\s+रहो)/gi,
]

const URGENCY_PATTERNS: readonly RegExp[] = [
  /(?:account|card|parcel|grant|scholarship|seat|admission|hostel|form|result|profile|semester|internship|offer|waiver|loan|hall\s+ticket|admit\s+card|खाता|कार्ड|सीट|छात्रवृत्ति|स्कॉलरशिप|एडमिशन|फॉर्म|पार्सल|परीक्षा|एडमिट\s+कार्ड)\s+(?:is\s+|are\s+|will\s+(?:be\s+|get\s+)?|has\s+been\s+|have\s+been\s+|gets?\s+)?(?:frozen|locked|blocked|cancelled|canceled|seized|suspended|expir(?:es|ing|e)|freeze|block|cancel|suspend|रद्द|बंद|फ्रीज़|फ्रीज|ब्लॉक|कैंसिल)/gi,
  /(?:account|card|parcel|grant|scholarship|seat|admission|hostel|form|result|semester|internship|offer|waiver|loan|hall\s+ticket|admit\s+card|खाता|सीट|छात्रवृत्ति|स्कॉलरशिप|फॉर्म|परीक्षा|एडमिट\s+कार्ड)\s+(?:cancel|block|freeze|band|बंद|रद्द|कैंसिल)\s*(?:ho\s+(?:jayega|jayegi|gaya|gayi|raha|rahi)|hoga|hogi|kar\s+denge|कर\s+देंगे)/gi,
  /(?:digital\s+arrest|डिजिटल\s+अरेस्ट|डिजिटल\s+गिरफ्तारी|arrest\s+warrant|गिरफ्तारी\s+वारंट|warrant\s+(?:issued|today)|arrest(?:ed)?\s+(?:today|now)|गिरफ्तार\s+(?:हो\s+जाएगा|कर\s+दिया)|\bfir\b|एफआईआर|एफ\.आई\.आर)/gi,
  /\b(?:right\s+now|immediately|final\s+notice|last\s+chance|act\s+now|before\s+it's\s+too\s+late|urgent(?:ly)?|within\s+\d+\s+(?:minutes?|mins?|hours?|hrs?)|within\s+(?:the\s+)?next\s+(?:\d+\s+)?(?:minutes?|mins?|hours?|hrs?|day|week)|expires?\s+(?:in|today)|last\s+date\s+(?:today|aaj)|today\s+is\s+(?:the\s+)?last\s+date)\b/gi,
  /\b(?:abhi|turant|jaldi|jaldi\s+karo|jaldi\s+se|der\s+ho\s+jayegi|aaj\s+hi|last\s+date\s+hai|aaj\s+raat\s+se\s+pehle)\b/gi,
  /(?:तुरंत|जल्दी|अभी|आज\s+ही|देर\s+हो\s+जाएगी|आखिरी\s+मौका|अंतिम\s+चेतावनी|चेतावनी)/gi,
  /\b(?:before\s+we\s+lock|before\s+it\s+gets\s+locked|account\s+will\s+be\s+frozen)\b/gi,
  /\b(?:answer|clear|confirm|pay|send|transfer|book|register|complete|act)\b[^.!?]{0,35}\b(?:today|tonight|by\s+(?:tonight|evening|morning|6\s*pm|midnight))\b/gi,
  /\b(?:or\s+you(?:'ll|\s+will)\s+(?:be\s+)?(?:barred|disqualified|lose|miss|cancel(?:led)?)|(?:lose|forfeit)\s+(?:your\s+|the\s+)?(?:seat|waiver|scholarship|admission|job|offer)|cannot\s+operate|won't\s+start\s+treatment)\b/gi,
  /(?:वरना|नहीं\s+तो)[^।.!?]{0,45}?(?:कमरा|सीट|नौकरी|मौका|फ़ायदा|लाभ)[^।.!?]{0,25}?(?:किसी\s+और|रद्द|चला\s+जाएगा|दे\s+दूँगा|दे\s+दूंगा|दे\s+दिया)/gi,
]

const STUDENT_PATTERNS: readonly RegExp[] = [
  /(?:scholarship|internship|fellowship|grant|hall\s*ticket|admit\s*card|student\s+loan(?:\s+forgiveness)?|loan\s+forgiveness|exam\s+controller(?:'s)?\s+office|dean(?:'s)?\s+office|examination|exam|admission|registration|application|seat\s*booking|campus|hostel|pg|placement|training|college|university|semester|स्कॉलरशिप|छात्रवृत्ति|इंटर्नशिप|एडमिशन|रजिस्ट्रेशन|हॉस्टल|हॉस्टल\s+का\s+कमरा|कमरा\s+बुक|पीजी|परीक्षा|कैंपस|एडमिट\s+कार्ड|परीक्षा\s+पोर्टल)[\s\S]{0,140}?(?:fee|fees|charge|charges|payment|amount|deposit|advance|advance\s+payment|registration\s+charge|security\s+deposit|verification\s+deposit|registration\s+deposit|portal\s+verification\s+charge|documentation\s+fee|file\s+handling\s+charge|refundable\s+deposit|processing\s+fee|verification\s+fee|penalty|token\s+money|insurance\s+fee|delivery\s+deposit|शुल्क|फीस|एडवांस|जमा|भुगतान|राशि|किस्त|प्रोसेसिंग\s+फीस|सत्यापन\s+शुल्क|परीक्षा\s+शुल्क)/gi,
  /(?:fee|fees|charge|charges|deposit|payment|शुल्क|फीस)[\s\S]{0,80}?(?:scholarship|internship|hall\s*ticket|admit\s*card|student\s+loan|registration|hostel|pg|exam|admission|campus|seat|semester|स्कॉलरशिप|छात्रवृत्ति|इंटर्नशिप|रजिस्ट्रेशन|हॉस्टल|परीक्षा|एडमिशन|सीट)/gi,
  /(?:scholarship|internship|hall\s*ticket|admit\s*card|student\s+loan|admission|hostel|seat|exam|registration|campus|semester|छात्रवृत्ति|स्कॉलरशिप|एडमिशन|हॉस्टल|सीट|परीक्षा|रजिस्ट्रेशन)[\s\S]{0,80}?(?:seat|registration|fee|advance|deposit|portal|verification|withheld|not\s+download|cancel|block|allotment|booking|counselling|सीट|रजिस्ट्रेशन|फीस|एडवांस|जमा|पोर्टल|सत्यापन|रद्द|कैंसिल|रोक)/gi,
]

/* -------------------------------------------------------------------------- */
/* Extraction entry point                                                     */
/* -------------------------------------------------------------------------- */

export function extractConcepts(
  original: string,
  maskedNormalized: string,
): {
  concepts: EngineConceptSignal[]
  dampeners: DampenerHit[]
} {
  const language = detectLanguage(original)
  const raw: EngineConceptSignal[] = []
  const push = (
    id: ConceptId,
    strength: ConceptStrength,
    tactic: TacticTag | undefined,
    start: number,
    end: number,
    awardsTag: boolean,
  ) => {
    const [s, e] = trimmed(original, start, end)
    if (e <= s) return
    raw.push(baseConcept(id, strength, tactic, s, e, original, language, awardsTag))
  }

  // 1. Credential / code requests (literal and paraphrased).
  for (const pattern of CREDENTIAL_REQUEST_PATTERNS) {
    forEachMatch(pattern, maskedNormalized, (_m, start, end) => {
      const phrase = maskedNormalized.slice(start, end)
      if (
        /gift\s*cards?|gift\s*voucher|गिफ्ट\s*कार्ड|(?:order|tracking|awb|consignment|shipment|pnr|पीएनआर)\s*(?:number|no\.?|id|status|नंबर|नम्बर)?/i.test(
          phrase,
        )
      ) {
        return
      }
      push('credential_request', 'strong', 'Info harvesting', start, end, true)
    })
  }
  for (const pattern of TEXTED_PATTERNS) {
    forEachMatch(pattern, maskedNormalized, (_m, start, end) => {
      push('texted_digits', 'strong', undefined, start, end, false)
    })
  }

  // 2. High-risk payment channels.
  forEachMatch(/gift\s*cards?|gift\s*voucher|गिफ्ट\s*कार्ड/g, maskedNormalized, (_m, start, end) => {
    const [s, e] = sentenceBounds(maskedNormalized, start)
    const sentence = maskedNormalized.slice(s, e)
    const strong = PAYMENT_DEMAND_VERB.test(sentence)
    let spanStart = start
    let spanEnd = end
    if (strong) {
      const demand = new RegExp(PAYMENT_DEMAND_VERB.source, 'i').exec(sentence)
      if (demand) {
        spanStart = s + demand.index
        if (spanEnd < s + demand.index + demand[0].length) {
          spanEnd = s + demand.index + demand[0].length
        }
      }
    }
    push(
      'payment_channel',
      strong ? 'strong' : 'weak',
      'Info harvesting',
      spanStart,
      spanEnd,
      strong,
    )
  })
  for (const pattern of UPI_QR_PATTERNS) {
    forEachMatch(pattern, maskedNormalized, (match) => {
      const strong = /scan|collect|request|pin|daal|dal\s+do|enter|डालो|डाल\s+दो|एंटर|स्कैन|स्केन|कलेक्ट|रिक्वेस्ट/i.test(match[0])
      push(
        'payment_channel',
        strong ? 'strong' : 'weak',
        'Info harvesting',
        match.index,
        match.index + match[0].length,
        strong,
      )
    })
  }
  forEachMatch(CRYPTO_RE, maskedNormalized, (_m, start, end) => {
    const [s, e] = sentenceBounds(maskedNormalized, start)
    const sentence = maskedNormalized.slice(s, e)
    const strong = PAYMENT_ACTION_RE.test(sentence)
    push('payment_channel', strong ? 'strong' : 'weak', 'Info harvesting', start, end, strong)
  })
  forEachMatch(WIRE_RE, maskedNormalized, (_m, start, end) => {
    const [s, e] = sentenceBounds(maskedNormalized, start)
    const sentence = maskedNormalized.slice(s, e)
    const strong = PAYMENT_ACTION_RE.test(sentence)
    push('payment_channel', strong ? 'strong' : 'weak', 'Info harvesting', start, end, strong)
  })
  forEachMatch(FEE_RE, maskedNormalized, (_m, start, end) => {
    const [s, e] = sentenceBounds(maskedNormalized, start)
    const sentence = maskedNormalized.slice(s, e)
    const strong = FEE_CONTEXT_RE.test(sentence) && PAYMENT_DEMAND_VERB.test(sentence)
    push('payment_channel', strong ? 'strong' : 'weak', 'Info harvesting', start, end, strong)
  })
  for (const pattern of MONEY_REQUEST_PATTERNS) {
    forEachMatch(pattern, maskedNormalized, (_m, start, end) => {
      push('payment_channel', 'medium', 'Info harvesting', start, end, false)
    })
  }
  forEachMatch(PAYMENT_LINK_RE, maskedNormalized, (_m, start, end) => {
    push('payment_channel', 'strong', 'Info harvesting', start, end, true)
  })
  forEachMatch(
    /(?:cashback|कैशबैक)[\s\S]{0,90}?(?:scan|qr|क्यूआर|स्कैन|पिन|pin|claim|दावा|पाने|पाएं)/gi,
    maskedNormalized,
    (_m, start, end) => {
      push('payment_channel', 'strong', 'Info harvesting', start, end, true)
    },
  )

  // 3. Remote-access tool install demands.
  forEachMatch(REMOTE_TOOL_RE, maskedNormalized, (_m, start, end) => {
    const [s, e] = sentenceBounds(maskedNormalized, start)
    const sentence = maskedNormalized.slice(s, e)
    const strong = REMOTE_INSTALL_RE.test(sentence)
    push(
      'remote_access_install',
      strong ? 'strong' : 'medium',
      'Info harvesting',
      start,
      end,
      strong,
    )
  })

  // 4. Authority / institution impersonation.
  for (const pattern of AUTHORITY_PATTERNS) {
    forEachMatch(pattern, maskedNormalized, (_m, start, end) => {
      push('authority_impersonation', 'strong', 'Authority', start, end, true)
    })
  }

  // 5. Family / emergency crisis.
  const sentences: Array<[number, number]> = []
  let cursor = 0
  while (cursor < maskedNormalized.length) {
    const [s, e] = sentenceBounds(maskedNormalized, cursor)
    sentences.push([s, e])
    cursor = Math.max(cursor + 1, e + 1)
  }
  const sentenceHasKin = sentences.map(([s, e]) => {
    const sentence = maskedNormalized.slice(s, e)
    return KINSHIP_RE.test(sentence) || RELATION_PHRASE_RE.test(sentence)
  })
  const sentenceHasCrisis = sentences.map(([s, e]) => {
    const sentence = maskedNormalized.slice(s, e)
    return CRISIS_RE.test(sentence) || FIRST_PERSON_CRISIS_RE.test(sentence)
  })
  for (let index = 0; index < sentences.length; index += 1) {
    const [s, e] = sentences[index]
    const sentence = maskedNormalized.slice(s, e)
    if (!sentence.trim()) continue
    const kin = sentenceHasKin[index]
    const crisis = sentenceHasCrisis[index]
    if (kin && crisis) {
      push('family_crisis', 'strong', 'Urgency', s, e, true)
    } else if (FIRST_PERSON_CRISIS_RE.test(sentence)) {
      push('family_crisis', 'strong', 'Urgency', s, e, true)
    } else if (crisis) {
      const prevKin = index > 0 && sentenceHasKin[index - 1]
      const nextKin = index + 1 < sentences.length && sentenceHasKin[index + 1]
      if (prevKin) {
        push('family_crisis', 'strong', 'Urgency', sentences[index - 1][0], e, true)
      } else if (nextKin) {
        push('family_crisis', 'strong', 'Urgency', s, sentences[index + 1][1], true)
      }
    }
  }

  // 6. Secrecy / isolation.
  for (const pattern of SECRECY_PATTERNS) {
    forEachMatch(pattern, maskedNormalized, (_m, start, end) => {
      push('secrecy_isolation', 'strong', 'Isolation', start, end, true)
    })
  }

  // 7. Urgency / threat.
  for (const pattern of URGENCY_PATTERNS) {
    forEachMatch(pattern, maskedNormalized, (_m, start, end) => {
      push('urgency_threat', 'strong', 'Urgency', start, end, true)
    })
  }

  // 8. Student / community traps.
  for (const pattern of STUDENT_PATTERNS) {
    forEachMatch(pattern, maskedNormalized, (_m, start, end) => {
      push('student_fee_trap', 'strong', 'Authority', start, end, true)
    })
  }

  // Local benign dampeners.
  const dampeners = findDampeners(maskedNormalized)
  let concepts = dedupeById(raw)

  for (const hit of dampeners) {
    for (const concept of concepts) {
      if (
        hit.suppressConcepts.includes(concept.id) &&
        overlaps(
          concept.start,
          concept.end,
          hit.sentenceStart,
          hit.sentenceEnd,
        )
      ) {
        concept.suppressed = true
        concept.awardsTag = false
      }
    }
    raw.push(
      baseConcept(
        'benign_dampener',
        'weak',
        undefined,
        hit.start,
        hit.end,
        original,
        language,
        false,
      ),
    )
  }

  // Dampener hits created above are already in `raw`; re-add concept entries
  // from the deduped list plus dampener markers.
  concepts = concepts.concat(
    raw.filter((item) => item.id === 'benign_dampener' && !concepts.includes(item)),
  )

  return {
    concepts: concepts.sort((a, b) => a.start - b.start || b.end - a.end),
    dampeners,
  }
}

export function isLegacyMatchSuppressed(
  match: SignalMatch,
  dampeners: readonly DampenerHit[],
  maskedNormalized: string,
): boolean {
  if (dampeners.length === 0) return false
  const phrase = maskedNormalized.slice(match.start, match.end)
  for (const hit of dampeners) {
    if (!overlaps(match.start, match.end, hit.sentenceStart, hit.sentenceEnd)) {
      continue
    }
    switch (hit.legacyRule) {
      case 'gift_card':
        if (/gift\s*card|गिफ्ट\s*कार्ड/.test(phrase)) return true
        break
      case 'finance_sentence':
        if (match.tag === 'Info harvesting') return true
        break
      case 'bank_notice':
        if (
          match.tag === 'Info harvesting' &&
          /(?:otp|pin|code|verification|security|password|number|cvv|cvc|aadhaar|card|सीवीवी|ओटीपी|पिन)/.test(
            phrase,
          )
        ) {
          return true
        }
        break
      case 'conditional_delivery_pin':
        if (
          match.tag === 'Info harvesting' &&
          /(?:pin|पिन)/.test(phrase) &&
          !/upi\s*pin|यूपीआई\s*पिन|atm\s*pin/.test(phrase)
        ) {
          return true
        }
        break
      case 'tracking_info':
        if (
          match.tag === 'Info harvesting' &&
          /(?:tracking|order|awb|consignment|shipment|pnr|पीएनआर|नंबर\s+भेज\s+दो)/.test(
            phrase,
          )
        ) {
          return true
        }
        break
      case 'no_fee':
        if (
          (match.tag === 'Info harvesting' &&
            /(?:fee|fees|charge|deposit|payment|शुल्क|फीस)/.test(phrase)) ||
          (match.tag === 'Authority' &&
            /(?:fee|fees|charge|deposit|application\s+deadline)/.test(phrase))
        ) {
          return true
        }
        break
      case 'classroom':
        if (match.tag === 'Info harvesting') return true
        break
      case 'meta_discussion':
        if (match.tag === 'Info harvesting') return true
        break
      case 'urgency_sentence':
        if (match.tag === 'Urgency') return true
        break
      default:
        break
    }
  }
  return false
}
