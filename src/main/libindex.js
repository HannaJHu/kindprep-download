// The search index for your library (Claude chats, notes, folders). No Electron here: it runs in the library
// helper process (library-host.js), so building or searching a big library never slows the call, and in tests.
// - pieces: every chat, note and file split into ~900-character pieces.
// - The index is saved to library-index.json next to library.json, with a fingerprint of the pieces it was built
//   from, so a big library is built once per change and only loaded when the app opens.
// - Search keeps only the rare, useful words of a question, so it stays fast even with 100,000 pieces.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const MiniSearch = require('minisearch');

const INDEX_VERSION = 2; // bump when the options or the pieces change shape: old saved indexes are then rebuilt
const TEXT_EXT = new Set(['.md', '.txt', '.csv', '.json']);
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', '.cache', 'AppData']);
const MAX_FILE = 2 * 1024 * 1024; // skip text files over 2 MB
const CHUNK = 900;               // characters per searchable piece

// No stored fields: the text of each piece is kept in a plain list (smaller index, faster to save and load).
const OPTIONS = { fields: ['title', 'text'], storeFields: [], searchOptions: { boost: { title: 2 }, fuzzy: 0.15, prefix: true } };

// Split long text into pieces on paragraph breaks, about CHUNK characters each.
function chunk(text) {
  const paras = String(text).split(/\n\s*\n/); const out = []; let cur = '';
  for (const p of paras) {
    if (cur && cur.length + p.length > CHUNK) { out.push(cur); cur = ''; }
    if (p.length > CHUNK * 2) { for (let i = 0; i < p.length; i += CHUNK) out.push(p.slice(i, i + CHUNK)); continue; }
    cur = cur ? `${cur}\n\n${p}` : p;
  }
  if (cur.trim()) out.push(cur);
  return out;
}

// Reads text files in a folder. For the Claude Code folder it reads only CLAUDE.md and memory notes,
// not the large session transcripts.
function readFolder({ path: root, kind }) {
  const out = [];
  const walk = (dir, depth) => {
    if (depth > 6 || out.length > 2000) return;
    let entries = []; try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name) && !(kind === 'claude-code' && e.name === 'todos')) walk(p, depth + 1); continue; }
      const ext = path.extname(e.name).toLowerCase();
      if (kind === 'claude-code' && !(e.name === 'CLAUDE.md' || (ext === '.md' && /[\\/]memory[\\/]/.test(p)))) continue;
      if (!TEXT_EXT.has(ext)) continue;
      try {
        if (fs.statSync(p).size > MAX_FILE) continue;
        out.push({ id: `file:${p}`, title: path.relative(root, p), text: fs.readFileSync(p, 'utf8') });
      } catch { /* unreadable file */ }
    }
  };
  walk(root, 0);
  return out;
}

// Everything in the active prep pack (empty pack id = everything).
function docsForPack(data) {
  const pack = (data.packs || []).find((p) => p.id === data.activePack);
  const want = pack ? new Set(pack.items) : null;
  const docs = [];
  for (const c of data.chats || []) if (!want || want.has(`chat:${c.uuid}`)) docs.push({ id: `chat:${c.uuid}`, title: `Claude chat: ${c.name}`, text: c.text });
  for (const n of data.notes || []) if (!want || want.has(`note:${n.id}`)) docs.push({ id: `note:${n.id}`, title: n.title, text: n.text });
  for (const f of data.folders || []) if (!want || want.has(`folder:${f.path}`)) docs.push(...readFolder(f));
  return docs;
}

