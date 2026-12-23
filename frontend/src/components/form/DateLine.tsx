import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import Collapse from '../track/Collapse';
import { DIM, FAINT } from '../forge/workshop';

const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const MONTHS = Array.from({ length: 12 }, (_, month) => new Date(2026, month, 15).toLocaleDateString('de-DE', { month: 'short' }));
const pad = (value: number) => String(value).padStart(2, '0');
const isoOf = (year: number, month: number, day: number) => `${year}-${pad(month + 1)}-${pad(day)}`;
const written = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' });

/**
 * A date as one line of a form. It unfolds its own calendar right underneath instead of the phone's date dialog;
 * the name of the month leads to all months of the year.
 */
export default function DateLine({ label, value, onChange, min, max, empty = 'Wählen', clearLabel }: {
  label: string;
  /** ISO date, or '' for none. */
  value: string;
  onChange: (value: string) => void;
  min?: string;
  max?: string;
  empty?: string;
  /** Lets the date be taken away again. */
  clearLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const today = new Date().toLocaleDateString('sv-SE');
  const [shown, setShown] = useState(() => { const [year, month] = (value || today).split('-').map(Number); return { year, month: month - 1 }; });
  const [from, setFrom] = useState(0);
  const [picking, setPicking] = useState<'day' | 'month'>('day');
  const step = (by: 1 | -1) => {
    setFrom(by);
    setShown(({ year, month }) => {
      if (picking === 'month') return { year: year + by, month };
      const next = new Date(year, month + by, 1);
      return { year: next.getFullYear(), month: next.getMonth() };
    });
  };
  const out = (iso: string) => (min !== undefined && iso < min) || (max !== undefined && iso > max);
  const lead = (new Date(shown.year, shown.month, 1).getDay() + 6) % 7;
  const days = new Date(shown.year, shown.month + 1, 0).getDate();
  const arrow = 'tap hit relative flex h-10 w-10 items-center justify-center rounded-full';
  const arrowStyle = { color: '#ffb35c', background: 'rgba(255,154,60,0.09)' };

  return <div>
    <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} data-open={open || undefined} className="form-line w-full text-left">
      <span className="form-label">{label}</span>
      <span className="form-value forge-number text-[16px]" style={value ? undefined : { color: FAINT }}>{value ? written(value) : empty}</span>
    </button>
    <Collapse open={open}><div className="px-3 pb-3 pt-1" data-sheet-nodrag>
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => step(-1)} aria-label={picking === 'month' ? 'Vorheriges Jahr' : 'Vorheriger Monat'} className={arrow} style={arrowStyle}><ChevronLeft size={18} /></button>
        <button type="button" onClick={() => setPicking(picking === 'day' ? 'month' : 'day')} aria-expanded={picking === 'month'} className="tap h-10 min-w-0 flex-1 rounded-full text-[14.5px] font-semibold">
          {picking === 'month' ? shown.year : new Date(shown.year, shown.month, 15).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })}
        </button>
        <button type="button" onClick={() => step(1)} aria-label={picking === 'month' ? 'Nächstes Jahr' : 'Nächster Monat'} className={arrow} style={arrowStyle}><ChevronRight size={18} /></button>
      </div>
      {/* Always six weeks high, so the form underneath stays where it is while leafing. */}
      <div className="relative mt-2 h-[258px]">
        <div key={`${picking}-${shown.year}-${picking === 'day' ? shown.month : ''}`} className="month-in absolute inset-0" style={{ '--from': `${from * 22}px` } as React.CSSProperties}>
          {picking === 'month' ? <div className="grid h-full grid-cols-3 gap-2 py-1">{MONTHS.map((name, month) => {
            const none = out(isoOf(shown.year, month, 28)) && out(isoOf(shown.year, month, 1));
            return <button key={name} type="button" disabled={none} data-on={value.startsWith(`${shown.year}-${pad(month + 1)}`) || undefined} onClick={() => { setFrom(0); setShown({ ...shown, month }); setPicking('day'); }} className="tap form-day !h-auto text-[14px]">{name}</button>;
          })}</div> : <div className="grid grid-cols-7 gap-y-0.5 text-center">
            {WEEKDAYS.map((name) => <span key={name} className="flex h-6 items-center justify-center text-[11px]" style={{ color: DIM }}>{name}</span>)}
            {Array.from({ length: lead }, (_, index) => <span key={`lead-${index}`} />)}
            {Array.from({ length: days }, (_, index) => {
              const iso = isoOf(shown.year, shown.month, index + 1);
              return <button key={iso} type="button" disabled={out(iso)} data-on={iso === value || undefined} data-today={iso === today || undefined} aria-label={written(iso)} aria-pressed={iso === value}
                onClick={() => { onChange(iso); setOpen(false); }} className="tap form-day">{index + 1}</button>;
            })}
          </div>}
        </div>
      </div>
      {clearLabel && value && <button type="button" onClick={() => { onChange(''); setOpen(false); }} className="tap mx-auto mt-1 flex h-9 items-center rounded-full px-4 text-[12.5px]" style={{ color: DIM }}>{clearLabel}</button>}
    </div></Collapse>
  </div>;
}
