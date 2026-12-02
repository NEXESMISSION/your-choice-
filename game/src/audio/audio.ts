// Live audio for the projector: procedural music cues + sound effects (Web Audio) and the voice-over.
// Music/SFX are synthesized in the browser (no files, no licensing). Voices play pre-generated MP3s
// from /vo (see scripts/gen-vo.mjs) and fall back to the browser's speech engine if a file is missing.
import { VOICES, segments, voFile, ttsText } from "../story/voice.js";

type Stop = () => void;
const A = (n: number) => 440 * Math.pow(2, (n - 69) / 12); // MIDI note -> Hz

class Engine {
  ctx: AudioContext | null = null;
  master!: GainNode; music!: GainNode; sfxBus!: GainNode; verb!: ConvolverNode; verbSend!: GainNode;
  noise!: AudioBuffer;
  cue = "";
  stopCue: Stop | null = null;
  manifest: Set<string> | null = null;
  current: HTMLAudioElement | null = null;
  speakToken = 0;
  volume = { music: 0.55, sfx: 0.9, voice: 1 };

  async unlock() {
    if (!this.ctx) {
      const ctx = new AudioContext();
      this.ctx = ctx;
      this.master = ctx.createGain(); this.master.gain.value = 0.9; this.master.connect(ctx.destination);
      const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 3;
      comp.connect(this.master);
      this.music = ctx.createGain(); this.music.gain.value = this.volume.music; this.music.connect(comp);
      this.sfxBus = ctx.createGain(); this.sfxBus.gain.value = this.volume.sfx; this.sfxBus.connect(comp);
      this.verb = ctx.createConvolver(); this.verb.buffer = this.impulse(3.2);
      this.verbSend = ctx.createGain(); this.verbSend.gain.value = 0.35;
      this.verbSend.connect(this.verb); this.verb.connect(comp);
      this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state !== "running") await this.ctx.resume();
    if (!this.manifest) {
      try { const r = await fetch("/vo/manifest.json", { cache: "no-store" }); this.manifest = new Set(r.ok ? await r.json() : []); }
      catch { this.manifest = new Set(); }
    }
  }
  get ready() { return !!this.ctx && this.ctx.state === "running"; }

  private impulse(sec: number) {
    const ctx = this.ctx!, len = ctx.sampleRate * sec, b = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
    return b;
  }

