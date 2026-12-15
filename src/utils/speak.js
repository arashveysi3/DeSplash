// German TTS: Microsoft Edge neural voice (de-DE-KatjaNeural) via /api/tts,
// falling back to built-in speechSynthesis on any failure.
// iOS Safari notes:
// - Audio/speech only unlocks inside a user gesture; autoplay from setTimeout
//   (question change) is silently dropped until primed by a tap.
// - One reused HTMLAudioElement: an element unlocked in a gesture may play
//   later without a gesture, a fresh element may not.
// - cancel() immediately followed by speak() drops the utterance on iOS.
// - getVoices() is empty on first call; voices arrive via 'voiceschanged'.

let cachedVoices = [];
let unlocked = false;
let currentUtterance = null;
let speakSeq = 0;
let keepAlive = null;
let audioEl = null;
let fetchAbort = null;
const audioCache = new Map(); // "rate|text" -> blob URL

const SILENT_WAV =
  'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=';

function synth() {
  if (typeof window === 'undefined') return null;
  return 'speechSynthesis' in window ? window.speechSynthesis : null;
}

function edgeAvailable() {
  return (
    typeof window !== 'undefined' &&
    typeof Audio !== 'undefined' &&
    typeof fetch !== 'undefined' &&
    /^https?:$/.test(window.location?.protocol || '')
  );
}

export function buildTtsUrl(text, rate = 0.9) {
  return `/api/tts?text=${encodeURIComponent(text)}&rate=${rate}`;
}

function refreshVoices() {
  const s = synth();
  if (!s) return;
  try {
    const v = s.getVoices();
    if (v && v.length) cachedVoices = v;
  } catch { /* ignore */ }
}

if (typeof window !== 'undefined' && synth()) {
  refreshVoices();
  try {
    window.speechSynthesis.addEventListener?.('voiceschanged', refreshVoices);
  } catch { /* older Safari */ }
  const unlockOnce = () => {
    primeSpeech();
    window.removeEventListener('pointerdown', unlockOnce);
    window.removeEventListener('touchend', unlockOnce);
  };
  window.addEventListener('pointerdown', unlockOnce);
  window.addEventListener('touchend', unlockOnce);
}

export function isSpeechUnlocked() {
  return unlocked;
}

function getAudioEl() {
  if (!audioEl && typeof Audio !== 'undefined') {
    audioEl = new Audio();
    audioEl.preload = 'auto';
  }
  return audioEl;
}

// Call synchronously inside a tap/click handler. Primes both the audio
// element (silent clip) and speechSynthesis (silent utterance), which is
// what iOS counts as the unlocking gesture.
export function primeSpeech() {
  if (unlocked) return;
  const el = getAudioEl();
  if (el) {
    try {
      el.src = SILENT_WAV;
      el.play()?.catch(() => { /* ignore */ });
    } catch { /* ignore */ }
  }
  const s = synth();
  if (!s) { unlocked = true; return; }
  refreshVoices();
  try { s.resume(); } catch { /* ignore */ }
  try {
    const u = new SpeechSynthesisUtterance(' ');
    u.lang = 'de-DE';
    u.volume = 0;
    u.rate = 1;
    currentUtterance = u;
    s.speak(u);
    unlocked = true;
  } catch { /* ignore */ }
}

function pickGermanVoice() {
  if (!cachedVoices.length) refreshVoices();
  return (
    cachedVoices.find((v) => v.lang === 'de-DE') ||
    cachedVoices.find((v) => v.lang && v.lang.toLowerCase().startsWith('de')) ||
    null
  );
}

function startKeepAlive(s) {
  stopKeepAlive();
  keepAlive = setInterval(() => {
    try {
      if (s.speaking && s.paused) s.resume();
      if (!s.speaking && !s.pending) stopKeepAlive();
    } catch { stopKeepAlive(); }
  }, 5000);
  keepAlive?.unref?.();
}

function stopKeepAlive() {
  if (keepAlive) { clearInterval(keepAlive); keepAlive = null; }
}

function speakSynth(text, rate, seq) {
  const s = synth();
  if (!s || !text) return false;
  try { s.resume(); } catch { /* ignore */ }

  const doSpeak = () => {
    if (seq !== speakSeq) return;
    try { s.resume(); } catch { /* ignore */ }
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'de-DE';
    u.rate = rate;
    const de = pickGermanVoice();
    if (de) u.voice = de;
    u.onend = stopKeepAlive;
    u.onerror = (e) => {
      stopKeepAlive();
      if (e && e.error !== 'interrupted' && e.error !== 'canceled' && seq === speakSeq) {
        setTimeout(() => { if (seq === speakSeq) { try { s.speak(u); startKeepAlive(s); } catch { /* ignore */ } } }, 120);
      }
    };
    currentUtterance = u;
    s.speak(u);
    startKeepAlive(s);
  };

  if (s.speaking || s.pending) {
    // Cancel-then-speak in the same tick is dropped on iOS.
    try { s.cancel(); } catch { /* ignore */ }
    setTimeout(doSpeak, 80);
  } else {
    doSpeak();
  }
  return true;
}

async function speakEdge(text, rate, seq) {
  const el = getAudioEl();
  if (!el) throw new Error('no audio element');
  const key = `${rate}|${text}`;
  let url = audioCache.get(key);
  if (!url) {
    fetchAbort?.abort();
    fetchAbort = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = setTimeout(() => fetchAbort?.abort(), 8000);
    try {
      const res = await fetch(buildTtsUrl(text, rate), { signal: fetchAbort?.signal });
      if (!res.ok) throw new Error(`tts ${res.status}`);
      const blob = await res.blob();
      if (!blob.size) throw new Error('empty tts audio');
      url = URL.createObjectURL(blob);
      if (audioCache.size > 200) {
        const [oldKey, oldUrl] = audioCache.entries().next().value;
        URL.revokeObjectURL(oldUrl);
        audioCache.delete(oldKey);
      }
      audioCache.set(key, url);
    } finally {
      clearTimeout(timer);
    }
  }
  if (seq !== speakSeq) return; // superseded by a newer speak
  el.pause();
  el.src = url;
  el.currentTime = 0;
  await el.play();
}

export function speakGerman(text, rate = 0.9) {
  if (!text) return false;
  const seq = ++speakSeq;
  unlocked = true;
  // Stop whatever is currently playing before starting the new word.
  try { audioEl?.pause(); } catch { /* ignore */ }
  if (!edgeAvailable()) return speakSynth(text, rate, seq);
  speakEdge(text, rate, seq).catch(() => {
    if (seq === speakSeq) speakSynth(text, rate, seq);
  });
  return true;
}
