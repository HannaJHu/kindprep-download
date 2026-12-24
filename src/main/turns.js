// Builds speaker turns from speech-to-text segments and keeps the transcript.
// Also drops "echo": when you're on speakers, your mic hears the other person too.
function norm(s) { return s.toLowerCase().replace(/[^a-z0-9 ]+/g, '').replace(/\s+/g, ' ').trim(); }

function similar(a, b) {
  const A = new Set(norm(a).split(' ')); const B = new Set(norm(b).split(' '));
  if (!A.size || !B.size) return 0;
  let both = 0; for (const w of A) if (B.has(w)) both++;
  return both / Math.min(A.size, B.size);
}

// Two words heard as "the same word": equal, one letter off (for words of 4+ letters), or the same start.
function sameWord(a, b) {
  if (a === b) return true;
  if (a.length < 4 || b.length < 4) return false;
  if (a.slice(0, 5) === b.slice(0, 5) && a.length >= 5 && b.length >= 5) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0; let j = 0; let diff = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++diff > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return diff + (a.length - i) + (b.length - j) <= 1;
}
// The share of her line's words found, in the same order, in their recent words (longest common run, fuzzy words).
function echoShare(mine, theirs) {
  const A = norm(mine).split(' ').filter(Boolean); const B = norm(theirs).split(' ').filter(Boolean).slice(-200);
  if (!A.length || !B.length) return 0;
  let prev = new Array(B.length + 1).fill(0);
  for (let i = 1; i <= A.length; i++) {
    const cur = [0];
    for (let j = 1; j <= B.length; j++) cur[j] = sameWord(A[i - 1], B[j - 1]) ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]);
    prev = cur;
  }
  return prev[B.length] / A.length;
}

const SHORT_WORDS = 4; // fewer words than this is "very short" (e.g. "Tell me")
const wordCount = (t) => String(t || '').trim().split(/\s+/).filter(Boolean).length;

// Waits (up to maxMs) for the rest of a very short line to arrive: until the speech engine finishes the line,
// or the person has said at least SHORT_WORDS words and then paused (no new words for `settle` ms).
// Resolves with how long it waited. alive(): false when the call ended (or a newer tap came) meanwhile.
async function waitForWords(turns, { maxMs = 1200, step = 80, settle = 350, alive = () => true } = {}) {
  const sp = turns.shortSpeaker(); if (!sp) return 0;
  const t0 = Date.now(); const before = turns.lastOf(sp);
  let seen = turns.pending(sp); let changedAt = t0; let hadInterim = Boolean(turns.interim[sp]);
  while (Date.now() - t0 < maxMs) {
    await new Promise((r) => setTimeout(r, step));
    if (!alive()) break;
    const pend = turns.pending(sp);
    if (pend !== seen) { seen = pend; changedAt = Date.now(); }
    if (turns.interim[sp]) hadInterim = true;
    else if (hadInterim) break; // the speech engine finished the words in progress
    if (turns.lastOf(sp) !== before) break; // ... or closed the line
    if (pend && wordCount(pend) >= SHORT_WORDS && Date.now() - changedAt >= settle) break; // enough words, then a pause
  }
  return Date.now() - t0;
}

// Answer about screen (1.0.7): when someone is still mid-sentence (words heard but the line not finished, and new words
// in the last `quiet` ms), wait until they pause, up to maxMs, so the end of "Can you help me understand this" is in.
// Resolves with how long it waited (0 when nobody was talking).
async function waitForQuiet(turns, { maxMs = 1200, step = 80, quiet = 450, alive = () => true, now = () => Date.now() } = {}) {
  const busy = () => { const t = now(); return ['them', 'me'].some((sp) => turns.pending(sp) && t - (turns.heardAt[sp] || 0) < quiet); };
  const t0 = now();
  if (!busy()) return 0;
  while (now() - t0 < maxMs) {
    await new Promise((r) => setTimeout(r, step));
    if (!alive() || !busy()) break;
  }
  return now() - t0;
}

class Turns {
  constructor(onTurn, { textEcho = true } = {}) { this.onTurn = onTurn; this.textEcho = textEcho; this.reset(); }
  reset() {
    this.buf = { me: [], them: [] }; this.start = { me: 0, them: 0 }; this.transcript = []; this.recentThem = [];
    this.interim = { me: '', them: '' }; this.flushed = { me: null, them: null }; this.heardAt = { me: 0, them: 0 };
  }

