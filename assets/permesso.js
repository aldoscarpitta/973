/* 97.3 — permesso: whoever gave a sound in December answers two separate questions (January on 973.live; a permanent sound
 * archive, if there is one). Sent as a message of tipo "permesso": one row in the Google Sheet "97.3 messaggi" + an email to
 * the owner, with the drop box script as it is. The row holds the exact questions shown, so the answer can be read alone. */
(function () {
  "use strict";
  var S = window.R973S;
  document.addEventListener("DOMContentLoaded", function () {
    var form = document.getElementById("permform"), st = form.querySelector(".status"), btn = form.querySelector("button[type=submit]");
    function val(n) { return form.querySelector("[name=" + n + "]").value.replace(/\s+/g, " ").trim(); }
    function pick(n) { var el = form.querySelector("[name=" + n + "]:checked"); return el ? el.value : ""; }
    function ask(n) { return form.querySelector("[data-ask=" + n + "] legend").textContent.replace(/\s+/g, " ").trim(); }
    function stop(n, t) { S.setStatus(st, "err", t); form.querySelector("[name=" + n + "]").focus(); }
    if (!S.OPEN) { btn.disabled = true; S.setStatus(st, "", "In questo momento non riceviamo risposte."); }
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!val("chi")) return stop("chi", "Manca il tuo nome.");
      if (!val("contatto")) return stop("contatto", "Manca un’email o un telefono: ci serve per essere sicuri che la risposta sia tua.");
      if (!val("suono")) return stop("suono", "Dicci di quale suono parliamo.");
      if (!pick("gennaio")) return stop("gennaio", "Manca la risposta alla domanda 1.");
      if (!pick("permanente")) return stop("permanente", "Manca la risposta alla domanda 2.");
      var g = pick("gennaio").toUpperCase(), p = pick("permanente").toUpperCase();
      var msg = ["gennaio: " + g + " · archivio permanente: " + p, "chi: " + val("chi"), "suono: " + val("suono"),
        "nome accanto al suono: " + (val("nome") || "nessuno"), "a chi altro chiedere: " + (val("altri") || "—"),
        "", ask("gennaio") + " " + g, ask("permanente") + " " + p].join("\n");
      btn.disabled = true; S.setStatus(st, "work", "invio in corso…");
      S.post({ name: "permesso.json", data: "", deploy: "messaggi", meta: { kind: "messaggio", tipo: "permesso", messaggio: msg,
        contatto: val("contatto"), sent_at: new Date().toISOString(), page: "radio973-web-9" } })
        .then(function () {
          form.reset();
          S.setStatus(st, "ok", "Ricevuto. Grazie" + (g === "SÌ" ? "." : ": il suono resta fuori dal sito."));
        }, function (err) { S.setStatus(st, "err", "Non confermato: " + err.message + ". Riprova."); })
        .then(function () { btn.disabled = false; });
    });
  });
})();
