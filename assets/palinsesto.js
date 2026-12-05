/* 97.3 — palinsesto as a timeline: broadcast days across (06:00 → 06:00), time down, one block per programme at its
 * real start and length (R.BLOCKS, see common.js). Public view: the PUBLIC title (and credits) set in the grid
 * console; a block without one shows its category's name (v7.2, darker block), or "?". Modes are never shown. Hour labels sit on the hour lines. */
(function () {
  "use strict";
  var R = window.R973, HOUR = R.HOUR, DAY = 24 * HOUR, BL = R.BLOCKS;
  var DAYS = Math.ceil((R.N + 12) / 24);          // 22: day 1 starts at 18:00, 12 h in
  var DAY0 = R.START - 12 * HOUR;                  // 5 Dec 06:00, start of broadcast day 1
  var LONG_WD = { lun: "lunedi", mar: "martedi", mer: "mercoledi", gio: "giovedi", ven: "venerdi", sab: "sabato", dom: "domenica" };
  var $ = function (id) { return document.getElementById(id); };
  var grid, wrap, HH, PPM, PAD = 12;               // hour height (px), pixels per minute, top padding for the 06:00 label
  var pieces = [], hay = [], hits = [], hitPos = -1;

  function esc(s) { return String(s).replace(/[&<>"']/g, function (ch) { return "&#" + ch.charCodeAt(0) + ";"; }); }
  function y(ms, dayStart) { return PAD + (ms - dayStart) / 60000 * PPM; }

  function build() {
    grid = $("grid"); wrap = $("wrap");
    HH = parseFloat(getComputedStyle(grid).getPropertyValue("--hh")) || 58; PPM = HH / 60;
    var bodyH = PAD + 24 * HH + PAD;
    var h = "<div class='tl-head'><div class='tl-corner'>ora</div>";
    for (var d = 0; d < DAYS; d++) {
      var ms = DAY0 + d * DAY;
      h += "<div class='tl-day' data-d='" + d + "'>" + R.dayLabel(ms) + "<small>giornata " + (d + 1) + "</small></div>";
    }
    h += "</div><div class='tl-body' style='height:" + bodyH + "px'><div class='tl-hours'>";
    for (var r = 0; r <= 24; r++) {
      var hr = (6 + r) % 24;
      h += "<span data-r='" + r + "' style='top:" + (PAD + r * HH) + "px'>" + (hr < 10 ? "0" : "") + hr + ":00</span>";
    }
    h += "</div><div class='tl-cols'>";
    for (d = 0; d < DAYS; d++) {
      var ds = DAY0 + d * DAY, de = ds + DAY, col = "";
      if (ds < R.START) col += off(ds, ds, R.START);                       // before the opening
      if (de > R.END) col += off(ds, R.END, de);                           // after the closing
      BL.forEach(function (b, k) {
        var s = Math.max(b.s, ds, R.START), e = Math.min(b.e, de, R.END);
        if (e <= s) return;
        var top = y(s, ds), ht = (e - s) / 60000 * PPM, id = pieces.length;
        var cls = (b.title ? "blk t" : b.cat ? "blk k" : "blk q") + (b.s < s ? " cont-up" : "") + (b.e > e ? " cont-down" : "") + (ht < 30 ? " short" : "");
        pieces.push({ k: k, d: d, s: s, e: e });
        col += "<div class='" + cls + "' data-p='" + id + "' data-k='" + k + "' style='top:" + top + "px;height:" + ht + "px' title='" +
          esc(R.hm(b.s) + "–" + R.hm(b.e) + "  " + R.blockText(k)) + "'>" +
          (b.title ? "<span class='c'>" + esc(b.title) + "</span>" + (b.credits ? "<span class='tt'>" + esc(b.credits) + "</span>" : "")
                   : "<span class='c'>" + esc(b.cat || "?") + "</span>") + "</div>";
      });
      h += "<div class='tl-col' data-d='" + d + "' style='--pad:" + PAD + "px'>" + col + "</div>";
    }
    h += "<div class='tl-now' id='nowline' hidden><i>ora</i></div></div></div>";
    grid.innerHTML = h;
    BL.forEach(function (b, k) {
      var p = R.parts(b.s);
      hay[k] = (b.title || b.cat) ? R.norm([b.title || b.cat, b.credits, LONG_WD[p.weekday] || p.weekday, p.day + " dicembre", "ore " + p.hour].join(" ")) : "";
    });
    grid.addEventListener("click", function (e) {
      var el = e.target.closest(".blk"); if (el) show(+el.dataset.p, null, false);
    });
  }
  function off(dayStart, s, e) {
    return "<div class='blk off' aria-hidden='true' style='top:" + y(s, dayStart) + "px;height:" + (e - s) / 60000 * PPM + "px'></div>";
  }

  function describe(k, askedMs) {
    var b = BL[k], same = R.dayLabel(b.s) === R.dayLabel(b.e - 1);
    var span = R.dayLabel(b.s) + ", " + R.hm(b.s) + "–" + (same ? "" : R.dayLabel(b.e) + ", ") + R.hm(b.e);
    var head = askedMs ? R.dayLabel(askedMs) + ", " + R.hm(askedMs) : span;
    var out = "<span class='din'>" + esc(head) + "</span> &nbsp;→&nbsp; " + esc(R.blockText(k));
    if (askedMs) out += " <span class='mut'>· " + esc(R.hm(b.s) + "–" + R.hm(b.e)) + "</span>";
    return out;
  }
  function pieceFor(k, ms) {                       // the piece of block k in the column that contains ms (or the first)
    var first = -1;
    for (var i = 0; i < pieces.length; i++) if (pieces[i].k === k) {
      if (first < 0) first = i;
      if (ms != null && ms >= pieces[i].s && ms < pieces[i].e) return i;
    }
    return first;
  }
  function show(p, askedMs, scroll) {
    grid.querySelectorAll(".blk.target").forEach(function (t) { t.classList.remove("target"); });
    var pc = pieces[p]; if (!pc) return;
    grid.querySelectorAll(".blk[data-k='" + pc.k + "']").forEach(function (el) { void el.offsetWidth; el.classList.add("target"); });
    $("readout").innerHTML = describe(pc.k, askedMs);
    if (scroll) scrollToPiece(p, askedMs);
  }
  function scrollToPiece(p, ms) {
    var el = grid.querySelector(".blk[data-p='" + p + "']"), col = el.parentNode;
    var headH = grid.querySelector(".tl-head").offsetHeight, hoursW = grid.querySelector(".tl-hours").offsetWidth;
    var vw = wrap.clientWidth - hoursW, vh = wrap.clientHeight - headH;
    var focus = ms != null ? y(ms, DAY0 + pieces[p].d * DAY) : el.offsetTop + Math.min(el.offsetHeight, vh) / 2;
    var left = col.offsetLeft - (vw - col.offsetWidth) / 2;
    var top = focus - vh / 2;
    var smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    wrap.scrollTo({ left: Math.max(0, left), top: Math.max(0, top), behavior: smooth ? "smooth" : "auto" });
  }

  /* ---- search by title / name (+ day) ---- */
  function search() {
    var q = R.norm($("q").value).trim(), toks = q ? q.split(/\s+/) : [];
    hits = []; hitPos = -1;
    grid.classList.toggle("searching", toks.length > 0);
    BL.forEach(function (b, k) {
      var ok = toks.length && hay[k] && toks.every(function (t) { return hay[k].indexOf(t) >= 0; });
      grid.querySelectorAll(".blk[data-k='" + k + "']").forEach(function (el) { el.classList.toggle("hit", !!ok); });
      if (ok) hits.push(k);
    });
    if (!toks.length) { $("readout").textContent = ""; return; }
    $("readout").innerHTML = hits.length
      ? "<span class='din'>" + hits.length + (hits.length === 1 ? " programma" : " programmi") + "</span> <span class='mut'>· premi “prossimo” o Invio per scorrerli</span>"
      : "nessun risultato";
  }
  function nextHit() {
    if (!hits.length) { search(); if (!hits.length) return; }
    if (hitPos < 0) {
      var nowK = R.blockAt(Date.now());
      if (nowK >= 0) for (var i = 0; i < hits.length; i++) if (hits[i] >= nowK) { hitPos = i - 1; break; }
    }
    hitPos = (hitPos + 1) % hits.length;
    show(pieceFor(hits[hitPos]), null, true);
    $("readout").innerHTML += " <span class='mut'>· " + (hitPos + 1) + " di " + hits.length + "</span>";
  }

  /* ---- what plays at a given time ---- */
  function days() {
    var sel = $("day");
    for (var d = 0; d <= DAYS; d++) {                  // calendar dates 5 → 27 Dec
      var ms = DAY0 + 12 * HOUR + d * DAY, p = R.parts(ms);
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
    var v = $("time").value || "00:00", ms = R.romeToMs($("day").value, v.slice(0, 5)), k = R.blockAt(ms);
    if (ms < R.START || ms >= R.END || k < 0) {
      $("readout").innerHTML = "<span class='din'>" + esc(R.dayLabel(ms) + ", " + R.hm(ms)) + "</span> &nbsp;→&nbsp; fuori dalla trasmissione <span class='mut'>(dal 5 dic, ore 18:00, al 27 dic, ore 02:00)</span>";
      return;
    }
    show(pieceFor(k, ms), ms, true);
  }
  function goNow(scroll) {
    var t = Date.now(), k = R.blockAt(t);
    if (t < R.START || t >= R.END || k < 0) {
      $("readout").innerHTML = t < R.START ? "La trasmissione comincia il 5 dicembre alle 18:00." : "La trasmissione si è chiusa il 27 dicembre alle 02:00.";
      if (scroll) show(pieceFor(0), null, true);
      return;
    }
    show(pieceFor(k, t), t, scroll !== false);
  }

  /* ---- live marks: the current block, today's column, a line at the current minute ---- */
  function marks() {
    var t = Date.now(), k = (t >= R.START && t < R.END) ? R.blockAt(t) : -1, line = $("nowline");
    grid.querySelectorAll(".blk.now").forEach(function (el) { el.classList.remove("now"); });
    grid.querySelectorAll(".tl-day.today").forEach(function (el) { el.classList.remove("today"); });
    if (k < 0) { line.hidden = true; return; }
    grid.querySelectorAll(".blk[data-k='" + k + "']").forEach(function (el) { el.classList.add("now"); });
    var d = Math.floor((t - DAY0) / DAY), col = grid.querySelector(".tl-col[data-d='" + d + "']");
    var th = grid.querySelector(".tl-day[data-d='" + d + "']"); if (th) th.classList.add("today");
    if (col) { line.hidden = false; line.style.left = col.offsetLeft + "px"; line.style.width = col.offsetWidth + "px"; line.style.top = y(t, DAY0 + d * DAY) + "px"; }
  }

  document.addEventListener("DOMContentLoaded", function () {
    build(); days(); marks();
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
