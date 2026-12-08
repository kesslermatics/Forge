import { useEffect, useState } from 'react';
import { Calculator, Loader2 } from 'lucide-react';
import ForgeSheet from '../ForgeSheet';
import { getFeuerprobeLine } from '../../api/api';
import type { FpLine, FpLineDetail } from '../../api/api';
import { DIM, FAINT, LINE, ME, RIVAL, STATUS_COLOR, STATUS_LABEL, TEXT, clock, de, shortDay, signed } from './theme';

const INPUT_LABEL: Record<string, string> = {
  sets: 'Sätze', week: 'Woche ab', exercise: 'Übung', best_set: 'Bester Satz', e1rm: 'e1RM', base: 'bisheriger Bestwert', delta_pct: 'Steigerung %',
  training_day: 'Einheit Nr.', n_month: 'schon im Monat', gap_days: 'Tage seit letztem Mal', entries: 'Einträge', kcal: 'kcal', goal: 'Ziel',
  deviation_pct: 'Abweichung %', phase: 'Phase', d: 'D', tdee: 'Verbrauch', in_band: 'im Band', protein: 'Protein g', counted_goal: 'Ziel zählt als',
  body_kg: 'Körpergewicht', streak: 'Serie', kg: 'kg', required: 'Soll kg/Woche', actual: 'Ist kg/Woche', sigma: 'σ', q: 'q', t: 'T', c: 'c',
  trend_kg: 'Trendgewicht', start_kg: 'Start', target_kg: 'Ziel', share_pct: 'geschafft %', area: 'Bereich', template: 'Vorlage', done: 'erfüllt',
  lane: 'Bahn', rel: 'relative Kraft', rival_rel: 'gegen', card: 'Kategorie', level: 'Stufe', evidence: 'Belege', would_be: 'wäre gewesen',
};
const SKIP = new Set(['muscles', 'confirm_on']);

function show(value: unknown): string {
  if (typeof value === 'number') return de(value, Number.isInteger(value) ? 0 : 2);
  if (typeof value === 'boolean') return value ? 'ja' : 'nein';
  if (Array.isArray(value)) return value.length ? value.join(', ') : 'keine';
  return String(value ?? '–');
}

