import { HONEST_DISCLOSURE, REPORTING_LINKS } from '../config/app'
import { AblationTable } from './AblationTable'
import { AppIcon } from './AppIcon'
import type { IconName } from './AppIcon'
import { FOCUS_RING } from './ui'

interface CardHeadingProps {
  icon: IconName
  title: string
}

function CardHeading({ icon, title }: CardHeadingProps) {
  return (
    <div className="flex items-center gap-3">
      <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--blue-container)] text-[var(--blue-ink)]">
        <AppIcon name={icon} size={17} />
      </span>
      <h3 className="text-xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
        {title}
      </h3>
    </div>
  )
}

function ScopeList({ items }: { items: string[] }) {
  return (
    <ul className="mt-3 space-y-2 font-coaching text-[15px] leading-relaxed text-[var(--text-secondary)]">
      {items.map((item) => (
        <li key={item} className="flex items-start gap-2.5">
          <span
            aria-hidden="true"
            className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--blue-solid)]"
          />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  )
}

const CALL_STEPS = [
  {
    title: 'Privacy gate first',
    body: (
      <>
        Ask “Do you know this caller?” first. Tapping{' '}
        <span className="font-semibold text-[var(--text-primary)]">Yes</span>{' '}
        stops all analysis immediately, before any transcript is scored.
      </>
    ),
  },
  {
    title: 'Pause, then analyze',
    body: (
      <>
        Local rules + tiny ML flag Authority, Urgency, Isolation, and Info
        harvesting in each scripted caller turn.
      </>
    ),
  },
  {
    title: '2-way mistake catching',
    body: (
      <>
        Analyzes both what the caller says and what you reply. It catches
        accidental OTP or card leaks and secrecy promises, then suggests calm
        pushback.
      </>
    ),
  },
  {
    title: 'Post-call recovery',
    body: (
      <>
        Exposure-aware summary, highlighted transcript, and direct reporting
        links for the US (
        <a
          href={REPORTING_LINKS.us.url}
          target="_blank"
          rel="noopener noreferrer"
          className={`rounded-[6px] font-semibold text-[var(--blue-solid)] hover:underline ${FOCUS_RING}`}
        >
          reportfraud.ftc.gov
        </a>
        ) and India (
        <a
          href={REPORTING_LINKS.india.url}
          target="_blank"
          rel="noopener noreferrer"
          className={`rounded-[6px] font-semibold text-[var(--blue-solid)] hover:underline ${FOCUS_RING}`}
        >
          1930 / cybercrime.gov.in
        </a>
        ).
      </>
    ),
  },
]

const MOBILE_STAGES = [
  {
    icon: 'mic' as IconName,
    stage: 'Stage 1',
    title: 'On-device speech-to-text',
    body: 'A future native app could use lightweight local models like Whisper-tiny or Moonshine ONNX to turn call audio into text on the phone.',
  },
  {
    icon: 'shield' as IconName,
    stage: 'Stage 2',
    title: 'Local clause risk engine',
    body: 'Fast, explainable, low-RAM rules flag pressure tactics and risky replies without sending audio off the device.',
  },
  {
    icon: 'smartphone' as IconName,
    stage: 'Stage 3',
    title: 'Calm in-call overlay',
    body: 'In a future native app, a quiet card could show risk and next steps over the call screen. Zero cloud servers, private by design.',
  },
]

interface HowItWorksSectionsProps {
  onNavigate: (to: '/' | '/limitations') => void
  onOpenSelfCheck: () => void
}

export function HowItWorksSections({
  onNavigate,
  onOpenSelfCheck,
}: HowItWorksSectionsProps) {
  return (
    <section
      id="how-it-works"
      aria-labelledby="how-it-works-heading"
      className="scroll-mt-4 max-w-5xl mx-auto w-full px-4 sm:px-6 pb-16"
    >
      <div className="px-1 sm:px-2">
        <h2
          id="how-it-works-heading"
          className="text-2xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]"
        >
          How it works
        </h2>
        <p className="mt-2 max-w-2xl font-coaching text-[15px] leading-relaxed text-[var(--text-secondary)]">
          A browser-only 2-way scam-call practice simulator for students and
          families—rehearse the pressure call before it happens.
        </p>
      </div>

      <div className="mt-6 space-y-6">
        <article className="bg-[var(--bg-surface)] rounded-[28px] p-6 sm:p-8">
          <CardHeading icon="shieldAlert" title="Why HoldOn exists" />
          <div className="mt-5 grid gap-4 md:grid-cols-2">
            <div className="bg-[var(--bg-pill)] rounded-[20px] p-5">
              <h4 className="text-[15px] font-semibold text-[var(--text-primary)]">
                Practice before the real call
              </h4>
              <p className="mt-1.5 font-coaching text-[15px] leading-relaxed text-[var(--text-secondary)]">
                Scam callers rehearse their pressure lines. HoldOn lets students
                rehearse scholarship, fee, bank, and parcel pressure calls
                themselves, before a real scam call ever happens.
              </p>
            </div>
            <div className="bg-[var(--bg-pill)] rounded-[20px] p-5">
              <h4 className="text-[15px] font-semibold text-[var(--text-primary)]">
                Safe drills for students and family
              </h4>
              <p className="mt-1.5 font-coaching text-[15px] leading-relaxed text-[var(--text-secondary)]">
                Run practice drills with parents and grandparents and watch both
                the caller&apos;s tactics and your own replies. Pressure makes it
                hard to think clearly, so the goal is to rehearse a calm next
                step together.
              </p>
            </div>
          </div>
        </article>

        <article className="bg-[var(--bg-surface)] rounded-[28px] p-6 sm:p-8">
          <CardHeading icon="phone" title="How a call works, step by step" />
          <ol className="mt-5 grid gap-4 md:grid-cols-2">
            {CALL_STEPS.map((step, index) => (
              <li
                key={step.title}
                className="bg-[var(--bg-pill)] rounded-[20px] p-5"
              >
                <span className="inline-flex h-7 min-w-[28px] items-center justify-center rounded-full bg-[var(--blue-container)] px-2 text-[13px] font-semibold text-[var(--blue-ink)] tabular-nums">
                  {index + 1}
                </span>
                <h4 className="mt-3 text-[15px] font-semibold text-[var(--text-primary)]">
                  {step.title}
                </h4>
                <p className="mt-1.5 font-coaching text-[15px] leading-relaxed text-[var(--text-secondary)]">
                  {step.body}
                </p>
              </li>
            ))}
          </ol>
        </article>

        <article className="bg-[var(--bg-surface)] rounded-[28px] p-6 sm:p-8">
          <CardHeading
            icon="smartphone"
            title="What runs in your browser today"
          />
          <p className="mt-4 max-w-3xl font-coaching text-[15px] leading-relaxed text-[var(--text-secondary)]">
            HoldOn is a{' '}
            <span className="font-semibold text-[var(--text-primary)]">
              browser-only 2-way scam-call practice simulator
            </span>
            . Browsers cannot intercept cellular phone audio, so it plays 4
            scripted audio drills (3 English + 1 Hinglish student hostel/exam
            UPI drill) and scores caller lines and your replies locally in your
            browser—zero backend and zero cloud AI calls. The Live Test drawer
            analyzes English, Hinglish, and Devanagari Hindi text locally in
            your browser. On a future phone app, the same coaching engine could
            work inside the real call screen.
          </p>
          <h4 className="mt-6 text-[11.5px] font-semibold text-[var(--text-secondary)]">
            Native Android and iOS vision
          </h4>
          <ol className="mt-3 grid gap-4 md:grid-cols-3">
            {MOBILE_STAGES.map((stage) => (
              <li
                key={stage.title}
                className="bg-[var(--bg-pill)] rounded-[20px] p-5"
              >
                <div className="flex items-center gap-2.5">
                  <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--blue-container)] text-[var(--blue-ink)]">
                    <AppIcon name={stage.icon} size={16} />
                  </span>
                  <span className="text-[11.5px] font-semibold text-[var(--text-secondary)] tabular-nums">
                    {stage.stage}
                  </span>
                </div>
                <h4 className="mt-3 text-[15px] font-semibold text-[var(--text-primary)]">
                  {stage.title}
                </h4>
                <p className="mt-1.5 font-coaching text-[15px] leading-relaxed text-[var(--text-secondary)]">
                  {stage.body}
                </p>
              </li>
            ))}
          </ol>
        </article>

        <article className="bg-[var(--bg-surface)] rounded-[28px] p-6 sm:p-8">
          <CardHeading icon="shield" title="Privacy and honest scope" />
          <div className="mt-5 grid gap-4 md:grid-cols-2">
            <div className="bg-[var(--bg-pill)] rounded-[20px] p-5">
              <h4 className="text-[15px] font-semibold text-[var(--text-primary)]">
                Live in this web prototype
              </h4>
              <ScopeList
                items={[
                  'Browser-only 2-way practice simulator with 4 branching audio drills (3 English + 1 Hinglish student hostel/exam UPI drill; 16 bundled MP3s)',
                  'Live Test analyzes English, Hinglish, and Devanagari Hindi locally in your browser — zero backend or cloud AI calls',
                  'Exposure-aware post-call breakdown with reporting links',
                  'Devanagari Hindi and free-form text work in Live Test; 2-min self-check drills save your personal best in localStorage',
                ]}
              />
            </div>
            <div className="bg-[var(--bg-pill)] rounded-[20px] p-5">
              <h4 className="text-[15px] font-semibold text-[var(--text-primary)]">
                Native mobile next steps
              </h4>
              <ScopeList
                items={[
                  'Future OS call-screening integration for live cellular calls',
                  'Future bundled on-device speech-to-text models',
                  'Family safe-word card for household check-ins',
                ]}
              />
            </div>
          </div>
          <p className="mt-5 bg-[var(--bg-canvas)] rounded-[20px] px-5 py-4 font-coaching text-[14px] leading-relaxed text-[var(--text-secondary)]">
            {HONEST_DISCLOSURE}
          </p>
        </article>

        <article className="bg-[var(--bg-surface)] rounded-[28px] p-6 sm:p-8">
          <CardHeading icon="shieldAlert" title="Measured accuracy & known limits" />
          <div className="mt-5 grid gap-4 md:grid-cols-2">
            <div className="bg-[var(--bg-pill)] rounded-[20px] p-5">
              <h4 className="text-[15px] font-semibold text-[var(--text-primary)]">
                200-case dev suite
              </h4>
              <p className="mt-1.5 font-coaching text-[15px] leading-relaxed text-[var(--text-secondary)]">
                100 scams, 40 replies, and 60 tricky benigns. Calibrated from{' '}
                <span className="tabular-nums">79%</span> to{' '}
                <span className="tabular-nums">100.0%</span> caller recall and{' '}
                <span className="tabular-nums">20%</span> to{' '}
                <span className="tabular-nums">1.7%</span> false alarms (
                <code className="font-coaching text-[14px]">npm run benchmark</code>
                ).
              </p>
            </div>
            <div className="bg-[var(--bg-pill)] rounded-[20px] p-5">
              <h4 className="text-[15px] font-semibold text-[var(--text-primary)]">
                40-case unseen blind holdout
              </h4>
              <p className="mt-1.5 font-coaching text-[15px] leading-relaxed text-[var(--text-secondary)]">
                Zero tuning. <span className="tabular-nums">85.0%</span> caller
                recall (<span className="tabular-nums">17/20</span>),{' '}
                <span className="tabular-nums">0.0%</span> caller false alarms (
                <span className="tabular-nums">0/10</span>),{' '}
                <span className="tabular-nums">100.0%</span> victim leak catch (
                <span className="tabular-nums">3/3</span>), and{' '}
                <span className="tabular-nums">0.0%</span> victim false alarms (
                <span className="tabular-nums">0/3</span>) (
                <code className="font-coaching text-[14px]">
                  npm run benchmark:holdout
                </code>
                ).
              </p>
            </div>
          </div>

          <div className="mt-6">
            <AblationTable />
          </div>
          <h4 className="mt-6 text-[15px] font-semibold text-[var(--text-primary)]">
            Known limitations
          </h4>
          <div className="mt-3 grid gap-4 md:grid-cols-3">
            <div className="bg-[var(--bg-pill)] rounded-[20px] p-5">
              <h5 className="text-[14px] font-semibold text-[var(--text-primary)]">
                Practice simulator, not a live call tap
              </h5>
              <p className="mt-1.5 font-coaching text-[14px] leading-relaxed text-[var(--text-secondary)]">
                Web browsers cannot intercept cellular phone audio. HoldOn is
                built for pre-call practice and family drills, not silent
                background call monitoring.
              </p>
            </div>
            <div className="bg-[var(--bg-pill)] rounded-[20px] p-5">
              <h5 className="text-[14px] font-semibold text-[var(--text-primary)]">
                Hybrid rules + tiny ML have edges
              </h5>
              <p className="mt-1.5 font-coaching text-[14px] leading-relaxed text-[var(--text-secondary)]">
                Because there is zero cloud LLM, rare idioms (for example
                &ldquo;won&apos;t breathe a word&rdquo; or Hindi/Hinglish
                word-digits like &ldquo;chhe number&rdquo;) can slip through,
                Devanagari script relies strictly on Layer-1 rules, and benign
                notices mentioning code words can still raise caution flags.
              </p>
            </div>
            <div className="bg-[var(--bg-pill)] rounded-[20px] p-5">
              <h5 className="text-[14px] font-semibold text-[var(--text-primary)]">
                Audio vs. text languages
              </h5>
              <p className="mt-1.5 font-coaching text-[14px] leading-relaxed text-[var(--text-secondary)]">
                Bundled voice drills include 3 English calls and 1 Hinglish
                student hostel/exam UPI drill (16 MP3s). Devanagari Hindi and
                free-form text work in Live Test.
              </p>
            </div>
          </div>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onOpenSelfCheck}
              className={`inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-full m3-morph active:rounded-[14px] bg-[var(--blue-container)] text-[var(--blue-ink)] hover:bg-[var(--blue-solid)] hover:text-[var(--blue-solid-ink)] text-[13px] font-semibold cursor-pointer ${FOCUS_RING}`}
            >
              Take 2-min self-check
            </button>
            <a
              href="/limitations"
              onClick={(event) => {
                event.preventDefault()
                onNavigate('/limitations')
              }}
              className={`inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-full m3-morph active:rounded-[14px] bg-[var(--bg-pill)] text-[var(--text-primary)] hover:bg-[var(--blue-container)] hover:text-[var(--blue-ink)] text-[13px] font-semibold ${FOCUS_RING}`}
            >
              View full limitations &amp; blind holdout
            </a>
          </div>
        </article>
      </div>
    </section>
  )
}
