// The game engine (v3). Runs on the projector page (the "host"): the single source of truth.
// It turns the SCRIPT into steps, runs every interaction (story choice, poll, quiz, duel, team battle, tap-the-clue,
// secret leak, jury), keeps two scores per player — 🧠 detective skill and ⛓ hidden complicity — and builds the
// view models for the projector (screenVM), each phone (phoneVM) and the presenter remote (remoteVM).
import { SCRIPT, LAST, choiceDef, CHOICE_IMG } from "../story/script.js";
import { JURY, LEAK, OUTFITS, BOT_NAMES, COLORS, AWARD_BY_TYPE } from "../story/story.js";
import * as B from "../story/beats.js";

/** Every vote lasts this long (students need time to read the options on their phones). */
export const VOTE_SECONDS = 30;
export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export type Cats = { EVIDENCE: number; LIES: number; FRAMING: number; PRESSURE: number };
export type Choice = { c?: number; i: number | null; leak?: boolean };
export type Team = "red" | "blue";
export type Player = {
  id: string; name: string; color: string; team: Team;
  /** visible score (detective + bold choices) */ pts: number;
  /** skill: quizzes, taps, duel, team, Sherlock */ det: number;
  /** hidden: every point earned helping Meriem */ comp: number;
  cats: Cats; speed: number; choices: Choice[];
  guess1?: number; guess2?: number; sherlock?: boolean;
  bot?: boolean; bold?: number; skill?: number; joinedAt: number; seen?: number; last?: any;
};
export type Step = { k: "lobby" | "scene" | "ask" | "show" | "special"; id?: string };
type Ballot = { opt: number; t: number; x?: number; y?: number };
type Vote = {
  key: string; kind: string; opts: string[]; dur: number; openedAt: number; open: boolean;
  /** When a human last answered or changed their answer (the vote waits 5 s after that once everyone is in). */
  lastChange?: number;
  votes: Record<string, Ballot>; voters: string[] | null; botPlan: Record<string, Ballot>;
};

const blankCats = (): Cats => ({ EVIDENCE: 0, LIES: 0, FRAMING: 0, PRESSURE: 0 });
const ITEM: Record<string, any> = Object.fromEntries((SCRIPT as any[]).map((s) => [s.id, s]));
const INTERACTIVE = new Set(["choice", "poll", "quiz", "tap", "leak", "jury"]);
const weighted = (ws: number[]) => { const tot = ws.reduce((a, b) => a + b, 0); let r = Math.random() * tot; for (let i = 0; i < ws.length; i++) { r -= ws[i]; if (r <= 0) return i; } return ws.length - 1; };
const shortText = (t: string) => { const s = t.replace(/<[^>]+>/g, "").replace(/[“”]/g, ""); return s.length > 38 ? s.slice(0, 36).trim() + "…" : s; };
const inSpot = (x: number, y: number, s: any) => x >= s.x0 && x <= s.x1 && y >= s.y0 && y <= s.y1;
const speedBonus = (t: number, dur: number) => Math.round((100 * Math.max(0, dur - t)) / dur);
// Lines (and their pictures) can depend on what the class chose: functions of the story state v.
const resolveBeats = (beats: any[], v: any) => (beats || []).map((b) => ({ ...b, html: typeof b.html === "function" ? b.html(v) : b.html, ...(typeof b.img === "function" ? { img: b.img(v) } : {}) }));
const TEAM_NAME: Record<Team, string> = { red: "🔴 Team Red", blue: "🔵 Team Blue" };
const round3 = (n: number) => Math.round(n * 1000) / 1000;

export class Engine {
  code: string;
  short = false;
  step = 0;
  /** Which line ("slide") of the current step is on screen. The presenter moves it with Next / Back. */
  slide = 0;
  steps: Step[] = [];
  replay = 0;
  players: Record<string, Player> = {};
  v: any = {};
  majority: Record<number, number> = {};
  timeline: any[] = [];
  results: Record<string, any> = {};
  leak: { leakers: string[]; keepers: string[] } | null = null;
  leakIds: string[] = [];
  hotId: string | null = null;
  duelIds: string[] = [];
  vote: Vote | null = null;

  constructor(code: string) { this.code = code; this.resetStory(); }

  // ---------------- setup ----------------
  resetStory() {
    this.v = { rooftop: false, sami: 0, nour: 0, planted: false, accused: null, honest: 0, outfit: OUTFITS[0] };
    this.step = 0; this.slide = 0; this.majority = {}; this.timeline = []; this.results = {};
    this.leak = null; this.leakIds = []; this.hotId = null; this.duelIds = []; this.vote = null; this.replay = 0;
    for (const p of this.all()) {
      Object.assign(p, { pts: 0, det: 0, comp: 0, cats: blankCats(), speed: 0, choices: [], last: null, guess1: undefined, guess2: undefined, sherlock: false });
      if (p.bot) p.bold = 0.3 + Math.random() * 0.7;
    }
    this.buildSteps();
  }
  buildSteps() {
    const s: Step[] = [{ k: "lobby" }];
    for (const it of SCRIPT as any[]) {
      if (this.short && it.short === "skip") continue;
      if (it.k === "scene") s.push({ k: "scene", id: it.id });
      else if (INTERACTIVE.has(it.k)) s.push({ k: "ask", id: it.id }, { k: "show", id: it.id });
      else s.push({ k: "special", id: it.id });
    }
    this.steps = s;
  }
  setShort(short: boolean) { if (this.step > 0) return; this.short = short; this.buildSteps(); }

  // ---------------- persistence ----------------
  toJSON() {
    const { code, short, step, slide, replay, players, v, majority, timeline, results, leak, leakIds, hotId, duelIds, vote } = this;
    return { version: 3, code, short, step, slide, replay, players, v, majority, timeline, results, leak, leakIds, hotId, duelIds, vote };
  }
  static fromJSON(o: any): Engine {
    const e = new Engine(o.code);
    if (o.version !== 3) { // saved by an older version: keep the class, restart the story
      for (const p of Object.values<any>(o.players || {})) e.join({ id: p.id, name: p.name, color: p.color }, !!p.bot);
      return e;
    }
    Object.assign(e, o);
    e.buildSteps();
    if (e.step >= e.steps.length) { e.step = 0; e.slide = 0; }
    e.slide = Number.isInteger(e.slide) && e.slide >= 0 ? e.slide : 0;
    if (e.vote && e.vote.open) e.vote.openedAt = Date.now() - 1000; // restart the timer gently after a reload
    return e;
  }

