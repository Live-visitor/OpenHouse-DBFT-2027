'use strict';
/*
  Shared artwork for the DBFT keepsake coin and the workshop certificate.
  Runs in the browser (window.BTArt) and in Node (require), so the game panel, the 3D coin,
  the souvenir page and the server downloads all draw exactly the same picture from one source.
  The NYP wordmark is plain text. To use the official logo, put a PNG at public/nyp-logo.png.
*/
(function (root) {
  const THEMES = {
    red: { name: 'NYP Red', c1: '#ff5c7a', c2: '#b3122e', mid: '#5a0f26', dark: '#1e040d', glow: '#ff4d6d' },
    blue: { name: 'FinTech Blue', c1: '#4aa3ff', c2: '#1b4fd8', mid: '#0f2f8a', dark: '#061540', glow: '#3b8bff' },
    purple: { name: 'Royal Purple', c1: '#b98cff', c2: '#5a2bd0', mid: '#3a1a8c', dark: '#150a3a', glow: '#9a5cff' },
    gold: { name: 'Finance Gold', c1: '#ffd45c', c2: '#c8851a', mid: '#6a4208', dark: '#241601', glow: '#ffb938' },
    green: { name: 'Matrix Green', c1: '#5dff9a', c2: '#12a24f', mid: '#0b5a2a', dark: '#021c0b', glow: '#2cff7a' },
    teal: { name: 'Ocean Teal', c1: '#5ff0ff', c2: '#0d93b8', mid: '#0a5c70', dark: '#03222b', glow: '#26d6f0' },
  };
  const STYLES = { classic: 'Classic (C35 Logo)', fintech: 'FinTech (Charts)', finance: 'Finance (Currency)', innovation: 'Innovation (Tech Grid)' };
  const ELEMS = { charts: 'Stock Charts', coins: 'Coins', bank: 'Banking', global: 'Global Finance', ai: 'AI', chain: 'Blockchain' };
  const BGS = { city: 'City Skyline', neon: 'Neon Grid', chain: 'Blockchain Links', globe: 'Globe', circuit: 'Circuit', none: 'Minimal' };
  const INTERESTS = ['FinTech', 'Finance', 'AI', 'Investing', 'Innovation', 'Technology'];
  const DEFAULT_TAG = '#NYPDBFT2027';
  const DEFAULT = { theme: 'red', style: 'classic', bg: 'city', elems: ['charts', 'chain'], tagline: '', tag: DEFAULT_TAG, interests: ['FinTech'], nick: '' };
  const PRESETS = [
    { name: 'Bold Red', line: 'Power. Progress.', theme: 'red', style: 'classic', bg: 'city', elems: ['charts'] },
    { name: 'FinTech Future', line: 'Build. Innovate. Grow.', theme: 'blue', style: 'fintech', bg: 'city', elems: ['charts', 'chain'] },
    { name: 'Digital Dream', line: 'Create. Transform.', theme: 'purple', style: 'innovation', bg: 'neon', elems: ['ai', 'chain'] },
    { name: 'Finance Edge', line: 'Plan. Invest. Thrive.', theme: 'gold', style: 'finance', bg: 'city', elems: ['coins', 'charts'] },
    { name: 'Matrix Tech', line: 'Code. Innovate. Lead.', theme: 'green', style: 'innovation', bg: 'circuit', elems: ['ai', 'chain'] },
    { name: 'Ocean Breeze', line: 'Explore. Grow. Together.', theme: 'teal', style: 'fintech', bg: 'globe', elems: ['global', 'charts'] },
    { name: 'Future Ready', line: 'Dream. Build. Excel.', theme: 'purple', style: 'classic', bg: 'neon', elems: ['ai', 'global'] },
    { name: 'Minimalist', line: 'Learn. Innovate.', theme: 'blue', style: 'classic', bg: 'none', elems: [] },
  ];
  const PARTS = [
    { id: 'mine', label: 'Mining', how: 'Zone B: mine 1 block to earn BlockCoin' },
    { id: 'exchange', label: 'Exchange', how: 'Zone C: swap BlockCoin for other coins, or take it out as CUBES' },
    { id: 'spend', label: 'Spend CUBES', how: 'Do any one: NFT (Zone F), Investment (Zone D) or P2P transfer (Zone E)' },
  ];
  const KEEPSAKE_COST = 5;
  const TITLE = ['Diploma in Business and Financial Technology', 'Workshop 2027'];
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let uid = 0;

  // Returns a normalised, safe copy of a design, or null if anything is outside the allowed options.
  function clean(cfg) {
    if (!cfg || typeof cfg !== 'object') return null;
    if (typeof cfg.theme !== 'string' || !has(THEMES, cfg.theme)) return null;
    if (typeof cfg.style !== 'string' || !has(STYLES, cfg.style)) return null;
    if (typeof cfg.bg !== 'string' || !has(BGS, cfg.bg)) return null;
    const list = (v, ok, max) => { if (v === undefined) return []; if (!Array.isArray(v)) return null; const out = []; for (const x of v) { if (typeof x !== 'string' || !ok(x)) return null; if (!out.includes(x)) out.push(x); } return out.length > max ? null : out; };
    const elems = list(cfg.elems, x => has(ELEMS, x), 4); if (!elems) return null;
    const interests = list(cfg.interests, x => INTERESTS.includes(x), 6); if (!interests) return null;
    const tagline = cfg.tagline === undefined ? '' : cfg.tagline;
    if (typeof tagline !== 'string' || tagline.trim().length > 30 || !/^[A-Za-z0-9 .,!?'&-]*$/.test(tagline)) return null;
    const tag = cfg.tag === undefined || cfg.tag === '' ? DEFAULT_TAG : cfg.tag;
    if (typeof tag !== 'string' || !/^#[A-Za-z0-9]{1,24}$/.test(tag)) return null;
    const nick = cfg.nick === undefined ? '' : cfg.nick;
    if (typeof nick !== 'string' || nick.trim().length > 16 || !/^[A-Za-z0-9 ._'-]*$/.test(nick)) return null;
    return { theme: cfg.theme, style: cfg.style, bg: cfg.bg, elems, tagline: tagline.trim(), tag, interests, nick: nick.trim() };
  }

  const hexPts = (cx, cy, r) => { let s = ''; for (let i = 0; i < 6; i++) { const a = Math.PI / 3 * i + Math.PI / 6; s += (cx + r * Math.cos(a)).toFixed(1) + ',' + (cy + r * Math.sin(a)).toFixed(1) + ' '; } return s.trim(); };

  // Small line icons on a 24 x 24 grid. Used on tiles and on the coin.
  function iconInner(id, col) {
    const st = `fill="none" stroke="${col}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"`;
    switch (id) {
      case 'charts': return `<g ${st}><path d="M3 21h18"/><path d="M6 18v-6M11 18V8M16 18v-8M21 18V4"/><path d="M4 9l5-4 4 3 7-5"/></g>`;
      case 'coins': return `<g ${st}><ellipse cx="12" cy="6.5" rx="7" ry="3"/><path d="M5 6.5v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5M5 11.5v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5"/></g>`;
      case 'bank': return `<g ${st}><path d="M2.5 9L12 3l9.5 6zM5.5 11v7M10 11v7M14 11v7M18.5 11v7M3 21h18"/></g>`;
      case 'global': return `<g ${st}><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18M4.5 7.5h15M4.5 16.5h15"/></g>`;
      case 'ai': return `<g ${st}><rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3"/></g><text x="12" y="15" text-anchor="middle" font-size="7.5" font-weight="900" font-family="Arial,sans-serif" fill="${col}">AI</text>`;
      case 'chain': return `<g ${st}><path d="M12 2l4 2.3v4.6L12 11.2 8 8.9V4.3zM6 12.6l4 2.3v4.6L6 21.8 2 19.5v-4.6zM18 12.6l4 2.3v4.6L18 21.8l-4-2.3v-4.6z"/></g>`;
      case 'classic': return `<text x="12" y="10.5" text-anchor="middle" font-size="7.5" font-weight="900" font-style="italic" font-family="Georgia,serif" fill="${col}">NYP</text><text x="12" y="19" text-anchor="middle" font-size="8.5" font-weight="900" font-style="italic" font-family="Arial,sans-serif" fill="${col}">C35</text>`;
      case 'fintech': return iconInner('charts', col);
      case 'finance': return `<g ${st}><circle cx="12" cy="12" r="9"/></g><text x="12" y="17" text-anchor="middle" font-size="14" font-weight="900" font-family="Arial,sans-serif" fill="${col}">$</text>`;
      case 'innovation': return `<g ${st}><polygon points="${hexPts(12, 12, 9)}"/><polygon points="${hexPts(12, 12, 4.5)}"/><path d="M12 3v4.5M12 16.5V21M4.2 7.5L8 9.8M16 14.2l3.8 2.3M4.2 16.5L8 14.2M16 9.8l3.8-2.3"/></g>`;
      default: return '';
    }
  }
  const icon = (id, col, size) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${size || 40}" height="${size || 40}" aria-hidden="true">${iconInner(id, col || '#fff')}</svg>`;

  // Background artwork inside the coin (1024 grid, clipped to the disc).
  function bgArt(kind, t, u) {
    const g = t.glow;
    if (kind === 'city') {
      const hs = [140, 210, 170, 270, 190, 310, 220, 160, 250, 200, 290, 180, 240, 150, 215, 265, 175, 205, 245, 190];
      let b = '';
      hs.forEach((h, i) => { const x = 110 + i * 40, w = 30 + (i % 3) * 4; b += `<rect x="${x}" y="${820 - h}" width="${w}" height="${h}" fill="${t.dark}" stroke="${g}" stroke-opacity=".55" stroke-width="2"/><rect x="${x}" y="${820 - h}" width="${w}" height="${h}" fill="url(#${u}w)"/>`; });
      return `<defs><pattern id="${u}w" width="10" height="16" patternUnits="userSpaceOnUse"><rect x="2" y="3" width="4" height="6" fill="${t.c1}" fill-opacity=".7"/></pattern><linearGradient id="${u}f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${g}" stop-opacity="0"/><stop offset="1" stop-color="${g}" stop-opacity=".45"/></linearGradient></defs><rect x="0" y="560" width="1024" height="300" fill="url(#${u}f)"/>${b}<rect x="0" y="820" width="1024" height="204" fill="${t.dark}" fill-opacity=".85"/>`;
    }
    if (kind === 'neon') {
      let l = ''; for (let i = -9; i <= 9; i++) l += `<path d="M512 640L${512 + i * 110} 1040"/>`; [660, 690, 730, 785, 855, 945].forEach(y => { l += `<path d="M0 ${y}H1024"/>`; });
      return `<defs><radialGradient id="${u}s" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="${t.c1}" stop-opacity=".7"/><stop offset="1" stop-color="${t.c1}" stop-opacity="0"/></radialGradient></defs><circle cx="512" cy="640" r="260" fill="url(#${u}s)"/><g stroke="${g}" stroke-opacity=".5" stroke-width="3">${l}</g><path d="M0 640H1024" stroke="${g}" stroke-width="5"/>`;
    }
    if (kind === 'chain') {
      let h = '', n = 0; for (let r = 0; r < 12; r++) for (let c = 0; c < 12; c++) { const cx = 60 + c * 78 + (r % 2) * 39, cy = 60 + r * 68; n++; h += `<polygon points="${hexPts(cx, cy, 36)}" ${n % 7 === 0 ? `fill="${g}" fill-opacity=".18"` : 'fill="none"'}/>`; }
      return `<g stroke="${g}" stroke-opacity=".3" stroke-width="3">${h}</g>`;
    }
    if (kind === 'globe') {
      let m = ''; [0.25, 0.55, 0.85].forEach(k => { m += `<ellipse cx="512" cy="640" rx="${360 * k}" ry="360"/>`; }); [-200, -90, 0, 90, 200].forEach(dy => { const w = Math.sqrt(360 * 360 - dy * dy); m += `<path d="M${512 - w} ${640 + dy}H${512 + w}"/>`; });
      return `<g stroke="${g}" stroke-opacity=".5" stroke-width="3" fill="none"><circle cx="512" cy="640" r="360"/>${m}</g><circle cx="512" cy="640" r="360" fill="${g}" fill-opacity=".08"/>`;
    }
    if (kind === 'circuit') {
      const p = 'M0 250H210V140H430M1024 300H800V170H640M0 700H170V820H400M1024 650H850V800H600M300 0V110M700 1024V900M120 480H260V560M900 450H770V540';
      let d = ''; [[210, 140], [430, 140], [800, 170], [640, 170], [170, 820], [400, 820], [850, 800], [600, 800], [260, 560], [770, 540]].forEach(c => { d += `<circle cx="${c[0]}" cy="${c[1]}" r="14"/>`; });
      return `<g stroke="${g}" stroke-opacity=".4" stroke-width="7" fill="none" stroke-linejoin="round"><path d="${p}"/></g><g fill="${g}" fill-opacity=".55">${d}</g>`;
    }
    return `<circle cx="512" cy="470" r="300" fill="${g}" fill-opacity=".1"/>`;
  }
  // Extra artwork behind the lettering for each design style (front only).
  function styleArt(kind, t) {
    if (kind === 'fintech') {
      let b = '', pts = [];
      for (let i = 0; i < 11; i++) { const x = 240 + i * 55, h = 40 + i * 17 + (i % 3) * 14, y = 790 - h; pts.push(`${x},${y - 20}`); b += `<path d="M${x} ${y - 24}V${y + h + 14}" stroke="${t.c1}" stroke-width="4" stroke-opacity=".7"/><rect x="${x - 14}" y="${y}" width="28" height="${h}" fill="${i % 4 === 3 ? t.c2 : t.c1}" fill-opacity=".55"/>`; }
      return `<g>${b}<polyline points="${pts.join(' ')}" fill="none" stroke="${t.glow}" stroke-width="7" stroke-linejoin="round" stroke-opacity=".9"/></g>`;
    }
    if (kind === 'finance') {
      return [['$', 230, 650, 78], ['€', 800, 610, 64], ['¥', 700, 770, 52], ['£', 330, 780, 48]].map(c => `<g><circle cx="${c[1]}" cy="${c[2]}" r="${c[3]}" fill="${t.c1}" fill-opacity=".14" stroke="${t.c1}" stroke-width="6" stroke-opacity=".8"/><text x="${c[1]}" y="${c[2] + c[3] * 0.38}" text-anchor="middle" font-size="${c[3] * 1.1}" font-weight="900" font-family="Arial,sans-serif" fill="${t.c1}" fill-opacity=".85">${c[0]}</text></g>`).join('');
    }
    if (kind === 'innovation') {
      let g = '';
      for (let r = 0; r < 4; r++) for (let c = 0; c < 9; c++) { const x = 240 + c * 68, y = 590 + r * 62; g += `<circle cx="${x}" cy="${y}" r="7" fill="${t.glow}" fill-opacity=".7"/>`; if ((r + c) % 2 === 0 && c < 8) g += `<path d="M${x} ${y}H${x + 68}" stroke="${t.glow}" stroke-opacity=".45" stroke-width="3"/>`; if ((r * 3 + c) % 3 === 0 && r < 3) g += `<path d="M${x} ${y}V${y + 62}" stroke="${t.glow}" stroke-opacity=".45" stroke-width="3"/>`; }
      return g;
    }
    return `<circle cx="512" cy="360" r="290" fill="${t.glow}" fill-opacity=".14"/>`;
  }

  // One face of the keepsake coin. side: 'front' | 'back'. opt: { name, logo (data URL), size }
  function coinFace(cfg, side, opt) {
    opt = opt || {};
    const c = clean(cfg) || DEFAULT, t = THEMES[c.theme], u = 'k' + (++uid), size = opt.size || 1024, name = esc(c.nick || 'Open House Guest');
    let out = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="${size}" height="${size}" role="img" aria-label="NYP Open House keepsake coin, ${esc(side)}">`
      + `<defs><radialGradient id="${u}b" cx=".5" cy=".38" r=".78"><stop offset="0" stop-color="${t.mid}"/><stop offset="1" stop-color="${t.dark}"/></radialGradient>`
      + `<linearGradient id="${u}r" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${t.c1}"/><stop offset=".5" stop-color="${t.c2}"/><stop offset="1" stop-color="${t.c1}"/></linearGradient>`
      + `<linearGradient id="${u}t" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#c9d1f2"/></linearGradient>`
      + `<clipPath id="${u}k"><circle cx="512" cy="512" r="476"/></clipPath></defs>`
      + `<circle cx="512" cy="512" r="506" fill="url(#${u}r)"/><circle cx="512" cy="512" r="478" fill="url(#${u}b)"/>`
      + `<g clip-path="url(#${u}k)">${bgArt(c.bg, t, u)}${side === 'front' ? styleArt(c.style, t) : ''}</g>`;
    let beads = ''; for (let i = 0; i < 56; i++) { const a = i / 56 * Math.PI * 2; beads += `<circle cx="${(512 + 492 * Math.cos(a)).toFixed(1)}" cy="${(512 + 492 * Math.sin(a)).toFixed(1)}" r="6" fill="#fff" fill-opacity=".85"/>`; }
    out += beads + `<circle cx="512" cy="512" r="470" fill="none" stroke="${t.glow}" stroke-width="7" stroke-opacity=".95"/><circle cx="512" cy="512" r="452" fill="none" stroke="#fff" stroke-width="2" stroke-opacity=".3"/>`;
    const F = 'font-family="Arial Black,Arial,Helvetica,sans-serif"';
    if (side === 'front') {
      out += opt.logo
        ? `<image href="${opt.logo}" x="196" y="104" width="632" height="89" preserveAspectRatio="xMidYMid meet"/>`
        : `<text x="512" y="200" text-anchor="middle" font-family="Georgia,'Times New Roman',serif" font-style="italic" font-weight="900" font-size="100" fill="#fff" letter-spacing="-4">NY<tspan fill="#e4002b">P</tspan></text>`;
      const DS = `text-anchor="middle" ${F} font-style="italic" font-weight="900" fill="url(#${u}t)" stroke="${t.glow}" stroke-opacity=".6" stroke-width="2" lengthAdjust="spacingAndGlyphs"`;
      out += `<text x="512" y="262" text-anchor="middle" ${F} font-weight="900" font-size="44" letter-spacing="12" fill="#fff">OPEN HOUSE</text>`
        + `<text x="512" y="338" ${DS} font-size="54" textLength="425">DIPLOMA IN</text>`
        + `<text x="512" y="426" ${DS} font-size="79" textLength="585">BUSINESS &amp;</text>`
        + `<text x="512" y="498" ${DS} font-size="49" textLength="720">FINANCIAL TECHNOLOGY</text>`
        + `<text x="512" y="568" text-anchor="middle" ${F} font-weight="900" font-size="52" letter-spacing="6" fill="#ffffff">(C35)</text>`;
      const n = c.elems.length, gap = 118;
      c.elems.forEach((e, i) => { const x = 512 + (i - (n - 1) / 2) * gap; out += `<g transform="translate(${x},672)"><circle r="52" fill="#000" fill-opacity=".4" stroke="${t.glow}" stroke-width="4"/><g transform="translate(-35,-35) scale(2.92)">${iconInner(e, '#fff')}</g></g>`; });
      if (c.tagline) out += `<text x="512" y="780" text-anchor="middle" ${F} font-weight="900" font-size="${c.tagline.length > 22 ? 30 : 38}" fill="#fff">${esc(c.tagline)}</text>`;
      out += `<text x="512" y="858" text-anchor="middle" ${F} font-weight="900" font-size="32" letter-spacing="5" fill="${t.c1}">BUILD &#8226; INNOVATE &#8226; GROW</text>`;
    } else {
      const nm = (c.nick || 'Open House Guest'), fs = nm.length <= 10 ? 118 : nm.length <= 14 ? 92 : 76;
      out += `<text x="512" y="222" text-anchor="middle" ${F} font-weight="900" font-size="44" letter-spacing="6" fill="#fff">NYP OPEN HOUSE</text>`
        + `<text x="512" y="282" text-anchor="middle" ${F} font-weight="900" font-size="27" fill="${t.c1}" textLength="760" lengthAdjust="spacingAndGlyphs">Diploma in Business &amp; Financial Technology (C35)</text>`
        + `<path d="M270 322H754" stroke="${t.glow}" stroke-width="4" stroke-opacity=".8"/>`
        + `<text x="512" y="${430 + (118 - fs) / 4}" text-anchor="middle" font-family="Georgia,'Times New Roman',serif" font-weight="700" font-size="${fs}" fill="#fff">${name}</text>`;
      if (c.tagline) out += `<text x="512" y="500" text-anchor="middle" font-family="Georgia,serif" font-style="italic" font-weight="700" font-size="40" fill="${t.c1}">${esc(c.tagline)}</text>`;
      const rows = [[]]; let w = 0;
      c.interests.forEach(i => { const cw = i.length * 22 + 52; if (w + cw > 620 && rows[rows.length - 1].length) { rows.push([]); w = 0; } rows[rows.length - 1].push([i, cw]); w += cw + 14; });
      rows.slice(0, 3).forEach((row, ri) => { const tot = row.reduce((a, r) => a + r[1] + 14, -14); let x = 512 - tot / 2; row.forEach(([i, cw]) => { out += `<rect x="${x}" y="${566 + ri * 72}" width="${cw}" height="56" rx="28" fill="#000" fill-opacity=".4" stroke="${t.glow}" stroke-width="3"/><text x="${x + cw / 2}" y="${566 + ri * 72 + 38}" text-anchor="middle" ${F} font-weight="900" font-size="28" fill="#fff">${esc(i)}</text>`; x += cw + 14; }); });
      out += `<text x="512" y="806" text-anchor="middle" ${F} font-weight="900" font-size="54" fill="${t.glow}">${esc(c.tag)}</text>`
        + `<text x="512" y="868" text-anchor="middle" ${F} font-weight="900" font-size="25" letter-spacing="2" fill="#fff" fill-opacity=".85">NANYANG POLYTECHNIC</text>`;
    }
    return out + '</svg>';
  }

  // The picture a student downloads: one side only (front), set on a poster with a 3D look (rim thickness, glow, shadow, shine).
  function poster(cfg, opt) {
    opt = opt || {};
    const c = clean(cfg) || DEFAULT, t = THEMES[c.theme], u = 'p' + (++uid), nm = String(opt.name || 'Player');
    const face = coinFace(c, 'front', { name: '', logo: opt.logo, size: 560 }).replace(/^<svg [^>]*>/, '<svg x="0" y="0" width="560" height="560" viewBox="0 0 1024 1024">');
    const F = 'font-family="Arial,Helvetica,sans-serif"';
    const tags = c.interests.slice(0, 4).map(i => '#' + String(i).replace(/[^A-Za-z0-9]/g, '')).join('  ');
    const cx = 540, cy = 590, R = 280, RX = R * 0.955;
    const mix = (a, b, f) => { const h = x => [1, 3, 5].map(i => parseInt(x.slice(i, i + 2), 16)); const A = h(a), B = h(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * f).toString(16).padStart(2, '0')).join(''); };
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1350" width="1080" height="1350" role="img" aria-label="NYP Open House keepsake">`
      + `<defs><linearGradient id="${u}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0d1650"/><stop offset=".55" stop-color="${t.dark}"/><stop offset="1" stop-color="#070b2e"/></linearGradient>`
      + `<radialGradient id="${u}h" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="${t.glow}" stop-opacity=".75"/><stop offset=".6" stop-color="${t.glow}" stop-opacity=".18"/><stop offset="1" stop-color="${t.glow}" stop-opacity="0"/></radialGradient>`
      + `<radialGradient id="${u}s" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#000" stop-opacity=".65"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>`
      + `<linearGradient id="${u}x" x1=".15" y1="0" x2=".85" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".5"/><stop offset=".35" stop-color="#fff" stop-opacity="0"/><stop offset=".75" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".35"/></linearGradient>`
      + `<pattern id="${u}d" width="36" height="36" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.2" fill="#fff" fill-opacity=".07"/></pattern>`
      + `<radialGradient id="${u}p" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff" stop-opacity=".45"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient><clipPath id="${u}c"><ellipse cx="${cx}" cy="${cy}" rx="${RX}" ry="${R}"/></clipPath></defs>`
      + `<rect width="1080" height="1350" fill="url(#${u}g)"/><rect width="1080" height="1350" fill="url(#${u}d)"/>`
      + (opt.logo ? `<image href="${opt.logo}" x="150" y="30" width="780" height="110" preserveAspectRatio="xMidYMid meet"/>` : `<text x="540" y="110" text-anchor="middle" font-family="Georgia,serif" font-style="italic" font-weight="900" font-size="84" fill="#fff">NY<tspan fill="#e4002b">P</tspan></text>`)
      + `<text x="540" y="200" text-anchor="middle" ${F} font-weight="700" font-size="25" letter-spacing="2" fill="#c5cbe8" textLength="940" lengthAdjust="spacingAndGlyphs">DIPLOMA IN BUSINESS &amp; FINANCIAL TECHNOLOGY (C35)</text>`
      + `<ellipse cx="${cx}" cy="${cy}" rx="470" ry="440" fill="url(#${u}h)"/>`
      + `<ellipse cx="${cx + 10}" cy="${cy + R + 70}" rx="${R * 0.95}" ry="36" fill="url(#${u}s)"/>`
      // realistic coin: metal edge built from stacked layers, tilted slightly, with sheen, specular spot and soft floor reflection
      + `<ellipse cx="${cx + 18}" cy="${cy + R + 62}" rx="${R * 0.9}" ry="30" fill="url(#${u}s)"/>`
      + Array.from({ length: 26 }, (_, i) => { const d = 26 - i, f = i / 25; return `<ellipse cx="${(cx + d * 1.15).toFixed(1)}" cy="${(cy + d * 0.8).toFixed(1)}" rx="${RX}" ry="${R}" fill="${mix(t.dark, t.c1, 0.25 + 0.55 * Math.abs(Math.sin(f * 5.2 + 0.6)))}"/>`; }).join('')
      + `<ellipse cx="${cx + 1.2}" cy="${cy + 0.8}" rx="${RX}" ry="${R}" fill="none" stroke="${t.c1}" stroke-width="3"/>`
      + `<g transform="translate(${cx},${cy}) scale(0.955,1) translate(-280,-280)">${face}</g>`
      + `<g clip-path="url(#${u}c)"><rect x="${cx - R}" y="${cy - R}" width="${R * 2}" height="${R * 2}" fill="url(#${u}x)"/>`
      + `<ellipse cx="${cx - 110}" cy="${cy - 150}" rx="190" ry="120" fill="url(#${u}p)" transform="rotate(-32 ${cx - 110} ${cy - 150})"/>`
      + `<path d="M${cx - R} ${cy + 40} Q${cx} ${cy - 60} ${cx + R} ${cy - 120} L${cx + R} ${cy - 40} Q${cx} ${cy + 20} ${cx - R} ${cy + 130}Z" fill="#fff" fill-opacity=".07"/></g>`
      + `<ellipse cx="${cx}" cy="${cy}" rx="${RX - 2}" ry="${R - 2}" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="3"/>`
      + `<text x="540" y="1010" text-anchor="middle" ${F} font-weight="700" font-size="28" letter-spacing="8" fill="#9aa3d1">NYP OPEN HOUSE EDITION</text>`
      + `<text x="540" y="1100" text-anchor="middle" ${F} font-weight="800" font-size="${c.nick.length > 12 ? 60 : 76}" fill="#fff">${esc(c.nick || 'Open House Keepsake')}</text>`
      + (c.tagline ? `<text x="540" y="1148" text-anchor="middle" ${F} font-weight="600" font-size="32" fill="${t.c1}">${esc(c.tagline)}</text>` : '')
      + `<rect x="${540 - 150}" y="1166" width="300" height="56" rx="28" fill="none" stroke="#7d86c4" stroke-width="2"/><text x="540" y="1204" text-anchor="middle" ${F} font-weight="700" font-size="30" fill="#fff">${esc(c.tag)}</text>`
      + `<text x="540" y="1262" text-anchor="middle" ${F} font-weight="700" font-size="28" fill="#fff">${esc(tags)}</text>`
      + `<text x="540" y="1316" text-anchor="middle" ${F} font-size="24" fill="#8a93c4">Made at the NYP Open House &#183; Blockchain SIG</text></svg>`;
  }

  const api = { THEMES, STYLES, ELEMS, BGS, INTERESTS, PRESETS, DEFAULT, DEFAULT_TAG, PARTS, KEEPSAKE_COST, TITLE, clean, icon, coinFace, poster };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BTArt = api;
})(typeof window !== 'undefined' ? window : this);
