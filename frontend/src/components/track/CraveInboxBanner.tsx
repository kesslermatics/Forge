import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, ChevronDown, ChefHat, Loader2, Minus, Plus, X } from 'lucide-react';
import { getMealSlots, getNutritionInbox, removeNutritionInbox, type InboxRecipe, type MealSlot } from '../../api/api';
import { haptic } from '../navigation';
import { mealForNow, portionsLabel, recipeLines, type CraveHandover } from './craveRecipe';
import { BORDER, DIM, FAINT, SAND, TEXT } from './trackUtils';

const PREVIEW_LINES = 4;
const UNASSIGNED = 'unassigned';

/**
 * A recipe sent from Crave, shown where Forge opens (Home, nutrition): how much was eaten and in which meal,
 * then the meal page recognises the ingredients and opens the list to check. Hidden when nothing waits.
 */
export default function CraveInboxBanner() {
  const [items, setItems] = useState<InboxRecipe[]>([]);
  const [slots, setSlots] = useState<MealSlot[] | null>(null);

  useEffect(() => {
    let active = true;
    getNutritionInbox().then(async ({ items: waiting }) => {
      if (!active || !waiting.length) return;
      const meals = await getMealSlots().then((result) => result.items).catch(() => []);
      if (!active) return;
      setSlots(meals);
      setItems(waiting);
    }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  const recipe = items[0];
  if (!recipe || !slots) return null;
  const drop = (id: string) => setItems((current) => current.filter((item) => item.id !== id));
  return <RecipeCard key={recipe.id} recipe={recipe} slots={slots} waiting={items.length} onDone={() => drop(recipe.id)} />;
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
        className="tap -mr-1.5 -mt-1.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full disabled:opacity-40" style={{ color: FAINT }}>
        {dismissing ? <Loader2 size={16} className="animate-spin" /> : <X size={17} />}
      </button>
    </div>

    <ul className="px-4 text-[13px] leading-[1.65] tabular-nums" style={{ color: TEXT }}>
      {shown.map((line, index) => <li key={index} className="truncate">{line}</li>)}
    </ul>
    {lines.length > PREVIEW_LINES && <button type="button" onClick={() => { haptic('tap'); setExpanded((value) => !value); }} aria-expanded={expanded}
      className="tap ml-2.5 mt-0.5 flex h-9 items-center gap-1 rounded-lg px-1.5 text-[12px] font-medium" style={{ color: DIM }}>
      {expanded ? 'Weniger zeigen' : `Alle ${lines.length} Zutaten`}
      <ChevronDown size={14} style={{ transform: expanded ? 'rotate(180deg)' : undefined, transition: 'transform 0.2s' }} />
    </button>}

    <div className="mx-4 mt-2 space-y-2.5 pb-4 pt-3" style={{ borderTop: '1px solid rgba(255,247,235,0.07)' }}>
      <div className="flex items-center gap-3">
        <span className="w-[72px] shrink-0 text-[12.5px]" style={{ color: DIM }}>Gegessen</span>
        <div className="flex flex-1 items-center justify-between rounded-xl" style={{ background: 'rgba(255,247,235,0.045)', border: '1px solid rgba(255,247,235,0.09)' }}>
          <button type="button" onClick={() => step(-1)} disabled={portions <= 0.5} aria-label="Halbe Portion weniger"
            className="tap flex h-11 w-11 items-center justify-center rounded-xl disabled:opacity-25" style={{ color: SAND }}><Minus size={16} /></button>
          <span className="text-[14.5px] font-semibold tabular-nums" style={{ color: TEXT }} aria-live="polite">{portionsLabel(portions)}</span>
          <button type="button" onClick={() => step(1)} disabled={portions >= 20} aria-label="Halbe Portion mehr"
            className="tap flex h-11 w-11 items-center justify-center rounded-xl disabled:opacity-25" style={{ color: SAND }}><Plus size={16} /></button>
        </div>
      </div>
      <label className="flex items-center gap-3">
        <span className="w-[72px] shrink-0 text-[12.5px]" style={{ color: DIM }}>Mahlzeit</span>
        <span className="relative flex-1">
          <select value={slotId} onChange={(event) => setSlotId(event.target.value)}
            className="h-11 w-full appearance-none rounded-xl pl-3.5 pr-9 text-[14.5px] font-semibold outline-none"
            style={{ color: TEXT, background: 'rgba(255,247,235,0.045)', border: '1px solid rgba(255,247,235,0.09)', colorScheme: 'dark' }}>
            {slots.map((slot) => <option key={slot.id} value={slot.id}>{slot.name}</option>)}
            <option value={UNASSIGNED}>Ohne Mahlzeit</option>
          </select>
          <ChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" style={{ color: SAND }} />
        </span>
      </label>
      <button type="button" onClick={check} className="btn-forge mt-1 flex h-12 w-full items-center justify-center gap-2 text-[14px]">
        Zutaten prüfen<ArrowRight size={16} />
      </button>
    </div>
  </section>;
}
