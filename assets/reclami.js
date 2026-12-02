/* 97.3 — short text messages to the drop box (no file): the reclami e suggerimenti box (progetto) and the
 * programme-suggestion box (palinsesto). The script appends each one to the Google Sheet "97.3 messaggi" and emails
 * the owner. "Ricevuto" only on {ok:true}. */
(function () {
  "use strict";
  var C = window.R973_CONFIG || {};

  function wire(form) {
    var st = form.querySelector(".status"), btn = form.querySelector("button[type=submit]"), tipo = form.querySelector("[name=tipo]");
    var hint = document.getElementById("ritirohint");
    function say(cls, t) { st.className = "status " + cls; st.textContent = t; }
    if (hint && tipo.tagName === "SELECT") tipo.addEventListener("change", function () { hint.hidden = tipo.value !== "ritiro"; });
    if (!C.DROPBOX_URL) { btn.disabled = true; say("", "L’invio apre prima del 5 dicembre."); }
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var box = form.querySelector("[name=messaggio]"), msg = box.value.trim();
      if (!msg) { say("err", "Scrivi un messaggio."); box.focus(); return; }
      var ref = form.querySelector("[name=riferimento]");
      if (ref && ref.value.trim()) msg += "\n\n[riferimento: " + ref.value.trim() + "]";
      btn.disabled = true; say("work", "invio in corso…");
      var meta = { kind: "messaggio", tipo: tipo.value, messaggio: msg, contatto: (form.querySelector("[name=contatto]") || {}).value || "",
        sent_at: new Date().toISOString(), page: "radio973-web-7" };
      fetch(C.DROPBOX_URL, { method: "POST", redirect: "follow", headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ name: "messaggio.json", data: "", deploy: "messaggi", meta: meta }) })
        .then(function (r) { return r.text(); }, function () { throw new Error("nessuna conferma dal server (connessione?)"); })
        .then(function (t) {
          var j; try { j = JSON.parse(t); } catch (x) { throw new Error("risposta del server non leggibile"); }
          if (!j.ok) throw new Error(j.error || "rifiutato dal server");
          say("ok", "Ricevuto. Grazie."); box.value = "";
          if (tipo.tagName === "SELECT") { form.reset(); if (hint) hint.hidden = true; }
        })
        .catch(function (err) { say("err", "Non confermato: " + err.message + ". Riprova."); })
        .then(function () { btn.disabled = false; });
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    document.querySelectorAll("#msgform, #suggform").forEach(wire);

    /* palinsesto: the suggestion box opens in a dialog and remembers which programme was selected */
    var dlg = document.getElementById("sugg"), open = document.getElementById("suggopen");
    if (!dlg || !open) return;
    open.addEventListener("click", function () {
      var ro = document.getElementById("readout"), ref = dlg.querySelector("[name=riferimento]"), refline = document.getElementById("suggref");
      var txt = ro ? ro.textContent.replace(/\s+/g, " ").trim() : "";
      if (/→/.test(txt)) { ref.value = txt; refline.textContent = "Riguardo a: " + txt; refline.hidden = false; }
      else { ref.value = ""; refline.hidden = true; }
      if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
      dlg.querySelector("textarea").focus();
    });
    dlg.querySelector(".x").addEventListener("click", function () { dlg.close ? dlg.close() : dlg.removeAttribute("open"); });
  });
})();
