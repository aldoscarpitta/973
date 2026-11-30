/* 97.3 — shared sending helpers for contribuisci, registra, reclami.
 * Request shape (Radio973_dropbox.gs): POST DROPBOX_URL, Content-Type text/plain, body = JSON {name, data, deploy, meta}.
 * text/plain and no upload-progress listener on purpose: either would make the browser send a CORS preflight,
 * which Apps Script does not answer. "Ricevuto" only when the script answers {ok:true}.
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


  window.R973S = { C: C, MAX: MAX, OPEN: OPEN, ALLOWED: ALLOWED, mb: mb, extOf: extOf, rid: rid, b64: b64, post: post,
    clean: clean, setStatus: setStatus, bar: bar, busy: 0 };
})();
