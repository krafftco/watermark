// Fit this screen (src/screenfit.js): gold bars at every depth the foot might be, and the tap that settles it.
(function () {
  'use strict';
  var KEY = 'wm-foot', $ = function (i) { return document.getElementById(i); };
  var APP = document.documentElement.classList.contains('wm-app'); // the installed app (the head's script says so)
  var h = function (i) { var e = $(i); return e ? e.offsetHeight : 0; };
  var mm = function (q) { try { return matchMedia(q).matches ? 'yes' : 'no'; } catch (e) { return '?'; } };
  var kept = function () { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } };
  function apply() { // as the head's script does, at once, so the house's own bar is seen to move on this page
    var d = document.documentElement, f = kept();
    if (f && f.gap > 0 && f.gap <= 240 && Math.abs(f.w - innerWidth) <= 2 && Math.abs(f.h - innerHeight) <= 2) { d.style.setProperty('--foot', f.gap + 'px'); d.classList.add('foot'); } else { d.style.removeProperty('--foot'); d.classList.remove('foot'); }
  }
  function say() {
    var f = kept(), n = $('scf-now'); if (!n) return;
    if (!APP) { n.textContent = 'This is a browser’s tab, where nothing needs fitting. Open this page inside the installed app: Find, then the word “screen”.'; return; }
    n.textContent = f && f.gap > 0 ? (Math.abs(f.w - innerWidth) <= 2 && Math.abs(f.h - innerHeight) <= 2 ? 'Kept on this device: the house reaches ' + f.gap + ' points below the window’s foot on this screen.' : 'A fit is kept for a window of ' + f.w + ' × ' + f.h + '; this window is ' + innerWidth + ' × ' + innerHeight + ', so nothing is moved here. Tap a gold bar to fit this one.') : 'Nothing is moved: the house ends at the window’s foot.';
  }
  function keep(gap) { try { if (gap > 0) localStorage.setItem(KEY, JSON.stringify({ w: innerWidth, h: innerHeight, gap: gap, at: Date.now() })); else localStorage.removeItem(KEY); } catch (e) { /* a private window keeps nothing */ } apply(); say(); draw(); }
  function cands() {
    var ih = innerHeight, vv = window.visualViewport || {}, raw = [
      ['large viewport', h('scf-lvh') - ih], ['safe top', h('scf-st')], ['screen', screen.height - ih], ['screen, turned', screen.width - ih],
      ['screen avail', screen.availHeight - ih], ['outer window', outerHeight - ih], ['large less dynamic', h('scf-lvh') - h('scf-dvh')], ['safe top and bottom', h('scf-st') + h('scf-sb')]
    ], out = [{ gap: 0, why: ['the window’s foot'] }];
    if (!APP) return out; // in a browser's tab there is no band to fit, and a bar below the window could never be reached
    raw.forEach(function (r) { var g = Math.round(r[1]); if (!(g >= 4 && g <= 240)) return; var m = out.filter(function (o) { return Math.abs(o.gap - g) <= 1; })[0]; if (m) m.why.push(r[0]); else out.push({ gap: g, why: [r[0]] }); });
    if (out.length < 3) [30, 60, 90].forEach(function (g) { if (!out.some(function (o) { return Math.abs(o.gap - g) <= 6; })) out.push({ gap: g, why: ['a step, in case'] }); }); // a device that reports nothing useful still gets a ladder to try
    return out.sort(function (a, b) { return a.gap - b.gap; }).slice(0, 7);
  }
  function draw() {
    var vv = window.visualViewport || {}, f = kept(), c = cands(), box = $('scf-bars'), t = $('scf-t');
    var rows = [['window inner', innerWidth + ' × ' + innerHeight], ['window outer', outerWidth + ' × ' + outerHeight], ['screen', screen.width + ' × ' + screen.height], ['screen avail', screen.availWidth + ' × ' + screen.availHeight],
      ['visual viewport', Math.round(vv.width) + ' × ' + Math.round(vv.height) + ' at ' + Math.round(vv.offsetTop || 0)], ['document client', document.documentElement.clientWidth + ' × ' + document.documentElement.clientHeight],
      ['100vh', h('scf-vh')], ['100svh', h('scf-svh')], ['100dvh', h('scf-dvh')], ['100lvh', h('scf-lvh')], ['safe top', h('scf-st')], ['safe bottom', h('scf-sb')], ['pixel ratio', devicePixelRatio],
      ['navigator.standalone', String(navigator.standalone)], ['display standalone', mm('(display-mode: standalone)')], ['display fullscreen', mm('(display-mode: fullscreen)')], ['display browser', mm('(display-mode: browser)')],
      ['two segments across', mm('(horizontal-viewport-segments: 2)')], ['two segments down', mm('(vertical-viewport-segments: 2)')], ['portrait', mm('(orientation: portrait)')],
      ['gold bars', c.map(function (o, i) { return 'ABCDEFG'.charAt(i) + ' +' + o.gap + ' (' + o.why.join(', ') + ')'; }).join('; ')], ['kept', f ? f.gap + ' at ' + f.w + ' × ' + f.h : 'nothing']];
    if (t) { t.textContent = ''; var tb = document.createElement('tbody'); rows.forEach(function (r) { var tr = document.createElement('tr'), a = document.createElement('td'), b = document.createElement('td'); a.textContent = r[0]; b.textContent = r[1]; tr.appendChild(a); tr.appendChild(b); tb.appendChild(tr); }); t.appendChild(tb); }
    if (!box) return; box.textContent = '';
    c.forEach(function (o, i) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'scf-bar' + (f && f.gap === o.gap ? ' on' : (!f && !o.gap ? ' on' : ''));
      b.style.left = (i * 100 / c.length) + '%'; b.style.width = (100 / c.length) + '%'; b.style.bottom = (-o.gap) + 'px';
      b.setAttribute('data-gap', o.gap); b.setAttribute('aria-label', 'Bar ' + 'ABCDEFG'.charAt(i) + ': ' + (o.gap ? o.gap + ' points below the window’s foot' : 'the window’s foot'));
      var s = document.createElement('span'); s.textContent = 'ABCDEFG'.charAt(i) + (o.gap ? ' +' + o.gap : ''); b.appendChild(s);
      b.addEventListener('click', function () { keep(o.gap); });
      box.appendChild(b);
    });
  }
  var u = $('scf-undo'); if (u) u.addEventListener('click', function () { keep(0); });
  var again = function () { apply(); say(); draw(); };
  again(); addEventListener('resize', again); if (window.visualViewport) window.visualViewport.addEventListener('resize', again); setTimeout(again, 600); setTimeout(again, 1800);
})();
