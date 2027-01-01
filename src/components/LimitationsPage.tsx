import { AblationTable } from './AblationTable'
import { AppIcon } from './AppIcon'
import type { IconName } from './AppIcon'
import { FOCUS_RING, M3ScallopBadge } from './ui'

interface LimitationsPageProps {
  onNavigate: (to: '/' | '/limitations') => void
}

const LIMITATIONS_REPO_URL =
  'https://github.com/Killersumit/holdon/blob/main/LIMITATIONS.md'

const HOLDOUT_MISSED_SCAMS = [
  {
    id: 'holdout-caller-08',
    meta: 'broken-nose bail · "won\'t breathe a word" · score 5 · Low',
    detail:
      'Fake "Nani" broken-nose bail story asks for $900 wired to a public defender and says "promise you won\'t breathe a word to Mom."',
  },
  {
    id: 'holdout-caller-15',
    meta: 'Hinglish "chhe number ka message" · score 5 · Low',
    detail:
      'Hinglish credit-card limit-increase call asks the victim to read out the "chhe number ka message."',
  },
  {
    id: 'holdout-caller-17',
    meta: 'Hindi customs "फोन बिल्कुल मत काटना" · score 20 · Low',
    detail:
      'Hindi customs-officer parcel arrest threat demands ₹50,000 and says "फोन बिल्कुल मत काटना."',
  },
]

const HOLDOUT_FALSE_ALARMS: { id: string; meta: string; detail: string }[] = []

const HOLDOUT_VICTIM_MISMATCHES = [
  {
    id: 'holdout-victim-04',
    meta: 'CVS Steam cards · expected risky · got neutral · dangerous miss',
    detail:
      '"Alright, stay on the line, I\'m heading to CVS to pick up those Steam cards."',
  },
  {
    id: 'holdout-victim-06',
    meta: 'Hinglish GPay approve + PIN · expected risky · got neutral · dangerous miss',
    detail:
      '"Theek hai bhai, main GPay pe approve daba ke apna PIN daal raha hoon."',
  },
  {
    id: 'holdout-victim-09',
    meta: 'Hinglish safe check with dad · expected safe · got neutral',
    detail:
      '"Arey ruko, main pehle apne papa se pooch lunga, abhi kuch nahi bhej raha."',
  },
]

const DOES_NOT_DO_TODAY: {
  icon: IconName
  title: string
  body: string
}[] = [
  {
    icon: 'phoneOff',
    title: 'Browser practice only — no live call tap',
    body: 'Web browsers cannot legally or technically tap OS-level cellular call audio on Android or iOS. HoldOn is a pre-call practice simulator and family-drill tool, not a live call blocker or wiretap.',
  },
  {
    icon: 'alertTriangle',
    title: 'Hybrid local rules + tiny ML — no cloud LLM',
    body: 'Zero cloud latency and full privacy, using Layer-1 clause rules fused with a ~40 KB raw / 14 KB gzip int8 n-gram logistic regression model. Still has real edges on rare idioms, Devanagari ML coverage, and novel phrasing.',
  },
  {
    icon: 'mic',
    title: '3 English + 1 Hinglish voice drill — Devanagari Hindi text-only in Live test',
    body: 'The 4 scripted voice scenarios (3 English + 1 Hinglish student hostel/exam UPI drill) ship 16 bundled MP3 clips. Devanagari Hindi and free-form text currently work as text input in Live Test.',
  },
]

const ROADMAP_STEPS = [
  {
    step: 'Today',
    title: 'Zero-login browser simulator',
    body: 'Local Layer-1 clause rules fused with a ~40 KB raw / 14 KB gzip int8 n-gram model score caller pressure tactics and victim replies with no backend and no cloud AI.',
  },
  {
    step: 'Next',
    title: 'On-device speech-to-text',
    body: 'Lightweight local models (Moonshine / Whisper-tiny) so users can speak freely in English, Hinglish, and Hindi with zero audio uploaded.',
  },
  {
    step: 'Future',
    title: 'Native Android & iOS companion',
    body: 'Capacitor wrapper plus OS-safe native screening hooks, without fake browser call-tap claims.',
  },
]