// The pieces to index, and a fingerprint of all of them (same pieces = same fingerprint = the saved index fits).
function piecesOf(docs) {
  const titles = []; const doc = []; const text = []; const hs = []; // hs: a short fingerprint of each piece, to reuse an older index
  const h = crypto.createHash('sha1'); h.update('v1\n');
  for (const d of docs) {
    const ti = titles.push(String(d.title || '')) - 1; h.update(`\u0001${titles[ti]}\u0002`);
    for (const piece of chunk(d.text || '')) { doc.push(ti); text.push(piece); hs.push(crypto.createHash('sha1').update(`${titles[ti]}\u0002${piece}`).digest('base64').slice(0, 12)); h.update(piece); h.update('\u0003'); }
  }
  // at: piece number in the index -> place in these lists. Null means they are the same (a fresh index).
  return { titles, doc, text, hs, at: null, count: text.length, key: h.digest('hex') };
}

// Everything the user can choose from, without the full text (for the Library page).
function catalogOf(data) {
  return {
    chats: (data.chats || []).map((c) => ({ id: `chat:${c.uuid}`, title: c.name || 'Untitled chat', date: c.date, size: String(c.text || '').length })),
    notes: (data.notes || []).map((n) => ({ id: `note:${n.id}`, title: n.title, size: String(n.text || '').length })),
    folders: (data.folders || []).map((f) => ({ id: `folder:${f.path}`, title: f.path, kind: f.kind })),
    packs: data.packs || [], activePack: data.activePack || '',
  };
}

const docOf = (p, i) => ({ id: i, title: p.titles[p.doc[i]], text: p.text[i] });

function buildIndex(p) {
  const ms = new MiniSearch(OPTIONS);
  for (let i = 0; i < p.count; i++) ms.add(docOf(p, i));
  return ms;
}

// Builds in steps of `step` pieces, waiting between steps so search requests still get an answer meanwhile.
// shouldStop(): return true to give up (a newer library came in).
async function buildIndexAsync(p, { step = 1000, shouldStop = () => false } = {}) {
  const ms = new MiniSearch(OPTIONS);
  for (let i = 0; i < p.count; i += step) {
    if (shouldStop()) return null;
    const end = Math.min(p.count, i + step);
    for (let j = i; j < end; j++) ms.add(docOf(p, j));
    await new Promise((r) => setImmediate(r));
  }
  return ms;
}

// Saved as two lines: a small header (version, fingerprint, count), then the index. The header is checked first,
// so an old index is never parsed. Written to a temp file and renamed, so a crash never leaves half a file.
function saveIndex(file, p, ms) {
  const tmp = `${file}.tmp`;
  const ids = p.at ? [...p.at.keys()] : null; const hs = ids ? ids.map((i) => p.hs[p.at.get(i)]) : p.hs;
  fs.writeFileSync(tmp, `${JSON.stringify({ v: INDEX_VERSION, key: p.key, count: p.count, ids, hs })}\n${JSON.stringify(ms)}`);
  try { fs.renameSync(tmp, file); } catch (e) { try { fs.unlinkSync(tmp); } catch { /* gone */ } throw e; } // don't leave a 90 MB temp file
}

function loadIndex(file, p) {
  let raw; try { raw = fs.readFileSync(file, 'utf8'); } catch { return null; }
  const nl = raw.indexOf('\n'); if (nl < 0) return null;
  let head; try { head = JSON.parse(raw.slice(0, nl)); } catch { return null; }
  // Version 1 files (before 1.0.17) have no piece fingerprints: they only fit when nothing changed.
  if (!head || head.key !== p.key || head.count !== p.count || ![1, INDEX_VERSION].includes(head.v)) return null;
  let ms; try { ms = MiniSearch.loadJSON(raw.slice(nl + 1), OPTIONS); } catch { return null; }
  if (head.ids) { const m = matchPieces(head, p); if (!m || m.missing.length) return null; p.at = m.at; }
  return ms;
}

