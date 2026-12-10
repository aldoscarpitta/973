/* 97.3 — "inviti": a themed recording page for one targeted call (first: buonanotte.html).
 *
 * Theme-agnostic: records, lets people listen back, sends to the drop box with the same protocol as registra.js
 * (assets/send.js: text/plain JSON {name, data, deploy, meta}). What changes per call lives in the page:
 *
 *   window.R973_INVITO = {
 *     kind:    "buonanotte",   // meta.kind and file-name prefix
 *     room:    "buonanotte",   // drop box room (Drive subfolder). NOT "radio": the tower collector empties "radio"
 *                              // into the contributors' soundscape; a call's own room keeps its recordings apart
 *                              // until they are listened to and imported by hand into their own category.
 *     limit_s: 600,            // stops by itself here
 *     warn_s:  540,            // "one minute left" from here
 *     bitrate: 64000,          // voice; 10 min ≈ 5 MB (browsers may ignore it)
 *     text:    { ... }         // optional overrides of the messages below
 *   };
 *   window.R973_INVITO_VIEW = { progress(frac, state, level) }   // optional: the page's own drawing
 *
 * Every input/textarea/select with data-meta="name" inside #registra is sent as meta[name] (trimmed, empty dropped).
 * IDs used: recbtn, reclbl, recsend, recbar, recstatus, closed, take, takeaudio, redo.
 */
