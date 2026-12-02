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
const check = (label: string, f: () => any) => { try { const r = f(); JSON.stringify(r); return r; } catch (x: any) { errs.push(`${label}: ${x.stack || x}`); } };
while (guard++ < 400) {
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
console.log(`steps: ${e.steps.length}  short=${short}  visited=${seen.size}`);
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
  for (let i = 0; i < 400; i++) {
    const s = g.screenVM();
    for (const b of s.beats || []) { const t = String(b.say ?? b.html).replace(/<[^>]+>/g, ""); sec += Math.max(1.6, t.length / 15) + (b.hold ?? 650) / 1000; }
    sec += 4;
    if (g.cur().k === "ask") { votes++; sec += 22; g.resolve(); continue; }
    if (g.step >= g.steps.length - 1) break; g.next();
  }
  Date.now = realNow;
  console.log(`≈ ${Math.round(sec / 60)} min (${votes} interactions)`);
}
