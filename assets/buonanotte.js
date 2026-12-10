/* 97.3 — buonanotte.html: the night around the recorder (sky, moon, time and channel lines).
 * The moon is the clock: a thin crescent at rest, it waxes with the recording and is full at ten minutes. */
(function () {
  "use strict";
  var I = window.R973_INVITO || {};
  var REDUCED = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  var R = 88, REST = .1;

  /* lit part of a waxing moon, light on the right; k = illuminated fraction 0..1 */
  function litPath(k) {
    k = Math.max(0, Math.min(1, k));
    if (k <= .001) return "";
    if (k >= .999) return "M0 " + (-R) + "A" + R + " " + R + " 0 1 1 0 " + R + "A" + R + " " + R + " 0 1 1 0 " + (-R) + "Z";
    var rx = (R * Math.abs(1 - 2 * k)).toFixed(2), sweep = k < .5 ? 0 : 1;
    return "M0 " + (-R) + "A" + R + " " + R + " 0 0 1 0 " + R + "A" + rx + " " + R + " 0 0 " + sweep + " 0 " + (-R) + "Z";
  }
  var lit = document.getElementById("litpath"), clip = document.getElementById("litclippath"), btn = document.getElementById("recbtn");
  /* Chrome does not always repaint a clip when the path inside <clipPath> changes: replace the node instead */
  function moon(k) {
    var d = litPath(k); lit.setAttribute("d", d);
    var fresh = clip.cloneNode(false); fresh.setAttribute("d", d); clip.parentNode.replaceChild(fresh, clip); clip = fresh;
  }

  window.R973_INVITO_VIEW = {
    progress: function (frac, state) {
      /* idle: a resting crescent; rec/done/sent: from the crescent to full over the time limit */
      moon(state === "idle" ? REST : REST + (1 - REST) * frac);
      btn.setAttribute("data-state", state);
    }
  };

  /* ---- sky: a few hundred stars, slow twinkle (still with reduced motion) ---- */
  var cv = document.getElementById("sky"), cx = cv.getContext("2d"), stars = [], W = 0, H = 0, dpr = 1;
  function seed() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = cv.clientWidth; H = cv.clientHeight; cv.width = W * dpr; cv.height = H * dpr;
    var n = Math.round(W * H / 2600), rnd = mulberry(973);
    stars = [];
    for (var i = 0; i < n; i++) {
      var y = Math.pow(rnd(), 1.6) * H * .92;                 // denser high up, thinning toward the ridge
      stars.push({ x: rnd() * W, y: y, r: .35 + Math.pow(rnd(), 3) * 1.25, a: .25 + rnd() * .6, f: .15 + rnd() * .5, p: rnd() * 6.3,
        warm: rnd() < .12 });
    }
  }
  function mulberry(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function draw(t) {
    cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, W, H);
    for (var i = 0; i < stars.length; i++) {
      var s = stars[i], a = REDUCED ? s.a : s.a * (.62 + .38 * Math.sin(t / 1000 * s.f + s.p));
      cx.globalAlpha = a; cx.fillStyle = s.warm ? "#ffd9b0" : "#e9ecff";
      cx.beginPath(); cx.arc(s.x, s.y, s.r, 0, 6.2832); cx.fill();
    }
    if (!REDUCED) requestAnimationFrame(draw);
  }
  window.addEventListener("resize", function () { seed(); if (REDUCED) draw(0); });

  document.addEventListener("DOMContentLoaded", function () {
    if (I.ora) document.getElementById("ora").textContent = "alle " + I.ora;
    if (I.canale) { document.getElementById("canalelink").href = I.canale; document.getElementById("canale").hidden = false; }
    seed(); REDUCED ? draw(0) : requestAnimationFrame(draw);
  });
  moon(REST);
})();
