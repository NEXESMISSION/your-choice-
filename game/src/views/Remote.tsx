// Presenter remote (phone or laptop): Next, notes, vote progress, class list (remove / hide photo), rehearsal bots.
// Commands are encrypted + authenticated with a key derived from the presenter key, which never travels.
import { useEffect, useMemo, useRef, useState } from "react";
import { connect, presenterKey, qs, type Transport } from "../net/transport";
import { CRYPTO, open, seal, secretKey } from "../net/crypto";

export default function Remote() {
  const code = (qs().get("g") || "").toUpperCase();
  const [key] = useState(() => presenterKey(code)); // removed from the address bar
  const [r, setR] = useState<any>(null);
  const [mode, setMode] = useState("");
  const [at, setAt] = useState(Date.now());
  const [denied, setDenied] = useState(false);
  const tr = useRef<Transport | null>(null);
  const rk = useRef<Promise<CryptoKey> | null>(null);

  useEffect(() => {
    if (!code || !key) return;
    if (CRYPTO) rk.current = secretKey(key);
    const t = connect(code); tr.current = t;
    let fails = 0;
    const off = t.on(async (m) => {
      if (m.t !== "state" || !m.r) return;
      let view = m.r;
      if (m.r.box) {
        if (!rk.current) return;
        try { view = await open(await rk.current, m.r.box); fails = 0; setDenied(false); }
        catch { if (++fails > 2) setDenied(true); return; } // wrong presenter key
      }
      setR(view); setMode(m.mode); setAt(Date.now());
    });
    t.ready.then(() => t.send({ t: "hello", role: "remote" }));
    return () => { off(); t.close(); };
  }, [code, key]);

  const cmd = async (c: string, arg?: any) => {
    if (CRYPTO && rk.current) tr.current?.send({ t: "cmd", box: await seal(await rk.current, { cmd: c, arg, ts: Date.now() }) });
    else tr.current?.send({ t: "cmd", key, cmd: c, arg });
    if (navigator.vibrate) navigator.vibrate(25);
  };
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const iv = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(iv); }, []);
  const left = useMemo(() => (r?.vote ? Math.max(0, r.vote.remainingMs - (now - at)) : 0), [r, now, at]);

  if (!code || !key) return <div className="remote"><h2>Missing game code or presenter key.</h2><p className="muted">Open the remote link from the home page on the projector laptop.</p></div>;
  if (denied) return <div className="remote"><h2>Wrong presenter key.</h2><p className="muted">This remote link doesn't match the projector. Open the remote link again from the home page.</p></div>;
  if (!r) return <div className="remote"><h2>Connecting to {code}…</h2><p className="muted">Make sure the projector screen is open.</p></div>;
  const players: any[] = r.players || [];

  return (
    <div className="remote">
      <div className="r-top"><span className="kicker">Presenter · game {code}</span><span className="pill">{mode === "online" ? "🟢 online" : "🟡 local"}</span></div>
      <div className="r-step">Step {r.step + 1} / {r.total} · {(() => { const n = players.filter((p) => p.active).length; return `${n} student${n === 1 ? "" : "s"} connected`; })()}</div>
      <h2>{r.label}</h2>
      {r.vote && <div className="r-vote">🗳 {r.vote.voted} / {r.vote.of} voted · {Math.ceil(left / 1000)}s left</div>}
      <button className="r-next" onClick={() => cmd("next")}>{r.next}</button>
      <div className="r-notes"><span className="kicker">Notes</span><p>{r.notes}</p></div>
      <div className="r-row">
        <button className="btn" onClick={() => cmd("replay")}>↺ Replay narration</button>
      </div>
      <details className="r-more">
        <summary>Class list ({players.length})</summary>
        {!players.length && <p className="muted">Nobody has joined yet.</p>}
        <ul className="r-list">
          {players.map((p) => (
            <li key={p.id}>
              <span className={`dot ${p.active ? "on" : ""}`} title={p.active ? "connected" : "not seen for a while"} />
              <span className="r-name">{p.name}</span>
              {!p.hidden && <button className="btn tiny" onClick={() => cmd("hidephoto", p.id)}>Hide photo</button>}
              <button className="btn tiny danger" onClick={() => { if (confirm(`Remove ${p.name} from the game?`)) cmd("kick", p.id); }}>Remove</button>
            </li>
          ))}
        </ul>
      </details>
      <details className="r-more">
        <summary>Setup &amp; rehearsal</summary>
        <p className="muted">{r.humans} students · {r.bots} test bots</p>
        <div className="r-row">
          <button className="btn" onClick={() => cmd("bots")}>+ Add 24 test bots</button>
          <button className="btn" onClick={() => cmd("nobots")}>Remove bots</button>
        </div>
        {r.step === 0 && (
          <label className="r-check"><input type="checkbox" checked={r.short} onChange={(e) => cmd("short", e.target.checked)} /> Short version (~25 min, fewer mini-games)</label>
        )}
        <div className="r-row"><button className="btn danger" onClick={() => { if (window.prompt("Type RESTART to restart the story from the lobby (players stay joined).") === "RESTART") cmd("restart"); }}>Restart the story (keeps players)</button></div>
      </details>
    </div>
  );
}
