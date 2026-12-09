/* 97.3 — shared: categories, time in Europe/Rome, now playing. */
(function () {
  "use strict";
  var C = window.R973_CONFIG || {};
  var P = window.PALINSESTO || { slots: [], start: "2026-12-05T18:00:00+01:00", dayStartHour: 6 };
  var HOUR = 3600e3;
  var START = Date.parse(P.start);
  var N = P.slots.length;
  var END = START + N * HOUR;

  /* Shades from deep (underground) to bright (the people's voice). fg chosen for contrast on each. */
  var CATS = {
    bagnore:    { it: "IV.ARCI — moto del suolo",  bg: "#2a0904", fg: "#f3b29d", kw: "iv.arci arci moto del suolo sismico audificazione bagnore geotermia sottosuolo terra underground" },   // renamed by Aldo 6 Dec; the tower keeps the key "bagnore"
    field:      { it: "Registrazioni sul campo",   bg: "#47120a", fg: "#f6bba8", kw: "field recordings registrazioni campo paesaggio sonoro ambiente" },
    interviews: { it: "Interviste e co-creazioni", bg: "#66190b", fg: "#ffc8b6", kw: "interviews co-created interviste voci racconti storie co-creazione scuola" },
    choirs:     { it: "Cori",                      bg: "#86220e", fg: "#ffd3c4", kw: "choirs cori coro canto voci minatori cardellini" },
    music:      { it: "Sessioni musicali",         bg: "#a52c12", fg: "#ffe1d6", kw: "music sessions musica sessioni concerto" },
    dj:         { it: "DJ set",                    bg: "#c93a17", fg: "#1a0503", kw: "dj sessions set notte elettronica" },
    contrib:    { it: "Contributi",                bg: "#ee5a2c", fg: "#1a0503", kw: "contributors contributi suoni inviati ascoltatori posta" },
    spettacoli: { it: "Spettacoli",                bg: "#b8331a", fg: "#ffe1d6", kw: "spettacoli spettacolo teatro concerto concerti live" },   // v7.7 (Aldo, 9 Dec)
    letture:    { it: "Letture",                   bg: "#7a1f0d", fg: "#ffd3c4", kw: "letture lettura poesia poesie racconti voce libro" },
    passeggiate:{ it: "Passeggiate",               bg: "#561509", fg: "#f6bba8", kw: "passeggiate passeggiata cammino camminata percorso sentiero" },
    other:      { it: "Altro",                     bg: "#24100b", fg: "#f1b8a6", kw: "" }
  };
  var MODES = { premiere: "prima", replay: "replica", fallback: "riserva" };

  /* ---- time, always shown in Arcidosso's time zone ---- */
  var fmtParts = new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", weekday: "short", day: "numeric",
    month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23", year: "numeric" });
  function parts(ms) {
    var o = {};
    fmtParts.formatToParts(new Date(ms)).forEach(function (p) { o[p.type] = p.value; });
    o.weekday = o.weekday.replace(".", ""); o.month = o.month.replace(".", "");
    return o;
  }
  function dayLabel(ms) { var p = parts(ms); return p.weekday + " " + p.day + " " + p.month; }
  function hm(ms) { var p = parts(ms); return p.hour + ":" + p.minute; }
  /* "2026-12-12" + "21:40" in Rome -> ms. Uses the zone's real offset, not a hard-coded +01:00. */
  function romeToMs(dateStr, timeStr) {
    var guess = Date.parse(dateStr + "T" + timeStr + ":00Z");
    for (var k = 0; k < 2; k++) {
      var p = parts(guess);
      var mon = { gen:1,feb:2,mar:3,apr:4,mag:5,giu:6,lug:7,ago:8,set:9,ott:10,nov:11,dic:12 }[p.month.toLowerCase()];
      var shown = Date.UTC(+p.year, mon - 1, +p.day, +p.hour, +p.minute);
      guess += Date.parse(dateStr + "T" + timeStr + ":00Z") - shown;
    }
    return guess;
  }
  function slotIndex(ms) { var i = Math.floor((ms - START) / HOUR); return i >= 0 && i < N ? i : -1; }
  function slotStart(i) { return START + i * HOUR; }
  function cat(key) {                    // v7.7: a category the site does not know yet takes its name from the tower
    if (CATS[key]) return CATS[key];
    var n = P && P.names && P.names[key];
    return n ? { it: n, bg: CATS.other.bg, fg: CATS.other.fg, kw: String(n).toLowerCase() } : CATS.other;
  }
  /* public name of a category (v7.2: shown when an hour or block has no public title) */
  function catName(key) { return key ? cat(key).it : ""; }
  /* public text of an hour: the public title from the console, else the category's name, else "?" */
  function slotText(i) {
    var s = P.slots[i]; if (!s) return "";
    return s.title ? s.title + (s.credits ? " · " + s.credits : "") : (catName(s.c) || "?");
  }

  /* ---- programme blocks: what airs, with its real start and length ----
   * Exact: P.blocks = [{a: minutes from P.start, d: minutes, title?, credits?}] written by the tower (planned).
   * Until the tower writes them, they are rebuilt from the hourly slots: consecutive hours with the same public title
   * (or, without a title, the same console category) become one block.
   * v7.2: a block without a public title shows the name of its hour's category (b.cat), or "?" if none. */
  var EXACT = Array.isArray(P.blocks) && P.blocks.length > 0;
  var BLOCKS = (function () {
    var out = [];
    if (EXACT) {
      P.blocks.forEach(function (b) {
        var s0 = START + Math.round(+b.a || 0) * 60e3, e0 = s0 + Math.round(+b.d || 0) * 60e3;
        if (e0 > s0) out.push({ s: s0, e: e0, title: b.title || "", credits: b.credits || "" });
      });
      out.sort(function (x, y) { return x.s - y.s; });
      // A public title set on the HOUR in the console reaches the site in "slots", not in the blocks: an untitled piece
      // of a block takes the public title (+ credits) of the hour it lies in. Titles on placements keep priority.
      out = out.reduce(function (acc, b, n) {
        b.o = n;                                   // original block: untitled pieces of one block rejoin below
        if (b.title) { acc.push(b); return acc; }
        var t = b.s, first = acc.length;
        while (t < b.e) {
          var i = Math.floor((t - START) / HOUR), hEnd = START + (i + 1) * HOUR, e = Math.min(b.e, hEnd);
          var sl = P.slots[i] || {};
          acc.push({ s: t, e: e, o: n, title: sl.title || "", credits: sl.title ? (sl.credits || "") : "",
                     cat: sl.title ? "" : catName(sl.c) });
          t = e;
        }
        // an overrun: the block spills a few minutes into the next hour and that hour's own programme starts after it.
        // Those minutes still belong to the previous hour's programme, so they keep its title or category.
        var last = acc[acc.length - 1], prev = acc[acc.length - 2];
        if (acc.length - first > 1 && (last.s - START) % HOUR === 0 && last.e < last.s + HOUR) {
          last.title = prev.title; last.credits = prev.credits; last.cat = prev.cat;
        }
        return acc;
      }, []);
      // adjacent blocks with the same public title + credits are one programme; untitled ones stay separate (only the
      // pieces of one block with the same category rejoin), so the structure stays visible
      return out.reduce(function (acc, b) {
        var last = acc[acc.length - 1];
        if (last && last.e === b.s && last.title === b.title && last.credits === b.credits &&
            (b.title || (last.o === b.o && last.cat === b.cat))) last.e = b.e;
        else acc.push(b);
        return acc;
      }, []);
    }
    var cur = null;
    P.slots.forEach(function (sl, i) {
      var key = sl.title ? "t|" + sl.title + "|" + (sl.credits || "") : "c|" + (sl.c || "");
      var st = START + i * HOUR;
      if (cur && cur.key === key && cur.e === st) cur.e = st + HOUR;
      else { cur = { key: key, s: st, e: st + HOUR, title: sl.title || "", credits: sl.credits || "",
                     cat: sl.title ? "" : catName(sl.c) }; out.push(cur); }
    });
    return out;
  })();
  function blockAt(ms) {
    for (var lo = 0, hi = BLOCKS.length - 1; lo <= hi;) {
      var mid = (lo + hi) >> 1, b = BLOCKS[mid];
      if (ms < b.s) hi = mid - 1; else if (ms >= b.e) lo = mid + 1; else return mid;
    }
    return -1;
  }
  function blockText(k) {
    var b = BLOCKS[k]; if (!b) return "";
    return b.title ? b.title + (b.credits ? " · " + b.credits : "") : (b.cat || "?");
  }
  function norm(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""); }

  /* ---- now playing: tower report if fresh, otherwise the palinsesto ---- */
  var nowURL = C.NOW_URL || (C.DROPBOX_URL ? C.DROPBOX_URL + (C.DROPBOX_URL.indexOf("?") < 0 ? "?" : "&") + "now=1" : "");
  var tower = null; // last good report: {now:{file,title,...}, updated: ms}

  function basename(f) { return String(f || "").split(/[\\/]/).pop(); }
  /* v7.5: the public name of a file = its name without folder and audio extension (Aldo, 6 Dec) */
  var AUDIO_EXT = /\.(wav|wave|aif|aiff|aifc|flac|mp3|m4a|aac|ogg|oga|opus|caf|w64|rf64)$/i;
  function fileName(f) { return basename(f).replace(AUDIO_EXT, "").trim(); }
  /* Contributors' material is never named on the "now" line: for a contributors' item (tower tag/cat) the line
     shows what the palinsesto shows for that time (public title, else "Contributi").
     v7.6 (Aldo, 6 Dec): with a fresh report the TOWER decides, not the hour: a /cue sequence or placement playing
     inside a contributi hour is named (the tower masks every contributors' item itself, file "" + tag "contrib").
     Without a report: the hour's category, as before. */
  var CONTRIB_TAGS = /^(upload|contrib|contributi|soundscape)$/i;
  function contribNow(t, now) {
    if (now) return now.cat === "contrib" || CONTRIB_TAGS.test(now.tag || "");
    var i = slotIndex(t), sl = i >= 0 ? P.slots[i] : null;
    return !!(sl && sl.c === "contrib");
  }

  function render() {
    var t = Date.now();
    var fresh = tower && tower.updated && (t - tower.updated) < (C.NOW_STALE_MIN || 4) * 60e3;
    var i = slotIndex(t);
    var label, file, fromGrid = false;
    if (fresh && i >= 0 && contribNow(t, tower.now)) {
      label = "in onda ora su 97.3 · Arcidosso (GR)";
      // a contributors' item: in a contributi hour what the palinsesto shows, elsewhere "Contributi"
      file = (P.slots[i] && P.slots[i].c === "contrib" && blockText(blockAt(t))) || catName("contrib"); fromGrid = true;
    } else if (fresh) {
      label = "in onda ora su 97.3 · Arcidosso (GR)";
      file = fileName(tower.now.file) || tower.now.title || (i >= 0 ? blockText(blockAt(t)) : "") || "—";
    } else if (i >= 0) {
      label = "in onda ora su 97.3 · Arcidosso (GR)";
      file = blockText(blockAt(t)); fromGrid = true;
    } else if (t < START) {
      label = "dal 5 dicembre, ore 18:00 su 97.3 · Arcidosso (GR)";
      file = "";
    } else {
      label = "97.3 · Arcidosso (GR) · la trasmissione si è chiusa il 27 dicembre, ore 02:00";
      file = "";
    }
    document.querySelectorAll("[data-now-label]").forEach(function (el) { el.textContent = label; });
    document.querySelectorAll("[data-now-file]").forEach(function (el) {
      el.textContent = file; el.classList.toggle("from-grid", fromGrid);
      el.title = fromGrid ? "dal palinsesto" : "";
    });
    document.querySelectorAll("[data-now-dot]").forEach(function (el) { el.classList.toggle("off", !(fresh || i >= 0)); });
  }

  function poll() {
    if (!nowURL || document.hidden) { render(); return; }
    var sep = nowURL.indexOf("?") < 0 ? "?" : "&";
    fetch(nowURL + sep + "_=" + Date.now(), { cache: "no-store" })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (j && j.ok && j.now && j.updated) tower = { now: j.now, updated: +j.updated };
      })
      .catch(function () { /* keep the last report; render() decides if it is still fresh */ })
      .then(render);
  }

  window.R973 = { C: C, P: P, CATS: CATS, MODES: MODES, HOUR: HOUR, START: START, END: END, N: N,
    parts: parts, dayLabel: dayLabel, hm: hm, romeToMs: romeToMs, slotIndex: slotIndex, slotStart: slotStart,
    cat: cat, catName: catName, slotText: slotText, norm: norm, render: render, fileName: fileName, contribNow: contribNow,
    BLOCKS: BLOCKS, EXACT: EXACT, blockAt: blockAt, blockText: blockText };

  document.addEventListener("DOMContentLoaded", function () {
    poll();
    setInterval(poll, (C.NOW_POLL_S || 30) * 1000);
    setInterval(render, 20e3);
    document.addEventListener("visibilitychange", function () { if (!document.hidden) poll(); });
  });
})();
