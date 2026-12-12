/* eslint-disable react-refresh/only-export-components -- a data module: the chapter list carries its own small demo components. */
import { useState } from 'react';
import type { ReactNode } from 'react';
import type { FpLine, FpState } from '../../../api/api';
import { DIM, FAINT, GLOW_STEPS, GOLD, LINE, ME, ME_HOT, RIVAL, SEAM, TEXT, de, glowHex, glowOf, pct } from '../theme';
import * as m from '../math';
import { Curve, Formula, Frac, Op, Result, Slider, Sup, Sym } from './parts';
import VolumeCurve from '../../forge/VolumeCurve';

/**
 * The chapters of "So wird gerechnet" (concept, section 16). Each: in one sentence, the formula with its
 * legend, the reader's own numbers (or exactly the numbers of a Zunftbuch line), a slider to try it,
 * and why the rule is built that way. Numbers of the rival never appear beyond what the duel shows.
 */

export interface InfoContext { state: FpState | null; line: FpLine | null }
export interface Chapter {
  id: string;
  title: string;
  group: 'Grundlagen' | 'Spielstand' | 'Training' | 'Ernährung' | 'Waage' | 'Duell';
  sentence: string;
  formula?: () => ReactNode;
  /** Own numbers; ``null`` falls back to ``example``. */
  mine?: (ctx: InfoContext) => ReactNode[] | null;
  example?: ReactNode[];
  Try?: (props: { ctx: InfoContext }) => ReactNode;
  visual?: (ctx: InfoContext) => ReactNode;
  why?: ReactNode;
}

const num = (value: unknown) => (typeof value === 'number' ? value : null);
const lineFor = (ctx: InfoContext, rules: string[]) => (ctx.line && rules.includes(ctx.line.rule) ? ctx.line : null);
const K = ({ children }: { children: ReactNode }) => <span className="forge-number" style={{ color: ME_HOT }}>{children}</span>;

/** A Zunftbuch line without dedicated maths: its calculation as lines. */
function calcLines(line: FpLine): ReactNode[] {
  // Split "inputs → outcome" only at an arrow outside brackets: "(ohne gültigen Beleg → 0)" stays whole.
  const text = line.calc;
  let depth = 0; let cut = -1;
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === '(') depth += 1;
    else if (text[i] === ')') depth = Math.max(0, depth - 1);
    else if (depth === 0 && text.startsWith(' → ', i)) cut = i;
  }
  const head = (cut >= 0 ? text.slice(0, cut) : text).split(' · ').map((part, index) => <span key={index}>{part}</span>);
  const outcome = cut >= 0 ? text.slice(cut + 3).trim() : null;
  // "→ 81,6" followed by "= 81,6 Funken" would say the same twice.
  const repeats = outcome !== null && outcome.replace(/\s*Funken$/, '') === de(line.funken, 1);
  return [...head, <span key="end">{outcome && !repeats ? <>→ {outcome} </> : null}= <K>{de(line.funken, 1)}</K> Funken</span>];
}

// ── tool box ─────────────────────────────────────────────────────────────────

function ToolBox() {
  const tools: { title: string; formula: ReactNode; text: string; art: ReactNode }[] = [
    { title: 'Prozent', formula: <><Frac top="neu − alt" bottom="alt" /></>, text: '„Um wie viel Prozent ist es mehr geworden?“ 70 statt 68 ist 2 : 68 = 2,9 % mehr.',
      art: <div className="h-2 w-full overflow-hidden rounded-full" style={{ background: LINE }}><div className="bar-anim h-full rounded-full" style={{ ['--bar-w' as string]: '97%', background: `linear-gradient(90deg, ${ME} 94%, ${ME_HOT} 94%)` }} /></div> },
    { title: 'Halbieren', formula: <>(½)<Sup>t : 7</Sup></>, text: 'Alle 7 Tage halbiert sich ein Wert, wie die Halbwertszeit aus dem Physikunterricht: nach 7 Tagen ½, nach 14 Tagen ¼.',
      art: <div className="flex gap-2">{[1, 0.5, 0.25, 0.125].map((o, i) => <span key={i} className="h-5 flex-1 rounded" style={{ background: ME, opacity: o, boxShadow: `0 0 ${12 * o}px ${ME}` }} />)}</div> },
    { title: 'Glockenkurve', formula: <>e<Sup>−(x : w)²</Sup></>, text: 'Die Gauß-Kurve: in der Mitte 1, je weiter daneben, desto schneller Richtung 0. e ≈ 2,718 ist die Eulersche Zahl, w sagt, wie breit die Glocke ist.',
      art: <Curve f={(x) => Math.exp(-(x ** 2))} xMin={-2.5} xMax={2.5} x={1} yMax={1.05} xLabel="Abstand" yLabel="Anteil" /> },
    { title: 'Logarithmus', formula: <>ln(1 + x)</>, text: 'Wächst immer langsamer: Die ersten Schritte bringen am meisten, jeder weitere ein bisschen weniger.',
      art: <Curve f={(x) => Math.log(1 + x)} xMin={0} xMax={10} x={3} yMax={2.5} xLabel="x" yLabel="ln(1 + x)" /> },
    { title: 'Hochzahl 0,67', formula: <>Gewicht<Sup>0,67</Sup></>, text: 'Kraft wächst mit der Fläche des Muskelquerschnitts (Länge²), das Gewicht mit dem Volumen (Länge³). Kraft steigt also nur mit Gewicht hoch 2/3 ≈ 0,67: Wer doppelt so schwer ist, ist nicht doppelt so stark.',
      art: <div className="flex items-end gap-3"><span className="h-6 w-6 rounded-sm" style={{ background: ME, opacity: 0.6 }} /><span className="h-10 w-10 rounded-sm" style={{ background: ME }} /><span className="text-[11px]" style={{ color: DIM }}>doppeltes Gewicht → 1,59-fache Kraft</span></div> },
  ];
  return <div className="space-y-3">{tools.map((tool) => <div key={tool.title} className="rounded-2xl p-3.5" style={{ background: 'rgba(255,247,235,0.025)', border: `1px solid ${LINE}` }}>
    <div className="flex items-baseline justify-between gap-3"><h4 className="forge-display text-[20px]" style={{ color: TEXT }}>{tool.title}</h4><span className="text-[16px]" style={{ color: ME_HOT }}>{tool.formula}</span></div>
    <p className="mt-1 text-[13px] leading-relaxed" style={{ color: DIM }}>{tool.text}</p>
    <div className="mt-2.5">{tool.art}</div>
  </div>)}</div>;
}

// ── tries ────────────────────────────────────────────────────────────────────

