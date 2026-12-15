// German TTS, hardened for iOS Safari:
// - speechSynthesis only unlocks inside a user gesture; autoplay from
//   setTimeout (question change) is silently dropped until primed.
// - cancel() immediately followed by speak() drops the new utterance on iOS.
// - getVoices() is empty on first call; voices arrive via 'voiceschanged'.
// - Safari can garbage-collect an utterance with no JS reference, and can
//   leave the synth in a paused state that needs resume().

let cachedVoices = [];
let unlocked = false;
let currentUtterance = null;
let speakSeq = 0;
let keepAlive = null;

function synth() {
  if (typeof window === 'undefined') return null;
  return 'speechSynthesis' in window ? window.speechSynthesis : null;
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

// Call synchronously inside a tap/click handler. Speaks a silent primer
// utterance, which is what iOS counts as the unlocking gesture.
export function primeSpeech() {
  const s = synth();
  if (!s || unlocked) return;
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

export function speakGerman(text, rate = 0.9) {
  const s = synth();
  if (!s || !text) return false;
  const seq = ++speakSeq;
  unlocked = true;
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