  // ---------- low-level voices ----------
  private osc(type: OscillatorType, f: number, t: number, dur: number, gain: number, dest: AudioNode, opts: { attack?: number; release?: number; detune?: number; glideTo?: number; verb?: number } = {}) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); if (opts.detune) o.detune.value = opts.detune;
    if (opts.glideTo) o.frequency.exponentialRampToValueAtTime(opts.glideTo, t + dur);
    const g = ctx.createGain(); const a = opts.attack ?? 0.005, r = opts.release ?? dur * 0.8;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + r);
    o.connect(g); g.connect(dest);
    if (opts.verb) { const s = ctx.createGain(); s.gain.value = opts.verb; g.connect(s); s.connect(this.verbSend); }
    o.start(t); o.stop(t + a + r + 0.05);
    return o;
  }
  private noiseHit(t: number, dur: number, gain: number, dest: AudioNode, filter: { type: BiquadFilterType; f: number; q?: number; to?: number }) {
    const ctx = this.ctx!;
    const s = ctx.createBufferSource(); s.buffer = this.noise; s.loop = true;
    const fl = ctx.createBiquadFilter(); fl.type = filter.type; fl.frequency.setValueAtTime(filter.f, t); fl.Q.value = filter.q ?? 1;
    if (filter.to) fl.frequency.exponentialRampToValueAtTime(filter.to, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl); fl.connect(g); g.connect(dest);
    s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  private drone(freqs: number[], type: OscillatorType, gain: number, cutoff: number, dest: AudioNode, lfoRate = 0.07): Stop {
    const ctx = this.ctx!, t = ctx.currentTime;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 3);
    const fl = ctx.createBiquadFilter(); fl.type = "lowpass"; fl.frequency.value = cutoff; fl.Q.value = 2;
    const lfo = ctx.createOscillator(); lfo.frequency.value = lfoRate; const lg = ctx.createGain(); lg.gain.value = cutoff * 0.45; lfo.connect(lg); lg.connect(fl.frequency); lfo.start();
    const os = freqs.map((f, i) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = (i % 2 ? 7 : -7); o.connect(fl); o.start(); return o; });
    fl.connect(g); g.connect(dest); const s = ctx.createGain(); s.gain.value = 0.4; g.connect(s); s.connect(this.verbSend);
    return () => { const n = ctx.currentTime; g.gain.cancelScheduledValues(n); g.gain.setValueAtTime(g.gain.value, n); g.gain.exponentialRampToValueAtTime(0.0001, n + 1.2); setTimeout(() => { os.forEach((o) => o.stop()); lfo.stop(); }, 1400); };
  }
  /** Step sequencer: calls fn(stepIndex, time) every `step` seconds with look-ahead scheduling. */
  private seq(bpm: number, div: number, fn: (i: number, t: number) => void): Stop {
    const ctx = this.ctx!, step = 60 / bpm / div;
    let next = ctx.currentTime + 0.08, i = 0;
    const id = window.setInterval(() => { while (next < ctx.currentTime + 0.15) { fn(i++, next); next += step; } }, 30);
    return () => window.clearInterval(id);
  }

  // ---------- music cues ----------
  setMusic(cue: string) {
    if (!this.ctx || cue === this.cue) return;
    this.cue = cue;
    const old = this.stopCue; this.stopCue = null;
    if (old) old();
    if (!cue || cue === "silence") return;
    const ctx = this.ctx, bus = ctx.createGain();
    bus.gain.setValueAtTime(0.0001, ctx.currentTime); bus.gain.exponentialRampToValueAtTime(1, ctx.currentTime + 1.5);
    let out: AudioNode = bus;
    if (cue === "party-muffled") { const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 520; lp.Q.value = 0.7; bus.connect(lp); lp.connect(this.music); }
    else bus.connect(this.music);
    const stops: Stop[] = [];
    const M = (fn: Stop) => stops.push(fn);
    const am = [57, 53, 48, 55]; // A F C G roots (for chord progressions)

    switch (cue) {
      case "party": case "party-muffled": {
        const chords = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]];
        M(this.seq(122, 4, (i, t) => {
          const bar = Math.floor(i / 16) % 4, s = i % 16;
          if (s % 4 === 0) this.osc("sine", 150, t, 0.16, 0.9, out, { glideTo: 45, release: 0.16 });
          if (s % 4 === 2) this.noiseHit(t, 0.05, 0.25, out, { type: "highpass", f: 7000 });
          if (s === 4 || s === 12) this.noiseHit(t, 0.12, 0.3, out, { type: "bandpass", f: 1800, q: 0.8 });
          if (s % 2 === 0) this.osc("sawtooth", A(am[bar] - 24), t, 0.18, 0.22, out, { release: 0.16 });
          if (s === 2 || s === 7 || s === 10) chords[bar].forEach((n) => this.osc("triangle", A(n + 12), t, 0.25, 0.07, out, { release: 0.22, verb: 0.3 }));
        }));
        break;
      }
      case "lobby": {
        M(this.drone([A(33), A(40)], "sawtooth", 0.12, 260, out));
        const arp = [57, 60, 64, 67, 64, 60, 59, 62];
        M(this.seq(92, 2, (i, t) => { if (i % 16 < 12) this.osc("triangle", A(arp[i % 8] + 12), t, 0.6, 0.06, out, { release: 0.55, verb: 0.6 }); if (i % 8 === 0) this.osc("sine", A(45), t, 0.5, 0.3, out, { release: 0.45 }); }));
        break;
      }
      case "dread": case "night": {
        M(this.drone([A(26), A(33), A(34)], "sawtooth", cue === "night" ? 0.1 : 0.14, 180, out, 0.05));
        M(this.seq(cue === "night" ? 50 : 56, 1, (i, t) => { this.osc("sine", 62, t, 0.12, 0.9, out, { glideTo: 40 }); this.osc("sine", 58, t + 0.2, 0.12, 0.6, out, { glideTo: 38 }); }));
        M(this.seq(20, 1, (i, t) => { if (i % 2) this.osc("sine", A(88 + (i % 3)), t, 3, 0.012, out, { attack: 1.2, release: 2, verb: 1 }); }));
        break;
      }
      case "tension": {
        M(this.drone([A(28), A(35)], "sawtooth", 0.11, 240, out));
        M(this.seq(96, 2, (i, t) => {
          const n = [40, 40, 40, 41, 40, 40, 43, 41][i % 8];
          this.osc("triangle", A(n), t, 0.22, 0.2, out, { release: 0.2 });
          if (i % 16 === 0) this.osc("sine", A(84), t, 4, 0.015, out, { attack: 1.5, release: 2.5, verb: 1 });
          if (i % 16 === 8) this.osc("sine", A(85), t, 4, 0.012, out, { attack: 1.5, release: 2.5, verb: 1 });
        }));
        break;
      }
      case "morning": {
        M(this.drone([A(50), A(57), A(62), A(65)], "sine", 0.05, 900, out, 0.04));
        const pent = [62, 65, 67, 69, 72, 74, 77];
        M(this.seq(60, 1, (i, t) => {
          if (Math.random() < 0.55) { const n = pent[Math.floor(Math.random() * pent.length)]; this.osc("sine", A(n), t, 1.6, 0.09, out, { release: 1.5, verb: 0.7 }); this.osc("sine", A(n + 12), t, 0.6, 0.02, out, { release: 0.5 }); }
        }));
        break;
      }
      case "vote": case "rapid": {
        const bpm = cue === "rapid" ? 150 : 120;
        M(this.drone([A(28), A(35), A(36)], "sawtooth", 0.1, 300, out, 0.2));
        M(this.seq(bpm, 2, (i, t) => {
          if (i % 2 === 0) this.osc("sine", 1700, t, 0.03, 0.18, out, { release: 0.03 });
          this.osc("triangle", A(40 + (i % 4 === 3 ? 1 : 0)), t, 0.14, 0.16, out, { release: 0.12 });
          if (i % 8 === 0) this.osc("sine", 70, t, 0.2, 0.5, out, { glideTo: 40 });
        }));
        break;
      }
      case "board": {
        const arp = [60, 64, 67, 71, 72, 71, 67, 64];
        M(this.seq(112, 4, (i, t) => {
          this.osc("triangle", A(arp[i % 8] + 12), t, 0.2, 0.06, out, { release: 0.18, verb: 0.4 });
          if (i % 4 === 0) this.osc("sine", 140, t, 0.15, 0.6, out, { glideTo: 45 });
          if (i % 8 === 4) this.noiseHit(t, 0.08, 0.15, out, { type: "highpass", f: 6000 });
        }));
        M(this.drone([A(48), A(55)], "sine", 0.06, 800, out));
        break;
      }
      case "cctv": {
        const ctx2 = ctx, t = ctx2.currentTime;
        const hum = ctx2.createOscillator(); hum.type = "sawtooth"; hum.frequency.value = 50;
        const lp = ctx2.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 180;
        const hg = ctx2.createGain(); hg.gain.value = 0.07; hum.connect(lp); lp.connect(hg); hg.connect(out); hum.start(t);
        const ns = ctx2.createBufferSource(); ns.buffer = this.noise; ns.loop = true; const hp = ctx2.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 4000;
        const ng = ctx2.createGain(); ng.gain.value = 0.025; ns.connect(hp); hp.connect(ng); ng.connect(out); ns.start(t);
        M(() => { hum.stop(ctx2.currentTime + 1.3); ns.stop(ctx2.currentTime + 1.3); });
        break;
      }
      case "twist": case "twist-low": {
        const low = cue === "twist-low";
        M(this.drone([A(21), A(28), A(33), A(34)], "sawtooth", low ? 0.09 : 0.16, low ? 220 : 380, out, 0.03));
        M(this.seq(30, 1, (i, t) => { if (i % 2 === 0) { this.osc("sine", 70, t, 2, low ? 0.4 : 0.8, out, { glideTo: 32, release: 1.8 }); this.noiseHit(t, 1.2, low ? 0.05 : 0.12, out, { type: "lowpass", f: 300 }); } }));
        break;
      }
      case "flip": {
        M(this.drone([A(28), A(29)], "square", 0.05, 400, out, 0.5));
        M(this.seq(128, 4, (i, t) => {
          if (i % 4 === 0) this.osc("sine", 120, t, 0.18, 0.7, out, { glideTo: 40 });
          if (Math.random() < 0.18) this.osc("square", 200 + Math.random() * 1600, t, 0.04, 0.05, out, { release: 0.04 });
        }));
        break;
      }
      case "post": {
        const box = [76, 79, 83, 81, 76, 74, 72, 71];
        M(this.seq(70, 2, (i, t) => { if (i % 2 === 0 || Math.random() < 0.3) this.osc("sine", A(box[i % 8]), t, 1.2, 0.07, out, { release: 1.1, verb: 0.9 }); }));
        M(this.drone([A(33), A(40)], "sine", 0.06, 300, out));
        break;
      }
      case "verdict": {
        const prog = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [52, 56, 59]];
        M(this.seq(30, 1, (i, t) => { prog[i % 4].forEach((n) => { this.osc("sine", A(n), t, 2.2, 0.05, out, { attack: 0.6, release: 1.6, verb: 0.8 }); this.osc("sine", A(n + 12), t, 2.2, 0.015, out, { attack: 0.6, release: 1.6 }); }); this.osc("sine", A(prog[i % 4][0] - 24), t, 2.2, 0.12, out, { attack: 0.4, release: 1.8 }); }));
        break;
      }
    }
    this.stopCue = () => {
      const n = ctx.currentTime;
      bus.gain.cancelScheduledValues(n); bus.gain.setValueAtTime(Math.max(bus.gain.value, 0.0002), n); bus.gain.exponentialRampToValueAtTime(0.0001, n + (cue === "party-muffled" ? 0.05 : 1));
      stops.forEach((s) => s());
      setTimeout(() => bus.disconnect(), 1600);
    };
  }

  // ---------- sound effects ----------
  sfx(name?: string | null) {
    if (!this.ctx || !name) return;
    const ctx = this.ctx, t = ctx.currentTime + 0.01, d = this.sfxBus;
    switch (name) {
      case "boom":
        this.osc("sine", 110, t, 1.6, 1, d, { glideTo: 30, release: 1.5 });
        this.osc("sine", 55, t, 2.2, 0.8, d, { glideTo: 28, release: 2 });
        this.noiseHit(t, 0.9, 0.5, d, { type: "lowpass", f: 900, to: 80 });
        this.noiseHit(t, 0.06, 0.4, d, { type: "highpass", f: 2000 });
        break;
      case "stinger":
        [69, 70, 76, 77].forEach((n, i) => this.osc(i % 2 ? "sawtooth" : "triangle", A(n), t, 1.8, 0.08, d, { attack: 0.01, release: 1.7, verb: 0.8 }));
        this.osc("sine", 80, t, 1.2, 0.6, d, { glideTo: 35 });
        break;
      case "whoosh": this.noiseHit(t, 0.9, 0.35, d, { type: "bandpass", f: 300, q: 1.2, to: 3500 }); break;
      case "riser":
        this.noiseHit(t, 2.2, 0.25, d, { type: "bandpass", f: 400, q: 2, to: 6000 });
        this.osc("sawtooth", 110, t, 2.2, 0.08, d, { glideTo: 880, attack: 1.8, release: 0.3 });
        break;
      case "glitch":
        for (let i = 0; i < 14; i++) this.osc("square", 100 + Math.random() * 3000, t + i * 0.03, 0.03, 0.12, d, { release: 0.02 });
        this.noiseHit(t, 0.45, 0.3, d, { type: "highpass", f: 1500 });
        break;
      case "shatter":
        for (let i = 0; i < 18; i++) { const tt = t + Math.random() * 0.35; this.noiseHit(tt, 0.08 + Math.random() * 0.15, 0.25, d, { type: "highpass", f: 3000 + Math.random() * 5000 }); if (i % 3 === 0) this.osc("sine", 2500 + Math.random() * 3500, tt, 0.3, 0.05, d, { release: 0.3 }); }
        this.osc("sine", 300, t, 0.2, 0.3, d, { glideTo: 120 });
        break;
      case "buzz":
        for (let k = 0; k < 3; k++) this.osc("square", 165, t + k * 0.55, 0.38, 0.12, d, { attack: 0.01, release: 0.36 });
        break;
      case "ring":
        for (let k = 0; k < 2; k++) for (let j = 0; j < 10; j++) this.osc("sine", j % 2 ? 1000 : 800, t + k * 1.2 + j * 0.05, 0.05, 0.08, d, { release: 0.04 });
        break;
      case "tick": for (let k = 0; k < 3; k++) this.osc("sine", 1800, t + k * 0.5, 0.03, 0.3, d, { release: 0.03 }); break;
      case "pop": this.osc("sine", 500, t, 0.12, 0.25, d, { glideTo: 900, release: 0.1 }); break;
      case "blip": this.osc("triangle", 900, t, 0.08, 0.15, d, { release: 0.07 }); break;
      case "static": this.noiseHit(t, 0.9, 0.25, d, { type: "bandpass", f: 2500, q: 0.5 }); break;
      case "join": this.osc("sine", 660, t, 0.1, 0.15, d, { release: 0.1 }); this.osc("sine", 990, t + 0.08, 0.15, 0.12, d, { release: 0.14 }); break;
      case "cut": this.setMusic("silence"); break;
    }
  }

  // ---------- voice-over ----------
  stopSpeech() {
    this.speakToken++;
    if (this.current) { this.current.pause(); this.current = null; }
    if ("speechSynthesis" in window) speechSynthesis.cancel();
    this.duck(false);
  }
  private duck(on: boolean) {
    if (!this.ctx) return;
    const n = this.ctx.currentTime, g = this.music.gain;
    g.cancelScheduledValues(n); g.setValueAtTime(g.value, n); g.linearRampToValueAtTime(on ? this.volume.music * 0.35 : this.volume.music, n + 0.4);
  }
  private webVoice(speaker: string): SpeechSynthesisVoice | null {
    const list = speechSynthesis.getVoices().filter((v) => v.lang.startsWith("en"));
    const want = VOICES[speaker]?.web || VOICES.narrator.web;
    for (const w of want) { const v = list.find((x) => x.name.includes(w) && /Natural|Online/.test(x.name)) || list.find((x) => x.name.includes(w)); if (v) return v; }
    return list[0] || null;
  }
  private playSeg(seg: { speaker: string; text: string }, token: number): Promise<void> {
    return new Promise((resolve) => {
      if (token !== this.speakToken) return resolve();
      const file = voFile(seg);
      const maxMs = 2500 + seg.text.length * 110;
      const done = () => { clearTimeout(timer); resolve(); };
      const timer = setTimeout(done, maxMs);
      if (this.manifest?.has(file)) {
        const a = new Audio("/vo/" + file); a.volume = this.volume.voice; this.current = a;
        a.onended = done; a.onerror = done; a.play().catch(done);
      } else if ("speechSynthesis" in window) {
        const u = new SpeechSynthesisUtterance(ttsText(seg)); const v = this.webVoice(seg.speaker);
        if (v) u.voice = v; u.rate = seg.speaker === "narrator" ? 0.92 : 1; u.pitch = seg.speaker === "sami" ? 0.9 : 1;
        u.onend = done; u.onerror = done; speechSynthesis.speak(u);
      } else done();
    });
  }
  /** Speak a beat (narrator + character voices). Resolves when finished or interrupted. */
  async speak(html: string, who?: string | null) {
    const token = ++this.speakToken;
    const segs = segments(html, who);
    if (!segs.length) return;
    this.duck(true);
    for (const s of segs) { if (token !== this.speakToken) return; await this.playSeg(s, token); }
    if (token === this.speakToken) this.duck(false);
  }
}

export const audio = new Engine();
