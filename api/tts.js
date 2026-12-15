// Vercel Serverless - German neural TTS via Microsoft Edge ReadAloud voices.
// Free, no API key (unofficial endpoint; client falls back to speechSynthesis
// on any failure here). GET /api/tts?text=Guten%20Morgen&rate=0.9&voice=de-DE-KatjaNeural

import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";

const VOICES = new Set([
  "de-DE-KatjaNeural",
  "de-DE-ConradNeural",
  "de-DE-AmalaNeural",
  "de-DE-KillianNeural",
]);
const MAX_TEXT = 300;

function escapeXml(s) {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

export default async function handler(req, res) {
  if (req.method !== "GET") return res.status(405).json({ error: "GET only" });

  const text = String(req.query.text || "").trim().slice(0, MAX_TEXT);
  if (!text) return res.status(400).json({ error: "text required" });

  const voice = VOICES.has(req.query.voice) ? req.query.voice : "de-DE-KatjaNeural";
  const rateNum = Math.min(1.5, Math.max(0.4, Number(req.query.rate) || 0.9));
  const ratePct = `${rateNum >= 1 ? "+" : ""}${Math.round((rateNum - 1) * 100)}%`;

  const tts = new MsEdgeTTS({ connectionTimeoutMs: 8000, synthesisTimeoutMs: 15000 });
  try {
    await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(escapeXml(text), { rate: ratePct });
    const chunks = [];
    await Promise.race([
      (async () => { for await (const c of audioStream) chunks.push(c); })(),
      new Promise((_, reject) => setTimeout(() => reject(new Error("tts timeout")), 20000)),
    ]);
    const audio = Buffer.concat(chunks);
    if (!audio.length) throw new Error("empty audio");

    res.setHeader("Content-Type", "audio/mpeg");
    // Same text+voice+rate always yields the same audio: cache hard at CDN + browser.
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    return res.status(200).send(audio);
  } catch (err) {
    console.error("tts failed:", err?.message || err);
    res.setHeader("Cache-Control", "no-store");
    return res.status(502).json({ error: "tts unavailable" });
  } finally {
    try { tts.close(); } catch { /* ignore */ }
  }
}
