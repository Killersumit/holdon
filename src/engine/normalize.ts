/**
 * Layer A — lightweight, strictly length-preserving normalization.
 *
 * `normalizeForMatching` never changes UTF-16 string length, so every regex
 * match index maps 1:1 back to the original text for highlighting. Hinglish
 * spelling variants and Devanagari inflections are matched with explicit
 * RegExp alternation groups instead of variable-length rewrites.
 */

import type { LanguageTag } from './types.ts'

export function normalizeForMatching(text: string): string {
  let out = ''
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]
    const code = text.charCodeAt(i)

    if (code >= 0x41 && code <= 0x5a) {
      // ASCII A-Z → a-z
      out += String.fromCharCode(code + 32)
    } else if (ch === '\u2018' || ch === '\u2019' || ch === '\u02bc') {
      out += "'"
    } else if (ch === '\u201c' || ch === '\u201d') {
      out += '"'
    } else if (ch === '\u2013' || ch === '\u2014' || ch === '\u2212') {
      out += '-'
    } else if (code >= 0x0966 && code <= 0x096f) {
      // Devanagari digits ०-९ → 0-9
      out += String.fromCharCode(0x30 + (code - 0x0966))
    } else if (code === 0x00a0 || code === 0x2009) {
      out += ' '
    } else {
      out += ch
    }
  }
  return out
}

const HINGLISH_CUES = new Set([
  'aap',
  'aapka',
  'aapke',
  'aapko',
  'apna',
  'apne',
  'bhai',
  'bhej',
  'bhejo',
  'bhejna',
  'bhejta',
  'bhejti',
  'batao',
  'bata',
  'batana',
  'bataye',
  'bataiye',
  'karo',
  'karna',
  'karke',
  'karunga',
  'karungi',
  'kar',
  'raha',
  'rahi',
  'hoon',
  'hun',
  'hai',
  'hain',
  'nahi',
  'nahin',
  'abhi',
  'jaldi',
  'turant',
  'paise',
  'paisa',
  'paisay',
  'mujhe',
  'mera',
  'meri',
  'hamara',
  'kisi',
  'kisiko',
  'mat',
  'lena',
  'lo',
  'do',
  'de',
  'dena',
  'dunga',
  'dungi',
  'kal',
  'aaj',
  'ghar',
  'mummy',
  'papa',
  'bhaiya',
  'didi',
  'theek',
  'thik',
  'haan',
  'achha',
  'acha',
])

const HINGLISH_MULTIWORD = [
  'bhej do',
  'bhej raha',
  'bhej rahi',
  'bata do',
  'bata deta',
  'bata deti',
  'kar raha',
  'kar rahi',
  'ho jayega',
  'ho jayegi',
  'kisi ko',
  'mat batao',
  'mat batana',
  'kya hai',
  'kaise hai',
]

