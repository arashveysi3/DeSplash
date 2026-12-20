import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  WEAK_DAILY_EXPOSURE_LIMIT,
  WEAK_DAILY_CORRECT_TARGET,
  WORD_LEVEL,
  todayKey,
  dayStartOf,
  accuracyOf,
  buildExposureIndex,
  emptyExposure,
  classifyWord,
  wordLevel,
  dailyExposureLimit,
  dailyCorrectTarget,
  isExposureCapped,
  isCorrectCapped,
  partitionPool,
  orderFallback,
  orderReviewPool,
  takeUpTo,
  selectGameSet,
  isDue,
  weakSeverityWeight,
  orderWeakRotated,
  orderQuizEntries,
  requeueMissed,
  NEW_WORD_SHARE,
} from './selection.js';

const DAY = '2026-09-24';
const START = dayStartOf(DAY);
const T = (h) => START + h * 3600000;
const att = (wordId, correct, h = 10, mode = 'choice') => ({ wordId, correct, timestamp: T(h), mode, xp: 0 });
const word = (id) => ({ id, book: 'a1.2', lektion: 'Lektion 13' });

describe('day conventions', () => {
  it('todayKey matches app UTC-day convention', () => {
    assert.equal(todayKey(new Date('2026-09-24T23:30:00Z')), '2026-09-24');
    assert.equal(START, Date.parse('2026-09-24T00:00:00Z'));
  });
  it('accuracyOf returns null without data', () => {
    assert.equal(accuracyOf(0, 0), null);
    assert.equal(accuracyOf(2, 3), 67);
  });
});

describe('buildExposureIndex', () => {
  it('aggregates per-word totals and today counts in one pass', () => {
    const idx = buildExposureIndex([
      att(1, true, 9), att(1, false, 10), att(2, true, 8),
      { wordId: 1, correct: true, timestamp: START - 86400000 }, // yesterday
    ], START);
    assert.equal(idx.get(1).total, 3);
    assert.equal(idx.get(1).correct, 2);
    assert.equal(idx.get(1).today, 2);
    assert.equal(idx.get(1).todayCorrect, 1);
    assert.equal(idx.get(1).lastCorrect, false);
    assert.equal(idx.get(2).today, 1);
    assert.equal(idx.get(2).todayCorrect, 1);
  });
  it('skips rows without vocabulary association', () => {
    const idx = buildExposureIndex([{ correct: true, timestamp: T(9) }, att(5, true)], START);
    assert.equal(idx.size, 1);
    assert.ok(idx.has(5));
  });
});

describe('classifyWord', () => {
  it('new user: unseen words are new', () => {
    assert.equal(classifyWord(1, { progress: undefined, weakIds: new Set(), exposure: emptyExposure() }), 'new');
  });
  it('existing weakness set wins (source of truth)', () => {
    const exp = { ...emptyExposure(), total: 10, correct: 10, lastCorrect: true };
    assert.equal(classifyWord(1, { progress: undefined, weakIds: new Set([1]), exposure: exp }), 'weak');
  });
  it('poor history marks weak without weak-set entry', () => {
    const exp = { ...emptyExposure(), total: 4, correct: 1, lastCorrect: false };
    assert.equal(classifyWord(7, { progress: undefined, weakIds: new Set(), exposure: exp }), 'weak');
  });
  it('mastered progress marks strong', () => {
    const p = { repetition: 4, ease: 2.4, lapses: 0, interval: 20 };
    assert.equal(classifyWord(3, { progress: p, weakIds: new Set(), exposure: emptyExposure() }), 'strong');
  });
  it('confident good history marks strong', () => {
    const exp = { ...emptyExposure(), total: 5, correct: 5, lastCorrect: true };
    assert.equal(classifyWord(4, { progress: undefined, weakIds: new Set(), exposure: exp }), 'strong');
  });
  it('thin good history stays learning (no confident judging)', () => {
    const exp = { ...emptyExposure(), total: 2, correct: 2, lastCorrect: true };
    assert.equal(classifyWord(5, { progress: { repetition: 1 }, weakIds: new Set(), exposure: exp }), 'learning');
  });
});

describe('wordLevel', () => {
  it('assigns the global new/learning/familiar/strong levels', () => {
    assert.equal(wordLevel(1, { progress: undefined, exposure: emptyExposure() }), WORD_LEVEL.NEW);
    assert.equal(wordLevel(2, { progress: { repetition: 1 }, exposure: emptyExposure() }), WORD_LEVEL.LEARNING);
    const familiarExp = { ...emptyExposure(), total: 4, correct: 3, lastCorrect: true };
    assert.equal(wordLevel(3, { progress: { repetition: 1 }, exposure: familiarExp }), WORD_LEVEL.FAMILIAR);
    const mastered = { repetition: 4, ease: 2.4, lapses: 0, interval: 20 };
    assert.equal(wordLevel(4, { progress: mastered, exposure: emptyExposure() }), WORD_LEVEL.STRONG);
  });
  it('keeps confident accurate history at strong level', () => {
    const exp = { ...emptyExposure(), total: 5, correct: 5, lastCorrect: true };
    assert.equal(wordLevel(6, { progress: undefined, exposure: exp }), WORD_LEVEL.STRONG);
  });
});

