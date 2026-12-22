import { useEffect, useMemo, useState } from 'react';
import { Volume2, Play, RotateCcw, Check, X, ChevronDown, Search, Headphones, BookOpen, PenLine, MessageSquareText, Sparkles, Eye, EyeOff } from 'lucide-react';
import { speakGerman, primeSpeech } from '../../utils/speak.js';
import { loadB11Done, recordB11Done, saveB11Done, countB11Done } from '../../utils/b11Progress.js';
import '../../styles/b11.css';

// Menschen B1.1 Studio — Kursbuch + Arbeitsbuch content (Lektion 1–12).
// Data JSONs are dynamic-imported so they ship as lazy chunks, not in the
// main bundle. Book text is verbatim-short; Persian explanations, drills and
// rebuilt exercise items are authored (marked in the data / UI where shown).

const SECTIONS = [
  { id: 'grammar', label: 'Grammatik', icon: BookOpen },
  { id: 'exercises', label: 'Übungen', icon: PenLine },
  { id: 'redemittel', label: 'Redemittel', icon: MessageSquareText },
  { id: 'listening', label: 'Hören', icon: Headphones },
  { id: 'extras', label: 'Extras', icon: Sparkles },
];

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const normText = (s) => String(s ?? '').trim().replace(/[.,!?;:]/g, '').replace(/\s+/g, ' ');
const answerLabel = (v) => (v === true ? 'richtig' : v === false ? 'falsch' : String(v));

// Green check shown in list rows once an exercise/drill was completed.
export function DoneBadge({ entry }) {
  if (!entry) return null;
  return (
    <span className="b11-done-badge" title={`Erledigt · bestes Ergebnis ${entry.score}/${entry.total}`}>
      <Check size={13} strokeWidth={3} />
      <span>Erledigt{entry.total ? ` · ${entry.score}/${entry.total}` : ''}</span>
    </span>
  );
}

export function TtsButton({ text, rate = 0.9, label }) {
  if (!text) return null;
  return (
    <button
      type="button"
      className="b11-tts"
      aria-label={label || `Anhören: ${text}`}
      onClick={(e) => { e.stopPropagation(); primeSpeech(); speakGerman(text, rate); }}
    >
      <Volume2 size={16} />
      {label && <span>{label}</span>}
    </button>
  );
}

function LektionChips({ value, onChange }) {
  return (
    <div className="b11-lek-chips" role="tablist" aria-label="Lektion wählen">
      <button className={value === 0 ? 'active' : ''} onClick={() => onChange(0)}>Alle</button>
      {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
        <button key={n} className={value === n ? 'active' : ''} onClick={() => onChange(n)}>
          L{n}
        </button>
      ))}
    </div>
  );
}

