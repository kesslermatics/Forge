import assert from 'node:assert/strict';
import test from 'node:test';
import { mealForNow } from '../src/components/track/craveRecipe.ts';

const slots = (...names) => names.map((name, position) => ({ id: name, name, position }));
// Berlin is one hour ahead of UTC in winter.
const at = (hour) => new Date(Date.UTC(2026, 11, 23, hour - 1, 30));
const meals = (list) => (hour) => mealForNow(list, at(hour))?.name;

test('the name says when a meal is', () => {
  const meal = meals(slots('Snacks', 'Abendessen', 'Mittagessen', 'Frühstück'));
  assert.deepEqual([8, 13, 16, 20].map(meal), ['Frühstück', 'Mittagessen', 'Snacks', 'Abendessen']);
});

test('numbered meals share the day', () => {
  const meal = meals(slots('Mahlzeit 1', 'Mahlzeit 2', 'Mahlzeit 3', 'Mahlzeit 4'));
  assert.deepEqual([3, 7, 12, 16, 20, 23].map(meal), ['Mahlzeit 1', 'Mahlzeit 1', 'Mahlzeit 2', 'Mahlzeit 3', 'Mahlzeit 4', 'Mahlzeit 4']);
  assert.equal(mealForNow([], at(12)), null);
});
