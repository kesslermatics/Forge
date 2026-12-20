import { useEffect, useRef, useState } from 'react';
import { Minus, Plus, Scale, Sparkles } from 'lucide-react';
import { getSmartTrackSettings, updateSmartTrackSettings, type SmartTrackSettings } from '../../api/api';
import { DIM, EMBER, FAINT, TEXT } from '../forge/workshop';
import { MIN_KCAL_STEPS, minKcalStep } from '../track/trackUtils';
import { LINE, Section } from './ui';

const SAVE_DELAY_MS = 500;

/**
 * The settings of text, photo and Crave tracking, also reachable in the text sheet ("Einstellungen").
 * Shown at once, saved shortly after the last tap; a failure puts the stored value back.
 */
export default function TrackingSection({ onError }: { onError: (message: string) => void }) {
  const [settings, setSettings] = useState<SmartTrackSettings | null>(null);
  const saved = useRef<SmartTrackSettings | null>(null);
  const pending = useRef<SmartTrackSettings | null>(null);
  const timer = useRef(0);
  const chain = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    let active = true;
    getSmartTrackSettings().then((value) => { if (active) { saved.current = value; setSettings(value); } }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  // Leaving the page right after a tap still stores it.
  useEffect(() => () => {
    window.clearTimeout(timer.current);
    const next = pending.current;
    if (next) void chain.current.then(() => updateSmartTrackSettings(next)).catch(() => undefined);
  }, []);

  const change = (next: SmartTrackSettings) => {
    setSettings(next);
    pending.current = next;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const value = pending.current;
      pending.current = null;
      if (!value) return;
      chain.current = chain.current.then(() => updateSmartTrackSettings(value)).then((stored) => { saved.current = stored; }).catch(() => {
        if (!pending.current && saved.current) setSettings(saved.current);
        onError('Die Einstellung konnte nicht gespeichert werden.');
      });
    }, SAVE_DELAY_MS);
  };

  const floor = settings?.min_kcal ?? 0;
  const max = MIN_KCAL_STEPS[MIN_KCAL_STEPS.length - 1];
  const stepButton = 'tap flex h-8 w-8 items-center justify-center rounded-[10px] disabled:opacity-25';

  return <Section title="Ernährung tracken">
    <div className="px-4 py-3.5">
      <div className="flex items-center gap-3">
        <span className="shrink-0" style={{ color: EMBER }}><Sparkles size={18} /></span>
        <span className="min-w-0 flex-1 text-[14.5px]" style={{ color: TEXT }}>Kleinigkeiten weglassen</span>
        <span className="flex shrink-0 items-center gap-0.5 rounded-xl p-0.5" style={{ background: 'rgba(255,247,235,0.06)' }}>
          <button type="button" onClick={() => change({ ...settings!, min_kcal: minKcalStep(floor, -1) })} disabled={!settings || floor <= 0}
            aria-label="Grenze senken" className={stepButton} style={{ color: EMBER }}><Minus size={15} /></button>
          <span className="w-[62px] text-center text-[12.5px] font-semibold tabular-nums" style={{ color: floor ? TEXT : DIM }} aria-live="polite">
            {settings ? (floor ? `${floor} kcal` : 'Aus') : '…'}
          </span>
          <button type="button" onClick={() => change({ ...settings!, min_kcal: minKcalStep(floor, 1) })} disabled={!settings || floor >= max}
            aria-label="Grenze erhöhen" className={stepButton} style={{ color: EMBER }}><Plus size={15} /></button>
        </span>
      </div>
      <p className="mt-2 pl-[30px] text-[12px] leading-snug" style={{ color: FAINT }}>
        {floor
          ? `Beim Tracken per Text, Foto und aus Crave kommt alles unter ${floor} kcal nicht in die Liste, z. B. Salz und Gewürze. Du siehst es dort und kannst es doch hinzufügen.`
          : 'Beim Tracken per Text, Foto und aus Crave kommt alles in die Liste, auch Salz und Gewürze. Stell eine Grenze ein, z. B. 10 kcal, um Kleinigkeiten wegzulassen.'}
      </p>
    </div>
    <div className="px-4 py-3.5" style={{ borderTop: `1px solid ${LINE}` }}>
      <div className="flex items-center gap-3">
        <span className="shrink-0" style={{ color: EMBER }}><Scale size={18} /></span>
        <span className="min-w-0 flex-1 text-[14.5px]" style={{ color: TEXT }}>Grammangaben</span>
        <span className="grid shrink-0 grid-cols-2 gap-0.5 rounded-xl p-0.5" role="radiogroup" aria-label="Grammangaben" style={{ background: 'rgba(255,247,235,0.06)' }}>
          {([['raw', 'Roh'], ['cooked', 'Gekocht']] as const).map(([value, label]) => {
            const active = settings?.weigh_state === value;
            return <button key={value} type="button" role="radio" aria-checked={active} disabled={!settings}
              onClick={() => { if (settings && !active) change({ ...settings, weigh_state: value }); }}
              className="tap h-8 rounded-[10px] px-3 text-[12.5px] font-semibold disabled:opacity-40 relative hit" style={active ? { color: '#1d0f03', background: EMBER } : { color: DIM }}>{label}</button>;
          })}
        </span>
      </div>
      <p className="mt-2 pl-[30px] text-[12px] leading-snug" style={{ color: FAINT }}>
        Was „200 g Reis“ ohne Zustand meint, bei Reis, Nudeln, Kartoffeln, Fleisch & Co. „200 g Reis gekocht“ geht immer vor.
      </p>
    </div>
  </Section>;
}
