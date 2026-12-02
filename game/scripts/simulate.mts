// Plays a whole game in Node with bots + 2 scripted "humans" and checks every view model. Run: node scripts/simulate.mts [short]
import { Engine } from "../src/engine/engine.ts";
const short = process.argv.includes("short");
const e = new Engine("TEST");
e.setShort(short);
e.join({ id: "h1", name: "Alice <b>", color: "#fff" });
e.join({ id: "h2", name: "Bob", color: "#fff" });
e.addBots(23);
const realNow = Date.now; let fake = realNow();
Date.now = () => fake;
const errs: string[] = [];
const seen = new Set<string>();
let guard = 0;
let slidesSeen = 0;
const check = (label: string, f: () => any) => { try { const r = f(); JSON.stringify(r); return r; } catch (x: any) { errs.push(`${label}: ${x.stack || x}`); } };
while (guard++ < 3000) {
  const st = e.cur();
  const it = st.id;
  const s = check(`screenVM ${st.k}/${it}`, () => e.screenVM());
  for (const id of ["h1", "h2", "bot-0"]) check(`phoneVM ${id} ${st.k}/${it}`, () => e.phoneVM(id));
  check(`remoteVM ${st.k}/${it}`, () => e.remoteVM());
  if (s) {
    for (const b of s.beats || []) if (typeof b.html !== "string") errs.push(`beat html not string at ${it}`);
    if (st.k !== "lobby" && !(s.beats || []).length && !["board"].includes(s.kind)) errs.push(`no beats at ${st.k}/${it}`);
  }
  seen.add(`${st.k}:${it}`);
  if (s && st.k !== "ask" && s.slide >= (s.beats || []).length && (s.beats || []).length) errs.push(`slide out of range at ${it}`);
  slidesSeen++;
  if (st.k === "ask" && e.vote?.open) {
    const pv = e.phoneVM("h1");
    if (pv.k !== "vote" && !(e.vote.voters && !e.vote.voters.includes("h1"))) errs.push(`h1 not voting at ${it}: ${pv.k}`);
    if (e.vote.kind === "tap") { e.castVote("h1", 0, 0.5, 0.5); e.castVote("h2", 0, 0.01, 0.01); }
    else { e.castVote("h1", 0); e.castVote("h2", e.vote.opts.length - 1); }
    for (let t = 0; t < 140 && e.vote?.open; t++) { fake += 250; e.touch("h1"); e.touch("h2"); e.tick(); }
    if (e.vote?.open) errs.push(`vote never closed at ${it}`);
    continue;
  }
  if (e.step >= e.steps.length - 1) break;
  e.next();
}
Date.now = realNow;
console.log(`steps: ${e.steps.length}  short=${short}  visited=${seen.size}  slides shown: ${slidesSeen}`);
console.log("kinds:", e.steps.map((s) => (s.k === "ask" ? "?" : s.k === "show" ? "!" : s.k[0])).join(""));
const r = e.ranked("pts").slice(0, 5).map((p) => `${p.name} pts=${p.pts} det=${p.det} comp=${p.comp}`);
console.log("top pts:\n  " + r.join("\n  "));
console.log("top comp:", e.ranked("comp").slice(0, 3).map((p) => `${p.name}=${p.comp}`).join(", "));
console.log("h1:", JSON.stringify({ pts: e.players.h1.pts, det: e.players.h1.det, comp: e.players.h1.comp, team: e.players.h1.team }));
console.log("results:", Object.entries(e.results).map(([k, v]: any) => `${k}${v.pct !== undefined ? "=" + v.pct + "%" : ""}${v.winner ? " duel:" + v.winner : ""}${v.winTeam ? " team:" + v.winTeam : ""}`).join(" | "));
console.log("majority:", JSON.stringify(e.majority), "v:", JSON.stringify(e.v));
console.log("awards:", e.awards().map((a: any) => `${a.icon}${a.name}`).join(" "));
console.log("montage lines:", e.montageBeats().length, "| sheet h1:", e.chargeSheet(e.players.h1).length);
const saved = JSON.parse(JSON.stringify(e.toJSON())); const e2 = Engine.fromJSON(saved);
if (e2.step !== e.step) errs.push("restore failed");
console.log(errs.length ? "ERRORS:\n" + errs.join("\n") : "✅ no errors");
// rough running time: narration ~15 chars/s + pauses, votes ~22 s, presenter talk ~6 s per step
{
  const g = new Engine("TIME"); g.setShort(short); g.addBots(24);
  let sec = 0, votes = 0; Date.now = () => fake;
  for (let i = 0; i < 3000; i++) {
    const s = g.screenVM();
    if (s.slide === 0) { for (const b of s.beats || []) { const t = String(b.say ?? b.html).replace(/<[^>]+>/g, ""); sec += Math.max(1.6, t.length / 15) + 1; } sec += 4; }
    if (g.cur().k === "ask") { votes++; sec += 22; g.resolve(); continue; }
    if (g.step >= g.steps.length - 1) break; g.next();
  }
  Date.now = realNow;
  console.log(`≈ ${Math.round(sec / 60)} min (${votes} interactions)`);
}

