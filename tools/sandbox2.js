// Second sandbox: title lists it unlocked, one tap starts it, map renders; phone + desktop.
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
    const sel = '.scn[data-id=sandbox2]';
    const listed = await p.evaluate((s) => { const e = document.querySelector(s); return e && e.dataset.act; }, sel);
    await p.locator(sel).scrollIntoViewIfNeeded();
    if (t) await p.tap(sel); else await p.click(sel);
    await p.waitForTimeout(300);
    if (t) await p.tap('.bigplay'); else await p.click('.bigplay');
    await p.evaluate(() => { __pt.R.cam.z = 0.45; __pt.R.cam.y = __pt.park.H * 0.55; });
    await p.evaluate(() => __pt.step(30)); await p.waitForTimeout(500);
    await p.screenshot({ path: `shots/sandbox2-${d}.png` });
    console.log(d, JSON.stringify({ listed, scn: await p.evaluate(() => __pt.park.scn.id), cash: await p.evaluate(() => __pt.park.cash) }));
    await ctx.close();
  }
  console.log('errors', errs);
  await b.close();
})();
