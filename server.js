'use strict';
/*
  FROM BLOCKS TO RICHES server
  Authoritative economy for the Blockchain SIG Open House game.
  Educational simulation only. No real money or cryptocurrency is involved.
*/
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const Art = require('./public/art.js');
let QRCode = null;
try { QRCode = require('qrcode'); } catch (e) { /* optional */ }

const PORT = +process.env.PORT || 3000;
const ADMIN_KEY = process.env.ADMIN_KEY || 'blockchain';
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const STATE_FILE = path.join(DATA_DIR, 'state.json');
const PUBLIC_DIR = path.join(__dirname, 'public');
const THREE_DIR = path.join(__dirname, 'node_modules', 'three', 'build');

/* ------------------------------------------------------------------ */
/* CONFIG: tune the game here                                          */
/* ------------------------------------------------------------------ */
const CONFIG = {
  START_BALANCE: 100,
  SPREAD: 0.02,                 // exchange fee on every trade (burned)
  CUBE_RATE: 1,                 // 1 BlockCoin = 1 CUBES when you take it out at the Exchange (minus the fee)
  MARKET_TICK_MS: +process.env.MARKET_TICK_MS || 5000,
  ROUND_MS: +process.env.ROUND_MS || 60000,   // investment payout round
  TICKS_PER_ROUND: 4,
  EARLY_WITHDRAW_MS: 30000,     // smart contract: withdraw sooner than this and pay a penalty
  EARLY_PENALTY: 0.02,
  BLOCK_INTERVAL_MS: +process.env.BLOCK_INTERVAL_MS || 10000,
  VALIDATOR_REWARD: process.env.VALIDATOR_REWARD !== undefined ? +process.env.VALIDATOR_REWARD : 2,
  POW_PREFIX: '000',
  NFT_MARKET_FEE: 0.02,
  REACH: 7,
  ZONE_RADIUS: 26,
  MIN_INVEST: 10,
};

const RES_ORDER = ['sand', 'coal', 'iron', 'gold', 'diamond'];
const RES = {
  sand:    { reward: 5,  hit: 0.8, regen: 15, sigma: 0.02 },
  coal:    { reward: 10, hit: 1.5, regen: 25, sigma: 0.03 },
  iron:    { reward: 20, hit: 2.5, regen: 40, sigma: 0.04 },
  gold:    { reward: 35, hit: 4.0, regen: 60, sigma: 0.05 },
  diamond: { reward: 75, hit: 6.0, regen: 90, sigma: 0.08 },
};
RES_ORDER.forEach(r => { RES[r].base = round2(RES[r].reward * 0.6); });

const ASSET_ORDER = ['sand', 'iron', 'gold', 'diamond'];
const ASSETS = {
  sand:    { name: 'Sand Mining Company', risk: 'Low',    min: 2,   max: 5 },
  iron:    { name: 'Iron Corporation',    risk: 'Medium', min: 5,   max: 10 },
  gold:    { name: 'Gold Reserve',        risk: 'Medium', min: 3,   max: 8 },
  diamond: { name: 'Diamond Ventures',    risk: 'High',   min: -10, max: 20 },
};

const NFT_ITEMS = [
  { id: 'obsidian_ledger', name: 'Obsidian Ledger', kind: 'Special Block', rarity: 'Uncommon', supply: 25, price: 80, perk: null, color: '#3b2a5a', desc: 'A dark block that records everything it sees.' },
  { id: 'merkle_pickaxe', name: 'Merkle Pickaxe', kind: 'Rare Pickaxe', rarity: 'Rare', supply: 15, price: 200, perk: { speed: 1.5 }, color: '#4fd1c5', desc: 'Perk: you mine 50% faster.' },
  { id: 'smart_contract_scroll', name: 'Smart Contract Scroll', kind: 'Collectible', rarity: 'Rare', supply: 10, price: 250, perk: null, color: '#f6ad55', desc: 'Code that runs itself when its rules are met.' },
  { id: 'hashrate_rig', name: 'Hashrate Rig', kind: 'Mining Equipment', rarity: 'Rare', supply: 12, price: 300, perk: { bonus: 0.10 }, color: '#9f7aea', desc: 'Perk: +10% CUBES from every mined block.' },
  { id: 'validator_drill', name: 'Validator Drill', kind: 'Mining Equipment', rarity: 'Epic', supply: 8, price: 450, perk: { speed: 2 }, color: '#ed8936', desc: 'Perk: you mine twice as fast.' },
  { id: 'founders_badge', name: 'Blockchain SIG Founders Badge', kind: 'Club Collectible', rarity: 'Legendary', supply: 5, price: 600, perk: null, color: '#48bb78', desc: 'Exclusive Blockchain SIG club collectible.' },
  { id: 'genesis_block', name: 'Genesis Block', kind: 'Special Block', rarity: 'Legendary', supply: 5, price: 800, perk: null, color: '#f6e05e', desc: 'A replica of the very first block ever mined.' },
  { id: 'diamond_hands', name: 'Diamond Hands Trophy', kind: 'Club Collectible', rarity: 'Epic', supply: 3, price: 1000, perk: null, color: '#63b3ed', desc: 'For those who never sold.' },
];
const ITEM = Object.fromEntries(NFT_ITEMS.map(i => [i.id, i]));

const ZONES = [
  { id: 'A', key: 'hub',      name: 'Blockchain Spawn Hub',              x: 0,     z: 0 },
  { id: 'B', key: 'mine',     name: 'Mining Zone',                       x: 0,     z: -55 },
  { id: 'C', key: 'exchange', name: 'Blockchain Exchange',               x: 52.3,  z: -17 },
  { id: 'D', key: 'invest',   name: 'Investment Centre',                 x: 32.3,  z: 44.5 },
  { id: 'E', key: 'p2p',      name: 'P2P Trading & Transfer Centre',     x: -32.3, z: 44.5 },
  { id: 'F', key: 'gallery',  name: 'NFT & Digital Ownership Gallery',   x: -52.3, z: -17 },
];
const MINE_RECT = { x0: -30, x1: 30, z0: -104, z1: -48 };
const PATCHES = [
  { name: 'Surface Quarry', diff: 'Easy',   cx: -18, dist: [['sand', 0.6], ['coal', 0.3], ['iron', 0.1]] },
  { name: 'Deep Mine',      diff: 'Medium', cx: 0,   dist: [['coal', 0.3], ['iron', 0.45], ['gold', 0.25]] },
  { name: 'Crystal Cavern', diff: 'Hard',   cx: 18,  dist: [['iron', 0.15], ['gold', 0.6], ['diamond', 0.25]] },
];