// ---------- Back / Next (slide-by-slide presenter controls) ----------
{
  const bErr: string[] = [];
  const g = new Engine("BACK"); g.addBots(10); Date.now = () => fake;
  const step = (id: string) => g.steps.findIndex((x) => x.id === id);
  const go = (pred: () => boolean, max = 600) => { for (let i = 0; i < max && !pred(); i++) { if (g.vote?.open) { fake += 4000; g.resolve(); } else g.next(); } return pred(); };
  // 1. inside a scene, Next moves one line and Back comes back
  if (!go(() => g.cur().id === "midnight")) bErr.push("never reached midnight");
  const n = g.slidesHere();
  g.next(); g.next(); if (g.slide !== 2) bErr.push(`next x2 -> slide ${g.slide}`);
  g.back(); if (g.slide !== 1) bErr.push(`back -> slide ${g.slide}`);
  // 2. Back from the first line goes to the previous step's last line
  g.back(); g.back(); const prevStep = g.step;
  if (prevStep !== step("midnight") - 1 || g.slide !== g.slidesHere() - 1) bErr.push(`back across steps -> step ${g.step} slide ${g.slide}`);
  // 3. Next at the last line enters the next step (line 0)
  g.next(); if (g.cur().id !== "midnight" || g.slide !== 0) bErr.push("forward again failed");
  for (let i = 0; i < n - 1; i++) g.next();
  if (g.slide !== n - 1) bErr.push("last slide not reached");
  // 4. into a vote; a quick double tap must not close it
  go(() => g.cur().k === "ask");
  if (!g.vote?.open) bErr.push("vote not open");
  g.next(); if (!g.vote?.open) bErr.push("vote closed by a double tap");
  // 5. Back out of an open vote cancels it, Next reopens it fresh
  const askStep = g.step; g.castVote("bot-0", 0, 0.5, 0.5);
  g.back(); if (g.vote || g.step !== askStep - 1) bErr.push("back did not cancel the vote");
  g.next(); while (g.step < askStep && !g.vote) g.next();
  if (!g.vote?.open || Object.keys(g.vote.votes).length) bErr.push("vote did not reopen fresh");
  // 6. after the result, Back is blocked
  fake += 4000; g.next(); if (g.cur().k !== "show") bErr.push("next did not close the vote");
  if (g.canBack() || g.back()) bErr.push("back allowed into a closed vote");
  // 7. save/restore keeps the slide
  g.next(); const sl = g.slide, st = g.step; const g2 = Engine.fromJSON(JSON.parse(JSON.stringify(g.toJSON())));
  if (g2.slide !== sl || g2.step !== st) bErr.push("restore lost the slide");
  // 8. the remote shows the current line and the next one
  go(() => g.cur().k === "scene" && g.slidesHere() > 2);
  const r = g.remoteVM();
  if (!r.line || !r.upNext || r.slides < 3 || r.next !== "Next ▶") bErr.push("remote view: " + JSON.stringify({ line: r.line, upNext: r.upNext, slides: r.slides, next: r.next }));
  Date.now = realNow;
  console.log(bErr.length ? "BACK/NEXT ERRORS:\n" + bErr.join("\n") : "✅ back/next ok");
}

// ---------- outfit vote -> matching pictures (cake, stairs, CCTV) ----------
{
  const oErr: string[] = []; const fs = await import("node:fs");
  const have: Record<string, string> = JSON.parse(fs.readFileSync(new URL("../public/images/manifest.json", import.meta.url), "utf8"));
  const pick = (id: string) => (have[id] ? id : have[id.replace(/[abcd]$/, "")] ? id.replace(/[abcd]$/, "") + " (fallback)" : "MISSING " + id);
  const rows: string[] = [];
  for (let k = 0; k < 4; k++) {
    const g = new Engine("OUT" + k); g.addBots(12); Date.now = () => fake;
    const imgs = new Set<string>();
    for (let i = 0; i < 4000 && g.step < g.steps.length - 1; i++) {
      const st = g.cur();
      if (st.k === "ask" && g.vote?.open) { if (st.id === "outfit") for (const p of Object.values(g.vote.botPlan)) (p as any).opt = k; fake += 40000; g.tick(); continue; }
      const s: any = g.screenVM();
      if (["cake", "midnight", "footage", "c7"].includes(st.id || "")) { if (s.data?.img) imgs.add(s.data.img); for (const b of s.beats || []) if (b.img) imgs.add(b.img); }
      g.next();
    }
    const key = "abcd"[k];
    for (const want of ["P3" + key, "PR3" + key, "F2" + key, "F3" + key]) if (!imgs.has(want)) oErr.push(`outfit ${key}: ${want} not shown (got ${[...imgs].join(",")})`);
    for (const bad of ["P3", "PR3", "F2"]) if (imgs.has(bad)) oErr.push(`outfit ${key}: shared picture ${bad} still shown`);
    rows.push(`${key}: ${["P3", "PR3", "F2", "F3"].map((b) => pick(b + key)).join(" ")}`);
  }
  Date.now = realNow;
  console.log("outfit pictures:\n  " + rows.join("\n  "));
  console.log(oErr.length ? "OUTFIT ERRORS:\n" + oErr.join("\n") : "✅ outfit pictures follow the vote");
}

