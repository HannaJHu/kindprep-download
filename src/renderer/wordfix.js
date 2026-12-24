// "Add SolarXite to My words?": when she fixes a misheard word in a saved answer or a transcript, find the new word.
// Compares the text before and after her edit word by word. Only small swaps count (one to four words replaced by one
// to three), and only words that look like a name or a term (a capital letter mid-sentence, mixed case like
// "SolarXite", or letters with numbers like "STM32"). Rewrites, new sentences and plain words are ignored.
// Works in the windows (window.WordFix) and in tests (module.exports).
(function (root) {
  const tokens = (t) => String(t || '').split(/\s+/).filter(Boolean);
  const bare = (w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  const low = (w) => bare(w).toLowerCase();

  // Pairs of [removed words, added words] where the two texts differ (longest common run of words kept).
  function swaps(a, b) {
    const A = a.map(low); const B = b.map(low);
    const n = A.length; const m = B.length;
    if (n * m > 400000) return []; // very long texts: skip rather than slow the window
    const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    const out = []; let i = 0; let j = 0; let del = []; let add = []; let addAt = 0;
    const flush = () => { if (del.length || add.length) out.push({ del, add, at: addAt }); del = []; add = []; };
    while (i < n || j < m) {
      if (i < n && j < m && A[i] === B[j]) {
        // Same word, but she changed its capitals ("solarxite" to "SolarXite"): counts as a swap too.
        if (bare(a[i]) !== bare(b[j]) && /\p{Lu}/u.test(bare(b[j]).slice(1))) { flush(); out.push({ del: [a[i]], add: [b[j]], at: j }); }
        else flush();
        i++; j++;
      } else if (j < m && (i >= n || L[i][j + 1] >= L[i + 1][j])) { if (!add.length) addAt = j; add.push(b[j]); j++; } else { del.push(a[i]); i++; }
    }
    flush();
    return out;
  }

  // Does this look like a name or a term? at: where it starts in the new text (a capital at the start of a sentence doesn't count).
  function termLike(words, all, at) {
    const first = at === 0 || /[.!?:]$/.test(all[at - 1] || '');
    return words.some((w, k) => {
      const x = bare(w);
      if (x.length < 2) return false;
      if (/\p{Ll}\p{Lu}/u.test(x) || /^\p{Lu}{2,}\d*$/u.test(x) || (/\d/.test(x) && /\p{L}/u.test(x))) return true; // SolarXite, ASP, STM32
      return /^\p{Lu}/u.test(x) && !(k === 0 && first) && x.length >= 3;
    });
  }

  // before, after: the text before and after her edit. have: words already in My words.
  // Returns up to 2 new words or phrases to offer, like ["SolarXite"].
  function suggestWords(before, after, have = []) {
    const a = tokens(before); const b = tokens(after);
    if (!a.length || !b.length) return [];
    const known = new Set((have || []).map((w) => String(w).toLowerCase().trim()));
    const out = [];
    for (const s of swaps(a, b)) {
      if (!s.del.length || !s.add.length || s.del.length > 4 || s.add.length > 3) continue; // only small fixes, never added text
      const word = s.add.map(bare).filter(Boolean).join(' ');
      if (word.length < 3 || word.length > 40) continue;
      if (s.del.map(bare).join(' ') === word) continue; // nothing changed but punctuation
      if (!termLike(s.add, b, s.at)) continue;
      if (known.has(word.toLowerCase()) || out.some((w) => w.toLowerCase() === word.toLowerCase())) continue;
      out.push(word);
      if (out.length >= 2) break;
    }
    return out;
  }

  const api = { suggestWords };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.WordFix = api;
}(typeof window !== 'undefined' ? window : null));
