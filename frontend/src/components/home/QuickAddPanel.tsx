import { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw, Undo2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import type { MealSlot } from '../../api/api';
import { reducedMotion } from '../exitGhost';
import { haptic } from '../navigation';
import { DrawnCheck } from '../track/ActionButton';
import Collapse from '../track/Collapse';
import type { DictationNote } from '../track/Dictation';
import { FoodRow, Leftovers } from '../track/MealRows';
import ReadingText from '../track/ReadingText';
import SwapLabel from '../track/SwapLabel';
import type { SmartLeftover } from '../track/basketStore';
import { useRowGlide } from '../track/glide';
import type { QuickAdd, QuickRow } from '../track/quickAdd';
import { SlotIcon } from '../track/shared';
import { DIM, FAINT, GOLD_METAL, ON_GOLD, SAND, berlinToday } from '../track/trackUtils';

const POP_STAGGER_MS = 70;
/** The panel has reached its height by then. */
const OPENED_MS = 320;
const NO_MEAL = 'Ohne Mahlzeit';

interface Group { key: string; name: string; rows: QuickRow[] }

/** The foods by meal, in the order of the day; yesterday's come first. */
function groupsOf(rows: QuickRow[], slots: MealSlot[]): Group[] {
  const today = berlinToday();
  const place = (row: QuickRow) => { const index = slots.findIndex((slot) => slot.id === row.slotId); return index < 0 ? slots.length : index; };
  const groups = new Map<string, Group>();
  for (const row of [...rows].sort((a, b) => a.date.localeCompare(b.date) || place(a) - place(b) || Number(a.key) - Number(b.key))) {
    const key = `${row.date}|${row.slotId}`;
    const name = slots.find((slot) => slot.id === row.slotId)?.name ?? NO_MEAL;
    const group = groups.get(key) ?? { key, name: row.date < today ? `Gestern · ${name}` : name, rows: [] };
    group.rows.push(row);
    groups.set(key, group);
  }
  return [...groups.values()];
}

function MealChoice({ slots, value, onPick }: { slots: MealSlot[]; value: string | null; onPick: (slotId: string) => void }) {
  return <div role="radiogroup" aria-label="Mahlzeit" className="mt-2.5 flex flex-wrap gap-1.5">
    {slots.map((slot) => <button key={slot.id} type="button" role="radio" aria-checked={slot.id === value} onClick={() => { if (slot.id !== value) { haptic('tap'); onPick(slot.id); } }}
      className="quick-meal tap relative hit h-9 max-w-full truncate rounded-full px-3 text-[12.5px] font-medium">{slot.name}</button>)}
  </div>;
}

/** What a spoken or typed sentence became: its words, the foods by meal and, once they are in the diary, the way back. */
function Result({ quick }: { quick: QuickAdd }) {
  const navigate = useNavigate();
  const { stage, rows, slots } = quick;
  const [opened, setOpened] = useState<{ key: string; part: 'amount' | 'swap' } | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const hold = useRowGlide(list);
  const live = stage !== 'reading';
  // Foods without a pick stay in their row until everything is through, then they are asked about below.
  const listed = live ? rows.filter((row) => row.item) : rows;
  const leftovers: SmartLeftover[] = live ? rows.flatMap((row) => row.leftover ? [{ ...row.leftover, id: row.key }] : []) : [];
  const byKey = (key: string) => rows.find((row) => row.key === key);
  const label = stage === 'reading' ? (rows.length ? 'Suche die Werte …' : 'Erkenne dein Essen …') : stage === 'saving' ? 'Trage es ein …'
    : listed.length ? 'Eingetragen' : 'Nichts eingetragen';

  return <>
    <ReadingText text={`„${quick.text}“`} parsed={quick.parsed} small />
    <ul ref={list} className="relative space-y-1.5">
      {groupsOf(listed, slots).flatMap((group) => [
        <li key={`meal-${group.key}`} data-row={`meal-${group.key}`} className="smart-pop flex items-center gap-1.5 px-0.5 pt-3 text-[12px] font-semibold" style={{ color: SAND }}><SlotIcon name={group.name} size={13} />{group.name}</li>,
        ...group.rows.map((row) => <FoodRow key={row.key} rowKey={row.key} said={row.said} item={row.item} leftover={row.leftover} live={live} delay={Number(row.key) * POP_STAGGER_MS}
          open={opened?.key === row.key ? opened.part : null} onOpen={(part) => setOpened(part && { key: row.key, part })}
          extra={slots.length > 1 && <MealChoice slots={slots} value={row.slotId} onPick={(slotId) => { hold(); quick.move(row, slotId); }} />}
          onAmount={(_, amount) => quick.setAmount(row, amount)} onConfirm={() => quick.confirm(row)}
          onSwap={(_, option, keepAmount) => quick.swap(row, option, keepAmount)} onRemove={() => { hold(); quick.remove(row); }} />),
      ])}
    </ul>
    <Leftovers title="Noch nicht eingetragen" leftovers={leftovers} minKcal={quick.minKcal} onDismiss={(key) => { const row = byKey(key); if (row) { hold(); quick.remove(row); } }}
      onAdd={(leftover, option) => { const row = byKey(leftover.id); if (row) { hold(); quick.take(row, option); } }}
      onSearch={(leftover) => {
        const row = byKey(leftover.id);
        if (row) navigate(`/nutrition/track/${row.slotId ?? 'unassigned'}?${new URLSearchParams({ q: leftover.query, ...(row.date === berlinToday() ? {} : { date: row.date }) })}`);
      }} />
    {stage !== 'failed' && <div className="mt-3 flex min-h-10 items-center gap-2">
      <p role="status" className="min-w-0 flex-1 text-[12.5px] font-medium tabular-nums" style={{ color: stage === 'done' && listed.length ? SAND : DIM }}>
        <SwapLabel id={stage === 'reading' && rows.length ? 'values' : stage} text={label} align="start" icon={stage === 'done' && listed.length ? <DrawnCheck size={15} /> : undefined} />
      </p>
      {stage === 'done' && <div className="smart-value flex shrink-0 items-center gap-1.5">
        {listed.length > 0 && <button type="button" onClick={quick.undo} className="tap relative hit flex h-10 items-center gap-1.5 rounded-xl px-2.5 text-[12.5px] font-semibold" style={{ color: DIM }}><Undo2 size={14} className="max-[379px]:hidden" />Rückgängig</button>}
        <button type="button" onClick={() => { haptic('tap'); quick.close(); }} className="tap relative hit h-10 rounded-xl px-4 text-[12.5px] font-semibold" style={{ color: SAND, background: 'rgba(239,192,98,0.1)' }}>Fertig</button>
      </div>}
    </div>}
  </>;
}

/**
 * Below the calories on Home: opens when something was said or typed and turns into the foods that went into the diary, so the
 * number above visibly grows. A hint or a failure of the microphone shows up in the same place.
 */
export default function QuickAddPanel({ quick, note, className }: { quick: QuickAdd; note: DictationNote | null; className: string }) {
  const open = quick.text !== null || quick.error !== null || note !== null;
  // While it closes it still shows what it held.
  const [shown, setShown] = useState({ quick, note });
  if (open && (shown.quick !== quick || shown.note !== note)) setShown({ quick, note });
  const panel = useRef<HTMLDivElement>(null);
  const { quick: view, note: message } = shown;

  const { watch } = quick;
  useEffect(() => watch(), [watch]);

  // What has just come up is brought into view, no further than needed.
  const reveal = useCallback((element: Element | null, block: ScrollLogicalPosition) =>
    element?.scrollIntoView({ block, behavior: reducedMotion() ? 'auto' : 'smooth' }), []);
  const step = `${open}|${quick.rows.length > 0}|${quick.stage === 'done'}`;
  const before = useRef(step);
  useEffect(() => {
    if (before.current === step) return;
    before.current = step;
    // Folding up a long result must not leave the page somewhere below the card.
    const card = panel.current?.closest('section') ?? null;
    const timer = window.setTimeout(() => {
      if (open) reveal(panel.current, 'nearest');
      else if (card && card.getBoundingClientRect().top < 0) reveal(card, 'start');
    }, OPENED_MS);
    return () => window.clearTimeout(timer);
  }, [step, open, reveal]);

  return <Collapse open={open}>
    <div ref={panel} className={`quick-panel ${className}`}>
      {view.text !== null ? <Result key={view.text} quick={view} />
        : message && <p role={message.tone === 'hint' ? 'status' : 'alert'} className="rounded-xl px-3 py-2.5 text-[12.5px] leading-snug"
          style={message.tone === 'hint' ? { color: SAND, background: 'rgba(239,192,98,0.09)' } : { color: '#fca5a5', background: 'rgba(248,113,113,0.1)' }}>{message.text}</p>}
      {view.error !== null && <div role="alert" className={`rounded-xl p-3 ${view.text === null ? '' : 'mt-3'}`} style={{ background: 'rgba(248,113,113,0.09)' }}>
        <p className="text-[12.5px] leading-snug" style={{ color: '#fca5a5' }}>{view.error}</p>
        <div className="mt-2 flex gap-1.5">
          <button type="button" onClick={quick.again} className="tap relative hit flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl text-[12.5px] font-semibold" style={{ color: ON_GOLD, background: GOLD_METAL }}><RotateCcw size={14} />Nochmal</button>
          <button type="button" onClick={quick.discard} className="tap relative hit h-10 rounded-xl px-4 text-[12.5px] font-semibold" style={{ color: FAINT }}>Verwerfen</button>
        </div>
      </div>}
    </div>
  </Collapse>;
}