  // segment: { speaker:'me'|'them', text, isFinal, endOfTurn, interim }
  segment({ speaker, text, isFinal, endOfTurn, interim }) {
    const now = Date.now();
    if (text) this.heardAt[speaker] = now;
    if (interim && text) { if (!this.buf[speaker].length && !this.interim[speaker]) this.start[speaker] = now; this.interim[speaker] = text; }
    if (isFinal && text) {
      this.interim[speaker] = '';
      // Already shown when you tapped (flush). Don't add the same words twice.
      const f = this.flushed[speaker];
      if (f && now - f.t < 15000 && similar(text, f.text) > 0.6) { if (endOfTurn) this.flushed[speaker] = null; return { dup: true }; }
      if (speaker === 'me' && this.isEcho(text, now)) return { echo: true };
      if (!this.buf[speaker].length) this.start[speaker] = now;
      this.buf[speaker].push(text);
      if (speaker === 'them') { this.recentThem.push({ text, t: now }); this.dropLateEcho(now); }
    }
    if (endOfTurn) this.close(speaker);
    return {};
  }

  // Her mic line is their words coming back through the speakers when, in order, most of its words are their
  // recent words (8 s), allowing for words the speech engine heard a little differently ("solar excite", "magnet"/"magnets").
  // Her own answer that reuses a few of their words ("My greatest weakness is...") is kept: the order and the share differ.
  // Only on laptop speakers (textEcho, the "I'm on laptop speakers" setting) and only for lines of 5+ words:
  // with headphones nothing of theirs reaches her mic, so her own words ("Okay a time I worked on a team project")
  // are never dropped.
  isEcho(text, now) {
    this.recentThem = this.recentThem.filter((r) => now - r.t < 8000);
    if (!this.textEcho) return false;
    const n = norm(text).split(' ').filter(Boolean).length;
    // 1.0.10: short lines too ("At the ADC?"), but only when every word is their words in the same order.
    if (n < 5) return n >= 3 && echoShare(text, this.recentThem.map((r) => r.text).join(' ')) >= 0.99;
    if (this.recentThem.some((r) => similar(text, r.text) > 0.7)) return true;
    const theirs = this.recentThem.map((r) => r.text).join(' ');
    return echoShare(text, theirs) >= 0.75;
  }

  // 1.0.10: her mic often finishes a line BEFORE the call audio does (their voice reaches her mic through the speakers
  // and the mic's speech engine is a little faster). So when their line arrives, her lines of the last 8 s that turn
  // out to be that same line are taken back out of the transcript (and out of her words still in progress).
  dropLateEcho(now = Date.now()) {
    if (!this.textEcho) return 0;
    const theirs = this.recentThem.filter((r) => now - r.t < 8000).map((r) => r.text).join(' ');
    if (!theirs) return 0;
    const echoOf = (t) => { const n = norm(t).split(' ').filter(Boolean).length;
      if (n >= 5) return similar(t, theirs) > 0.8 || echoShare(t, theirs) >= 0.75;
      return n >= 3 && echoShare(t, theirs) >= 0.99; };
    let dropped = 0;
    for (let i = this.transcript.length - 1; i >= 0; i--) {
      const t = this.transcript[i]; if (now - t.end > 8000) break;
      if (t.speaker === 'me' && echoOf(t.text)) { this.transcript.splice(i, 1); dropped++; if (this.onDrop) this.onDrop(t); }
    }
    const keep = this.buf.me.filter((t) => !echoOf(t)); dropped += this.buf.me.length - keep.length; this.buf.me = keep;
    return dropped;
  }

  // When you tap, the question may still be "in progress" (no pause yet). Close it now with the words so far.
  // If the line just before it (same person, a moment earlier) was only a few words ("Tell me"), it is the start of
  // the same question, so the two become one line.
  flush(speaker) {
    let text = [...this.buf[speaker], this.interim[speaker]].join(' ').trim();
    if (!text) return null;
    this.flushed[speaker] = { text: this.interim[speaker] || text, t: Date.now() };
    this.interim[speaker] = '';
    const prev = this.transcript[this.transcript.length - 1];
    if (prev && prev.speaker === speaker && wordCount(prev.text) < SHORT_WORDS && this.start[speaker] - prev.end < 3000) {
      this.transcript.pop(); text = `${prev.text} ${text}`; this.start[speaker] = prev.start;
    }
    this.buf[speaker] = [text];
    return this.close(speaker);
  }

