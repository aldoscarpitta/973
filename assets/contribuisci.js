/* 97.3 — contribuisci: three forms (suono, album, campo), each with files or a link. "Registra ora" is registra.html. */
(function () {
  "use strict";
  var S = window.R973S, C = S.C, MAX = S.MAX, OPEN = S.OPEN;
  var RIGHTS = { album: 1, campo: 1 };          // only these ask for the rights checkbox

  var TERMS = "Inviando, il suono va in onda su 97.3 così com’è e resta nell’archivio della radio. " +
    "Firma, note e contatti servono solo a citarti e, se lo chiedi, a ricontattarti: non li pubblichiamo altrove e non li cediamo. " +
    "Per ritirare un contributo scrivi nella cassetta dei reclami, nella pagina progetto. ";

  /* ---- accordion ---- */
  function accordion() {
    var opts = document.querySelectorAll(".opt[id]");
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
    var t = document.getElementById(location.hash.slice(1));
    if (t && t.classList.contains("opt") && t.querySelector(".panel")) open(t, true);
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
      if (!OPEN) { S.setStatus(st, "err", "L’invio non è ancora aperto."); return; }
      var f = {};
      new FormData(form).forEach(function (v, k) { if (k !== "file" && k !== "diritti") f[k] = String(v).trim(); });
      if (!files.length && !f.link) { S.setStatus(st, "err", kind === "album" ? "Carica le tracce o incolla un link." : "Scegli un file o incolla un link."); return; }
      if (f.link && !/^https?:\/\/\S+\.\S+/.test(f.link)) { S.setStatus(st, "err", "Il link non sembra un indirizzo web (deve iniziare con https://)."); return; }
      var missing = Array.prototype.filter.call(form.querySelectorAll("[required]"), function (el) { return !el.value.trim(); });
      if (missing.length) {
        S.setStatus(st, "err", "Manca: " + missing.map(function (el) { return el.closest("label").querySelector("span").firstChild.textContent.trim(); }).join(", ") + ".");
        missing[0].focus(); return;
      }
      if (RIGHTS[kind] && !form.querySelector("[name=diritti]").checked) { S.setStatus(st, "err", "Spunta la casella sui diritti."); form.querySelector("[name=diritti]").focus(); return; }
      var bad = files.filter(function (x) { return x.size > MAX || !S.extOf(x.name, x.type); });
      if (bad.length) { S.setStatus(st, "err", bad[0].name + ": " + (bad[0].size > MAX ? "supera " + (C.MAX_MB || 25) + " MB. Per file grandi incolla un link." : "formato non riconosciuto.")); return; }

      sub = sub || kind + "-" + S.rid();
      var base = S.clean(Object.assign({ kind: kind, submission: sub, sent_at: new Date().toISOString(), page: "radio973-web-3",
        rights: RIGHTS[kind] ? true : undefined }, f));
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
        S.setStatus(st, "ok", kind === "album"
          ? "Ricevuto" + (n ? " (" + n + (n === 1 ? " traccia" : " tracce") + ")" : "") + ". Grazie: andrà in onda nelle fasce dei contributi."
          : "Ricevuto" + (n > 1 ? " (" + n + " file)" : "") + ". Grazie: andrà in onda nelle fasce dei contributi.");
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
    if (location.hash === "#registra") { location.replace("registra.html"); return; }   // old links and QR codes
    if (location.hash === "#suono") history.replaceState(null, "", "#campo");          // the old 01 option
    document.querySelectorAll("[data-terms]").forEach(function (el) {
      el.textContent = TERMS;
      var a = document.createElement("a"); a.href = "privacy.html"; a.textContent = "Informativa privacy"; el.appendChild(a);
    });
    document.querySelectorAll("[data-maxmb]").forEach(function (el) { el.textContent = C.MAX_MB || 25; });
    document.getElementById("closed").hidden = OPEN;
    if (!OPEN) document.querySelectorAll("form button[type=submit]").forEach(function (b) { b.disabled = true; });
    accordion();
    document.querySelectorAll("form[data-kind]").forEach(wireForm);
  });
})();
