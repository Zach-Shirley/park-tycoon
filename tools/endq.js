// Phone checks: deadline modal with retry, win modal retry button, long-queue hint names a ride and a fix,
// placement messages replace each other instead of piling up, and a tap just above the tool banner still places.
const { chromium } = require('./pw.js');
const url = process.argv[2] || 'http://127.0.0.1:5397/';
(async () => {
  const b = await chromium.launch({ args: ['--mute-audio'] });
  const errs = [];
  const p = await (await b.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true })).newPage();
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await p.goto(url); await p.waitForTimeout(400);
  const out = {};
  const modal = () => p.evaluate(() => { const m = document.querySelector('#modal'); return m.classList.contains('hidden') ? null : m.textContent.replace(/\s+/g, ' ').trim().slice(0, 220); });
  const toasts = () => p.evaluate(() => [...document.querySelectorAll('.toast')].map(t => t.textContent));
  await p.evaluate(() => { window.__toastLog = []; new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) window.__toastLog.push(n.textContent); }).observe(document.querySelector('#toasts'), { childList: true }); });

  // ---- banner edge + placement toasts
  await p.evaluate(() => { __pt.meta.tut = true; __pt.meta.tipsOff = true; __pt.startPark('s1', true); document.querySelector('#modal').classList.add('hidden'); __pt.park.cash = 50000; });
  await p.waitForTimeout(300);
  await p.tap('#toolbar [data-tool=rides]'); await p.waitForTimeout(200);
  await p.tap('.card-item[data-type=carousel]'); await p.waitForTimeout(300);
  const chipTop = await p.evaluate(() => document.querySelector('#toolchip').getBoundingClientRect().top);
  // blocked twice (on the entrance path), expect a single "Doesn't fit" toast
  const [gx, gy] = await p.evaluate(() => { const P = __pt.park; return __pt.R.worldToScreen((P.gate % P.W) + 0.5, P.H - 3.5); });
  await p.touchscreen.tap(gx, gy); await p.waitForTimeout(250);
  await p.touchscreen.tap(gx, gy); await p.waitForTimeout(250);
  out.blockedToasts = (await toasts()).filter(t => t.includes("Doesn't fit")).length;
  // tap just above the banner: find what's under that point and whether it builds
  const y = Math.round(chipTop - 8);
  const under = await p.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e ? (e.id || e.className || e.tagName) : null; }, [60, y]);
  const n0 = await p.evaluate(() => __pt.park.rides.length);
  const tile = await p.evaluate(([x, y]) => { const [wx, wy] = __pt.R.screenToWorld(x, y); return [Math.floor(wx), Math.floor(wy), __pt.park.W, __pt.park.H]; }, [60, y]);
  await p.touchscreen.tap(60, y); await p.waitForTimeout(300);
  out.bannerEdge = { chipTop: Math.round(chipTop), tapY: y, under, tile, built: (await p.evaluate(() => __pt.park.rides.length)) - n0, toasts: (await toasts()).slice(-2) };
  out.afterBuildPlaceToasts = (await toasts()).filter(t => t.includes("Doesn't fit")).length;
  await p.screenshot({ path: 'shots/endq-edge.png' });
  await p.tap('#toolchip button').catch(() => {});

  // ---- long-queue hint
  await p.evaluate(() => {
    const P = __pt.park; const gx = P.gate % P.W, row = P.H - 9;
    for (let y = P.H - 2; y >= row; y--) P.placePath(gx, y);
    for (let x = 2; x < P.W - 2; x++) P.placePath(x, row);
    P.build('carousel', gx + 2, row - 3); P.tick(0.05);
    for (let i = 0; i < 150; i++) P.spawnGuest(true);
    __pt.step(40);
    P.thoughts.queue = 200;
  });
  await p.waitForTimeout(1200);
  out.queueHint = await p.evaluate(() => window.__toastLog.find(t => t.includes('Long queues')) || null);
  out.queueLens = await p.evaluate(() => __pt.park.rides.map(r => r.type + ':' + r.queue.length));

  // ---- deadline modal + retry
  await p.evaluate(() => { __pt.startPark('s9', true); document.querySelector('#modal').classList.add('hidden'); const P = __pt.park; P.t = P.scn.years * 8 * 120 - 0.5; });
  await p.waitForTimeout(1500);
  out.failModal = await modal();
  out.failState = await p.evaluate(() => ({ t: __pt.park.t, failed: __pt.park.failed, completed: __pt.park.completed }));
  await p.tap('#modal [data-act=retry]'); await p.waitForTimeout(500);
  out.afterRetry = await p.evaluate(() => ({ t: Math.round(__pt.park.t), rides: __pt.park.rides.length, failed: !!__pt.park.failed }));
  // ---- win modal has a retry button
  await p.evaluate(() => { document.querySelector('#modal').classList.add('hidden'); const P = __pt.park; P.completed = true; P.events.push({ k: 'win' }); });
  await p.waitForTimeout(800);
  out.winRetry = await p.evaluate(() => !!document.querySelector('#modal [data-act=retry]'));
  out.errs = errs;
  console.log(JSON.stringify(out, null, 1));
  await b.close();
})();