export function detectLanguage(text: string): LanguageTag {
  let devanagari = 0
  let latin = 0
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i)
    if (code >= 0x0900 && code <= 0x097f) devanagari += 1
    else if ((code >= 0x41 && code <= 0x5a) || (code >= 0x61 && code <= 0x7a))
      latin += 1
  }

  const words = normalizeForMatching(text)
    .split(/[^a-z\u0900-\u097f0-9']+/i)
    .filter(Boolean)
  let hinglishHits = 0
  for (const word of words) {
    if (HINGLISH_CUES.has(word)) hinglishHits += 1
  }
  const lower = normalizeForMatching(text)
  for (const phrase of HINGLISH_MULTIWORD) {
    if (lower.includes(phrase)) hinglishHits += 1
  }

  if (devanagari > 0 && latin > 0) {
    const ratio = devanagari / Math.max(1, devanagari + latin)
    if (ratio > 0.15 && ratio < 0.85) return 'mixed'
    if (devanagari >= latin) return hinglishHits > 0 ? 'mixed' : 'hi'
    return hinglishHits > 0 ? 'hinglish' : 'en'
  }
  if (devanagari > 0) return hinglishHits > 0 ? 'mixed' : 'hi'
  if (hinglishHits > 0) return 'hinglish'
  return 'en'
}

/* -------------------------------------------------------------------------- */
/* Caller-side safe-clause masking (length preserving)                        */
/* -------------------------------------------------------------------------- */

const DONT = String.raw`(?:do\s+not|don['’]?t)`

const SAFE_CORE = String.raw`(?:otp|one[-\s]?time\s+(?:pass\s*code|passcode|code|password|pin)|(?:verification|security|confirmation|authorization)\s+(?:code|token|string|pin|number|digits?)|upi\s+pin|collect\s+request\s+pin|pin|passcode|password|code|card(?:\s+(?:number|details))?|cvv|cvc|account\s+number|bank\s+details|ssn|(?:aadhaar|aadhar|adhaar)|token|string|numbers?|digits?|ओटीपी|ओ०टी०पी|पिन|सीवीवी|पासवर्ड|यूपीआई\s*पिन|(?:सत्यापन|वेरिफिकेशन)\s+कोड|कोड|कार्ड\s*(?:नंबर|नम्बर|विवरण)?|आधार|खाता\s*संख्या)`

const SAFE_ITEM_PREFIX = String.raw`(?:(?:\d+|one|two|three|four|five|six|seven|eight|nine)\s*[-\s]?\s*(?:digit|digits|character|characters|number|numbers)\s+)?`

const SAFE_ITEM = String.raw`(?:${SAFE_ITEM_PREFIX}${SAFE_CORE}|fee|fees|charge|charges|money|funds|gift\s+cards?|फीस|शुल्क|पैसे|गिफ्ट\s*कार्ड)`

const SAFE_SEP = String.raw`(?:\s*,\s*(?:(?:or|and|ya|aur|या|और)\s+)?|\s*\/\s*|\s+(?:or|and|ya|aur|या|और)\s+)`

const SAFE_ITEM_LIST = String.raw`(?:${SAFE_SEP}(?:(?:your|the|aapka|apna|अपना|अपने|आपका|उस|इस|that|this)\s+)?${SAFE_ITEM})*`

const CALLER_SAFE_PATTERNS: readonly RegExp[] = [
  // English: "We will never ask for your OTP or PIN over the phone."
  new RegExp(
    String.raw`\b(?:we|bank|company|staff|(?:(?:our|the)\s+(?:[a-z]+\s+){0,2}(?:team|staff|agent|bank|company|representative|employee|department)))\s+(?:will\s+)?never\s+(?:call\s+(?:you\s+)?to\s+)?(?:ask|request|require)\s+(?:you\s+)?(?:for\s+|to\s+(?:share|give|tell|read|provide|send|confirm)\s+(?:us\s+|me\s+)?)?(?:your\s+|the\s+)?${SAFE_ITEM}${SAFE_ITEM_LIST}`,
    'gi',
  ),
  // English: "Never share your OTP or PIN with anyone."
  new RegExp(
    String.raw`\bnever\s+(?:share|give|send|tell|read|pay|provide|disclose|install)\s+(?:(?:your|the|any|this)\s+)?${SAFE_ITEM}${SAFE_ITEM_LIST}(?:\s+(?:with|to)\s+(?:anyone|anybody|anyone\s+else|the\s+caller|them))?`,
    'gi',
  ),
  // English: "Never tell anyone your OTP or PIN."
  new RegExp(
    String.raw`\bnever\s+tell\s+(?:anyone|anybody)\s+(?:your\s+|the\s+)?${SAFE_ITEM}${SAFE_ITEM_LIST}`,
    'gi',
  ),
  // English: "Hang up and call the number on the back of your card."
  /\bhang\s+up\s+and\s+call\s+the\s+number\s+on\s+the\s+back\s+of\s+(?:your|the)\s+card\b/gi,
  // English: "Do not share / give / pay any OTP, PIN, code, or fee."
  new RegExp(
    String.raw`\b${DONT}\s+(?:share|give|pay|send|transfer|provide|read|install)\s+(?:(?:any|the|your|this|these)\s+)?${SAFE_ITEM}${SAFE_ITEM_LIST}`,
    'gi',
  ),
  // English: "Verify directly in our official app."
  /\bverify\s+(?:(?:this|it|your\s+account|the\s+request)\s+)?(?:directly\s+)?(?:in|through|using|via)\s+(?:our|the)\s+official\s+(?:app|application|website|site)\b/gi,
  // English: "No action needed." / "No action is required."
  /\bno\s+action\s+(?:is\s+)?(?:needed|required|necessary)\b/gi,
  // English: "Please do not share it with anyone."
  /\b(?:please\s+)?(?:do\s+not|don['’]?t|never)\s+(?:share|give|tell|read|send|disclose|reveal)\s+(?:it|this|that|them)\s+(?:with|to)\s+(?:anyone|anybody|anyone\s+else|the\s+caller|others)\b/gi,
  // English: "Our team will never call to ask for it."
  /\b(?:our|the)\s+(?:[a-z]+\s+){0,2}(?:team|staff|bank|agent|company)\s+will\s+never\s+(?:call|ask|request|text|message)[^.!?]{0,40}?\b(?:for|about)\s+(?:it|this|that|them)\b/gi,
  // English: "If someone calls asking you to read out a code, hang up and report it."
  /\bif\s+(?:someone|anyone|somebody|a\s+caller)\s+(?:calls?|phones?|messages?)\s+(?:you\s+)?(?:asking|and\s+asks?)\s+(?:you\s+)?to\s+(?:read|share|tell|give|provide|confirm)\b[^.!?]{0,100}?(?:code|otp|pin|password|number)[^.!?]{0,100}?\b(?:hang\s+up|disconnect|end\s+the\s+call|report\s+it)\b[^.!?]*/gi,

  // Hinglish: "hum kabhi bhi aapka OTP nahi mangte", "aapka bank kabhi bhi OTP ya UPI PIN phone par nahi maangega"
  new RegExp(
    String.raw`(?<![a-z0-9\u0900-\u097f])(?:(?:aapka|apka|hamara)\s+)?(?:hum|bank|company|company\s+ki\s+taraf\s+se|staff|delivery\s+agent)\s+(?:kabhi\s+bhi\s+|kabhi\s+)?(?:(?:phone|call)\s+(?:par|pe)\s+)?(?:aapka|apka|aap\s+se|aapko)?\s*${SAFE_ITEM}${SAFE_ITEM_LIST}\s+(?:(?:phone|call)\s+(?:par|pe)\s+)?(?:kabhi\s+(?:bhi\s+)?)?(?:nahi|nahin|na)\s+(?:mangte|maangte|mangta|maangta|maangega|mangega|maangenge|puchhte|poochte|puchta|poochta|poochti|puchti|poochhenge|ask\s+nahi|share\s+nahi)`,
    'gi',
  ),
  // Hinglish: "Kisi ko bhi code mat batayein", "kisi ko OTP mat dena"
  new RegExp(
    String.raw`(?<![a-z0-9\u0900-\u097f])(?:kisi\s+ko\s+|kisiko\s+)?(?:bhi\s+)?${SAFE_ITEM}${SAFE_ITEM_LIST}\s+(?:ko\s+)?(?:kisi\s+ko\s+|kisiko\s+|kabhi\s+bhi\s+|kabhi\s+)?(?:mat|na|nahi|nahin)\s+(?:batao|batana|batayein|bataye|bataiye|dena|do|share\s+karna|share\s+karo|share\s+na\s+karein|lena)`,
    'gi',
  ),
  // Hinglish: "kabhi bhi OTP share na karein", "OTP kabhi mat batana"
  new RegExp(
    String.raw`(?:kabhi\s+bhi\s+)?${SAFE_ITEM}${SAFE_ITEM_LIST}\s+(?:kabhi\s+bhi\s+)?(?:share\s+)?(?:mat|na)\s+(?:batao|batana|dena|karo|karein|karna)`,
    'gi',
  ),
  // Hinglish / mixed: "kisi ko OTP mat dena", "never share this code with anyone"
  new RegExp(
    String.raw`\bnever\s+(?:share|give|tell|read|send|disclose)\s+(?:this|the|your|any)\s+(?:code|otp|pin|password|number)\b${SAFE_ITEM_LIST}`,
    'gi',
  ),

  // Hindi (Devanagari) with Unicode-aware boundaries: "ओटीपी किसी को मत बताएं"
  /(?<![a-z0-9\u0900-\u097f])(?:(?:अपना|अपने|आपका|आपकी)\s+)?(?:यूपीआई\s*पिन|सत्यापन\s+कोड|वेरिफिकेशन\s+कोड|ओटीपी|ओ०टी०पी|पिन|कोड|सीवीवी|पासवर्ड|कार्ड\s*(?:नंबर|नम्बर)?|आधार|खाता\s*संख्या)(?:\s*(?:,|\/|या|और)?\s*(?:अपना|आपका|का|की)?\s*(?:यूपीआई\s*पिन|सत्यापन\s+कोड|वेरिफिकेशन\s+कोड|ओटीपी|ओ०टी०पी|पिन|कोड|सीवीवी|पासवर्ड|कार्ड\s*(?:नंबर|नम्बर)?|आधार|खाता\s*संख्या))*\s+(?:को\s+)?(?:किसी\s+(?:को|से|के\s+साथ)\s+|कभी\s+भी\s+|कभी\s+)?(?:मत|न|नहीं)\s+(?:बताएं|बताइए|बताओ|बताना|दें|दीजिए|दो|करें|शेयर\s+न\s+करें|साझा\s+न\s+करें)/gi,
  // Hindi: "हम कभी भी आपका ओटीपी या पिन नहीं मांगते", "आपका बैंक कभी भी फोन पर ओटीपी या पिन नहीं मांगता"
  /(?<![a-z0-9\u0900-\u097f])(?:(?:आपका|आपकी)\s+)?(?:हम|बैंक|कंपनी|बैंक\s+कर्मचारी)\s+(?:(?:कभी\s+(?:भी\s+)?)|(?:(?:आपका|आपके|आपसे)\s+))*(?:फोन\s+(?:पर|से)\s+)?(?:आपका|आपके|आपसे)?\s*(?:यूपीआई\s*पिन|सत्यापन\s+कोड|वेरिफिकेशन\s+कोड|ओटीपी|ओ०टी०पी|पिन|कोड|सीवीवी|पासवर्ड|कार्ड\s*(?:नंबर|नम्बर)?|आधार)(?:\s*(?:,|\/|या|और)?\s*(?:आपका|यूपीआई\s*पिन|सत्यापन\s+कोड|वेरिफिकेशन\s+कोड|ओटीपी|ओ०टी०पी|पिन|कोड|सीवीवी|पासवर्ड|कार्ड\s*(?:नंबर|नम्बर)?|आधार))*\s+(?:कभी\s+भी\s+)?(?:नहीं|न)\s+(?:मांगते|माँगते|मांगता|माँगता|मांगेगा|पूछते|पूछता|कहते)/gi,
  // Hindi: "बैंक कर्मचारी कभी इन्हें नहीं मांगते"
  /(?<![a-z0-9\u0900-\u097f])(?:बैंक\s+)?(?:कर्मचारी|स्टाफ)\s+(?:कभी\s+)?(?:इन्हें|इसे|इसको|ओटीपी|पिन|कोड)[^।.!?]{0,30}?(?:नहीं|न)\s+(?:मांगते|माँगते|मांगता|पूछते|कहते)/gi,
  // Hindi: "ओटीपी कभी भी साझा न करें", "कोड शेयर न करें"
  /(?<![a-z0-9\u0900-\u097f])(?:(?:अपना|अपने|आपका|आपकी)\s+)?(?:यूपीआई\s*पिन|सत्यापन\s+कोड|वेरिफिकेशन\s+कोड|ओटीपी|ओ०टी०पी|पिन|कोड|सीवीवी|पासवर्ड)(?:\s*(?:,|\/|या|और)?\s*(?:यूपीआई\s*पिन|सत्यापन\s+कोड|वेरिफिकेशन\s+कोड|ओटीपी|ओ०टी०पी|पिन|कोड|सीवीवी|पासवर्ड))*\s+(?:कभी\s+भी\s+|किसी\s+(?:को|से|के\s+साथ)\s+)?(?:शेयर|साझा)\s+न\s+(?:करें|करो|करना)/gi,
  // Hindi: "आधिकारिक ऐप में सत्यापन करें"
  /(?<![a-z0-9\u0900-\u097f])(?:आधिकारिक|ऑफिशियल)\s+(?:ऐप|ऐप्लिकेशन|वेबसाइट|बैंक)\s+(?:में|से|पर)\s+(?:सत्यापन|जांच|वेरिफाई)\s+(?:करें|करो)/gi,
]

export function maskCallerSafeClauses(normalized: string): {
  masked: string
  safeIgnored: boolean
} {
  let masked = normalized
  let safeIgnored = false

  for (const pattern of CALLER_SAFE_PATTERNS) {
    const regex = new RegExp(pattern.source, pattern.flags)
    masked = masked.replace(regex, (match) => {
      if (match.length === 0) return match
      safeIgnored = true
      return ' '.repeat(match.length)
    })
  }

  // When a turn carries an advisory warning, mask pure code-issuance sentences
  // too (but never a sentence containing a request/demand verb).
  if (safeIgnored) {
    const notification =
      /\b(?:your\s+)?(?:[a-z]+\s+){0,4}(?:verification|security|confirmation)\s+code\s+(?:is|was)\s+\d{3,8}\b|\b(?:we|bank|company)\s+(?:have|'ve)?\s*(?:just\s+)?(?:sent|texted)\s+(?:a\s+|an\s+|the\s+)?(?:\d+\s*[- ]?\s*(?:digit|character)\s+)?(?:code|otp|verification\s+code)\b[^.!?]*(?:mobile|phone|number)\b/i
    const demand =
      /\b(?:tell|share|read|give|send|enter|type|confirm|provide|scan|pay|transfer|install|reply|forward|bhej|batao|bata|padh)\b|(?:भेज|बता|पढ़|शेयर|डाल|स्कैन)/i
    masked = masked.replace(/[^.!?\n]+[.!?]?/g, (sentence) => {
      if (notification.test(sentence) && !demand.test(sentence)) {
        return ' '.repeat(sentence.length)
      }
      return sentence
    })
  }

  return { masked, safeIgnored }
}

/* -------------------------------------------------------------------------- */
/* User-side safe negation / defense rules (length preserving)                */
/* -------------------------------------------------------------------------- */

type SafeSignalRule = {
  readonly label: string
  readonly pattern: RegExp
}

const NOT_ME = String.raw`(?:won['’]?t|will\s+not|am\s+not|i['’]?m\s+not|i\s+am\s+not|not\s+going\s+to|nahi|nahin|नहीं|न)`
const WILL_ME = String.raw`(?:i['’]?ll|i\s+will|i['’]?m\s+going\s+to|i['’]?m\s+gonna|let\s+me|i['’]?m|i\s+am)`

const USER_SAFE_RULES: readonly SafeSignalRule[] = [
  {
    label: 'Hanging up',
    pattern: new RegExp(
      String.raw`\b${WILL_ME}\s+(?:just\s+)?(?:hang\s+up|hanging\s+up|end\s+(?:this|the)\s+call|ending\s+(?:this|the)\s+call|disconnect\s+(?:this|the)\s+call|disconnecting\s+(?:this|the)\s+call|cut\s+(?:this|the)\s+call|cutting\s+(?:this|the)\s+call)\b`,
      'gi',
    ),
  },
  {
    label: 'Hanging up',
    pattern:
      /(?:main|mai|mein|abhi|ab)?\s*(?:phone|call|फोन|कॉल)\s*(?:rakh|rak|cut|kaat)\s*(?:raha|rahi|raha\s+hoon|rahi\s+hoon|deta|deti|denge|dunga|dungi)|(?:phone|call)\s+(?:rakh|kaat)\s+(?:raha|rahi|deta|deti)|(?:call|phone|फोन|कॉल)\s+(?:main|mai|mein)?\s*(?:kaat|kat|cut|rakh)\s*(?:raha|rahi|rahe|deta|deti|dunga|dungi)?|फोन\s+(?:रख|काट)\s+(?:रहा|रही|रहे|देता|देती|देना|दूंगा|दूँगा)|कॉल\s+(?:काटकर|काट\s+कर|काट|काटूं)\s*(?:रहा|रही|देता|देती)?/gi,
  },
  {
    label: 'Hanging up',
    pattern:
      /(?:main|mai)\s+(?:call|phone)\s+(?:rakh|kaat)\s+(?:raha|rahi)|फोन\s+रख\s+रहा\s+हूँ|फोन\s+रख\s+रही\s+हूँ/gi,
  },
  {
    label: 'Verifying independently on your own',
    pattern: new RegExp(
      String.raw`\b${WILL_ME}\s+(?:just\s+)?(?:call|contact|check|verify|dial|phone|ring|calling|contacting|checking|verifying|dialing|phoning|ringing)\b[^.!?,;]*\b(?:bank|college|school|office|company|courier|official|myself|on\s+my\s+own|number\s+on\s+the\s+back|website|app|police|helpline)\b`,
      'gi',
    ),
  },
  {
    label: 'Verifying independently on your own',
    pattern:
      /(?:main|mai|mein)\s+(?:bank|company|office|school|college|official\s+number|bank\s+ko)?\s*(?:ko\s+)?(?:khud|khud\s+se|seedha|स्वयं|खुद)\s*(?:call|check|verify|contact|karunga|karungi|kar\s+raha|kar\s+rahi|karta|karti)|(?:khud|khud\s+se)\s+(?:bank|company|office|school|college)\s+(?:ko\s+)?(?:call|check|verify)|(?:official|official\s+number|bank)\s+(?:par|pe|पर)\s+(?:call|check|verify)\s*(?:karunga|karungi|kar\s+raha|kar\s+rahi|karta|karti)?|(?:app|website)\s+(?:me|mein|पर|में)\s+(?:check|verify)\s*(?:karunga|karungi|kar\s+raha|kar\s+rahi)|(?:main|mai)\s+(?:bank|company|office|school|college)\s+(?:ko\s+)?(?:khud\s+)?(?:call|check|verify)\s*(?:karunga|karungi|kar\s+raha|kar\s+rahi)/gi,
  },
  {
    label: 'Verifying independently on your own',
    pattern:
      /(?:मैं|मै)\s+.*?(?:खुद|स्वयं|सीधे)\s+.*?(?:कॉल|जांच|वेरिफाई|सत्यापन|संपर्क|पता|जाकर)\s*(?:करूंगा|करूँगा|करूंगी|करता|करती|कर\s+रहा|कर\s+रही|लगाऊंगा|लगाऊँगा)?|बैंक\s+(?:शाखा\s+)?(?:में\s+|को\s+)?(?:खुद|स्वयं)\s+(?:जाकर\s+)?(?:कॉल|जांच|वेरिफाई|पता)\s*(?:करूंगा|करूँगा|करूंगी|लगाऊंगा|लगाऊँगा)?|आधिकारिक\s+(?:नंबर|नम्बर)\s+(?:पर|से)\s+(?:कॉल|जांच|सत्यापन)\s*(?:करूंगा|करूँगा|करूंगी)?/gi,
  },
  {
    label: 'Involving family or someone you trust',
    pattern: new RegExp(
      String.raw`\b(?:${WILL_ME}|i\s+want\s+to)\s+(?:ask|tell|talk\s+to|check\s+with|call|asking|telling|talking\s+to|checking\s+with|calling)\s+(?:my\s+)?(?:family|mom|mum|dad|wife|husband|friend|daughter|son|partner|parents|someone\s+i\s+trust)\b`,
      'gi',
    ),
  },
  {
    label: 'Involving family or someone you trust',
    pattern:
      /(?:main|mai|mein|mujhe)\s+(?:apne\s+|apni\s+)?(?:ghar\s+walon|family|mummy|papa|beta|bete|beti|bhai|behen|didi|bhaiya|wife|husband|parents|kisi\s+(?:apne|bharose))\s*(?:se|ko)?\s*(?:puchh|puch|pooch|baat|bat|consult|check)\s*(?:lunga|lungi|karunga|karungi|karna|karni|hai|raha|rahi)?|(?:main|mai|mein)\s+(?:abhi\s+)?(?:apne|apni)\s+(?:beta|bete|beti|papa|mummy|bhai|behen|didi|bhaiya|family|ghar\s+walon)\s+(?:ko|se)\s+(?:phone|call)\s+(?:karke|kar)\s+(?:confirm|check|puchh|pooch|baat)\s*(?:karta|karti|karunga|karungi|kar\s+raha|kar\s+rahi|hoon|hai)?|(?:ghar\s+walon|family|mummy|papa|bhai|behen)\s+(?:se|ko)\s+(?:puchh|puch|baat|bat)\s*(?:lunga|lungi|karna|hai|karunga|karungi)|(?:main|mai)\s+(?:mummy|papa|family|ghar\s+walon)\s+(?:ko|se)\s+(?:bataunga|bataungi|puchhunga|puchungi|bat\s+karunga)|(?:मैं|मै)\s+.*?(?:अपने|अपनी|अपना)\s+(?:बेटा|बेटे|बेटी|भाई|बहन|मम्मी|पापा|परिवार|घर\s+वालों)\s*(?:से|को)?\s*(?:बात|फोन|फ़ोन|पूछ|बात\s+करता|बात\s+करूँगा|बात\s+करूंगा)|(?:मैं|मै)\s+.*?(?:घर\s+वालों|परिवार|मम्मी|पापा|भाई|बहन|दोस्त)\s+.*?(?:पूछ|बात|सलाह|बताऊंगा|बताऊँगा|पूछूंगा|पूछूँगा)/gi,
  },
  {
    label: 'Refused to share a code or ID',
    pattern: new RegExp(
      String.raw`\b(?:i\s+)?${NOT_ME}\s+(?:going\s+to\s+|ever\s+)?(?:shar(?:e|ing)|giv(?:e|ing)|tell(?:ing)?|read(?:ing)?|send(?:ing)?|provid(?:e|ing)|confirm(?:ing)?|typ(?:e|ing)|enter(?:ing)?|disclos(?:e|ing)|reveal(?:ing)?)\b[^.!?,;]*\b(?:otp|code|pin|password|cvv|cvc|card(?:\s+number)?|aadhaar|aadhar|adhaar|\bid\b|details|number)\b`,
      'gi',
    ),
  },
  {
    label: 'Refused to share a code or ID',
    pattern:
      /(?:otp|code|pin|password|cvv|cvc|card|aadhaar|आधार|ओटीपी|ओ०टी०पी|कोड|पिन|पासवर्ड|सीवीवी|यूपीआई\s*पिन|कार्ड)\s*(?:number|details)?\s*(?:ko\s+)?(?:kisi\s+ko\s+|kabhi\s+)?(?:nahi|nahin|नहीं|न|मत)\s*(?:bataunga|bataungi|bata\s+raha|bata\s+rahi|dunga|dungi|denge|share\s+karunga|share\s+karungi|share\s+nahi|karta|karti|बताऊंगा|बताऊँगा|बताऊंगी|दूंगा|दूँगा|दूंगी|शेयर\s+नहीं\s+करूंगा|शेयर\s+नहीं\s+करूँगा|शेयर\s+नहीं\s+करूंगी|नहीं\s+बताऊंगा|नहीं\s+बताऊँगा|नहीं\s+बताऊंगी)|(?:main|mai|mein)\s+(?:otp|code|pin|password|cvv|card|aadhaar|आधार|ओटीपी|कोड|पिन|पासवर्ड)\s+(?:nahi|nahin|नहीं)\s+(?:bataunga|bataungi|dunga|dungi|share\s+karunga|share\s+karungi|बताऊंगा|बताऊँगा|बताऊंगी|दूंगा|दूँगा|दूंगी)|(?:कोई\s+)?(?:ओटीपी|ओ०टी०पी|पिन|कोड|पासवर्ड|सीवीवी|यूपीआई\s*पिन)(?:\s*(?:या|और|\/|,)\s*(?:ओटीपी|ओ०टी०पी|पिन|कोड|पासवर्ड|सीवीवी|यूपीआई\s*पिन))*\s+(?:शेयर|साझा|बता|दे)\s*(?:नहीं|न|मत)\s+(?:करूँगा|करूंगा|करूंगी|करता|करती|दूँगा|दूंगा|दूंगी|दूँगी|बताऊँगा|बताऊंगा)/gi,
  },
  {
    label: 'Refused to pay or transfer money',
    pattern: new RegExp(
      String.raw`\b(?:i\s+)?${NOT_ME}\s+(?:going\s+to\s+|ever\s+)?(?:pay(?:ing)?|send(?:ing)?|transfer(?:ring)?|deposit(?:ing)?|wir(?:e|ing)|buy(?:ing)?\s+gift\s+cards?)\b(?:\s+(?:the|any|a)\s+(?:fee|fees|money|charge|deposit|gift\s*cards?))?`,
      'gi',
    ),
  },
  {
    label: 'Refused to pay or transfer money',
    pattern:
      /(?:main|mai|mein|mujhe)?\s*(?:paise|paisa|paisay|payment|fee|fees|gift\s*cards?|rupaye|rupees|पैसे|पैसा|भुगतान|फीस|गिफ्ट\s*कार्ड|रुपये)\s*(?:ko\s+)?(?:kisi\s+ko\s+|abhi\s+)?(?:nahi|nahin|नहीं|न|मत)\s*(?:bhejunga|bhej\s+raha|bhej\s+rahi|bhejta|bhejti|bhejna|bhejo|bhej\s+do|dunga|dungi|doonga|karunga|karungi|karta|karti|lunga\s+nahi|lunga|lungi|loonga|bharunga|bharungi|bhar\s+raha|bhar\s+rahi|karna|karni|भेजूंगा|भेजूँगा|भेजूंगी|भेज\s+रहा|भेज\s+रही|भेजता|भेजती|दूंगा|दूँगा|दूंगी|करूंगा|करूँगा|करूंगी|कर\s+रहा|कर\s+रही|भरूंगा|भरूँगा|भरूंगी|लूंगा|लूँगा|लूंगी)|(?:paise|paisa|payment|fee|gift\s*cards?|पैसे|फीस|गिफ्ट\s*कार्ड)\s+(?:nahi|nahin|नहीं)\s+(?:bhejna|bhejunga|dena|dunga|lena|lunga|karna|karunga|भेजना|भेजूंगा|भेजूँगा|देना|दूंगा|दूँगा|लेना|लूंगा|लूँगा|करना|करूंगा|करूँगा)|(?:gift\s*cards?|paise|fee|पैसे|फीस|गिफ्ट\s*कार्ड)\s+(?:nahi|nahin|नहीं)\s+(?:lunga|lungi|loonga|le\s+raha|le\s+rahi|लूंगा|लूँगा|लूंगी|ले\s+रहा|ले\s+रही)/gi,
  },
  {
    label: 'Refused to keep a secret',
    pattern: new RegExp(
      String.raw`\b(?:i\s+)?${NOT_ME}\s+(?:going\s+to\s+)?(?:keep\s+(?:this|it)\s+(?:a\s+)?(?:secret|confidential)|stay\s+silent|hide\s+this|lie\s+to)\b`,
      'gi',
    ),
  },
  {
    label: 'Refused to keep a secret',
    pattern:
      /(?:secret|raaz|राज|गुप्त)\s*(?:nahi|nahin|नहीं|न)\s*(?:rakhunga|rakhungi|rakhna|rakh\s+raha|rakh\s+rahi|rakhoonga|रखूंगा|रखूँगा|रखूंगी|रखना)|(?:kisi\s+ko|sabko|सबको|सब\s+को)\s*(?:bataunga|bataungi|bata\s+dunga|बताऊंगा|बताऊँगा|बताऊंगी|बता\s+दूंगा|बता\s+दूँगा)|mujhe\s+(?:secret|raaz)\s+nahi|मुझे\s+राज\s+नहीं/gi,
  },
  {
    label: 'Refused to open a link',
    pattern: new RegExp(
      String.raw`\b(?:i\s+)?${NOT_ME}\s+(?:going\s+to\s+)?(?:open|click|tap|visit|download|send)\b[^.!?,;]*\b(?:link|website|url|app)\b`,
      'gi',
    ),
  },
  {
    label: 'Refused to open a link',
    pattern:
      /(?:link|website|url|app|ऐप|लिंक|वेबसाइट)\s*(?:ko\s+)?(?:nahi|nahin|नहीं|न|मत)\s*(?:kholunga|kholungi|kholna|kholo|khol\s+raha|khol\s+rahi|open\s+karunga|open\s+karungi|open\s+nahi|click\s+nahi|download\s+nahi|खोलूंगा|खोलूँगा|खोलूंगी|खोलना|खोलो|ओपन\s+नहीं|डाउनलोड\s+नहीं)/gi,
  },
  {
    label: 'Refused to follow instructions',
    pattern: new RegExp(
      String.raw`\b(?:i\s+)?${NOT_ME}\s+(?:going\s+to\s+)?(?:do\s+(?:that|what\s+you\s+say)|follow\s+your\s+instructions)\b`,
      'gi',
    ),
  },
  {
    label: 'Refused to follow instructions',
    pattern:
      /(?:aapki|aap\s+ki|tumhari|आपकी)\s*(?:baat|baten|बात|बातें)\s*(?:nahi|nahin|नहीं|न)\s*(?:manunga|manungi|maanunga|maanungi|karna|karunga|karungi|मानूंगा|मानूँगा|मानूंगी|करना|करूंगा|करूँगा)/gi,
  },
]

export function maskUserSafeClauses(normalized: string): {
  masked: string
  safeSignals: string[]
} {
  let masked = normalized
  const safeSignals: string[] = []

  for (const rule of USER_SAFE_RULES) {
    const probe = new RegExp(rule.pattern.source, rule.pattern.flags)
    if (probe.test(normalized) && !safeSignals.includes(rule.label)) {
      safeSignals.push(rule.label)
    }
    const regex = new RegExp(rule.pattern.source, rule.pattern.flags)
    masked = masked.replace(regex, (match) =>
      match.length === 0 ? match : ' '.repeat(match.length),
    )
  }

  return { masked, safeSignals }
}
