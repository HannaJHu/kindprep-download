// Turns a file into text an AI can read. PDFs and text files as they are; KiCad board and
// schematic files as a short summary (parts, what each pin connects to, nets, track widths, copper pours),
// because the raw file is mostly coordinates and would fill the prompt with numbers.
const path = require('path');

const TEXT_EXT = new Set(['.txt', '.md', '.csv', '.json', '.ino', '.c', '.h', '.cpp', '.py', '.m']);
const KICAD_EXT = new Set(['.kicad_pcb', '.kicad_sch']);

// A tiny reader for KiCad's (nested (lists "of" words)) format.
function parseSexpr(text) {
  const root = []; const stack = [root]; let i = 0; const n = text.length;
  while (i < n) {
    const c = text[i];
    if (c === '(') { const l = []; stack[stack.length - 1].push(l); stack.push(l); i++; }
    else if (c === ')') { if (stack.length > 1) stack.pop(); i++; }
    else if (c === '"') {
      let j = i + 1; let s = '';
      while (j < n && text[j] !== '"') { if (text[j] === '\\' && j + 1 < n) { s += text[j + 1]; j += 2; } else s += text[j++]; }
      stack[stack.length - 1].push(s); i = j + 1;
    } else if (/\s/.test(c)) i++;
    else { let j = i; while (j < n && !/[\s()"]/.test(text[j])) j++; stack[stack.length - 1].push(text.slice(i, j)); i = j; }
  }
  return root[0] || [];
}
const kids = (l, head) => (Array.isArray(l) ? l.filter((x) => Array.isArray(x) && x[0] === head) : []);
const kid = (l, head) => kids(l, head)[0];
const prop = (l, name) => kids(l, 'property').find((p) => p[1] === name)?.[2] || '';
const lastStr = (l) => (l ? [...l].reverse().find((x) => typeof x === 'string' && x !== l[0] && !/^-?\d+(\.\d+)?$/.test(x)) || '' : '');

function pcbSummary(tree, name) {
  const netName = {};
  for (const nt of kids(tree, 'net')) netName[nt[1]] = nt[2] || '';
  const netOf = (l) => { const x = kid(l, 'net'); if (!x) return ''; return x.length > 2 ? x[2] : (netName[x[1]] ?? x[1]); };
  const layers = (kid(tree, 'layers') || []).slice(1).filter((l) => Array.isArray(l) && /\.Cu$/.test(l[1])).map((l) => l[1]);
  const thick = kid(kid(tree, 'general'), 'thickness')?.[1];
  const parts = [...kids(tree, 'footprint'), ...kids(tree, 'module')].map((f) => {
    const texts = kids(f, 'fp_text');
    const ref = prop(f, 'Reference') || texts.find((t) => t[1] === 'reference')?.[2] || '?';
    const value = prop(f, 'Value') || texts.find((t) => t[1] === 'value')?.[2] || '';
    const pads = kids(f, 'pad').map((p) => [p[1], netOf(p)]).filter(([, net]) => net);
    return { ref, value, fp: String(f[1] || ''), pads };
  }).sort((a, b) => a.ref.localeCompare(b.ref, undefined, { numeric: true }));
  const widths = {};
  for (const s of [...kids(tree, 'segment'), ...kids(tree, 'arc')]) {
    const net = netOf(s) || '(no net)'; const w = Number(kid(s, 'width')?.[1]);
    if (w) (widths[net] = widths[net] || new Set()).add(w);
  }
  const zones = kids(tree, 'zone').map((z) => `${kid(z, 'net_name')?.[1] || netOf(z) || '(no net)'} on ${kid(z, 'layer')?.[1] || (kid(z, 'layers') || []).slice(1).join('+')}`);
  const vias = kids(tree, 'via').length;
  const nets = new Set([...Object.values(netName), ...parts.flatMap((p) => p.pads.map(([, net]) => net))].filter(Boolean));
  const out = [`KiCad board file ${name}: ${layers.length} copper layers (${layers.join(', ')})${thick ? `, ${thick} mm thick` : ''}, ${parts.length} parts, ${nets.size} nets, ${vias} vias.`,
    '', 'PARTS (reference, value, footprint, then pin = net):',
    ...parts.map((p) => `${p.ref} ${p.value} [${p.fp}]${p.pads.length ? `: ${p.pads.map(([pin, net]) => `${pin}=${net}`).join(', ')}` : ''}`),
    '', 'TRACK WIDTHS BY NET (mm):',
    ...Object.entries(widths).map(([net, set]) => `${net}: ${[...set].sort((a, b) => a - b).join(', ')}`)];
  if (zones.length) out.push('', 'COPPER POURS (zones):', ...[...new Set(zones)]);
  return out.join('\n');
}

function schSummary(tree, name) {
  const syms = kids(tree, 'symbol').filter((s) => kid(s, 'lib_id')).map((s) => ({ ref: prop(s, 'Reference') || '?', value: prop(s, 'Value'), lib: kid(s, 'lib_id')[1] }))
    .filter((s) => !s.ref.startsWith('#')) // power symbols
    .sort((a, b) => a.ref.localeCompare(b.ref, undefined, { numeric: true }));
  const labels = [...new Set([...kids(tree, 'label'), ...kids(tree, 'global_label'), ...kids(tree, 'hierarchical_label')].map((l) => l[1]))];
  const sheets = kids(tree, 'sheet').map((s) => prop(s, 'Sheetname') || prop(s, 'Sheet name')).filter(Boolean);
  return [`KiCad schematic ${name}: ${syms.length} parts.`, '', 'PARTS (reference, value, symbol):', ...syms.map((s) => `${s.ref} ${s.value} [${s.lib}]`),
    ...(labels.length ? ['', `NET LABELS: ${labels.join(', ')}`] : []), ...(sheets.length ? ['', `SUB-SHEETS: ${sheets.join(', ')}`] : [])].join('\n');
}

function kicadText(text, name = 'file') {
  const tree = parseSexpr(String(text));
  if (tree[0] === 'kicad_pcb') return pcbSummary(tree, name);
  if (tree[0] === 'kicad_sch') return schSummary(tree, name);
  return String(text).slice(0, 20000);
}

// Plain text out of a PDF, on this laptop (no AI needed). Scanned PDFs have no text; then it returns ''.
async function pdfText(bytes) {
  const { extractText, getDocumentProxy } = await import('unpdf');
  const doc = await getDocumentProxy(new Uint8Array(bytes));
  const { text } = await extractText(doc, { mergePages: true });
  return String(text || '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

// PDF text with a blank line between paragraphs, for reading a document's layout (Interview questions, Bring in a file).
// A paragraph break is a bigger gap between two lines than the usual line spacing. A page break is not one,
// because a paragraph can go on to the next page.
// With { pictures: true } it also gives back the pictures (diagrams, schematics, screenshots) as PNG files, and puts
// "@@picture-N@@" on its own line where each one sat, so it stays with the question around it. Icons and logos
// (smaller than about two thirds of an inch) are left out.
async function pdfParagraphText(bytes, { pictures = false } = {}) {
  const { getDocumentProxy } = await import('unpdf');
  const doc = await getDocumentProxy(new Uint8Array(bytes));
  const pages = []; const pics = []; const seenPics = new Set();
  try {
    for (let p = 1; p <= doc.numPages; p++) {
      const tc = await (await doc.getPage(p)).getTextContent();
      // Pieces that sit on the same line are put back left to right. Some PDFs store a symbol font's pieces
      // (Greek letters, math signs) at the end of the line, which would move "cos φ" to "cos ... φ".
      const rows = [];
      let row = []; let rowY = null;
      const flush = () => { if (row.length) rows.push({ y: rowY, items: row }); row = []; rowY = null; };
      for (const it of tc.items || []) {
        if (!it || typeof it.str !== 'string') continue;
        const t = Array.isArray(it.transform) ? it.transform : null;
        const x = t ? t[4] : null; const iy = t ? t[5] : null;
        if (rowY === null && it.str.trim() && iy !== null) rowY = iy;
        row.push({ str: it.str, x, y: iy, w: it.width || 0, h: Math.abs(it.height || (t ? t[3] : 0) || 0) });
        if (it.hasEOL) flush();
      }
      flush();
      const lines = [];
      for (const r of rows) {
        const same = (it) => it.x !== null && it.y !== null && r.y !== null && Math.abs(it.y - r.y) <= Math.max(2, (it.h || 0) * 0.5);
        const sortable = r.items.every((it) => !it.str.trim() || same(it));
        const items = sortable ? r.items.filter((it) => it.str.trim()).map((it, i) => ({ ...it, i })).sort((a, b) => (a.x - b.x) || a.i - b.i) : r.items;
        let text = ''; let end = null;
        for (const it of items) {
          // Spaces come from the gaps between pieces: the PDF's own space pieces can sit where a symbol goes.
          if (sortable && end !== null && it.x !== null && it.x - end > Math.max(1.5, (it.h || 10) * 0.2) && !/\s$/.test(text) && !/^\s/.test(it.str)) text += ' ';
          text += it.str;
          if (it.x !== null) end = Math.max(end ?? -Infinity, it.x + it.w);
        }
        if (text.trim()) lines.push({ text, y: r.y });
      }
      if (pictures && pics.length < MAX_PICTURES) {
        // Pictures are extra: a page whose pictures can't be read still gives its text.
        let found = []; try { found = await pagePictures(doc, p, MAX_PICTURES - pics.length, seenPics); } catch (e) { console.warn('Pictures skipped on page', p, e && e.message); }
        for (const pic of found) {
          const n = pics.length; pics.push(pic); pic.page = p;
          // Before the first line that sits lower on the page than the top of the picture.
          let at = lines.findIndex((l) => typeof l.y === 'number' && l.y < pic.top - 2);
          if (at < 0) at = lines.length;
          lines.splice(at, 0, { text: `@@picture-${n}@@`, y: null, pic: true });
        }
      }
      pages.push(lines);
    }
  } finally { try { await doc.destroy(); } catch { /* ignore */ } }
  const count = new Map(); // how often each line gap is seen; the most common one is the normal spacing
  for (const lines of pages) {
    for (let i = 1; i < lines.length; i++) {
      const a = lines[i - 1].y; const b = lines[i].y;
      if (typeof a !== 'number' || typeof b !== 'number') continue; // a picture has no line gap
      const g = Math.round((a - b) * 2) / 2; if (g > 0) count.set(g, (count.get(g) || 0) + 1);
    }
  }
  const normal = [...count].sort((x, z) => z[1] - x[1])[0]?.[0] || 0;
  // At a page break there is no gap to measure: a short last line that ends a sentence ends its paragraph.
  const lens = pages.flat().map((l) => l.text.trim().length).sort((a, b) => a - b);
  const full = lens[Math.floor(lens.length * 0.9)] || 0;
  const out = []; let last = null;
  for (const lines of pages) {
    lines.forEach((l, i) => {
      if (l.pic) { out.push('', l.text, ''); return; }
      const prev = lines[i - 1];
      const gap = prev && typeof prev.y === 'number' && typeof l.y === 'number' ? prev.y - l.y : 0;
      const pageEnd = i === 0 && last && full && last.trim().length < full * 0.8 && /[.!?"”')\]]$/.test(last.trim());
      if ((normal && gap > normal * 1.35) || pageEnd) out.push('');
      last = l.text;
      out.push(l.text.trimEnd());
    });
  }
  const text = out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return pictures ? { text, pictures: pics } : text;
}

const MAX_PICTURES = 40;
// Two pictures that look the same: size plus a sample of their bytes.
function sameLook(img) {
  const d = img.data; const n = d.length; const step = Math.max(1, Math.floor(n / 256)); let h = 2166136261;
  for (let i = 0; i < n; i += step) h = Math.imul(h ^ d[i], 16777619);
  return `${img.width}x${img.height}:${img.kind}:${n}:${h >>> 0}`;
}
// The pictures drawn on one page, top first, as PNG. Reads the page's drawing steps to find where each sits.
async function pagePictures(doc, p, max, seenAll = new Set()) {
  const { getResolvedPDFJS } = await import('unpdf');
  const { OPS } = await getResolvedPDFJS();
  const page = await doc.getPage(p);
  const ol = await page.getOperatorList();
  const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
  let ctm = [1, 0, 0, 1, 0, 0]; const stack = []; const found = []; const seen = new Set();
  for (let i = 0; i < ol.fnArray.length && found.length < max; i++) {
    const fn = ol.fnArray[i]; const args = ol.argsArray[i] || [];
    if (fn === OPS.save) stack.push(ctm);
    else if (fn === OPS.restore) ctm = stack.pop() || ctm;
    else if (fn === OPS.transform) ctm = mul(ctm, args);
    else if (fn === OPS.paintFormXObjectBegin) { stack.push(ctm); if (Array.isArray(args[0]) && args[0].length === 6) ctm = mul(ctm, args[0]); } // a picture inside a form
    else if (fn === OPS.paintFormXObjectEnd) ctm = stack.pop() || ctm;
    else if (fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject) {
      // Its size on the page, in points (72 to an inch). Small ones are icons, bullets and logos.
      const w = Math.hypot(ctm[0], ctm[1]); const h = Math.hypot(ctm[2], ctm[3]);
      if (w < 48 || h < 48) continue;
      const name = args[0];
      if (typeof name === 'string' && seen.has(name)) continue; // the same logo on every page
      const img = typeof name === 'string' ? await pdfObject(page, name) : name;
      if (!img || !img.data || !img.width || !img.height || img.width < 64 || img.height < 64) continue;
      if (typeof name === 'string') seen.add(name);
      if (![1, 2, 3].includes(img.kind)) continue;
      const print = sameLook(img); if (seenAll.has(print)) continue; // a logo or letterhead repeated on every page
      seenAll.add(print);
      const step = Math.max(1, Math.ceil(Math.max(img.width, img.height) / MAX_SIDE));
      const top = Math.max(ctm[5], ctm[5] + ctm[3], ctm[5] + ctm[1]);
      // The PNG is made only when a question uses the picture (it takes a moment for a big one).
      let png;
      found.push({ width: Math.floor(img.width / step), height: Math.floor(img.height / step), top, get png() { if (png === undefined) png = (imagePng(img) || {}).png || null; return png; } });
    }
  }
  return found.sort((a, b) => b.top - a.top);
}
function pdfObject(page, name) {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 1000);
    try { (name.startsWith('g_') ? page.commonObjs : page.objs).get(name, (d) => { clearTimeout(t); resolve(d); }); }
    catch { clearTimeout(t); resolve(null); }
  });
}

// pdf.js image data (1 bit grey, RGB or RGBA) as a PNG, at most 1600 pixels on its long side.
const MAX_SIDE = 1600;
function imagePng(img) {
  const { width: W, height: H, kind, data } = img;
  const step = Math.max(1, Math.ceil(Math.max(W, H) / MAX_SIDE));
  const w = Math.floor(W / step); const h = Math.floor(H / step);
  if (!w || !h) return null;
  const at = (x, y) => {
    if (kind === 3) { const o = (y * W + x) * 4; return [data[o], data[o + 1], data[o + 2], data[o + 3]]; }
    if (kind === 2) { const o = (y * W + x) * 3; return [data[o], data[o + 1], data[o + 2], 255]; }
    if (kind === 1) { const row = Math.ceil(W / 8); const bit = (data[y * row + (x >> 3)] >> (7 - (x & 7))) & 1; const v = bit ? 255 : 0; return [v, v, v, 255]; }
    return null;
  };
  if (!at(0, 0)) return null;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    const o = y * (w * 4 + 1); raw[o] = 0;
    for (let x = 0; x < w; x++) { const c = at(x * step, y * step); raw[o + 1 + x * 4] = c[0]; raw[o + 2 + x * 4] = c[1]; raw[o + 3 + x * 4] = c[2]; raw[o + 4 + x * 4] = c[3]; }
  }
  return { png: pngFile(w, h, raw), width: w, height: h };
}
let CRC = null;
function crc32(buf) {
  if (!CRC) { CRC = new Int32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c; } }
  let c = -1; for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
function pngFile(w, h, raw) {
  const zlib = require('zlib');
  const chunk = (type, body) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(body.length);
    const tb = Buffer.concat([Buffer.from(type, 'ascii'), body]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(tb));
    return Buffer.concat([len, tb, crc]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6; // 8 bits, RGBA
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

// Any supported file -> text. Returns null for types it can't read.
async function fileText(name, buf) {
  const ext = path.extname(name).toLowerCase();
  if (ext === '.pdf') return pdfText(buf);
  if (KICAD_EXT.has(ext)) return kicadText(buf.toString('utf8'), path.basename(name));
  if (TEXT_EXT.has(ext)) return buf.toString('utf8');
  return null;
}

module.exports = { parseSexpr, kicadText, pdfText, pdfParagraphText, pngFile, fileText, TEXT_EXT, KICAD_EXT };
