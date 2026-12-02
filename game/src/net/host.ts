// The host: runs on the projector page (with the presenter key). It owns the engine, authenticates
// every message from phones and the remote, and broadcasts state (encrypted per phone).
import { Engine } from "../engine/engine";
import type { Msg, Transport } from "./transport";
import { CRYPTO, genKeyPair, open, samePub, seal, secretKey, sharedKey, type KeyPair } from "./crypto";

export type RosterEntry = { id: string; name: string; color: string; photo?: string | null; hidden?: boolean };

export const sanitizeName = (s: unknown) => String(s ?? "").replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 18) || "Player";
export const sanitizeColor = (s: unknown) => (typeof s === "string" && /^#[0-9a-fA-F]{3,8}$/.test(s) ? s : "#f2b544");
export const sanitizePhoto = (s: unknown) => (typeof s === "string" && s.length < 60000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s) ? s : null);
export const sanitizeId = (s: unknown) => (typeof s === "string" && /^[a-z0-9-]{4,40}$/i.test(s) ? s : "");

type Callbacks = { onScreen: (s: any) => void; onRoster: (r: Record<string, RosterEntry>) => void; sfx: (name: string) => void };

export class Host {
  engine!: Engine;
  roster: Record<string, RosterEntry> = {};
  pubs: Record<string, JsonWebKey> = {};
  banned: string[] = [];
  hostKP: KeyPair | null = null;
  /** Only accept unauthenticated (plain) messages when not served over https (local testing). */
  strict = location.protocol === "https:";
  private keys = new Map<string, CryptoKey>();
  private remoteKey: CryptoKey | null = null;
  private lastCmdTs = 0;
  private lastNext = 0;
  /** Set by the projector while a line's voice is playing (shown on the remote). */
  speaking = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private lastSent = 0;
  private lastScreenKey = "";
  private lastScreenAt = 0;
  private sending = false;
  private pending = false;

  constructor(public code: string, public key: string, public t: Transport, public cb: Callbacks) {}

  private get storeKey() { return "nsa-host-" + this.code; }

  async init() {
    try {
      const raw = JSON.parse(localStorage.getItem(this.storeKey) || "null");
      if (raw && raw.key === this.key) {
        this.engine = Engine.fromJSON(raw.engine);
        this.pubs = raw.pubs || {}; this.banned = raw.banned || []; this.hostKP = raw.hostKP || null; this.roster = raw.roster || {};
      }
    } catch { /* fresh game */ }
    if (!this.engine) this.engine = new Engine(this.code);
    if (CRYPTO) {
      if (!this.hostKP) this.hostKP = await genKeyPair();
      this.remoteKey = await secretKey(this.key);
    }
    this.cb.onRoster({ ...this.roster });
    this.send(true);
  }

  save() {
    try {
      localStorage.setItem(this.storeKey, JSON.stringify({ key: this.key, engine: this.engine.toJSON(), pubs: this.pubs, banned: this.banned, hostKP: this.hostKP, roster: this.roster }));
    } catch { /* storage full: game continues in memory */ }
  }

  private async keyFor(id: string) {
    if (!CRYPTO || !this.hostKP) return null;
    const cached = this.keys.get(id); if (cached) return cached;
    const pub = this.pubs[id]; if (!pub) return null;
    try { const k = await sharedKey(this.hostKP.priv, pub); this.keys.set(id, k); return k; } catch { return null; }
  }

  // ---------------- outgoing ----------------
  /** Broadcast state (throttled to ~3/s to stay well inside Supabase Realtime limits). */
  send(now = false) {
    if (now) { if (this.timer) clearTimeout(this.timer); this.timer = null; void this.doSend(); }
    else if (!this.timer) this.timer = setTimeout(() => { this.timer = null; void this.doSend(); }, Math.max(0, 320 - (Date.now() - this.lastSent)));
  }

  private async doSend() {
    if (this.sending) { this.pending = true; return; }
    this.sending = true; this.lastSent = Date.now();
    try {
      const e = this.engine;
      const s = e.screenVM();
      this.cb.onScreen(s);
      const phones: Record<string, any> = {};
      for (const p of e.humans()) {
        const vm = e.phoneVM(p.id);
        const k = await this.keyFor(p.id);
        if (k) phones[p.id] = { box: await seal(k, vm) };
        else if (!this.strict) phones[p.id] = vm;
      }
      const r = { ...e.remoteVM(), speaking: this.speaking, players: e.humans().map((p) => ({ id: p.id, name: p.name, hidden: !!this.roster[p.id]?.hidden, active: e.active(p) })) };
      // Mirrors (optional second screens) only need the projector view when the step changes.
      const withScreen = s.key !== this.lastScreenKey || Date.now() - this.lastScreenAt > 3800;
      if (withScreen) { this.lastScreenKey = s.key; this.lastScreenAt = Date.now(); }
      this.t.send({
        t: "state", v: 2, hk: this.hostKP?.pub || null, s: withScreen ? s : undefined, p: phones,
        r: this.remoteKey ? { box: await seal(this.remoteKey, r) } : r, banned: this.banned, mode: this.t.mode,
      });
      this.save();
    } finally {
      this.sending = false;
      if (this.pending) { this.pending = false; this.send(); }
    }
  }

