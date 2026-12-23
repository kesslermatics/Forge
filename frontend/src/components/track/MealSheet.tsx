import { useEffect, useRef, useState } from 'react';
import { Check, ImagePlus, Sparkles, X } from 'lucide-react';
import type { SmartTrackItem, SmartTrackOption } from '../../api/api';
import ForgeSheet from '../ForgeSheet';
import { haptic } from '../navigation';
import type { SheetAnchor } from '../sheetMorph';
import ActionButton, { DrawnCheck } from './ActionButton';
import Collapse from './Collapse';
import Dictation, { type DictationNote } from './Dictation';
import { FoodRow, Leftovers, type FoodRowActions } from './MealRows';
import MealTextField from './MealTextField';
import ReadingText from './ReadingText';
import RollingNumber from './RollingNumber';
import SmartSettings from './SmartSettings';
import SwapLabel from './SwapLabel';
import { basketTotals, placed, type BasketItem, type Recognition, type SmartLeftover } from './basketStore';
import { useHeightGlide, useRowGlide } from './glide';
import { useMealText } from './mealText';
import { canRecord } from './recorder';
import { MacroPills } from './shared';
import { BORDER, DIM, FAINT, SAND, TEXT, fmt, foodKey } from './trackUtils';
import { useSmartSettings, useSmartTrack } from './useSmartTrack';

/** Between two foods that pop up. */
const POP_STAGGER_MS = 70;
/** Foods that are already there when the sheet opens come in faster. */
const OPEN_STAGGER_MS = 35;

/** What a list was made from, shown above it to compare. */
export interface MealSource { photo: string | null; text: string | null }

/**
 * Text and photo tracking from the first word to the tracked meal, in one sheet that never changes places: the input
 * turns into what is read, the recognised foods pop up below and stay as the list that is checked and tracked. The gold
 * button at the bottom carries every step. Opened from the bar, it starts with the list.
 */
