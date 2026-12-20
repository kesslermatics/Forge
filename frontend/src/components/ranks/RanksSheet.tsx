import { X } from 'lucide-react';
import type { RankOverview } from '../../api/api';
import ForgeSheet from '../ForgeSheet';
import Emblem from './Emblem';
import { TIER_COLOR } from './rankMath';

const TEXT = '#f2ece0'; const DIM = 'rgba(242,236,226,0.55)'; const FAINT = 'rgba(242,236,226,0.35)'; const BORDER = 'rgba(255,154,60,0.12)';

/** All ranks at a glance: the average rank on top, then every exercise from the strongest down, then those without. */
export default function RanksSheet({ data, onClose }: { data: RankOverview; onClose: () => void }) {
  const ranked = data.exercises.filter((row) => row.rank).sort((a, b) => (b.rank!.percent - a.rank!.percent));
  const without = data.exercises.filter((row) => !row.rank && row.reference);
  const overall = data.overall;
  return <ForgeSheet label="Deine Ränge" onClose={onClose} fullscreen>
    <header className="flex items-center justify-between gap-3 border-b px-4 py-3" style={{ borderColor: BORDER }}>
      <h2 className="forge-display text-[26px]" style={{ color: TEXT }}>Deine Ränge</h2>
      <button type="button" onClick={onClose} aria-label="Schließen" className="tap flex h-10 w-10 items-center justify-center rounded-full relative hit" style={{ color: DIM, background: 'rgba(255,247,235,0.06)' }}><X size={18} /></button>
    </header>
    <div className="flex-1 overflow-y-auto px-4 pb-8">
      {overall && <section className="flex items-center gap-4 py-5">
        <Emblem tier={overall.tier} step={overall.step} size={96} />
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em]" style={{ color: DIM }}>Gesamtrang</p>
          <p className="forge-display text-[32px] uppercase leading-none tracking-[0.04em]" style={{ color: TIER_COLOR[overall.tier] }}>{overall.label}</p>
          <p className="mt-1.5 text-[13px] leading-snug" style={{ color: DIM }}>
            Im Schnitt stärker als {Math.round(overall.percent)} % · aus {overall.count} {overall.count === 1 ? 'Übung' : 'Übungen'}
          </p>
        </div>
      </section>}
      {!overall && <p className="py-6 text-[14px]" style={{ color: DIM }}>
        {data.mapping_pending ? 'Deine Übungen werden gerade eingeordnet. Schau gleich noch mal rein.' : 'Noch kein Rang. Trainier eine Hantelübung mit 1 bis 12 Wiederholungen, dann bekommst du deinen ersten.'}
      </p>}

      {ranked.length > 0 && <ul className="divide-y" style={{ borderColor: 'rgba(255,247,235,0.06)' }}>
        {ranked.map((row) => <li key={row.exercise_id} className="flex items-center gap-3 py-2.5" style={{ borderColor: 'rgba(255,247,235,0.06)' }}>
          <Emblem tier={row.rank!.tier} step={row.rank!.step} size={44} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14.5px]" style={{ color: TEXT }}>{row.name}</p>
            <p className="truncate text-[12px]" style={{ color: FAINT }}>
              {row.best ? `${row.best.weight.toLocaleString('de-DE')} kg × ${row.best.reps}` : ''}{row.approximate && row.reference_name ? ` · gemessen wie ${row.reference_name}` : ''}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-[13.5px] font-semibold" style={{ color: TIER_COLOR[row.rank!.tier] }}>{row.rank!.label}</p>
            <p className="text-[11.5px]" style={{ color: DIM }}>{Math.round(row.rank!.percent)} %</p>
          </div>
        </li>)}
      </ul>}

      {without.length > 0 && <section className="mt-6">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em]" style={{ color: FAINT }}>Ohne Rang</p>
        <ul className="mt-2 space-y-2">
          {without.map((row) => <li key={row.exercise_id} className="text-[12.5px] leading-snug">
            <span style={{ color: DIM }}>{row.name}</span><span style={{ color: FAINT }}> · {row.reason}</span>
          </li>)}
        </ul>
      </section>}

      <p className="mt-6 text-[11.5px] leading-relaxed" style={{ color: FAINT }}>
        Beste geschätzte 1RM der letzten 8 Wochen, verglichen mit {data.sex === 'w' ? 'Frauen' : 'Männern'} bei {data.bodyweight ? `${data.bodyweight.toLocaleString('de-DE')} kg` : 'deinem'} Körpergewicht (7-Tage-Schnitt). {data.comparison}
      </p>
    </div>
  </ForgeSheet>;
}
