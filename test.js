'use strict';
// End-to-end test of every economy flow against a real server process.
const { spawn } = require('child_process');
const WebSocket = require('ws');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const Art = require('./public/art.js');

const PORT = 3111;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'bt-test-'));
// Validator reward is 0 for the main run so balance assertions are exact; it is tested separately at the end.
const ENV = { ...process.env, PORT: String(PORT), DATA_DIR, ROUND_MS: '4000', BLOCK_INTERVAL_MS: '1000', MARKET_TICK_MS: '1000', ADMIN_KEY: 'k3y', VALIDATOR_REWARD: '0' };
let server;
let failures = 0, checks = 0;
const sleep = ms => new Promise(r => setTimeout(r, ms));
function ok(cond, label, extra) { checks++; if (cond) console.log('  PASS', label); else { failures++; console.log('  FAIL', label, extra !== undefined ? JSON.stringify(extra) : ''); } }

function startServer() {
  return new Promise((resolve, reject) => {
    server = spawn('node', ['server.js'], { cwd: __dirname, env: ENV });
    let out = '';
    server.stdout.on('data', d => { out += d; if (out.includes('is running')) resolve(); });
    server.stderr.on('data', d => process.stderr.write(d));
    server.on('exit', c => { if (c) reject(new Error('server exited ' + c)); });
    setTimeout(() => reject(new Error('server start timeout')), 8000);
  });
}
function stopServer() { return new Promise(r => { server.once('exit', r); server.kill('SIGTERM'); }); }

class Client {
  constructor(name) { this.name = name; this.msgs = []; this.me = null; this.token = null; this.world = null; this.waiters = []; }
  connect() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(`ws://localhost:${PORT}/ws`);
      this.ws.on('open', resolve); this.ws.on('error', reject);
      this.ws.on('message', raw => {
        const m = JSON.parse(raw);
        if (m.type === 'welcome') { this.me = m.me; this.token = m.token; this.world = m.world; }
        if (m.type === 'me') this.me = m.me;
        this.msgs.push(m);
        this.waiters = this.waiters.filter(w => { if (w.pred(m)) { w.res(m); return false; } return true; });
      });
    });
  }
  send(o) { this.ws.send(JSON.stringify(o)); }
  waitFor(pred, ms = 4000) {
    const hit = this.msgs.find(pred); if (hit) return Promise.resolve(hit);
    return new Promise((res, rej) => { const w = { pred, res }; this.waiters.push(w); setTimeout(() => { this.waiters = this.waiters.filter(x => x !== w); rej(new Error('timeout waiting for message')); }, ms); });
  }
  mark() { this.msgs = []; }
  async join(token) { this.send({ type: 'join', name: this.name, token, reg: this.reg === undefined ? { fullName: 'Test Person ' + this.name.replace(/[^A-Za-z]/g, ''), email: this.name.replace(/[^A-Za-z0-9]/g, '') + '@example.com', phone: '91234567' } : this.reg }); return this.waitFor(m => m.type === 'welcome' || m.type === 'joinError'); }
  pos(x, z) { this.send({ type: 'pos', x, y: 0, z, r: 0 }); }
  async act(o, pred, ms) { this.mark(); this.send(o); return this.waitFor(pred, ms); }
  async mineBlock(b) {
    this.pos(b.gx + 0.5, b.gz + 2);
    await sleep(60);
    this.send({ type: 'mineStart', id: b.id });
    await sleep(700);
    this.mark();
    this.send({ type: 'mineDone', id: b.id });
    return this.waitFor(m => m.type === 'reward', 2000).catch(() => null);
  }
}

function sandBlocks(world) {
  const out = [];
  for (let i = 0, id = 0; i < world.blocks.length; i += 3, id++) if (world.blocks[i] === 0) out.push({ id, gx: world.blocks[i + 1], gz: world.blocks[i + 2] });
  return out;
}