// Which pieces an older index already has. Returns { at, missing, gone }: at maps its numbers to our places.
function matchPieces(head, p) {
  if (!Array.isArray(head.hs) || (head.ids && head.ids.length !== head.hs.length)) return null;
  const where = new Map(); p.hs.forEach((h, i) => { const l = where.get(h); if (l) l.push(i); else where.set(h, [i]); });
  const at = new Map(); const gone = [];
  head.hs.forEach((h, n) => { const id = head.ids ? head.ids[n] : n; const l = where.get(h); if (l && l.length) at.set(id, l.shift()); else gone.push(id); });
  return { at, gone, missing: [...where.values()].flat().sort((a, b) => a - b) };
}

// The library changed a little (one new chat): load the older index and add only what is new, instead of building all of
// it again (a minute for 100,000 pieces). onReady(ms) is called as soon as the older pieces can be searched.
// Returns the finished index, or null when the saved one can't be used (or more than half of it would change).
async function updateIndexAsync(file, p, { step = 500, shouldStop = () => false, onReady = () => {} } = {}) {
  let raw; try { raw = fs.readFileSync(file, 'utf8'); } catch { return null; }
  const nl = raw.indexOf('\n'); if (nl < 0) return null;
  let head; try { head = JSON.parse(raw.slice(0, nl)); } catch { return null; }
  if (!head || head.v !== INDEX_VERSION) return null;
  const m = matchPieces(head, p); if (!m || m.at.size < p.count / 2) return null;
  let ms; try { ms = MiniSearch.loadJSON(raw.slice(nl + 1), OPTIONS); } catch { return null; }
  raw = ''; p.at = m.at; onReady(ms);
  try {
    let next = 0; for (const id of [...m.at.keys(), ...m.gone]) if (id >= next) next = id + 1;
    for (let i = 0; i < m.gone.length; i += step) { if (shouldStop()) return null; for (const id of m.gone.slice(i, i + step)) if (ms.has(id)) ms.discard(id); await new Promise((r) => setImmediate(r)); }
    for (let i = 0; i < m.missing.length; i += step) {
      if (shouldStop()) return null;
      for (const at of m.missing.slice(i, i + step)) { const id = next++; ms.add({ ...docOf(p, at), id }); p.at.set(id, at); }
      await new Promise((r) => setImmediate(r));
    }
  } catch { p.at = null; return null; } // an odd old index: build a fresh one
  return ms;
}

// Words that say nothing about the topic. Conversation fillers too, since queries come from speech.
const STOP = new Set(`a about above after again against all also am an and any are aren't as at be because been before being below between both
but by can can't cannot could couldn't did didn't do does doesn't doing don't down during each few for from further had hadn't has hasn't have
haven't having he he'd he'll he's her here here's hers herself him himself his how how's i i'd i'll i'm i've if in into is isn't it it's its
itself let's me more most mustn't my myself no nor not of off on once only or other ought our ours ourselves out over own same shan't she she'd
she'll she's should shouldn't so some such than that that's the their theirs them themselves then there there's these they they'd they'll
they're they've this those through to too under until up very was wasn't we we'd we'll we're we've were weren't what what's when when's where
where's which while who who's whom why why's with won't would wouldn't you you'd you'll you're you've your yours yourself yourselves
um uh uhm hmm yeah yes okay ok like just really actually basically kind sort know think mean well right so oh gonna wanna got get gets go going
tell tells told say said saying talk little bit lot great good sure thing things something anything maybe also can could would will shall
let us ask asked question questions answer me them`.split(/\s+/).filter(Boolean));

const MAX_TERMS = 10;

// How many pieces contain a word (exact word only). Uses MiniSearch's index; 0 if it can't tell.
function docFreq(ms, term) {
  try {
    const fields = ms._index.get(term); if (!fields) return 0;
    let n = 0; for (const docs of fields.values()) n = Math.max(n, docs.size);
    return n;
  } catch { return 0; }
}

