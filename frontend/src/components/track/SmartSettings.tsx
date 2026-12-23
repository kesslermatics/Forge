import { ChevronDown, Minus, Plus, Scale } from 'lucide-react';
import type { SmartTrackSettings } from '../../api/api';
import { haptic } from '../navigation';
import Collapse from './Collapse';
import { DEFAULT_SETTINGS } from './useSmartTrack';
import { BORDER, DIM, GOLD_METAL, MIN_KCAL_STEPS, ON_GOLD, SAND, TEXT, minKcalStep } from './trackUtils';

const WEIGH_LABEL: Record<SmartTrackSettings['weigh_state'], string> = { raw: 'Roh gewogen', cooked: 'Gekocht gewogen' };

/** What the recognition assumes, as a quiet chip that opens. */
export default function SmartSettings({ settings, open, onToggle, onChange }: {
  settings: SmartTrackSettings | null;
  open: boolean;
  onToggle: () => void;
  onChange: (next: SmartTrackSettings) => void;
}) {
  const current = settings ?? DEFAULT_SETTINGS;
  const stepMinKcal = (direction: 1 | -1) => {
    const next = minKcalStep(current.min_kcal, direction);
    if (next !== current.min_kcal) onChange({ ...current, min_kcal: next });
  };
  return <div>
    <button type="button" onClick={() => { haptic('tap'); onToggle(); }} aria-expanded={open} aria-label={`Einstellungen: ${WEIGH_LABEL[current.weigh_state]}${current.min_kcal ? `, unter ${current.min_kcal} kcal weglassen` : ''}`}
      className="tap hit relative flex h-8 max-w-full items-center gap-1.5 rounded-full pl-2.5 pr-2 text-[12px] font-medium"
      style={{ color: DIM, background: 'rgba(255,247,235,0.05)', opacity: settings ? 1 : 0, transition: 'opacity 0.2s, transform 0.16s cubic-bezier(0.23, 1, 0.32, 1)' }}>
      <Scale size={13} className="shrink-0" style={{ color: SAND }} />
      <span className="truncate">{WEIGH_LABEL[current.weigh_state]}{current.min_kcal ? ` · ohne alles unter ${current.min_kcal} kcal` : ''}</span>
      <ChevronDown size={13} className="shrink-0" style={{ transform: open ? 'rotate(180deg)' : undefined, transition: 'transform 0.2s cubic-bezier(0.23, 1, 0.32, 1)' }} />
    </button>
    <Collapse open={open}>
      <div className="mt-2.5 rounded-2xl p-3.5" style={{ background: 'rgba(255,247,235,0.03)', border: `1px solid ${BORDER}` }}>
        <p className="text-[12.5px] font-medium" style={{ color: TEXT }}>Grammangaben bei Reis, Nudeln, Kartoffeln, Fleisch & Co.</p>
        <p className="mt-0.5 text-[11.5px] leading-snug" style={{ color: DIM }}>Gilt, wenn du keinen Zustand dazuschreibst. „200 g Reis gekocht“ geht immer vor.</p>
        <div className="mt-2.5 grid grid-cols-2 gap-1 rounded-xl p-1" role="radiogroup" aria-label="Standard-Zustand" style={{ background: 'rgba(0,0,0,0.2)' }}>
          {(['raw', 'cooked'] as const).map((value) => {
            const active = current.weigh_state === value;
            return <button key={value} type="button" role="radio" aria-checked={active} disabled={!settings}
              onClick={() => { if (!active) onChange({ ...current, weigh_state: value }); }}
              className="tap h-10 rounded-lg text-[12.5px] font-semibold disabled:opacity-40 relative hit"
              style={active ? { color: ON_GOLD, background: GOLD_METAL } : { color: DIM }}>{WEIGH_LABEL[value]}</button>;
          })}
        </div>
        <div className="mt-3.5 flex items-center gap-3 pt-3.5" style={{ borderTop: '1px solid rgba(255,247,235,0.06)' }}>
          <div className="min-w-0 flex-1">
            <p className="text-[12.5px] font-medium" style={{ color: TEXT }}>Kleinigkeiten weglassen</p>
            <p className="mt-0.5 text-[11.5px] leading-snug" style={{ color: DIM }}>Zum Beispiel Salz und Gewürze aus einem Rezept. Du kannst sie in der Liste doch hinzufügen.</p>
          </div>
          <div className="flex shrink-0 items-center rounded-xl" style={{ background: 'rgba(0,0,0,0.2)' }}>
            <button type="button" onClick={() => stepMinKcal(-1)} disabled={!settings || current.min_kcal <= 0} aria-label="Grenze senken"
              className="tap hit relative flex h-10 w-10 items-center justify-center rounded-xl disabled:opacity-25" style={{ color: SAND }}><Minus size={15} /></button>
            <span className="w-[58px] text-center text-[13px] font-semibold tabular-nums" style={{ color: current.min_kcal ? TEXT : DIM }} aria-live="polite">
              {current.min_kcal ? `${current.min_kcal} kcal` : 'Aus'}
            </span>
            <button type="button" onClick={() => stepMinKcal(1)} disabled={!settings || current.min_kcal >= MIN_KCAL_STEPS[MIN_KCAL_STEPS.length - 1]} aria-label="Grenze erhöhen"
              className="tap hit relative flex h-10 w-10 items-center justify-center rounded-xl disabled:opacity-25" style={{ color: SAND }}><Plus size={15} /></button>
          </div>
        </div>
      </div>
    </Collapse>
  </div>;
}
