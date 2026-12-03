/* A page is a header and a grid (#248; src/grid.js). On a phone a maker's, a museum's or an artist's page opens on
   squares three across; this loads the next page of them as the foot comes near (and on More, for a keyboard), keeps
   what the page held before behind About, and brings a visitor who comes back from Wander to the square they opened. */
(function () {
  var root = document.querySelector('[data-pgrid]'); if (!root || root.__pg) return; root.__pg = 1;
  var list = root.querySelector('[data-pgrid-list]'), foot = root.querySelector('[data-pgrid-foot]'), tabs = root.querySelector('[data-pgrid-tabs]');
  var btn = foot && foot.querySelector('[data-pgrid-more]'), say = foot && foot.querySelector('[data-pgrid-say]');
  var next = root.getAttribute('data-pgrid-next') || '', busy = false, pages = 1;
  function shown() { return root.offsetParent !== null || root.getClientRects().length > 0; } // a desk keeps its page: the header and the grid are a phone's
  function keep(at) { try { var s = {}, h = history.state; if (h && typeof h === 'object') for (var k in h) s[k] = h[k]; s.pgrid = { n: pages, at: at || (h && h.pgrid && h.pgrid.at) || '' }; history.replaceState(s, ''); } catch (e) {} }
  function view(v) {
    root.setAttribute('data-view', v);
    if (tabs) [].forEach.call(tabs.querySelectorAll('[data-pgrid-tab]'), function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-pgrid-tab') === v ? 'true' : 'false'); });
  }
  // The next page. `then` is called with whether anything came.
  function load(then, focus) {
    if (busy || !next) { if (then) then(false); return; }
    busy = true; if (say) say.textContent = ''; if (btn) btn.disabled = true;
    fetch(next, { headers: { accept: 'application/json' }, credentials: 'same-origin' }).then(function (r) { return r.json(); }).then(function (j) {
      busy = false; if (btn) btn.disabled = false;
      var n0 = list.children.length; if (j && j.html) list.insertAdjacentHTML('beforeend', j.html);
      next = (j && j.next) || ''; pages++; if (!next && foot) foot.hidden = true; keep();
      if (focus && list.children[n0]) list.children[n0].focus();
      if (then) then(list.children.length > n0);
      else if (near()) load(); // the foot is still close (a tall screen, a fast finger): the observer only speaks when that changes
    }).catch(function () { busy = false; if (btn) btn.disabled = false; if (say) say.textContent = 'That did not load. Try again in a moment.'; if (then) then(false); });
  }
  function near() { if (!foot || foot.hidden || !next) return false; var r = foot.getBoundingClientRect(); return r.height > 0 && r.top < innerHeight + 400; }
  root.classList.add('sqh-js'); if (tabs) tabs.hidden = false; if (foot && next) foot.hidden = false;
  // An address that names a part of the page (a link to #writings, a sort, the whole list) opens on the page itself.
  var named = null; try { named = location.hash.length > 1 ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null; } catch (e) { named = null; }
  view((named && !root.contains(named)) || /[?&](sort|all|year)=/.test(location.search) ? 'about' : 'works');
  if (named && !root.contains(named) && shown()) setTimeout(function () { named.scrollIntoView(); }, 0);
  addEventListener('hashchange', function () { var el = null; try { el = document.getElementById(decodeURIComponent(location.hash.slice(1))); } catch (e) {} if (el && !root.contains(el)) { view('about'); el.scrollIntoView(); } });
  root.addEventListener('click', function (e) {
    var t = e.target.closest('[data-pgrid-tab]'); if (t) { view(t.getAttribute('data-pgrid-tab')); return; }
    if (e.target.closest('[data-pgrid-more]')) { load(null, true); return; }
    var sq = e.target.closest('[data-pgrid-sq]'); if (sq) { keep(sq.getAttribute('data-pgrid-sq')); try { sessionStorage.setItem('wm_pgrid', location.pathname); } catch (x) {} }
  });
  // A link on the page to a part behind About (Read their words) opens About first.
  document.addEventListener('click', function (e) { var a = e.target.closest && e.target.closest('a[href^="#"]'); if (!a || root.getAttribute('data-view') === 'about') return; var el = document.getElementById(a.getAttribute('href').slice(1)); if (el && !root.contains(el)) view('about'); }, true);
  if (foot && 'IntersectionObserver' in window) new IntersectionObserver(function (es) { if (es.some(function (x) { return x.isIntersecting; })) load(); }, { rootMargin: '400px 0px' }).observe(foot);
  addEventListener('scroll', function () { if (!busy && near()) load(); }, { passive: true });
  // Back from Wander: the pages that were open are asked for again (forty at most), and the square is brought to the middle.
  var st = history.state && history.state.pgrid;
  if (st && st.at && shown()) {
    view('works'); var want = Math.min(Number(st.n) || 1, 40);
    (function step() {
      if (pages < want && next) { load(function (ok) { if (ok) step(); else land(); }); return; } land();
      function land() { var el = null; [].some.call(list.children, function (c) { if (c.getAttribute('data-pgrid-sq') === st.at) { el = c; return true; } return false; }); if (!el) return; el.scrollIntoView({ block: 'center' }); try { el.focus({ preventScroll: true }); } catch (e) {} }
    })();
  }
})();
