// Fit this screen (Will, 4 Dec, the iPhone Duo again: "after all our attempts… we need to get the dimensions right for
// Wander; why is it so hard"). It is hard because the installed app, on some phones, is told a window shorter than the
// screen it is drawn on, by an amount no session could measure without the phone: two repairs were guessed (1.97.2,
// 1.98.1) and withdrawn (1.100.1), the second having pushed the bar out of reach. On 4 Dec his screenshot showed the
// band below the bar in the page's own colour, the same height as the band above the picture; reports from others on
// the same system say the window's height falls short by exactly the status bar's. That is a likelihood, not a
// measurement, so nothing is assumed here.
//
// /screen is where the person holding the phone settles it. The page works out every amount the foot might be short
// by, from what the device reports, and sets a gold bar at each depth below the window's foot. The lowest gold bar the
// person can see and tap is, by that tap, a place this screen draws and a finger reaches. The amount is kept on the
// device (localStorage `wm-foot`, with the window's size it was found at); the head's script (views.js) applies it as
// `--foot` and `html.foot` only while the window is that size, so a fold or a turn goes back to plain; and Wander, the
// easel and the bar reach down by it (style.css, `html.foot`). Bar A is the window's own foot: tapping it undoes.
// Nothing is sent to the house. The page also prints the numbers, for a screenshot.
'use strict';
function mountScreenFit(app, { V }) {
  app.get('/screen', (req, res) => {
    res.set('Cache-Control', 'no-store'); res.set('X-Robots-Tag', 'noindex');
    res.send(V.layout({ title: 'Fit this screen · Watermark', path: '/screen', bare: true, body: `<main class="scf" id="scf">
<h1>Fit this screen.</h1>
<p class="scf-l">On some phones the installed app is told its window ends above the bottom of the screen, and a dark band is left under the bar. This page finds how far the house can reach on the screen in your hand.</p>
<ol class="scf-how"><li>Look at the very bottom of the screen for gold bars with letters.</li><li>Tap the <b>lowest</b> gold bar you can see whole.</li><li>Open Wander. The bar should sit at the foot of the screen.</li></ol>
<p class="scf-now" id="scf-now" role="status" aria-live="polite"></p>
<p class="scf-acts"><button type="button" class="scf-undo" id="scf-undo">End at the window’s foot (undo)</button><a class="scf-undo" href="/wander">Open Wander</a></p>
<h2>What this screen reports</h2>
<table class="scf-t" id="scf-t"><tbody><tr><td>Reading the screen…</td><td></td></tr></tbody></table>
<p class="scf-l">A screenshot of this page, taken from the installed app, tells the house the rest. Nothing on this page is sent anywhere.</p>
<div class="scf-bars" id="scf-bars" aria-label="Gold bars at the depths this screen might reach"></div>
<i class="scf-m" id="scf-lvh" style="height:100lvh"></i><i class="scf-m" id="scf-svh" style="height:100svh"></i><i class="scf-m" id="scf-dvh" style="height:100dvh"></i><i class="scf-m" id="scf-vh" style="height:100vh"></i><i class="scf-m" id="scf-sb" style="height:env(safe-area-inset-bottom)"></i><i class="scf-m" id="scf-st" style="height:env(safe-area-inset-top)"></i>
</main><script src="/static/screenfit.js?v=2" defer></script>` }));
  });
}
module.exports = { mountScreenFit };
