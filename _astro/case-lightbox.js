(function(){
  var overlay = null, pic = null, btn = null, srcImg = null, closing = false;

  function fitRect(){
    var vw = window.innerWidth, vh = window.innerHeight;
    var m = 8;
    var nw = (srcImg && (srcImg.naturalWidth || srcImg.width)) || 1600;
    var nh = (srcImg && (srcImg.naturalHeight || srcImg.height)) || 900;
    var s = Math.min((vw - m * 2) / nw, (vh - m * 2) / nh);
    var w = Math.round(nw * s), h = Math.round(nh * s);
    return { left: Math.round((vw - w) / 2), top: Math.round((vh - h) / 2), width: w, height: h };
  }
  function rectOf(img){
    var r = img.getBoundingClientRect();
    return { left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) };
  }
  function setBox(box){
    pic.style.left = box.left + 'px';
    pic.style.top = box.top + 'px';
    pic.style.width = box.width + 'px';
    pic.style.height = box.height + 'px';
  }
  function openLb(img){
    if (overlay || closing) return;
    srcImg = img;
    try { img.setAttribute('tabindex', '-1'); } catch(e) {}
    overlay = document.createElement('div');
    overlay.className = 'case-lb';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Просмотр изображения');
    pic = document.createElement('img');
    pic.className = 'case-lb__img';
    pic.alt = img.alt || '';
    pic.src = img.currentSrc || img.src;
    pic.draggable = false;
    btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'case-lb__close';
    btn.setAttribute('aria-label', 'Закрыть');
    btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6 18 18M6 18 18 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
    overlay.appendChild(pic);
    overlay.appendChild(btn);
    document.body.appendChild(overlay);
    setBox(rectOf(img));
    overlay.getBoundingClientRect();
    overlay.classList.add('is-open');
    setBox(fitRect());
    btn.addEventListener('click', function(e){ e.stopPropagation(); closeLb(); });
    overlay.addEventListener('click', function(e){ if (e.target === overlay || e.target === pic) closeLb(); });
    overlay.addEventListener('wheel', function(e){ e.preventDefault(); }, { passive: false });
    try { btn.focus({ preventScroll: true }); } catch(e) {}
  }
  function closeLb(){
    if (!overlay || closing) return;
    closing = true;
    var back = srcImg && document.body.contains(srcImg) ? rectOf(srcImg) : null;
    overlay.classList.remove('is-open');
    if (back) setBox(back);
    setTimeout(function(){
      var old = overlay;
      overlay = null; pic = null; btn = null; closing = false;
      if (old && old.parentNode) old.parentNode.removeChild(old);
      if (srcImg && document.body.contains(srcImg)) {
        try { srcImg.focus({ preventScroll: true }); } catch(e) {}
      }
      srcImg = null;
    }, 360);
  }
  document.addEventListener('click', function(e){
    if (overlay) return;
    var t = e.target;
    if (!t || !t.closest) return;
    var img = t.closest('#modal [data-case] .case__fig img, #modal [data-case] .case__figrow-media img, #modal [data-case] .case__grid-imgs img');
    if (!img) return;
    e.preventDefault();
    openLb(img);
  }, true);
  window.addEventListener('keydown', function(e){
    if (!overlay) return;
    if (e.key === 'Escape' || e.key === 'Esc') {
      e.preventDefault();
      e.stopImmediatePropagation();
      e.stopPropagation();
      closeLb();
    }
  }, true);
  window.addEventListener('resize', function(){
    if (overlay && !closing) {
      setBox(fitRect());
    }
  });
})();