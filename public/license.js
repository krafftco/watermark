// The License sheet over a picture (11 Dec 2026; src/usesheet.js). Any element carrying data-use="<slug>" opens it: the
// uses of that work and their fees, fetched as a fragment and laid over the foot of the screen so the picture stays in
// view. Esc, the close button or a press outside puts it away and gives the focus back. Without this script the element
// is an ordinary link and goes where its href says.
(function () {
  'use strict';
  var box = null, last = null;
  function close() { if (!box) return; box.remove(); box = null; document.documentElement.classList.remove('lcs-on'); if (last && last.focus) { try { last.focus(); } catch (x) {} } last = null; }
  function open(slug, from) {
    close(); last = from || null;
    box = document.createElement('div'); box.className = 'lcs-w'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'License this work');
    box.innerHTML = '<div class="lcs-c" tabindex="-1"><button type="button" class="lcs-x" aria-label="Close" data-lcs-x>&times;</button><div data-lcs-b><p class="lcs-l" role="status">Opening&hellip;</p></div></div>';
    document.body.appendChild(box); document.documentElement.classList.add('lcs-on');
    var card = box.querySelector('.lcs-c'), body = box.querySelector('[data-lcs-b]'); card.focus();
    fetch('/use/' + encodeURIComponent(slug), { credentials: 'same-origin', headers: { accept: 'text/html' } }).then(function (r) { return r.text(); }).then(function (t) { if (!box) return; body.innerHTML = t; card.focus(); })
      .catch(function () { if (box && from && from.href) location.href = from.href; });
  }
  document.addEventListener('click', function (e) {
    var t = e.target; if (!t || !t.closest) return;
    if (box) { if (t.closest('[data-lcs-x]') || (t.closest('.lcs-w') && !t.closest('.lcs-c'))) { e.preventDefault(); close(); } return; }
    var a = t.closest('[data-use]'); if (!a) return;
    if (a.classList.contains('st-tog') && t.closest('b')) return; // Wander's own half of the pill stays put
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    e.preventDefault(); e.stopPropagation(); open(a.getAttribute('data-use'), a);
  }, true);
  document.addEventListener('keydown', function (e) {
    if (!box) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
    if (e.key === 'Tab') { var f = box.querySelectorAll('a[href],button'); if (!f.length) return; var a = f[0], z = f[f.length - 1]; if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } return; }
    e.stopPropagation(); // the keys belong to the sheet while it is open (Wander's arrows and letters wait)
  }, true);
  window.WMLicense = { open: open, close: close };
})();
