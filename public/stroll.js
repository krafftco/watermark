/* The stroll: one photograph at a time, edge to edge, a swipe to the next; endless, never the same twice. Double-tap zooms in; the hat is on the rail. Old line: Double-tap tips
   your hat. The rail acts in place. Standing is told to the house when you move on. The next three load while you look. */
(function () {
  var root = document.querySelector('[data-stroll]'); if (!root) return;
  var scroller = root.querySelector('[data-st-scroll]'), S = window.__WM_STROLL || { items: [] }, q = S.q || '', maker = S.maker || '', guideOn = false;
  var set = S.set || null;
  // (#238) Opened at a museum's work with no room named, the house walks on in that museum (data-arrived). The open
  // Wander holds museums' works too, and its address is the picture alone: so the open Wander remembers, for this tab,
  // the picture it stands before, and a return to that picture (a reload, back from its record or from Study) is a
  // return to the open Wander, not an arrival at the museum.
  var OPEN = !q && !maker && !set;
  try { if (root.getAttribute('data-arrived') && S.items && S.items[0] && sessionStorage.getItem('wm_open') === S.items[0].slug) { location.replace('/wander?at=' + encodeURIComponent(S.items[0].slug) + '&all=1'); return; } } catch (e) {}
  // The guide is never read by itself (31 Oct, Will: "it goes off without you asking"): it plays only on a press, or
  // while you are sitting in this visit. Nothing about it is remembered between visits; the old setting is cleared.
  try { localStorage.removeItem('wm_stroll_guide'); sessionStorage.removeItem('wm_stroll_guide'); } catch (e) {}
  var items = {}, order = [], seen = [], cur = null, since = Date.now(), loading = false, done = false, chrome = true;
  var toast = root.querySelector('[data-st-toast]'), tt;
  var V = (document.cookie.match(/(?:^|;\s*)wm_v=([^;]+)/) || [])[1] || '';
  var sayHold = 0;
  function say(m, ms) { if (sayHold > Date.now() && m.indexOf('A hat is') !== 0) { setTimeout(function () { say(m, ms); }, sayHold - Date.now()); return; } toast.textContent = m; toast.hidden = false; toast.classList.add('on'); clearTimeout(tt); tt = setTimeout(function () { toast.classList.remove('on'); setTimeout(function () { toast.hidden = true; }, 400); }, ms || 2200); }
  // Share the whole wander (an artist's, a wall, a maker's): the walk from its first work, not the one on the screen.
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-st-setshare]'); if (!b) return; e.preventDefault();
    var url = new URL(b.dataset.url, location.href).href, d = { title: b.dataset.title, text: b.dataset.text, url: url };
    if (navigator.share) { navigator.share(d).catch(function () {}); return; }
    if (navigator.clipboard) navigator.clipboard.writeText(url).then(function () { say('The link to this wander is copied.'); }, function () { say(url, 5000); }); else say(url, 5000);
  });
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  var ic = {};
  (function () { var first = scroller.querySelector('.st-i'); if (!first) return; var ey = first.querySelector('.st-eye svg'); ic.eye = ey ? ey.outerHTML : ''; ['hat', 'bravo', 'hang', 'buy', 'guide', 'card', 'easel', 'share', 'more', 'settings', 'record'].forEach(function (k) { var b = first.querySelector('[data-st-' + k + ']'); if (b) { var svg = b.querySelector('svg'); ic[k] = svg ? svg.outerHTML : ''; } }); ic.page = ic.record || ''; ic.collect = ic.buy || (first.querySelector('.st-held svg') || {}).outerHTML || ''; })();
  ['wave', 'play', 'pause', 'plus', 'share', 'in', 'card', 'look', 'pencil', 'print'].forEach(function (k) { var t = root.querySelector('template[data-st-ic="' + k + '"]'); if (t && !ic[k]) ic[k] = t.innerHTML; });

  // An album (31 Oct, Will: "view photos in deliveries in Wander, and download from Wander; make the Instax option
  // there"; 22 Nov: "Wander is the way we want people to thumb through the albums, but we still want people to
  // favourite, like, print"). In an album every screen carries two things more: the heart beside the title (the album's
  // own, the same endpoint and the same state as the album page) and Album on the rail, which opens one sheet with what the album's
  // rules allow this viewer for the photograph on screen: Download · Share (Post, Story, Message) · Print · More (Keep
  // it, Full size, Instax, That's me, That's a friend, Ask to license it), and the way back to the album at this photograph.
  var FILES = S.set && S.set.files ? S.set.files : '';
  var AL = S.set && S.set.album ? S.set.album : null, alHearts = {}, alMine = {};
  if (AL) { (AL.hearts || []).forEach(function (x) { alHearts[x] = 1; }); (AL.mine || []).forEach(function (x) { alMine[x] = 1; }); }
  var HEART = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5s-7.5-4.6-9.3-9.2C1.4 8 3.4 4.5 6.9 4.5c2.1 0 3.6 1.2 5.1 3 1.5-1.8 3-3 5.1-3 3.5 0 5.5 3.5 4.2 6.8-1.8 4.6-9.3 9.2-9.3 9.2z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  var ALBUM = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="7" width="13" height="13" rx="1"/><path d="M7.5 3.5h13v13"/></svg>';
  function albumActs(w, el) {
    if (!AL || !el || el.__dv || !/^[a-z0-9-]+$/i.test(w.slug || '')) return; el.__dv = 1; var rail = el.querySelector('.st-rail'); if (!rail) return;
    // The heart beside the title on the plate (the rail stays its own height on a phone); Album on the rail, before More.
    var t = el.querySelector('.st-plate .st-t');
    if (t) { var row = document.createElement('span'); row.className = 'st-altr'; t.parentNode.insertBefore(row, t); row.appendChild(t); row.insertAdjacentHTML('beforeend', '<button type="button" class="st-alh" data-st-alh="' + esc(w.slug) + '" aria-pressed="' + (alHearts[w.slug] ? 'true' : 'false') + '" aria-label="Favourite" title="Favourite: your heart, as in the album">' + HEART + '</button>'); }
    var box = document.createElement('div'); box.className = 'st-dv';
    box.innerHTML = '<button type="button" class="st-b st-alo" data-st-alo="' + esc(w.slug) + '" aria-haspopup="dialog" title="Download, share, print, keep: what the album allows">' + ALBUM + '<span>Album</span></button>';
    rail.insertBefore(box, rail.querySelector('[data-st-more]'));
    if (FILES) { var buy = rail.querySelector('[data-st-buy]'); if (buy) buy.remove(); }
  }
  function alBack(slug) { return AL.back + (slug ? '#p-' + slug : ''); }
  function alPaint(slug, on) { if (on) alHearts[slug] = 1; else delete alHearts[slug]; [].forEach.call(root.querySelectorAll('[data-st-alh="' + slug + '"]'), function (b) { b.setAttribute('aria-pressed', on ? 'true' : 'false'); }); }
  function alHeart(slug) {
    var was = !!alHearts[slug]; alPaint(slug, !was); if (!was && navigator.vibrate) navigator.vibrate(8);
    fetch(AL.base + '/' + encodeURIComponent(slug) + '/heart', { method: 'POST', credentials: 'same-origin', headers: { accept: 'application/json' } })
      .then(function (r) { return r.json(); }).then(function (j) { alPaint(slug, j && j.ok ? !!j.on : was); }).catch(function () { alPaint(slug, was); });
  }
  var alSheet = null, alSlug = '';
  function alOpt(attr, b, i, href) { return (href ? '<a class="st-alo2" href="' + esc(href) + '" ' + attr + '>' : '<button type="button" class="st-alo2" ' + attr + '>') + '<b>' + b + '</b><i>' + i + '</i>' + (href ? '</a>' : '</button>'); }
  function alOpen(slug) {
    var w = items[slug] || {}, c = AL.caps || {}, base = AL.base + '/' + encodeURIComponent(slug), x = (root.querySelector('template[data-ic="close"]') || {}).innerHTML || '×';
    if (!alSheet) { alSheet = document.createElement('div'); alSheet.className = 'st-sheet st-als'; alSheet.hidden = true; document.body.appendChild(alSheet); /* above the house's tab bar: a dialog */ alSheet.addEventListener('click', function (e) { if (e.target === alSheet) alClose(); }); }
    alSlug = slug;
    var row = '', sh = '', mo = '';
    if (c.download) row += '<a class="st-alb" href="' + esc(base) + '/file" download>' + (ic.in || '') + '<span>Download</span></a>';
    if (c.social || AL.msg) row += '<button type="button" class="st-alb" data-st-alpb="share" aria-expanded="false">' + ((root.querySelector('template[data-st-ic="share"]') || {}).innerHTML || ic.share || '') + '<span>Share</span></button>';
    if (AL.print && AL.print[slug]) row += '<a class="st-alb" href="' + esc(AL.print[slug]) + '">' + (ic.print || '') + '<span>Print</span></a>';
    if (c.social) sh += alOpt('data-st-alstory="post"', 'Post', 'For a feed, 4:5, credited') + alOpt('data-st-alstory="story"', 'Story', 'Full height, 9:16, credited');
    if (AL.msg) sh += alOpt('data-st-almsg', 'Message', 'The album’s link: they see it, the files stay with ' + (c.download ? 'you' : 'the photographer'));
    if (c.keep) mo += alOpt('data-st-alkeep', 'Keep it', 'In a gallery of your own, yours for good, with its papers');
    if (c.full) mo += alOpt('download', 'Full size', 'The full file, for printing', base + '/file?full=1');
    if (AL.instax) mo += alOpt('download', 'Instax', 'The exact pixels an Instax mini printer lays down', base + '/instax?film=mini');
    mo += alMine[slug] ? '<p class="st-alin">You are in it.</p>' : alOpt('data-st-altag="me"', 'That’s me', 'A letter asks you to confirm; then it is in your Pictures of you');
    mo += alOpt('data-st-altag="friend"', 'That’s a friend', 'They are asked by letter; nothing is linked until they say yes');
    if (c.ask) mo += alOpt('', 'Ask to license it', 'For a company, a story, a wall: the request goes to the photographer', base + '/ask');
    if (AL.guests) mo += alOpt('', 'From the guests', 'The pictures the group took, credited to each', AL.guests);
    if (AL.add) mo += alOpt('', 'Add your photographs', 'Were you there too? Yours stay yours, credited to you', AL.add);
    row += '<button type="button" class="st-alb" data-st-alpb="more" aria-expanded="false">' + (ic.more || '') + '<span>More</span></button>';
    alSheet.innerHTML = '<div class="st-scard st-alc" role="dialog" aria-modal="true" aria-label="' + esc(w.title || 'This photograph') + ', in the album"><button type="button" class="st-gx" data-st-alx aria-label="Close">' + x + '</button>'
      + '<p class="k">' + esc(AL.title) + '</p><h2 class="st-alt">' + esc(w.title || '') + '</h2>'
      + '<div class="st-alrow">' + row + '</div>'
      + (sh ? '<div class="st-alp" data-st-alp="share" hidden>' + sh + '</div>' : '') + '<div class="st-alp" data-st-alp="more" hidden>' + mo + '</div>'
      + '<form class="st-alf" data-st-alf method="post" hidden></form><p class="st-aldone" data-st-aldone hidden></p>'
      + '<a class="st-alback" href="' + esc(alBack(slug)) + '">Back to the album, at this photograph</a></div>';
    alSheet.hidden = false; root.classList.add('st-sheet-on'); clearTimeout(stillT); root.classList.remove('st-still', 'st-arr');
    var first = alSheet.querySelector('.st-alrow a, .st-alrow button'); if (first) try { first.focus({ preventScroll: true }); } catch (e) { /* */ }
  }
  function alClose() { if (!alSheet || alSheet.hidden) return; alSheet.hidden = true; root.classList.remove('st-sheet-on'); quiet(); var b = root.querySelector('[data-st-alo="' + alSlug + '"]'); if (b) try { b.focus({ preventScroll: true }); } catch (e) { /* */ } }
  // Keep it, That's me, That's a friend: the album's own forms, asked here in place.
  function alForm(kind) {
    var f = alSheet.querySelector('[data-st-alf]'), base = AL.base + '/' + encodeURIComponent(alSlug), h = '';
    alSheet.querySelector('[data-st-aldone]').hidden = true;
    if (kind === 'keep') {
      f.action = base + '/keep'; f.removeAttribute('data-kind');
      h = '<p class="st-alft">Keep it: it hangs in a gallery of your own, yours for good, with its papers; from there it can be printed and sent.</p>' + (AL.signed ? '<p class="st-alft">As ' + esc(AL.as) + '.</p>' : '<label><span>Your name</span><input name="name" maxlength="120" autocomplete="name"></label><label><span>Email</span><input name="email" type="email" required maxlength="160" autocomplete="email" inputmode="email"></label>') + '<p class="st-alfr"><button class="st-algo">Keep it</button><button type="button" class="st-alno" data-st-alfx>Not now</button></p>';
    } else {
      var fr = kind === 'friend'; f.action = ''; f.setAttribute('data-kind', kind);
      h = '<p class="st-alft">' + (fr ? 'Who is it? They are asked by letter, and nothing is linked until they say yes.' : 'You, in this photograph. A letter asks you to confirm; then it is in your Pictures of you.') + '</p>'
        + (fr ? '<label><span>Their name</span><input name="friend_name" required maxlength="120"></label><label><span>Their email</span><input name="friend_email" type="email" required maxlength="160" inputmode="email"></label>' : '<label><span>Your name</span><input name="name" maxlength="120" autocomplete="name"></label><label><span>Your email</span><input name="email" type="email" required maxlength="160" autocomplete="email" inputmode="email"></label>')
        + '<p class="st-alfr"><button class="st-algo">Send</button><button type="button" class="st-alno" data-st-alfx>Not now</button></p><p class="st-alft">Adults only. A photograph is linked to a person only by their own yes; the house never recognises faces.</p>';
    }
    f.innerHTML = h; f.hidden = false; var i = f.querySelector('input'); if (i) setTimeout(function () { try { i.focus(); } catch (e) { /* */ } }, 60);
  }
  function alTag(kind, body) {
    var done = alSheet.querySelector('[data-st-aldone]'), f = alSheet.querySelector('[data-st-alf]'), fr = kind === 'friend', b = new URLSearchParams(body || ''); if (fr) b.set('friend', '1');
    fetch(AL.base + '/' + encodeURIComponent(alSlug) + '/me', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, body: b.toString() })
      .then(function (r) { return r.json(); }).then(function (j) { f.hidden = true; done.hidden = false; done.textContent = j.linked ? 'It is in your Pictures of you.' : j.ok ? (fr ? 'Asked. They will get a letter.' : 'Check your email to confirm.') : 'That did not go through. An email, please.'; if (j.linked && !fr) alMine[alSlug] = 1; })
      .catch(function () { done.hidden = false; done.textContent = 'That did not go through. Try again in a moment.'; });
  }
  if (AL) {
    document.addEventListener('click', function (e) {
      var t = e.target.closest ? e.target : null; if (!t) return;
      var h = t.closest('[data-st-alh]'); if (h) { e.preventDefault(); alHeart(h.getAttribute('data-st-alh')); return; }
      var o = t.closest('[data-st-alo]'); if (o) { e.preventDefault(); alOpen(o.getAttribute('data-st-alo')); return; }
      if (!alSheet || !alSheet.contains(t)) return;
      if (t.closest('[data-st-alx]')) { alClose(); return; }
      var pb = t.closest('[data-st-alpb]'); if (pb) { var k = pb.getAttribute('data-st-alpb'); [].forEach.call(alSheet.querySelectorAll('[data-st-alp]'), function (p) { p.hidden = p.getAttribute('data-st-alp') !== k || !p.hidden; }); [].forEach.call(alSheet.querySelectorAll('[data-st-alpb]'), function (y) { var p = alSheet.querySelector('[data-st-alp="' + y.getAttribute('data-st-alpb') + '"]'); y.setAttribute('aria-expanded', String(!!p && !p.hidden)); }); return; }
      var st = t.closest('[data-st-alstory]'); if (st) { e.preventDefault(); var kd = st.getAttribute('data-st-alstory'), nm = ((items[alSlug] || {}).title || 'photograph').replace(/[^a-z0-9 ]/gi, ''); fetch(AL.base + '/' + encodeURIComponent(alSlug) + '/' + kd + '.jpg', { credentials: 'same-origin' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.blob(); }).then(function (b) { var file = new File([b], nm + ' (' + kd + ').jpg', { type: 'image/jpeg' }); if (navigator.canShare && navigator.canShare({ files: [file] })) return navigator.share({ files: [file] }).catch(function () {}); var a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = file.name; document.body.appendChild(a); a.click(); a.remove(); }).catch(function () { say('That could not be made just now.'); }); return; }
      if (t.closest('[data-st-almsg]')) { e.preventDefault(); var m = AL.msg; if (navigator.share) navigator.share({ title: m.title, text: m.text, url: m.url }).catch(function () {}); else if (navigator.clipboard) navigator.clipboard.writeText(m.url).then(function () { say('The album’s link is copied.'); }, function () { say(m.url, 5000); }); else say(m.url, 5000); return; }
      if (t.closest('[data-st-alkeep]')) { e.preventDefault(); alForm('keep'); return; }
      var tg = t.closest('[data-st-altag]'); if (tg) { e.preventDefault(); var kind = tg.getAttribute('data-st-altag'); if (kind === 'me' && AL.signed) alTag('me', ''); else alForm(kind); return; }
      if (t.closest('[data-st-alfx]')) { alSheet.querySelector('[data-st-alf]').hidden = true; return; }
    });
    document.addEventListener('submit', function (e) { var f = e.target; if (!alSheet || !alSheet.contains(f) || !f.hasAttribute('data-kind')) return; e.preventDefault(); alTag(f.getAttribute('data-kind'), new FormData(f)); f.removeAttribute('data-kind'); });
    // Esc closes the sheet; with nothing open, Esc goes back to the album at this photograph (not to the collection).
    document.addEventListener('keydown', function (e) {
      var tn = e.target && e.target.tagName, typing = tn === 'INPUT' || tn === 'TEXTAREA';
      if (alSheet && !alSheet.hidden) { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); alClose(); } else if (!typing && /^(Arrow\w+|PageUp|PageDown| |[jkhsgclJKHSGCL])$/.test(e.key)) e.stopImmediatePropagation(); return; }
      if (e.key === 'Escape' && !typing && !held && !(Z && Z.on) && !sideOpen && !(sheet && !sheet.hidden)) { e.preventDefault(); e.stopImmediatePropagation(); location.href = alBack(cur); }
    }, true);
  }
  // Full screen where the browser can (31 Oct, Will: "make sure it works full screen in Chrome"): a button in the bar
  // and F; the turn of the screen keeps the work (resnap on fullscreenchange). iPhone browsers have no full screen for
  // a page; there the button stays away and the app on the home screen is the full screen.
  (function () {
    var fb = root.querySelector('[data-st-fs]'); var can = document.fullscreenEnabled || document.webkitFullscreenEnabled; if (!fb || !can) return; fb.hidden = false;
    function on() { return document.fullscreenElement || document.webkitFullscreenElement; }
    function toggle() { try { if (on()) (document.exitFullscreen || document.webkitExitFullscreen).call(document); else { var el = document.documentElement; var p = (el.requestFullscreen || el.webkitRequestFullscreen).call(el, { navigationUI: 'hide' }); if (p && p.catch) p.catch(function () {}); } } catch (e) { /* refused */ } }
    fb.addEventListener('click', toggle);
    addEventListener('keydown', function (e) { if ((e.key === 'f' || e.key === 'F') && !e.metaKey && !e.ctrlKey && !(e.target.closest && e.target.closest('input,textarea'))) toggle(); });
    document.addEventListener('fullscreenchange', function () { fb.setAttribute('aria-pressed', on() ? 'true' : 'false'); var s2 = fb.querySelector('span'); if (s2) s2.textContent = on() ? 'Leave full screen' : 'Full screen'; });
  })();
  function register(w, el) { items[w.slug] = w; order.push(w.slug); seen.push(w.slug); w.el = el; albumActs(w, el); }
  S.items.forEach(function (w) { var el = scroller.querySelector('.st-i[data-slug="' + w.slug + '"]'); if (el) register(w, el); });

  function screenFor(w) {
    var el = document.createElement('section');
    if (w.kind === 'sheet') {
      el.className = 'st-i st-sheet'; el.setAttribute('data-slug', w.slug); el.setAttribute('data-kind', 'sheet');
      el.innerHTML = '<article class="st-sh"><a class="ctc-paper ctc-mini" href="' + esc(w.href) + '">' + (w.film || '') + '</a><p class="k">From the contact sheet</p><h2>' + esc(w.title) + '</h2><p class="st-shby">' + esc(w.maker) + (w.place ? ' · ' + esc(w.place) : '') + (w.day ? ' · ' + esc(w.day) : '') + '</p><a class="st-shgo" href="' + esc(w.href) + '">See the whole roll · ' + w.n + ' frames</a></article>';
      return el;
    }
    if (w.kind === 'record') {
      el.className = 'st-i st-rec'; el.setAttribute('data-slug', w.slug); el.setAttribute('data-kind', 'record');
      el.innerHTML = '<article class="st-rc"><a class="st-rdisc" href="' + esc(w.href) + '"><img src="' + esc(w.img) + '" alt="" loading="lazy"></a><p class="k">From the Listening Room</p><h2>' + esc(w.title) + '</h2><p class="st-rby">' + esc(w.by) + (w.composer ? ' · ' + esc(w.composer) : '') + (w.year ? ' · ' + esc(w.year) : '') + '</p>' + (w.line ? '<p class="st-rline">' + esc(w.line) + '</p>' : '') + '<div class="st-racts"><button type="button" class="st-rplay" data-st-rplay data-src="' + esc(w.url) + '">' + (ic.play || '') + (ic.pause || '') + '<span>Play ' + esc(w.side) + '</span></button><a class="st-rgo" href="' + esc(w.href) + '">Into the room' + (w.n > 1 ? ' · ' + w.n + ' sides' : '') + '</a></div></article>';
      return el;
    }
    if (w.kind === 'text' && w.passage) {
      el.className = 'st-i st-txt st-pas'; el.setAttribute('data-slug', w.slug); el.setAttribute('data-kind', 'text');
      el.innerHTML = '<article class="st-tx"><p class="k">A passage</p><div class="st-txb st-pasb">' + (w.excerpt || []).map(function (p) { return '<p>' + esc(p) + '</p>'; }).join('') + '</div><p class="st-pasrc">— ' + (w.author ? esc(w.author) + ', ' : '') + '<i>' + esc(w.title) + '</i>' + (w.head ? '<span>' + esc(w.head) + '</span>' : '') + '</p><div class="st-pasfoot"><a class="st-bk' + (w.cover ? '' : ' st-bound') + '" href="/read/' + esc(w.book) + '"><img src="' + esc(w.cover || ('/binding/' + encodeURIComponent(w.book) + '.svg')) + '" alt=""><span class="bk3-e"></span></a><div><a class="st-txgo" href="' + esc(w.href) + '">Open the book here</a><p class="st-txacts"><button type="button" data-st-cp title="Keep it in your commonplace book">' + (ic.plus || '') + '<span>Keep</span></button><button type="button" data-st-share title="Send the passage to someone, on its card">' + (ic.share || '') + '<span>Share</span></button></p></div></div></article>';
      return el;
    }
    if (w.kind === 'text') {
      el.className = 'st-i st-txt'; el.setAttribute('data-slug', w.slug); el.setAttribute('data-kind', 'text');
      el.innerHTML = '<a class="st-bk' + (w.cover ? '' : ' st-bound') + '" href="/read/' + esc(w.book) + '"><img src="' + esc(w.cover || ('/binding/' + encodeURIComponent(w.book) + '.svg')) + '" alt=""><span class="bk3-e"></span></a><article class="st-tx"><p class="k">From the shelf</p><h2>' + esc(w.title) + '</h2>' + (w.author ? '<p class="st-txa">' + esc(w.author) + '</p>' : '') + (w.head ? '<p class="st-txh">' + esc(w.head) + '</p>' : '') + '<div class="st-txb">' + (w.excerpt || []).map(function (p) { return '<p>' + esc(p) + '</p>'; }).join('') + '</div><a class="st-txgo" href="' + esc(w.href) + '">Read on' + (w.n ? ' · ' + w.n + ' chapters' : '') + '</a><p class="st-txacts"><button type="button" data-st-keep title="Keep it on your shelf: among your books, to read when you like">' + (ic.plus || '') + '<span>Keep</span></button><button type="button" data-st-share title="Send the book to someone">' + (ic.share || '') + '<span>Share</span></button></p></article>';
      return el;
    }
    el.className = 'st-i'; el.setAttribute('data-slug', w.slug);
    el.innerHTML = '<img class="st-im" src="' + esc(w.img) + '" alt="' + esc(w.title) + '" draggable="false" decoding="async" loading="lazy"' + (w.width && w.height ? ' width="' + w.width + '" height="' + w.height + '"' : '') + '>'
      + '<div class="st-plate"><a class="st-by" href="' + (w.artist ? esc(w.artist.href) + '"' : '/wander?maker=' + esc(w.makerSlug) + '&at=' + esc(w.slug) + '" data-st-maker') + '>' + esc(w.maker) + '</a>' + (w.life && (w.life.years || w.life.atWork || w.life.verified) ? '<span class="st-life">' + (w.life.years ? '<i>' + esc(w.life.years) + '</i>' : '') + (w.life.atWork ? '<b class="lfl-w" title="Put up new work in the last month">at work</b>' : '') + (w.life.verified ? '<b class="lfl-v" title="A real person, checked">Verified</b>' : '') + '</span>' : '') + '<a class="st-t" href="/m/' + esc(w.makerSlug) + '/' + esc(w.slug) + '?from=wander">' + esc(w.title) + '</a><span class="st-k">' + (w.place ? '<a href="/wander?q=' + encodeURIComponent(w.place) + '">' + esc(w.place) + '</a>' : '') + (w.place && w.year ? ' · ' : '') + esc(w.year || '') + '</span><a class="st-tog" href="/m/' + esc(w.makerSlug) + '/' + esc(w.slug) + '?from=wander" title="Watermark: the asset under the picture; its number, its terms, its papers, the licence to use it"><b>' + (ic.wave || '') + 'Wander</b><span>' + (ic.eye || '') + 'Watermark</span></a></div>'
      + '<button type="button" class="st-eye" data-st-about="record" aria-label="The Watermark: the asset, its number, its terms">' + (ic.eye || '') + '</button>'
      + '<nav class="st-rail" aria-label="Acts">'
      + '<button type="button" class="st-b" data-st-hat aria-pressed="' + (w.hat && w.hat.mine ? 'true' : 'false') + '" title="Hat: a nod, I saw it. Free, as many as you like.">' + ic.hat + '<span data-st-hat-n>Hat</span></button>'
      + '<button type="button" class="st-b st-bv" data-st-bravo aria-pressed="' + (w.bravo && w.bravo.mine ? 'true' : 'false') + '" title="Bravo: it floored me. Three a month.">' + (ic.bravo || '') + '<span>Bravo</span></button>'
      + '<button type="button" class="st-b" data-st-hang title="Save it to a wall of yours, like a pin. Find it again in Yours. Hold to choose a folder.">' + ic.hang + '<span>Save</span></button>'
      + '<button type="button" class="st-b" data-st-share title="Send it to someone. It opens for them on its own, with your name and a line from you.">' + ic.share + '<span>Send</span></button>'
      + '<a class="st-b st-study" data-st-easel href="/easel/' + esc(w.slug) + '?back=' + encodeURIComponent('/wander?' + (set && /^(delivery|album):/.test(set.key || '') ? 'in=' + encodeURIComponent(set.key) + '&' : '') + 'at=' + w.slug) + (set && /^(delivery|album):/.test(set.key || '') && set.via ? '&token=' + encodeURIComponent(set.via) : '') + '" title="Study it: the work large on the easel, with values, notan, squint, a grid and a timer.">' + (ic.easel || '') + '<span>Study</span></a>'
      + '<button type="button" class="st-b st-moreb" data-st-more aria-expanded="false" aria-label="More">' + (ic.more || '') + '<span>More</span></button>'
      + '<div class="st-more" data-st-morebox hidden>'
      + (w.slug && String(w.slug).indexOf(':') < 0 ? '<a class="st-b" href="/w/' + esc(w.slug) + '/frame" title="Frame a detail: the part you love, kept with its own address">' + (ic.look || ic.page || '') + '<span>Frame</span></a>' + '<button type="button" class="st-b" data-note="' + esc(w.slug) + '" title="Keep a thought: write a line, or say it aloud.">' + (ic.pencil || ic.page || '') + '<span>Note</span></button>' : '')
      + (w.sheet ? '<a class="st-b" data-st-sheet href="' + esc(w.sheet.href) + '?back=' + encodeURIComponent('/wander?at=' + w.slug) + '" title="The contact sheet: every frame around this one, as it was shot.">' + (ic.page || '') + '<span>Contact sheet</span></a>' : '')
      + '<a class="st-b" data-st-record href="/m/' + esc(w.makerSlug) + '/' + esc(w.slug) + '?from=wander" title="Watermark: the record under the picture; the guide, the papers, the prices, the provenance.">' + (ic.page || '') + '<span>Watermark</span></a>'
      + (w.guide ? '<button type="button" class="st-b" data-st-guide title="Look closer: what to see in it, read by Al.">' + ic.guide + '<span>Look closer</span></button>' : '')
      + '<button type="button" class="st-b" data-st-card title="A thank-you card to the maker, from 99¢.">' + ic.card + '<span>Thank</span></button><button type="button" class="st-b" data-st-settings title="Sit a while: each work held a minute and a half, the guide read, quiet music.">' + (ic.settings || '') + '<span>Sit</span></button></div>'
      + (w.held ? '<span class="st-b st-held">' + ic.collect + '<span>Yours</span></span>' : w.collect ? '<button type="button" class="st-b st-buy" data-st-buy data-url="' + esc(w.collect.url) + '" data-pocket="' + (w.collect.pocket ? 1 : 0) + '" title="Collect it: yours to keep, numbered, with the papers. ' + esc(w.collect.price) + '.">' + ic.collect + '<span>Collect<b>' + esc(w.collect.price) + '</b></span><em>Yours to keep</em></button>' : w.printOpen ? '<a class="st-b st-buy st-print" href="' + esc(w.printOpen.url) + '" title="Print it: archival pigment on cotton paper, sent to your door. From ' + esc(w.printOpen.from) + '.">' + (ic.hang || '') + '<span>Print it<b>from ' + esc(w.printOpen.from) + '</b></span></a>' : '')
      + '</nav>'
      + '<div class="st-hat-fly" aria-hidden="true">' + ic.hat + '</div>';
    try { var im0 = el.querySelector('.st-im'); if (window.WMTrue && im0) { WMTrue.cap(im0); im0.addEventListener('load', function () { WMTrue.cap(im0); }, { once: true }); } } catch (e) { /* true size */ }
    return el;
  }
  // The pack (Will, 23 Oct: "you need to be able to wander in the subway", like Spotify; "lost connection, restored
  // connection", so people feel their work is always there). Forty works are kept on this phone: their records in
  // localStorage, their pictures in the app's cache, warmed one at a time while the signal is good. When the feed cannot
  // be reached the next screens come from the pack, and the room says so once; when the house answers again it says that too.
  var PACK_N = 40, pack = [], packing = false, offline = false, packedAt = 0;
  try { var pk0 = JSON.parse(localStorage.getItem('wm_pack') || '{}'); pack = pk0.items || []; packedAt = pk0.at || 0; } catch (e) { pack = []; }
  function strip(w) { var o = {}; for (var k in w) if (k !== 'el' && k !== 'pre' && Object.prototype.hasOwnProperty.call(w, k)) o[k] = w[k]; return o; }
  function savePack() { try { localStorage.setItem('wm_pack', JSON.stringify({ at: Date.now(), items: pack.slice(0, PACK_N) })); } catch (e) { /* full */ } }
  function warm(i) { var w = pack[i]; if (!w) return; if (!w.img) { warm(i + 1); return; } fetch(w.img, { credentials: 'same-origin' }).catch(function () {}).then(function () { setTimeout(function () { warm(i + 1); }, 900); }); }
  function packUp() {
    if (packing || q || maker || set || !navigator.onLine) return; if (pack.length >= PACK_N && Date.now() - packedAt < 6 * 3600000) { warm(0); return; }
    packing = true;
    fetch('/api/stroll?n=' + PACK_N + '&seen=').then(function (r) { return r.json(); }).then(function (j) { var list = (j && j.items) || []; if (!list.length) return; pack = list.map(strip); packedAt = Date.now(); savePack(); warm(0); }).catch(function () {}).then(function () { packing = false; });
  }
  function fromPack(n) { var out = []; for (var i = 0; i < pack.length && out.length < n; i++) if (!items[pack[i].slug]) out.push(pack[i]); return out; }
  function lost() { if (offline) return; offline = true; say(pack.length ? 'No connection. Wandering what you brought with you.' : 'No connection. The house will be back.', 3200); }
  function found() { if (!offline) return; offline = false; say('Connected again.', 2000); if (!done) more(); }
  addEventListener('online', found); addEventListener('offline', lost);
  var hadNet = false;
  // More, before the visitor reaches the end.
  function more() {
    if (loading || done) return; loading = true; if (window.WMWave && (!cur || order.indexOf(cur) >= order.length - 2)) WMWave.show(); // fetched early and quietly; the wave only when you have reached the end
    fetch('/api/stroll?n=8&q=' + encodeURIComponent(q) + '&maker=' + encodeURIComponent(maker) + (set ? '&in=' + encodeURIComponent(set.key) : '') + '&seen=' + encodeURIComponent(seen.slice(-300).join(','))).then(function (r) { if (!r.ok) throw new Error('no feed'); return r.json(); }).then(function (j) {
      if (hadNet) found(); hadNet = true;
      var list = (j && j.items) || [];
      if (set && (j.end || !list.length)) { done = true; setTimeout(function () { var e = document.createElement('section'); e.className = 'st-i st-none st-end'; var by = AL && AL.by ? '<p class="st-endby">Photographs by ' + (AL.by.href ? '<a href="' + esc(AL.by.href) + '">' + esc(AL.by.name) + '</a>' : esc(AL.by.name)) + '</p><a href="' + esc(AL.by.ask) + '">Ask ' + esc(AL.by.first) + ' to photograph your night</a>' : ''; /* (#203) the album's photographer, at the end of its walk */
        e.innerHTML = '<p>That is all of ' + esc(set.label.replace(/^The /, 'the ')) + '.</p>' + by + (AL && AL.guests ? '<a href="' + esc(AL.guests) + '">From the guests</a>' : '') + '<a href="' + esc(set.href) + '">Back to it</a><a href="/wander">Wander everything</a>'; scroller.appendChild(e); }, 0); }
      else if (!list.length) { done = true; return; }
      list.forEach(function (w) { if (items[w.slug]) return; var el = screenFor(w); scroller.appendChild(el); register(w, el); io.observe(el); });
      if (cur) prefetch(order.indexOf(cur));
      if (!packing && !pack.length) setTimeout(packUp, 1500);
    }).catch(function () {
      // The house cannot be reached: the pack, if there is one.
      if (!set) { var list = fromPack(8); lost(); list.forEach(function (w) { var el = screenFor(w); scroller.appendChild(el); register(w, el); io.observe(el); }); }
    }).then(function () { loading = false; if (window.WMWave) WMWave.hide(); });
  }
  // Opened with no signal (the room itself kept by the app): what hangs comes from the pack.
  if (!navigator.onLine && pack.length && !set) { var open0 = fromPack(8); if (open0.length) { scroller.querySelectorAll('.st-i').forEach(function (el) { el.remove(); }); items = {}; order = []; seen = []; open0.forEach(function (w) { var el = screenFor(w); scroller.appendChild(el); register(w, el); }); lost(); } }
  setTimeout(packUp, 8000);
  // Which photograph is before you now; the one before it is told to the house.
  function stood(slug, s) { if (!slug || s < 2 || /^[trc]:/.test(slug)) return; try { navigator.sendBeacon('/w/' + slug + '/stood', JSON.stringify({ v: V, s: s })); } catch (e) {} }
  // The next ones are ready before you move (Will, 9 Nov: lightning fast): the screen's own picture is fetched and
  // decoded ahead, the next two first, then two more and the one behind, so a swipe lands on pixels, never a wait.
  var SAVE = false; try { SAVE = !!(navigator.connection && navigator.connection.saveData); } catch (e) {}
  function ready(w, pri) {
    if (!w || !w.el || w.pre) return; var im = w.el.querySelector('.st-im'); if (!im) { if (w.img) { w.pre = new Image(); w.pre.src = w.img; } return; }
    w.pre = im; try { im.loading = 'eager'; if (pri) im.fetchPriority = pri; } catch (e) {}
    var dec = function () { try { if (im.decode) im.decode().catch(function () {}); } catch (e) {} };
    if (im.complete && im.naturalWidth) dec(); else im.addEventListener('load', dec, { once: true });
  }
  function prefetch(i) { var ahead = SAVE ? 1 : 4; for (var k = 1; k <= ahead; k++) ready(items[order[i + k]], k <= 2 ? 'high' : 'low'); if (!SAVE && i > 0) ready(items[order[i - 1]], 'low'); }
  // Turning the phone (Will, 18 Oct: a horizontal photograph should be enjoyed sideways, full screen; Instagram gets
  // this wrong). The screen's height changes under the scroll, so the snap would land on a neighbour: through the
  // turn the current work is held in place, and landscape is its own presentation (the picture alone, edge to edge).
  // The work held through a turn is taken the instant the screen starts to change (the resize steps run before the
  // observer's), never after a debounce, by when the observer had already moved to a neighbour (31 Oct).
  var turning = false, turnT = null, keep = null;
  function hold() { if (!turning) keep = cur; turning = true; clearTimeout(turnT); }
  function resnap() {
    var w = items[keep || cur]; if (!w || !w.el) { turning = false; return; }
    if (keep && keep !== cur) cur = keep;
    turning = true; clearTimeout(turnT);
    scroller.style.scrollSnapType = 'none'; scroller.scrollTop = w.el.offsetTop;
    requestAnimationFrame(function () { scroller.scrollTop = w.el.offsetTop; scroller.style.scrollSnapType = ''; turnT = setTimeout(function () { scroller.scrollTop = w.el.offsetTop; turning = false; keep = null; }, 320); });
    var land = innerWidth > innerHeight; root.classList.toggle('st-land', land);
    if (land && TOUCH) { root.classList.add('st-arr'); clearTimeout(stillT); }
  }
  var rsT = null; addEventListener('resize', function () { hold(); clearTimeout(rsT); rsT = setTimeout(resnap, 60); }); addEventListener('orientationchange', function () { hold(); setTimeout(resnap, 120); setTimeout(resnap, 420); }); if (window.visualViewport) visualViewport.addEventListener('resize', function () { hold(); clearTimeout(rsT); rsT = setTimeout(resnap, 60); });
  if (screen.orientation && screen.orientation.addEventListener) screen.orientation.addEventListener('change', function () { hold(); setTimeout(resnap, 100); }); document.addEventListener('fullscreenchange', function () { hold(); setTimeout(resnap, 80); setTimeout(resnap, 400); });
  root.classList.toggle('st-land', innerWidth > innerHeight);
  var io = new IntersectionObserver(function (es) {
    es.forEach(function (e) {
      if (turning) return;
      if (!e.isIntersecting || e.intersectionRatio < 0.6) return;
      var slug = e.target.getAttribute('data-slug'); if (slug === cur) return;
      if (cur) stood(cur, Math.round((Date.now() - since) / 1000));
      if (Z.on) zEnd(false);
      cur = slug; since = Date.now();
      var i = order.indexOf(slug); prefetch(i); if (i >= order.length - 6) more();
      try { if (OPEN) sessionStorage.setItem('wm_open', slug); else sessionStorage.removeItem('wm_open'); } catch (x) {}
      try { history.replaceState(null, '', '/wander?at=' + slug + (set ? '&in=' + encodeURIComponent(set.key) : '') + (q ? '&q=' + encodeURIComponent(q) : '') + (maker ? '&maker=' + encodeURIComponent(maker) : '')); } catch (x) {}
      if (AL) [].forEach.call(root.querySelectorAll('.st-top .st-set, .st-top [data-st-close]'), function (b) { b.setAttribute('href', alBack(slug)); }); // back to the album lands at this photograph
      stopGuide(true); if (guideOn && items[slug] && items[slug].guide) setTimeout(function () { if (cur === slug) guide(items[slug], true); }, 500);
      arrive(slug);
    });
  }, { root: scroller, threshold: [0.6] });
  order.forEach(function (s) { io.observe(items[s].el); });
  if (order.length < 6) more();
  addEventListener('pagehide', function () { if (cur) stood(cur, Math.round((Date.now() - since) / 1000)); });

  // The acts.
  // Hat vs Bravo, said once (Will, 19 Oct: people keep asking): the first time either is pressed, one line.
  function hatOrBravoTold() { try { if (localStorage.getItem('wm_hb_told')) return true; localStorage.setItem('wm_hb_told', '1'); } catch (e) {} sayHold = Date.now() + 5200; say('A hat is a nod: I saw it. Bravo is a shout: it floored me. Hats are free; three bravos a month.', 5200); return false; }
  function hat(w, fly) {
    hatOrBravoTold();
    var b = w.el.querySelector('[data-st-hat]'), n = w.el.querySelector('[data-st-hat-n]');
    if (fly) { var f = w.el.querySelector('.st-hat-fly'); f.classList.remove('go'); void f.offsetWidth; f.classList.add('go'); try { navigator.vibrate && navigator.vibrate(12); } catch (x) {} }
    if (fly && w.hat && w.hat.mine) return; // a double-tap never takes a hat back
    fetch('/w/' + w.slug + '/applaud', { method: 'POST', headers: { accept: 'application/json' } }).then(function (r) { return r.json(); }).then(function (j) {
      if (!j || !j.ok) return; w.hat = { n: j.n, mine: !!j.mine }; b.setAttribute('aria-pressed', j.mine ? 'true' : 'false'); // no numbers on the wall
    }).catch(function () {});
  }
  // Bravo: the standing ovation, a few a month. Gold flecks from the button, the phone answers, the maker is told.
  function bravo(w, b) {
    hatOrBravoTold();
    var was = b.getAttribute('aria-pressed') === 'true';
    if (!was) {
      try { navigator.vibrate && navigator.vibrate([14, 50, 14, 50, 40]); } catch (x) {}
      if (!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) {
        var r = b.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, fx = document.createElement('div'); fx.className = 'bv-fx'; document.body.appendChild(fx);
        for (var i = 0; i < 30; i++) { var p = document.createElement('i'), a = Math.random() * Math.PI * 2, d = 60 + Math.random() * 140; p.style.left = cx + 'px'; p.style.top = cy + 'px'; p.style.background = ['#c9a45c', '#e8d29a', '#b38a3e', '#f4ead0', '#fff'][i % 5]; p.style.setProperty('--x', Math.cos(a) * d + 'px'); p.style.setProperty('--y', (Math.sin(a) * d - 60) + 'px'); p.style.setProperty('--r', (Math.random() * 720 - 360) + 'deg'); fx.appendChild(p); }
        var wd = document.createElement('b'); wd.textContent = 'Bravo!'; wd.style.left = (innerWidth / 2) + 'px'; wd.style.top = (innerHeight / 2) + 'px'; fx.appendChild(wd);
        setTimeout(function () { fx.remove(); }, 1700);
      }
    }
    b.setAttribute('aria-pressed', was ? 'false' : 'true');
    fetch('/w/' + w.slug + '/bravo', { method: 'POST', headers: { accept: 'application/json' } }).then(function (r) { return r.json(); }).then(function (j) {
      if (j && j.spent) { b.setAttribute('aria-pressed', 'false'); say('Your ' + (j.of || 3) + ' bravos this month are given.'); return; }
      if (!j || !j.ok) { b.setAttribute('aria-pressed', was ? 'true' : 'false'); return; }
      w.bravo = { mine: !!j.on }; b.setAttribute('aria-pressed', j.on ? 'true' : 'false');
      if (j.on) say(j.left ? 'Bravo. The maker is told. ' + j.left + ' left this month.' : 'Bravo. The maker is told. Your last this month.');
    }).catch(function () { b.setAttribute('aria-pressed', was ? 'true' : 'false'); });
  }
  // Save (#250): one press saves, as it did (the work goes on the wall "From my wandering"). The confirmation that
  // follows can be pressed, and so can Save again while it shows, and Save can be held: each opens the person's
  // folders for this work, with a place to name a new one. The sheet hangs on `body`, above the house's tab bar.
  var fldSheet = null, fldW = null, fldHeld = false, fldT = null, fldUp = '', fldAt = 0, fldLift = 0;
  function fldOffer(w) {
    var first = false; try { first = !localStorage.getItem('wm_save_told'); localStorage.setItem('wm_save_told', '1'); } catch (x) { /* private mode */ }
    say(first ? 'Saved. Find it again in Yours, any time.' : 'Saved.', 6000);
    if (toast.textContent.indexOf('Saved.') !== 0) return; // another word is holding the line
    var b = document.createElement('button'); b.type = 'button'; b.className = 'st-fldgo'; b.textContent = 'Add to a folder';
    b.addEventListener('click', function (e) { e.stopPropagation(); fldOpen(w); });
    toast.appendChild(document.createTextNode(' ')); toast.appendChild(b); fldUp = w.slug;
    setTimeout(function () { if (fldUp === w.slug) fldUp = ''; }, 6000);
  }
  function hang(w) {
    fetch('/hang/add', { method: 'post', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, body: 'work=' + encodeURIComponent(w.slug) + '&hang=wander&title=From+my+wandering&json=1' })
      .then(function (r) { return r.json(); }).then(function (j) { if (j && j.ok) fldOffer(w); else say('Could not save it just now.'); }).catch(function () { say('Could not save it just now.'); });
  }
  function fldSay(m) { var p = fldSheet && fldSheet.querySelector('[data-st-fldmsg]'); if (p) p.textContent = m || ''; }
  function fldDraw(list, focusId) {
    var box = fldSheet.querySelector('[data-st-fldl]'); if (!box) return; var h = '';
    for (var k = 0; k < list.length; k++) { var f = list[k]; h += '<button type="button" class="st-alo2 st-fldo" data-st-fld="' + f.id + '" aria-pressed="' + (f.has ? 'true' : 'false') + '"><b>' + esc(f.name) + '</b><i>' + f.n + (f.n === 1 ? ' work' : ' works') + (f.has ? ' · this one is in it' : '') + '</i></button>'; }
    box.innerHTML = h || '<p class="st-fldnone">No folders yet. Name one below.</p>';
    var to = focusId ? box.querySelector('[data-st-fld="' + focusId + '"]') : null; if (to) try { to.focus({ preventScroll: true }); } catch (e) { /* */ }
  }
  function fldPost(url, body, then) {
    fetch(url, { method: 'post', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, body: body + '&json=1' })
      .then(function (r) { return r.json(); }).then(function (j) { if (j && j.ok) then(j); else fldSay(j && j.why === 'many' ? 'That is as many folders as one person can keep here.' : j && j.why === 'full' ? 'That folder is full.' : j && j.why === 'name' ? 'Give it a name.' : 'Could not do that just now.'); })
      .catch(function () { fldSay('Could not do that just now.'); });
  }
  function fldOpen(w) {
    var x = (root.querySelector('template[data-ic="close"]') || {}).innerHTML || '×';
    if (!fldSheet) {
      fldSheet = document.createElement('div'); fldSheet.className = 'st-sheet st-als st-flds'; fldSheet.hidden = true; document.body.appendChild(fldSheet);
      fldSheet.addEventListener('click', function (e) {
        if (Date.now() - fldAt < 700) return; // the finger that held Save open lifts over the sheet (its × sits under Save on a phone): not a press on it
        if (e.target === fldSheet) return fldClose();
        if (e.target.closest && e.target.closest('[data-st-fldx]')) return fldClose();
        var o = e.target.closest && e.target.closest('[data-st-fld]'); if (!o || !fldW) return;
        var id = o.getAttribute('data-st-fld'), was = o.getAttribute('aria-pressed') === 'true', name = (o.querySelector('b') || {}).textContent || 'the folder';
        if (was) fldPost('/yours/folder/' + id + '/take', 'work=' + encodeURIComponent(fldW.slug), function (j) { fldDraw(j.folders || [], id); fldSay('Taken out of ' + name + '. It stays saved.'); });
        else fldPost('/yours/folders/add', 'work=' + encodeURIComponent(fldW.slug) + '&folder=' + id, function (j) { fldDraw(j.folders || [], id); fldSay('Added to ' + name + '.'); });
      });
      fldSheet.addEventListener('submit', function (e) {
        e.preventDefault(); if (!fldW) return; var inp = fldSheet.querySelector('[data-st-fldname]'), name = (inp.value || '').replace(/\s+/g, ' ').trim(); if (!name) { fldSay('Give it a name.'); inp.focus(); return; }
        fldPost('/yours/folders/add', 'work=' + encodeURIComponent(fldW.slug) + '&name=' + encodeURIComponent(name), function (j) { inp.value = ''; fldDraw(j.folders || [], j.folder && j.folder.id); fldSay('Added to ' + ((j.folder && j.folder.name) || name) + '.'); });
      });
      // The sheet is a dialog: Escape closes it, Tab stays inside it, and the wall's keys do not move under it.
      document.addEventListener('keydown', function (e) {
        if (!fldSheet || fldSheet.hidden) return;
        if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); fldClose(); return; }
        if (e.key === 'Tab') { var f = fldSheet.querySelectorAll('button, input, a[href]'); if (f.length) { var a = f[0], z = f[f.length - 1]; if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } else if (!fldSheet.contains(document.activeElement)) { e.preventDefault(); a.focus(); } } return; }
        e.stopImmediatePropagation();
      }, true);
    }
    fldW = w; fldUp = ''; fldAt = 0;
    fldSheet.innerHTML = '<div class="st-scard st-alc st-fldc" role="dialog" aria-modal="true" aria-label="Add to a folder"><button type="button" class="st-gx" data-st-fldx aria-label="Close">' + x + '</button>'
      + '<p class="k">Private to you</p><h2 class="st-alt">Add to a folder</h2>'
      + '<div class="st-fldl" data-st-fldl><p class="st-fldnone">One moment.</p></div>'
      + '<form class="st-fldn" data-st-fldn><label for="st-fldname">New folder</label><div><input id="st-fldname" data-st-fldname name="name" maxlength="60" autocomplete="off" enterkeyhint="done" placeholder="A name"><button type="submit">Add</button></div></form>'
      + '<p class="st-fldmsg" data-st-fldmsg role="status"></p>'
      + '<a class="st-alback" href="/yours?k=folders">Your folders, in You</a></div>';
    fldSheet.hidden = false; root.classList.add('st-sheet-on'); clearTimeout(stillT); root.classList.remove('st-still', 'st-arr');
    try { fldSheet.querySelector('[data-st-fldx]').focus({ preventScroll: true }); } catch (e) { /* */ }
    fetch('/api/folders?work=' + encodeURIComponent(w.slug), { headers: { accept: 'application/json' } }).then(function (r) { return r.json(); }).then(function (j) { if (fldW !== w) return; var l = (j && j.folders) || []; fldDraw(l); if (!l.length) try { fldSheet.querySelector('[data-st-fldname]').focus({ preventScroll: true }); } catch (e) { /* */ } }).catch(function () { fldDraw([]); });
  }
  function fldClose() {
    if (!fldSheet || fldSheet.hidden) return; fldSheet.hidden = true; root.classList.remove('st-sheet-on'); quiet();
    var it = fldW && root.querySelector('.st-i[data-slug="' + (window.CSS && CSS.escape ? CSS.escape(fldW.slug) : fldW.slug) + '"] [data-st-hang]'); if (it) try { it.focus({ preventScroll: true }); } catch (e) { /* */ }
  }
  // Held: half a second on Save opens the folders, and the press that ends the hold saves nothing by itself.
  // (28 Nov) The browser has a long press of its own at about the same half second: it can cancel the pointer before
  // this timer, and the folders never opened (next's walk, one run in two). So: the timer is a little shorter; a cancelled
  // pointer does not stop it (only a lift or a real move does); and the browser's own long press (contextmenu) opens the
  // folders itself.
  var fldX = 0, fldY = 0, fldFor = null;
  function fldHold(w) { if (fldHeld) return; fldHeld = true; clearTimeout(fldT); try { navigator.vibrate && navigator.vibrate(12); } catch (x) { /* */ } fldOpen(w); fldAt = Date.now(); }
  root.addEventListener('pointerdown', function (e) {
    var b = e.target.closest && e.target.closest('[data-st-hang]'); if (!b) return; var it = b.closest('.st-i'), w = it && items[it.getAttribute('data-slug')]; if (!w) return;
    fldHeld = false; fldFor = w; fldX = e.clientX; fldY = e.clientY; clearTimeout(fldT); fldT = setTimeout(function () { fldHold(w); }, 450);
  });
  root.addEventListener('pointermove', function (e) { if (fldFor && !fldHeld && (Math.abs(e.clientX - fldX) > 12 || Math.abs(e.clientY - fldY) > 12)) { clearTimeout(fldT); fldFor = null; } }, true);
  ['pointerup', 'pointerleave'].forEach(function (t) { root.addEventListener(t, function () { clearTimeout(fldT); fldFor = null; if (fldHeld) { fldHeld = false; fldLift = Date.now(); } }, true); });
  root.addEventListener('pointercancel', function () { if (fldHeld) { fldHeld = false; fldLift = Date.now(); } }, true);
  root.addEventListener('contextmenu', function (e) { var b = e.target.closest && e.target.closest('[data-st-hang]'); if (!b) return; e.preventDefault(); var it = b.closest('.st-i'), w = it && items[it.getAttribute('data-slug')]; if (w && !fldHeld && !(Date.now() - fldAt < 800)) fldHold(w); });
  function checkout(w) { var f = document.createElement('form'); f.method = 'post'; f.action = w.collect.url + '?back=' + encodeURIComponent('/wander?at=' + w.slug); f.innerHTML = '<input type="hidden" name="use" value="social">'; document.body.appendChild(f); f.submit(); }
  function buy(w, b) {
    if (!w.collect) return;
    if (b.getAttribute('data-pocket') !== '1') return checkout(w);
    b.disabled = true;
    fetch(w.collect.url, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, body: 'use=social&from=pocket&json=1' }).then(function (r) { return r.json(); }).then(function (j) {
      if (j && j.ok) { w.held = true; var s = document.createElement('span'); s.className = 'st-b st-held'; s.innerHTML = ic.collect + '<span>Yours</span>'; b.replaceWith(s); say('Yours.' + (j.no ? ' No. ' + j.no : '')); }
      else checkout(w);
    }).catch(function () { checkout(w); });
  }
  // The guide: a sheet with the text, read in the house voice.
  var sheet = root.querySelector('[data-st-guide-sheet]'), gt = root.querySelector('[data-st-gt]'), gby = root.querySelector('[data-st-gby]'), audio = null, Sy = null /* the browser's synthetic voice is never used (Will, 20 Oct); the house's recording or nothing */;
  function stopGuide(keepSheet) { if (audio) { audio.pause(); audio = null; } if (Sy) Sy.cancel(); if (!keepSheet) sheet.hidden = true; else sheet.hidden = true; }
  function guide(w, quiet) {
    if (!w.guide) return;
    gt.innerHTML = w.guide.split(/\n{2,}/).map(function (p) { return '<p>' + esc(p) + '</p>'; }).join('');
    gby.innerHTML = esc(w.approved ? 'Written with AI, approved by the maker.' : 'Written by AI from the photograph and its record.') + (w.study ? ' <a class="st-gmore" href="/m/' + esc(w.makerSlug) + '/' + esc(w.slug) + '#study">Go further: what to look for, the history, the artists, what to read</a>' : '');
    if (!quiet) sheet.hidden = false;
    if (w.audio) { audio = new Audio(w.audio + (!quiet && /\/closer\//.test(w.audio) ? '?play=1' : '')); audio.onerror = function () { audio = null; speak(w); }; var p = audio.play(); if (p && p.catch) p.catch(function () { audio = null; speak(w); }); }
    else speak(w);
  }
  function speak(w) { if (!Sy) return; Sy.cancel(); w.guide.split(/\n{2,}/).forEach(function (t) { var u = new SpeechSynthesisUtterance(t); u.rate = 0.94; Sy.speak(u); }); }
  root.querySelector('[data-st-gx]').addEventListener('click', stopGuide);
  sheet.addEventListener('click', function (e) { if (e.target === sheet) stopGuide(); });
  // A card for the maker: 99 cents from the pocket in one tap; else the card page with every amount.
  function card(w) {
    // From an album (a delivery), the card carries the album's token so a kept-back photograph may be thanked for, and
    // the card page is the album's own.
    var via = S.set && S.set.via ? S.set.via : '', home = via ? '/deliver/' + via + '#thanks' : '/w/' + w.slug + '/thanks';
    fetch('/w/' + w.slug + '/thanks', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, body: 'amount=99&json=1' + (via ? '&via=' + encodeURIComponent(via) : '') }).then(function (r) { return r.json(); }).then(function (j) {
      if (j && j.ok) { say('A card sent to ' + w.maker.split(' ')[0] + ', 99\u00a2.'); try { navigator.vibrate && navigator.vibrate(12); } catch (x) {} }
      else location.href = (j && j.go) || home;
    }).catch(function () { location.href = home; });
  }
  function keepBook(w, b) {
    fetch('/read/' + encodeURIComponent(w.book) + '/shelf', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'status=want&json=1', credentials: 'same-origin' }).then(function (r) {
      if (r.redirected || r.status === 401) { location.href = '/signin?next=' + encodeURIComponent('/read/' + w.book + '?keep=1') + '&why=shelf'; return null; } return r.json();
    }).then(function (j) { if (!j) return; if (j.ok) { b.setAttribute('aria-pressed', 'true'); b.querySelector('span').textContent = 'On your shelf'; say('On your shelf. Read it when you like.'); } }).catch(function () { location.href = '/read/' + w.book + '?keep=1'; });
  }
  function keepPassage(w, b) {
    fetch('/commonplace/keep', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, body: 'json=1&book=' + encodeURIComponent(w.book) + '&c=' + (w.c || 0) + '&p=' + (w.p || 0), credentials: 'same-origin' }).then(function (r) {
      if (r.status === 401) { location.href = '/signin?next=' + encodeURIComponent('/wander?in=shelf') + '&why=commonplace'; return null; } return r.json();
    }).then(function (j) { if (!j) return; if (j.ok) { b.setAttribute('aria-pressed', 'true'); b.querySelector('span').textContent = 'Kept'; say('Copied into your commonplace book' + (j.n ? ' · ' + j.n + ' passage' + (j.n === 1 ? '' : 's') : '') + '.'); } }).catch(function () {});
  }
  function share(w) {
    if (w.kind === 'text' && w.passage) {
      var pu = location.origin + w.href, pt = '“' + (w.excerpt && w.excerpt[0] ? w.excerpt[0].slice(0, 200) : '') + '” — ' + (w.author ? w.author + ', ' : '') + w.title;
      if (navigator.share) navigator.share({ title: w.title, text: pt, url: pu }).catch(function () {});
      else if (navigator.clipboard) navigator.clipboard.writeText(pu).then(function () { say('Link copied. It opens the book at the passage.'); });
      return;
    }
    if (w.kind === 'text') {
      var bu = location.origin + '/read/' + encodeURIComponent(w.book) + (w.c ? '?c=' + w.c : ''), bt = w.title + (w.author ? ', by ' + w.author : '') + '. Read it in the house, free, and keep it on your shelf.';
      if (navigator.share) navigator.share({ title: w.title, text: bt, url: bu }).catch(function () {});
      else if (navigator.clipboard) navigator.clipboard.writeText(bu).then(function () { say('Link copied. It opens on the book.'); });
      return;
    }
    // Sent (5 Nov): the sheet takes a line, the link opens for them on the picture alone with your name.
    if (window.WMSend) return window.WMSend.open({ slug: w.slug, title: w.title, by: w.maker, img: w.img });
  }
  scroller.addEventListener('click', function (e) {
    var it = e.target.closest('.st-i'); if (!it) return; var w = items[it.getAttribute('data-slug')]; if (!w) return;
    var b = e.target.closest('button');
    if (!b) { if (e.target.closest('.st-plate')) return; return; }
    e.preventDefault();
    if (b.hasAttribute('data-st-hat')) hat(w, false);
    else if (b.hasAttribute('data-st-bravo')) bravo(w, b);
    else if (b.hasAttribute('data-st-hang')) { if (Date.now() - fldLift < 400) fldLift = 0; else if (fldUp === w.slug) fldOpen(w); else hang(w); }
    else if (b.hasAttribute('data-st-buy')) buy(w, b);
    else if (b.hasAttribute('data-st-guide')) guide(w);
    else if (b.hasAttribute('data-st-card')) card(w);
    else if (b.hasAttribute('data-st-share')) share(w);
    else if (b.hasAttribute('data-st-keep')) keepBook(w, b);
    else if (b.hasAttribute('data-st-cp')) keepPassage(w, b);
  });
  // The first Save explains itself once (24 Oct), in the confirmation itself since #250 (fldOffer).
  // A tap rests or calls the chrome; a double-tap zooms in on the spot, as in every photo app (24 Oct, Will: zooming
  // was not happening; the double-tap had been the hat, so a pinch's two lifts read as one). The hat is on the rail.
  var lastTap = 0, tapT = null, tapX = 0, tapY = 0;
  scroller.addEventListener('pointerup', function (e) {
    if (e.pointerType === 'touch' && Date.now() - Z.at < 400) return; // the end of a pinch or a pan is not a tap
    if (Z.dragged && Date.now() - Z.dragged < 300) return; // the end of a drag with the mouse is not a click
    if (e.target.closest('button, a')) return; var it = e.target.closest('.st-i'); if (!it) return;
    var now = Date.now();
    if (now - lastTap < 320 && Math.hypot(e.clientX - tapX, e.clientY - tapY) < 40) { clearTimeout(tapT); lastTap = 0; zTap(it, e.clientX, e.clientY); return; }
    lastTap = now; tapX = e.clientX; tapY = e.clientY; tapT = setTimeout(function () {
      // On a phone the picture leads: a tap calls the plate and the acts for a few seconds; a tap while they show sends them away.
      if (TOUCH) { if (root.classList.contains('st-still') || root.classList.contains('st-arr')) { root.classList.remove('st-arr'); quiet(TAP); } else { clearTimeout(stillT); root.classList.add('st-still'); } return; }
      chrome = !chrome; root.classList.toggle('st-rest', !chrome); }, 330);
  });
  // Stopping the guide when you move on.
  scroller.addEventListener('scroll', function () { if (audio || (Sy && Sy.speaking)) { if (!sheet.hidden) return; } }, { passive: true });
  // Keys, for a desk.
  document.addEventListener('keydown', function (e) {
    var t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    var w = items[cur]; var h = scroller.clientHeight;
    if (e.key === 'l' || e.key === 'L') { hold(!held); return; }
    if (held && (e.key === 'Escape')) { hold(false); return; }
    if (held && (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'j' || e.key === 'k' || e.key === ' ')) { e.preventDefault(); return; }
    if (e.key === 'ArrowDown' || e.key === 'j' || e.key === ' ') { e.preventDefault(); scroller.scrollBy({ top: h, behavior: 'smooth' }); }
    else if (e.key === 'ArrowUp' || e.key === 'k') { e.preventDefault(); scroller.scrollBy({ top: -h, behavior: 'smooth' }); }
    else if (e.key === 'Escape') { if (!sheet.hidden) stopGuide(); else location.href = '/collection'; }
    else if (w && (e.key === 'h' || e.key === 'H')) hat(w, true);
    else if (w && (e.key === 's' || e.key === 'S')) hang(w);
    else if (w && (e.key === 'g' || e.key === 'G')) (sheet.hidden ? guide(w) : stopGuide());
    else if (w && (e.key === 'c' || e.key === 'C')) { var b = w.el.querySelector('[data-st-buy]'); if (b) buy(w, b); }
  });
  // Guide on: each photograph's guide is read as you arrive, in the house voice, until you turn it off.
  var gon = root.querySelector('[data-st-gon]');
  function paintGon() { if (gon) gon.checked = !!guideOn; }
  paintGon();
  if (gon) gon.addEventListener('change', function () { guideOn = gon.checked; if (guideOn && items[cur]) guide(items[cur], true); else stopGuide(); say(guideOn ? 'The guide will read each one.' : 'Guide off.'); });
  // The doors beside the stroll (Will, 19 Oct): a swipe left opens the Keys (the bench under this work, the balcony,
  // your keys; then your gallery and the collection); a swipe right opens Yours (your wallet, as a collector or a maker,
  // with a switch). The door follows the finger and snaps; a swipe back, the shade, or Esc closes it. Fetched once a
  // work (/stroll/side/:slug), for whoever is signed in. Replaces the old sideways swipe into the maker's stroll, which
  // looked like nothing had happened (the same picture, a chip).
  var sideL = root.querySelector('[data-st-side="yours"]'), sideR = root.querySelector('[data-st-side="keys"]'), shade = root.querySelector('[data-st-shade]');
  // (#241, 28 Nov) The two sides now: the left is Where next (the ways on from this picture, then the standing doors),
  // the right is About (the work, who made it, the Watermark record, said once). The shield on the plate opens About at
  // the record; it no longer opens a sheet of its own. Focus goes into the side that opens and back where it was.
  var sideOpen = null, sideCache = {}, sideFor = null, sideAs = 'collector', sideTop = 0, sideAt = null, sideBack = null;
  function sideRec() { if (sideAt !== 'record' || sideOpen !== 'keys') return; var r = sideR.querySelector('[data-st-rec]'); if (!r) return; sideAt = null; sideR.scrollTop = Math.max(0, r.offsetTop - 12); try { r.focus({ preventScroll: true }); } catch (e) { /* an old engine: the side itself has the focus */ } }
  try { sideAs = localStorage.getItem('wm_side_as') || 'collector'; } catch (e) {}
  function sideW(el) { return el ? el.getBoundingClientRect().width : 0; }
  function sideSet(el, x, anim) { if (!el) return; el.style.transition = anim ? 'transform .42s cubic-bezier(.16,1,.3,1)' : 'none'; el.style.transform = 'translateX(' + x + 'px)'; }
  function paintAs() { root.querySelectorAll('[data-sd-as]').forEach(function (p) { p.hidden = p.getAttribute('data-sd-as') !== sideAs; }); root.querySelectorAll('[data-sd-switch]').forEach(function (b) { b.setAttribute('aria-selected', b.getAttribute('data-sd-switch') === sideAs ? 'true' : 'false'); }); }
  function sideFill(slug) {
    if (sideFor === slug) return; sideFor = slug;
    var go = function (d) { sideR.querySelector('[data-sd-body]').innerHTML = d.who || ''; if (sideL) sideL.querySelector('[data-sd-body]').innerHTML = d.like || ''; if (window.WMFollow && WMFollow.paint) WMFollow.paint(sideR); sideRec(); };
    if (sideCache[slug]) return go(sideCache[slug]);
    fetch('/stroll/side/' + encodeURIComponent(slug), { credentials: 'same-origin' }).then(function (r) { return r.json(); }).then(function (d) { sideCache[slug] = d; if (sideFor === slug) go(d); }).catch(function () {});
  }
  function sideShow(which, anim) {
    var el = which === 'keys' ? sideR : sideL; if (!el) return;
    if (!sideOpen) { var ae = document.activeElement; sideBack = ae && ae !== document.body && !ae.closest('.st-side') ? ae : null; }
    sideOpen = which; sideTop = scroller.scrollTop; root.classList.add('st-side-on'); shade.hidden = false; el.classList.add('on');
    sideSet(el, 0, anim !== false); clearTimeout(stillT); root.classList.add('st-still');
    if (sideAt !== 'record') el.scrollTop = 0;
    try { el.focus({ preventScroll: true }); } catch (e) { /* */ }
    sideRec();
  }
  function sideHide(anim) {
    if (!sideOpen) return; var el = sideOpen === 'keys' ? sideR : sideL; var w = sideW(el);
    sideSet(el, sideOpen === 'keys' ? w : -w, anim !== false); el.classList.remove('on'); sideOpen = null; sideAt = null; root.classList.remove('st-side-on'); shade.hidden = true;
    var back = sideBack; sideBack = null; if (el.contains(document.activeElement)) { try { if (back && back.isConnected) back.focus({ preventScroll: true }); else document.activeElement.blur(); } catch (e) { /* */ } }
  }
  // Pinch (Will, 23 Oct, with the Duo in hand: "you need to be able to zoom and pinch inside Wander"): two fingers on
  // the photograph scale it about the pinch, up to five times; one finger then pans; a tap sets it back; while zoomed
  // the chrome rests and the scroll is held, so the next photograph waits. The browser's own page zoom never fires.
  var Z = { on: false, s: 1, x: 0, y: 0, img: null, d0: 0, s0: 1, mx: 0, my: 0, px: 0, py: 0, pan: null, at: 0, held: false };
  function zApply(anim) { if (!Z.img) return; Z.img.style.transition = anim ? 'transform .35s cubic-bezier(.2,.8,.2,1)' : 'none'; Z.img.style.transform = Z.s > 1.001 ? 'translate(' + Z.x + 'px,' + Z.y + 'px) scale(' + Z.s + ')' : ''; }
  // Kept on the screen: the scaled picture never leaves a gap at an edge it could fill, and centres when it is smaller.
  function zClamp() { if (!Z.img) return; var W = innerWidth, H = innerHeight, B = Z.base || { x: 0, y: 0 }; var w = Z.img.offsetWidth * Z.s, h = Z.img.offsetHeight * Z.s; var left = B.x - Z.mx * (Z.s - 1) + Z.x, top = B.y - Z.my * (Z.s - 1) + Z.y; var nl = Math.max(Math.min(0, W - w), Math.min(0, left)), nt = Math.max(Math.min(0, H - h), Math.min(0, top)); if (w <= W) nl = (W - w) / 2; if (h <= H) nt = (H - h) / 2; Z.x += nl - left; Z.y += nt - top; }
  // The picture under the fingers: the current screen's image, the large copy swapped in for the detail.
  function zPick() {
    var w = items[cur]; var img = w && w.el && w.el.querySelector('.st-im'); if (!img) return null;
    if (Z.img && Z.img !== img) { Z.img.style.transform = ''; Z.img.style.transition = ''; Z.s = 1; Z.x = 0; Z.y = 0; }
    if (!img.__wmBig && /\/screen(\?|$)/.test(img.getAttribute('src') || '')) { img.__wmBig = 1; var big = new Image(); big.onload = function () { img.src = big.src; }; big.src = img.getAttribute('src').replace(/\/screen(\?|$)/, '/large$1'); }
    if (Z.img !== img) { var r = img.getBoundingClientRect(); Z.base = { x: r.left, y: r.top }; }
    Z.img = img; return img;
  }
  function zOrigin(cx, cy) { var r = Z.img.getBoundingClientRect(); if (Z.s <= 1.001) { Z.mx = cx - r.left; Z.my = cy - r.top; Z.img.style.transformOrigin = Z.mx + 'px ' + Z.my + 'px'; var r2 = Z.img.getBoundingClientRect(); Z.base = { x: r2.left, y: r2.top }; } }
  // Held: the zoom stays after the fingers lift (Will, 24 Oct: it must zoom like a photo app); one finger pans; a
  // double-tap, a pinch back under 1.08, or moving on sets it to rights.
  function zHold(moved) { Z.held = Z.s > 1.08; if (moved !== false) Z.at = Date.now(); if (!Z.held) { zEnd(true); return; } Z.on = true; Z.pan = null; root.classList.add('st-zoom'); try { if (!localStorage.getItem('wm_zoom_told')) { localStorage.setItem('wm_zoom_told', '1'); say('Zoomed. One finger moves around; a flick, a double-tap or a pinch back lets go.', 3600); } } catch (e) { /* */ } }
  function zEnd(anim) { Z.s = 1; Z.x = 0; Z.y = 0; zApply(anim !== false); root.classList.remove('st-zoom'); Z.on = false; Z.held = false; Z.pan = null; Z.at = Date.now(); var im = Z.img; setTimeout(function () { if (im && (Z.img !== im || Z.s <= 1.001)) { im.style.transform = ''; im.style.transition = ''; } }, 400); }
  function zTap(it, cx, cy) { var img = zPick(); if (!img) return; if (Z.s > 1.08) { zEnd(true); return; } zOrigin(cx, cy); Z.s = 2.5; Z.x = 0; Z.y = 0; zClamp(); zApply(true); zHold(); }
  // The whole room hears a swipe, not only the scroll (6 Nov: on a phone the left swipe still did nothing when the
  // finger began on something laid over the picture); the doors, the sheets, the bar and the inputs keep their own.
  var OFFWALL = '.st-side, .st-shade, .st-sheet, .st-guide, .st-top, .st-tt, .st-install, .st-sitbar, .st-hld, .sty, input, textarea, select, .st-more';
  // (#245) The swipe's own: declared, so a touch that moves or ends before one has begun on the room returns and throws nothing.
  var sx0 = null, sy0 = 0, sLock = null, sEl = null;
  root.addEventListener('touchstart', function (e) {
    if (e.target.closest && e.target.closest(OFFWALL)) { sx0 = null; return; }
    if (e.touches.length === 2) {
      var img = zPick(); if (!img) return;
      var a = e.touches[0], b = e.touches[1]; Z.d0 = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1; Z.s0 = Z.s;
      zOrigin((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
      Z.px = (a.clientX + b.clientX) / 2; Z.py = (a.clientY + b.clientY) / 2; Z.on = true; Z.pan = null; root.classList.add('st-zoom'); sx0 = null; e.preventDefault(); return;
    }
    if (Z.on && e.touches.length === 1) { Z.pan = { x: e.touches[0].clientX - Z.x, y: e.touches[0].clientY - Z.y, t: Date.now(), x0: e.touches[0].clientX, y0: e.touches[0].clientY, stuck: 0 }; Z.d0 = 0; sx0 = null; e.preventDefault(); return; }
    if (e.touches.length !== 1 || e.target.closest('input, textarea, select, .st-more')) { sx0 = null; return; }
    if (held) { sx0 = null; if (!e.target.closest('.st-hld')) e.preventDefault(); return; }
    sx0 = e.touches[0].clientX; sy0 = e.touches[0].clientY; sLock = null; sEl = null; sT0 = Date.now(); sTop0 = scroller.scrollTop; sMoved = false;
  }, { passive: false });
  root.addEventListener('touchmove', function (e) {
    if (Z.on) {
      e.preventDefault();
      if (e.touches.length >= 2) { var a = e.touches[0], b = e.touches[1], d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); Z.s = Math.max(1, Math.min(6, Z.s0 * d / Z.d0)); var cx = (a.clientX + b.clientX) / 2, cy = (a.clientY + b.clientY) / 2; Z.x += cx - Z.px; Z.y += cy - Z.py; Z.px = cx; Z.py = cy; zClamp(); zApply(false); }
      else if (Z.pan && e.touches.length === 1) { var wantY = e.touches[0].clientY - Z.pan.y; Z.x = e.touches[0].clientX - Z.pan.x; Z.y = wantY; zClamp(); Z.pan.stuck = Math.max(Z.pan.stuck || 0, Math.abs(wantY - Z.y)); zApply(false); }
      return;
    }
    if (held) { e.preventDefault(); return; }
    if (sx0 == null) return; var dx = e.touches[0].clientX - sx0, dy = e.touches[0].clientY - sy0;
    if (!sLock) { if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return; sLock = Math.abs(dx) > Math.abs(dy) * 1.2 ? 'x' : 'y';
      if (sLock === 'x') { var w = items[cur]; if (w) sideFill(w.slug); sEl = dx < 0 ? sideR : sideL; if (sEl) { sBase = sideW(sEl); sEl.classList.add('on'); shade.hidden = false; } } }
    if (sLock === 'y' && OWN) { e.preventDefault(); sMoved = true; if (!sManual) { sManual = true; scroller.style.scrollSnapType = 'none'; } scroller.scrollTop = sTop0 - dy; return; }
    if (sLock !== 'x' || !sEl) return;
    e.preventDefault();
    var open = sEl === sideR ? Math.max(0, Math.min(sBase, -dx)) : Math.max(0, Math.min(sBase, dx)); sX = open;
    sideSet(sEl, sEl === sideR ? sBase - open : open - sBase, false);
    shade.style.opacity = String(0.6 * open / sBase);
  }, { passive: false });
  // iOS's own pinch events, a second road: when the two touches were taken by the page (a pinch that began as a scroll),
  // the gesture still reports its scale, and the page's own zoom is refused.
  (function () {
    var g0 = 1, gx = 0, gy = 0;
    scroller.addEventListener('gesturestart', function (e) { e.preventDefault(); if (Z.on && Z.d0) return; var img = zPick(); if (!img) return; g0 = Z.s; gx = e.clientX; gy = e.clientY; zOrigin(gx, gy); Z.on = true; Z.pan = null; root.classList.add('st-zoom'); Z.d0 = 0; }, { passive: false });
    scroller.addEventListener('gesturechange', function (e) { e.preventDefault(); if (!Z.on || Z.d0) return; Z.s = Math.max(1, Math.min(6, g0 * e.scale)); Z.x += e.clientX - gx; Z.y += e.clientY - gy; gx = e.clientX; gy = e.clientY; zClamp(); zApply(false); }, { passive: false });
    scroller.addEventListener('gestureend', function (e) { e.preventDefault(); if (!Z.on || Z.d0) return; zHold(); }, { passive: false });
  })();
  // Zoom on a desk (Will, 1 Nov: "make it where you can zoom on an image in Wander"; the pinch was a phone's alone):
  // a trackpad's pinch (the browser's ctrl+wheel) or ctrl and the wheel scale the picture about the pointer; while
  // zoomed the wheel and a drag with the mouse move around it; a double-click goes in or comes out; + − and 0 on
  // the keys; Esc sets it to rights before it leaves anything.
  (function () {
    function zoomBy(f, cx, cy) {
      var img = zPick(); if (!img) return;
      if (Z.s <= 1.001) zOrigin(cx, cy);
      Z.s = Math.max(1, Math.min(6, Z.s * f)); zClamp(); zApply(false);
      if (Z.s <= 1.04) { zEnd(true); return; }
      Z.on = true; Z.held = true; root.classList.add('st-zoom');
    }
    scroller.addEventListener('wheel', function (e) {
      if (e.ctrlKey) { e.preventDefault(); e.stopPropagation(); zoomBy(Math.exp(-e.deltaY * 0.012), e.clientX, e.clientY); Z.at = Date.now(); return; }
      if (Z.on && Z.held) { e.preventDefault(); e.stopPropagation(); Z.x -= e.deltaX; Z.y -= e.deltaY; zClamp(); zApply(false); }
    }, { passive: false });
    var md = null;
    scroller.addEventListener('pointerdown', function (e) {
      if (e.pointerType !== 'mouse' || e.button !== 0 || !Z.on || !Z.held) return; if (e.target.closest('button, a')) return;
      md = { x: e.clientX - Z.x, y: e.clientY - Z.y, x0: e.clientX, y0: e.clientY, moved: false }; root.classList.add('st-zdrag'); e.preventDefault();
    });
    addEventListener('pointermove', function (e) { if (!md) return; if (Math.hypot(e.clientX - md.x0, e.clientY - md.y0) > 4) md.moved = true; Z.x = e.clientX - md.x; Z.y = e.clientY - md.y; zClamp(); zApply(false); });
    addEventListener('pointerup', function () { if (!md) return; if (md.moved) Z.dragged = Date.now(); md = null; root.classList.remove('st-zdrag'); });
    addEventListener('keydown', function (e) {
      var t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      var k = e.key; var cx = innerWidth / 2, cy = innerHeight / 2;
      if (k === '+' || k === '=') { e.preventDefault(); e.stopImmediatePropagation(); zoomBy(1.6, cx, cy); }
      else if ((k === '-' || k === '_') && Z.on) { e.preventDefault(); e.stopImmediatePropagation(); zoomBy(1 / 1.6, cx, cy); }
      else if ((k === '0' || k === 'Escape') && Z.on) { e.preventDefault(); e.stopImmediatePropagation(); zEnd(true); }
      else if (Z.on && /^Arrow/.test(k)) { e.preventDefault(); e.stopImmediatePropagation(); var d = 80; if (k === 'ArrowLeft') Z.x += d; if (k === 'ArrowRight') Z.x -= d; if (k === 'ArrowUp') Z.y += d; if (k === 'ArrowDown') Z.y -= d; zClamp(); zApply(true); }
    }, true);
  })();
  root.addEventListener('touchcancel', function () { sx0 = null; if (Z.on) { Z.d0 = 0; zHold(); } }, { passive: true });
  root.addEventListener('touchend', function (e) {
    if (Z.on) {
      if (e.touches.length >= 2) return;
      if (e.touches.length === 1) { Z.pan = { x: e.touches[0].clientX - Z.x, y: e.touches[0].clientY - Z.y, t: Date.now(), x0: e.touches[0].clientX, y0: e.touches[0].clientY }; Z.s0 = Z.s; return; }
      // The last finger lifts: the zoom holds where it is (a pinch back under 1.08 sets it to rights). A pan that did not move is a tap.
      // A flick, or a drag that went on past the picture's edge, lets the zoom go and moves on (24 Oct: a held zoom had no way out but a pinch).
      if (Z.pan) { var dyz = e.changedTouches[0].clientY - Z.pan.y0, dtz = Date.now() - Z.pan.t; var flick = Math.abs(dyz) > 70 && Math.abs(dyz) / Math.max(1, dtz) > 0.6; var past = Z.pan.stuck > 60; if (Z.d0 === 0 && (flick || past)) { zEnd(true); scroller.scrollTo({ top: Math.round(scroller.scrollTop / scroller.clientHeight) * scroller.clientHeight + (dyz < 0 ? 1 : -1) * scroller.clientHeight, behavior: 'smooth' }); Z.pan = null; return; } }
      var moved = !Z.pan || Math.hypot(e.changedTouches[0].clientX - Z.pan.x0, e.changedTouches[0].clientY - Z.pan.y0) > 8; Z.d0 = 0; zHold(moved); return;
    }
    if (sx0 == null) return; var dx = e.changedTouches[0].clientX - sx0, dyE = e.changedTouches[0].clientY - sy0, dtE = Date.now() - sT0; var lock = sLock, el = sEl; sx0 = null; sLock = null; sEl = null;
    if (lock === 'y' && OWN && sManual) { settle(dyE, dtE); return; }
    if (lock !== 'x' || !el) return;
    shade.style.opacity = '';
    if (sX > sBase * 0.3 || Math.abs(dx) > 90) sideShow(el === sideR ? 'keys' : 'yours'); else { sideSet(el, el === sideR ? sBase : -sBase, true); el.classList.remove('on'); shade.hidden = !sideOpen; }
  }, { passive: true });
  // Settle (24 Oct): after a one-finger drag the wall goes to the next screen, the one before, or stays, by how far and
  // how fast; native snap is handed back once it has arrived, so wheel and keys scroll as they always did.
  var OWN = matchMedia('(pointer:coarse)').matches, sT0 = 0, sTop0 = 0, sMoved = false, sManual = false, settleT = null;
  function settle(dy, dt) {
    var h = scroller.clientHeight, v = dy / Math.max(1, dt); var dir = 0;
    if (Math.abs(dy) > h * 0.18 || Math.abs(v) > 0.45) dir = dy < 0 ? 1 : -1;
    var target = Math.max(0, Math.round(sTop0 / h) * h + dir * h);
    scroller.scrollTo({ top: target, behavior: 'smooth' });
    clearTimeout(settleT); settleT = setTimeout(function () { scroller.scrollTop = target; scroller.style.scrollSnapType = ''; sManual = false; }, 420);
  }
  // Closing: the shade, Esc, or a swipe back on the door itself.
  shade.addEventListener('click', function () { sideHide(); });
  (function () { var x0 = null; shade.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; }, { passive: true }); shade.addEventListener('touchend', function (e) { if (x0 == null) return; var dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) >= 60) move(dx < 0 ? 1 : -1); }, { passive: true }); })();
  // Only a real move along the wall closes an open door (6 Nov: a pixel of snap settling after the swipe shut it at once).
  scroller.addEventListener('scroll', function () { if (sideOpen && Math.abs(scroller.scrollTop - sideTop) > 60) sideHide(); }, { passive: true });
  [sideL, sideR].forEach(function (el) {
    if (!el) return; var x0 = null;
    el.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; }, { passive: true });
    el.addEventListener('touchend', function (e) { if (x0 == null) return; var dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) < 60) return; move(dx < 0 ? 1 : -1); }, { passive: true });
    el.addEventListener('click', function (e) { var b = e.target.closest('[data-sd-switch]'); if (!b) return; sideAs = b.getAttribute('data-sd-switch'); try { localStorage.setItem('wm_side_as', sideAs); } catch (x) {} paintAs(); });
  });
  // Three rooms in a row, Yours · Wander · the Keys (Will, 19 Oct: left, left, right, right, every combination should
  // land somewhere, always easy, always quick): `move(dir)` steps along the row. From Wander, → opens the Keys and ←
  // opens Yours; from an open door, a step back closes it to Wander, and a step further wraps round to the other door.
  // Arrow keys, a sideways trackpad scroll, and a swipe all move the same way.
  function move(dir) {
    var w = items[cur]; if (w) sideFill(w.slug);
    // Who made it (Will, 5 Nov): left opens the person behind the picture; right, or Esc, puts them away.
    // More like this (6 Nov): the finger moving right opens the ways on from here; left, About. Either way back closes.
    // (#241) The same steps, named: ← (a finger moving right, the left tab) is Where next; → (a finger moving left, the right tab) is About.
    if (!sideOpen) { sideShow(dir > 0 ? 'keys' : 'yours'); return; }
    if ((sideOpen === 'keys' && dir < 0) || (sideOpen === 'yours' && dir > 0)) sideHide();
  }
  document.addEventListener('keydown', function (e) {
    var t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    if (e.key === 'Escape' && sideOpen) { e.preventDefault(); e.stopImmediatePropagation(); sideHide(); }
    else if (held && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { e.preventDefault(); e.stopImmediatePropagation(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); e.stopImmediatePropagation(); move(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopImmediatePropagation(); move(-1); }
  }, true);
  // A sideways scroll on a trackpad: one step per gesture.
  var wx = 0, wT = null, wDone = false;
  addEventListener('wheel', function (e) {
    if (e.ctrlKey || Z.on) return;
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) * 1.5) return;
    clearTimeout(wT); wT = setTimeout(function () { wx = 0; wDone = false; }, 350);
    if (wDone) return; wx += e.deltaX;
    if (Math.abs(wx) > 60) { wDone = true; wx = 0; e.preventDefault(); move(e.deltaX > 0 ? 1 : -1); }
  }, { passive: false });
  root.addEventListener('click', function (e) { var k = e.target.closest('[data-st-doors]'); if (!k) return; var w = items[cur]; if (w) sideFill(w.slug); sideShow(k.getAttribute('data-st-doors')); });
  // The shield (#241): About, at the record of the work the shield is on. Taken first, so the picture's own tap, the
  // viewer and a swipe never fire under it (as the sheet it replaces did).
  document.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-st-about]'); if (!b || !root.contains(b)) return; e.preventDefault(); e.stopPropagation(); var it = b.closest('.st-i'), slug = it && it.getAttribute('data-slug'); if (!slug) return; sideAt = 'record'; sideFill(slug); sideShow('keys'); }, true);
  ['pointerdown', 'touchstart', 'dblclick'].forEach(function (t) { document.addEventListener(t, function (e) { if (e.target.closest && e.target.closest('[data-st-about]')) e.stopPropagation(); }, { capture: true, passive: true }); });
  // A fresh work closes an open door and drops the old answer.
  var sideWatch = setInterval(function () { if (sideOpen) return; var w = items[cur]; if (w && sideFor && sideFor !== w.slug) sideFor = null; }, 800);
  // Staying is what pays (Will, 18 Oct: a feed pays you for moving on; Watermark pays you for staying).
  // Hold still and the plate and the acts fall away, leaving only the picture; stay longer and one line of the
  // guide rises. Racing on earns nothing; once, after a fast run, the next photograph holds and asks you to stay.
  // The chrome on a phone (Will, 18 Oct: the buttons must not take the picture for long; everything there the moment
  // it is wanted). Arriving shows the plate alone (title, maker) for ARR; the acts stay away until a tap calls them,
  // for TAP; moving on sends everything away at once. A swipe never wakes the chrome; only a tap does.
  var TOUCH = matchMedia('(pointer:coarse)').matches, ARR = 2600, TAP = 4000;
  var stillT = null, lineT = null, STILL = TOUCH ? ARR : 6000, LINE = 20000, arrivals = [], sitting = false, sitT = null, SIT = 90000;
  function firstLine(g) { var t = String(g || '').split(/\n{2,}/)[0]; var m = t.match(/^.{20,180}?[.!?](?=\s|$)/); return (m ? m[0] : t.slice(0, 160)).trim(); }
  // Over the chrome (21 Oct, Will: the buttons did weird things under the cursor): while the pointer rests on the rail or
  // the top bar the chrome never fades, so a button is where the hand left it.
  var overChrome = false;
  if (!TOUCH) [].forEach.call(root.querySelectorAll('.st-top'), function (el) { el.addEventListener('pointerenter', function () { overChrome = true; clearTimeout(stillT); root.classList.remove('st-still'); }); el.addEventListener('pointerleave', function () { overChrome = false; quiet(); }); });
  if (!TOUCH) root.addEventListener('pointerover', function (e) { var r = e.target.closest && e.target.closest('.st-rail'); if (r && !overChrome) { overChrome = true; clearTimeout(stillT); root.classList.remove('st-still'); } });
  if (!TOUCH) root.addEventListener('pointerout', function (e) { var r = e.target.closest && e.target.closest('.st-rail'); if (r && !(e.relatedTarget && r.contains(e.relatedTarget))) { overChrome = false; quiet(); } });
  function quiet(ms) { clearTimeout(stillT); root.classList.remove('st-still'); stillT = setTimeout(function () { if (sheet.hidden && !overChrome) { root.classList.add('st-still'); root.classList.remove('st-arr'); } }, sitting ? 1500 : (ms || STILL)); }
  ['touchstart', 'pointermove', 'keydown', 'wheel'].forEach(function (t) { addEventListener(t, function (e) { if (TOUCH && (t === 'touchstart' || t === 'wheel')) return; if (t === 'pointermove' && e.pointerType === 'touch') return; quiet(); }, { passive: true }); });
  if (TOUCH) { var movingT = null; scroller.addEventListener('scroll', function () { if (!movingT) { clearTimeout(stillT); root.classList.add('st-still'); root.classList.remove('st-arr'); } clearTimeout(movingT); movingT = setTimeout(function () { movingT = null; }, 180); }, { passive: true }); }
  var firstArr = true;
  // The turntable (Will, 25 Oct: "keep playing music throughout the wander experience; keep serving songs if someone
  // starts playing from a thing"): a record started from a screen keeps playing through the whole wander, side after
  // side, and when it ends the next record on the shelf follows, as the Listening Room does; a small bar (`.st-tt`)
  // shows what is on with pause, next and ×; where you were is kept (sessionStorage `wm_tt`), so leaving Wander for
  // a work and coming back resumes at the same second on the first touch. Moving on never lifts the needle now.
  var TT = { a: null, rec: null, i: 0, list: null, bar: null, want: false };
  function ttList() { if (TT.list) return Promise.resolve(TT.list); return fetch('/api/listening', { credentials: 'same-origin' }).then(function (r) { return r.json(); }).then(function (j) { TT.list = (j.records || []).filter(function (r) { return r.tracks && r.tracks.length; }); return TT.list; }).catch(function () { return []; }); }
  function ttAudio() { if (TT.a) return TT.a; var a = new Audio(); a.preload = 'auto'; a.addEventListener('ended', function () { ttNext(); }); a.addEventListener('play', function () { TT.want = false; ttPaint(); }); a.addEventListener('pause', ttPaint); a.addEventListener('timeupdate', ttKeep); TT.a = a; return a; }
  function ttSide(i, t) {
    var r = TT.rec; if (!r || !r.tracks[i]) return ttNextRecord();
    TT.i = i; var a = ttAudio(); a.src = r.tracks[i].url; ttKeepT = 0; try { sessionStorage.setItem('wm_tt', JSON.stringify({ slug: r.slug, i: i, t: t || 0 })); } catch (e) {} if (t) { a.addEventListener('loadedmetadata', function once() { a.removeEventListener('loadedmetadata', once); try { a.currentTime = t; } catch (e) {} }); }
    ttPaint(); return a.play().catch(function () { TT.want = true; ttPaint(); });
  }
  function ttPlay(slug, i, t) { return ttList().then(function (list) { var r = null; for (var k = 0; k < list.length; k++) if (list[k].slug === slug) r = list[k]; if (!r) return; TT.rec = r; ttSide(i || 0, t || 0); try { if (navigator.mediaSession) { navigator.mediaSession.metadata = new MediaMetadata({ title: r.tracks[TT.i].title || r.title, artist: r.by, album: r.title + ' · Watermark', artwork: [{ src: r.art, sizes: '512x512' }] }); navigator.mediaSession.setActionHandler('nexttrack', ttNext); navigator.mediaSession.setActionHandler('pause', function () { TT.a && TT.a.pause(); }); navigator.mediaSession.setActionHandler('play', function () { TT.a && TT.a.play(); }); } } catch (e) {} }); }
  function ttNext() { if (!TT.rec) return; if (TT.rec.tracks[TT.i + 1]) ttSide(TT.i + 1); else ttNextRecord(); }
  function ttNextRecord() { ttList().then(function (list) { if (!list.length) return ttOff(); var k = -1; for (var j = 0; j < list.length; j++) if (TT.rec && list[j].slug === TT.rec.slug) k = j; var n = list[(k + 1) % list.length]; if (!n || (TT.rec && n.slug === TT.rec.slug && list.length === 1)) return ttOff(); TT.rec = n; ttSide(0); }); }
  function ttOff() { if (TT.a) { try { TT.a.pause(); TT.a.removeAttribute('src'); TT.a.load(); } catch (e) {} } TT.rec = null; TT.want = false; try { sessionStorage.removeItem('wm_tt'); } catch (e) {} ttPaint(); }
  var ttKeepT = 0; function ttKeep() { var now = Date.now(); if (now - ttKeepT < 4000 || !TT.rec || !TT.a) return; ttKeepT = now; try { sessionStorage.setItem('wm_tt', JSON.stringify({ slug: TT.rec.slug, i: TT.i, t: Math.floor(TT.a.currentTime) })); } catch (e) {} }
  function ttPaint() {
    var on = !!TT.rec; root.classList.toggle('st-tton', on);
    if (!TT.bar) { TT.bar = document.createElement('div'); TT.bar.className = 'st-tt'; TT.bar.innerHTML = '<img alt=""><span class="st-ttt"><b></b><i></i></span><button type="button" data-tt-pp aria-label="Pause"></button><button type="button" data-tt-next aria-label="Next">' + (ic.next || '→') + '</button><button type="button" data-tt-off aria-label="Lift the needle">' + (ic.close || '×') + '</button>'; root.appendChild(TT.bar);
      TT.bar.addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; if (b.hasAttribute('data-tt-pp')) { if (!TT.a) return; if (TT.a.paused) { TT.want = false; TT.a.play().catch(function () {}); } else TT.a.pause(); } else if (b.hasAttribute('data-tt-next')) ttNext(); else if (b.hasAttribute('data-tt-off')) ttOff(); });
      TT.bar.querySelector('.st-ttt').addEventListener('click', function () { if (TT.rec) location.href = '/listening/' + encodeURIComponent(TT.rec.slug); }); }
    TT.bar.hidden = !on; if (!on) { root.querySelectorAll('.st-ron').forEach(function (el) { el.classList.remove('st-ron'); }); root.querySelectorAll('[data-st-rplay].on').forEach(function (b) { b.classList.remove('on'); }); return; }
    var playing = TT.a && !TT.a.paused; var side = TT.rec.tracks[TT.i] || {};
    TT.bar.querySelector('img').src = TT.rec.cover || TT.rec.art; TT.bar.querySelector('b').textContent = TT.rec.title; TT.bar.querySelector('i').textContent = (side.title ? side.title + ' · ' : '') + (TT.rec.by || '') + (TT.want ? ' · Tap to resume' : '');
    TT.bar.querySelector('[data-tt-pp]').innerHTML = playing ? (ic.pause || '❚❚') : (ic.play || '▶'); TT.bar.classList.toggle('on', playing);
    root.querySelectorAll('.st-i.st-rec').forEach(function (el) { var mine = el.getAttribute('data-slug') === 'r:' + TT.rec.slug; el.classList.toggle('st-ron', mine && playing); var b = el.querySelector('[data-st-rplay]'); if (b) { b.classList.toggle('on', mine && playing); var sp = b.querySelector('span'); if (sp && mine) sp.textContent = playing ? 'Playing · ' + (side.title || '') : 'Paused'; } });
  }
  root.addEventListener('click', function (e) {
    var b = e.target.closest('[data-st-rplay]'); if (!b) return; e.preventDefault();
    var slug = (b.closest('.st-i').getAttribute('data-slug') || '').replace(/^r:/, '');
    if (TT.rec && TT.rec.slug === slug && TT.a) { if (TT.a.paused) { TT.want = false; TT.a.play().catch(function () {}); } else TT.a.pause(); return; }
    ttPlay(slug, 0, 0);
  });
  // Resume what was on: shown paused, started on the first touch (the browser wants a gesture).
  try { var kept = JSON.parse(sessionStorage.getItem('wm_tt') || 'null'); if (kept && kept.slug) { ttList().then(function (list) { var r = null; for (var k = 0; k < list.length; k++) if (list[k].slug === kept.slug) r = list[k]; if (!r) return; TT.rec = r; TT.i = kept.i || 0; TT.want = true; ttPaint(); var go = function () { removeEventListener('touchstart', go); removeEventListener('click', go); removeEventListener('keydown', go); if (TT.want && TT.rec) { TT.want = false; ttSide(TT.i, kept.t || 0); } }; addEventListener('touchstart', go, { passive: true }); addEventListener('click', go); addEventListener('keydown', go); }); } } catch (e) {}
  // The front door's one line (26 Oct): gone the moment you move on, or after a while.
  var hello = root.querySelector('[data-st-hello]');
  if (hello) { var byeT = setTimeout(function () { hello.classList.add('st-hello-off'); }, 9000); scroller.addEventListener('scroll', function () { clearTimeout(byeT); hello.classList.add('st-hello-off'); }, { once: true, passive: true }); }
  // Wander, on your phone (26 Oct, the Jobs cut: the first run ends with the app on the home screen): on a phone in a
  // browser, from the third visit, after the sixth screen, one card: Install (where the browser offers it) or the two
  // taps on an iPhone; Not now puts it away for good. Never inside the installed app.
  var installTick = null;
  (function () {
    if (!TOUCH) return; var standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone; if (standalone) return;
    var n = 0; try { if (localStorage.getItem('wm_install_told')) return; n = +(localStorage.getItem('wm_visits') || 0) + 1; localStorage.setItem('wm_visits', String(n)); } catch (e) { return; }
    if (n < 3) return;
    var seen = 0, shown = false;
    installTick = function () { if (shown) return; seen++; if (seen < 6) return; shown = true; show(); };
    function show() {
      var ios = /iPhone|iPad|iPod/.test(navigator.userAgent), can = !!window.__wmInstall;
      var card = document.createElement('div'); card.className = 'st-install';
      card.innerHTML = '<p><b>Wander, on your phone.</b> ' + (can ? 'Install it: full screen, your gallery a tap away, the pack for the subway.' : ios ? 'Tap Share, then <i>Add to Home Screen</i>: full screen, your gallery a tap away, the pack for the subway.' : 'Add it to your home screen from the browser\u2019s menu.') + '</p><div class="st-install-acts">' + (can ? '<button type="button" class="st-install-go">Install</button>' : '<a class="st-install-go" href="/app">How</a>') + '<button type="button" class="st-install-no">Not now</button></div>';
      root.appendChild(card); requestAnimationFrame(function () { card.classList.add('on'); });
      var done = function (forever) { card.classList.remove('on'); setTimeout(function () { card.remove(); }, 500); if (forever) { try { localStorage.setItem('wm_install_told', '1'); } catch (e) {} } };
      var go = card.querySelector('button.st-install-go'); if (go) go.addEventListener('click', function () { var ev = window.__wmInstall; if (!ev) return done(true); ev.prompt(); ev.userChoice.then(function () { done(true); }); });
      card.querySelector('.st-install-no').addEventListener('click', function () { done(true); });
      setTimeout(function () { if (card.parentNode) done(false); }, 14000);
    }
  })();
  var rStop = function () {}; // kept for older callers: the needle no longer lifts on its own
  // Stay (25 Oct): while a record is on, the rest of the house opens in a layer over Wander, so the music never stops.
  if (window.WMStay) WMStay.arm(function () { return !!TT.rec; }, { get bar() { return TT.bar; }, onClose: function () { if (TT.bar) { root.appendChild(TT.bar); } },
    onWander: function (at) { if (TT.bar) root.appendChild(TT.bar); var el = at && root.querySelector('.st-i[data-slug="' + at.replace(/"/g, '') + '"]'); if (el) el.scrollIntoView(); } });
  function arrive(slug) {
    // The first screen keeps its bar and acts a few seconds longer, so a newcomer sees Find and Settings exist.
    if (TOUCH && !firstArr) root.classList.add('st-arr');
    quiet(firstArr && TOUCH ? 5000 : undefined); firstArr = false; clearTimeout(lineT); if (installTick) installTick();
    var w = items[slug]; if (!w || !w.el) return;
    var gp = document.documentElement.getAttribute('data-guide') || 'hints';
    if (gp !== 'off' && w.guide && !w.el.querySelector('.st-line')) lineT = setTimeout(function () { if (cur !== slug) return; var p = document.createElement('p'); p.className = 'st-line'; p.textContent = firstLine(w.guide); w.el.appendChild(p); requestAnimationFrame(function () { p.classList.add('on'); }); }, sitting ? 9000 : gp === 'full' ? 7000 : LINE);
    if (sitting) { clearTimeout(sitT); sitT = setTimeout(next, SIT); return; }
    var now = Date.now(); arrivals.push(now); arrivals = arrivals.filter(function (t) { return now - t < 60000; });
    var told = false; try { told = sessionStorage.getItem('wm_stay') === '1'; } catch (e) {}
    if (arrivals.length >= 15 && !told) { try { sessionStorage.setItem('wm_stay', '1'); } catch (e) {} hold(); }
  }
  // The newcomer's nudge (23 Oct, for a phone handed over in a gallery): once per device, if the first photograph is
  // A sent work opens (5 Nov): the dark, the picture alone coming up slowly, the line, and only then the house.
  try { if (root.hasAttribute('data-gift') && root.getAttribute('data-found')) sessionStorage.setItem('wm_found', JSON.stringify({ t: root.getAttribute('data-found'), from: root.getAttribute('data-from') || '' })); } catch (e) {}
  (function () {
    if (!root.hasAttribute('data-gift')) return; var fl = root.querySelector('[data-st-flower]');
    var open = function () { root.classList.remove('st-gifting'); if (fl) fl.classList.add('st-fl-off'); try { if (navigator.vibrate) navigator.vibrate(8); } catch (e) {} };
    setTimeout(function () { if (fl) fl.classList.add('st-fl-on'); }, 1800);
    var t = setTimeout(open, 7200);
    var early = function () { clearTimeout(t); open(); };
    scroller.addEventListener('scroll', early, { once: true, passive: true }); root.addEventListener('pointerdown', early, { once: true });
  })();
  // still on screen four seconds in and this phone has never swiped here, one line and a chevron, 'Swipe up for the
  // next'; the first scroll takes it away and the phone remembers.
  (function () {
    if (!TOUCH) return; var swiped = false; try { swiped = localStorage.getItem('wm_swiped') === '1'; } catch (e) {}
    if (swiped) return; var nd = root.querySelector('[data-st-swipe]'); if (!nd) return;
    var away = function () { try { localStorage.setItem('wm_swiped', '1'); } catch (e) {} clearTimeout(t); nd.classList.remove('on'); setTimeout(function () { nd.hidden = true; }, 700); scroller.removeEventListener('scroll', away); };
    scroller.addEventListener('scroll', away, { passive: true });
    var t = setTimeout(function () { if (scroller.scrollTop > 10) return away(); nd.hidden = false; requestAnimationFrame(function () { nd.classList.add('on'); }); setTimeout(away, 9000); }, root.hasAttribute('data-gift') ? 8200 : 4000);
  })();
  function hold() {
    var st = root.querySelector('[data-st-stay]'); if (!st) return; st.hidden = false; requestAnimationFrame(function () { st.classList.add('on'); });
    scroller.style.overflowY = 'hidden';
    setTimeout(function () { scroller.style.overflowY = ''; st.classList.remove('on'); setTimeout(function () { st.hidden = true; }, 900); }, 3200);
  }
  function next() { scroller.scrollBy({ top: scroller.clientHeight, behavior: 'smooth' }); }
  // Hold (Will, 24 Oct: "a toggle that comes on and off that shows if you are locked and in full screen; that could be
  // if you are drawing"): one tap and this work is held: the browser's full screen, the screen kept awake, nothing
  // scrolls or swipes (pinch, pan and the double-tap still work), the chrome away, and one small badge top centre
  // saying Held · full screen, which is also the way out (a tap, L or Esc).
  var held = false, holdB = root.querySelector('[data-st-hold]'), heldB = root.querySelector('[data-st-held]'), heldFs = root.querySelector('[data-st-heldfs]');
  function paintHold() { root.classList.toggle('st-holding', held); if (holdB) holdB.setAttribute('aria-pressed', held ? 'true' : 'false'); if (heldB) heldB.hidden = !held; if (heldFs) heldFs.textContent = document.fullscreenElement || document.webkitFullscreenElement ? 'full screen' : 'on this screen'; }
  function hold(on) {
    held = !!on; var d = document, el = d.documentElement;
    if (held) { closeSheets(); if (sideOpen) sideHide(); clearTimeout(stillT); root.classList.remove('st-arr'); root.classList.add('st-still'); try { if (!d.fullscreenElement && el.requestFullscreen) el.requestFullscreen({ navigationUI: 'hide' }).catch(function () {}); else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen(); } catch (e) {} wake(); say('Held. Pinch to look closer; tap Held to release.', 2600); }
    else { try { if (d.fullscreenElement && d.exitFullscreen) d.exitFullscreen().catch(function () {}); else if (d.webkitFullscreenElement && d.webkitExitFullscreen) d.webkitExitFullscreen(); } catch (e) {} if (!sitting) { try { lock && lock.release(); } catch (e) {} } root.classList.remove('st-still'); }
    paintHold();
  }
  if (holdB) holdB.addEventListener('click', function () { hold(!held); });
  if (heldB) heldB.addEventListener('click', function () { hold(false); });
  ['fullscreenchange', 'webkitfullscreenchange'].forEach(function (t) { document.addEventListener(t, function () { if (held && !(document.fullscreenElement || document.webkitFullscreenElement)) { /* left by the system's own way out: the hold goes too */ hold(false); } else paintHold(); }); });
  paintHold();
  // Sit: one tap and the stroll becomes a room to sit in. Each photograph held a minute and a half, the guide read
  // in the house voice, quiet music made here (four sines breathing; nothing streamed), the screen kept awake.
  var sitb = root.querySelector('[data-st-sit]'), sitbar = root.querySelector('[data-st-sitbar]'), ac = null, lock = null, wasGuide = false;
  function music(on) {
    if (on && TT.rec && TT.a && !TT.a.paused) return; // the turntable is on: no sines over a record
    try {
      if (!on) { if (ac) { var a = ac; ac = null; a.master.gain.setTargetAtTime(0, a.ctx.currentTime, 1.2); setTimeout(function () { a.ctx.close(); }, 4000); } return; }
      var C = window.AudioContext || window.webkitAudioContext; if (!C) return;
      var ctx = new C(), master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
      [110, 164.81, 220, 277.18].forEach(function (f, i) {
        var o = ctx.createOscillator(), g = ctx.createGain(), l = ctx.createOscillator(), lg = ctx.createGain();
        o.type = 'sine'; o.frequency.value = f; g.gain.value = 0.25 / (i + 1);
        l.frequency.value = 0.05 + i * 0.013; lg.gain.value = 0.12 / (i + 1); l.connect(lg); lg.connect(g.gain);
        o.connect(g); g.connect(master); o.start(); l.start();
      });
      master.gain.setTargetAtTime(0.05, ctx.currentTime, 2.5); ac = { ctx: ctx, master: master };
    } catch (e) { ac = null; }
  }
  function wake() { try { navigator.wakeLock && navigator.wakeLock.request('screen').then(function (l) { lock = l; l.addEventListener && l.addEventListener('release', function () { lock = null; }); }).catch(function () {}); } catch (e) {} }
  // The pace (18 Oct, settings): you scroll, or the stroll moves on by itself every 15, 30 or 90 seconds. Sit is the
  // preset: 90 s, the guide read, quiet music. The music and the voice are switches of their own.
  var pace = 0, musicOn = false; try { pace = +localStorage.getItem('wm_stroll_pace') || 0; musicOn = localStorage.getItem('wm_stroll_music') === '1'; } catch (e) {}
  var paceB = root.querySelectorAll('[data-pace]'), musicSw = root.querySelector('[data-st-music]');
  function paintPace() { [].forEach.call(paceB, function (b) { b.setAttribute('aria-pressed', +b.getAttribute('data-pace') === pace ? 'true' : 'false'); }); if (musicSw) musicSw.checked = musicOn; sitting = pace > 0; SIT = (pace || 90) * 1000; root.classList.toggle('st-sit', sitting); if (sitb) sitb.setAttribute('aria-pressed', (pace === 90 && musicOn && guideOn) ? 'true' : 'false'); sitbar.hidden = !sitting; }
  function setPace(p) { pace = p; try { localStorage.setItem('wm_stroll_pace', String(p)); } catch (e) {} paintPace(); clearTimeout(sitT); if (pace > 0) { wake(); if (cur) { sitT = setTimeout(next, SIT); } } else { try { lock && lock.release(); } catch (e) {} lock = null; quiet(); } }
  function setMusic(on) { musicOn = on; try { localStorage.setItem('wm_stroll_music', on ? '1' : '0'); } catch (e) {} if (on && !ac) music(true); if (!on && ac) music(false); paintPace(); }
  function sit(on) {
    if (on) { setPace(90); setMusic(true); if (!guideOn) { guideOn = true; paintGon(); if (items[cur]) guide(items[cur], true); } say('Sit as long as you like. Each one stays a while.', 3200); }
    else { setPace(0); setMusic(false); if (guideOn) { guideOn = false; paintGon(); stopGuide(); } }
    paintPace();
  }
  [].forEach.call(paceB, function (b) { b.addEventListener('click', function () { setPace(+b.getAttribute('data-pace')); say(pace ? 'Moving on every ' + pace + ' seconds.' : 'You scroll.'); }); });
  if (musicSw) musicSw.addEventListener('change', function () { setMusic(musicSw.checked); });
  if (sitb) {
    sitb.addEventListener('click', function () { sit(!(pace === 90 && musicOn && guideOn)); closeSheets(); });
    sitbar.querySelector('[data-st-stand]').addEventListener('click', function () { sit(false); });
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && sitting && !lock) wake(); });
  }
  paintPace(); if (musicOn) { var once = function () { if (musicOn && !ac) music(true); removeEventListener('touchstart', once); removeEventListener('click', once); }; addEventListener('touchstart', once, { passive: true }); addEventListener('click', once); }
  if (cur) arrive(cur);
  // The guide's setting, the same one as on every photograph's page: Off · Hints · Full.
  function paintG() { var g = document.documentElement.getAttribute('data-guide') || 'hints'; [].forEach.call(root.querySelectorAll('[data-guide-set]'), function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-guide-set') === g ? 'true' : 'false'); }); root.classList.toggle('st-gfull', g === 'full'); }
  // More (21 Oct, the cut): Card, Study and the basket live behind one button; a tap elsewhere on the screen folds it.
  root.addEventListener('click', function (e) { var mb = e.target.closest && e.target.closest('[data-st-more]'); var rail = e.target.closest && e.target.closest('.st-rail'); if (!mb) { if (!rail) [].forEach.call(root.querySelectorAll('[data-st-morebox]:not([hidden])'), function (x) { x.hidden = true; var m = x.parentNode.querySelector('[data-st-more]'); if (m) m.setAttribute('aria-expanded', 'false'); }); return; } var box = mb.parentNode.querySelector('[data-st-morebox]'); if (!box) return; box.hidden = !box.hidden; mb.setAttribute('aria-expanded', box.hidden ? 'false' : 'true'); }, true);
  root.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-guide-set]'); if (!b) return; var g = b.getAttribute('data-guide-set'); document.documentElement.setAttribute('data-guide', g); try { localStorage.setItem('wm_guide', g); } catch (x) {} paintG(); if (g === 'off') [].forEach.call(root.querySelectorAll('.st-line'), function (l) { l.remove(); }); say(g === 'off' ? 'The guide is off. It is always here when you want it.' : g === 'full' ? 'The guide in full.' : 'Hints: a line for those who stay.'); });
  paintG();
  // Settings: a sheet from the top bar (18 Oct). Find is the house's own (find.js), opened from the bar's Find.
  var fsheet = null, ssheet = root.querySelector('[data-st-ssheet]');
  function closeSheets() { if (ssheet) ssheet.hidden = true; root.classList.remove('st-sheet-on'); quiet(); }
  function openSheet(el) { closeSheets(); el.hidden = false; root.classList.add('st-sheet-on'); clearTimeout(stillT); root.classList.remove('st-still', 'st-arr'); }
  // No settings (Will, 26 Oct, the Jobs cut): the Sit act sits you down at once; no sheet. 'Stand up' brings you back.
  root.addEventListener('click', function (e) { var sb = e.target.closest && e.target.closest('[data-st-settings]'); if (sb) { var on = !(pace === 90 && musicOn && guideOn); sit(on); if (sitb) sitb.setAttribute('aria-pressed', on ? 'true' : 'false'); } });
  [].forEach.call(root.querySelectorAll('[data-st-sx2]'), function (b) { b.addEventListener('click', closeSheets); });
  if (ssheet) ssheet.addEventListener('click', function (e) { if (e.target === ssheet) closeSheets(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && ssheet && !ssheet.hidden) { e.stopImmediatePropagation(); closeSheets(); } }, true);
})();
/* The screen's own numbers, when asked (?vv=1): public/vv.js. */
(function(){if(/[?&]vv=1(?:&|$)/.test(location.search)){var s=document.createElement('script');s.src='/static/vv.js';document.head.appendChild(s)}})();