  // Words still in progress for one person (not yet a finished line).
  pending(speaker) { return [...this.buf[speaker], this.interim[speaker]].join(' ').trim(); }
  lastOf(speaker) { for (let i = this.transcript.length - 1; i >= 0; i--) if (this.transcript[i].speaker === speaker) return this.transcript[i]; return null; }

  // When you tap right after only a few words ("Tell me"), the rest of the question is probably still coming.
  // Returns who is mid-question (the person heard last, within 1.5 s, with 1 to 3 words so far), or null.
  shortSpeaker(now = Date.now()) {
    const sp = this.heardAt.them >= this.heardAt.me ? 'them' : 'me';
    if (!this.heardAt[sp] || now - this.heardAt[sp] > 1500) return null;
    const pend = this.pending(sp);
    if (pend) return wordCount(pend) < SHORT_WORDS ? sp : null;
    const last = this.lastOf(sp);
    return last && wordCount(last.text) < SHORT_WORDS && now - last.end < 1500 ? sp : null;
  }

  close(speaker) {
    const text = this.buf[speaker].join(' ').trim();
    this.buf[speaker] = [];
    if (!text) return;
    const turn = { speaker, text, start: this.start[speaker], end: Date.now() };
    this.transcript.push(turn);
    this.onTurn(turn);
    return turn;
  }

  // Last N seconds of transcript as plain text, plus any words still in progress.
  recent(seconds = 90) {
    const since = Date.now() - seconds * 1000;
    const lines = this.transcript.filter((t) => t.end >= since).map((t) => `${t.speaker === 'me' ? 'ME' : 'THEM'}: ${t.text}`);
    for (const s of ['them', 'me']) {
      const live = [...this.buf[s], this.interim[s]].join(' ').trim();
      if (live) lines.push(`${s === 'me' ? 'ME' : 'THEM'}: ${live}`);
    }
    return lines.join('\n');
  }

  full() { return this.transcript.map((t) => `${t.speaker === 'me' ? 'ME' : 'THEM'}: ${t.text}`).join('\n'); }
  // 1.0.10: their question, even when it came in pieces ("If your gain is 50 and the shunt is 3 milliohms," /
  // "and the magnet draws 7 amps," / "how much voltage at the ADC?"). Their lines from the end, joined, back to her last
  // real line (4+ words), at most 3 lines and 30 s. Her short "Yeah" or "Mhmm" in between doesn't split it.
  lastQuestion(now = Date.now()) {
    const out = []; let first = null;
    for (let i = this.transcript.length - 1; i >= 0; i--) {
      const t = this.transcript[i];
      if (t.speaker === 'me') { if (out.length && wordCount(t.text) >= 4) break; if (!out.length && wordCount(t.text) >= 4) continue; continue; }
      if (first && first - t.end > 30000) break;
      if (now - t.end > 120000 && out.length) break;
      // A full question before it ("What does this resistor do?") was its own question when what came after is a full
      // question too ("Tell me about a project you are proud of."). A short add-on ("Like, over 30 minutes?") still joins.
      // A setup line ("We have a 24 volt supply.") still joins: it is part of the question.
      const asked = /\?\s*$/.test(t.text) || /^(?:so,? )?(?:tell|describe|walk|explain|give|what|how|why|can|could|would|do|did|have)\b/i.test(t.text.trim());
      if (out.length && asked && wordCount(t.text) >= 4 && wordCount(out.join(' ')) >= 6) break;
      out.unshift(t.text); first = t.start || t.end; if (out.length >= 5) break; // 1.0.11: up to 5 pieces in 30 s
    }
    return out.join(' ').replace(/\s+/g, ' ').trim();
  }

  lastThem() { for (let i = this.transcript.length - 1; i >= 0; i--) if (this.transcript[i].speaker === 'them') return this.transcript[i]; return null; }
}

module.exports = { Turns, similar, echoShare, waitForWords, waitForQuiet, wordCount, SHORT_WORDS };
