import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const readJson = (rel) => JSON.parse(readFileSync(join(root, rel), 'utf8'));

const vocab = readJson('menschen_b1_1_vocabulary.json');
const allWords = Object.entries(vocab.lektionen).flatMap(([lektion, data]) =>
  data.words.map((w) => ({ ...w, lektion })));

test('B1.1 vocabulary: 1153 words = 914 original + 239 Arbeitsbuch', () => {
  assert.equal(allWords.length, 1153);
  assert.equal(vocab.metadata.total_words, 1153);
  const original = allWords.filter((w) => w.id == null);
  const merged = allWords.filter((w) => w.id != null);
  assert.equal(original.length, 914);
  assert.equal(merged.length, 239);
  // Merged words carry explicit ids after the original 90001-90914 range,
  // so original sequential ids never shift.
  const ids = merged.map((w) => w.id).sort((a, b) => a - b);
  assert.equal(ids[0], 90915);
  assert.equal(ids[ids.length - 1], 91153);
  assert.equal(new Set(ids).size, 239);
  assert.ok(merged.every((w) => w.source === 'arbeitsbuch-lernwortschatz'));
  assert.ok(merged.every((w) => w.canonicalLesson === w.lektion));
  assert.ok(merged.every((w) => Array.isArray(w.appearsInLessons) && w.appearsInLessons.includes(w.lektion)));
  assert.ok(merged.every((w) => w.meaning_fa && w.meaning_en && w.example));
});

test('B1.1 vocabulary: AT/CH variants tagged, Kosten/Monitor corrected', () => {
  const variants = allWords.filter((w) => w.variant);
  assert.equal(variants.length, 38);
  assert.ok(variants.every((w) => ['AT', 'CH', 'AT/CH'].includes(w.variant)));
  const kosten = allWords.find((w) => w.german === 'die Kosten');
  assert.match(kosten.plural, /\(Pl\.\)/);
  const monitor = allWords.find((w) => w.german === 'der Monitor');
  assert.match(monitor.plural, /Monitoren/);
  assert.match(monitor.plural, /Monitore/);
  // Spot-check merged entries incl. appearsInLessons across lektionen
  const abenteuer = allWords.find((w) => w.german === 'das Abenteuer');
  assert.equal(abenteuer.id, 90915);
  // wieso is printed in both the L10 (AT/CH) and L12 Lernwortschatz lists,
  // so the audit keeps both entries.
  const wiesos = allWords.filter((w) => w.german === 'wieso');
  assert.equal(wiesos.length, 2);
  assert.deepEqual(wiesos.map((w) => w.lektion).sort(), ['Lektion 10', 'Lektion 12']);
});

test('B1.1 grammar data: 22 points, 186 drills, all answerable', () => {
  const { grammar_points: points } = readJson('src/data/b11/b11-grammar.json');
  assert.equal(points.length, 22);
  const drills = points.flatMap((p) => p.drill_seeds);
  assert.equal(drills.length, 186);
  for (const p of points) {
    assert.ok(p.title_de && p.rule_fa && p.lektion >= 1 && p.lektion <= 12, p.id);
    assert.ok(p.examples.length > 0, p.id);
  }
  for (const d of drills) {
    assert.ok(['gap_fill', 'choose_form', 'sentence_tiles', 'fix_mistake'].includes(d.type), d.type);
    assert.ok(d.answer != null, JSON.stringify(d)); // 14 tile drills rely on the UI prompt fallback
    if (d.type === 'sentence_tiles') assert.ok(Array.isArray(d.tiles) && d.tiles.length > 1);
    else if (d.type !== 'fix_mistake') assert.ok((d.distractors?.length > 0) || (d.options?.length > 0 && d.options.map(String).includes(String(d.answer))));
  }
});

test('B1.1 exercises data: 170 patterns, 857 items, options contain answer', () => {
  const { exercises } = readJson('src/data/b11/b11-exercises.json');
  assert.equal(exercises.length, 170);
  const items = exercises.flatMap((e) => e.items);
  assert.equal(items.length, 857);
  // 10 items are audio-only with no printed answer — kept null, not invented,
  // and filtered out of the playable UI.
  assert.equal(items.filter((i) => i.answer == null).length, 10);
  for (const item of items.filter((i) => i.answer != null)) {
    assert.ok(['gap_fill', 'matching', 'ordering', 'choose_form', 'true_false'].includes(item.type), item.type);
    assert.ok(item.prompt, JSON.stringify(item).slice(0, 120));
    if (Array.isArray(item.options) && item.options.length) {
      assert.ok(item.options.map(String).includes(String(item.answer)), item.prompt);
    }
    if (item.type === 'matching') assert.ok(item.pairs.length > 0);
    if (item.type === 'ordering') assert.ok(item.tiles.length > 1 && (Array.isArray(item.answer) || typeof item.answer === 'string'));
  }
});

test('B1.1 redemittel/listening/extras data loads with expected counts', () => {
  const { phrases } = readJson('src/data/b11/b11-redemittel.json');
  assert.equal(phrases.length, 196);
  assert.ok(phrases.every((p) => p.german && p.meaning_fa && p.lektion >= 1 && p.lektion <= 12));

  const { listening } = readJson('src/data/b11/b11-listening.json');
  assert.equal(listening.length, 47);
  const withTranscript = listening.filter((t) => t.transcript);
  assert.equal(withTranscript.length, 3);
  // No invented answers: most book-audio questions keep null answers; the
  // answered ones are derivable from printed book text/dialogue sorting.
  const allQ = listening.flatMap((t) => t.questions || []);
  assert.equal(allQ.length, 123);
  assert.equal(allQ.filter((q) => q.answer != null).length, 30);
  assert.ok(withTranscript.every((t) => t.questions.some((q) => q.answer != null)));

  const extras = readJson('src/data/b11/b11-extras.json');
  assert.equal(extras.minimal_pairs.length, 57);
  assert.equal(extras.shadow_chunks.length, 20);
  assert.equal(extras.dictogloss.length, 13);
  assert.equal(extras.graded_reading.length, 36);
  assert.ok(extras.minimal_pairs.every((p) => p.pair.length === 2 && p.meaning_fa.length === 2));
  assert.ok(extras.dictogloss.every((d) => d.text && d.word_count > 0));
});
