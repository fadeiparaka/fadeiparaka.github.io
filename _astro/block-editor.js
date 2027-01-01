/* Temporary site block editor: pencil toggles edit mode, block controls,
   fixed text-style presets, undo/redo, initial rollback, version history and save. */
(function () {
  "use strict";

  // The block editor is a local-only tool (opened from disk via file://).
  // The published site uses the baked snapshot instead of exposing edit controls.
  if (location.protocol !== "file:") return;

  var root = document.documentElement;
  var pageName = (location.pathname.split("/").pop() || "index.html").replace(/\.html$/i, "") || "index";
  var STATE_KEY = "siteEditor.v1.state." + pageName;
  var VERSIONS_KEY = "siteEditor.v1.versions." + pageName;

  var EDITABLE_SELECTOR = [
    "h1", "h2", "h3", "h4", "h5", "h6", "p", "li", "blockquote", "figcaption",
    ".panel-title", ".mini-case-card__title", ".panel-meta__v",
    ".resume__role", ".resume__org", ".resume__meta", ".resume__dates",
    ".case-card__name", ".case-card__year", ".case__next-k",
    ".bio__label-in", ".bio__job"
  ].join(",");

  var COLOR_MAP = {
    "fg": "var(--fg)",
    "fg-muted": "var(--fg-muted)",
    "fg-soft": "var(--fg-soft)"
  };

  var editOn = false;
  var records = [];
  var recMap = new WeakMap();
  var originalState = Object.create(null);
  var workingState = Object.create(null);
  var saved = { containers: {}, savedAt: 0 };
  var versions = [];
  var currentState = null;
  var undoStack = [];
  var redoStack = [];
  var activeContainerEl = null;
  var activeBlockEl = null;
  var draggingBlock = null;
  var draggingRec = null;
  var dropTarget = null;
  var dragBlocked = false;
  var dragClientX = 0;
  var dragClientY = 0;
  var dragScroller = null;
  var autoScrollRaf = 0;
  var lastEditable = null;
  var savedRange = null;
  var pendingAdd = null;
  var imageAddTarget = null;
  var inputTimer = 0;
  var observer = null;
  var pauseDepth = 0;
  var toastTimer = 0;
  var dialogEl = null;
  var addMenuEl = null;
  var toolbarEl = null;
  var sizeSel = null;
  var weightSel = null;
  var colorSel = null;
  var fileInput = null;
  var caseRefreshTimer = 0;

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj == null ? null : obj));
  }

  function readJSON(key) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function writeJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) { return false; }
  }

  function loadStorage() {
    var st = readJSON(STATE_KEY);
    if (st && st.containers && typeof st.containers === "object") {
      saved = { containers: st.containers, savedAt: st.savedAt || 0 };
    } else {
      saved = { containers: {}, savedAt: 0 };
    }
    var v = readJSON(VERSIONS_KEY);
    versions = Array.isArray(v) ? v : [];
    workingState = clone(saved.containers);
  }

  function withPaused(fn) {
    if (!observer) return fn();
    if (pauseDepth === 0) observer.disconnect();
    pauseDepth++;
    try {
      return fn();
    } finally {
      pauseDepth--;
      if (pauseDepth === 0 && observer) {
        observer.observe(document.body, { childList: true, subtree: true });
      }
    }
  }

  function kindOf(el) {
    if (!el || el.nodeType !== 1) return null;
    if (el.classList.contains("panel-content")) return "visual";
    if (el.matches("#modal .case")) return "case";
    if (el.matches("main.wrap")) return "wrap";
    if (el.matches("#bio-overlay .biocv")) return "bio";
    if (el.matches("main.about")) return "about-top";
    if (el.matches(".ab-boxes")) return "about-boxes";
    return null;
  }

  function isUiNode(el) {
    return !!(el && el.closest && el.closest(".ed-toolbar, .ed-dialog-backdrop, .ed-add-menu, .ed-block-controls, .ed-toast"));
  }

  function getBlocks(el, kind) {
    var kids = [];
    for (var i = 0; i < el.children.length; i++) {
      var c = el.children[i];
      if (!c || c.nodeType !== 1) continue;
      if (c.classList.contains("ed-block-controls") || c.classList.contains("ed-dialog-backdrop") ||
          c.classList.contains("ed-add-menu") || c.classList.contains("ed-toolbar") || c.classList.contains("ed-toast")) continue;
      kids.push(c);
    }
    if (kind === "wrap") {
      return kids.filter(function (c) { return c.matches(".hero-card, .section, .ed-added-block"); });
    }
    if (kind === "about-top") {
      return kids.filter(function (c) { return c.matches(".ab-photo, .ab-head, .ab-links, .ed-added-block"); });
    }
    if (kind === "about-boxes") {
      return kids.filter(function (c) { return c.matches(".ab-box, .ed-added-block"); });
    }
    return kids;
  }

  function caseReady(el) {
    if (!el) return false;
    var blocks = getBlocks(el, "case");
    for (var i = 0; i < blocks.length; i++) {
      if (!blocks[i].classList.contains("case__head")) return true;
    }
    return false;
  }

  function computeKey(el, kind) {
    var preset = el.getAttribute("data-ed-key");
    if (preset) return preset;
    if (kind === "visual") {
      var slot = el.closest(".slot");
      var folder = slot ? slot.getAttribute("data-folder") : "panel";
      if (el.closest(".panel__scroll--detail")) {
        var panel = el.closest(".panel");
        var cid = panel ? (panel.getAttribute("data-case-id") || panel.getAttribute("data-case-open") || "0") : "0";
        return "visual:" + folder + ":detail:" + cid;
      }
      return "visual:" + folder + ":list";
    }
    if (kind === "case") return "index:case";
    if (kind === "wrap") return "index:wrap";
    if (kind === "bio") return "index:bio";
    if (kind === "about-top") return "about:top";
    if (kind === "about-boxes") return "about:boxes";
    return kind;
  }

  function normalizeLineBreaks(root) {
    if (!root) return;
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null, false);
    var textNodes = [];
    while (walker.nextNode()) textNodes.push(walker.currentNode);
    for (var i = 0; i < textNodes.length; i++) {
      var node = textNodes[i];
      var val = node.nodeValue;
      if (!val || !/[\r\n]/.test(val)) continue;
      if (!val.replace(/[\r\n\t ]/g, "").length) continue;
      var parent = node.parentNode;
      if (!parent) continue;
      var parts = val.split(/\r\n|\r|\n/);
      var frag = document.createDocumentFragment();
      for (var j = 0; j < parts.length; j++) {
        if (j > 0) frag.appendChild(document.createElement("br"));
        if (parts[j]) frag.appendChild(document.createTextNode(parts[j]));
      }
      parent.replaceChild(frag, node);
    }
    var strayDivs = root.querySelectorAll("div:not([class])");
    for (var k = strayDivs.length - 1; k >= 0; k--) {
      var d = strayDivs[k];
      if (d.closest(".ed-block-controls")) continue;
      if (d.querySelector("div,p,ul,ol,li,img,video,figure,h1,h2,h3,h4,h5,h6")) continue;
      var p = document.createElement("p");
      while (d.firstChild) p.appendChild(d.firstChild);
      d.replaceWith(p);
    }
  }

  function cleanBlockHtml(block) {
    var copy = block.cloneNode(true);
    var ui = copy.querySelectorAll(".ed-block-controls, .ed-dialog-backdrop, .ed-add-menu, .ed-toast, .ed-toolbar");
    for (var i = 0; i < ui.length; i++) ui[i].remove();
    var nodes = [copy].concat(Array.prototype.slice.call(copy.querySelectorAll("*")));
    for (var j = 0; j < nodes.length; j++) {
      var n = nodes[j];
      if (!n || n.nodeType !== 1) continue;
      if (n.tagName === "SCRIPT" || n.tagName === "STYLE" || n.tagName === "IFRAME" || n.tagName === "OBJECT" || n.tagName === "EMBED") {
        n.remove();
        continue;
      }
      if (n.classList) n.classList.remove("ed-block", "ed-text", "ed-editing", "ed-drop-target");
      n.removeAttribute("contenteditable");
      n.removeAttribute("spellcheck");
      n.removeAttribute("draggable");
      n.removeAttribute("data-ed-block");
      var attrs = Array.prototype.slice.call(n.attributes || []);
      for (var k = 0; k < attrs.length; k++) {
        if (/^on/i.test(attrs[k].name)) n.removeAttribute(attrs[k].name);
      }
    }
    normalizeLineBreaks(copy);
    return copy.outerHTML;
  }

  function captureBlocks(rec) {
    return getBlocks(rec.el, rec.kind).map(cleanBlockHtml);
  }

  function normalizeCaseListBlocks(blocks) {
    if (!blocks || !blocks.length) return blocks;
    var hasCards = false;
    for (var h = 0; h < blocks.length; h++) {
      if (/mini-case-(?:card|group)/.test(blocks[h])) { hasCards = true; break; }
    }
    if (!hasCards) return blocks;
    var out = [];
    var groups = {};
    blocks.forEach(function (html) {
      var tpl = document.createElement("template");
      tpl.innerHTML = html;
      var first = tpl.content.firstElementChild;
      if (!first || !first.classList) { out.push(html); return; }
      if (first.classList.contains("mini-case-group")) {
        if (!first.getAttribute("data-case-id")) {
          var childId = first.querySelector("[data-case-id]");
          if (childId) first.setAttribute("data-case-id", childId.getAttribute("data-case-id"));
        }
        out.push(first);
        return;
      }
      var isTitle = first.classList.contains("mini-case-card--title");
      var isCover = first.classList.contains("mini-case-card--cover");
      if (!isTitle && !isCover) { out.push(html); return; }
      var rawCase = first.getAttribute("data-case");
      var id = first.getAttribute("data-case-id");
      if (!id && rawCase == null) { out.push(html); return; }
      var key = rawCase != null ? ("idx:" + rawCase) : ("id:" + id);
      var group = groups[key];
      if (!group) {
        group = document.createElement("div");
        group.className = "mini-case-group";
        if (rawCase != null) group.setAttribute("data-case", rawCase);
        if (id) group.setAttribute("data-case-id", id);
        groups[key] = group;
        out.push(group);
      }
      if (isTitle) {
        if (rawCase != null) group.setAttribute("data-case", rawCase);
        if (id) group.setAttribute("data-case-id", id);
        if (!group.querySelector(":scope > .mini-case-card--title")) group.insertBefore(first, group.firstChild);
      } else {
        if (rawCase != null && !group.hasAttribute("data-case")) group.setAttribute("data-case", rawCase);
        if (id && !group.getAttribute("data-case-id")) group.setAttribute("data-case-id", id);
        if (!group.querySelector(":scope > .mini-case-card--cover")) group.appendChild(first);
      }
    });
    return out.map(function (item) {
      if (typeof item === "string") return item;
      var raw = item.getAttribute("data-case");
      var id = item.getAttribute("data-case-id");
      var cards = item.querySelectorAll(".mini-case-card");
      for (var c = 0; c < cards.length; c++) {
        if (raw != null) cards[c].setAttribute("data-case", raw);
        if (id) cards[c].setAttribute("data-case-id", id);
      }
      return item.outerHTML;
    });
  }

  function replaceBlocks(el, kind, blocks) {
    if (kind === "visual" && el && el.closest && el.closest(".panel__scroll--list")) {
      blocks = normalizeCaseListBlocks(blocks);
    }
    var oldBlocks = getBlocks(el, kind);
    var placeholder = document.createComment("ed-placeholder");
    if (oldBlocks.length && oldBlocks[0].parentNode === el) el.insertBefore(placeholder, oldBlocks[0]);
    else el.appendChild(placeholder);
    for (var i = 0; i < oldBlocks.length; i++) oldBlocks[i].remove();
    var tpl = document.createElement("template");
    tpl.innerHTML = (blocks || []).join("");
    el.insertBefore(tpl.content, placeholder);
    placeholder.remove();
    normalizeLineBreaks(el);
  }

  function extractTitleFromBlockHtml(html) {
    var tpl = document.createElement("template");
    tpl.innerHTML = html;
    var el = tpl.content.querySelector(".panel-head--case .panel-title, .panel-title");
    return el ? el.textContent.replace(/\s+/g, " ").trim() : null;
  }

  function updateStoredDetailTitle(detailKey, title) {
    if (!Object.prototype.hasOwnProperty.call(workingState, detailKey)) return;
    var blocks = workingState[detailKey];
    var changed = false;
    var next = blocks.map(function (html) {
      var tpl = document.createElement("template");
      tpl.innerHTML = html;
      var el = tpl.content.querySelector(".panel-head--case .panel-title, .panel-title");
      if (!el) return html;
      if (el.textContent.replace(/\s+/g, " ").trim() === title) return html;
      el.textContent = title;
      changed = true;
      return tpl.innerHTML;
    });
    if (changed) workingState[detailKey] = next;
  }

  function syncTitleFromEditable(rec, editable) {
    if (!rec || rec.kind !== "visual") return;
    var panel = rec.el.closest(".panel");
    if (!panel) return;
    var slot = panel.closest(".slot");
    var folderId = slot ? (slot.getAttribute("data-folder") || "") : "";
    var title = editable.textContent.replace(/\s+/g, " ").trim();

    if (rec.el.closest(".panel__scroll--detail") && editable.closest(".panel-head--case")) {
      var listContent = panel.querySelector(".panel__scroll--list .panel-content");
      if (!listContent) return;
      var listRec = recMap.get(listContent);
      var card = null;
      if (rec.caseId) card = listContent.querySelector('.mini-case-card--title[data-case-id="' + rec.caseId.replace(/"/g, '\\"') + '"]');
      if (!card && rec.caseIndex != null) card = listContent.querySelector('.mini-case-card--title[data-case="' + rec.caseIndex + '"]');
      if (!card && listRec && listRec.caseMap) {
        for (var idx in listRec.caseMap) {
          if (listRec.caseMap[idx] === rec.caseId) {
            card = listContent.querySelector('.mini-case-card--title[data-case="' + idx + '"]');
            break;
          }
        }
      }
      if (!card) return;
      var target = card.querySelector(".mini-case-card__title");
      if (target && target.textContent.trim() !== title) {
        target.textContent = title;
        if (rec.caseId) card.setAttribute("data-case-id", rec.caseId);
        if (listRec) workingState[listRec.key] = captureBlocks(listRec);
      }
      return;
    }

    if (rec.el.closest(".panel__scroll--list") && editable.matches(".mini-case-card__title")) {
      var titleCard = editable.closest(".mini-case-card--title");
      if (!titleCard) return;
      var index = titleCard.getAttribute("data-case");
      var caseId = titleCard.getAttribute("data-case-id");
      if (!caseId && rec.caseMap && index != null) caseId = rec.caseMap[index];
      if (!caseId) return;
      titleCard.setAttribute("data-case-id", caseId);
      var detailKey = "visual:" + folderId + ":detail:" + caseId;
      updateStoredDetailTitle(detailKey, title);
      var detailContent = panel.querySelector(".panel__scroll--detail .panel-content");
      if (detailContent && detailContent.getAttribute("data-ed-key") === detailKey) {
        var detailTitle = detailContent.querySelector(".panel-head--case .panel-title");
        if (detailTitle && detailTitle.textContent.trim() !== title) detailTitle.textContent = title;
      }
    }
  }

  function syncListTitlesFromDetails(panel, folderId) {
    var listContent = panel.querySelector(".panel__scroll--list .panel-content");
    if (!listContent) return;
    var listRec = recMap.get(listContent);
    var changed = false;
    listContent.querySelectorAll(".mini-case-card--title").forEach(function (card) {
      var index = card.getAttribute("data-case");
      var caseId = card.getAttribute("data-case-id") || (listRec && listRec.caseMap && index != null ? listRec.caseMap[index] : null);
      if (!caseId) return;
      if (!card.hasAttribute("data-case-id")) card.setAttribute("data-case-id", caseId);
      var detailKey = "visual:" + folderId + ":detail:" + caseId;
      if (!Object.prototype.hasOwnProperty.call(workingState, detailKey)) return;
      var blocks = workingState[detailKey];
      var title = null;
      for (var i = 0; i < blocks.length; i++) {
        var extracted = extractTitleFromBlockHtml(blocks[i]);
        if (extracted !== null) { title = extracted; break; }
      }
      if (title === null) return;
      var titleEl = card.querySelector(".mini-case-card__title");
      if (titleEl && titleEl.textContent.trim() !== title) {
        titleEl.textContent = title;
        changed = true;
      }
    });
    if (changed && listRec) workingState[listRec.key] = captureBlocks(listRec);
  }

  function recFromNode(node) {
    var el = node && node.nodeType === 1 ? node : (node && node.parentElement ? node.parentElement : null);
    if (!el) return null;
    for (var i = 0; i < records.length; i++) {
      var r = records[i];
      if (r.el.isConnected && (r.el === el || r.el.contains(el))) return r;
    }
    return null;
  }

  function updateToolbarState() {
    if (!toolbarEl) return;
    var undoBtn = toolbarEl.querySelector('[data-ed-action="undo"]');
    var redoBtn = toolbarEl.querySelector('[data-ed-action="redo"]');
    if (undoBtn) undoBtn.disabled = undoStack.length === 0 && (!currentState || statesEqual(captureState(), currentState));
    if (redoBtn) redoBtn.disabled = redoStack.length === 0;
  }

  function statesEqual(a, b) {
    return JSON.stringify(a) === JSON.stringify(b);
  }

  function updateDirty() {
    if (!toolbarEl) return;
    var cur = captureState();
    var dirty = !statesEqual(cur, { containers: saved.containers || {} });
    toolbarEl.classList.toggle("is-dirty", dirty);
  }

  function syncControls(rec) {
    var blocks = getBlocks(rec.el, rec.kind);
    blocks.forEach(function (block, idx) {
      var bar = block.querySelector(":scope > .ed-block-controls");
      if (!bar) return;
      var up = bar.querySelector('[data-ed-ctl="up"]');
      var down = bar.querySelector('[data-ed-ctl="down"]');
      if (up) up.disabled = idx === 0;
      if (down) down.disabled = idx === blocks.length - 1;
    });
  }

  function prepareEditable(block) {
    var candidates = block.querySelectorAll(EDITABLE_SELECTOR);
    for (var i = 0; i < candidates.length; i++) {
      var el = candidates[i];
      if (el.closest(".ed-block-controls") || el.closest("svg") || el.closest(".ed-text")) continue;
      if (el.closest("[data-ed-no-edit]")) continue;
      if (el.querySelector && el.querySelector("h1,h2,h3,h4,h5,h6,p,li")) continue;
      if (el.getAttribute("contenteditable") === "true") continue;
      el.setAttribute("contenteditable", "true");
      el.setAttribute("spellcheck", "false");
      el.classList.add("ed-text");
      if (!el._edBound) bindEditable(el);
    }
  }

  function addBlockControls(block, rec) {
    var old = block.querySelector(":scope > .ed-block-controls");
    if (old) old.remove();
    var bar = document.createElement("div");
    bar.className = "ed-block-controls";
    bar.setAttribute("contenteditable", "false");
    bar.innerHTML =
      '<span class="ed-ctl" data-ed-ctl="drag" title="Перетащить блок" aria-hidden="true">⠿</span>' +
      '<button type="button" class="ed-ctl" data-ed-ctl="up" title="Переместить выше" aria-label="Переместить блок выше">↑</button>' +
      '<button type="button" class="ed-ctl" data-ed-ctl="down" title="Переместить ниже" aria-label="Переместить блок ниже">↓</button>' +
      '<button type="button" class="ed-ctl" data-ed-ctl="add" title="Добавить блок после" aria-label="Добавить блок после">+</button>' +
      '<button type="button" class="ed-ctl" data-ed-ctl="remove" title="Удалить блок" aria-label="Удалить блок">×</button>';
    bar.addEventListener("mousedown", function (e) { e.stopPropagation(); });
    bar.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      var btn = e.target.closest ? e.target.closest("[data-ed-ctl]") : null;
      if (!btn || btn.disabled) return;
      var action = btn.getAttribute("data-ed-ctl");
      if (action === "drag") return;
      activeBlockEl = block;
      var r = recFromNode(block);
      if (!r) return;
      if (action === "up") moveBlock(r, block, -1);
      else if (action === "down") moveBlock(r, block, 1);
      else if (action === "remove") removeBlock(r, block);
      else if (action === "add") {
        pendingAdd = { rec: r, after: block };
        openAddMenu();
      }
    });
    block.appendChild(bar);
  }

  function cleanupEditing(rec) {
    if (!rec || !rec.el) return;
    rec.el.querySelectorAll(".ed-block-controls").forEach(function (n) { n.remove(); });
    rec.el.querySelectorAll(".ed-block").forEach(function (n) {
      n.classList.remove("ed-block", "ed-dragging", "ed-drop-before", "ed-drop-after");
      n.removeAttribute("data-ed-block");
      n.removeAttribute("draggable");
    });
    rec.el.querySelectorAll(".ed-text").forEach(function (n) {
      n.removeAttribute("contenteditable");
      n.removeAttribute("spellcheck");
      n.classList.remove("ed-text");
    });
  }

  function setupEditing(rec) {
    if (!rec || !rec.el || !rec.el.isConnected) return;
    cleanupEditing(rec);
    var blocks = getBlocks(rec.el, rec.kind);
    blocks.forEach(function (block) {
      block.classList.add("ed-block");
      block.setAttribute("data-ed-block", "1");
      block.setAttribute("draggable", "true");
      addBlockControls(block, rec);
      prepareEditable(block);
    });
    syncControls(rec);
  }

  function bindEditable(el) {
    el._edBound = true;
    el.addEventListener("focus", function () {
      if (!editOn) return;
      lastEditable = el;
      savedRange = null;
      var rec = recFromNode(el);
      if (rec) activeContainerEl = rec.el;
      syncFormatFromElement(el);
    });
    el.addEventListener("click", function (e) {
      if (!editOn) return;
      e.stopPropagation();
      if (el.closest("a") || (e.target.closest && e.target.closest("a"))) e.preventDefault();
      lastEditable = el;
      var rec = recFromNode(el);
      if (rec) activeContainerEl = rec.el;
    });
    el.addEventListener("mousedown", function (e) {
      if (!editOn) return;
      e.stopPropagation();
    });
    el.addEventListener("input", function () {
      if (!editOn) return;
      var rec = recFromNode(el);
      if (rec) {
        workingState[rec.key] = captureBlocks(rec);
        if (rec.kind === "visual") syncTitleFromEditable(rec, el);
      }
      updateDirty();
      scheduleInputHistory();
    });
    el.addEventListener("paste", function (e) {
      if (!editOn) return;
      e.preventDefault();
      var text = "";
      try { text = (e.clipboardData || window.clipboardData).getData("text/plain") || ""; } catch (err) {}
      var lines = text.replace(/\r\n?/g, "\n").split("\n");
      var sel = window.getSelection();
      if (!sel || !sel.rangeCount) return;
      var range = sel.getRangeAt(0);
      range.deleteContents();
      var frag = document.createDocumentFragment();
      var last = null;
      for (var li = 0; li < lines.length; li++) {
        if (li > 0) {
          var br = document.createElement("br");
          frag.appendChild(br);
          last = br;
        }
        if (lines[li]) {
          var tn = document.createTextNode(lines[li]);
          frag.appendChild(tn);
          last = tn;
        }
      }
      range.insertNode(frag);
      if (last) {
        range.setStartAfter(last);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
      }
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
    el.addEventListener("keydown", function (e) {
      if (!editOn) return;
      var mod = e.metaKey || e.ctrlKey;
      if (mod && !e.shiftKey && !e.altKey && /^[biu]$/i.test(e.key)) {
        e.preventDefault();
        return;
      }
      if (e.key === "Enter") {
        if (el.matches("p,li,blockquote,figcaption")) {
          e.preventDefault();
          var inserted = false;
          try { inserted = document.execCommand("insertLineBreak"); } catch (err) {}
          if (!inserted) {
            var sel = window.getSelection();
            if (sel && sel.rangeCount) {
              var range = sel.getRangeAt(0);
              if (el.contains(range.commonAncestorContainer)) {
                range.deleteContents();
                var br = document.createElement("br");
                range.insertNode(br);
                range.setStartAfter(br);
                range.collapse(true);
                sel.removeAllRanges();
                sel.addRange(range);
              }
            }
          }
          el.dispatchEvent(new Event("input", { bubbles: true }));
          return;
        }
        e.preventDefault();
      }
    });
  }

  function bindEditableSelectorOnly() {}

  function initializeExistingEditables() {
    records.forEach(function (rec) {
      if (rec.el.isConnected && rec.hydrated && editOn) setupEditing(rec);
    });
  }

  function hydrateRecord(rec, fresh) {
    if (!rec || !rec.el.isConnected) return;
    withPaused(function () {
      var freshBlocks = getBlocks(rec.el, rec.kind).map(cleanBlockHtml);
      if (rec.kind === "visual" && !rec.el.closest(".panel__scroll--detail")) {
        var map = {};
        freshBlocks.forEach(function (html) {
          var tpl = document.createElement("template");
          tpl.innerHTML = html;
          var card = tpl.content.querySelector(".mini-case-card--title[data-case]");
          if (card) {
            var idx = card.getAttribute("data-case");
            var id = card.getAttribute("data-case-id");
            if (idx != null && id) map[idx] = id;
          }
        });
        if (Object.keys(map).length) rec.caseMap = map;
      }
      if (fresh || !(rec.key in originalState)) originalState[rec.key] = freshBlocks;
      if (Object.prototype.hasOwnProperty.call(workingState, rec.key)) {
        replaceBlocks(rec.el, rec.kind, workingState[rec.key]);
      }
      rec.hydrated = true;
      if (editOn) setupEditing(rec);
      else cleanupEditing(rec);
    });
    if (currentState && !(rec.kind === "case" && !caseReady(rec.el))) {
      currentState.containers[rec.key] = captureBlocks(rec);
    }
  }

  function registerContainer(el, keyOverride, fresh) {
    var kind = kindOf(el);
    if (!kind) return null;
    var key = keyOverride || computeKey(el, kind);
    el.setAttribute("data-ed-key", key);
    var rec = recMap.get(el);
    if (!rec) {
      rec = { el: el, kind: kind, key: key, hydrated: false };
      recMap.set(el, rec);
      records.push(rec);
    } else {
      rec.kind = kind;
      if (rec.key !== key) { rec.key = key; rec.hydrated = false; }
    }
    if (fresh || !rec.hydrated) hydrateRecord(rec, !!fresh);
    return rec;
  }

  function scanContainers() {
    var nodes = document.querySelectorAll(".panel-content, #modal .case, #bio-overlay .biocv, main.wrap, main.about, .ab-boxes");
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var kind = kindOf(el);
      if (!kind) continue;
      if (kind === "visual" && el.children.length === 0 && !el.hasAttribute("data-ed-key")) continue;
      if (kind === "case" && !caseReady(el)) continue;
      if (recMap.has(el)) continue;
      registerContainer(el, null, true);
    }
  }

  function refreshCaseContainer() {
    var caseEl = document.querySelector("#modal .case");
    if (!caseEl || !caseReady(caseEl)) return;
    var rec = recMap.get(caseEl);
    if (!rec) {
      rec = registerContainer(caseEl, "index:case", true);
      if (rec && currentState) currentState.containers[rec.key] = captureBlocks(rec);
      return;
    }
    withPaused(function () {
      var fresh = getBlocks(rec.el, rec.kind).map(cleanBlockHtml);
      if (!fresh.length) return;
      originalState[rec.key] = fresh;
      rec.hydrated = true;
      if (Object.prototype.hasOwnProperty.call(workingState, rec.key)) {
        replaceBlocks(rec.el, rec.kind, workingState[rec.key]);
      }
      if (editOn) setupEditing(rec);
      else cleanupEditing(rec);
    });
    if (currentState) currentState.containers[rec.key] = captureBlocks(rec);
  }

  function startObserver() {
    if (!("MutationObserver" in window)) return;
    observer = new MutationObserver(function (mutations) {
      if (pauseDepth > 0) return;
      var caseChanged = false;
      for (var i = 0; i < mutations.length; i++) {
        var m = mutations[i];
        if (m.type !== "childList") continue;
        var t = m.target;
        if (!t || t.nodeType !== 1) continue;
        if (isUiNode(t)) continue;
        if (t.closest && t.closest(".panel")) continue;
        var caseEl = t.matches && t.matches("#modal .case") ? t
          : (t.closest ? t.closest("#modal .case") : null);
        if (caseEl && caseReady(caseEl)) caseChanged = true;
      }
      if (caseChanged) {
        clearTimeout(caseRefreshTimer);
        caseRefreshTimer = setTimeout(refreshCaseContainer, 0);
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  /* ------------------------------------------------------------------ */
  /* block operations                                                    */
  /* ------------------------------------------------------------------ */
  function moveBlock(rec, block, dir) {
    var blocks = getBlocks(rec.el, rec.kind);
    var idx = blocks.indexOf(block);
    if (idx < 0) return;
    var target = idx + dir;
    if (target < 0 || target >= blocks.length) return;
    withPaused(function () {
      if (dir < 0) rec.el.insertBefore(block, blocks[idx - 1]);
      else rec.el.insertBefore(blocks[idx + 1], block);
      syncControls(rec);
    });
    activeBlockEl = block;
    activeContainerEl = rec.el;
    workingState[rec.key] = captureBlocks(rec);
    recordHistoryNow();
    updateDirty();
  }

  function removeBlock(rec, block) {
    withPaused(function () {
      block.remove();
      syncControls(rec);
    });
    if (activeBlockEl === block) activeBlockEl = null;
    workingState[rec.key] = captureBlocks(rec);
    recordHistoryNow();
    updateDirty();
  }

  function createBlockElement(rec, type, dataUrl) {
    var kind = rec.kind;
    var tpl = document.createElement("template");
    if (kind === "visual") {
      if (type === "heading") {
        tpl.innerHTML = '<header class="panel-card panel-head ed-added-block ed-added-block--heading"><h2 class="panel-title">Новый заголовок</h2></header>';
      } else if (type === "image") {
        tpl.innerHTML = '<div class="panel-card ed-added-block ed-added-block--img"><img src="' + dataUrl + '" alt=""></div>';
      } else {
        tpl.innerHTML = '<div class="panel-card panel-description ed-added-block"><p>Новый текст</p></div>';
      }
    } else if (kind === "case") {
      if (type === "heading") {
        tpl.innerHTML = '<div class="case__text"><h4 class="case__heading">Новый заголовок</h4></div>';
      } else if (type === "image") {
        tpl.innerHTML = '<figure class="case__fig"><img src="' + dataUrl + '" alt=""></figure>';
      } else {
        tpl.innerHTML = '<div class="case__text"><p>Новый текст</p></div>';
      }
    } else {
      if (type === "heading") {
        tpl.innerHTML = '<div class="ed-added-block ed-added-block--heading"><h2>Новый заголовок</h2></div>';
      } else if (type === "image") {
        tpl.innerHTML = '<div class="ed-added-block ed-added-block--img"><img src="' + dataUrl + '" alt=""></div>';
      } else {
        tpl.innerHTML = '<div class="ed-added-block"><p>Новый текст</p></div>';
      }
    }
    return tpl.content.firstElementChild;
  }

  function insertBlock(rec, block, after) {
    if (after && after.parentNode === rec.el) rec.el.insertBefore(block, after.nextSibling);
    else rec.el.appendChild(block);
  }

  function addNewBlock(type, dataUrl) {
    var target = pendingAdd;
    pendingAdd = null;
    if (!target || !target.rec || !target.rec.el.isConnected) {
      showToast("Сначала откройте блок, в который добавить элемент");
      return;
    }
    var rec = target.rec;
    var block = createBlockElement(rec, type, dataUrl);
    withPaused(function () {
      insertBlock(rec, block, target.after);
      setupEditing(rec);
    });
    activeContainerEl = rec.el;
    activeBlockEl = block;
    workingState[rec.key] = captureBlocks(rec);
    recordHistoryNow();
    updateDirty();
    var editable = block.querySelector(".ed-text");
    if (editable) {
      editable.focus();
      try {
        var r = document.createRange();
        r.selectNodeContents(editable);
        r.collapse(false);
        var sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(r);
        savedRange = r.cloneRange();
      } catch (e) {}
    }
  }

  function compressImage(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error("read")); };
      reader.onload = function () {
        var img = new Image();
        img.onerror = function () { reject(new Error("image")); };
        img.onload = function () {
          var max = 1600;
          var w = img.naturalWidth || img.width;
          var h = img.naturalHeight || img.height;
          if (!w || !h) { reject(new Error("size")); return; }
          if (w > max || h > max) {
            var s = Math.min(max / w, max / h);
            w = Math.round(w * s);
            h = Math.round(h * s);
          }
          var canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          var ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, w, h);
          var url;
          try { url = canvas.toDataURL("image/webp", 0.82); }
          catch (e) { url = canvas.toDataURL("image/jpeg", 0.84); }
          resolve(url);
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  /* ------------------------------------------------------------------ */
  /* text formatting                                                     */
  /* ------------------------------------------------------------------ */
  function closestEditable(node) {
    var el = node && node.nodeType === 1 ? node : (node && node.parentElement ? node.parentElement : null);
    if (!el) return null;
    if (el.closest) return el.closest(".ed-text");
    return null;
  }

  function cssColor(expr) {
    var probe = document.createElement("span");
    probe.style.cssText = "position:absolute;left:-9999px;top:-9999px;visibility:hidden;pointer-events:none;color:" + expr;
    document.body.appendChild(probe);
    var c = getComputedStyle(probe).color;
    probe.remove();
    return c;
  }

  function syncFormatFromElement(el) {
    if (!el || !toolbarEl) return;
    var cs = getComputedStyle(el);
    if (sizeSel) {
      var size = Math.round(parseFloat(cs.fontSize));
      var bestSize = "";
      var bestDiff = 999;
      Array.prototype.forEach.call(sizeSel.options, function (opt) {
        if (!opt.value) return;
        var d = Math.abs(parseFloat(opt.value) - size);
        if (d < bestDiff) { bestDiff = d; bestSize = opt.value; }
      });
      sizeSel.value = bestDiff <= 1 ? bestSize : "";
    }
    if (weightSel) {
      var w = String(cs.fontWeight);
      var okW = false;
      Array.prototype.forEach.call(weightSel.options, function (opt) { if (opt.value && opt.value === w) okW = true; });
      weightSel.value = okW ? w : "";
    }
    if (colorSel) {
      var col = cs.color;
      var found = "";
      ["fg", "fg-muted", "fg-soft"].forEach(function (key) {
        if (!found && cssColor(COLOR_MAP[key]) === col) found = key;
      });
      colorSel.value = found;
    }
  }

  function applyFormat(prop, value) {
    if (!value) return;
    var sel = window.getSelection();
    var range = null;
    var ed = null;
    if (sel && sel.rangeCount) {
      var r = sel.getRangeAt(0);
      var e = closestEditable(r.commonAncestorContainer);
      if (e) { range = r; ed = e; }
    }
    if (!ed && savedRange) {
      var se = closestEditable(savedRange.commonAncestorContainer);
      if (se && se.isConnected) { range = savedRange; ed = se; }
    }
    if (!ed && lastEditable && lastEditable.isConnected) ed = lastEditable;
    if (!ed) { showToast("Нажмите на текст в блоке, чтобы изменить шрифт"); return; }

    var cssProp, cssVal, kebab;
    if (prop === "size") { cssProp = "fontSize"; kebab = "font-size"; cssVal = String(value) + "px"; }
    else if (prop === "weight") { cssProp = "fontWeight"; kebab = "font-weight"; cssVal = String(value); }
    else if (prop === "color") { cssProp = "color"; kebab = "color"; cssVal = COLOR_MAP[value]; }
    else return;

    if (range && !range.collapsed && ed.contains(range.commonAncestorContainer)) {
      var frag = range.extractContents();
      var span = document.createElement("span");
      if (prop === "size") span.style.fontSize = cssVal;
      else if (prop === "weight") span.style.fontWeight = cssVal;
      else span.style.color = cssVal;
      span.appendChild(frag);
      range.insertNode(span);
      var nr = document.createRange();
      nr.selectNodeContents(span);
      try {
        sel.removeAllRanges();
        sel.addRange(nr);
      } catch (err) {}
      savedRange = nr.cloneRange();
    } else {
      ed.style[cssProp] = cssVal;
      var styled = ed.querySelectorAll("[style]");
      for (var i = 0; i < styled.length; i++) {
        if (styled[i].style[cssProp]) styled[i].style.removeProperty(kebab);
      }
    }
    var rec = recFromNode(ed);
    if (rec) workingState[rec.key] = captureBlocks(rec);
    recordHistoryNow();
    updateDirty();
    syncFormatFromElement(ed);
  }

  /* ------------------------------------------------------------------ */
  /* history / state                                                     */
  /* ------------------------------------------------------------------ */
  function captureState() {
    var containers = clone(workingState);
    records.forEach(function (rec) {
      if (!rec.el.isConnected || !rec.hydrated) return;
      if (rec.kind === "case" && !caseReady(rec.el)) return;
      containers[rec.key] = captureBlocks(rec);
    });
    return { containers: containers };
  }

  function pushHistorySnapshot() {
    var next = captureState();
    if (!currentState) { currentState = next; return false; }
    if (statesEqual(next, currentState)) return false;
    undoStack.push(currentState);
    if (undoStack.length > 60) undoStack.shift();
    currentState = next;
    redoStack = [];
    return true;
  }

  function recordHistoryNow() {
    if (inputTimer) { clearTimeout(inputTimer); inputTimer = 0; }
    pushHistorySnapshot();
    updateToolbarState();
    updateDirty();
  }

  function scheduleInputHistory() {
    if (inputTimer) clearTimeout(inputTimer);
    inputTimer = setTimeout(function () {
      inputTimer = 0;
      pushHistorySnapshot();
      updateToolbarState();
      updateDirty();
    }, 420);
  }

  function restoreState(state) {
    workingState = clone((state && state.containers) || {});
    withPaused(function () {
      records.forEach(function (rec) {
        if (!rec.el.isConnected || !rec.hydrated) return;
        if (rec.kind === "case" && !caseReady(rec.el)) return;
        var blocks = Object.prototype.hasOwnProperty.call(workingState, rec.key)
          ? workingState[rec.key] : originalState[rec.key];
        if (blocks) replaceBlocks(rec.el, rec.kind, blocks);
        if (editOn) setupEditing(rec);
        else cleanupEditing(rec);
      });
    });
    updateDirty();
    updateToolbarState();
  }

  function undo() {
    if (!editOn) return;
    if (inputTimer) { clearTimeout(inputTimer); inputTimer = 0; }
    var cur = captureState();
    if (currentState && !statesEqual(cur, currentState)) {
      redoStack.push(cur);
      restoreState(currentState);
      return;
    }
    if (!undoStack.length) return;
    redoStack.push(cur);
    var prev = undoStack.pop();
    restoreState(prev);
    currentState = clone(prev);
    updateToolbarState();
    updateDirty();
  }

  function redo() {
    if (!editOn) return;
    if (inputTimer) { clearTimeout(inputTimer); inputTimer = 0; }
    if (!redoStack.length) return;
    var cur = captureState();
    if (currentState && !statesEqual(cur, currentState)) {
      // typing happened after undo — ignore old redo stack? keep current baseline
      currentState = cur;
      redoStack = [];
      updateToolbarState();
      return;
    }
    var next = redoStack.pop();
    undoStack.push(currentState);
    restoreState(next);
    currentState = clone(next);
    updateToolbarState();
    updateDirty();
  }

  /* ------------------------------------------------------------------ */
  /* save / reset / versions                                             */
  /* ------------------------------------------------------------------ */
  function persistSave(snapshot) {
    var at = Date.now();
    var newSaved = { containers: clone(snapshot.containers), savedAt: at };
    var entry = { at: at, containers: clone(snapshot.containers) };
    var candidates = [entry].concat(versions).slice(0, 10);
    while (candidates.length >= 1) {
      var vOk = writeJSON(VERSIONS_KEY, candidates);
      var sOk = writeJSON(STATE_KEY, newSaved);
      if (sOk) {
        saved = newSaved;
        versions = candidates;
        if (!vOk) {
          // state saved, but version history didn't fit: keep versions in memory
        }
        return true;
      }
      if (candidates.length <= 1) break;
      candidates = candidates.slice(0, Math.max(1, Math.floor(candidates.length / 2)));
    }
    try { localStorage.removeItem(VERSIONS_KEY); } catch (e) {}
    if (writeJSON(STATE_KEY, newSaved)) {
      saved = newSaved;
      versions = [entry];
      return true;
    }
    return false;
  }

  function saveCurrent() {
    var cur = captureState();
    if (persistSave(cur)) {
      currentState = clone(cur);
      undoStack = [];
      redoStack = [];
      updateToolbarState();
      updateDirty();
      showToast("Сохранено. Версия добавлена в историю.");
    } else {
      showToast("Не удалось сохранить: в браузере не хватает места или хранилище недоступно");
    }
  }

  function confirmSave() {
    openDialog({
      title: "Сохранить изменения?",
      text: "Текущая сохранённая версия этой страницы будет перезаписана. Предыдущая версия останется в «Истории версий» — её можно будет восстановить.",
      confirmLabel: "Сохранить",
      cancelLabel: "Отмена",
      onConfirm: saveCurrent
    });
  }

  function resetToInitial() {
    if (inputTimer) { clearTimeout(inputTimer); inputTimer = 0; }
    var before = captureState();
    undoStack.push(before);
    if (undoStack.length > 60) undoStack.shift();
    redoStack = [];
    currentState = before;
    workingState = Object.create(null);
    withPaused(function () {
      records.forEach(function (rec) {
        if (!rec.el.isConnected || !rec.hydrated) return;
        var orig = originalState[rec.key];
        if (orig) {
          replaceBlocks(rec.el, rec.kind, orig);
          workingState[rec.key] = clone(orig);
        }
        if (editOn) setupEditing(rec);
        else cleanupEditing(rec);
      });
    });
    saved = { containers: {}, savedAt: 0 };
    try { localStorage.removeItem(STATE_KEY); } catch (e) {}
    currentState = captureState();
    updateToolbarState();
    updateDirty();
    showToast("Страница возвращена к исходному виду");
  }

  function confirmReset() {
    openDialog({
      title: "Вернуть всё как было изначально?",
      text: "Блоки, текст и стили на этой странице вернутся к исходному состоянию. Несохранённые изменения можно будет вернуть кнопкой отмены, а сохранённые версии останутся в истории.",
      confirmLabel: "Откатить",
      cancelLabel: "Отмена",
      danger: true,
      onConfirm: resetToInitial
    });
  }

  function restoreVersion(version) {
    if (!version || !version.containers) return;
    if (inputTimer) { clearTimeout(inputTimer); inputTimer = 0; }
    var before = captureState();
    undoStack.push(before);
    if (undoStack.length > 60) undoStack.shift();
    redoStack = [];
    currentState = before;
    restoreState({ containers: version.containers });
    currentState = captureState();
    updateToolbarState();
    updateDirty();
    showToast("Версия восстановлена. Нажмите «Сохранить», чтобы закрепить её.");
  }

  function formatDate(ts) {
    try {
      return new Date(ts).toLocaleString("ru-RU", {
        day: "2-digit", month: "2-digit", year: "numeric",
        hour: "2-digit", minute: "2-digit", second: "2-digit"
      });
    } catch (e) { return new Date(ts).toLocaleString(); }
  }

  function openVersionsDialog() {
    closeDialog();
    var list = document.createElement("div");
    list.className = "ed-dialog__list";

    var initRow = document.createElement("div");
    initRow.className = "ed-dialog__version";
    initRow.innerHTML = '<div class="ed-dialog__version-info"><span class="ed-dialog__version-time">Исходная версия</span>' +
      '<span class="ed-dialog__version-meta">Состояние до всех правок</span></div>' +
      '<button type="button">Откатить</button>';
    initRow.querySelector("button").addEventListener("click", function (e) {
      e.stopPropagation();
      closeDialog();
      confirmReset();
    });
    list.appendChild(initRow);

    versions.forEach(function (v) {
      var row = document.createElement("div");
      row.className = "ed-dialog__version";
      var info = document.createElement("div");
      info.className = "ed-dialog__version-info";
      var t = document.createElement("span");
      t.className = "ed-dialog__version-time";
      t.textContent = formatDate(v.at || Date.now());
      var meta = document.createElement("span");
      meta.className = "ed-dialog__version-meta";
      meta.textContent = "Сохранённая версия";
      info.appendChild(t); info.appendChild(meta);
      var b = document.createElement("button");
      b.type = "button"; b.textContent = "Восстановить";
      b.addEventListener("click", function (e) {
        e.stopPropagation();
        closeDialog();
        restoreVersion(v);
      });
      row.appendChild(info); row.appendChild(b);
      list.appendChild(row);
    });

    var body = document.createElement("div");
    if (versions.length === 0) {
      var empty = document.createElement("p");
      empty.textContent = "Пока нет сохранённых версий. Каждое нажатие «Сохранить» добавляет новую версию сюда.";
      body.appendChild(empty);
    }
    body.appendChild(list);

    openDialog({
      title: "История версий",
      bodyNode: body,
      cancelLabel: "Закрыть",
      cancelOnly: true
    });
  }

  /* ------------------------------------------------------------------ */
  /* add-block menu / dialogs / toolbar                                  */
  /* ------------------------------------------------------------------ */
  function openAddMenu() {
    closeAddMenu();
    addMenuEl = document.createElement("div");
    addMenuEl.className = "ed-add-menu";
    addMenuEl.innerHTML =
      '<button type="button" data-ed-add="text"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 7h14M5 12h14M5 17h9"/></svg>Текст</button>' +
      '<button type="button" data-ed-add="heading"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6 5v14M18 5v14M6 12h12"/></svg>Заголовок</button>' +
      '<button type="button" data-ed-add="image"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m21 16-5-5-9 9"/></svg>Картинка</button>';
    document.body.appendChild(addMenuEl);
    addMenuEl.addEventListener("mousedown", function (e) { e.stopPropagation(); });
    addMenuEl.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      var btn = e.target.closest ? e.target.closest("[data-ed-add]") : null;
      if (!btn) return;
      var type = btn.getAttribute("data-ed-add");
      if (type === "image") {
        imageAddTarget = pendingAdd;
        pendingAdd = null;
        closeAddMenu();
        if (!imageAddTarget || !imageAddTarget.rec) return;
        try { fileInput.value = ""; } catch (err) {}
        fileInput.click();
        return;
      }
      closeAddMenu();
      addNewBlock(type, null);
    });
    document.addEventListener("mousedown", onOutsideAddMenu, true);
  }

  function onOutsideAddMenu(e) {
    if (addMenuEl && !addMenuEl.contains(e.target)) closeAddMenu();
  }

  function closeAddMenu() {
    if (addMenuEl) {
      addMenuEl.remove();
      addMenuEl = null;
    }
    document.removeEventListener("mousedown", onOutsideAddMenu, true);
  }

  function closeDialog() {
    if (dialogEl) { dialogEl.remove(); dialogEl = null; }
  }

  function openDialog(opts) {
    closeDialog();
    var backdrop = document.createElement("div");
    backdrop.className = "ed-dialog-backdrop";
    backdrop.addEventListener("mousedown", function (e) { e.stopPropagation(); });
    backdrop.addEventListener("click", function (e) {
      e.stopPropagation();
      if (e.target === backdrop) closeDialog();
    });
    var box = document.createElement("div");
    box.className = "ed-dialog";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    var h = document.createElement("h3");
    h.textContent = opts.title || "";
    box.appendChild(h);
    if (opts.text) {
      var p = document.createElement("p");
      p.textContent = opts.text;
      box.appendChild(p);
    }
    if (opts.bodyNode) box.appendChild(opts.bodyNode);
    var actions = document.createElement("div");
    actions.className = "ed-dialog__actions";
    if (opts.cancelLabel !== null && opts.cancelLabel !== undefined) {
      var cancel = document.createElement("button");
      cancel.type = "button";
      cancel.className = "ed-dialog__btn";
      cancel.textContent = opts.cancelLabel || "Отмена";
      cancel.addEventListener("click", function (e) { e.stopPropagation(); closeDialog(); if (opts.onCancel) opts.onCancel(); });
      actions.appendChild(cancel);
    }
    if (opts.confirmLabel) {
      var ok = document.createElement("button");
      ok.type = "button";
      ok.className = "ed-dialog__btn " + (opts.danger ? "ed-dialog__btn--danger" : "ed-dialog__btn--primary");
      ok.textContent = opts.confirmLabel;
      ok.addEventListener("click", function (e) { e.stopPropagation(); closeDialog(); if (opts.onConfirm) opts.onConfirm(); });
      actions.appendChild(ok);
    }
    box.appendChild(actions);
    backdrop.appendChild(box);
    document.body.appendChild(backdrop);
    dialogEl = backdrop;
  }

  function showToast(msg) {
    var el = document.querySelector(".ed-toast");
    if (!el) {
      el = document.createElement("div");
      el.className = "ed-toast";
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove("is-visible"); }, 2400);
  }

  function makeOptions(list) {
    var s = '<option value="">—</option>';
    list.forEach(function (item) {
      s += '<option value="' + item[0] + '">' + item[1] + '</option>';
    });
    return s;
  }

  function buildToolbar() {
    if (toolbarEl) return;
    toolbarEl = document.createElement("div");
    toolbarEl.className = "ed-toolbar";
    toolbarEl.setAttribute("role", "toolbar");
    toolbarEl.setAttribute("aria-label", "Редактор блоков");
    toolbarEl.innerHTML =
      '<div class="ed-toolbar__row">' +
        '<span class="ed-toolbar__label">Редактор</span>' +
        '<button type="button" class="ed-btn" data-ed-action="undo" title="Отменить (⌘Z)" aria-label="Отменить">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3"/></svg>' +
        '</button>' +
        '<button type="button" class="ed-btn" data-ed-action="redo" title="Повторить (⇧⌘Z)" aria-label="Повторить">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3"/></svg>' +
        '</button>' +
        '<button type="button" class="ed-btn" data-ed-action="reset" title="Вернуть всё как было изначально" aria-label="Откатить к исходному виду">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>' +
        '</button>' +
        '<button type="button" class="ed-btn" data-ed-action="versions" title="История сохранённых версий" aria-label="История версий">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/></svg>' +
        '</button>' +
        '<span class="ed-sep"></span>' +
        '<button type="button" class="ed-btn ed-btn--accent" data-ed-action="add" title="Добавить блок">+ Блок</button>' +
        '<button type="button" class="ed-btn ed-btn--save" data-ed-action="save" title="Сохранить изменения">Сохранить<span class="ed-save-dot"></span></button>' +
        '<button type="button" class="ed-btn" data-ed-action="exit" title="Выйти из редактирования">Готово</button>' +
      '</div>' +
      '<div class="ed-format">' +
        '<label>Размер <select id="edSize" aria-label="Размер текста">' + makeOptions([
          ["14", "14 — мелкий"], ["17", "17 — основной"], ["24", "24 — подзаголовок"],
          ["30", "30 — крупный"], ["38", "38 — заголовок"], ["58", "58 — большой"]
        ]) + '</select></label>' +
        '<label>Толщина <select id="edWeight" aria-label="Толщина текста">' + makeOptions([
          ["300", "300 — лёгкий"], ["400", "400 — обычный"], ["500", "500 — средний"]
        ]) + '</select></label>' +
        '<label>Цвет <select id="edColor" aria-label="Цвет текста">' + makeOptions([
          ["fg", "Основной"], ["fg-muted", "Приглушённый"], ["fg-soft", "Бледный"]
        ]) + '</select></label>' +
        '<span class="ed-format__hint">Выделите текст или нажмите на абзац</span>' +
      '</div>';
    document.body.appendChild(toolbarEl);
    sizeSel = toolbarEl.querySelector("#edSize");
    weightSel = toolbarEl.querySelector("#edWeight");
    colorSel = toolbarEl.querySelector("#edColor");
    fileInput = document.createElement("input");
    fileInput.type = "file";
    fileInput.accept = "image/*";
    fileInput.style.cssText = "position:fixed;left:-9999px;top:-9999px;width:1px;height:1px;opacity:0;pointer-events:none";
    document.body.appendChild(fileInput);

    toolbarEl.addEventListener("mousedown", function (e) { e.stopPropagation(); });
    toolbarEl.addEventListener("click", function (e) {
      var btn = e.target.closest ? e.target.closest("[data-ed-action]") : null;
      if (!btn || btn.disabled) return;
      e.preventDefault();
      e.stopPropagation();
      var action = btn.getAttribute("data-ed-action");
      if (action === "undo") undo();
      else if (action === "redo") redo();
      else if (action === "reset") confirmReset();
      else if (action === "versions") openVersionsDialog();
      else if (action === "save") confirmSave();
      else if (action === "exit") setEditMode(false);
      else if (action === "add") {
        var rec = recFromNode(activeContainerEl) || recFromNode(document.activeElement) || firstVisibleRecord();
        if (!rec) { showToast("Откройте блок, чтобы добавить элемент"); return; }
        activeContainerEl = rec.el;
        pendingAdd = { rec: rec, after: recFromNode(document.activeElement) ? activeBlockFor(rec) : null };
        // prefer a block containing the active element
        var ae = document.activeElement;
        if (ae && ae.closest) {
          var b = ae.closest(".ed-block");
          if (b && rec.el.contains(b)) pendingAdd.after = b;
        }
        openAddMenu();
      }
    });
    sizeSel.addEventListener("change", function () { applyFormat("size", this.value); });
    weightSel.addEventListener("change", function () { applyFormat("weight", this.value); });
    colorSel.addEventListener("change", function () { applyFormat("color", this.value); });
    fileInput.addEventListener("change", function () {
      var file = fileInput.files && fileInput.files[0];
      var target = imageAddTarget;
      imageAddTarget = null;
      if (!file || !target) return;
      compressImage(file).then(function (dataUrl) {
        pendingAdd = target;
        addNewBlock("image", dataUrl);
      }).catch(function () { showToast("Не удалось прочитать картинку"); });
    });
  }

  function activeBlockFor(rec) {
    var ae = document.activeElement;
    if (ae && ae.closest) {
      var b = ae.closest(".ed-block");
      if (b && rec.el.contains(b)) return b;
    }
    var blocks = getBlocks(rec.el, rec.kind);
    return blocks.length ? blocks[blocks.length - 1] : null;
  }

  function firstVisibleRecord() {
    var visible = records.filter(function (r) {
      if (!r.el.isConnected || !r.hydrated) return false;
      var rect = r.el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 && getComputedStyle(r.el).visibility !== "hidden";
    });
    return visible[0] || records.filter(function (r) { return r.el.isConnected && r.hydrated; })[0] || null;
  }

  /* ------------------------------------------------------------------ */
  /* pencils / edit mode                                                 */
  /* ------------------------------------------------------------------ */
  function pencilSvg() {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L18.5 9.5a2.12 2.12 0 0 0-3-3L5 17v3Z"/><path d="m13.5 6.5 3 3"/></svg>';
  }

  function hintContainerForBar(bar) {
    if (!bar) return null;
    if (bar.classList.contains("panel__bar")) {
      var panel = bar.closest(".panel");
      if (!panel) return null;
      return panel.classList.contains("is-detail")
        ? panel.querySelector(".panel__scroll--detail .panel-content")
        : panel.querySelector(".panel__scroll--list .panel-content");
    }
    if (bar.closest(".smodal")) return bar.closest(".smodal").querySelector(".case");
    if (bar.closest(".bio-panel")) return bar.closest(".bio-panel").querySelector(".biocv");
    return null;
  }

  function bindPencil(btn, hintFn) {
    btn.addEventListener("mousedown", function (e) { e.stopPropagation(); });
    btn.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      var hint = hintFn ? hintFn() : null;
      if (hint) activeContainerEl = hint;
      setEditMode(!editOn);
    });
  }

  function injectPencils() {
    document.querySelectorAll(".panel__bar").forEach(function (bar) {
      if (bar.querySelector(":scope > .ed-pencil-btn")) return;
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ed-pencil-btn";
      btn.setAttribute("aria-label", "Редактировать блоки");
      btn.innerHTML = pencilSvg();
      bindPencil(btn, function () { return hintContainerForBar(bar); });
      bar.appendChild(btn);
    });
    document.querySelectorAll(".modal__bar--top").forEach(function (bar) {
      if (bar.querySelector(":scope > .ed-pencil-btn")) return;
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ed-pencil-btn";
      btn.setAttribute("aria-label", "Редактировать блоки");
      btn.innerHTML = pencilSvg();
      bindPencil(btn, function () { return hintContainerForBar(bar); });
      bar.appendChild(btn);
    });
    if (!document.querySelector(".vis-dock") && !document.querySelector(".ed-fixed-pencil")) {
      var fixed = document.createElement("button");
      fixed.type = "button";
      fixed.className = "ed-pencil-btn ed-fixed-pencil";
      fixed.setAttribute("aria-label", "Редактировать блоки");
      fixed.innerHTML = pencilSvg();
      bindPencil(fixed, function () {
        if (document.querySelector(".vis-dock")) return null;
        if (pageName === "about") {
          var boxes = document.querySelector(".ab-boxes");
          if (boxes) return boxes;
        }
        return document.querySelector("main.wrap") || document.querySelector("main.about");
      });
      document.body.appendChild(fixed);
    }
    syncPencils();
  }

  function syncPencils() {
    document.querySelectorAll(".ed-pencil-btn").forEach(function (btn) {
      btn.classList.toggle("is-active", editOn);
      btn.setAttribute("aria-pressed", editOn ? "true" : "false");
      btn.title = editOn ? "Выйти из редактирования" : "Редактировать блоки";
    });
  }

  function setEditMode(on) {
    var next = !!on;
    if (next === editOn) {
      editOn = next;
      root.classList.toggle("ed-edit-on", editOn);
      syncPencils();
      return;
    }
    editOn = next;
    root.classList.toggle("ed-edit-on", editOn);
    if (editOn) {
      buildToolbar();
      scanContainers();
      withPaused(function () {
        records.forEach(function (rec) {
          if (rec.el.isConnected && rec.hydrated) setupEditing(rec);
        });
      });
      if (activeContainerEl) {
        var r = recFromNode(activeContainerEl);
        if (!r) activeContainerEl = null;
        else activeContainerEl = r.el;
      }
      if (!activeContainerEl) {
        var fv = firstVisibleRecord();
        if (fv) activeContainerEl = fv.el;
      }
      if (!currentState) currentState = captureState();
      updateToolbarState();
      updateDirty();
    } else {
      if (inputTimer) {
        clearTimeout(inputTimer);
        inputTimer = 0;
        pushHistorySnapshot();
      }
      withPaused(function () {
        records.forEach(function (rec) {
          if (rec.el.isConnected) cleanupEditing(rec);
        });
      });
      closeDialog();
      closeAddMenu();
      updateToolbarState();
      updateDirty();
    }
    syncPencils();
  }

  function clearDropMarks(container) {
    if (container) {
      container.querySelectorAll(".ed-drop-before, .ed-drop-after").forEach(function (b) {
        b.classList.remove("ed-drop-before", "ed-drop-after");
      });
    }
  }

  function findScrollParent(el) {
    var node = el && el.parentElement;
    while (node && node !== document.body && node !== document.documentElement) {
      var cs = getComputedStyle(node);
      var oy = cs.overflowY;
      if ((oy === "auto" || oy === "scroll" || oy === "overlay") && node.scrollHeight > node.clientHeight + 1) return node;
      node = node.parentElement;
    }
    var se = document.scrollingElement || document.documentElement;
    if (se && se.scrollHeight > se.clientHeight + 1) return se;
    return null;
  }

  function updateDropTargetAt(target, clientY) {
    if (!editOn || !draggingBlock || !draggingRec) return;
    var container = draggingRec.el;
    if (!target || (!container.contains(target) && target !== container)) {
      clearDropMarks(container);
      dropTarget = null;
      return;
    }
    clearDropMarks(container);
    var over = target.closest ? target.closest(".ed-block") : null;
    if (over && !container.contains(over)) over = null;
    if (over === draggingBlock) { dropTarget = null; return; }
    var targetBlock = over;
    var after = false;
    if (targetBlock) {
      var rr = targetBlock.getBoundingClientRect();
      after = clientY > rr.top + rr.height / 2;
    } else {
      var blocks = getBlocks(container, draggingRec.kind).filter(function (b) { return b !== draggingBlock; });
      if (!blocks.length) { dropTarget = null; return; }
      var best = null, bestDist = Infinity, bestAfter = false;
      for (var i = 0; i < blocks.length; i++) {
        var b = blocks[i];
        var r = b.getBoundingClientRect();
        var d = clientY < r.top ? r.top - clientY : (clientY > r.bottom ? clientY - r.bottom : 0);
        if (d < bestDist) {
          bestDist = d;
          best = b;
          bestAfter = clientY > r.top + r.height / 2;
        }
      }
      targetBlock = best;
      after = bestAfter;
    }
    if (!targetBlock) { dropTarget = null; return; }
    dropTarget = { block: targetBlock, after: after };
    targetBlock.classList.add(after ? "ed-drop-after" : "ed-drop-before");
  }

  function stopAutoScroll() {
    if (autoScrollRaf) cancelAnimationFrame(autoScrollRaf);
    autoScrollRaf = 0;
    dragScroller = null;
  }

  function autoScrollStep() {
    autoScrollRaf = 0;
    if (!draggingRec || !draggingRec.el.isConnected) { stopAutoScroll(); return; }
    if (!dragScroller || !dragScroller.isConnected) dragScroller = findScrollParent(draggingRec.el);
    if (!dragScroller) {
      autoScrollRaf = requestAnimationFrame(autoScrollStep);
      return;
    }
    var scroller = dragScroller;
    var isDoc = scroller === document.scrollingElement || scroller === document.documentElement || scroller === document.body;
    var top, bottom, height;
    if (isDoc) {
      top = 0; bottom = window.innerHeight; height = window.innerHeight;
    } else {
      var sr = scroller.getBoundingClientRect();
      top = sr.top; bottom = sr.bottom; height = sr.height;
    }
    var edge = Math.min(92, Math.max(48, height * 0.22));
    var speed = 0;
    if (dragClientY < top + edge) {
      var ratioUp = Math.min(1, Math.max(0, (top + edge - dragClientY) / edge));
      speed = -Math.ceil(ratioUp * 18);
    } else if (dragClientY > bottom - edge) {
      var ratioDown = Math.min(1, Math.max(0, (dragClientY - (bottom - edge)) / edge));
      speed = Math.ceil(ratioDown * 18);
    }
    if (speed !== 0) {
      var before = isDoc ? window.pageYOffset : scroller.scrollTop;
      if (isDoc) window.scrollBy(0, speed);
      else scroller.scrollTop += speed;
      var after = isDoc ? window.pageYOffset : scroller.scrollTop;
      if (after !== before) {
        var el = document.elementFromPoint(dragClientX, dragClientY);
        if (el) updateDropTargetAt(el, dragClientY);
      }
    }
    autoScrollRaf = requestAnimationFrame(autoScrollStep);
  }

  function startAutoScroll() {
    stopAutoScroll();
    if (!("requestAnimationFrame" in window) || !draggingRec) return;
    dragScroller = findScrollParent(draggingRec.el);
    autoScrollRaf = requestAnimationFrame(autoScrollStep);
  }

  function cleanupDrag() {
    stopAutoScroll();
    if (draggingRec) clearDropMarks(draggingRec.el);
    if (draggingBlock) draggingBlock.classList.remove("ed-dragging");
    document.querySelectorAll(".ed-drop-before, .ed-drop-after").forEach(function (b) {
      b.classList.remove("ed-drop-before", "ed-drop-after");
    });
    draggingBlock = null;
    draggingRec = null;
    dropTarget = null;
    dragBlocked = false;
  }

  function bindGlobalEvents() {
    document.addEventListener("pointerdown", function (e) {
      if (!editOn) return;
      var t = e.target;
      if (!t || !t.closest) return;
      if (t.closest('[data-ed-ctl="drag"]')) { dragBlocked = false; return; }
      if (t.closest(".ed-text, input, select, textarea, .ed-block-controls")) { dragBlocked = true; return; }
      dragBlocked = false;
    }, true);
    document.addEventListener("dragstart", function (e) {
      if (!editOn) return;
      var t = e.target;
      var block = t && t.closest ? t.closest(".ed-block") : null;
      if (!block) return;
      if (dragBlocked || (t.closest && t.closest(".ed-text, input, select, textarea") && !t.closest('[data-ed-ctl="drag"]'))) {
        e.preventDefault();
        dragBlocked = false;
        return;
      }
      var rec = recFromNode(block);
      if (!rec) return;
      draggingBlock = block;
      draggingRec = rec;
      dropTarget = null;
      dragClientX = typeof e.clientX === "number" ? e.clientX : 0;
      dragClientY = typeof e.clientY === "number" ? e.clientY : 0;
      try {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", rec.key);
      } catch (err) {}
      block.classList.add("ed-dragging");
      startAutoScroll();
    });
    document.addEventListener("dragover", function (e) {
      if (!editOn || !draggingBlock || !draggingRec) return;
      dragClientX = e.clientX;
      dragClientY = e.clientY;
      var container = draggingRec.el;
      var scrollParent = dragScroller || findScrollParent(container);
      var related = container.contains(e.target) || e.target === container ||
        (scrollParent && scrollParent.contains && scrollParent.contains(e.target));
      if (!related) return;
      e.preventDefault();
      try { if (e.dataTransfer) e.dataTransfer.dropEffect = "move"; } catch (err) {}
      updateDropTargetAt(e.target, e.clientY);
    });
    document.addEventListener("drop", function (e) {
      if (!editOn || !draggingBlock || !draggingRec || !dropTarget) return;
      e.preventDefault();
      var rec = draggingRec;
      var block = draggingBlock;
      var tgt = dropTarget;
      clearDropMarks(rec.el);
      if (tgt.block && tgt.block !== block && rec.el.contains(tgt.block)) {
        withPaused(function () {
          if (tgt.after) rec.el.insertBefore(block, tgt.block.nextSibling);
          else rec.el.insertBefore(block, tgt.block);
          syncControls(rec);
        });
        activeBlockEl = block;
        activeContainerEl = rec.el;
        workingState[rec.key] = captureBlocks(rec);
        recordHistoryNow();
        updateDirty();
      }
      cleanupDrag();
    });
    document.addEventListener("dragend", function () {
      if (draggingRec) cleanupDrag();
    });
    document.addEventListener("selectionchange", function () {
      if (!editOn) return;
      var sel = window.getSelection();
      if (!sel || !sel.rangeCount) return;
      var r = sel.getRangeAt(0);
      var ed = closestEditable(r.commonAncestorContainer);
      if (ed) {
        savedRange = r.cloneRange();
        lastEditable = ed;
      }
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" || e.key === "Esc") {
        if (dialogEl) { e.preventDefault(); closeDialog(); return; }
        if (addMenuEl) { e.preventDefault(); closeAddMenu(); return; }
      }
      if (!editOn) return;
      var mod = e.metaKey || e.ctrlKey;
      if (mod && !e.altKey && e.key && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo(); else undo();
      } else if (mod && !e.altKey && e.key && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
      }
    });
    document.addEventListener("click", function (e) {
      if (!editOn) return;
      if (isUiNode(e.target)) return;
      // block non-editable links inside editable blocks while editing
      var block = e.target.closest ? e.target.closest(".ed-block") : null;
      if (block) {
        var a = e.target.closest ? e.target.closest("a") : null;
        if (a) e.preventDefault();
        activeBlockEl = block;
        var r = recFromNode(block);
        if (r) activeContainerEl = r.el;
      }
    });
  }

  window.__siteEditorHook = function (panel, view, folderId, caseId, caseIndex) {
    if (!panel) return;
    var sel = view === "detail" ? ".panel__scroll--detail .panel-content" : ".panel__scroll--list .panel-content";
    var el = panel.querySelector(sel);
    if (!el) return;
    var key = view === "detail"
      ? "visual:" + folderId + ":detail:" + (caseId == null ? "0" : caseId)
      : "visual:" + folderId + ":list";
    el.setAttribute("data-ed-key", key);
    var rec = recMap.get(el);
    if (!rec) rec = registerContainer(el, key, true);
    else {
      rec.kind = "visual";
      rec.key = key;
      rec.hydrated = false;
      hydrateRecord(rec, true);
    }
    if (rec) {
      if (view === "detail") {
        rec.caseId = caseId;
        rec.caseIndex = caseIndex;
      } else {
        syncListTitlesFromDetails(panel, folderId);
      }
    }
    if (rec && currentState) currentState.containers[key] = captureBlocks(rec);
  };

  function init() {
    loadStorage();
    buildToolbar();
    bindGlobalEvents();
    scanContainers();
    injectPencils();
    startObserver();
    currentState = captureState();
    updateToolbarState();
    updateDirty();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
