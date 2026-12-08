/* Watermark on a host site (#354). One line in a site's pages:
     <script src="{{HOUSE}}/host.js" defer></script>
   Every picture on the page that the house holds, and whose maker allows it, is shown from the house: its own copy
   laid over the site's picture, with the mark and the card. The site's own <img> stays where it is, for search
   engines, sharing cards, screen readers, and as what a reader sees if this never runs. Nothing is set per picture.
   To try it before readers see it, add data-preview to the script tag: it then runs only on addresses with ?wm=1. */
(function () {
  var BASE = '{{HOUSE}}', S = document.currentScript;
  if (S && S.hasAttribute('data-preview') && !/[?&]wm=1(&|#|$)/.test(location.search)) return;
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
  function start() {
    scan();
    if (window.MutationObserver) new MutationObserver(later).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'srcset'] });
    window.addEventListener('resize', function () { [].forEach.call(document.querySelectorAll('watermark-image[over]'), function (el) { if (el.wmImg) fit(el.wmImg, el); }); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