  // ---------------- roster ----------------
  humans() { return this.all().filter((p) => !p.bot); }
  all() { return Object.values(this.players); }
  touch(id: string) { const p = this.players[id]; if (p) p.seen = Date.now(); }
  active(p: Player) { return !!p.bot || Date.now() - (p.seen || 0) < 70_000; }
  join(p: { id: string; name: string; color: string }, bot = false) {
    const name = String(p.name || "Player").trim().slice(0, 18) || "Player";
    const ex = this.players[p.id];
    if (ex) { ex.name = name; ex.color = p.color || ex.color; return false; }
    const red = this.all().filter((x) => x.team === "red").length, blue = this.all().length - red;
    this.players[p.id] = {
      id: p.id, name, color: p.color || COLORS[0], team: red > blue ? "blue" : "red",
      pts: 0, det: 0, comp: 0, cats: blankCats(), speed: 0, choices: [], joinedAt: Date.now(), last: null, seen: Date.now(),
      ...(bot ? { bot: true, bold: 0.3 + Math.random() * 0.7, skill: 0.4 + Math.random() * 0.45 } : {}),
    };
    return true;
  }
  addBots(n = 24) {
    const have = this.all().filter((p) => p.bot).length;
    for (let i = have; i < have + n && i < BOT_NAMES.length; i++) this.join({ id: "bot-" + i, name: BOT_NAMES[i], color: COLORS[(i + 3) % COLORS.length] }, true);
  }
  removeBots() { for (const p of this.all()) if (p.bot) delete this.players[p.id]; }
  kick(id: string) { delete this.players[id]; }
  /** Random players, connected humans first (bots only fill the gaps in rehearsals). */
  pick(n: number) {
    const shuffle = <T,>(a: T[]) => a.map((x) => [Math.random(), x] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    const live = shuffle(this.humans().filter((p) => this.active(p)));
    const rest = shuffle(this.all().filter((p) => !live.includes(p)));
    return [...live, ...rest].slice(0, n).map((p) => p.id);
  }

  // ---------------- navigation ----------------
  cur(): Step { return this.steps[this.step] || this.steps[0]; }
  item(st: Step = this.cur()): any { return st.id ? ITEM[st.id] : null; }
  /** Lines on screen for the current step. A question is one slide: it reads itself while the vote is open. */
  slidesHere(): number {
    const st = this.cur();
    if (st.k === "ask" || st.k === "lobby") return 1;
    return Math.max(1, (this.buildScreen().beats || []).length);
  }
  /** Next line, or the next step after the last line. While a vote is open, Next closes it (not in the first 3 s: a double tap must not kill a vote). */
  next() {
    if (this.vote && this.vote.open) { if (Date.now() - this.vote.openedAt >= 3000) this.resolve(); return; }
    if (this.slide < this.slidesHere() - 1) { this.slide++; return; }
    if (this.step >= this.steps.length - 1) return;
    this.step++; this.slide = 0;
    this.enter();
  }
  /** Can Back move from here? A finished vote can't be undone, so Back stops at a result. */
  canBack(): boolean {
    if (this.vote && this.vote.open) return true;
    if (this.slide > 0) return true;
    const st = this.cur();
    if (this.step === 0 || st.k === "show") return false;
    return this.steps[this.step - 1]?.k !== "ask";
  }
  /** Previous line. Backing out of an open vote cancels it (answers so far are dropped; it reopens on Next). */
  back(): boolean {
    if (!this.canBack()) return false;
    if (this.vote && this.vote.open) {
      this.vote = null; this.hotId = null; this.duelIds = []; this.leakIds = [];
    } else if (this.slide > 0) { this.slide--; return true; }
    this.step--;
    this.slide = Math.max(0, this.slidesHere() - 1);
    return true;
  }
  enter() {
    const st = this.cur(), it = this.item(st);
    if (st.k === "ask") this.openFor(it);
    if (st.k === "special" && it.k === "sherlock") this.awardSherlock();
  }

  // ---------------- interactions ----------------
  optsFor(it: any): string[] {
    if (it.k === "choice") return choiceDef(it.n).opts.map((o: any) => o.t);
    if (it.k === "leak") return ["🔔 LEAK IT to the big screen", "🤐 KEEP IT SECRET (+300)"];
    if (it.k === "jury") return JURY[it.j].opts;
    if (it.k === "tap") return [];
    return it.opts || [];
  }
  private openFor(it: any) {
    let voters: string[] | null = null;
    this.duelIds = [];
    if (it.k === "choice" && choiceDef(it.n).mode === "hotseat") this.hotId = this.pick(1)[0] || null;
    if (it.k === "leak") { this.leakIds = this.pick(3); voters = this.leakIds; }
    if (it.k === "quiz" && it.duel) this.duelIds = this.pick(2);
    const opts = this.optsFor(it);
    const vote: Vote = { key: it.id, kind: it.k, opts, dur: VOTE_SECONDS, openedAt: Date.now(), open: true, votes: {}, voters, botPlan: {} };
    const eligible = voters ? voters.map((id) => this.players[id]).filter(Boolean) : this.all();
    for (const p of eligible) {
      if (!p.bot) continue;
      const skill = p.skill ?? 0.6;
      let opt = 0, x: number | undefined, y: number | undefined;
      let t = 2 + Math.random() * (VOTE_SECONDS - 8);
      if (it.k === "choice") {
        const c = choiceDef(it.n), idx = Math.min(it.n, 7) - 1;
        opt = weighted(c.opts.map((o: any) => (o.p === 0 ? (1.25 - (p.bold || 0.5)) * 1.1 : (o.p / 300) * (p.bold || 0.5) * (1 + 0.08 * idx))));
      } else if (it.k === "poll") opt = weighted(it.w || opts.map(() => 1));
      else if (it.k === "quiz") {
        opt = Math.random() < skill ? it.correct : weighted(opts.map((_: any, i: number) => (i === it.correct ? 0 : 1)));
        t = 1.5 + Math.random() * 12 * (1.3 - skill);
      } else if (it.k === "tap") {
        const s = it.spot;
        if (Math.random() < skill) { x = s.x0 + Math.random() * (s.x1 - s.x0); y = s.y0 + Math.random() * (s.y1 - s.y0); }
        else { x = Math.random(); y = Math.random(); }
        t = 1.5 + Math.random() * 14 * (1.3 - skill);
      } else if (it.k === "leak") opt = weighted([0.35, 0.65]);
      else if (it.k === "jury") opt = weighted(JURY[it.j].dist);
      vote.botPlan[p.id] = { opt, t, x, y };
    }
    this.vote = vote;
  }

  /** Players that can still vote: bots, and humans heard from recently (phones ping every 25 s). */
  eligible(): string[] {
    const v = this.vote; if (!v) return [];
    const ids = v.voters ? v.voters : this.all().map((p) => p.id);
    return ids.filter((id) => this.players[id] && (v.votes[id] || this.active(this.players[id])));
  }
  castVote(pid: string, opt: number, x?: number, y?: number) {
    const v = this.vote;
    if (!v || !v.open || !this.players[pid]) return false;
    if (v.voters && !v.voters.includes(pid)) return false;
    // Players can change their mind until the vote closes: the last answer counts (and its time, for the speed bonus).
    const t = (Date.now() - v.openedAt) / 1000;
    const prev = v.votes[pid];
    if (v.kind === "tap") {
      if (typeof x !== "number" || typeof y !== "number" || !(x >= 0 && x <= 1 && y >= 0 && y <= 1)) return false;
      if (prev && prev.x === x && prev.y === y) return false;
      v.votes[pid] = { opt: 0, t, x, y }; v.lastChange = Date.now();
      return true;
    }
    if (!Number.isInteger(opt) || opt < 0 || opt >= v.opts.length) return false;
    if (prev && prev.opt === opt) return false;
    v.votes[pid] = { opt, t }; v.lastChange = Date.now();
    return true;
  }
  /** Called ~4x per second by the host. Returns true if something changed. */
  tick(): boolean {
    const v = this.vote;
    if (!v || !v.open) return false;
    const el = (Date.now() - v.openedAt) / 1000;
    let changed = false;
    for (const [id, plan] of Object.entries(v.botPlan)) {
      if (!v.votes[id] && plan.t <= el && this.players[id]) { v.votes[id] = { ...plan }; changed = true; }
    }
    if (el >= v.dur + 0.4 || (el > 1.5 && this.voteLeftMs() <= 0)) { this.resolve(); return true; }
    return changed;
  }
  /** Time left in the open vote. Once everyone has answered, it shrinks to 5 s after the last answer (a last chance to change). */
  voteLeftMs(): number {
    const v = this.vote; if (!v || !v.open) return 0;
    let left = v.dur * 1000 - (Date.now() - v.openedAt);
    const elig = this.eligible();
    if (elig.length > 0 && elig.every((id) => v.votes[id])) left = Math.min(left, 5000 - (Date.now() - (v.lastChange ?? v.openedAt)));
    return Math.max(0, left);
  }
  counts(): number[] {
    const v = this.vote; if (!v) return [];
    const c = v.opts.map(() => 0);
    for (const x of Object.values(v.votes)) if (c[x.opt] !== undefined) c[x.opt]++;
    return c;
  }
  dots(): number[][] {
    const v = this.vote; if (!v || v.kind !== "tap") return [];
    return Object.values(v.votes).slice(0, 120).map((x) => [round3(x.x!), round3(x.y!)]);
  }

  private gain(p: Player, n: number, skill = true) { if (!n) return; p.pts += n; if (skill) p.det += n; }

  resolve() {
    const v = this.vote;
    if (!v || !v.open) return;
    v.open = false;
    const it = ITEM[v.key];
    const counts = this.counts();
    const max = Math.max(0, ...counts);
    const tied = counts.map((c, i) => (c === max ? i : -1)).filter((i) => i >= 0);
    const res: any = { counts, of: this.eligible().length, voted: Object.keys(v.votes).length };
    for (const p of this.all()) p.last = null;

    if (it.k === "choice") {
      const c = choiceDef(it.n);
      let maj = tied.reduce((a, b) => (c.opts[b].p > c.opts[a].p ? b : a), tied[0] ?? 0); // ties go to the boldest move
      if (c.mode === "hotseat" && this.hotId && v.votes[this.hotId]) maj = v.votes[this.hotId].opt;
      for (const p of this.all()) {
        const my = v.votes[p.id];
        if (!my) { p.last = { kind: "choice", none: true }; p.choices.push({ c: c.n, i: null }); continue; }
        const o = c.opts[my.opt];
        const bonus = o.p > 0 ? speedBonus(my.t, v.dur) : 0;
        const mult = c.mode === "hotseat" && p.id === this.hotId ? 2 : 1;
        const g = (o.p + bonus) * mult;
        this.gain(p, g, false); p.comp += g; p.speed += bonus;
        if (o.type !== "HONEST") (p.cats as any)[o.type] += g;
        p.choices.push({ c: c.n, i: my.opt });
        p.last = { kind: "choice", gain: g, bonus, base: o.p, type: o.type, i: my.opt, mult };
        if (p.bot) p.bold = Math.min(1, (p.bold || 0.5) + 0.07);
      }
      const o = c.opts[maj];
      if (o.fx) o.fx(this.v);
      if (o.type === "HONEST") this.v.honest++;
      this.majority[c.n] = maj;
      if (c.n <= 7) this.timeline.push({ ch: c.n });
      res.maj = maj;
    } else if (it.k === "poll") {
      const maj = tied.length > 1 && it.w ? tied.reduce((a, b) => (it.w[b] > it.w[a] ? b : a)) : tied[0] ?? 0;
      res.maj = maj;
      if (it.fx) it.fx(this.v, maj);
      for (const p of this.all()) {
        const my = v.votes[p.id];
        if (my && it.guess === 1) p.guess1 = my.opt;
        if (my && it.guess === 2) p.guess2 = my.opt;
        p.last = { kind: "poll", none: !my, i: my?.opt ?? null };
      }
    } else if (it.k === "quiz") {
      res.correct = it.correct;
      const right = Object.values(v.votes).filter((x) => x.opt === it.correct).length;
      res.pct = res.voted ? Math.round((right / res.voted) * 100) : 0;
      const fastest = Object.entries(v.votes).filter(([, x]) => x.opt === it.correct).sort((a, b) => a[1].t - b[1].t)[0];
      res.fastest = fastest && this.players[fastest[0]] ? { id: fastest[0], name: this.players[fastest[0]].name, t: Math.round(fastest[1].t * 10) / 10 } : null;
      for (const p of this.all()) {
        const my = v.votes[p.id];
        const ok = !!my && my.opt === it.correct;
        const g = ok ? it.pts + speedBonus(my!.t, v.dur) : 0;
        this.gain(p, g);
        p.last = { kind: "quiz", none: !my, ok, gain: g, i: my?.opt ?? null, answer: it.opts[it.correct] };
      }
      if (it.duel) {
        const ds = this.duelIds.filter((id) => this.players[id]);
        const winner = ds.filter((id) => v.votes[id]?.opt === it.correct).sort((a, b) => v.votes[a].t - v.votes[b].t)[0] || null;
        res.duel = ds.map((id) => ({ id, name: this.players[id].name, ok: v.votes[id]?.opt === it.correct, t: v.votes[id] ? Math.round(v.votes[id].t * 10) / 10 : null }));
        res.winner = winner;
        if (winner) { const w = this.players[winner]; this.gain(w, 300); w.last.gain += 300; w.last.duelWin = true; }
        for (const id of ds) if (id !== winner && this.players[id].last) this.players[id].last.duelLose = true;
      }
      if (it.team) {
        const score = (team: Team) => { const ps = this.all().filter((p) => p.team === team && v.votes[p.id]); return ps.length ? Math.round((ps.filter((p) => v.votes[p.id].opt === it.correct).length / ps.length) * 100) : 0; };
        res.teams = { red: score("red"), blue: score("blue") };
        res.winTeam = res.teams.red === res.teams.blue ? null : res.teams.red > res.teams.blue ? "red" : "blue";
        for (const p of this.all()) {
          if (res.winTeam && p.team === res.winTeam) { this.gain(p, 200); p.last.gain += 200; p.last.teamWin = true; }
          else if (res.winTeam) p.last.teamLose = true;
        }
      }
    } else if (it.k === "tap") {
      res.dots = this.dots();
      res.spot = it.spot;
      let found = 0;
      const finders: [string, number][] = [];
      for (const p of this.all()) {
        const my = v.votes[p.id];
        const ok = !!my && inSpot(my.x!, my.y!, it.spot);
        if (ok) { found++; finders.push([p.id, my!.t]); }
        const g = ok && it.pts ? it.pts + speedBonus(my!.t, v.dur) : 0;
        this.gain(p, g);
        p.last = { kind: "tap", none: !my, ok, gain: g, practice: !!it.practice };
      }
      res.pct = res.voted ? Math.round((found / res.voted) * 100) : 0;
      const f = finders.sort((a, b) => a[1] - b[1])[0];
      res.fastest = f ? { id: f[0], name: this.players[f[0]].name, t: Math.round(f[1] * 10) / 10 } : null;
    } else if (it.k === "leak") {
      const leakers: string[] = [], keepers: string[] = [];
      for (const id of this.leakIds) {
        const p = this.players[id]; if (!p) continue;
        if (v.votes[id]?.opt === 0) { leakers.push(id); p.choices.push({ leak: true, i: 0 }); p.last = { kind: "leak", leaked: true }; }
        else { keepers.push(id); this.gain(p, 300, false); p.comp += 300; p.cats.EVIDENCE += 300; p.choices.push({ leak: true, i: 1 }); p.last = { kind: "leak", leaked: false }; }
      }
      this.leak = { leakers, keepers };
      this.timeline.push({ leak: true });
    } else if (it.k === "jury") {
      res.maj = tied[0] ?? 0;
    }
    this.results[it.id] = res;
    this.step = Math.min(this.step + 1, this.steps.length - 1);
    this.slide = 0;
    this.enter();
  }

  awardSherlock() {
    if (this.results.sherlock) return;
    const ids = this.all().filter((p) => p.guess1 === 3).map((p) => p.id);
    for (const id of ids) { const p = this.players[id]; this.gain(p, 500); p.sherlock = true; }
    const late = this.all().filter((p) => p.guess1 !== 3 && p.guess2 === 3).map((p) => p.id);
    for (const id of late) this.gain(this.players[id], 200);
    this.results.sherlock = { ids, late, total: this.all().length };
  }

  // ---------------- rankings & awards ----------------
  ranked(key: "pts" | "det" | "comp" = "pts") { return this.all().slice().sort((a, b) => b[key] - a[key] || a.joinedAt - b.joinedAt); }
  rankOf(id: string, key: "pts" | "det" | "comp" = "pts") { return this.ranked(key).findIndex((p) => p.id === id) + 1; }
  titleOf(p: Player) {
    if (p.comp === 0) return "😇 Clean Record";
    const k = (Object.keys(p.cats) as (keyof Cats)[]).reduce((a, b) => (p.cats[b] > p.cats[a] ? b : a));
    return AWARD_BY_TYPE[k];
  }
  awards() {
    const all = this.all(); if (!all.length) return [];
    const fmt = (n: number) => Math.round(n).toLocaleString("en-US");
    const maxBy = (f: (p: Player) => number) => all.reduce((a, b) => (f(b) > f(a) ? b : a));
    const minBy = (f: (p: Player) => number) => all.reduce((a, b) => (f(b) < f(a) ? b : a));
    const card = (icon: string, title: string, p: Player | undefined, value: string) => ({ icon, title, id: p?.id ?? null, name: p?.name ?? "Nobody", value });
    const sher = ((this.results.sherlock?.ids || []) as string[]).map((id) => this.players[id]).filter(Boolean).sort((a, b) => b.det - a.det);
    const wbId = this.leak?.leakers.find((id) => this.players[id]);
    const m = maxBy((x) => x.comp), d = maxBy((x) => x.det), cl = maxBy((x) => x.cats.EVIDENCE), li = maxBy((x) => x.cats.LIES);
    const fr = maxBy((x) => x.cats.FRAMING), si = maxBy((x) => x.cats.PRESSURE), fa = maxBy((x) => x.speed), lo = minBy((x) => x.comp);
    return [
      card("👑", "Main Accomplice", m, `${fmt(m.comp)} complicity`),
      card("🧠", "Best Detective", d, `${fmt(d.det)} detective pts`),
      sher.length ? card("🕵️", "Sherlock", sher[0], sher.length > 1 ? `+${sher.length - 1} more suspected her` : "suspected Meriem first") : card("🕵️", "Sherlock", undefined, "nobody suspected her"),
      wbId ? card("🔔", "Whistleblower", this.players[wbId], "leaked “M.”") : card("🔔", "Whistleblower", undefined, "everyone stayed silent"),
      card("😇", "Clean Record", lo, `${fmt(lo.comp)} complicity`),
      card("🧹", "The Cleaner", cl, `${fmt(cl.cats.EVIDENCE)} evidence`),
      card("🎭", "The Liar", li, `${fmt(li.cats.LIES)} lies`),
      card("🎯", "The Framer", fr, `${fmt(fr.cats.FRAMING)} framing`),
      card("🤐", "The Silencer", si, `${fmt(si.cats.PRESSURE)} pressure`),
      card("⚡", "Fastest Hands", fa, `+${fmt(fa.speed)} speed`),
    ];
  }
  chargeSheet(p: Player) {
    return p.choices.map((chc) => {
      if (chc.leak) return chc.i === 0 ? { what: "Secret: leaked “M.”", crime: null, ok: "Whistleblower ✅" } : { what: "Secret: kept “M.” quiet", crime: "Concealing evidence" };
      const c = choiceDef(chc.c!);
      const label = c.n === 8 ? "Last" : `Ch${c.n}`;
      if (chc.i === null) return { what: `${label}: no vote`, crime: null, ok: "asleep on the case", muted: true };
      const o = c.opts[chc.i];
      return { what: `${label}: “${shortText(o.t)}”`, crime: o.crime || null, ok: o.crime ? undefined : "No offence ✅" };
    });
  }

  // ---------------- view models ----------------
  private votePayload() {
    const v = this.vote;
    if (!v) return { opts: [], counts: [], of: 0, voted: 0, remainingMs: 0, dur: VOTE_SECONDS, open: false };
    const data: any = { opts: v.opts, counts: this.counts(), of: this.eligible().length, voted: Object.keys(v.votes).length, remainingMs: this.voteLeftMs(), dur: v.dur, open: v.open };
    if (v.kind === "tap") data.dots = this.dots();
    if (v.kind === "quiz" && v.open) data.counts = []; // no spoilers while a quiz is open
    return data;
  }
  montageBeats() {
    const out: any[] = [];
    for (const t of this.timeline) {
      if (t.leak) { out.push(B.montageLine("16:00", LEAK.reveal(this.leak ? this.leak.keepers.length : 3))); continue; }
      const c = choiceDef(t.ch);
      if (this.majority[t.ch] === undefined) continue;
      if (c.mode === "hotseat" && this.hotId && this.players[this.hotId]) {
        const name = this.players[this.hotId].name; // player-supplied: escape before it goes into HTML
        out.push({ html: `<span class="t">${c.clock}</span> ${escapeHtml(name)} answered for all of you.`, say: `${name} answered for all of you.` });
      }
      out.push(B.montageLine(c.clock, c.opts[this.majority[t.ch]].reveal));
    }
    return [...out, ...B.MONTAGE_OUTRO(this.v.honest > 0)];
  }
  private askBeats(it: any): any[] {
    if (it.k === "choice") { const c = choiceDef(it.n); return [...(it.pre || []), { html: c.q, img: CHOICE_IMG[it.n] }]; }
    if (it.k === "leak") return B.leakBeats();
    if (it.k === "jury") return B.juryQuestionBeats(it.j);
    if (it.k === "quiz" && it.duel) {
      const names = this.duelIds.filter((id) => this.players[id]).map((id) => this.players[id].name);
      return [{ html: names.length === 2 ? `⚔️ <b>${escapeHtml(names[0])}</b> vs <b>${escapeHtml(names[1])}</b>` : "⚔️ DUEL!", say: names.length === 2 ? `${names[0]} versus ${names[1]}!` : "Duel!", img: it.img, sfx: "riser" }, { html: it.q, img: it.img }];
    }
    return [{ html: it.q, img: it.img }];
  }
  private showBeats(it: any): any[] {
    const r = this.results[it.id] || {};
    if (it.k === "choice") {
      if (it.n === 8) return LAST.opts[this.majority[8] ?? 0].out;
      return B.outcomeBeats(choiceDef(it.n), this.majority[it.n] ?? 0, this.v);
    }
    if (it.k === "poll") return it.result ? it.result(this.v, r.maj ?? 0, r.counts) : [];
    if (it.k === "quiz") {
      const nm = (id: string) => escapeHtml(this.players[id]?.name || "?");
      const lead = it.duel && r.duel?.length
        ? r.winner ? [{ html: `⚔️ <b>${nm(r.winner)}</b> wins the duel! +300`, say: `${this.players[r.winner]?.name || ""} wins the duel!`, img: it.img, sfx: "riser" }] : [{ html: "⚔️ Nobody won the duel!", img: it.img, sfx: "stinger" }]
        : it.team && r.teams ? [{ html: r.winTeam ? `${TEAM_NAME[r.winTeam as Team]} wins! +200 each` : "It's a draw!", img: it.img, sfx: "riser" }]
        : [{ html: r.fastest ? `${r.pct ?? 0}% got it right. Fastest: <b>${nm(r.fastest.id)}</b> (${r.fastest.t}s)` : `${r.pct ?? 0}% got it right.`, say: `${r.pct ?? 0} percent got it right.`, img: it.img, sfx: "riser" }];
      return [...lead, ...(it.explain || [])];
    }
    if (it.k === "tap") {
      const nm = r.fastest ? escapeHtml(this.players[r.fastest.id]?.name || "?") : "";
      return [{ html: r.fastest ? `${r.pct ?? 0}% found it. Fastest eyes: <b>${nm}</b> (${r.fastest.t}s)` : `${r.pct ?? 0}% found it.`, say: `${r.pct ?? 0} percent found it.`, img: it.img, sfx: "riser" }, ...(it.found || [])];
    }
    if (it.k === "leak") return B.leakResultBeats((this.leak?.leakers.length || 0) > 0);
    if (it.k === "jury") return B.juryExplainBeats(it.j);
    return [];
  }
  private theme(it: any) {
    if (it.k === "jury") return "jury";
    if (it.k === "leak") return "leak";
    if (it.k === "poll") return it.guess ? "guess" : "party";
    if (it.k === "quiz") return it.duel ? "duel" : it.team ? "team" : "quiz";
    if (it.k === "tap") return "tap";
    return choiceDef(it.n)?.mode === "rapid" ? "rapid" : "chapter";
  }
  private hotInfo(it: any) {
    const c = it.k === "choice" ? choiceDef(it.n) : null;
    return c?.mode === "hotseat" && this.hotId && this.players[this.hotId] ? { id: this.hotId, name: this.players[this.hotId].name } : null;
  }
  private question(it: any) {
    if (it.k === "choice") return choiceDef(it.n).q;
    if (it.k === "jury") return JURY[it.j].q;
    if (it.k === "leak") return "The secret";
    return it.q;
  }
  teamScores() {
    const t = { red: 0, blue: 0, redN: 0, blueN: 0 };
    for (const p of this.all()) { t[p.team] += p.det; t[(p.team + "N") as "redN"]++; }
    return t;
  }

  /** What the projector shows: the step's lines plus which one is on screen (`slide`). `key` changes on every slide (and on replay). */
  screenVM() {
    const s = this.withOutfit(this.buildScreen());
    const n = (s.beats || []).length;
    const slide = s.k === "ask" ? 0 : Math.min(this.slide, Math.max(0, n - 1));
    return { ...s, slide, slides: s.k === "ask" || s.k === "lobby" ? 1 : Math.max(1, n), key: `${this.step}-${slide}-${this.replay}`, stepKey: `${this.step}` };
  }
  /** Pictures marked "ID@" have one version per party outfit (IDa…IDd): show the one the class voted for. */
  private withOutfit(s: any) {
    const pick = (id: any) => (typeof id === "string" && id.endsWith("@") ? id.slice(0, -1) + B.outfitKey(this.v) : id);
    return { ...s, beats: (s.beats || []).map((b: any) => (b.img ? { ...b, img: pick(b.img) } : b)), data: s.data && { ...s.data, img: pick(s.data.img) } };
  }
  private buildScreen(): any {
    const st = this.cur(), it = this.item(st);
    const base: any = { step: this.step, total: this.steps.length, k: st.k, kind: it?.k, id: it?.id, code: this.code, short: this.short };
    const top = (n: number, key: "pts" | "det" | "comp") => this.ranked(key).slice(0, n).map((p) => ({ id: p.id, name: p.name, color: p.color, pts: p[key], team: p.team }));
    if (st.k === "lobby") {
      const t = this.teamScores();
      return { ...base, music: "lobby", beats: [], data: { players: this.all().map((p) => p.id), teams: Object.fromEntries(this.all().map((p) => [p.id, p.team])), count: this.all().length, red: t.redN, blue: t.blueN } };
    }
    if (st.k === "scene") return { ...base, music: it.music, beats: resolveBeats(it.beats, this.v), data: { label: it.label } };
    if (st.k === "ask") {
      const c = it.k === "choice" ? choiceDef(it.n) : null;
      return {
        ...base, music: it.music || "vote", beats: resolveBeats(this.askBeats(it), this.v),
        data: {
          ...this.votePayload(), q: this.question(it), theme: this.theme(it), n: c?.n, hot: this.hotInfo(it),
          img: it.img || (c ? CHOICE_IMG[it.n] : null), practice: !!it.practice,
          duel: this.duelIds.filter((id) => this.players[id]).map((id) => ({ id, name: this.players[id].name, done: !!this.vote?.votes[id] })),
          juryNum: it.k === "jury" ? this.juryNum(it.j) : undefined,
        },
      };
    }
    if (st.k === "show") {
      const r = this.results[it.id] || {};
      const c = it.k === "choice" ? choiceDef(it.n) : null;
      const music = it.k === "choice" ? (it.n === 8 ? "verdict" : B.MOOD[it.n] || "twist") : it.k === "jury" ? "verdict" : it.k === "leak" ? "dread" : it.k === "poll" && !it.guess ? "party" : "tension";
      return {
        ...base, music, beats: resolveBeats(this.showBeats(it), this.v),
        data: {
          ...r, opts: this.optsFor(it), q: this.question(it), theme: this.theme(it), n: c?.n, hot: this.hotInfo(it), img: it.img || (c ? CHOICE_IMG[it.n] : null),
          leakers: it.k === "leak" ? (this.leak?.leakers || []).map((id) => this.players[id]).filter(Boolean).map((p) => ({ id: p.id, name: p.name })) : undefined,
          keepers: it.k === "leak" ? this.leak?.keepers.length || 0 : undefined,
          type: c ? c.opts[this.majority[c.n] ?? 0]?.type : undefined, juryNum: it.k === "jury" ? this.juryNum(it.j) : undefined,
          teamTotals: it.team ? this.teamScores() : undefined,
        },
      };
    }
    switch (it.k) {
      case "board": return { ...base, music: "board", beats: B.boardBeats(it.n), data: { n: it.n, top: top(5, "pts"), title: "🏆 TOP DETECTIVES", icon: "🔍" } };
      case "footage": return { ...base, music: "cctv", beats: B.footageBeats(this.v) };
      case "reveal": return { ...base, music: "twist", beats: B.meriemBeats(this.v) };
      case "sherlock": {
        const s = this.results.sherlock || { ids: [], late: [], total: 0 };
        const people = (s.ids as string[]).map((id) => this.players[id]).filter(Boolean).slice(0, 10).map((p) => ({ id: p.id, name: p.name }));
        const n = s.ids.length, pctFirst = this.results.guess1?.counts?.[3] ?? n;
        const beats = n
          ? [{ html: "Remember your first guess? <b>Who killed Yassine?</b>", img: "M1", sfx: "riser" },
             { html: n === 1 ? "Only <b>one</b> of you said: <b>Meriem</b>." : `Only <b>${n}</b> of you said: <b>Meriem</b>.`, img: "M1", sfx: "stinger" },
             { html: "You suspected yourselves from the start. 🕵️ <b>+500 detective points.</b>", img: "M1" }]
          : [{ html: "Remember your first guess? <b>Who killed Yassine?</b>", img: "M1", sfx: "riser" },
             { html: "<b>Not one of you</b> said Meriem.", img: "M1", sfx: "stinger" },
             { html: "She was very good. And you were very helpful.", img: "M1" }];
        return { ...base, music: "twist-low", beats, data: { people, n, total: s.total, late: s.late.length, pctFirst } };
      }
      case "montage": return { ...base, music: "twist-low", beats: this.montageBeats() };
      case "detboard": return { ...base, music: "board", beats: [{ html: "First, the real detectives: the sharpest eyes in the room.", sfx: "riser" }], data: { top: top(5, "det"), title: "🧠 BEST DETECTIVES", icon: "🧠" } };
      case "flip": return { ...base, music: "flip", beats: [{ html: "Now… the other ranking.", sfx: "glitch" }, { html: "Every bold point you chased today… <b>was a point for her.</b>", sfx: "boom", hold: 1200 }], data: { top: top(8, "comp"), before: top(5, "pts") } };
      case "awards": return { ...base, music: "board", beats: B.awardsBeats(), data: { awards: this.awards() } };
      case "post": return { ...base, music: "post", beats: B.postBeats() };
      case "end": return { ...base, music: "post", beats: B.endBeats() };
    }
    return { ...base, music: "silence", beats: [] };
  }

  juryNum(j: number) { return this.steps.filter((s) => s.k === "ask" && ITEM[s.id!]?.k === "jury").findIndex((s) => ITEM[s.id!].j === j) + 1; }
  afterFlip() { const i = this.steps.findIndex((s) => s.id === "flip"); return i >= 0 && this.step >= i; }
  private upcoming() { // what the phones should get ready for
    for (let i = this.step + 1; i < this.steps.length; i++) { const s = this.steps[i]; if (s.k === "ask") return ITEM[s.id!]; if (s.k === "special") return null; }
    return null;
  }

  phoneVM(pid: string) {
    const p = this.players[pid];
    if (!p) return { k: "join" };
    const st = this.cur(), it = this.item(st), v = this.vote;
    const flipped = this.afterFlip();
    const base: any = { k: "wait", name: p.name, color: p.color, team: p.team, pts: flipped ? p.comp : p.pts, det: p.det, rank: this.rankOf(pid, flipped ? "comp" : "pts"), of: this.all().length, icon: flipped ? "⛓" : "🔍", step: this.step };
    if (st.k === "lobby") return { ...base, title: `You're in, ${p.name} 🎉`, sub: `You play for ${TEAM_NAME[p.team]}. Your face is on the big screen.`, emoji: "🎬" };
    if (st.k === "scene") {
      const nx = this.upcoming();
      const sub = !nx ? "Listen…" : nx.k === "tap" ? "Get ready: a TAP game is coming. Fast eyes win." : nx.k === "quiz" ? (nx.duel ? "⚔️ A duel is coming. Will it be you?" : "⚡ Fastest finger is coming. Listen closely!") : nx.k === "choice" ? (choiceDef(nx.n)?.mode === "hotseat" ? "🔥 Someone is about to be picked…" : "A vote is coming. You decide what Meriem does.") : "Listen… something is coming.";
      return { ...base, title: "👀 Watch the big screen", sub, emoji: nx?.k === "tap" ? "🔍" : nx?.k === "quiz" ? "⚡" : "👀" };
    }
    if (st.k === "ask") {
      if (!v?.open) return base;
      const common = { ...base, k: "vote", key: v.key, kind: it.k, dur: v.dur, remainingMs: this.voteLeftMs(), myVote: v.votes[pid] ? v.votes[pid].opt : null, myTap: v.votes[pid]?.x !== undefined ? [v.votes[pid].x, v.votes[pid].y] : null };
      if (it.k === "leak") {
        if (!this.leakIds.includes(pid)) return { ...base, title: "🤫 Three phones just got a secret.", sub: "Not yours. Watch the others' faces.", emoji: "🤫" };
        return { ...common, q: "The secret", opts: this.optsFor(it), badge: "secret", secret: LEAK.msg };
      }
      if (it.k === "tap") return { ...common, q: it.q, opts: [], img: it.img, badge: "tap", note: it.practice ? "Practice round: no points." : `Tap the right spot. Faster = more points (up to ${it.pts + 100}).` };
      if (it.k === "quiz") {
        const duelist = this.duelIds.includes(pid);
        const others = this.duelIds.filter((id) => id !== pid && this.players[id]).map((id) => this.players[id].name);
        return { ...common, q: it.q, opts: it.opts, badge: it.duel ? (duelist ? "duelist" : "duel") : it.team ? p.team : "quiz",
          note: it.duel ? (duelist ? `You vs ${others[0] || "?"}! Right AND fast wins +300.` : "Everyone answers too, for points.") : it.team ? `You play for ${TEAM_NAME[p.team]}. Every right answer counts.` : "One right answer. Faster = more points." };
      }
      if (it.k === "poll") return { ...common, q: it.q, opts: it.opts, badge: it.guess ? "guess" : "party", note: it.guess ? "Secret guess. It pays off at the end…" : "No points. Just fun." };
      if (it.k === "jury") return { ...common, q: JURY[it.j].q, opts: JURY[it.j].opts, badge: "jury", note: "No points. Just justice." };
      const c = choiceDef(it.n);
      const hot = c.mode === "hotseat" ? (pid === this.hotId ? "hot" : "others") : c.mode === "rapid" ? "rapid" : null;
      const hotName = this.hotId && this.players[this.hotId] ? this.players[this.hotId].name : "";
      return { ...common, q: c.q, opts: c.opts.map((o: any) => o.t), badge: hot,
        note: hot === "hot" ? "Your answer decides the story. Double points." : hot === "others" ? `${hotName} is in the hot seat. You still vote for your own points.` : "Bold + fast = more points." };
    }
    if (st.k === "show") {
      const L = p.last || { none: true };
      if (it.k === "choice") return { ...base, k: "result", last: { ...L, kind: "choice" }, classOpt: this.majority[it.n] ?? null, hot: choiceDef(it.n).mode === "hotseat" && pid === this.hotId, opts: this.optsFor(it) };
      if (it.k === "leak") {
        if (!this.leakIds.includes(pid)) return { ...base, title: "Someone knew something.", sub: "Watch the big screen.", emoji: "🤫" };
        return { ...base, k: "leakres", leaked: !!L.leaked };
      }
      if (it.k === "quiz" || it.k === "tap") return { ...base, k: "scored", kind: it.k, last: L, answer: it.k === "quiz" ? it.opts[it.correct] : null };
      if (it.k === "poll") {
        const pick = L.i !== null && L.i !== undefined ? String(it.opts[L.i]).replace(/[“”]/g, "") : null;
        return { ...base, title: pick ? `You picked: ${pick}` : "You didn't vote.", sub: it.guess ? "Locked. We'll see who was right… 🔒" : "Enjoy the party while it lasts.", emoji: it.guess ? "🕵️" : "🎉" };
      }
      if (it.k === "jury") return { ...base, title: "Vote recorded.", sub: "Listen to the explanation.", emoji: "⚖️" };
    }
    switch (it?.k) {
      case "board": return { ...base, k: "board" };
      case "footage": return { ...base, title: "Watch the big screen.", sub: "", emoji: "📹" };
      case "reveal": return { ...base, title: "…", sub: "", emoji: "🫵" };
      case "sherlock": return p.sherlock ? { ...base, title: "🕵️ You suspected Meriem first!", sub: "+500 detective points.", emoji: "🕵️" } : p.guess2 === 3 ? { ...base, title: "You got there… eventually.", sub: "Your last guess was right: +200.", emoji: "🔎" } : { ...base, title: "You didn't see it coming.", sub: "Nobody would blame you. Except the jury.", emoji: "😶" };
      case "montage": return { ...base, title: "You helped her all day.", sub: "", emoji: "🎞" };
      case "detboard": return { ...base, k: "detboard", rankDet: this.rankOf(pid, "det") };
      case "flip": return { ...base, k: "flip", before: p.pts, comp: p.comp };
      case "awards": return { ...base, k: "sheet", title: this.titleOf(p), sheet: this.chargeSheet(p) };
      case "post": return { ...base, title: "Wait…", sub: "Watch the big screen.", emoji: "🎞" };
      case "end": return { ...base, k: "end", title: this.titleOf(p), sheet: this.chargeSheet(p) };
    }
    return base;
  }

  nextLabel() {
    if (this.vote && this.vote.open) return "Close the vote now";
    if (this.slide < this.slidesHere() - 1) return "Next ▶";
    const st = this.cur(), nx = this.steps[this.step + 1];
    if (!nx) return "The end";
    if (st.k === "lobby") return "Start the game ▶";
    const it = ITEM[nx.id!];
    if (nx.k === "ask") {
      if (it.k === "tap") return "🔍 Open the tap game ▶";
      if (it.k === "quiz") return it.duel ? "⚔️ Pick the duelists ▶" : it.team ? "🔴🔵 Team battle ▶" : "⚡ Fastest finger ▶";
      if (it.k === "poll") return it.guess ? "🕵️ Open the prediction ▶" : "🎉 Open the poll ▶";
      if (it.k === "leak") return "🤫 Send the secret ▶";
      if (it.k === "jury") return "⚖️ Jury vote ▶";
      return choiceDef(it.n)?.mode === "hotseat" ? "🔥 Pick the hot seat ▶" : "🗳 Open the vote ▶";
    }
    if (nx.k === "show") return "Show the result ▶";
    return `${it.label} ▶`;
  }

  remoteVM() {
    const st = this.cur(), it = this.item(st), v = this.vote;
    const label = st.k === "lobby" ? "Lobby: students join" : `${it.label}${st.k === "ask" ? " · open" : st.k === "show" ? " · result" : ""}`;
    const notes = st.k === "lobby" ? "Students scan the QR code, type a name and take a selfie. Start when everyone is in." : (it.note ? String(it.note).replace(/<[^>]+>/g, "") : defaultNote(st, it));
    // Presenter view (like PowerPoint): the line on screen now and the one that comes next.
    const s = this.screenVM(), beats: any[] = s.beats || [];
    const plain = (b: any) => (b ? String(b.html ?? "").replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim() : "");
    const line = st.k === "lobby" ? "" : st.k === "ask" ? plain(beats[beats.length - 1]) : plain(beats[s.slide]);
    const upNext = st.k !== "ask" && s.slide < beats.length - 1 ? plain(beats[s.slide + 1]) : "";
    return {
      step: this.step, total: this.steps.length, k: st.k, label, next: this.nextLabel(), notes,
      slide: s.slide, slides: s.slides, line, upNext, canBack: this.canBack(),
      humans: this.humans().length, bots: this.all().filter((p) => p.bot).length, short: this.short,
      vote: v && v.open ? { voted: Object.keys(v.votes).length, of: this.eligible().length, remainingMs: this.voteLeftMs() } : null,
    };
  }
}

function defaultNote(st: Step, it: any): string {
  if (st.k === "scene") return "Each Next shows the next line and plays its voice. Take your time; ◀ Back goes to the previous line.";
  if (st.k === "ask") {
    if (it.k === "choice") return (choiceDef(it.n)?.note || "The class decides what Meriem does. Bold + fast = more points.").replace(/<[^>]+>/g, "");
    if (it.k === "tap") return "Everyone taps the picture on their phone. Watch the dots appear on the big screen!";
    if (it.k === "quiz") return "One right answer. It closes by itself when everyone has answered.";
    if (it.k === "jury") return "The class is the jury. Not scored: it's for the discussion.";
    return "It closes by itself when everyone has voted.";
  }
  if (st.k === "show") return it.k === "choice" ? "Read the outcome, then let the ⚡ shock land." : it.k === "jury" ? "Explain with the text on screen. There's no single “right” vote." : "Read it out loud, cheer the winners, then Next.";
  const m: Record<string, string> = {
    board: "Faces on the board make people chase points. The trap is working.", footage: "Silence. Watch faces when their outfit appears.",
    reveal: "The twist. Pause. Let the room explode.", sherlock: "Cheer the few who suspected Meriem from the start.",
    montage: "Built from what this class actually chose.", detboard: "Celebrate the real detectives first…", flip: "…then flip: the hidden complicity ranking.",
    awards: "Every phone shows its own charge sheet. Let them compare.", post: "The double twist: Nour saw him alive and walked away.", end: "Thank the class. Everybody did something.",
  };
  return m[it.k] || "";
}
