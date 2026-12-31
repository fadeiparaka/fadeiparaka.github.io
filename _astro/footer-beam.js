/* Border Beam — pulse-inner, sunset palette, for the footer «?» button.
   Vanilla port of the react border-beam pulse rAF loop (border-beam 1.4.1, MIT):
   drives the CSS custom properties the generated stylesheet animates.
   Rests completely flat; active only while hovered. */
(function () {
  "use strict";
  var btn = document.querySelector('.footer-q[data-beam]');
  if (!btn) return;
  var id = btn.getAttribute('data-beam') || 'footerbeam';
  var DURATION = 2.3; // pulse-inner default (s)
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');

  function isDark() {
    var t = document.documentElement.getAttribute('data-theme');
    if (t === 'light') return false;
    if (t === 'dark') return true;
    return !(window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches);
  }
  function pulseCfg(theme, duration) {
    var dark = theme === 'dark', t = duration / 2.3;
    return dark
      ? { sp: 0.28, dr: 33, op: 0.48, gh: 0.34, bs: 1.9 * t, ss: 2.6 * t, ghs: 2.4 * t, huePeriod: 16 }
      : { sp: 0.28, dr: 40, op: 0.45, gh: 0.22, bs: 2.6 * t, ss: 4.6 * t, ghs: 5.5 * t, huePeriod: 16 };
  }
  function oscillators(s, c) {
    return [
      { prop: '--bw1-' + s, a: 1 - c.sp, b: 1 + c.sp * 1.1, period: c.ss * 0.9, delay: 0, unit: '' },
      { prop: '--bh1-' + s, a: 1 + c.sp * 0.9, b: 1 - c.sp * 0.85, period: c.ss * 1.26, delay: 0, unit: '' },
      { prop: '--bx1-' + s, a: -c.dr, b: c.dr * 0.9, period: c.bs * 1.6, delay: 0, unit: 'px' },
      { prop: '--by1-' + s, a: c.dr * 0.55, b: -c.dr * 0.7, period: c.bs * 1.6, delay: 0, unit: 'px' },
      { prop: '--bw2-' + s, a: 1 + c.sp, b: 1 - c.sp * 0.85, period: c.ss * 1.1, delay: 0, unit: '' },
      { prop: '--bh2-' + s, a: 1 - c.sp * 0.8, b: 1 + c.sp * 1.05, period: c.ss * 0.81, delay: 0, unit: '' },
      { prop: '--bx2-' + s, a: c.dr * 0.8, b: -c.dr * 0.9, period: c.bs * 1.88, delay: 0, unit: 'px' },
      { prop: '--by2-' + s, a: -c.dr, b: c.dr * 0.65, period: c.bs * 1.88, delay: 0, unit: 'px' },
      { prop: '--bw3-' + s, a: 1 - c.sp * 0.6, b: 1 + c.sp * 1.15, period: c.ss * 0.98, delay: 0, unit: '' },
      { prop: '--bh3-' + s, a: 1 + c.sp * 0.75, b: 1 - c.sp, period: c.ss * 1.4, delay: 0, unit: '' },
      { prop: '--bx3-' + s, a: -c.dr * 0.6, b: c.dr, period: c.bs * 1.45, delay: 0, unit: 'px' },
      { prop: '--by3-' + s, a: -c.dr * 0.85, b: c.dr * 0.45, period: c.bs * 1.45, delay: 0, unit: 'px' },
      { prop: '--bgh-' + s, a: 1 - c.gh, b: 1 + c.gh, period: c.ghs, delay: 0, unit: '' },
      { prop: '--bop-tl-' + s, a: 1 - c.op, b: 1, period: c.bs, delay: 0, unit: '' },
      { prop: '--bop-tr-' + s, a: 1 - c.op, b: 1, period: c.bs * 1.32, delay: c.bs * 0.28, unit: '' },
      { prop: '--bop-bl-' + s, a: 1 - c.op, b: 1, period: c.bs * 0.84, delay: c.bs * 0.55, unit: '' },
      { prop: '--bop-br-' + s, a: 1 - c.op, b: 1, period: c.bs * 1.58, delay: c.bs * 0.83, unit: '' }
    ];
  }
  var cfg = null;
  function buildCfg() {
    var c = pulseCfg(isDark() ? 'dark' : 'light', DURATION);
    cfg = {
      osc: oscillators(id, c),
      hue: { prop: '--beam-hue-' + id, range: 360, period: c.huePeriod }
    };
  }

  var running = false, raf = 0, last = 0, fadeTimer = 0;
  var active = false, fading = false;
  var GO = 1000 / 30 - 2, TAU = Math.PI * 2;
  function ease(x) { return (1 - Math.cos(TAU * x)) / 2; }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (now - last < GO) return;
    last = now;
    var e = now / 1000;
    if (!cfg) buildCfg();
    var osc = cfg.osc, i, o, k, v;
    for (i = 0; i < osc.length; i++) {
      o = osc[i];
      k = (e - o.delay) / o.period;
      v = o.a + (o.b - o.a) * ease(k);
      btn.style.setProperty(o.prop, o.unit === 'px' ? v.toFixed(2) + 'px' : v.toFixed(4));
    }
    var hue = cfg.hue;
    btn.style.setProperty(hue.prop, (((e / hue.period) % 1) * hue.range).toFixed(2) + 'deg');
  }
  function start() {
    if (running || (reduced && reduced.matches)) return;
    running = true; last = 0;
    raf = requestAnimationFrame(frame);
  }
  function stop() {
    running = false;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
  }
  function activate() {
    clearTimeout(fadeTimer);
    fading = false;
    btn.removeAttribute('data-fading');
    if (active) return;
    active = true;
    btn.setAttribute('data-active', '');
    buildCfg();
    start();
  }
  function finishFade() {
    if (!fading) return;
    fading = false;
    btn.removeAttribute('data-fading');
    stop();
  }
  function deactivate() {
    if (!active) return;
    active = false;
    btn.removeAttribute('data-active');
    if (reduced && reduced.matches) { stop(); return; }
    fading = true;
    btn.setAttribute('data-fading', '');
    clearTimeout(fadeTimer);
    fadeTimer = setTimeout(finishFade, 520);
  }
  btn.addEventListener('animationend', function (e) {
    if (!fading) return;
    if (e.animationName === 'beam-fade-out-' + id) { clearTimeout(fadeTimer); finishFade(); }
  });
  btn.addEventListener('pointerenter', function (e) {
    if (e.pointerType === 'mouse' || e.pointerType === undefined) activate();
  });
  btn.addEventListener('pointerleave', function () { deactivate(); });
  new MutationObserver(function () { cfg = null; }).observe(document.documentElement, {
    attributes: true, attributeFilter: ['data-theme', 'class']
  });
  if (reduced && reduced.addEventListener) {
    reduced.addEventListener('change', function () { if (reduced.matches) stop(); });
  }
})();