// The useful words of a question: no filler, no repeats, and the rarest first. Very common words
// (in more than 2% of pieces) match everything and only slow the search down, so they are left out.
function queryTerms(ms, query) {
  const words = String(query || '').toLowerCase().split(/[\n\r\p{Z}\p{P}\p{S}]+/u).filter((w) => w && !STOP.has(w) && (w.length >= 3 || /\d/.test(w)));
  const uniq = [...new Set(words)];
  const total = Math.max(1, ms.documentCount);
  const scored = uniq.map((w) => ({ w, df: docFreq(ms, w) }));
  const cap = Math.max(300, total * 0.02);
  let keep = scored.filter((x) => x.df <= cap);
  if (!keep.length) keep = scored.filter((x) => x.df <= total * 0.25).sort((a, b) => a.df - b.df).slice(0, 2);
  // Rare words first (a word not in the index at all may still match by prefix or a small typo, so it stays).
  return keep.sort((a, b) => a.df - b.df).slice(0, MAX_TERMS).map((x) => x.w);
}

// Best-matching pieces for a question, within a character budget.
function searchIndex(ms, p, query, { limit = 6, maxChars = 6000 } = {}) {
  if (!ms || !String(query || '').trim()) return [];
  const terms = queryTerms(ms, query);
  if (!terms.length) return [];
  const hits = ms.search(terms.join(' '), {
    combineWith: 'OR', boost: { title: 2 },
    prefix: (term) => term.length >= 5, fuzzy: (term) => (term.length >= 7 ? 0.15 : 0),
  });
  const out = []; let used = 0;
  for (const h of hits) {
    const i = p.at ? p.at.get(h.id) : h.id; const text = p.text[i]; if (text === undefined) continue;
    if (out.length >= limit || used + text.length > maxChars) break;
    out.push({ title: p.titles[p.doc[i]], text, score: Math.round(h.score * 10) / 10 }); used += text.length;
  }
  return out;
}

// ---------- your saved calls (Call reports, "Ask your calls") ----------
// Built in the library helper too, so many long calls never slow the app. Each call is split into small pieces of
// 3 turns (overlapping by one), so a hit points at the spot in the transcript. The report is a piece too.
const CALL_OPTIONS = { fields: ['title', 'text'], storeFields: [], searchOptions: { boost: { title: 1.5 }, fuzzy: 0.15, prefix: true } };
const CALL_PIECE_CHARS = 1400;

// "ME: hi\nTHEM: hello" -> [{ who, text }]. Lines without a label join the line before (the same as the call page).
function callTurns(transcript) {
  const out = [];
  for (const line of String(transcript || '').split('\n')) {
    const m = line.match(/^(ME|THEM):\s?(.*)$/);
    if (m) out.push({ who: m[1], text: m[2] }); else if (line.trim() && out.length) out[out.length - 1].text += ` ${line.trim()}`;
  }
  return out;
}

// calls: [{ id, title, startedAt, transcript, report }] -> pieces { calls, call: [], turn: [], text: [], count }
function callPiecesOf(calls) {
  const p = { calls: [], call: [], turn: [], text: [], count: 0 };
  for (const c of calls || []) {
    if (!c || !c.id) continue;
    const ci = p.calls.push({ id: c.id, title: String(c.title || 'Call'), startedAt: c.startedAt || '' }) - 1;
    const t = callTurns(c.transcript);
    const name = (w) => (w === 'ME' ? 'You' : 'Them');
    for (let i = 0; i < t.length; i += 2) {
      const text = t.slice(i, i + 3).map((x) => `${name(x.who)}: ${x.text}`).join('\n').slice(0, CALL_PIECE_CHARS);
      if (text.trim()) { p.call.push(ci); p.turn.push(i); p.text.push(text); }
      if (i + 3 >= t.length) break;
    }
    for (const piece of chunk(String(c.report || ''))) if (piece.trim()) { p.call.push(ci); p.turn.push(-1); p.text.push(piece.slice(0, CALL_PIECE_CHARS)); }
  }
  p.count = p.text.length;
  return p;
}

function buildCallIndex(p) {
  const ms = new MiniSearch(CALL_OPTIONS);
  for (let i = 0; i < p.count; i++) ms.add({ id: i, title: p.calls[p.call[i]].title, text: p.text[i] });
  return ms;
}