export default function MealSheet({
  stage, kind, photo, recipe, draft, source, items, leftovers, minKcal, slotName, remainingKcal, progress, error, anchor,
  onDraft, onPhoto, onRecognized, onAmount, onRemove, onSwap, onConfirm, onAddLeftover, onSearchLeftover, onDismissLeftover, onClear, onTrack, onClose,
}: FoodRowActions & {
  /** `input`: a text or photo is being entered or read. `list`: the foods can be checked and tracked. */
  stage: 'input' | 'list';
  kind: 'text' | 'photo';
  /** JPEG data URL of the meal photo; null while it is still being prepared. */
  photo: string | null;
  /** A recipe from Crave: its ingredient lines are recognised right away, under the recipe's name. */
  recipe?: { title: string; text: string };
  /** A text typed earlier and not sent. */
  draft: string;
  /** What the list was made from. */
  source: MealSource;
  items: BasketItem[];
  /** Foods of a text or photo that did not go into the list. */
  leftovers: SmartLeftover[];
  minKcal: number;
  slotName: string;
  /** Left of today's kcal target before this list (null without a target). */
  remainingKcal: number | null;
  progress: 'open' | 'tracking' | 'tracked';
  error: string | null;
  anchor: () => SheetAnchor | null;
  onDraft: (text: string) => void;
  onPhoto: (file: File) => void;
  /** Everything is recognised: the foods belong into the meal's list. Nothing is tracked yet. */
  onRecognized: (result: Recognition, source: MealSource) => void;
  onAddLeftover: (leftover: SmartLeftover, option: SmartTrackOption) => void;
  onSearchLeftover: (leftover: SmartLeftover) => void;
  onDismissLeftover: (id: string) => void;
  onClear: () => void;
  onTrack: () => void;
  onClose: () => void;
}) {
  const field = useMealText(recipe?.text ?? draft);
  const { text } = field;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [sourceLarge, setSourceLarge] = useState(false);
  const [voice] = useState(() => stage === 'input' && !recipe && canRecord());
  const [dictating, setDictating] = useState(false);
  const [note, setNote] = useState<DictationNote | null>(null);
  const [opened, setOpened] = useState<{ row: string; part: 'amount' | 'swap' } | null>(null);
  // A food keeps its row while it changes: from recognised to listed, and when it is swapped for another product.
  const [rowKeys, setRowKeys] = useState<Record<string, string>>({});
  const autoStarted = useRef(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const holdRows = useRowGlide(listRef);

  const { settings, error: settingsError, change: changeSettings, flush: flushSettings } = useSmartSettings();
  const { running, parsed, results, error: readError, setError: setReadError, start } = useSmartTrack({
    flushSettings,
    onDone: (result, foods, found) => {
      const known = new Set(items.map((item) => item.key));
      const next: Record<string, string> = {};
      foods.forEach((food) => {
        const place = placed(food, found.get(food.index));
        if ('item' in place && !known.has(place.item.key)) next[place.item.key] ??= `new-${food.index}`;
      });
      holdRows();
      setRowKeys((current) => ({ ...current, ...next }));
      onRecognized(result, { photo: kind === 'photo' ? photo : null, text: text.trim() || null });
    },
  });

  const photoMode = kind === 'photo';
  const input = stage === 'input' && !running;
  const list = stage === 'list';
  const image = list ? source.photo : photoMode ? photo : null;
  const ready = photoMode ? Boolean(photo) : text.trim().length >= 2;

  const begin = () => {
    if (!input || !ready || !settings || dictating) return;
    const value = text.trim();
    haptic('tap');
    setSettingsOpen(false);
    field.settle();
    setNote(null);
    // The phone's keyboard makes room for what happens now.
    if (document.activeElement instanceof HTMLTextAreaElement) document.activeElement.blur();
    void start(photoMode && photo ? { image: photo, text: value.length >= 2 ? value : undefined } : { text: value });
  };

  // A recipe starts as soon as the settings are there (the floor applies to it as well).
  useEffect(() => {
    if (!recipe || !settings || autoStarted.current) return;
    const timer = window.setTimeout(() => { autoStarted.current = true; begin(); }, 0);
    return () => window.clearTimeout(timer);
  }, [recipe, settings]); // eslint-disable-line react-hooks/exhaustive-deps

  const written = (value: string) => { setReadError(null); if (!photoMode) onDraft(value); };

  // The foods found so far already look like the list they become.
  const reading = !list && running && parsed ? parsed.map((food) => {
    const result = results.get(food.index);
    const place = result ? placed(food, result) : null;
    return { food, item: place && 'item' in place ? place.item : undefined, leftover: place && 'leftover' in place ? place.leftover : undefined };
  }) : [];
  const listed = list || running ? items : [];
  const counted = [...listed, ...reading.flatMap(({ item }) => item ?? [])];
  const totals = basketTotals(counted);
  const after = remainingKcal == null ? null : Math.round(remainingKcal - totals.kcal);
  const unsure = list ? items.filter((item) => item.smart?.unsure).length : 0;
  const resolved = reading.filter(({ item, leftover }) => item || leftover).length;

  useHeightGlide(bodyRef, [stage, running, parsed?.length, items.length, leftovers.length, Boolean(image), sourceLarge, field.dictated].join());

  const used = new Set<string>();
  const rowOf = (item: BasketItem) => {
    let row = rowKeys[item.key] ?? item.key;
    while (used.has(row)) row += '+';
    used.add(row);
    return row;
  };
  const swap = (key: string, option: SmartTrackOption, keepAmount: boolean) => {
    const next = foodKey(option);
    holdRows();
    if (!items.some((item) => item.key === next)) setRowKeys((current) => ({ ...current, [next]: current[key] ?? key }));
    onSwap(key, option, keepAmount);
  };
  const row = (rowKey: string, delay: number, food: { said?: SmartTrackItem; item?: BasketItem; leftover?: SmartLeftover }) => <FoodRow key={rowKey} rowKey={rowKey} delay={delay} {...food}
    live={list} open={opened?.row === rowKey ? opened.part : null} onOpen={(part) => setOpened(part && { row: rowKey, part })}
    onAmount={onAmount} onRemove={(key) => { holdRows(); onRemove(key); }} onSwap={swap} onConfirm={onConfirm} />;

  const title = !list && recipe ? { id: 'recipe', text: recipe.title }
    : list ? { id: 'list', text: slotName }
      : photoMode ? { id: 'photo', text: 'Dein Teller' } : { id: 'text', text: 'Was hast du gegessen?' };

  const button = progress === 'tracked' ? { id: 'tracked', label: 'Getrackt', icon: <DrawnCheck />, working: true }
    : progress === 'tracking' ? { id: 'tracking', label: 'Wird getrackt…', working: true }
      : running && !parsed ? { id: 'read', label: photoMode ? 'Ich schaue mir das Foto an…' : 'Ich lese deinen Text…', working: true, progress: 0 }
        : running && parsed ? { id: 'match', label: `Werte suchen · ${resolved} von ${parsed.length}`, working: true, progress: 0.08 + 0.92 * (resolved / Math.max(1, parsed.length)) }
          : !list ? { id: 'start', label: 'Erkennen', icon: <Sparkles size={17} />, disabled: !settings || !ready || dictating }
            : items.length ? { id: 'track', label: items.length === 1 ? '1 Produkt tracken' : `${items.length} Produkte tracken`, icon: <Check size={17} strokeWidth={2.8} /> }
              : { id: 'close', label: 'Fertig' };
  const failure = error ?? readError ?? settingsError;
  const message: DictationNote | null = failure ? { text: failure, tone: 'error' } : input ? note : null;
  // The text stays in the box while it closes.
  const [lastMessage, setLastMessage] = useState(message);
  if (message && (message.text !== lastMessage?.text || message.tone !== lastMessage.tone)) setLastMessage(message);

  return <ForgeSheet tone="fuel" column label="Mahlzeit zusammenstellen" anchor={anchor} onClose={onClose}>
    <header className="flex shrink-0 items-center gap-2 px-4 pb-2.5">
      <h2 className="min-w-0 flex-1 text-[19px] font-semibold leading-snug tracking-tight" style={{ color: TEXT }}><SwapLabel {...title} align="start" /></h2>
      {unsure > 0 && <span className="smart-value shrink-0 rounded-full px-2.5 py-1 text-[12px] font-semibold" style={{ color: SAND, background: 'rgba(239,192,98,0.12)' }}>{unsure} prüfen</span>}
      <button type="button" onClick={onClose} aria-label="Schließen" className="tap hit relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full" style={{ color: DIM, background: 'rgba(255,247,235,0.05)' }}><X size={17} /></button>
    </header>

    <div ref={bodyRef} data-sheet-scroll inert={progress !== 'open'} className="smart-body min-h-0 flex-[0_1_auto] overflow-y-auto overscroll-contain px-4">
      {(image || (photoMode && !list)) && <div className={`smart-photo relative overflow-hidden rounded-2xl ${sourceLarge ? '' : 'h-44'}`} data-reading={running && !parsed}>
        {image ? <button type="button" disabled={!list} onClick={() => { haptic('tap'); setSourceLarge((large) => !large); }} aria-expanded={list ? sourceLarge : undefined}
          aria-label={!list ? undefined : sourceLarge ? 'Foto verkleinern' : 'Foto ganz zeigen'} className="block h-full w-full">
          <img src={image} alt="Dein Foto" className={`smart-photo-image w-full ${sourceLarge ? 'max-h-[56dvh] object-contain' : 'h-full object-cover'}`} />
        </button> : <div className="forge-skeleton h-full" />}
        {!list && <span className="smart-scan" aria-hidden="true" />}
        {input && image && <button type="button" onClick={() => fileRef.current?.click()}
          className="tap hit absolute bottom-2 right-2 flex h-9 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold"
          style={{ color: TEXT, background: 'rgba(22,19,15,0.72)', border: `1px solid ${BORDER}`, backdropFilter: 'blur(8px)' }}><ImagePlus size={14} />Anderes Foto</button>}
      </div>}
      {photoMode && <input ref={fileRef} type="file" accept="image/*" className="hidden" aria-hidden="true" tabIndex={-1}
        onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) { haptic('tap'); setReadError(null); onPhoto(file); } }} />}

      {input && <div className={photoMode ? 'pt-3.5' : 'pt-1'}>
        <MealTextField field={field} large={!photoMode} label={photoMode ? 'Ergänzungen zum Foto' : 'Was hast du gegessen?'}
          placeholder={photoMode ? 'Noch was dazu? z. B. „mit 1 EL Öl, zusammen 420 g“' : 'z. B. 200 g Tomaten, eine Mozzarella und eine Butterbrezel'}
          onWrite={(value) => { field.write(value); written(value); }} onSubmit={begin} />
        <div className="pb-1 pt-3"><SmartSettings settings={settings} open={settingsOpen} onToggle={() => setSettingsOpen((open) => !open)} onChange={changeSettings} /></div>
      </div>}
      {running && text.trim() && <div className={photoMode ? 'pt-3.5' : 'pt-1'}><ReadingText text={text} parsed={parsed} /></div>}
      {list && !source.photo && source.text && <button type="button" onClick={() => { haptic('tap'); setSourceLarge((large) => !large); }} aria-expanded={sourceLarge} aria-label="Dein Text"
        className="smart-value block w-full text-left text-[12.5px] leading-relaxed" style={{ color: FAINT }}>
        <span className={sourceLarge ? 'block whitespace-pre-wrap' : 'block truncate'}>„{source.text}“</span>
      </button>}

      {running && !parsed && !listed.length && <div className="h-4" />}
      {(listed.length > 0 || reading.length > 0) && <ul ref={listRef} className="relative space-y-1.5 pb-1 pt-3">
        {/* One array: only then a recognised food keeps its row when it moves on into the list. */}
        {[
          ...listed.map((item, index) => {
            const key = rowOf(item);
            return row(key, key.startsWith('new-') ? Number.parseInt(key.slice(4), 10) * POP_STAGGER_MS : Math.min(index, 10) * OPEN_STAGGER_MS, { item });
          }),
          ...reading.map(({ food, item, leftover }) => row(`new-${food.index}`, food.index * POP_STAGGER_MS, { said: food, item, leftover })),
        ]}
      </ul>}
      {list && <Leftovers leftovers={leftovers} minKcal={minKcal} onAdd={(leftover, option) => { holdRows(); onAddLeftover(leftover, option); }} onSearch={onSearchLeftover} onDismiss={onDismissLeftover} />}
      {list && items.length === 0 && <div className="h-3" />}
      {list && items.length > 0 && <button type="button" onClick={() => { haptic('tap'); onClear(); }}
        className="tap mx-auto mt-1 flex h-11 items-center justify-center rounded-xl px-4 text-[12.5px] font-medium" style={{ color: FAINT }}>Liste leeren</button>}
    </div>

    <footer className="smart-footer relative shrink-0 px-4 pt-3">
      <Collapse open={counted.length > 0}>
        <div className="flex items-end justify-between gap-3 px-1 pb-3">
          <p className="min-w-0">
            <span className="block text-[25px] font-semibold leading-none tracking-tight tabular-nums" style={{ color: TEXT }}><RollingNumber value={totals.kcal} /><span className="ml-1 text-[12.5px] font-normal tracking-normal" style={{ color: DIM }}>kcal</span></span>
            {after != null && <span className="mt-1.5 block truncate text-[12px] tabular-nums" style={{ color: after < 0 ? '#fca5a5' : DIM }}>{after < 0 ? `${fmt(-after)} über deinem Tagesziel` : `danach noch ${fmt(after)} offen`}</span>}
          </p>
          <div className="shrink-0 pb-px"><MacroPills totals={totals} compact /></div>
        </div>
      </Collapse>
      <Collapse open={Boolean(message)}>
        <p role={lastMessage?.tone === 'hint' ? 'status' : 'alert'} className="mb-3 rounded-xl px-3 py-2.5 text-[12.5px] leading-snug"
          style={lastMessage?.tone === 'hint' ? { color: SAND, background: 'rgba(239,192,98,0.09)' } : { color: '#fca5a5', background: 'rgba(248,113,113,0.1)' }}>{lastMessage?.text}</p>
      </Collapse>
      <div className="smart-actions" data-voice={voice && input}>
        <ActionButton {...button} onClick={() => { if (button.id === 'start') begin(); else if (button.id === 'track') { setOpened(null); onTrack(); } else onClose(); }} />
        {voice && <Dictation active={input} onText={(spoken) => { setNote(null); written(field.dictate(spoken)); }} onNote={setNote} onBusy={setDictating} />}
      </div>
      <p className="sr-only" role="status">{running || progress !== 'open' ? button.label : ''}</p>
    </footer>
  </ForgeSheet>;
}
