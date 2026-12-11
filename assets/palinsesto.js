/* 97.3 — palinsesto as a timeline: broadcast days across (06:00 → 06:00), time down, one block per programme at its
 * real start and length (R.BLOCKS, see common.js). Public view: the PUBLIC title (and credits) set in the grid
 * console; a block without one shows its category's name (v7.2), or "?". Modes are never shown. Hour labels sit on the hour lines.
 * v8 (11 Dec): zoom. Every position is a CSS calc of --ppm (pixels per minute) and --cw (column width), so zooming only
 * changes two variables on .tl: two fingers on a phone, ctrl/⌘ + wheel or trackpad pinch on a computer, the − + buttons,
 * keys + − 0. The point under the fingers / pointer stays put. "Schermo intero" opens the grid over the whole screen. */
(function () {
  "use strict";
  var R = window.R973, HOUR = R.HOUR, DAY = 24 * HOUR, BL = R.BLOCKS;
  var DAYS = Math.ceil((R.N + 12) / 24);          // 22: day 1 starts at 18:00, 12 h in
  var DAY0 = R.START - 12 * HOUR;                  // 5 Dec 06:00, start of broadcast day 1
  var LONG_WD = { lun: "lunedi", mar: "martedi", mer: "mercoledi", gio: "giovedi", ven: "venerdi", sab: "sabato", dom: "domenica" };
  var $ = function (id) { return document.getElementById(id); };
  var grid, wrap, PPM, CW, PAD = 12;              // pixels per minute and column width now (px), top padding for the 06:00 label
  var Z = 1, ZMIN = 0.3, ZMAX = 5, ZKEY = "r973.palzoom";
  var pieces = [], hay = [], hits = [], hitPos = -1;

  function esc(s) { return String(s).replace(/[&<>"']/g, function (ch) { return "&#" + ch.charCodeAt(0) + ";"; }); }
  function y(ms, dayStart) { return PAD + (ms - dayStart) / 60000 * PPM; }
  function T(min) { return "calc(" + PAD + "px + var(--ppm) * " + (+min.toFixed(3)) + ")"; }   // top, zoom-proof
  function L(min) { return "calc(var(--ppm) * " + (+min.toFixed(3)) + ")"; }                   // length, zoom-proof

  function build() {
    grid = $("grid"); wrap = $("wrap");

    var h = "<div class='tl-head'><div class='tl-corner'>ora</div>";
    for (var d = 0; d < DAYS; d++) {
      var ms = DAY0 + d * DAY;
      h += "<div class='tl-day' data-d='" + d + "'>" + R.dayLabel(ms) + "<small>giornata " + (d + 1) + "</small></div>";
    }
    h += "</div><div class='tl-body' style='height:calc(" + 2 * PAD + "px + var(--hh) * 24)'><div class='tl-hours'>";
    for (var r = 0; r <= 24; r++) {
      var hr = (6 + r) % 24;
      h += "<span data-r='" + r + "' style='top:calc(" + PAD + "px + var(--hh) * " + r + ")'>" + (hr < 10 ? "0" : "") + hr + ":00</span>";
    }
    h += "</div><div class='tl-cols'>";
    for (d = 0; d < DAYS; d++) {
      var ds = DAY0 + d * DAY, de = ds + DAY, col = "";
      if (ds < R.START) col += off(ds, ds, R.START);                       // before the opening
      if (de > R.END) col += off(ds, R.END, de);                           // after the closing
      BL.forEach(function (b, k) {
        var s = Math.max(b.s, ds, R.START), e = Math.min(b.e, de, R.END);
        if (e <= s) return;
        var id = pieces.length;
        var cls = (b.title ? "blk t" : b.cat ? "blk k" : "blk q") + (b.s < s ? " cont-up" : "") + (b.e > e ? " cont-down" : "");
        pieces.push({ k: k, d: d, s: s, e: e });
        col += "<div class='" + cls + "' data-p='" + id + "' data-k='" + k + "' style='top:" + T((s - ds) / 60000) + ";height:" + L((e - s) / 60000) + "' title='" +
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
    return "<div class='blk off' aria-hidden='true' style='top:" + T((s - dayStart) / 60000) + ";height:" + L((e - s) / 60000) + "'></div>";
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
    if (col) { line.hidden = false; line.style.left = "calc(var(--cw) * " + d + ")"; line.style.width = "var(--cw)"; line.style.top = T((t - DAY0 - d * DAY) / 60000); }
  }

  /* ---- zoom (v8) ---- */
  function measure() {                               // PPM and CW as laid out now
    PPM = parseFloat(getComputedStyle(grid).getPropertyValue("--ppm0")) * Z || 1;
    var c = grid.querySelector(".tl-col"); CW = c ? c.getBoundingClientRect().width : 140;
  }
  function geom() {
    return { hw: grid.querySelector(".tl-hours").offsetWidth, hh: grid.querySelector(".tl-head").offsetHeight };
  }
  function anchor(fx, fy) {                          // content point (columns, minutes) under the view point fx, fy
    var g = geom();
    return { u: (wrap.scrollLeft + fx - g.hw) / CW, m: (wrap.scrollTop + fy - g.hh - PAD) / PPM };
  }
  function setZ(z) {
    Z = Math.min(ZMAX, Math.max(ZMIN, z));
    grid.style.setProperty("--z", Z.toFixed(4));
    grid.style.setProperty("--zx", Math.sqrt(Z).toFixed(4));      // columns widen more gently than hours lengthen
    grid.classList.toggle("far", Z < 0.62);
    measure();
    $("zout").disabled = Z <= ZMIN + 1e-3; $("zin").disabled = Z >= ZMAX - 1e-3;
  }
  function place(a, fx, fy) {                        // put content point a under the view point fx, fy
    var g = geom();
    wrap.scrollLeft = a.u * CW + g.hw - fx;
    wrap.scrollTop = a.m * PPM + g.hh + PAD - fy;
  }
  function zoomAt(z, fx, fy) { var a = anchor(fx, fy); setZ(z); place(a, fx, fy); }
  function zoomCentre(f) { zoomAt(Z * f, wrap.clientWidth / 2, wrap.clientHeight / 2); save(); }
  var saveT = 0;
  function save() { clearTimeout(saveT); saveT = setTimeout(function () { try { localStorage.setItem(ZKEY, String(Z)); } catch (e) {} }, 300); }
  function local(e) { var r = wrap.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }

  function zoomInit() {
    var z0 = 1;
    try { z0 = parseFloat(localStorage.getItem(ZKEY)) || 1; } catch (e) {}
    setZ(z0);
    // two fingers (phones, tablets): the page itself must not zoom inside the grid (touch-action in the CSS)
    var pinch = null, raf = 0, last = null;
    function pts(e) {
      var a = e.touches[0], b = e.touches[1], r = wrap.getBoundingClientRect();
      return { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1,
               x: (a.clientX + b.clientX) / 2 - r.left, y: (a.clientY + b.clientY) / 2 - r.top };
    }
    wrap.addEventListener("touchstart", function (e) {
      if (e.touches.length !== 2) return;
      var p = pts(e); pinch = { d0: p.d, z0: Z, a: anchor(p.x, p.y) }; e.preventDefault();
    }, { passive: false });
    wrap.addEventListener("touchmove", function (e) {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault(); last = pts(e);
      if (!raf) raf = requestAnimationFrame(function () {
        raf = 0; if (!pinch || !last) return;
        setZ(pinch.z0 * last.d / pinch.d0); place(pinch.a, last.x, last.y);   // zoom + pan with the fingers
      });
    }, { passive: false });
    function endPinch(e) { if (pinch && e.touches.length < 2) { pinch = null; save(); } }
    wrap.addEventListener("touchend", endPinch); wrap.addEventListener("touchcancel", endPinch);
    // ctrl/⌘ + wheel; trackpad pinch arrives as ctrl + wheel in Chrome, Firefox, Edge
    wrap.addEventListener("wheel", function (e) {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      var dy = Math.max(-60, Math.min(60, e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY)), p = local(e);
      zoomAt(Z * Math.exp(-dy * 0.01), p.x, p.y); save();
    }, { passive: false });
    // Safari on the Mac: trackpad pinch arrives as gesture events (on iPhone/iPad the touch code above does it)
    var g0 = null;
    wrap.addEventListener("gesturestart", function (e) { e.preventDefault(); if (!pinch) g0 = { z: Z, a: anchor(local(e).x, local(e).y) }; });
    wrap.addEventListener("gesturechange", function (e) {
      e.preventDefault(); if (pinch || !g0) return;
      var p = local(e); setZ(g0.z * e.scale); place(g0.a, p.x, p.y);
    });
    wrap.addEventListener("gestureend", function (e) { e.preventDefault(); g0 = null; save(); });
    $("zin").addEventListener("click", function () { zoomCentre(1.4); });
    $("zout").addEventListener("click", function () { zoomCentre(1 / 1.4); });
    wrap.addEventListener("keydown", function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "+" || e.key === "=") { zoomCentre(1.4); e.preventDefault(); }
      else if (e.key === "-" || e.key === "_") { zoomCentre(1 / 1.4); e.preventDefault(); }
      else if (e.key === "0") { zoomCentre(1 / Z); e.preventDefault(); }
    });
    // the whole screen
    var box = $("gbox"), fb = $("zfull"), fr = $("fullread");
    function full(on) {
      var a = anchor(wrap.clientWidth / 2, wrap.clientHeight / 2);
      box.classList.toggle("full", on); document.body.classList.toggle("fullgrid", on);
      fb.setAttribute("aria-pressed", on ? "true" : "false");
      fb.setAttribute("aria-label", on ? "chiudi lo schermo intero" : "schermo intero");
      fb.title = on ? "chiudi lo schermo intero (Esc)" : "schermo intero";
      fb.textContent = on ? "×" : "⤢";
      measure(); place(a, wrap.clientWidth / 2, wrap.clientHeight / 2);
      if (on) wrap.focus({ preventScroll: true });
    }
    fb.addEventListener("click", function () { full(!box.classList.contains("full")); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && box.classList.contains("full")) full(false); });
    fr.innerHTML = $("readout").innerHTML;                         // the readout, also visible over the whole screen
    new MutationObserver(function () { fr.innerHTML = $("readout").innerHTML; }).observe($("readout"), { childList: true, subtree: true, characterData: true });
    window.addEventListener("resize", measure);
  }

  document.addEventListener("DOMContentLoaded", function () {
    build(); zoomInit(); days(); marks();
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