/* ------------------------------------------------------------------ */
/* helpers                                                             */
/* ------------------------------------------------------------------ */
function round2(x) { return Math.round(x * 100) / 100; }
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
function gauss() { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const BAD = /fuck|shit|bitch|cunt|nigg|fag|rape|nazi|porn|dick|cock|pussy|slut|whore/i;
function validName(n) {
  if (typeof n !== 'string') return null;
  n = n.trim().replace(/\s+/g, ' ');
  n = n.replace(/[\x00-\x1f\x7f]/g, '');
  if (n.length < 1 || n.length > 24) return null;
  if (BAD.test(n)) return null;
  return n;
}
function lanIPs() {
  const out = [];
  const ifs = os.networkInterfaces();
  for (const k of Object.keys(ifs)) for (const i of ifs[k]) if (i.family === 'IPv4' && !i.internal) out.push(i.address);
  return out;
}

/* ------------------------------------------------------------------ */
/* state                                                               */
/* ------------------------------------------------------------------ */
const players = new Map();      // key (lowercase name) -> player
const clients = new Set();      // ws connections
let blocks = [];                // mineable blocks
let market = {};                // resource -> {price, prev, hist, press}
let assetState = {};            // asset -> {index, hist, r, last}
let roundTick = 0, roundStart = Date.now();
let nfts = new Map();           // tokenId -> record
let minted = {};                // itemId -> count
let chain = [];                 // sealed blocks
let pending = [];               // txs waiting for a block
let txCounter = 0;
let totalMined = 0;
let news = [];
let dirty = false;

function genBlocks() {
  const rnd = mulberry32(20261);
  const out = [];
  PATCHES.forEach(p => {
    for (let gx = p.cx - 7; gx < p.cx + 7; gx++) {
      for (let gz = -92; gz < -62; gz++) {
        if (gz % 6 === 0) continue;            // walking lanes
        if (rnd() > 0.6) continue;
        let r = rnd(), acc = 0, type = p.dist[p.dist.length - 1][0];
        for (const [t, w] of p.dist) { acc += w; if (r <= acc) { type = t; break; } }
        out.push({ id: out.length, type, gx, gz, until: 0 });
      }
    }
  });
  return out;
}

function freshMarket() {
  market = {};
  RES_ORDER.forEach(r => { market[r] = { price: RES[r].base, prev: RES[r].base, hist: [RES[r].base], press: 0 }; });
}
function freshAssets() {
  assetState = {};
  ASSET_ORDER.forEach(a => { assetState[a] = { index: 100, hist: [100], r: 0, last: 0 }; });
  roundTick = 0; roundStart = Date.now();
}
function freshWorld() {
  blocks = genBlocks();
  freshMarket(); freshAssets();
  nfts = new Map(); minted = {}; NFT_ITEMS.forEach(i => { minted[i.id] = 0; });
  chain = []; pending = []; txCounter = 0; totalMined = 0; news = [];
}

function newPlayer(name, token) {
  return {
    name, key: name.toLowerCase(), token,
    balance: CONFIG.START_BALANCE, cube: 0,
    inv: { sand: 0, coal: 0, iron: 0, gold: 0, diamond: 0 },
    invest: {}, realized: 0,
    mined: 0, minedEarned: 0,
    tx: [], joined: Date.now(),
    cert: { mine: false, exchange: false, spend: false }, certAt: 0, souvenir: null, scode: crypto.randomBytes(5).toString('hex'),
    // runtime only
    ws: null, pos: null, mining: null,
  };
}
const isOnline = p => !!(p.ws && p.ws.readyState === 1);

/* ------------------------------------------------------------------ */
/* ledger                                                              */
/* ------------------------------------------------------------------ */
function addTx(type, from, to, amount, detail, who) {
  const tx = { id: 'TX' + sha(txCounter++ + ':' + Date.now() + ':' + Math.random()).slice(0, 12).toUpperCase(), type, from, to, amount: round2(amount), detail, time: Date.now(), block: null };
  pending.push(tx);
  (who || []).forEach(p => { if (!p) return; p.tx.push(tx); if (p.tx.length > 60) p.tx.shift(); });
  dirty = true;
  lbSoon();
  return tx;
}
function compactTx(t) { return { id: t.id, type: t.type, from: t.from, to: t.to, amount: t.amount, detail: t.detail, time: t.time }; }
// A transaction's canonical form covers every field a hacker could edit, so editing any of them changes the Merkle root.
function txCanon(t) { return [t.id, t.type, t.from, t.to, t.amount, t.detail, t.time].join('|'); }
function merkleRoot(txs) {
  let level = txs.map(t => sha(txCanon(t)));
  if (!level.length) return sha('');
  while (level.length > 1) {
    const next = [];
    for (let i = 0; i < level.length; i += 2) next.push(sha(level[i] + (level[i + 1] || level[i])));
    level = next;
  }
  return level[0];
}
function blockHash(height, prev, merkle, validator, nonce) { return sha(height + prev + merkle + validator + nonce); }
// Hacker's Desk: recompute the chain as if one transaction had been edited. Works on a private copy of the numbers
// and never writes to the real chain.
function simulateTamper(idx, ti, amt, remine) {
  const rows = []; let prevNew = null, total = 0;
  for (let j = idx; j < chain.length; j++) {
    const b = chain[j];
    let merkle = b.merkle, prev = b.prev;
    if (j === idx) merkle = merkleRoot(b.txs.map((t, i) => (i === ti ? { ...t, amount: amt } : t)));
    else prev = prevNew;
    let hash = blockHash(b.height, prev, merkle, b.validator, b.nonce), attempts = 0;
    if (remine) {
      let nonce = 0;
      do { hash = blockHash(b.height, prev, merkle, b.validator, nonce); nonce++; attempts++; } while (!hash.startsWith(CONFIG.POW_PREFIX) && attempts < 400000);
      total += attempts;
    }
    rows.push({ height: b.height, role: j === idx ? 'edited' : 'later', oldHash: b.hash, newHash: hash, changed: hash !== b.hash, powOk: hash.startsWith(CONFIG.POW_PREFIX), attempts, oldMerkle: b.merkle, newMerkle: merkle });
    prevNew = hash;
  }
  return { rows, total };
}
function blockSummary(b) { return { height: b.height, time: b.time, prev: b.prev, hash: b.hash, merkle: b.merkle, validator: b.validator, nonce: b.nonce, txCount: b.txs.length }; }

function sealBlock() {
  // A block is only worth sealing when something real happened. Validator rewards alone never trigger a block,
  // otherwise rewards would create blocks forever and idle players would farm free CUBES.
  if (!pending.some(t => t.type !== 'validator')) return;
  const txs = pending.splice(0, pending.length);
  const last = chain[chain.length - 1];
  const prev = last ? last.hash : '0'.repeat(64);
  const height = last ? last.height + 1 : 1;
  const online = [...players.values()].filter(isOnline);
  const validator = online.length ? online[Math.floor(Math.random() * online.length)] : null;
  const vName = validator ? validator.name : 'GenesisNode';
  const ctxs = txs.map(compactTx);
  const merkle = merkleRoot(ctxs);
  let nonce = 0, hash;
  do { hash = blockHash(height, prev, merkle, vName, nonce); nonce++; } while (!hash.startsWith(CONFIG.POW_PREFIX) && nonce < 2000000);
  nonce--;
  const block = { height, time: Date.now(), prev, hash, merkle, validator: vName, nonce, txs: ctxs };
  chain.push(block);
  if (chain.length > 150) chain.shift();
  txs.forEach(t => { t.block = height; });
  broadcast({ type: 'block', block: blockSummary(block) });
  if (validator) {
    validator.balance = round2(validator.balance + CONFIG.VALIDATOR_REWARD);
    addTx('validator', 'NETWORK', validator.name, CONFIG.VALIDATOR_REWARD, `Validated block #${height}`, [validator]);
    toast(validator, `You validated block #${height}: +${CONFIG.VALIDATOR_REWARD} CUBES`, 'ok');
  }
  // refresh anyone whose pending tx just confirmed
  const names = new Set();
  txs.forEach(t => { names.add(t.from); names.add(t.to); });
  names.forEach(n => { const p = players.get(String(n).toLowerCase()); if (p && isOnline(p)) pushMe(p); });
  dirty = true;
}

/* ------------------------------------------------------------------ */
/* views                                                               */
/* ------------------------------------------------------------------ */
function ownedTokens(key) { const out = []; for (const n of nfts.values()) if (n.owner === key) out.push(n); return out; }
function perksOf(p) {
  let speed = 1, bonus = 0;
  for (const n of ownedTokens(p.key)) {
    const pk = ITEM[n.itemId].perk;
    if (pk && pk.speed) speed = Math.max(speed, pk.speed);
    if (pk && pk.bonus) bonus = Math.max(bonus, pk.bonus);
  }
  return { speed, bonus };
}
function nftView(n) {
  const it = ITEM[n.itemId];
  return { token: n.token, item: n.itemId, name: it.name, kind: it.kind, edition: n.edition, supply: it.supply, rarity: it.rarity, color: it.color, owner: n.ownerName, listing: n.listing, value: n.value, history: n.history.slice(-6) };
}
function positionsOf(p) {
  return Object.keys(p.invest).map(a => {
    const pos = p.invest[a];
    const value = round2(pos.units * assetState[a].index);
    const pnl = round2(value - pos.cost);
    return { asset: a, units: pos.units, value, cost: round2(pos.cost), pnl, pct: pos.cost > 0 ? round2(pnl / pos.cost * 100) : 0, last: pos.last };
  });
}
function netWorthOf(p, nftValueByOwner) {
  let w = p.balance + (p.cube || 0) * CONFIG.CUBE_RATE;
  RES_ORDER.forEach(r => { w += p.inv[r] * market[r].price; });
  Object.keys(p.invest).forEach(a => { w += p.invest[a].units * assetState[a].index; });
  w += (nftValueByOwner || nftValues())[p.key] || 0;
  return w;
}
function nftValues() { const m = {}; for (const n of nfts.values()) m[n.owner] = (m[n.owner] || 0) + n.value; return m; }
const baseUrl = () => (process.env.PUBLIC_URL || `http://${lanIPs()[0] || 'localhost'}:${PORT}`).replace(/\/+$/, '');
function ensureSouvenirFields(p) {
  p.cube = round2(Number.isFinite(p.cube) ? Math.max(0, p.cube) : 0);
  const old = p.cert && typeof p.cert === 'object' ? p.cert : {};
  p.cert = {};
  Art.PARTS.forEach(x => { p.cert[x.id] = !!old[x.id]; });
  if (!/^[a-f0-9]{10}$/.test(p.scode || '')) p.scode = crypto.randomBytes(5).toString('hex');
  if (!Art.clean(p.souvenir)) p.souvenir = null;
  p.certAt = Art.PARTS.every(x => p.cert[x.id]) ? (p.certAt || Date.now()) : 0;
}
// Awards one certificate part the first time a player performs the key action. Server-side only, so it cannot be faked from the browser.
function award(p, id, via) {
  if (!p || p.cert[id]) return;
  p.cert[id] = true; dirty = true; if (via) p.spendVia = via;
  const have = Art.PARTS.filter(x => p.cert[x.id]).length, part = Art.PARTS.find(x => x.id === id);
  regUpdate(p);
  if (have === Art.PARTS.length) { p.certAt = Date.now(); toast(p, 'Quest complete! Press QUEST and show your screen to a Blockchain SIG member.', 'ok'); }
  else toast(p, `Quest station done: ${part.label} (${have}/${Art.PARTS.length})`, 'ok');
}
// Registration database: one record per player (full name as on the certificate only; no email or phone is collected or stored) with live quest status.
const REG_FILE = path.join(DATA_DIR, 'registrations.json');
let regs = {};
try { regs = JSON.parse(fs.readFileSync(REG_FILE, 'utf8')); } catch (e) { regs = {}; }
// Older versions stored email and phone: scrub them from any existing file.
Object.values(regs).forEach(r => { delete r.email; delete r.phone; });
let regDirty = false;
function regUpdate(p) {
  if (!p || !p.reg) return;
  const parts = {}; Art.PARTS.forEach(x => { parts[x.id] = !!p.cert[x.id]; });
  regs[p.name.toLowerCase()] = { spendVia: p.spendVia || '', username: p.name, fullName: p.reg.fullName, registered: p.reg.at, parts, complete: Art.PARTS.every(x => parts[x.id]), completedAt: p.certAt || 0, updated: Date.now() };
  regDirty = true;
}
setInterval(() => { if (!regDirty) return; regDirty = false; try { fs.mkdirSync(DATA_DIR, { recursive: true }); fs.writeFileSync(REG_FILE + '.tmp', JSON.stringify(regs)); fs.renameSync(REG_FILE + '.tmp', REG_FILE); } catch (e) { console.error('registrations save failed', e.message); } }, 1500);
function validReg(r) {
  if (!r || typeof r !== 'object') return null;
  const fullName = String(r.fullName || '').replace(/\s+/g, ' ').trim();
  if (!/^[^\x00-\x1f\x7f]{1,24}$/.test(fullName) && !BAD.test(fullName)) return { err: 'Type a username (up to 24 characters).' };
  return { fullName };
}
let logoCache;
// Optional official logo: drop a PNG at public/nyp-logo.png and it is drawn on the coin instead of the plain NYP text.
function logoDataUrl() {
  if (logoCache !== undefined) return logoCache;
  try { const b = fs.readFileSync(path.join(PUBLIC_DIR, 'nyp-logo.png')); logoCache = b.length < 400000 ? 'data:image/png;base64,' + b.toString('base64') : null; } catch (e) { logoCache = null; }
  return logoCache;
}
const certInfo = p => ({ name: p.name, parts: p.cert, issued: p.certAt });
function playerByCode(code) { if (!/^[a-f0-9]{10}$/.test(code)) return null; for (const p of players.values()) if (p.scode === code) return p; return null; }
function meView(p) {
  const mine = ownedTokens(p.key).map(nftView);
  return {
    name: p.name, balance: round2(p.balance), cube: round2(p.cube || 0), inv: p.inv, invest: positionsOf(p), realized: round2(p.realized),
    netWorth: round2(netWorthOf(p)), mined: p.mined, minedEarned: round2(p.minedEarned),
    tx: p.tx.slice(-40).reverse(), nfts: mine, perks: perksOf(p), rank: rankOf(p), of: players.size,
    cert: p.cert, spendVia: p.spendVia || '', certAt: p.certAt, souvenir: p.souvenir, sUrl: `${baseUrl()}/s/${p.scode}`, sCode: p.scode, fullName: p.reg ? p.reg.fullName : p.name, keepsakeCost: Art.KEEPSAKE_COST,
  };
}
function marketView() {
  const res = {};
  RES_ORDER.forEach(r => {
    const m = market[r];
    const n = Math.max(3, onlineCount());
    res[r] = { price: m.price, prev: m.prev, change: m.prev ? round2((m.price - m.prev) / m.prev * 100) : 0, hist: m.hist.slice(-40), pressure: round2(Math.tanh(m.press / (8 + n * 2))) };
  });
  return { res, spread: CONFIG.SPREAD, news: news.slice(-5) };
}
function assetsView() {
  const assets = {};
  ASSET_ORDER.forEach(a => {
    const s = assetState[a];
    assets[a] = { name: ASSETS[a].name, risk: ASSETS[a].risk, min: ASSETS[a].min, max: ASSETS[a].max, index: round2(s.index), hist: s.hist.slice(-40).map(round2), last: round2(s.last) };
  });
  return { assets, nextRoundAt: roundStart + CONFIG.ROUND_MS, roundMs: CONFIG.ROUND_MS, serverNow: Date.now(), earlyMs: CONFIG.EARLY_WITHDRAW_MS, penalty: CONFIG.EARLY_PENALTY };
}
function onlineCount() { let n = 0; for (const p of players.values()) if (isOnline(p)) n++; return n; }
let rankCache = { t: 0, n: -1, map: new Map(), list: [] };
// Net worth ranking. Ties are broken by who joined first, so the order never flickers.
function getRanking(force) {
  const now = Date.now();
  if (!force && rankCache.n === players.size && now - rankCache.t < 1000) return rankCache;
  const nv = nftValues();
  const list = [...players.values()].map(p => ({ p, v: round2(netWorthOf(p, nv)) }));
  list.sort((a, b) => b.v - a.v || a.p.joined - b.p.joined);
  const map = new Map(); list.forEach((r, i) => map.set(r.p.key, i + 1));
  rankCache = { t: now, n: players.size, map, list };
  return rankCache;
}
function rankOf(p) { return getRanking().map.get(p.key) || players.size; }
let lbTimer = null;
function lbSoon() { if (lbTimer) return; lbTimer = setTimeout(() => { lbTimer = null; lbTick(); }, 700); }
function lbView() {
  const rk = getRanking(true);
  const counts = {}; for (const n of nfts.values()) counts[n.owner] = (counts[n.owner] || 0) + 1;
  const worth = rk.list.slice(0, 10).map(r => ({ name: r.p.name, value: r.v, nfts: counts[r.p.key] || 0, online: isOnline(r.p) }));
  const mining = [...players.values()].filter(p => p.mined > 0).map(p => ({ name: p.name, blocks: p.mined, earned: round2(p.minedEarned) })).sort((a, b) => b.earned - a.earned || b.blocks - a.blocks).slice(0, 10);
  return { worth, mining, online: onlineCount(), players: players.size, height: chain.length ? chain[chain.length - 1].height : 0, txTotal: txCounter, totalMined: round2(totalMined), minted: { ...minted } };
}
function galleryView() {
  const items = NFT_ITEMS.map(i => ({ ...i, minted: minted[i.id] }));
  const listings = [];
  for (const n of nfts.values()) if (n.listing) listings.push(nftView(n));
  listings.sort((a, b) => a.listing - b.listing);
  const byOwner = {};
  for (const n of nfts.values()) (byOwner[n.ownerName] = byOwner[n.ownerName] || []).push(n);
  const collectors = Object.keys(byOwner).map(name => ({ name, count: byOwner[name].length, value: round2(byOwner[name].reduce((s, n) => s + n.value, 0)), items: byOwner[name].map(n => ({ name: ITEM[n.itemId].name, edition: n.edition, rarity: ITEM[n.itemId].rarity, color: ITEM[n.itemId].color })) }))
    .sort((a, b) => b.value - a.value).slice(0, 10);
  return { items, listings, collectors };
}
const WORLD_INFO = () => ({
  zones: ZONES, resources: Object.fromEntries(RES_ORDER.map(r => [r, { reward: RES[r].reward, hit: RES[r].hit, regen: RES[r].regen, base: RES[r].base }])),
  order: RES_ORDER, blocks: blocks.flatMap(b => [RES_ORDER.indexOf(b.type), b.gx, b.gz]), mineRect: MINE_RECT, patches: PATCHES.map(p => ({ name: p.name, diff: p.diff, cx: p.cx })),
  items: NFT_ITEMS, assetOrder: ASSET_ORDER,
  config: { startBalance: CONFIG.START_BALANCE, spread: CONFIG.SPREAD, reach: CONFIG.REACH, feeNft: CONFIG.NFT_MARKET_FEE, minInvest: CONFIG.MIN_INVEST, powPrefix: CONFIG.POW_PREFIX },
});

/* ------------------------------------------------------------------ */
/* messaging                                                           */
/* ------------------------------------------------------------------ */
function send(ws, obj) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj)); }
function broadcast(obj, only) { const s = JSON.stringify(obj); for (const c of clients) if (c.readyState === 1 && (!only || only(c.ctx))) c.send(s); }
const toJoined = c => !!(c && c.p);
function toast(p, text, kind) { if (p && isOnline(p)) send(p.ws, { type: 'toast', text, kind: kind || 'info' }); }
function pushMe(p) { if (isOnline(p)) send(p.ws, { type: 'me', me: meView(p) }); }
function pushNews(text) { news.push({ text, time: Date.now() }); if (news.length > 20) news.shift(); broadcast({ type: 'news', text }); }