// ── Generic drill player: gap_fill / choose_form / true_false / matching /
//    ordering / sentence_tiles / fix_mistake ─────────────────────────────
export function DrillPlayer({ title, items, onClose, onComplete }) {
  const [seed, setSeed] = useState(0);
  const [idx, setIdx] = useState(0);
  const [score, setScore] = useState(0);
  const [picked, setPicked] = useState(null);
  const [built, setBuilt] = useState([]);
  const [matchPicks, setMatchPicks] = useState({});
  const [typed, setTyped] = useState('');
  const [checked, setChecked] = useState(null); // true | false
  const [done, setDone] = useState(false);

  const item = items[idx];
  const options = useMemo(() => {
    if (!item) return [];
    if (Array.isArray(item.options) && item.options.length) return shuffle(item.options.map(answerLabel));
    if (item.answer != null && Array.isArray(item.distractors)) return shuffle([answerLabel(item.answer), ...item.distractors.map(answerLabel)]);
    return [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx, seed, items]);
  const tiles = useMemo(() => (item?.tiles ? shuffle(item.tiles) : []), [idx, seed, items]); // eslint-disable-line
  const matchRights = useMemo(
    () => (item?.pairs ? shuffle(item.pairs.map((p) => p.right)) : []),
    [idx, seed, items], // eslint-disable-line
  );

  if (!items.length) return <div className="b11-empty">Keine Aufgaben hier.</div>;

  const resetItem = () => { setPicked(null); setBuilt([]); setMatchPicks({}); setTyped(''); setChecked(null); };
  const restart = () => { setSeed((s) => s + 1); setIdx(0); setScore(0); setDone(false); resetItem(); };

  const isCorrect = () => {
    if (!item) return false;
    if (item.type === 'matching' && item.pairs) return item.pairs.every((p, i) => matchPicks[i] === p.right);
    if (item.type === 'ordering' || item.type === 'sentence_tiles') {
      const want = Array.isArray(item.answer) ? item.answer.join(' ') : item.answer;
      return normText(built.join(' ')) === normText(want);
    }
    if (item.type === 'fix_mistake') return normText(typed) === normText(item.answer);
    return picked != null && normText(picked) === normText(answerLabel(item.answer));
  };

  const check = () => {
    const ok = isCorrect();
    setChecked(ok);
    if (ok) setScore((s) => s + 1);
  };
  const next = () => {
    if (idx + 1 >= items.length) { setDone(true); onComplete?.(score, items.length); return; }
    setIdx(idx + 1); resetItem();
  };
  const canCheck =
    item && checked === null && (
      item.type === 'matching' ? Object.keys(matchPicks).length === (item.pairs?.length || 0)
      : item.type === 'ordering' || item.type === 'sentence_tiles' ? built.length === (item.tiles?.length || 0)
      : item.type === 'fix_mistake' ? typed.trim().length > 0
      : picked != null
    );

  return (
    <div className="b11-drill">
      <div className="b11-drill-head">
        <div>
          <span className="eyebrow">TRAINING</span>
          <h3>{title}</h3>
        </div>
        <div className="b11-drill-meta">
          <span>{Math.min(idx + 1, items.length)} / {items.length}</span>
          <span className="b11-score">{score} richtig</span>
          <button type="button" className="b11-icon-btn" onClick={restart} aria-label="Neu starten"><RotateCcw size={16} /></button>
          {onClose && <button type="button" className="b11-icon-btn" onClick={onClose} aria-label="Schließen"><X size={16} /></button>}
        </div>
      </div>
      <div className="b11-progress"><i style={{ width: `${(done ? items.length : idx) / items.length * 100}%` }} /></div>

      {done ? (
        <div className="b11-done">
          <strong>{score} / {items.length} richtig</strong>
          {onComplete && <p className="b11-saved-note"><Check size={15} strokeWidth={3} /> Als erledigt gespeichert</p>}
          <p>{score === items.length ? 'Perfekt — alles richtig!' : score >= items.length * 0.7 ? 'Stark! Fast alles sitzt.' : 'Gut geübt — noch eine Runde macht es sicherer.'}</p>
          <div className="b11-actions">
            <button type="button" className="btn dark" onClick={restart}><RotateCcw size={16} /> Nochmal</button>
            {onClose && <button type="button" className="btn light" onClick={onClose}>Fertig</button>}
          </div>
        </div>
      ) : (
        <>
          <p className="b11-prompt">{item.prompt || 'Ordnen Sie die Wörter zu einem Satz.'}</p>
          {item.authored && <span className="b11-authored">Übung von DeSplash · Antwort aus dem Buch abgeleitet</span>}

          {(item.type === 'gap_fill' || item.type === 'choose_form' || item.type === 'true_false' || item.type === 'choose') && (
            <div className="b11-options">
              {options.map((opt) => {
                const isPick = picked === opt;
                const isAnswer = normText(opt) === normText(answerLabel(item.answer));
                const cls = checked === null ? (isPick ? 'picked' : '') : isAnswer ? 'correct' : isPick ? 'wrong' : '';
                return (
                  <button key={opt} type="button" className={`b11-option ${cls}`} disabled={checked !== null} onClick={() => setPicked(opt)}>
                    {opt}
                    {checked !== null && isAnswer && <Check size={16} />}
                    {checked !== null && isPick && !isAnswer && <X size={16} />}
                  </button>
                );
              })}
            </div>
          )}

          {item.type === 'matching' && item.pairs && (
            <div className="b11-matching">
              {item.pairs.map((pair, i) => (
                <div key={i} className="b11-match-row">
                  <span className="b11-match-left">{pair.left}</span>
                  <select
                    value={matchPicks[i] || ''}
                    disabled={checked !== null}
                    onChange={(e) => setMatchPicks((m) => ({ ...m, [i]: e.target.value }))}
                    aria-label={`Zuordnung für ${pair.left}`}
                  >
                    <option value="">— wählen —</option>
                    {matchRights.map((r) => <option key={r} value={r}>{r}</option>)}
                  </select>
                  {checked !== null && (matchPicks[i] === pair.right
                    ? <Check size={16} className="b11-ok" />
                    : <span className="b11-fix">{pair.right}</span>)}
                </div>
              ))}
            </div>
          )}

          {(item.type === 'ordering' || item.type === 'sentence_tiles') && (
            <div className="b11-tiles-wrap">
              <div className="b11-built" aria-live="polite">
                {built.length ? built.map((t, i) => (
                  <button key={i} type="button" className="b11-tile built" disabled={checked !== null}
                    onClick={() => setBuilt(built.filter((_, j) => j !== i))}>{t}</button>
                )) : <span className="b11-built-hint">Tippe die Teile in der richtigen Reihenfolge an.</span>}
              </div>
              <div className="b11-tiles">
                {tiles.map((t, i) => {
                  const usedCount = built.filter((b) => b === t).length;
                  const totalCount = tiles.filter((x) => x === t).length;
                  const occurrence = tiles.slice(0, i + 1).filter((x) => x === t).length;
                  const used = occurrence <= usedCount && usedCount <= totalCount;
                  return (
                    <button key={i} type="button" className="b11-tile" disabled={used || checked !== null}
                      onClick={() => setBuilt([...built, t])}>{t}</button>
                  );
                })}
              </div>
            </div>
          )}

          {item.type === 'fix_mistake' && (
            <div className="b11-fix-input">
              <label htmlFor="b11-fix">Korrigiere den Satz:</label>
              <input id="b11-fix" value={typed} disabled={checked !== null} autoComplete="off"
                onChange={(e) => setTyped(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && canCheck) check(); }} />
            </div>
          )}

          {checked !== null && (
            <div className={`b11-feedback ${checked ? 'ok' : 'bad'}`} role="status">
              <strong>{checked ? 'Richtig!' : 'Nicht ganz.'}</strong>
              {!checked && item.answer != null && (
                <span> Lösung: <b>{Array.isArray(item.answer) ? item.answer.join(' ') : answerLabel(item.answer)}</b></span>
              )}
              {item.why_fa && <p dir="rtl" lang="fa">{item.why_fa}</p>}
            </div>
          )}

          <div className="b11-actions">
            {checked === null
              ? <button type="button" className="btn dark" disabled={!canCheck} onClick={check}>Prüfen</button>
              : <button type="button" className="btn dark" onClick={next}>{idx + 1 >= items.length ? 'Ergebnis' : 'Weiter'}</button>}
          </div>
        </>
      )}
    </div>
  );
}

