// The projector. With ?k=KEY it is also the HOST: it runs the engine and talks to phones + remote.
import { useEffect, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";
import { connect, qs, presenterKey, PUBLIC_URL, IS_LOCALHOST } from "../net/transport";
import { Host, sanitizeColor, sanitizeName, sanitizePhoto } from "../net/host";
import { audio } from "../audio/audio";
import { toPlain } from "../story/voice.js";
import Avatar, { type RosterEntry } from "./Avatar";
import { imgUrl, loadManifest, pickImg, preloadAll, warm, type ImgManifest } from "../images";

const sleep = (ms: number, isCancelled: () => boolean) => new Promise<void>((r) => { const t0 = Date.now(); const tick = () => (isCancelled() || Date.now() - t0 >= ms ? r() : setTimeout(tick, 50)); tick(); });
const DEFAULT_IMG: Record<string, string> = { lobby: "K0", board: "K0", detboard: "K0", flip: "K0", awards: "K0", leak: "LK", jury: "V1", end: "K0", sherlock: "M1" };
const TEAM_COLOR = { red: "#ff5a5f", blue: "#5aa9ff" } as const;
const mirrorEntry = (p: any): RosterEntry => ({ id: String(p.id), name: sanitizeName(p.name), color: sanitizeColor(p.color), photo: sanitizePhoto(p.photo) });

export default function Screen() {
  const q = qs();
  const code = (q.get("g") || "").toUpperCase();
  const [key] = useState(() => presenterKey(code)); // read from ?k= then removed from the address bar
  const isHost = !!key;
  const playAudio = isHost || q.get("audio") === "1";

  const [vm, setVm] = useState<any>(null);
  const [roster, setRoster] = useState<Record<string, RosterEntry>>({});
  const [unlocked, setUnlocked] = useState(false);
  const [mode, setMode] = useState("local");
  const [images, setImages] = useState<ImgManifest>({});
  const [pics, setPics] = useState<[number, number]>([0, 0]);

  // available scene pictures; the projector downloads all of them in the background during the lobby
  useEffect(() => {
    loadManifest().then((m) => {
      setImages(m);
      if (playAudio) preloadAll(Object.keys(m).map((id) => imgUrl(m, id)!), (d, t) => setPics([d, t]));
    });
  }, []);

  // ---------- networking + host engine ----------
  useEffect(() => {
    if (!code) return;
    const t = connect(code); setMode(t.mode);
    let host: Host | null = null;
    if (isHost) {
      host = new Host(code, key, t, {
        onScreen: (s) => { setVm(s); (window as any).__nsaVM = s; }, // __nsaVM: handy for rehearsal/debug scripts
        onRoster: (r) => setRoster(r),
        sfx: (n) => audio.sfx(n),
      });
      (window as any).__nsaCmd = (c: string, a?: any) => host!.run(c, a); // keyboard shortcuts on the projector
      (window as any).__nsaHost = host;
      void host.init();
    }
    const off = t.on((msg) => {
      if (host) { void host.handle(msg); return; }
      // mirror screen (no presenter key): display only
      if (msg.t === "state" && msg.s) setVm(msg.s);
      else if (msg.t === "player" && msg.p?.id) setRoster((r) => ({ ...r, [msg.p.id]: mirrorEntry(msg.p) }));
    });
    if (!host) t.ready.then(() => t.send({ t: "hello", role: "screen" }));
    const tick = host ? setInterval(() => { if (host!.engine?.tick()) host!.send(); }, 250) : 0;
    const hb = host ? setInterval(() => host!.engine && host!.send(), 4000) : 0;
    return () => { off(); clearInterval(tick); clearInterval(hb); t.close(); };
  }, [code]);

  // keyboard (projector only)
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "f" || ev.key === "F") { document.documentElement.requestFullscreen?.(); return; }
      if (!isHost) return;
      if (["ArrowRight", " ", "PageDown", "Enter"].includes(ev.key)) { ev.preventDefault(); (window as any).__nsaCmd?.("next"); }
      if (["ArrowLeft", "PageUp", "Backspace"].includes(ev.key)) { ev.preventDefault(); (window as any).__nsaCmd?.("back"); }
      if (ev.key === "r" || ev.key === "R") (window as any).__nsaCmd?.("replay");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isHost]);

  // ---------- slide player ----------
  // Story lines are slides: the presenter's Next / Back picks the line (vm.slide) and we play that line's voice once.
  // A question (vote open) is the exception: its 1–2 lines read themselves while the timer runs.
  const [askIdx, setAskIdx] = useState(0);
  const [flash, setFlash] = useState(0);
  const [glitch, setGlitch] = useState<string | null>(null);
  const setSpeaking = (on: boolean) => { const h = (window as any).__nsaHost; if (h && h.speaking !== on) { h.speaking = on; h.send(); } };

  // preload the whole step's pictures once, so every Next is instant
  useEffect(() => {
    warm([imgUrl(images, pickImg(images, vm?.data?.img)), ...(vm?.beats || []).map((b: any) => imgUrl(images, pickImg(images, b.img)))]);
  }, [vm?.stepKey, images]);

  useEffect(() => {
    if (!vm) return;
    setAskIdx(0);
    if (!unlocked || !playAudio) return;
    let cancelled = false;
    const isC = () => cancelled;
    const beats: any[] = vm.beats || [];
    const play = async (b: any) => {
      if (b.sfx) audio.sfx(b.sfx);
      if (b.shock) setFlash((f) => f + 1);
      if (b.glitch) { const g = b.glitch; setTimeout(() => !cancelled && setGlitch(g), 900); setTimeout(() => !cancelled && setGlitch(null), 1250); }
      await audio.speak(b.say !== undefined ? b.say : b.html, b.who);
    };
    (async () => {
      if (vm.k === "ask") {
        audio.setMusic(vm.music);
        for (let i = 0; i < beats.length && !cancelled; i++) { setAskIdx(i); await play(beats[i]); if (i < beats.length - 1) await sleep(500, isC); }
        return;
      }
      // music = the last cue up to this slide, so Back restores the right mood too
      let music = vm.music;
      for (let i = 0; i <= vm.slide && i < beats.length; i++) if (beats[i].music) music = beats[i].music;
      audio.setMusic(music);
      const b = beats[vm.slide];
      if (!b) return;
      setSpeaking(true);
      await play(b);
      if (!cancelled) setSpeaking(false);
    })();
    return () => { cancelled = true; audio.stopSpeech(); };
  }, [vm?.key, unlocked]);

  // mirror screens (no audio): a question still steps through its lines
  useEffect(() => {
    if (!vm || playAudio || vm.k !== "ask") return;
    let i = 0; setAskIdx(0);
    const iv = setInterval(() => { i = Math.min(i + 1, (vm.beats || []).length - 1); setAskIdx(i); }, 4500);
    return () => clearInterval(iv);
  }, [vm?.key]);

  // a missing image never shows a blank: keep the last picture we had
  const lastImg = useRef<string | null>("K0");

  if (!code) return <div className="center-msg">Missing game code. Start from the home page.</div>;
  if (!vm) return <div className="center-msg">Connecting to game {code}…</div>;

  const beats = vm.beats || [];
  const bi = Math.max(0, Math.min(vm.k === "ask" ? askIdx : vm.slide ?? 0, beats.length - 1));
  const beat = beats[bi] || null;
  const kind: string = vm.k === "lobby" ? "lobby" : vm.kind;
  let img: string | null | undefined = vm.data?.img ?? DEFAULT_IMG[kind];
  for (let i = 0; i <= bi && i < beats.length; i++) if (beats[i].img !== undefined) img = beats[i].img;
  if (img && Object.keys(images).length) img = pickImg(images, img) ?? lastImg.current;
  if (img) lastImg.current = img;
  const cctv = !!beat?.cctv;
  const ask = vm.k === "ask", show = vm.k === "show";
  const tap = kind === "tap";
  const letterbox = vm.k === "scene" || (show && kind === "choice") || ["footage", "reveal", "post"].includes(kind);
  const panelSpecial = ["board", "detboard", "flip", "awards", "montage"].includes(kind);
  const dim = (ask && !tap) || panelSpecial || ["lobby", "sherlock"].includes(kind) || (show && ["jury", "leak", "quiz"].includes(kind));
  const showSub = beat && !ask && !panelSpecial;

  return (
    <div className="stage-wrap" onClick={async () => { if (!unlocked) { await audio.unlock(); setUnlocked(true); } }}>
      <Stage>
        <Bg id={img ?? null} images={images} cctv={cctv} dim={dim} still={tap} />
        {glitch && <div className="glitch-frame"><Bg id={glitch} images={images} cctv still /><div className="cctv-ui"><span>CAM 02 · BACK STAIRCASE</span><span className="rec">● REC</span><span className="ts">SAT 01:12:04</span></div></div>}
        {cctv && <div className="cctv-ui"><span>CAM 02 · MR. HEDI · BACK STAIRCASE</span><span className="rec">● REC</span>{beat?.ts && <span className="ts">SAT {beat.ts}</span>}</div>}
        <div className="grain" /><div className="vignette" />
        {letterbox && <><div className="lb top" /><div className="lb bottom" /></>}
        <div key={flash} className={flash ? "redflash" : ""} />

        {vm.k === "lobby" && <Lobby vm={vm} roster={roster} mode={mode} pics={pics} />}
        {ask && kind === "tap" && <TapPanel vm={vm} />}
        {ask && kind === "leak" && <LeakPanel vm={vm} />}
        {ask && !["tap", "leak"].includes(kind) && <VotePanel vm={vm} roster={roster} />}
        {ask && playAudio && <Ticks vm={vm} />}
        {show && kind === "tap" && <TapResult vm={vm} beatIdx={bi} />}
        {show && kind === "quiz" && bi === 0 && <QuizResult vm={vm} roster={roster} />}
        {show && ["choice", "poll"].includes(kind) && bi === 0 && <ResultPanel vm={vm} />}
        {show && kind === "jury" && <ResultPanel vm={vm} />}
        {show && kind === "leak" && <LeakRes vm={vm} roster={roster} />}
        {(kind === "board" || kind === "detboard") && <Board vm={vm} roster={roster} />}
        {kind === "flip" && <Flip vm={vm} roster={roster} />}
        {kind === "awards" && <Awards vm={vm} roster={roster} />}
        {kind === "sherlock" && <Sherlock vm={vm} roster={roster} />}
        {kind === "montage" && <Montage beats={beats} idx={bi} />}
        {beat?.cake && <div className="cake-text">{beat.cake.replace(/[“”]/g, "")}</div>}

        {showSub && <Subtitle beat={beat} kind={kind} show={show} />}
        {vm.k !== "lobby" && <div className="corner-code">{code}</div>}
        {isHost && mode === "local" && <div className="mode-badge">LOCAL MODE</div>}
      </Stage>
      {!unlocked && playAudio && (
        <div className="unlock"><div><div className="tape">NOBODY SAW ANYTHING</div><h2>Click anywhere to start the projector</h2><p>This turns on the music and voices. Press <kbd>F</kbd> for full screen · <kbd>→</kbd> / <kbd>Space</kbd> = next line · <kbd>←</kbd> = back · <kbd>R</kbd> = replay the line. Clickers work too.</p></div></div>
      )}
    </div>
  );
}