/* ------------------------------------------------------------------ */
/* world ticks                                                         */
/* ------------------------------------------------------------------ */
function respawnTick() {
  const now = Date.now();
  const ids = [];
  for (const b of blocks) if (b.until && b.until <= now) { b.until = 0; ids.push(b.id); }
  if (ids.length) broadcast({ type: 'blockRespawn', ids });
}
function marketTick() {
  const n = Math.max(3, onlineCount());
  RES_ORDER.forEach(r => {
    const m = market[r], s = RES[r];
    const pr = Math.tanh(m.press / (8 + n * 2));
    const lb = Math.log(s.base);
    let lp = Math.log(m.price);
    lp += -0.06 * (lp - lb) + 0.10 * pr + s.sigma * gauss();
    lp = Math.max(lb - 0.9, Math.min(lb + 0.9, lp));
    m.prev = m.price;
    m.price = round2(Math.exp(lp));
    m.hist.push(m.price); if (m.hist.length > 120) m.hist.shift();
    m.press *= 0.85;
  });
  broadcast({ type: 'market', market: marketView() });
  dirty = true;
}
function assetTick() {
  ASSET_ORDER.forEach(a => {
    const s = assetState[a], d = ASSETS[a];
    if (roundTick === 0) s.r = d.min + Math.random() * (d.max - d.min);
    const step = Math.pow(1 + s.r / 100, 1 / CONFIG.TICKS_PER_ROUND) - 1;
    s.index = s.index * (1 + step);
    s.hist.push(s.index); if (s.hist.length > 120) s.hist.shift();
    if (roundTick === CONFIG.TICKS_PER_ROUND - 1) s.last = s.r;
  });
  roundTick = (roundTick + 1) % CONFIG.TICKS_PER_ROUND;
  if (roundTick === 0) roundStart = Date.now();
  broadcast({ type: 'assets', assets: assetsView() });
  // positions changed value, refresh holders
  for (const p of players.values()) if (isOnline(p) && Object.keys(p.invest).length) pushMe(p);
  dirty = true;
}
function posTick() {
  const list = [];
  for (const p of players.values()) if (isOnline(p) && p.pos) list.push({ n: p.name, x: p.pos.x, y: p.pos.y, z: p.pos.z, r: p.pos.r });
  if (list.length > 1) broadcast({ type: 'players', list }, toJoined);
}
function lbTick() { broadcast({ type: 'lb', lb: lbView() }); }
function randomEvent() {
  const r = RES_ORDER[Math.floor(Math.random() * RES_ORDER.length)];
  marketEvent(r, Math.random() < 0.5 ? 'surge' : 'flood');
}
function marketEvent(r, kind) {
  if (!market[r]) return;
  if (kind === 'surge') { market[r].press += 60; pushNews(`Builders are buying ${r}! Demand surge: expect ${r} prices to rise.`); }
  else { market[r].press -= 60; pushNews(`A mining rush floods the market with ${r}. Supply is up: expect ${r} prices to fall.`); }
}
function scheduleEvents() { setTimeout(() => { randomEvent(); scheduleEvents(); }, 90000 + Math.random() * 60000); }