(function () {
  "use strict";
  var S = window.R973S, C = S.C, MAX = S.MAX, OPEN = S.OPEN, extOf = S.extOf, rid = S.rid, b64 = S.b64, post = S.post,
      clean = S.clean, setStatus = S.setStatus, bar = S.bar;
  var I = window.R973_INVITO || {};
  var KIND = I.kind || "invito", ROOM = I.room || KIND, LIMIT = I.limit_s || 600, WARN = I.warn_s || (LIMIT - 60),
      RATE = I.bitrate || 64000;
  var T = Object.assign({
    idle: "tocca per registrare",
    stop: "tocca per fermare",
    done: "registrata",
    sent: "inviata",
    warn: "Ancora un minuto.",
    limit: "Il tempo è finito: la registrazione si è fermata da sola. Riascoltala qui sotto, poi premi invia.",
    listen: "Riascolta qui sotto, poi premi invia.",
    sending: "invio in corso, non chiudere la pagina…",
    ok: "Ricevuta. Grazie.",
    hidden: "Mentre la pagina era nascosta il telefono potrebbe aver interrotto la registrazione: riascoltala prima di inviarla.",
    ended: "Il microfono si è interrotto (una chiamata, un’altra app?). Quello che hai registrato fin qui è salvo: riascoltalo.",
    closed: "L’invio non è ancora aperto."
  }, I.text || {});
  var VIEW = { progress: function (f, st, lv) { var v = window.R973_INVITO_VIEW; if (v && v.progress) v.progress(f, st, lv); } };
  var $ = function (id) { return document.getElementById(id); };
  var busy = 0;

  function clock(s) { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ":" + ("0" + s % 60).slice(-2); }
  function metaFields() {
    var o = {};
    Array.prototype.forEach.call(document.querySelectorAll("#registra [data-meta]"), function (el) {
      o[el.getAttribute("data-meta")] = String(el.value || "").trim();
    });
    return o;
  }

  function recorder() {
    var btn = $("recbtn"), lbl = $("reclbl"), send = $("recsend"), st = $("recstatus"), br = $("recbar");
    var stream, rec, chunks, t0, tick, actx, raf, blob, url, mime, sent = false, waitHint, lock = null,
        warned = false, wasHidden = false, endedByTrack = false, byLimit = false, level = 0, dur = 0;

    function ready() { send.disabled = !(blob && OPEN && !sent); }
    function label(main, time) { lbl.innerHTML = ""; var a = document.createElement("span"); a.textContent = main; lbl.appendChild(a);
      if (time) { var b = document.createElement("span"); b.className = "t"; b.textContent = time; lbl.appendChild(b); } }
    function pick() {
      var c = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus", "audio/webm", "audio/mp4;codecs=mp4a.40.2"];
      for (var i = 0; i < c.length; i++) try { if (MediaRecorder.isTypeSupported(c[i])) return c[i]; } catch (e) {}
      return "";
    }
    function makeRecorder() {
      mime = pick();
      try { return new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: RATE } : { audioBitsPerSecond: RATE }); }
      catch (e) { mime = ""; return new MediaRecorder(stream); }            // let the browser choose
    }
    /* keep the phone screen on: a locked screen suspends the page and the microphone (10 minutes is longer than
       most auto-lock settings). Not available everywhere; the page also asks people to keep the screen on. */
    function wake() {
      if (!("wakeLock" in navigator) || lock) return;
      navigator.wakeLock.request("screen").then(function (l) { lock = l; l.addEventListener("release", function () { lock = null; }); },
        function () { /* refused or unsupported: the note on the page covers it */ });
    }
    function sleep() { if (lock) { try { lock.release(); } catch (e) {} lock = null; } }
    function meter() {
      var an = actx.createAnalyser(); an.fftSize = 1024;
      actx.createMediaStreamSource(stream).connect(an);
      var buf = new Float32Array(an.fftSize);
      (function loop() {
        an.getFloatTimeDomainData(buf);
        var s = 0; for (var i = 0; i < buf.length; i++) s += buf[i] * buf[i];
        var v = Math.max(0, Math.min(1, (10 * Math.log10(s / buf.length + 1e-12) + 60) / 50));
        level = Math.max(v, level * .92);
        btn.style.setProperty("--lvl", level.toFixed(3));
        raf = requestAnimationFrame(loop);
      })();
    }
    function micError(err) {
      var n = err && err.name || "errore";
      var msg = {
        NotAllowedError: "Il microfono è bloccato. Consenti l’accesso dall’icona nella barra degli indirizzi; su Mac controlla anche Impostazioni di Sistema → Privacy e sicurezza → Microfono, per questo browser.",
        SecurityError: "Il browser blocca il microfono su questa pagina. Apri il sito da https://973.live.",
        NotFoundError: "Nessun microfono trovato su questo dispositivo.",
        NotReadableError: "Il microfono è occupato da un’altra app (videochiamata, registratore) o il sistema lo blocca. Chiudila e riprova.",
        OverconstrainedError: "Il microfono non accetta le impostazioni richieste."
      }[n] || "Il microfono non parte.";
      setStatus(st, "err", msg + " (" + n + ")");
    }
    function start() {
      if (!window.isSecureContext) { setStatus(st, "err", "La registrazione funziona solo con https: apri il sito da https://973.live"); return; }
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
        setStatus(st, "err", "Questo browser non registra. Usa Chrome, Firefox o Safari aggiornati, oppure registra con un’app e invia il file da «contribuisci»."); return;
      }
      btn.disabled = true; setStatus(st, "work", "");
      waitHint = setTimeout(function () { setStatus(st, "work", "Consenti l’uso del microfono nella richiesta del browser."); }, 2500);
      navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
        .then(function (s) {
          clearTimeout(waitHint); setStatus(st, "", "");
          stream = s; rec = makeRecorder(); chunks = []; warned = false; wasHidden = false; endedByTrack = false; byLimit = false;
          rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
          rec.onstop = finish;
          rec.onerror = function (e) { setStatus(st, "err", "La registrazione si è interrotta (" + ((e.error && e.error.name) || "errore") + ")."); };
          stream.getAudioTracks().forEach(function (t) { t.addEventListener("ended", function () { endedByTrack = true; stop(); }); });
          rec.start(1000);
          try { actx = new (window.AudioContext || window.webkitAudioContext)(); meter(); } catch (e) { /* the meter is decoration */ }
          wake();
          t0 = Date.now(); btn.classList.add("on"); btn.setAttribute("aria-pressed", "true"); btn.disabled = false;
          label(T.stop, "0:00 / " + clock(LIMIT)); VIEW.progress(0, "rec", 0);
          tick = setInterval(function () {
            var el = (Date.now() - t0) / 1000;
            label(T.stop, clock(el) + " / " + clock(LIMIT));
            VIEW.progress(Math.min(1, el / LIMIT), "rec", level);
            if (el >= WARN && !warned) { warned = true; setStatus(st, "work", T.warn); }
            if (el >= LIMIT) { byLimit = true; stop(); }
          }, 250);
        }).catch(function (err) {
          clearTimeout(waitHint); btn.disabled = false;
          if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
          micError(err);
        });
    }
    function stop() { clearInterval(tick); if (rec && rec.state !== "inactive") rec.stop(); }
    function finish() {
      cancelAnimationFrame(raf); level = 0; btn.style.setProperty("--lvl", 0);
      if (actx) { try { actx.close(); } catch (e) {} } actx = null;
      stream.getTracks().forEach(function (t) { t.stop(); });
      sleep();
      blob = new Blob(chunks, { type: rec.mimeType || mime || "audio/webm" });
      dur = Math.min(LIMIT, (Date.now() - t0) / 1000);
      btn.classList.remove("on"); btn.setAttribute("aria-pressed", "false");
      label(T.done, clock(dur)); VIEW.progress(dur / LIMIT, "done", 0);
      if (url) URL.revokeObjectURL(url);
      url = URL.createObjectURL(blob); $("takeaudio").src = url; $("take").hidden = false;
      sent = false;
      if (!blob.size) { setStatus(st, "err", "La registrazione è vuota: riprova."); blob = null; }
      else if (blob.size > MAX) { setStatus(st, "err", "La registrazione supera " + (C.MAX_MB || 25) + " MB: rifalla più breve."); blob = null; }
      else if (!OPEN) setStatus(st, "", T.closed);
      else if (endedByTrack) setStatus(st, "err", T.ended);
      else if (wasHidden) setStatus(st, "err", T.hidden);
      else setStatus(st, byLimit ? "work" : "", byLimit ? T.limit : T.listen);
      ready();
    }
    function reset() {
      blob = null; sent = false; dur = 0; $("take").hidden = true; $("takeaudio").removeAttribute("src");
      label(T.idle); setStatus(st, "", ""); bar(br, null); VIEW.progress(0, "idle", 0); ready();
    }
    btn.addEventListener("click", function () {
      if (rec && rec.state === "recording") { stop(); return; }
      if (blob && !sent && !confirm("Cancellare la registrazione e farne una nuova?")) return;
      reset(); start();
    });
    $("redo").addEventListener("click", function () { if (confirm("Cancellare questa registrazione?")) reset(); });
    document.addEventListener("visibilitychange", function () {
      if (!(rec && rec.state === "recording")) return;
      if (document.hidden) wasHidden = true; else wake();   // the wake lock is dropped whenever the page is hidden
    });
    send.addEventListener("click", function () {
      if (!blob) return;
      var ext = extOf("", blob.type) || "webm", sub = KIND + "-" + rid();
      send.disabled = true; btn.disabled = true; busy++;
      setStatus(st, "work", T.sending); bar(br, .3);
      b64(blob).then(function (data) {
        bar(br, .6);
        var meta = Object.assign(metaFields(), { kind: KIND, invito: KIND, submission: sub, mime: blob.type, size: blob.size,
          duration_s: Math.round(dur), sent_at: new Date().toISOString(), page: "radio973-invito-1" });
        return post({ name: sub + "." + ext, data: data, deploy: ROOM, meta: clean(meta) });
      }).then(function () {
        sent = true; bar(br, 1);
        setStatus(st, "ok", T.ok);
        label(T.sent, "✓"); VIEW.progress(dur / LIMIT, "sent", 0);
      }, function (err) {
        bar(br, null);
        setStatus(st, "err", "Non confermato: " + err.message + ". La registrazione è ancora qui: riprova.");
      }).then(function () { btn.disabled = false; busy--; ready(); });
    });
    window.addEventListener("beforeunload", function (e) {
      if (busy || (blob && !sent) || (rec && rec.state === "recording")) { e.preventDefault(); e.returnValue = ""; }
    });
    reset();
  }

  document.addEventListener("DOMContentLoaded", function () {
    $("closed").hidden = OPEN;
    recorder();
  });
})();