// ---------- changing your mind during a vote ----------
{
  const cErr: string[] = [];
  const g = new Engine("CHG"); Date.now = () => fake;
  g.join({ id: "u1", name: "U1", color: "#fff" }); g.join({ id: "u2", name: "U2", color: "#fff" });
  for (let i = 0; i < 400 && !(g.cur().k === "ask" && g.vote?.open && g.vote.kind === "choice"); i++) { if (g.vote?.open) { fake += 40000; g.tick(); } else g.next(); }
  const v = g.vote!;
  if (!g.castVote("u1", 0)) cErr.push("first vote refused");
  fake += 2000;
  if (g.castVote("u1", 0)) cErr.push("same answer again counted as a change");
  if (!g.castVote("u1", 1) || v.votes.u1.opt !== 1) cErr.push("change of mind refused");
  if (g.counts()[0] !== 0 || g.counts()[1] !== 1) cErr.push("counts not updated: " + g.counts());
  g.castVote("u2", 2); fake += 1000; g.touch("u1"); g.touch("u2"); g.tick();
  if (!v.open) cErr.push("closed instantly when everyone was in (no time to change)");
  const left = g.voteLeftMs(); if (left > 5000 || left < 3000) cErr.push("last-chance countdown wrong: " + left);
  fake += 3000; g.castVote("u2", 1); fake += 3000; g.touch("u1"); g.touch("u2"); g.tick();
  if (!v.open) cErr.push("a change did not restart the 5 s countdown");
  fake += 2500; g.touch("u1"); g.touch("u2"); g.tick();
  if (v.open) cErr.push("did not close 5 s after the last change");
  if (g.results[v.key]?.counts?.[1] !== 2) cErr.push("final counts wrong: " + JSON.stringify(g.results[v.key]?.counts));
  Date.now = realNow;
  console.log(cErr.length ? "VOTE CHANGE ERRORS:\n" + cErr.join("\n") : "✅ players can change their vote");
}

// ---------- pictures follow the class's choices; every picture the game asks for exists ----------
{
  const pErr: string[] = []; const fs = await import("node:fs");
  const have: Record<string, string> = JSON.parse(fs.readFileSync(new URL("../public/images/manifest.json", import.meta.url), "utf8"));
  const { suspectImg } = await import("../src/story/story.js");
  const missing = new Set<string>();
  for (let run = 0; run < 80; run++) {
    const g = new Engine("PIC" + run); g.addBots(9); Date.now = () => fake;
    for (let i = 0; i < 5000 && g.step < g.steps.length - 1; i++) {
      const st = g.cur();
      if (st.k === "ask" && g.vote?.open) { const pick = Math.floor(Math.random() * Math.max(1, g.vote.opts.length)); for (const p of Object.values(g.vote.botPlan)) (p as any).opt = pick; fake += 40000; g.tick(); continue; }
      const s: any = g.screenVM();
      if (s.data?.img && !have[s.data.img]) missing.add(s.data.img);
      for (const b of s.beats || []) if (b.img && !have[b.img]) missing.add(b.img);
      if (st.id === "ch2" && g.slide === 0) { const b = s.beats.find((x: any) => /rooftop|broken glass/.test(x.html)); if (b && b.img !== (g.v.rooftop ? "N_ROOFCLEAN" : "N_INSPECTORROOF")) pErr.push("ch2 rooftop picture doesn't follow the cleaning choice"); }
      if (st.id === "ch7" && g.slide === 0) { const b = s.beats[s.beats.length - 1]; if (b.img !== suspectImg(g.v)) pErr.push("ch7 suspect picture doesn't follow the text"); }
      g.next();
    }
  }
  Date.now = realNow;
  if (missing.size) pErr.push("pictures not made yet: " + [...missing].join(", "));
  console.log(pErr.length ? "PICTURE ERRORS:\n" + [...new Set(pErr)].join("\n") : "✅ every picture exists and follows the choices");
}