/* ------------------------------------------------------------------ */
/* persistence                                                         */
/* ------------------------------------------------------------------ */
function persistPlayer(p) { const { ws, pos, mining, lastTamper, ...rest } = p; return rest; }
function save() {
  if (!dirty) return;
  dirty = false;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const data = {
      players: [...players.values()].map(persistPlayer),
      nfts: [...nfts.values()], minted,
      market, assetState, roundTick,
      chainVersion: 2, chain: chain.slice(-100), pending: pending.slice(-500), txCounter, totalMined, news,
    };
    const tmp = STATE_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data));
    fs.renameSync(tmp, STATE_FILE);
  } catch (e) { console.error('save failed', e.message); }
}
function load() {
  freshWorld();
  try {
    if (!fs.existsSync(STATE_FILE)) return;
    const d = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    (d.players || []).forEach(p => { p.ws = null; p.pos = null; p.mining = null; if (p.reg) { delete p.reg.email; delete p.reg.phone; } ensureSouvenirFields(p); players.set(p.key, p); });
    (d.nfts || []).forEach(n => nfts.set(n.token, n));
    if (d.minted) minted = { ...minted, ...d.minted };
    if (d.market) market = d.market;
    if (d.assetState) assetState = d.assetState;
    roundTick = d.roundTick || 0;
    chain = d.chainVersion === 2 ? (d.chain || []) : []; pending = d.pending || [];
    txCounter = d.txCounter || 0; totalMined = d.totalMined || 0; news = d.news || [];
    console.log(`Loaded saved game: ${players.size} players, ${chain.length} blocks`);
  } catch (e) { console.error('load failed, starting fresh:', e.message); freshWorld(); }
}

