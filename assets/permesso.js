/* 97.3 — permesso: the page opens from a personal link that names the sound after the #, words joined by hyphens:
 *   973.live/permesso#Leggera-Electric-Folk-Band
 * Two separate questions, a name, an optional note. Sent as a message of tipo "permesso": one row in the Google Sheet
 * "97.3 messaggi" + an email, with the drop box script as it is. Without a sound in the link there is no form. */
(function () {
  "use strict";
  var S = window.R973S;
  function sound() {
    var h = location.hash.slice(1);
    try { h = decodeURIComponent(h); } catch (e) { /* as it is */ }
    return h.replace(/[-_+\s]+/g, " ").trim().slice(0, 200);
  }
  document.addEventListener("DOMContentLoaded", function () {
    var form = document.getElementById("permform"), st = form.querySelector(".status"), btn = form.querySelector("button[type=submit]");
    function open() {
      var s = sound();
      document.getElementById("nolink").hidden = !!s; form.hidden = !s;
      document.getElementById("suono").textContent = s; S.setStatus(st, "", "");
    }
    open(); window.addEventListener("hashchange", function () { form.reset(); open(); });
    function val(n) { return form.querySelector("[name=" + n + "]").value.replace(/\s+/g, " ").trim(); }
    function pick(n) { var el = form.querySelector("[name=" + n + "]:checked"); return el ? el.value.toUpperCase() : ""; }
    function ask(n) { return form.querySelector("[data-ask=" + n + "] legend").textContent.replace(/\s+/g, " ").trim(); }
    function stop(n, t) { S.setStatus(st, "err", t); form.querySelector("[name=" + n + "]").focus(); }
    if (!S.OPEN) { btn.disabled = true; S.setStatus(st, "", "In questo momento non riceviamo risposte."); }
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var g = pick("gennaio"), p = pick("permanente");
      if (!g) return stop("gennaio", "Manca la prima risposta.");
      if (!p) return stop("permanente", "Manca la seconda risposta.");
      if (!val("chi")) return stop("chi", "Manca il tuo nome.");
      var msg = ["gennaio: " + g + " · archivio permanente: " + p, "suono: " + sound(), "chi: " + val("chi"), "nota: " + (val("nota") || "—"),
        "", ask("gennaio") + " " + g, ask("permanente") + " " + p].join("\n");
      btn.disabled = true; S.setStatus(st, "work", "invio in corso…");
      S.post({ name: "permesso.json", data: "", deploy: "messaggi", meta: { kind: "messaggio", tipo: "permesso", messaggio: msg,
        contatto: "", sent_at: new Date().toISOString(), page: "radio973-web-10" } })
        .then(function () {
          form.reset();
          S.setStatus(st, "ok", g === "SÌ" ? "Ricevuto. Grazie." : "Ricevuto. Grazie: il suono resta fuori dal sito.");
        }, function (err) { S.setStatus(st, "err", "Non confermato: " + err.message + ". Riprova."); })
        .then(function () { btn.disabled = false; });
    });
  });
})();
