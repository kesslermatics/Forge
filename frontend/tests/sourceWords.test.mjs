// Which of the user's own words light up for the recognised foods, and when a product's name needs an explanation.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createServer } from 'vite';

let vite;
let markWords;
let names;
before(async () => {
  vite = await createServer({ server: { middlewareMode: true, ws: false, hmr: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
  ({ markWords, names } = await vite.ssrLoadModule('/src/components/track/sourceWords.ts'));
});
after(() => vite?.close());

const lit = (text, foods, food) => markWords(text, foods).filter((word) => word.food === food).map((word) => word.text).join('');

test('a food lights up with its amount, the rest of the text stays as it is', () => {
  const text = '350 g Lasagne, dazu ein Tomaten-Mozzarella-Salat und eine Cola Zero';
  const foods = ['Lasagne', 'Tomaten-Mozzarella-Salat', 'Cola Zero'];
  assert.equal(markWords(text, foods).map((word) => word.text).join(''), text);
  assert.equal(lit(text, foods, 0), '350 g Lasagne,');
  assert.equal(lit(text, foods, 1), 'ein Tomaten-Mozzarella-Salat');
  assert.equal(lit(text, foods, 2), 'eine Cola Zero');
});

test('endings and compounds meet, short and common words do not', () => {
  assert.equal(lit('zwei Eier mit Speck', ['Ei', 'Speck'], 0), 'zwei Eier');
  assert.equal(lit('eine Butterbrezel', ['Brezel'], 0), 'eine Butterbrezel');
  assert.equal(lit('Reis und Eis', ['Eis'], 0), 'Eis');
  assert.equal(lit('mit etwas Öl', ['Nudeln mit Soße'], 0), '');
});

test('text without a match and empty results change nothing', () => {
  assert.deepEqual(markWords('', ['Reis']), []);
  assert.ok(markWords('irgendwas\nmit Umbruch', []).every((word) => word.food === null));
});

test('a product is only explained when its name does not say what was recognised', () => {
  assert.ok(names('Hähnchenbrust roh', 'Hähnchenbrust'));
  assert.ok(names('Himbeere roh', 'Himbeeren frisch'));
  assert.ok(names('Coca-Cola Zero Zucker', 'Cola Zero'));
  assert.ok(!names('Kaffeeweißer', 'Milch'));
  assert.ok(!names('Reis', 'Eis'));
});
