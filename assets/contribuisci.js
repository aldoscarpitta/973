/* 97.3 — contributions: three forms + "registra ora". Everything goes to the Apps Script drop box.
 *
 * Request shape (what Radio973_dropbox.gs expects):
 *   POST DROPBOX_URL, Content-Type text/plain, body = JSON {name, data, deploy, meta}
 *   name: a file name whose extension says the format; data: base64 of the file ("" for a link-only entry);
 *   meta: the form fields + kind, submission id, part/parts.
 * text/plain and no upload-progress listener on purpose: either would make the browser send a CORS
 * preflight, which Apps Script does not answer. So progress is per file, not per byte.
 * "Ricevuto" is shown only when the script answers {ok:true}.
 */
(function () {
  "use strict";
  var C = window.R973_CONFIG || {};
  var MAX = (C.MAX_MB || 25) * 1024 * 1024;
  var OPEN = !!C.DROPBOX_URL;
  var ALLOWED = ["wav","aif","aiff","flac","mp3","ogg","oga","opus","m4a","mp4","aac","caf","amr","3gp","webm","weba","mkv"];
  var MIME_EXT = { "audio/mpeg":"mp3", "audio/mp3":"mp3", "audio/wav":"wav", "audio/x-wav":"wav", "audio/wave":"wav", "audio/flac":"flac",
    "audio/x-flac":"flac", "audio/ogg":"ogg", "audio/opus":"opus", "audio/mp4":"m4a", "audio/x-m4a":"m4a", "audio/aac":"aac",
    "audio/aiff":"aiff", "audio/x-aiff":"aiff", "audio/webm":"webm", "video/webm":"webm", "video/mp4":"mp4", "audio/amr":"amr", "audio/3gpp":"3gp" };
  var busy = 0;
  var $ = function (id) { return document.getElementById(id); };

  var CONSENT = "Il suono è mio, o ho il diritto di condividerlo. Accetto che vada in onda su 97.3 senza selezione e che resti nell’archivio del progetto. Se si riconoscono le voci di altre persone, ho chiesto il loro permesso.";
  var CONSENT_ALBUM = "Ho i diritti su questa musica, o il permesso di chi li ha, e accetto che vada in onda su 97.3 e resti nell’archivio del progetto.";
  function privacy() {
    return "Nome, email e note servono solo a citarti e, se serve, a contattarti per questo progetto; non vengono pubblicati né ceduti. Titolare dei dati: Aldo Scarpitta." +
      (C.CONTACT_EMAIL ? " Per ritirare un contributo scrivi a " + C.CONTACT_EMAIL + "." : "");
  }

  function mb(n) { return (n / 1048576).toFixed(n < 10485760 ? 1 : 0) + " MB"; }
  function extOf(name, type) {
    var m = /\.([a-z0-9]{2,5})$/i.exec(name || ""); var e = m ? m[1].toLowerCase() : "";
    if (ALLOWED.indexOf(e) >= 0) return e;
    return MIME_EXT[String(type || "").split(";")[0]] || "";
  }
  function rid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function b64(blob) {
    return new Promise(function (res, rej) {
      var fr = new FileReader();
      fr.onload = function () { var s = String(fr.result); res(s.slice(s.indexOf(",") + 1)); };
      fr.onerror = function () { rej(new Error("il file non si legge da questo dispositivo")); };
      fr.readAsDataURL(blob);
    });
  }
  function post(payload) {
    var ctl = new AbortController(), to = setTimeout(function () { ctl.abort(); }, 6 * 60e3);
    return fetch(C.DROPBOX_URL, { method: "POST", body: JSON.stringify(payload), redirect: "follow",
      headers: { "Content-Type": "text/plain;charset=utf-8" }, signal: ctl.signal })
      .then(function (r) { return r.text(); })
      .then(function (t) {
        var j; try { j = JSON.parse(t); } catch (e) { throw new Error("risposta del server non leggibile"); }
        if (!j.ok) throw new Error(j.error || "rifiutato dal server");
        return j;
      }, function (e) {
        throw new Error(e && e.name === "AbortError" ? "troppo tempo senza risposta" : "nessuna conferma dal server (connessione?)");
      })
      .finally(function () { clearTimeout(to); });
  }
  function clean(o) { var r = {}; Object.keys(o).forEach(function (k) { var v = o[k]; if (v !== "" && v != null) r[k] = v; }); return r; }
  function setStatus(el, cls, txt) { el.className = "status " + cls; el.textContent = txt; }
  function bar(el, frac) { if (frac == null) { el.hidden = true; return; } el.hidden = false; el.firstElementChild.style.width = Math.round(frac * 100) + "%"; }

  /* ---- accordion ---- */
  function accordion() {
    var opts = document.querySelectorAll(".opt");
    function open(sec, on) {
      var b = sec.querySelector(":scope > button"), p = sec.querySelector(".panel");
      b.setAttribute("aria-expanded", on ? "true" : "false"); p.hidden = !on;
    }
    opts.forEach(function (sec) {
      sec.querySelector(":scope > button").addEventListener("click", function () {
        var on = this.getAttribute("aria-expanded") !== "true";
        opts.forEach(function (s) { open(s, false); });
        open(sec, on);
        if (on) history.replaceState(null, "", "#" + sec.id);
      });
    });
    var h = location.hash.slice(1);
    var target = document.getElementById(h);
    if (target && target.classList.contains("opt")) open(target, true);
    if (h === "registra") target.scrollIntoView({ block: "start" });
  }

  /* ---- the three forms ---- */
  function wireForm(form) {
    var kind = form.dataset.kind, input = form.querySelector("input[type=file]"), list = form.querySelector(".files");
    var drop = form.querySelector(".drop"), st = form.querySelector(".status"), br = form.querySelector(".bar");
    var btn = form.querySelector("button[type=submit]");
    var files = [], sent = [], sub = null;

    function showFiles() {
      list.innerHTML = "";
      files.forEach(function (f, i) {
        var li = document.createElement("li"), bad = f.size > MAX ? "troppo grande" : (!extOf(f.name, f.type) ? "formato non riconosciuto" : "");
        li.className = bad ? "bad" : "";
        li.innerHTML = "<span></span><span class='sz'></span>";
        li.firstChild.textContent = (kind === "album" ? (i + 1) + ". " : "") + f.name + (sent[i] ? "  ✓" : "");
        li.lastChild.textContent = bad ? bad + " · " + mb(f.size) : mb(f.size);
        list.appendChild(li);
      });
    }
    function take(fl) {
      files = Array.prototype.slice.call(fl || []);
      if (kind === "album") files.sort(function (a, b) { return a.name.localeCompare(b.name, "it", { numeric: true }); });
      else files = files.slice(0, 1);
      sent = files.map(function () { return false; }); sub = null;
      setStatus(st, "", ""); showFiles();
    }
    input.addEventListener("change", function () { take(input.files); });
    ["dragenter", "dragover"].forEach(function (ev) { drop.addEventListener(ev, function () { drop.classList.add("over"); }); });
    ["dragleave", "drop"].forEach(function (ev) { drop.addEventListener(ev, function () { drop.classList.remove("over"); }); });

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!OPEN) { setStatus(st, "err", "L’invio non è ancora aperto."); return; }
      var fd = new FormData(form), f = {};
      fd.forEach(function (v, k) { if (k !== "file" && k !== "consenso") f[k] = String(v).trim(); });
      var missing = Array.prototype.filter.call(form.querySelectorAll("[required]"), function (el) {
        return el.type === "checkbox" ? !el.checked : !el.value.trim();
      });
      if (!files.length && !f.link) { setStatus(st, "err", kind === "album" ? "Carica almeno una traccia o incolla un link." : "Scegli un file" + (kind === "campo" ? " o incolla un link." : ".")); return; }
      if (missing.length) {
        var names = missing.map(function (el) { return el.type === "checkbox" ? "il consenso" : el.closest("label").querySelector("span").firstChild.textContent.trim(); });
        setStatus(st, "err", "Manca: " + names.join(", ") + "."); missing[0].focus(); return;
      }
      if (f.link && !/^https?:\/\/\S+\.\S+/.test(f.link)) { setStatus(st, "err", "Il link non sembra un indirizzo web."); return; }
      var bad = files.filter(function (x) { return x.size > MAX || !extOf(x.name, x.type); });
      if (bad.length) { setStatus(st, "err", bad[0].name + ": " + (bad[0].size > MAX ? "supera " + (C.MAX_MB || 25) + " MB. Per file grandi usa un link (WeTransfer, Drive…)." : "formato non riconosciuto.")); return; }

      sub = sub || kind + "-" + rid();
      var base = clean(Object.assign({ kind: kind, submission: sub, sent_at: new Date().toISOString(), page: "radio973-web-1" }, f));
      btn.disabled = true; busy++;
      var todo = files.map(function (x, i) { return i; }).filter(function (i) { return !sent[i]; });
      var chain = Promise.resolve();
      if (!files.length) {                       // link only
        chain = chain.then(function () { setStatus(st, "work", "invio in corso…"); bar(br, .5);
          return post({ name: "link.json", data: "", deploy: C.DEPLOY || "radio", meta: Object.assign({ parts: 0 }, base) }); });
      }
      todo.forEach(function (i, k) {
        chain = chain.then(function () {
          var file = files[i], ext = extOf(file.name, file.type);
          setStatus(st, "work", (files.length > 1 ? "invio " + (i + 1) + " di " + files.length + " · " : "invio · ") + file.name + " — non chiudere la pagina…");
          bar(br, k / todo.length + .05);
          return b64(file).then(function (data) {
            return post({ name: sub + "-" + ("0" + (i + 1)).slice(-2) + "." + ext, data: data, deploy: C.DEPLOY || "radio",
              meta: Object.assign({ part: i + 1, parts: files.length, original_name: file.name, size: file.size, mime: file.type }, base) });
          }).then(function () { sent[i] = true; showFiles(); });
        });
      });
      chain.then(function () {
        bar(br, 1);
        setStatus(st, "ok", kind === "album" ? "Ricevuto" + (files.length ? " (" + files.length + (files.length === 1 ? " traccia" : " tracce") + ")" : "") + ". Grazie: ti scriviamo all’indirizzo che hai lasciato."
          : "Ricevuto. Grazie: andrà in onda nelle fasce dei contributi.");
        form.reset(); files = []; sent = []; sub = null; showFiles();
      }, function (err) {
        bar(br, null);
        var done = sent.filter(Boolean).length;
        setStatus(st, "err", "Non confermato: " + err.message + "." + (done ? " " + done + " di " + files.length + " file sono arrivati; premi di nuovo “invia” per mandare gli altri." : " Riprova."));
      }).then(function () { btn.disabled = false; busy--; setTimeout(function () { if (!busy) bar(br, null); }, 1500); });
    });
  }

  /* ---- registra ora ---- */
  function recorder() {
    var btn = $("recbtn"), lbl = $("reclbl"), send = $("recsend"), st = $("recstatus"), br = $("recbar");
    var stream, rec, chunks, t0, tick, actx, raf, blob, url, mime, sent = false;
    var LIMIT = C.RECORD_MAX_S || 300;
    function clock(s) { s = Math.floor(s); return Math.floor(s / 60) + ":" + ("0" + s % 60).slice(-2); }
    function ready() { send.disabled = !(blob && $("recconsent").checked && OPEN && !sent); }
    function pick() {
      var c = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus", "audio/webm", "audio/mp4;codecs=mp4a.40.2"];
      for (var i = 0; i < c.length; i++) if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(c[i])) return c[i];
      return "";
    }
    function meter() {
      var an = actx.createAnalyser(); an.fftSize = 1024;
      actx.createMediaStreamSource(stream).connect(an);
      var buf = new Float32Array(an.fftSize), sm = 0;
      (function loop() {
        an.getFloatTimeDomainData(buf);
        var s = 0; for (var i = 0; i < buf.length; i++) s += buf[i] * buf[i];
        var db = 10 * Math.log10(s / buf.length + 1e-12), v = Math.max(0, Math.min(1, (db + 60) / 50));
        sm = Math.max(v, sm * .9);
        btn.style.setProperty("--lvl", sm.toFixed(3));
        raf = requestAnimationFrame(loop);
      })();
    }
    function start() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
        setStatus(st, "err", "Questo browser non registra. Registra con l’app del telefono e usa “affida un suono”."); return;
      }
      btn.disabled = true; setStatus(st, "", "");
      navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
        .then(function (s) {
          stream = s; mime = pick();
          rec = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 128000 } : undefined);
          chunks = [];
          rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
          rec.onstop = finish;
          rec.start(1000);
          try { actx = new (window.AudioContext || window.webkitAudioContext)(); meter(); } catch (e) { /* meter is decoration */ }
          t0 = Date.now(); btn.classList.add("on"); btn.setAttribute("aria-pressed", "true"); btn.disabled = false;
          lbl.innerHTML = "tocca per fermare<span class='t'>0:00</span>";
          tick = setInterval(function () {
            var el = (Date.now() - t0) / 1000;
            lbl.lastChild.textContent = clock(el);
            if (el >= LIMIT) stop();
          }, 250);
        }, function (err) {
          btn.disabled = false;
          setStatus(st, "err", err && err.name === "NotAllowedError" ? "Il microfono è bloccato: consenti l’accesso nelle impostazioni del browser e riprova."
            : "Nessun microfono disponibile (" + (err && err.name || "errore") + ").");
        });
    }
    function stop() { clearInterval(tick); if (rec && rec.state !== "inactive") rec.stop(); }
    function finish() {
      cancelAnimationFrame(raf); btn.style.setProperty("--lvl", 0);
      if (actx) actx.close(); actx = null;
      stream.getTracks().forEach(function (t) { t.stop(); });
      var type = (rec.mimeType || mime || "audio/webm");
      blob = new Blob(chunks, { type: type });
      var dur = (Date.now() - t0) / 1000;
      btn.classList.remove("on"); btn.setAttribute("aria-pressed", "false");
      lbl.innerHTML = "registrato<span class='t'>" + clock(dur) + "</span>";
      if (url) URL.revokeObjectURL(url);
      url = URL.createObjectURL(blob); $("takeaudio").src = url; $("take").hidden = false;
      sent = false; ready();
      if (blob.size > MAX) { setStatus(st, "err", "La registrazione supera " + (C.MAX_MB || 25) + " MB: rifalla più breve."); blob = null; ready(); }
      else if (!OPEN) setStatus(st, "", "L’invio non è ancora aperto.");
      else if (!$("recconsent").checked) setStatus(st, "", "Riascolta, poi spunta il consenso qui sotto e invia.");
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
    $("recconsent").addEventListener("change", ready);
    send.addEventListener("click", function () {
      if (!blob) return;
      var ext = extOf("", blob.type) || "webm", sub = "registra-" + rid();
      send.disabled = true; btn.disabled = true; busy++;
      setStatus(st, "work", "invio in corso — non chiudere la pagina…"); bar(br, .3);
      b64(blob).then(function (data) {
        bar(br, .6);
        return post({ name: sub + "." + ext, data: data, deploy: C.DEPLOY || "radio",
          meta: clean({ kind: "registra", submission: sub, firma: $("recname").value.trim(), mime: blob.type, size: blob.size,
            sent_at: new Date().toISOString(), page: "radio973-web-1" }) });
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
    document.querySelectorAll("[data-consent]").forEach(function (el) { el.textContent = el.dataset.consent === "album" ? CONSENT_ALBUM : CONSENT; });
    document.querySelectorAll("[data-privacy]").forEach(function (el) { el.textContent = privacy(); });
    document.querySelectorAll("[data-maxmb]").forEach(function (el) { el.textContent = C.MAX_MB || 25; });
    $("closed").hidden = OPEN;
    if (!OPEN) document.querySelectorAll("form button[type=submit]").forEach(function (b) { b.disabled = true; });
    accordion();
    document.querySelectorAll("form[data-kind]").forEach(wireForm);
    recorder();
  });
})();
