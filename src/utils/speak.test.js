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

const { speakGerman, primeSpeech, isSpeechUnlocked } = await import('./speak.js');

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