// ── Grammar ───────────────────────────────────────────────────────────────
function RuleBook({ rule }) {
  if (!rule) return null;
  return (
    <div className="b11-rule-book">
      {rule.pattern && <p className="b11-pattern">{rule.pattern}</p>}
      {Array.isArray(rule.rows) && rule.rows.length > 0 && (
        <div className="b11-table-wrap"><table className="b11-table">
          <tbody>
            {rule.rows.map((row, i) => (
              <tr key={i}>{Object.values(row).map((cell, j) => <td key={j}>{String(cell)}</td>)}</tr>
            ))}
          </tbody>
        </table></div>
      )}
      {Array.isArray(rule.also) && <p className="b11-also">{rule.also.join(' · ')}</p>}
      {Object.entries(rule).filter(([k]) => !['pattern', 'rows', 'also'].includes(k)).map(([k, v]) => (
        <p key={k} className="b11-rule-extra"><b>{k}:</b> {typeof v === 'string' ? v : JSON.stringify(v)}</p>
      ))}
    </div>
  );
}

function GrammarSection({ points, lektion, doneMap, markDone }) {
  const [openId, setOpenId] = useState(null);
  const [drillId, setDrillId] = useState(null);
  const list = points.filter((p) => !lektion || p.lektion === lektion);
  const doneCount = countB11Done(doneMap, list.map((p) => `grammar:${p.id}`));
  return (
    <>
      <p className="b11-section-note">{doneCount} von {list.length} Grammatik-Trainings erledigt.</p>
    <div className="b11-list">
      {list.map((p) => {
        const open = openId === p.id;
        return (
          <article key={p.id} className={`b11-card ${open ? 'open' : ''} ${doneMap?.[`grammar:${p.id}`] ? 'is-done' : ''}`}>
            <button type="button" className="b11-card-head" onClick={() => setOpenId(open ? null : p.id)} aria-expanded={open}>
              <span className="b11-lek-badge">L{p.lektion}</span>
              <span className="b11-card-titles">
                <strong>{p.title_de}</strong>
                <small dir="rtl" lang="fa">{p.title_fa}</small>
              </span>
              <DoneBadge entry={doneMap?.[`grammar:${p.id}`]} />
              <span className="b11-count">{p.drill_seeds?.length || 0} Übungen</span>
              <ChevronDown size={18} className="b11-chevron" />
            </button>
            {open && (
              <div className="b11-card-body">
                <p className="b11-rule-fa" dir="rtl" lang="fa">{p.rule_fa}</p>
                <RuleBook rule={p.rule_book} />
                {p.examples?.length > 0 && (
                  <ul className="b11-examples">
                    {p.examples.map((ex, i) => (
                      <li key={i}>
                        <span>{ex.book_text}</span>
                        <TtsButton text={ex.book_text} />
                        {ex.meaning_fa && <small dir="rtl" lang="fa">{ex.meaning_fa}</small>}
                      </li>
                    ))}
                  </ul>
                )}
                {[...(p.common_traps || []), ...(p.authored_traps || [])].map((trap, i) => (
                  <p key={i} className="b11-trap" dir="rtl" lang="fa">⚠ {trap}</p>
                ))}
                {p.note && <p className="b11-note">{p.note}</p>}
                {drillId === p.id
                  ? <DrillPlayer title={p.title_de} items={p.drill_seeds || []} onClose={() => setDrillId(null)} onComplete={(score, total) => markDone(`grammar:${p.id}`, score, total)} />
                  : <button type="button" className="btn dark b11-start" onClick={() => setDrillId(p.id)}>
                      <Play size={16} /> Training starten ({p.drill_seeds?.length || 0})
                    </button>}
              </div>
            )}
          </article>
        );
      })}
      {!list.length && <div className="b11-empty">Keine Grammatik für diese Lektion.</div>}
    </div>
    </>
  );
}

