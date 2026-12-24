// The cheer squad: 20 original cartoon characters that walk in from the sides when you celebrate,
// throw their arms up with "Whoop whoop!" bubbles, then walk back off the screen.
// All drawn as SVG (vector), so they stay sharp at any size. Pick yours in Settings, Advanced, Cheer squad.
// You can also add up to 3 of your own pictures or GIFs (they hop and cheer too).
(function () {
  const INK = '#2b2540';
  const eyes = (x1, x2, y, r = 4.2) => [x1, x2].map((x) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${INK}"/><circle cx="${x + 1.4}" cy="${y - 1.5}" r="${r * 0.32}" fill="#fff"/>`).join('');
  const smile = (cx, y, w = 6) => `<path d="M${cx - w} ${y} q${w} ${w * 0.9} ${w * 2} 0" fill="none" stroke="${INK}" stroke-width="2.5" stroke-linecap="round"/>`;
  const cheeks = (x1, x2, y) => [x1, x2].map((x) => `<ellipse cx="${x}" cy="${y}" rx="4.5" ry="2.8" fill="#FF8FB1" opacity=".55"/>`).join('');
  // A limb with an ink outline, so it looks hand-drawn. side -1 = left, 1 = right.
  const stroke2 = (d, color, w = 6.5) => `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${w + 3}" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round"/>`;
  const arm = (side, x, y, color, pom, glitter) => `<g class="limb ${side < 0 ? 'al' : 'ar'}" data-o="${x}px ${y}px">${stroke2(`M${x} ${y} q${side * 8} 8 ${side * 12} 18`, color)}<circle cx="${x + side * 12}" cy="${y + 18}" r="5" fill="${color}" stroke="${INK}" stroke-width="1.8"/>${pom ? pomPom(x + side * 12, y + 20, pom, glitter) : ''}</g>`;
  const leg = (side, x, y, color, shoe, glitter) => {
    const len = Math.max(10, 128 - y);
    return `<g class="limb ${side < 0 ? 'll' : 'lr'}" data-o="${x}px ${y}px">${stroke2(`M${x} ${y} v${len}`, color, 6)}<ellipse cx="${x + side * 3}" cy="${y + len + 2}" rx="8.5" ry="4.6" fill="${shoe}"${glitter ? ' data-glitter="1"' : ''} stroke="${INK}" stroke-width="2"/></g>`;
  };
  const S2 = `stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"`;

  // Each character: what it looks like, and where its arms and legs join the body.
  const CAST = [
    { id: 'volt', name: 'Volt', line: 'A tiny robot full of energy',
      arms: [25, 75, 80, '#7C5CFF'], legs: [40, 60, 110, '#6b6385', '#5BB8F0'],
      body: `<line x1="50" y1="40" x2="50" y2="27" stroke="${INK}" stroke-width="2.5"/><circle cx="50" cy="23" r="5" fill="#FFD166" ${S2}/>
        <rect x="24" y="40" width="52" height="72" rx="16" fill="#9B87F5" ${S2}/><rect x="31" y="49" width="38" height="27" rx="10" fill="#EDE8FF" stroke="${INK}" stroke-width="2"/>
        ${eyes(42, 58, 61)}${smile(50, 68, 5)}<path d="M53 82 l-8 11 h6 l-4 10 l12 -14 h-6 l4 -7z" fill="#FFD166" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>` },
    { id: 'cap', name: 'Cap', line: 'A capacitor that stores up cheers',
      arms: [29, 71, 78, '#8FD3FF'], legs: [40, 60, 112, '#A7ADB4', '#7C5CFF'],
      body: `<rect x="28" y="28" width="44" height="84" rx="12" fill="#5BB8F0" ${S2}/><ellipse cx="50" cy="32" rx="20" ry="5" fill="#8FD3FF" stroke="${INK}" stroke-width="2"/>
        <rect x="58" y="40" width="9" height="66" rx="4" fill="#2E6FB0"/><path d="M60.5 52h4M60.5 68h4M60.5 84h4" stroke="#fff" stroke-width="2" stroke-linecap="round"/>
        ${eyes(39, 52, 62)}${smile(45.5, 70, 5)}${cheeks(35, 56, 69)}` },
    { id: 'mochi', name: 'Mochi', line: 'A sleepy cat who wakes up for you',
      arms: [23, 77, 86, '#F6E7D3'], legs: [40, 60, 110, '#F6E7D3', '#FF8FB1'],
      body: `${stroke2('M76 102 q20 -4 12 -28', '#F6E7D3', 6)}
        <path d="M28 58 l3 -22 l15 12z" fill="#F6E7D3" ${S2}/><path d="M72 58 l-3 -22 l-15 12z" fill="#F6E7D3" ${S2}/>
        <path d="M32 50 l1 -8 l6 5z M68 50 l-1 -8 l-6 5z" fill="#FFB3C7"/>
        <ellipse cx="50" cy="80" rx="30" ry="33" fill="#F6E7D3" ${S2}/><ellipse cx="50" cy="94" rx="15" ry="13" fill="#FFF8EE"/>
        <path d="M37 72 q4 4 8 0 M55 72 q4 4 8 0" fill="none" stroke="${INK}" stroke-width="2.5" stroke-linecap="round"/>
        <path d="M48 77 h4 l-2 2.6z" fill="#FF8FB1" stroke="${INK}" stroke-width="1.2" stroke-linejoin="round"/>
        <path d="M46 82 q2 2.2 4 0 q2 2.2 4 0" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>
        <path d="M30 78 h-9 M31 82 l-8 3 M70 78 h9 M69 82 l8 3" stroke="${INK}" stroke-width="1.5" stroke-linecap="round"/>${cheeks(36, 64, 79)}` },
    { id: 'dot', name: 'Dot', line: 'A duckling in a hard hat',
      arms: [23, 77, 84, '#FFD15C'], legs: [40, 60, 110, '#FF8C42', '#FF8C42'],
      body: `<ellipse cx="50" cy="82" rx="28" ry="31" fill="#FFE08A" ${S2}/>
        <path d="M28 57 a22 20 0 0 1 44 0z" fill="#FF9F43" ${S2}/><rect x="21" y="54" width="58" height="7" rx="3.5" fill="#FF9F43" stroke="${INK}" stroke-width="2"/>
        <path d="M50 38 v15" stroke="${INK}" stroke-width="2"/>${eyes(41, 59, 70)}
        <ellipse cx="50" cy="80" rx="9" ry="4.6" fill="#FF8C42" stroke="${INK}" stroke-width="2"/>${cheeks(34, 66, 78)}` },
    { id: 'axel', name: 'Axel', line: 'A smiley axolotl',
      arms: [24, 76, 86, '#FFB3C7'], legs: [40, 60, 110, '#FFB3C7', '#E0559A'],
      body: `<path d="M27 58 q-12 -6 -14 -15 M25 67 q-14 0 -18 -7 M27 76 q-12 4 -16 11 M73 58 q12 -6 14 -15 M75 67 q14 0 18 -7 M73 76 q12 4 16 11" fill="none" stroke="#E0559A" stroke-width="5" stroke-linecap="round"/>
        <ellipse cx="50" cy="78" rx="28" ry="34" fill="#FFB3C7" ${S2}/><ellipse cx="50" cy="94" rx="16" ry="14" fill="#FFD6E2"/>
        ${eyes(39, 61, 68, 3.6)}<path d="M37 77 q13 10 26 0" fill="none" stroke="${INK}" stroke-width="2.5" stroke-linecap="round"/>${cheeks(33, 67, 76)}` },
    { id: 'pip', name: 'Pip', line: 'A penguin in a cozy scarf',
      arms: [24, 76, 86, '#34406B'], legs: [42, 58, 112, '#FFB86B', '#FFB86B'],
      body: `<ellipse cx="50" cy="78" rx="28" ry="36" fill="#34406B" ${S2}/><ellipse cx="50" cy="88" rx="18" ry="24" fill="#fff"/>
        <circle cx="42" cy="61" r="6" fill="#fff"/><circle cx="58" cy="61" r="6" fill="#fff"/>${eyes(42, 58, 61, 3.3)}
        <path d="M45 68 l5 6 l5 -6z" fill="#FFB86B" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>
        <path d="M24 78 q26 11 52 0 v7 q-26 11 -52 0z" fill="#5BB8F0" stroke="${INK}" stroke-width="2"/><path d="M62 86 l5 17 l-9 -3z" fill="#5BB8F0" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>` },
    { id: 'ohm', name: 'Ohm', line: "A resistor who can't resist cheering",
      arms: [31, 69, 74, '#A7ADB4'], legs: [42, 58, 112, '#A7ADB4', '#6d55d9'],
      body: `<rect x="30" y="28" width="40" height="84" rx="14" fill="#EBD9B4" ${S2}/>
        <rect x="31.3" y="42" width="37.4" height="6" fill="#8B5A2B"/><rect x="31.3" y="51" width="37.4" height="6" fill="${INK}"/><rect x="31.3" y="88" width="37.4" height="6" fill="#E4573D"/><rect x="31.3" y="97" width="37.4" height="5" fill="#D4A24C"/>
        ${eyes(43, 57, 69, 3.6)}${smile(50, 76, 4.5)}${cheeks(37, 63, 75)}` },
    { id: 'sprout', name: 'Sprout', line: 'A little plant that grows with you',
      arms: [31, 69, 70, '#6BCB77'], legs: [40, 60, 108, '#6BCB77', '#E07A5F'],
      body: `<path d="M50 50 v-10" stroke="#3a9d52" stroke-width="3" stroke-linecap="round"/>
        <path d="M50 42 q-22 -4 -25 -24 q21 1 25 24z" fill="#6BCB77" ${S2}/><path d="M50 42 q20 -9 27 -27 q-23 1 -27 27z" fill="#4FD1C5" ${S2}/>
        <path d="M28 60 h44 l-6 50 h-32z" fill="#E07A5F" ${S2}/><rect x="24" y="48" width="52" height="13" rx="4" fill="#E98A6B" ${S2}/>
        ${eyes(42, 58, 77)}${smile(50, 85, 5)}${cheeks(36, 64, 84)}` },
    { id: 'nimbus', name: 'Nimbus', line: 'A soft little cloud',
      arms: [20, 80, 90, '#D7EEFF'], legs: [42, 58, 109, '#D7EEFF', '#5BB8F0'],
      body: `${[[36, 88, 18], [52, 71, 22], [68, 86, 18], [50, 94, 18]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" stroke="${INK}" stroke-width="5"/>`).join('')}
        ${[[36, 88, 18], [52, 71, 22], [68, 86, 18], [50, 94, 18]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff"/>`).join('')}
        ${eyes(43, 59, 82)}${smile(51, 89, 5)}${cheeks(36, 66, 88)}` },
    { id: 'luma', name: 'Luma', line: 'An LED who lights up for you',
      arms: [29, 71, 78, '#A7ADB4'], legs: [42, 58, 102, '#A7ADB4', '#9B87F5'],
      body: `<circle cx="50" cy="62" r="36" fill="#FFD166" opacity=".28"/>
        <path d="M28 96 v-40 a22 22 0 0 1 44 0 v40z" fill="#FF7A90" ${S2}/><path d="M36 54 a14 14 0 0 1 10 -12" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".85"/>
        <rect x="24" y="94" width="52" height="8" rx="3" fill="#FF5C7A" stroke="${INK}" stroke-width="2"/>
        ${eyes(41, 59, 68)}${smile(50, 76, 5)}` },
    // 1.0.15: ten more, first drawn by Gemini and ChatGPT for this app. pom = pom-poms in both hands, sparkle = little twinkling stars.
    { id: 'fizzi', name: 'Fizzi', line: 'Pink and full of glitter. A rare surprise',
      arms: [32, 68, 79, '#ffc2df'], legs: [41, 59, 106, '#ffc2df', '#ff4d94'], pom: '#a90f50', glitter: true,
      body: `<g><path d="M35,70 L22,103 Q29,110 36,105 Q43,110 50,105 Q57,110 64,105 Q71,110 78,103 L65,70 Z" fill="#a90f50" data-glitter="1"/><path d="M32.6,76 L50,87 L67.4,76 L69.7,82 L50,94 L30.3,82 Z" fill="#fff5fa"/><path d="M24.4,97 Q50,101 75.6,97 L77.2,101 Q50,105 22.8,101 Z" fill="#fff5fa"/><line x1="42" y1="89" x2="36" y2="105" stroke="#c93877" stroke-width="2" stroke-linecap="round"/><line x1="50" y1="94" x2="50" y2="105" stroke="#c93877" stroke-width="2" stroke-linecap="round"/><line x1="58" y1="89" x2="64" y2="105" stroke="#c93877" stroke-width="2" stroke-linecap="round"/><path d="M35,70 L22,103 Q29,110 36,105 Q43,110 50,105 Q57,110 64,105 Q71,110 78,103 L65,70 Z" fill="none" stroke="#2b2540" stroke-width="2.5" stroke-linejoin="round"/><polygon points="50,75 51.8,78.5 55.5,80 51.8,81.5 50,85 48.2,81.5 44.5,80 48.2,78.5" fill="#ffe066" stroke="#2b2540" stroke-width="1.6" stroke-linejoin="round"/><ellipse cx="50" cy="54" rx="22" ry="20" fill="#ffc2df"/><path d="M29,48 Q38,34 50,34 Q62,34 71,48 Q64,42 56,45 Q50,39 44,45 Q36,42 29,48 Z" fill="#a90f50" data-glitter="1" stroke="#2b2540" stroke-width="2" stroke-linejoin="round"/><ellipse cx="50" cy="54" rx="22" ry="20" fill="none" stroke="#2b2540" stroke-width="2.5"/><path d="M48,35 C37,22 25,27 28,38 C30,45 41,42 48,37 Z" fill="#a90f50" data-glitter="1" stroke="#2b2540" stroke-width="2.5" stroke-linejoin="round"/><path d="M52,35 C63,22 75,27 72,38 C70,45 59,42 52,37 Z" fill="#a90f50" data-glitter="1" stroke="#2b2540" stroke-width="2.5" stroke-linejoin="round"/><path d="M33,31 Q37,29 41,32" fill="none" stroke="#ffc2df" stroke-width="2" stroke-linecap="round"/><path d="M59,32 Q63,29 67,31" fill="none" stroke="#ffc2df" stroke-width="2" stroke-linecap="round"/><circle cx="50" cy="36" r="5" fill="#ffe066" stroke="#2b2540" stroke-width="2.5"/><circle cx="42" cy="56" r="3" fill="#2b2540"/><circle cx="58" cy="56" r="3" fill="#2b2540"/><circle cx="43.1" cy="54.8" r="1.1" fill="#ffffff"/><circle cx="59.1" cy="54.8" r="1.1" fill="#ffffff"/><ellipse cx="35.5" cy="61.5" rx="4.2" ry="2.6" fill="#ff5fa2"/><ellipse cx="64.5" cy="61.5" rx="4.2" ry="2.6" fill="#ff5fa2"/><path d="M46,61.5 Q50,66 54,61.5" fill="none" stroke="#2b2540" stroke-width="2.2" stroke-linecap="round"/></g>` },
    { id: 'puddle', name: 'Puddle', line: 'A frog who leaps for good news',
      arms: [22, 78, 72, '#6be09d'], legs: [38, 62, 103, '#6be09d', '#47c480'],
      body: `<g><path d="M 50,46 C 46,34 26,34 27,50 C 19,62 19,88 30,99 C 38,106 62,106 70,99 C 81,88 81,62 73,50 C 74,34 54,34 50,46 Z" fill="#6be09d" stroke="#2b2540" stroke-width="2.5" stroke-linejoin="round"/><ellipse cx="50" cy="84" rx="19" ry="15" fill="#fff3c4"/><circle cx="29" cy="72" r="2.4" fill="#47c480"/><circle cx="71" cy="72" r="2.4" fill="#47c480"/><ellipse cx="32" cy="59" rx="4.5" ry="2.8" fill="#ff94b8"/><ellipse cx="68" cy="59" rx="4.5" ry="2.8" fill="#ff94b8"/><circle cx="36" cy="46" r="3.4" fill="#2b2540"/><circle cx="35" cy="44.7" r="1.3" fill="#ffffff"/><circle cx="64" cy="46" r="3.4" fill="#2b2540"/><circle cx="63" cy="44.7" r="1.3" fill="#ffffff"/><path d="M 41,58 Q 50,66 59,58" fill="none" stroke="#2b2540" stroke-width="2.5" stroke-linecap="round"/></g>` },
    { id: 'tapi', name: 'Tapi', line: 'A boba tea with bouncy pearls',
      arms: [27, 73, 74, '#f4be7e'], legs: [39, 61, 106, '#f4be7e', '#4b3447'],
      body: `<g><polygon points="55,44 61,25 68,27 62,44" fill="#3ec9b8" stroke="#2b2540" stroke-width="2.5" stroke-linejoin="round"/><path d="M 24,49 L 76,49 L 70,99 Q 69,106 62,106 L 38,106 Q 31,106 30,99 Z" fill="#f4be7e"/><path d="M 26,51 L 74,51 L 73,62 Q 61,66 50,61 Q 39,56 27,62 Z" fill="#ffe7c2"/><circle cx="38" cy="98" r="4.2" fill="#4b3447"/><circle cx="46" cy="96" r="4.2" fill="#4b3447"/><circle cx="54" cy="98" r="4.2" fill="#4b3447"/><circle cx="62" cy="96" r="4.2" fill="#4b3447"/><path d="M 24,49 L 76,49 L 70,99 Q 69,106 62,106 L 38,106 Q 31,106 30,99 Z" fill="none" stroke="#2b2540" stroke-width="2.5" stroke-linejoin="round"/><path d="M 21,50 C 21,38 35,37 50,37 C 65,37 79,38 79,50 Z" fill="#fff7ea" stroke="#2b2540" stroke-width="2.5" stroke-linejoin="round"/><rect x="20" y="47" width="60" height="6" rx="3" fill="#fff7ea" stroke="#2b2540" stroke-width="2.5"/><ellipse cx="36" cy="79" rx="4" ry="2.5" fill="#ff8fa8"/><ellipse cx="64" cy="79" rx="4" ry="2.5" fill="#ff8fa8"/><circle cx="41" cy="74" r="3.2" fill="#2b2540"/><circle cx="40" cy="72.8" r="1.2" fill="#ffffff"/><circle cx="59" cy="74" r="3.2" fill="#2b2540"/><circle cx="58" cy="72.8" r="1.2" fill="#ffffff"/><path d="M 46,79 Q 50,84 54,79" fill="none" stroke="#2b2540" stroke-width="2.5" stroke-linecap="round"/></g>` },
    { id: 'ziggy', name: 'Ziggy', line: 'A little rocket, ready for lift-off',
      arms: [30, 70, 68, '#fff6e8'], legs: [42, 58, 106, '#ff6363', '#2b2540'], sparkle: true,
      body: `<g><path d="M 32,76 C 21,82 18,95 21,103 L 35,98 Z" fill="#ff6363" stroke="#2b2540" stroke-width="2.5" stroke-linejoin="round"/><path d="M 68,76 C 79,82 82,95 79,103 L 65,98 Z" fill="#ff6363" stroke="#2b2540" stroke-width="2.5" stroke-linejoin="round"/><path d="M 39,98 L 61,98 L 64,106 L 36,106 Z" fill="#7c879e" stroke="#2b2540" stroke-width="2.5" stroke-linejoin="round"/><path d="M 50,25 C 65,36 72,56 70,84 C 69,93 65,99 61,99 L 39,99 C 35,99 31,93 30,84 C 28,56 35,36 50,25 Z" fill="#fff6e8"/><path d="M 50,25 C 56.8,30 62.1,36.9 65.3,45.2 Q 50,48.5 34.7,45.2 C 37.9,36.9 43.2,30 50,25 Z" fill="#ff6363" stroke="#2b2540" stroke-width="2.5" stroke-linejoin="round"/><path d="M 50,25 C 65,36 72,56 70,84 C 69,93 65,99 61,99 L 39,99 C 35,99 31,93 30,84 C 28,56 35,36 50,25 Z" fill="none" stroke="#2b2540" stroke-width="2.5" stroke-linejoin="round"/><ellipse cx="37" cy="65" rx="4" ry="2.4" fill="#ff8fa8"/><ellipse cx="63" cy="65" rx="4" ry="2.4" fill="#ff8fa8"/><circle cx="42" cy="60" r="3.2" fill="#2b2540"/><circle cx="41" cy="58.8" r="1.2" fill="#ffffff"/><circle cx="58" cy="60" r="3.2" fill="#2b2540"/><circle cx="57" cy="58.8" r="1.2" fill="#ffffff"/><path d="M 46,65 Q 50,69.5 54,65" fill="none" stroke="#2b2540" stroke-width="2.5" stroke-linecap="round"/><circle cx="50" cy="84" r="8" fill="#67c3ff" stroke="#2b2540" stroke-width="2.5"/><circle cx="47.5" cy="81.5" r="2" fill="#ffffff"/></g>` },
    { id: 'nib', name: 'Nib', line: 'A pencil with teal pom-poms',
      arms: [30, 70, 72, '#ffd644'], legs: [39, 61, 107, '#ffd644', '#ff8fab'], pom: '#4ecdc4',
      body: `<g><path d="M 50,25 L 70,48 L 30,48 Z" fill="#f6cfa0" stroke="#2b2540" stroke-width="2.5" stroke-linejoin="round"/><path d="M 50,25 L 57.8,34 Q 50,36 42.2,34 Z" fill="#464161" stroke="#2b2540" stroke-width="2.5" stroke-linejoin="round"/><rect x="30" y="48" width="40" height="44" fill="#ffd644"/><rect x="31.5" y="49" width="5" height="42" fill="#f5b82e"/><rect x="63.5" y="49" width="5" height="42" fill="#f5b82e"/><rect x="30" y="48" width="40" height="44" fill="none" stroke="#2b2540" stroke-width="2.5" stroke-linejoin="round"/><rect x="29" y="92" width="42" height="7" rx="2" fill="#c8d3e0" stroke="#2b2540" stroke-width="2.5"/><path d="M 30,99 L 70,99 L 70,102 Q 70,107 64,107 L 36,107 Q 30,107 30,102 Z" fill="#ff8fab" stroke="#2b2540" stroke-width="2.5" stroke-linejoin="round"/><ellipse cx="37.5" cy="72" rx="3.8" ry="2.4" fill="#ff8fa8"/><ellipse cx="62.5" cy="72" rx="3.8" ry="2.4" fill="#ff8fa8"/><circle cx="42" cy="67" r="3.1" fill="#2b2540"/><circle cx="41" cy="65.8" r="1.1" fill="#ffffff"/><circle cx="58" cy="67" r="3.1" fill="#2b2540"/><circle cx="57" cy="65.8" r="1.1" fill="#ffffff"/><path d="M 46,72 Q 50,76.5 54,72" fill="none" stroke="#2b2540" stroke-width="2.5" stroke-linecap="round"/></g>` },
    { id: 'puffo', name: 'Puffo', line: 'A pufferfish puffed up with pride',
      arms: [21, 79, 71, '#4ecdc4'], legs: [40, 60, 103, '#4ecdc4', '#ffd166'],
      body: `<g><path d="M41,42 Q40,26 51,28 Q60,29 59,42 Z" fill="#ffd166" stroke="#2b2540" stroke-width="2.5" stroke-linejoin="round"/><line x1="49" y1="31" x2="50" y2="40" stroke="#2b2540" stroke-width="1.8" stroke-linecap="round"/><path d="M50,40 Q60,40 67,46 Q73,41 75,45 Q77,49 72,53 Q81,64 79,78 Q85,82 82,88 Q79,92 73,91 Q66,105 50,105 Q34,105 27,91 Q21,92 18,88 Q15,82 21,78 Q19,64 28,53 Q23,49 25,45 Q27,41 33,46 Q40,40 50,40 Z" fill="#4ecdc4" stroke="#2b2540" stroke-width="2.5" stroke-linejoin="round"/><path d="M37,48 Q42,44 47,44" fill="none" stroke="#9ef0ea" stroke-width="2.5" stroke-linecap="round"/><circle cx="38" cy="51" r="2.2" fill="#2ea8a0"/><circle cx="62" cy="51" r="2.2" fill="#2ea8a0"/><circle cx="44" cy="48" r="1.5" fill="#2ea8a0"/><ellipse cx="50" cy="88" rx="18" ry="13" fill="#fff6e0"/><circle cx="38" cy="63" r="3.4" fill="#2b2540"/><circle cx="62" cy="63" r="3.4" fill="#2b2540"/><circle cx="39.2" cy="61.7" r="1.2" fill="#ffffff"/><circle cx="63.2" cy="61.7" r="1.2" fill="#ffffff"/><ellipse cx="30" cy="69.5" rx="4.5" ry="2.8" fill="#ff85a1"/><ellipse cx="70" cy="69.5" rx="4.5" ry="2.8" fill="#ff85a1"/><path d="M45.5,69.5 Q50,74 54.5,69.5" fill="none" stroke="#2b2540" stroke-width="2.3" stroke-linecap="round"/></g>` },
    { id: 'poff', name: 'Poff', line: 'A cupcake with cherry pom-poms',
      arms: [29, 71, 84, '#f2b366'], legs: [40, 60, 106, '#c98439', '#ff595e'], pom: '#ff595e',
      body: `<g><path d="M27,72 L73,72 L67,106 Q50,109.5 33,106 Z" fill="#f2b366" stroke="#2b2540" stroke-width="2.5" stroke-linejoin="round"/><line x1="35" y1="76" x2="39" y2="106" stroke="#c98439" stroke-width="2" stroke-linecap="round"/><line x1="42.5" y1="76" x2="44.5" y2="107" stroke="#c98439" stroke-width="2" stroke-linecap="round"/><line x1="50" y1="76" x2="50" y2="107" stroke="#c98439" stroke-width="2" stroke-linecap="round"/><line x1="57.5" y1="76" x2="55.5" y2="107" stroke="#c98439" stroke-width="2" stroke-linecap="round"/><line x1="65" y1="76" x2="61" y2="106" stroke="#c98439" stroke-width="2" stroke-linecap="round"/><path d="M25,73 Q19,65 26,57 Q28,45 41,42 Q50,35 59,42 Q72,45 74,57 Q81,65 75,73 Q69,79 62,74 Q56,80 50,75 Q44,80 38,74 Q31,79 25,73 Z" fill="#d4b5ff" stroke="#2b2540" stroke-width="2.5" stroke-linejoin="round"/><path d="M35,51 Q40,45 49,44" fill="none" stroke="#f3ebff" stroke-width="2.8" stroke-linecap="round"/><path d="M34,50 Q50,55 66,49" fill="none" stroke="#b48cf0" stroke-width="2" stroke-linecap="round"/><line x1="36" y1="47" x2="40" y2="45" stroke="#ff595e" stroke-width="2.8" stroke-linecap="round"/><line x1="60" y1="44" x2="64" y2="47" stroke="#ffd166" stroke-width="2.8" stroke-linecap="round"/><line x1="29" y1="62" x2="31" y2="58" stroke="#4ecdc4" stroke-width="2.8" stroke-linecap="round"/><line x1="70" y1="59" x2="72" y2="63" stroke="#ff595e" stroke-width="2.8" stroke-linecap="round"/><path d="M52,32 Q60,24 63,31 Q57,34 52,32 Z" fill="#6ccb72" stroke="#2b2540" stroke-width="2" stroke-linejoin="round"/><circle cx="50" cy="34" r="8" fill="#ff595e" stroke="#2b2540" stroke-width="2.5"/><circle cx="47.2" cy="31.2" r="2.1" fill="#ffffff"/><circle cx="41" cy="62" r="3.1" fill="#2b2540"/><circle cx="59" cy="62" r="3.1" fill="#2b2540"/><circle cx="42.1" cy="60.8" r="1.1" fill="#ffffff"/><circle cx="60.1" cy="60.8" r="1.1" fill="#ffffff"/><ellipse cx="34.5" cy="67" rx="3.9" ry="2.4" fill="#ff85b3"/><ellipse cx="65.5" cy="67" rx="3.9" ry="2.4" fill="#ff85b3"/><path d="M46.5,67 Q50,71 53.5,67" fill="none" stroke="#2b2540" stroke-width="2.2" stroke-linecap="round"/></g>` },
    { id: 'berry', name: 'Berry', line: 'A strawberry for sweet wins',
      arms: [30, 70, 68, '#75bd62'], legs: [44, 56, 90, '#5c9f57', '#824f74'],
      body: `<g stroke="#2b2540" stroke-width="2.5" stroke-linejoin="round"><path d="M50 33 C38 33 31 43 31 57 C31 75 39 94 50 104 C61 94 69 75 69 57 C69 43 62 33 50 33Z" fill="#e94f78"/><path d="M50 35 Q43 24 37 29 Q41 37 50 39 Q59 37 63 29 Q57 24 50 35Z" fill="#72bf64"/><circle cx="42" cy="65" r="2.2" fill="#2b2540"/><circle cx="58" cy="65" r="2.2" fill="#2b2540"/><circle cx="42.7" cy="64.3" r=".7" fill="#fff" stroke="none"/><circle cx="58.7" cy="64.3" r=".7" fill="#fff" stroke="none"/><path d="M44 75 Q50 81 56 75" fill="none"/><ellipse cx="38" cy="74" rx="4" ry="2.5" fill="#ff9aa8" stroke="none"/><ellipse cx="62" cy="74" rx="4" ry="2.5" fill="#ff9aa8" stroke="none"/><circle cx="39" cy="51" r="1.5" fill="#ffd96b" stroke="none"/><circle cx="50" cy="46" r="1.5" fill="#ffd96b" stroke="none"/><circle cx="61" cy="51" r="1.5" fill="#ffd96b" stroke="none"/><circle cx="44" cy="88" r="1.5" fill="#ffd96b" stroke="none"/><circle cx="56" cy="88" r="1.5" fill="#ffd96b" stroke="none"/></g>` },
    { id: 'zuzu', name: 'Zuzu', line: 'A garden beetle with gold pom-poms',
      arms: [31, 69, 67, '#f2b94b'], legs: [40, 60, 108, '#354c44', '#f2b94b'], pom: '#ffcf58',
      body: `<g stroke="#2b2540" stroke-width="2.5" stroke-linejoin="round"><path d="M50 30 C38 30 31 40 31 55 L31 91 Q31 108 50 108 Q69 108 69 91 L69 55 C69 40 62 30 50 30Z" fill="#f6c75a"/><path d="M50 31 L50 101" fill="none"/><path d="M34 54 Q50 43 66 54 L64 63 Q50 55 36 63Z" fill="#5fae74"/><circle cx="42" cy="69" r="2.2" fill="#2b2540"/><circle cx="58" cy="69" r="2.2" fill="#2b2540"/><circle cx="42.7" cy="68.3" r=".7" fill="#fff" stroke="none"/><circle cx="58.7" cy="68.3" r=".7" fill="#fff" stroke="none"/><path d="M44 78 Q50 84 56 78" fill="none"/><ellipse cx="38" cy="77" rx="4" ry="2.5" fill="#ff91a2" stroke="none"/><ellipse cx="62" cy="77" rx="4" ry="2.5" fill="#ff91a2" stroke="none"/><circle cx="40" cy="48" r="3" fill="#e86c69"/><circle cx="60" cy="48" r="3" fill="#e86c69"/><circle cx="40" cy="48" r="1" fill="#2b2540" stroke="none"/><circle cx="60" cy="48" r="1" fill="#2b2540" stroke="none"/><path d="M44 30 Q42 22 38 20 M56 30 Q58 22 62 20" fill="none"/><circle cx="38" cy="20" r="2" fill="#5fae74"/><circle cx="62" cy="20" r="2" fill="#5fae74"/></g>` },
    { id: 'tempo', name: 'Tempo', line: 'A music friend who keeps the beat',
      arms: [30, 70, 67, '#a777d1'], legs: [40, 60, 108, '#7862ac', '#ffd15c'], sparkle: true,
      body: `<g stroke="#2b2540" stroke-width="2.5" stroke-linejoin="round"><path d="M50 29 C38 29 31 39 31 54 L31 92 Q31 108 50 108 Q69 108 69 92 L69 54 C69 39 62 29 50 29Z" fill="#b68bdd"/><path d="M35 49 Q50 42 65 49 L64 57 Q50 52 36 57Z" fill="#ffd15c"/><circle cx="42" cy="68" r="2.2" fill="#2b2540"/><circle cx="58" cy="68" r="2.2" fill="#2b2540"/><circle cx="42.7" cy="67.3" r=".7" fill="#fff" stroke="none"/><circle cx="58.7" cy="67.3" r=".7" fill="#fff" stroke="none"/><path d="M44 77 Q50 83 56 77" fill="none"/><ellipse cx="38" cy="76" rx="4" ry="2.5" fill="#ff91ae" stroke="none"/><ellipse cx="62" cy="76" rx="4" ry="2.5" fill="#ff91ae" stroke="none"/><path d="M56 27 L56 43 Q53 40 50 42 Q47 44 49 47 Q51 49 54 47 Q58 45 58 42 L58 32 L65 34 L65 27Z" fill="#5bc7bd"/><circle cx="39" cy="91" r="3" fill="#ffd15c"/><path d="M39 88 L39 81" fill="none"/></g>` },
  ];

  // A fluffy pom-pom in the hand. It is part of the arm, so it swings and shakes with it.
  const pomPom = (cx, cy, color, glitter) => {
    const puffs = Array.from({ length: 9 }, (_, i) => { const t = (i / 9) * Math.PI * 2; return [(cx + Math.cos(t) * 8).toFixed(1), (cy + Math.sin(t) * 8).toFixed(1)]; });
    const rays = Array.from({ length: 9 }, (_, i) => { const t = ((i + 0.5) / 9) * Math.PI * 2; return `M${(cx + Math.cos(t) * 3).toFixed(1)} ${(cy + Math.sin(t) * 3).toFixed(1)} L${(cx + Math.cos(t) * 9).toFixed(1)} ${(cy + Math.sin(t) * 9).toFixed(1)}`; }).join(' ');
    return `<g class="pom">${puffs.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4.6" fill="${color}" stroke="${INK}" stroke-width="3.4"/>`).join('')}${glitter ? '<g data-glitter="1">' : ''}${puffs.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4.6" fill="${color}"/>`).join('')}<circle cx="${cx}" cy="${cy}" r="8" fill="${color}"/>${glitter ? '</g>' : ''}<path d="${rays}" stroke="#fff" stroke-width="1.8" stroke-linecap="round" opacity="${glitter ? 0 : 0.75}"/></g>`;
  };
  const star = (x, y, r, i) => `<path class="tw tw${i}" d="M${x} ${y - r} L${x + r * 0.28} ${y - r * 0.28} L${x + r} ${y} L${x + r * 0.28} ${y + r * 0.28} L${x} ${y + r} L${x - r * 0.28} ${y + r * 0.28} L${x - r} ${y} L${x - r * 0.28} ${y - r * 0.28}Z" fill="#FFD84D" stroke="${INK}" stroke-width="1.2" stroke-linejoin="round"/>`;
  const SPARKLES = [[12, 44, 6], [89, 36, 7], [15, 18, 5], [84, 62, 4.5], [70, 12, 4.5]].map(([x, y, r], i) => star(x, y, r, i % 3)).join('');

  function svg(c) {
    const [axl, axr, ay, acol] = c.arms; const [lxl, lxr, ly, lcol, shoe] = c.legs;
    return `<svg viewBox="0 0 100 140" aria-hidden="true"><g class="fig">${leg(-1, lxl, ly, lcol, shoe, c.glitter)}${leg(1, lxr, ly, lcol, shoe, c.glitter)}${c.body}${arm(-1, axl, ay, acol, c.pom, c.glitter)}${arm(1, axr, ay, acol, c.pom, c.glitter)}${c.sparkle ? SPARKLES : ''}</g></svg>`;
  }
  // Limbs turn around their joint (set here because the origin is in the drawing's own units).
  const joints = (root) => root.querySelectorAll('[data-o]').forEach((g) => { g.style.transformOrigin = g.dataset.o; });

  const CHEERS = ['Whoop whoop!', 'Whoop whoop!', 'Woo-hoo!', 'You did it!'];
  async function customUrl(slot) {
    try { const r = await window.rm.photoGet(slot); return r ? URL.createObjectURL(new Blob([r.bytes], { type: r.mime })) : ''; } catch { return ''; }
  }

  // Fizzi is the rare one. When the app picks (nothing picked in Settings), Fizzi comes about 1 time in 10,
  // and always by the 8th celebration, so it's a surprise but nobody waits forever. If you pick Fizzi, Fizzi always comes.
  const RARE = 'fizzi'; const RARE_ODDS = 0.1; const RARE_BY = 8;
  function rareTurn() {
    let waited = 0; try { waited = Number(localStorage.getItem('rmFizziWait')) || 0; } catch { /* ignore */ }
    const yes = Math.random() < RARE_ODDS || waited >= RARE_BY - 1;
    try { localStorage.setItem('rmFizziWait', String(yes ? 0 : waited + 1)); } catch { /* ignore */ }
    return yes;
  }
  // Flecks that fall off on the move. At most 24 at a time, each gone in under a second.
  function trail(stage) {
    let last = 0;
    return (now, box) => {
      if (now - last < 45 || stage.querySelectorAll('.fallfleck').length >= 24) return; last = now;
      const f = document.createElement('i'); f.className = 'fallfleck'; const size = 2 + Math.random() * 3; const base = stage.getBoundingClientRect();
      f.style.cssText = `left:${box.left - base.left + Math.random() * box.width}px;top:${box.top - base.top + box.height * (0.25 + Math.random() * 0.55)}px;width:${size}px;height:${size}px;background:${window.Glitter.COLORS[Math.floor(Math.random() * 5)]};--dx:${Math.round(Math.random() * 30 - 15)}px`;
      f.addEventListener('animationend', () => f.remove()); stage.appendChild(f);
    };
  }

  // test: the Try it button. It always shows Fizzi when nothing is picked, and never uses up the surprise.
  async function play({ test = false } = {}) {
    const S = (window.RM && window.RM.S) || {};
    if (S.squadOn === false) return;
    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    document.querySelector('.squad')?.remove();
    const custom = ['cheer1', 'cheer2', 'cheer3'].filter((k) => (S.photos || {})[k]);
    const all = [...CAST.map((c) => c.id), ...custom];
    let pool = (S.squadPicks || []).filter((id) => all.includes(id));
    const surprise = !pool.length; if (surprise) pool = all.filter((id) => id !== RARE); // none picked = surprise me
    const n = Math.max(1, Math.min(4, Number(S.squadCount) || 3)); const mix = (list) => [...list].sort(() => Math.random() - 0.5);
    // Your picks come first. Picked fewer than the number that walk in? Others fill the empty spots.
    const chosen = mix(pool).slice(0, n); const friends = mix(all.filter((id) => id !== RARE && !chosen.includes(id)));
    const picks = mix([...chosen, ...friends.slice(0, n - chosen.length)]);
    const lucky = surprise && (test || rareTurn()); if (lucky) picks[Math.floor(Math.random() * picks.length)] = RARE;

    const stage = document.createElement('div'); stage.className = 'squad'; document.body.appendChild(stage);
    const W = innerWidth; const size = Math.max(70, Math.min(104, W * 0.09));
    const walkers = [];
    for (let i = 0; i < picks.length; i++) {
      const id = picks[i]; const el = document.createElement('div'); el.className = 'walker'; const c = CAST.find((x) => x.id === id);
      const wide = c && c.glitter ? size * 1.4 : size; el.style.width = `${wide}px`; // the glitter needs a little room to show
      if (c) el.innerHTML = svg(c);
      else { const url = await customUrl(id); if (!url) continue; el.innerHTML = `<img class="fig own" src="${url}" alt="">`; }
      el.insertAdjacentHTML('beforeend', `<div class="bubble${i % 2 ? ' high' : ''}">${id !== RARE ? CHEERS[i % CHEERS.length] : lucky ? "Surprise! It's Fizzi!" : 'Sparkle time!'}</div>`);
      joints(el);
      // Left half walks in from the left, right half from the right. They stop spread out along the bottom.
      const slot = picks.length === 1 ? 0.14 : 0.08 + (i / (picks.length - 1)) * 0.84;
      const fromLeft = slot < 0.5; // each one walks in from its own side
      const target = Math.round(W * slot - wide / 2);
      const start = fromLeft ? -wide - 20 : W + 20;
      el.style.left = `${start}px`; stage.appendChild(el);
      if (c && c.glitter && window.Glitter) { el.classList.add('glitzy'); window.Glitter.start(el, { onFrame: trail(stage) }); }
      walkers.push({ el, start, target, delay: (fromLeft ? i : picks.length - 1 - i) * 300 + (id === RARE && picks.length > 1 ? 600 : 0) }); // Fizzi comes in last
    }
    const speed = 240; // pixels a second
    for (const w of walkers) {
      const t = Math.abs(w.target - w.start) / speed;
      w.walk = t;
      setTimeout(() => {
        w.el.style.transition = `left ${t}s linear`; w.el.classList.add('walking');
        requestAnimationFrame(() => { w.el.style.left = `${w.target}px`; });
        setTimeout(() => { w.el.classList.remove('walking'); w.el.classList.add('cheer'); }, t * 1000);
      }, w.delay);
    }
    // Everyone cheers together, then waves and walks back the way they came.
    const longest = Math.max(...walkers.map((w) => w.delay + w.walk * 1000), 0);
    const leaveAt = longest + 2800;
    walkers.forEach((w, i) => setTimeout(() => {
      w.el.classList.remove('cheer'); w.el.classList.add('walking');
      w.el.style.left = `${w.start}px`;
    }, leaveAt + i * 180));
    setTimeout(() => { stage.querySelectorAll('img.own').forEach((im) => URL.revokeObjectURL(im.src)); stage.remove(); },
      leaveAt + walkers.length * 180 + Math.max(...walkers.map((w) => w.walk), 0) * 1000 + 300);
  }

  window.Squad = { CAST, svg: (id) => { const c = CAST.find((x) => x.id === id); return c ? svg(c) : ''; }, joints, play };
})();