/* ------------------------------------------------------------------ */
/* game actions                                                        */
/* ------------------------------------------------------------------ */
function inZone(p, key) {
  if (!p.pos) return false;
  const z = ZONES.find(q => q.key === key);
  const rad = key === 'hub' ? 32 : CONFIG.ZONE_RADIUS;
  return Math.hypot(p.pos.x - z.x, p.pos.z - z.z) <= rad;
}
function needZone(p, key) {
  if (inZone(p, key)) return true;
  const z = ZONES.find(q => q.key === key);
  toast(p, `Walk to the ${z.name} first.`, 'err');
  return false;
}
function errTo(p, text) { toast(p, text, 'err'); }

const handlers = {
  pos(p, m) {
    const x = +m.x, y = +m.y, z = +m.z, r = +m.r;
    if (![x, y, z, r].every(Number.isFinite)) return;
    p.pos = { x: Math.max(-300, Math.min(300, x)), y: Math.max(-5, Math.min(60, y)), z: Math.max(-300, Math.min(300, z)), r };
  },
  mineStart(p, m) {
    const b = blocks[m.id | 0];
    if (!b || b.until || !p.pos) return;
    const cx = b.gx + 0.5, cz = b.gz + 0.5;
    if (Math.hypot(p.pos.x - cx, p.pos.z - cz) > CONFIG.REACH + 4) return;
    p.mining = { id: b.id, t: Date.now() };
  },
  mineDone(p, m) {
    const b = blocks[m.id | 0];
    if (!b || b.until) return;
    if (!p.mining || p.mining.id !== b.id) return;
    const perks = perksOf(p);
    const need = RES[b.type].hit / perks.speed * 1000 * 0.7;
    if (Date.now() - p.mining.t < need) return;
    p.mining = null;
    const reward = round2(RES[b.type].reward * (1 + perks.bonus));
    b.until = Date.now() + RES[b.type].regen * 1000;
    p.cube = round2((p.cube || 0) + reward);
    p.mined += 1; p.minedEarned += reward; totalMined += reward;
    market[b.type].press -= 1;
    addTx('mint', 'NETWORK', p.name, reward, `Mined ${b.type}: +${reward} BlockCoin`, [p]);
    award(p, 'mine');
    broadcast({ type: 'blockMined', id: b.id, until: b.until }, toJoined);
    send(p.ws, { type: 'reward', amount: reward, res: b.type });
    pushMe(p);
  },
  buy(p, m) {
    const r = m.res; if (!RES[r]) return errTo(p, 'Unknown coin');
    if (!needZone(p, 'exchange')) return;
    const price = market[r].price * (1 + CONFIG.SPREAD);
    let qty = m.qty === 'max' ? Math.floor((p.cube || 0) / price) : Math.floor(+m.qty);
    if (!(qty >= 1) || qty > 10000) return errTo(p, 'Invalid quantity or not enough BlockCoin');
    const cost = round2(price * qty);
    if (cost > (p.cube || 0) + 1e-9) return errTo(p, 'Not enough BlockCoin. Mine some in Zone B first.');
    p.cube = round2(p.cube - cost); p.inv[r] += qty; market[r].press += qty;
    addTx('buy', p.name, 'EXCHANGE', cost, `Swapped ${cost} BlockCoin for ${qty} ${r} coin`, [p]);
    toast(p, `Swapped ${cost} BlockCoin for ${qty} ${r} coin`, 'ok'); award(p, 'exchange'); pushMe(p);
  },
  sell(p, m) {
    const r = m.res; if (!RES[r]) return errTo(p, 'Unknown coin');
    if (!needZone(p, 'exchange')) return;
    const price = market[r].price * (1 - CONFIG.SPREAD);
    let qty = m.qty === 'max' ? p.inv[r] : Math.floor(+m.qty);
    if (!(qty >= 1) || qty > p.inv[r]) return errTo(p, `You do not have that much ${r} coin`);
    const rev = round2(price * qty);
    p.cube = round2((p.cube || 0) + rev); p.inv[r] -= qty; market[r].press -= qty;
    addTx('sell', 'EXCHANGE', p.name, rev, `Swapped ${qty} ${r} coin for ${rev} BlockCoin`, [p]);
    toast(p, `Swapped ${qty} ${r} coin for ${rev} BlockCoin`, 'ok'); award(p, 'exchange'); pushMe(p);
  },
  // Take BlockCoin out of the exchange as spendable CUBES (the 2% exchange fee applies).
  cashout(p, m) {
    if (!needZone(p, 'exchange')) return;
    const have = round2(p.cube || 0);
    const amt = m.amount === 'max' ? have : round2(+m.amount);
    if (!(amt > 0)) return errTo(p, 'Type how much BlockCoin to take out');
    if (amt > have + 1e-9) return errTo(p, 'You do not have that much BlockCoin');
    const cubes = round2(amt * CONFIG.CUBE_RATE * (1 - CONFIG.SPREAD));
    if (!(cubes > 0)) return errTo(p, 'Amount too small');
    p.cube = round2(have - amt); p.balance = round2(p.balance + cubes);
    addTx('sell', 'EXCHANGE', p.name, cubes, `Took out ${amt} BlockCoin as ${cubes} CUBES`, [p]);
    toast(p, `Took out ${amt} BlockCoin as ${cubes} CUBES`, 'ok'); award(p, 'exchange'); pushMe(p);
  },
  invest(p, m) {
    const a = m.asset; if (!ASSETS[a]) return errTo(p, 'Unknown asset');
    if (!needZone(p, 'invest')) return;
    const amt = round2(+m.amount);
    if (!(amt >= CONFIG.MIN_INVEST)) return errTo(p, `Minimum investment is ${CONFIG.MIN_INVEST} CUBES`);
    if (amt > p.balance + 1e-9) return errTo(p, 'Not enough CUBES');
    const pos = p.invest[a] || (p.invest[a] = { units: 0, cost: 0, last: 0 });
    pos.units += amt / assetState[a].index; pos.cost += amt; pos.last = Date.now();
    p.balance = round2(p.balance - amt);
    addTx('invest', p.name, 'INVEST:' + a, amt, `Invested in ${ASSETS[a].name}`, [p]);
    toast(p, `Invested ${amt} CUBES in ${ASSETS[a].name}`, 'ok'); award(p, 'spend', 'invest'); pushMe(p);
  },
  withdraw(p, m) {
    const a = m.asset; const pos = p.invest[a];
    if (!ASSETS[a] || !pos) return errTo(p, 'No position to withdraw');
    if (!needZone(p, 'invest')) return;
    const value = pos.units * assetState[a].index;
    let amt = m.all ? value : Math.min(value, round2(+m.amount));
    if (!(amt > 0)) return errTo(p, 'Invalid amount');
    const frac = Math.min(1, amt / value);
    const costOut = pos.cost * frac;
    const early = Date.now() - pos.last < CONFIG.EARLY_WITHDRAW_MS;
    const fee = early ? round2(amt * CONFIG.EARLY_PENALTY) : 0;
    const payout = round2(amt - fee);
    pos.units -= pos.units * frac; pos.cost -= costOut;
    p.realized += payout - costOut;
    p.balance = round2(p.balance + payout);
    if (pos.units < 1e-7 || frac >= 0.9999) delete p.invest[a];
    addTx('withdraw', 'INVEST:' + a, p.name, payout, `Withdrew from ${ASSETS[a].name}${fee ? ` (early fee ${fee})` : ''}`, [p]);
    toast(p, fee ? `Withdrew ${payout} CUBES. Smart contract early-exit fee: ${fee}` : `Withdrew ${payout} CUBES`, fee ? 'info' : 'ok'); pushMe(p);
  },
  search(p, m) {
    const q = String(m.q || '').trim().toLowerCase().slice(0, 20);
    const out = [];
    if (q) for (const o of players.values()) if (o !== p && o.key.includes(q)) { out.push({ name: o.name, online: isOnline(o) }); if (out.length >= 8) break; }
    send(p.ws, { type: 'searchResult', q: m.q, results: out });
  },
  transfer(p, m) {
    if (!needZone(p, 'p2p')) return;
    const to = players.get(String(m.to || '').toLowerCase());
    if (!to) return errTo(p, 'Recipient not found');
    if (to === p) return errTo(p, 'You cannot send CUBES to yourself');
    const amt = round2(+m.amount);
    if (!(amt >= 1)) return errTo(p, 'Minimum transfer is 1 CUBES');
    if (amt > p.balance + 1e-9) return errTo(p, 'Not enough CUBES');
    p.balance = round2(p.balance - amt); to.balance = round2(to.balance + amt);
    const tx = addTx('transfer', p.name, to.name, amt, `Transfer ${p.name} to ${to.name}`, [p, to]);
    send(p.ws, { type: 'receipt', kind: 'transfer', tx });
    toast(p, `Sent ${amt} CUBES to ${to.name}. Waiting for the next block.`, 'ok');
    toast(to, `${p.name} sent you ${amt} CUBES`, 'ok');
    award(p, 'spend', 'p2p'); pushMe(p); pushMe(to);
  },
  souvenir(p, m) {
    if (!needZone(p, 'gallery')) return;
    const cfg = Art.clean(m);
    if (!cfg) return errTo(p, 'That keepsake design is not valid. Check the tagline (letters, numbers, basic punctuation, 30 max) and hashtag.');
    const first = !p.keepsakePaid;
    if (first) {
      if (p.balance < Art.KEEPSAKE_COST) return errTo(p, `You need ${Art.KEEPSAKE_COST} CUBES to generate your keepsake. Mine BlockCoin in Zone B and take it out at the Exchange first.`);
      p.balance = round2(p.balance - Art.KEEPSAKE_COST);
      addTx('keepsake', p.name, 'GALLERY', Art.KEEPSAKE_COST, 'Keepsake NFT generated', [p]); p.keepsakePaid = true;
    }
    p.souvenir = cfg; dirty = true;
    toast(p, first ? `Keepsake generated for ${Art.KEEPSAKE_COST} CUBES! Scan the QR code to save it. Redesigns are free.` : 'Keepsake updated. Scan the QR code to save it.', 'ok');
    if (first) award(p, 'spend', 'nft');
    pushMe(p);
  },
  gallery(p) { send(p.ws, { type: 'gallery', gallery: galleryView() }); },
  buyNft(p, m) {
    const it = ITEM[m.item]; if (!it) return errTo(p, 'Unknown item');
    if (!needZone(p, 'gallery')) return;
    if (minted[it.id] >= it.supply) return errTo(p, 'Sold out');
    if (p.balance < it.price) return errTo(p, 'Not enough CUBES');
    p.balance = round2(p.balance - it.price);
    const edition = ++minted[it.id];
    const token = `${it.id}-${edition}`;
    nfts.set(token, { token, itemId: it.id, edition, owner: p.key, ownerName: p.name, listing: null, value: it.price, history: [{ from: 'MINT', to: p.name, price: it.price, time: Date.now() }] });
    addTx('nft_mint', p.name, 'GALLERY', it.price, `Minted ${it.name} #${edition}/${it.supply}`, [p]); award(p, 'spend', 'nft');
    toast(p, `You own ${it.name} #${edition}/${it.supply}!`, 'ok'); pushMe(p);
    send(p.ws, { type: 'gallery', gallery: galleryView() });
  },
  listNft(p, m) {
    const n = nfts.get(m.token); if (!n || n.owner !== p.key) return errTo(p, 'You do not own that item');
    if (!needZone(p, 'gallery')) return;
    const price = round2(+m.price);
    if (!(price >= 1) || price > 1e6) return errTo(p, 'Enter a price of at least 1 CUBES');
    n.listing = price; dirty = true;
    toast(p, `Listed for ${price} CUBES`, 'ok'); pushMe(p); send(p.ws, { type: 'gallery', gallery: galleryView() });
  },
  delistNft(p, m) {
    const n = nfts.get(m.token); if (!n || n.owner !== p.key) return;
    n.listing = null; dirty = true; pushMe(p); send(p.ws, { type: 'gallery', gallery: galleryView() });
  },
  buyListing(p, m) {
    const n = nfts.get(m.token); if (!n || !n.listing) return errTo(p, 'Listing no longer available');
    if (!needZone(p, 'gallery')) return;
    if (n.owner === p.key) return errTo(p, 'That is your own item');
    const price = n.listing;
    if (p.balance < price) return errTo(p, 'Not enough CUBES');
    const seller = players.get(n.owner);
    const fee = round2(price * CONFIG.NFT_MARKET_FEE);
    p.balance = round2(p.balance - price);
    if (seller) seller.balance = round2(seller.balance + price - fee);
    n.history.push({ from: n.ownerName, to: p.name, price, time: Date.now() });
    n.owner = p.key; n.ownerName = p.name; n.listing = null; n.value = price;
    addTx('nft_trade', p.name, seller ? seller.name : '?', price, `Bought ${ITEM[n.itemId].name} #${n.edition} (fee ${fee})`, [p, seller]);
    toast(p, `You bought ${ITEM[n.itemId].name} #${n.edition}`, 'ok');
    if (seller) toast(seller, `${p.name} bought your ${ITEM[n.itemId].name} #${n.edition} for ${price} CUBES`, 'ok');
    pushMe(p); if (seller) pushMe(seller);
    send(p.ws, { type: 'gallery', gallery: galleryView() });
  },
  chain(p) { send(p.ws, { type: 'chain', blocks: chain.slice(-40).reverse().map(blockSummary) }); },
  block(p, m) { const b = chain.find(x => x.height === (m.height | 0)); if (b) send(p.ws, { type: 'blockDetail', block: { ...blockSummary(b), txs: b.txs } }); },
  tamper(p, m) {
    if (!needZone(p, 'p2p')) return;
    const now = Date.now();
    if (p.lastTamper && now - p.lastTamper < (m.remine ? 1500 : 250)) return errTo(p, 'Slow down, hacker. Try again in a moment.');
    p.lastTamper = now;
    const base = Math.max(0, chain.length - 40);
    const idx = chain.findIndex((b, i) => i >= base && b.height === (m.height | 0));
    if (idx < 0) return errTo(p, 'That block is no longer in the visible ledger');
    const b = chain[idx], ti = b.txs.findIndex(t => t.id === m.tx);
    if (ti < 0) return errTo(p, 'Transaction not found in that block');
    const amt = round2(+m.amount);
    if (!(amt >= 0) || amt > 1e9) return errTo(p, 'Enter a valid new amount');
    const t0 = b.txs[ti];
    if (amt === t0.amount) return errTo(p, 'Type a different amount to tamper with the record');
    const sim = simulateTamper(idx, ti, amt, !!m.remine);
    pushMe(p);
    send(p.ws, {
      type: 'tamperResult', height: b.height,
      tx: { id: t0.id, from: t0.from, to: t0.to, old: t0.amount, new: amt },
      before: idx > 0 ? { height: chain[idx - 1].height, hash: chain[idx - 1].hash } : null,
      rows: sim.rows.slice(0, 12), laterCount: chain.length - 1 - idx, remine: !!m.remine, total: sim.total,
      blockSecs: CONFIG.BLOCK_INTERVAL_MS / 1000, prefix: CONFIG.POW_PREFIX,
    });
  },
};