function TryTemperature() {
  const [perWeek, setPerWeek] = useState(700);
  const t = m.temperature(m.steadyHeat(perWeek));
  const glow = glowOf(t);
  return <div className="space-y-3">
    <Slider label="Funken pro Woche" value={perWeek} min={0} max={1400} step={20} onChange={setPerWeek} format={(v) => de(v)} />
    <div className="flex items-center gap-3">
      <div className="relative h-36 w-5 overflow-hidden rounded-full" style={{ background: LINE }}>
        <div className="absolute bottom-0 left-0 right-0 rounded-full" style={{ height: `${(t / 1538) * 100}%`, background: `linear-gradient(0deg, #8b1e12, ${glowHex(glow)})`, boxShadow: `0 0 14px ${glowHex(glow)}`, transition: 'height 0.4s, background 0.4s' }} />
      </div>
      <div><Result>{de(t)} °C</Result><p className="text-[12.5px]" style={{ color: DIM }}>{glow ? `glüht ${glow}` : 'glüht noch nicht'} · eingependelt nach 3–4 Wochen</p>
        <p className="mt-1 text-[11px]" style={{ color: FAINT }}>{GLOW_STEPS.map(([v, name]) => `${name} ab ${de(v)}`).join(' · ')}</p></div>
    </div>
  </div>;
}

function TryFront({ ctx }: { ctx: InfoContext }) {
  const [paused, setPaused] = useState(false);
  const shares = m.pauseShares();
  const share = ctx.state?.duel?.share ?? 0.5;
  return <div className="space-y-3">
    <button type="button" onClick={() => setPaused((v) => !v)} className="tap rounded-xl px-3.5 py-2 text-[13px] font-semibold" style={{ color: paused ? '#1d0f03' : ME, background: paused ? ME : 'rgba(255,154,60,0.1)' }}>{paused ? 'Pause zeigen: an' : 'Eine Woche Pause'}</button>
    {paused
      ? <><Curve f={(x) => shares[Math.round(x)] * 100} xMin={0} xMax={27} x={27} yMax={60} xLabel="Tage nach Pausenbeginn" yLabel="Anteil %" marks={[{ x: 6, label: '0 %' }, { x: 10, label: '36 %' }, { x: 13, label: '50 %' }]} />
        <p className="text-[12.5px]" style={{ color: DIM }}>Bei gleichem Tempo beider: am Ende der Pause 0 %, eine Woche später wieder genau 50 %.</p></>
      : <div className="h-6 overflow-hidden rounded-full" style={{ background: LINE }}><div className="h-full" style={{ width: `${share * 100}%`, background: `linear-gradient(90deg, ${ME}66, ${ME})`, borderRight: `3px solid ${SEAM}`, transition: 'width 0.6s' }} /></div>}
  </div>;
}

function TrySets() {
  const [a, setA] = useState(10);
  const [b, setB] = useState(10);
  const fa = m.setFunkenWeek(a); const fb = m.setFunkenWeek(b);
  return <div className="space-y-3">
    <Slider label="Brust-Sätze in der Woche" value={a} min={0} max={24} step={1} onChange={setA} format={(v) => de(v)} />
    <div className="flex items-center gap-3"><VolumeCurve sets={a} width={200} height={34} /><span className="text-[13px] tabular-nums" style={{ color: DIM }}>{de(fa, 1)} Funken</span></div>
    <Slider label="Rücken-Sätze in der Woche" value={b} min={0} max={24} step={1} onChange={setB} format={(v) => de(v)} />
    <div className="flex items-center gap-3"><VolumeCurve sets={b} width={200} height={34} /><span className="text-[13px] tabular-nums" style={{ color: DIM }}>{de(fb, 1)} Funken</span></div>
    <p className="text-[11.5px]" style={{ color: FAINT }}>Der nächste Brust-Satz brächte {de(m.setFunkenWeek(a + 1) - fa, 1)}, der nächste Rücken-Satz {de(m.setFunkenWeek(b + 1) - fb, 1)} Funken.</p>
    <Result>{de(fa + fb, 1)} Funken zusammen</Result>
  </div>;
}

const PR_PHASES = [
  { key: 'cut', label: 'Defizit −500', p: () => m.prPhase(2500, 2000, 80, 'defizit') },
  { key: 'hold', label: 'Halten', p: () => 1 },
  { key: 'bulk', label: 'Überschuss +300', p: () => m.prPhase(2500, 2800, 80, 'ueberschuss') },
] as const;

function TryRecord() {
  const [weight, setWeight] = useState(60);
  const [reps, setReps] = useState(5);
  const [base, setBase] = useState(68);
  const [phase, setPhase] = useState<(typeof PR_PHASES)[number]['key']>('hold');
  const p = PR_PHASES.find((item) => item.key === phase)!.p();
  const value = m.e1rm(weight, reps);
  const result = value ? m.prFunken(value, base, 0, p) : null;
  return <div className="space-y-3">
    <Slider label="Gewicht" value={weight} min={20} max={140} step={2.5} onChange={setWeight} format={(v) => `${de(v, 1)} kg`} />
    <Slider label="Wiederholungen" value={reps} min={1} max={15} step={1} onChange={setReps} format={(v) => de(v)} />
    <Slider label="Bisheriger Bestwert (e1RM)" value={base} min={20} max={160} step={0.5} onChange={setBase} format={(v) => de(v, 1)} />
    <div className="flex flex-wrap gap-1.5">{PR_PHASES.map((item) => <button key={item.key} type="button" onClick={() => setPhase(item.key)} className="tap rounded-xl px-3 py-1.5 text-[12.5px] font-semibold" style={phase === item.key ? { color: '#1d0f03', background: ME } : { color: DIM, background: LINE }}>{item.label}</button>)}</div>
    {value === null ? <Result>zählt nicht (über 12 Wiederholungen)</Result>
      : <><p className="text-[13px]" style={{ color: DIM }}>e1RM = {de(weight, 1)} · (1 + {reps} : 30) = <K>{de(value, 1)}</K></p>
        <Result>{result && result.funken > 0 ? `${de(result.funken, 1)} Funken (1. Mal im Monat, P ${de(p, 2)})` : 'kein Rekord'}</Result></>}
  </div>;
}

function TryDifficulty() {
  const [gap, setGap] = useState(500);
  const [phase, setPhase] = useState<'defizit' | 'ueberschuss'>('defizit');
  const tdee = 2000;
  const f = (g: number) => m.difficulty(tdee, phase === 'defizit' ? tdee - g : tdee + g, 70, phase);
  return <div className="space-y-3">
    <div className="flex gap-1.5">{(['defizit', 'ueberschuss'] as const).map((p) => <button key={p} type="button" onClick={() => setPhase(p)} className="tap rounded-xl px-3 py-1.5 text-[12.5px] font-semibold" style={phase === p ? { color: '#1d0f03', background: ME } : { color: DIM, background: LINE }}>{p === 'defizit' ? 'Defizit' : 'Überschuss'}</button>)}</div>
    <Slider label="Lücke zum Verbrauch (bei 2.000 kcal, 70 kg)" value={gap} min={0} max={900} step={25} onChange={setGap} format={(v) => `${de(v)} kcal`} />
    <Curve f={f} xMin={0} xMax={900} x={gap} yMax={2} xLabel="Lücke in kcal" yLabel="D" marks={[{ x: 200, label: phase === 'defizit' ? '1,35' : '1,18' }]} />
    <Result>D = {de(f(gap), 2)}</Result>
  </div>;
}