describe('daily level budgets', () => {
  it('gives ordinary levels two appearances and strong words one', () => {
    assert.equal(dailyExposureLimit(WORD_LEVEL.NEW, false), 2);
    assert.equal(dailyExposureLimit(WORD_LEVEL.LEARNING, false), 2);
    assert.equal(dailyExposureLimit(WORD_LEVEL.FAMILIAR, false), 2);
    assert.equal(dailyExposureLimit(WORD_LEVEL.STRONG, false), 1);
    assert.equal(dailyExposureLimit(WORD_LEVEL.LEARNING, true), WEAK_DAILY_EXPOSURE_LIMIT);
    assert.equal(WEAK_DAILY_EXPOSURE_LIMIT, 4);
  });
  it('requires two same-day successes except for strong words', () => {
    assert.equal(dailyCorrectTarget(WORD_LEVEL.NEW, false), 2);
    assert.equal(dailyCorrectTarget(WORD_LEVEL.LEARNING, false), 2);
    assert.equal(dailyCorrectTarget(WORD_LEVEL.FAMILIAR, false), 2);
    assert.equal(dailyCorrectTarget(WORD_LEVEL.STRONG, false), 1);
    assert.equal(dailyCorrectTarget(WORD_LEVEL.LEARNING, true), WEAK_DAILY_CORRECT_TARGET);
    assert.equal(WEAK_DAILY_CORRECT_TARGET, 2);
  });
  it('caps ordinary learning words after two appearances or two successes', () => {
    assert.equal(isExposureCapped(emptyExposure(), WORD_LEVEL.LEARNING, false), false);
    assert.equal(isExposureCapped({ ...emptyExposure(), today: 2 }, WORD_LEVEL.LEARNING, false), true);
    assert.equal(isCorrectCapped({ ...emptyExposure(), todayCorrect: 1 }, WORD_LEVEL.LEARNING, false), false);
    assert.equal(isCorrectCapped({ ...emptyExposure(), todayCorrect: 2 }, WORD_LEVEL.LEARNING, false), true);
  });
  it('caps strong words after one success and weak words after four appearances', () => {
    assert.equal(isCorrectCapped({ ...emptyExposure(), todayCorrect: 1 }, WORD_LEVEL.STRONG, false), true);
    assert.equal(isExposureCapped({ ...emptyExposure(), today: 3 }, WORD_LEVEL.LEARNING, true), false);
    assert.equal(isExposureCapped({ ...emptyExposure(), today: 4 }, WORD_LEVEL.LEARNING, true), true);
  });
  it('lets a once-wrong weak word stay eligible until its reinforcement budget is spent', () => {
    const { eligible, capped } = partitionPool([word(99)], {
      progressMap: {},
      weakIds: new Set([99]),
      exposure: buildExposureIndex([att(99, false, 8), att(99, false, 9)], START),
    });
    assert.equal(eligible.length, 1);
    assert.equal(capped.length, 0);
    const afterOneCorrect = partitionPool([word(99)], {
      progressMap: {},
      weakIds: new Set([99]),
      exposure: buildExposureIndex([att(99, true, 8)], START),
    });
    assert.equal(afterOneCorrect.eligible.length, 1);
    assert.equal(afterOneCorrect.capped.length, 0);
    const afterTwoCorrect = partitionPool([word(99)], {
      progressMap: {},
      weakIds: new Set([99]),
      exposure: buildExposureIndex([att(99, true, 8), att(99, true, 9)], START),
    });
    assert.equal(afterTwoCorrect.eligible.length, 0);
    assert.equal(afterTwoCorrect.capped.length, 1);
  });
});

