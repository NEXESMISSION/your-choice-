// Student phone: join with name + selfie, then vote / see points / charge sheet.
// Security: the phone has its own key pair. Its private view (points, hot seat, the secret, charge sheet)
// arrives encrypted for it alone, and its votes are encrypted, so nobody can read them or vote as someone else.
import { useEffect, useMemo, useRef, useState } from "react";
import { imgUrl, loadManifest, pickImg, type ImgManifest } from "../images";
import { connect, qs, randomId, type Transport } from "../net/transport";
import { CRYPTO, genKeyPair, open, seal, sharedKey, type KeyPair } from "../net/crypto";
import { COLORS } from "../story/story.js";
import Avatar from "./Avatar";

type Me = { id: string; name: string; color: string; photo: string | null; kp?: KeyPair };

async function makeSelfie(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
  const S = 168, c = document.createElement("canvas"); c.width = S; c.height = S;
  const ctx = c.getContext("2d")!; const m = Math.min(img.width, img.height);
  ctx.drawImage(img, (img.width - m) / 2, (img.height - m) / 2.6, m, m, 0, 0, S, S);
  URL.revokeObjectURL(url);
  return c.toDataURL("image/jpeg", 0.72);
}

export default function Play() {
  const code = (qs().get("g") || "").toUpperCase();
  const store = "nsa-me-" + code;
  const [me, setMe] = useState<Me | null>(() => { try { return JSON.parse(localStorage.getItem(store) || "null"); } catch { return null; } });
  const [vm, setVm] = useState<any>(null);
  const [connected, setConnected] = useState(false);
  const tr = useRef<Transport | null>(null);
  const meRef = useRef(me); meRef.current = me;
  const shared = useRef<CryptoKey | null>(null); // AES key shared with the projector
  const requestJoin = useRef<() => void>(() => {});

  // players saved by an older version have no key pair yet
  useEffect(() => {
    const m = meRef.current;
    if (m && CRYPTO && !m.kp) genKeyPair().then((kp) => { const n = { ...m, kp }; localStorage.setItem(store, JSON.stringify(n)); meRef.current = n; setMe(n); });
  }, []);

  useEffect(() => {
    if (!code) return;
    const t = connect(code); tr.current = t;
    let hk = "", lastJoin = 0, lastState = 0;
    const sendJoin = async (force = false) => {
      const m = meRef.current; if (!m) return;
      if (!force && Date.now() - lastJoin < 4000) return;
      if (CRYPTO && m.kp && !shared.current) return; // need the projector's key first (comes with every state)
      lastJoin = Date.now();
      const p = { id: m.id, name: m.name, color: m.color, photo: m.photo };
      if (CRYPTO && m.kp && shared.current) t.send({ t: "join", p, pub: m.kp.pub, proof: await seal(shared.current, { id: m.id, ts: Date.now() }) });
      else t.send({ t: "join", p });
    };
    requestJoin.current = () => void sendJoin(true);
    const off = t.on(async (m) => {
      if (m.t !== "state") return;
      lastState = Date.now();
      setConnected(true);
      const mine = meRef.current;
      if (mine && m.banned?.includes(mine.id)) { setVm({ k: "banned" }); return; }
      if (CRYPTO && mine?.kp && m.hk && JSON.stringify(m.hk) !== hk) {
        hk = JSON.stringify(m.hk);
        try { shared.current = await sharedKey(mine.kp.priv, m.hk); } catch { shared.current = null; }
      }
      const entry = mine && m.p?.[mine.id];
      if (!entry) { if (mine) void sendJoin(); setVm({ k: mine ? "rejoin" : "join" }); return; }
      let view = entry;
      if (entry.box) { if (!shared.current) return; try { view = await open(shared.current, entry.box); } catch { return; } }
      setVm({ ...view, at: Date.now() });
    });
    t.ready.then(() => t.send({ t: "hello", role: "phone" }));
    // light keep-alive (no selfie) so the projector knows this phone is still here
    const ping = setInterval(() => { const mm = meRef.current; if (mm) t.send({ t: "ping", id: mm.id }); }, 25000);
    const watchdog = setInterval(() => { if (Date.now() - lastState > 9000) { setConnected(false); t.send({ t: "hello", role: "phone" }); } }, 5000);
    return () => { off(); clearInterval(ping); clearInterval(watchdog); t.close(); };
  }, [code]);

  const join = async (m: Me) => {
    const withKeys: Me = CRYPTO ? { ...m, kp: await genKeyPair() } : m;
    localStorage.setItem(store, JSON.stringify(withKeys));
    meRef.current = withKeys; setMe(withKeys);
    tr.current?.send({ t: "hello", role: "phone" }); // the next state brings the projector key, then we join
    requestJoin.current();
  };
  const vote = async (key: string, opt: number, x?: number, y?: number) => {
    const m = meRef.current; if (!m) return;
    const body: any = { key, opt }; if (x !== undefined) { body.x = x; body.y = y; }
    if (CRYPTO && m.kp) { if (!shared.current) return; tr.current?.send({ t: "vote", id: m.id, box: await seal(shared.current, body) }); }
    else tr.current?.send({ t: "vote", id: m.id, ...body });
    setVm((v: any) => ({ ...v, myVote: opt, myTap: x !== undefined ? [x, y] : v.myTap }));
    if (navigator.vibrate) navigator.vibrate(30);
  };
  const leave = () => { localStorage.removeItem(store); meRef.current = null; setMe(null); setVm(null); };

  if (!code) return <div className="phone-page"><div className="ph-center"><h2>Missing game code</h2><p>Scan the QR code on the big screen.</p></div></div>;
  if (!me) return <JoinForm onJoin={join} code={code} />;
  if (vm?.k === "banned") return <div className="phone-page"><div className="ph-center"><div className="ph-emoji">🚫</div><h2>You were removed by the teacher.</h2><p className="muted">Ask your teacher if you think this is a mistake.</p></div></div>;

  return (
    <div className="phone-page">
      <div className="ph-top"><span className="ph-me"><Avatar p={me} size={30} ring={vm?.team ? TEAM_COLOR[vm.team as "red"] : undefined} /> {me.name}{vm?.team && <span className={`team-chip ${vm.team}`}>{vm.team === "red" ? "🔴 Red" : "🔵 Blue"}</span>}</span><span className="pill">{vm?.icon || "🔍"} {(vm?.pts ?? 0).toLocaleString("en-US")}</span></div>
      {!connected || !vm || vm.k === "join" || vm.k === "rejoin" ? (
        <div className="ph-center">
          <div className="ph-emoji">📡</div><h2>Connecting…</h2><p className="muted">Game {code}. Keep this page open.</p>
          {connected && <button className="btn ghost small" onClick={leave}>Wrong name? Join again</button>}
        </div>
      ) : <PhoneBody vm={vm} onVote={vote} />}
    </div>
  );
}

