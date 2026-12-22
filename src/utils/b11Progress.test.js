import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseB11Done, recordB11Done, countB11Done, loadB11Done, saveB11Done, B11_DONE_KEY } from './b11Progress.js';

test('parseB11Done tolerates junk and clamps scores', () => {
  assert.deepEqual(parseB11Done(null), {});
  assert.deepEqual(parseB11Done('not json'), {});
  assert.deepEqual(parseB11Done('[1,2]'), {});
  assert.deepEqual(
    parseB11Done(JSON.stringify({ a: { score: 9, total: 5, at: 1 }, b: { score: 1, total: 0 }, c: 'x' })),
    { a: { score: 5, total: 5, at: 1 } },
  );
});

test('recordB11Done keeps best score and does not mutate', () => {
  const first = recordB11Done({}, 'exercise:x', 3, 5, 100);
  assert.deepEqual(first, { 'exercise:x': { score: 3, total: 5, at: 100 } });
  const worse = recordB11Done(first, 'exercise:x', 1, 5, 200);
  assert.equal(worse['exercise:x'].score, 3);
  assert.equal(first['exercise:x'].score, 3);
  const better = recordB11Done(worse, 'exercise:x', 5, 5, 300);
  assert.equal(better['exercise:x'].score, 5);
  assert.deepEqual(recordB11Done(first, '', 1, 1), first);
  assert.deepEqual(recordB11Done(first, 'y', 1, 0), first);
});

test('countB11Done + storage round-trip', () => {
  const store = new Map();
  const fake = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
  };
  const done = recordB11Done(recordB11Done({}, 'a', 2, 2), 'b', 1, 4);
  saveB11Done(done, fake);
  assert.ok(store.has(B11_DONE_KEY));
  const loaded = loadB11Done(fake);
  assert.equal(countB11Done(loaded, ['a', 'b', 'c']), 2);
  assert.equal(countB11Done(null, ['a']), 0);
});