/** One Zunftbuch line opened: inputs, calculation, reason, run, and every line of the same key. */
export default function LineSheet({ line, onClose, onExplain }: { line: FpLine; onClose: () => void; onExplain: (line: FpLine) => void }) {
  const [detail, setDetail] = useState<FpLineDetail | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => { getFeuerprobeLine(line.nr).then(setDetail).catch(() => setFailed(true)); }, [line.nr]);
  const color = line.own ? ME : RIVAL;
  const inputs = Object.entries(line.inputs)
    .filter(([key, value]) => !SKIP.has(key) && value !== null && value !== undefined && (typeof value !== 'object' || Array.isArray(value)));
  const muscles = Array.isArray(line.inputs.muscles) ? line.inputs.muscles as { muscle: string; sets: number; from: number; to: number; funken: number }[] : [];

  return <ForgeSheet label={`Zunftbuch Zeile ${line.nr}`} onClose={onClose}>
    <div className="space-y-4 pb-[env(safe-area-inset-bottom,0px)]">
      <div>
        <p className="forge-number text-[12px]" style={{ color: FAINT }}>#{line.nr} · {shortDay(line.day)} · {clock(line.at)} · {line.label}</p>
        <h2 className="mt-1 text-[18px] font-semibold leading-snug" style={{ color: TEXT }}>{line.title}</h2>
        <p className="mt-1 flex items-center gap-2 text-[13px]">
          <span style={{ color }}>{line.name}</span>
          <span className="forge-number text-[18px]" style={{ color: line.funken < 0 ? '#fca5a5' : TEXT }}>{signed(line.funken, 1)}</span>
          <span className="rounded-full px-2 py-0.5 text-[11px] font-semibold" style={{ color: STATUS_COLOR[line.status], border: `1px solid ${STATUS_COLOR[line.status]}55` }}>{STATUS_LABEL[line.status]}</span>
          {line.flags.filter((f) => f !== 'ausgesetzt').map((flag) => <span key={flag} className="rounded-full px-2 py-0.5 text-[11px]" style={{ color: DIM, border: `1px solid ${LINE}` }}>{flag}</span>)}
        </p>
      </div>
      <Part title="Rechnung"><p className="text-[14px] leading-relaxed tabular-nums" style={{ color: TEXT }}>{line.calc || '–'}</p></Part>
      <Part title="Begründung"><p className="text-[13.5px] leading-relaxed" style={{ color: DIM }}>{line.reason || '–'}</p></Part>
      {muscles.length > 0 && <Part title="Muskeln">
        <ul className="space-y-1 text-[13px]" style={{ color: DIM }}>{muscles.map((item) => <li key={item.muscle} className="flex justify-between gap-3"><span>{item.muscle}: {de(item.from, 1)} → {de(item.to, 1)} Sätze</span><span className="forge-number" style={{ color: TEXT }}>{de(item.funken, 1)}</span></li>)}</ul>
      </Part>}
      {inputs.length > 0 && <Part title="Eingaben">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-[12.5px]">{inputs.map(([key, value]) => <div key={key} className="flex justify-between gap-2" style={{ borderBottom: `1px solid ${LINE}` }}>
          <dt style={{ color: FAINT }}>{INPUT_LABEL[key] ?? key}</dt><dd className="forge-number truncate text-right" style={{ color: TEXT }}>{show(value)}</dd>
        </div>)}</dl>
        {!line.own && <p className="mt-1.5 text-[11.5px]" style={{ color: FAINT }}>Kalorien, Protein und Körpergewicht des Gegners bleiben verdeckt.</p>}
      </Part>}
      {line.llm && <Part title="Lauf"><p className="text-[12.5px]" style={{ color: DIM }}>Modell {line.llm.model ?? '?'} · Prompt {line.llm.prompt_version ?? '?'}{line.llm.appeal ? ' · nach Einspruch' : ''}</p></Part>}
      <Part title="Verlauf dieser Quelle">
        {!detail && !failed && <Loader2 size={16} className="animate-spin" style={{ color: DIM }} />}
        {failed && <p className="text-[12.5px]" style={{ color: '#fca5a5' }}>Verlauf konnte nicht geladen werden.</p>}
        {detail && <ul className="space-y-1 text-[12.5px]">
          {detail.history.map((item) => <li key={item.nr} className="flex items-baseline gap-2" style={{ color: item.nr === line.nr ? TEXT : DIM }}>
            <span className="forge-number w-12 shrink-0" style={{ color: FAINT }}>#{item.nr}</span>
            <span className="w-16 shrink-0">{item.kind}</span>
            <span className="min-w-0 flex-1 truncate">{item.reason}</span>
            <span className="forge-number shrink-0">{signed(item.funken, 1)}</span>
          </li>)}
          <li className="flex justify-between pt-1 font-semibold" style={{ color: TEXT, borderTop: `1px solid ${LINE}` }}><span>zählt jetzt</span><span className="forge-number">{de(detail.net, 1)}</span></li>
        </ul>}
      </Part>
      <button type="button" onClick={() => onExplain(line)} className="tap flex h-11 w-full items-center justify-center gap-2 rounded-2xl text-[14px] font-semibold" style={{ color: ME, background: 'rgba(255,154,60,0.1)', border: '1px solid rgba(255,154,60,0.2)' }}>
        <Calculator size={16} />Rechnung erklären
      </button>
    </div>
  </ForgeSheet>;
}

function Part({ title, children }: { title: string; children: React.ReactNode }) {
  return <section><h3 className="mb-1 text-[11.5px] font-semibold" style={{ color: ME }}>{title}</h3>{children}</section>;
}