function JoinForm({ onJoin, code }: { onJoin: (m: Me) => void; code: string }) {
  const [name, setName] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [color, setColor] = useState(COLORS[Math.floor(Math.random() * 6)]);
  const [busy, setBusy] = useState(false);
  return (
    <div className="phone-page join">
      <div className="join-in">
        <div className="tape">NOBODY SAW ANYTHING</div>
        <h1>Join the game</h1>
        <p className="muted">Game <b>{code}</b></p>
        <label className="selfie">
          {photo ? <img src={photo} alt="selfie" /> : <span>📷<br />Take a selfie</span>}
          <input type="file" accept="image/*" capture="user" onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; setBusy(true); try { setPhoto(await makeSelfie(f)); } finally { setBusy(false); } }} />
        </label>
        {!photo && <div className="swatches">{COLORS.slice(0, 6).map((c) => <span key={c} className={`sw ${c === color ? "on" : ""}`} style={{ background: c }} onClick={() => setColor(c)} />)}</div>}
        <input className="ph-input" placeholder="Your name" maxLength={18} value={name} onChange={(e) => setName(e.target.value)} />
        <button className="ph-btn main" disabled={!name.trim() || busy} onClick={() => onJoin({ id: randomId(), name: name.trim(), color, photo })}>{busy ? "…" : "Join"}</button>
        <p className="muted small">Your selfie appears on the big screen during the game.</p>
      </div>
    </div>
  );
}

function useLeft(vm: any) {
  const deadline = useMemo(() => (vm.at || Date.now()) + (vm.remainingMs || 0), [vm.key, vm.remainingMs, vm.at]);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const iv = setInterval(() => setNow(Date.now()), 150); return () => clearInterval(iv); }, []);
  return Math.max(0, deadline - now);
}

type VoteFn = (key: string, opt: number, x?: number, y?: number) => void;
const TEAM_COLOR = { red: "#ff5a5f", blue: "#5aa9ff" } as const;
const fmt = (n: number) => (n || 0).toLocaleString("en-US");

