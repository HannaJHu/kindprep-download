// Small moving pictures for the setup and the tour. No video files and no internet: they are drawn here and moved with
// the browser's own animations. Each one plays 3 times and then rests on its last picture. There is always a Pause button.
// With "reduce motion" on in Windows, only the last picture shows.
(function () {
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pointer = (path) => `<svg class="cptr" data-path="${path}" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 2.5l13.5 11.2-6 .8 3.6 6.3-2.8 1.5-3.5-6.4L5 20z"/></svg>`;
  const words = (t, a, b) => { const w = t.split(' '); return w.map((x, i) => `<span data-in="${(a + (b - a) * i / w.length).toFixed(3)}">${x} </span>`).join(''); };
  const face = (c) => `<svg viewBox="0 0 40 40" class="cface ${c}" aria-hidden="true"><circle cx="20" cy="15" r="7"/><path d="M6 38c1-10 7-14 14-14s13 4 14 14z"/></svg>`;
  const tick = '<svg viewBox="0 0 24 24" class="ctick" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  // data-in: when it appears. data-press: when it is pressed. data-path: where the pointer goes, as "time,left%,top%;...".
  const CLIPS = {
    how: { ms: 9000, alt: 'In a call, someone asks a question. You press Get answer, and your answer shows on the screen.',
      html: `<div class="cwin"><div class="cfaces">${face('a')}${face('b')}</div>
        <div class="cask" data-in=".08">Why do you want this job?</div>
        <div class="ccap">${words('I like helping people, and I led a food drive for 60 families.', 0.46, 0.72)}</div>
        <span class="cbtn" data-press=".38">Get answer</span></div>${pointer('0,88,30;.24,88,30;.36,86,86;.55,86,86;.7,94,70')}
        <ol class="csteps"><li data-on=".06,.3">They ask</li><li data-on=".3,.45">You press</li><li data-on=".45,.97">You read</li></ol>` },
    key: { ms: 9000, alt: 'On the Groq page, click Create API Key, copy the key, then paste it into Kindprep.',
      html: `<div class="cweb"><div class="cbar"><i></i><i></i><i></i></div><p>API Keys</p><span class="cbtn" data-press=".2">Create API Key</span>
        <div class="ckey" data-in=".28"><code>gsk_a1B2c3...</code><span class="cbtn line" data-press=".46">Copy</span></div></div>
        <div class="cpaste"><span class="muted small">Kindprep</span><div class="cbox"><code data-in=".7">gsk_a1B2c3...</code><span data-in=".8">${tick}</span></div></div>${pointer('0,85,20;.18,32,30;.26,32,30;.44,80,48;.52,80,48;.66,40,88;.85,40,88')}` },
    hear: { ms: 7000, alt: 'Voices go in, and words come out.',
      html: `<div class="cvoice">${Array.from({ length: 13 }, (_, i) => `<b style="--i:${i}"></b>`).join('')}</div><div class="carrow" data-in=".25">↓</div>
        <div class="cpaper"><p>${words('So, tell me about a time you worked on a team.', 0.3, 0.75)}</p></div>` },
    facts: { ms: 8000, alt: 'Lines from your resume become an answer.',
      html: `<div class="cpaper doc"><h4>Sam Lee</h4><p>Nursing student</p><p><mark data-mark=".22">Led a food drive, 60 families</mark></p><p>Weekend job at a clinic</p></div><div class="carrow" data-in=".38">↓</div>
        <div class="ccap in">${words('I led a food drive that fed 60 families.', 0.45, 0.8)}</div>` },
    practice: { ms: 7000, alt: 'You answer out loud and get one thing to fix.',
      html: `<div class="cpaper"><p><b>Tell me about yourself.</b></p><div class="cvoice sm">${Array.from({ length: 13 }, (_, i) => `<b style="--i:${i}"></b>`).join('')}</div><div class="cfix" data-in=".5">${tick}<span>Good story. Next time, say the result first.</span></div></div>` },
    ivs: { ms: 7000, alt: 'Each interview is a card with its own questions and answers.',
      html: `<div class="ccards"><div data-in=".08"><b>City Hospital</b><span>Final round</span></div><div data-in=".22" class="q"><b>Why this hospital?</b><span>${tick} Your answer is saved</span></div><div data-in=".4" class="q"><b>What are your strengths?</b><span>${tick} Your answer is saved</span></div></div>` },
    set: { ms: 6000, alt: 'Settings is where you change your key, the look and the shortcuts.',
      html: `<div class="ccards"><div data-in=".08"><b>Keys</b><span>Change your AI key</span></div><div data-in=".22"><b>Captions</b><span>Bigger words, new colors</span></div><div data-in=".36"><b>Help</b><span>See this tour again</span></div></div>` },
  };
  function play(box) {
    const c = CLIPS[box.dataset.clip]; const anims = []; if (still()) return anims;
    const o = { duration: c.ms, iterations: 3 }; const go = (el, frames, opt) => anims.push(el.animate(frames, { ...o, ...opt }));
    const clamp = (x) => Math.min(0.97, Math.max(0, x));
    for (const el of box.querySelectorAll('[data-in]')) { const a = Number(el.dataset.in); go(el, [{ opacity: 0, transform: 'translateY(6px)', offset: 0 }, { opacity: 0, transform: 'translateY(6px)', offset: clamp(a) }, { opacity: 1, transform: 'none', offset: clamp(a + 0.05) }, { opacity: 1, transform: 'none', offset: 1 }]); }
    for (const el of box.querySelectorAll('[data-press]')) { const a = Number(el.dataset.press); go(el, [{ transform: 'none', offset: 0 }, { transform: 'none', offset: a }, { transform: 'scale(.9)', offset: a + 0.02 }, { transform: 'none', offset: a + 0.05 }, { transform: 'none', offset: 1 }]); }
    for (const el of box.querySelectorAll('[data-path]')) { const p = el.dataset.path.split(';').map((x) => x.split(',').map(Number)); const f = p.map(([t, l, tp]) => ({ left: `${l}%`, top: `${tp}%`, offset: t, easing: 'ease-in-out' })); if (f[f.length - 1].offset < 1) f.push({ ...f[f.length - 1], offset: 1 }); go(el, f, { fill: 'forwards' }); }
    for (const el of box.querySelectorAll('[data-mark]')) { const a = Number(el.dataset.mark); go(el, [{ backgroundSize: '0% 100%', offset: 0 }, { backgroundSize: '0% 100%', offset: a }, { backgroundSize: '100% 100%', offset: a + 0.12 }, { backgroundSize: '100% 100%', offset: 1 }]); }
    for (const el of box.querySelectorAll('[data-on]')) { const [a, b] = el.dataset.on.split(',').map(Number); go(el, [{ opacity: 0.45, offset: 0 }, { opacity: 0.45, offset: a }, { opacity: 1, offset: a + 0.02 }, { opacity: 1, offset: b }, { opacity: 0.45, offset: Math.min(1, b + 0.02) }, { opacity: 0.45, offset: 1 }].filter((x, i, l) => !i || x.offset >= l[i - 1].offset)); }
    for (const el of box.querySelectorAll('.cvoice b')) { const i = Number(el.style.getPropertyValue('--i')); go(el, [{ transform: 'scaleY(.3)' }, { transform: `scaleY(${0.6 + ((i * 7) % 5) / 10})` }, { transform: 'scaleY(.35)' }, { transform: `scaleY(${0.5 + ((i * 3) % 6) / 10})` }, { transform: 'scaleY(.3)' }], { duration: 1100 + ((i * 130) % 500), iterations: Math.round(c.ms * 3 / 1300) }); }
    return anims;
  }
  // Fills a box like <div data-clip="how"></div>.
  function mount(root) {
    for (const box of root.querySelectorAll('[data-clip]')) {
      const c = CLIPS[box.dataset.clip]; if (!c || box.childElementCount) continue;
      box.classList.add('clip'); box.innerHTML = `<div class="cstage" role="img" aria-label="${c.alt}"><div class="cinner" aria-hidden="true">${c.html}</div></div>`;
      let anims = play(box); if (!anims.length) continue;
      const b = document.createElement('button'); b.type = 'button'; b.className = 'cplay'; box.append(b);
      const main = () => anims[0]; const paint = () => { const s = main().playState; b.textContent = s === 'running' ? 'Pause' : 'Play'; b.setAttribute('aria-label', `${b.textContent} the picture`); };
      const watch = () => main().finished.then(paint, () => {});
      b.addEventListener('click', () => { const s = main().playState; if (s === 'running') anims.forEach((a) => a.playState === 'running' && a.pause()); else if (s === 'paused') anims.forEach((a) => a.playState === 'paused' && a.play()); else { anims.forEach((a) => a.cancel()); anims = play(box); watch(); } paint(); });
      paint(); watch();
    }
  }
  window.Clips = { mount };
})();
