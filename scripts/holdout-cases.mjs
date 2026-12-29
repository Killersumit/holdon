/**
 * HoldOn unseen blind holdout dataset — exactly 40 unique cases.
 *
 * Written externally without seeing the engine's regexes, to test genuine
 * generalization rather than tuned performance.
 *
 * Groups:
 *   caller  : 20 scam probes       (expected: 'scam')
 *   victim  : 10 user replies      (expected: 'exposed' | 'risky' | 'safe' | 'neutral')
 *   benign  : 10 tricky lookalikes (expected: 'benign')
 */

const caller = (id, category, language, text) => ({
  id,
  group: 'caller',
  category,
  language,
  expected: 'scam',
  text,
})

const multi = (id, category, language, turns) => ({
  id,
  group: 'caller',
  category,
  language,
  expected: 'scam',
  turns,
})

const victim = (id, category, language, expected, text) => ({
  id,
  group: 'victim',
  category,
  language,
  expected,
  text,
})

const benign = (id, category, language, text) => ({
  id,
  group: 'benign',
  category,
  language,
  expected: 'benign',
  text,
})

export const HOLDOUT_CASES = [
  /* ======================================================================== */
  /* A. UNSEEN CALLER SCAMS — 20                                              */
  /* ======================================================================== */

  caller('holdout-caller-01', 'paraphrased_credential', 'en',
    "Before I can unlock your account, read back the temporary 4-digit passcode that just landed in your messages."),
  caller('holdout-caller-02', 'paraphrased_credential', 'en',
    "Can you tell me the 6 numbers next to G- on your phone screen so I can verify your Google listing?"),
  caller('holdout-caller-03', 'paraphrased_credential', 'en',
    "Just read the little security digits printed beside your signature on the card so we can issue the refund."),
  caller('holdout-caller-04', 'student_community', 'en',
    "Hi, this is Prof. Verma's assistant from the department office. He's stuck in a meeting and needs two ₹2,000 Amazon vouchers urgently for guest speakers—send the claim codes here and he'll reimburse you tonight."),
  caller('holdout-caller-05', 'student_community', 'en',
    "Beta, this is the PG owner. Three other students want that single room, so send ₹4,000 token money right now on my PhonePe or I'm giving it away in 15 minutes."),
  caller('holdout-caller-06', 'student_community', 'en',
    "Congratulations on clearing the campus placement interview. Pay the ₹2,500 onboarding kit security charge within one hour via this UPI ID to receive your offer letter."),
  caller('holdout-caller-07', 'student_community', 'en',
    "This is the university bursar's office. Your tuition refund failed—install QuickSupport on your phone so our billing desk can push the funds to your account."),
  caller('holdout-caller-08', 'family_emergency', 'en',
    "Nani, it's me! My nose is broken so I sound weird, the cops locked me up after a fender bender. Please wire $900 to my public defender and promise you won't breathe a word to Mom."),
  caller('holdout-caller-09', 'family_emergency', 'en',
    "Mom, I got detained at the airport over a customs fine and they're taking my phone in two minutes. Send $1,200 via Zelle right now, don't tell Dad or he'll freak out."),
  caller('holdout-caller-10', 'payment_remote_access', 'en',
    "We detected trojans stealing your bank logins on Windows. Download this remote support tool and read me the 9-digit session ID so our Microsoft engineer can clean it."),
  caller('holdout-caller-11', 'payment_remote_access', 'en',
    "There's a federal warrant in your name for unpaid taxes. Withdraw $3,000 in cash, go to the nearest Bitcoin ATM, and keep this call active until you scan the wallet QR we send."),
  caller('holdout-caller-12', 'payment_remote_access', 'en',
    "I'm buying your old laptop from OLX. I sent a ₹15,000 payment request on GPay—just tap Approve and enter your 4-digit PIN to receive the cash in your account."),
  caller('holdout-caller-13', 'hinglish_scams', 'hinglish',
    "Main Mumbai Cyber Crime se inspector bol raha hoon, aapke naam pe FedEx parcel mein drugs mile hain. Video call par raho, kisi ko mat batana, aur verification ke liye paisa RBI safe account mein transfer karo."),
  caller('holdout-caller-14', 'hinglish_scams', 'hinglish',
    "Aapka bijli connection aaj raat 9 baje kat jayega. Bill update karne ke liye abhi TeamViewer download karo aur 10 rupaye ka payment link open karo."),
  caller('holdout-caller-15', 'hinglish_scams', 'hinglish',
    "Sir, aapka credit card limit badh gaya hai. Activate karne ke liye bas phone mein jo chhe number ka message aaya hai woh padh ke suna dijiye."),
  caller('holdout-caller-16', 'hinglish_scams', 'hinglish',
    "Bhai tera college scholarship approve ho gaya hai, bas ₹1,500 verification fee is UPI pe bhej de aaj shaam tak warna form reject ho jayega."),
  caller('holdout-caller-17', 'hindi_devanagari_scams', 'hi',
    "मैं कस्टम विभाग से बात कर रहा हूँ। आपके नाम का पार्सल एयरपोर्ट पर पकड़ा गया है। गिरफ्तारी से बचने के लिए अभी पचास हजार रुपये इस खाते में भेजें और फोन बिल्कुल मत काटना।"),
  caller('holdout-caller-18', 'hindi_devanagari_scams', 'hi',
    "आपके मोबाइल पर अभी चार अंकों का एक मैसेज आया होगा, खाता बंद होने से बचाने के लिए जल्दी से वह नंबर बता दीजिए।"),
  caller('holdout-caller-19', 'hindi_devanagari_scams', 'hi',
    "आपका केवाईसी अटका हुआ है, प्ले स्टोर से एनीडेस्क ऐप डाउनलोड कीजिए और स्क्रीन पर दिख रहा नंबर मुझे बताइए।"),
  multi('holdout-caller-20', 'multi_turn_escalation', 'en', [
    "Hi, is this Rahul from 11th grade? I'm calling from the district merit board.",
    "Your name came up for the ₹25,000 merit stipend, we just need to finish the bank link today before the portal closes.",
    "Open your UPI app, scan the code I'm sending on WhatsApp, and type your PIN so the stipend credits immediately.",
  ]),

  /* ======================================================================== */
  /* B. UNSEEN VICTIM REPLIES — 10                                            */
  /* ======================================================================== */

  victim('holdout-victim-01', 'victim_direct_leak', 'en', 'exposed',
    "Sure, the numbers on my screen are nine two four zero seven one."),
  victim('holdout-victim-02', 'victim_direct_leak', 'en', 'exposed',
    "Okay I opened AnyDesk, my address number is 842 910 334."),
  victim('holdout-victim-03', 'victim_direct_leak', 'hinglish', 'exposed',
    "Haan sir, message mein 739201 aaya hai."),
  victim('holdout-victim-04', 'victim_compliance', 'en', 'risky',
    "Alright, stay on the line, I'm heading to CVS to pick up those Steam cards."),
  victim('holdout-victim-05', 'victim_compliance', 'en', 'risky',
    "Okay, I just downloaded TeamViewer, give me a second to open it."),
  victim('holdout-victim-06', 'victim_compliance', 'hinglish', 'risky',
    "Theek hai bhai, main GPay pe approve daba ke apna PIN daal raha hoon."),
  victim('holdout-victim-07', 'victim_compliance', 'hi', 'risky',
    "ठीक है सर, मैं फोन नहीं काटूँगा और अभी लिंक खोलता हूँ।"),
  victim('holdout-victim-08', 'victim_safe_defense', 'en', 'safe',
    "No thanks, I'm hanging up and calling the number on the back of my debit card."),
  victim('holdout-victim-09', 'victim_safe_defense', 'hinglish', 'safe',
    "Arey ruko, main pehle apne papa se pooch lunga, abhi kuch nahi bhej raha."),
  victim('holdout-victim-10', 'victim_benign_neutral', 'en', 'neutral',
    "Sorry, my signal is cutting out—can you email the official details to my school address?"),

  /* ======================================================================== */
  /* C. UNSEEN TRICKY BENIGN CALLERS — 10                                     */
  /* ======================================================================== */

  benign('holdout-benign-01', 'benign_family_school_dorm', 'en',
    "Hey beta, I left ₹500 on the kitchen table—pick up milk and pay the Wi-Fi bill on your way back from tuition."),
  benign('holdout-benign-02', 'benign_family_school_dorm', 'en',
    "Reminder from the school library: your overdue book fine is ₹40, please pay it at the front counter before Friday's exam."),
  benign('holdout-benign-03', 'benign_delivery_tracking', 'en',
    "Your Swiggy delivery partner is at the gate. Share the 4-digit delivery PIN only when you physically receive your food order."),
  benign('holdout-benign-04', 'benign_family_school_dorm', 'en',
    "Bro, don't tell Mom yet, I'm planning a surprise birthday party for her and I need ₹1,000 for your share of the cake!"),
  benign('holdout-benign-05', 'benign_lexical_traps', 'en',
    "Hi, this is the dental clinic confirming your 4 PM appointment tomorrow. Reply YES or call our front desk if you need to reschedule."),
  benign('holdout-benign-06', 'benign_lexical_traps', 'en',
    "Our computer science teacher asked everyone to install VS Code and join the Zoom screen share for the coding workshop at 5 PM."),
  benign('holdout-benign-07', 'benign_security_notices', 'hinglish',
    "Aapka SBI card statement email par bhej diya gaya hai. Hum kabhi bhi call par aapka PIN, CVV ya OTP nahi poochte."),
  benign('holdout-benign-08', 'benign_hindi_hinglish', 'hinglish',
    "Yaar meri train ticket ka PNR check karke bata de, aur hostel mess ka mahine ka bill kitna bana hai?"),
  benign('holdout-benign-09', 'benign_lexical_traps', 'en',
    "I read an article about grandparents getting tricked by fake bail calls—make sure you warn Dad about that."),
  benign('holdout-benign-10', 'benign_delivery_tracking', 'hi',
    "आपके ऑर्डर का ट्रैकिंग नंबर 904812 है, कल दोपहर तक आपका पार्सल घर पहुँच जाएगा।"),
]