// Which turn in a piece says the most about the question (for "open the call at this spot").
function bestTurn(p, i, terms, turns) {
  const start = p.turn[i];
  if (start < 0) return { turn: -1, quote: p.text[i].replace(/\s+/g, ' ').slice(0, 260) };
  let best = start; let bestN = -1;
  for (let k = start; k < Math.min(turns.length, start + 3); k++) {
    const words = turns[k].text.toLowerCase().split(/[^\p{L}\p{N}]+/u);
    const n = terms.reduce((a, term) => a + (words.some((w) => w.startsWith(term) || (term.length >= 5 && w.startsWith(term.slice(0, -1)))) ? 1 : 0), 0);
    if (n > bestN) { bestN = n; best = k; }
  }
  return { turn: best, quote: turns[best] ? turns[best].text.slice(0, 260) : '' };
}

// The best spots in her calls for a question. At most `perCall` from one call, so several calls can show.
// transcripts: { callId: transcript } (to find the best line in a piece). Returns [{ id, title, startedAt, turn, quote, text, score }].
function searchCalls(ms, p, query, { limit = 6, perCall = 3, transcripts = {} } = {}) {
  if (!ms || !p.count || !String(query || '').trim()) return [];
  const terms = queryTerms(ms, query);
  if (!terms.length) return [];
  const hits = ms.search(terms.join(' '), { combineWith: 'OR', boost: { title: 1.5 }, prefix: (term) => term.length >= 4, fuzzy: (term) => (term.length >= 6 ? 0.2 : 0) });
  const out = []; const per = {}; const turnsOf = {};
  for (const h of hits) {
    const c = p.calls[p.call[h.id]]; if (!c) continue;
    if ((per[c.id] || 0) >= perCall) continue;
    if (!turnsOf[c.id]) turnsOf[c.id] = callTurns(transcripts[c.id]);
    const b = bestTurn(p, h.id, terms, turnsOf[c.id]);
    if (out.some((x) => x.id === c.id && x.turn === b.turn)) continue;
    per[c.id] = (per[c.id] || 0) + 1;
    out.push({ id: c.id, title: c.title, startedAt: c.startedAt, turn: b.turn, quote: b.quote, text: p.text[h.id], score: Math.round(h.score * 10) / 10 });
    if (out.length >= limit) break;
  }
  return out;
}

// Reads the saved calls in a folder. cache: { key, ms, p, transcripts } from the last time; reused when no file changed.
function callsIndexFor(dir, cache = null) {
  let names = []; try { names = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort(); } catch { names = []; }
  const stats = names.map((f) => { try { const st = fs.statSync(path.join(dir, f)); return `${f}:${st.size}:${Math.round(st.mtimeMs)}`; } catch { return f; } });
  const key = stats.join('|');
  if (cache && cache.key === key) return cache;
  const calls = []; const transcripts = {};
  for (const f of names) {
    let r; try { r = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { continue; }
    if (!r || typeof r !== 'object') continue; // a damaged call file
    const title = String(r.title || r.name || '').trim() || (r.startedAt ? `Call on ${String(r.startedAt).slice(0, 10)}` : 'Call');
    calls.push({ id: f, title, startedAt: r.startedAt || '', transcript: r.transcript || '', report: r.report || '' });
    transcripts[f] = r.transcript || '';
  }
  const p = callPiecesOf(calls);
  return { key, p, ms: buildCallIndex(p), transcripts };
}

module.exports = { INDEX_VERSION, OPTIONS, CHUNK, chunk, readFolder, docsForPack, catalogOf, piecesOf, buildIndex, buildIndexAsync, updateIndexAsync, saveIndex, loadIndex, queryTerms, searchIndex, STOP,
  callTurns, callPiecesOf, buildCallIndex, searchCalls, callsIndexFor };
