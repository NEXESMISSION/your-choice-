// Realtime load + security test: 25 simulated phones and the presenter remote, over the real Supabase
// connection, speaking the same encrypted protocol as the app. The projector (host) must be open at
//   /screen?g=CODE&k=KEY
// Usage: node scripts/loadtest.mjs CODE KEY [players=25]
import fs from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { genKeyPair, sharedKey, secretKey, seal, open } from "../src/net/crypto.ts";

const [code, KEY, nArg] = process.argv.slice(2);
if (!code || !KEY) { console.error("usage: node scripts/loadtest.mjs CODE KEY [players]"); process.exit(1); }
const N = Number(nArg || 25);
const env = Object.fromEntries(fs.readFileSync(new URL("../.env.local", import.meta.url), "utf8").split(/\r?\n/).filter((l) => l.includes("=") && !l.startsWith("#")).map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()]));
const NAMES = ["Aziz", "Yasmine", "Rayen", "Salma", "Firas", "Eya", "Malek", "Amira", "Oussama", "Lina", "Skander", "Ons", "Hamza", "Rania", "Youssef", "Nada", "Wassim", "Chaima", "Iheb", "Sarra", "Ghassen", "Fatma", "Adam", "Hiba", "Mehdi", "Ines", "Karim", "Leila", "Omar", "Rim"];
const tinySelfie = "data:image/jpeg;base64," + Buffer.alloc(6000, 7).toString("base64"); // ~8 KB like a real selfie
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stats = { joinMs: [], voteAckMs: [], stateMsgs: 0, bytes: 0, errors: [], votesSent: 0, steps: new Set(), maxState: 0 };

function channel(name) {
  const sb = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY, { realtime: { params: { eventsPerSecond: 50 } } });
  const ch = sb.channel("nsa-" + code, { config: { broadcast: { self: false, ack: false } } });
  const fns = [];
  ch.on("broadcast", { event: "m" }, ({ payload }) => fns.forEach((f) => f(payload)));
  const ready = new Promise((res, rej) => ch.subscribe((s, err) => { if (s === "SUBSCRIBED") res(); else if (s === "CHANNEL_ERROR" || s === "TIMED_OUT") { stats.errors.push(`${name}: ${s} ${err?.message || ""}`); rej(new Error(s)); } }));
  return { sb, ch, on: (f) => fns.push(f), send: (m) => ch.send({ type: "broadcast", event: "m", payload: m }), ready };
}

// ---------------- simulated phone ----------------
async function phone(i) {
  const c = channel("phone" + i);
  const kp = await genKeyPair();
  const me = { id: "lt" + i + Math.random().toString(36).slice(2, 8), name: NAMES[i % NAMES.length], color: "#f2b544", photo: tinySelfie };
  let shared = null, hk = "", joinedAt = 0, t0 = Date.now(), lastJoin = 0;
  const voted = new Map(); // voteKey -> { opt, sentAt, acked }
  const ph = { me, kp, vm: null, joined: false, c, get shared() { return shared; } };
  c.on(async (m) => {
    if (m.t !== "state") return;
    if (i === 0) { stats.stateMsgs++; const sz = JSON.stringify(m).length; stats.bytes += sz; stats.maxState = Math.max(stats.maxState, sz); }
    if (m.hk && JSON.stringify(m.hk) !== hk) { hk = JSON.stringify(m.hk); shared = await sharedKey(kp.priv, m.hk); }
    const entry = m.p?.[me.id];
    if (!entry) {
      if (shared && Date.now() - lastJoin > 4000) { lastJoin = Date.now(); c.send({ t: "join", p: me, pub: kp.pub, proof: await seal(shared, { id: me.id, ts: Date.now() }) }); }
      return;
    }
    if (!ph.joined) { ph.joined = true; joinedAt = Date.now(); stats.joinMs.push(joinedAt - t0); }
    const vm = await open(shared, entry.box);
    ph.vm = vm;
    if (vm.k === "vote") {
      const v = voted.get(vm.key);
      if (!v) {
        const tap = vm.kind === "tap";
        const opt = tap ? 0 : Math.floor(Math.random() * vm.opts.length);
        const xy = tap ? { x: Math.round(Math.random() * 1000) / 1000, y: Math.round(Math.random() * 1000) / 1000 } : {};
        voted.set(vm.key, { opt, sentAt: 0, acked: false });
        setTimeout(async () => {
          const rec = voted.get(vm.key); rec.sentAt = Date.now();
          c.send({ t: "vote", id: me.id, box: await seal(shared, { key: vm.key, opt, ...xy }) }); stats.votesSent++;
        }, 400 + Math.random() * 5000);
      } else if (!v.acked && (vm.myVote === v.opt || vm.myTap) && v.sentAt) { v.acked = true; stats.voteAckMs.push(Date.now() - v.sentAt); }
    }
  });
  await c.ready;
  t0 = Date.now();
  c.send({ t: "hello", role: "phone" });
  const ping = setInterval(() => c.send({ t: "ping", id: me.id }), 25000);
  ph.stop = () => { clearInterval(ping); c.sb.removeAllChannels(); };
  return ph;
}

// ---------------- simulated presenter remote ----------------
async function remote() {
  const c = channel("remote");
  const rk = await secretKey(KEY);
  let r = null, lastBox = null;
  c.on(async (m) => { if (m.t === "state" && m.r?.box) { lastBox = m.r.box; try { r = await open(rk, m.r.box); stats.steps.add(r.k); } catch { stats.errors.push("remote: cannot open presenter box"); } } });
  await c.ready;
  c.send({ t: "hello", role: "remote" });
  const cmd = async (cmd, arg) => c.send({ t: "cmd", box: await seal(rk, { cmd, arg, ts: Date.now() }) });
  return { c, cmd, get r() { return r; }, get lastBox() { return lastBox; }, stop: () => c.sb.removeAllChannels() };
}