// 1920x1080 stage scaled to the window
function Stage({ children }: { children: React.ReactNode }) {
  const [s, setS] = useState(1);
  useEffect(() => { const f = () => setS(Math.min(window.innerWidth / 1920, window.innerHeight / 1080)); f(); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);
  return <div className="stage" style={{ transform: `translate(-50%, -50%) scale(${s})` }}>{children}</div>;
}

function Bg({ id, images, cctv, dim, still }: { id: string | null; images: ImgManifest; cctv?: boolean; dim?: boolean; still?: boolean }) {
  const src = imgUrl(images, id);
  const [layers, setLayers] = useState<{ id: string | null; src: string | null; n: number }[]>([{ id, src, n: 0 }]);
  useEffect(() => {
    let done = false;
    const swap = () => { if (done) return; done = true; setLayers((l) => (l[l.length - 1].src === src && l[l.length - 1].id === id ? l : [...l.slice(-1), { id, src, n: (l[l.length - 1].n || 0) + 1 }])); };
    if (!src) { swap(); return; }
    // keep the current picture on screen until the next one has downloaded (max 2.5 s on a slow network)
    const im = new Image(); im.src = src;
    const t = setTimeout(swap, 2500);
    (im.decode ? im.decode() : Promise.resolve()).then(swap, swap);
    return () => { done = true; clearTimeout(t); };
  }, [src, id]);
  const origin = useMemo(() => ["20% 30%", "80% 30%", "50% 50%", "30% 70%", "70% 60%"], []);
  return (
    <div className={`bg ${cctv ? "cctv" : ""} ${dim ? "dim" : ""} ${still ? "flat" : ""}`}>
      {layers.map((l, i) => (
        <div key={l.n} className={`bg-layer ${i < layers.length - 1 ? "out" : "in"} ${still ? "still" : ""}`} style={{ transformOrigin: origin[l.n % origin.length] }}>
          {l.src ? <img src={l.src} alt="" decoding="async" /> : <div className={`bg-fallback ${l.id ? "f-" + l.id.slice(0, 2) : "f-none"}`} />}
        </div>
      ))}
    </div>
  );
}

function Subtitle({ beat, kind, show }: { beat: any; kind: string; show: boolean }) {
  const len = toPlain(beat.html).length;
  if (beat.card) return <div className="card-beat" key={beat.html} dangerouslySetInnerHTML={{ __html: beat.html }} />;
  if (beat.big) return <div className="big-beat" key={beat.html}>{toPlain(beat.html)}</div>;
  const cls = `subtitle ${beat.shock ? "shock" : ""} ${beat.cctv ? "mono" : ""} ${len > 170 ? "long" : ""} ${show && kind === "jury" ? "explain" : ""} ${show && ["quiz", "tap"].includes(kind) ? "lesson" : ""} ${show && kind === "tap" ? "at-top" : ""}`;
  return (
    <div className={cls} key={beat.html}>
      {beat.shock && <div className="shock-tag">⚡ SHOCK</div>}
      <div className="sub-text" dangerouslySetInnerHTML={{ __html: beat.html }} />
    </div>
  );
}

function useCountdown(vm: any) {
  const [now, setNow] = useState(Date.now());
  const deadline = useMemo(() => Date.now() + (vm.data?.remainingMs || 0), [vm.data?.remainingMs, vm.key]);
  useEffect(() => { const iv = setInterval(() => setNow(Date.now()), 200); return () => clearInterval(iv); }, []);
  return Math.max(0, deadline - now);
}

/** Clock ticks for the last five seconds of any open vote. */
function Ticks({ vm }: { vm: any }) {
  const left = useCountdown(vm);
  const s = Math.ceil(left / 1000);
  const last = useRef(99);
  useEffect(() => { if (vm.data?.open && s <= 5 && s >= 1 && s < last.current) audio.sfx("tick"); last.current = s; }, [s]);
  return null;
}

function Ring({ left, dur, color, size = 190 }: { left: number; dur: number; color: string; size?: number }) {
  const R = 74, C = 2 * Math.PI * R, frac = dur ? left / (dur * 1000) : 0, s = Math.ceil(left / 1000);
  return (
    <svg className={`ring ${s <= 5 && left > 0 ? "urgent" : ""}`} width={size} height={size} viewBox="0 0 190 190">
      <circle cx="95" cy="95" r={R} stroke="rgba(255,255,255,.12)" strokeWidth="12" fill="none" />
      <circle cx="95" cy="95" r={R} stroke={s <= 5 ? "#ff3b3f" : color} strokeWidth="12" fill="none" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - frac)} transform="rotate(-90 95 95)" />
      <text x="95" y="112" textAnchor="middle" className="ring-n">{s}</text>
    </svg>
  );
}