function adminCmd(ctx, ws, m) {
  if (m.key !== ADMIN_KEY) return send(ws, { type: 'toast', text: 'Wrong admin key', kind: 'err' });
  switch (m.cmd) {
    case 'announce': if (m.text) pushNews(String(m.text).slice(0, 140)); break;
    case 'event': marketEvent(m.res, m.kind === 'flood' ? 'flood' : 'surge'); break;
    case 'reset': {
      broadcast({ type: 'reset' });
      players.clear(); rankCache.t = 0; freshWorld(); dirty = true; save();
      break;
    }
    default: break;
  }
  send(ws, { type: 'toast', text: 'Admin command done: ' + m.cmd, kind: 'ok' });
}

/* ------------------------------------------------------------------ */
/* websocket                                                           */
/* ------------------------------------------------------------------ */
function onJoin(ws, ctx, m) {
  let name = validName(m.name);
  if (!name && !m.name) {
    const reg0 = validReg(m.reg);
    if (reg0 && !reg0.err) { // no username asked at the start: build one from the first name
      let base = reg0.fullName.slice(0, 24);
      if (!players.has(base.toLowerCase())) name = base;
      for (let i = 0; i < 50 && !name; i++) { const c = base.slice(0, 20) + (10 + Math.floor(Math.random() * 90)); if (!players.has(c.toLowerCase())) name = c; }
    }
  }
  if (!name) return send(ws, { type: 'joinError', text: 'Pick a username (1 to 24 characters).' });
  const key = name.toLowerCase();
  let p = players.get(key);
  const reg = validReg(m.reg);
  if (!(p && p.token === m.token && p.reg) && (!reg || reg.err)) return send(ws, { type: 'joinError', text: reg ? reg.err : 'Type a username first.' });
  if (p) {
    if (p.token !== m.token) return send(ws, { type: 'joinError', text: 'That name is taken. Pick another one.' });
    if (p.ws && p.ws !== ws) { try { p.ws.ctx.p = null; p.ws.close(); } catch (e) { /* ignore */ } }
  } else {
    p = newPlayer(name, crypto.randomBytes(12).toString('hex'));
    p.reg = { ...reg, at: Date.now() };
    players.set(key, p);
    addTx('mint', 'NETWORK', p.name, CONFIG.START_BALANCE, 'Welcome bonus', [p]);
    pushNews(`${p.name} joined the network.`);
  }
  if (!p.reg && reg && !reg.err) p.reg = { ...reg, at: Date.now() };
  regUpdate(p);
  p.ws = ws; ctx.p = p; p.pos = p.pos || { x: 0, y: 0, z: 12, r: 0 };
  const alive = blocks.filter(b => b.until).map(b => [b.id, b.until]);
  send(ws, {
    type: 'welcome', token: p.token, me: meView(p), world: WORLD_INFO(), market: marketView(), assets: assetsView(), lb: lbView(),
    chain: chain.slice(-40).reverse().map(blockSummary), mined: alive, serverNow: Date.now(),
  });
  dirty = true;
}

