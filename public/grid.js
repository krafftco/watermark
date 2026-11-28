/* Discover's grid (#249): squares under the rows, a page at a time as one scrolls. The first page is in the page; the
   rest come from /look/grid (one page, one statement). A square opens the open Wander at that picture; Back returns to
   the grid at that square: what was loaded and where one stood are kept for this tab (sessionStorage `wm_sqg`) and put
   back when the page is returned to. Nothing here is needed to see the first page. */
(function () {
  'use strict';
  var root = document.querySelector('[data-sqg]'); if (!root) return;
  var grid = root.querySelector('[data-sqg-g]'), more = root.querySelector('[data-sqg-more]'); if (!grid || !more) return;
  var on = more.querySelector('[data-sqg-on]'), again = more.querySelector('[data-sqg-again]');
  var KEY = 'wm_sqg', MAX = 600000, v = root.getAttribute('data-v') || '', nx = root.getAttribute('data-next'), next = nx === '' || nx == null ? null : +nx;
  var busy = false, have = {}, empty = 0;
  function note() { have = {}; [].forEach.call(grid.children, function (c) { var s = c.getAttribute('data-s'); if (s) have[s] = 1; }); }
  function add(html) {
    var d = document.createElement('div'), n = 0; d.innerHTML = html;
    while (d.firstChild) { var c = d.firstChild; d.removeChild(c); var s = c.getAttribute && c.getAttribute('data-s'); if (!s || have[s]) continue; have[s] = 1; grid.appendChild(c); n++; }
    return n;
  }
  function paint(failed) { if (on) on.hidden = next != null; if (again) again.hidden = !(failed && next != null); }
  function load() {
    if (busy || next == null) return; busy = true; root.setAttribute('aria-busy', 'true'); paint(false);
    fetch('/look/grid?v=' + encodeURIComponent(v) + '&p=' + next, { credentials: 'same-origin', headers: { accept: 'application/json' } })
      .then(function (r) { if (!r.ok) throw new Error('grid ' + r.status); return r.json(); })
      .then(function (j) {
        busy = false; root.removeAttribute('aria-busy');
        var n = add(j.html || ''); v = j.v || v; next = j.next == null ? null : +j.next;
        empty = n ? 0 : empty + 1; if (empty >= 4) next = null; // four pages with nothing new: that is all of it for now
        paint(false); if (next != null) watch();
      })
      .catch(function () { busy = false; root.removeAttribute('aria-busy'); paint(true); });
  }
  // The foot of the grid coming within two screens asks for the next page; looked at afresh after each page, so a
  // tall screen fills. Above the screen counts too: a jump to the foot of the page (the End key, a fling) lands past it.
  var io = null;
  function watch() { if (!('IntersectionObserver' in window)) return; if (io) io.disconnect(); io = new IntersectionObserver(function (es) { if (es.some(function (e) { return e.isIntersecting; })) load(); }, { rootMargin: '4000px 0px 1200px 0px' }); io.observe(more); }
  if (again) again.addEventListener('click', load);

  // Where one stood: kept on the way out (a square pressed, or the page left any other way).
  var pressed = null;
  function keep() {
    try {
      var kids = [].slice.call(grid.children), html = grid.innerHTML, cut = false;
      if (html.length > MAX) { // a very long scroll: the squares nearest where one stood are kept, and the place is found by the square
        var i = pressed ? kids.indexOf(pressed) : kids.length - 1, from = Math.max(0, i - 600), to = Math.min(kids.length, i + 600);
        html = kids.slice(from, to).map(function (k) { return k.outerHTML; }).join(''); cut = true;
      }
      var el = pressed || null;
      if (!el) for (var k = 0; k < kids.length; k++) { var r = kids[k].getBoundingClientRect(); if (r.bottom > 0) { el = kids[k]; break; } } // the first square on screen
      var inGrid = el && el.getBoundingClientRect().top < innerHeight && grid.getBoundingClientRect().top < innerHeight;
      sessionStorage.setItem(KEY, JSON.stringify({ t: Date.now(), v: v, next: next, html: html, cut: cut, y: scrollY, s: inGrid ? el.getAttribute('data-s') : '', o: inGrid ? Math.round(el.getBoundingClientRect().top) : 0, f: !!pressed }));
    } catch (e) { try { sessionStorage.removeItem(KEY); } catch (x) {} }
  }
  grid.addEventListener('click', function (e) { var a = e.target.closest && e.target.closest('.sqg-t'); if (a) { pressed = a; keep(); } });
  addEventListener('pagehide', keep);
  addEventListener('pageshow', function (e) { if (e.persisted) pressed = null; });

  // Coming back (the browser's Back, the house's own, a swipe from the edge): the same squares, the same place.
  var nav = null; try { nav = performance.getEntriesByType('navigation')[0]; } catch (e) {}
  var st = null; try { st = JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch (e) { st = null; }
  if (st && nav && nav.type === 'back_forward' && st.html && Date.now() - st.t < 3600e3) {
    grid.innerHTML = st.html; v = st.v || v; next = st.next == null ? null : +st.next;
    try { history.scrollRestoration = 'manual'; } catch (e) {}
    var place = function () {
      var el = null; if (st.s) [].some.call(grid.children, function (c) { if (c.getAttribute('data-s') === st.s) { el = c; return true; } return false; });
      if (el) { scrollTo(0, Math.max(0, scrollY + el.getBoundingClientRect().top - (st.o || 0))); if (st.f && window.matchMedia && matchMedia('(pointer:fine)').matches) try { el.focus({ preventScroll: true }); } catch (e) {} } // a keyboard carries on from the square
      else if (!st.cut) scrollTo(0, st.y || 0);
    };
    place(); if (document.readyState !== 'complete') addEventListener('load', place, { once: true }); // once more when the page has settled
  } else { try { sessionStorage.removeItem(KEY); } catch (e) {} }
  note(); paint(false); if (next != null) watch();
})();
