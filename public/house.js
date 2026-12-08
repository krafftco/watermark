/* The house bar: one thin strip shared by Krafft, Krafft Studios, Watermark and Will Fullerton's own site.
   Served from the house's own address (/house.js, which writes that address in: {{HOUSE}}) and loaded in the <head> of every site, so they all
   show the same bar and it changes in one place.
   Seamless: each link returns you to the page you last had open on that site (30 minutes), the next
   page is prefetched on hover, and links stay in the tab. The krafftco.com sites share one cookie;
   across to wrkfullerton.com (another domain) the link carries #kh and the site you land on sends you
   on to your last page there. */
(function () {
  if (window.__krafftHouse) return; window.__krafftHouse = 1;
  // (8 Dec) Safe to defer. Loaded in the head without defer, this ran before the theme's header existed and so always
  // drew the strip above it; deferred, it found the theme's header and moved into it, where Studios' theme does not show
  // it. A site says which it wants: data-bar="strip" on the tag keeps the strip whenever the script runs. The page is
  // told when the bar is in (html.kh-on), so a theme can hold its 30px until then and nothing jumps.
  var TAG = document.currentScript, STRIP = !!(TAG && TAG.getAttribute('data-bar') === 'strip');
  // Where Watermark stands. The house writes its address in as it serves this file; read raw (from /static), it is
  // wherever this script came from.
  var WM = '{{HOUSE}}'; if (WM.charAt(0) === '{') WM = (function () { try { return new URL(document.currentScript.src).origin; } catch (e) { return location.origin; } })();
  var P = [
    // Two front doors (Will, 18 Oct: Studios is the magazine, Watermark is the thing; the rest is tucked behind the K).
    { id: 'studios', name: 'Studios', host: 'studios.krafftco.com', url: 'https://studios.krafftco.com', front: 1 },
    { id: 'watermark', name: 'Watermark', host: WM.replace(/^https?:\/\//, ''), url: WM, front: 1 },
    { id: 'krafft', name: 'Krafft', host: 'krafftco.com', url: 'https://www.krafftco.com', line: 'The Firm, and the ventures' },
    // A venture that lives as a page on krafftco.com: matched by path, always opens at its page.
    { id: 'dgc', name: 'Dallas Golf Club', short: 'DGC', host: 'krafftco.com', path: '/dallas-golf-club', url: 'https://www.krafftco.com/dallas-golf-club', line: 'A Krafft venture' },
    { id: 'will', name: 'Will Fullerton', short: 'W. Fullerton', host: 'wrkfullerton.com', url: 'https://www.wrkfullerton.com', own: 1, line: 'The photographer\u2019s own site' }
  ];
  // The far right of the bar is the visitor's own door: their studio and collection when they are known
  // to the house, the way in when they are not. Will's page is the example of what everyone's can be.
  function fam(host) { return /wrkfullerton\.com$/.test(host) ? 'wrkfullerton.com' : /krafftco\.com$/.test(host) ? 'krafftco.com' : ''; }
  var h = location.hostname.replace(/^www\./, '');
  var here = null;
  for (var i = 0; i < P.length; i++) if (h === P[i].host && !P[i].path) here = P[i].id;
  for (var i2 = 0; i2 < P.length; i2++) if (P[i2].path && h === P[i2].host && location.pathname.indexOf(P[i2].path) === 0) here = P[i2].id;
  // Pages that should never be "returned to": private, one-off or transactional.
  var SKIP = /^\/(studio|thanks|buy|k\/|view|ghost|members|signin|signup|account|checkout|utilities|401|404)/;
  var F = fam(h), DOMAIN = F ? '; domain=.' + F : '';
  function read(id) { var m = document.cookie.match(new RegExp('(?:^|; )kh_' + id + '=([^;]*)')); try { return m ? decodeURIComponent(m[1]) : ''; } catch (e) { return ''; } }
  // Arrived from the other domain's bar: go straight on to the last page open here.
  if (here && location.hash === '#kh') {
    var last = read(here === 'dgc' ? 'krafft' : here), cur = location.pathname + location.search;
    if (last && last.charAt(0) === '/' && !/^\/\//.test(last) && last !== cur) { location.replace(last); return; }
    try { history.replaceState(null, '', cur); } catch (e) {}
  }
  var keep = here === 'dgc' ? null : here;  // a venture page is not "where you were" on Krafft
  if (keep && !SKIP.test(location.pathname)) {
    try { document.cookie = 'kh_' + keep + '=' + encodeURIComponent(location.pathname + location.search) + '; max-age=1800; path=/; SameSite=Lax; Secure' + DOMAIN; } catch (e) {}
  }
  // One calm strip: every house by name, your own door at the right. Nothing moves, nothing snaps.
  var css = '.kh{position:relative;z-index:1000;display:flex;align-items:center;gap:clamp(18px,2.6vw,36px);height:30px;padding:0 clamp(16px,4vw,56px);background:#111;color:rgba(246,245,242,.56);font:400 10.5px/1 "Helvetica Neue",Helvetica,Arial,sans-serif;letter-spacing:.2em;text-transform:uppercase;white-space:nowrap;-webkit-font-smoothing:antialiased;overflow-x:auto;scrollbar-width:none;box-sizing:border-box;width:100%}'
    + '.kh::-webkit-scrollbar{display:none}'
    + '.kh .kh-k{display:inline-grid;place-items:center;flex:none;width:22px;height:22px;padding:0;border:0;background:none;color:inherit;cursor:pointer;opacity:.85}.kh .kh-k svg{width:11px;height:11px}.kh .kh-k:hover,.kh.open .kh-k{opacity:1;color:#f6f5f2}'
    + '.kh-menu{position:absolute;top:100%;left:clamp(8px,3vw,48px);z-index:1001;min-width:260px;padding:10px 0;background:#111;border:1px solid rgba(255,255,255,.08);box-shadow:0 18px 40px rgba(0,0,0,.35);text-transform:none;letter-spacing:0;white-space:normal}.kh-menu[hidden]{display:none}'
    + '.kh-mh{margin:4px 18px 8px;font-size:9.5px;letter-spacing:.24em;text-transform:uppercase;color:rgba(246,245,242,.45)}'
    + '.kh .kh-mi{display:flex;flex-direction:column;gap:3px;padding:9px 18px;color:#f6f5f2}.kh .kh-mi b{font-weight:500;font-size:13px;letter-spacing:.02em}.kh .kh-mi span{font-size:12px;color:rgba(246,245,242,.5)}.kh .kh-mi:hover{background:rgba(255,255,255,.05)}.kh .kh-mg{border-top:1px solid rgba(255,255,255,.08);margin-top:6px}'
    + '.kh{overflow:visible}'
    + '.kh-mag .k-nav__menu,.kh-mag .k-nav__toggle{display:none!important}.kh-mag .k-nav__inner{justify-content:space-between}'
    + '.kh.kh-embed{position:static;height:auto;padding:0;background:none;color:rgba(17,17,17,.5);gap:18px;margin-right:auto;width:auto}.kh.kh-embed .kh-h a[aria-current]{color:#111}.kh.kh-embed a:hover{color:#111}.kh.kh-embed .kh-you{color:#111}.kh.kh-embed .kh-r{margin-left:18px}.kh.kh-embed .kh-k:hover,.kh.kh-embed.open .kh-k{color:#111}.kh.kh-embed .kh-menu{left:0}'
    + '.kh .kh-h{display:flex;align-items:center;gap:clamp(18px,2.6vw,36px)}'
    + '.kh a{position:relative;display:inline-block;color:inherit;text-decoration:none;padding:6px 0;transition:color .4s ease}'
    + '.kh a:hover,.kh a:focus-visible{color:#f6f5f2;outline:none}'
    + '.kh .kh-h a[aria-current]{color:#f6f5f2}'
    + '.kh .kh-h a[aria-current]::after{content:"";position:absolute;left:0;right:0;bottom:2px;height:1px;background:currentColor}'
    + '.kh .kh-r{margin-left:auto;display:flex;align-items:center;gap:clamp(14px,2vw,24px)}'
    + '.kh .kh-gb{opacity:.7}'
    + '.kh .kh-you{color:#f6f5f2;opacity:.9}.kh .kh-you .kh-in{display:none}'
    + '.kh .kh-me{display:none}'
    + '.kh .kh-sh{display:none}'
    + '@media (max-width:960px){.kh .kh-fl{display:none}.kh .kh-sh{display:inline}}'
    + '@media (max-width:600px){.kh{gap:12px;letter-spacing:.1em;padding:0 14px;font-size:9.5px;overflow:visible;max-width:100vw;box-sizing:border-box}.kh .kh-h{gap:12px;white-space:nowrap}.kh .kh-gb{display:none}.kh .kh-h a:not([aria-current]):nth-child(n+4){display:none}.kh .kh-r{gap:12px;flex:none}}'
    + '@media print{.kh{display:none}}'
    // On a phone the bar stays out of the way (Will, 17 Oct: you need to see the images): it hides as you scroll; a
    // small K at the top left comes and goes like Instagram's, and a tap on it brings the bar in.
    // Put away, it is out of reach for everyone (#47): hidden once it has slid up, so no key, reader or press finds
    // its links above the screen; shown at once when the dot brings it in. In this script's own styles, so it holds
    // on every site that loads the bar, with or without Watermark's stylesheet.
    + '.kh.kh-m{position:fixed;top:0;left:0;right:0;transform:translateY(-100%);visibility:hidden;pointer-events:none;transition:transform .32s ease,visibility 0s linear .32s;box-shadow:0 6px 24px rgba(0,0,0,.35)}.kh.kh-m.on{transform:none;visibility:visible;pointer-events:auto;transition:transform .32s ease,visibility 0s}'
    + '.kh-dot{position:fixed;top:calc(10px + env(safe-area-inset-top));left:12px;z-index:999;width:34px;height:34px;border-radius:50%;border:0;padding:0;display:grid;place-items:center;background:rgba(17,17,17,.55);color:#f6f5f2;-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);opacity:0;transform:translateY(-6px);transition:opacity .35s ease,transform .35s ease;-webkit-tap-highlight-color:transparent}'
    + '.kh-dot svg{width:14px;height:14px}.kh-dot.up{opacity:.55;transform:none}.kh-dot.top{opacity:.9;transform:none}.kh-dot.gone{opacity:0;transform:translateY(-6px);pointer-events:none}';
  var KM = '<svg viewBox="0 0 51.66 51.88" fill="currentColor" aria-hidden="true"><path d="M20.35.14L.14,26V0c7.28,0,20.21.14,20.21.14Z"/><polygon points="51.66 51.88 31.73 51.84 27.51 45.27 38.12 32.14 51.66 51.88"/><polygon points="0 41.9 .14 51.71 9.97 51.84 51.66 .3 31.8 .14 0 41.9"/></svg>';
  function link(p) {
    var a = document.createElement('a');
    var other = fam(p.host) !== F;           // another domain: its cookie can't be read from here
    var back = p.id !== here && !other ? read(p.id) : '';
    a.href = p.path ? p.url : p.id === here ? p.url + '/' : p.url + (back && back.charAt(0) === '/' && !/^\/\//.test(back) ? back : '/') + (other ? '#kh' : '');
    var short = p.short || (p.id === 'studios' ? 'Studios' : '');
    if (short) { var f1 = document.createElement('span'); f1.className = 'kh-fl'; f1.textContent = p.name; var f2 = document.createElement('span'); f2.className = 'kh-sh'; f2.textContent = short; a.appendChild(f1); a.appendChild(f2); }
    else a.textContent = p.name;
    if (p.id === here) a.setAttribute('aria-current', 'site');
    var done = false;
    function pre() { if (done || p.id === here) return; done = true; var l = document.createElement('link'); l.rel = 'prefetch'; l.href = a.href; document.head.appendChild(l); }
    a.addEventListener('mouseenter', pre); a.addEventListener('touchstart', pre, { passive: true }); a.addEventListener('focus', pre);
    return a;
  }
  // Styles go in at once, so a bar the page renders itself is never seen unstyled.
  if (!document.getElementById('kh-css')) { var st = document.createElement('style'); st.id = 'kh-css'; st.textContent = css; (document.head || document.documentElement).appendChild(st); }
  function initials(n) { return String(n || '').split(/\s+/).filter(Boolean).slice(0, 2).map(function (x) { return x.charAt(0).toUpperCase(); }).join('') || 'Y'; }
  function build() {
    var bar = document.querySelector('.kh'), houses, pre = !!bar;
    if (pre) { // rendered by the page itself (Watermark): keep its links, refresh them so "back to where you were" works
      if (bar.querySelector('.kh-r')) return;
      var as = bar.querySelectorAll('a[data-p]'); houses = bar.querySelector('.kh-h') || document.createElement('span'); houses.className = 'kh-h';
      for (var j = 0; j < as.length; j++) for (var k = 0; k < P.length; k++) if (as[j].getAttribute('data-p') === P[k].id) { var nl = link(P[k]); if (as[j].parentNode === houses) as[j].replaceWith(nl); else { houses.appendChild(nl); as[j].remove(); } }
    } else { bar = document.createElement('nav'); bar.className = 'kh'; bar.setAttribute('aria-label', 'Krafft'); houses = document.createElement('span'); houses.className = 'kh-h'; for (var n = 0; n < P.length; n++) if (P[n].front) houses.appendChild(link(P[n])); }
    [].forEach.call(houses.querySelectorAll('a[data-p]'), function (a) { var p = P.filter(function (x) { return x.id === a.getAttribute('data-p'); })[0]; if (p && !p.front) a.remove(); });
    var kb = bar.querySelector('.kh-k');
    if (!kb) { kb = document.createElement('button'); kb.className = 'kh-k'; kb.type = 'button'; kb.setAttribute('aria-label', 'The houses of Krafft'); kb.innerHTML = KM; bar.appendChild(kb); }
    if (kb.parentNode !== bar || bar.firstChild !== kb) bar.insertBefore(kb, bar.firstChild);
    // Behind the K: the company and everything else, each with one line, and the guest book.
    var menu = document.createElement('div'); menu.className = 'kh-menu'; menu.hidden = true;
    var mh = '<p class="kh-mh">The house of Krafft</p>';
    P.forEach(function (p) { if (p.front) return; var a = link(p); mh += '<a class="kh-mi" href="' + a.href + '"><b>' + p.name + '</b>' + (p.line ? '<span>' + p.line + '</span>' : '') + '</a>'; });
    var chm = here === 'studios' ? 'studios' : here === 'dgc' ? 'dgc' : here === 'watermark' ? 'watermark' : 'krafft';
    mh += '<a class="kh-mi kh-mg" href="' + WM + '/guestbook?chapter=' + chm + '&from=' + encodeURIComponent(location.href.split('#')[0]) + '#sign"><b>Guest book</b><span>Sign it from any door</span></a>';
    menu.innerHTML = mh; bar.appendChild(menu);
    kb.addEventListener('click', function (e) { e.stopPropagation(); menu.hidden = !menu.hidden; bar.classList.toggle('open', !menu.hidden); });
    document.addEventListener('click', function (e) { if (!menu.hidden && !menu.contains(e.target) && e.target !== kb) { menu.hidden = true; bar.classList.remove('open'); } });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !menu.hidden) { menu.hidden = true; bar.classList.remove('open'); } });
    if (houses.parentNode !== bar) bar.appendChild(houses);
    var right = document.createElement('span'); right.className = 'kh-r';
    // The house guest book, from every door: a quiet line at the end of the bar.
    var gb = document.createElement('a'); gb.className = 'kh-gb'; gb.textContent = 'Guest book';
    var ch = here === 'studios' ? 'studios' : here === 'dgc' ? 'dgc' : here === 'watermark' ? 'watermark' : here === 'will' ? 'krafft' : 'krafft';
    gb.href = WM + '/guestbook?chapter=' + ch + '&from=' + encodeURIComponent(location.href.split('#')[0]) + '#sign';
    var you = document.createElement('a'); you.className = 'kh-you'; you.innerHTML = '<span class="kh-nm">Sign in</span>'; you.href = WM + '/signin'; right.appendChild(you);
    bar.appendChild(right);
    // On Studios the magazine keeps one top row (Will, 18 Oct: drop the subheader, make it the magazine): the
    // switch lives inside the theme's own header, beside its menu, instead of a strip above it.
    var nav = here === 'studios' && !STRIP ? document.querySelector('.k-nav__inner') : null;
    if (nav) { bar.classList.add('kh-embed'); nav.insertBefore(bar, nav.firstChild); document.documentElement.classList.add('kh-mag'); } // the theme's own Krafft menu gives way: the K holds the company
    else if (!pre) document.body.insertBefore(bar, document.body.firstChild);
    document.documentElement.classList.add('kh-on');
    // The phone: the bar out of the way, the K when you need it.
    // Watermark (Will, 18 Oct): no K by the wordmark; the house bar stays out of the way and the footer leads to Krafft.
    var quiet = !!document.querySelector('meta[name="kh-dot"][content="off"]');
    if (nav) quiet = false;
    if (nav) { /* embedded: always in its row, nothing to hide */ }
    else if (quiet && window.matchMedia && matchMedia('(max-width:760px) and (pointer:coarse)').matches) { bar.classList.add('kh-m'); bar.setAttribute('inert', ''); }
    else if (window.matchMedia && matchMedia('(max-width:760px) and (pointer:coarse)').matches && !document.querySelector('.kh-dot')) {
      bar.classList.add('kh-m');
      var dot = document.createElement('button'); dot.type = 'button'; dot.className = 'kh-dot top'; dot.setAttribute('aria-label', 'Krafft'); dot.innerHTML = KM;
      // A page with its own sticky header (Watermark): the ghost K sits in that row, beside the mark, never on it.
      var hdr = document.querySelector('header.top');
      if (hdr) { dot.className = 'kh-dot kh-in'; hdr.insertBefore(dot, hdr.firstChild); } else document.body.appendChild(dot);
      var inRow = !!hdr;
      var lastY = window.pageYOffset || 0, idle;
      function state() { if (bar.classList.contains('on')) bar.removeAttribute('inert'); else bar.setAttribute('inert', ''); if (inRow) return; var y = window.pageYOffset || 0; if (bar.classList.contains('on')) { dot.className = 'kh-dot gone'; return; } if (y < 24) dot.className = 'kh-dot top'; else if (y < lastY - 4) dot.className = 'kh-dot up'; else if (y > lastY + 4) dot.className = 'kh-dot gone'; lastY = y; }
      window.addEventListener('scroll', function () { if (bar.classList.contains('on')) bar.classList.remove('on'); state(); clearTimeout(idle); idle = setTimeout(function () { if (!inRow && !dot.classList.contains('top')) dot.className = 'kh-dot up'; }, 1600); }, { passive: true });
      dot.addEventListener('click', function () { bar.classList.add('on'); state(); });
      document.addEventListener('click', function (e) { if (bar.classList.contains('on') && !bar.contains(e.target) && !dot.contains(e.target)) { bar.classList.remove('on'); state(); } });
      state();
    }
    try {
      fetch(WM + '/api/me', { credentials: 'include' }).then(function (r) { return r.json(); }).then(function (me) {
        if (!me || !me.in) return;
        you.innerHTML = '<span class="kh-nm">' + ((me.name || 'You').split(' ')[0]).replace(/[<>&]/g, '') + '</span>';
        you.href = me.maker ? WM + '/account' : WM + '/yours'; you.title = me.maker ? 'Your studio' : 'Your gallery';
      }).catch(function () {});
    } catch (e) {}
  }

  // krafftco.com/license and Watermark, joined: when the photograph is held on Watermark, each use is
  // bought there at once and the photograph can be collected; with no photograph, the uses lead to the collection.
  if (/(^|\.)krafftco\.com$/.test(h) && /^\/license\/?$/.test(location.pathname)) {
    var WMB = WM, USE = { Editorial: 'editorial', Commercial: 'commercial', Campaign: 'campaign', Print: 'print' };
    var lic = function () {
      var r = document.querySelector('.wl'); if (!r) return;
      var img = new URLSearchParams(location.search).get('image') || '';
      var set = function (w) {
        [].forEach.call(r.querySelectorAll('.wl-use'), function (li) {
          var go = li.querySelector('.wl-go'), t = li.getAttribute('data-tier'); if (!go || !USE[t]) return;
          go.href = w ? w.license + '?use=' + USE[t] : WMB + '/collection';
          go.firstChild.textContent = w ? 'Continue on Watermark ' : 'Choose a photograph on Watermark ';
          go.addEventListener('click', function (e) { e.stopImmediatePropagation(); }, true);
          var ta = li.querySelector('textarea'); if (ta) ta.addEventListener('input', function () { setTimeout(function () { go.href = w ? w.license + '?use=' + USE[t] : WMB + '/collection'; }, 0); });
        });
        if (w && w.collect && !r.querySelector('.wk-col')) {
          var a = document.createElement('a'); a.className = 'wk-col'; a.href = w.page;
          a.innerHTML = '<span><svg viewBox="0 0 51.66 51.88" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M20.35.14L.14,26V0c7.28,0,20.21.14,20.21.14Z"/><polygon points="51.66 51.88 31.73 51.84 27.51 45.27 38.12 32.14 51.66 51.88"/><polygon points="0 41.9 .14 51.71 9.97 51.84 51.66 .3 31.8 .14 0 41.9"/></svg></span>Or collect it: yours to keep, numbered';
          a.setAttribute('style', 'display:inline-flex;align-items:center;gap:14px;margin:-12px 0 36px;font-size:11.5px;letter-spacing:.24em;text-transform:uppercase;color:#eee8dd;text-decoration:none;border-bottom:0');
          a.firstChild.setAttribute('style', 'display:grid;place-items:center;width:40px;height:40px;border-radius:50%;background:#eee8dd;color:#0d0b09');
          var dek = r.querySelector('.wl-dek'); if (dek) dek.insertAdjacentElement('afterend', a);
        }
      };
      if (!img) return set(null);
      fetch(WMB + '/api/match?src=' + encodeURIComponent(img)).then(function (x) { return x.json(); }).then(function (j) { if (j && j.work) set(j.work); }).catch(function () {});
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(lic, 0); }); else setTimeout(lic, 0);
  }

  // krafftco.com/watermark: "Go further" leads into the living collection, not away from it.
  if (/(^|\.)krafftco\.com$/.test(h) && /^\/watermark\/?$/.test(location.pathname)) {
    var wmp = function () {
      var ul = document.querySelector('.wm .wm-links'); if (!ul || ul.getAttribute('data-wm')) return; ul.setAttribute('data-wm', '1');
      var W = WM;
      var row = function (href, t, s) { var li = document.createElement('li'); li.innerHTML = '<a href="' + href + '"><span>' + t + '<i></i></span><small>' + s + '</small></a>'; return li; };
      [].forEach.call(ul.querySelectorAll('a'), function (a) {
        if (/studios\.krafftco\.com\/?$/.test(a.href)) { a.href = W + '/collection'; a.removeAttribute('target'); a.querySelector('span').firstChild.textContent = 'Walk the collection'; a.querySelector('small').textContent = 'Krafft Studios'; }
        if (/\/license$/.test(a.getAttribute('href') || '')) { a.querySelector('small').textContent = 'Four uses'; }
      });
      var first = ul.children[1] || null;
      [row(W + '/series/the-great-rooms', 'The Great Rooms', 'A series'), row(W + '/collectors', 'The collectors', 'Founding 100'), row(W + '/m/will-fullerton#patron', 'Become a patron', 'Patronage')]
        .forEach(function (li) { ul.insertBefore(li, first ? first.nextSibling : null); first = li; });
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wmp); else wmp();
  }
  // A page that renders the bar itself says so; wait for it to be parsed, then refresh its links.
  var own = document.querySelector('meta[name="kh"]');
  if (own) { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build); else build(); }
  else if (document.body) build();
  else if (window.MutationObserver) { // insert the moment <body> exists, before first paint, so nothing jumps
    var mo = new MutationObserver(function () { if (document.body) { mo.disconnect(); build(); } });
    mo.observe(document.documentElement, { childList: true });
  } else document.addEventListener('DOMContentLoaded', build);
})();
