import type { CraveIngredient, InboxRecipe, MealSlot } from '../../api/api';

/** A recipe from Crave on its way into the meal page: the text tracking runs on `text` by itself. */
export interface CraveHandover { id: string; title: string; text: string }

const PRECISE_UNITS = new Set(['g', 'kg', 'ml', 'l']);

/** Plain decimals ("0,5" instead of "½"), whole grams from 10 g on; like Crave's "Zutaten kopieren". */
function plainAmount(amount: number, unit: string): string {
  const format = (value: number, digits: number) => value.toLocaleString('de-DE', { maximumFractionDigits: digits, useGrouping: false });
  if (PRECISE_UNITS.has(unit.trim().toLowerCase())) return amount >= 10 ? format(Math.round(amount), 0) : format(amount, 1);
  return format(amount, 2);
}

/** "200 g Mehl", "2 Eier", "Prise Salz" – scaled by `factor`; percentages are never scaled. */
export function ingredientLine(ingredient: CraveIngredient, factor = 1): string {
  const unit = ingredient.unit.trim();
  const name = ingredient.name.trim();
  if (ingredient.amount === null || !(ingredient.amount > 0)) return unit ? `${unit} ${name}` : name;
  const amount = unit === '%' ? ingredient.amount : ingredient.amount * factor;
  return [plainAmount(amount, unit), unit, name].filter(Boolean).join(' ');
}

/** The ingredient lines for the portions eaten. */
export function recipeLines(recipe: InboxRecipe, portions: number): string[] {
  const factor = portions / Math.max(0.5, recipe.servings || 1);
  return recipe.ingredients.filter((ingredient) => ingredient.name.trim()).map((ingredient) => ingredientLine(ingredient, factor));
}

export const portionsLabel = (portions: number) =>
  `${portions.toLocaleString('de-DE', { maximumFractionDigits: 1 })} ${portions === 1 ? 'Portion' : 'Portionen'}`;

/** Hours since midnight in Berlin, where Forge's days are. */
function berlinHour(now = new Date()): number {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(now);
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  return value('hour') % 24 + value('minute') / 60;
}

const MEAL_TIMES: [number, RegExp][] = [
  [10.5, /früh|breakfast|morgen/],
  [15, /mittag|lunch/],
  [17.5, /snack|zwischen|kaffee|nachmittag/],
  [24, /abend|dinner|nacht/],
];

/** The meal that fits the time of day by its name ("Abendessen" in the evening), else by its place in the day. */
export function mealForNow(slots: MealSlot[], now = new Date()): MealSlot | null {
  const hour = berlinHour(now);
  const index = MEAL_TIMES.findIndex(([until]) => hour < until);
  // The current time first, then the main meals around it.
  const order = [index, index + 1, index - 1, 3, 1].filter((position) => position >= 0 && position < MEAL_TIMES.length);
  for (const position of order) {
    const slot = slots.find((item) => MEAL_TIMES[position][1].test(item.name.toLowerCase()));
    if (slot) return slot;
  }
  // Names without a time ("Mahlzeit 1", "Mahlzeit 2", ...) share the day between 5 and 22 o'clock.
  return slots[Math.min(slots.length - 1, Math.max(0, Math.floor(((hour - 5) / 17) * slots.length)))] ?? null;
}
