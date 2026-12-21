/* 97.3 — loop.html audio engine (AudioWorklet), from LIVE / GranPad simplified.
 *
 * "r973-loop"  one looper over a mono take (vari-speed −2…+2, reverse below 0, region a…b) and a granular engine
 *              reading the same take: grains centred on the loop's playhead (or on a frozen point), Hann window,
 *              size, density, pitch (semitones), spray (position jitter + stereo spread). Output stereo.
 *              Messages in:  {buf: Float32Array} | {region: [a, b]} (samples) | {p: {...params}}
 *              Messages out: {ph, gs: [grain positions], fr} about 30 times a second (normalised 0…1 of the take).
 * "r973-cap"   records its input (1 or 2 channels) and posts Float32 blocks: {ch: [Float32Array…]}; {end: true}.
 *
 * Lessons carried over from LIVE: grain voices are allocated, never cut (a full pool skips a grain); the loop seam is
 * declicked; every position is wrapped into the region, also after the region moves; output guarded against NaN.
 */
"use strict";
const WN = 2048;
const HANN = new Float32Array(WN + 1);
for (let i = 0; i <= WN; i++) HANN[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / WN);

class R973Loop extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buf = null; this.n = 0; this.a = 0; this.b = 0; this.ph = 0; this.fpos = 0;
    this.p = { play: false, rate: 1, mix: 0.35, size: 0.12, dens: 14, pitch: 0, spray: 0.15, freeze: false, vol: 0.8 };
    this.s = { rate: 1, dry: 0, wet: 0, out: 0 };
    this.grains = []; this.MAXG = 48; this.next = 0; this.rep = 0;
    this.tl = new Float32Array(128); this.tr = new Float32Array(128);
    this.gd = new Float32Array(128); this.gw = new Float32Array(128); this.go = new Float32Array(128);
    this.port.onmessage = (e) => this.msg(e.data);
  }
  wrap(x) { const a = this.a, L = this.b - this.a; return a + (((x - a) % L) + L) % L; }
  msg(d) {
    if (d.buf) {
      this.buf = d.buf; this.n = d.buf.length; this.a = 0; this.b = this.n; this.ph = 0; this.fpos = 0;
      this.grains.length = 0; this.s.out = 0;
    }
    if (d.region && this.buf) {
      let a = Math.max(0, Math.min(this.n - 2, Math.floor(d.region[0])));
      let b = Math.max(a + 2, Math.min(this.n, Math.floor(d.region[1])));
      this.a = a; this.b = b;
      this.ph = this.wrap(this.ph); this.fpos = this.wrap(this.fpos);
      for (const g of this.grains) g.pos = this.wrap(g.pos);
    }
    if (d.p) {
      if (d.p.freeze && !this.p.freeze) this.fpos = this.ph;
      Object.assign(this.p, d.p);
    }
  }
  spawn(offset) {
    const p = this.p, sr = sampleRate, L = this.b - this.a;
    if (L < 32 || this.grains.length >= this.MAXG) return;
    const center = p.freeze ? this.fpos : this.ph;
    const sp = p.spray * p.spray;
    const off = (Math.random() * 2 - 1) * sp * Math.min(L * 0.5, 3 * sr);
    const len = Math.max(64, Math.floor(p.size * sr * (0.85 + 0.3 * Math.random())));
    const dir = this.s.rate < 0 ? -1 : 1;
    const inc = Math.pow(2, p.pitch / 12) * dir;
    const pos = this.wrap(center + off - len * inc * 0.5);           // the grain is centred on its point
    const pan = (Math.random() * 2 - 1) * (0.25 + 0.7 * p.spray);
    const th = (pan + 1) * Math.PI / 4;
    const amp = 1.15 / Math.sqrt(Math.max(1, p.dens * p.size));      // overlapping grains add up: keep the cloud level
    this.grains.push({ pos, inc, len, t: 0, d: offset, gl: Math.cos(th) * Math.SQRT2 * amp, gr: Math.sin(th) * Math.SQRT2 * amp });
  }
  process(inputs, outputs) {
    const out = outputs[0], OL = out[0], OR = out[1] || out[0], N = OL.length;
    if (!this.buf) { OL.fill(0); if (OR !== OL) OR.fill(0); return true; }
    const p = this.p, s = this.s, buf = this.buf, sr = sampleRate;
    const a = this.a, b = this.b, L = b - a;
    const kF = 1 - Math.exp(-1 / (0.02 * sr)), kR = 1 - Math.exp(-1 / (0.06 * sr)), kX = 1 - Math.exp(-1 / (0.08 * sr));
    const tOut = p.play ? p.vol : 0;
    const g = p.freeze ? 1 : p.mix;
    const tDry = p.freeze ? 0 : Math.cos(g * Math.PI / 2), tWet = Math.sin(g * Math.PI / 2);
    const FADE = Math.max(8, Math.min(0.004 * sr, L / 4));
    const tl = this.tl, tr = this.tr, gd = this.gd, gw = this.gw, go = this.go;
    let ph = this.ph;

    // 1. the loop voice + per-sample gains
    for (let j = 0; j < N; j++) {
      s.out += (tOut - s.out) * kF; s.dry += (tDry - s.dry) * kX; s.wet += (tWet - s.wet) * kX;
      s.rate += (p.rate - s.rate) * kR;
      ph += s.rate;
      if (ph >= b) ph -= L; else if (ph < a) ph += L;
      if (ph >= b || ph < a) ph = this.wrap(ph);
      const i = ph | 0, f = ph - i; let i1 = i + 1; if (i1 >= b) i1 = a;
      const x = buf[i] + (buf[i1] - buf[i]) * f;
      const dd = Math.min(ph - a, b - ph);
      const fade = dd < FADE ? dd / FADE : 1;                         // declick the seam
      gd[j] = x * fade * s.dry; gw[j] = s.wet; go[j] = s.out;
      tl[j] = 0; tr[j] = 0;
    }
    this.ph = ph;

    // 2. grains (scheduled inside the block, Poisson-like spacing)
    if (s.out > 1e-4 || p.play) {
      while (this.next < N) {
        this.spawn(Math.max(0, Math.floor(this.next)));
        this.next += (sr / Math.max(0.5, p.dens)) * (0.6 + 0.8 * Math.random());
      }
      this.next -= N;
    }
    const gs = this.grains;
    for (let k = gs.length - 1; k >= 0; k--) {
      const gr = gs[k]; let j = gr.d; gr.d = 0;
      const step = WN / gr.len;
      for (; j < N; j++) {
        if (gr.t >= gr.len) break;
        const w = HANN[(gr.t * step) | 0];
        const q = gr.pos, i = q | 0, f = q - i; let i1 = i + 1; if (i1 >= b) i1 = a;
        const v = (buf[i] + (buf[i1] - buf[i]) * f) * w;
        tl[j] += v * gr.gl; tr[j] += v * gr.gr;
        gr.pos += gr.inc; if (gr.pos >= b) gr.pos -= L; else if (gr.pos < a) gr.pos += L;
        gr.t++;
      }
      if (gr.t >= gr.len) gs.splice(k, 1);
    }

    // 3. mix
    let bad = false;
    for (let j = 0; j < N; j++) {
      const l = (gd[j] + tl[j] * gw[j]) * go[j], r = (gd[j] + tr[j] * gw[j]) * go[j];
      if (!(l === l) || !(r === r) || Math.abs(l) > 64 || Math.abs(r) > 64) bad = true;
      OL[j] = l; if (OR !== OL) OR[j] = r;
    }
    if (bad) { OL.fill(0); if (OR !== OL) OR.fill(0); gs.length = 0; this.ph = a; s.rate = p.rate; }

    // 4. report to the page (~30/s)
    this.rep += N;
    if (this.rep >= sr / 30) {
      this.rep = 0;
      const n = this.n;
      this.port.postMessage({ ph: this.ph / n, fr: p.freeze ? this.fpos / n : -1, gs: gs.map((x) => x.pos / n), lv: s.out });
    }
    return true;
  }
}

