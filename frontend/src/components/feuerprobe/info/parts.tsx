import { Children, createContext, useContext, useId, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { DIM, FAINT, LINE, ME, TEXT } from '../theme';

/**
 * School-board maths: every symbol has its colour and a legend line "steht für …", a tap on a symbol
 * lights up its legend line. Terms appear one after another; with reduced motion they simply stand there.
 */

const SYMBOL_COLORS = ['#ffb35c', '#7fc4ff', '#8fe0b5', '#f0a6ff', '#ffd97a', '#ff8f8f', '#b9c2ff'];

const Highlight = createContext<{ active: string | null; toggle: (key: string) => void; colors: Record<string, string> }>({
  active: null, toggle: () => undefined, colors: {},
});

export interface LegendItem { key: string; symbol: ReactNode; text: ReactNode }

/** A formula with its legend. Children are the terms; each top-level child fades in after the previous. */
export function Formula({ legend, children, label }: { legend: LegendItem[]; children: ReactNode; label: string }) {
  const [active, setActive] = useState<string | null>(null);
  const colors = useMemo(() => Object.fromEntries(legend.map((item, index) => [item.key, SYMBOL_COLORS[index % SYMBOL_COLORS.length]])), [legend]);
  const terms = Children.toArray(children);
  return <Highlight.Provider value={{ active, toggle: (key) => setActive((current) => (current === key ? null : key)), colors }}>
    <div className="rounded-2xl px-4 py-4" style={{ background: 'rgba(10,9,7,0.55)', border: `1px solid ${LINE}` }}>
      <div role="math" aria-label={label} className="flex flex-col gap-2.5 font-[450]" style={{ color: TEXT, fontFamily: 'Inter, system-ui, sans-serif', fontSize: 17 }}>
        {terms.map((term, index) => <div key={index} className="fp-term flex flex-wrap items-center gap-x-1.5 gap-y-1" style={{ animationDelay: `${index * 0.22}s` }}>{term}</div>)}
      </div>
      {legend.length > 0 && <ul className="mt-4 space-y-1.5 border-t pt-3" style={{ borderColor: LINE }}>
        {legend.map((item) => <li key={item.key}>
          <button type="button" onClick={() => setActive((current) => (current === item.key ? null : item.key))}
            className="flex w-full items-baseline gap-2.5 rounded-lg px-1.5 py-1 text-left text-[13px] transition-colors"
            style={{ background: active === item.key ? `${colors[item.key]}1f` : 'transparent' }}>
            <span className="min-w-[2.2rem] shrink-0 font-semibold" style={{ color: colors[item.key] }}>{item.symbol}</span>
            <span style={{ color: active && active !== item.key ? FAINT : DIM }}>steht für {item.text}</span>
          </button>
        </li>)}
      </ul>}
    </div>
  </Highlight.Provider>;
}

/** A symbol of the formula; tapping it highlights its legend line. */
export function Sym({ k, children }: { k: string; children: ReactNode }) {
  const { active, toggle, colors } = useContext(Highlight);
  const color = colors[k] ?? ME;
  return <button type="button" onClick={() => toggle(k)} className="rounded-md px-0.5 font-semibold transition-all"
    style={{ color, background: active === k ? `${color}26` : 'transparent', outline: active === k ? `1px solid ${color}66` : 'none' }}>{children}</button>;
}

/** A real fraction bar. */
export function Frac({ top, bottom }: { top: ReactNode; bottom: ReactNode }) {
  return <span className="inline-flex flex-col items-center align-middle leading-tight" style={{ margin: '0 2px' }}>
    <span className="px-1 pb-0.5">{top}</span>
    <span aria-hidden="true" className="h-px w-full" style={{ background: TEXT }} />
    <span className="px-1 pt-0.5">{bottom}</span>
  </span>;
}

export const Sup = ({ children }: { children: ReactNode }) => <sup className="text-[0.68em]" style={{ verticalAlign: '0.75em' }}>{children}</sup>;
export const Op = ({ children }: { children: ReactNode }) => <span style={{ color: DIM }}>{children}</span>;

/** "Mit deinen Zahlen": one calculation per line, each with an equals sign, appearing one after another. */
export function Steps({ lines }: { lines: ReactNode[] }) {
  return <div className="space-y-1.5 rounded-2xl px-4 py-3.5" style={{ background: 'rgba(255,247,235,0.025)', border: `1px solid ${LINE}`, fontFamily: 'Inter, system-ui, sans-serif' }}>
    {lines.map((line, index) => <p key={index} className="fp-term text-[14.5px] tabular-nums" style={{ color: TEXT, animationDelay: `${0.4 + index * 0.3}s` }}>{line}</p>)}
  </div>;
}

/** A slider with its label and value. */
export function Slider({ label, value, min, max, step, onChange, format }: {
  label: string; value: number; min: number; max: number; step: number; onChange: (value: number) => void; format: (value: number) => string;
}) {
  const id = useId();
  return <div>
    <label htmlFor={id} className="flex items-baseline justify-between text-[12.5px]" style={{ color: DIM }}>
      <span>{label}</span><span className="forge-number text-[14px]" style={{ color: TEXT }}>{format(value)}</span>
    </label>
    <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(event) => onChange(Number(event.target.value))}
      className="mt-1.5 w-full" style={{ accentColor: ME }} />
  </div>;
}