function TryKcal() {
  const [deviation, setDeviation] = useState(4);
  const [phase, setPhase] = useState<m.Phase>('defizit');
  const f = (dev: number) => m.kcalFunken(2000 * (1 + dev / 100), 2000, phase, 1).funken;
  const band = m.KCAL_BANDS[phase];
  return <div className="space-y-3">
    <div className="flex gap-1.5">{(['defizit', 'halten', 'ueberschuss'] as const).map((p) => <button key={p} type="button" onClick={() => setPhase(p)} className="tap rounded-xl px-3 py-1.5 text-[12.5px] font-semibold" style={phase === p ? { color: '#1d0f03', background: GOLD } : { color: DIM, background: LINE }}>{p === 'defizit' ? 'Defizit' : p === 'halten' ? 'Halten' : 'Überschuss'}</button>)}</div>
    <Slider label="Gegessen, verglichen mit dem Ziel" value={deviation} min={-25} max={25} step={0.5} onChange={setDeviation} format={(v) => `${v > 0 ? '+' : ''}${de(v, 1)} %`} />
    <Curve f={f} xMin={-25} xMax={25} x={deviation} yMax={32} xLabel="Abweichung %" yLabel="Funken (D = 1)" band={[band[0] * 100, band[1] * 100]} />
    <Result>{de(f(deviation), 1)} Funken · mal D</Result>
  </div>;
}

function TryProtein() {
  const [share, setShare] = useState(95);
  const f = (s: number) => m.proteinFunken(s, 100, null).funken;
  return <div className="space-y-3">
    <Slider label="Protein, verglichen mit dem Ziel" value={share} min={50} max={105} step={0.5} onChange={setShare} format={(v) => `${de(v, 1)} %`} />
    <Curve f={f} xMin={50} xMax={105} x={share} yMax={32} xLabel="% vom Ziel" yLabel="Funken" />
    <Result>{de(f(share), 1)} Funken</Result>
  </div>;
}

function TryWeigh() {
  const [streak, setStreak] = useState(30);
  return <div className="space-y-3">
    <Slider label="Tage in Serie" value={streak} min={0} max={365} step={1} onChange={setStreak} format={(v) => de(v)} />
    <div className="flex flex-wrap gap-1" aria-hidden="true">{Array.from({ length: Math.min(streak, 42) }, (_, i) => <span key={i} className="h-2.5 w-4 rounded-full" style={{ border: `2px solid ${i % 7 === 6 ? FAINT : ME}` }} />)}</div>
    <Result>{de(m.weighFunken(streak), 1)} Funken pro Wiegen</Result>
  </div>;
}

function TryTrend() {
  const [q, setQ] = useState(0.62);
  return <div className="space-y-3">
    <Slider label="Wie viel vom Soll (1 = genau im Soll)" value={q} min={-0.5} max={2.5} step={0.01} onChange={setQ} format={(v) => de(v, 2)} />
    <Curve f={m.trendT} xMin={-0.5} xMax={2.5} x={q} yMax={1.05} xLabel="q" yLabel="T" marks={[{ x: 1, label: 'im Soll' }]} />
    <Result>{de(60 * m.trendT(q), 1)} Funken · mal D · c</Result>
  </div>;
}

function TryLane({ ctx }: { ctx: InfoContext }) {
  const lane = ctx.state?.duel?.lanes?.lanes.find((item) => item.theirs !== null) ?? null;
  const holder = lane?.theirs ?? 4.37;
  const [weight, setWeight] = useState(60);
  const [reps, setReps] = useState(6);
  const [body, setBody] = useState(63.4);
  const value = m.e1rm(weight, reps);
  const mine = value ? m.relativeStrength(value, body) : 0;
  const needed = holder * 1.01 * body ** 0.67;
  const enough = mine > holder * 1.01;
  return <div className="space-y-3">
    <p className="text-[12.5px]" style={{ color: DIM }}>Zu schlagen: <K>{de(holder, 2)}</K>{lane ? ` (${lane.title})` : ' (Beispiel)'}</p>
    <Slider label="Gewicht" value={weight} min={10} max={160} step={2.5} onChange={setWeight} format={(v) => `${de(v, 1)} kg`} />
    <Slider label="Wiederholungen" value={reps} min={1} max={12} step={1} onChange={setReps} format={(v) => de(v)} />
    <Slider label="Dein Körpergewicht" value={body} min={45} max={130} step={0.1} onChange={setBody} format={(v) => `${de(v, 1)} kg`} />
    <p className="text-[13px]" style={{ color: DIM }}>{value ? <>{de(value, 1)} : {de(body, 1)}<Sup>0,67</Sup> = <K>{de(mine, 2)}</K></> : 'zählt nicht'}</p>
    <span className="fp-stamp inline-block rounded-lg px-3 py-1.5 text-[15px] font-bold" key={String(enough)}
      style={{ color: enough ? '#8fe0b5' : '#fca5a5', border: `2px solid ${enough ? '#8fe0b5' : '#fca5a5'}` }}>
      {enough ? 'reicht' : `fehlt noch ${de(Math.max(0, needed - (value ?? 0)), 1)} kg e1RM`}
    </span>
  </div>;
}

// ── visuals ──────────────────────────────────────────────────────────────────

function Tally({ count, color }: { count: number; color: string }) {
  const groups = Math.floor(Math.min(count, 60) / 5);
  const rest = Math.min(count, 60) % 5;
  return <span className="inline-flex flex-wrap gap-2.5" aria-label={`${count} Striche`}>
    {Array.from({ length: groups }, (_, g) => <svg key={g} width="26" height="20" viewBox="0 0 26 20" aria-hidden="true">
      {[3, 8, 13, 18].map((x) => <line key={x} x1={x} y1={2} x2={x} y2={18} stroke={color} strokeWidth={2} strokeLinecap="round" />)}
      <line x1={0} y1={15} x2={22} y2={5} stroke={color} strokeWidth={2} strokeLinecap="round" />
    </svg>)}
    {rest > 0 && <svg width={rest * 5 + 4} height="20" viewBox={`0 0 ${rest * 5 + 4} 20`} aria-hidden="true">
      {Array.from({ length: rest }, (_, i) => <line key={i} x1={3 + i * 5} y1={2} x2={3 + i * 5} y2={18} stroke={color} strokeWidth={2} strokeLinecap="round" />)}
    </svg>}
  </span>;
}

// ── the chapters ─────────────────────────────────────────────────────────────

