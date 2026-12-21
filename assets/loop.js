/* 97.3 — loop.html v2: record a sound (or pick a file), loop it, play it on four X/Y squares, send what you played.
 *
 * From Collidoscope (Bengler & Martin, QMUL 2015): the sound is the stage — the wave stays in sight, is drawn as it is
 * recorded, the selection is moved by dragging it (start) and its edges (size), it brightens as the filter opens,
 * and grains stream off the wave; recording replaces the sound and it plays at once.
 * Kaoss-style squares (each 2 parameters, the dot stays where you leave it; double tap = back to rest):
 *   grani   x: loop → grains (spray grows with it)      y: grain length 20 ms → 1 s (density follows: ~3 overlapping)
 *   nastro  x: speed −2 … 0 (frozen point) … +2        y: grain pitch −12 … +12 semitones
 *   eco     x: echo time 50 ms → 1.5 s                 y: echo amount (send and repeats together)
 *   spazio  x: filter dark ← open → bright             y: reverb
 * What is sent: the last send_s seconds that played (rolling capture after the limiter), WAV stereo 16 bit,
 * + the take as recorded (mono), same meta.submission; meta.impostazioni = squares and region at the moment of sending.
 * Engine: assets/loop-worklet.js ("r973-loop", "r973-cap").
 */