function Lobby({ vm, roster, mode, pics }: { vm: any; roster: Record<string, RosterEntry>; mode: string; pics: [number, number] }) {
  const url = `${PUBLIC_URL}/play?g=${vm.code}`;
  const [qr, setQr] = useState("");
  useEffect(() => { QRCode.toDataURL(url, { margin: 1, width: 640, errorCorrectionLevel: "M" }).then(setQr); }, [url]);
  const ids: string[] = vm.data?.players || [];
  const teams: Record<string, "red" | "blue"> = vm.data?.teams || {};
  const size = ids.length > 30 ? 74 : ids.length > 18 ? 92 : 118;
  return (
    <div className="lobby">
      <div className="lobby-left">
        <div className="kicker">A live criminal-law thriller</div>
        <h1 className="title">Nobody Saw<br />Anything</h1>
        <div className="qr-box">{qr && <img src={qr} alt="QR" />}</div>
        <div className="join-url">Scan to join · or go to <b>{new URL(PUBLIC_URL).host}/play</b> · code <b className="code">{vm.code}</b></div>
        {pics[1] > 0 && <div className={`pics-ready ${pics[0] >= pics[1] ? "done" : ""}`}>{pics[0] >= pics[1] ? `🖼 All ${pics[1]} pictures ready` : `🖼 Loading pictures… ${pics[0]} / ${pics[1]}`}</div>}
        {mode === "local" && <div className="local-note">Local mode: phones can join only after the Supabase keys are set.</div>}
        {mode !== "local" && IS_LOCALHOST && <div className="local-note">⚠️ Phones can&apos;t open “localhost”. Present from the deployed (Vercel) link, or set VITE_PUBLIC_URL to this computer&apos;s network address.</div>}
      </div>
      <div className="lobby-right">
        <div className="count"><b>{ids.length}</b> {ids.length === 1 ? "player" : "players"} joined {ids.length > 0 && <span className="teams-count"><span style={{ color: TEAM_COLOR.red }}>🔴 {vm.data?.red || 0}</span> <span style={{ color: TEAM_COLOR.blue }}>🔵 {vm.data?.blue || 0}</span></span>}</div>
        <div className="lobby-grid">
          {ids.map((id) => <div className={`lobby-p ${ids.length > 18 ? "sm" : ""}`} key={id}><Avatar p={roster[id]} size={size} ring={teams[id] ? TEAM_COLOR[teams[id]] : undefined} /><span>{roster[id]?.name || "…"}</span></div>)}
        </div>
      </div>
    </div>
  );
}