function startServer() {
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent((req.url || '/').split('?')[0]);
    if (url === '/qr.svg') {
      if (!QRCode) { res.writeHead(404); return res.end(); }
      const host = process.env.PUBLIC_URL || `http://${lanIPs()[0] || 'localhost'}:${PORT}`;
      QRCode.toString(host, { type: 'svg', margin: 1, color: { dark: '#000000', light: '#ffffff' } }).then(svg => {
        res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-cache' }); res.end(svg);
      }).catch(() => { res.writeHead(500); res.end(); });
      return;
    }
    if (url === '/favicon.ico') { res.writeHead(204); return res.end(); }
    if (url === '/nyp-logo.png' && !fs.existsSync(path.join(PUBLIC_DIR, 'nyp-logo.png'))) { res.writeHead(204); return res.end(); }
    const sm = url.match(/^\/s\/([a-f0-9]{10})(\.json|\/nft\.svg|\/qr\.svg)?$/);
    if (url.startsWith('/s/')) {
      const sp = sm && playerByCode(sm[1]);
      if (!sp) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Souvenir not found'); }
      const dl = (req.url || '').includes('dl=1');
      const svg = (body, fname) => { const h = { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-cache' }; if (dl) h['Content-Disposition'] = `attachment; filename="${fname}"`; res.writeHead(200, h); res.end(body); };
      const kind = sm[2];
      if (!kind) { return fs.readFile(path.join(PUBLIC_DIR, 'souvenir.html'), (e, buf) => { if (e) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' }); res.end(buf); }); }
      if (kind === '.json') { res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' }); return res.end(JSON.stringify({ name: sp.name, parts: sp.cert, issued: sp.certAt, nft: sp.souvenir || Art.DEFAULT, customised: !!sp.souvenir, complete: Art.PARTS.every(x => sp.cert[x.id]) })); }
      if (kind === '/nft.svg') { return svg(Art.poster(sp.souvenir || Art.DEFAULT, { name: sp.name, logo: logoDataUrl() }), `${sp.name.replace(/\s+/g, '-')}-dbft-keepsake.svg`); }
      if (!QRCode) { res.writeHead(404); return res.end(); }
      QRCode.toString(`${baseUrl()}/s/${sm[1]}`, { type: 'svg', margin: 1, color: { dark: '#000000', light: '#ffffff' } }).then(q => { res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-cache' }); res.end(q); }).catch(() => { res.writeHead(500); res.end(); });
      return;
    }
    if (url === '/info') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ url: process.env.PUBLIC_URL || `http://${lanIPs()[0] || 'localhost'}:${PORT}` }));
    }
    let file;
    if (url.startsWith('/vendor/three/')) file = path.join(THREE_DIR, url.slice('/vendor/three/'.length));
    else if (url === '/board') file = path.join(PUBLIC_DIR, 'board.html');
    else if (url === '/admin/registrations.json' || url === '/admin/registrations.csv') {
      const key = new URL(req.url, 'http://x').searchParams.get('key');
      if (key !== ADMIN_KEY) { res.writeHead(403); return res.end('Wrong admin key'); }
      const rows = Object.values(regs).sort((a, b) => a.registered - b.registered);
      if (url.endsWith('.json')) { res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); return res.end(JSON.stringify(rows)); }
      const q = v => '"' + String(v).replace(/"/g, '""').replace(/^([=+@-])/, "'$1") + '"';
      const csv = ['username,full_name,' + Art.PARTS.map(x => x.id).join(',') + ',spend_via,complete,registered'].concat(rows.map(r => [q(r.username), q(r.fullName)].concat(Art.PARTS.map(x => r.parts[x.id] ? 'done' : 'pending'), r.spendVia || '', r.complete ? 'COMPLETE' : 'in progress', new Date(r.registered).toISOString()).join(','))).join('\n');
      res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="quest-registrations.csv"', 'Cache-Control': 'no-store' }); return res.end(csv);
    }
    else if (url === '/admin') file = path.join(PUBLIC_DIR, 'admin.html');
    else file = path.join(PUBLIC_DIR, url === '/' ? 'index.html' : url);
    const root = url.startsWith('/vendor/three/') ? THREE_DIR : PUBLIC_DIR;
    if (!path.resolve(file).startsWith(root)) { res.writeHead(403); return res.end(); }
    fs.readFile(file, (err, buf) => {
      if (err) { res.writeHead(404); return res.end('Not found'); }
      const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
      res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      res.end(buf);
    });
  });

  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 });
  wss.on('connection', ws => {
    const ctx = { p: null, spec: false, tokens: 120, last: Date.now() };
    ws.ctx = ctx; clients.add(ws);
    ws.on('message', raw => {
      const now = Date.now();
      ctx.tokens = Math.min(120, ctx.tokens + (now - ctx.last) / 1000 * 60); ctx.last = now;
      if (ctx.tokens < 1) return;
      ctx.tokens -= 1;
      let m; try { m = JSON.parse(raw); } catch (e) { return; }
      if (!m || typeof m.type !== 'string') return;
      try {
        if (m.type === 'join') return onJoin(ws, ctx, m);
        if (m.type === 'spectate') { ctx.spec = true; return send(ws, { type: 'lb', lb: lbView() }); }
        if (m.type === 'admin') return adminCmd(ctx, ws, m);
        if (!ctx.p) return;
        const h = handlers[m.type];
        if (h) h(ctx.p, m);
      } catch (e) { console.error('handler error', m.type, e); }
    });
    ws.on('close', () => { clients.delete(ws); if (ctx.p && ctx.p.ws === ws) { ctx.p.ws = null; ctx.p.mining = null; } });
    ws.on('error', () => { /* ignore */ });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log('\nFROM BLOCKS TO RICHES is running');
    console.log(`  Local:   http://localhost:${PORT}`);
    lanIPs().forEach(ip => console.log(`  Network: http://${ip}:${PORT}   (share this with visitors)`));
    console.log(`  Board:   http://localhost:${PORT}/board   (projector leaderboard + QR code)`);
    console.log(`  Admin:   http://localhost:${PORT}/admin   (key: ${ADMIN_KEY})\n`);
  });
  return server;
}

load();
setInterval(respawnTick, 1000);
setInterval(marketTick, CONFIG.MARKET_TICK_MS);
setInterval(assetTick, CONFIG.ROUND_MS / CONFIG.TICKS_PER_ROUND);
setInterval(sealBlock, CONFIG.BLOCK_INTERVAL_MS);
setInterval(posTick, 150);
setInterval(lbTick, 3000);
setInterval(save, 5000);
scheduleEvents();
startServer();
process.on('SIGINT', () => { dirty = true; save(); process.exit(0); });
process.on('SIGTERM', () => { dirty = true; save(); process.exit(0); });