// ── Exercises ─────────────────────────────────────────────────────────────
function ExercisesSection({ exercises, lektion, doneMap, markDone }) {
  const [openId, setOpenId] = useState(null);
  const list = exercises.filter((e) => !lektion || e.lektion === lektion);
  const totalItems = list.reduce((n, e) => n + (e.items?.length || 0), 0);
  const playable = (e) => (e.items || []).filter((i) => i.answer != null);
  return (
    <>
      <p className="b11-section-note">{countB11Done(doneMap, list.map((e) => `exercise:${e.id}`))} von {list.length} Übungen erledigt. {list.length} Arbeitsbuch-Übungen · {totalItems} Aufgaben. Antworten sind aus dem Buch abgeleitet (kein Lösungsschlüssel im Buch). 10 Aufgaben brauchen die Buch-Audio-CD und sind hier nicht spielbar — ihre Antworten stehen nicht im Buch.</p>
      <div className="b11-list">
        {list.map((e) => (
          <article key={e.id} className={`b11-card ${openId === e.id ? 'open' : ''} ${doneMap?.[`exercise:${e.id}`] ? 'is-done' : ''}`}>
            <button type="button" className="b11-card-head" onClick={() => setOpenId(openId === e.id ? null : e.id)} aria-expanded={openId === e.id}>
              <span className="b11-lek-badge">L{e.lektion}</span>
              <span className="b11-card-titles">
                <strong>{e.title_de}</strong>
                <small>{e.pattern}{e.vocab_theme ? ` · ${e.vocab_theme}` : ''}</small>
              </span>
              <DoneBadge entry={doneMap?.[`exercise:${e.id}`]} />
              <span className="b11-count">{playable(e).length} Aufgaben</span>
              <ChevronDown size={18} className="b11-chevron" />
            </button>
            {openId === e.id && (
              <div className="b11-card-body">
                {playable(e).length
                  ? <DrillPlayer title={e.title_de} items={playable(e)} onClose={() => setOpenId(null)} onComplete={(score, total) => markDone(`exercise:${e.id}`, score, total)} />
                  : <p className="b11-honest">Diese Übung ist nur mit der Buch-Audio-CD lösbar — Antwort nicht im Buch gedruckt.</p>}
              </div>
            )}
          </article>
        ))}
        {!list.length && <div className="b11-empty">Keine Übungen für diese Lektion.</div>}
      </div>
    </>
  );
}