describe('partitionPool + takeUpTo', () => {
  const mastered = { repetition: 5, ease: 2.5, lapses: 0, interval: 30 };
  function ctxFor() {
    const attempts = [att(10, true, 8)]; // strong words need only one success today
    return {
      progressMap: { 10: mastered },
      weakIds: new Set(),
      exposure: buildExposureIndex(attempts, START),
    };
  }
  it('caps only the strong word at its daily limit', () => {
    const { eligible, capped } = partitionPool([word(10), word(11), word(12)], ctxFor());
    assert.deepEqual(capped.map((e) => e.w.id), [10]);
    assert.deepEqual(eligible.map((e) => e.w.id).sort(), [11, 12]);
  });
  it('small pools fall back gracefully instead of empty', () => {
    const { eligible, capped } = partitionPool([word(10)], ctxFor());
    assert.equal(eligible.length, 0);
    const out = takeUpTo(eligible.map((e) => e.w), orderFallback(capped), 5);
    assert.deepEqual(out.map((w) => w.id), [10]);
  });
  it('fallback prefers least-exposed capped words', () => {
    const attempts = [att(20, true, 8), att(21, true, 8), att(21, true, 9)];
    const ctx = { progressMap: { 20: mastered, 21: mastered }, weakIds: new Set(), exposure: buildExposureIndex(attempts, START) };
    const { capped } = partitionPool([word(20), word(21)], ctx);
    assert.deepEqual(orderFallback(capped).map((e) => e.w.id), [20, 21]);
  });
  it('randomized review fallback keeps weak words ahead of completed words', () => {
    const entries = [
      { w: word(31), status: 'strong', exp: emptyExposure() },
      { w: word(32), status: 'weak', exp: emptyExposure() },
      { w: word(33), status: 'learning', exp: emptyExposure() },
    ];
    const out = orderReviewPool(entries, (items) => [...items].reverse());
    assert.deepEqual(out.map((e) => e.w.id), [32, 33, 31]);
  });
});

describe('cross-activity sharing', () => {
  it('counts accumulate across modes and quizzes (choice + sprint + pack)', () => {
    const idx = buildExposureIndex([
      att(30, true, 8, 'choice'), att(30, false, 9, 'sprint'), att(30, true, 10, 'pack'),
    ], START);
    assert.equal(idx.get(30).today, 3);
    assert.equal(idx.get(30).todayCorrect, 2);
    assert.equal(idx.get(30).total, 3);
  });
  it('counts reset on the next day', () => {
    const idx = buildExposureIndex([att(31, true, 8)], dayStartOf('2026-09-25'));
    assert.equal(idx.get(31).today, 0);
    assert.equal(idx.get(31).todayCorrect, 0);
    assert.equal(idx.get(31).total, 1);
  });
  it('a once-correct learning word remains eligible; twice-correct is done', () => {
    const once = partitionPool([word(40), word(41)], {
      progressMap: {},
      weakIds: new Set(),
      exposure: buildExposureIndex([att(40, true, 8, 'choice')], START),
    });
    assert.deepEqual(once.eligible.map((e) => e.w.id).sort(), [40, 41]);
    assert.deepEqual(once.capped.map((e) => e.w.id), []);
    const twice = partitionPool([word(40), word(41)], {
      progressMap: {},
      weakIds: new Set(),
      exposure: buildExposureIndex([att(40, true, 8, 'choice'), att(40, true, 9, 'pack')], START),
    });
    assert.deepEqual(twice.capped.map((e) => e.w.id), [40]);
    assert.deepEqual(twice.eligible.map((e) => e.w.id), [41]);
  });
});

describe('selectGameSet', () => {
  it('orders weak + new before rest, deterministically testable', () => {
    const entries = [
      { w: word(1), status: 'strong', exp: emptyExposure() },
      { w: word(2), status: 'weak', exp: emptyExposure() },
      { w: word(3), status: 'new', exp: emptyExposure() },
      { w: word(4), status: 'learning', exp: emptyExposure() },
    ];
    const out = selectGameSet(entries, 3, (a) => a);
    assert.deepEqual(out.map((w) => w.id), [2, 3, 1]);
  });
});

