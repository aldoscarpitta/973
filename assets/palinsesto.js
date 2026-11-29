/* 97.3 — palinsesto grid: hours down (06:00 → 05:00), broadcast days across. */
(function () {
  "use strict";
  var R = window.R973, P = R.P, HOUR = R.HOUR;
  var DAYS = Math.ceil((R.N + 12) / 24);          // 22: day 1 starts at 18:00, 12 h in
  var DAY0 = R.START - 12 * HOUR;                  // 5 Dec 06:00, start of broadcast day 1
  var LONG_WD = { lun: "lunedi", mar: "martedi", mer: "mercoledi", gio: "giovedi", ven: "venerdi", sab: "sabato", dom: "domenica" };
  var $ = function (id) { return document.getElementById(id); };
  var grid, wrap, cells = [], hay = [], hits = [], hitPos = -1, selCat = null;

  function idx(d, r) { var i = d * 24 + r - 12; return i >= 0 && i < R.N ? i : -1; }

  function build() {
    grid = $("grid"); wrap = $("wrap");
    var thead = "<thead><tr><th class='corner' scope='col'>ora</th>";
    for (var d = 0; d < DAYS; d++) {
      var ms = DAY0 + d * 24 * HOUR;
      thead += "<th scope='col' data-d='" + d + "'>" + R.dayLabel(ms) + "<small>giornata " + (d + 1) + "</small></th>";
    }
    thead += "</tr></thead>";
    var body = "<tbody>";
    for (var r = 0; r < 24; r++) {
      var h = (6 + r) % 24;
      body += "<tr><th class='h' scope='row' data-r='" + r + "'>" + (h < 10 ? "0" : "") + h + ":00</th>";
      for (d = 0; d < DAYS; d++) {
        var i = idx(d, r);
        if (i < 0) { body += "<td class='off' aria-label='nessuna trasmissione'>—</td>"; continue; }
        var s = P.slots[i], c = R.cat(s.c);
        body += "<td data-i='" + i + "' style='--c:" + c.bg + ";--fg:" + c.fg + "'><span class='c'>" + esc(c.it) + "</span>" +
          (s.title ? "<span class='tt'>" + esc(s.title) + "</span>" : "") +
          (s.m === "premiere" ? "<span class='m'>prima</span>" : "") + "</td>";
      }
      body += "</tr>";
    }
    grid.innerHTML = thead + body + "</tbody>";
    grid.querySelectorAll("td[data-i]").forEach(function (td) {
      var i = +td.dataset.i; cells[i] = td;
      var s = P.slots[i], c = R.cat(s.c), ms = R.slotStart(i), p = R.parts(ms);
      hay[i] = R.norm([c.it, c.kw, s.title, s.credits, R.MODES[s.m] || "", LONG_WD[p.weekday] || p.weekday,
        p.day + " dicembre", "ore " + p.hour].join(" "));
    });
    grid.addEventListener("click", function (e) {
      var td = e.target.closest("td[data-i]"); if (td) show(+td.dataset.i, null);
    });
  }

  function esc(s) { return String(s).replace(/[&<>"']/g, function (ch) { return "&#" + ch.charCodeAt(0) + ";"; }); }

  function describe(i, askedMs) {
    var s = P.slots[i], c = R.cat(s.c), ms = R.slotStart(i);
    var head = askedMs ? R.dayLabel(askedMs) + ", " + R.hm(askedMs) : R.dayLabel(ms) + ", " + R.hm(ms) + "–" + R.hm(ms + HOUR);
    var out = "<span class='din'>" + esc(head) + "</span> &nbsp;→&nbsp; " + esc(c.it);
    if (s.title) out += " — " + esc(s.title);
    if (s.credits) out += " · " + esc(s.credits);
    if (s.m && R.MODES[s.m]) out += " <span class='mut'>(" + R.MODES[s.m] + ")</span>";
    if (askedMs) out += " <span class='mut'>· fascia " + R.hm(ms) + "–" + R.hm(ms + HOUR) + "</span>";
    return out;
  }

  function show(i, askedMs, scroll) {
    grid.querySelectorAll("td.target").forEach(function (t) { t.classList.remove("target"); });
    var td = cells[i]; if (!td) return;
    void td.offsetWidth; td.classList.add("target");
    $("readout").innerHTML = describe(i, askedMs);
    if (scroll) scrollTo(td);
  }

  function scrollTo(td) {
    var w = wrap.getBoundingClientRect(), t = td.getBoundingClientRect();
    var headH = grid.tHead.getBoundingClientRect().height, colW = grid.querySelector("th.h").getBoundingClientRect().width;
    var left = wrap.scrollLeft + (t.left - w.left) - colW - (w.width - colW - t.width) / 2;
    var top = wrap.scrollTop + (t.top - w.top) - headH - (w.height - headH - t.height) / 2;
    var smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    wrap.scrollTo({ left: Math.max(0, left), top: Math.max(0, top), behavior: smooth ? "smooth" : "auto" });
  }

  /* ---- search by name / keyword (+ category chip) ---- */
  function search() {
    var q = R.norm($("q").value).trim(), toks = q ? q.split(/\s+/) : [];
    hits = []; hitPos = -1;
    var on = toks.length || selCat;
    grid.classList.toggle("searching", !!on);
    cells.forEach(function (td, i) {
      var s = P.slots[i];
      var ok = on && (!selCat || s.c === selCat) && toks.every(function (t) { return hay[i].indexOf(t) >= 0; });
      td.classList.toggle("hit", !!ok);
      if (ok) hits.push(i);
    });
    if (!on) { $("readout").textContent = ""; return; }
    $("readout").innerHTML = hits.length
      ? "<span class='din'>" + hits.length + (hits.length === 1 ? " ora" : " ore") + "</span> <span class='mut'>· premi “prossimo” o Invio per scorrerle</span>"
      : "nessun risultato";
  }
  function nextHit() {
    if (!hits.length) { search(); if (!hits.length) return; }
    if (hitPos < 0) {                                  // start from now, if inside the broadcast
      var now = R.slotIndex(Date.now()); hitPos = -1;
      if (now >= 0) for (var k = 0; k < hits.length; k++) if (hits[k] >= now) { hitPos = k - 1; break; }
    }
    hitPos = (hitPos + 1) % hits.length;
    show(hits[hitPos], null, true);
    $("readout").innerHTML += " <span class='mut'>· " + (hitPos + 1) + " di " + hits.length + "</span>";
  }

  function legend() {
    var ul = $("legend"), keys = ["contrib", "dj", "music", "choirs", "interviews", "field", "bagnore"];
    keys.forEach(function (k) {
      var c = R.cat(k), li = document.createElement("li"), b = document.createElement("button");
      b.type = "button"; b.textContent = c.it; b.style.setProperty("--c", c.bg); b.style.setProperty("--fg", c.fg);
      b.setAttribute("aria-pressed", "false");
      b.addEventListener("click", function () {
        selCat = selCat === k ? null : k;
        ul.querySelectorAll("button").forEach(function (x) { x.classList.remove("sel"); x.setAttribute("aria-pressed", "false"); });
        if (selCat) { b.classList.add("sel"); b.setAttribute("aria-pressed", "true"); }
        search();
      });
      li.appendChild(b); ul.appendChild(li);
    });
  }

  /* ---- what plays at a given time ---- */
  function days() {
    var sel = $("day");
    for (var d = 0; d <= DAYS; d++) {                  // calendar dates 5 → 27 Dec
      var ms = DAY0 + 12 * HOUR + d * 24 * HOUR, p = R.parts(ms);
      var o = document.createElement("option");
      o.value = p.year + "-12-" + ("0" + p.day).slice(-2);
      o.textContent = R.dayLabel(ms);
      sel.appendChild(o);
    }
    var t = Date.now(), p2 = R.parts(t);
    if (R.slotIndex(t) >= 0) { sel.value = p2.year + "-12-" + ("0" + p2.day).slice(-2); $("time").value = p2.hour + ":" + p2.minute; }
    else { sel.selectedIndex = 0; $("time").value = "18:00"; }
  }
  function go() {
    var v = $("time").value || "00:00", ms = R.romeToMs($("day").value, v.slice(0, 5)), i = R.slotIndex(ms);
    if (i < 0) {
      $("readout").innerHTML = "<span class='din'>" + esc(R.dayLabel(ms) + ", " + R.hm(ms)) + "</span> &nbsp;→&nbsp; fuori dalla trasmissione <span class='mut'>(dal 5 dic, ore 18:00, al 27 dic, ore 02:00)</span>";
      return;
    }
    show(i, ms, true);
  }
  function goNow(scroll) {
    var i = R.slotIndex(Date.now());
    if (i < 0) {
      $("readout").innerHTML = Date.now() < R.START ? "La trasmissione comincia il 5 dicembre alle 18:00." : "La trasmissione si è chiusa il 27 dicembre alle 02:00.";
      if (scroll) show(0, null, true);
      return;
    }
    show(i, null, scroll !== false);
  }

  /* ---- live marks ---- */
  function marks() {
    var i = R.slotIndex(Date.now());
    grid.querySelectorAll("td.now").forEach(function (t) { t.classList.remove("now"); });
    grid.querySelectorAll("th.today, th.nowrow").forEach(function (t) { t.classList.remove("today", "nowrow"); });
    if (i < 0) return;
    cells[i].classList.add("now");
    var d = Math.floor((i + 12) / 24), r = (i + 12) % 24;
    var th = grid.querySelector("thead th[data-d='" + d + "']"); if (th) th.classList.add("today");
    var rh = grid.querySelector("th.h[data-r='" + r + "']"); if (rh) rh.classList.add("nowrow");
  }

  document.addEventListener("DOMContentLoaded", function () {
    build(); legend(); days(); marks();
    $("q").addEventListener("input", search);
    $("q").addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); nextHit(); } });
    $("qnext").addEventListener("click", nextHit);
    $("go").addEventListener("click", go);
    $("time").addEventListener("keydown", function (e) { if (e.key === "Enter") go(); });
    $("nowbtn").addEventListener("click", function () { goNow(true); });
    setInterval(marks, 30e3);

    var u = new URLSearchParams(location.search);
    if (u.get("q")) { $("q").value = u.get("q"); search(); nextHit(); }
    else if (R.slotIndex(Date.now()) >= 0 || location.hash === "#ora") goNow(true);
  });
})();
