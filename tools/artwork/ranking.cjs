// Draws the gold, silver and bronze badges of the rankings and of event winners into server/artwork. Our own drawings. Needs Playwright with Chromium.
const { writeFileSync } = require('fs'), { join } = require('path'), { chromium } = require('playwright');
const to = process.env.OUT ?? join(__dirname, '../../server/artwork'), SIZE = 200;
const METAL = [['#FFF6CF', '#F6C445', '#A8690A', '#5E3600'], ['#FFFFFF', '#C9D2E2', '#76829B', '#3A4358'], ['#FFE2C8', '#D98F5C', '#8A4A22', '#4A230C']];
const ENAMEL = { givers: ['#7C3AED', '#2A0F5E'], receivers: ['#F0418C', '#5E0A35'], rooms: ['#2B8CF0', '#0A2A66'], hosts: ['#F26A3D', '#5E1C08'], families: ['#1FB57A', '#063F2A'], agencies: ['#3E63DD', '#101F5C'], players: ['#17B3C4', '#063C47'], lucky: ['#41B83D', '#0D4311'], golden_glory: ['#C2152F', '#4A0410'], event: ['#9333EA', '#3B0764'] };
const leaf = (r) => `<path transform="rotate(${r} 100 92)" d="M100 90c-16-4-22-22-10-27 5-2 9 1 10 5 1-4 5-7 10-5 12 5 6 23-10 27z"/>`;
// Drawn around (100, 92) in a circle of about 28.
const ICON = {
  givers: '<path d="M76 82l10-14h28l10 14-24 32z"/><path d="M76 82h48M90 82l10 32 10-32-10-14z" fill="none" stroke="#0004" stroke-width="2"/>',
  receivers: '<path d="M100 116c-40-24-30-50-14-48 7 1 12 6 14 11 2-5 7-10 14-11 16-2 26 24-14 48z"/>',
  rooms: '<rect x="90" y="64" width="20" height="34" rx="10"/><path d="M82 88c0 24 36 24 36 0M100 106v11M89 118h22" fill="none" stroke="url(#m)" stroke-width="5" stroke-linecap="round"/>',
  hosts: '<path d="M78 98V90a22 22 0 0 1 44 0v8" fill="none" stroke="url(#m)" stroke-width="6"/><rect x="72" y="93" width="13" height="22" rx="6"/><rect x="115" y="93" width="13" height="22" rx="6"/><path d="M100 80l4 9 10 1-7 7 2 10-9-5-9 5 2-10-7-7 10-1z"/>',
  families: '<path d="M100 64l26 9v17c0 16-12 24-26 30-14-6-26-14-26-30V73z"/><path d="M100 76l4.6 9.6 10.4 1.4-7.6 7.3 1.9 10.4-9.3-5-9.3 5 1.9-10.4-7.6-7.3 10.4-1.4z" fill="#0005"/>',
  agencies: '<path d="M91 76v-6a5 5 0 0 1 5-5h8a5 5 0 0 1 5 5v6" fill="none" stroke="url(#m)" stroke-width="5"/><rect x="73" y="75" width="54" height="39" rx="7"/><path d="M73 93h54M96 93v6h8v-6" stroke="#0005" stroke-width="3" fill="none"/>',
  players: '<rect x="76" y="68" width="48" height="48" rx="11"/><g fill="#0007"><circle cx="89" cy="81" r="4.5"/><circle cx="111" cy="81" r="4.5"/><circle cx="100" cy="92" r="4.5"/><circle cx="89" cy="103" r="4.5"/><circle cx="111" cy="103" r="4.5"/></g>',
  lucky: [0, 90, 180, 270].map((r) => leaf(r + 45)).join('') + '<path d="M100 92c2 14 8 22 14 28" stroke="url(#m)" stroke-width="5" fill="none" stroke-linecap="round"/>',
  golden_glory: '<path d="M72 74l14 15 14-23 14 23 14-15-6 34H78z"/><rect x="78" y="111" width="44" height="7" rx="3"/><g><circle cx="72" cy="72" r="4"/><circle cx="100" cy="64" r="4"/><circle cx="128" cy="72" r="4"/></g>',
  event: '<path d="M84 66h32v14c0 14-6 22-16 24-10-2-16-10-16-24z"/><path d="M84 71H73c0 14 5 19 13 21M116 71h11c0 14-5 19-13 21" fill="none" stroke="url(#m)" stroke-width="5"/><path d="M96 102h8v9h-8z"/><rect x="86" y="110" width="28" height="8" rx="3"/>',
};
const points = Array.from({ length: 48 }, (_, i) => { const a = i * Math.PI / 24, r = i % 2 ? 66 : 73; return `${(100 + r * Math.sin(a)).toFixed(1)},${(92 - r * Math.cos(a)).toFixed(1)}`; }).join(' ');
const badge = (board, place) => {
  const [light, mid, dark, deep] = METAL[place - 1], [bright, night] = ENAMEL[board];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="${SIZE}" height="${SIZE}"><defs>
    <linearGradient id="m" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${light}"/><stop offset=".45" stop-color="${mid}"/><stop offset=".6" stop-color="${light}"/><stop offset="1" stop-color="${dark}"/></linearGradient>
    <linearGradient id="r" x1="1" y1="1" x2="0" y2="0"><stop offset="0" stop-color="${light}"/><stop offset=".5" stop-color="${mid}"/><stop offset="1" stop-color="${dark}"/></linearGradient>
    <radialGradient id="e" cx=".5" cy=".3" r=".8"><stop offset="0" stop-color="${bright}"/><stop offset="1" stop-color="${night}"/></radialGradient>
    <filter id="s" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="3" stdDeviation="3" flood-opacity=".45"/></filter></defs>
    <g filter="url(#s)"><path d="M62 138l-16 50 21-8 13 16 16-46zM138 138l16 50-21-8-13 16-16-46z" fill="url(#e)" stroke="${mid}" stroke-width="2.5"/>
    <polygon points="${points}" fill="url(#m)" stroke="${dark}" stroke-width="1.5"/></g>
    <circle cx="100" cy="92" r="58" fill="url(#r)" stroke="${deep}" stroke-opacity=".5"/><circle cx="100" cy="92" r="51" fill="url(#e)" stroke="${deep}" stroke-width="2"/>
    <ellipse cx="100" cy="66" rx="36" ry="19" fill="#fff" opacity=".13"/>
    <g fill="url(#m)" filter="url(#s)">${ICON[board]}</g>
    <g filter="url(#s)"><circle cx="100" cy="152" r="21" fill="url(#m)" stroke="${deep}" stroke-width="2"/><text x="100" y="162" text-anchor="middle" font-family="Poppins,Arial,sans-serif" font-weight="800" font-size="28" fill="${deep}">${place}</text></g>
  </svg>`;
};
(async () => {
  const b = await chromium.launch(), p = await b.newPage();
  for (const board of Object.keys(ICON)) for (const place of [1, 2, 3]) {
    const url = await p.evaluate(async ([svg, size]) => {
      const i = new Image(); i.src = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })); await i.decode();
      const c = document.createElement('canvas'); c.width = c.height = size; c.getContext('2d').drawImage(i, 0, 0, size, size);
      return c.toDataURL('image/webp', .9);
    }, [badge(board, place), SIZE]);
    writeFileSync(`${to}/badge_top_${board}_${place}.webp`, Buffer.from(url.split(',')[1], 'base64'));
  }
  await b.close();
})();