function PhoneBody({ vm, onVote }: { vm: any; onVote: VoteFn }) {
  if (vm.k === "vote") return vm.kind === "tap" ? <TapView vm={vm} onVote={onVote} /> : <VoteView vm={vm} onVote={onVote} />;
  if (vm.k === "result") {
    const L = vm.last || {};
    return (
      <div className="ph-center">
        {L.none ? <><div className="gain zero">+0</div><h2>😴 Asleep on the case.</h2></>
          : L.base === 0 ? <><div className="gain zero">🔍 +0</div><h2>Too careful, detective.</h2><p className="muted">Bold moves earn more…</p></>
          : <><div className="gain">🔍 +{fmt(L.gain)}</div><h2>Bold move, detective.</h2><p className="muted small">{L.base} pts + {L.bonus} speed{L.mult === 2 ? " · ×2 hot seat 🔥" : ""}</p></>}
        <p className="muted">{L.none ? "You didn't vote." : vm.hot ? <>Your answer, <b>{"ABCD"[L.i]}</b>, became the story.</> : <>You chose <b>{"ABCD"[L.i]}</b>. The class chose <b>{"ABCD"[vm.classOpt]}</b>.</>}</p>
        <span className="pill">Total 🔍 {fmt(vm.pts)} · #{vm.rank} of {vm.of}</span>
      </div>
    );
  }
  if (vm.k === "scored") {
    const L = vm.last || {};
    const extra = [L.duelWin && "⚔️ You won the duel! +300", L.duelLose && "⚔️ You lost the duel…", L.teamWin && "🏆 Your team won! +200", L.teamLose && "Your team lost this one."].filter(Boolean);
    return (
      <div className={`ph-center ${L.ok ? "win-burst" : ""}`}>
        {L.none ? <><div className="ph-emoji">⌛</div><h2>Too slow!</h2>{vm.answer && <p className="muted">It was: <b>{vm.answer}</b></p>}</>
          : L.ok ? <><div className="ph-emoji">✅</div><div className="gain">🧠 +{fmt(L.gain)}</div><h2>{L.practice ? "Found it! (practice)" : vm.kind === "tap" ? "Sharp eyes!" : "Correct!"}</h2></>
          : <><div className="ph-emoji">❌</div><h2>{vm.kind === "tap" ? "Missed it!" : "Wrong!"}</h2>{vm.answer && <p className="muted">It was: <b>{vm.answer}</b></p>}</>}
        {extra.map((t: string) => <div key={t} className="extra">{t}</div>)}
        <span className="pill">Total 🔍 {fmt(vm.pts)} · #{vm.rank} of {vm.of}</span>
      </div>
    );
  }
  if (vm.k === "board") return <div className="ph-center"><div className="ph-emoji">{vm.rank === 1 ? "👑" : vm.rank <= 5 ? "🏆" : "🔍"}</div><h2>You're #{vm.rank} of {vm.of}</h2><span className="pill">🔍 {fmt(vm.pts)} points</span>{vm.rank > 5 && <p className="muted">Top 5 get their face on the board. Be faster. Be bolder.</p>}</div>;
  if (vm.k === "detboard") return <div className="ph-center"><div className="ph-emoji">🧠</div><h2>Detective rank: #{vm.rankDet} of {vm.of}</h2><span className="pill">🧠 {fmt(vm.det)} skill points</span><p className="muted">Clues found, quizzes won, duels, teams.</p></div>;
  if (vm.k === "leakres") return <div className="ph-center">{vm.leaked ? <><div className="gain zero">🔔 +0</div><h2>You leaked it.</h2><p className="muted">Your face is on the big screen.</p></> : <><div className="gain">🔍 +300</div><h2>You kept it.</h2><p className="muted">“Information is power, detective.”</p></>}</div>;
  if (vm.k === "flip") return <FlipView vm={vm} />;
  if (vm.k === "sheet" || vm.k === "end") {
    return (
      <div className="sheet-view">
        <div className="kicker red">{vm.k === "end" ? "Thanks for playing" : "Your charge sheet"}</div>
        <h2>Accomplice #{vm.rank} <span className="muted">of {vm.of}</span></h2>
        <p className="muted">Title: {vm.title} · ⛓ {fmt(vm.pts)} · 🧠 {fmt(vm.det)}</p>
        <ul className="sheet">
          {(vm.sheet || []).map((s: any, i: number) => <li key={i}><b>{s.what}</b><br />→ {s.crime ? <span className="crime">{s.crime}</span> : <span className={s.muted ? "muted" : "ok"}>{s.ok}</span>}</li>)}
        </ul>
      </div>
    );
  }
  return <div className="ph-center"><div className="ph-emoji">{vm.emoji || "👀"}</div><h2>{vm.title || "Watch the big screen."}</h2>{vm.sub && <p className="muted">{vm.sub}</p>}</div>;
}

const BADGE: Record<string, [string, string]> = {
  hot: ["hot", "🔥 YOU'RE IN THE HOT SEAT"], rapid: ["hot", "⚡ FINAL VOTE"], jury: ["jury", "⚖️ YOU ARE THE JURY"],
  duelist: ["duel", "⚔️ YOU'RE IN THE DUEL!"], duel: ["duel-soft", "⚔️ DUEL · you play too"], quiz: ["quiz", "⚡ FASTEST FINGER"],
  red: ["red", "🔴 TEAM BATTLE · RED"], blue: ["blue", "🔵 TEAM BATTLE · BLUE"], guess: ["guess", "🕵️ SECRET PREDICTION"], party: ["party", "🎉 PARTY VOTE"],
};