// ── Redemittel ────────────────────────────────────────────────────────────
function RedemittelSection({ phrases, lektion }) {
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState('');
  const inLektion = phrases.filter((p) => !lektion || p.lektion === lektion || (p.appears_in || []).includes(lektion));
  const groups = useMemo(() => [...new Set(inLektion.map((p) => p.group_de).filter(Boolean))], [inLektion]);
  const q = query.trim().toLowerCase();
  const list = inLektion.filter((p) =>
    (!group || p.group_de === group) &&
    (!q || p.german.toLowerCase().includes(q) || (p.meaning_fa || '').includes(query.trim()) || (p.group_de || '').toLowerCase().includes(q)));
  return (
    <>
      <div className="b11-search">
        <Search size={18} />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Redemittel suchen … (Deutsch oder فارسی)" aria-label="Redemittel suchen" />
      </div>
      <div className="b11-group-chips">
        <button className={!group ? 'active' : ''} onClick={() => setGroup('')}>Alle Gruppen</button>
        {groups.map((g) => <button key={g} className={group === g ? 'active' : ''} onClick={() => setGroup(g)}>{g}</button>)}
      </div>
      <p className="b11-section-note">{list.length} Wendungen</p>
      <div className="b11-phrase-grid">
        {list.map((p, i) => (
          <article key={`${p.german}-${i}`} className="b11-phrase">
            <div className="b11-phrase-top">
              <span className="b11-lek-badge">L{p.lektion}</span>
              {p.group_de && <span className="b11-group-tag">{p.group_de}</span>}
              {p.register && p.register !== 'neutral' && <span className="b11-register">{p.register}</span>}
              <TtsButton text={p.german.replace(/…/g, '')} />
            </div>
            <strong>{p.german}</strong>
            {p.meaning_fa && <p dir="rtl" lang="fa">{p.meaning_fa}</p>}
            {p.situation_fa && <small dir="rtl" lang="fa">{p.situation_fa}</small>}
          </article>
        ))}
      </div>
      {!list.length && <div className="b11-empty">Nichts gefunden.</div>}
    </>
  );
}

