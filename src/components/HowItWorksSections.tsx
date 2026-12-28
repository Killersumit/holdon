import { HONEST_DISCLOSURE, REPORTING_LINKS } from '../config/app'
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
    title: 'Live pause analysis',
    body: (
      <>
        Local rules flag Authority, Urgency, Isolation, and Info harvesting the
        moment the caller pauses.
      </>
    ),
  },
  {
    title: '2-way mistake catching',
    body: (
      <>
        Analyzes both what the caller says and what you reply. It catches
        accidental OTP or card leaks and secrecy promises in real time, then
        suggests calm pushback.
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
    body: 'Lightweight local models like Whisper-tiny or Moonshine ONNX turn call audio into text on the phone.',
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
    body: 'A quiet card shows risk and next steps over the call screen. Zero cloud servers, private by design.',
  },
]

export function HowItWorksSections() {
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
          The full flow, from the first privacy question to recovery after the
          call.
        </p>
      </div>

      <div className="mt-6 space-y-6">
        <article className="bg-[var(--bg-surface)] rounded-[28px] p-6 sm:p-8">
          <CardHeading icon="shieldAlert" title="Why HoldOn exists" />
          <div className="mt-5 grid gap-4 md:grid-cols-2">
            <div className="bg-[var(--bg-pill)] rounded-[20px] p-5">
              <h4 className="text-[15px] font-semibold text-[var(--text-primary)]">
                Spam caller ID has a blind spot
              </h4>
              <p className="mt-1.5 font-coaching text-[15px] leading-relaxed text-[var(--text-secondary)]">
                It can only block numbers that are already known. Once you pick
                up an unknown call, nothing warns you while a scammer uses
                panic, urgency, or fake authority.
              </p>
            </div>
            <div className="bg-[var(--bg-pill)] rounded-[20px] p-5">
              <h4 className="text-[15px] font-semibold text-[var(--text-primary)]">
                Built for people who freeze under pressure
              </h4>
              <p className="mt-1.5 font-coaching text-[15px] leading-relaxed text-[var(--text-secondary)]">
                Older relatives and students are often targeted because pressure
                makes it hard to think clearly. HoldOn offers a calm, simple
                next step during the call.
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
            title="From browser prototype to real mobile app"
          />
          <p className="mt-4 max-w-3xl font-coaching text-[15px] leading-relaxed text-[var(--text-secondary)]">
            This site is a{' '}
            <span className="font-semibold text-[var(--text-primary)]">
              zero-install interactive prototype
            </span>{' '}
            of the HoldOn mobile app. Browsers cannot tap live cellular calls,
            so this prototype plays scripted calls and scores the transcript
            locally on your device. On a phone, the same coaching engine is
            designed to work inside the real call screen.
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
                  '3 branching voice scenarios with 12 scripted turns',
                  'Real-time 2-way text scoring and a fail-closed local mic test',
                  'Exposure-aware post-call breakdown with reporting links',
                ]}
              />
            </div>
            <div className="bg-[var(--bg-pill)] rounded-[20px] p-5">
              <h4 className="text-[15px] font-semibold text-[var(--text-primary)]">
                Native mobile next steps
              </h4>
              <ScopeList
                items={[
                  'OS call-screening integration for live cellular calls',
                  'Bundled on-device speech-to-text models',
                  'Family safe-word card for household check-ins',
                ]}
              />
            </div>
          </div>
          <p className="mt-5 bg-[var(--bg-canvas)] rounded-[20px] px-5 py-4 font-coaching text-[14px] leading-relaxed text-[var(--text-secondary)]">
            {HONEST_DISCLOSURE}
          </p>
        </article>
      </div>
    </section>
  )
}