const THEME: Record<string, string> = { party: "#ff5fa2", chapter: "#f2b544", rapid: "#ff3b3f", jury: "#3ec6d8", leak: "#b794ff", quiz: "#5fcf80", duel: "#ff8a3d", team: "#b794ff", guess: "#7aa2ff", tap: "#5fcf80" };
const KICKER: Record<string, (d: any) => string> = {
  party: () => "🎉 Party vote · no points", jury: (d) => `⚖️ You are the jury · vote ${d.juryNum || ""}`, rapid: (d) => (d.n === 8 ? "⚡ THE LAST CHOICE" : "⚡ FINAL VOTE"),
  quiz: () => "⚡ Fastest finger · one right answer", duel: () => "⚔️ Duel · everyone plays", team: () => "🔴🔵 Team battle", guess: () => "🕵️ Secret prediction",
  chapter: (d) => `Chapter ${d.n} · Vote on your phone`,
};

function VotePanel({ vm, roster }: { vm: any; roster: Record<string, RosterEntry> }) {
  const d = vm.data || {};
  const left = useCountdown(vm);
  const color = THEME[d.theme] || "#f2b544";
  const quiz = ["quiz", "duel", "team"].includes(d.theme);
  return (
    <>
      {d.hot && (
        <div className="hotseat-banner">
          <Avatar p={roster[d.hot.id]} size={170} ring="#ff3b3f" />
          <div><div className="hs-tag">🔥 HOT SEAT</div><div className="hs-name">{d.hot.name}</div><div className="hs-sub">Nour is asking you. Your answer decides for everyone.</div></div>
        </div>
      )}
      {d.theme === "duel" && d.duel?.length === 2 && (
        <div className="duel-banner">
          {d.duel.map((p: any, i: number) => (
            <div className={`duelist ${p.done ? "done" : ""}`} key={p.id}>
              {i === 1 && <div className="vs">VS</div>}
              <Avatar p={roster[p.id] || p} size={150} ring="#ff8a3d" />
              <div className="dn">{p.name}</div><div className="dd">{p.done ? "🔒 locked in" : "thinking…"}</div>
            </div>
          ))}
        </div>
      )}
      <div className={`vote-panel ${d.duel?.length === 2 || d.hot ? "low" : ""}`} style={{ ["--accent" as any]: color }}>
        <div className="vp-head">
          <div>
            <div className="vp-kicker">{(KICKER[d.theme] || KICKER.chapter)(d)}</div>
            <div className="vp-q" dangerouslySetInnerHTML={{ __html: d.q }} />
          </div>
          <Ring left={left} dur={d.dur} color={color} />
        </div>
        <div className="vp-opts">
          {(d.opts || []).map((o: string, i: number) => {
            const c = d.counts?.[i] || 0, pct = d.of ? (c / d.of) * 100 : 0;
            return (
              <div className="vp-opt" key={i}>
                {!quiz && <div className="vp-fill" style={{ width: pct + "%" }} />}
                <span className="vp-letter">{"ABCD"[i]}</span><span className="vp-text" dangerouslySetInnerHTML={{ __html: o }} />{!quiz && <span className="vp-count">{c}</span>}
              </div>
            );
          })}
        </div>
        <div className="vp-foot">{d.voted || 0} / {d.of || 0} {quiz ? "answered · answers stay hidden until the end" : "voted"}</div>
      </div>
    </>
  );
}

