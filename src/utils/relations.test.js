import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RELATIONS } from '../data/relations.js';
import { relationPoolForBook, buildRelationQuestion } from './relations.js';

test('relations dataset: size, unique words, real triples', () => {
  assert.ok(RELATIONS.length >= 300, `only ${RELATIONS.length}`);
  const b1 = RELATIONS.filter((r) => r.level === 'B1').length;
  assert.ok(b1 >= 100, `only ${b1} B1`);
  const words = RELATIONS.map((r) => r.word.toLowerCase());
  assert.equal(new Set(words).size, words.length, 'duplicate word');
  for (const r of RELATIONS) {
    assert.ok(r.word && r.synonym && r.gegenteil, JSON.stringify(r));
    const set = new Set([r.word, r.synonym, r.gegenteil].map((w) => w.toLowerCase()));
    assert.equal(set.size, 3, `overlap in ${r.word}`);
    assert.ok(['adj', 'verb', 'noun', 'adv'].includes(r.pos), r.word);
    assert.ok(['A1', 'A2', 'B1'].includes(r.level), r.word);
  }
});

test('trap question: correct + trap + 2 fillers, unique', () => {
  let seed = 42;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (const entry of RELATIONS) {
    const q = buildRelationQuestion(entry, RELATIONS, rnd);
    assert.equal(q.options.length, 4, entry.word);
    assert.equal(new Set(q.options.map((o) => o.toLowerCase())).size, 4, entry.word);
    assert.ok(q.options.includes(q.correct));
    assert.ok(q.options.includes(q.trap));
    if (q.kind === 'gegenteil') {
      assert.equal(q.correct, entry.gegenteil);
      assert.equal(q.trap, entry.synonym);
    } else {
      assert.equal(q.correct, entry.synonym);
      assert.equal(q.trap, entry.gegenteil);
    }
  }
});

test('book pool gating', () => {
  assert.ok(relationPoolForBook('a1.1').every((r) => r.level === 'A1'));
  assert.ok(relationPoolForBook('a2.1').every((r) => r.level !== 'B1'));
  assert.equal(relationPoolForBook('b1.1').length, RELATIONS.length);
});