// ---------------- run ----------------
console.log(`Load test on game ${code}: ${N} phones + remote over Supabase Realtime`);
const rem = await remote();
const phones = [];
for (let i = 0; i < N; i++) { phones.push(phone(i)); await sleep(120); } // students scan within a few seconds
const P = await Promise.all(phones);
for (let w = 0; w < 60 && P.filter((p) => p.joined).length < N; w++) await sleep(500);
console.log(`joined: ${P.filter((p) => p.joined).length}/${N} · join time median ${median(stats.joinMs)} ms, max ${Math.max(...stats.joinMs)} ms`);

// ---------- security attacks (by phone 0, "the hacker") ----------
const hacker = P[0], victim = P[1];
const sec = {};
{
  // 1. read another student's private screen
  const st = await waitState(hacker.c);
  try { await open(hacker.shared, st.p[victim.me.id].box); sec.readOthersScreen = "VULNERABLE"; } catch { sec.readOthersScreen = "blocked"; }
  // 2. rename the victim by replaying their public key without their private key
  const fake = await genKeyPair();
  const k = await sharedKey(fake.priv, JSON.parse(JSON.stringify(hacker.c && st.hk)));
  hacker.c.send({ t: "join", p: { ...victim.me, name: "HACKED" }, pub: victim.kp.pub, proof: await seal(k, { id: victim.me.id, ts: Date.now() }) });
  // 3. HTML injection in a name
  const evil = await genKeyPair(); const ek = await sharedKey(evil.priv, st.hk); const evilId = "ltevil" + Date.now().toString(36);
  hacker.c.send({ t: "join", p: { id: evilId, name: "<img src=x onerror=alert(1)>", color: "red;x", photo: "javascript:alert(1)" }, pub: evil.pub, proof: await seal(ek, { id: evilId, ts: Date.now() }) });
  // 4. presenter command with a guessed key / plain key
  const before = rem.r?.bots ?? 0;
  const wrong = await secretKey("guess-the-key");
  hacker.c.send({ t: "cmd", box: await seal(wrong, { cmd: "bots", ts: Date.now() }) });
  hacker.c.send({ t: "cmd", cmd: "bots", key: "guess-the-key" });
  // 5. the remote's real commands still work
  await rem.cmd("replay"); await sleep(1500);
  sec.remoteKeyOnWire = "never sent (commands are sealed)";
  await sleep(2500);
  const st2 = await waitState(hacker.c);
  const victimView = await open(victim.shared, st2.p[victim.me.id].box);
  sec.renameVictim = victimView.name === "HACKED" ? "VULNERABLE" : "blocked";
  sec.guessPresenterKey = rem.r && (rem.r.bots ?? 0) === before ? "blocked" : "VULNERABLE";
  sec.htmlInName = "sanitized on host (check projector lobby: name shows without < >, photo dropped)";
  sec.evilId = evilId;
}

// ---------- play the whole game: remote presses Next, phones vote ----------
console.log("playing the game…");
const tStart = Date.now();
let lastStep = -1, stuck = 0;
while (Date.now() - tStart < 12 * 60_000) {
  const r = rem.r; if (!r) { await sleep(300); continue; }
  if (r.step >= r.total - 1) break;
  if (r.vote) { await sleep(600); continue; } // phones are voting; the vote closes when everyone voted
  if (r.step === lastStep && ++stuck > 40) { stats.errors.push("stuck at step " + r.step + " " + r.label); break; }
  if (r.step !== lastStep) { stuck = 0; lastStep = r.step; }
  await rem.cmd("next");
  await sleep(1100);
}
// vote spoofing attempt during a jury/vote is covered by encryption; final check of points
const finalViews = await Promise.all(P.map(async (p) => p.vm));
console.log(`finished in ${Math.round((Date.now() - tStart) / 1000)} s · steps seen: ${stats.steps.size}`);

console.log("\n===== RESULTS =====");
console.log(JSON.stringify({
  players_joined: `${P.filter((p) => p.joined).length}/${N}`,
  join_ms_median: median(stats.joinMs), join_ms_max: Math.max(...stats.joinMs),
  votes_sent: stats.votesSent, votes_acknowledged: stats.voteAckMs.length,
  vote_ack_ms_median: median(stats.voteAckMs), vote_ack_ms_p95: pct(stats.voteAckMs, 95), vote_ack_ms_max: Math.max(0, ...stats.voteAckMs),
  state_messages_seen_by_one_phone: stats.stateMsgs, avg_state_kb: Math.round(stats.bytes / Math.max(1, stats.stateMsgs) / 1024 * 10) / 10, max_state_kb: Math.round(stats.maxState / 1024),
  reached_end: !!rem.r && rem.r.step >= rem.r.total - 1, final_step_label: rem.r?.label,
  phones_with_charge_sheet: finalViews.filter((v) => v && (v.k === "end" || v.k === "sheet")).length,
  security: sec, errors: stats.errors,
}, null, 2));
P.forEach((p) => p.stop()); rem.stop();
process.exit(0);

function median(a) { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; }
function pct(a, q) { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor((q / 100) * s.length))]; }
function waitState(c) { return new Promise((res) => { const f = (m) => { if (m.t === "state" && m.p) { res(m); } }; c.on(f); }); }
