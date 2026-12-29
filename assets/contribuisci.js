/* 97.3 — contribuisci: one form for any material (files or a link, free "che cos'è").
 * 29 Dec 2026: "registra ora" is closed; two separate consents (January on 973.live: required; permanent sound archive:
 * optional). Both answers, the exact words shown and the time go into the metadata: meta.consents. */
(function () {
  "use strict";
  var S = window.R973S, C = S.C, MAX = S.MAX, OPEN = S.OPEN;
  var RIGHTS = { invio: 1 };                     // forms that ask for the first consent

  var TERMS = "Sul sito i suoni si ascoltano e basta, non c’è un tasto per scaricarli; chi ascolta online, però, può sempre registrare. " +
    "Titolo e firma possono comparire accanto al suono, note e contatto no. " +
    "Per ritirare un contributo scrivi nella cassetta dei reclami, nella pagina progetto. ";

  function consents(form) {                      // what was asked, in the words on the page, and what was answered
    function words(k) { var el = form.querySelector("[data-consenso=" + k + "]"); return el ? el.textContent.replace(/\s+/g, " ").trim() : ""; }
    return { gennaio: form.querySelector("[name=diritti]").checked, permanente: form.querySelector("[name=permanente]").checked,
      testo_gennaio: words("gennaio"), testo_permanente: words("permanente"), at: new Date().toISOString() };
  }

  function wireForm(form) {
    var kind = form.dataset.kind, input = form.querySelector("input[type=file]"), list = form.querySelector(".files");
    var drop = form.querySelector(".drop"), st = form.querySelector(".status"), br = form.querySelector(".bar");
    var btn = form.querySelector("button[type=submit]"), link = form.querySelector("[name=link]"), hint = form.querySelector(".drivehint");
    var files = [], sent = [], sub = null;

    function showFiles() {
      list.innerHTML = "";
      files.forEach(function (f, i) {
        var li = document.createElement("li"), bad = f.size > MAX ? "troppo grande" : (!S.extOf(f.name, f.type) ? "formato non riconosciuto" : "");
        li.className = bad ? "bad" : "";
        li.innerHTML = "<span></span><span class='sz'></span>";
        li.firstChild.textContent = (files.length > 1 ? (i + 1) + ". " : "") + f.name + (sent[i] ? "  ✓" : "");
        li.lastChild.textContent = bad ? bad + " · " + S.mb(f.size) : S.mb(f.size);
        list.appendChild(li);
      });
    }
    function take(fl) {
      files = Array.prototype.slice.call(fl || []);
      files.sort(function (a, b) { return a.name.localeCompare(b.name, "it", { numeric: true }); });
      sent = files.map(function () { return false; }); sub = null;
      S.setStatus(st, "", ""); showFiles();
    }
    input.addEventListener("change", function () { take(input.files); });
    ["dragenter", "dragover"].forEach(function (ev) { drop.addEventListener(ev, function () { drop.classList.add("over"); }); });
    ["dragleave", "drop"].forEach(function (ev) { drop.addEventListener(ev, function () { drop.classList.remove("over"); }); });
    link.addEventListener("input", function () { hint.hidden = !/drive\.google|docs\.google/.test(link.value); });

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!OPEN) { S.setStatus(st, "err", "In questo momento non riceviamo suoni."); return; }
      var f = {};
      new FormData(form).forEach(function (v, k) { if (k !== "file" && k !== "diritti" && k !== "permanente") f[k] = String(v).trim(); });
      if (!files.length && !f.link) { S.setStatus(st, "err", "Scegli uno o più file, o incolla un link."); return; }
      if (f.link && !/^https?:\/\/\S+\.\S+/.test(f.link)) { S.setStatus(st, "err", "Il link non sembra un indirizzo web (deve iniziare con https://)."); return; }
      var missing = Array.prototype.filter.call(form.querySelectorAll("[required]"), function (el) { return !el.value.trim(); });
      if (missing.length) {
        S.setStatus(st, "err", "Manca: " + missing.map(function (el) { return el.closest("label").querySelector("span").firstChild.textContent.trim(); }).join(", ") + ".");
        missing[0].focus(); return;
      }
      if (RIGHTS[kind] && !form.querySelector("[name=diritti]").checked) { S.setStatus(st, "err", "Manca il tuo sì: spunta la prima casella. La seconda è facoltativa."); form.querySelector("[name=diritti]").focus(); return; }
      var bad = files.filter(function (x) { return x.size > MAX || !S.extOf(x.name, x.type); });
      if (bad.length) { S.setStatus(st, "err", bad[0].name + ": " + (bad[0].size > MAX ? "supera " + (C.MAX_MB || 25) + " MB. Per file grandi incolla un link." : "formato non riconosciuto.")); return; }

      sub = sub || kind + "-" + S.rid();
      var base = S.clean(Object.assign({ kind: kind, submission: sub, sent_at: new Date().toISOString(), page: "radio973-web-9",
        rights: RIGHTS[kind] ? true : undefined, consents: RIGHTS[kind] ? consents(form) : undefined }, f));
      btn.disabled = true; S.busy++;
      var todo = files.map(function (x, i) { return i; }).filter(function (i) { return !sent[i]; });
      var chain = Promise.resolve();
      if (!files.length) {
        chain = chain.then(function () { S.setStatus(st, "work", "invio in corso…"); S.bar(br, .5);
          return S.post({ name: "link.json", data: "", deploy: C.DEPLOY || "radio", meta: Object.assign({ parts: 0 }, base) }); });
      }
      todo.forEach(function (i, k) {
        chain = chain.then(function () {
          var file = files[i], ext = S.extOf(file.name, file.type);
          S.setStatus(st, "work", (files.length > 1 ? "invio " + (i + 1) + " di " + files.length + " · " : "invio · ") + file.name + " — non chiudere la pagina…");
          S.bar(br, k / todo.length + .05);
          return S.b64(file).then(function (data) {
            return S.post({ name: sub + "-" + ("0" + (i + 1)).slice(-2) + "." + ext, data: data, deploy: C.DEPLOY || "radio",
              meta: Object.assign({ part: i + 1, parts: files.length, original_name: file.name, size: file.size, mime: file.type }, base) });
          }).then(function () { sent[i] = true; showFiles(); });
        });
      });
      chain.then(function () {
        S.bar(br, 1);
        var n = files.length;
        S.setStatus(st, "ok", "Ricevuto" + (n > 1 ? " (" + n + " file)" : "") + ". Grazie. Lo ascoltiamo prima di metterlo online.");
        form.reset(); files = []; sent = []; sub = null; showFiles(); hint.hidden = true;
      }, function (err) {
        S.bar(br, null);
        var done = sent.filter(Boolean).length;
        S.setStatus(st, "err", "Non confermato: " + err.message + "." + (done ? " " + done + " di " + files.length + " file sono arrivati; premi di nuovo “invia” per mandare gli altri." : " Riprova."));
      }).then(function () { btn.disabled = false; S.busy--; setTimeout(function () { if (!S.busy) S.bar(br, null); }, 1500); });
    });
  }

  window.addEventListener("beforeunload", function (e) { if (S.busy) { e.preventDefault(); e.returnValue = ""; } });

  document.addEventListener("DOMContentLoaded", function () {
    if (/^#(suono|album|campo|registra)$/.test(location.hash)) location.replace("#invia");   // older links and QR codes
    document.querySelectorAll("[data-terms]").forEach(function (el) {
      el.textContent = TERMS;
      var a = document.createElement("a"); a.href = "privacy.html"; a.textContent = "Informativa privacy"; el.appendChild(a);
    });
    document.querySelectorAll("[data-maxmb]").forEach(function (el) { el.textContent = C.MAX_MB || 25; });
    document.getElementById("closed").hidden = OPEN;
    if (!OPEN) document.querySelectorAll("form button[type=submit]").forEach(function (b) { b.disabled = true; });
    document.querySelectorAll("form[data-kind]").forEach(wireForm);
  });
})();
