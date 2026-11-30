import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { PointerEvent, WheelEvent } from 'react';
import { animate, useReducedMotion } from 'motion/react';
import type { AnimationPlaybackControls } from 'motion/react';
import type { WeightHistoryData, WeightHistoryEntry } from '../api/api';
import { TEXT } from './track/trackUtils';
import { arrivalDay, dayIndex, dayIso, levelAt, weightTrend } from './weightTrend';

const W = 320;
const H = 168;
const PAD_X = 6;
const TOP = 20;
const BOTTOM = 24;
const INNER_W = W - PAD_X * 2;
const INNER_H = H - TOP - BOTTOM;
// Forge colours: the trend glows like a bar of hot metal, the goal in gold, falling behind in hot orange.
const LINE = '#ffb35c';
const GOLD = '#ffd38f';
const BEHIND = '#ff9f6e';
const DIM = 'rgba(242,236,226,0.45)';

// "Now" sits at three quarters of the width, with about five past days to its left and two ahead.
const FOCUS_X = PAD_X + INNER_W * 0.75;
const DAYS_LEFT = 5.5;
const DAY_W = (INNER_W * 0.75) / DAYS_LEFT;
const DAYS_RIGHT = (INNER_W * 0.25) / DAY_W;
// The forecast always reaches at least this far beyond today (and to the goal date and arrival).
const MIN_HORIZON = 21;
const MIN_HALF_KG = 0.8;
const DRAG_SLOP = 5;

