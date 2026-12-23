import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { dropFresh, forget, loadFresh, peekFresh, putFresh } from '../src/loading/fresh.ts';

const keep = { keepMs: 60_000 };
const counter = () => { let calls = 0; return { ask: () => Promise.resolve(++calls), get calls() { return calls; } }; };

beforeEach(() => forget());

test('the press and the page share one request', async () => {
  const source = counter();
  const [first, second] = await Promise.all([loadFresh('a', source.ask, keep), loadFresh('a', source.ask, keep)]);
  assert.deepEqual([first, second, source.calls], [1, 1, 1]);
  assert.equal(peekFresh('a'), 1);
});

test('a write throws away what it may have changed, also while the answer is on its way', async () => {
  const source = counter();
  const food = { ...keep, changedBy: /^\/api\/nutrition/ };
  const early = loadFresh('food', source.ask, food);
  forget('/api/nutrition/entries');
  await early;
  assert.equal(peekFresh('food'), undefined);
  assert.equal(await loadFresh('food', source.ask, food), 2);
});

test('writes elsewhere leave it alone, a source without addresses falls with every write', async () => {
  const source = counter();
  await loadFresh('food', source.ask, { ...keep, changedBy: /^\/api\/nutrition/ });
  await loadFresh('home', source.ask, keep);
  forget('/api/forge/plans');
  assert.equal(peekFresh('food'), 1);
  assert.equal(peekFresh('home'), undefined);
});

test('a failure is not kept', async () => {
  await assert.rejects(loadFresh('a', () => Promise.reject(new Error('offline')), keep));
  assert.equal(await loadFresh('a', () => Promise.resolve('there'), keep), 'there');
});

test('answers grow old, own changes are remembered until dropped', async () => {
  await loadFresh('old', () => Promise.resolve(1), { keepMs: 0 });
  assert.equal(peekFresh('old'), undefined);
  putFresh('own', 5, keep);
  assert.equal(await loadFresh('own', () => Promise.resolve(6), keep), 5);
  dropFresh('own');
  assert.equal(peekFresh('own'), undefined);
});
