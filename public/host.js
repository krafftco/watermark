/* Watermark on a host site (#354). One line in a site's pages:
     <script src="{{HOUSE}}/host.js" defer></script>
   Every picture on the page that the house holds, and whose maker allows it, is shown from the house: its own copy
   laid over the site's picture, with the mark and the card. The site's own <img> stays where it is, for search
   engines, sharing cards, screen readers, and as what a reader sees if this never runs. Nothing is set per picture.
   To try it before readers see it, add data-preview to the script tag: it then runs only on addresses with ?wm=1.
   To check a page before it is published, open it with ?wm=check (a draft's preview address will do): a panel lists
   every picture, held or not, and why not. The check draws nothing a reader sees and runs whether or not data-preview is set.
   Under a story (#373): the closing line k.js used to write: who made it, a tip, the room, patronage, and the record of
   the written piece when the house holds one. It is written only when the house has something to say, and never
   beside k.js's own. */
(function () {
  var BASE = '{{HOUSE}}', S = document.currentScript;
  var CHECK = /[?&]wm=check(&|#|$)/.test(location.search);
  if (S && S.hasAttribute('data-preview') && !CHECK && !/[?&]wm=1(&|#|$)/.test(location.search)) return;
  if (window.__wmHost) return; window.__wmHost = 1;
  var MIN = 160; /* smaller than this is a thumbnail or a face, not a picture to stand before */
  var known = {}, asked = {}, over = new WeakMap(), ready = false, wait = [], t = 0;
  function pathOf(u) { var m = String(u || '').split('?')[0].replace(/\/size\/w\d+(\/format\/\w+)?\//, '/').replace(/_o(\.[a-z]+)$/i, '$1').match(/\/content\/images\/.+$/); return m ? m[0] : null; }
  function need(cb) { if (window.customElements && customElements.get('watermark-image')) return cb(); wait.push(cb); if (ready) return; ready = true; var s = document.createElement('script'); s.src = BASE + '/embed.js'; s.onload = function () { wait.splice(0).forEach(function (f) { f(); }); }; document.head.appendChild(s); }
  function fit(img, el) {
    if (!img.isConnected) { el.remove(); return; }
    var w = img.offsetWidth, h = img.offsetHeight; if (!w || !h) { el.style.display = 'none'; return; }
    var cs = getComputedStyle(img);
    el.style.cssText = 'position:absolute;display:block;margin:0;left:' + img.offsetLeft + 'px;top:' + img.offsetTop + 'px;width:' + w + 'px;height:' + h + 'px;border-radius:' + cs.borderRadius + ';overflow:hidden;--wm-fit:' + (cs.objectFit && cs.objectFit !== 'fill' ? cs.objectFit : 'cover') + ';--wm-pos:' + (cs.objectPosition || '50% 50%');
  }
  function place(img, w) {
    if (over.has(img) || !img.isConnected) return;
    var par = img.offsetParent && img.parentElement; if (!par) return;
    if (img.offsetWidth && img.offsetWidth < MIN) { over.set(img, null); return; }
    if (getComputedStyle(par).position === 'static') par.style.position = 'relative';
    var el = document.createElement('watermark-image'); el.setAttribute('work', w.slug); el.setAttribute('over', ''); el.wm = w; el.wmImg = img;
    over.set(img, el); fit(img, el); img.insertAdjacentElement('afterend', el);
    if (window.ResizeObserver) new ResizeObserver(function () { fit(img, el); }).observe(img);
    img.addEventListener('load', function () { fit(img, el); });
  }
  function scan() {
    var imgs = [].filter.call(document.querySelectorAll('img'), function (i) { return !over.has(i) && !(i.closest && i.closest('watermark-image')); });
    var todo = [];
    imgs.forEach(function (i) { var p = pathOf(i.currentSrc || i.src || i.getAttribute('data-src')); if (!p) return; if (known[p]) need(function () { place(i, known[p]); }); else if (known[p] === undefined && !asked[p]) { asked[p] = 1; todo.push(p); } });
    for (var n = 0; n < todo.length; n += 25) (function (part) {
      fetch(BASE + '/api/host/match?' + part.map(function (p) { return 'p=' + encodeURIComponent(p); }).join('&')).then(function (r) { return r.json(); }).then(function (j) {
        part.forEach(function (p) { known[p] = (j.works && j.works[p]) || null; }); later();
      }).catch(function () { part.forEach(function (p) { asked[p] = 0; }); });
    })(todo.slice(n, n + 25));
  }
  function later() { clearTimeout(t); t = setTimeout(scan, 120); }
  function closing() {
    if (window.__krafftK || document.querySelector('.wm-end, .wk-end')) return; /* k.js is still on this site: its line stands */
    var seg = location.pathname.replace(/^\/+|\/+$/g, '').split('/'), art = document.querySelector('article'); if (seg.length !== 1 || !seg[0] || !art) return;
    fetch(BASE + '/api/k?post=' + encodeURIComponent(seg[0])).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
      if (!d) return; var cr = d.credits, tip = cr && cr.tip ? cr.tip + '?back=' + encodeURIComponent(location.href.split('#')[0]) : null;
      if (!d.room && !tip && !d.wander && !d.piece) return;
      var txt = function (t) { return String(t == null ? '' : t).replace(/[<>&"]/g, ''); }, ok = function (u) { return /^https?:\/\//.test(String(u || '')) ? String(u).replace(/"/g, '%22') : '#'; };
      var ROLE = { Words: 'writer', Photographs: 'photographer', Narration: 'narrator', Film: 'filmmaker', Music: 'composer' };
      var who = !cr ? '' : cr.people.length === 1 ? cr.people[0].name : cr.people.length === 2 && cr.people.every(function (p) { return ROLE[p.label]; }) ? 'the ' + ROLE[cr.people[0].label] + ' and the ' + ROLE[cr.people[1].label] : 'the people who made it';
      var links = [];
      if (d.piece) links.push('<a href="' + ok(d.piece.record) + '">The record of this piece' + (d.piece.id ? ', ' + txt(d.piece.id) : '') + '</a>');
      if (d.wander) links.push('<a href="' + ok(d.wander) + '">Wander from here</a>');
      if (d.room) links.push('<a href="' + ok(d.room.url) + '">Walk the room: ' + txt(d.room.title) + '</a>');
      if (d.patron) links.push('<a href="' + ok(d.patron) + '">Become a patron</a>');
      var st = document.createElement('style');
      st.textContent = '.wm-end{margin:clamp(48px,7vw,88px) auto 0;padding:32px 0 0;border-top:1px solid rgba(0,0,0,.12);max-width:720px;text-align:left}.wm-end p{margin:0 0 12px;line-height:1.5}.wm-end a{color:inherit}'
        + '.wm-end-crs{display:flex;flex-wrap:wrap;gap:6px 22px}.wm-end-crs em{font:500 10px/1 "Archivo","Helvetica Neue",Helvetica,Arial,sans-serif;letter-spacing:.16em;text-transform:uppercase;font-style:normal;opacity:.6;margin-right:6px}'
        + '.wm-end-tip{display:inline-block;padding:12px 22px;border-radius:999px;background:#0e0e0e;color:#f7f6f3!important;text-decoration:none;font:500 11px/1 "Archivo","Helvetica Neue",Helvetica,Arial,sans-serif;letter-spacing:.18em;text-transform:uppercase}'
        + '.wm-end small{display:flex;flex-wrap:wrap;gap:8px 20px;font:500 11px/1.6 "Archivo","Helvetica Neue",Helvetica,Arial,sans-serif;letter-spacing:.16em;text-transform:uppercase;opacity:.75}.wm-end small a{display:inline-block;padding:6px 0}';
      document.head.appendChild(st);
      var end = document.createElement('aside'); end.className = 'wm-end'; end.setAttribute('aria-label', 'From Watermark');
      end.innerHTML = (cr && cr.people.length ? '<p class="wm-end-crs">' + cr.people.map(function (p) { return '<span><em>' + txt(p.label) + '</em> ' + txt(p.name) + '</span>'; }).join('') + '</p>' : '')
        + (tip ? '<p><a class="wm-end-tip" href="' + ok(tip) + '">Tip ' + txt(who) + '</a></p>' : '') + (links.length ? '<small>' + links.join('') + '</small>' : '');
      (art.querySelector('.gh-content, .post-content, .article-content, .k-content') || art).appendChild(end);
    }).catch(function () { /* the story reads without it */ });
  }
  /* The coverage check (?wm=check): every picture of a story's size on this page, asked of the house in one go. */
  function check() {
    var imgs = [].filter.call(document.querySelectorAll('img'), function (i) { return !(i.closest && i.closest('watermark-image')) && pathOf(i.currentSrc || i.src || i.getAttribute('data-src')) && !(i.offsetWidth && i.offsetWidth < MIN); });
    var paths = []; imgs.forEach(function (i) { var p = pathOf(i.currentSrc || i.src || i.getAttribute('data-src')); if (paths.indexOf(p) < 0) paths.push(p); });
    var box = document.createElement('div'); box.setAttribute('data-wm-check', ''); box.setAttribute('role', 'status');
    box.style.cssText = 'position:fixed;left:12px;right:12px;bottom:12px;z-index:2147483600;max-width:560px;max-height:60vh;overflow:auto;margin:0 auto;padding:16px 18px;border-radius:12px;background:#0e0e0e;color:#f7f6f3;font:14px/1.45 "Archivo","Helvetica Neue",Helvetica,Arial,sans-serif;box-shadow:0 18px 50px rgba(0,0,0,.35);text-align:left';
    var say = function (h) { box.innerHTML = h; }; say('Watermark: checking ' + paths.length + ' picture' + (paths.length === 1 ? '' : 's') + '…'); document.body.appendChild(box);
    if (!paths.length) { say('<b>Watermark: no pictures on this page.</b>'); return; }
    var txt = function (t) { return String(t == null ? '' : t).replace(/[<>&"]/g, ''); }, all = [], parts = [];
    for (var n = 0; n < paths.length; n += 40) parts.push(paths.slice(n, n + 40));
    Promise.all(parts.map(function (part) { return fetch(BASE + '/api/host/check?' + part.map(function (p) { return 'p=' + encodeURIComponent(p); }).join('&')).then(function (r) { return r.json(); }).then(function (j) { all = all.concat(j.pictures || []); }); })).then(function () {
      var not = all.filter(function (x) { return !x.held; }), held = all.length - not.length, by = {}; all.forEach(function (x) { by[x.path] = x; });
      imgs.forEach(function (i) { var x = by[pathOf(i.currentSrc || i.src || i.getAttribute('data-src'))]; if (x && !x.held) { i.style.outline = '3px solid #c8452b'; i.style.outlineOffset = '-3px'; } });
      window.__wmCheck = { n: all.length, held: held, pictures: all };
      say('<b style="font-weight:600">Watermark: ' + held + ' of ' + all.length + ' picture' + (all.length === 1 ? ' is' : 's are') + ' held' + (not.length ? '.' : '. Every one will carry the mark.') + '</b>'
        + (not.length ? '<ol style="margin:10px 0 0;padding:0 0 0 20px">' + not.map(function (x) { return '<li style="margin:0 0 8px"><code style="font-size:12px;word-break:break-all">' + txt(x.path.split('/').pop()) + '</code><br><span style="opacity:.8">' + txt(x.say) + '</span></li>'; }).join('') + '</ol><p style="margin:8px 0 0;opacity:.7">Outlined in red on the page.</p>' : ''));
    }).catch(function () { say('<b>Watermark could not be reached.</b> The page reads as it is; try the check again.'); });
  }
  function start() {
    scan(); closing(); if (CHECK) setTimeout(check, 400);
    if (window.MutationObserver) new MutationObserver(later).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'srcset'] });
    window.addEventListener('resize', function () { [].forEach.call(document.querySelectorAll('watermark-image[over]'), function (el) { if (el.wmImg) fit(el.wmImg, el); }); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