function TapPanel({ vm }: { vm: any }) {
  const d = vm.data || {};
  const left = useCountdown(vm);
  return (
    <>
      <div className="tap-head" style={{ ["--accent" as any]: THEME.tap }}>
        <div>
          <div className="vp-kicker">{d.practice ? "🔍 Practice round · tap on your phone" : "🔍 Tap the clue · on your phone"}</div>
          <div className="tap-q" dangerouslySetInnerHTML={{ __html: d.q }} />
        </div>
        <Ring left={left} dur={d.dur} color={THEME.tap} size={150} />
      </div>
      <Dots dots={d.dots || []} />
      <div className="tap-foot">{d.voted || 0} / {d.of || 0} tapped</div>
    </>
  );
}

function Dots({ dots, spot }: { dots: number[][]; spot?: any }) {
  return (
    <div className="dots">
      {dots.map(([x, y], i) => {
        const hit = spot ? x >= spot.x0 && x <= spot.x1 && y >= spot.y0 && y <= spot.y1 : null;
        return <i key={i} className={hit === null ? "" : hit ? "hit" : "miss"} style={{ left: x * 100 + "%", top: y * 100 + "%", animationDelay: (spot ? i * 0.02 : 0) + "s" }} />;
      })}
    </div>
  );
}

function TapResult({ vm, beatIdx }: { vm: any; beatIdx: number }) {
  const d = vm.data || {};
  const s = d.spot;
  if (!s) return null;
  return (
    <>
      <div className="spot" style={{ left: s.x0 * 100 + "%", top: s.y0 * 100 + "%", width: (s.x1 - s.x0) * 100 + "%", height: (s.y1 - s.y0) * 100 + "%" }} />
      {beatIdx === 0 && <Dots dots={d.dots || []} spot={s} />}
      {beatIdx === 0 && <div className="tap-score"><b>{d.pct ?? 0}%</b> found it</div>}
    </>
  );
}

