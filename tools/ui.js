// UI interaction test: real taps/clicks through the drawer, path drag, panels, reload keeps save.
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
    await p.goto(url); await p.waitForTimeout(400);
    const tap = async (sel) => { if (t) await p.tap(sel); else await p.click(sel); };
    await tap('.bigplay'); await p.waitForTimeout(200); await tap('.bigplay'); await p.waitForTimeout(200);
    const coach1 = await p.textContent('#coach');
    // find a clear spot above the entrance plaza for a 3x3 ride with its bottom edge on the path row
    const spot = await p.evaluate(() => { const P = __pt.park; const y = P.H - 5; const gx = P.W >> 1;
      for (let x = gx - 2; x >= 1; x--) { if (P.footprintOk('carousel', x - 1, y - 3)) return [x, y - 3]; }
      return null; });
    await tap('#toolbar [data-tool=rides]'); await p.waitForTimeout(200);
    await tap('.card-item[data-type=carousel]'); await p.waitForTimeout(200);
    const [sx, sy] = await p.evaluate(([x, y]) => __pt.R.worldToScreen(x + 0.5, y + 1.5), spot);
    if (t) await p.touchscreen.tap(sx, sy); else await p.mouse.click(sx, sy);
    await p.waitForTimeout(300);
    const rides = await p.evaluate(() => __pt.park.rides.length);
    await p.screenshot({ path: `shots/ui-${d}-placed.png` });
    // path drag (desktop mouse) / taps (phone)
    await tap('#toolbar [data-tool=path]');
    const before = await p.evaluate(() => [...__pt.park.path].reduce((a, b) => a + b, 0));
    const pts = await p.evaluate(() => { const P = __pt.park; const gx = P.W >> 1, y = P.H - 6; return [__pt.R.worldToScreen(gx + 0.5, y + 0.5), __pt.R.worldToScreen(gx + 0.5, y - 4.5)]; });
    if (t) { for (let k = 0; k < 5; k++) await p.touchscreen.tap(pts[0][0], pts[0][1] - k * (pts[0][1] - pts[1][1]) / 5); }
    else { await p.mouse.move(pts[0][0], pts[0][1]); await p.mouse.down(); await p.mouse.move(pts[1][0], pts[1][1], { steps: 8 }); await p.mouse.up(); }
    const after = await p.evaluate(() => [...__pt.park.path].reduce((a, b) => a + b, 0));
    await tap('#toolchip button');
    // tap the ride to open its panel
    if (t) await p.touchscreen.tap(sx, sy); else await p.mouse.click(sx, sy);
    await p.waitForTimeout(300);
    const panelTitle = await p.evaluate(() => document.querySelector('#panel h3') && document.querySelector('#panel h3').textContent);
    await p.screenshot({ path: `shots/ui-${d}-panel.png` });
    await p.evaluate(() => __pt.step(20));
    // reload: save should persist
    await p.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('pagehide')); });
    const cashBefore = await p.evaluate(() => Math.round(__pt.park.cash));
    const gBefore = await p.evaluate(() => __pt.park.guests.map(g => g.name + g.shirt + Math.round(g.cash)).join(','));
    await p.reload(); await p.waitForTimeout(500);
    const reloaded = await p.evaluate(() => ({ rides: __pt.park.rides.length, cash: Math.round(__pt.park.cash), modal: !document.querySelector('#modal').classList.contains('hidden'), gs: __pt.park.guests.map(g => g.name + g.shirt + Math.round(g.cash)).join(',') }));
    reloaded.sameGuests = reloaded.gs === gBefore && gBefore.length > 0; reloaded.guests = gBefore.split(',').length; delete reloaded.gs;
    console.log(d, JSON.stringify({ coach1: coach1.slice(0, 40), rides, pathAdded: after - before, panelTitle, cashBefore, reloaded }));
    await ctx.close();
  }
  console.log('errors', errs);
  await b.close();
})();
