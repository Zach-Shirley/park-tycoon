// Phone build drawer: after opening Rides/Food on a fresh park, some path must be visible above the drawer.
// Also checks a park whose paths are all near the bottom and a desktop-size window.
const { chromium } = require('./pw.js');
const url = process.argv[2] || 'http://127.0.0.1:5397/';
(async () => {
  const b = await chromium.launch({ args: ['--mute-audio'] });
  const errs = [], out = {};
  for (const [name, vp, touch] of [['phone', { width: 375, height: 812 }, true], ['desktop', { width: 1280, height: 800 }, false]]) {
    const p = await (await b.newContext({ viewport: vp, hasTouch: touch, isMobile: touch })).newPage();
    p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
    await p.goto(url); await p.waitForTimeout(400);
    await p.evaluate(() => { __pt.meta.tut = true; __pt.meta.tipsOff = true; __pt.startPark('s1', true); document.querySelector('#modal').classList.add('hidden'); });
    await p.waitForTimeout(300);
    const pathInView = () => p.evaluate(() => {
      const P = __pt.park, R = __pt.R, d = document.querySelector('#drawer').getBoundingClientRect(), top = document.querySelector('#subhud').getBoundingClientRect().bottom;
      let n = 0; for (let i = 0; i < P.path.length; i++) if (P.path[i]) { const [sx, sy] = R.worldToScreen((i % P.W) + 0.5, ((i / P.W) | 0) + 0.5); if (sx > 0 && sx < innerWidth && sy > top && sy < d.top - 8) n++; }
      return n; });
    for (const cat of ['rides', 'food']) {
      const tap = s => touch ? p.tap(s) : p.click(s);
      await tap(`#toolbar [data-tool=${cat}]`); await p.waitForTimeout(900);
      out[`${name}-${cat}`] = await pathInView();
      await p.screenshot({ path: `shots/drawer-${name}-${cat}.png` });
      await tap(`#toolbar [data-tool=${cat}]`); await p.waitForTimeout(200);
    }
    // pan the view to the top of the map, then open the drawer: it should bring the path back
    await p.evaluate(() => { __pt.R.cam.y = 0; });
    await (touch ? p.tap('#toolbar [data-tool=rides]') : p.click('#toolbar [data-tool=rides]')); await p.waitForTimeout(1200);
    out[`${name}-panned`] = await pathInView();
    await p.close();
  }
  out.errs = errs;
  console.log(JSON.stringify(out));
  await b.close();
})();
