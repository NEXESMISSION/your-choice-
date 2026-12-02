// Generate every narrator/character voice line as an MP3 (Microsoft neural voices via msedge-tts).
// Usage: npm run voices   (skips files that already exist; safe to re-run)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
import * as B from "../src/story/beats.js";
import { CHAPTERS, LEAK, OUTFITS, WARM, JURY, BOT_NAMES } from "../src/story/story.js";
import { SCRIPT, LAST, choiceDef } from "../src/story/script.js";
import { Engine } from "../src/engine/engine.ts";
import { VOICES, segments, voFile, ttsText } from "../src/story/voice.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.join(__dirname, "..", "public", "vo");
fs.mkdirSync(OUT_DIR, { recursive: true });

// ---------- 1. enumerate every beat the game can show ----------
const beats = [];
const add = (arr) => (arr || []).forEach((b) => beats.push(b));
const variants = [];
for (const rooftop of [true, false])
  for (const s of [{ sami: 0, nour: 0 }, { sami: 3, nour: 0, planted: true }, { sami: 3, nour: 0 }, { sami: 0, nour: 3 }])
    variants.push({ rooftop, ...s, outfit: OUTFITS[0], accused: null, honest: 0 });
const resolve = (arr, v) => (arr || []).map((b) => ({ ...b, html: typeof b.html === "function" ? b.html(v) : b.html }));

// v3 script: scenes, mini-games, choices
for (const it of SCRIPT) {
  if (it.k === "scene") for (const v of variants) add(resolve(it.beats, v));
  if (["poll", "quiz", "tap"].includes(it.k)) add([{ html: it.q }]);
  if (it.k === "poll" && it.result) it.opts.forEach((_, i) => add(it.result(variants[0], i, it.opts.map(() => 1))));
  if (it.k === "quiz") add(it.explain);
  if (it.k === "tap") add(it.found);
  if (it.k === "choice") { add(it.pre); add([{ html: choiceDef(it.n).q }]); }
}
LAST.opts.forEach((o) => add(o.out));
for (const c of CHAPTERS) {
  c.opts.forEach((o, i) => {
    for (const v of variants) add(B.outcomeBeats(c, i, v));
    add([B.montageLine(c.clock, o.reveal)]);
  });
}
WARM.forEach((w, j) => w.opts.forEach((_, i) => add(B.warmOutBeats(j, i))));
[1, 2, 3].forEach((n) => add(B.boardBeats(n)));
add(B.leakBeats()); add(B.leakResultBeats(true)); add(B.leakResultBeats(false));
[0, 1, 2, 3].forEach((k) => add([B.montageLine("16:00", LEAK.reveal(k))]));
for (const outfit of OUTFITS) { add(B.footageBeats({ outfit })); add(B.meriemBeats({ outfit })); }
add(B.MONTAGE_OUTRO(true)); add(B.MONTAGE_OUTRO(false));
add(B.awardsBeats()); add(B.postBeats());
JURY.forEach((_, j) => { add(B.juryQuestionBeats(j)); add(B.juryExplainBeats(j)); });
add(B.endBeats());
// lines with numbers built by the engine
for (let n = 0; n <= 100; n++) add([{ html: `${n} percent got it right.` }, { html: `${n} percent found it.` }]);
for (let n = 2; n <= 40; n++) add([{ html: `Only <b>${n}</b> of you said: <b>Meriem</b>.` }]);
add([{ html: "Only <b>one</b> of you said: <b>Meriem</b>." }]);
// engine-built lines (simulated games; skip anything containing a player name: those use the browser voice)
{
  const realNow = Date.now; let fake = realNow(); Date.now = () => fake;
  for (let g = 0; g < 40; g++) {
    const e = new Engine("VO"); e.setShort(g % 2 === 1); e.addBots(24);
    for (let i = 0; i < 300; i++) {
      add(e.screenVM().beats.filter((b) => !BOT_NAMES.some((n) => String(b.say ?? b.html).includes(n))));
      if (e.cur().k === "ask") { fake += 31000; e.tick(); continue; }
      if (e.step >= e.steps.length - 1) break;
      e.next();
    }
  }
  Date.now = realNow;
}

// ---------- 2. split into unique voiced segments ----------
const segs = new Map();
for (const b of beats) {
  const text = b.say !== undefined ? b.say : b.html;
  if (!text) continue;
  for (const s of segments(text, b.who)) segs.set(voFile(s), s);
}
const todo = [...segs.entries()].filter(([f]) => !fs.existsSync(path.join(OUT_DIR, f)));
console.log(`${segs.size} unique voice segments, ${todo.length} to generate`);

// ---------- 3. synthesize ----------
async function synth(tts, s) {
  const v = VOICES[s.speaker] || VOICES.narrator;
  const { audioStream } = tts.toStream(ttsText(s), { rate: v.rate, pitch: v.pitch });
  const chunks = [];
  await new Promise((resolve, reject) => {
    audioStream.on("data", (d) => chunks.push(d));
    audioStream.on("end", resolve);
    audioStream.on("close", resolve);
    audioStream.on("error", reject);
  });
  const buf = Buffer.concat(chunks);
  if (buf.length < 800) throw new Error("empty audio");
  return buf;
}

const bySpeaker = {};
for (const [f, s] of todo) (bySpeaker[s.speaker] ||= []).push([f, s]);

let done = 0, failed = 0;
for (const [speaker, list] of Object.entries(bySpeaker)) {
  const v = VOICES[speaker] || VOICES.narrator;
  let tts = new MsEdgeTTS();
  await tts.setMetadata(v.edge, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
  for (const [f, s] of list) {
    let ok = false;
    for (let attempt = 0; attempt < 3 && !ok; attempt++) {
      try {
        const buf = await synth(tts, s);
        fs.writeFileSync(path.join(OUT_DIR, f), buf);
        ok = true;
      } catch (e) {
        try { tts.close(); } catch {}
        tts = new MsEdgeTTS();
        await tts.setMetadata(v.edge, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
        if (attempt === 2) console.warn(`FAILED ${f}: ${s.text.slice(0, 60)} (${e.message})`);
      }
    }
    ok ? done++ : failed++;
    if ((done + failed) % 20 === 0) console.log(`  ${done + failed}/${todo.length}`);
  }
  try { tts.close(); } catch {}
}

// ---------- 4. manifest (the projector only requests files that exist) ----------
const all = fs.readdirSync(OUT_DIR).filter((f) => f.endsWith(".mp3"));
fs.writeFileSync(path.join(OUT_DIR, "manifest.json"), JSON.stringify(all));
console.log(`done: ${done} generated, ${failed} failed, ${all.length} files in public/vo`);
process.exit(0);