/** A curve f(x) with a dot at the current x. */
export function Curve({ f, xMin, xMax, x, yMax, xLabel, yLabel, marks = [], band }: {
  f: (x: number) => number; xMin: number; xMax: number; x: number; yMax: number; xLabel: string; yLabel: string;
  marks?: { x: number; label: string }[]; band?: [number, number];
}) {
  const width = 300;
  const height = 130;
  const px = (value: number) => 28 + ((value - xMin) / (xMax - xMin)) * (width - 40);
  const py = (value: number) => height - 22 - (Math.max(0, Math.min(yMax, value)) / yMax) * (height - 34);
  const points = Array.from({ length: 121 }, (_, i) => xMin + ((xMax - xMin) * i) / 120);
  const path = points.map((value, i) => `${i ? 'L' : 'M'}${px(value).toFixed(1)},${py(f(value)).toFixed(1)}`).join(' ');
  const clamped = Math.max(xMin, Math.min(xMax, x));
  return <svg viewBox={`0 0 ${width} ${height}`} className="w-full" role="img" aria-label={`${yLabel} über ${xLabel}`}>
    {band && <rect x={px(band[0])} y={8} width={Math.max(0, px(band[1]) - px(band[0]))} height={height - 30} fill="rgba(239,192,98,0.12)" />}
    <line x1={28} y1={height - 22} x2={width - 8} y2={height - 22} stroke={LINE} />
    <line x1={28} y1={8} x2={28} y2={height - 22} stroke={LINE} />
    <path d={path} fill="none" stroke={ME} strokeWidth={2.2} strokeLinecap="round" pathLength={1} strokeDasharray={1} className="fp-curve" />
    {marks.map((mark) => <g key={mark.label}>
      <circle cx={px(mark.x)} cy={py(f(mark.x))} r={3} fill="rgba(242,236,226,0.5)" />
      <text x={px(mark.x)} y={py(f(mark.x)) - 7} textAnchor="middle" fontSize={9} fill={DIM}>{mark.label}</text>
    </g>)}
    <circle cx={px(clamped)} cy={py(f(clamped))} r={5.5} fill={ME} stroke="#fff" strokeWidth={1.5} style={{ transition: 'cx 0.15s, cy 0.15s' }} />
    <text x={width - 8} y={height - 6} textAnchor="end" fontSize={9.5} fill={FAINT}>{xLabel}</text>
    <text x={30} y={10} fontSize={9.5} fill={FAINT}>{yLabel}</text>
  </svg>;
}

/** A result line under a slider. */
export function Result({ children }: { children: ReactNode }) {
  return <p className="forge-number mt-2 text-[20px]" style={{ color: ME }}>{children}</p>;
}

