/**
 * Three-layer victim reply analyzer:
 *   1. Direct data leak → `exposed` / category `direct_leak`
 *   2. Impending compliance / action risk → `risky` / `impending_compliance`
 *   3. Safe defense / verification → `safe` / `safe_defense`
 *
 * Safe negations are masked first. All normalization is length preserving so
 * mistake spans reconstruct the original reply exactly.
 */

import type {
  LanguageTag,
  TacticTag,
  UserMistake,
  UserMistakeKind,
  UserMistakeSegment,
  UserReplyAnalysis,
  UserReplyCategory,
  UserVerdict,
} from './types.ts'
import {
  detectLanguage,
  maskUserSafeClauses,
  normalizeForMatching,
} from './normalize.ts'

type RawMistake = {
  kind: UserMistakeKind
  phrase: string
  warning: string
  exposedItem?: string
  start: number
  end: number
  order: number
  category: UserReplyCategory
  language: LanguageTag
}

const USER_DIGIT_SEQUENCE = /\b(?:\d[\s-]?){3,}\d\b/g
const SPELLED_DIGIT_RUN =
  /\b(?:zero|one|two|three|four|five|six|seven|eight|nine)(?:[\s,-]+(?:zero|one|two|three|four|five|six|seven|eight|nine)){3,}\b/g
const USER_CVV_SEQUENCE =
  /(?:cvv|cvc|सीवीवी)\s*(?:is|hai|h|number|no\.?|नंबर|है)?\s*\d{3}\b|\b\d{3}\s*(?:is\s+(?:the\s+)?)?(?:cvv|cvc|सीवीवी)\b/gi
