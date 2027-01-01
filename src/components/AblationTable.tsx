interface AblationRow {
  model: string
  recall: string
  falseAlarm: string
  f1: string
  isActive?: boolean
  latency?: string
}

interface AblationDataset {
  id: string
  title: string
  subtitle: string
  latency?: string
  rows: readonly AblationRow[]
}

const ABLATION_DATASETS: readonly AblationDataset[] = [
  {
    id: 'blind-holdout',
    title: 'Untouched 30-case blind holdout',
    subtitle: '20 scam, 10 benign · caller detection',
    latency: '0.78 ms/call',
    rows: [
      { model: 'Rules only', recall: '80.0%', falseAlarm: '0.0%', f1: '88.9%' },
      {
        model: 'Tiny ML only',
        recall: '60.0%',
        falseAlarm: '10.0%',
        f1: '72.7%',
      },
      {
        model: 'Hybrid (active)',
        recall: '85.0%',
        falseAlarm: '0.0%',
        f1: '91.9%',
        isActive: true,
        latency: '0.78 ms/call',
      },
    ],
  },
  {
    id: 'scam-dialogue-turns',
    title: 'Public phone corpus — short turns',
    subtitle: 'BothBosu/scam-dialogue · Apache-2.0 · locked 15% test · n = 865',
    latency: '0.74 ms/call',
    rows: [
      { model: 'Rules only', recall: '41.3%', falseAlarm: '9.9%', f1: '56.1%' },
      {
        model: 'Tiny ML only',
        recall: '94.3%',
        falseAlarm: '1.9%',
        f1: '96.5%',
      },
      {
        model: 'Hybrid (active)',
        recall: '83.6%',
        falseAlarm: '10.2%',
        f1: '88.2%',
        isActive: true,
        latency: '0.74 ms/call',
      },
    ],
  },
  {
    id: 'scam-dialogue-calls',
    title: 'Public phone corpus — full calls',
    subtitle: 'BothBosu/scam-dialogue · locked 15% test · n = 239',
    rows: [
      {
        model: 'Rules only',
        recall: '85.8%',
        falseAlarm: '30.3%',
        f1: '79.5%',
      },
      {
        model: 'Tiny ML only',
        recall: '100.0%',
        falseAlarm: '0.0%',
        f1: '100.0%',
      },
      {
        model: 'Hybrid (active)',
        recall: '93.3%',
        falseAlarm: '30.3%',
        f1: '83.6%',
        isActive: true,
      },
    ],
  },
  {
    id: 'india-sms',
    title: 'Public Indian telecom SMS',
    subtitle:
      'junioralive/india-spam-sms-classification · MIT · locked 15% test · n = 309',
    rows: [
      { model: 'Rules only', recall: '2.7%', falseAlarm: '0.5%', f1: '5.3%' },
      {
        model: 'Tiny ML only',
        recall: '94.5%',
        falseAlarm: '2.0%',
        f1: '95.4%',
      },
      {
        model: 'Hybrid (active)',
        recall: '67.3%',
        falseAlarm: '0.5%',
        f1: '80.0%',
        isActive: true,
      },
    ],
  },
  {
    id: 'adversarial-stress',
    title: 'Adversarial EN / Hinglish / Hindi stress test',
    subtitle: '80 subtle calls with scam-word benign lookalikes',
    rows: [
      {
        model: 'Rules only',
        recall: '57.5%',
        falseAlarm: '47.5%',
        f1: '56.1%',
      },
      {
        model: 'Tiny ML only',
        recall: '32.5%',
        falseAlarm: '30.0%',
        f1: '40.0%',
      },
      {
        model: 'Hybrid (active)',
        recall: '67.5%',
        falseAlarm: '50.0%',
        f1: '62.1%',
        isActive: true,
      },
    ],
  },
]

const METHODOLOGY_NOTES = [
  'BothBosu/scam-dialogue is an LLM-generated open corpus (Apache-2.0), not recorded human audio; india-spam-sms-classification (MIT) covers real Indian telecom SMS, not phone calls.',
  'Neither public training set includes Devanagari script, so Hindi-script calls rely strictly on Layer-1 clause rules (60.0% recall / 30.0% false alarm on the Devanagari stress slice; Tiny ML 0.0%).',
  'All training and threshold calibration ran strictly on the 70/15 train/val splits; all 5 test sets above stayed locked and untouched.',
]

export function AblationTable() {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h4 className="text-[15px] font-semibold text-[var(--text-primary)]">
            Rules vs. Tiny ML vs. Hybrid ablation
          </h4>
          <p className="mt-1 font-coaching text-[13.5px] leading-relaxed text-[var(--text-secondary)] tabular-nums">
            ~40 KB raw / 14 KB gzip int8 char+word n-gram logistic regression
            fused with Layer-1 clause rules · &lt; 1 ms/call in-browser · zero
            external APIs
          </p>
        </div>
      </div>

      <div className="space-y-3">
        {ABLATION_DATASETS.map((dataset) => (
          <div
            key={dataset.id}
            className="rounded-[18px] bg-[var(--bg-canvas)] p-4 space-y-2.5"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[14px] font-semibold text-[var(--text-primary)]">
                  {dataset.title}
                </p>
                <p className="mt-0.5 font-coaching text-[12.5px] leading-snug text-[var(--text-secondary)] tabular-nums">
                  {dataset.subtitle}
                </p>
              </div>
              {dataset.latency ? (
                <span className="shrink-0 inline-flex items-center rounded-full bg-[var(--bg-pill)] px-2.5 py-0.5 text-[11.5px] font-semibold text-[var(--text-secondary)] tabular-nums">
                  {dataset.latency}
                </span>
              ) : null}
            </div>

            <div className="hidden sm:grid sm:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,0.8fr))] gap-2 px-3 text-[11.5px] font-semibold text-[var(--text-secondary)]">
              <span>Model</span>
              <span className="text-right">Recall</span>
              <span className="text-right">False alarm</span>
              <span className="text-right">F1</span>
            </div>

            <div className="flex flex-col gap-2">
              {dataset.rows.map((row) => (
                <div
                  key={row.model}
                  className={`rounded-[14px] px-3 py-2.5 grid grid-cols-1 sm:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,0.8fr))] gap-2 sm:items-center tabular-nums ${
                    row.isActive
                      ? 'bg-[var(--blue-container)] text-[var(--blue-ink)] font-semibold'
                      : 'bg-[var(--bg-pill)] text-[var(--text-primary)]'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="text-[13px] font-semibold">
                      {row.model}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 sm:contents text-[12.5px]">
                    <div className="sm:text-right">
                      <span className="block sm:hidden text-[11px] opacity-75">
                        Recall
                      </span>
                      <span className="tabular-nums">{row.recall}</span>
                    </div>
                    <div className="sm:text-right">
                      <span className="block sm:hidden text-[11px] opacity-75">
                        False alarm
                      </span>
                      <span className="tabular-nums">{row.falseAlarm}</span>
                    </div>
                    <div className="sm:text-right">
                      <span className="block sm:hidden text-[11px] opacity-75">
                        F1
                      </span>
                      <span className="tabular-nums">{row.f1}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      <ul className="space-y-2 rounded-[18px] bg-[var(--bg-pill)] px-4 py-3.5 font-coaching text-[13px] leading-relaxed text-[var(--text-secondary)]">
        {METHODOLOGY_NOTES.map((note) => (
          <li key={note} className="flex items-start gap-2.5">
            <span
              aria-hidden="true"
              className="mt-[8px] h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--blue-solid)]"
            />
            <span className="tabular-nums">{note}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