(async () => {
  try {
    await startServer();
    console.log('Server started');

    const alice = new Client('Alice'), bob = new Client('Bob');
    await alice.connect(); await bob.connect();
    const w1 = await alice.join(null); await bob.join(null);
    console.log('\n[join]');
    ok(w1.type === 'welcome', 'alice joins');
    ok(alice.me.balance === 100, 'starting balance is 100 CUBES', alice.me.balance);
    ok(w1.world.zones.length === 6 && w1.world.zones.map(z => z.id).join('') === 'ABCDEF', 'six zones defined (A to F): the Consensus Chamber is gone', w1.world.zones.map(z => z.id));
    ok(w1.world.blocks.length / 3 > 400, 'mining blocks generated', w1.world.blocks.length / 3);
    const dup = new Client('alice'); await dup.connect();
    const dupRes = await dup.join(null);
    ok(dupRes.type === 'joinError', 'duplicate username without token is rejected');
    const bad = new Client(''); bad.reg = null; await bad.connect();
    ok((await bad.join(null)).type === 'joinError', 'empty username with no name is rejected');

    console.log('\n[mining]');
    const sands = sandBlocks(alice.world);
    ok(sands.length > 20, 'sand blocks exist', sands.length);
    alice.pos(0, 0);
    alice.mark(); alice.send({ type: 'mineStart', id: sands[0].id }); await sleep(50);
    alice.send({ type: 'mineDone', id: sands[0].id }); await sleep(300);
    ok(!alice.msgs.some(m => m.type === 'reward'), 'cannot mine a block from far away');
    let rewards = 0, lastBob = null;
    bob.mark();
    for (let i = 0; i < 12; i++) { const r = await alice.mineBlock(sands[i]); if (r && r.amount === 5) rewards++; }
    await sleep(300);
    ok(rewards === 12, 'mined 12 sand blocks, 5 BlockCoin each', rewards);
    ok(alice.me.cube === 60 && alice.me.balance === 100, 'mining pays BlockCoin only: 60 BlockCoin, CUBES unchanged at 100', [alice.me.cube, alice.me.balance]);
    ok(alice.me.inv.sand === 0, 'mined blocks do not add other coins');
    ok(alice.me.cert.mine === true && alice.me.cert.exchange === false && alice.me.cert.spend === false, 'mining earns only the Mining station', alice.me.cert);
    await sleep(300);
    ok(bob.msgs.filter(m => m.type === 'blockMined').length === 12, 'other players see mined blocks (decentralised world)', bob.msgs.filter(m => m.type === 'blockMined').length);
    alice.mark(); alice.send({ type: 'mineStart', id: sands[0].id }); await sleep(800); alice.send({ type: 'mineDone', id: sands[0].id }); await sleep(300);
    ok(!alice.msgs.some(m => m.type === 'reward'), 'cannot mine an already-mined block');
    alice.mark(); alice.send({ type: 'mineStart', id: sands[20].id }); alice.pos(sands[20].gx + 0.5, sands[20].gz + 2); await sleep(30); alice.send({ type: 'mineDone', id: sands[20].id }); await sleep(300);
    ok(!alice.msgs.some(m => m.type === 'reward'), 'mining faster than the hit time is rejected');

    console.log('\n[exchange: swap and take out]');
    const exch = w1.world.zones.find(z => z.key === 'exchange');
    alice.pos(0, 0); // hub, out of zone
    let t = await alice.act({ type: 'buy', res: 'sand', qty: 2 }, m => m.type === 'toast');
    ok(t.kind === 'err' && /Walk to/.test(t.text), 'swapping outside the exchange zone is refused', t.text);
    t = await alice.act({ type: 'cashout', amount: 10 }, m => m.type === 'toast');
    ok(t.kind === 'err' && /Walk to/.test(t.text), 'taking out BlockCoin outside the exchange zone is refused', t.text);
    alice.pos(exch.x, exch.z); await sleep(80);
    t = await alice.act({ type: 'sell', res: 'sand', qty: 1 }, m => m.type === 'toast');
    ok(t.kind === 'err', 'cannot swap out a coin you do not own', t.text);
    const c0 = alice.me.cube;
    await alice.act({ type: 'buy', res: 'sand', qty: 5 }, m => m.type === 'me'); await sleep(100);
    ok(alice.me.inv.sand === 5 && alice.me.cube < c0 && alice.me.balance === 100, 'swapped BlockCoin for 5 sand coin (CUBES untouched)', [alice.me.inv.sand, alice.me.cube]);
    ok(alice.me.cert.exchange === true && alice.me.cert.spend === false, 'the first exchange earns the Exchange station', alice.me.cert);
    await alice.act({ type: 'sell', res: 'sand', qty: 2 }, m => m.type === 'me'); await sleep(100);
    ok(alice.me.inv.sand === 3, 'swapped 2 sand coin back for BlockCoin', alice.me.inv.sand);
    await alice.act({ type: 'buy', res: 'coal', qty: 2 }, m => m.type === 'me');
    ok(alice.me.inv.coal === 2, 'swapped for 2 coal coin', alice.me.inv.coal);
    t = await alice.act({ type: 'buy', res: 'diamond', qty: 9999 }, m => m.type === 'toast');
    ok(t.kind === 'err', 'cannot swap more than your BlockCoin buys', t.text);
    t = await alice.act({ type: 'cashout', amount: 99999 }, m => m.type === 'toast');
    ok(t.kind === 'err', 'cannot take out more BlockCoin than you have', t.text);
    t = await alice.act({ type: 'cashout', amount: 0 }, m => m.type === 'toast');
    ok(t.kind === 'err', 'taking out zero is refused', t.text);
    const cb = alice.me.cube, bb = alice.me.balance;
    await alice.act({ type: 'cashout', amount: 'max' }, m => m.type === 'me'); await sleep(100);
    ok(alice.me.cube === 0 && Math.abs(alice.me.balance - (bb + cb * 0.98)) < 0.02, 'took out all BlockCoin as CUBES with the 2% fee', [cb, bb, alice.me.balance]);
    const cashTx = alice.me.tx.find(x => /Took out/.test(x.detail || x.memo || ''));
    ok(!!cashTx, 'taking out BlockCoin is a ledger transaction');
    const m1 = await alice.waitFor(m => m.type === 'market', 3000);
    ok(m1.market.res.sand.price > 0 && m1.market.res.iron.hist.length >= 2, 'market prices stream with history');
    const p0 = m1.market.res.gold.price; await sleep(2500); alice.mark(); const m2 = await alice.waitFor(m => m.type === 'market', 3000);
    ok(typeof m2.market.res.gold.pressure === 'number', 'market reports demand pressure');

    console.log('\n[investments]');
    const inv = w1.world.zones.find(z => z.key === 'invest');
    alice.pos(inv.x, inv.z); await sleep(80);
    const b0 = alice.me.balance;
    await alice.act({ type: 'invest', asset: 'sand', amount: 50 }, m => m.type === 'me');
    ok(alice.me.invest.length === 1 && Math.abs(alice.me.balance - (b0 - 50)) < 0.01, 'invested 50 CUBES in Sand Mining Company', alice.me.invest);
    t = await alice.act({ type: 'invest', asset: 'gold', amount: 5 }, m => m.type === 'toast');
    ok(t.kind === 'err', 'minimum investment enforced', t.text);
    const a1 = await alice.waitFor(m => m.type === 'assets', 6000);
    ok(a1.assets.assets.diamond.min === -10 && a1.assets.assets.diamond.max === 20, 'asset ranges match spec');
    await sleep(5200); // let a full round pass (ROUND_MS 4000) so the contract early-exit window is irrelevant to value check
    alice.mark(); await alice.waitFor(m => m.type === 'me', 6000);
    const pos = alice.me.invest[0];
    ok(pos.value >= 50 * 1.0, 'sand position gained value (low risk, 2% to 5% per round)', pos);
    const b1 = alice.me.balance;
    t = await alice.act({ type: 'withdraw', asset: 'sand', all: true }, m => m.type === 'toast' && /Withdrew/.test(m.text));
    await sleep(250);
    ok(alice.me.invest.length === 0 && alice.me.balance > b1, 'withdrew full position', alice.me.balance);
    await alice.act({ type: 'invest', asset: 'iron', amount: 10 }, m => m.type === 'me');
    t = await alice.act({ type: 'withdraw', asset: 'iron', all: true }, m => m.type === 'toast' && /Withdrew/.test(m.text));
    ok(/early-exit fee/.test(t.text), 'smart contract charges an early-exit fee', t.text);

    console.log('\n[p2p transfer + ledger]');
    const p2p = w1.world.zones.find(z => z.key === 'p2p');
    alice.pos(p2p.x, p2p.z); bob.pos(0, 0); await sleep(80);
    const sr = await alice.act({ type: 'search', q: 'bo' }, m => m.type === 'searchResult');
    ok(sr.results.length === 1 && sr.results[0].name === 'Bob', 'username search finds Bob', sr.results);
    const sr2 = await alice.act({ type: 'search', q: 'ali' }, m => m.type === 'searchResult');
    ok(sr2.results.length === 0, 'search excludes yourself');
    t = await alice.act({ type: 'transfer', to: 'Alice', amount: 5 }, m => m.type === 'toast');
    ok(t.kind === 'err', 'cannot send to yourself', t.text);
    t = await alice.act({ type: 'transfer', to: 'Bob', amount: 99999 }, m => m.type === 'toast');
    ok(t.kind === 'err', 'cannot overdraw', t.text);
    const bobBefore = bob.me.balance, aBefore = alice.me.balance;
    bob.mark();
    const rc = await alice.act({ type: 'transfer', to: 'Bob', amount: 25 }, m => m.type === 'receipt');
    ok(/^TX[0-9A-F]{12}$/.test(rc.tx.id), 'receipt has a unique transaction ID', rc.tx.id);
    ok(rc.tx.from === 'Alice' && rc.tx.to === 'Bob' && rc.tx.amount === 25 && rc.tx.time > 0, 'receipt has sender, receiver, amount, timestamp');
    await bob.waitFor(m => m.type === 'me', 2000);
    ok(Math.abs(bob.me.balance - (bobBefore + 25)) < 0.01, 'Bob received 25 CUBES', bob.me.balance);
    await alice.waitFor(m => m.type === 'me', 2000); await sleep(100);
    ok(Math.abs(alice.me.balance - (aBefore - 25)) < 0.01, 'Alice sent 25 CUBES');
    const pendingTx = alice.me.tx.find(x => x.id === rc.tx.id);
    ok(pendingTx && pendingTx.block === null, 'transfer starts as pending');
    const blk = await alice.waitFor(m => m.type === 'block' && m.block.txCount >= 1, 5000);
    ok(/^0{3}/.test(blk.block.hash), 'sealed block hash satisfies proof of work (000 prefix)', blk.block.hash);
    await sleep(300);
    const confirmed = alice.me.tx.find(x => x.id === rc.tx.id);
    ok(confirmed && confirmed.block > 0, 'transfer becomes confirmed in a block', confirmed);
    await alice.act({ type: 'chain' }, m => m.type === 'chain');
    const ch = alice.msgs.find(m => m.type === 'chain').blocks;
    ok(ch.length >= 1, 'public ledger lists blocks', ch.length);
    let linked = true; for (let i = 0; i < ch.length - 1; i++) if (ch[i].prev !== ch[i + 1].hash) linked = false;
    ok(linked, 'each block links to the hash of the previous block');
    const bd = await alice.act({ type: 'block', height: confirmed.block }, m => m.type === 'blockDetail');
    ok(bd.block.txs.some(x => x.id === rc.tx.id), 'block detail contains the transaction');

    console.log('\n[NFT gallery]');
    const gal = w1.world.zones.find(z => z.key === 'gallery');
    alice.pos(gal.x, gal.z); bob.pos(gal.x, gal.z); await sleep(80);
    t = await alice.act({ type: 'buyNft', item: 'diamond_hands' }, m => m.type === 'toast');
    ok(t.kind === 'err', 'cannot afford a 1000 CUBES item', t.text);
    await alice.act({ type: 'buyNft', item: 'obsidian_ledger' }, m => m.type === 'me');
    ok(alice.me.nfts.length === 1 && alice.me.nfts[0].edition === 1, 'minted Obsidian Ledger #1/25', alice.me.nfts);
    const tok = alice.me.nfts[0].token;
    await alice.act({ type: 'listNft', token: tok, price: 60 }, m => m.type === 'gallery');
    const g1 = (await alice.act({ type: 'gallery' }, m => m.type === 'gallery')).gallery;
    ok(g1.listings.length === 1 && g1.listings[0].listing === 60, 'item appears on player market');
    ok(g1.items.find(i => i.id === 'obsidian_ledger').minted === 1, 'supply counter updates');
    t = await alice.act({ type: 'buyListing', token: tok }, m => m.type === 'toast');
    ok(t.kind === 'err', 'cannot buy your own listing', t.text);
    const aBal = alice.me.balance; alice.mark();
    await bob.act({ type: 'buyListing', token: tok }, m => m.type === 'me');
    ok(bob.me.nfts.length === 1 && bob.me.nfts[0].owner === 'Bob', 'Bob now owns the NFT');
    ok(bob.me.nfts[0].history.length === 2, 'ownership history records both owners', bob.me.nfts[0].history);
    await alice.waitFor(m => m.type === 'me', 2000);
    ok(Math.abs(alice.me.balance - (aBal + 60 * 0.98)) < 0.02, 'seller is paid minus 2% marketplace fee', alice.me.balance - aBal);
    ok(alice.me.nfts.length === 0, 'Alice no longer owns it');
    bob.send({ type: 'buyNft', item: 'merkle_pickaxe' }); await sleep(300);

    console.log('\n[leaderboard, admin, persistence]');
    const lb = await alice.waitFor(m => m.type === 'lb', 4000);
    ok(lb.lb.worth.length === 2 && lb.lb.mining[0].name === 'Alice' && lb.lb.mining[0].earned === 60, 'leaderboards show both players, Alice top miner', lb.lb.mining);
    alice.mark(); alice.send({ type: 'admin', key: 'wrong', cmd: 'announce', text: 'hack' });
    t = await alice.waitFor(m => m.type === 'toast');
    ok(t.kind === 'err', 'wrong admin key is refused');
    bob.mark(); alice.send({ type: 'admin', key: 'k3y', cmd: 'announce', text: 'Welcome to the Open House!' });
    const nw = await bob.waitFor(m => m.type === 'news' && /Open House/.test(m.text), 2000);
    ok(!!nw, 'admin announcement reaches players');
    const aliceTok = alice.token, aliceBal = alice.me.balance;
    await sleep(5500); // let autosave run
    alice.ws.close(); bob.ws.close(); await sleep(300);
    await stopServer(); await startServer();
    const alice2 = new Client('Alice'); await alice2.connect();
    const w2 = await alice2.join(aliceTok);
    ok(w2.type === 'welcome' && Math.abs(w2.me.balance - aliceBal) < 0.05, 'state survives a server restart and token re-login', [w2.me && w2.me.balance, aliceBal]);
    const imp = new Client('Alice'); await imp.connect();
    ok((await imp.join('wrongtoken')).type === 'joinError', 'name cannot be hijacked with a wrong token');
    alice2.ws.close(); imp.ws.close();
    await sleep(200);

    console.log('\n[leaderboard ranking]');
    await stopServer();
    fs.rmSync(path.join(DATA_DIR, 'state.json'), { force: true });
    ENV.MARKET_TICK_MS = '600000'; ENV.ROUND_MS = '600000'; // freeze prices so expected values are exact
    await startServer();
    const lnames = ['Zed', 'Yan', 'Xia', 'Wes'];
    const lc = {};
    for (const n of lnames) { lc[n] = new Client(n); await lc[n].connect(); await lc[n].join(null); }
    const lworld = lc.Zed.world, lsand = sandBlocks(lworld);
    const plan = { Zed: 3, Yan: 6, Xia: 1, Wes: 0 };
    let bi = 0;
    for (const n of lnames) for (let k = 0; k < plan[n]; k++) await lc[n].mineBlock(lsand[bi++]);
    await sleep(300);
    const p2pz = lworld.zones.find(z => z.key === 'p2p');
    lc.Yan.pos(p2pz.x, p2pz.z); await sleep(80);
    await lc.Yan.act({ type: 'transfer', to: 'Wes', amount: 10 }, m => m.type === 'receipt');
    // Expected net worth from this test's own bookkeeping: 100 start + 5 BlockCoin per mined sand (1:1) + transfers.
    const expected = { Zed: 100 + 3 * 5, Yan: 100 + 6 * 5 - 10, Xia: 100 + 1 * 5, Wes: 100 + 10 };
    const lbm = await lc.Zed.waitFor(m => m.type === 'lb' && (m.lb.worth.find(w => w.name === 'Wes') || {}).value === expected.Wes, 5000).catch(() => null);
    ok(!!lbm, 'leaderboard refreshes after a transfer without waiting for a restart');
    if (lbm) {
      const order = lbm.lb.worth.map(w => w.name).join(',');
      ok(order === 'Yan,Zed,Wes,Xia', 'net worth ranking order is correct', order);
      ok(lbm.lb.worth.every(w => w.value === expected[w.name]), 'every net worth value matches independent bookkeeping', lbm.lb.worth);
      ok(lbm.lb.worth.every((w, i, a) => i === 0 || a[i - 1].value >= w.value), 'ranking is sorted from richest down');
      ok(lbm.lb.mining.map(m => m.name).join(',') === 'Yan,Zed,Xia' && lbm.lb.mining[0].earned === 30, 'mining ranking excludes players who never mined', lbm.lb.mining);
      ok(lbm.lb.players === 4 && lbm.lb.worth.length === 4, 'leaderboard counts all players', lbm.lb.players);
    }
    lc.Yan.mark(); lc.Wes.mark();
    await lc.Yan.act({ type: 'transfer', to: 'Wes', amount: 1 }, m => m.type === 'receipt');
    await lc.Wes.waitFor(m => m.type === 'me', 2000);
    await sleep(150);
    ok(lc.Yan.me.rank === 1 && lc.Yan.me.of === 4, 'richest player sees rank 1 of 4 in their own view', [lc.Yan.me.rank, lc.Yan.me.of]);
    ok(lc.Wes.me.rank === 3, 'third player sees rank 3', lc.Wes.me.rank);
    const tied = new Client('Tie1'); await tied.connect(); await tied.join(null);
    const tied2 = new Client('Tie2'); await tied2.connect(); await tied2.join(null);
    const tlb = await tied.waitFor(m => m.type === 'lb' && m.lb.worth.length === 6, 5000);
    const tnames = tlb.lb.worth.map(w => w.name);
    ok(tnames.indexOf('Tie1') < tnames.indexOf('Tie2'), 'tied players keep a stable order (earlier joiner first)', tnames);

    console.log('\n[tamper evidence]');
    const hk = new Client('Hacker'); await hk.connect(); await hk.join(null);
    hk.pos(0, 0); await sleep(80);
    let t2 = await hk.act({ type: 'tamper', height: 1, tx: 'x', amount: 5 }, m => m.type === 'toast');
    ok(t2.kind === 'err' && /Walk to/.test(t2.text), 'Hacker desk only works inside Zone E', t2.text);
    hk.pos(p2pz.x, p2pz.z); await sleep(80);
    let blocksNow = [];
    for (let i = 0; i < 25 && blocksNow.length < 4; i++) {
      hk.send({ type: 'transfer', to: 'Zed', amount: 1 }); await sleep(700);
      blocksNow = (await hk.act({ type: 'chain' }, m => m.type === 'chain')).blocks;
    }
    ok(blocksNow.length >= 4, 'ledger has several blocks to attack', blocksNow.length);
    const asc = blocksNow.slice().reverse();
    const target = asc[asc.length - 3];               // two blocks come after it
    const det = (await hk.act({ type: 'block', height: target.height }, m => m.type === 'blockDetail')).block;
    const sh = x => crypto.createHash('sha256').update(x).digest('hex');
    const canon = t => [t.id, t.type, t.from, t.to, t.amount, t.detail, t.time].join('|');
    const mroot = txs => { let lv = txs.map(t => sh(canon(t))); if (!lv.length) return sh(''); while (lv.length > 1) { const nx = []; for (let i = 0; i < lv.length; i += 2) nx.push(sh(lv[i] + (lv[i + 1] || lv[i]))); lv = nx; } return lv[0]; };
    ok(mroot(det.txs) === det.merkle, 'block Merkle root is computed from the full transaction contents', [mroot(det.txs), det.merkle]);
    ok(sh(det.height + det.prev + det.merkle + det.validator + det.nonce) === det.hash, 'block hash commits to height, previous hash, Merkle root, validator and nonce');
    const victim = det.txs[0];
    await sleep(300);
    t2 = await hk.act({ type: 'tamper', height: det.height, tx: victim.id, amount: victim.amount }, m => m.type === 'toast');
    ok(t2.kind === 'err', 'submitting the same amount is not a tamper', t2.text);
    await sleep(300);
    const tr = await hk.act({ type: 'tamper', height: det.height, tx: victim.id, amount: victim.amount + 1000 }, m => m.type === 'tamperResult');
    const edited = tr.rows[0], later = tr.rows.slice(1);
    ok(edited.role === 'edited' && edited.changed && edited.newMerkle !== edited.oldMerkle, 'editing one amount changes that block Merkle root and hash', edited);
    ok(later.length >= 2 && later.every(r => r.role === 'later' && r.changed), 'every later block hash changes too, so the chain breaks', later.map(r => r.changed));
    ok(tr.rows.every(r => !r.powOk), 'no tampered block still satisfies proof of work', tr.rows.map(r => r.powOk));
    ok(tr.tx.old === victim.amount && tr.tx.new === victim.amount + 1000, 'result reports the old and new amount');
    const post = (await hk.act({ type: 'chain' }, m => m.type === 'chain')).blocks.find(b => b.height === det.height);
    ok(post.hash === det.hash, 'the real ledger is untouched by the private edit', post.hash);
    await sleep(1600);
    const rm = await hk.act({ type: 'tamper', height: det.height, tx: victim.id, amount: victim.amount + 1000, remine: true }, m => m.type === 'tamperResult', 8000);
    ok(rm.remine && rm.total > 0 && rm.rows.every(r => /^0{3}/.test(r.newHash) && r.attempts > 0), 'repairing the chain means redoing proof of work on every later block', [rm.total, rm.rows.length]);
    ok(rm.laterCount >= 2 && rm.blockSecs === 1, 'repair result reports how many blocks and how fast the honest network moves', [rm.laterCount, rm.blockSecs]);
    t2 = await hk.act({ type: 'tamper', height: det.height, tx: victim.id, amount: victim.amount + 5 }, m => m.type === 'toast' || m.type === 'tamperResult');
    ok(t2.type === 'toast' && /Slow down/.test(t2.text), 'tamper requests are rate limited', t2.text);
    console.log('\n[quest stations]');
    const base = `http://localhost:${PORT}`;
    ok(hk.me.cert.spend === true && hk.me.spendVia === 'p2p' && hk.me.cert.mine === false && hk.me.cert.exchange === false && hk.me.certAt === 0, 'a P2P transfer earns the Spend station, but the quest is not complete', [hk.me.cert, hk.me.spendVia]);
    ok(Object.keys(hk.me.cert).sort().join() === 'exchange,mine,spend', 'the quest has exactly 3 stations: mining, exchange, spend', Object.keys(hk.me.cert));
    ok(Art.PARTS.length === 3, 'Art.PARTS lists 3 stations');
    const sc = hk.me.sCode;
    ok(/^[a-f0-9]{10}$/.test(sc) && hk.me.sUrl.endsWith('/s/' + sc), 'player gets an unguessable souvenir code and URL', [sc, hk.me.sUrl]);
    let j = await (await fetch(`${base}/s/${sc}.json`)).json();
    ok(j.complete === false && j.parts.mine === false && !JSON.stringify(j).includes(hk.token) && !JSON.stringify(j).includes('example.com'), 'souvenir json shows progress and never leaks the token or contact details');
    const fresh = new Client('Fresh'); await fresh.connect(); await fresh.join(null);
    const sb = sandBlocks(hk.world)[60];
    await hk.mineBlock(sb); await sleep(150);
    ok(hk.me.cert.mine === true && hk.me.cube === 5 && hk.me.certAt === 0, 'mining a block earns the Mining station and 5 BlockCoin', [hk.me.cert, hk.me.cube]);
    const ex = hk.world.zones.find(z => z.key === 'exchange');
    hk.pos(ex.x, ex.z); await sleep(100);
    await hk.act({ type: 'cashout', amount: 'max' }, m => m.type === 'me'); await sleep(150);
    ok(hk.me.cert.exchange === true && hk.me.certAt > 0 && Art.PARTS.every(x => hk.me.cert[x.id]), 'taking out BlockCoin earns the Exchange station and completes the quest (mine + exchange + spend)', hk.me.cert);
    const invZ = hk.world.zones.find(z => z.key === 'invest');
    hk.pos(invZ.x, invZ.z); await sleep(100);
    await hk.act({ type: 'invest', asset: 'sand', amount: 10 }, m => m.type === 'me'); await sleep(150);
    ok(hk.me.spendVia === 'p2p', 'the first way you spend is the one recorded', hk.me.spendVia);
    // A different player doing the NFT route only: spend station via the Mint Press, nothing else
    const nina = new Client('Nina'); await nina.connect(); await nina.join(null);
    const galN = nina.world.zones.find(z => z.key === 'gallery');
    nina.pos(galN.x, galN.z); await sleep(100);
    await nina.act({ type: 'souvenir', theme: 'blue', style: 'fintech', bg: 'neon', elems: ['ai', 'chain'], tagline: 'Hi', tag: '#NYPDBFT2027', interests: ['AI'] }, m => m.type === 'me'); await sleep(150);
    ok(nina.me.cert.spend === true && nina.me.spendVia === 'nft' && nina.me.cert.mine === false && nina.me.certAt === 0, 'the NFT keepsake alone earns the Spend station but not the whole quest', [nina.me.cert, nina.me.spendVia]);
    ok(!Object.prototype.hasOwnProperty.call(hk.world, 'consensus') && !hk.world.zones.some(z => z.key === 'consensus'), 'there is no Consensus Chamber zone any more');
    nina.ws.close();
    console.log('\n[souvenir and certificate]');
    // NFT keepsake: Zone F only, 5 CUBES once
    const goodSv0 = { theme: 'blue', style: 'fintech', bg: 'neon', elems: ['ai', 'chain'], tagline: 'Build the future', tag: '#NYPDBFT2027', interests: ['AI', 'FinTech'] };
    const galZ = hk.world.zones.find(z => z.key === 'gallery');
    let bal0 = hk.me.balance;
    let r0 = await hk.act({ type: 'souvenir', ...goodSv0 }, m => m.type === 'toast');
    ok(r0.kind === 'err' && /Walk to/.test(r0.text) && hk.me.souvenir === null && hk.me.balance === bal0, 'the keepsake designer only works at the Zone F station: nothing is charged or saved elsewhere', r0.text);
    // too poor: Fresh sends away almost everything, then cannot pay
    const p2pz2 = hk.world.zones.find(z => z.key === 'p2p');
    fresh.pos(p2pz2.x, p2pz2.z); await sleep(100);
    await fresh.act({ type: 'transfer', to: 'Hacker', amount: 98 }, m => m.type === 'me'); await sleep(100);
    fresh.pos(galZ.x, galZ.z); await sleep(100);
    const poor = await fresh.act({ type: 'souvenir', ...goodSv0 }, m => m.type === 'toast');
    ok(poor.kind === 'err' && /5 CUBES/.test(poor.text) && fresh.me.souvenir === null, 'a player with under 5 CUBES cannot generate the keepsake', [poor.text, fresh.me.balance]);
    hk.pos(galZ.x, galZ.z); await sleep(100); bal0 = hk.me.balance;
    await hk.act({ type: 'souvenir', ...goodSv0 }, m => m.type === 'me'); await sleep(150);
    ok(Math.abs(bal0 - hk.me.balance - 5) < 1e-9, 'the first keepsake costs exactly 5 CUBES', [bal0, hk.me.balance]);
    const feeTx = hk.me.tx.find(t => t.type === 'keepsake');
    ok(feeTx && feeTx.amount === 5 && feeTx.to === 'GALLERY', 'the keepsake fee is a real ledger transaction', feeTx);
    bal0 = hk.me.balance;
    await hk.act({ type: 'souvenir', ...goodSv0, theme: 'purple' }, m => m.type === 'me'); await sleep(100);
    ok(hk.me.balance === bal0 && hk.me.souvenir.theme === 'purple', 'redesigns are free', [bal0, hk.me.balance]);
    ok((await fetch(`${base}/s/${sc}/certificate.svg`)).status === 404, 'there is no certificate file any more');
    j = await (await fetch(`${base}/s/${sc}.json`)).json();
    ok(j.complete === true, 'the phone page json reports the quest as complete');
    const gen = new Client(''); gen.reg = { fullName: 'Aisha Binte Rahman', email: 'aisha@example.com', phone: '98765432' }; await gen.connect();
    const gw = await gen.join(null);
    ok(gw.type === 'welcome' && gw.me.name === 'Aisha Binte Rahman' && gw.me.fullName === 'Aisha Binte Rahman', 'no username is asked at the start: the typed name is the username (any text, up to 24)', gw.me && gw.me.name);
    ok(Art.clean({ ...Art.DEFAULT, nick: 'Sam Lee' }).nick === 'Sam Lee' && Art.clean({ ...Art.DEFAULT, nick: '<script>' }) === null && Art.clean({ ...Art.DEFAULT, nick: 'x'.repeat(17) }) === null, 'the optional token name is validated');
    const nk = Art.poster({ ...Art.DEFAULT, nick: 'Sam Lee' }, { name: 'Zed99' });
    ok(nk.includes('Sam Lee') && !nk.includes('Zed99') && !Art.poster(Art.DEFAULT, { name: 'Zed99' }).includes('Zed99'), 'the poster shows the optional token name and never the username');
    // registration database
    const noReg = new Client('NoReg'); noReg.reg = null; await noReg.connect();
    ok((await noReg.join(null)).type === 'joinError', 'joining with no registration is rejected');
    const noName = new Client('NoName'); noName.reg = { fullName: '' }; await noName.connect();
    ok((await noName.join(null)).type === 'joinError', 'joining without a full name is rejected');
    ok(hk.me.fullName === 'Test Person Hacker', 'the full name as on the certificate is stored', hk.me.fullName);
    await sleep(2000);
    const regFile = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'registrations.json'), 'utf8')), rec = regFile.hacker;
    ok(rec && !('email' in rec) && !('phone' in rec) && !JSON.stringify(regFile).includes('example.com') && !JSON.stringify(regFile).includes('91234567') && rec.complete === true && rec.parts.mine && rec.parts.exchange && rec.parts.spend && rec.spendVia === 'p2p', 'the registration database holds the full name and live quest status, and no email or phone', rec);
    ok((await fetch(`${base}/admin/registrations.csv?key=wrong`)).status === 403, 'registrations need the admin key');
    const csvTxt = await (await fetch(`${base}/admin/registrations.csv?key=${'k3y'}`)).text();
    ok(csvTxt.split(String.fromCharCode(10))[0].startsWith('username,full_name,mine,exchange,spend,spend_via,complete') && csvTxt.includes('COMPLETE'), 'admin can export the registrations as CSV');
    const goodSv = { theme: 'blue', style: 'fintech', bg: 'neon', elems: ['ai', 'chain'], tagline: 'Build the future', tag: '#NYPDBFT2027', interests: ['AI', 'FinTech'] };
    const badSvs = [{ ...goodSv, theme: '<script>' }, { ...goodSv, tagline: '<img src=x onerror=alert(1)>' }, { ...goodSv, tag: 'NO HASH' }, { ...goodSv, elems: ['ai', 'chain', 'bank', 'coins', 'global'] }, { ...goodSv, interests: ['Hacking'] }, { ...goodSv, tagline: 'x'.repeat(31) }];
    let allBad = true;
    for (const bd of badSvs) { const r = await hk.act({ type: 'souvenir', ...bd }, m => m.type === 'toast' || m.type === 'me'); if (!(r.type === 'toast' && r.kind === 'err')) allBad = false; }
    ok(allBad && hk.me.souvenir.theme === 'purple', 'invalid themes, scripts in the tagline, bad hashtags and too many elements are all rejected', hk.me.souvenir);
    await hk.act({ type: 'souvenir', ...goodSv }, m => m.type === 'me'); await sleep(100);
    ok(hk.me.souvenir && hk.me.souvenir.theme === 'blue' && hk.me.souvenir.tagline === 'Build the future' && hk.me.souvenir.elems.length === 2, 'a valid keepsake design is saved on the player', hk.me.souvenir);
    const nr = await fetch(`${base}/s/${sc}/nft.svg?dl=1`); const nsv = await nr.text();
    ok(nr.status === 200 && /attachment/.test(nr.headers.get('content-disposition') || '') && nsv.includes('<svg') && nsv.includes('#3b8bff') && nsv.includes('Build the future') && nsv.includes('DIPLOMA IN') && nsv.includes('(C35)') && nsv.includes('data:image/png;base64'), 'direct download serves the front of the coin in the chosen theme', nr.headers.get('content-disposition'));
    ok(nsv.includes('viewBox="0 0 1080 1350"') && !nsv.includes('Hacker') && nsv.includes('#NYPDBFT2027') && nsv.includes('#FinTech') && !nsv.includes('<script') && (await fetch(`${base}/s/${sc}/nft-back.svg`)).status === 404, 'the downloaded picture is a one-sided poster with hashtag and interests, no username and no back file');
    const pg = await fetch(`${base}/s/${sc}`);
    ok(pg.status === 200 && /text\/html/.test(pg.headers.get('content-type')), 'souvenir page loads for the QR code');
    const q = await fetch(`${base}/s/${sc}/qr.svg`);
    ok(q.status === 200 && (await q.text()).includes('<svg'), 'QR image for the souvenir page is generated');
    ok((await fetch(`${base}/s/zzzzzzzzzz`)).status === 404 && (await fetch(`${base}/s/${sc}x.json`)).status === 404, 'unknown or malformed souvenir codes return 404');
    fresh.ws.close();
    for (const c of [...Object.values(lc), tied, tied2, hk]) c.ws.close();
    await sleep(200);

    console.log('\n[validator reward]');
    await stopServer();
    fs.rmSync(path.join(DATA_DIR, 'state.json'), { force: true });
    ENV.VALIDATOR_REWARD = '2'; ENV.MARKET_TICK_MS = '1000'; ENV.ROUND_MS = '4000';
    await startServer();
    const carol = new Client('Carol'); await carol.connect(); await carol.join(null);
    const vt = await carol.waitFor(m => m.type === 'toast' && /validated block/.test(m.text), 4000).catch(() => null);
    ok(!!vt, 'the online player validates the block and is told about it', vt && vt.text);
    await sleep(300);
    ok(carol.me.balance === 102, 'validator earns 2 CUBES', carol.me.balance);
    await sleep(3500); // three more block intervals with no activity
    const idle = await carol.act({ type: 'chain' }, m => m.type === 'chain');
    ok(idle.blocks.length === 1, 'an idle network seals no empty blocks, so rewards cannot be farmed', idle.blocks.length);
    await sleep(100);
    ok(carol.me.balance === 102, 'an idle validator gets no extra CUBES', carol.me.balance);
    carol.ws.close();
  } catch (e) {
    failures++; console.log('  FAIL unexpected error:', e.message);
  } finally {
    try { await stopServer(); } catch (e) { /* already stopped */ }
    console.log(`\n${checks - failures}/${checks} checks passed`);
    process.exit(failures ? 1 : 0);
  }
})();