const USER_CARD_BACK_CVV_SEQUENCE =
  /(?:back\s+of\s+(?:my\s+|the\s+|a\s+)?(?:debit\s+|credit\s+|atm\s+)?card|card\s+back|(?:debit\s+|credit\s+|atm\s+)?card(?:'s)?\s+(?:back|security\s+code)|security\s+code)[^.!?]{0,70}?\b\d{3}\b/gi

const CREDENTIAL_KEYWORD_RE =
  /\b(?:otp|one[-\s]?time\s+(?:code|passcode|password)|verification\s+code|security\s+code|code|pin|password|cvv|cvc|card\s+number|aadhaar|aadhar|adhaar|account\s+number|dob|date\s+of\s+birth|starts?\s+with|begins?\s+with|ends?\s+in|anydesk|teamviewer|quicksupport|remote\s+(?:id|access|code|number)|upi\s+pin)\b|(?:ओटीपी|ओ०टी०पी|कोड|पिन|पासवर्ड|सीवीवी|कार्ड\s*(?:नंबर|नम्बर)?|आधार|खाता\s*(?:संख्या|नंबर)?|यूपीआई\s*पिन)/gi

const USER_CREDENTIAL_PHRASE_PATTERNS: readonly RegExp[] = [
  /\b(?:here\s+is|here's|this\s+is)\s+(?:the|my)?\s*(?:otp|one[-\s]?time\s+(?:code|passcode|password)|verification\s+code|security\s+code|code|pin|password|cvv|cvc|card\s+number|aadhaar(?:\s+number)?|account\s+number)\b/gi,
  /\b(?:my\s+)?(?:otp|pin|verification\s+code|security\s+code|cvv|cvc|password|card\s+number)\s+is\b/gi,
  /\b(?:it|the\s+(?:code|otp|pin))\s+(?:starts|begins)\s+with\b/gi,
  /(?:mera|meri|yeh|ye)\s+(?:otp|code|pin|cvv|cvc|password|card\s+number|aadhaar|account\s+number)\s+(?:hai|h)\b/gi,
  /(?:main|mai)\s+(?:aapko|tumhe|tumko)\s+(?:otp|code|pin|password|cvv|cvc)\s+(?:bata\s+raha\s+hoon|bata\s+rahi\s+hoon|bataunga|bata\s+deta\s+hoon|de\s+raha\s+hoon)\b/gi,
  /(?:यह|ये|मेरा|मेरी)\s+(?:ओटीपी|ओ०टी०पी|कोड|पिन|पासवर्ड|सीवीवी|कार्ड\s*(?:नंबर|नम्बर)?|आधार)\s+(?:है|हूँ)/gi,
  /(?:ओटीपी|कोड|पिन|पासवर्ड)\s+(?:बता\s+रहा\s+हूँ|बता\s+रही\s+हूँ)/gi,
]

const USER_PAYMENT_PATTERNS: readonly RegExp[] = [
  /\b(?:i'll|i\s+will|i'm\s+going\s+to|i'm\s+gonna|let\s+me|i\s+can|i'm\s+happy\s+to|i'm|i\s+am)\s+(?:just\s+)?(?:pay|transfer|send|sending|deposit|wire|wiring|top\s+up|buy\s+gift\s+cards?|buy|charge|paying|buying|transferring)\b[^.!?,;]*/gi,
  /\b(?:okay|ok|sure|fine|yes)[,.! ]+(?:i'm|i\s+am|i'll|i\s+will)\s+(?:just\s+)?(?:pay|transfer|send|sending|deposit|wire|wiring|buy\s+gift\s+cards?|buy|buying|paying|transferring)\b[^.!?,;]*/gi,
  /\b(?:go\s+ahead\s+and\s+)?(?:charge|bill|use)\s+my\s+card\b/gi,
  /\b(?:i'm|i\s+am)\s+(?:sending|buying|paying|transferring|wiring|getting)\s+(?:the\s+|my\s+|some\s+|you\s+)?(?:gift\s*cards?|apple\s*cards?|amazon\s*cards?|money|payment|fee|funds|cash|amount)\b[^.!?,;]*/gi,
  /\b(?:i'll|i\s+will|i'm\s+going\s+to|i'm\s+gonna|let\s+me|i\s+can)\s+(?:just\s+)?(?:go\s+to\s+the\s+(?:store|shop|market|supermarket)\s+and\s+|go\s+and\s+)?(?:buy|purchase|get|pick\s+up)\s+(?:the\s+|some\s+|a\s+|an\s+)?(?:apple\s+|amazon\s+|google\s+play\s+|steam\s+)?gift\s*cards?\b[^.!?,;]*/gi,
  /\b(?:gift\s*cards?|apple\s*gift\s*cards?|amazon\s*gift\s*cards?)\b[^.!?,;]*\b(?:leke|lekar|le\s+ke|kharidne|kharid\s+ke|kharidkar|laane|la\s+ke)\b[^.!?,;]*/gi,
  /(?:गिफ्ट\s*कार्ड|gift\s*card)[^।.!?,;]{0,45}?(?:खरीद|खरीदकर|लेकर|ले\s+कर|लाने|ला\s+कर)/gi,
  /\b(?:sending|buying|paying|transferring|wiring)\s+(?:the\s+|my\s+|some\s+|you\s+)?(?:gift\s*cards?|apple\s*cards?|amazon\s*cards?|money|payment|fee|funds|cash|amount)\b[^.!?,;]*/gi,
  /(?:main|mai|mein)\s+(?:abhi\s+)?(?:gift\s*cards?|paise|paisa|paisay|payment|fee|fees|rupaye|rupees|गिफ्ट\s*कार्ड|पैसे|पैसा|फीस|भुगतान|रुपये)?\s*(?:bhej\s+raha\s+hoon|bhej\s+rahi\s+hoon|bhej\s+raha|bhej\s+rahi|bhej\s+deta\s+hoon|bhej\s+deti\s+hoon|bhej\s+deta|bhej\s+deti|bhejta|bhejti|de\s+raha\s+hoon|de\s+rahi\s+hoon|kar\s+raha\s+hoon|kar\s+rahi\s+hoon|kar\s+deta|kar\s+deti|bhar\s+raha\s+hoon|bhar\s+rahi\s+hoon|bhar\s+raha|bhar\s+rahi)\b[^.!?,;]*/gi,
  /\b(?:theek\s+hai|thik\s+hai|haan|ha|ok(?:ay)?|achha|acha|sahi\s+hai)[,\s]+(?:main|mai|mein|abhi|ab)?\s*(?:abhi\s+)?(?:gift\s*cards?|paise|paisa|paisay|payment|fee|fees|rupaye|rupees|गिफ्ट\s*कार्ड|पैसे|पैसा|फीस|भुगतान|रुपये)?\s*(?:bhej\s+raha\s+hoon|bhej\s+rahi\s+hoon|bhej\s+raha|bhej\s+rahi|bhej\s+deta|bhej\s+deti|bhejta|bhejti|de\s+raha|de\s+rahi|kar\s+raha|kar\s+rahi|kar\s+deta|kar\s+deti|bhar\s+raha|bhar\s+rahi)\b[^.!?,;]*/gi,
  /\b(?:bhej\s+raha\s+hoon|bhej\s+rahi\s+hoon|bhej\s+deta\s+hoon|bhej\s+deti\s+hoon|bhejta\s+hoon|bhejti\s+hoon|kar\s+raha\s+hoon|kar\s+rahi\s+hoon|karta\s+hoon|karti\s+hoon)\b[^.!?,;]*/gi,
  /(?:ठीक\s+है|हाँ|हां|हा|अच्छा|अच्छे)[,\s]+(?:मैं|मै)?\s*(?:अभी\s+)?(?:गिफ्ट\s*कार्ड|पैसे|पैसा|फीस|भुगतान|रुपये)?\s*(?:भेज\s+रहा\s+हूँ|भेज\s+रही\s+हूँ|भेज\s+रहा|भेज\s+रही|भेजता\s+हूँ|भेजती\s+हूँ|भेज\s+देता\s+हूँ|भेज\s+देती\s+हूँ|दे\s+रहा\s+हूँ|दे\s+रही\s+हूँ|कर\s+रहा\s+हूँ|कर\s+रही\s+हूँ|भर\s+रहा\s+हूँ|भर\s+रही\s+हूँ)/gi,
  /(?:भेज\s+रहा\s+हूँ|भेज\s+रही\s+हूँ|भेजता\s+हूँ|भेजती\s+हूँ|भेज\s+देता\s+हूँ|भेज\s+देती\s+हूँ|ट्रांसफर\s+कर\s+देता\s+हूँ|ट्रांसफर\s+कर\s+देती\s+हूँ|कर\s+रहा\s+हूँ|कर\s+रही\s+हूँ|कर\s+देता\s+हूँ|कर\s+देती\s+हूँ|भर\s+रहा\s+हूँ|भर\s+रही\s+हूँ)[^।.!?,;]*/gi,
]

const USER_LINK_PATTERNS: readonly RegExp[] = [
  /\b(?:i'll|i\s+will|i'm\s+going\s+to|i'm\s+gonna|let\s+me|i\s+can)\s+(?:just\s+)?(?:open|click|tap|visit|download|follow|install)\s+(?:the|that|this|your)?\s*(?:link|website|site|url|app|anydesk|teamviewer)\b[^.!?,;]*/gi,
  /\b(?:okay|ok|sure|fine|yes)[,.! ]+(?:open|click|tap)\s+(?:the|that|this|your)?\s*(?:link|website|site|url)\b[^.!?,;]*/gi,
  /\b(?:send|share|text)\s+(?:me\s+)?(?:the|that|a)?\s*link\b/gi,
  /\b(?:installing|downloading|opening)\s+(?:the\s+|this\s+|that\s+|my\s+|your\s+)?(?:anydesk|teamviewer|quicksupport|rustdesk|remote\s+access|app|link|software)\b[^.!?,;]*/gi,
  /\b(?:i'm|i\s+am)\s+(?:installing|downloading|opening)\b[^.!?,;]*/gi,
  /(?:anydesk|teamviewer|quicksupport|rustdesk|remote|app|ऐप|anydesk)\s*(?:install|download|इंस्टॉल|डाउनलोड)\s*(?:kar\s+raha\s+hoon|kar\s+rahi\s+hoon|kar\s+raha|kar\s+rahi|kar\s+deta|kar\s+deti|karta|karti|karna|kar\s+do|कर\s+रहा\s+हूँ|कर\s+रही\s+हूँ|कर\s+रहा|कर\s+रही|कर\s+देता\s+हूँ|कर\s+देती\s+हूँ)?/gi,
  /(?:install|download|इंस्टॉल|डाउनलोड)\s*(?:kar\s+raha\s+hoon|kar\s+rahi\s+hoon|kar\s+raha|kar\s+rahi|kar\s+deta|kar\s+deti|karta|karti|कर\s+रहा\s+हूँ|कर\s+रही\s+हूँ|कर\s+रहा|कर\s+रही)?\s*(?:anydesk|teamviewer|quicksupport|rustdesk|remote|app|ऐप)?/gi,
  /(?:link|website|लिंक|वेबसाइट)\s*(?:khol|open|click|खोल)\s*(?:raha|rahi|kar\s+raha|kar\s+rahi|kar\s+deta|kar\s+deti|रहा|रही|कर\s+रहा|कर\s+रही)?/gi,
]

const USER_QR_PATTERNS: readonly RegExp[] = [
  /\bscanning\s+(?:the\s+|this\s+|that\s+|your\s+)?(?:qr|qr\s*code|code)\b[^.!?,;]*/gi,
  /\b(?:qr|क्यूआर|क्यू\s+आर)\s*(?:code\s*)?(?:scan|स्कैन|स्केन)\s*(?:kar\s+raha\s+hoon|kar\s+rahi\s+hoon|kar\s+raha|kar\s+rahi|kar\s+deta|kar\s+deti|karta|karti|car\s+raha|कर\s+रहा\s+हूँ|कर\s+रही\s+हूँ|कर\s+रहा|कर\s+रही|कर\s+देता\s+हूँ|कर\s+देती\s+हूँ)?/gi,
  /\bscan\s+(?:kar\s+raha\s+hoon|kar\s+rahi\s+hoon|kar\s+raha|kar\s+rahi|kar\s+deta|kar\s+deti|karta|karti)\b[^.!?,;]*/gi,
  /(?:main|mai|mein|मैं|मै)?\s*(?:abhi|अभी)?\s*(?:qr|क्यूआर|क्यू\s+आर)\s*(?:code\s*)?(?:scan|स्कैन|स्केन)\s*(?:karne|kar\s+kar|karke|करके|कर\s+के)?[^।.!?]{0,55}?(?:pin|पिन)[^।.!?]*/gi,
  /(?:मैं|मै)?\s*(?:अभी\s+)?(?:क्यूआर|क्यू\s+आर)\s*(?:कोड\s*)?(?:स्कैन|स्केन|scan)\s*(?:करके|कर\s+के)?[^।.!?]{0,35}?(?:पिन|pin)\s*(?:डालता|डालती|डालूंगा|डालूँगा|डालने|डाल|daal|enter)[^।.!?]*/gi,
]

const USER_CODE_READ_PATTERNS: readonly RegExp[] = [
  /\b(?:let\s+me|i'll|i\s+will|i\s+can|i'm\s+going\s+to|i'm\s+gonna)\s+(?:just\s+)?(?:read|give|tell|share|send|provide|type|enter)\s+(?:you\s+)?(?:the|my)?\s*(?:otp|one[-\s]?time\s+(?:code|passcode|password)|verification\s+code|security\s+code|code|pin|password|cvv|cvc|card\s+number|aadhaar(?:\s+number)?|account\s+number)\b[^.!?,;]*/gi,
  /\b(?:i'm|i\s+am)\s+about\s+to\s+(?:read|tell|give|share|send|provide|confirm|type|enter)\b[^.!?,;]*(?:code|otp|pin|password|cvv|number|card|aadhaar)[^.!?,;]*/gi,
  /(?:haan|ha|theek\s+hai|thik\s+hai|ok(?:ay)?)[,\s]+(?:main|mai)?\s*(?:code|otp|pin|कोड|ओटीपी|पिन)?\s*(?:bata\s+deta\s+hoon|bata\s+deti\s+hoon|bata\s+deta|bata\s+deti|bata\s+raha\s+hoon|bata\s+rahi\s+hoon|bata\s+raha|bata\s+rahi|bataunga|bata\s+doon|bata\s+doongi|bata\s+dunga|bata\s+doonga|bata\s+dungi)\b[^.!?,;]*/gi,
  /(?:code|otp|pin|कोड|ओटीपी|पिन)?\s*(?:bata\s+deta\s+hoon|bata\s+deti\s+hoon|bata\s+deta|bata\s+deti|bata\s+raha\s+hoon|bata\s+rahi\s+hoon|bata\s+raha|bata\s+rahi|bata\s+doon|bata\s+doongi|bata\s+dunga|bata\s+doonga|bata\s+dungi)\b[^.!?,;]*/gi,
  /(?:कोड|ओटीपी|पिन)\s*(?:अभी\s+)?(?:बता\s+देता\s+हूँ|बता\s+देती\s+हूँ|बता\s+दूंगा|बता\s+दूँगा|बता\s+रहा\s+हूँ|बता\s+रही\s+हूँ)[^।.!?,;]*/gi,
]

const USER_ISOLATION_PATTERNS: readonly RegExp[] = [
  /\b(?:(?:okay|ok|sure|yes)[,.! ]+)?(?:i\s+)?(?:won't|will\s+not|am\s+not\s+going\s+to)\s+(?:tell|say|mention)\s+(?:anyone|anybody|my\s+family|my\s+wife|my\s+husband|my\s+parents|the\s+bank|my\s+bank)\b[^.!?,;]*/gi,
  /\b(?:i'll|i\s+will|i'm\s+going\s+to|i'm\s+gonna|i\s+can)\s+(?:keep\s+(?:this|it)\s+(?:a\s+)?(?:secret|confidential|between\s+us)|stay\s+(?:on\s+the\s+line|on\s+this\s+(?:line|call)|on\s+the\s+call)|not\s+tell\s+anyone)\b[^.!?,;]*/gi,
  /\b(?:i'm\s+alone|no\s+one\s+else\s+is\s+(?:here|with\s+me)|nobody\s+else\s+is\s+here)\b/gi,
  /\b(?:i\s+)?(?:won't|will\s+not)\s+hang\s+up\b/gi,
  /(?:main|mai|mein)?\s*(?:kisi\s+ko|kisiko|ghar\s+walon\s+ko|mummy\s+ko|papa\s+ko|family\s+ko|bhai\s+ko|behen\s+ko)\s*(?:nahi|nahin|नहीं|न)\s*(?:bataunga|bataungi|bat\s+raha\s+hoon|bat\s+rahi\s+hoon|बताऊंगा|बताऊँगा|बताऊंगी|बता\s+दूंगा|बता\s+दूँगा)/gi,
  /(?:main|mai|mein)?\s*(?:raaz|secret|baat|बात|राज)\s*(?:apne\s+beech|hamare\s+beech|अपने\s+बीच|हमारे\s+बीच)\s*(?:rakhunga|rakhungi|rakhna|रखूंगा|रखूँगा|रखूंगी|रखना)/gi,
  /(?:phone|call|फोन|कॉल)\s+(?:nahi|nahin|नहीं|न)\s*(?:rakhunga|rakhungi|rakhna|rahoonga|rakh\b|रखूंगा|रखूँगा|रखूंगी|रखना)|फोन\s+मत\s+रखो|कॉल\s+मत\s+काटो/gi,
  /(?:line|call|लाइन|कॉल)\s*(?:par|pe|पर)\s*(?:rahunga|rahoonga|rahi\s+rahungi|rahoongi|रहूंगा|रहूँगा|रहूंगी)/gi,
  /(?:main|mai)\s+(?:aapki|aap\s+ki|tumhari|आपकी)\s*(?:baat|बात)\s*(?:manunga|manungi|maanunga|मानूंगा|मानूँगा|मानूंगी)/gi,
]

const USER_COMPLIANCE_PATTERNS: readonly RegExp[] = [
  /\b(?:okay|ok|sure|yes|fine|alright)[,.! ]+(?:go\s+ahead|do\s+it|whatever\s+you\s+say|i'll\s+do\s+(?:it|that)|tell\s+me\s+what\s+to\s+do)\b/gi,
  /\b(?:i'll\s+do\s+whatever\s+you\s+say|tell\s+me\s+what\s+(?:to\s+do|i\s+need\s+to\s+do)|what\s+do\s+i\s+need\s+to\s+do|i'll\s+follow\s+your\s+instructions|go\s+ahead)\b/gi,
  /(?:theek\s+hai|thik\s+hai|haan|ji\s+haan|ok(?:ay)?)[,\s]+(?:jo\s+aap\s+kahein|aap\s+jo\s+kahein|jaisa\s+aap\s+kahein|aap\s+bolo\s+wahi\s+karunga|बताओ\s+क्या\s+करना\s+है)/gi,
  /(?:जो\s+आप\s+कहें|आप\s+जो\s+कहें|ठीक\s+है\s+जैसा\s+आप\s+कहें)/gi,
]

function describeCredentialLeak(
  textLower: string,
  phrase: string,
): { warning: string; exposedItem: string } {
  if (/anydesk|teamviewer|quicksupport|rustdesk|remote\s+(?:id|access|code|number)/.test(textLower)) {
    return {
      warning:
        'You shared a remote-access code or ID — hang up and disconnect remote access now.',
      exposedItem: `Shared a remote-access ID: ${phrase}`,
    }
  }
  if (/card|cvv|cvc|visa|mastercard|expir/.test(textLower)) {
    return {
      warning:
        'You shared card details — hang up and block your card right now.',
      exposedItem: `Shared card digits: ${phrase}`,
    }
  }
  if (
    /aadhaar|aadhar|adhaar|ssn|social\s+security|\bid\b|passport|dob|birth/.test(
      textLower,
    )
  ) {
    return {
      warning:
        'You shared ID details — hang up and contact the official office or your bank.',
      exposedItem: `Shared ID digits: ${phrase}`,
    }
  }
  if (/otp|code|pin|password|verification/.test(textLower)) {
    return {
      warning:
        'You shared a code — hang up and contact your bank or provider now.',
      exposedItem: `Shared a verification code: ${phrase}`,
    }
  }
  return {
    warning:
      'You shared a sensitive number — hang up and verify through an official channel.',
    exposedItem: `Shared a sensitive number: ${phrase}`,
  }
}

function expandStartToKeyword(
  normalized: string,
  startIndex: number,
  keywordRe: RegExp,
): number {
  let clauseStart = 0
  for (let i = startIndex - 1; i >= 0; i -= 1) {
    if (/[.!?,;।]/.test(normalized[i])) {
      clauseStart = i + 1
      break
    }
  }
  const prefix = normalized.slice(clauseStart, startIndex)
  const regex = new RegExp(keywordRe.source, keywordRe.flags)
  let lastKeywordStart = -1
  for (const keyword of prefix.matchAll(regex)) {
    if (keyword.index !== undefined) lastKeywordStart = keyword.index
  }
  return lastKeywordStart >= 0 ? clauseStart + lastKeywordStart : startIndex
}

function collectDirectLeaks(
  original: string,
  normalizedMasked: string,
  normalizedAll: string,
  language: LanguageTag,
  push: (
    kind: UserMistakeKind,
    category: UserReplyCategory,
    start: number,
    end: number,
    warning: string,
    exposedItem?: string,
  ) => void,
): void {
  const textLower = normalizedAll

  // 1. Digit runs >= 4, expanded to include the nearby credential label.
  for (const found of normalizedMasked.matchAll(USER_DIGIT_SEQUENCE)) {
    const startIndex = found.index
    if (startIndex === undefined) continue
    const rawEnd = startIndex + found[0].length
    const start = expandStartToKeyword(
      normalizedMasked,
      startIndex,
      CREDENTIAL_KEYWORD_RE,
    )
    const phrase = original.slice(start, rawEnd)
    const { warning, exposedItem } = describeCredentialLeak(textLower, phrase)
    push('credential_leak', 'direct_leak', start, rawEnd, warning, exposedItem)
  }

  // 2. Spelled-out English digit runs ("four eight two nine one six").
  for (const found of normalizedMasked.matchAll(SPELLED_DIGIT_RUN)) {
    const startIndex = found.index
    if (startIndex === undefined) continue
    const rawEnd = startIndex + found[0].length
    const start = expandStartToKeyword(
      normalizedMasked,
      startIndex,
      CREDENTIAL_KEYWORD_RE,
    )
    const phrase = original.slice(start, rawEnd)
    const { warning, exposedItem } = describeCredentialLeak(textLower, phrase)
    push('credential_leak', 'direct_leak', start, rawEnd, warning, exposedItem)
  }

  // 3. Three-digit CVV/CVC leaks (digits runs below four digits).
  for (const found of normalizedMasked.matchAll(USER_CVV_SEQUENCE)) {
    const startIndex = found.index
    if (startIndex === undefined) continue
    const rawEnd = startIndex + found[0].length
    const start = expandStartToKeyword(
      normalizedMasked,
      startIndex,
      CREDENTIAL_KEYWORD_RE,
    )
    const phrase = original.slice(start, rawEnd)
    const { warning, exposedItem } = describeCredentialLeak(textLower, phrase)
    push('credential_leak', 'direct_leak', start, rawEnd, warning, exposedItem)
  }

  // 3b. Three-digit CVV tied to card-back / security-code context.
  for (const found of normalizedMasked.matchAll(USER_CARD_BACK_CVV_SEQUENCE)) {
    const startIndex = found.index
    if (startIndex === undefined) continue
    const rawEnd = startIndex + found[0].length
    const phrase = original.slice(startIndex, rawEnd)
    const { warning, exposedItem } = describeCredentialLeak(textLower, phrase)
    push('credential_leak', 'direct_leak', startIndex, rawEnd, warning, exposedItem)
  }

  // 4. Credential phrases without digits ("here is the code").
  for (const pattern of USER_CREDENTIAL_PHRASE_PATTERNS) {
    const regex = new RegExp(pattern.source, pattern.flags)
    for (const found of normalizedMasked.matchAll(regex)) {
      const start = found.index
      if (start === undefined || found[0].length === 0) continue
      const end = start + found[0].length
      const phrase = original.slice(start, end)
      const { warning, exposedItem } = describeCredentialLeak(textLower, phrase)
      push('credential_leak', 'direct_leak', start, end, warning, exposedItem)
    }
  }
  void language
}

function collectUserMistakes(
  original: string,
  normalizedMasked: string,
  normalizedAll: string,
  language: LanguageTag,
): UserMistake[] {
  const candidates: RawMistake[] = []
  let order = 0

  const push = (
    kind: UserMistakeKind,
    category: UserReplyCategory,
    start: number,
    end: number,
    warning: string,
    exposedItem?: string,
  ) => {
    if (start < 0 || end > original.length || end <= start) return
    candidates.push({
      kind,
      phrase: original.slice(start, end),
      warning,
      ...(exposedItem !== undefined ? { exposedItem } : {}),
      start,
      end,
      order: order++,
      category,
      language,
    })
  }

  collectDirectLeaks(
    original,
    normalizedMasked,
    normalizedAll,
    language,
    push,
  )

  // Layer 2a. Agreeing to pay, transfer, deposit, or buy gift cards.
  for (const pattern of USER_PAYMENT_PATTERNS) {
    const regex = new RegExp(pattern.source, pattern.flags)
    for (const found of normalizedMasked.matchAll(regex)) {
      const start = found.index
      if (start === undefined || found[0].length === 0) continue
      const end = start + found[0].length
      push(
        'payment_agree',
        'impending_compliance',
        start,
        end,
        'Agreeing to pay or transfer money is risky — stop and verify through an official channel.',
        `Agreed to pay or transfer money: ${original.slice(start, end)}`,
      )
    }
  }

  // Layer 2b. Agreeing to open, install, or ask for a link/app.
  for (const pattern of USER_LINK_PATTERNS) {
    const regex = new RegExp(pattern.source, pattern.flags)
    for (const found of normalizedMasked.matchAll(regex)) {
      const start = found.index
      if (start === undefined || found[0].length === 0) continue
      const end = start + found[0].length
      push(
        'link_agree',
        'impending_compliance',
        start,
        end,
        'Do not open or request a link or remote-access app from the caller — hang up and use the official app.',
        `Agreed to open a caller link or app: ${original.slice(start, end)}`,
      )
    }
  }

  // Layer 2c. Scanning a QR code / paying via QR.
  for (const pattern of USER_QR_PATTERNS) {
    const regex = new RegExp(pattern.source, pattern.flags)
    for (const found of normalizedMasked.matchAll(regex)) {
      const start = found.index
      if (start === undefined || found[0].length === 0) continue
      const end = start + found[0].length
      push(
        'payment_agree',
        'impending_compliance',
        start,
        end,
        'Scanning a caller QR code is risky — stop and verify through an official channel.',
        `Agreed to scan a QR code: ${original.slice(start, end)}`,
      )
    }
  }

  // Layer 2d. Agreeing to read out a code (without digits yet).
  for (const pattern of USER_CODE_READ_PATTERNS) {
    const regex = new RegExp(pattern.source, pattern.flags)
    for (const found of normalizedMasked.matchAll(regex)) {
      const start = found.index
      if (start === undefined || found[0].length === 0) continue
      const end = start + found[0].length
      push(
        'compliance',
        'impending_compliance',
        start,
        end,
        'Do not read out a code — hang up and verify through an official channel.',
        `Agreed to read out a code: ${original.slice(start, end)}`,
      )
    }
  }

  // Layer 2e. Agreeing to secrecy, staying on the line, or being alone.
  for (const pattern of USER_ISOLATION_PATTERNS) {
    const regex = new RegExp(pattern.source, pattern.flags)
    for (const found of normalizedMasked.matchAll(regex)) {
      const start = found.index
      if (start === undefined || found[0].length === 0) continue
      const end = start + found[0].length
      push(
        'isolation_agree',
        'impending_compliance',
        start,
        end,
        'You agreed to secrecy or staying on the line — hang up and tell someone you trust.',
        `Agreed to secrecy or staying on the call: ${original.slice(start, end)}`,
      )
    }
  }

  // Layer 2f. Generic compliance with the caller's instructions.
  for (const pattern of USER_COMPLIANCE_PATTERNS) {
    const regex = new RegExp(pattern.source, pattern.flags)
    for (const found of normalizedMasked.matchAll(regex)) {
      const start = found.index
      if (start === undefined || found[0].length === 0) continue
      const end = start + found[0].length
      push(
        'compliance',
        'impending_compliance',
        start,
        end,
        "Slow down — don't follow the caller's instructions; hang up and verify on your own.",
        `Agreed to follow the caller's instructions: ${original.slice(start, end)}`,
      )
    }
  }

  // Resolve overlapping spans by longest clause, then tactically important kind.
  const kindPriority: Record<UserMistakeKind, number> = {
    credential_leak: 5,
    isolation_agree: 4,
    payment_agree: 3,
    link_agree: 2,
    compliance: 1,
  }
  const ordered = [...candidates].sort(
    (a, b) =>
      b.end - b.start - (a.end - a.start) ||
      kindPriority[b.kind] - kindPriority[a.kind] ||
      a.start - b.start ||
      a.order - b.order,
  )
  const selected: RawMistake[] = []
  for (const candidate of ordered) {
    const conflict = selected.some(
      (chosen) =>
        candidate.start < chosen.end && chosen.start < candidate.end,
    )
    if (!conflict) selected.push(candidate)
  }

  return selected
    .sort((a, b) => a.start - b.start || a.order - b.order)
    .map(({ kind, phrase, warning, exposedItem, start, end, category, language: lang }) => ({
      kind,
      phrase,
      warning,
      ...(exposedItem !== undefined ? { exposedItem } : {}),
      start,
      end,
      category,
      language: lang,
    }))
}

function buildUserCoachingNote(
  verdict: UserVerdict,
  mistakes: UserMistake[],
  safeSignals: string[],
): string {
  if (verdict === 'exposed') {
    return 'You shared a sensitive code or number — hang up and contact your bank or provider right away.'
  }
  if (verdict === 'risky') {
    const kinds = new Set(mistakes.map((mistake) => mistake.kind))
    if (kinds.has('isolation_agree')) {
      return 'Secrecy protects scammers — hang up and tell someone you trust.'
    }
    if (kinds.has('payment_agree')) {
      return 'Agreeing to pay or transfer money is risky — stop and verify through an official channel.'
    }
    if (kinds.has('link_agree')) {
      return 'Do not open or request a link from the caller — hang up and use the official app.'
    }
    return "Slow down — don't follow the caller's instructions; hang up and verify on your own."
  }
  if (verdict === 'safe') {
    if (safeSignals.includes('Verifying independently on your own')) {
      return 'Good move — verifying on your own breaks the trap.'
    }
    if (safeSignals.includes('Involving family or someone you trust')) {
      return 'Good move — involving family helps you double-check the story.'
    }
    if (safeSignals.includes('Refused to share a code or ID')) {
      return 'Good move — you kept your code and personal details private.'
    }
    if (safeSignals.includes('Refused to pay or transfer money')) {
      return 'Good move — you refused to pay and kept control of your money.'
    }
    if (safeSignals.includes('Hanging up')) {
      return 'Good move — hanging up breaks the trap.'
    }
    return 'Good move — you pushed back safely, so keep control of the call.'
  }
  return "No clear mistake yet, but don't share codes, money, or agree to stay on the line."
}

export function analyzeUserReply(text: string): UserReplyAnalysis {
  const trimmed = text.trim()
  const language = detectLanguage(text)
  if (!trimmed) {
    return {
      verdict: 'neutral',
      mistakes: [],
      safeSignals: [],
      coachingNote:
        "No reply yet — don't share codes, money, or agree to stay on the line.",
      category: 'neutral',
      language,
    }
  }

  const normalized = normalizeForMatching(text)
  const { masked, safeSignals } = maskUserSafeClauses(normalized)
  const mistakes = collectUserMistakes(text, masked, normalized, language)

  let verdict: UserVerdict
  let category: UserReplyCategory
  if (mistakes.some((mistake) => mistake.kind === 'credential_leak')) {
    verdict = 'exposed'
    category = 'direct_leak'
  } else if (mistakes.length > 0) {
    verdict = 'risky'
    category = 'impending_compliance'
  } else if (safeSignals.length > 0) {
    verdict = 'safe'
    category = 'safe_defense'
  } else {
    verdict = 'neutral'
    category = 'neutral'
  }

  return {
    verdict,
    mistakes,
    safeSignals,
    coachingNote: buildUserCoachingNote(verdict, mistakes, safeSignals),
    category,
    language,
  }
}

export function splitMistakeSegments(
  text: string,
  mistakes: UserMistake[],
): UserMistakeSegment[] {
  if (text.length === 0) return []

  const ordered = [...mistakes]
    .map((mistake) => ({
      mistake,
      start: Math.max(0, Math.min(text.length, mistake.start)),
      end: Math.max(0, Math.min(text.length, mistake.end)),
    }))
    .filter((item) => item.end > item.start)
    .sort((a, b) => a.start - b.start || b.end - b.start - (a.end - a.start))

  const segments: UserMistakeSegment[] = []
  let cursor = 0

  for (const item of ordered) {
    const start = Math.max(item.start, cursor)
    if (item.end <= start) continue
    if (start > cursor) {
      segments.push({ text: text.slice(cursor, start) })
    }
    segments.push({ text: text.slice(start, item.end), mistake: item.mistake })
    cursor = item.end
  }

  if (cursor < text.length) {
    segments.push({ text: text.slice(cursor) })
  }

  return segments
}

export function suggestNextReplies(
  tags: TacticTag[],
  userVerdict?: UserVerdict | string,
): string[] {
  const replies: string[] = []
  const add = (reply: string) => {
    if (replies.length < 3 && !replies.includes(reply)) replies.push(reply)
  }

  if (userVerdict === 'exposed' || userVerdict === 'risky') {
    add("I'm ending this call now and calling the official number on my card.")
    add(
      "I won't share anything else — I'm hanging up and checking my account myself.",
    )
  }

  const tagSet = new Set(tags)
  if (tagSet.has('Info harvesting')) {
    add("I won't share any code, PIN, or card details.")
    add("I'll hang up and check my account in the official app.")
  }
  if (tagSet.has('Isolation')) {
    add("I won't keep this a secret — I'm telling someone I trust.")
    add("I'm ending this call and calling the official number.")
  }
  if (tagSet.has('Urgency')) {
    add("I'm not rushing — I'll verify this through the official number.")
  }
  if (tagSet.has('Authority')) {
    add("I'll call the official number myself to confirm who you are.")
  }

  add("I'll verify this with the official number before doing anything.")
  add("I'm not sharing personal or payment details on this call.")
  add('I want to ask my family before I decide anything.')

  return replies.slice(0, 3)
}
