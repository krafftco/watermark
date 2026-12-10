// The Library (25 Oct): Lightroom's Library module for the maker's own work. The grid, the loupe, flags and stars
// on the keys, selection by click / shift / ⌘ / marquee (a press and a drag on a phone), one act for the whole
// selection through JSON, the tiles repainted, a toast with Undo. Nothing here talks to anything but the house.
(function () {
  var root = document.querySelector('[data-lib]'); if (!root) return;
  var D = window.__LIB || { works: [] }; var works = D.works; var bySlug = {}; works.forEach(function (w) { bySlug[w.slug] = w; });
  var grid = root.querySelector('[data-lib-grid]'), bar = root.querySelector('[data-lib-bar]'), nEl = root.querySelector('[data-lib-n]');
  var sel = new Set(); var anchor = null; var cur = null; var shown = works.slice();
  var F = { flag: 'all', stars: 0, pub: 'all', q: '', sort: 'made' };
  // (29 Nov) The order: by the day made (as it was), or what came in last, first. A send of older work from Lightroom
  // lands at the foot of 'date made'; 'just in' is where the maker finds it. The choice is kept on this device.
  try { if (localStorage.getItem('wm_lib_sort') === 'in') F.sort = 'in'; } catch (e) { /* the default */ }
  var batch0 = root.getAttribute('data-batch') || ''; if (root.getAttribute('data-pub') === 'public') F.pub = 'public'; // (#272) On view opens on what is public; a batch is asked for by its number
  if (batch0) F.sort = 'in'; // a batch reads in the order it came in
  var f0 = root.getAttribute('data-f'); if (f0 === 'private') F.pub = 'private'; if (f0 === 'picks') F.flag = 'pick'; if (f0 === 'weak') F.pub = 'weak';
  var coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  var auto = root.querySelector('[data-lib-auto]');
  try { auto.checked = localStorage.getItem('wm_lib_auto') === '1'; } catch (e) { /* */ }
  var sizeIn = root.querySelector('[data-lib-size]'); try { var sz = localStorage.getItem('wm_lib_size'); if (sz) sizeIn.value = sz; } catch (e) { /* */ }
  function setSize() { grid.style.setProperty('--n', sizeIn.value); try { localStorage.setItem('wm_lib_size', sizeIn.value); } catch (e) { /* */ } }
  sizeIn.addEventListener('input', setSize); setSize();
  // The filter.
  function matches(w) {
    if (F.flag === 'pick' && w.flag !== 'pick') return false; if (F.flag === 'reject' && w.flag !== 'reject') return false; if (F.flag === 'unflagged' && w.flag) return false;
    if (F.stars && (w.stars || 0) < F.stars) return false;
    if (F.pub === 'private' && w.status !== 'private') return false; if ((F.pub === 'public' || F.pub === 'weak') && w.status !== 'public') return false;
    if (F.q) { var q = F.q.toLowerCase(); var hay = (w.title + ' ' + w.place + ' ' + w.accession + ' ' + w.at + ' ' + (w.words || '')).toLowerCase(); if (q.split(/\s+/).some(function (t) { return t && hay.indexOf(t) < 0; })) return false; }
    return true;
  }
  function paintFilters() {
    root.querySelectorAll('[data-lib-flags] button').forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-f') === F.flag); });
    root.querySelectorAll('[data-lib-stars] button').forEach(function (b) { b.setAttribute('aria-pressed', +b.getAttribute('data-s') === F.stars); });
    root.querySelectorAll('[data-lib-pub] button').forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-p') === F.pub); });
    root.querySelectorAll('[data-lib-sort] button').forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-o') === F.sort); });
  }
  // (#81) A maker with more than a page (a museum of 60,000): the house holds one page here; a filter, a word, Older and
  // Newer ask it for the page that matches (/account/table.json), and the grid is laid again. Otherwise all is here.
  var more = root.querySelector('[data-lib-more]'), olderB = root.querySelector('[data-lib-older]'), newerB = root.querySelector('[data-lib-newer]'), seq = 0;
  function paintMore() { if (!more) return; more.hidden = !(D.paged && (D.older || D.newer)); olderB.disabled = !D.older; newerB.disabled = !D.newer; }
  function load(at) {
    if (!D.paged) { render(); return; }
    var p = new URLSearchParams(); if (F.flag !== 'all') p.set('flag', F.flag); if (F.stars) p.set('stars', F.stars); if (F.pub !== 'all') p.set('pub', F.pub); if (F.q) p.set('q', F.q); if (batch0) p.set('batch', batch0); if (F.sort === 'in') p.set('o', 'in');
    if (at) Object.keys(at).forEach(function (k) { p.set(k, at[k]); });
    var my = ++seq; root.setAttribute('aria-busy', 'true');
    fetch('/account/table.json?' + p.toString(), { credentials: 'same-origin', headers: { Accept: 'application/json' } }).then(function (r) { return r.json(); }).then(function (j) {
      if (my !== seq) return; root.removeAttribute('aria-busy');
      works = j.works || []; bySlug = {}; works.forEach(function (w) { bySlug[w.slug] = w; }); D.total = j.total; D.older = j.older; D.newer = j.newer;
      render(); if (at) grid.scrollIntoView({ block: 'start' });
    }).catch(function () { root.removeAttribute('aria-busy'); toast('The house could not be reached.'); });
  }
  if (more) { olderB.addEventListener('click', function () { if (D.older) load({ before: D.older }); }); newerB.addEventListener('click', function () { if (D.newer) load({ after: D.newer }); }); }
  root.querySelector('[data-lib-flags]').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; F.flag = b.getAttribute('data-f'); load(); });
  root.querySelector('[data-lib-stars]').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; F.stars = +b.getAttribute('data-s'); load(); });
  root.querySelector('[data-lib-pub]').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; F.pub = b.getAttribute('data-p'); load(); });
  var sortG = root.querySelector('[data-lib-sort]'); if (sortG) sortG.addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; F.sort = b.getAttribute('data-o'); try { localStorage.setItem('wm_lib_sort', F.sort); } catch (x) { /* not kept */ } load(); });
  var qIn = root.querySelector('[data-lib-q]'); var qT; qIn.addEventListener('input', function () { clearTimeout(qT); qT = setTimeout(function () { F.q = qIn.value.trim(); load(); }, D.paged ? 350 : 120); });
  // The tiles.
  function stars(n) { var s = ''; for (var i = 1; i <= 5; i++) s += '<i' + (i <= n ? ' class="on"' : '') + '>★</i>'; return s; }
  function tile(w) {
    var r = w.w && w.h ? (w.w / w.h) : 1.5;
    return '<figure class="lib-t' + (sel.has(w.slug) ? ' is-sel' : '') + (w.flag ? ' is-' + w.flag : '') + (w.status === 'public' ? ' is-pub' : '') + '" data-slug="' + w.slug + '" style="--r:' + r.toFixed(3) + '" tabindex="-1">' +
      '<span class="lib-im"><img src="/img/' + encodeURIComponent(w.slug) + '/thumb" alt="" loading="lazy" decoding="async" draggable="false"></span>' +
      '<button type="button" class="lib-tk" data-lib-tk aria-label="Select" title="Select (or ⌘/shift-click)"></button>' + '<span class="lib-badges"><i class="lib-flag"></i>' + (w.status === 'public' ? '<i class="lib-pubdot' + (w.stand && /^(in|mature)$/.test(w.stand.k) ? ' lib-inw' : '') + '" title="' + esc(w.stand ? w.stand.t : 'Public') + '"></i>' : '') + (w.curated ? '<i class="lib-jewel" title="Curated">◆</i>' : '') + (w.sold ? '<i class="lib-sold" title="Collected ' + w.sold + '">' + w.sold + '</i>' : '') + '</span>' +
      '<figcaption><b>' + esc(w.title) + (F.pub === 'weak' ? ' <small class="lib-why">' + (w.seen ? w.seen + ' stood' : 'not yet seen') + (w.hats ? ' · ' + w.hats + ' hats' : '') + '</small>' : '') + '</b><span class="lib-st">' + stars(w.stars) + '</span></figcaption></figure>';
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function render() {
    shown = works.filter(matches); if (F.pub === 'weak') shown.sort(function (a, b) { return (a.merit || 0) - (b.merit || 0); }); else if (F.sort === 'in') shown.sort(function (a, b) { return b.id - a.id; }); paintFilters();
    grid.innerHTML = shown.map(tile).join('');
    root.querySelector('[data-lib-empty]').hidden = shown.length > 0;
    root.querySelector('[data-lib-count]').textContent = D.paged ? shown.length + ' of ' + Number(D.total || 0).toLocaleString('en-US') : shown.length === works.length ? works.length + ' works' : shown.length + ' of ' + works.length;
    paintMore();
    sel.forEach(function (s) { if (!shown.some(function (w) { return w.slug === s; })) sel.delete(s); });
    paintSel();
  }
  function repaint(w) { var el = grid.querySelector('[data-slug="' + w.slug + '"]'); if (!el) return; var n = document.createElement('div'); n.innerHTML = tile(w); el.replaceWith(n.firstChild); }
  function paintSel() {
    grid.querySelectorAll('.lib-t').forEach(function (el) { el.classList.toggle('is-sel', sel.has(el.getAttribute('data-slug'))); el.classList.toggle('is-cur', el.getAttribute('data-slug') === cur); });
    nEl.textContent = sel.size; bar.hidden = sel.size === 0; root.querySelector('[data-lib-sel]').textContent = sel.size ? sel.size + ' selected' : works.some(function (w) { return w.status !== 'public'; }) ? 'Select what to publish' : '0 selected'; /* (#223) the Publish button is on the bar, which waits for a selection: say so */
    document.body.classList.toggle('lib-on', sel.size > 0);
  }
  function idx(slug) { for (var i = 0; i < shown.length; i++) if (shown[i].slug === slug) return i; return -1; }
  function select(slug, mode) { // mode: 'one' | 'toggle' | 'range'
    if (mode === 'range' && anchor) { var a = idx(anchor), b = idx(slug); if (a >= 0 && b >= 0) { var lo = Math.min(a, b), hi = Math.max(a, b); for (var i = lo; i <= hi; i++) sel.add(shown[i].slug); } }
    else if (mode === 'toggle') { if (sel.has(slug)) sel.delete(slug); else sel.add(slug); anchor = slug; }
    else { sel.clear(); sel.add(slug); anchor = slug; }
    cur = slug; paintSel();
  }
  function none() { sel.clear(); paintSel(); }
  function all() { shown.forEach(function (w) { sel.add(w.slug); }); paintSel(); }
  // Click, shift, ⌘; a double-click opens the loupe.
  // A press on the picture opens it large (Will, 1 Nov: "pressing the image doesn't blow it up"); the tick in its corner,
  // shift, ⌘, a marquee or a press-and-drag select. While something is selected, a press adds or takes away instead.
  grid.addEventListener('click', function (e) {
    var t = e.target.closest('.lib-t'); if (!t) return; var slug = t.getAttribute('data-slug');
    if (Date.now() - swEnd < 400) return;
    if (e.target.closest('[data-lib-tk]')) { select(slug, 'toggle'); return; }
    if (e.shiftKey) { select(slug, 'range'); return; } if (e.metaKey || e.ctrlKey) { select(slug, 'toggle'); return; }
    if (sel.size) { select(slug, 'toggle'); return; }
    loupe(slug);
  });
  // The marquee (a pointer on the wall between tiles, dragged).
  var mq = null, mqEl = null;
  grid.addEventListener('pointerdown', function (e) {
    if (coarse || e.button !== 0) return; if (e.target.closest('.lib-t')) return;
    mq = { x: e.clientX, y: e.clientY, add: e.shiftKey || e.metaKey, base: new Set(sel) }; mqEl = document.createElement('div'); mqEl.className = 'lib-mq'; document.body.appendChild(mqEl); grid.setPointerCapture(e.pointerId); e.preventDefault();
  });
  grid.addEventListener('pointermove', function (e) {
    if (!mq) return; var x1 = Math.min(mq.x, e.clientX), y1 = Math.min(mq.y, e.clientY), x2 = Math.max(mq.x, e.clientX), y2 = Math.max(mq.y, e.clientY);
    mqEl.style.cssText = 'left:' + x1 + 'px;top:' + y1 + 'px;width:' + (x2 - x1) + 'px;height:' + (y2 - y1) + 'px';
    sel = new Set(mq.add ? mq.base : []);
    grid.querySelectorAll('.lib-t').forEach(function (t) { var r = t.getBoundingClientRect(); if (r.right > x1 && r.left < x2 && r.bottom > y1 && r.top < y2) sel.add(t.getAttribute('data-slug')); });
    paintSel();
  });
  function mqEnd() { if (!mq) return; mq = null; if (mqEl) mqEl.remove(); mqEl = null; }
  grid.addEventListener('pointerup', mqEnd); grid.addEventListener('pointercancel', mqEnd);
  // A phone: a press, then a drag, sweeps (Lightroom mobile's tap-and-drag).
  var sw = null, swT = null;
  grid.addEventListener('touchstart', function (e) {
    var t = e.target.closest('.lib-t'); if (!t || e.touches.length !== 1) return;
    var slug = t.getAttribute('data-slug'); swT = setTimeout(function () { sw = { from: slug, base: new Set(sel) }; sel.add(slug); anchor = slug; paintSel(); if (navigator.vibrate) navigator.vibrate(8); }, 260);
  }, { passive: true });
  grid.addEventListener('touchmove', function (e) {
    if (!sw) { clearTimeout(swT); return; }
    e.preventDefault(); var p = e.touches[0]; var el = document.elementFromPoint(p.clientX, p.clientY); var t = el && el.closest('.lib-t'); if (!t) return;
    var a = idx(sw.from), b = idx(t.getAttribute('data-slug')); if (a < 0 || b < 0) return;
    sel = new Set(sw.base); var lo = Math.min(a, b), hi = Math.max(a, b); for (var i = lo; i <= hi; i++) sel.add(shown[i].slug); paintSel();
  }, { passive: false });
  var swEnd = 0; grid.addEventListener('touchend', function () { clearTimeout(swT); if (sw) { sw = null; swEnd = Date.now(); } }, { passive: true });
  grid.addEventListener('touchcancel', function () { clearTimeout(swT); sw = null; }, { passive: true });
  // Acts: one POST for the selection, the tiles repainted, Undo offered.
  var busy = false; var last = null;
  // (3 Dec) The selection, into a series: the choice of which is the house's page (/account/series/pick).
  function toSeries() { var slugs = Array.from(sel); if (!slugs.length) return; var f = document.createElement('form'); f.method = 'post'; f.action = '/account/series/pick'; var i = document.createElement('input'); i.type = 'hidden'; i.name = 'slugs'; i.value = slugs.join(','); f.appendChild(i); document.body.appendChild(f); f.submit(); }
  function post(body) {
    var fd = new URLSearchParams(); Object.keys(body).forEach(function (k) { fd.append(k, body[k]); }); fd.append('json', '1');
    return fetch('/account/works/batch', { method: 'POST', body: fd, credentials: 'same-origin', headers: { 'Accept': 'application/json' } }).then(function (r) { return r.json(); });
  }
  function apply(answer) { (answer.works || []).forEach(function (u) { var w = bySlug[u.slug]; if (!w) return; w.status = u.status; w.stars = u.stars; w.curated = u.curated; w.flag = u.flag; w.place = u.place; w.kind = u.kind; if ('stand' in u) w.stand = u.stand; repaint(w); }); paintSel(); if (loupeSlug) loupePaint(); }
  function act(body, undo) {
    if (busy) return; var slugs = Array.from(sel); if (!slugs.length) return; busy = true;
    var before = slugs.map(function (s) { var w = bySlug[s]; return { slug: s, status: w.status, stars: w.stars, flag: w.flag, place: w.place, kind: w.kind }; });
    post(Object.assign({ slugs: slugs.join(',') }, body)).then(function (a) {
      busy = false; apply(a); toast(a.msg || 'Done.', undo === false ? null : function () { undoOf(body, before); });
      if (auto.checked && (body.do === 'stars' || body.do === 'flag') && slugs.length === 1) advance();
    }).catch(function () { busy = false; toast('The house could not be reached.'); });
  }
  function undoOf(body, before) {
    // The inverse: publish ↔ hide; stars, flags, place and kind back to what each had (grouped by value).
    var groups = {}; before.forEach(function (b) {
      var key, val; if (body.do === 'look') { key = 'negative'; val = ''; } else if (body.do === 'publish') { key = 'hide'; val = ''; } else if (body.do === 'hide') { key = 'publish'; val = ''; } else if (body.do === 'stars') { key = 'stars'; val = String(b.stars); } else if (body.do === 'flag') { key = 'flag'; val = b.flag || 'none'; } else if (body.do === 'place') { key = 'place'; val = b.place; } else if (body.do === 'kind') { key = 'kind'; val = b.kind; } else return;
      var k = key + '|' + val; (groups[k] = groups[k] || { key: key, val: val, slugs: [] }).slugs.push(b.slug);
    });
    var runs = Object.keys(groups).map(function (k) { return groups[k]; });
    (function next() { var g = runs.shift(); if (!g) { toast('Undone.', null); return; } var b = { slugs: g.slugs.join(','), do: g.key }; if (g.key === 'stars') b.stars = g.val; if (g.key === 'flag') b.flag = g.val; if (g.key === 'place') { if (!g.val) { next(); return; } b.place = g.val; } if (g.key === 'kind') b.kind = g.val; if (g.key === 'publish') b.attest = '1'; post(b).then(function (a) { apply(a); next(); }); })();
  }
  var tEl = root.querySelector('[data-lib-toast]'), tMsg = root.querySelector('[data-lib-tmsg]'), tUndo = root.querySelector('[data-lib-undo]'), tT;
  function toast(msg, undo) { tMsg.textContent = msg; tUndo.hidden = !undo; tUndo.onclick = undo ? function () { tEl.hidden = true; undo(); } : null; tEl.hidden = false; clearTimeout(tT); tT = setTimeout(function () { tEl.hidden = true; }, undo ? 7000 : 2600); }
  // Publish asks the attestation once a visit.
  var attest = root.querySelector('[data-lib-attest]'), attestCb = root.querySelector('[data-lib-attest-cb]');
  function attested() { try { return sessionStorage.getItem('wm_lib_attest') === '1'; } catch (e) { return false; } }
  var attestSay = root.querySelector('[data-lib-attest-say]');
  function publish() { if (attested()) { act({ do: 'publish', attest: '1' }); return; } attest.hidden = false; attestCb.checked = false; attestSay.hidden = true; attestCb.focus(); }
  attestCb.addEventListener('change', function () { if (attestCb.checked) attestSay.hidden = true; });
  root.querySelector('[data-lib-attest-go]').addEventListener('click', function () { if (!attestCb.checked) { attestSay.hidden = false; attestCb.focus(); return; } /* (#223) a press that does nothing says why */ try { sessionStorage.setItem('wm_lib_attest', '1'); } catch (e) { /* */ } attest.hidden = true; act({ do: 'publish', attest: '1' }); });
  root.querySelector('[data-lib-attest-no]').addEventListener('click', function () { attest.hidden = true; });
  bar.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]'); if (!b) return; var a = b.getAttribute('data-act');
    if (a === 'publish') publish();
    else if (a === 'hide') act({ do: 'hide' });
    else if (a === 'look') { var lk = root.querySelector('[data-lib-look]'); if (!lk || !lk.value) { toast('Choose a look first.'); return; } act({ do: 'look', look: lk.value }); }
    else if (a === 'stars') act({ do: 'stars', stars: b.getAttribute('data-stars') });
    else if (a === 'flag') act({ do: 'flag', flag: b.getAttribute('data-flag') });
    else if (a === 'place') { var p = root.querySelector('[data-lib-place]').value.trim(); if (!p) { root.querySelector('[data-lib-place]').focus(); return; } act({ do: 'place', place: p }); }
  });
  root.querySelector('[data-lib-kind]').addEventListener('change', function (e) { if (e.target.value) { act({ do: 'kind', kind: e.target.value }); e.target.value = ''; } });
  root.querySelector('[data-lib-none]').addEventListener('click', none);
  // Auto-advance: after grading one, the next becomes the one (Lightroom's caps lock).
  auto.addEventListener('change', function () { try { localStorage.setItem('wm_lib_auto', auto.checked ? '1' : '0'); } catch (e) { /* */ } });
  function advance() { var i = idx(cur); if (i < 0 || i + 1 >= shown.length) return; select(shown[i + 1].slug, 'one'); var el = grid.querySelector('.is-cur'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' }); if (loupeSlug) loupe(cur); }
  // The loupe.
  var L = root.querySelector('[data-lib-loupe]'), Lim = root.querySelector('[data-lib-lim]'), loupeSlug = null;
  var selBefore = null;
  function loupe(slug) { if (!loupeSlug) selBefore = new Set(sel); loupeSlug = slug; cur = slug; zReset(); sel = new Set([slug]); paintSel(); loupePaint(); L.hidden = false; document.body.classList.add('lib-loupe-on'); }
  function loupePaint() { var w = bySlug[loupeSlug]; if (!w) return; if (Lim.getAttribute('data-for') !== w.slug) { Lim.setAttribute('data-for', w.slug); Lim.src = '/img/' + encodeURIComponent(w.slug) + '/large'; } root.querySelector('[data-lib-lt]').textContent = w.title; root.querySelector('[data-lib-ll]').textContent = [w.place, w.at.slice(0, 4), w.status === 'public' ? 'Public' : 'Private', w.flag === 'pick' ? 'Pick' : w.flag === 'reject' ? 'Rejected' : ''].filter(Boolean).join(' · '); root.querySelector('[data-lib-lstars]').innerHTML = stars(w.stars); var Lw = root.querySelector('[data-lib-lw]'); if (Lw) Lw.textContent = w.stand ? w.stand.line : ''; root.querySelector('[data-lib-lopen]').href = '/account/works/' + encodeURIComponent(w.slug); var i = idx(loupeSlug); var im2 = shown[i + 1]; if (im2) { var pre = new Image(); pre.src = '/img/' + encodeURIComponent(im2.slug) + '/large'; } }
  function loupeClose() { loupeSlug = null; zReset(); L.hidden = true; document.body.classList.remove('lib-loupe-on'); if (selBefore) { sel = selBefore; selBefore = null; paintSel(); } }
  function loupeStep(d) { var i = idx(loupeSlug); var w = shown[i + d]; if (!w) return; loupe(w.slug); var el = grid.querySelector('[data-slug="' + w.slug + '"]'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' }); }
  root.querySelector('[data-lib-lclose]').addEventListener('click', loupeClose);
  var la = root.querySelector('[data-lib-lookall]'); if (la) la.addEventListener('click', function () { if (shown.length) loupe((cur && idx(cur) >= 0) ? cur : shown[0].slug); });
  root.querySelector('[data-lib-lprev]').addEventListener('click', function () { loupeStep(-1); });
  root.querySelector('[data-lib-lnext]').addEventListener('click', function () { loupeStep(1); });
  root.querySelector('[data-lib-lstars]').addEventListener('click', function (e) { var i = e.target.closest('i'); if (!i) return; var n = Array.prototype.indexOf.call(i.parentNode.children, i) + 1; var w = bySlug[loupeSlug]; act({ do: 'stars', stars: w.stars === n ? 0 : n }); });
  // The loupe looks closer (1 Nov): a pinch or a trackpad's pinch scales the picture about the fingers, a double-tap or
  // double-click goes in or out, a drag moves around it while close; a swipe walks to the next only when at fit.
  var Z = { s: 1, x: 0, y: 0 }, zBig = false;
  function zPaint(anim) { Lim.style.transition = anim ? 'transform .3s cubic-bezier(.2,.8,.2,1)' : 'none'; Lim.style.transform = Z.s > 1.001 ? 'translate(' + Z.x + 'px,' + Z.y + 'px) scale(' + Z.s + ')' : ''; L.classList.toggle('is-z', Z.s > 1.001); }
  function zReset() { Z.s = 1; Z.x = 0; Z.y = 0; zBig = false; if (Lim) zPaint(false); }
  function zClamp() { var w = Lim.offsetWidth * Z.s, h = Lim.offsetHeight * Z.s; var mx = Math.max(0, (w - innerWidth) / 2 + 40), my = Math.max(0, (h - innerHeight) / 2 + 40); Z.x = Math.max(-mx, Math.min(mx, Z.x)); Z.y = Math.max(-my, Math.min(my, Z.y)); }
  function zTo(s, cx, cy, anim) {
    var r = Lim.getBoundingClientRect(); var c0x = r.left + r.width / 2 - Z.x, c0y = r.top + r.height / 2 - Z.y; // the untransformed centre
    var k = s / Z.s; Z.x = (cx - c0x) * (1 - k) + k * Z.x; Z.y = (cy - c0y) * (1 - k) + k * Z.y;
    Z.s = s; if (Z.s <= 1.02) { Z.s = 1; Z.x = 0; Z.y = 0; } else zClamp(); zPaint(anim);
    if (Z.s > 1.3 && !zBig && loupeSlug) { zBig = true; var want = '/img/' + encodeURIComponent(loupeSlug) + '/wall', slug = loupeSlug; var b = new Image(); b.onload = function () { if (loupeSlug === slug) Lim.src = want; }; b.src = want; }
  }
  Lim.style.transformOrigin = '50% 50%';
  var lastTap = 0;
  function dbl(cx, cy) { zTo(Z.s > 1.05 ? 1 : 2.5, cx, cy, true); }
  Lim.addEventListener('dblclick', function (e) { e.preventDefault(); dbl(e.clientX, e.clientY); });
  L.addEventListener('wheel', function (e) {
    if (L.hidden) return; e.preventDefault();
    if (e.ctrlKey || e.metaKey) { zTo(Math.max(1, Math.min(8, Z.s * Math.exp(-e.deltaY * 0.012))), e.clientX, e.clientY, false); return; }
    if (Z.s > 1.001) { Z.x -= e.deltaX; Z.y -= e.deltaY; zClamp(); zPaint(false); return; }
    if (Math.abs(e.deltaX) > 30 || Math.abs(e.deltaY) > 30) { var now = Date.now(); if (now - (L._w || 0) > 450) { L._w = now; loupeStep((Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) > 0 ? 1 : -1); } }
  }, { passive: false });
  var md = null;
  Lim.addEventListener('pointerdown', function (e) { if (e.pointerType !== 'mouse' || Z.s <= 1.001) return; md = { x: e.clientX - Z.x, y: e.clientY - Z.y }; L.classList.add('is-drag'); e.preventDefault(); });
  addEventListener('pointermove', function (e) { if (!md) return; Z.x = e.clientX - md.x; Z.y = e.clientY - md.y; zClamp(); zPaint(false); });
  addEventListener('pointerup', function () { md = null; L.classList.remove('is-drag'); });
  var T = null;
  L.addEventListener('touchstart', function (e) {
    if (e.target.closest('button, a')) { T = null; return; }
    if (e.touches.length === 2) { var a = e.touches[0], b = e.touches[1]; T = { pinch: true, d0: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1, s0: Z.s, cx: (a.clientX + b.clientX) / 2, cy: (a.clientY + b.clientY) / 2 }; e.preventDefault(); return; }
    if (e.touches.length === 1) { var p = e.touches[0]; T = { x0: p.clientX, y0: p.clientY, px: p.clientX, py: p.clientY, t: Date.now() }; if (Z.s > 1.001) e.preventDefault(); }
  }, { passive: false });
  L.addEventListener('touchmove', function (e) {
    if (!T) return; e.preventDefault();
    if (T.pinch && e.touches.length >= 2) { var a = e.touches[0], b = e.touches[1]; var d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); var cx = (a.clientX + b.clientX) / 2, cy = (a.clientY + b.clientY) / 2; zTo(Math.max(1, Math.min(8, T.s0 * d / T.d0)), T.cx, T.cy, false); Z.x += cx - T.cx; Z.y += cy - T.cy; T.cx = cx; T.cy = cy; zClamp(); zPaint(false); return; }
    if (!T.pinch && Z.s > 1.001 && e.touches.length === 1) { var p = e.touches[0]; Z.x += p.clientX - T.px; Z.y += p.clientY - T.py; T.px = p.clientX; T.py = p.clientY; zClamp(); zPaint(false); }
  }, { passive: false });
  L.addEventListener('touchend', function (e) {
    if (!T) return; if (e.touches.length) { if (T.pinch && e.touches.length === 1) { var p = e.touches[0]; T = { x0: p.clientX, y0: p.clientY, px: p.clientX, py: p.clientY, t: Date.now(), after: true }; } return; }
    var c = e.changedTouches[0], dx = c.clientX - T.x0, dy = c.clientY - T.y0, was = T; T = null;
    if (was.pinch || was.after) { if (Z.s <= 1.05) zTo(1, 0, 0, true); return; }
    if (Math.hypot(dx, dy) < 10 && Date.now() - was.t < 300) { var now = Date.now(); if (now - lastTap < 320) { lastTap = 0; dbl(c.clientX, c.clientY); } else lastTap = now; return; }
    if (Z.s <= 1.001 && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) loupeStep(dx < 0 ? 1 : -1);
    else if (Z.s <= 1.001 && dy > 90 && Math.abs(dy) > Math.abs(dx)) loupeClose();
  }, { passive: true });
  // Keys, as Lightroom's.
  var help = root.querySelector('[data-lib-keys]'); root.querySelector('[data-lib-help]').addEventListener('click', function (e) { e.preventDefault(); help.hidden = !help.hidden; }); root.querySelector('[data-lib-keys-close]').addEventListener('click', function () { help.hidden = true; });
  document.addEventListener('keydown', function (e) {
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) { if (e.key === 'Escape') e.target.blur(); return; }
    var k = e.key;
    if (k === 'Escape') { if (!attest.hidden) { attest.hidden = true; return; } if (!help.hidden) { help.hidden = true; return; } if (loupeSlug) { loupeClose(); return; } none(); return; }
    if (loupeSlug && (k === '+' || k === '=')) { e.preventDefault(); zTo(Math.min(8, Z.s * 1.6), innerWidth / 2, innerHeight / 2, true); return; }
    if (loupeSlug && (k === '-' || k === '_')) { e.preventDefault(); zTo(Math.max(1, Z.s / 1.6), innerWidth / 2, innerHeight / 2, true); return; }
    if (loupeSlug && k === '0' && Z.s > 1.001) { e.preventDefault(); zTo(1, 0, 0, true); return; }
    if ((e.metaKey || e.ctrlKey) && k.toLowerCase() === 'a') { e.preventDefault(); all(); return; }
    if (/^[0-5]$/.test(k) && sel.size) { e.preventDefault(); act({ do: 'stars', stars: k }); return; }
    var kl = k.toLowerCase();
    if (kl === 'p' && sel.size) { act({ do: 'flag', flag: 'pick' }); return; }
    if (kl === 'x' && sel.size) { act({ do: 'flag', flag: 'reject' }); return; }
    if (kl === 'u' && sel.size) { act({ do: 'flag', flag: 'none' }); return; }
    if ((kl === 'e' || k === ' ') && (cur || sel.size)) { e.preventDefault(); if (loupeSlug) loupeClose(); else loupe(cur || Array.from(sel)[0]); return; }
    if (k === 'Enter' && cur) { location.href = '/account/works/' + encodeURIComponent(cur); return; }
    if (k === 'ArrowRight' || k === 'ArrowLeft' || k === 'ArrowDown' || k === 'ArrowUp') {
      var i = idx(cur); if (i < 0) { if (shown.length) select(shown[0].slug, 'one'); return; }
      var cols = Math.max(1, Math.round(grid.clientWidth / (grid.querySelector('.lib-t') || grid).getBoundingClientRect().width));
      var j = k === 'ArrowRight' ? i + 1 : k === 'ArrowLeft' ? i - 1 : k === 'ArrowDown' ? i + cols : i - cols; if (j < 0 || j >= shown.length) return; e.preventDefault();
      select(shown[j].slug, e.shiftKey ? 'range' : 'one'); if (loupeSlug) loupe(cur); var el = grid.querySelector('.is-cur'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
    }
    if (e.getModifierState && e.getModifierState('CapsLock') !== auto.checked && (kl === 'capslock')) { auto.checked = !auto.checked; auto.dispatchEvent(new Event('change')); }
  });
  // (2 Dec) A right click on a photograph (or the Menu key on the one in hand) opens the house's menu: everything in it
  // is what the Library already does by a button or a key, for the photograph under the pointer or for the selection.
  grid.addEventListener('contextmenu', function (e) {
    if (!window.WMMenu || (e.shiftKey && e.clientX)) return; if (e.clientX && window.matchMedia && matchMedia('(pointer: coarse)').matches) return;
    var tl = e.target.closest && e.target.closest('.lib-t'); if (!tl && !e.clientX && cur) tl = grid.querySelector('[data-slug="' + cur + '"]'); if (!tl) return;
    e.preventDefault(); var slug = tl.getAttribute('data-slug'); if (!sel.has(slug)) select(slug, 'one');
    var picked = Array.from(sel).map(function (s) { return bySlug[s]; }).filter(Boolean), n = picked.length, one = n === 1 ? picked[0] : null, these = n === 1 ? 'it' : 'these ' + n;
    var anyPriv = picked.some(function (w) { return w.status !== 'public'; }), anyPub = picked.some(function (w) { return w.status === 'public'; });
    var items = [];
    if (one) { items.push({ t: 'Look at it large', k: 'E', run: function () { loupe(one.slug); } }, { t: 'Open its record', k: '↵', href: '/account/works/' + encodeURIComponent(one.slug) }, { t: 'What the house sees', href: '/account/works/' + encodeURIComponent(one.slug) + '/seen' }, { t: 'Open my page with this', run: function () { fetch('/account/profile/lead', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'slug=' + encodeURIComponent(one.slug) }).then(function (r) { return r.json(); }).then(function (j) { toast(j && j.ok ? 'Your page now opens with this photograph.' : (j && j.error) || 'That could not be kept.'); }).catch(function () { toast('That could not be kept.'); }); } }); if (one.status === 'public') items.push({ t: 'See it as a visitor does', href: '/w/' + encodeURIComponent(one.slug), blank: true }, { t: 'Copy its link', run: function () { window.WMMenu.copy(location.origin + '/w/' + one.slug, function () { toast('The link is copied.'); }); } }); items.push({ sep: true }); }
    if (anyPriv) items.push({ t: 'Put ' + these + ' on view', run: publish });
    if (anyPub) items.push({ t: 'Take ' + these + ' off view, into the archive', run: function () { act({ do: 'hide' }); } });
    items.push({ sep: true }, { t: 'Add ' + these + ' to a series', run: toSeries });
    if (n <= 60) items.push({ t: one ? 'Tear sheet (PDF)' : 'Checklist of these ' + n + ' (PDF)', href: '/account/sheet.pdf?slugs=' + picked.map(function (w) { return encodeURIComponent(w.slug); }).join(',') }); // (5 Dec) the papers a gallery asks for
    items.push({ sep: true }, { t: 'Pick', k: 'P', run: function () { act({ do: 'flag', flag: 'pick' }); } }, { t: 'Reject', k: 'X', run: function () { act({ do: 'flag', flag: 'reject' }); } }, { t: 'Clear the flag', k: 'U', run: function () { act({ do: 'flag', flag: 'none' }); } }, { sep: true });
    [5, 4, 3, 2, 1].forEach(function (s) { items.push({ t: '★★★★★'.slice(0, s), k: String(s), run: function () { act({ do: 'stars', stars: String(s) }); } }); });
    items.push({ t: 'No stars', k: '0', run: function () { act({ do: 'stars', stars: '0' }); } }, { sep: true }, { t: 'Select everything shown', k: (/Mac|iP/.test(navigator.platform) ? '⌘' : 'Ctrl ') + 'A', run: all }, { t: 'Select nothing', k: 'Esc', run: none });
    var p = window.WMMenu.at(e, tl); window.WMMenu.open(p[0], p[1], items, tl);
  });
  if (F.sort === 'in' && !batch0) load(); else render(); // (#286) what came in last is its own page of the archive, asked of the house
})();