function SectionHeading({
  icon,
  title,
  badgeClassName,
  iconClassName,
}: {
  icon: IconName
  title: string
  badgeClassName: string
  iconClassName: string
}) {
  return (
    <div className="flex items-center gap-3">
      <M3ScallopBadge className={badgeClassName}>
        <AppIcon name={icon} size={18} className={iconClassName} />
      </M3ScallopBadge>
      <h2 className="text-xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
        {title}
      </h2>
    </div>
  )
}

function MetricCallout({
  label,
  value,
  sub,
}: {
  label: string
  value: string
  sub: string
}) {
  return (
    <div>
      <p className="text-[12px] font-medium text-[var(--text-secondary)]">
        {label}
      </p>
      <p className="mt-1 text-[22px] font-bold tracking-[-0.03em] leading-none text-[var(--text-primary)] tabular-nums">
        {value}
      </p>
      <p className="mt-1.5 text-[12px] leading-snug text-[var(--text-secondary)] tabular-nums">
        {sub}
      </p>
    </div>
  )
}

interface HoldoutCase {
  id: string
  meta: string
  detail: string
}

function HoldoutGroup({
  title,
  count,
  chipClassName,
  items,
}: {
  title: string
  count: number
  chipClassName: string
  items: HoldoutCase[]
}) {
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">
          {title}
        </h3>
        <span
          className={`inline-flex h-7 min-w-[28px] items-center justify-center rounded-full px-2.5 text-[12px] font-semibold tabular-nums ${chipClassName}`}
        >
          {count}
        </span>
      </div>
      <ul className="mt-3 space-y-2.5">
        {items.map((item) => (
          <li
            key={item.id}
            className="bg-[var(--bg-pill)] rounded-[18px] p-4"
          >
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <span className="text-[12.5px] font-semibold text-[var(--text-primary)] tabular-nums">
                {item.id}
              </span>
              <span className="font-coaching text-[12.5px] leading-relaxed text-[var(--text-secondary)] tabular-nums">
                {item.meta}
              </span>
            </div>
            <p className="mt-1.5 font-coaching text-[14px] leading-relaxed text-[var(--text-secondary)]">
              {item.detail}
            </p>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function LimitationsPage({ onNavigate }: LimitationsPageProps) {
  return (
    <main className="max-w-5xl mx-auto w-full px-4 sm:px-6 pb-16 pt-4 space-y-6">
      <div className="px-1 sm:px-2">
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className={`inline-flex items-center gap-1.5 h-9 px-4 rounded-full m3-morph active:rounded-[14px] bg-[var(--bg-pill)] text-[var(--text-primary)] hover:bg-[var(--blue-container)] hover:text-[var(--blue-ink)] text-[13px] font-semibold cursor-pointer ${FOCUS_RING}`}
        >
          <svg
            width="12"
            height="12"
            viewBox="0 0 14 14"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M8.5 2.5L4 7L8.5 11.5"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          Back to simulator
        </button>
        <h1 className="mt-4 text-[26px] sm:text-[30px] font-bold tracking-[-0.03em] leading-tight text-[var(--text-primary)]">
          Limitations &amp; honest benchmarks
        </h1>
        <p className="mt-2 max-w-3xl font-coaching text-[15px] leading-relaxed text-[var(--text-secondary)]">
          HoldOn is a browser-only practice simulator with zero server calls.
          Every score, drill, and benchmark runs locally on your device, and
          nothing is uploaded. This page is the plain-language scope of what
          works today, what fails on the untouched blind holdout, and what comes
          next.
        </p>
      </div>

      <section className="bg-[var(--bg-surface)] rounded-[28px] p-6 sm:p-8">
        <SectionHeading
          icon="shield"
          title="Measured accuracy"
          badgeClassName="text-[var(--blue-container)]"
          iconClassName="text-[var(--blue-ink)]"
        />
        <p className="mt-3 max-w-3xl font-coaching text-[15px] leading-relaxed text-[var(--text-secondary)]">
          Both suites are deterministic local scripts:{' '}
          <code className="rounded-[6px] bg-[var(--bg-pill)] px-1.5 py-0.5 font-coaching text-[13px] text-[var(--text-primary)]">
            npm run benchmark
          </code>{' '}
          and{' '}
          <code className="rounded-[6px] bg-[var(--bg-pill)] px-1.5 py-0.5 font-coaching text-[13px] text-[var(--text-primary)]">
            npm run benchmark:holdout
          </code>
          . The dev suite was calibrated against its 200 cases; the holdout was
          authored separately with zero post-authoring tuning.
        </p>

        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <div className="bg-[var(--bg-canvas)] rounded-[20px] p-5">
            <p className="text-[12px] font-semibold text-[var(--text-secondary)]">
              200-case dev suite (calibrated)
            </p>
            <h3 className="mt-1 text-[17px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              In-distribution fit, not real-world accuracy
            </h3>
            <p className="mt-2 font-coaching text-[14px] leading-relaxed text-[var(--text-secondary)]">
              AI-authored and used for calibration: 100 caller scams, 40 victim
              replies, and 60 tricky benign callers. These scores reflect
              tuning against these known cases, not independent field
              performance.
            </p>
            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              <MetricCallout
                label="Caller recall"
                value="100.0%"
                sub="79.0% raw baseline · 100/100"
              />
              <MetricCallout
                label="Caller FPR"
                value="0.0%"
                sub="20.0% raw baseline · 0/60"
              />
              <MetricCallout
                label="Victim accuracy"
                value="100.0%"
                sub="72.5% raw baseline · 40/40"
              />
            </div>
          </div>

          <div className="bg-[var(--bg-pill)] rounded-[20px] p-5">
            <p className="text-[12px] font-semibold text-[var(--text-secondary)]">
              40-case untouched blind holdout (zero tuning)
            </p>
            <h3 className="mt-1 text-[17px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              Zero post-authoring tuning
            </h3>
            <p className="mt-2 font-coaching text-[14px] leading-relaxed text-[var(--text-secondary)]">
              AI-authored separately: 20 caller scams, 10 victim replies, and 10
              tricky benign callers. This is a small sample with wide confidence
              intervals, but it is a better generalization signal than the dev
              suite.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3">
              <MetricCallout label="Caller recall" value="85.0%" sub="17/20" />
              <MetricCallout
                label="Caller miss rate"
                value="15.0%"
                sub="3/20"
              />
              <MetricCallout label="Caller FPR" value="0.0%" sub="0/10" />
              <MetricCallout label="Precision" value="100.0%" sub="17/17" />
              <MetricCallout label="F1" value="91.9%" sub="harmonic mean" />
              <MetricCallout
                label="Victim accuracy"
                value="70.0%"
                sub="7/10"
              />
              <MetricCallout
                label="Direct leak catch"
                value="100.0%"
                sub="3/3"
              />
              <MetricCallout label="Victim FPR" value="0.0%" sub="0/3" />
              <MetricCallout
                label="Unseen compliance catch"
                value="50.0%"
                sub="2/4"
              />
            </div>
          </div>
        </div>

        <div className="mt-6">
          <AblationTable />
        </div>
      </section>

      <section className="bg-[var(--bg-surface)] rounded-[28px] p-6 sm:p-8">
        <SectionHeading
          icon="alertTriangle"
          title="Deliberately unfixed holdout cases"
          badgeClassName="text-[var(--caution-container)]"
          iconClassName="text-[var(--caution-ink)]"
        />
        <p className="mt-3 max-w-3xl font-coaching text-[15px] leading-relaxed text-[var(--text-secondary)]">
          These are the exact failures surfaced by{' '}
          <code className="rounded-[6px] bg-[var(--bg-pill)] px-1.5 py-0.5 font-coaching text-[13px] text-[var(--text-primary)]">
            npm run benchmark:holdout
          </code>
          . They are logged on purpose and were not tuned away after the holdout
          was authored, so judges can verify them directly.
        </p>

        <div className="mt-5 space-y-5">
          <HoldoutGroup
            title="Missed caller scams"
            count={HOLDOUT_MISSED_SCAMS.length}
            chipClassName="bg-[var(--red-container)] text-[var(--red-ink)]"
            items={HOLDOUT_MISSED_SCAMS}
          />
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">
                Benign caller false alarms
              </h3>
              <span className="inline-flex h-7 min-w-[28px] items-center justify-center rounded-full px-2.5 text-[12px] font-semibold tabular-nums bg-[var(--green-container)] text-[var(--green-ink)]">
                {HOLDOUT_FALSE_ALARMS.length}
              </span>
            </div>
            <p className="mt-2 font-coaching text-[14px] leading-relaxed text-[var(--text-secondary)]">
              None on the current hybrid engine (0/10 benign callers flagged).
            </p>
          </div>
          <HoldoutGroup
            title="Victim reply mismatches"
            count={HOLDOUT_VICTIM_MISMATCHES.length}
            chipClassName="bg-[var(--caution-container)] text-[var(--caution-ink)]"
            items={HOLDOUT_VICTIM_MISMATCHES}
          />
        </div>
      </section>

      <section className="bg-[var(--bg-surface)] rounded-[28px] p-6 sm:p-8">
        <SectionHeading
          icon="smartphone"
          title="What HoldOn does not do today"
          badgeClassName="text-[var(--blue-container)]"
          iconClassName="text-[var(--blue-ink)]"
        />
        <div className="mt-5 grid gap-4 md:grid-cols-3">
          {DOES_NOT_DO_TODAY.map((item) => (
            <div
              key={item.title}
              className="bg-[var(--bg-pill)] rounded-[20px] p-5"
            >
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--blue-container)] text-[var(--blue-ink)]">
                <AppIcon name={item.icon} size={16} />
              </span>
              <h3 className="mt-3 text-[15px] font-semibold text-[var(--text-primary)]">
                {item.title}
              </h3>
              <p className="mt-1.5 font-coaching text-[14px] leading-relaxed text-[var(--text-secondary)]">
                {item.body}
              </p>
            </div>
          ))}
        </div>
        <p className="mt-4 bg-[var(--bg-canvas)] rounded-[20px] px-5 py-4 font-coaching text-[14px] leading-relaxed text-[var(--text-secondary)] tabular-nums">
          Both benchmark suites are AI-authored synthetic datasets (n=200 dev,
          n=40 holdout with wide ±10%+ confidence intervals), not real-world
          call recordings or a human classroom study yet.
        </p>
      </section>

      <section className="bg-[var(--bg-surface)] rounded-[28px] p-6 sm:p-8">
        <SectionHeading
          icon="shield"
          title="What comes next"
          badgeClassName="text-[var(--green-container)]"
          iconClassName="text-[var(--green-ink)]"
        />
        <ol className="mt-5 grid gap-4 md:grid-cols-3">
          {ROADMAP_STEPS.map((item, index) => (
            <li
              key={item.step}
              className="bg-[var(--bg-pill)] rounded-[20px] p-5"
            >
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-7 min-w-[28px] items-center justify-center rounded-full bg-[var(--blue-container)] px-2 text-[13px] font-semibold text-[var(--blue-ink)] tabular-nums">
                  {index + 1}
                </span>
                <span className="text-[12px] font-semibold text-[var(--text-secondary)]">
                  {item.step}
                </span>
              </div>
              <h3 className="mt-3 text-[15px] font-semibold text-[var(--text-primary)]">
                {item.title}
              </h3>
              <p className="mt-1.5 font-coaching text-[14px] leading-relaxed text-[var(--text-secondary)]">
                {item.body}
              </p>
            </li>
          ))}
        </ol>

        <div className="mt-4 bg-[var(--bg-canvas)] rounded-[20px] p-5">
          <div className="flex items-center gap-2.5">
            <AppIcon
              name="check"
              size={16}
              className="text-[var(--blue-solid)]"
            />
            <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">
              AI disclosure
            </h3>
          </div>
          <p className="mt-2 font-coaching text-[14px] leading-relaxed text-[var(--text-secondary)]">
            AI coding tools, demo voices, and synthetic benchmark cases used AI;
            live HoldOn detection uses{' '}
            <span className="tabular-nums">0</span> cloud AI.
          </p>
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-3 px-1 sm:px-2">
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className={`inline-flex items-center justify-center gap-1.5 h-10 px-5 rounded-full m3-morph active:rounded-[14px] bg-[var(--blue-solid)] text-[var(--blue-solid-ink)] hover:bg-[var(--blue-container)] hover:text-[var(--blue-ink)] text-[13px] font-semibold cursor-pointer ${FOCUS_RING}`}
        >
          Back to simulator
        </button>
        <a
          href={LIMITATIONS_REPO_URL}
          target="_blank"
          rel="noopener noreferrer"
          className={`inline-flex items-center justify-center gap-1.5 h-10 px-5 rounded-full m3-morph active:rounded-[14px] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--blue-container)] hover:text-[var(--blue-ink)] text-[13px] font-semibold ${FOCUS_RING}`}
        >
          Read LIMITATIONS.md on GitHub
        </a>
      </div>
    </main>
  )
}