(function () {
  "use strict";
  var S = window.R973S, OPEN = S.OPEN, MAX = S.MAX;
  var CFG = window.R973_LOOP || {};
  var KIND = CFG.kind || "loop", ROOM = CFG.room || KIND, TAKE_S = CFG.take_s || 30, SEND_S = CFG.send_s || 30;
  var $ = function (id) { return document.getElementById(id); };
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function lg(a, b) { return { to: function (x) { return a * Math.pow(b / a, x); }, from: function (v) { return Math.log(v / a) / Math.log(b / a); } }; }
  var SZ = lg(0.02, 1), TM = lg(0.05, 1.5);
  var SPEEDS = [-2, -1, -0.5, 0, 0.5, 1, 2];

  /* ---------- the squares ---------- */
  var st = { mix: 0.35, size: 0.12, dens: 25, spray: 0.14, rate: 1, pitch: 0, freeze: false, echo: 0, time: 0.38, fb: 0.2, tone: 0, verb: 0.2 };
  function speedOf(x) { var v = (x - 0.5) * 4; SPEEDS.forEach(function (s) { if (Math.abs(v - s) < 0.09) v = s; }); return v; }
  function semis(y) { return Math.round((y - 0.5) * 24); }
  var PADS = [
    { id: "grani", x: ["loop", "grani"], y: ["corti", "lunghi"], rest: [0.35, SZ.from(0.12)],
      set: function (x, y) { st.mix = x; st.size = SZ.to(y); st.dens = clamp(3 / st.size, 2, 60); st.spray = 0.08 + 0.5 * x * x; },
      txt: function () { return Math.round(st.mix * 100) + "% grani · " + Math.round(st.size * 1000) + " ms"; } },
    { id: "nastro", x: ["indietro", "avanti"], xm: "ferma", y: ["grave", "acuto"], rest: [0.75, 0.5],
      set: function (x, y) { st.rate = speedOf(x); st.freeze = st.rate === 0; st.pitch = semis(y); },
      txt: function () { return (st.rate === 0 ? "fermo" : (st.rate < 0 ? "indietro ×" : "×") + Math.abs(st.rate).toFixed(2)) + " · " + (st.pitch > 0 ? "+" : "") + st.pitch + " st"; } },
    { id: "eco", x: ["rapida", "lenta"], y: ["niente", "tanta"], rest: [TM.from(0.38), 0],
      set: function (x, y) { st.time = TM.to(x); st.echo = y; st.fb = 0.2 + 0.75 * y; },
      txt: function () { return st.echo < 0.01 ? "spenta" : Math.round(st.time * 1000) + " ms · " + Math.round(st.echo * 100) + "%"; } },
    { id: "spazio", x: ["scuro", "chiaro"], xm: "aperto", y: ["asciutto", "lontano"], rest: [0.5, 0.2],
      set: function (x, y) { var t = (x - 0.5) * 2; st.tone = Math.abs(t) < 0.06 ? 0 : t; st.verb = y; },
      txt: function () { return (st.tone === 0 ? "aperto" : st.tone < 0 ? "scuro" : "chiaro") + " · riverbero " + Math.round(st.verb * 100) + "%"; } }
  ];
  var pos = {};                                    // dot positions, 0…1, y from the bottom
  PADS.forEach(function (p) { pos[p.id] = p.rest.slice(); p.set(p.rest[0], p.rest[1]); });

  /* ---------- audio ---------- */
  var ctx = null, eng = null, cap = null, ready = null, N = {}, playing = false;
  var take = null, takeSrc = "", takeName = "", region = [0, 0], view = { ph: -1, fr: -1, gs: [] };
  var ring = [], ringN = 0;                        // rolling capture of what played: [[L, R], …]

  function ensureAudio() {
    if (ready) return ready;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC || !window.AudioWorkletNode) { hint("Questo browser non riesce a far suonare la pagina. Usa Chrome, Firefox o Safari aggiornati.", "err"); return Promise.reject(new Error("nosupport")); }
    ctx = new AC({ latencyHint: "interactive" });
    ready = ctx.audioWorklet.addModule("assets/loop-worklet.js").then(build).catch(function (e) {
      hint("Questo browser non riesce a far suonare la pagina. Usa Chrome, Firefox o Safari aggiornati.", "err"); ready = null; throw e;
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
    var curve = new Float32Array(1025), i;
    for (i = 0; i <= 1024; i++) curve[i] = Math.tanh(i / 512 - 1);   // slope 1 at rest: the loop gain never exceeds the feedback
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
    cap.port.onmessage = function (e) {
      var d = e.data; if (!d.ch || !playing) return;
      ring.push(d.ch); ringN += d.ch[0].length;
      var max = SEND_S * ctx.sampleRate;
      while (ring.length > 1 && ringN - ring[0][0].length >= max) { ringN -= ring[0][0].length; ring.shift(); }
    };
    cap.port.postMessage("start");                 // runs all the time; only what plays is kept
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
      spray: st.spray, freeze: st.freeze, vol: 0.85 } });
    var t = st.tone, tc = now ? 0.005 : 0.03;
    set(N.lp.frequency, t < 0 ? 20000 * Math.pow(150 / 20000, -t) : 20000, tc);
    set(N.hp.frequency, t > 0 ? 20 * Math.pow(4000 / 20, t) : 10, tc);
    set(N.dSend.gain, st.echo, tc);
    set(N.fb.gain, st.fb, tc);
    set(N.dly.delayTime, st.time, now ? 0.005 : 0.12);                 // slow: a change glides like tape
    set(N.rSend.gain, st.verb * 0.8, tc);
  }

  /* ---------- recording the sound ---------- */
  var mic = null, micCap = null, micChunks = [], micN = 0, micT0 = 0, micTick = 0, recTake = false;
  function setStatus(id, cls, t) { if (id === "status") hint(t, cls); else S.setStatus($(id), cls, t); }
  function hint(t, cls) { var el = $("status"); el.className = "hint " + (cls || ""); el.innerHTML = t || ""; }
  var HINT = {
    start: "Tocca il <b>cerchio rosso</b> e registra, fino a " + TAKE_S + " secondi.",
    rec: "Registro… tocca di nuovo il cerchio per fermare.",
    edit: "Trascina le <b>maniglie</b> per scegliere <b>inizio</b> e <b>fine</b> del loop.",
    play: "Muovi il punto nel quadrato. Le frecce, o la barra in basso, portano agli altri quadrati e poi a <b>invia</b>."
  };
  var edited = false;
  function clock(s) { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ":" + ("0" + s % 60).slice(-2); }
  function micError(err) {
    var n = err && err.name || "errore";
    var msg = {
      NotAllowedError: "Il microfono è bloccato. Consenti l’accesso dall’icona nella barra degli indirizzi; su Mac controlla anche Impostazioni di Sistema → Privacy e sicurezza → Microfono.",
      SecurityError: "Il browser blocca il microfono su questa pagina. Apri il sito da https://973.live.",
      NotFoundError: "Nessun microfono trovato su questo dispositivo.",
      NotReadableError: "Il microfono è occupato da un’altra app. Chiudila e riprova."
    }[n] || "Il microfono non parte.";
    setStatus("status", "err", msg + " (" + n + ")");
  }
  function session(type) { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch (e) {} }
  function startTake() {
    if (!window.isSecureContext || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setStatus("status", "err", "Qui il microfono non è disponibile: scegli un file, oppure apri la pagina da https://973.live."); return;
    }
    var btn = $("recbtn"); btn.disabled = true;
    ensureAudio().then(function () {
      stopPlay(); session("play-and-record");
      return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    }).then(function (s) {
      return ctx.resume().then(function () { return s; });
    }).then(function (s) {
      mic = s; micChunks = []; micN = 0;
      var src = ctx.createMediaStreamSource(s);
      micCap = new AudioWorkletNode(ctx, "r973-cap", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1],
        channelCount: 1, channelCountMode: "explicit", processorOptions: { ch: 1 } });
      var mute = ctx.createGain(); mute.gain.value = 0;
      src.connect(micCap); micCap.connect(mute); mute.connect(ctx.destination);
      micCap.port.onmessage = function (e) {
        var d = e.data;
        if (d.ch) { micChunks.push(d.ch[0]); micN += d.ch[0].length; }
        if (d.end) endTake(src, mute);
      };
      micCap.port.postMessage("start");
      s.getAudioTracks().forEach(function (t) { t.addEventListener("ended", stopTake); });
      recTake = true; micT0 = Date.now(); btn.classList.add("on"); btn.setAttribute("aria-pressed", "true"); btn.setAttribute("aria-label", "ferma la registrazione");
      btn.disabled = false; btn.classList.remove("call"); $("empty").hidden = true; hint(HINT.rec);
      micTick = setInterval(function () {
        var el = (Date.now() - micT0) / 1000;
        $("clock").textContent = clock(el) + " / " + clock(TAKE_S);
        if (el >= TAKE_S) stopTake();
      }, 200);
      frame();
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
    var btn = $("recbtn"); btn.classList.remove("on"); btn.setAttribute("aria-pressed", "false"); btn.setAttribute("aria-label", "registra di nuovo");
    $("clock").textContent = "";
    var d = new Float32Array(Math.min(micN, Math.floor(TAKE_S * ctx.sampleRate))), o = 0;
    micChunks.forEach(function (c) { if (o < d.length) { d.set(c.subarray(0, d.length - o), o); o += c.length; } });
    micChunks = []; micN = 0;
    useTake(d, "microfono", "");
  }
  function loadFile(f) {
    if (!f) return;
    setStatus("status", "work", "apro il file…");
    ensureAudio().then(function () { return f.arrayBuffer(); }).then(function (ab) {
      return new Promise(function (res, rej) { ctx.decodeAudioData(ab, res, rej); });
    }).then(function (b) {
      var n = Math.min(b.length, Math.floor(TAKE_S * b.sampleRate)), d = new Float32Array(n);
      for (var c = 0; c < b.numberOfChannels; c++) { var x = b.getChannelData(c); for (var i = 0; i < n; i++) d[i] += x[i] / b.numberOfChannels; }
      useTake(d, "file", f.name);
      if (b.length > n) setStatus("status", "work", "Il file è più lungo di " + TAKE_S + " secondi: uso i primi " + TAKE_S + ".");
    }).catch(function (e) {
      if (e && e.message === "nosupport") return;
      setStatus("status", "err", "Questo file non si apre qui (" + (f.name || "file") + "). Prova un mp3, un wav o un m4a.");
    });
  }
  function useTake(d, src, name) {
    var pk = 0, i; for (i = 0; i < d.length; i++) { var a = Math.abs(d[i]); if (a > pk) pk = a; }
    if (d.length < ctx.sampleRate * 0.2) { setStatus("status", "err", "Troppo corto: registra almeno mezzo secondo."); if (!take) $("empty").hidden = false; return; }
    if (pk < 1e-4) { setStatus("status", "err", "Non si sente niente: controlla il microfono e riprova."); if (!take) $("empty").hidden = false; return; }
    take = d; takeSrc = src; takeName = name; ring = []; ringN = 0; sent = false;
    var g = Math.min(16, 0.89 / pk), play = new Float32Array(d.length);     // played at a steady level; sent as recorded
    for (i = 0; i < d.length; i++) play[i] = d[i] * g;
    var th = pk * 0.01, a0 = 0, b0 = d.length;                              // start the loop where the sound starts
    while (a0 < d.length && Math.abs(d[a0]) < th) a0++;
    while (b0 > a0 && Math.abs(d[b0 - 1]) < th) b0--;
    var m = Math.floor(0.02 * ctx.sampleRate);
    a0 = Math.max(0, a0 - m); b0 = Math.min(d.length, b0 + m);
    if (b0 - a0 < 0.1 * ctx.sampleRate) { a0 = 0; b0 = d.length; }
    region = [a0, b0]; peaksDirty = true;
    eng.port.postMessage({ buf: play }, [play.buffer]);
    eng.port.postMessage({ region: region });
    $("empty").hidden = true; $("recbtn").classList.remove("call");
    hint(edited ? HINT.play : HINT.edit); handlePulse = performance.now();
    $("pads").classList.remove("off"); $("play").disabled = false;
    if (document.body.classList.contains("fresh")) {
      document.body.classList.remove("fresh");
      $("pads").scrollLeft = 0; current(0);
      requestAnimationFrame(function () { $("pads").scrollLeft = 0; current(0); sizeAll(); });
    }
    sizeAll();
    startPlay();
  }

  /* ---------- play ---------- */
  var lock = null;
  function wake(on) {
    if (on && "wakeLock" in navigator && !lock) navigator.wakeLock.request("screen").then(function (l) { lock = l; l.addEventListener("release", function () { lock = null; }); }, function () {});
    if (!on && lock) { try { lock.release(); } catch (e) {} lock = null; }
  }
  function startPlay() {
    if (!take) return;
    ctx.resume(); playing = true; applyAll(); wake(true);
    var b = $("play"); b.setAttribute("aria-pressed", "true"); b.setAttribute("aria-label", "ferma");
    canSend(); frame();
  }
  function stopPlay() {
    if (!eng) return;
    playing = false; applyAll(); wake(false);
    var b = $("play"); b.setAttribute("aria-pressed", "false"); b.setAttribute("aria-label", "suona");
  }

  /* ---------- the stage (Collidoscope): wave, selection, playhead, grains ---------- */
  var wave, wctx, peaks = null, peaksDirty = true, drag = null, parts = [], handlePulse = 0;
  function dpr() { return window.devicePixelRatio || 1; }
  function makePeaks() {
    var w = wave.width, n = take.length; peaks = new Float32Array(w);
    var pk = 0, i; for (i = 0; i < n; i++) if (Math.abs(take[i]) > pk) pk = Math.abs(take[i]);
    for (var x = 0; x < w; x++) {
      var a = Math.floor(x * n / w), b = Math.max(a + 1, Math.floor((x + 1) * n / w)), m = 0;
      for (i = a; i < b; i++) { var v = Math.abs(take[i]); if (v > m) m = v; }
      peaks[x] = m / (pk || 1);
    }
    peaksDirty = false;
  }
  function drawLive() {                            // the wave grows while it is recorded
    var w = wave.width, h = wave.height, mid = h / 2, sr = ctx.sampleRate, tot = TAKE_S * sr, per = tot / w;
    wctx.clearRect(0, 0, w, h);
    var x = 0, acc = 0, m = 0;
    wctx.fillStyle = "#f04a24";
    micChunks.forEach(function (c) {
      for (var i = 0; i < c.length; i++) {
        var v = Math.abs(c[i]); if (v > m) m = v;
        if (++acc >= per) { var hh = Math.min(1, m * 1.6) * h * 0.45; wctx.fillRect(x, mid - hh, 1, Math.max(1, hh * 2)); x++; acc = 0; m = 0; }
      }
    });
    wctx.fillStyle = "#ff7a4d"; wctx.fillRect(x, 0, 2 * dpr(), h);
  }
  function drawWave(dt) {
    if (!wctx || !wave.width) return;
    if (recTake) { drawLive(); return; }
    var w = wave.width, h = wave.height, mid = h / 2, k = dpr();
    wctx.clearRect(0, 0, w, h);
    if (!take) return;
    if (peaksDirty) makePeaks();
    var n = take.length, xa = region[0] / n * w, xb = region[1] / n * w;
    var lit = st.tone < 0 ? 1 + st.tone * 0.75 : 1 + st.tone * 0.35;      // the selection brightens as the filter opens
    wctx.fillStyle = "rgba(240,74,36," + (0.1 + 0.16 * lit).toFixed(3) + ")"; wctx.fillRect(xa, 0, xb - xa, h);
    for (var x = 0; x < w; x++) {
      var v = peaks[x] * (h * 0.42);
      wctx.fillStyle = x >= xa && x <= xb ? "rgba(" + Math.round(201 + 54 * (lit - 1)) + "," + Math.round(54 + 70 * Math.max(0, lit - 1)) + ",26," + (0.45 + 0.55 * Math.min(1, lit)).toFixed(2) + ")" : "#4d1308";
      wctx.fillRect(x, mid - v, 1, Math.max(1, v * 2));
    }
    // grains stream off the wave
    if (playing && view.gs && view.gs.length) {
      var want = Math.min(view.gs.length, 1 + Math.floor(dt * 0.06 * view.gs.length));
      for (var j = 0; j < want; j++) {
        var g = view.gs[Math.floor(Math.random() * view.gs.length)];
        parts.push({ x: g * w, y: mid + (Math.random() - 0.5) * h * 0.5, vy: -(0.02 + Math.random() * 0.05) * k * (Math.random() < 0.5 ? -1 : 1),
          vx: (Math.random() - 0.5) * 0.02 * k, life: 1, r: (1.6 + Math.min(4, st.size * 10)) * k });
      }
    }
    parts = parts.filter(function (p) { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt / 900; return p.life > 0; });
    if (parts.length > 400) parts.splice(0, parts.length - 400);
    parts.forEach(function (p) { wctx.fillStyle = "rgba(255,122,77," + (p.life * 0.8).toFixed(3) + ")"; wctx.beginPath(); wctx.arc(p.x, p.y, p.r * (0.4 + 0.6 * p.life), 0, 7); wctx.fill(); });
    if (view.fr >= 0) { wctx.fillStyle = "#8fd3ff"; wctx.fillRect(view.fr * w - k, 0, 2 * k, h); }
    if (playing && view.ph >= 0) { wctx.fillStyle = "#fff1e8"; wctx.fillRect(view.ph * w - k / 2, 0, k * 1.5, h); }
    wctx.fillStyle = "rgba(7,3,2,.62)"; wctx.fillRect(0, 0, xa, h); wctx.fillRect(xb, 0, w - xb, h);   // outside the loop: dimmed
    var pul = handlePulse ? Math.max(0, 1 - (performance.now() - handlePulse) / 3500) : 0;
    var sw = 1 + 0.35 * pul * (0.5 + 0.5 * Math.sin(performance.now() / 140));
    wctx.font = "700 " + Math.round(11 * k) + "px Barlow973, " + "DIN Alternate, sans-serif"; wctx.textBaseline = "top";
    [xa, xb].forEach(function (hx, i) {
      var gw = 18 * k * sw, gh = Math.min(h * 0.46, 46 * k) * sw, gx = i ? hx - gw : hx, gy = mid - gh / 2;
      wctx.fillStyle = "#f04a24"; wctx.fillRect(hx - k, 0, 2 * k, h);
      wctx.beginPath(); if (wctx.roundRect) wctx.roundRect(gx, gy, gw, gh, 4 * k); else wctx.rect(gx, gy, gw, gh); wctx.fill();
      wctx.fillStyle = "rgba(7,3,2,.8)";                              // grip lines
      for (var q = -1; q <= 1; q++) wctx.fillRect(gx + gw / 2 - 3 * k + (q + 1) * 2.5 * k, mid - gh * 0.25, 1 * k, gh * 0.5);
      var lab = (i ? "fine " : "inizio ") + (region[i] / ctx.sampleRate).toFixed(1) + " s";
      wctx.fillStyle = "#ffd7c9"; wctx.textAlign = i ? "right" : "left";
      var tx = i ? hx - 4 * k : hx + 4 * k, tw = wctx.measureText(lab).width;
      if (!i && tx + tw > xb - 30 * k) { wctx.textAlign = "right"; tx = hx - 4 * k; }
      if (i && tx - tw < xa + 30 * k) { wctx.textAlign = "left"; tx = hx + 4 * k; }
      wctx.fillText(lab, tx, 4 * k);
    });
  }
  function waveEvents() {
    wave = $("wave"); wctx = wave.getContext("2d");
    function sx(e) { var r = wave.getBoundingClientRect(); return clamp((e.clientX - r.left) / r.width, 0, 1) * take.length; }
    wave.addEventListener("pointerdown", function (e) {
      if (!take || recTake) return;
      var s = sx(e), px = take.length / wave.getBoundingClientRect().width, near = 30 * px;
      if (Math.abs(s - region[0]) < near && Math.abs(s - region[0]) <= Math.abs(s - region[1])) drag = { m: 0 };
      else if (Math.abs(s - region[1]) < near) drag = { m: 1 };
      else if (s > region[0] && s < region[1]) drag = { m: 2, off: s - region[0] };        // move the whole selection
      else drag = { m: s < region[0] ? 0 : 1 };
      try { wave.setPointerCapture(e.pointerId); } catch (x) {} move(s); e.preventDefault();
    });
    wave.addEventListener("pointermove", function (e) {
      if (drag) { move(sx(e)); return; }
      if (!take) return;
      var s = sx(e), near = 30 * take.length / wave.getBoundingClientRect().width;
      wave.style.cursor = Math.min(Math.abs(s - region[0]), Math.abs(s - region[1])) < near ? "ew-resize" : (s > region[0] && s < region[1] ? "grab" : "default");
    });
    ["pointerup", "pointercancel"].forEach(function (t) { wave.addEventListener(t, function () { drag = null; }); });
    function move(s) {
      var minL = Math.floor(0.05 * ctx.sampleRate), L = region[1] - region[0];
      if (drag.m === 0) region[0] = clamp(Math.floor(s), 0, region[1] - minL);
      else if (drag.m === 1) region[1] = clamp(Math.floor(s), region[0] + minL, take.length);
      else { var a = clamp(Math.floor(s - drag.off), 0, take.length - L); region = [a, a + L]; }
      eng.port.postMessage({ region: region }); handlePulse = 0;
      if (!edited) { edited = true; hint(HINT.play); }
      if (!playing) frame();
    }
  }

  /* ---------- the squares: drawing and touch ---------- */
  var padEls = {}, PM = 18;                       // inner margin (CSS px): a dot on the edge stays whole
  function goTo(i) {                               // 0–3 the squares, 4 invia
    var box = $("pads"), el = i < PADS.length ? padEls[PADS[i].id].page : $("sendpage");
    box.scrollTo({ left: el.offsetLeft - box.offsetLeft, behavior: "smooth" });
  }
  function current(i) {
    Array.prototype.forEach.call($("pills").children, function (b, k) { b.setAttribute("aria-selected", k === i ? "true" : "false"); });
    $("gosend").setAttribute("aria-current", i === PADS.length ? "true" : "false");
  }
  function buildPads() {
    var pills = $("pills"), box = $("pads");
    PADS.forEach(function (p, i) {
      var b = document.createElement("button"); b.type = "button"; b.textContent = p.id; b.setAttribute("role", "tab");
      b.addEventListener("click", function () { goTo(i); });
      pills.appendChild(b);
      var page = document.createElement("div"); page.className = "padpage";
      var head = document.createElement("div"); head.className = "padhead";
      var prev = document.createElement("button"); prev.type = "button"; prev.className = "nav"; prev.textContent = "‹";
      prev.setAttribute("aria-label", i ? "indietro: " + PADS[i - 1].id : ""); prev.hidden = !i;
      prev.addEventListener("click", function () { goTo(i - 1); });
      var next = document.createElement("button"); next.type = "button"; next.className = "nav"; next.textContent = "›";
      next.setAttribute("aria-label", "avanti: " + (i < PADS.length - 1 ? PADS[i + 1].id : "invia"));
      next.addEventListener("click", function () { goTo(i + 1); });
      var mid = document.createElement("div"); mid.className = "mid";
      var nm = document.createElement("b"); nm.textContent = p.id; var val = document.createElement("i");
      mid.appendChild(nm); mid.appendChild(val);
      head.appendChild(prev); head.appendChild(mid); head.appendChild(next);
      var cv = document.createElement("canvas"); cv.className = "pad"; cv.tabIndex = 0; cv.setAttribute("role", "slider");
      cv.setAttribute("aria-label", p.id + ": orizzontale " + p.x.join("–") + ", verticale " + p.y.join("–"));
      page.appendChild(head); page.appendChild(cv); box.insertBefore(page, $("sendpage"));
      padEls[p.id] = { page: page, cv: cv, c: cv.getContext("2d"), val: val, trail: [], fx: [] };
      padEvents(p);
    });
    $("gosend").addEventListener("click", function () { goTo(PADS.length); });
    box.addEventListener("scroll", function () { current(Math.round(box.scrollLeft / Math.max(1, box.clientWidth))); }, { passive: true });
    current(0);
    PADS.forEach(function (p) { padEls[p.id].val.textContent = p.txt(); });
  }
  function padMove(p, x, y, user) {
    x = clamp(x, 0, 1); y = clamp(y, 0, 1);
    pos[p.id] = [x, y]; p.set(x, y);
    var e = padEls[p.id]; e.val.textContent = p.txt(); e.cv.setAttribute("aria-valuetext", p.txt());
    if (user) { e.trail.push([x, y, performance.now()]); if (e.trail.length > 60) e.trail.shift(); }
    applyAll(); frame();
  }
  function padEvents(p) {
    var e = padEls[p.id], cv = e.cv, down = false, lastTap = 0, lastXY = [0, 0];
    function at(ev) { var r = cv.getBoundingClientRect(), m = PM; padMove(p, (ev.clientX - r.left - m) / (r.width - 2 * m), 1 - (ev.clientY - r.top - m) / (r.height - 2 * m), true); }
    cv.addEventListener("pointerdown", function (ev) {
      var now = performance.now();
      if (now - lastTap < 320 && Math.hypot(ev.clientX - lastXY[0], ev.clientY - lastXY[1]) < 30) {   // double tap: back to rest
        padMove(p, p.rest[0], p.rest[1], false); lastTap = 0; ev.preventDefault(); return;
      }
      lastTap = now; lastXY = [ev.clientX, ev.clientY];
      down = true; try { cv.setPointerCapture(ev.pointerId); } catch (x) {} at(ev); ev.preventDefault();
    });
    cv.addEventListener("pointermove", function (ev) { if (down) at(ev); });
    ["pointerup", "pointercancel"].forEach(function (t) { cv.addEventListener(t, function () { down = false; }); });
    cv.addEventListener("keydown", function (ev) {
      var d = { ArrowLeft: [-0.03, 0], ArrowRight: [0.03, 0], ArrowUp: [0, 0.03], ArrowDown: [0, -0.03] }[ev.key];
      if (d) { ev.preventDefault(); padMove(p, pos[p.id][0] + d[0], pos[p.id][1] + d[1], true); }
      if (ev.key === "Escape" || ev.key === "0") padMove(p, p.rest[0], p.rest[1], false);
    });
  }
  var COL = { bg: "rgba(17,6,4,.92)", line: "rgba(77,19,8,.55)", line2: "rgba(143,34,14,.6)", mag: "#f04a24", glow: "#ff7a4d", txt: "rgba(201,112,91,.85)" };
  function drawPad(p, now) {
    var e = padEls[p.id], cv = e.cv, c = e.c, w = cv.width, h = cv.height, k = dpr();
    if (!w) return;
    var m = PM * k, x = m + pos[p.id][0] * (w - 2 * m), y = m + (1 - pos[p.id][1]) * (h - 2 * m), act = playing ? 1 : 0.35;
    c.clearRect(0, 0, w, h); c.fillStyle = COL.bg; c.fillRect(0, 0, w, h);
    if (p.id === "grani") {
      for (var i = 1; i < 6; i++) { c.fillStyle = COL.line; c.fillRect(0, Math.round(h * i / 6), w, k); c.fillRect(Math.round(w * i / 6), 0, k, h); }
      var rate = st.dens * (0.15 + st.mix) * act;                     // a particle for each grain, living as long as the grain
      if (Math.random() < rate / 60) e.fx.push({ x: x, y: y, a: Math.random() * 7, v: (0.3 + Math.random()) * k * (0.4 + st.spray * 2), t: now, life: 250 + st.size * 1800 });
      e.fx = e.fx.filter(function (f) { return now - f.t < f.life; });
      e.fx.forEach(function (f) {
        var age = (now - f.t), q = age / f.life, r = (2 + st.size * 14) * k * Math.sin(Math.PI * q);
        c.fillStyle = "rgba(255,122,77," + (0.55 * (1 - q)).toFixed(3) + ")";
        c.beginPath(); c.arc(f.x + Math.cos(f.a) * f.v * age * 0.06, f.y + Math.sin(f.a) * f.v * age * 0.06, Math.max(0.5, r), 0, 7); c.fill();
      });
    } else if (p.id === "nastro") {
      for (var s = -12; s <= 12; s++) {
        var yy = m + (0.5 - s / 24) * (h - 2 * m), strong = s === 0 || s % 12 === 0 || Math.abs(s) === 7 || Math.abs(s) === 5;
        c.fillStyle = s === 0 ? "rgba(201,54,26,.6)" : strong ? COL.line2 : COL.line; c.fillRect(0, Math.round(yy), w, s === 0 ? 2 * k : k);
      }
      c.fillStyle = "rgba(201,54,26,.5)"; c.fillRect(Math.round(w / 2), 0, k, h);
      var off = ((now / 1000) * st.rate * act * 0.25 * w) % (w / 8);   // the tape moves at its speed and direction
      c.fillStyle = "rgba(240,74,36,.16)";
      for (var j = -1; j < 10; j++) { var sx = j * w / 8 + off; c.fillRect(sx, 0, 3 * k, h); }
      if (st.freeze) { c.fillStyle = "rgba(143,211,255,.25)"; c.fillRect(w / 2 - 6 * k, 0, 12 * k, h); }
    } else if (p.id === "eco") {
      for (i = 1; i < 6; i++) { c.fillStyle = COL.line; c.fillRect(0, Math.round(h * i / 6), w, k); }
      if (st.echo > 0.01) {                                          // a ring for each repeat, fading by the feedback
        var per = st.time * 1000, n = Math.min(14, Math.ceil(Math.log(0.04) / Math.log(Math.max(0.2, st.fb))));
        for (i = 0; i < n; i++) {
          var ph = ((now % per) / per + i), amp = Math.pow(st.fb, i) * st.echo * act;
          c.strokeStyle = "rgba(240,74,36," + (0.85 * amp).toFixed(3) + ")"; c.lineWidth = 1.5 * k;
          c.beginPath(); c.arc(x, y, ph * 22 * k * (0.6 + pos.eco[0] * 1.6), 0, 7); c.stroke();
        }
      }
    } else {
      var t = st.tone, gl = c.createRadialGradient(x, y, 0, x, y, (0.15 + st.verb * 0.85) * w * 0.7);
      var lum = t < 0 ? 0.55 + t * 0.4 : 0.55 + t * 0.45;
      gl.addColorStop(0, "rgba(255," + Math.round(122 + 90 * Math.max(0, t)) + "," + Math.round(77 + 120 * Math.max(0, t)) + "," + (lum * act).toFixed(3) + ")");
      gl.addColorStop(1, "rgba(17,6,4,0)");
      c.fillStyle = gl; c.fillRect(0, 0, w, h);
      for (i = 1; i < 6; i++) { c.fillStyle = COL.line; c.fillRect(Math.round(w * i / 6), 0, k, h); }
      c.fillStyle = "rgba(201,54,26,.5)"; c.fillRect(Math.round(w / 2), 0, k, h);
    }
    e.trail = e.trail.filter(function (q) { return now - q[2] < 1400; });
    e.trail.forEach(function (q) {
      c.fillStyle = "rgba(240,74,36," + ((1 - (now - q[2]) / 1400) * 0.3).toFixed(3) + ")";
      c.beginPath(); c.arc(m + q[0] * (w - 2 * m), m + (1 - q[1]) * (h - 2 * m), 5 * k, 0, 7); c.fill();
    });
    // axis words inside the square
    c.font = "700 " + Math.round(11 * k) + "px " + getComputedStyle(document.body).getPropertyValue("--din").split(",")[0] + ", Barlow973, sans-serif";
    c.fillStyle = COL.txt; c.textBaseline = "alphabetic";
    c.textAlign = "left"; c.fillText(p.x[0], 8 * k, h - 8 * k);
    c.textAlign = "right"; c.fillText(p.x[1], w - 8 * k, h - 8 * k);
    if (p.xm) { c.textAlign = "center"; c.fillText(p.xm, w / 2, h - 8 * k); }
    c.save(); c.translate(14 * k, h / 2); c.rotate(-Math.PI / 2); c.textAlign = "center";
    c.fillText(p.y[0] + "   ·   " + p.y[1], 0, 0); c.restore();
    // the dot
    c.strokeStyle = "rgba(255,122,77,.9)"; c.lineWidth = 1.5 * k;
    c.beginPath(); c.arc(x, y, 17 * k, 0, 7); c.stroke();
    c.fillStyle = COL.mag; c.beginPath(); c.arc(x, y, 8 * k, 0, 7); c.fill();
  }

  /* ---------- one animation loop ---------- */
  var raf = 0, last = 0, idle = 0;
  function frame() { if (!raf) raf = requestAnimationFrame(tick); }
  function tick(now) {
    raf = 0; var dt = last ? Math.min(64, now - last) : 16; last = now;
    drawWave(dt);
    PADS.forEach(function (p) { drawPad(p, now); });
    var busyAnim = playing || recTake || parts.length || (handlePulse && now - handlePulse < 3600) || PADS.some(function (p) { var e = padEls[p.id]; return e.trail.length || e.fx.length; });
    if (busyAnim) { idle = 0; frame(); } else last = 0;
  }
  function sizeAll() {
    var k = dpr();
    [wave].concat(PADS.map(function (p) { return padEls[p.id].cv; })).forEach(function (c) {
      var r = c.getBoundingClientRect(); if (!r.width) return;
      c.width = Math.round(r.width * k); c.height = Math.round(r.height * k);
    });
    peaksDirty = true; frame();
  }

  /* ---------- sending ---------- */
  var busy = 0, sent = false;
  function canSend() {
    var has = ringN > 0.5 * (ctx ? ctx.sampleRate : 48000);
    $("send").disabled = !(take && OPEN && !busy);
    $("keep").disabled = !(take && has);
  }
  function captured() {                           // the last send_s seconds that played, edges faded
    var sr = ctx.sampleRate, n = Math.min(ringN, SEND_S * sr), L = new Float32Array(n), R = new Float32Array(n), o = n;
    for (var i = ring.length - 1; i >= 0 && o > 0; i--) {
      var c = ring[i], m = c[0].length, take2 = Math.min(m, o);
      L.set(c[0].subarray(m - take2), o - take2); R.set(c[1].subarray(m - take2), o - take2); o -= take2;
    }
    var f = Math.min(n >> 1, Math.floor(0.02 * sr));
    for (i = 0; i < f; i++) { var g = i / f; L[i] *= g; R[i] *= g; L[n - 1 - i] *= g; R[n - 1 - i] *= g; }
    return [L, R];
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
  function snapshot() {
    var o = { quadrati: {} };
    PADS.forEach(function (p) { o.quadrati[p.id] = { x: +pos[p.id][0].toFixed(3), y: +pos[p.id][1].toFixed(3), valori: p.txt() }; });
    o.selezione_s = [+(region[0] / ctx.sampleRate).toFixed(3), +(region[1] / ctx.sampleRate).toFixed(3)];
    return o;
  }
  function fields() {
    var o = {};
    o.titolo = String($("titolo").value || "").trim();
    return o;
  }
  function send() {
    if (!take || busy) return;
    if (ringN < ctx.sampleRate) { setStatus("sendstatus", "err", "Suona ancora qualche secondo: parte quello che hai appena suonato."); return; }
    var sub = KIND + "-" + S.rid(), cap2 = captured(), files = [{ part: "loop", blob: wav(cap2, ctx.sampleRate), dur: cap2[0].length / ctx.sampleRate }];
    files.push({ part: "originale", blob: wav([take], ctx.sampleRate), dur: take.length / ctx.sampleRate });
    if (files.some(function (f) { return f.blob.size > MAX; })) { setStatus("sendstatus", "err", "Il file supera " + (S.C.MAX_MB || 25) + " MB."); return; }
    busy++; canSend(); setStatus("sendstatus", "work", "invio in corso, non chiudere la pagina…"); S.bar($("sendbar"), 0.1);
    var meta0 = Object.assign(fields(), { kind: KIND, invito: KIND, submission: sub, fonte: takeSrc, file_originale: takeName,
      impostazioni: JSON.stringify(snapshot()), page: "radio973-loop-2" });
    var done = 0, chain = Promise.resolve();
    files.forEach(function (f) {
      chain = chain.then(function () { return S.b64(f.blob); }).then(function (data) {
        var meta = Object.assign({}, meta0, { parte: f.part, mime: "audio/wav", size: f.blob.size, duration_s: Math.round(f.dur * 10) / 10,
          sample_rate: ctx.sampleRate, sent_at: new Date().toISOString() });
        return S.post({ name: sub + "-" + f.part + ".wav", data: data, deploy: ROOM, meta: S.clean(meta) });
      }).then(function () { done++; S.bar($("sendbar"), 0.1 + 0.9 * done / files.length); });
    });
    chain.then(function () {
      sent = true; setStatus("sendstatus", "ok", "Ricevuto, grazie. Puoi continuare a suonare e mandarne un altro.");
      $("send").classList.add("done"); setTimeout(function () { $("send").classList.remove("done"); }, 2500);
    }, function (err) {
      S.bar($("sendbar"), null);
      setStatus("sendstatus", "err", (done ? "Il loop è arrivato, il suono di partenza no: " : "Non confermato: ") + err.message + ". Riprova.");
    }).then(function () { busy--; canSend(); });
  }
  function keep() {
    if (!take || ringN < 1) return;
    var a = document.createElement("a"), url = URL.createObjectURL(wav(captured(), ctx.sampleRate));
    var nm = (fields().titolo || "loop").replace(/[^\w\- àèéìòù]+/gi, "").trim().replace(/\s+/g, "-") || "loop";
    a.href = url; a.download = nm + "-973.wav"; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
  }

  /* ---------- wiring ---------- */
  document.addEventListener("DOMContentLoaded", function () {
    $("sendmax").textContent = SEND_S; $("takemax").textContent = TAKE_S;
    try { history.scrollRestoration = "manual"; } catch (e) {}
    if (!OPEN) setStatus("sendstatus", "", "L’invio non è ancora aperto: puoi già suonare e scaricare il tuo loop.");
    hint(HINT.start); $("recbtn").classList.add("call"); $("pads").scrollLeft = 0;
    buildPads(); waveEvents();
    $("recbtn").addEventListener("click", function () { if (recTake) stopTake(); else startTake(); });
    $("file").addEventListener("change", function () { loadFile(this.files[0]); this.value = ""; });
    $("play").addEventListener("click", function () { if (playing) stopPlay(); else startPlay(); });
    $("titolo").addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); this.blur(); if (!$("send").disabled) send(); } });
    $("send").addEventListener("click", send);
    $("keep").addEventListener("click", keep);
    setInterval(function () { if (take) canSend(); }, 1000);
    window.addEventListener("resize", sizeAll);
    if (window.ResizeObserver) new ResizeObserver(function () { sizeAll(); }).observe($("pads"));
    sizeAll();
    window.addEventListener("beforeunload", function (e) {
      if (busy || recTake || (take && !sent && ringN > 0)) { e.preventDefault(); e.returnValue = ""; }
    });
    window.R973_LOOP_TEST = { st: st, pos: pos, PADS: PADS, padMove: function (id, x, y) { padMove(PADS.filter(function (p) { return p.id === id; })[0], x, y, true); },
      applyAll: applyAll, get ctx() { return ctx; }, get take() { return take; }, get view() { return view; }, get ringN() { return ringN; },
      captured: function () { return wav(captured(), ctx.sampleRate); }, region: function () { return region; },
      setRegion: function (a, b) { region = [a, b]; eng.port.postMessage({ region: region }); }, clearRing: function () { ring = []; ringN = 0; } };
  });
})();
