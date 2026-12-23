import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, ChevronDown, ChefHat, Loader2, Minus, Plus, X } from 'lucide-react';
import { getMealSlots, getNutritionInbox, removeNutritionInbox, type InboxRecipe, type MealSlot } from '../../api/api';
import { haptic } from '../navigation';
import { mealForNow, portionsLabel, recipeLines, type CraveHandover } from './craveRecipe';
import Collapse from './Collapse';
import { SlotIcon } from './shared';
import { BORDER, DIM, FAINT, GOLD_METAL, ON_GOLD, SAND, TEXT } from './trackUtils';

const PREVIEW_LINES = 4;
const UNASSIGNED = 'unassigned';
/** While Forge is open, a recipe sent from Crave shows up within this time (at once when Forge comes back to the front). */
const POLL_MS = 15_000;

/**
 * A recipe sent from Crave, shown where Forge opens (Home, nutrition): how much was eaten and in which meal,
 * then the meal page recognises the ingredients and opens the list to check. Hidden when nothing waits.
 */
export default function CraveInboxBanner({ initial }: { initial: { items: InboxRecipe[]; slots: MealSlot[] } }) {
  const [items, setItems] = useState<InboxRecipe[]>(initial.items);
  const [slots, setSlots] = useState<MealSlot[]>(initial.slots);
  // The recipe on screen stays while newer ones arrive; the newest comes next.
  const [pinned, setPinned] = useState<string | null>(initial.items[0]?.id ?? null);
  const [shownAtStart] = useState(initial.items.length > 0);

  useEffect(() => {
    let active = true;
    let haveSlots = shownAtStart;
    const load = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const { items: waiting } = await getNutritionInbox();
        if (!active) return;
        if (waiting.length && !haveSlots) {
          const meals = await getMealSlots().then((result) => result.items).catch(() => null);
          if (!active) return;
          if (meals) { haveSlots = true; setSlots(meals); }
        }
        setItems(waiting);
        setPinned((current) => current && waiting.some((item) => item.id === current) ? current : waiting[0]?.id ?? null);
      } catch { /* offline or logged out: try again later */ }
    };
    const onVisible = () => { if (document.visibilityState === 'visible') void load(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    const timer = window.setInterval(() => void load(), POLL_MS);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
      window.clearInterval(timer);
    };
  }, [shownAtStart]);

  const recipe = items.find((item) => item.id === pinned) ?? items[0];
  // Kept for the moment the card folds away after the last one.
  const [last, setLast] = useState(recipe);
  if (recipe && recipe !== last) setLast(recipe);
  const drop = (id: string) => { setItems((current) => current.filter((item) => item.id !== id)); setPinned(null); };
  // One that arrives while the page is open unfolds, so the page below glides instead of jumping.
  return <Collapse open={Boolean(recipe)}>
    {last && <div className="pb-4"><RecipeCard key={last.id} recipe={last} slots={slots} waiting={items.length} onDone={() => drop(last.id)} /></div>}
  </Collapse>;
}

