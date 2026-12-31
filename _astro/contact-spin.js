(function(){
  "use strict";
  var ICONS = {
    telegram: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><path fill="#000" d="M41.4193 7.30899C41.4193 7.30899 45.3046 5.79399 44.9808 9.47328C44.8729 10.9883 43.9016 16.2908 43.1461 22.0262L40.5559 39.0159C40.5559 39.0159 40.3401 41.5048 38.3974 41.9377C36.4547 42.3705 33.5408 40.4227 33.0011 39.9898C32.5694 39.6652 24.9068 34.7955 22.2086 32.4148C21.4531 31.7655 20.5897 30.4669 22.3165 28.9519L33.6487 18.1305C34.9438 16.8319 36.2389 13.8019 30.8426 17.4812L15.7331 27.7616C15.7331 27.7616 14.0063 28.8437 10.7686 27.8698L3.75342 25.7055C3.75342 25.7055 1.16321 24.0823 5.58815 22.459C16.3807 17.3729 29.6555 12.1786 41.4193 7.30899Z"/></svg>',
    mail: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 23.5583 16.8273"><path fill="#000" d="M11.774 9.50559C12.0961 9.50559 12.4097 9.37676 12.7132 9.1003L22.4649 0.513009C21.9316 0.164102 21.3252 0.00824052 20.4947 0.00824052L3.06359 0.00824052C2.23313 0.00824052 1.62676 0.164102 1.0831 0.513009L10.8451 9.1003C11.1486 9.37676 11.4623 9.50559 11.774 9.50559ZM0.25404 15.2451L7.47374 8.03168L0.229118 1.65892C0.120589 1.8589 0 2.3514 0 3.03043L0 13.8051C0 14.4284 0.0977776 14.8856 0.25404 15.2451ZM2.77377 16.8273L20.7824 16.8273C21.5056 16.8273 22.0537 16.659 22.4233 16.4034L14.9904 8.97882L13.5714 10.242C13.0005 10.7423 12.3905 10.9935 11.774 10.9935C11.1678 10.9935 10.5578 10.7423 9.98694 10.242L8.55755 8.97882L1.1247 16.4034C1.49431 16.659 2.05274 16.8273 2.77377 16.8273ZM23.3022 15.2451C23.4502 14.8856 23.5583 14.4284 23.5583 13.8051L23.5583 3.03043C23.5583 2.3514 23.4377 1.8589 23.3271 1.65892L16.0846 8.03168Z"/></svg>',
    phone: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 18.1963 18.244"><path fill="#000" d="M4.99603 13.1629C7.86989 16.0367 11.3024 18.2316 14.0662 18.2316C15.3702 18.2316 16.5039 17.7124 17.2452 16.8756C17.9492 16.0741 18.1963 15.4823 18.1963 14.9507C18.1963 14.5437 17.9367 14.1699 17.3075 13.7173L14.9133 12.0042C14.3237 11.5848 14.0537 11.51 13.7069 11.51C13.41 11.51 13.1483 11.5598 12.6458 11.8422L11.0823 12.7039C10.8975 12.8036 10.8103 12.8264 10.6753 12.8264C10.4905 12.8264 10.3659 12.7787 10.1811 12.7039C9.43977 12.3571 8.39325 11.5349 7.46712 10.617C6.54099 9.6909 5.81846 8.73794 5.45287 7.99852C5.40303 7.90094 5.34283 7.75141 5.34283 7.59153C5.34283 7.46903 5.41549 7.35688 5.49025 7.22192L6.40392 5.64802C6.65103 5.21822 6.72368 4.98357 6.72368 4.64924C6.72368 4.26928 6.59907 3.86229 6.22947 3.35561L4.60151 1.05898C4.13432 0.40488 3.77717 0 3.24557 0C2.59147 0 1.81277 0.506678 1.24589 1.04863C0.431912 1.83769 8.88178e-16 2.93405 8.88178e-16 4.15713C8.88178e-16 6.94165 2.13675 10.3118 4.99603 13.1629Z"/></svg>',
    x: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 271"><path fill="#000" d="m236 0h46l-101 115 118 156h-92.6l-72.5-94.8-83 94.8h-46l107-123-113-148h94.9l65.5 86.6zm-16.1 244h25.5l-165-218h-27.4z"/></svg>',
    github: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><path fill="#000" fill-rule="evenodd" clip-rule="evenodd" transform="scale(64)" d="M8 0C3.58 0 0 3.58 0 8C0 11.54 2.29 14.53 5.47 15.59C5.87 15.66 6.02 15.42 6.02 15.21C6.02 15.02 6.01 14.39 6.01 13.72C4 14.09 3.48 13.23 3.32 12.78C3.23 12.55 2.84 11.84 2.5 11.65C2.22 11.5 1.82 11.13 2.49 11.12C3.12 11.11 3.57 11.7 3.72 11.94C4.44 13.15 5.59 12.81 6.05 12.6C6.12 12.08 6.33 11.73 6.56 11.53C4.78 11.33 2.92 10.64 2.92 7.58C2.92 6.71 3.23 5.99 3.74 5.43C3.66 5.23 3.38 4.41 3.82 3.31C3.82 3.31 4.49 3.1 6.02 4.13C6.66 3.95 7.34 3.86 8.02 3.86C8.7 3.86 9.38 3.95 10.02 4.13C11.55 3.09 12.22 3.31 12.22 3.31C12.66 4.41 12.38 5.23 12.3 5.43C12.81 5.99 13.12 6.7 13.12 7.58C13.12 10.65 11.25 11.33 9.47 11.53C9.76 11.78 10.01 12.26 10.01 13.01C10.01 14.08 10 14.94 10 15.21C10 15.42 10.15 15.67 10.55 15.59C13.71 14.53 16 11.53 16 8C16 3.58 12.42 0 8 0Z"/></svg>'
  };
  var links = Array.prototype.slice.call(document.querySelectorAll('.home-contact__link[data-contact]'));
  // copy to clipboard: e-mail, phone and the Telegram username; small «Скопировано в буфер» toast
  var toastEl = null, toastTimer = 0;
  function showToast(msg){
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'home-toast';
      toastEl.setAttribute('role', 'status');
      toastEl.setAttribute('aria-live', 'polite');
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function(){ toastEl.classList.remove('is-on'); }, 1800);
  }
  function fallbackCopy(text){
    var ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', '');
    ta.style.position = 'fixed'; ta.style.top = '-1000px'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(ta);
  }
  function copyText(text){
    var done = function(){ showToast('Скопировано в буфер'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function(){ fallbackCopy(text); done(); });
    } else { fallbackCopy(text); done(); }
  }
  Array.prototype.slice.call(document.querySelectorAll('.home-contact__link[data-copy]')).forEach(function(btn){
    var timer = 0;
    btn.addEventListener('click', function(e){
      e.preventDefault();
      copyText(btn.getAttribute('data-copy'));
      btn.classList.add('is-copied');
      clearTimeout(timer);
      timer = setTimeout(function(){ btn.classList.remove('is-copied'); }, 1000);
    });
  });
  Array.prototype.slice.call(document.querySelectorAll('.home-contact__tg-copy[data-copy]')).forEach(function(btn){
    var timer = 0;
    btn.addEventListener('click', function(e){
      e.preventDefault();
      e.stopPropagation();
      copyText(btn.getAttribute('data-copy'));
      var pop = btn.closest ? btn.closest('.home-contact__tg') : null;
      if (pop) {
        pop.classList.add('is-checked');
        clearTimeout(timer);
        timer = setTimeout(function(){ pop.classList.remove('is-checked'); }, 1000);
      }
      try { btn.blur(); } catch (err) {}
    });
  });
  if (!links.length || !window.flatspin) return;
  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var DPR = Math.min(3, Math.max(2, Math.round(window.devicePixelRatio || 1)));
  var SIZE = 34, ICON = 20, TURNS = 4, DUR = 3400;
  var probe = document.createElement('canvas').getContext('2d');
  function colourOf(el){
    var raw = getComputedStyle(el).color.trim();
    var m = raw.match(/^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\)$/);
    if (m) return 'rgba(' + Math.round(m[1]*255) + ',' + Math.round(m[2]*255) + ',' + Math.round(m[3]*255) + ',' + (m[4] === undefined ? 1 : m[4]) + ')';
    var r = raw.match(/^rgba?\(([^)]+)\)$/);
    if (r) { var p = r[1].split(/[,\s\/]+/).filter(Boolean); if (p.length >= 3) return 'rgba(' + parseFloat(p[0]) + ',' + parseFloat(p[1]) + ',' + parseFloat(p[2]) + ',' + (p[3] === undefined ? 1 : p[3]) + ')'; }
    probe.fillStyle = '#010203'; probe.fillStyle = raw;
    return probe.fillStyle === '#010203' ? '#ffffff' : probe.fillStyle;
  }
  links.forEach(function(link){
    var canvas = link.querySelector('canvas');
    var svg = ICONS[link.getAttribute('data-contact')];
    if (!canvas || !svg) return;
    flatspin.load(svg, { size: ICON, scale: DPR }).then(function(icon){
      canvas.width = SIZE * DPR; canvas.height = SIZE * DPR;
      var ctx = canvas.getContext('2d');
      var deg = 0, raf = 0;
      function paint(d){
        ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
        ctx.clearRect(0, 0, SIZE, SIZE);
        icon.draw(ctx, SIZE / 2, (SIZE - icon.height) / 2, d, colourOf(link));
      }
      paint(0);
      if (window.MutationObserver) {
        new MutationObserver(function(){ if (!raf) paint(deg); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class', 'style'] });
      }
      function spin(){
        if (still) return;
        // every new hover starts the spin over, even if the last one is still playing
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
        deg = 0; paint(0);
        var t0 = performance.now(), total = TURNS * 360;
        function step(now){
          var k = Math.min(1, (now - t0) / DUR);
          deg = total * (1 - Math.pow(1 - k, 4));
          paint(deg);
          if (k < 1) { raf = requestAnimationFrame(step); }
          else { raf = 0; deg = 0; paint(0); }
        }
        raf = requestAnimationFrame(step);
      }
      link.addEventListener('pointerenter', function(e){ if (e.pointerType === 'mouse' || e.pointerType === undefined) spin(); });
      link.addEventListener('focus', function(){ try { if (!link.matches || link.matches(':focus-visible')) spin(); } catch (e) { spin(); } });
      link.setAttribute('data-spin-ready', '1');
    }).catch(function(e){ window.__contactSpinError = String((e && e.stack) || e); });
  });
})();