// Land test on Forest Clearing: tap Buy land in the Park panel, tap an unowned plot, check ownership + screenshot.
const { chromium } = require('./pw.js');
const url = process.argv[2] || 'http://127.0.0.1:5397/';
(async () => {
  const b = await chromium.launch({ args: ['--mute-audio'] });
  const errs = [];
  for (const d of ['phone', 'desk']) {
    const t = d === 'phone';
    const ctx = await b.newContext({ viewport: t ? { width: 375, height: 812 } : { width: 1280, height: 800 }, hasTouch: t, isMobile: t });
    const p = await ctx.newPage();
    p.on('pageerror', e => errs.push(d + ' ' + e.message)); p.on('console', m => m.type() === 'error' && errs.push(d + ' ' + m.text()));
    await p.goto(url); await p.waitForTimeout(300);
    await p.evaluate(() => { __pt.startPark('s4', true); document.querySelector('#modal').classList.add('hidden'); __pt.park.cash = 50000; __pt.R.cam.z = 0.6; });
    await p.waitForTimeout(300);
    await p.screenshot({ path: `shots/land-${d}-before.png` });
    const tap = async (sel) => { if (t) await p.tap(sel); else await p.click(sel); };
    await tap('#toolbar [data-tool=park]'); await p.waitForTimeout(200);
    await tap('#panel [data-act=land]'); await p.waitForTimeout(200);
    const target = await p.evaluate(() => { const P = __pt.park; for (let y = P.H - 4; y >= 0; y -= 4) for (let x = 0; x < P.W; x += 4) if (!P.plotOwned(x, y)) { const [sx, sy] = __pt.R.worldToScreen(x + 2, y + 2); if (sx > 20 && sy > 120 && sx < innerWidth - 20 && sy < innerHeight - 100) return { x, y, sx, sy }; } return null; });
    const before = await p.evaluate(() => __pt.park.owned.reduce((a, v) => a + v, 0));
    if (t) await p.touchscreen.tap(target.sx, target.sy); else await p.mouse.click(target.sx, target.sy);
    await p.waitForTimeout(300);
    const after = await p.evaluate(() => ({ owned: __pt.park.owned.reduce((a, v) => a + v, 0), cash: __pt.park.cash, next: __pt.park.landPrice() }));
    await p.screenshot({ path: `shots/land-${d}-after.png` });
    console.log(d, JSON.stringify({ target, before, after }));
    await ctx.close();
  }
  console.log('errors', errs);
  await b.close();
})();