function RecipeCard({ recipe, slots, waiting, onDone }: { recipe: InboxRecipe; slots: MealSlot[]; waiting: number; onDone: () => void }) {
  const navigate = useNavigate();
  const [portions, setPortions] = useState(() => Math.max(0.5, recipe.portions || 1));
  const [slotId, setSlotId] = useState(() => mealForNow(slots)?.id ?? UNASSIGNED);
  const [expanded, setExpanded] = useState(false);
  const [dismissing, setDismissing] = useState(false);
  const lines = recipeLines(recipe, portions);
  const shown = expanded ? lines : lines.slice(0, PREVIEW_LINES);

  const step = (direction: 1 | -1) => {
    const next = Math.round((portions + direction * 0.5) * 2) / 2;
    if (next < 0.5 || next > 20) return;
    haptic('tap');
    setPortions(next);
  };

  const check = () => {
    haptic('tap');
    const handover: CraveHandover = { id: recipe.id, title: recipe.title, text: lines.join('\n') };
    navigate(`/nutrition/track/${slotId}`, { state: { crave: handover } });
  };

  const dismiss = async () => {
    setDismissing(true);
    haptic('tap');
    try { await removeNutritionInbox(recipe.id); onDone(); }
    catch { setDismissing(false); }
  };

  return <section className="fuel forge-anim overflow-hidden rounded-[22px]" aria-label={`Rezept aus Crave: ${recipe.title}`}
    style={{ background: 'linear-gradient(165deg, rgba(239,192,98,0.11), rgba(239,192,98,0.03) 55%), #1b1712', border: `1px solid ${SAND}38` }}>
    <div className="flex items-start gap-3 p-4 pb-3">
      {recipe.image
        ? <img src={recipe.image} alt="" className="h-14 w-14 shrink-0 rounded-2xl object-cover" style={{ border: `1px solid ${BORDER}` }} />
        : <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl" style={{ color: SAND, background: 'rgba(239,192,98,0.1)' }}><ChefHat size={22} /></span>}
      <div className="min-w-0 flex-1 pt-0.5">
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em]" style={{ color: SAND }}>
          Aus Crave{waiting > 1 ? ` · noch ${waiting - 1} danach` : ''}
        </p>
        <h2 className="mt-1 line-clamp-2 text-[17px] font-semibold leading-snug" style={{ color: TEXT }}>{recipe.title}</h2>
        <p className="mt-0.5 text-[12px]" style={{ color: DIM }}>{lines.length} {lines.length === 1 ? 'Zutat' : 'Zutaten'} · Rezept für {portionsLabel(recipe.servings)}</p>
      </div>
      <button type="button" onClick={() => void dismiss()} disabled={dismissing} aria-label="Rezept verwerfen"
        className="tap -mr-1.5 -mt-1.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full disabled:opacity-40 relative hit" style={{ color: FAINT }}>
        {dismissing ? <Loader2 size={16} className="animate-spin" /> : <X size={17} />}
      </button>
    </div>

    <ul className="px-4 text-[13px] leading-[1.65] tabular-nums" style={{ color: TEXT }}>
      {shown.map((line, index) => <li key={index} className="truncate">{line}</li>)}
    </ul>
    {lines.length > PREVIEW_LINES && <button type="button" onClick={() => { haptic('tap'); setExpanded((value) => !value); }} aria-expanded={expanded}
      className="tap ml-2.5 mt-0.5 flex h-9 items-center gap-1 rounded-lg px-1.5 text-[12px] font-medium relative hit" style={{ color: DIM }}>
      {expanded ? 'Weniger zeigen' : `Alle ${lines.length} Zutaten`}
      <ChevronDown size={14} style={{ transform: expanded ? 'rotate(180deg)' : undefined, transition: 'transform 0.2s' }} />
    </button>}

    <div className="mx-4 mt-2 space-y-3.5 pb-4 pt-3.5" style={{ borderTop: '1px solid rgba(255,247,235,0.07)' }}>
      <div>
        <p className="mb-1.5 text-[12px]" style={{ color: DIM }}>Gegessen</p>
        <div className="flex items-center justify-between rounded-xl" style={{ background: 'rgba(255,247,235,0.045)', border: '1px solid rgba(255,247,235,0.09)' }}>
          <button type="button" onClick={() => step(-1)} disabled={portions <= 0.5} aria-label="Halbe Portion weniger"
            className="tap flex h-11 w-11 items-center justify-center rounded-xl disabled:opacity-25" style={{ color: SAND }}><Minus size={16} /></button>
          <span className="text-[14.5px] font-semibold tabular-nums" style={{ color: TEXT }} aria-live="polite">{portionsLabel(portions)}</span>
          <button type="button" onClick={() => step(1)} disabled={portions >= 20} aria-label="Halbe Portion mehr"
            className="tap flex h-11 w-11 items-center justify-center rounded-xl disabled:opacity-25" style={{ color: SAND }}><Plus size={16} /></button>
        </div>
      </div>
      <div>
        <p className="mb-1.5 text-[12px]" style={{ color: DIM }}>Mahlzeit</p>
        {/* Every meal at a glance, one tap picks it. Without meals the entry goes to "Ohne Mahlzeit". */}
        <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Mahlzeit">
          {(slots.length ? slots : [{ id: UNASSIGNED, name: 'Ohne Mahlzeit', position: 0 }]).map((slot) => {
            const active = slot.id === slotId;
            return <button key={slot.id} type="button" role="radio" aria-checked={active} onClick={() => { if (!active) { haptic('tap'); setSlotId(slot.id); } }}
              className="tap flex h-11 min-w-0 items-center gap-2 rounded-xl px-3 text-left text-[13.5px] font-semibold"
              style={active
                ? { color: ON_GOLD, background: GOLD_METAL, boxShadow: '0 8px 18px -12px rgba(239,192,98,0.8)' }
                : { color: TEXT, background: 'rgba(255,247,235,0.035)', border: '1px solid rgba(255,247,235,0.09)' }}>
              <span className="shrink-0" style={{ color: active ? ON_GOLD : SAND }}><SlotIcon name={slot.name} size={15} /></span>
              <span className="truncate">{slot.name}</span>
            </button>;
          })}
        </div>
      </div>
      <button type="button" onClick={check} className="btn-forge mt-1 flex h-12 w-full items-center justify-center gap-2 text-[14px]">
        Zutaten prüfen<ArrowRight size={16} />
      </button>
    </div>
  </section>;
}
