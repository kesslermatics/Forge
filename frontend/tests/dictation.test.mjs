// Dictated words land in the text field as if they had been typed.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createServer } from 'vite';

let vite;
let addSpoken;
let tidySpoken;
before(async () => {
  vite = await createServer({ server: { middlewareMode: true, ws: false, hmr: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
  ({ addSpoken, tidySpoken } = await vite.ssrLoadModule('/src/components/track/dictation.ts'));
});
after(() => vite?.close());

const add = (text, spoken, limit = 4000) => addSpoken(text, spoken, limit).text;

test('units are written short, as in the example of the field', () => {
  assert.equal(tidySpoken('50 Gramm Haferflocken, 1 Apfel, 30 Gramm Proteinpulver.'), '50 g Haferflocken, 1 Apfel, 30 g Proteinpulver');
  assert.equal(tidySpoken(' 1,5 Liter Wasser\nund 2 Kilo Kartoffeln '), '1,5 l Wasser und 2 kg Kartoffeln');
  assert.equal(tidySpoken('200 Milliliter Milch, 1 Kilogramm Reis'), '200 ml Milch, 1 kg Reis');
  assert.equal(tidySpoken('ein halber Liter Milch'), 'ein halber Liter Milch');
  assert.equal(tidySpoken('3 Literflaschen'), '3 Literflaschen');
});

test('what is there stays, the new words follow', () => {
  assert.equal(add('', '50 Gramm Haferflocken.'), '50 g Haferflocken');
  assert.equal(add('50 g Haferflocken', 'Ein Apfel.'), '50 g Haferflocken, ein Apfel');
  assert.equal(add('50 g Haferflocken ', 'Milch'), '50 g Haferflocken, Milch');
  assert.equal(add('50 g Haferflocken,', '1 Apfel'), '50 g Haferflocken, 1 Apfel');
  assert.equal(add('50 g Haferflocken und', '1 Apfel'), '50 g Haferflocken und 1 Apfel');
  assert.equal(add('50 g Haferflocken', 'Und 30 Gramm Whey'), '50 g Haferflocken und 30 g Whey');
  assert.equal(add('Haferflocken\n', 'Ein Apfel'), 'Haferflocken\nEin Apfel');
});

test('the start of the new words is known, so they can light up', () => {
  const { text, from } = addSpoken('Reis', 'Huhn', 4000);
  assert.equal(text.slice(from), 'Huhn');
  assert.deepEqual(addSpoken('Reis', ' . ', 4000), { text: 'Reis', from: 4 });
  assert.deepEqual(addSpoken('Reis', 'Huhn', 5), { text: 'Reis,', from: 5 });
});