class R973Cap extends AudioWorkletProcessor {
  constructor(o) {
    super();
    this.ch = (o && o.processorOptions && o.processorOptions.ch) || 2;
    this.on = false; this.B = 4096; this.k = 0; this.lv = 0; this.lc = 0;
    this.bufs = []; for (let c = 0; c < this.ch; c++) this.bufs.push(new Float32Array(this.B));
    this.port.onmessage = (e) => {
      if (e.data === "start") { this.on = true; this.k = 0; }
      else if (e.data === "stop") { this.flush(); this.on = false; this.port.postMessage({ end: true }); }
    };
  }
  flush() {
    if (!this.k) return;
    this.port.postMessage({ ch: this.bufs.map((x) => x.slice(0, this.k)) });
    this.k = 0;
  }
  process(inputs) {
    const inp = inputs[0] || [];
    const N = (inp[0] && inp[0].length) || 128;
    let sum = 0;
    for (let j = 0; j < N; j++) {
      for (let c = 0; c < this.ch; c++) {
        const src = inp[c] || inp[0];
        const v = src ? src[j] : 0;
        if (this.on) this.bufs[c][this.k] = v;
        if (c === 0) sum += v * v;
      }
      if (this.on && ++this.k >= this.B) this.flush();
    }
    this.lv = Math.max(this.lv * 0.9, Math.sqrt(sum / N));
    if (++this.lc >= 12) { this.lc = 0; this.port.postMessage({ lv: this.lv }); }
    return true;
  }
}

registerProcessor("r973-loop", R973Loop);
registerProcessor("r973-cap", R973Cap);
