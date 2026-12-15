// Gegenteil & Synonym trap quiz.
// Prompt alternates: ask the Gegenteil (the synonym is the trap option)
// or ask the Synonym (the Gegenteil is the trap). Two more same-POS
// relation words fill the grid, so recognising "a related word" is
// not enough — you must know the direction of the relationship.
import { RELATIONS } from '../data/relations.js';

export function relationPoolForBook(bookId) {
  const max = bookId === 'b1.1' ? 3 : bookId === 'a2.1' ? 2 : 1;
  const rank = { A1: 1, A2: 2, B1: 3 };
  return RELATIONS.filter((r) => (rank[r.level] || 1) <= max);
}

function shuffle(arr, rnd) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Build one question for a relation entry. kind: 'gegenteil' | 'synonym'. */
export function buildRelationQuestion(entry, pool, rnd = Math.random) {
  const kind = rnd() < 0.5 ? 'gegenteil' : 'synonym';
  const correct = kind === 'gegenteil' ? entry.gegenteil : entry.synonym;
  const trap = kind === 'gegenteil' ? entry.synonym : entry.gegenteil;
  const used = new Set([entry.word, entry.synonym, entry.gegenteil].map((w) => w.toLowerCase()));
  const samePos = shuffle(
    (pool || RELATIONS).filter((r) => r.pos === entry.pos && r.word !== entry.word),
    rnd,
  );
  const fillers = [];
  for (const r of samePos) {
    for (const cand of [r.word, r.synonym, r.gegenteil]) {
      if (fillers.length >= 2) break;
      if (!used.has(cand.toLowerCase())) {
        used.add(cand.toLowerCase());
        fillers.push(cand);
      }
    }
    if (fillers.length >= 2) break;
  }
  const options = shuffle([correct, trap, ...fillers], rnd);
  return { kind, options, correct, trap, entry };
}
