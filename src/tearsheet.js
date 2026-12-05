// The tear sheet and the checklist (Will, 5 Dec: "fit into what the artists and the galleries are already doing"). A
// gallery asks an artist for two papers: a tear sheet (one work to a page: the picture, and under it the caption in the
// order the trade writes it: artist, title, year, medium, edition) and a checklist (a group of works, numbered, each
// with a small picture and the same caption). The house sets both as PDFs from what is already on the work's record.
//
//   /account/sheet.pdf?slugs=a          one work: the tear sheet
//   /account/sheet.pdf?slugs=a,b,c      several: a checklist, in the order the works were made
//   /account/series/:slug/checklist.pdf a series, in the series' own order
//
// The maker's own works only, to the maker (or the Studio standing in). A part of the caption that is not on the record
// is left out; the house writes nothing in its place and names no price. The picture is the house's screen copy, never
// the master. A checklist holds at most MOST works (one screen copy is read for each).
'use strict';
const PDFDocument = require('pdfkit');
const MOST = 60;
const COLS = 'w.id, w.slug, w.title, w.place, w.taken_at, w.created_at, w.accession, w.medium, w.credit, w.edition_size, w.width, w.height, w.original_file, w.maker_id, w.status';

function mountTearSheet(app, { db, V, C, makerOf, imageOf }) {
  const { tidy } = V;
  const host = String(C.base || '').replace(/^https?:\/\//, '').replace(/\/$/, '');
  const yearOf = w => (String(w.taken_at || '').match(/^(\d{4})/) || [])[1] || '';
  const titleOf = w => tidy(w.title).replace(/[.\s]+$/, '');
  // The caption's lines after the artist and the title, in the trade's order; only what the record holds.
  const lines = w => [w.medium ? String(w.medium).trim() : '', Number(w.edition_size) > 0 ? `Edition of ${Number(w.edition_size)}` : '', w.place ? String(w.place).trim() : ''].filter(Boolean);
  const own = (m, slugs) => {
    const list = [...new Set(String(slugs || '').split(',').map(x => x.trim()).filter(Boolean))].slice(0, MOST); if (!list.length) return [];
    return db.prepare(`SELECT ${COLS} FROM works w WHERE w.maker_id = ? AND w.status IN ('held','hidden') AND w.slug IN (${list.map(() => '?').join(',')}) ORDER BY COALESCE(w.taken_at, w.created_at), w.id LIMIT ${MOST}`).all(m.id, ...list);
  };
  const inSeries = (m, slug) => {
    const s = db.prepare('SELECT id, slug, title FROM maker_series WHERE slug = ? AND maker_id = ?').get(String(slug || ''), m.id); if (!s) return null;
    const ws = db.prepare(`SELECT ${COLS} FROM maker_series_works x JOIN works w ON w.id = x.work_id LEFT JOIN maker_series_chapters c ON c.id = x.chapter_id WHERE x.series_id = ? AND w.maker_id = ? AND w.status IN ('held','hidden') ORDER BY COALESCE(c.pos, -1), x.pos, w.id LIMIT ${MOST}`).all(s.id, m.id);
    return { s, ws };
  };
  const pic = async w => { try { return await imageOf(w); } catch (e) { return null; } };
  const INK = '#111', MU = '#6a6a6a', LN = '#cfcfcf';
  const foot = (doc, m, W, H, M) => {
    doc.font('Helvetica').fontSize(7.5).fillColor(MU);
    doc.text(`${m.name} · ${host}/m/${m.handle}`, M, H - M + 14, { width: W - 2 * M, align: 'left', lineBreak: false });
    doc.text('Watermark', M, H - M + 14, { width: W - 2 * M, align: 'right', lineBreak: false });
  };

  // One work to a page: the picture whole in the upper part, the caption beneath it, the record and the door at the foot.
  async function sheet(doc, m, w) {
    const W = doc.page.width, H = doc.page.height, M = 54; const boxH = H * 0.6 - M;
    const buf = await pic(w);
    if (buf) { try { doc.image(buf, M, M, { fit: [W - 2 * M, boxH], align: 'center', valign: 'bottom' }); } catch (e) { /* unreadable: the caption still stands */ } }
    let y = M + boxH + 30;
    doc.font('Times-Roman').fontSize(18).fillColor(INK).text(m.name, M, y, { width: W - 2 * M }); y = doc.y + 4;
    const yr = yearOf(w);
    doc.font('Times-Italic').fontSize(13).text(titleOf(w), M, y, { width: W - 2 * M, continued: !!yr }); if (yr) doc.font('Times-Roman').text(`, ${yr}`);
    doc.font('Times-Roman').fontSize(11).fillColor(INK); for (const l of lines(w)) doc.text(l, M, doc.y + 2, { width: W - 2 * M });
    if (w.credit) doc.fillColor(MU).text(String(w.credit).trim(), M, doc.y + 2, { width: W - 2 * M });
    y = Math.max(doc.y + 18, H - M - 78);
    doc.moveTo(M, y).lineTo(W - M, y).lineWidth(0.5).strokeColor(LN).stroke(); y += 10;
    const row = (k, v) => { if (!v) return; doc.font('Helvetica').fontSize(7).fillColor(MU).text(k.toUpperCase(), M, y, { characterSpacing: 1.2, width: 110, lineBreak: false }); doc.font('Times-Roman').fontSize(10.5).fillColor(INK).text(v, M + 112, y - 2, { width: W - 2 * M - 112, lineBreak: false }); y += 16; };
    row('On the register', w.accession ? `${w.accession} · ${host}/w/${w.slug}` : `${host}/w/${w.slug}`);
    row('Enquiries', `${host}/commission?to=${m.handle}`);
    foot(doc, m, W, H, M);
  }

  // A group: a heading, then each work on a row: its number, a small picture, the caption.
  async function checklist(doc, m, ws, title) {
    const W = doc.page.width, H = doc.page.height, M = 54, ROW = 118, PIC = 96; let y = M;
    const head = first => {
      doc.font('Times-Roman').fontSize(first ? 20 : 11).fillColor(INK).text(m.name, M, y, { width: W - 2 * M }); y = doc.y + (first ? 2 : 0);
      doc.font('Helvetica').fontSize(8).fillColor(MU).text(`${title ? `${title} · ` : ''}Checklist · ${ws.length} ${ws.length === 1 ? 'work' : 'works'} · ${new Date().toISOString().slice(0, 10)}`.toUpperCase(), M, y + 2, { characterSpacing: 1.2, width: W - 2 * M }); y = doc.y + 12;
      doc.moveTo(M, y).lineTo(W - M, y).lineWidth(0.5).strokeColor(LN).stroke(); y += 12;
    };
    head(true);
    for (let i = 0; i < ws.length; i++) {
      const w = ws[i];
      if (y + ROW > H - M) { foot(doc, m, W, H, M); doc.addPage(); y = M; head(false); }
      doc.font('Helvetica').fontSize(8).fillColor(MU).text(String(i + 1), M, y + 2, { width: 22, lineBreak: false });
      const buf = await pic(w); if (buf) { try { doc.image(buf, M + 26, y, { fit: [PIC * 1.5, PIC], align: 'left', valign: 'top' }); } catch (e) { /* the row keeps its words */ } }
      const x = M + 26 + PIC * 1.5 + 16, cw = W - M - x; const yr = yearOf(w);
      doc.font('Times-Italic').fontSize(11.5).fillColor(INK).text(titleOf(w), x, y, { width: cw, continued: !!yr }); if (yr) doc.font('Times-Roman').text(`, ${yr}`);
      doc.font('Times-Roman').fontSize(10).fillColor(INK); for (const l of lines(w)) doc.text(l, x, doc.y + 1, { width: cw });
      if (w.accession) doc.font('Helvetica').fontSize(7.5).fillColor(MU).text(w.accession, x, doc.y + 3, { width: cw, characterSpacing: 0.8 });
      y += ROW;
    }
    foot(doc, m, W, H, M);
  }

  async function send(res, m, ws, title) {
    const one = ws.length === 1;
    const name = `${m.handle}-${one ? ws[0].slug : (title ? String(title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'checklist' : 'checklist')}${one ? '' : '-checklist'}.pdf`;
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${name}"`, 'Cache-Control': 'private, no-store' });
    const doc = new PDFDocument({ size: 'LETTER', margins: { top: 54, left: 54, right: 54, bottom: 18 }, // the foot is set by hand under the 54pt line; a deeper margin would turn the page for it
      info: { Title: one ? `${m.name}, ${titleOf(ws[0])}` : `${m.name}: ${title || 'Checklist'}`, Author: m.name, Creator: 'Watermark' } });
    doc.pipe(res);
    try { if (one) await sheet(doc, m, ws[0]); else await checklist(doc, m, ws, title); } catch (e) { console.error('[tear sheet]', e.message); }
    doc.end();
  }
  const need = (req, res) => { const m = makerOf(req); if (!m) { res.redirect('/signin?next=' + encodeURIComponent('/account/table')); return null; } return m; };
  const none = (res, back) => res.redirect(303, `${back}?ok=` + encodeURIComponent('Nothing of yours was found to set on paper.'));

  app.get('/account/sheet.pdf', async (req, res) => { const m = need(req, res); if (!m) return; const ws = own(m, req.query.slugs); if (!ws.length) return none(res, '/account/table'); await send(res, m, ws, ''); });
  app.get('/account/series/:slug/checklist.pdf', async (req, res) => { const m = need(req, res); if (!m) return; const got = inSeries(m, req.params.slug); if (!got || !got.ws.length) return none(res, '/account/series'); await send(res, m, got.ws, got.s.title); });

  app.locals.tearSheet = { own, inSeries, lines, MOST };
  return app.locals.tearSheet;
}
module.exports = { mountTearSheet };
