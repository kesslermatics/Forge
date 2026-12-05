import { Flame, Loader2 } from 'lucide-react';
import type { ForgeWeightIncrease } from '../../api/api';
import { ACCENT, DIM, FORGE_BUTTON, TEXT, formatKg } from './shared';

const load = (weight: number, reps: number | null) => `${formatKg(weight)} kg${reps ? ` × ${reps}` : ''}`;

/**
 * "Confirm increases" mode: right after the last warm-up (or before the first working set) the
 * coach asks whether today is the day for the heavier weight. Yes moves the open working sets to
 * it, no keeps last time's weight with one more rep.
 */
export default function IncreasePrompt({ increase, busy, onDecide }: {
  increase: ForgeWeightIncrease;
  busy: boolean;
  onDecide: (accept: boolean) => void;
}) {
  return <div role="group" aria-label="Mehr Gewicht?" className="forge-msg-in rounded-2xl p-3.5"
    style={{ background: 'linear-gradient(160deg, rgba(255,122,26,0.15), rgba(255,122,26,0.04))', border: '1px solid rgba(255,160,77,0.42)', boxShadow: '0 0 26px -12px rgba(255,140,40,0.7)' }}>
    <p className="flex items-center gap-2 text-[15px] font-semibold" style={{ color: TEXT }}>
      <Flame size={17} style={{ color: ACCENT }} />Bereit für {formatKg(increase.weight_kg)} kg?
    </p>
    <p className="mt-1 text-[12.5px] leading-snug" style={{ color: DIM }}>
      Coach schlägt <span className="forge-number" style={{ color: TEXT }}>{load(increase.weight_kg, increase.reps)}</span> vor · letztes Mal <span className="forge-number">{load(increase.from_weight_kg, increase.from_reps)}</span>
    </p>
    <div className="mt-3 flex gap-2">
      <button type="button" onClick={() => onDecide(true)} disabled={busy} className="tap flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl text-[13.5px] font-semibold disabled:opacity-60" style={FORGE_BUTTON}>
        {busy && <Loader2 size={14} className="animate-spin" />}Ja, {formatKg(increase.weight_kg)} kg
      </button>
      <button type="button" onClick={() => onDecide(false)} disabled={busy} className="tap h-11 flex-1 rounded-xl text-[13.5px] font-medium disabled:opacity-60" style={{ color: TEXT, background: 'rgba(255,247,235,0.06)' }}>
        Bei {formatKg(increase.from_weight_kg)} kg bleiben
      </button>
    </div>
  </div>;
}