const kg = (value: number) => value.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const berlinToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const dateOf = (day: number) => new Date(`${dayIso(day)}T12:00:00Z`);
const dayLong = (day: number) => dateOf(day).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const dayShort = (day: number) => dateOf(day).toLocaleDateString('de-DE', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const weekday = (day: number) => dateOf(day).toLocaleDateString('de-DE', { weekday: 'short', timeZone: 'UTC' }).replace('.', '');
const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/** Smooth path with horizontal tangents: round like a trend line, never overshoots a point. */
function smooth(points: { x: number; y: number }[]): string {
  return points.reduce((path, point, index) => {
    if (index === 0) return `M${point.x.toFixed(1)} ${point.y.toFixed(1)}`;
    const previous = points[index - 1];
    const mid = (previous.x + point.x) / 2;
    return `${path} C${mid.toFixed(1)} ${previous.y.toFixed(1)} ${mid.toFixed(1)} ${point.y.toFixed(1)} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`;
  }, '');
}

/**
 * Weight on a day-by-day timeline that can be swiped into the past and the future.
 * Today sits at three quarters of the width, vertically centred on the trend; weigh-ins are dots,
 * the Kalman trend is the solid line and its forecast (with a ±1σ band) runs on dashed up to the goal.
 * Tap a dot to read that weigh-in.
 */
export default function WeightJourney({ entries, goal }: { entries: WeightHistoryEntry[]; goal: WeightHistoryData['goal'] | null }) {
  const reduceMotion = useReducedMotion();
  const uid = useId().replace(/:/g, '');
  const today = dayIndex(berlinToday());
  const targetKg = goal?.target_kg ?? null;
  const startKg = goal?.start_kg ?? entries[0]?.weight_kg ?? null;
  const targetDay = goal?.target_date ? dayIndex(goal.target_date) : null;
  const losing = targetKg !== null && startKg !== null && targetKg < startKg;

  const model = useMemo(() => {
    const firstGuess = weightTrend(entries, today);
    if (!firstGuess) return null;
    const eta = targetKg !== null && entries.length >= 5 ? arrivalDay(firstGuess, today, targetKg, losing) : null;
    const end = Math.max(today + MIN_HORIZON, (targetDay ?? 0) + 7, eta !== null ? Math.min(eta + 7, today + 400) : 0);
    const trend = weightTrend(entries, end)!;
    return { trend, eta, end, weighed: new Map(entries.map((entry) => [dayIndex(entry.date), entry.weight_kg])) };
  }, [entries, today, targetKg, targetDay, losing]);

  const [focus, setFocus] = useState(today);
  const [selected, setSelected] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const motionRef = useRef<AnimationPlaybackControls | null>(null);
  const drag = useRef<{ id: number; x: number; y: number; focus: number; moved: boolean; samples: { t: number; f: number }[] } | null>(null);
  const wheelTimer = useRef<number | undefined>(undefined);

  const minFocus = model ? Math.min(today, model.trend.first + Math.floor(DAYS_LEFT) - 1) : today;
  // With a goal the view stops where the goal ends: at the later of target date and expected arrival.
  const goalEnd = model ? Math.max(targetDay ?? -Infinity, model.eta ?? -Infinity) : -Infinity;
  const maxFocus = model ? Math.max(today, Number.isFinite(goalEnd) ? Math.min(goalEnd, model.end - Math.floor(DAYS_RIGHT)) : model.end - Math.floor(DAYS_RIGHT)) : today;

  // A new day jumps back to today.
  const [shownToday, setShownToday] = useState(today);
  if (shownToday !== today) { setShownToday(today); setFocus(today); }
  useEffect(() => () => { motionRef.current?.stop(); window.clearTimeout(wheelTimer.current); }, []);

  if (!model || entries.length === 0) return null;
  const { trend, eta, weighed } = model;

  const glideTo = (target: number, velocity = 0) => {
    motionRef.current?.stop();
    const to = clamp(Math.round(target), minFocus, maxFocus);
    if (reduceMotion) { setFocus(to); return; }
    motionRef.current = animate(focus, to, { type: 'spring', stiffness: 260, damping: 32, velocity, onUpdate: setFocus });
  };

  // ── geometry ──
  const x = (day: number) => FOCUS_X + (day - focus) * DAY_W;
  const fromDay = Math.floor(focus - DAYS_LEFT - 1);
  const toDay = Math.ceil(focus + DAYS_RIGHT + 1);
  const centre = levelAt(trend, clamp(focus, trend.first, model.end));

  // Scale so the visible weigh-ins and trend fit; values fade in at the edges so the scale never jumps.
  let half = MIN_HALF_KG;
  for (let day = fromDay; day <= toDay; day++) {
    const weight = clamp(Math.min(day - (focus - DAYS_LEFT - 1), focus + DAYS_RIGHT + 1 - day), 0, 1);
    const point = trend.at(day);
    const values = [weighed.get(day), point && !point.forecast ? point.level : undefined];
    for (const value of values) if (value !== undefined) half = Math.max(half, Math.abs(value - centre) * 1.2 * weight);
    // Ahead of the last weigh-in the forecast band is kept in view up to a few kilos.
    if (point?.forecast && entries.length >= 5) half = Math.max(half, (Math.abs(point.level - centre) + Math.min(point.sd, 2.5)) * 1.15 * weight);
  }
  const y = (value: number) => TOP + INNER_H / 2 - ((value - centre) / half) * (INNER_H / 2);

  const visible = trend.points.filter((point) => point.day >= fromDay && point.day <= toDay);
  const past = visible.filter((point) => point.day <= trend.lastObserved);
  // Below five weigh-ins the slope is mostly noise, so no forecast is drawn yet.
  const future = entries.length >= 5 ? visible.filter((point) => point.day >= trend.lastObserved) : [];
  const band = future.length > 1
    ? `M${future.map((point) => `${x(point.day).toFixed(1)} ${y(point.level + point.sd).toFixed(1)}`).join(' L')} L${[...future].reverse().map((point) => `${x(point.day).toFixed(1)} ${y(point.level - point.sd).toFixed(1)}`).join(' L')} Z`
    : null;
  const dots = [...weighed].filter(([day]) => day >= fromDay && day <= toDay);
  const todayPoint = trend.at(today);

  // ── header ──
  const focusDay = Math.round(focus);
  const focusPoint = trend.at(focusDay);
  let label: string;
  let value: number | null;
  let spread: number | null = null;
  if (selected !== null) {
    label = `Gewogen · ${dayLong(selected)}`;
    value = weighed.get(selected) ?? null;
  } else if (focusPoint && focusDay > trend.lastObserved && focusDay > today) {
    label = `Prognose · ${dayLong(focusDay)}`;
    value = focusPoint.level;
    spread = focusPoint.sd;
  } else {
    label = `Trend · ${focusDay === today ? 'heute' : dayLong(focusDay)}`;
    value = focusPoint?.level ?? null;
  }
  const currentLevel = todayPoint?.level ?? trend.points[trend.points.length - 1].level;
  const browsing = selected !== null || focusDay !== today;
  const reached = targetKg !== null && (losing ? currentLevel <= targetKg : currentLevel >= targetKg);
  const onTime = eta !== null && (targetDay === null || eta <= targetDay);
  const forecastAtTarget = targetDay !== null && targetDay > today ? trend.at(targetDay) : null;

  // ── interaction ──
  const toViewBox = (clientX: number) => {
    const box = svgRef.current?.getBoundingClientRect();
    return box && box.width > 0 ? ((clientX - box.left) / box.width) * W : null;
  };
  const tap = (clientX: number) => {
    const px = toViewBox(clientX);
    if (px === null) return;
    const day = focus + (px - FOCUS_X) / DAY_W;
    const nearest = dots.reduce<number | null>((best, [candidate]) => (best === null || Math.abs(candidate - day) < Math.abs(best - day) ? candidate : best), null);
    setSelected((previous) => (nearest === null || Math.abs(nearest - day) > 0.6 || previous === nearest ? null : nearest));
  };
  const onPointerDown = (event: PointerEvent<SVGSVGElement>) => {
    motionRef.current?.stop();
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, focus, moved: false, samples: [{ t: event.timeStamp, f: focus }] };
  };
  const onPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    const state = drag.current;
    if (!state || state.id !== event.pointerId) return;
    const box = svgRef.current?.getBoundingClientRect();
    if (!box || box.width === 0) return;
    const dx = event.clientX - state.x;
    if (!state.moved) {
      if (Math.abs(dx) < DRAG_SLOP || Math.abs(dx) < Math.abs(event.clientY - state.y)) return;
      state.moved = true;
      setSelected(null);
      svgRef.current?.setPointerCapture(event.pointerId);
    }
    const next = clamp(state.focus - ((dx / box.width) * W) / DAY_W, minFocus - 0.4, maxFocus + 0.4);
    state.samples = [...state.samples.filter((sample) => event.timeStamp - sample.t < 100), { t: event.timeStamp, f: next }];
    setFocus(next);
  };
  const onPointerUp = (event: PointerEvent<SVGSVGElement>) => {
    const state = drag.current;
    drag.current = null;
    if (!state || state.id !== event.pointerId) return;
    if (!state.moved) { tap(event.clientX); return; }
    const [oldest, newest] = [state.samples[0], state.samples[state.samples.length - 1]];
    const elapsed = (newest.t - oldest.t) / 1000;
    const velocity = elapsed > 0 ? (newest.f - oldest.f) / elapsed : 0; // days per second
    glideTo(newest.f + velocity * 0.25, velocity);
  };
  const onPointerCancel = () => {
    if (drag.current?.moved) glideTo(focus);
    drag.current = null;
  };
  const onWheel = (event: WheelEvent<SVGSVGElement>) => {
    if (Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
    motionRef.current?.stop();
    setSelected(null);
    setFocus((previous) => clamp(previous + event.deltaX / 40, minFocus, maxFocus));
    window.clearTimeout(wheelTimer.current);
    wheelTimer.current = window.setTimeout(() => setFocus((previous) => clamp(Math.round(previous), minFocus, maxFocus)), 160);
  };

  const ticks: number[] = [];
  for (let day = Math.ceil(focus - DAYS_LEFT); day <= Math.floor(focus + DAYS_RIGHT); day++) ticks.push(day);
  const targetY = targetKg !== null ? y(targetKg) : null;
  const startY = startKg !== null && goal?.start_kg != null ? y(startKg) : null;
  const inside = (value: number) => value >= TOP - 2 && value <= H - BOTTOM + 2;

  return (
    <div>
      {/* At rest the card above already says it all; the header only speaks while browsing. */}
      <div className="flex min-h-[34px] items-end justify-between gap-3">
        {browsing ? <div>
          <div className="text-[10px]" style={{ color: DIM }}>{label}</div>
          <div className="forge-display text-[22px]" style={{ color: TEXT }}>
            {value !== null ? kg(value) : '–'}
            <span className="ml-0.5 text-[11px]" style={{ color: DIM }}>kg</span>
            {spread !== null && <span className="ml-1 text-[11px]" style={{ color: DIM }}>± {kg(spread)}</span>}
          </div>
        </div> : <div className="pb-0.5 text-[10.5px]" style={{ color: DIM }}>← Verlauf · wischen · Prognose →</div>}
        {!browsing && targetKg !== null && !reached && eta !== null && entries.length >= 5 && (
          <button type="button" className="tap pb-0.5 text-[11px] tabular-nums" onClick={() => { setSelected(null); glideTo(Math.min(eta, maxFocus)); }} style={{ color: onTime ? GOLD : BEHIND }}>
            Ankunft →
          </button>
        )}
      </div>

      <div className="relative">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          className="mt-1 block w-full cursor-grab select-none active:cursor-grabbing"
          style={{ touchAction: 'pan-y' }}
          role="img"
          aria-label={`Gewichtsverlauf, ${entries.length} Messungen${targetKg !== null ? `, Ziel ${kg(targetKg)} kg` : ''}. Zum Blättern wischen.`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerCancel}
          onWheel={onWheel}
        >
          <defs>
            <clipPath id={`${uid}-plot`}><rect x={PAD_X} y={TOP - 6} width={INNER_W} height={INNER_H + 12} /></clipPath>
            <linearGradient id={`${uid}-fade`} x1="0" x2="1" y1="0" y2="0">
              <stop offset="0" stopColor="white" stopOpacity={0} />
              <stop offset="0.06" stopColor="white" stopOpacity={1} />
              <stop offset="0.94" stopColor="white" stopOpacity={1} />
              <stop offset="1" stopColor="white" stopOpacity={0} />
            </linearGradient>
            {/* The trend heats up towards today. */}
            <linearGradient id={`${uid}-heat`} gradientUnits="userSpaceOnUse" x1={PAD_X} x2={FOCUS_X} y1="0" y2="0">
              <stop offset="0" stopColor="#b3261e" />
              <stop offset="0.6" stopColor="#ff7a1a" />
              <stop offset="1" stopColor={GOLD} />
            </linearGradient>
            <mask id={`${uid}-edges`}><rect x={0} y={0} width={W} height={H} fill={`url(#${uid}-fade)`} /></mask>
          </defs>

          <g clipPath={`url(#${uid}-plot)`} mask={`url(#${uid}-edges)`}>
            {/* future side */}
            <rect x={x(today + 0.5)} y={TOP - 6} width={Math.max(0, W - x(today + 0.5))} height={INNER_H + 12} fill="rgba(242,236,226,0.025)" />
            {ticks.map((day) => (
              <line key={`grid-${day}`} x1={x(day)} x2={x(day)} y1={TOP - 4} y2={H - BOTTOM + 4} stroke="rgba(242,236,226,0.05)" strokeWidth={1} />
            ))}

            {startY !== null && inside(startY) && (
              <line x1={0} x2={W} y1={startY} y2={startY} stroke="rgba(242,236,226,0.25)" strokeWidth={1} strokeDasharray="4 4" />
            )}
            {targetY !== null && inside(targetY) && (
              <line x1={0} x2={W} y1={targetY} y2={targetY} stroke={GOLD} strokeOpacity={0.6} strokeWidth={1} strokeDasharray="4 4" />
            )}
            {targetDay !== null && (
              <line x1={x(targetDay)} x2={x(targetDay)} y1={TOP - 4} y2={H - BOTTOM + 4} stroke={GOLD} strokeOpacity={0.4} strokeWidth={1} strokeDasharray="2 3" />
            )}

            {band && <path d={band} fill={LINE} opacity={0.1} className="wj-fade-in" />}
            {future.length > 1 && (
              <path d={smooth(future.map((point) => ({ x: x(point.day), y: y(point.level) })))} fill="none" stroke={LINE} strokeOpacity={0.8} strokeWidth={2} strokeDasharray="1 5" strokeLinecap="round" className="wj-fade-in" />
            )}
            {past.length > 1 && (
              <path d={smooth(past.map((point) => ({ x: x(point.day), y: y(point.level) })))} fill="none" stroke={`url(#${uid}-heat)`} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" pathLength={1} className="nut-draw" style={{ filter: 'drop-shadow(0 0 4px rgba(255,140,40,0.45))' }} />
            )}

            {dots.map(([day, weight], index) => (
              <circle
                key={`raw-${day}`}
                cx={x(day)} cy={y(weight)} r={selected === day ? 4.5 : 2.8}
                fill={selected === day ? '#16130f' : LINE} stroke={LINE} strokeWidth={selected === day ? 2 : 0}
                opacity={selected === day ? 1 : 0.55}
                className="nut-pop" style={{ ['--d' as string]: `${0.3 + index * 0.03}s` }}
              />
            ))}
            {targetDay !== null && targetKg !== null && (
              <circle cx={x(targetDay)} cy={y(targetKg)} r={3.8} fill="#16130f" stroke={GOLD} strokeWidth={1.8} />
            )}
            {todayPoint && (
              <circle cx={x(today)} cy={y(todayPoint.level)} r={5} fill="#16130f" stroke={GOLD} strokeWidth={2.4} className="nut-pop" style={{ ['--d' as string]: '0.9s' }} />
            )}
            {selected !== null && (
              <line x1={x(selected)} x2={x(selected)} y1={TOP - 4} y2={H - BOTTOM + 4} stroke="rgba(255,179,92,0.4)" strokeWidth={1} />
            )}
          </g>

          {/* goal labels, pinned to the edge when the line is out of view */}
          {targetY !== null && targetKg !== null && (
            <text x={W - PAD_X - 2} y={inside(targetY) ? targetY - 4 : targetY < TOP ? TOP + 6 : H - BOTTOM - 4} fontSize={9.5} textAnchor="end" fill={GOLD} opacity={inside(targetY) ? 1 : 0.7}>
              Ziel {kg(targetKg)}{inside(targetY) ? '' : targetY > H - BOTTOM ? ' ↓' : ' ↑'}
            </text>
          )}
          {startY !== null && startKg !== null && inside(startY) && (
            <text x={PAD_X + 2} y={startY - 4} fontSize={9.5} fill="rgba(242,236,226,0.45)">Start {kg(startKg)}</text>
          )}
          {forecastAtTarget && targetDay !== null && x(targetDay) > PAD_X + 20 && x(targetDay) < W - PAD_X - 20 && (
            <text x={x(targetDay)} y={TOP - 9} fontSize={9} textAnchor="middle" fill={GOLD} opacity={0.8}>Zieldatum</text>
          )}

          {ticks.map((day) => {
            const isToday = day === today;
            const opacity = clamp(Math.min(x(day) - PAD_X, W - PAD_X - x(day)) / 14, 0, 1);
            return (
              <text key={`tick-${day}`} x={x(day)} y={H - 6} fontSize={9} textAnchor="middle" opacity={opacity}
                fill={isToday ? GOLD : day > today ? 'rgba(242,236,226,0.28)' : 'rgba(242,236,226,0.4)'} fontWeight={isToday ? 600 : 400}>
                {isToday ? 'Heute' : dateOf(day).getUTCDate() === 1 ? dayShort(day) : `${weekday(day)} ${dateOf(day).getUTCDate()}`}
              </text>
            );
          })}
        </svg>

        {focusDay !== today && (
          <button type="button" onClick={() => { setSelected(null); glideTo(today); }}
            className="tap absolute top-1 rounded-full px-2 py-0.5 text-[10px]"
            style={{ [focusDay > today ? 'left' : 'right']: 4, background: 'rgba(255,154,60,0.14)', color: LINE }}>
            {focusDay > today ? '← Heute' : 'Heute →'}
          </button>
        )}
      </div>
    </div>
  );
}
