/* 97.3 — "registra ora": its own page (registra.html), like the old add-a-sound page. */
(function () {
  "use strict";
  var S = window.R973S, C = S.C, MAX = S.MAX, OPEN = S.OPEN, extOf = S.extOf, rid = S.rid, b64 = S.b64, post = S.post,
      clean = S.clean, setStatus = S.setStatus, bar = S.bar, busy = 0;
  var $ = function (id) { return document.getElementById(id); };
  /* ---- registra ora ---- */
  function recorder() {
    var btn = $("recbtn"), lbl = $("reclbl"), send = $("recsend"), st = $("recstatus"), br = $("recbar");
    var stream, rec, chunks, t0, tick, actx, raf, blob, url, mime, sent = false, waitHint;
    var LIMIT = C.RECORD_MAX_S || 300;
    function clock(s) { s = Math.floor(s); return Math.floor(s / 60) + ":" + ("0" + s % 60).slice(-2); }
    function ready() { send.disabled = !(blob && OPEN && !sent); }
    function pick() {
      var c = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus", "audio/webm", "audio/mp4;codecs=mp4a.40.2"];
      for (var i = 0; i < c.length; i++) try { if (MediaRecorder.isTypeSupported(c[i])) return c[i]; } catch (e) {}
      return "";
    }
    function makeRecorder() {
      mime = pick();
      try { return new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 128000 } : undefined); }
      catch (e) { mime = ""; return new MediaRecorder(stream); }            // let the browser choose
    }
    function meter() {
      var an = actx.createAnalyser(); an.fftSize = 1024;
      actx.createMediaStreamSource(stream).connect(an);
      var buf = new Float32Array(an.fftSize), sm = 0;
      (function loop() {
        an.getFloatTimeDomainData(buf);
        var s = 0; for (var i = 0; i < buf.length; i++) s += buf[i] * buf[i];
        var v = Math.max(0, Math.min(1, (10 * Math.log10(s / buf.length + 1e-12) + 60) / 50));
        sm = Math.max(v, sm * .9);
        btn.style.setProperty("--lvl", sm.toFixed(3));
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
      if (!window.isSecureContext) { setStatus(st, "err", "La registrazione funziona solo con https: apri https://973.live/contribuisci.html"); return; }
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
        setStatus(st, "err", "Questo browser non registra. Usa Chrome, Firefox o Safari aggiornati, oppure registra con un’app e invia il file da «contribuisci»."); return;
      }
      btn.disabled = true; setStatus(st, "work", "");
      waitHint = setTimeout(function () { setStatus(st, "work", "Consenti l’uso del microfono nella richiesta del browser."); }, 2500);
      navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
        .then(function (s) {
          clearTimeout(waitHint); setStatus(st, "", "");
          stream = s; rec = makeRecorder(); chunks = [];
          rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
          rec.onstop = finish;
          rec.onerror = function (e) { setStatus(st, "err", "La registrazione si è interrotta (" + ((e.error && e.error.name) || "errore") + ")."); };
          rec.start(1000);
          try { actx = new (window.AudioContext || window.webkitAudioContext)(); meter(); } catch (e) { /* the meter is decoration */ }
          t0 = Date.now(); btn.classList.add("on"); btn.setAttribute("aria-pressed", "true"); btn.disabled = false;
          lbl.innerHTML = "tocca per fermare<span class='t'>0:00</span>";
          tick = setInterval(function () {
            var el = (Date.now() - t0) / 1000;
            lbl.lastChild.textContent = clock(el);
            if (el >= LIMIT) stop();
          }, 250);
        }).catch(function (err) {
          clearTimeout(waitHint); btn.disabled = false;
          if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
          micError(err);
        });
    }
    function stop() { clearInterval(tick); if (rec && rec.state !== "inactive") rec.stop(); }
    function finish() {
      cancelAnimationFrame(raf); btn.style.setProperty("--lvl", 0);
      if (actx) actx.close(); actx = null;
      stream.getTracks().forEach(function (t) { t.stop(); });
      blob = new Blob(chunks, { type: rec.mimeType || mime || "audio/webm" });
      var dur = (Date.now() - t0) / 1000;
      btn.classList.remove("on"); btn.setAttribute("aria-pressed", "false");
      lbl.innerHTML = "registrato<span class='t'>" + clock(dur) + "</span>";
      if (url) URL.revokeObjectURL(url);
      url = URL.createObjectURL(blob); $("takeaudio").src = url; $("take").hidden = false;
      sent = false;
      if (!blob.size) { setStatus(st, "err", "La registrazione è vuota: riprova."); blob = null; }
      else if (blob.size > MAX) { setStatus(st, "err", "La registrazione supera " + (C.MAX_MB || 25) + " MB: rifalla più breve."); blob = null; }
      else setStatus(st, "", OPEN ? "Riascolta qui sotto, poi premi invia." : "L’invio non è ancora aperto.");
      ready();
    }
    function reset() {
      blob = null; sent = false; $("take").hidden = true; $("takeaudio").removeAttribute("src");
      lbl.innerHTML = "tocca per<br>registrare"; setStatus(st, "", ""); bar(br, null); ready();
    }
    btn.addEventListener("click", function () {
      if (rec && rec.state === "recording") { stop(); return; }
      if (blob && !sent && !confirm("Cancellare la registrazione e farne una nuova?")) return;
      reset(); start();
    });
    $("redo").addEventListener("click", function () { if (confirm("Cancellare questa registrazione?")) reset(); });
    send.addEventListener("click", function () {
      if (!blob) return;
      var ext = extOf("", blob.type) || "webm", sub = "registra-" + rid();
      send.disabled = true; btn.disabled = true; busy++;
      setStatus(st, "work", "invio in corso — non chiudere la pagina…"); bar(br, .3);
      b64(blob).then(function (data) {
        bar(br, .6);
        return post({ name: sub + "." + ext, data: data, deploy: C.DEPLOY || "radio",
          meta: clean({ kind: "registra", submission: sub, firma: $("recname").value.trim(), mime: blob.type, size: blob.size,
            sent_at: new Date().toISOString(), page: "radio973-web-2" }) });
      }).then(function () {
        sent = true; bar(br, 1);
        setStatus(st, "ok", "Ricevuto. Grazie: andrà in onda nelle fasce dei contributi.");
        lbl.innerHTML = "inviato<span class='t'>✓</span>";
      }, function (err) {
        bar(br, null);
        setStatus(st, "err", "Non confermato: " + err.message + ". La registrazione è ancora qui: riprova.");
      }).then(function () { btn.disabled = false; busy--; ready(); });
    });
    window.addEventListener("beforeunload", function (e) {
      if (busy || (blob && !sent) || (rec && rec.state === "recording")) { e.preventDefault(); e.returnValue = ""; }
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    $("closed").hidden = OPEN;
    recorder();
  });
})();
