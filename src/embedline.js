// The embed, as one line (#353; Will, 7 Dec: "the vessel or the unit that can live in websites all around the
// world... they could either insert into their site or get a license"). One place says whether a work may be
// embedded and what the line is, so the work page, the API and oEmbed never disagree.
//   - The maker's say: rules.embed === false turns it off for that work. Work kept back or not on view never is.
//   - The line carries the picture's proportions, so the page does not jump while it loads, and a plain credited
//     link inside it, which is what a reader gets if the script never arrives.
const R = require('./rules');
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const allowed = w => !!w && w.status === 'held' && !Number(w.keep_back || 0) && R.parse(w.rules).embed !== false;
function line(base, w, makerName, { maxWidth = null } = {}) {
  const dims = w.width && w.height ? ` width="${Number(w.width)}" height="${Number(w.height)}"` : '';
  const style = maxWidth ? ` style="max-width:${Number(maxWidth)}px"` : '';
  return `<script src="${base}/embed.js" defer></script>\n<watermark-image work="${esc(w.slug)}"${dims}${style}><a href="${base}/w/${esc(w.slug)}">${esc(w.title)}, photograph by ${esc(makerName)}. Held on Watermark.</a></watermark-image>`;
}
module.exports = { allowed, line };