// ── Hören ─────────────────────────────────────────────────────────────────
function ListeningSection({ tasks, lektion, doneMap, markDone }) {
  const [openIdx, setOpenIdx] = useState(null);
  const list = tasks.map((t, i) => ({ ...t, _i: i })).filter((t) => !lektion || t.lektion === lektion);
  return (
    <>
      <p className="b11-section-note">
        3 Aufgaben haben den gedruckten Text aus dem Buch — mit Anhören (TTS) und Fragen.
        Wo Antworten aus dem gedruckten Buch ableitbar sind, kannst du sie hier prüfen.
        Reine CD-Aufgaben zeigen ehrlich nur die Fragen: Im Buch gibt es kein Transkript
        und keinen Antwortschlüssel, wir erfinden keine Antworten.
        {' '}{countB11Done(doneMap, list.map((t) => `listening:${t._i}`))} von {list.length} erledigt.
      </p>
      <div className="b11-list">
        {list.map((t) => {
          const open = openIdx === t._i;
          const answerable = (t.questions || []).filter((q) => q.answer != null);
          return (
            <article key={t._i} className={`b11-card ${open ? 'open' : ''} ${doneMap?.[`listening:${t._i}`] ? 'is-done' : ''}`}>
              <button type="button" className="b11-card-head" onClick={() => setOpenIdx(open ? null : t._i)} aria-expanded={open}>
                <span className="b11-lek-badge">L{t.lektion}</span>
                <span className="b11-card-titles">
                  <strong>{t.title}</strong>
                  <small>{t.transcript ? 'Mit Text + Audio (TTS)' : (t.questions || []).some((q) => q.answer != null) ? 'Fragen mit prüfbaren Antworten' : 'Buch-Audio nötig · kein Transkript im Buch'}</small>
                </span>
                <DoneBadge entry={doneMap?.[`listening:${t._i}`]} />
                <span className="b11-count">{t.questions?.length || 0} Fragen</span>
                <ChevronDown size={18} className="b11-chevron" />
              </button>
              {open && (
                <div className="b11-card-body">
                  {t.transcript ? (
                    <>
                      <div className="b11-transcript">
                        <p>{t.transcript}</p>
                        <div className="b11-actions">
                          <TtsButton text={t.transcript} rate={0.85} label="Anhören" />
                          <TtsButton text={t.transcript} rate={0.65} label="Langsam" />
                        </div>
                      </div>
                      {answerable.length > 0 && <DrillPlayer title="Fragen zum Text" items={answerable} onComplete={(score, total) => markDone(`listening:${t._i}`, score, total)} />}
                    </>
                  ) : (
                    <>
                      {answerable.length > 0 && <DrillPlayer title="Fragen prüfen" items={answerable} onComplete={(score, total) => markDone(`listening:${t._i}`, score, total)} />}
                      {(t.questions || []).some((q) => q.answer == null) && (
                        <>
                          <p className="b11-honest">
                            Diese Fragen gehören zur Audio-CD des Buchs. Transkript und Antworten stehen
                            nicht im gedruckten Buch — wir erfinden sie nicht. Lies die Fragen, hör die
                            CD und entscheide selbst:
                          </p>
                          <ol className="b11-questions">
                            {(t.questions || []).filter((q) => q.answer == null).map((q, i) => (
                              <li key={i}>
                                <span>{q.prompt}</span>
                                {q.options?.length > 0 && <small>{q.options.map(answerLabel).join(' · ')}</small>}
                              </li>
                            ))}
                          </ol>
                        </>
                      )}
                    </>
                  )}
                  {t.key_phrases?.length > 0 && (
                    <div className="b11-keyphrases">
                      <span className="eyebrow">SCHLÜSSELWÖRTER</span>
                      <div>
                        {t.key_phrases.map((k) => (
                          <button key={k} type="button" className="b11-key-chip"
                            onClick={() => { primeSpeech(); speakGerman(k); }}>
                            <Volume2 size={13} /> {k}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </article>
          );
        })}
        {!list.length && <div className="b11-empty">Keine Höraufgaben für diese Lektion.</div>}
      </div>
    </>
  );
}

// ── Extras ────────────────────────────────────────────────────────────────
function MinimalPairs({ pairs, lektion }) {
  const list = pairs.filter((p) => !lektion || p.lektion === lektion);
  const [round, setRound] = useState(null); // {pair, target}
  const [picked, setPicked] = useState(null);
  const [score, setScore] = useState({ ok: 0, total: 0 });
  const start = () => {
    if (!list.length) return;
    const pair = list[Math.floor(Math.random() * list.length)];
    setRound({ pair, target: Math.random() < 0.5 ? 0 : 1 });
    setPicked(null);
  };
  const hear = () => { if (round) { primeSpeech(); speakGerman(round.pair.pair[round.target], 0.8); } };
  const pick = (i) => {
    if (picked != null || !round) return;
    setPicked(i);
    setScore((s) => ({ ok: s.ok + (i === round.target ? 1 : 0), total: s.total + 1 }));
  };
  return (
    <div className="b11-extra-block">
      <h3>Minimalpaare hören</h3>
      <p className="b11-section-note">Hör das Wort und tippe, welches du gehört hast. {score.total > 0 && <>Stand: {score.ok}/{score.total}</>}</p>
      {!round ? (
        <button type="button" className="btn dark" onClick={start} disabled={!list.length}><Play size={16} /> Start</button>
      ) : (
        <>
          <div className="b11-actions">
            <button type="button" className="btn dark" onClick={hear}><Volume2 size={16} /> Wort anhören</button>
            <button type="button" className="btn light" onClick={start}>Nächstes Paar</button>
          </div>
          <div className="b11-options two">
            {round.pair.pair.map((word, i) => (
              <button key={word} type="button" disabled={picked != null}
                className={`b11-option ${picked === null ? '' : i === round.target ? 'correct' : picked === i ? 'wrong' : ''}`}
                onClick={() => pick(i)}>
                {word}
                <small dir="rtl" lang="fa">{round.pair.meaning_fa?.[i]}</small>
              </button>
            ))}
          </div>
          {picked != null && <p className="b11-feedback inline">{picked === round.target ? 'Richtig gehört!' : `Es war „${round.pair.pair[round.target]}“.`}</p>}
        </>
      )}
      <details className="b11-details">
        <summary>Alle Paare ({list.length})</summary>
        <div className="b11-pair-list">
          {list.map((p, i) => (
            <div key={i} className="b11-pair-row">
              <span className="b11-lek-badge">L{p.lektion}</span>
              {p.pair.map((w, j) => (
                <span key={w} className="b11-pair-word">
                  <button type="button" onClick={() => { primeSpeech(); speakGerman(w, 0.8); }}><Volume2 size={13} /> {w}</button>
                  <small dir="rtl" lang="fa">{p.meaning_fa?.[j]}</small>
                </span>
              ))}
              {p.foil_not_in_book && <small className="b11-foil">Vergleichswort nicht im Buch</small>}
            </div>
          ))}
        </div>
      </details>
    </div>
  );
}

function ShadowChunks({ chunks, lektion }) {
  const list = chunks.filter((c) => !lektion || c.lektion === lektion);
  const [hidden, setHidden] = useState(false);
  return (
    <div className="b11-extra-block">
      <h3>Nachsprechen (Shadowing)</h3>
      <p className="b11-section-note">Hör jeden Satz und sprich ihn laut nach — erst langsam, dann normal.</p>
      <button type="button" className="btn light b11-hide-toggle" onClick={() => setHidden(!hidden)}>
        {hidden ? <Eye size={16} /> : <EyeOff size={16} />} {hidden ? 'Text zeigen' : 'Text verstecken'}
      </button>
      <div className="b11-list">
        {list.map((c, i) => (
          <article key={i} className="b11-phrase">
            <div className="b11-phrase-top">
              <span className="b11-lek-badge">L{c.lektion}</span>
              {c.speaker && <span className="b11-group-tag">{c.speaker}</span>}
              <TtsButton text={c.text} rate={0.7} label="Langsam" />
              <TtsButton text={c.text} rate={0.95} label="Normal" />
            </div>
            {!hidden && <strong>{c.text}</strong>}
            {!hidden && c.meaning_fa && <p dir="rtl" lang="fa">{c.meaning_fa}</p>}
          </article>
        ))}
        {!list.length && <div className="b11-empty">Keine Sätze für diese Lektion (nur L4, L8, L9).</div>}
      </div>
    </div>
  );
}

function Dictogloss({ items, lektion, doneMap, markDone }) {
  const list = items.filter((d) => !lektion || d.lektion === lektion);
  const [sel, setSel] = useState(0);
  const [typed, setTyped] = useState('');
  const [result, setResult] = useState(null);
  const item = list[Math.min(sel, Math.max(list.length - 1, 0))];
  if (!item) return <div className="b11-extra-block"><h3>Dictogloss</h3><div className="b11-empty">Kein Text für diese Lektion.</div></div>;
  const check = () => {
    const want = item.text.split(/\s+/);
    const got = typed.trim().split(/\s+/).filter(Boolean);
    const gotSet = new Map();
    got.forEach((w) => gotSet.set(normText(w).toLowerCase(), (gotSet.get(normText(w).toLowerCase()) || 0) + 1));
    let hit = 0;
    const marked = want.map((w) => {
      const k = normText(w).toLowerCase();
      if (gotSet.get(k) > 0) { gotSet.set(k, gotSet.get(k) - 1); hit++; return { w, ok: true }; }
      return { w, ok: false };
    });
    setResult({ marked, hit, total: want.length });
    markDone?.(`dictogloss:${item.lektion}:${item.title}`, hit, want.length);
  };
  return (
    <div className="b11-extra-block">
      <h3>Dictogloss</h3>
      <p className="b11-section-note">Hör den Text, schreib auf, was du behalten hast, und vergleiche dann Wort für Wort.</p>
      <div className="b11-group-chips">
        {list.map((d, i) => (
          <button key={d.title} className={i === sel ? 'active' : ''} onClick={() => { setSel(i); setTyped(''); setResult(null); }}>
            {doneMap?.[`dictogloss:${d.lektion}:${d.title}`] ? '✓ ' : ''}L{d.lektion}: {d.title.replace(/\s*\(.*\)$/, '')}
          </button>
        ))}
      </div>
      <p className="b11-dicto-meta">{item.title} · {item.word_count} Wörter{item.keywords?.length ? ` · Schlüsselwörter: ${item.keywords.join(', ')}` : ''}</p>
      <div className="b11-actions">
        <TtsButton text={item.text} rate={0.85} label="Text anhören" />
        <TtsButton text={item.text} rate={0.65} label="Langsam" />
      </div>
      <textarea className="b11-dicto-input" rows={5} value={typed} onChange={(e) => setTyped(e.target.value)}
        placeholder="Schreib hier, was du gehört hast …" aria-label="Dein Dictogloss-Text" />
      <div className="b11-actions">
        <button type="button" className="btn dark" disabled={!typed.trim()} onClick={check}>Vergleichen</button>
      </div>
      {result && (
        <div className="b11-dicto-result">
          <strong>{result.hit} / {result.total} Wörter getroffen</strong>
          <p>{result.marked.map((m, i) => <span key={i} className={m.ok ? 'hit' : 'miss'}>{m.w} </span>)}</p>
        </div>
      )}
    </div>
  );
}

function GradedReading({ items, lektion }) {
  const list = items.filter((g) => !lektion || g.lektion === lektion);
  return (
    <div className="b11-extra-block">
      <h3>Lesen im Buch</h3>
      <p className="b11-section-note">Lesetexte aus Kurs- und Arbeitsbuch — lies sie im Buch, hier siehst du, was dich erwartet.</p>
      <div className="b11-list">
        {list.map((g, i) => (
          <article key={i} className="b11-phrase">
            <div className="b11-phrase-top">
              <span className="b11-lek-badge">L{g.lektion}</span>
              <span className="b11-group-tag">{g.text_type}</span>
              {g.page?.printed && <span className="b11-register">S. {g.page.printed}</span>}
            </div>
            <strong>{g.title}</strong>
            <p>
              {g.word_count?.value ? `ca. ${g.word_count.value} Wörter · ` : ''}
              {g.vocab_ceiling}{g.grammar_ceiling ? ` · Grammatik: ${g.grammar_ceiling}` : ''}
            </p>
          </article>
        ))}
        {!list.length && <div className="b11-empty">Keine Lesetexte für diese Lektion.</div>}
      </div>
    </div>
  );
}

function ExtrasSection({ extras, lektion, doneMap, markDone }) {
  const [sub, setSub] = useState('pairs');
  const subs = [
    { id: 'pairs', label: 'Minimalpaare' },
    { id: 'shadow', label: 'Nachsprechen' },
    { id: 'dictogloss', label: 'Dictogloss' },
    { id: 'reading', label: 'Lesen' },
  ];
  return (
    <>
      <div className="b11-group-chips">
        {subs.map((s) => <button key={s.id} className={sub === s.id ? 'active' : ''} onClick={() => setSub(s.id)}>{s.label}</button>)}
      </div>
      {sub === 'pairs' && <MinimalPairs pairs={extras.minimal_pairs || []} lektion={lektion} />}
      {sub === 'shadow' && <ShadowChunks chunks={extras.shadow_chunks || []} lektion={lektion} />}
      {sub === 'dictogloss' && <Dictogloss items={extras.dictogloss || []} lektion={lektion} doneMap={doneMap} markDone={markDone} />}
      {sub === 'reading' && <GradedReading items={extras.graded_reading || []} lektion={lektion} />}
    </>
  );
}

// ── Studio root ───────────────────────────────────────────────────────────
export default function B11Tab() {
  const [section, setSection] = useState('grammar');
  const [lektion, setLektion] = useState(0);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [doneMap, setDoneMap] = useState(() => loadB11Done());
  const markDone = (id, score, total) => {
    setDoneMap((prev) => {
      const nextMap = recordB11Done(prev, id, score, total);
      saveB11Done(nextMap);
      return nextMap;
    });
  };

  useEffect(() => {
    let alive = true;
    Promise.all([
      import('../../data/b11/b11-grammar.json'),
      import('../../data/b11/b11-exercises.json'),
      import('../../data/b11/b11-redemittel.json'),
      import('../../data/b11/b11-listening.json'),
      import('../../data/b11/b11-extras.json'),
    ]).then(([g, e, r, l, x]) => {
      if (!alive) return;
      setData({
        grammar: g.default.grammar_points || [],
        exercises: e.default.exercises || [],
        phrases: r.default.phrases || [],
        listening: l.default.listening || [],
        extras: x.default || {},
      });
    }).catch((err) => { if (alive) setError(err); });
    return () => { alive = false; };
  }, []);

  return (
    <div className="page b11-page">
      <div className="b11-hero">
        <span className="eyebrow">MENSCHEN B1.1 · KURSBUCH + ARBEITSBUCH</span>
        <h1>B1.1 Studio</h1>
        <p>
          Grammatik, Arbeitsbuch-Übungen, Redemittel und Hören für Lektion 1–12 —
          dazu 1.153 Wörter im Buch B1.1. Persische Erklärungen und Trainings sind
          von DeSplash verfasst, Buchtexte sind kurz zitiert.
        </p>
        {data && (
          <div className="b11-hero-stats">
            <span><b>{data.grammar.length}</b> Grammatik</span>
            <span><b>{data.exercises.reduce((n, e) => n + (e.items?.length || 0), 0)}</b> Aufgaben</span>
            <span><b>{data.phrases.length}</b> Redemittel</span>
            <span><b>{data.listening.length}</b> Hören</span>
            <span><b>✓ {Object.keys(doneMap).length}</b> erledigt</span>
          </div>
        )}
      </div>

      <div className="b11-section-tabs" role="tablist" aria-label="B1.1 Bereiche">
        {SECTIONS.map(({ id, label, icon: IconCmp }) => (
          <button key={id} role="tab" aria-selected={section === id}
            className={section === id ? 'active' : ''} onClick={() => setSection(id)}>
            <IconCmp size={17} /> {label}
          </button>
        ))}
      </div>
      <LektionChips value={lektion} onChange={setLektion} />

      {error && <div className="b11-empty">Inhalte konnten nicht geladen werden. Bitte App neu laden.</div>}
      {!data && !error && <div className="b11-empty">B1.1-Inhalte werden geladen …</div>}
      {data && section === 'grammar' && <GrammarSection points={data.grammar} lektion={lektion} doneMap={doneMap} markDone={markDone} />}
      {data && section === 'exercises' && <ExercisesSection exercises={data.exercises} lektion={lektion} doneMap={doneMap} markDone={markDone} />}
      {data && section === 'redemittel' && <RedemittelSection phrases={data.phrases} lektion={lektion} />}
      {data && section === 'listening' && <ListeningSection tasks={data.listening} lektion={lektion} doneMap={doneMap} markDone={markDone} />}
      {data && section === 'extras' && <ExtrasSection extras={data.extras} lektion={lektion} doneMap={doneMap} markDone={markDone} />}
    </div>
  );
}
