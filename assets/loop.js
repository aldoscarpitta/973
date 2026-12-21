/* 97.3 — loop.html: record a sound (or pick a file), loop it, play it with grains, tape speed, filter, echo and
 * reverb, record your version, send both to the drop box (room "loop", kept apart from the radio's soundscape).
 *
 * Engine: assets/loop-worklet.js ("r973-loop", "r973-cap"). Effects after it are Web Audio nodes:
 *   engine → high-pass → low-pass → dry ─────────────┐
 *                               ├→ echo send → delay (feedback: low-pass, saturation, L/R swap) ─┤→ master → limiter → out
 *                               └→ reverb send → convolver (synthetic room) ──────────────────────┘          └→ capture
 * Sends (assets/send.js protocol): <kind>-<id>-versione.wav (stereo, 16 bit) and, if ticked, <kind>-<id>-originale.wav
 * (the take as recorded, mono, 16 bit), same meta.submission; meta.settings = the controls at start and end.
 */
(function () {
  "use strict";
  var S = window.R973S, OPEN = S.OPEN, MAX = S.MAX;
  var CFG = window.R973_LOOP || {};
  var KIND = CFG.kind || "loop", ROOM = CFG.room || KIND, TAKE_S = CFG.take_s || 30, VER_S = CFG.version_s || 45;
  var $ = function (id) { return document.getElementById(id); };

  /* ---------- controls ---------- */
  function lin(a, b) { return { to: function (x) { return a + (b - a) * x; }, from: function (v) { return (v - a) / (b - a); } }; }
  function lg(a, b) { return { to: function (x) { return a * Math.pow(b / a, x); }, from: function (v) { return Math.log(v / a) / Math.log(b / a); } }; }
  function pct(v) { return Math.round(v * 100) + "%"; }
  var KN = [
    { k: "mix", g: "grani", label: "quantità di grani", m: lin(0, 1), def: 0.35, fmt: pct },
    { k: "dens", g: "grani", label: "densità", m: lg(2, 60), def: 14, fmt: function (v) { return Math.round(v) + " al secondo"; } },
    { k: "spray", g: "grani", label: "dispersione", m: lin(0, 1), def: 0.15, fmt: pct },
    { k: "rate", g: "nastro", label: "velocità", m: lin(-2, 2), def: 1, snap: [-1, -0.5, 0.5, 1, 2, -2, 0],
      fmt: function (v) { return v === 0 ? "ferma" : (v < 0 ? "indietro ×" : "×") + Math.abs(v).toFixed(2); } },
    { k: "tone", g: "nastro", label: "filtro", m: lin(-1, 1), def: 0, snap: [0],
      fmt: function (v) { return v === 0 ? "aperto" : v < 0 ? "scuro " + Math.round(-v * 100) + "%" : "chiaro " + Math.round(v * 100) + "%"; } },
    { k: "echo", g: "spazio", label: "eco", m: lin(0, 1), def: 0, fmt: pct },
    { k: "time", g: "spazio", label: "tempo dell’eco", m: lg(0.05, 1.5), def: 0.38, fmt: function (v) { return Math.round(v * 1000) + " ms"; } },
    { k: "fb", g: "spazio", label: "ripetizioni", m: lin(0, 0.95), def: 0.45, fmt: function (v) { return Math.round(v / 0.95 * 100) + "%"; } },
    { k: "verb", g: "spazio", label: "riverbero", m: lin(0, 1), def: 0.2, fmt: pct },
    { k: "vol", g: "volume", label: "volume", m: lin(0, 1), def: 0.8, fmt: pct }
  ];
  var DEF = { size: 0.12, pitch: 0, freeze: false, hold: false };
  var st = {};                                   // current values
  function defaults() { KN.forEach(function (c) { st[c.k] = c.def; }); Object.assign(st, DEF); }
  defaults();
  var inputs = {};

  /* ---------- audio ---------- */
  var ctx = null, eng = null, cap = null, ready = null, N = {}, playing = false;
  var take = null, takeSrc = "", takeName = "", region = [0, 0], view = { ph: -1, fr: -1, gs: [] };

  function ensureAudio() {
    if (ready) return ready;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC || !window.AudioWorkletNode) { $("nosupport").hidden = false; return Promise.reject(new Error("nosupport")); }
    ctx = new AC({ latencyHint: "interactive" });
    ready = ctx.audioWorklet.addModule("assets/loop-worklet.js").then(build).catch(function (e) {
      $("nosupport").hidden = false; ready = null; throw e;
    });
    return ready;
  }
  function build() {
    eng = new AudioWorkletNode(ctx, "r973-loop", { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
    eng.port.onmessage = function (e) { view = e.data; };
    var hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 10; hp.Q.value = 0.7;
    var lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 20000; lp.Q.value = 0.7;
    var master = ctx.createGain();
    var dSend = ctx.createGain(), dly = ctx.createDelay(2.0), fbLp = ctx.createBiquadFilter(), sat = ctx.createWaveShaper(),
        fb = ctx.createGain(), split = ctx.createChannelSplitter(2), merge = ctx.createChannelMerger(2), dOut = ctx.createGain();
    fbLp.type = "lowpass"; fbLp.frequency.value = 3200; fbLp.Q.value = 0.5;
    var curve = new Float32Array(1025);
    for (var i = 0; i <= 1024; i++) curve[i] = Math.tanh(i / 512 - 1);   // slope 1 at rest, below 1 when loud: the loop gain never exceeds the feedback
    sat.curve = curve;
    dSend.connect(dly); dly.connect(dOut); dly.connect(fbLp); fbLp.connect(sat); sat.connect(fb); fb.connect(split);
    split.connect(merge, 0, 1); split.connect(merge, 1, 0); merge.connect(dly);           // left ⇄ right on every repeat
    var rSend = ctx.createGain(), conv = ctx.createConvolver(), rOut = ctx.createGain();
    conv.normalize = true; conv.buffer = room(3.4);
    rSend.connect(conv); conv.connect(rOut); rOut.gain.value = 0.9;
    var lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -4; lim.knee.value = 3; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.15;
    eng.connect(hp); hp.connect(lp);
    lp.connect(master); lp.connect(dSend); lp.connect(rSend);
    dOut.connect(master); dOut.connect(rSend); rOut.connect(master);
    var clip = ctx.createWaveShaper(), cc = new Float32Array(2049);      // after the limiter: rounds off its overshoots
    for (i = 0; i <= 2048; i++) { var u = i / 1024 - 1, a = Math.abs(u); cc[i] = Math.sign(u) * (a < 0.75 ? a : 0.75 + 0.235 * Math.tanh((a - 0.75) / 0.235)); }
    clip.curve = cc;
    master.connect(lim); lim.connect(clip); clip.connect(ctx.destination);
    cap = new AudioWorkletNode(ctx, "r973-cap", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2],
      channelCount: 2, channelCountMode: "explicit", processorOptions: { ch: 2 } });
    var mute = ctx.createGain(); mute.gain.value = 0;
    clip.connect(cap); cap.connect(mute); mute.connect(ctx.destination);
    N = { hp: hp, lp: lp, dSend: dSend, dly: dly, fb: fb, rSend: rSend, master: master };
    applyAll(true);
  }
  function room(sec) {                            // synthetic hall: noise, 60 dB decay in sec, highs die first
    var sr = ctx.sampleRate, n = Math.floor(sec * sr), pre = Math.floor(0.012 * sr), b = ctx.createBuffer(2, n, sr);
    for (var c = 0; c < 2; c++) {
      var d = b.getChannelData(c), y = 0;
      for (var i = pre; i < n; i++) {
        var t = (i - pre) / sr, k = 0.85 - 0.7 * Math.min(1, t / sec);
        y += ((Math.random() * 2 - 1) - y) * k;
        d[i] = y * Math.exp(-6.9 * t / sec);
      }
    }
    return b;
  }
  function set(param, v, tc) { param.setTargetAtTime(v, ctx.currentTime, tc || 0.03); }
  function applyAll(now) {
    if (!eng) return;
    eng.port.postMessage({ p: { play: playing, rate: st.rate, mix: st.mix, size: st.size, dens: st.dens, pitch: st.pitch,
      spray: st.spray, freeze: st.freeze, vol: st.vol } });
    var t = st.tone, tc = now ? 0.005 : 0.03;
    set(N.lp.frequency, t < 0 ? 20000 * Math.pow(150 / 20000, -t) : 20000, tc);
    set(N.hp.frequency, t > 0 ? 20 * Math.pow(4000 / 20, t) : 10, tc);
    set(N.dSend.gain, st.hold ? 0 : st.echo, tc);
    set(N.fb.gain, st.hold ? 1 : st.fb, tc);
    set(N.dly.delayTime, st.time, now ? 0.005 : 0.12);                 // slow: a change glides like tape
    set(N.rSend.gain, st.verb * 0.8, tc);
  }

  /* ---------- 1. the take ---------- */
  var mic = null, micCap = null, micChunks = [], micT0 = 0, micTick = 0, recTake = false;
  function setStatus(id, cls, t) { S.setStatus($(id), cls, t); }
  function clock(s) { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ":" + ("0" + s % 60).slice(-2); }
  function micError(err) {
    var n = err && err.name || "errore";
    var msg = {
      NotAllowedError: "Il microfono è bloccato. Consenti l’accesso dall’icona nella barra degli indirizzi; su Mac controlla anche Impostazioni di Sistema → Privacy e sicurezza → Microfono.",
      SecurityError: "Il browser blocca il microfono su questa pagina. Apri il sito da https://973.live.",
      NotFoundError: "Nessun microfono trovato su questo dispositivo.",
      NotReadableError: "Il microfono è occupato da un’altra app. Chiudila e riprova."
    }[n] || "Il microfono non parte.";
    setStatus("s1status", "err", msg + " (" + n + ")");
  }
  function session(type) { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch (e) {} }
  function startTake() {
    if (!window.isSecureContext || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setStatus("s1status", "err", "Qui il microfono non è disponibile: scegli un file, oppure apri la pagina da https://973.live."); return;
    }
    var btn = $("takebtn"); btn.disabled = true;
    ensureAudio().then(function () {
      stopPlay(); session("play-and-record");
      return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    }).then(function (s) {
      return ctx.resume().then(function () { return s; });
    }).then(function (s) {
      mic = s; micChunks = [];
      var src = ctx.createMediaStreamSource(s);
      micCap = new AudioWorkletNode(ctx, "r973-cap", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1],
        channelCount: 1, channelCountMode: "explicit", processorOptions: { ch: 1 } });
      var mute = ctx.createGain(); mute.gain.value = 0;
      src.connect(micCap); micCap.connect(mute); mute.connect(ctx.destination);
      micCap.port.onmessage = function (e) {
        var d = e.data;
        if (d.lv != null) btn.style.setProperty("--lvl", Math.max(0, Math.min(1, (20 * Math.log10(d.lv + 1e-9) + 55) / 50)).toFixed(3));
        if (d.ch) micChunks.push(d.ch[0]);
        if (d.end) endTake(src, mute);
      };
      micCap.port.postMessage("start");
      s.getAudioTracks().forEach(function (t) { t.addEventListener("ended", stopTake); });
      recTake = true; micT0 = Date.now(); btn.classList.add("on"); btn.setAttribute("aria-pressed", "true"); btn.disabled = false;
      setStatus("s1status", "", "");
      lbl("takelbl", "tocca per fermare", "0:00");
      micTick = setInterval(function () {
        var el = (Date.now() - micT0) / 1000;
        lbl("takelbl", "tocca per fermare", clock(el) + " / " + clock(TAKE_S));
        if (el >= TAKE_S) stopTake();
      }, 200);
    }).catch(function (err) {
      btn.disabled = false; session("playback");
      if (err && err.message === "nosupport") return;
      micError(err);
    });
  }
  function stopTake() {
    if (!recTake) return;
    recTake = false; clearInterval(micTick);
    if (micCap) micCap.port.postMessage("stop");
  }
  function endTake(src, mute) {
    try { src.disconnect(); micCap.disconnect(); mute.disconnect(); } catch (e) {}
    if (mic) mic.getTracks().forEach(function (t) { t.stop(); });
    mic = null; micCap = null; session("playback");
    var btn = $("takebtn"); btn.classList.remove("on"); btn.setAttribute("aria-pressed", "false"); btn.style.setProperty("--lvl", 0);
    lbl("takelbl", "tocca per", "registrare di nuovo", true);
    var n = 0; micChunks.forEach(function (c) { n += c.length; });
    var d = new Float32Array(Math.min(n, Math.floor(TAKE_S * ctx.sampleRate))), o = 0;
    micChunks.forEach(function (c) { if (o < d.length) { d.set(c.subarray(0, d.length - o), o); o += c.length; } });
    micChunks = [];
    useTake(d, "microfono", "");
  }
  function lbl(id, a, b, small) {
    var el = $(id); el.innerHTML = "";
    var s = document.createElement("span"); s.textContent = a; el.appendChild(s);
    if (b) { var t = document.createElement("span"); t.className = small ? "" : "t"; t.textContent = b; if (small) el.appendChild(document.createElement("br")); el.appendChild(t); }
  }
  function loadFile(f) {
    if (!f) return;
    setStatus("s1status", "work", "apro il file…");
    ensureAudio().then(function () { return f.arrayBuffer(); }).then(function (ab) {
      return new Promise(function (res, rej) { ctx.decodeAudioData(ab, res, rej); });
    }).then(function (b) {
      var n = Math.min(b.length, Math.floor(TAKE_S * b.sampleRate)), d = new Float32Array(n);
      for (var c = 0; c < b.numberOfChannels; c++) { var x = b.getChannelData(c); for (var i = 0; i < n; i++) d[i] += x[i] / b.numberOfChannels; }
      useTake(d, "file", f.name);
      if (b.length > n) setStatus("s1status", "work", "Il file è più lungo di " + TAKE_S + " secondi: uso i primi " + TAKE_S + ".");
    }).catch(function (e) {
      if (e && e.message === "nosupport") return;
      setStatus("s1status", "err", "Questo file non si apre qui (" + (f.name || "file") + "). Prova un mp3, un wav o un m4a.");
    });
  }
  function useTake(d, src, name) {
    var pk = 0; for (var i = 0; i < d.length; i++) { var a = Math.abs(d[i]); if (a > pk) pk = a; }
    if (d.length < ctx.sampleRate * 0.2) { setStatus("s1status", "err", "Troppo corto: registra almeno mezzo secondo."); return; }
    if (pk < 1e-4) { setStatus("s1status", "err", "Non si sente niente: controlla il microfono e riprova."); return; }
    take = d; takeSrc = src; takeName = name;
    var g = Math.min(16, 0.89 / pk), play = new Float32Array(d.length);     // played at a steady level; sent as recorded
    for (i = 0; i < d.length; i++) play[i] = d[i] * g;
    var th = pk * 0.01, a0 = 0, b0 = d.length;                              // start the loop where the sound starts
    while (a0 < d.length && Math.abs(d[a0]) < th) a0++;
    while (b0 > a0 && Math.abs(d[b0 - 1]) < th) b0--;
    var m = Math.floor(0.02 * ctx.sampleRate);
    a0 = Math.max(0, a0 - m); b0 = Math.min(d.length, b0 + m);
    if (b0 - a0 < 0.1 * ctx.sampleRate) { a0 = 0; b0 = d.length; }
    region = [a0, b0];
    peaksDirty = true;
    eng.port.postMessage({ buf: play }, [play.buffer]);
    eng.port.postMessage({ region: region });
    setStatus("s1status", "ok", (src === "file" ? "File caricato" : "Registrato") + ": " + (d.length / ctx.sampleRate).toFixed(1) + " s.");
    ["s2", "s3", "s4"].forEach(function (id) { $(id).hidden = false; });
    sizeCanvases();
    startPlay();
  }

  /* ---------- 2. play ---------- */
  var lock = null;
  function wake(on) {
    if (on && "wakeLock" in navigator && !lock) navigator.wakeLock.request("screen").then(function (l) { lock = l; l.addEventListener("release", function () { lock = null; }); }, function () {});
    if (!on && lock) { try { lock.release(); } catch (e) {} lock = null; }
  }
  function startPlay() {
    if (!take) return;
    ctx.resume(); playing = true; applyAll(); wake(true);
    var b = $("play"); b.setAttribute("aria-pressed", "true"); b.textContent = "ferma";
    loop();
  }
  function stopPlay() {
    if (!eng) return;
    if (recVer) stopVer();
    playing = false; applyAll(); wake(false);
    var b = $("play"); b.setAttribute("aria-pressed", "false"); b.textContent = "suona";
  }
  function toggle(id, k) {
    st[k] = !st[k]; $(id).setAttribute("aria-pressed", String(st[k])); applyAll();
  }
  function dice() {
    function r(a, b) { return a + Math.random() * (b - a); }
    function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
    st.mix = r(0.3, 1); st.dens = Math.round(r(4, 40)); st.spray = r(0, 0.7);
    st.size = Math.exp(r(Math.log(0.03), Math.log(0.6))); st.pitch = pick([-12, -7, -5, 0, 0, 5, 7, 12]);
    st.rate = pick([1, 1, 0.5, -1, -0.5, 2, 0.75]); st.tone = Math.random() < 0.5 ? 0 : r(-0.6, 0.35);
    st.echo = Math.random() < 0.4 ? 0 : r(0.15, 0.6); st.time = Math.exp(r(Math.log(0.08), Math.log(0.9))); st.fb = r(0.2, 0.7);
    st.verb = r(0.1, 0.65);
    syncUI(); applyAll();
  }
  function resetAll() {
    var vol = st.vol; defaults(); st.vol = vol;
    $("freeze").setAttribute("aria-pressed", "false"); $("hold").setAttribute("aria-pressed", "false");
    syncUI(); applyAll();
  }
  function buildKnobs() {
    var box = $("knobs"), groups = {};
    KN.forEach(function (c) {
      if (!groups[c.g]) { var g = document.createElement("div"); g.className = "grp"; var h = document.createElement("p"); h.className = "glbl"; h.textContent = c.g;
        if (c.g !== "volume") g.appendChild(h); box.appendChild(g); groups[c.g] = g; }
      var l = document.createElement("label"); l.className = "kn";
      var top = document.createElement("span"); top.className = "kt";
      var nm = document.createElement("b"); nm.textContent = c.label; var val = document.createElement("i");
      top.appendChild(nm); top.appendChild(val);
      var inp = document.createElement("input"); inp.type = "range"; inp.min = 0; inp.max = 1000; inp.step = 1;
      inp.setAttribute("aria-label", c.label);
      inp.addEventListener("input", function () {
        var v = c.m.to(inp.value / 1000);
        if (c.snap) c.snap.forEach(function (s) { if (Math.abs(c.m.from(v) - c.m.from(s)) < 0.018) v = s; });
        st[c.k] = v; val.textContent = c.fmt(v); applyAll();
      });
      l.appendChild(top); l.appendChild(inp); groups[c.g].appendChild(l);
      inputs[c.k] = { inp: inp, val: val, c: c };
    });
    syncUI();
  }
  function syncUI() {
    Object.keys(inputs).forEach(function (k) {
      var o = inputs[k]; o.inp.value = Math.round(Math.max(0, Math.min(1, o.c.m.from(st[k]))) * 1000); o.val.textContent = o.c.fmt(st[k]);
    });
    padText(); drawPad();
  }

  /* ---------- the grain pad: x = grain length (20 ms … 1 s), y = pitch (−12 … +12 semitones) ---------- */
  var SZ = lg(0.02, 1), pad, pctx, trail = [];
  function padText() {
    $("padval").textContent = Math.round(st.size * 1000) + " ms · " + (st.pitch > 0 ? "+" : "") + st.pitch + " semitoni";
    if (pad) pad.setAttribute("aria-valuetext", $("padval").textContent);
  }
  function padSet(x, y) {
    x = Math.max(0, Math.min(1, x)); y = Math.max(0, Math.min(1, y));
    st.size = SZ.to(x); st.pitch = Math.round((0.5 - y) * 24);
    trail.push([x, y, Date.now()]); if (trail.length > 40) trail.shift();
    padText(); applyAll(); drawPad();
  }
  function drawPad() {
    if (!pctx) return;
    var w = pad.width, h = pad.height, dpr = window.devicePixelRatio || 1;
    pctx.clearRect(0, 0, w, h);
    pctx.fillStyle = "rgba(17,6,4,.9)"; pctx.fillRect(0, 0, w, h);
    for (var s = -12; s <= 12; s++) {
      var y = (0.5 - s / 24) * h;
      pctx.fillStyle = s === 0 ? "rgba(201,54,26,.55)" : (s % 12 === 0 || Math.abs(s) === 7 || Math.abs(s) === 5) ? "rgba(143,34,14,.5)" : "rgba(77,19,8,.45)";
      pctx.fillRect(0, Math.round(y), w, s === 0 ? 2 * dpr : dpr);
    }
    var now = Date.now();
    trail = trail.filter(function (t) { return now - t[2] < 1500; });
    trail.forEach(function (t) {
      var a = 1 - (now - t[2]) / 1500;
      pctx.fillStyle = "rgba(240,74,36," + (a * 0.35).toFixed(3) + ")";
      pctx.beginPath(); pctx.arc(t[0] * w, t[1] * h, 5 * dpr, 0, 7); pctx.fill();
    });
    var cx = SZ.from(st.size) * w, cy = (0.5 - st.pitch / 24) * h;
    pctx.strokeStyle = "rgba(255,122,77,.9)"; pctx.lineWidth = 1.5 * dpr;
    pctx.beginPath(); pctx.arc(cx, cy, 15 * dpr, 0, 7); pctx.stroke();
    pctx.fillStyle = "#f04a24"; pctx.beginPath(); pctx.arc(cx, cy, 7 * dpr, 0, 7); pctx.fill();
  }
  function padEvents() {
    pad = $("pad"); pctx = pad.getContext("2d");
    var down = false;
    function at(e) { var r = pad.getBoundingClientRect(); padSet((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); }
    pad.addEventListener("pointerdown", function (e) { down = true; try { pad.setPointerCapture(e.pointerId); } catch (x) {} at(e); e.preventDefault(); });
    pad.addEventListener("pointermove", function (e) { if (down) at(e); });
    ["pointerup", "pointercancel"].forEach(function (t) { pad.addEventListener(t, function () { down = false; }); });
    pad.addEventListener("keydown", function (e) {
      var x = SZ.from(st.size), y = 0.5 - st.pitch / 24, d = { ArrowLeft: [-0.03, 0], ArrowRight: [0.03, 0], ArrowUp: [0, -1 / 24], ArrowDown: [0, 1 / 24] }[e.key];
      if (d) { e.preventDefault(); padSet(x + d[0], y + d[1]); }
    });
  }

  /* ---------- waveform: region handles, playhead, grains ---------- */
  var wave, wctx, peaks = null, peaksDirty = true, drag = -1;
  function sizeCanvases() {
    var dpr = window.devicePixelRatio || 1;
    [wave, pad].forEach(function (c) {
      var r = c.getBoundingClientRect(); if (!r.width) return;
      c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr);
    });
    peaksDirty = true; drawPad(); drawWave();
  }
  function makePeaks() {
    var w = wave.width, n = take.length; peaks = new Float32Array(w);
    var pk = 0; for (var i = 0; i < n; i++) if (Math.abs(take[i]) > pk) pk = Math.abs(take[i]);
    for (var x = 0; x < w; x++) {
      var a = Math.floor(x * n / w), b = Math.max(a + 1, Math.floor((x + 1) * n / w)), m = 0;
      for (i = a; i < b; i++) { var v = Math.abs(take[i]); if (v > m) m = v; }
      peaks[x] = m / (pk || 1);
    }
    peaksDirty = false;
  }
  function drawWave() {
    if (!wctx || !take || !wave.width) return;
    if (peaksDirty) makePeaks();
    var w = wave.width, h = wave.height, n = take.length, dpr = window.devicePixelRatio || 1, mid = h / 2;
    var xa = region[0] / n * w, xb = region[1] / n * w;
    wctx.clearRect(0, 0, w, h);
    wctx.fillStyle = "rgba(17,6,4,.9)"; wctx.fillRect(0, 0, w, h);
    wctx.fillStyle = "rgba(77,19,8,.55)"; wctx.fillRect(xa, 0, xb - xa, h);
    for (var x = 0; x < w; x++) {
      var v = peaks[x] * (h * 0.44);
      wctx.fillStyle = x >= xa && x <= xb ? "#c9361a" : "#4d1308";
      wctx.fillRect(x, mid - v, 1, Math.max(1, v * 2));
    }
    wctx.fillStyle = "#ff7a4d";
    (view.gs || []).forEach(function (g) {
      var gx = g * w, gy = mid + (((g * 7919) % 1) - 0.5) * h * 0.6;
      wctx.globalAlpha = 0.9; wctx.beginPath(); wctx.arc(gx, gy, 3.6 * dpr, 0, 7); wctx.fill();
    });
    wctx.globalAlpha = 1;
    if (view.fr >= 0) { wctx.fillStyle = "#8fd3ff"; wctx.fillRect(view.fr * w - dpr, 0, 2 * dpr, h); }
    if (playing && view.ph >= 0) { wctx.fillStyle = "#f1b8a6"; wctx.fillRect(view.ph * w - dpr / 2, 0, dpr, h); }
    [xa, xb].forEach(function (hx, k) {
      wctx.fillStyle = "#f04a24"; wctx.fillRect(hx - dpr, 0, 2 * dpr, h);
      wctx.beginPath(); var y0 = k ? h : 0, s = k ? -1 : 1;
      wctx.moveTo(hx, y0); wctx.lineTo(hx + (k ? -12 : 12) * dpr, y0); wctx.lineTo(hx, y0 + s * 16 * dpr); wctx.closePath(); wctx.fill();
    });
  }
  function waveEvents() {
    wave = $("wave"); wctx = wave.getContext("2d");
    function sx(e) { var r = wave.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * take.length; }
    wave.addEventListener("pointerdown", function (e) {
      if (!take) return;
      var s = sx(e); drag = Math.abs(s - region[0]) <= Math.abs(s - region[1]) ? 0 : 1;
      try { wave.setPointerCapture(e.pointerId); } catch (x) {} move(s); e.preventDefault();
    });
    wave.addEventListener("pointermove", function (e) { if (drag >= 0) move(sx(e)); });
    ["pointerup", "pointercancel"].forEach(function (t) { wave.addEventListener(t, function () { drag = -1; }); });
    function move(s) {
      var minL = Math.floor(0.05 * ctx.sampleRate);
      if (drag === 0) region[0] = Math.max(0, Math.min(Math.floor(s), region[1] - minL));
      else region[1] = Math.min(take.length, Math.max(Math.floor(s), region[0] + minL));
      eng.port.postMessage({ region: region }); drawWave();
    }
  }
  var raf = 0;
  function loop() {
    cancelAnimationFrame(raf);
    (function f() { drawWave(); if (trail.length) drawPad(); if (playing || trail.length) raf = requestAnimationFrame(f); })();
  }

  /* ---------- 3. your version ---------- */
  var recVer = false, verChunks = null, verT0 = 0, verTick = 0, ver = null, verUrl = "", verDur = 0, verSet = null, sent = false;
  function verMax() { return Math.min(VER_S, Math.floor(9e6 / (ctx.sampleRate * 4))); }
  function snapshot() {
    var o = {}; Object.keys(st).forEach(function (k) { o[k] = typeof st[k] === "number" ? Math.round(st[k] * 1000) / 1000 : st[k]; });
    o.region_s = [Math.round(region[0] / ctx.sampleRate * 1000) / 1000, Math.round(region[1] / ctx.sampleRate * 1000) / 1000];
    return o;
  }
  function startVer() {
    if (!take) return;
    if (ver && !sent && !confirm("Cancellare la versione registrata e farne una nuova?")) return;
    clearVer();
    if (!playing) startPlay();
    verChunks = [[], []]; verSet = { inizio: snapshot() };
    cap.port.onmessage = function (e) {
      var d = e.data;
      if (d.ch && verChunks) { verChunks[0].push(d.ch[0]); verChunks[1].push(d.ch[1]); }
      if (d.end) endVer();
    };
    cap.port.postMessage("start");
    recVer = true; verT0 = Date.now();
    var b = $("verbtn"); b.classList.add("on"); b.setAttribute("aria-pressed", "true");
    var mx = verMax();
    lbl("verlbl", "ferma", "0:00");
    verTick = setInterval(function () {
      var el = (Date.now() - verT0) / 1000; lbl("verlbl", "ferma", clock(el) + " / " + clock(mx));
      if (el >= mx) stopVer();
    }, 200);
  }
  function stopVer() {
    if (!recVer) return;
    recVer = false; clearInterval(verTick); cap.port.postMessage("stop");
    var b = $("verbtn"); b.classList.remove("on"); b.setAttribute("aria-pressed", "false");
    lbl("verlbl", "registra", "di nuovo", true);
  }
  function endVer() {
    if (!verChunks) return;
    var sr = ctx.sampleRate, max = verMax() * sr, ch = verChunks.map(function (list) {
      var n = 0; list.forEach(function (c) { n += c.length; }); n = Math.min(n, max);
      var d = new Float32Array(n), o = 0; list.forEach(function (c) { if (o < n) { d.set(c.subarray(0, n - o), o); o += c.length; } });
      return d;
    });
    verChunks = null;
    var n = ch[0].length;
    if (n < sr * 0.5) { setStatus("sendstatus", "err", "Troppo corta: registra almeno un secondo."); return; }
    var f = Math.min(n >> 1, Math.floor(0.015 * sr));                     // no click at the edges
    for (var i = 0; i < f; i++) { var g = i / f; ch[0][i] *= g; ch[1][i] *= g; ch[0][n - 1 - i] *= g; ch[1][n - 1 - i] *= g; }
    verSet.fine = snapshot();
    ver = wav(ch, sr); verDur = n / sr; sent = false;
    verUrl = URL.createObjectURL(ver); $("veraudio").src = verUrl; $("vertake").hidden = false;
    setStatus("sendstatus", "", ""); canSend();
  }
  function clearVer() {
    ver = null; sent = false; verDur = 0; if (verUrl) URL.revokeObjectURL(verUrl); verUrl = "";
    $("vertake").hidden = true; $("veraudio").removeAttribute("src"); canSend();
  }
  function wav(chs, sr) {
    var nc = chs.length, n = chs[0].length, buf = new ArrayBuffer(44 + n * nc * 2), v = new DataView(buf);
    function str(o, s) { for (var i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); }
    str(0, "RIFF"); v.setUint32(4, 36 + n * nc * 2, true); str(8, "WAVE"); str(12, "fmt "); v.setUint32(16, 16, true);
    v.setUint16(20, 1, true); v.setUint16(22, nc, true); v.setUint32(24, sr, true); v.setUint32(28, sr * nc * 2, true);
    v.setUint16(32, nc * 2, true); v.setUint16(34, 16, true); str(36, "data"); v.setUint32(40, n * nc * 2, true);
    var o = 44;
    for (var i = 0; i < n; i++) for (var c = 0; c < nc; c++) {
      var x = Math.max(-1, Math.min(1, chs[c][i])); v.setInt16(o, x < 0 ? x * 32768 : x * 32767, true); o += 2;
    }
    return new Blob([buf], { type: "audio/wav" });
  }

  /* ---------- 4. send ---------- */
  var busy = 0;
  function canSend() { $("send").disabled = !(ver && OPEN && $("ok").checked && !sent && !busy); }
  function fields() {
    var o = {};
    Array.prototype.forEach.call(document.querySelectorAll("#s4 [data-meta]"), function (el) { o[el.getAttribute("data-meta")] = String(el.value || "").trim(); });
    return o;
  }
  function send() {
    if (!ver || busy) return;
    var sub = KIND + "-" + S.rid(), files = [{ part: "versione", blob: ver, dur: verDur }];
    if ($("orig").checked && take) files.push({ part: "originale", blob: wav([take], ctx.sampleRate), dur: take.length / ctx.sampleRate });
    var big = files.filter(function (f) { return f.blob.size > MAX; });
    if (big.length) { setStatus("sendstatus", "err", "Il file supera " + (S.C.MAX_MB || 25) + " MB: registra una versione più breve."); return; }
    busy++; canSend(); setStatus("sendstatus", "work", "invio in corso, non chiudere la pagina…"); S.bar($("sendbar"), 0.1);
    var meta0 = Object.assign(fields(), { kind: KIND, invito: KIND, submission: sub, fonte: takeSrc, file_originale: takeName,
      impostazioni: JSON.stringify(verSet), page: "radio973-loop-1" });
    var done = 0, chain = Promise.resolve();
    files.forEach(function (f) {
      chain = chain.then(function () { return S.b64(f.blob); }).then(function (data) {
        var meta = Object.assign({}, meta0, { parte: f.part, mime: "audio/wav", size: f.blob.size, duration_s: Math.round(f.dur * 10) / 10,
          sample_rate: ctx.sampleRate, sent_at: new Date().toISOString() });
        return S.post({ name: sub + "-" + f.part + ".wav", data: data, deploy: ROOM, meta: S.clean(meta) });
      }).then(function () { done++; S.bar($("sendbar"), 0.1 + 0.9 * done / files.length); });
    });
    chain.then(function () {
      sent = true; setStatus("sendstatus", "ok", "Ricevuto. Grazie: il tuo loop è arrivato.");
      lbl("verlbl", "registra", "un’altra", true);
    }, function (err) {
      S.bar($("sendbar"), null);
      setStatus("sendstatus", "err", (done ? "La versione è arrivata, il suono di partenza no: " : "Non confermato: ") + err.message + ". La registrazione è ancora qui: riprova.");
    }).then(function () { busy--; canSend(); });
  }

  /* ---------- wiring ---------- */
  document.addEventListener("DOMContentLoaded", function () {
    $("closed").hidden = OPEN;
    $("takemax").textContent = TAKE_S; $("vermax").textContent = VER_S;
    buildKnobs(); padEvents(); waveEvents();
    $("takebtn").addEventListener("click", function () { if (recTake) stopTake(); else startTake(); });
    $("file").addEventListener("change", function () { loadFile(this.files[0]); this.value = ""; });
    $("play").addEventListener("click", function () { if (playing) stopPlay(); else startPlay(); });
    $("freeze").addEventListener("click", function () { toggle("freeze", "freeze"); });
    $("hold").addEventListener("click", function () { toggle("hold", "hold"); });
    $("dice").addEventListener("click", dice);
    $("reset").addEventListener("click", resetAll);
    $("verbtn").addEventListener("click", function () { if (recVer) stopVer(); else startVer(); });
    $("verredo").addEventListener("click", function () { if (confirm("Cancellare questa versione?")) clearVer(); });
    $("ok").addEventListener("change", canSend);
    $("send").addEventListener("click", send);
    window.addEventListener("resize", function () { if (take) sizeCanvases(); });
    window.addEventListener("beforeunload", function (e) {
      if (busy || recTake || recVer || (ver && !sent)) { e.preventDefault(); e.returnValue = ""; }
    });
    window.R973_LOOP_TEST = { st: st, applyAll: applyAll, get ctx() { return ctx; }, get take() { return take; }, get ver() { return ver; },
      get view() { return view; }, region: function () { return region; } };
  });
})();
