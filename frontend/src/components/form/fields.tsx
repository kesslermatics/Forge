import { useId } from 'react';
import type { InputHTMLAttributes, ReactNode } from 'react';
import { Check } from 'lucide-react';
import { DIM, EMBER, FAINT, HOT, TEXT } from '../forge/workshop';

/** Lines that belong together: a small heading, one card, an explanation underneath. */
export function Group({ title, aside, hint, children, plain = false }: { title?: string; aside?: ReactNode; hint?: ReactNode; children: ReactNode; /** Without the card, for tiles and the like. */ plain?: boolean }) {
  const id = useId();
  return <section aria-labelledby={title ? id : undefined}>
    {title && <div className="mb-2 flex items-end justify-between gap-3 px-1"><h3 id={id} className="text-[13px] font-semibold" style={{ color: `var(--form-accent, ${EMBER})` }}>{title}</h3>{aside}</div>}
    {plain ? children : <div className="form-card">{children}</div>}
    {hint && <p className="mt-2 px-1 text-[12px] leading-relaxed" style={{ color: FAINT }}>{hint}</p>}
  </section>;
}

/** The name of the thing: written large, as it will be read later. */
export function TitleInput({ value, onChange, placeholder, label, maxLength = 255, autoFocus = false }: { value: string; onChange: (value: string) => void; placeholder: string; label: string; maxLength?: number; autoFocus?: boolean }) {
  return <label className="form-title">
    <span className="sr-only">{label}</span>
    <input value={value} onChange={(event) => onChange(event.target.value)} maxLength={maxLength} placeholder={placeholder} data-autofocus={autoFocus || undefined} className="forge-display" enterKeyHint="done" autoComplete="off" />
  </label>;
}

type LineInput = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'className'> & { label: string; value: string; onChange: (value: string) => void };

/** One line: what it is on the left, what it says on the right. The whole line leads into the field. */
export function TextLine({ label, value, onChange, ...rest }: LineInput) {
  return <label className="form-line"><span className="form-label">{label}</span>
    <input {...rest} value={value} onChange={(event) => onChange(event.target.value)} className="form-value" /></label>;
}

/** The same for a number, with its unit behind it. */
export function NumberLine({ label, unit, value, onChange, ...rest }: LineInput & { unit?: string }) {
  return <label className="form-line"><span className="form-label">{label}</span>
    <input inputMode="decimal" autoComplete="off" {...rest} value={value} onChange={(event) => onChange(event.target.value)} className="form-value forge-number text-[18px]" />
    {unit && <span className="form-unit">{unit}</span>}</label>;
}

/** Longer words. It grows with them. */
export function Area({ label, value, onChange, onBlur, placeholder, maxLength, rows = 2 }: { label: string; value: string; onChange: (value: string) => void; onBlur?: () => void; placeholder?: string; maxLength?: number; rows?: number }) {
  return <div className="form-card"><textarea aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} onBlur={onBlur} placeholder={placeholder} maxLength={maxLength} rows={rows} className="form-area" /></div>;
}

/** Two to four short choices next to each other; the mark slides to the chosen one. */
export function Segment<T extends string>({ label, options, value, onChange, small = false, tone }: { label: string; options: readonly { value: T; label: string }[]; value: T | null; onChange: (value: T) => void; /** Inside a line. */ small?: boolean; /** `steel` next to photos, so skin tones look true. */ tone?: 'steel' }) {
  const index = options.findIndex((option) => option.value === value);
  return <div role="radiogroup" aria-label={label} data-small={small || undefined} data-tone={tone} className="form-segment" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
    <span aria-hidden="true" className="form-thumb" style={{ width: `calc((100% - ${small ? 6 : 8}px) / ${options.length})`, transform: `translateX(${Math.max(0, index) * 100}%)`, opacity: index < 0 ? 0 : 1 }} />
    {options.map((option) => <button key={option.value} type="button" role="radio" aria-checked={option.value === value} onClick={() => onChange(option.value)} className="tap hit">{option.label}</button>)}
  </div>;
}

/** One choice of a few, as tiles with an icon or a short explanation; `several` lets more than one be on. */
export function Tile({ on, onClick, icon, label, hint, disabled = false, several = false, small = false }: { on: boolean; onClick: () => void; icon?: ReactNode; label: string; hint?: string; disabled?: boolean; several?: boolean; small?: boolean }) {
  return <button type="button" onClick={onClick} disabled={disabled} aria-pressed={on} data-on={on || undefined} data-small={small || undefined} className="tap form-tile">
    {icon}
    <span className="min-w-0 flex-1"><span className={`block ${hint ? '' : 'truncate'}`}>{label}</span>{hint && <span className="mt-0.5 block text-[11.5px] font-normal leading-snug" style={{ color: DIM }}>{hint}</span>}</span>
    {several && <Tick on={on} />}
  </button>;
}

export function Tick({ on }: { on: boolean }) {
  return <span aria-hidden="true" className="form-tick" data-on={on || undefined}><Check size={13} strokeWidth={3} /></span>;
}

/** A choice from a longer list, line by line. `single`: exactly one is chosen. */
export function PickLine({ on, onClick, label, detail, icon, single = false }: { on: boolean; onClick: () => void; label: string; detail?: string; icon?: ReactNode; single?: boolean }) {
  return <button type="button" role={single ? 'radio' : 'checkbox'} aria-checked={on} onClick={onClick} className="form-line w-full text-left" data-on={on || undefined}>
    {icon}
    <span className="min-w-0 flex-1"><span className="block truncate text-[14px]" style={{ color: on ? HOT : TEXT }}>{label}</span>{detail && <span className="block truncate text-[11.5px]" style={{ color: DIM }}>{detail}</span>}</span>
    <Tick on={on} />
  </button>;
}

/** On or off, at once: the whole line switches. The words below say what it does right now. */
export function SwitchLine({ on, onChange, label, hint, disabled = false }: { on: boolean; onChange: (on: boolean) => void; label: string; hint?: string; disabled?: boolean }) {
  return <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={() => onChange(!on)} className="form-line w-full text-left disabled:opacity-50">
    <span className="min-w-0 flex-1 py-1.5"><span className="block text-[14.5px] leading-snug" style={{ color: TEXT }}>{label}</span>{hint && <span className="mt-1 block text-[12px] leading-relaxed" style={{ color: FAINT }}>{hint}</span>}</span>
    <span aria-hidden="true" className="form-switch" data-on={on || undefined} />
  </button>;
}
