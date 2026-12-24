// Real glitter, like craft glitter paper: the shape is packed solid with tiny square chips, each turned its own way,
// from dark raspberry to hot pink to white. A light keeps moving, so chips brighten and flash white one after another,
// and a few get a soft magenta glow. Now and then a wave of violet, gold or sky blue rolls through the pink.
// Anything with data-glitter gets chips right on top of it, in the same group, so the glitter moves with the body.
(function () {
  const NS = 'http://www.w3.org/2000/svg';
  // Seven shades each, dark to white. The first set is the glitter itself, the others are the passing waves.
  const SETS = [
    ['#7a0a3a', '#a90f50', '#d81b6d', '#f23a8c', '#ff6fb0', '#ffb0d6', '#ffffff'],
    ['#4d1484', '#7422b4', '#9c3add', '#bf5cf5', '#d58bff', '#ecc8ff', '#ffffff'],
    ['#8a3a12', '#c25a16', '#ee8a1f', '#ffb02e', '#ffcb57', '#ffe7a6', '#ffffff'],
    ['#0f4c8f', '#1a72bd', '#2b9be0', '#4fc0f5', '#86dcff', '#c8f1ff', '#ffffff']];
  const STEPS = [0.14, 0.34, 0.58, 0.8, 0.91, 0.965]; // how many chips get each shade
  const COLORS = ['#f23a8c', '#ff6fb0', '#ffffff', '#d58bff', '#ffcb57'];
  const still = () => Boolean(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const n2 = (v) => Math.round(v * 100) / 100;
  const path = (g, fill, opacity) => { const e = document.createElementNS(NS, 'path'); e.setAttribute('fill', fill); if (opacity) e.setAttribute('opacity', opacity); return g.appendChild(e); };

  function build(svg, step) {
    const p = svg.createSVGPoint();
    return [...svg.querySelectorAll('[data-glitter]')].map((el) => {
      const shapes = el.tagName === 'g' ? [...el.children] : [el]; const b = el.getBBox(); const chips = [];
      for (let y = b.y; y < b.y + b.height; y += step) for (let x = b.x; x < b.x + b.width; x += step) {
        p.x = x + Math.random() * step; p.y = y + Math.random() * step;
        if (!shapes.some((s) => s.isPointInFill(p))) continue;
        const a = Math.random() * 6.283; const t = Math.random(); const turn = Math.random() * 1.571; const r = step * (0.72 + Math.random() * 0.42);
        const c = n2(Math.cos(turn) * r); const s = n2(Math.sin(turn) * r); // half of the square's diagonal
        chips.push({ x: n2(p.x), y: n2(p.y), v: Math.random(), nx: Math.cos(a) * t, ny: Math.sin(a) * t, j: Math.random() * 0.1,
          d: `M${n2(p.x + c)} ${n2(p.y + s)}L${n2(p.x - s)} ${n2(p.y + c)} ${n2(p.x - c)} ${n2(p.y - s)} ${n2(p.x + s)} ${n2(p.y - c)}z` });
      }
      const g = document.createElementNS(NS, 'g'); g.setAttribute('class', 'flecks');
      const paths = SETS.flatMap((set) => set.map((c) => path(g, c))); const glow = [path(g, '#ff2bf0', 0.28), path(g, '#ff5cf4', 0.5), path(g, '#ffffff', 0.95)];
      el.after(g);
      if (el.hasAttribute('stroke')) { const ink = el.cloneNode(false); ink.removeAttribute('data-glitter'); ink.setAttribute('fill', 'none'); g.after(ink); } // the ink outline stays on top
      return { chips, paths, glow };
    });
  }
  const dot = (x, y, r) => `M${n2(x - r)} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
  function draw(beds, ms, sx, step) {
    const s = ms / 1000; const T = s * 1.9 + sx / 60; const lx = Math.cos(T) * 0.6; const ly = Math.sin(T * 0.73 + 1) * 0.6;
    for (const { chips, paths, glow } of beds) {
      const d = paths.map(() => []); const g = ['', '', ''];
      for (const f of chips) {
        const q = (f.nx - lx) ** 2 + (f.ny - ly) ** 2; // how far this chip is from facing the light
        const v = q < 0.2 ? f.v + (1 - q / 0.2) * 0.5 : f.v;
        let k = 0; while (k < 6 && v > STEPS[k]) k++;
        const w = (f.x + f.y * 0.6) / 95 - s * 0.3 + f.j + 1000; const set = w % 1 < 0.24 ? 1 + (Math.floor(w) % 3) : 0;
        d[set * 7 + k].push(f.d);
        if (q < 0.0011) { const z = step * (1 - q / 0.0022); g[0] += dot(f.x, f.y, n2(z * 3.4)); g[1] += dot(f.x, f.y, n2(z * 2.1)); g[2] += dot(f.x, f.y, n2(z * 0.95)); }
      }
      paths.forEach((e, i) => e.setAttribute('d', d[i].join(''))); glow.forEach((e, i) => e.setAttribute('d', g[i]));
    }
  }
  // Glitter one drawing until it leaves the page. step: the size of a chip. fps: less for the small tile in Settings.
  // (The shapes can only be measured while they show, so a hidden tile waits.)
  function start(root, { step = 1.15, fps = 30, onFrame } = {}) {
    const svg = root.querySelector('svg'); if (!svg || !svg.querySelector('[data-glitter]')) return;
    let beds = null; let last = 0; const t0 = Math.random() * 1e4;
    const tick = (now) => {
      if (!root.isConnected) return;
      if (!svg.getClientRects().length || document.hidden) { setTimeout(() => requestAnimationFrame(tick), 400); return; }
      if (!beds) beds = build(svg, step);
      if (now - last >= 1000 / fps - 4) { last = now; const box = root.getBoundingClientRect(); draw(beds, t0 + now, box.left, step); if (onFrame) onFrame(now, box); }
      if (!still()) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
  window.Glitter = { start, COLORS };
})();
