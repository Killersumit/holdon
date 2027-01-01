export type SelfCheckLanguage = 'Hinglish' | 'English'

export interface SelfCheckChoice {
  id: string
  text: string
}

export interface SelfCheckItem {
  id: string
  callerLabel: string
  languageTag: SelfCheckLanguage
  transcript: string
  isScam: boolean
  choices: readonly SelfCheckChoice[]
  safeChoiceIds: readonly string[]
  explanation: string
  tacticNote: string
}

export const SELF_CHECK_STORAGE_KEY = 'holdon-selfcheck-v1'

export interface SelfCheckStats {
  bestScore: number
  attempts: number
  lastCompletedAt: string
}

export const SELF_CHECK_ITEMS: readonly SelfCheckItem[] = [
  {
    id: 'selfcheck-01',
    callerLabel: 'Scholarship Helpdesk',
    languageTag: 'Hinglish',
    transcript:
      'Namaste ji, main university accounts desk se bol raha hoon. Aapka ₹4,500 ka stipend refund approve ho gaya hai, bas shaam 5 baje se pehle UPI app khol ke collect request accept kijiye aur apna PIN daal dijiye taaki paisa seedha credit ho jaaye.',
    isScam: true,
    choices: [
      {
        id: 'hang-up',
        text: 'Hang up and check the official student portal',
      },
      {
        id: 'call-back',
        text: 'Pause and ask to call the accounts office back',
      },
      {
        id: 'enter-pin',
        text: 'Open my UPI app and enter the PIN to receive it',
      },
    ],
    safeChoiceIds: ['hang-up', 'call-back'],
    explanation:
      'You never need to approve a collect request or enter a UPI PIN to receive money or a refund. Entering your PIN sends money out of your account.',
    tacticNote:
      'Calm stipend refund story paired with a 5 PM deadline and a fake receive-money PIN trick.',
  },
  {
    id: 'selfcheck-02',
    callerLabel: 'Card Security Alert',
    languageTag: 'English',
    transcript:
      'Hello, this is a courtesy alert about an unusual purchase attempt that our system already declined on your debit card. If you want to review it, please open your official banking app or call the number printed on the back of your card. We will never ask for your OTP, PIN, or password over the phone.',
    isScam: false,
    choices: [
      {
        id: 'card-back',
        text: 'Hang up and call the number on the back of my card',
      },
      {
        id: 'official-app',
        text: 'Open the official banking app to review the alert',
      },
      {
        id: 'read-card',
        text: 'Stay on the call and read my card details to check faster',
      },
    ],
    safeChoiceIds: ['card-back', 'official-app'],
    explanation:
      'This message is legitimate: it points you to the official app or the card-back number and asks for no codes. Verifying through an official channel still keeps you safe.',
    tacticNote:
      'Benign lookalike — mentions OTP, PIN, and a declined card, yet never pressures you or collects information.',
  },
  {
    id: 'selfcheck-03',
    callerLabel: 'Customs Clearance Desk',
    languageTag: 'English',
    transcript:
      'Good afternoon, I am calling quietly from the international parcel desk regarding a package linked to your passport ID. Please stay on the line and do not discuss this with roommates or family while we complete verification—just confirm the six-digit reference code that just arrived in your text messages.',
    isScam: true,
    choices: [
      {
        id: 'hang-up-tell',
        text: 'Hang up without reading the code and tell someone I trust',
      },
      {
        id: 'verify-courier',
        text: 'Refuse to keep it secret and check the courier officially',
      },
      {
        id: 'read-code',
        text: 'Stay on the line privately and read the six-digit code',
      },
    ],
    safeChoiceIds: ['hang-up-tell', 'verify-courier'],
    explanation:
      'Real customs or courier staff will not ask you to hide a call from roommates or family, or to read out a texted code. That code usually approves a login or transfer.',
    tacticNote:
      'Polite tone masking authority pressure, secrecy isolation, and texted-code harvesting.',
  },
  {
    id: 'selfcheck-04',
    callerLabel: 'Hostel Warden Office',
    languageTag: 'Hinglish',
    transcript:
      'Hello beta, hostel warden office se yaad dila rahe hain ki is semester ki mess dues Friday tak khuli hain. Payment sirf official college portal par ya accounts counter pe jaakar karein—hum phone pe koi link, code, ya UPI PIN nahi maangte.',
    isScam: false,
    choices: [
      {
        id: 'college-portal',
        text: 'Check the official college portal or accounts counter directly',
      },
      {
        id: 'notice-board',
        text: 'Pause and confirm the Friday date at the hostel office',
      },
      {
        id: 'pay-phone',
        text: 'Ask the caller to take my card payment on the phone now',
      },
    ],
    safeChoiceIds: ['college-portal', 'notice-board'],
    explanation:
      'This is a normal deadline reminder: it sends you to the official portal or accounts counter and refuses phone payments, links, or codes.',
    tacticNote:
      'Benign lookalike — mentions a Friday deadline and UPI PIN only to remind you never to share it by phone.',
  },
]

export function loadSelfCheckStats(): SelfCheckStats | null {
  if (typeof window === 'undefined') return null

  try {
    const raw = window.localStorage.getItem(SELF_CHECK_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<SelfCheckStats>
    if (
      typeof parsed.bestScore !== 'number' ||
      !Number.isFinite(parsed.bestScore) ||
      typeof parsed.attempts !== 'number' ||
      !Number.isFinite(parsed.attempts) ||
      typeof parsed.lastCompletedAt !== 'string'
    ) {
      return null
    }
    return {
      bestScore: Math.max(0, Math.min(SELF_CHECK_ITEMS.length, Math.round(parsed.bestScore))),
      attempts: Math.max(0, Math.round(parsed.attempts)),
      lastCompletedAt: parsed.lastCompletedAt,
    }
  } catch {
    return null
  }
}

export function saveSelfCheckStats(score: number): SelfCheckStats {
  const safeScore = Math.max(0, Math.min(SELF_CHECK_ITEMS.length, Math.round(score)))
  const existing = loadSelfCheckStats()
  const next: SelfCheckStats = {
    bestScore: existing ? Math.max(existing.bestScore, safeScore) : safeScore,
    attempts: (existing?.attempts ?? 0) + 1,
    lastCompletedAt: new Date().toISOString(),
  }

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SELF_CHECK_STORAGE_KEY, JSON.stringify(next))
    } catch {
      // Storage may be unavailable in private browsing or restricted sandboxes.
    }
  }

  return next
}