  // ---------------- incoming ----------------
  async handle(msg: Msg) {
    const e = this.engine;
    if (!msg || typeof msg !== "object") return;
    switch (msg.t) {
      case "join": {
        const id = sanitizeId(msg.p?.id);
        if (!id || this.banned.includes(id)) return;
        if (msg.pub && CRYPTO && this.hostKP) {
          // The phone proves it owns the private key for `pub` (only it can seal a box we can open).
          if (this.pubs[id] && !samePub(this.pubs[id], msg.pub)) return; // someone else's id
          try {
            const k = await sharedKey(this.hostKP.priv, msg.pub);
            const proof = await open<{ id: string; ts: number }>(k, msg.proof);
            if (proof.id !== id || Math.abs(Date.now() - proof.ts) > 10 * 60_000) return;
            if (!this.pubs[id]) this.pubs[id] = { kty: msg.pub.kty, crv: msg.pub.crv, x: msg.pub.x, y: msg.pub.y };
            this.keys.set(id, k);
          } catch { return; }
        } else if (this.strict || this.pubs[id]) return; // plain joins only for local testing
        const prev = this.roster[id];
        const entry: RosterEntry = { id, name: sanitizeName(msg.p.name), color: sanitizeColor(msg.p.color), photo: prev?.hidden ? null : sanitizePhoto(msg.p.photo), hidden: prev?.hidden };
        const isNew = e.join(entry);
        e.touch(id);
        this.roster[id] = entry;
        this.cb.onRoster({ ...this.roster });
        if (isNew) { this.cb.sfx("join"); this.t.send({ t: "player", p: entry }); } // once, sanitized (for mirror screens)
        this.send();
        return;
      }
      case "vote": {
        const id = sanitizeId(msg.id);
        if (!id || !e.players[id] || this.banned.includes(id)) return;
        let vkey = msg.key, opt = msg.opt, x = msg.x, y = msg.y;
        if (msg.box) {
          const k = await this.keyFor(id); if (!k) return;
          try { const d = await open<{ key: string; opt: number; x?: number; y?: number }>(k, msg.box); vkey = d.key; opt = d.opt; x = d.x; y = d.y; } catch { return; }
        } else if (this.strict || this.pubs[id]) return; // players with keys must encrypt their votes
        e.touch(id);
        const num = (n: any) => (typeof n === "number" && Number.isFinite(n) ? n : undefined);
        if (e.vote?.open && e.vote.key === vkey && e.castVote(id, Number(opt), num(x), num(y))) { this.cb.sfx(e.vote.kind === "tap" ? "pop" : "blip"); this.send(); }
        return;
      }
      case "ping": {
        const id = sanitizeId(msg.id);
        if (id && e.players[id]) e.touch(id);
        return;
      }
      case "hello": {
        if (msg.role === "screen") for (const p of Object.values(this.roster)) this.t.send({ t: "player", p });
        this.send();
        return;
      }
      case "cmd": {
        let cmd: string | undefined, arg: any;
        if (msg.box && this.remoteKey) {
          try {
            const d = await open<{ cmd: string; arg?: any; ts: number }>(this.remoteKey, msg.box);
            if (!(d.ts > this.lastCmdTs) || Math.abs(Date.now() - d.ts) > 10 * 60_000) return; // no replays
            this.lastCmdTs = d.ts; cmd = d.cmd; arg = d.arg;
          } catch { return; }
        } else if (!this.strict && msg.key === this.key) { cmd = msg.cmd; arg = msg.arg; }
        if (cmd) this.run(cmd, arg);
        return;
      }
    }
  }

  // ---------------- presenter commands ----------------
  run(cmd: string, arg?: any) {
    const e = this.engine;
    if (cmd === "next" || cmd === "back") {
      if (Date.now() - this.lastNext < 350) return; // a double tap moves one slide, not two
      this.lastNext = Date.now();
      if (cmd === "next") e.next(); else e.back();
    } else if (cmd === "replay") e.replay++;
    else if (cmd === "bots") {
      e.addBots(24);
      for (const p of e.all()) if (p.bot && !this.roster[p.id]) this.roster[p.id] = { id: p.id, name: p.name, color: p.color };
      this.cb.onRoster({ ...this.roster });
    } else if (cmd === "nobots") {
      e.removeBots();
      for (const id of Object.keys(this.roster)) if (id.startsWith("bot-")) delete this.roster[id];
      this.cb.onRoster({ ...this.roster });
    } else if (cmd === "short") e.setShort(!!arg);
    else if (cmd === "restart") e.resetStory();
    else if (cmd === "kick" && typeof arg === "string" && e.players[arg]) {
      e.kick(arg);
      if (!this.banned.includes(arg)) this.banned.push(arg);
      delete this.roster[arg]; delete this.pubs[arg]; this.keys.delete(arg);
      this.cb.onRoster({ ...this.roster });
    } else if (cmd === "hidephoto" && typeof arg === "string" && this.roster[arg]) {
      const r = this.roster[arg]; r.hidden = true; r.photo = null;
      this.cb.onRoster({ ...this.roster });
      this.t.send({ t: "player", p: r });
    }
    this.send(true);
  }
}
