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
    var here = f && Math.abs(f.w - innerWidth) <= 2 && Math.abs(f.h - innerHeight) <= 2;
    n.textContent = f && f.gap > 0 && here ? 'Fitted on this device: Wander and the bar reach the foot of this screen.' : !short() ? 'This screen needs no fitting: the window and its frame agree.' : f && f.gap > 0 ? 'A fit is kept for a window of ' + f.w + ' × ' + f.h + '; this window is ' + innerWidth + ' × ' + innerHeight + '. Tap the gold strip at the foot of the screen to fit this one.' : 'Not fitted yet. Scroll to the top of this page and tap the gold strip at the very foot of the screen.';
  }
  function keep(gap) { try { if (gap > 0) localStorage.setItem(KEY, JSON.stringify({ w: innerWidth, h: innerHeight, gap: gap, at: Date.now() })); else localStorage.removeItem(KEY); } catch (e) { /* a private window keeps nothing */ } apply(); say(); draw(); }
  // How far the window reaches past the frame that fixed things are laid in. On the Duo (4 Dec, its own numbers): the
  // window 951, the frame 869, the status bar 82. Where they agree there is nothing to fit.
  function short() { var g = Math.round(innerHeight - document.documentElement.clientHeight); return APP && g >= 8 && g <= 240 ? g : 0; }
  function draw() {
    var vv = window.visualViewport || {}, f = kept(), t = $('scf-t');
    var rows = [['window inner', innerWidth + ' × ' + innerHeight], ['window outer', outerWidth + ' × ' + outerHeight], ['screen', screen.width + ' × ' + screen.height], ['screen avail', screen.availWidth + ' × ' + screen.availHeight],
      ['visual viewport', Math.round(vv.width) + ' × ' + Math.round(vv.height) + ' at ' + Math.round(vv.offsetTop || 0)], ['document client', document.documentElement.clientWidth + ' × ' + document.documentElement.clientHeight],
      ['100vh', h('scf-vh')], ['100svh', h('scf-svh')], ['100dvh', h('scf-dvh')], ['100lvh', h('scf-lvh')], ['safe top', h('scf-st')], ['safe bottom', h('scf-sb')], ['pixel ratio', devicePixelRatio],
      ['navigator.standalone', String(navigator.standalone)], ['display standalone', mm('(display-mode: standalone)')], ['display fullscreen', mm('(display-mode: fullscreen)')], ['display browser', mm('(display-mode: browser)')],
      ['two segments across', mm('(horizontal-viewport-segments: 2)')], ['two segments down', mm('(vertical-viewport-segments: 2)')], ['portrait', mm('(orientation: portrait)')],
      ['window past its frame', short() + ' (inner height less document client height)'], ['kept', f ? f.gap + ' at ' + f.w + ' × ' + f.h : 'nothing']];
    if (t) { t.textContent = ''; var tb = document.createElement('tbody'); rows.forEach(function (r) { var tr = document.createElement('tr'), a = document.createElement('td'), b = document.createElement('td'); a.textContent = r[0]; b.textContent = r[1]; tr.appendChild(a); tr.appendChild(b); tb.appendChild(tr); }); t.appendChild(tb); }
    // One gold strip, laid in the document (not fixed: a fixed thing is not drawn there) over the band itself. If it can
    // be seen and tapped, the house can draw and be touched there.
    var old = document.getElementById('scf-strip'); if (old) old.remove();
    var g = short(); if (!g) return;
    var b = document.createElement('button'); b.type = 'button'; b.id = 'scf-strip'; b.className = 'scf-strip' + (f && f.gap === g ? ' on' : '');
    b.style.top = document.documentElement.clientHeight + 'px'; b.style.height = g + 'px'; b.setAttribute('data-gap', g);
    b.textContent = f && f.gap === g ? 'Fitted. Open Wander.' : 'Tap this gold strip';
    b.addEventListener('click', function () { keep(g); });
    document.body.appendChild(b); if (!window.__scfTop) { window.__scfTop = 1; scrollTo(0, 0); }
  }
  var u = $('scf-undo'); if (u) u.addEventListener('click', function () { keep(0); });
  var again = function () { apply(); say(); draw(); };
  again(); addEventListener('resize', again); if (window.visualViewport) window.visualViewport.addEventListener('resize', again); setTimeout(again, 600); setTimeout(again, 1800);
})();
