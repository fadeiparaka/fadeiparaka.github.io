(function(){
  'use strict';
  var TRIGGER = '.filter-btn[data-filter="visual"], .footer-q';
  // clean URL on the web (GitHub Pages serves /visual for visual.html);
  // opened from disk the .html file is needed
  var DEST = location.protocol === 'file:' ? 'visual.html' : 'visual';
  var WAVE_SKIP = '.frame-backdrop,.page-field,.filter-scrim,.bio-overlay,.modal,.cz-root,.cz-panel,iframe,script,style,link,[data-dw-skip],#dw-nav';
  var WAVE_STYLE_V = { anticipation: 0.16, travel: 1.55, rimFade: 1.55, hairlineLinger: 0.26, hairlineFade: 1.55, particleLife: 1.35 };
  var WAVE_STYLE_C = { anticipation: 0.2, travel: 2.0, rimFade: 1.5, hairlineLinger: 0.3, hairlineFade: 1.55, particleLife: 1.45 };
  var modPromise = null;
  var snapCache = null;
  var busy = false;
  var preloadStarted = false;
  var idleTimer = 0;
  var VISUAL_IMAGES = [
    'bio/fadei.webp',
    'projects/aidb-identity/carousel/01_aidb-logo_02.webp',
    'projects/ibm-live-nation/carousel/03_offset_comp_247173-1.webp',
    'projects/nucleus/carousel/07_nucleus-graphics_07.webp',
    'projects/kpr-web-game/carousel/03_rw-kitchen_02.webp',
    'projects/zalt/carousel/02_zalt_mark_01.webp',
    'projects/vidmob-dashboard/carousel/01_vidmob_cover_01.webp',
    'projects/aidb-identity/carousel/04_aidb-mac-os_icons.webp',
    'projects/kpr/carousel/02_kpr_portfolio_06.webp',
    'projects/aidb-identity/carousel/03_aidb-cards.webp',
    'projects/nucleus/carousel/06_nucleus-graphics_08.webp',
    'projects/ibm-live-nation/carousel/02_live-nation_mockup.webp',
    'projects/kpr/carousel/01_kpr_portfolio_00.webp',
    'projects/aidb-identity/carousel/02_aidb_color-palette.webp',
    'projects/kpr-web-game/carousel/01_rw-map_02.webp',
    'projects/vidmob-design-system/carousel/03_Vidmob_DS_Icon_Cover_02.webp',
    'projects/zalt/carousel/04_zalt_business-card_01.webp',
    'projects/nucleus/carousel/01_nucleus-logo_02.webp',
    'projects/markor/carousel/01_Zest_Slide_02-1.webp',
    'projects/kpr-web-game/carousel/02_rw-dialogue_02.webp',
    'projects/aidb-identity/carousel/06_aidb-keychain_01.webp'
  ];

  // Warm the gallery page + every picture it shows as soon as the visitor
  // reaches for «Visual» or «?», so the page is already there after the wave.
  function preloadVisual() {
    if (preloadStarted) return;
    preloadStarted = true;
    function warm(list) {
      for (var i = 0; i < list.length; i++) {
        try {
          var im = new Image();
          im.decoding = 'async';
          im.src = list[i];
          if (im.decode) im.decode()['catch'](function(){});
        } catch (e) {}
      }
    }
    try {
      fetch(DEST).then(function(r){ return r && r.ok ? r.text() : ''; })['catch'](function(){ return ''; }).then(function(txt){
        var found = {};
        var re = new RegExp('(?:projects/[A-Za-z0-9_./-]+[.](?:webp|png|jpg|jpeg)|bio/[A-Za-z0-9_./-]+[.](?:webp|png|jpg|jpeg))', 'g');
        var m;
        while ((m = re.exec(txt || ''))) found[m[0]] = 1;
        var list = Object.keys(found);
        warm(list.length ? list : VISUAL_IMAGES);
      });
    } catch (e) {
      warm(VISUAL_IMAGES);
    }
  }
  // classic script on purpose: works when the site is opened from disk (file://)
  var WAVE_SCRIPT = '_astro/distortion-waves.js';
  try {
    if (document.currentScript && document.currentScript.src) {
      WAVE_SCRIPT = new URL('distortion-waves.js', document.currentScript.src).href;
    }
  } catch (e) {}
  function loadMod() {
    if (window.DistortionWaves) return Promise.resolve(window.DistortionWaves);
    if (!modPromise) {
      modPromise = new Promise(function(resolve, reject){
        var s = document.createElement('script');
        s.src = WAVE_SCRIPT;
        s.onload = function(){
          if (window.DistortionWaves) resolve(window.DistortionWaves);
          else { modPromise = null; reject(new Error('distortion-waves: not loaded')); }
        };
        s.onerror = function(){ modPromise = null; reject(new Error('distortion-waves: not loaded')); };
        (document.head || document.documentElement).appendChild(s);
      });
    }
    return modPromise;
  }
  function isDark() {
    var t = document.documentElement.getAttribute('data-theme');
    if (t === 'dark') return true;
    if (t === 'light') return false;
    return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  }
  function reduced() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  function pageBg() {
    var c = getComputedStyle(document.documentElement).backgroundColor;
    if (!c || c === 'rgba(0, 0, 0, 0)' || c === 'transparent') c = getComputedStyle(document.body).backgroundColor;
    if (!c || c === 'rgba(0, 0, 0, 0)' || c === 'transparent') c = isDark() ? '#0c0c0c' : '#ffffff';
    return c;
  }
  // the ground visual.html paints its page in (dark #0a0a0a, light #ffffff)
  function destBg() { return isDark() ? '#0a0a0a' : '#ffffff'; }
  function viewKey() {
    return [window.innerWidth, window.innerHeight, Math.round(window.scrollX || 0), Math.round(window.scrollY || 0), isDark() ? 'd' : 'l'].join(':');
  }
  // SVG foreignObject cannot blur what is behind an element, so glass
  // (backdrop-filter) pieces would show the page text through them; flatten
  // each to the opaque colour it reads as over the page ground.
  var mixCanvas = null;
  function solidBg(bg, under) {
    try {
      if (!mixCanvas) { mixCanvas = document.createElement('canvas'); mixCanvas.width = 1; mixCanvas.height = 1; }
      var cx = mixCanvas.getContext('2d');
      if (!cx) return bg;
      cx.clearRect(0, 0, 1, 1);
      cx.fillStyle = under;
      cx.fillRect(0, 0, 1, 1);
      cx.fillStyle = bg;
      cx.fillRect(0, 0, 1, 1);
      var d = cx.getImageData(0, 0, 1, 1).data;
      return 'rgb(' + d[0] + ',' + d[1] + ',' + d[2] + ')';
    } catch (e) { return bg; }
  }
  function buildSnapshot(mod) {
    var sx = window.scrollX || 0, sy = window.scrollY || 0;
    var shift = 'translate(' + (-sx) + 'px,' + (-sy) + 'px)';
    var under = pageBg();
    return mod.snapshot(document.body, {
      width: window.innerWidth,
      height: window.innerHeight,
      scale: 1,
      background: under,
      skip: function(el){ return !!(el.matches && el.matches(WAVE_SKIP)); },
      // - reveal blocks may still be fading/sliding in when the picture is
      //   taken: draw them settled so no block is missing from the wave;
      // - the page scrolls on the window: shift the in-flow blocks up by the
      //   scroll offset, keep fixed chrome (dock, frame, modal) where it is;
      // - glass pieces get an opaque ground (no backdrop blur in the picture).
      force: function(el){
        if (el === document.body || !el.parentElement) return undefined;
        var tag = el.tagName;
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'LINK') return undefined;
        var res = null;
        function add(k, v) { if (!res) res = {}; res[k] = v; }
        if (el.matches && el.matches('.reveal, [data-enter]')) {
          add('opacity', '1');
          add('transition', 'none');
          add('transform', 'none');
          add('translate', 'none');
          add('rotate', 'none');
          add('scale', 'none');
        }
        var cs = getComputedStyle(el);
        var bf = cs.backdropFilter || cs.webkitBackdropFilter || '';
        if (bf && bf !== 'none') {
          add('backdrop-filter', 'none');
          add('-webkit-backdrop-filter', 'none');
          add('background-color', solidBg(cs.backgroundColor, under));
        }
        if (el.parentElement === document.body) {
          var pos = cs.position;
          if (pos === 'static' || pos === 'relative') {
            add('transform', shift);
            add('translate', 'none');
            add('rotate', 'none');
            add('scale', 'none');
          }
        }
        return res || undefined;
      }
    }).then(function(snap){ return snap.canvas; });
  }
  function getSnapshot(mod) {
    var key = viewKey();
    if (snapCache && snapCache.key === key) return snapCache.promise;
    var entry = { key: key, promise: null };
    entry.promise = buildSnapshot(mod).catch(function(err){
      if (snapCache === entry) snapCache = null;
      throw err;
    });
    snapCache = entry;
    return entry.promise;
  }
  function prefetch() {
    if (busy) return;
    preloadVisual();
    if (reduced()) return;
    loadMod().then(function(mod){
      if (!busy) getSnapshot(mod)['catch'](function(){});
    })['catch'](function(){});
  }
  // Keep a picture of the current view ready before the button is pressed:
  // once the page has settled, and whenever scrolling stops.
  function scheduleSnapshot() {
    if (busy || reduced()) return;
    clearTimeout(idleTimer);
    idleTimer = setTimeout(function(){
      if (busy) return;
      var run = function(){
        if (busy || document.hidden) return;
        loadMod().then(function(mod){
          if (!busy && !document.hidden) getSnapshot(mod)['catch'](function(){});
        })['catch'](function(){});
      };
      if (window.requestIdleCallback) window.requestIdleCallback(run, { timeout: 900 });
      else run();
    }, 280);
  }

  function runWave(mod, snapCanvas, trigger, type, style, focus, go) {
    var bg = destBg();
    var root = document.createElement('div');
    root.id = 'dw-nav';
    root.setAttribute('aria-hidden', 'true');
    root.style.cssText = 'position:fixed;inset:0;z-index:2147483000;display:grid;grid-template-columns:1fr;grid-template-rows:1fr;isolation:isolate;overflow:hidden;background:' + bg + ';pointer-events:auto;cursor:default;visibility:hidden;';
    var content = document.createElement('div');
    content.setAttribute('data-dw-layer', 'content');
    content.style.cssText = 'grid-area:1/1;min-width:0;min-height:0;isolation:isolate;position:relative;overflow:hidden;';
    var pic = document.createElement('img');
    pic.alt = '';
    pic.src = snapCanvas.toDataURL('image/png');
    pic.style.cssText = 'display:block;width:100%;height:100%;object-fit:fill;pointer-events:none;user-select:none;-webkit-user-drag:none;';
    content.appendChild(pic);
    var revealed = document.createElement('div');
    revealed.setAttribute('data-dw-layer', 'revealed');
    revealed.style.cssText = 'grid-area:1/1;min-width:0;min-height:0;background:' + bg + ';';
    root.appendChild(content);
    root.appendChild(revealed);
    var solid = document.createElement('canvas');
    solid.width = 4;
    solid.height = 4;
    var sctx = solid.getContext('2d');
    if (sctx) { sctx.fillStyle = bg; sctx.fillRect(0, 0, 4, 4); }
    function capture(req) { return req.slot === 'revealed' ? solid : snapCanvas; }
    var ctrl = null;
    var navTimer = 0;
    var waveOver = false;
    function finishNav() {
      if (waveOver) return;
      waveOver = true;
      if (navTimer) clearTimeout(navTimer);
      go();
    }
    try {
      ctrl = new mod.WaveController(root, content, revealed);
      ctrl.update({
        revealed: false,
        type: type,
        source: trigger,
        focus: focus,
        palette: 'colorful',
        waveStyle: style,
        capture: capture,
        live: false,
        prewarm: false,
        onFinish: finishNav
      });
    } catch (err) {
      go();
      return;
    }
    document.body.appendChild(root);
    var started = false;
    function begin() {
      if (started) return;
      started = true;
      if (!root.parentNode) return;
      root.style.visibility = '';
      void root.offsetWidth;
      try {
        ctrl.play({ source: trigger, focus: focus });
      } catch (err2) {
        go();
        return;
      }
      navTimer = setTimeout(finishNav, 6000);
      // the front has cleared the screen once `clearAt` is reached and the
      // edge colour has faded a beat later: move on as soon as the new ground
      // covers everything, without waiting for the lingering sparks.
      var early = function(){
        if (waveOver) return;
        var d = ctrl.debug;
        if (d && d.clearAt && d.clearAt < 0.92 && d.progress >= d.clearAt + 0.10) {
          finishNav();
          return;
        }
        requestAnimationFrame(early);
      };
      requestAnimationFrame(early);
    }
    pic.onload = begin;
    pic.onerror = begin;
    if (pic.complete) begin();
    setTimeout(begin, 200);
  }

  function startWave(trigger, clientX, clientY) {
    if (busy) return;
    if (reduced()) { window.location.href = DEST; return; }
    busy = true;
    var type = trigger.classList.contains('footer-q') ? 'vertical' : 'center';
    var style = type === 'vertical' ? WAVE_STYLE_V : WAVE_STYLE_C;
    var rect = trigger.getBoundingClientRect();
    var focus = (clientX || clientY)
      ? { x: clientX, y: clientY }
      : { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    var navDone = false;
    function go() {
      if (navDone) return;
      navDone = true;
      try { sessionStorage.setItem('dwNavIn', '1'); } catch (err) {}
      window.location.href = DEST;
    }
    loadMod().then(function(mod){
      return getSnapshot(mod).then(function(canvas){ return { mod: mod, canvas: canvas }; });
    }).then(function(r){
      if (navDone) return;
      runWave(r.mod, r.canvas, trigger, type, style, focus, go);
    })['catch'](function(){
      go();
    });
  }

  document.addEventListener('pointerover', function(e){
    var t = e.target;
    if (t && t.closest && t.closest(TRIGGER)) prefetch();
  }, true);
  document.addEventListener('pointerdown', function(e){
    var t = e.target;
    if (t && t.closest && t.closest(TRIGGER)) prefetch();
  }, true);
  document.addEventListener('focusin', function(e){
    var t = e.target;
    if (t && t.closest && t.closest(TRIGGER)) prefetch();
  }, true);

  // opened from disk, clean links need their .html names back
  if (location.protocol === 'file:') {
    var fileLinks = document.querySelectorAll('a[href]');
    for (var fi = 0; fi < fileLinks.length; fi++) {
      var fh = fileLinks[fi].getAttribute('href');
      if (fh === './' || fh === '.') fileLinks[fi].setAttribute('href', 'index.html');
      else if (fh === 'about') fileLinks[fi].setAttribute('href', 'about.html');
    }
  }

  function idleReady() { setTimeout(scheduleSnapshot, 900); }
  if (document.readyState === 'complete') idleReady();
  else window.addEventListener('load', idleReady);
  window.addEventListener('scroll', scheduleSnapshot, { passive: true });
  window.addEventListener('resize', scheduleSnapshot);
  try {
    new MutationObserver(function(){ scheduleSnapshot(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  } catch (e) {}

  document.addEventListener('click', function(e){
    var t = e.target;
    if (!t || !t.closest) return;
    var trigger = t.closest(TRIGGER);
    if (!trigger) return;
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    startWave(trigger, e.clientX, e.clientY);
  }, true);
})();