/* The house's own menu on a right click (2 Dec, Will: "what can be done with right click on desktop? We want super users
   to be able to do what is necessary with the computer"). One menu for every desk room: a room calls
   WMMenu.open(x, y, items, opener) with items { t: text, k: key hint, href, blank, run: fn, post: { url, body }, sure:
   question, off: true } or { sep: true }. Arrow keys, Home/End, Enter, Escape; a letter jumps to the item that starts with
   it. It opens too from the keyboard (the Menu key, Shift+F10) wherever a room listens for 'contextmenu'. Nothing in it
   is new power: every item is something the room already offers by a button, a key or a form. */
(function () {
  if (window.WMMenu) return;
  var el = null, opener = null, items = [], born = 0;
  function close(back) { if (!el) return; el.remove(); el = null; document.removeEventListener('pointerdown', away, true); document.removeEventListener('keydown', key, true); window.removeEventListener('blur', close); window.removeEventListener('resize', close); window.removeEventListener('scroll', onScroll, true); if (back && opener && opener.focus) { try { opener.focus({ preventScroll: true }); } catch (e) { /* gone */ } } opener = null; }
  // A scroll that was already under way when the menu opened (the page settling, a trackpad still gliding) does not close it.
  function onScroll(e) { if (el && !el.contains(e.target) && Date.now() - born > 250) close(); }
  function away(e) { if (el && !el.contains(e.target)) close(); }
  function rows() { return el ? [].slice.call(el.querySelectorAll('[role="menuitem"]:not([aria-disabled="true"])')) : []; }
  function go(d) { var r = rows(); if (!r.length) return; var i = r.indexOf(document.activeElement); r[(i + d + r.length) % r.length].focus(); }
  function key(e) {
    if (!el) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return close(true); }
    if (e.key === 'ArrowDown') { e.preventDefault(); e.stopPropagation(); return go(1); }
    if (e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); return go(-1); }
    if (e.key === 'Home') { e.preventDefault(); e.stopPropagation(); var r = rows(); if (r[0]) r[0].focus(); return; }
    if (e.key === 'End') { e.preventDefault(); e.stopPropagation(); var q = rows(); if (q.length) q[q.length - 1].focus(); return; }
    if (e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); return go(e.shiftKey ? -1 : 1); }
    if (e.key === 'Enter' || e.key === ' ') { e.stopPropagation(); return; } // the focused item takes it
    e.stopPropagation(); // the room's own keys rest while the menu is open
    if (e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) { var c = e.key.toLowerCase(), all = rows(), from = all.indexOf(document.activeElement); for (var n = 1; n <= all.length; n++) { var it = all[(from + n) % all.length]; if ((it.textContent || '').trim().toLowerCase().charAt(0) === c) { it.focus(); break; } } }
  }
  function send(p) {
    var f = document.createElement('form'); f.method = 'post'; f.action = p.url; f.hidden = true;
    Object.keys(p.body || {}).forEach(function (k) { var i = document.createElement('input'); i.type = 'hidden'; i.name = k; i.value = p.body[k]; f.appendChild(i); });
    document.body.appendChild(f); f.submit();
  }
  function open(x, y, list, from) {
    close(); items = (list || []).filter(Boolean); if (!items.length) return false; opener = from || document.activeElement;
    born = Date.now(); el = document.createElement('div'); el.className = 'cmn'; el.setAttribute('role', 'menu'); el.setAttribute('aria-label', 'What can be done here');
    items.forEach(function (it, i) {
      if (it.sep) { if (el.lastChild && !el.lastChild.classList.contains('cmn-sep')) { var s = document.createElement('div'); s.className = 'cmn-sep'; s.setAttribute('role', 'separator'); el.appendChild(s); } return; }
      var b = document.createElement(it.href && !it.off ? 'a' : 'button'); b.className = 'cmn-i' + (it.grave ? ' cmn-grave' : ''); b.setAttribute('role', 'menuitem'); b.tabIndex = -1;
      if (b.tagName === 'A') { b.href = it.href; if (it.blank) { b.target = '_blank'; b.rel = 'noopener'; } } else b.type = 'button';
      if (it.off) b.setAttribute('aria-disabled', 'true');
      var t = document.createElement('span'); t.textContent = it.t; b.appendChild(t);
      if (it.k) { var k = document.createElement('kbd'); k.textContent = it.k; b.appendChild(k); }
      b.addEventListener('click', function (e) {
        if (it.off) { e.preventDefault(); return; }
        if (b.tagName === 'A') { close(); return; }
        if (it.sure && !window.confirm(it.sure)) { close(true); return; }
        close(!it.post); if (it.post) send(it.post); else if (it.copy) copy(it.copy); else if (it.run) it.run();
      });
      el.appendChild(b);
    });
    if (el.lastChild && el.lastChild.classList.contains('cmn-sep')) el.lastChild.remove();
    document.body.appendChild(el);
    var w = el.offsetWidth, h = el.offsetHeight, vw = document.documentElement.clientWidth, vh = window.innerHeight;
    el.style.left = Math.max(6, Math.min(x, vw - w - 6)) + 'px'; el.style.top = Math.max(6, Math.min(y, vh - h - 6)) + 'px';
    document.addEventListener('pointerdown', away, true); document.addEventListener('keydown', key, true); window.addEventListener('blur', close); window.addEventListener('resize', close); window.addEventListener('scroll', onScroll, true);
    var r = rows(); if (r[0]) r[0].focus({ preventScroll: true });
    return true;
  }
  // Where a right click (or the Menu key, which sends no pointer) should open: the pointer, or the element's corner.
  function at(e, node) { if (e.clientX || e.clientY) return [e.clientX, e.clientY]; var r = node.getBoundingClientRect(); return [r.left + Math.min(24, r.width / 2), r.top + Math.min(24, r.height / 2)]; }
  // A room that renders its rows on the server says what each can do in data-cm (JSON); this opens it.
  document.addEventListener('contextmenu', function (e) {
    var n = e.target.closest && e.target.closest('[data-cm]'); if (!n || e.shiftKey && e.clientX) return; if (e.clientX && window.matchMedia && matchMedia('(pointer: coarse)').matches) return; // a finger's long press keeps what it had // Shift + right click leaves the browser's own menu
    var list; try { list = JSON.parse(n.getAttribute('data-cm')); } catch (x) { return; }
    var p = at(e, n); if (open(p[0], p[1], list, n)) e.preventDefault();
  });
  function copy(text, done) { var ok = function () { if (done) done(); }; if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok, function () { window.prompt('Copy this', text); }); else window.prompt('Copy this', text); }
  window.WMMenu = { open: open, close: close, at: at, copy: copy, isOpen: function () { return !!el; } };
})();
