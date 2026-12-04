// Fit this screen (Will, 4 Dec, the iPhone Duo again: "after all our attempts… we need to get the dimensions right for
// Wander; why is it so hard"). It is hard because the installed app, on some phones, is told a window shorter than the
// screen it is drawn on, by an amount no session could measure without the phone: two repairs were guessed (1.97.2,
// 1.98.1) and withdrawn (1.100.1), the second having pushed the bar out of reach. On 4 Dec his screenshot showed the
// band below the bar in the page's own colour, the same height as the band above the picture; reports from others on
// the same system say the window's height falls short by exactly the status bar's. That is a likelihood, not a
// measurement, so nothing is assumed here.
//
// 4 Dec, 10:10, the Duo's own numbers at last (his screenshot of this page, cover display, installed): window inner
// 669 × 951, 100vh = 100dvh = 100lvh = 951, document client height 869, 100svh 869, safe top 82, safe bottom 34, screen
// 457 × 678, visual viewport height 0. The window is the whole screen; the frame position:fixed is laid in is shorter
// by the status bar; and a fixed thing set below that frame was not drawn (the first version of this page set fixed
// gold bars there: none showed), while the page's own text ran to the foot of the screen. So the band was never a
// short window: Wander's room and the bar are fixed, and fixed stops 82 above the foot.
//
// /screen now sets one gold strip, laid in the document over the band (from the frame's foot to the window's). A tap
// on it is proof the house can draw and be touched there, and keeps the fit on the device (`wm-foot`: the gap and the
// window it was found at). The head's script (views.js) sets `html.foot` only while the window is that size; fitted,
// Wander's room, the easel and the bar are laid in the document, 100dvh tall (style.css). Undo is at the top of the
// page. Nothing is sent to the house. The page prints the numbers, for a screenshot.
'use strict';
function mountScreenFit(app, { V }) {
  app.get('/screen', (req, res) => {
    res.set('Cache-Control', 'no-store'); res.set('X-Robots-Tag', 'noindex');
    res.send(V.layout({ title: 'Fit this screen · Watermark', path: '/screen', bare: true, body: `<main class="scf" id="scf">
<h1>Fit this screen.</h1>
<p class="scf-l">On some phones the installed app is told its window ends above the bottom of the screen, and a dark band is left under the bar. This page finds how far the house can reach on the screen in your hand.</p>
<ol class="scf-how"><li>Stay at the top of this page.</li><li>Look at the very bottom of the screen for a gold strip, and tap it.</li><li>Open Wander. The bar should sit at the foot of the screen.</li></ol>
<p class="scf-now" id="scf-now" role="status" aria-live="polite"></p>
<p class="scf-acts"><button type="button" class="scf-undo" id="scf-undo">End at the window’s foot (undo)</button><a class="scf-undo" href="/wander">Open Wander</a></p>
<h2>What this screen reports</h2>
<table class="scf-t" id="scf-t"><tbody><tr><td>Reading the screen…</td><td></td></tr></tbody></table>
<p class="scf-l">A screenshot of this page, taken from the installed app, tells the house the rest. Nothing on this page is sent anywhere.</p>
<i class="scf-m" id="scf-lvh" style="height:100lvh"></i><i class="scf-m" id="scf-svh" style="height:100svh"></i><i class="scf-m" id="scf-dvh" style="height:100dvh"></i><i class="scf-m" id="scf-vh" style="height:100vh"></i><i class="scf-m" id="scf-sb" style="height:env(safe-area-inset-bottom)"></i><i class="scf-m" id="scf-st" style="height:env(safe-area-inset-top)"></i>
</main><script src="/static/screenfit.js?v=3" defer></script>` }));
  });
}
module.exports = { mountScreenFit };
