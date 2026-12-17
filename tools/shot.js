// Smoke test: phone + desktop, fresh save, build a starter park, screenshots, console errors.
// node tools/shot.js [url] [tag]   (browser launched with --mute-audio)
const { chromium } = require('./pw.js');
const url = process.argv[2] || 'http://127.0.0.1:5397/';
const tag = process.argv[3] || 'a';
(async () => {
  const b = await chromium.launch({ args: ['--mute-audio'] });
  const errs = [];
  for (const d of ['desk', 'phone']) {
    const t = d === 'phone';
    const ctx = await b.newContext({ viewport: t ? { width: 375, height: 812 } : { width: 1280, height: 800 }, hasTouch: t, isMobile: t, deviceScaleFactor: t ? 2 : 1 });
    const p = await ctx.newPage();
    p.on('pageerror', e => errs.push(d + ' ' + e.message)); p.on('console', m => m.type() === 'error' && errs.push(d + ' ' + m.text()));
    await p.goto(url); await p.waitForTimeout(600);
    await p.screenshot({ path: `shots/${tag}-${d}-title.png` });
    await p.click('.bigplay'); await p.waitForTimeout(300);
    await p.screenshot({ path: `shots/${tag}-${d}-intro.png` });
    await p.click('.bigplay'); await p.waitForTimeout(300);
    // build via sim API to get a populated park quickly
    await p.evaluate(() => {
      const P = __pt.park, W = P.W, H = P.H, gx = W >> 1, y = H - 5;
      for (let x = 3; x < W - 3; x++) P.placePath(x, y);
      for (let yy = y - 6; yy < y; yy++) P.placePath(gx, yy);
      for (let x = 6; x < W - 6; x++) P.placePath(x, y - 6);
      const clear = (x0, y0, w, h) => { for (let yy = y0; yy < y0 + h; yy++) for (let xx = x0; xx < x0 + w; xx++) if (P.occ[P.idx(xx, yy)] >= 0) P.bulldoze(xx, yy); };
      const put = (t, x, yy) => { const D = PT_DATA.DEFS[t]; clear(x, yy, D.w, D.h); return P.build(t, x, yy); };
      put('carousel', gx - 5, y - 3); put('cups', gx + 2, y - 3); put('burger', gx - 8, y - 2); put('drinks', gx + 6, y - 2); put('toilets', gx + 9, y - 2);
      P.cash += 20000; P.unlocked.add('wheel'); P.unlocked.add('swings');
      put('wheel', gx - 5, y + 1); put('swings', gx + 2, y + 1); put('tree', gx - 1, y - 2); put('flowers', gx + 1, y - 2);
      put('bench', gx - 2, y); put('bin', gx + 3, y); put('lamp', gx - 4, y);
      P.hire('cleaner'); P.hire('mechanic');
    });
    await p.evaluate(() => __pt.step(90));
    await p.waitForTimeout(1500);
    await p.screenshot({ path: `shots/${tag}-${d}-park.png` });
    await p.evaluate(() => { const P = __pt.park; P.t += ((76.5 - P.t % 90) + 90) % 90; __pt.R.cam.z = 1.2; });
    await p.click('#btnPause'); await p.waitForTimeout(400);
    await p.screenshot({ path: `shots/${tag}-${d}-night.png` });
    await p.evaluate(() => { const P = __pt.park; P.t += 45; P.weather = { rain: true, until: P.t + 999 }; for (const g of P.guests) if (Math.random() < 0.5) g.umbrella = true; });
    await p.waitForTimeout(300);
    await p.screenshot({ path: `shots/${tag}-${d}-rain.png` });
    await p.click('#btnPause');
    // open drawer + panel
    await p.click('#toolbar [data-tool=rides]'); await p.waitForTimeout(300);
    await p.screenshot({ path: `shots/${tag}-${d}-drawer.png` });
    await p.click('#toolbar [data-tool=park]'); await p.waitForTimeout(300);
    await p.screenshot({ path: `shots/${tag}-${d}-parkpanel.png` });
    const info = await p.evaluate(() => { const P = __pt.park; return { guests: P.guests.length, rating: Math.round(P.rating), cash: Math.round(P.cash), fps: Math.round(__pt.fps), sw: document.documentElement.scrollWidth }; });
    console.log(d, JSON.stringify(info));
    await ctx.close();
  }
  console.log('errors', errs);
  await b.close();
})();
