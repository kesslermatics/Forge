/**
 * Finds the recognised foods in the text they came from, so that the user's own words can light up. Only a visual
 * hint: a food that is called something else in the text simply lights up nothing.
 */

export interface SourceWord {
  text: string;
  /** Position of the recognised food this word belongs to. */
  food: number | null;
}

/** Too common to point at a food. */
const COMMON = new Set(['und', 'mit', 'ohne', 'aus', 'vom', 'von', 'der', 'die', 'das', 'dem', 'den', 'ein', 'eine', 'einen', 'einer', 'dazu', 'noch', 'etwas', 'frisch', 'gekocht', 'gebraten', 'gegart', 'roh', 'natur']);
/** "350 g", "½", "2 EL", "eine", "halbe Dose": what stands before a food and belongs to it. */
const AMOUNT = /^(?:\d+(?:[.,/]\d+)?(?:g|kg|ml|cl|l|x)?|[½¼¾]|g|gramm|kg|ml|cl|l|liter|x|el|tl|stück|stk|scheiben?|dosen?|gläser|glas|becher|packung(?:en)?|portion(?:en)?|tassen?|ein|eine|einen|einer|zwei|drei|vier|halbe[rsn]?)$/i;

const plain = (word: string) => word.toLowerCase().replace(/^[^\p{L}\p{N}½¼¾]+|[^\p{L}\p{N}]+$/gu, '');
/** Without the ending: "Tomaten" and "Tomate", "Eier" and "Ei" meet here. */
const stem = (word: string) => word.replace(/(?:en|er|es|e|n|s)$/, '');

function same(word: string, name: string): boolean {
  if (word === name) return true;
  const a = stem(word);
  const b = stem(name);
  if (a === b) return a.length > 1;
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  // "Butterbrezel" for "Brezel", "Lasagneplatten" for "Lasagne".
  return short.length >= 4 && (long.startsWith(short) || long.endsWith(short));
}

/** The words of a name that say what it is. */
const keywords = (name: string) => name.split(/[^\p{L}\p{N}]+/u).map((part) => part.toLowerCase()).filter((part) => part.length > 1 && !COMMON.has(part));

/** Whether the product's name says what was recognised: "Himbeere roh" does for "Himbeeren frisch", "Kaffeeweißer" not for "Milch". */
export function names(product: string, recognised: string): boolean {
  const words = keywords(product);
  return keywords(recognised).every((wanted) => words.some((word) => same(word, wanted)));
}

export function markWords(text: string, foods: string[]): SourceWord[] {
  const wanted = foods.map(keywords);
  const words: SourceWord[] = text.split(/(\s+|(?<=\p{L})-(?=\p{L}))/u).filter(Boolean).map((part) => {
    const word = plain(part);
    const food = word.length > 1 && !COMMON.has(word) ? wanted.findIndex((parts) => parts.some((name) => same(word, name))) : -1;
    return { text: part, food: food < 0 ? null : food };
  });
  // The amount before a food lights up with it, and so do the gaps in between.
  words.forEach((word, index) => {
    if (word.food == null) return;
    for (let at = index - 1; at >= 0 && words[at].food == null; at -= 1) {
      const between = plain(words[at].text);
      if (between && !AMOUNT.test(between)) break;
      if (between) for (let fill = at; fill < index; fill += 1) words[fill].food ??= word.food;
    }
  });
  // "Tomaten-Mozzarella-Salat": the dash between two lit words of one food.
  words.forEach((word, index) => {
    const before = words[index - 1]?.food;
    if (word.food == null && !plain(word.text) && before != null && before === words[index + 1]?.food) word.food = before;
  });
  return words;
}