export const CHAPTERS: Chapter[] = [
  {
    id: 'werkzeug', title: 'Mathe-Werkzeugkasten', group: 'Grundlagen',
    sentence: 'Fünf Werkzeuge kommen überall vor. Wer sie einmal verstanden hat, kann jede Zeile im Zunftbuch nachrechnen.',
    visual: () => <ToolBox />,
  },
  {
    id: 'funken', title: 'Funken, Glut, glimmend', group: 'Grundlagen',
    sentence: 'Funken sind Punkte für eine Leistung. Glimmende Funken sind noch vorläufig, nach dem nächtlichen Abstich um 04:00 werden sie zu fester Glut.',
    formula: () => <Formula label="Rang-Glut gleich Summe aller festen Funken" legend={[{ key: 'G', symbol: 'Glut', text: 'alles, was fest verbucht ist' }, { key: 'F', symbol: 'F', text: 'die Funken einer Zeile im Zunftbuch' }]}>
      <><Sym k="G">Glut</Sym><Op>=</Op><Sym k="F">F</Sym><Sub>1</Sub><Op>+</Op><Sym k="F">F</Sym><Sub>2</Sub><Op>+ …</Op></>
    </Formula>,
    mine: ({ state }) => state?.me.standing ? [
      <>Glut = <K>{de(state.me.standing.glut, 1)}</K></>,
      <>glimmend = <K>{de(state.me.standing.glimmend, 1)}</K> <Op>(wird beim Abstich fest)</Op></>,
    ] : null,
    why: 'Was über den Tag entsteht, soll sofort sichtbar sein. Ob es zählt, entscheidet erst der vollständige Tag.',
  },
  {
    id: 'temperatur', title: 'Temperatur', group: 'Spielstand',
    sentence: 'Deine aktuelle Form. Neue Funken heizen, und jeder Funke kühlt pro Woche auf die Hälfte ab.',
    formula: () => <Formula label="Hitze und Temperatur" legend={[
      { key: 'H', symbol: 'H', text: 'die Hitze: alle Funken, jeweils abgekühlt' },
      { key: 'F', symbol: 'F', text: 'die Funken einer Buchung' },
      { key: 't', symbol: 't', text: 'vor wie vielen Tagen' },
      { key: '20', symbol: '20 °C', text: 'Raumtemperatur als Start' },
      { key: '08', symbol: '0,8', text: 'die Umrechnung in Grad' },
      { key: 'max', symbol: '1.538 °C', text: 'den Schmelzpunkt von Eisen, mehr geht nicht' },
    ]}>
      <><Sym k="H">H</Sym><Op>=</Op><Sym k="F">F</Sym><Sub>1</Sub><Op>·</Op>(½)<Sup><Sym k="t">t</Sym><Sub>1</Sub> : 7</Sup><Op>+</Op><Sym k="F">F</Sym><Sub>2</Sub><Op>·</Op>(½)<Sup><Sym k="t">t</Sym><Sub>2</Sub> : 7</Sup><Op>+ …</Op></>
      <>Temperatur<Op>=</Op><Sym k="20">20 °C</Sym><Op>+</Op><Sym k="08">0,8</Sym><Op>·</Op><Sym k="H">H</Sym><Op>höchstens</Op><Sym k="max">1.538 °C</Sym></>
    </Formula>,
    mine: ({ state }) => state?.me.standing ? [
      <>H = <K>{de(state.me.standing.heat, 1)}</K></>,
      <>Temperatur = 20 + 0,8 · {de(state.me.standing.heat, 1)}</>,
      <>= <K>{de(state.me.standing.temperature)} °C</K>{state.me.standing.glow ? ` · ${state.me.standing.glow}` : ''}</>,
    ] : null,
    example: [<>40 Funken von heute = 40</>, <>40 Funken von vor 7 Tagen = 40 · ½ = 20</>, <>40 Funken von vor 14 Tagen = 40 · ¼ = 10</>],
    Try: TryTemperature,
    why: 'Es zählt, was du gerade tust. Nach einer Pause holt man von selbst wieder auf.',
  },
  {
    id: 'glutfront', title: 'Glutfront', group: 'Spielstand',
    sentence: 'Welchen Anteil an den Funken der letzten 7 Tage du hast. Hier wird nicht halbiert: Jeder der 7 Tage zählt voll.',
    formula: () => <Formula label="Anteil gleich deine Wochen-Funken durch die Wochen-Funken beider" legend={[{ key: 'a', symbol: 'Anteil', text: 'deinen Teil der Front' }, { key: 'du', symbol: 'W du', text: 'deine Funken der letzten 7 Tage' }, { key: 'er', symbol: 'W er', text: 'die Funken deines Gegners in denselben 7 Tagen' }]}>
      <><Sym k="a">Anteil</Sym><Op>=</Op><Frac top={<Sym k="du">W du</Sym>} bottom={<><Sym k="du">W du</Sym> + <Sym k="er">W er</Sym></>} /></>
    </Formula>,
    mine: ({ state }) => state?.duel?.front_funken ? [
      <>{de(state.duel.front_funken.me, 0)} : ({de(state.duel.front_funken.me, 0)} + {de(state.duel.front_funken.rival, 0)})</>,
      <>= <K>{pct(state.duel.share, 1)}</K></>,
    ] : null,
    example: [<>900 : (900 + 600) = 0,6 = 60 %</>],
    Try: TryFront,
    why: 'Sieben Tage enthalten jeden Wochentag genau einmal. Wer gleich viel leistet, steht bei 50 %, egal an welchen Tagen und wie oft er trainiert. Und nichts wird uneinholbar: Nach 7 Tagen ist jeder Tag aus der Front heraus.',
  },
  {
    id: 'fuehrungstage', title: 'Führungstage', group: 'Spielstand',
    sentence: 'An wie vielen Morgen du klar vorne lagst. Ist dein Anteil um 04:00 mindestens 52 %, gibt es einen Strich, also bei rund 8 % mehr Funken in der Woche. Dazwischen bekommt keiner einen: Ein knapper Unterschied ist kein Vorsprung.',
    visual: ({ state }) => state?.duel ? <div className="space-y-2">
      <p className="text-[13px]" style={{ color: DIM }}>Du</p><Tally count={state.duel.lead_days.me} color={ME} />
      <p className="text-[13px]" style={{ color: DIM }}>{state.duel.rival.name}</p><Tally count={state.duel.lead_days.rival} color={RIVAL} />
    </div> : <Tally count={12} color={ME} />,
  },
  {
    id: 'einsatz', title: 'Monatseinsatz', group: 'Spielstand',
    sentence: 'Einmal im Monat könnt ihr einen Einsatz festlegen, in den ersten drei Tagen. Wer im Kalendermonat mehr Funken sammelt, gewinnt ihn.',
    formula: () => <Formula label="Gewinner ist, wer im Monat mehr Funken hat" legend={[{ key: 'du', symbol: 'Σ du', text: 'alle deine Funken vom 1. bis zum Letzten, mit Gerichten und Bahnen' }, { key: 'er', symbol: 'Σ er', text: 'dasselbe für deinen Gegner' }]}>
      <><Sym k="du">Σ du</Sym><Op>&gt;</Op><Sym k="er">Σ er</Sym><Op>→</Op>du gewinnst</>
    </Formula>,
    mine: ({ state }) => {
      const last = state?.duel?.months?.[0];
      if (!last || last.mine == null || last.theirs == null) return null;
      return [<>{last.label}: du {de(last.mine, 1)} · {state?.duel?.rival.name} {de(last.theirs, 1)}</>,
        <>{last.winner === 'me' ? 'gewonnen' : last.winner === 'rival' ? 'verloren' : 'unentschieden'}{last.stake ? <> · Einsatz: <K>{last.stake}</K></> : null}</>];
    },
    example: [<>Dezember: Robert 3.912 · Matti 3.640</>, <>3.912 &gt; 3.640 → Matti zahlt den Döner</>],
    why: 'Ruhetage und der Trainingsplan spielen keine Rolle: Es zählt nur, was der ganze Monat zusammenbringt. Die Führungstage zeigen nur, wer gerade vorne liegt, deshalb entscheiden sie nicht über den Einsatz.',
  },
  {
    id: 'rang', title: 'Rang', group: 'Spielstand',
    sentence: 'Alles, was du je verdient hast. Der Rang geht nie verloren und wird nie verglichen: Geselle ab 5.000, Meister ab 15.000, Altmeister ab 40.000.',
    visual: ({ state }) => {
      const rank = state?.me.standing?.rank;
      if (!rank) return null;
      const share = rank.next_at ? Math.min(1, rank.glut / rank.next_at) : 1;
      return <div><div className="h-3 overflow-hidden rounded-full" style={{ background: LINE }}><div className="bar-anim h-full rounded-full" style={{ ['--bar-w' as string]: `${share * 100}%`, background: ME }} /></div>
        <p className="mt-2 text-[13px]" style={{ color: DIM }}>{rank.name}{rank.to_next ? <> · noch <K>{de(rank.to_next)}</K> bis {rank.next_name}</> : ' · höchster Rang'}</p></div>;
    },
  },
  {
    id: 'saetze', title: 'Sätze', group: 'Training',
    sentence: 'Jeder Arbeitssatz bringt Funken für seine Muskelgruppe. Die ersten Sätze einer Gruppe in der Woche bringen am meisten, ab etwa 16 kaum noch etwas: Ausgewogen trainieren lohnt sich.',
    formula: () => <Formula label="Satz-Funken pro Muskelgruppe und Woche" legend={[
      { key: 'S', symbol: 'S', text: 'die Sätze der Gruppe von Montag bis Sonntag' },
      { key: 'h', symbol: '½', text: 'jede andere genannte Muskelgruppe einer Übung bekommt einen halben Satz, eine Gruppe nie mehr als 1 pro Satz' },
      { key: '8', symbol: '8', text: 'bei 8 Sätzen sind 63 % erreicht, bei 16 schon 86 %' },
    ]}>
      <>Funken<Op>=</Op>60<Op>·</Op>(1 − e<Sup>−<Sym k="S">S</Sym> : <Sym k="8">8</Sym></Sup>)</>
      <>Hauptmuskel<Op>:</Op>1 Satz<Op>,</Op>andere Gruppe<Op>:</Op><Sym k="h">½</Sym></>
    </Formula>,
    mine: (ctx) => { const line = lineFor(ctx, ['R-SATZ']); return line ? calcLines(line) : null; },
    example: [<>10 Sätze Brust + 10 Sätze Rücken = 42,8 + 42,8 = <K>85,6</K></>, <>20 Sätze Brust, 0 Rücken = 55,1 + 0 = <K>55,1</K></>],
    Try: TrySets,
    why: 'Studien zeigen: mehr Sätze bringen mehr Wachstum, aber jeder weitere etwas weniger. Wie oft du trainierst, ist bei gleicher Satzzahl fast egal. Partien wie „Trizeps langer Kopf“ zeigen, was du triffst; gezählt wird pro Gruppe.',
  },
  {
    id: 'rekorde', title: 'Rekorde', group: 'Training',
    sentence: 'Schlägst du deinen Bestwert, gibt es Funken: umso mehr, je größer die Steigerung und je öfter du die Übung diesen Monat schon gemacht hast. Im Defizit zählt ein Rekord mehr, im Überschuss weniger.',
    formula: () => <Formula label="Rekord-Funken" legend={[
      { key: 'e', symbol: 'e1RM', text: 'das geschätzte Gewicht, das du genau einmal schaffen würdest (Epley-Formel)' },
      { key: 'd', symbol: 'Δ', text: 'die Steigerung in Prozent' }, { key: 'n', symbol: 'n', text: 'wie oft du die Übung diesen Monat schon gemacht hast' },
      { key: 'E', symbol: 'E', text: 'die Treue im Monat' }, { key: 'M', symbol: 'M', text: 'die Größe der Steigerung: linear bis +5 %, über +8 % fällt sie zurück, aber nie unter die Hälfte' },
      { key: 'P', symbol: 'P', text: 'die Phase: D im Defizit, 1 beim Halten, im Überschuss umso kleiner, je mehr du isst. Ohne Verbrauchsschätzung zählt das Tempo deines Gewichtsziels' },
    ]}>
      <><Sym k="e">e1RM</Sym><Op>=</Op>Gewicht<Op>·</Op>(1 + <Frac top="Wdh" bottom="30" />)</>
      <><Sym k="d">Δ</Sym><Op>=</Op><Frac top="neu" bottom="alt" /><Op>− 1</Op></>
      <><Sym k="E">E</Sym><Op>=</Op>0,5 + 0,5 · <Frac top={<Sym k="n">n</Sym>} bottom="3" /><Op>höchstens 1</Op></>
      <><Sym k="M">M</Sym><Op>=</Op><Frac top={<Sym k="d">Δ</Sym>} bottom="2,5 %" /><Op>höchstens 2,</Op><Op>über 8 %</Op><Op>·</Op>(½ + ½ · e<Sup>−((<Sym k="d">Δ</Sym> − 8 %) : 8 %)²</Sup>)</>
      <><Sym k="P">P</Sym><Op>=</Op>D<Op>im Defizit,</Op><Frac top="1" bottom={<>1 + 0,6 · ln(1 + r : 12,5 %)</>} /><Op>im Überschuss</Op></>
      <>Funken<Op>=</Op>20<Op>·</Op><Sym k="E">E</Sym><Op>·</Op><Sym k="M">M</Sym><Op>·</Op><Sym k="P">P</Sym></>
    </Formula>,
    mine: (ctx) => {
      const line = lineFor(ctx, ['R-PR']);
      if (!line) return null;
      const e = num(line.inputs.e1rm); const base = num(line.inputs.base); const delta = num(line.inputs.delta_pct); const n = num(line.inputs.n_month);
      if (e === null || base === null || delta === null || line.funken <= 0) return calcLines(line);
      const E = 0.5 + 0.5 * Math.min(1, (n ?? 0) / 3); const M = m.prM(delta / 100); const P = num(line.inputs.p) ?? 1;
      return [<>e1RM = {String(line.inputs.best_set ?? '')} = <K>{de(e, 1)}</K></>, <>Δ = {de(e, 1)} : {de(base, 1)} − 1 = <K>{de(delta, 1)} %</K></>,
        <>M bei {de(delta, 1)} % = {de(M, 2)}</>, <>E = 0,5 + 0,5 · ({n ?? 0} : 3) = {de(E, 2)}</>, <>P = {de(P, 2)}</>,
        <>Funken = 20 · {de(E, 2)} · {de(M, 2)} · {de(P, 2)} = <K>{de(line.funken, 1)}</K></>];
    },
    example: [<>e1RM = 60 · (1 + 5 : 30) = 60 · 1,1667 = 70,0</>, <>Δ = 70,0 : 68,0 − 1 = 2,9 %</>, <>M = 2,9 : 2,5 = 1,18</>, <>E = 0,5 (1. Mal im Monat) · P = 1 (Halten)</>, <>Funken = 20 · 0,5 · 1,18 · 1 = <K>11,8</K></>],
    Try: TryRecord,
    why: 'Die ersten 3 Einheiten einer Übung (Einbrennen) und Wiedereinstiege nach mehr als 28 Tagen setzen nur die Basis, weil Rekorde dort von selbst kommen. Die Steigerung zählt linear: Zwei kleine Rekorde bringen genau so viel wie ein großer, Aufteilen lohnt nicht. Ein Sprung über +8 % ist selten reiner Fortschritt und fällt zurück, nie unter die Hälfte, denn ein Kurzhantelschritt (12 → 14 kg = +17 %) ist echter Fortschritt. Im Defizit sind Rekorde schwer, im Überschuss kommen sie leichter, je mehr man isst: Darum gleicht P das aus.',
  },
  {
    id: 'schwierigkeit', title: 'Schwierigkeit D', group: 'Ernährung',
    sentence: 'Je größer die Lücke zwischen deinem Verbrauch und deinem Ziel, desto schwerer ist es, und desto mehr zählt Ernährung.',
    formula: () => <Formula label="Schwierigkeitsfaktor D" legend={[
      { key: 'L', symbol: 'L', text: 'die Lücke zwischen Verbrauch und Ziel in kcal' }, { key: 'r', symbol: 'r', text: 'die Lücke als Anteil am Verbrauch' },
      { key: 'a', symbol: 'a', text: '0,6 im Defizit, 0,3 im Überschuss' }, { key: 'D', symbol: 'D', text: 'den Faktor, mit dem Ernährung und Waage zählen' },
    ]}>
      <><Sym k="L">L</Sym><Op>=</Op>Verbrauch<Op>−</Op>Ziel</>
      <><Sym k="r">r</Sym><Op>=</Op><Frac top={<Sym k="L">L</Sym>} bottom="Verbrauch" /></>
      <><Sym k="D">D</Sym><Op>=</Op>1 + <Sym k="a">a</Sym><Op>·</Op>ln(1 + <Frac top={<Sym k="r">r</Sym>} bottom="12,5 %" />)</>
    </Formula>,
    mine: (ctx) => { const line = lineFor(ctx, ['R-KCAL', 'R-TREND', 'R-MEIL', 'R-AUFTRAG']); const d = line ? num(line.inputs.d) : null; return d !== null ? [<>D an diesem Tag = <K>{de(d, 2)}</K></>] : null; },
    example: [<>L = 1.999 − 1.500 = 499 kcal</>, <>r = 499 : 1.999 = 0,25</>, <>D = 1 + 0,6 · ln(3) = 1 + 0,6 · 1,10 = <K>1,66</K></>],
    Try: TryDifficulty,
    why: 'Hungern ist schwerer als Zunehmen. Jede weitere kcal Lücke bringt aber weniger, und über das gesunde Maximum (1 % Körpergewicht pro Woche) hinaus gibt es nichts mehr.',
  },
  {
    id: 'kalorien', title: 'Kalorien', group: 'Ernährung',
    sentence: 'Liegst du im Band um dein Ziel, gibt es volle Funken. Daneben werden es schnell weniger, darunter doppelt so schnell.',
    formula: () => <Formula label="Kalorien-Funken" legend={[
      { key: 'A', symbol: 'Abw.', text: 'die Abweichung vom Ziel' }, { key: 'x', symbol: 'x', text: 'den Abstand zur Bandkante' },
      { key: 'w', symbol: 'w', text: '7 % darüber, 3,5 % darunter: so breit ist die Glocke' }, { key: 'D', symbol: 'D', text: 'die Schwierigkeit' },
    ]}>
      <><Sym k="A">Abweichung</Sym><Op>=</Op><Frac top="gegessen − Ziel" bottom="Ziel" /></>
      <>im Band<Op>:</Op>Funken<Op>=</Op>(10 + 20)<Op>·</Op><Sym k="D">D</Sym></>
      <>daneben<Op>:</Op>Funken<Op>=</Op>20<Op>·</Op>e<Sup>−(<Sym k="x">x</Sym> : <Sym k="w">w</Sym>)²</Sup><Op>·</Op><Sym k="D">D</Sym></>
    </Formula>,
    mine: (ctx) => {
      const line = lineFor(ctx, ['R-KCAL']);
      if (!line) return null;
      const kcal = num(line.inputs.kcal); const goal = num(line.inputs.goal); const d = num(line.inputs.d); const dev = num(line.inputs.deviation_pct);
      if (kcal === null || goal === null || d === null || dev === null) return calcLines(line);
      return [<>Abweichung = ({de(kcal)} − {de(goal)}) : {de(goal)} = <K>{dev > 0 ? '+' : ''}{de(dev, 1)} %</K></>,
        line.inputs.in_band ? <>im Band → Funken = 30 · {de(d, 2)}</> : <>außerhalb des Bands → 20 · e<Sup>−(x : w)²</Sup> · {de(d, 2)}</>,
        <>= <K>{de(line.funken, 1)}</K></>];
    },
    example: [<>(1.668 − 1.600) : 1.600 = +4,3 %, das liegt im Band</>, <>Funken = 30 · 1,57 = <K>47,1</K></>],
    Try: TryKcal,
    why: 'Das Band ist ehrlich: im Defizit darf es etwas weniger sein, im Überschuss etwas mehr. Wer weit unter dem Ziel bleibt (unter 80 %), bekommt nichts, damit Hungern nie belohnt wird.',
  },
  {
    id: 'protein', title: 'Protein', group: 'Ernährung',
    sentence: 'Erreichst du dein Proteinziel, gibt es 30 Funken. Knapp daneben gibt es fast 20, weit daneben nichts.',
    formula: () => <Formula label="Protein-Funken" legend={[{ key: 'Z', symbol: 'Ziel', text: 'dein Proteinziel, gezählt zwischen 1,6 und 2,2 g pro kg Körpergewicht' }, { key: 'x', symbol: 'x', text: 'wie viel Prozent du darunter liegst' }]}>
      <><Sym k="Z">Ziel</Sym><Op>zählt zwischen</Op>1,6 · kg<Op>und</Op>2,2 · kg</>
      <>erreicht<Op>:</Op>30</>
      <>sonst<Op>:</Op>20<Op>·</Op>e<Sup>−(<Sym k="x">x</Sym> : 12 %)²</Sup></>
    </Formula>,
    mine: (ctx) => {
      const line = lineFor(ctx, ['R-PROT']);
      if (!line) return null;
      const protein = num(line.inputs.protein); const target = num(line.inputs.counted_goal);
      if (protein === null || target === null) return calcLines(line);
      const x = Math.max(0, 1 - protein / target) * 100;
      return [<>Ziel zählt als <K>{de(target, 1)} g</K></>, protein >= target ? <>{de(protein)} g erreicht → <K>30</K></> : <>{de(protein)} g sind {de(x, 1)} % darunter</>,
        ...(protein >= target ? [] : [<>20 · e<Sup>−({de(x, 1)} : 12)²</Sup> = <K>{de(line.funken, 1)}</K></>])];
    },
    example: [<>Das Ziel zählt als 2,2 · 63,4 = 139,5 g</>, <>138 g sind 1,1 % darunter</>, <>20 · 0,992 = <K>19,8</K></>],
    Try: TryProtein,
    why: 'Mehr als 2,2 g pro kg bringen keinen Vorteil, unter 1,6 g wird Muskel riskiert. So zählt kein absurd hohes oder bequem niedriges Ziel.',
  },
  {
    id: 'tracken', title: 'Tracken', group: 'Ernährung',
    sentence: 'Der erste Eintrag des Tages bringt 5 Funken. Sie glimmen bis zum Abstich und werden fest, wenn der Tag am Ende mindestens 1.000 kcal hat.',
    visual: () => <div className="flex items-center gap-3"><span className="fp-glimmer h-3 w-3 rounded-full" style={{ background: ME_HOT, boxShadow: `0 0 10px ${ME}` }} /><span className="text-[13px]" style={{ color: DIM }}>glimmt … bis 04:00</span></div>,
  },
  {
    id: 'wiegen', title: 'Wiegen und Serie', group: 'Waage',
    sentence: 'Jedes Wiegen bringt Funken, und eine lange Serie bringt etwas mehr. Ein verpasster Tag pro Woche ist verziehen (Joker).',
    formula: () => <Formula label="Wiege-Funken" legend={[{ key: 's', symbol: 's', text: 'die Tage in Serie' }]}>
      <>Funken<Op>=</Op>5<Op>·</Op>(1 + 0,5 · ln(1 + <Frac top={<Sym k="s">s</Sym>} bottom="7" />))</>
    </Formula>,
    mine: (ctx) => { const line = lineFor(ctx, ['R-WIEG']); const s = line ? num(line.inputs.streak) : null; return line && s !== null ? [<>s = {s}</>, <>5 · (1 + 0,5 · ln(1 + {s} : 7)) = <K>{de(line.funken, 1)}</K></>] : null; },
    example: [<>Serie von 30 Tagen:</>, <>5 · (1 + 0,5 · ln(5,29)) = 5 · (1 + 0,5 · 1,67) = <K>9,2</K></>],
    Try: TryWeigh,
    why: 'Wiegen kostet nichts und macht den Trend genau. Der Logarithmus sorgt dafür, dass niemand nach 200 Tagen Serie uneinholbar wird.',
  },
  {
    id: 'trend', title: 'Wochentrend', group: 'Waage',
    sentence: 'Jeden Montag wird geprüft, ob dein Gewichtstrend im Soll ist, um dein Ziel rechtzeitig zu erreichen.',
    formula: () => <Formula label="Wochentrend-Funken" legend={[
      { key: 'S', symbol: 'Soll', text: 'das Tempo, mit dem du dein Ziel genau zum Datum erreichst' }, { key: 'q', symbol: 'q', text: 'wie viel vom Soll du schaffst (1 = genau im Soll)' },
      { key: 'b', symbol: 'b', text: '0,5 wenn langsamer, 0,3 wenn schneller' }, { key: 's', symbol: 'σ', text: 'wie unsicher der Trend ist: wer selten wiegt, hat ein großes σ' },
      { key: 'D', symbol: 'D', text: 'die Schwierigkeit' },
    ]}>
      <><Sym k="S">Soll</Sym><Op>=</Op><Frac top="Zielgewicht − Trendgewicht" bottom="Wochen bis zum Zieldatum" /></>
      <><Sym k="q">q</Sym><Op>=</Op><Frac top="Ist" bottom={<Sym k="S">Soll</Sym>} /></>
      <>T<Op>=</Op>e<Sup>−((<Sym k="q">q</Sym> − 1) : <Sym k="b">b</Sym>)²</Sup></>
      <>c<Op>=</Op><Frac top="1" bottom={<>1 + (<Sym k="s">σ</Sym> : <Sym k="S">Soll</Sym>)²</>} /></>
      <>Funken<Op>=</Op>60<Op>·</Op><Sym k="D">D</Sym><Op>·</Op>T<Op>·</Op>c</>
    </Formula>,
    mine: (ctx) => {
      const line = lineFor(ctx, ['R-TREND']);
      if (!line) return null;
      const q = num(line.inputs.q); const t = num(line.inputs.t); const c = num(line.inputs.c); const d = num(line.inputs.d);
      if (q === null || t === null || c === null || d === null) return calcLines(line);
      return [<>q = <K>{de(q, 2)}</K></>, <>T = e<Sup>−(({de(q, 2)} − 1) : {q < 1 ? '0,5' : '0,3'})²</Sup> = {de(t, 2)}</>, <>c = {de(c, 2)}</>, <>Funken = 60 · {de(d, 2)} · {de(t, 2)} · {de(c, 2)} = <K>{de(line.funken, 1)}</K></>];
    },
    example: [<>Soll = −0,39 kg/Woche, Ist = −0,24</>, <>q = −0,24 : −0,39 = 0,61</>, <>T = e<Sup>−(0,39 : 0,5)²</Sup> = 0,55</>, <>Funken = 60 · 1,6 · 0,55 = <K>53</K></>],
    Try: TryTrend,
    why: 'Zu langsam und zu schnell geben beide weniger. Zu schnell wird härter bestraft, weil es Muskeln kostet.',
  },
  {
    id: 'meilensteine', title: 'Meilensteine', group: 'Waage',
    sentence: 'Auf dem Weg zum Zielgewicht stehen 4 Fackeln, jede entzündet sich einmal. Start ist dein Trendgewicht beim Duellstart oder bei der letzten Zieländerung.',
    formula: () => <Formula label="Geschafft-Anteil" legend={[{ key: 'T', symbol: 'Trend', text: 'dein geglättetes Gewicht heute' }, { key: 'S', symbol: 'Start', text: 'das Trendgewicht am Start' }, { key: 'Z', symbol: 'Ziel', text: 'dein Zielgewicht' }]}>
      <>geschafft<Op>=</Op><Frac top={<><Sym k="T">Trend</Sym> − <Sym k="S">Start</Sym></>} bottom={<><Sym k="Z">Ziel</Sym> − <Sym k="S">Start</Sym></>} /></>
      <>25 % → 60 · D<Op>·</Op>50 % → 80 · D<Op>·</Op>75 % → 100 · D<Op>·</Op>Ziel → 200 · D</>
    </Formula>,
    mine: (ctx) => { const line = lineFor(ctx, ['R-MEIL']); return line ? calcLines(line) : null; },
    example: [<>Start 64,0 und Ziel 60,0</>, <>die erste Fackel brennt bei 63,0 kg</>],
    visual: () => <div className="flex items-center justify-between px-2" aria-hidden="true">{['25 %', '50 %', '75 %', 'Ziel'].map((label, i) => <span key={label} className="flex flex-col items-center gap-1"><span className="h-6 w-2 rounded-t-full" style={{ background: i === 0 ? ME : LINE, boxShadow: i === 0 ? `0 -6px 12px ${ME}` : 'none' }} /><span className="text-[11px]" style={{ color: DIM }}>{label}</span></span>)}</div>,
  },
  {
    id: 'auftraege', title: 'Aufträge', group: 'Duell',
    sentence: '3 Wochenaufgaben aus deinen eigenen Daten: Training, Ernährung, Waage. Jede bringt 75 Funken, bei Ernährung und Waage mal D. Gewählt wird so, dass sie etwa jede zweite Woche klappen.',
    visual: ({ state }) => {
      // Your orders of this week, or (without them, e.g. from the Zunftbuch) the three areas as an example.
      const items = state?.orders?.items?.length ? state.orders.items.map((order) => ({ key: order.area, label: order.area_label, done: order.done }))
        : [{ key: 'training', label: 'Training', done: true }, { key: 'ernaehrung', label: 'Ernährung', done: false }, { key: 'waage', label: 'Waage', done: true }];
      return <div className="grid grid-cols-3 gap-2">{items.map((order) => <div key={order.key} className="relative h-14 rounded-xl p-2.5 text-[11.5px]" style={{ background: 'rgba(255,247,235,0.03)', border: `1px solid ${LINE}`, color: DIM }}>
        {order.label}{order.done && <span className="fp-stamp absolute bottom-1.5 right-1.5 rounded px-1 text-[10px] font-bold" style={{ color: ME, border: `1.5px solid ${ME}` }}>erfüllt</span>}
      </div>)}</div>;
    },
    mine: (ctx) => { const line = lineFor(ctx, ['R-AUFTRAG']); return line ? calcLines(line) : null; },
    why: 'Ein Auftrag misst nur, was keine Standardregel misst. Der Plateau-Brecher zahlt statt der Rekord-Funken dieser Übung, nie zusätzlich.',
  },
  {
    id: 'bahnen', title: 'Bahnen und relative Kraft', group: 'Duell',
    sentence: 'Auf vergleichbaren Hantelübungen zählt, wer pro Körpergewicht stärker ist. Halter am Monatsende: +100. Erobern mit mehr als 1 % Vorsprung: +20, höchstens 3 pro Monat.',
    formula: () => <Formula label="Relative Kraft" legend={[{ key: 'e', symbol: 'e1RM', text: 'das geschätzte Maximalgewicht des besten Satzes (Kurzhanteln pro Hand)' }, { key: 'k', symbol: 'kg', text: 'dein Trendgewicht am Tag des Satzes' }]}>
      <>relative Kraft<Op>=</Op><Frac top={<Sym k="e">e1RM</Sym>} bottom={<><Sym k="k">Körpergewicht</Sym><Sup>0,67</Sup></>} /></>
      <>Erobern<Op>:</Op>mehr als 1 % besser als der Halter</>
    </Formula>,
    mine: (ctx) => { const line = lineFor(ctx, ['R-BAHN']); return line ? calcLines(line) : null; },
    example: [<>Robert: 70,0 : 63,4<Sup>0,67</Sup> = 70,0 : 16,12 = 4,34</>, <>Matti: 79,3 : 75,7<Sup>0,67</Sup> = 79,3 : 18,15 = 4,37</>, <>Nötig: 4,37 · 1,01 = 4,41 → 4,41 · 16,12 = <K>71,1 kg e1RM</K> (z. B. 60 × 6)</>],
    Try: TryLane,
    why: 'Die Hochzahl 0,67 steht im Werkzeugkasten. Ohne sie wäre der Schwerere immer vorne, mit reinem Körpergewicht-Teilen der Leichtere.',
  },
  {
    id: 'gerichte', title: 'Gerichte', group: 'Duell',
    sentence: 'Der Richter bewertet Muster statt einzelner Taten, mit 0 bis 3 Hammerschlägen pro Kategorie. Jede Stufe braucht einen Beleg aus den Daten.',
    formula: () => <Formula label="Gerichts-Funken" legend={[{ key: 's', symbol: 'Stufe', text: '0 bis 3 Hammerschläge, höchstens eine 3 pro Urteil' }, { key: 'D', symbol: 'D', text: 'den Mittelwert von D im Zeitraum, nur bei markierten Kategorien' }]}>
      <>Zwischengericht<Op>:</Op>Funken<Op>=</Op><Sym k="s">Stufe</Sym><Op>·</Op>10</>
      <>Monatsgericht<Op>:</Op>Funken<Op>=</Op><Sym k="s">Stufe</Sym><Op>·</Op>20</>
      <>bei markierten Kategorien<Op>· </Op><Sym k="D">D</Sym></>
    </Formula>,
    mine: (ctx) => { const line = lineFor(ctx, ['G-ZWISCHEN', 'G-MONAT']); return line ? calcLines(line) : null; },
    visual: () => <p className="text-[13px] leading-relaxed" style={{ color: DIM }}>Das Los: 5 Stapel, aus jedem 1 Karte. Das Siegel ist wie ein versiegelter Umschlag: Der Inhalt steht fest, bevor ihn jemand öffnet. Beim Urteil wird es aufgedeckt, und jeder kann prüfen, dass Karten und Siegel zusammenpassen.</p>,
    why: 'Die Regeln bezahlen die einzelne Tat, der Richter das Muster. Er sieht nur „Schmied A“ oder „Schmied B“, nie Namen, Gegner oder Spielstand.',
  },
  {
    id: 'zunftbuch', title: 'Zunftbuch und Plausibilität', group: 'Grundlagen',
    sentence: 'Jede Zahl der Feuerprobe ist die Summe der Zeilen im Zunftbuch, und jede Zeile zeigt ihre Rechnung. Es wird nur angehängt, nie geändert.',
    visual: () => <ul className="space-y-1.5 text-[13px]" style={{ color: DIM }}>
      {[['glimmend', 'vorläufig'], ['Glut', 'fest'], ['ausgesetzt', 'wird geprüft'], ['storniert', 'durch Gegenbuchung aufgehoben'], ['nachgetragen', 'zählt, aber sichtbar markiert']].map(([k, v]) => <li key={k}><span className="font-semibold" style={{ color: TEXT }}>{k}</span> = {v}</li>)}
    </ul>,
    why: 'Auffälliges (doppelte Einheiten, Sprünge über 30 %, Tage über 6.000 kcal) wird nach festen Regeln ausgesetzt, nicht nach Gefühl. Ein Gewichtsausreißer fliegt nur aus dem Trend, das Wiegen zählt trotzdem.',
  },
];

function Sub({ children }: { children: ReactNode }) {
  return <sub className="text-[0.62em]" style={{ verticalAlign: '-0.3em' }}>{children}</sub>;
}

export const CHAPTER_FOR_RULE: Record<string, string> = {
  'R-SATZ': 'saetze', 'R-PR': 'rekorde', 'R-TRACK': 'tracken', 'R-KCAL': 'kalorien', 'R-PROT': 'protein', 'R-WIEG': 'wiegen',
  'R-TREND': 'trend', 'R-MEIL': 'meilensteine', 'R-AUFTRAG': 'auftraege', 'R-BAHN': 'bahnen', 'G-ZWISCHEN': 'gerichte', 'G-MONAT': 'gerichte',
};

