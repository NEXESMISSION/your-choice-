import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { ONLINE, PUBLIC_URL, randomCode } from "../net/transport";

/** 20-character presenter key from the secure random generator (cannot be guessed or brute-forced). */
function strongKey() {
  const A = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  return Array.from(bytes, (b) => A[b % A.length]).join("");
}

export default function Landing() {
  const [game, setGame] = useState<{ code: string; key: string } | null>(() => {
    try { const g = JSON.parse(localStorage.getItem("nsa-last-game") || "null"); return g && g.key?.length >= 16 ? g : null; } catch { return null; }
  });
  const [revealed, setRevealed] = useState(false);
  const [remoteQR, setRemoteQR] = useState("");
  const create = () => {
    const g = { code: randomCode(4), key: strongKey() };
    localStorage.setItem("nsa-last-game", JSON.stringify(g));
    setGame(g); setRevealed(true);
  };
  const base = location.origin;
  const screenUrl = game ? `${base}/screen?g=${game.code}&k=${game.key}` : "";
  const remoteUrl = game ? `${base}/remote?g=${game.code}&k=${game.key}` : "";
  const playUrl = game ? `${PUBLIC_URL}/play?g=${game.code}` : "";
  useEffect(() => { if (remoteUrl) QRCode.toDataURL(remoteUrl, { margin: 1, width: 360 }).then(setRemoteQR); }, [remoteUrl]);

  return (
    <div className="landing">
      <div className="landing-in">
        <span className="tape">CASE FILE · INTRODUCTION TO LAW</span>
        <h1>Nobody Saw Anything</h1>
        <p className="muted">A live, interactive criminal-law thriller for the whole class.</p>
        {!ONLINE && <div className="warn">⚠️ <b>Local mode</b>: Supabase keys aren't set, so phones on other devices can't join yet. Everything works on this computer (open the player link in other tabs to test). See README.md to go online.</div>}
        {!game ? (
          <button className="btn primary big" onClick={create}>Create a new game</button>
        ) : !revealed ? (
          <div className="reveal">
            <div className="warn">🔒 Game <b>{game.code}</b> is ready. The teacher links contain the <b>presenter key</b>: don't open them while this screen is shown on the projector, or students could take control.</div>
            <div className="r-row"><button className="btn primary" onClick={() => setRevealed(true)}>Show teacher links</button><button className="btn ghost" onClick={create}>Create a different game</button></div>
          </div>
        ) : (
          <div className="links">
            <div className="link-card">
              <div className="kicker">1 · On the projector laptop</div>
              <h3>Projector screen</h3>
              <p className="muted">Opens full-screen (press F). It runs the game, the music and the voices. The key disappears from the address bar.</p>
              <a className="btn primary" href={screenUrl} target="_blank" rel="noreferrer">Open projector screen ↗</a>
            </div>
            <div className="link-card">
              <div className="kicker">2 · On your phone (presenter)</div>
              <h3>Presenter remote</h3>
              <p className="muted">Scan with YOUR phone: Next, notes, class list, test bots.</p>
              {remoteQR && <img className="qr-sm" src={remoteQR} alt="remote QR" />}
              <a className="btn" href={remoteUrl} target="_blank" rel="noreferrer">Open remote ↗</a>
            </div>
            <div className="link-card">
              <div className="kicker">3 · Students</div>
              <h3>Join link</h3>
              <p className="muted">Shown as a QR code on the projector lobby. Game code <b>{game.code}</b>.</p>
              <a className="btn" href={playUrl} target="_blank" rel="noreferrer">Open as a player ↗</a>
              <code>{playUrl}</code>
            </div>
            <div className="r-row">
              <button className="btn" onClick={() => setRevealed(false)}>Hide teacher links</button>
              <button className="btn ghost" onClick={create}>Create a different game</button>
            </div>
          </div>
        )}
        <p className="muted small">Tip: on the projector press <kbd>→</kbd> / <kbd>Space</kbd> (or a clicker) for Next, <kbd>R</kbd> to replay the narration, <kbd>F</kbd> for full screen.</p>
      </div>
    </div>
  );
}