function VoteView({ vm, onVote }: { vm: any; onVote: VoteFn }) {
  const left = useLeft(vm);
  const voted = vm.myVote !== null && vm.myVote !== undefined;
  const pct = vm.dur ? (left / (vm.dur * 1000)) * 100 : 0;
  const b = BADGE[vm.badge];
  return (
    <div className="vote-view">
      <div className={`timer ${left < 5000 ? "urgent" : ""}`}><i style={{ width: pct + "%" }} /></div>
      {b && <div className={`badge ${b[0]}`}>{b[1]}</div>}
      {vm.badge === "secret" && <div className="secret">🔒 <b>TOP SECRET.</b> Only you and 2 others can see this.<br /><br />Fares forwarded you Yassine's 1:03 AM message:<br /><span className="msg" dangerouslySetInnerHTML={{ __html: vm.secret }} /></div>}
      {vm.badge !== "secret" && <div className="ph-q" dangerouslySetInnerHTML={{ __html: vm.q }} />}
      {(vm.opts || []).map((o: string, i: number) => (
        <button key={i} className={`ph-btn ${voted ? (vm.myVote === i ? "sel" : "dim") : ""} ${vm.badge === "secret" ? (i === 0 ? "danger" : "main") : ""}`} disabled={left <= 0} aria-pressed={vm.myVote === i} onClick={() => vm.myVote !== i && onVote(vm.key, i)}>
          {vm.badge !== "secret" && <b>{"ABCD"[i]}. </b>}<span dangerouslySetInnerHTML={{ __html: o }} />
        </button>
      ))}
      <p className="muted small center">{left <= 0 ? (voted ? "Vote closed. Watch the big screen…" : "Time's up.") : voted ? `✓ Answer sent. Changed your mind? Tap another one · ${Math.ceil(left / 1000)}s` : `${Math.ceil(left / 1000)}s · ${vm.note || ""}`}</p>
    </div>
  );
}

function TapView({ vm, onVote }: { vm: any; onVote: VoteFn }) {
  const left = useLeft(vm);
  const pct = vm.dur ? (left / (vm.dur * 1000)) * 100 : 0;
  const tapped = vm.myTap as [number, number] | null;
  const [broken, setBroken] = useState(false);
  const [pics, setPics] = useState<ImgManifest | null>(null);
  useEffect(() => { loadManifest().then(setPics); }, []);
  const src = pics ? imgUrl(pics, pickImg(pics, vm.img), true) : null;
  const onTap = (e: React.PointerEvent<HTMLDivElement>) => {
    if (left <= 0) return; // tap again to move your answer (the last tap counts)
    const r = e.currentTarget.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    onVote(vm.key, 0, Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000);
  };
  return (
    <div className="vote-view">
      <div className={`timer ${left < 5000 ? "urgent" : ""}`}><i style={{ width: pct + "%" }} /></div>
      <div className="badge tap">🔍 TAP THE CLUE</div>
      <div className="ph-q" dangerouslySetInnerHTML={{ __html: vm.q }} />
      <div className={`tap-img ${tapped ? "done" : ""}`} onPointerDown={onTap}>
        {!pics ? <div className="tap-missing">Loading the picture…</div> : src && !broken ? <img src={src} alt="" draggable={false} onError={() => setBroken(true)} /> : <div className="tap-missing">Look at the big screen and tap the same spot here.</div>}
        {tapped && <span className="tap-mark" style={{ left: tapped[0] * 100 + "%", top: tapped[1] * 100 + "%" }} />}
      </div>
      <p className="muted small center">{left <= 0 ? (tapped ? "Closed. Watch the dots on the big screen…" : "Time's up.") : tapped ? `✓ Tap sent. Tap somewhere else to change it · ${Math.ceil(left / 1000)}s` : `${Math.ceil(left / 1000)}s · ${vm.note || ""}`}</p>
      {!tapped && <p className="muted small center">Tip: turn your phone sideways for a bigger picture.</p>}
    </div>
  );
}

function FlipView({ vm }: { vm: any }) {
  const [on, setOn] = useState(false);
  useEffect(() => { const t = setTimeout(() => setOn(true), 3100); return () => clearTimeout(t); }, []);
  return (
    <div className={`ph-center ${on ? "glitch" : ""}`}>
      {on ? <><div className="gain red">⛓ {fmt(vm.comp ?? vm.pts)}</div><h2 className="red">COMPLICITY POINTS</h2><p className="muted">Every bold point you earned helped Meriem. You're accomplice #{vm.rank} of {vm.of}.</p></>
        : <><div className="gain">🔍 {fmt(vm.before ?? vm.pts)}</div><h2>Your points</h2></>}
    </div>
  );
}