function QuizResult({ vm, roster }: { vm: any; roster: Record<string, RosterEntry> }) {
  const d = vm.data || {};
  const total = (d.counts || []).reduce((a: number, b: number) => a + b, 0) || 1;
  return (
    <div className="quiz-res">
      {d.duel?.length === 2 && (
        <div className="duel-res">
          {d.duel.map((p: any) => (
            <div className={`duelist ${p.id === d.winner ? "win" : "lose"}`} key={p.id}>
              {p.id === d.winner && <div className="crown">👑</div>}
              <Avatar p={roster[p.id] || p} size={150} ring={p.id === d.winner ? "#f2b544" : "#555"} />
              <div className="dn">{p.name}</div><div className="dd">{p.t === null ? "no answer" : `${p.ok ? "✅" : "❌"} ${p.t}s`}</div>
            </div>
          ))}
        </div>
      )}
      {d.teams && (
        <div className="team-res">
          <div className={`tb red ${d.winTeam === "red" ? "win" : ""}`}><span>🔴 RED</span><b>{d.teams.red}%</b><i style={{ height: d.teams.red + "%" }} /></div>
          <div className={`tb blue ${d.winTeam === "blue" ? "win" : ""}`}><span>🔵 BLUE</span><b>{d.teams.blue}%</b><i style={{ height: d.teams.blue + "%" }} /></div>
        </div>
      )}
      <div className="qr-opts">
        {(d.opts || []).map((o: string, i: number) => (
          <div className={`qr-opt ${i === d.correct ? "right" : "wrong"}`} key={i}>
            <div className="qr-fill" style={{ width: ((d.counts?.[i] || 0) / total) * 100 + "%" }} />
            <span className="qr-l">{i === d.correct ? "✅" : "ABCD"[i]}</span><span className="qr-t" dangerouslySetInnerHTML={{ __html: o }} /><span className="qr-c">{d.counts?.[i] || 0}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function LeakPanel({ vm }: { vm: any }) {
  const d = vm.data || {};
  const left = useCountdown(vm);
  return (
    <div className="leak-panel">
      <div className="leak-emoji">🤫</div>
      <h2>Three of you just received a secret.</h2>
      <p>Check your phone. Or don't.</p>
      <div className="leak-row">{[0, 1, 2].map((i) => <div key={i} className={`mystery ${i < d.voted ? "done" : ""}`}>?</div>)}</div>
      <div className="big-count" style={{ color: THEME.leak }}>{Math.ceil(left / 1000)}s</div>
    </div>
  );
}

function ResultPanel({ vm }: { vm: any }) {
  const d = vm.data || {};
  if (!d.opts?.length) return null;
  const kicker = d.hot ? <>🔥 {d.hot.name} decided for everyone</> : vm.kind === "jury" ? "⚖️ The jury voted" : d.theme === "party" ? "🎉 The class decided" : d.theme === "guess" ? "🕵️ Your predictions" : d.n === 8 ? "The last choice" : `Chapter ${d.n} · The class decided`;
  return (
    <div className="result-panel">
      <div className="rp-kicker">{kicker}</div>
      {d.opts.map((o: string, i: number) => {
        const c = d.counts?.[i] || 0, pct = d.of ? (c / d.of) * 100 : 0;
        return (
          <div className={`rp-opt ${i === d.maj ? "win" : ""}`} key={i}>
            <div className="rp-fill" style={{ width: pct + "%" }} /><span className="rp-l">{"ABCD"[i]}</span><span className="rp-t" dangerouslySetInnerHTML={{ __html: o }} /><span className="rp-c">{c}</span>
          </div>
        );
      })}
    </div>
  );
}

function Board({ vm, roster }: { vm: any; roster: Record<string, RosterEntry> }) {
  const top = vm.data?.top || [];
  const icon = vm.data?.icon || "🔍";
  return (
    <div className="board">
      <div className="board-title">{vm.data?.title || "🏆 TOP DETECTIVES"} {vm.data?.n ? <span>#{vm.data.n}</span> : null}</div>
      {top.map((p: any, i: number) => (
        <div className="b-row" key={p.id} style={{ animationDelay: `${0.4 + (top.length - 1 - i) * 0.35}s` }}>
          <span className="b-rank">{i === 0 ? "👑" : `#${i + 1}`}</span><Avatar p={roster[p.id] || p} size={96} ring={p.team ? TEAM_COLOR[p.team as "red"] : undefined} /><span className="b-name">{p.name}</span><span className="b-pts">{icon} {p.pts.toLocaleString("en-US")}</span>
        </div>
      ))}
    </div>
  );
}

function Flip({ vm, roster }: { vm: any; roster: Record<string, RosterEntry> }) {
  const [flipped, setFlipped] = useState(false);
  const [turning, setTurning] = useState(false);
  useEffect(() => { setFlipped(false); const a = setTimeout(() => setTurning(true), 2600); const b = setTimeout(() => { setFlipped(true); setTurning(false); }, 3100); return () => { clearTimeout(a); clearTimeout(b); }; }, [vm.key]);
  const top = vm.data?.top || [];
  const before = vm.data?.before || top;
  return (
    <div className={`board flip ${turning ? "turning" : ""}`}>
      {!flipped ? (
        <>
          <div className="board-title">🏆 TOP DETECTIVES</div>
          {before.slice(0, 5).map((p: any, i: number) => (
            <div className="b-row" key={p.id} style={{ animationDelay: `${i * 0.12}s` }}><span className="b-rank">#{i + 1}</span><Avatar p={roster[p.id] || p} size={86} /><span className="b-name">{p.name}</span><span className="b-pts">🔍 {p.pts.toLocaleString("en-US")}</span></div>
          ))}
        </>
      ) : (
        <>
          <div className="board-title red">⛓ TOP ACCOMPLICES</div>
          <div className="mugs">
            {top.slice(0, 3).map((p: any, i: number) => (
              <div className="mug" key={p.id} style={{ animationDelay: `${0.2 + i * 0.35}s` }}>
                <div className="mug-wall"><Avatar p={roster[p.id] || p} size={190} /></div>
                <div className="plaque">ACCOMPLICE #{i + 1}<br />{p.name.toUpperCase()} · {p.pts.toLocaleString("en-US")}</div>
              </div>
            ))}
          </div>
          {top.slice(3, 8).map((p: any, i: number) => (
            <div className="b-row small" key={p.id} style={{ animationDelay: `${1.4 + i * 0.12}s` }}><span className="b-rank">#{i + 4}</span><Avatar p={roster[p.id] || p} size={60} /><span className="b-name">{p.name}</span><span className="b-pts">⛓ {p.pts.toLocaleString("en-US")}</span></div>
          ))}
        </>
      )}
    </div>
  );
}

function Awards({ vm, roster }: { vm: any; roster: Record<string, RosterEntry> }) {
  const aw = vm.data?.awards || [];
  return (
    <div className="awards">
      <div className="board-title">🏅 THE AWARDS</div>
      <div className="aw-grid">
        {aw.map((a: any, i: number) => (
          <div className="aw" key={a.title} style={{ animationDelay: `${1.5 + i * 0.45}s` }}>
            <div className="aw-icon">{a.icon}</div><div className="aw-title">{a.title}</div>
            <Avatar p={a.id ? roster[a.id] || { id: a.id, name: a.name, color: "#555" } : null} size={96} />
            <div className="aw-name">{a.name}</div><div className="aw-val">{a.value}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Sherlock({ vm, roster }: { vm: any; roster: Record<string, RosterEntry> }) {
  const d = vm.data || {};
  const people = d.people || [];
  return (
    <div className="sherlock">
      <div className="sh-n"><b>{d.n || 0}</b><span> / {d.total || 0}</span></div>
      <div className="sh-label">suspected Meriem from the start</div>
      <div className="sh-people">{people.map((p: any, i: number) => <div key={p.id} style={{ animationDelay: `${1.2 + i * 0.25}s` }}><Avatar p={roster[p.id] || p} size={120} ring="#f2b544" /><span>🕵️ {p.name}</span></div>)}</div>
    </div>
  );
}

function LeakRes({ vm, roster }: { vm: any; roster: Record<string, RosterEntry> }) {
  const L = vm.data?.leakers || [];
  if (!L.length) return null;
  return (
    <div className="leakres">
      <div className="lr-tag">🔔 LEAK!</div>
      <div className="lr-people">{L.map((p: any) => <div key={p.id}><Avatar p={roster[p.id] || p} size={150} ring="#b794ff" /><span>{p.name}</span></div>)}</div>
    </div>
  );
}

function Montage({ beats, idx }: { beats: any[]; idx: number }) {
  return (
    <div className="montage">
      <div className="m-kicker">Let's look at what you did today</div>
      {beats.slice(0, idx + 1).map((b, i) => <p key={i} className={i === idx ? "now" : ""} dangerouslySetInnerHTML={{ __html: b.html }} />)}
    </div>
  );
}
