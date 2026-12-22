// B1.1 Studio completion tracking.
// Stored in localStorage as { [exerciseId]: { score, total, at } } where
// score is the best result so far. Kept separate from SRS/quiz progress so
// existing data is untouched.

export const B11_DONE_KEY = 'gs_b11_done_v1';

export function parseB11Done(raw) {
  if (!raw) return {};
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out = {};
    for (const [id, v] of Object.entries(parsed)) {
      if (!v || typeof v !== 'object') continue;
      const total = Number(v.total);
      const score = Number(v.score);
      if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(score)) continue;
      out[id] = {
        score: Math.max(0, Math.min(score, total)),
        total,
        at: Number(v.at) || 0,
      };
    }
    return out;
  } catch {
    return {};
  }
}

export function loadB11Done(storage) {
  try {
    const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    return parseB11Done(store?.getItem(B11_DONE_KEY));
  } catch {
    return {};
  }
}

// Returns a new map with the result recorded; keeps the best score.
export function recordB11Done(done, id, score, total, at = Date.now()) {
  if (!id || !Number.isFinite(total) || total <= 0) return done || {};
  const prev = (done || {})[id];
  const clamped = Math.max(0, Math.min(Number(score) || 0, total));
  const best = prev && prev.total === total ? Math.max(prev.score, clamped) : clamped;
  return { ...(done || {}), [id]: { score: best, total, at } };
}

export function saveB11Done(done, storage) {
  try {
    const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    store?.setItem(B11_DONE_KEY, JSON.stringify(done || {}));
  } catch {
    // storage full/blocked — indicator just won't persist
  }
}

export function countB11Done(done, ids) {
  if (!done) return 0;
  return ids.reduce((n, id) => n + (done[id] ? 1 : 0), 0);
}
