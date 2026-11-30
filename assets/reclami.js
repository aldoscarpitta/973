/* 97.3 — reclami e suggerimenti: a text message to the drop box (no file). The script appends it to the
 * Google Sheet "97.3 messaggi". "Ricevuto" only on {ok:true}. */
(function () {
  "use strict";
  var C = window.R973_CONFIG || {};
  document.addEventListener("DOMContentLoaded", function () {
    var form = document.getElementById("msgform"); if (!form) return;
    var st = form.querySelector(".status"), btn = form.querySelector("button[type=submit]"), tipo = form.querySelector("[name=tipo]");
    function say(cls, t) { st.className = "status " + cls; st.textContent = t; }
    tipo.addEventListener("change", function () { document.getElementById("ritirohint").hidden = tipo.value !== "ritiro"; });
    if (!C.DROPBOX_URL) { btn.disabled = true; say("", "La cassetta apre prima del 5 dicembre."); }
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var msg = form.querySelector("[name=messaggio]").value.trim();
      if (!msg) { say("err", "Scrivi un messaggio."); form.querySelector("[name=messaggio]").focus(); return; }
      btn.disabled = true; say("work", "invio in corso…");
      var meta = { kind: "messaggio", tipo: tipo.value, messaggio: msg, contatto: form.querySelector("[name=contatto]").value.trim(),
        sent_at: new Date().toISOString(), page: "radio973-web-2" };
      fetch(C.DROPBOX_URL, { method: "POST", redirect: "follow", headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ name: "messaggio.json", data: "", deploy: "messaggi", meta: meta }) })
        .then(function (r) { return r.text(); })
        .then(function (t) {
          var j; try { j = JSON.parse(t); } catch (x) { throw new Error("risposta del server non leggibile"); }
          if (!j.ok) throw new Error(j.error || "rifiutato dal server");
          say("ok", "Ricevuto. Grazie."); form.reset(); document.getElementById("ritirohint").hidden = true;
        }, function () { throw new Error("nessuna conferma dal server (connessione?)"); })
        .catch(function (err) { say("err", "Non confermato: " + err.message + ". Riprova."); })
        .then(function () { btn.disabled = false; });
    });
  });
})();