describe('orderQuizEntries (due-date aware quiz ordering)', () => {
  const NOW = START + 12 * 3600000;
  const entry = (id, status) => ({ w: word(id), status, exp: emptyExposure() });
  const prog = (dueDaysAgo, extra = {}) => ({ repetition: 2, interval: 6, ease: 2.5, lapses: 0, due: NOW - dueDaysAgo * 86400000, ...extra });

  it('isDue: past/unset due is due, future due is not, no progress is not', () => {
    assert.equal(isDue(prog(1), NOW), true);
    assert.equal(isDue({ due: 0 }, NOW), true);
    assert.equal(isDue(prog(-2), NOW), false);
    assert.equal(isDue(undefined, NOW), false);
  });

  it('due reviews come before new words, most overdue first', () => {
    const entries = [entry(1, 'new'), entry(2, 'learning'), entry(3, 'learning'), entry(4, 'new')];
    const progressMap = { 2: prog(1), 3: prog(5) };
    const out = orderQuizEntries(entries, { progressMap, count: 10, now: NOW, rng: () => 0.5 });
    assert.deepEqual(out.map((w) => w.id), [3, 2, 1, 4]);
  });

  it('weak words lead, then due, new capped at NEW_WORD_SHARE, not-yet-due fills before extra new', () => {
    const entries = [
      entry(1, 'weak'),
      entry(2, 'learning'), // due
      ...[10, 11, 12, 13, 14, 15].map((id) => entry(id, 'new')),
      entry(3, 'strong'), // not yet due
    ];
    const progressMap = { 1: prog(0, { lapses: 2, ease: 1.6 }), 2: prog(2), 3: prog(-3) };
    const out = orderQuizEntries(entries, { progressMap, count: 8, now: NOW, rng: () => 0.5 });
    const picked = out.slice(0, 8).map((w) => w.id);
    assert.equal(picked[0], 1);
    assert.equal(picked[1], 2);
    const newPicked = picked.filter((id) => id >= 10);
    assert.equal(newPicked.length, Math.ceil(8 * NEW_WORD_SHARE) + 1); // cap 4 + 1 extra after not-due fill
    assert.ok(picked.indexOf(3) < picked.indexOf(14), 'not-yet-due fill precedes over-cap new words');
  });

  it('all-new scope still fills the whole quiz', () => {
    const entries = Array.from({ length: 12 }, (_, i) => entry(i + 1, 'new'));
    const out = orderQuizEntries(entries, { progressMap: {}, count: 10, now: NOW, rng: () => 0.5 });
    assert.equal(out.slice(0, 10).length, 10);
    assert.equal(new Set(out.map((w) => w.id)).size, 12);
  });
});

describe('weak rotation', () => {
  const NOW = START + 12 * 3600000;
  const entry = (id) => ({ w: word(id), status: 'weak', exp: emptyExposure() });

  it('severity weight grows with lapses, low ease and overdue days', () => {
    const mild = weakSeverityWeight(entry(1), { lapses: 0, ease: 2.5, due: NOW }, NOW);
    const severe = weakSeverityWeight(entry(2), { lapses: 4, ease: 1.3, due: NOW - 7 * 86400000 }, NOW);
    assert.ok(severe > mild * 3);
    assert.ok(mild >= 1, 'every weak word keeps a base weight');
  });

  it('rotation varies the picked set instead of strict top-N', () => {
    const entries = [1, 2, 3, 4, 5, 6].map(entry);
    const progressMap = Object.fromEntries(entries.map((e, i) => [e.w.id, { lapses: 6 - i, ease: 1.3 + i * 0.2, due: NOW }]));
    const picks = new Set();
    for (let trial = 0; trial < 60; trial++) {
      const top3 = orderWeakRotated(entries, progressMap, NOW).slice(0, 3).map((e) => e.w.id).sort().join(',');
      picks.add(top3);
    }
    assert.ok(picks.size > 3, `expected varied weak sets, got ${picks.size}`);
  });

  it('severe words are still picked more often than mild ones', () => {
    const entries = [entry(1), entry(2)];
    const progressMap = {
      1: { lapses: 6, ease: 1.3, due: NOW - 10 * 86400000 },
      2: { lapses: 0, ease: 2.4, due: NOW },
    };
    let severeFirst = 0;
    for (let trial = 0; trial < 200; trial++) {
      if (orderWeakRotated(entries, progressMap, NOW)[0].w.id === 1) severeFirst += 1;
    }
    assert.ok(severeFirst > 140, `severe first ${severeFirst}/200`);
    assert.ok(severeFirst < 200, 'mild word sometimes rotates in');
  });
});

describe('requeueMissed', () => {
  const q = () => [1, 2, 3, 4, 5, 6].map((id) => word(id));

  it('reinserts the missed word a few questions later, flagged', () => {
    const ids = new Set();
    const { queue, requeued } = requeueMissed(q(), 0, word(1), ids);
    assert.equal(requeued, true);
    assert.deepEqual(queue.map((w) => w.id), [1, 2, 3, 4, 1, 5, 6]);
    assert.equal(queue[4].__requeue, true);
    assert.equal(queue[0].__requeue, undefined);
  });

  it('appends at the end when the quiz is nearly over', () => {
    const { queue } = requeueMissed(q(), 5, word(6), new Set());
    assert.deepEqual(queue.map((w) => w.id), [1, 2, 3, 4, 5, 6, 6]);
  });

  it('never requeues the same word twice in a session', () => {
    const ids = new Set();
    const first = requeueMissed(q(), 0, word(1), ids);
    const second = requeueMissed(first.queue, 4, first.queue[4], ids);
    assert.equal(second.requeued, false);
    assert.equal(second.queue.length, first.queue.length);
    const again = requeueMissed(first.queue, 0, word(1), ids);
    assert.equal(again.requeued, false);
  });
});
