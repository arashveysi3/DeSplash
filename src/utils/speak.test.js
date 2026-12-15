import { test } from 'node:test';
import assert from 'node:assert/strict';

const spoken = [];
let speaking = false;
globalThis.window = {
  speechSynthesis: {
    get speaking() { return speaking; },
    pending: false, paused: false,
    getVoices: () => [{ lang: 'en-US' }, { lang: 'de-DE', name: 'Anna' }],
    speak(u) { spoken.push(u); speaking = true; },
    cancel() { speaking = false; },
    resume() {},
    addEventListener() {},
  },
  addEventListener() {}, removeEventListener() {},
};
globalThis.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };

const { speakGerman, primeSpeech, isSpeechUnlocked, buildTtsUrl } = await import('./speak.js');

test('prime unlocks with silent utterance', () => {
  primeSpeech();
  assert.equal(isSpeechUnlocked(), true);
  assert.equal(spoken[0].volume, 0);
});

test('speak sets de-DE lang + German voice, no cancel when idle', async () => {
  speaking = false;
  const before = spoken.length;
  speakGerman('schnell');
  assert.equal(spoken.length, before + 1); // synchronous in gesture
  const u = spoken.at(-1);
  assert.equal(u.lang, 'de-DE');
  assert.equal(u.voice.lang, 'de-DE');
});

test('cancel race: speaking -> delayed speak, not same tick', async () => {
  speaking = true;
  const before = spoken.length;
  speakGerman('langsam');
  assert.equal(spoken.length, before); // waited after cancel
  await new Promise((r) => setTimeout(r, 120));
  assert.equal(spoken.at(-1).text, 'langsam');
});

test('buildTtsUrl encodes text and rate for Edge neural endpoint', () => {
  assert.equal(buildTtsUrl('Guten Morgen!', 0.55), '/api/tts?text=Guten%20Morgen!&rate=0.55');
  assert.equal(buildTtsUrl('schön'), '/api/tts?text=sch%C3%B6n&rate=0.9');
});
