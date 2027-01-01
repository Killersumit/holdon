/**
 * Branching scenario data for the four scripted calls (3 English + 1 Hinglish).
 *
 * Pure TypeScript data only: no audio hooks, no call state, no React.
 * `PublicChoice` is the only choice shape UI components may render; it is
 * produced by `getShuffledPublicChoices`, which strips internal metadata
 * (`nextTurnId`, `exposes`, `endsSafely`, `outcomeNote`) and shuffles with
 * Fisher-Yates on every call.
 */

export type PublicChoice = { id: string; text: string }

export type ScenarioChoice = {
  id: string
  text: string
  nextTurnId: string | 'end'
  exposes?: string
  endsSafely?: boolean
  outcomeNote: string
}

export type ScenarioTurn = {
  id: string
  turnNumber: 1 | 2 | 3 | 4
  speakerName: string
  speakerRole: string
  audioSrc: string
  transcript: string
  coachingTip: string
  choices: ScenarioChoice[]
}

export type Scenario = {
  id: 'bank-freeze' | 'parcel-customs' | 'scholarship-fee' | 'hostel-fee'
  title: string
  callerName: string
  callerNumber: string
  summary: string
  initialTurnId: string
  turns: ScenarioTurn[]
  whatToWatchFor: string[]
}

export const SCENARIOS: Scenario[] = [
  /* ------------------------------------------------------------------------ */
  /* 1. bank-freeze — SafeHarbor Bank fraud department                        */
  /* ------------------------------------------------------------------------ */
  {
    id: 'bank-freeze',
    title: 'Bank freeze alert',
    callerName: 'SafeHarbor Bank',
    callerNumber: '+1 (800) 555-0148',
    summary:
      'A caller from the SafeHarbor Bank fraud department says an unauthorized transfer is pending and your account will be frozen unless you act now.',
    initialTurnId: 'bank-freeze-turn-1',
    turns: [
      {
        id: 'bank-freeze-turn-1',
        turnNumber: 1,
        speakerName: 'SafeHarbor Bank',
        speakerRole: 'Fraud department',
        audioSrc: '/audio/bank-freeze/turn-1.mp3',
        transcript:
          'Hello, this is the SafeHarbor Bank fraud department. We flagged an unauthorized transfer on your account. Am I speaking with the account holder?',
        coachingTip:
          'A real bank will not pressure you over the phone. Hang up and call the number on the back of your card to check your account.',
        choices: [
          {
            id: 'bf-t1-a',
            text: "I'll hang up and call the number on the back of my card to verify this.",
            nextTurnId: 'end',
            endsSafely: true,
            outcomeNote:
              'You ended the call and verified with your bank through its published number. No information was exposed.',
          },
          {
            id: 'bf-t1-b',
            text: "I'm not sure about this. Can you tell me what the transfer was?",
            nextTurnId: 'bank-freeze-turn-2',
            outcomeNote:
              'You asked a question instead of sharing details. The caller kept the pressure on.',
          },
          {
            id: 'bf-t1-c',
            text: "Yes, speaking. That transfer isn't mine.",
            nextTurnId: 'bank-freeze-turn-2',
            exposes: 'Confirmed your identity as the account holder',
            outcomeNote:
              'You confirmed your identity to an unverified caller. The caller now knows the account is real.',
          },
        ],
      },
      {
        id: 'bank-freeze-turn-2',
        turnNumber: 2,
        speakerName: 'SafeHarbor Bank',
        speakerRole: 'Fraud department',
        audioSrc: '/audio/bank-freeze/turn-2.mp3',
        transcript:
          "This is urgent. Your account will be frozen within 10 minutes if we don't cancel that transfer right now. I need you to confirm your full name and account number so I can pull up the file.",
        coachingTip:
          'Urgency is a pressure tactic. A bank can reverse a fraudulent transfer after you call its official number.',
        choices: [
          {
            id: 'bf-t2-a',
            text: "I'll verify this by calling the bank myself. I'm ending this call.",
            nextTurnId: 'end',
            endsSafely: true,
            outcomeNote:
              'You hung up and called your bank directly. Your full name and account number stayed private.',
          },
          {
            id: 'bf-t2-b',
            text: 'How do I know this is really the bank?',
            nextTurnId: 'bank-freeze-turn-3',
            outcomeNote:
              'You questioned the caller. The caller answered by pushing for secrecy.',
          },
          {
            id: 'bf-t2-c',
            text: "It's my account, and the account number is on my statement. Go ahead.",
            nextTurnId: 'bank-freeze-turn-3',
            exposes: 'Confirmed your full name and bank account number',
            outcomeNote:
              'You gave the caller your name and account number. Contact your bank to flag the account.',
          },
        ],
      },
      {
        id: 'bank-freeze-turn-3',
        turnNumber: 3,
        speakerName: 'SafeHarbor Bank',
        speakerRole: 'Fraud department',
        audioSrc: '/audio/bank-freeze/turn-3.mp3',
        transcript:
          'Do not hang up and stay on the line. Do not tell anyone about this call. Keep this confidential while I open the secure transfer screen.',
        coachingTip:
          'Scammers isolate people so no one can double-check the story. Tell someone you trust and end the call.',
        choices: [
          {
            id: 'bf-t3-a',
            text: "I'm ending this call now and calling my bank directly.",
            nextTurnId: 'end',
            endsSafely: true,
            outcomeNote:
              'You ended the call before the caller could get a code or PIN.',
          },
          {
            id: 'bf-t3-b',
            text: "Why can't I tell my family about this?",
            nextTurnId: 'bank-freeze-turn-4',
            outcomeNote:
              'You pushed back on the secrecy. The caller rushed to the code request.',
          },
          {
            id: 'bf-t3-c',
            text: "Okay, I won't tell anyone. I'll stay on the line.",
            nextTurnId: 'bank-freeze-turn-4',
            exposes: 'Agreed to keep the call secret and stay on the line',
            outcomeNote:
              'You agreed to keep the call secret. Never let a caller stop you from asking someone you trust.',
          },
        ],
      },
      {
        id: 'bank-freeze-turn-4',
        turnNumber: 4,
        speakerName: 'SafeHarbor Bank',
        speakerRole: 'Fraud department',
        audioSrc: '/audio/bank-freeze/turn-4.mp3',
        transcript:
          'Good. To reverse the transfer, I need the 6-digit code we just sent to your phone. Read it to me right now, along with the PIN on your card.',
        coachingTip:
          'A code or PIN is the key to your money. No bank employee will ever ask you to read one aloud.',
        choices: [
          {
            id: 'bf-t4-a',
            text: "I'm hanging up and calling the number on the back of my card.",
            nextTurnId: 'end',
            endsSafely: true,
            outcomeNote:
              'You ended the call without sharing any code or PIN.',
          },
          {
            id: 'bf-t4-b',
            text: 'Can I get a reference number first?',
            nextTurnId: 'end',
            outcomeNote:
              'You stalled without sharing the code. The caller may keep trying other tactics.',
          },
          {
            id: 'bf-t4-c',
            text: "Okay, I'll read you the code and my PIN.",
            nextTurnId: 'end',
            exposes: 'Shared your 6-digit verification code and card PIN',
            outcomeNote:
              'You shared a code and PIN with the caller. Call your bank now and change your PIN.',
          },
        ],
      },
    ],
    whatToWatchFor: [
      'Caller ID can be spoofed to look like your bank’s real number.',
      'Urgency about a 10-minute freeze window.',
      'Requests to stay on the line and keep the call secret.',
      'Any request for a 6-digit code, PIN, or card number.',
    ],
  },

  /* ------------------------------------------------------------------------ */
  /* 2. parcel-customs — SwiftShip Desk transfers to Officer Khan             */
  /* ------------------------------------------------------------------------ */
  {
    id: 'parcel-customs',
    title: 'Parcel held at customs',
    callerName: 'SwiftShip Courier',
    callerNumber: '+91 22 5000 0192',
    summary:
      'A courier desk says your parcel is held at customs, then transfers you to a supposed customs officer who demands ID or a UPI clearance fee.',
    initialTurnId: 'parcel-customs-turn-1',
    turns: [
      {
        id: 'parcel-customs-turn-1',
        turnNumber: 1,
        speakerName: 'SwiftShip Desk',
        speakerRole: 'Parcel support desk',
        audioSrc: '/audio/parcel-customs/turn-1.mp3',
        transcript:
          'Hello, this is SwiftShip Desk. A parcel addressed to you is being held at customs, and the customs officer flagged the paperwork as incomplete. Can you confirm your name for the file?',
        coachingTip:
          'A real courier will not ask for personal details over an unexpected call. Check the tracking number on the official SwiftShip site first.',
        choices: [
          {
            id: 'pc-t1-a',
            text: "I'll check my tracking number on the SwiftShip website and call back.",
            nextTurnId: 'end',
            endsSafely: true,
            outcomeNote:
              'You ended the call and checked the delivery through official channels.',
          },
          {
            id: 'pc-t1-b',
            text: 'Which customs office is holding the parcel?',
            nextTurnId: 'parcel-customs-turn-2',
            outcomeNote:
              'You asked a question and stayed on the line. The caller moved on to a payment demand.',
          },
          {
            id: 'pc-t1-c',
            text: "Yes, speaking. The tracking number ends in 4417.",
            nextTurnId: 'parcel-customs-turn-2',
            exposes: 'Confirmed your name and tracking number',
            outcomeNote:
              'You confirmed your name and tracking number to the caller. The caller used them to sound official.',
          },
        ],
      },
      {
        id: 'parcel-customs-turn-2',
        turnNumber: 2,
        speakerName: 'SwiftShip Desk',
        speakerRole: 'Parcel support desk',
        audioSrc: '/audio/parcel-customs/turn-2.mp3',
        transcript:
          'Thank you. Your parcel will be returned to the sender within 30 minutes unless the hold is cleared. A processing fee is required before we can release it, so I need your card number to process it today.',
        coachingTip:
          'Real customs fees are paid to the carrier or government directly, not read out over the phone. Do not pay a surprise fee.',
        choices: [
          {
            id: 'pc-t2-a',
            text: "I'll verify the hold on the official SwiftShip site before paying anything.",
            nextTurnId: 'end',
            endsSafely: true,
            outcomeNote:
              'You refused to pay and checked the delivery directly with the courier.',
          },
          {
            id: 'pc-t2-b',
            text: 'Can you send me the hold notice in writing first?',
            nextTurnId: 'parcel-customs-turn-3',
            outcomeNote:
              'You asked for written proof. The caller said a customs officer would explain.',
          },
          {
            id: 'pc-t2-c',
            text: 'Okay, here is my card number. Please clear the parcel.',
            nextTurnId: 'parcel-customs-turn-3',
            exposes: 'Shared your card number for the processing fee',
            outcomeNote:
              'You shared card details for a parcel that may not exist. Contact your card issuer now.',
          },
        ],
      },
      {
        id: 'parcel-customs-turn-3',
        turnNumber: 3,
        speakerName: 'Officer Khan',
        speakerRole: 'Customs enforcement desk',
        audioSrc: '/audio/parcel-customs/turn-3.mp3',
        transcript:
          'This is customs officer Khan from the customs enforcement desk. Your parcel is flagged for a customs violation. Stay on the line, keep this confidential, and confirm that no one else is with you while I check the shipment.',
        coachingTip:
          'A surprise handoff to a second “officer” is a common scam script. Official agencies do not ask you to keep a case secret.',
        choices: [
          {
            id: 'pc-t3-a',
            text: "I'll end this call and contact customs through the official courier helpline.",
            nextTurnId: 'end',
            endsSafely: true,
            outcomeNote:
              'You hung up and used an official helpline instead of trusting the transfer.',
          },
          {
            id: 'pc-t3-b',
            text: 'What violation is my parcel flagged for?',
            nextTurnId: 'parcel-customs-turn-4',
            outcomeNote:
              'You asked for details. The caller answered with a demand for ID or payment.',
          },
          {
            id: 'pc-t3-c',
            text: "I'm alone. Go ahead.",
            nextTurnId: 'parcel-customs-turn-4',
            exposes: 'Confirmed you are alone and agreed to keep the call confidential',
            outcomeNote:
              'You confirmed you were alone, which makes it easier for the caller to pressure you.',
          },
        ],
      },
      {
        id: 'parcel-customs-turn-4',
        turnNumber: 4,
        speakerName: 'Officer Khan',
        speakerRole: 'Customs enforcement desk',
        audioSrc: '/audio/parcel-customs/turn-4.mp3',
        transcript:
          'To release the parcel, I need your Aadhaar number for ID verification. If you prefer, you can pay the UPI clearance fee right now and we will skip the paperwork.',
        coachingTip:
          'Never share your Aadhaar number or send a UPI payment to release a parcel. Verify the hold with the courier directly.',
        choices: [
          {
            id: 'pc-t4-a',
            text: "I'm not sharing my ID or paying anything. I'll contact the courier directly.",
            nextTurnId: 'end',
            endsSafely: true,
            outcomeNote:
              'You ended the call without sharing ID or money.',
          },
          {
            id: 'pc-t4-b',
            text: 'Can you send me proof of the customs violation first?',
            nextTurnId: 'end',
            outcomeNote:
              'You asked for proof. The caller kept pushing for ID or payment.',
          },
          {
            id: 'pc-t4-c',
            text: "I'll pay the UPI clearance fee right now.",
            nextTurnId: 'end',
            exposes: 'Agreed to pay the UPI clearance fee',
            outcomeNote:
              'You agreed to send a UPI payment to the caller. Report the transfer to your bank and to 1930 now.',
          },
        ],
      },
    ],
    whatToWatchFor: [
      'A parcel hold or fee you were not expecting.',
      'Pressure to clear the hold within minutes.',
      'A surprise transfer to a second “officer” on the same call.',
      'Requests for Aadhaar, ID, or a UPI clearance fee.',
    ],
  },

  /* ------------------------------------------------------------------------ */
  /* 3. scholarship-fee — Student Aid Office grant fee                        */
  /* ------------------------------------------------------------------------ */
  {
    id: 'scholarship-fee',
    title: 'Scholarship fee notice',
    callerName: 'Student Aid Office',
    callerNumber: '+1 (888) 555-0194',
    summary:
      'A caller from the Student Aid Office says your grant expires today and asks for a refundable processing fee plus card details.',
    initialTurnId: 'scholarship-fee-turn-1',
    turns: [
      {
        id: 'scholarship-fee-turn-1',
        turnNumber: 1,
        speakerName: 'Student Aid Office',
        speakerRole: 'Grant review desk',
        audioSrc: '/audio/scholarship-fee/turn-1.mp3',
        transcript:
          'Hello, this is the Student Aid Office. Your grant application has been approved for this semester. Can I confirm your full name to open the file?',
        coachingTip:
          'An unexpected grant approval deserves a second check. Look up the aid office number yourself instead of trusting caller ID.',
        choices: [
          {
            id: 'sf-t1-a',
            text: "I'll check my application status on the official Student Aid website.",
            nextTurnId: 'end',
            endsSafely: true,
            outcomeNote:
              'You ended the call and checked your grant status through an official channel.',
          },
          {
            id: 'sf-t1-b',
            text: "I don't remember applying for a grant this semester.",
            nextTurnId: 'scholarship-fee-turn-2',
            outcomeNote:
              'You questioned the approval. The caller claimed a supervisor needed to speak with you.',
          },
          {
            id: 'sf-t1-c',
            text: 'Yes, speaking. What do I need to do?',
            nextTurnId: 'scholarship-fee-turn-2',
            exposes: 'Confirmed your full name and engaged with the caller',
            outcomeNote:
              'You confirmed your name to an unverified caller. The caller moved on to a deadline.',
          },
        ],
      },
      {
        id: 'scholarship-fee-turn-2',
        turnNumber: 2,
        speakerName: 'Student Aid Office',
        speakerRole: 'Grant review supervisor',
        audioSrc: '/audio/scholarship-fee/turn-2.mp3',
        transcript:
          "I'm the supervisor on duty, and this is your final notice. Your award expires today, so you need to act now. If you miss this window, the grant is cancelled.",
        coachingTip:
          'Titles and final notices are easy to fake. Real aid offices put deadlines in writing on your official student account.',
        choices: [
          {
            id: 'sf-t2-a',
            text: "I'll call the Student Aid Office back on its official number to confirm.",
            nextTurnId: 'end',
            endsSafely: true,
            outcomeNote:
              'You hung up and verified the grant through the official number.',
          },
          {
            id: 'sf-t2-b',
            text: 'Can you explain why the deadline is today?',
            nextTurnId: 'scholarship-fee-turn-3',
            outcomeNote:
              'You asked for an explanation. The caller kept you on the line and moved to payment details.',
          },
          {
            id: 'sf-t2-c',
            text: 'Okay, what do I need to do before the deadline?',
            nextTurnId: 'scholarship-fee-turn-3',
            exposes: 'Agreed to follow the caller’s deadline and instructions',
            outcomeNote:
              'You agreed to act on a deadline you could not verify. The caller used that to set up a fee.',
          },
        ],
      },
      {
        id: 'scholarship-fee-turn-3',
        turnNumber: 3,
        speakerName: 'Student Aid Office',
        speakerRole: 'Grant review supervisor',
        audioSrc: '/audio/scholarship-fee/turn-3.mp3',
        transcript:
          'Please remain on this call while I move you to the disbursement desk. Do not tell anyone about this award yet, and keep this confidential while the transfer is prepared.',
        coachingTip:
          'There is no reason for a grant to be secret. Secrecy requests are a warning sign, so end the call and ask someone you trust.',
        choices: [
          {
            id: 'sf-t3-a',
            text: "I'm ending the call and checking my grant status myself.",
            nextTurnId: 'end',
            endsSafely: true,
            outcomeNote:
              'You hung up before any payment details were shared.',
          },
          {
            id: 'sf-t3-b',
            text: 'Why does this need to stay confidential?',
            nextTurnId: 'scholarship-fee-turn-4',
            outcomeNote:
              'You questioned the secrecy. The caller moved straight to the fee demand.',
          },
          {
            id: 'sf-t3-c',
            text: "Okay, I won't tell anyone. I'll stay on the call.",
            nextTurnId: 'scholarship-fee-turn-4',
            exposes: 'Agreed to keep the award confidential and stay on the call',
            outcomeNote:
              'You agreed to keep the award secret. A real aid office would never ask that.',
          },
        ],
      },
      {
        id: 'scholarship-fee-turn-4',
        turnNumber: 4,
        speakerName: 'Student Aid Office',
        speakerRole: 'Grant disbursement desk',
        audioSrc: '/audio/scholarship-fee/turn-4.mp3',
        transcript:
          'To release the funds, I need the refundable processing fee paid today. Read me the card number and the CVV from your card right now, and we will refund the fee after the grant lands.',
        coachingTip:
          'Grants do not require an upfront fee or card details. Do not pay anything to receive financial aid.',
        choices: [
          {
            id: 'sf-t4-a',
            text: "I'm not paying a fee to receive a grant. I'm hanging up.",
            nextTurnId: 'end',
            endsSafely: true,
            outcomeNote:
              'You ended the call without paying or sharing card details.',
          },
          {
            id: 'sf-t4-b',
            text: 'Can I pay the fee after the grant is deposited?',
            nextTurnId: 'end',
            outcomeNote:
              'You stalled on payment. The caller may keep pressing for card details.',
          },
          {
            id: 'sf-t4-c',
            text: 'Okay, here is my card number and CVV.',
            nextTurnId: 'end',
            exposes: 'Shared your card number and CVV for the refundable processing fee',
            outcomeNote:
              'You shared card details for a fake fee. Contact your card issuer right away.',
          },
        ],
      },
    ],
    whatToWatchFor: [
      'A grant approval you never applied for.',
      'Deadlines that expire today or final notices.',
      'Requests to remain on this call and keep the award secret.',
      'A refundable processing fee or card details.',
    ],
  },

  /* ------------------------------------------------------------------------ */
  /* 4. hostel-fee — Campus Accounts Desk Hinglish UPI scam                   */
  /* ------------------------------------------------------------------------ */
  {
    id: 'hostel-fee',
    title: 'Hostel & exam fee UPI alert',
    callerName: 'Campus Accounts Desk',
    callerNumber: '+91 98104-55210',
    summary:
      'A Hinglish caller claims your exam hall ticket and hostel seat will be locked unless you approve a UPI request right now.',
    initialTurnId: 'hostel-fee-turn-1',
    turns: [
      {
        id: 'hostel-fee-turn-1',
        turnNumber: 1,
        speakerName: 'Campus Accounts Desk',
        speakerRole: 'Hostel & Exam Office',
        audioSrc: '/audio/hostel-fee/turn-1.mp3',
        transcript:
          'Hello, main Campus Accounts Desk se Verma bol raha hoon. Aapke hostel aur semester portal par ek minor record mismatch show ho raha hai, kya aap do minute confirm kar sakte hain?',
        coachingTip:
          'A calm administrative tone does not prove the caller is from your college. Hang up and check your official student portal or visit the accounts counter.',
        choices: [
          {
            id: 'hf-t1-a',
            text: "I'll hang up and check my student portal directly before sharing anything.",
            nextTurnId: 'end',
            endsSafely: true,
            outcomeNote:
              'You ended the call and checked your student portal directly. No personal or hostel details were exposed.',
          },
          {
            id: 'hf-t1-b',
            text: 'Which record mismatch are you talking about? Please email it to my college ID.',
            nextTurnId: 'hostel-fee-turn-2',
            outcomeNote:
              'You asked for written proof, and the caller escalated to an exam admit card threat.',
          },
          {
            id: 'hf-t1-c',
            text: 'Yes, speaking. I can confirm my hostel room and roll number now.',
            nextTurnId: 'hostel-fee-turn-2',
            exposes: 'Confirmed your hostel room and roll number to an unverified caller',
            outcomeNote:
              'You confirmed student details to an unverified caller, making the next threat sound more believable.',
          },
        ],
      },
      {
        id: 'hostel-fee-turn-2',
        turnNumber: 2,
        speakerName: 'Campus Accounts Desk',
        speakerRole: 'Hostel & Exam Office',
        audioSrc: '/audio/hostel-fee/turn-2.mp3',
        transcript:
          'Dekhiye, aaj shaam char baje final exam admit card lock ho jayega. Agar abhi turant four thousand five hundred rupees ka refundable clearance deposit nahi hua, toh aapka hall ticket aur hostel seat hold par chala jayega.',
        coachingTip:
          'College exam offices do not block admit cards over sudden phone calls or demand instant refundable deposits. Confirm fees only on the official portal or at the accounts counter.',
        choices: [
          {
            id: 'hf-t2-a',
            text: "I'll confirm my exam hall ticket and dues at the college accounts counter.",
            nextTurnId: 'end',
            endsSafely: true,
            outcomeNote:
              'You hung up and chose to verify directly with the college accounts counter. Your money stayed protected.',
          },
          {
            id: 'hf-t2-b',
            text: "Why isn't this deadline showing on the official exam portal?",
            nextTurnId: 'hostel-fee-turn-3',
            outcomeNote:
              'You challenged the deadline. The caller ignored it and jumped to a UPI request.',
          },
          {
            id: 'hf-t2-c',
            text: "Okay, please don't lock my hall ticket. How do I send the clearance deposit?",
            nextTurnId: 'hostel-fee-turn-3',
            exposes: 'Agreed to pay an unverified ₹4,500 clearance deposit',
            outcomeNote:
              'You agreed to send an unverified fee under deadline pressure. Pause and confirm with your college office.',
          },
        ],
      },
      {
        id: 'hostel-fee-turn-3',
        turnNumber: 3,
        speakerName: 'Campus Accounts Desk',
        speakerRole: 'Hostel & Exam Office',
        audioSrc: '/audio/hostel-fee/turn-3.mp3',
        transcript:
          'Maine aapke PhonePe aur GPay par ek UPI collect request bheja hai. Refund aur clearance confirm karne ke liye abhi approve dabakar apna four-digit UPI PIN enter kijiye, aur jo six-digit OTP SMS aaya hai woh mujhe padh kar bataiye.',
        coachingTip:
          'You never need to approve a collect request, enter a UPI PIN, or read an OTP to receive money or a refund. Entering your PIN sends money out of your account.',
        choices: [
          {
            id: 'hf-t3-a',
            text: "I never enter a UPI PIN or share an OTP to receive a refund. I'm hanging up.",
            nextTurnId: 'end',
            endsSafely: true,
            outcomeNote:
              'You recognized the fake UPI refund trick and ended the call before any PIN or OTP was shared.',
          },
          {
            id: 'hf-t3-b',
            text: 'Why do you need my UPI PIN and an OTP just to process a refund?',
            nextTurnId: 'hostel-fee-turn-4',
            outcomeNote:
              'You questioned the UPI and OTP demand. The caller tried to isolate you from family and your warden.',
          },
          {
            id: 'hf-t3-c',
            text: "Alright, I opened PhonePe and I'm about to approve the request and read the OTP.",
            nextTurnId: 'hostel-fee-turn-4',
            exposes:
              'Prepared to approve a UPI collect request with your PIN and share a 6-digit OTP',
            outcomeNote:
              'Approving a UPI collect request with your PIN deducts money immediately. Call your bank and 1930 if you entered it.',
          },
        ],
      },
      {
        id: 'hostel-fee-turn-4',
        turnNumber: 4,
        speakerName: 'Campus Accounts Desk',
        speakerRole: 'Hostel & Exam Office',
        audioSrc: '/audio/hostel-fee/turn-4.mp3',
        transcript:
          'Phone bilkul mat kaatna, aur abhi parents ya hostel warden ko call mat karo warna system automatic lock kar dega. Line par raho aur turant UPI PIN aur OTP share karo, sirf do minute bache hain.',
        coachingTip:
          'A real campus office will never stop you from calling your parents or hostel warden. Hang up immediately and report fraud attempts to 1930 or cybercrime.gov.in.',
        choices: [
          {
            id: 'hf-t4-a',
            text: "I'm hanging up now and calling my parents and the hostel warden myself.",
            nextTurnId: 'end',
            endsSafely: true,
            outcomeNote:
              'You broke the isolation tactic and checked with your parents and warden directly.',
          },
          {
            id: 'hf-t4-b',
            text: 'Let me talk to the hostel warden first before I touch my phone.',
            nextTurnId: 'end',
            outcomeNote:
              'You paused to involve your hostel warden instead of entering your UPI PIN or OTP.',
          },
          {
            id: 'hf-t4-c',
            text: "Okay, I won't tell anyone. Here is my UPI PIN and the OTP.",
            nextTurnId: 'end',
            exposes:
              'Shared your UPI PIN and 6-digit OTP while agreeing to keep the call secret',
            outcomeNote:
              'You shared both your UPI PIN and OTP. Contact your bank right away and report it to 1930 / cybercrime.gov.in.',
          },
        ],
      },
    ],
    whatToWatchFor: [
      'A surprise phone call claiming a portal mismatch or locked hall ticket.',
      'Pressure to pay an instant refundable clearance deposit before 4 PM.',
      'Any request to approve a UPI collect prompt or enter a PIN to receive money.',
      'Commands not to hang up or call your parents or hostel warden.',
    ],
  },
]

/**
 * Fisher-Yates shuffle over a strictly public copy of the turn's choices.
 * The returned objects contain ONLY `id` and `text`, so internal metadata
 * (`nextTurnId`, `exposes`, `endsSafely`, `outcomeNote`) can never reach JSX
 * props, `aria-label`, `data-*` attributes, or the DOM.
 */
export function getShuffledPublicChoices(
  turn: ScenarioTurn,
  random: () => number = Math.random,
): PublicChoice[] {
  const pool: PublicChoice[] = turn.choices.map((choice) => ({
    id: choice.id,
    text: choice.text,
  }))

  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.min(i, Math.floor(random() * (i + 1)))
    const swap = pool[i]
    pool[i] = pool[j]
    pool[j] = swap
  }

  return pool
}

export function getScenarioById(id: Scenario['id']): Scenario {
  const scenario = SCENARIOS.find((item) => item.id === id)
  if (!scenario) {
    throw new Error(`Unknown scenario: ${id}`)
  }
  return scenario
}
