// Checks for the morning polish: bins snap onto a path and space out along a drag, a ride connected while paused loses
// its warning at once, the camera returns after a panel closes, per-scenario tips, a smaller phone panel.
const { chromium } = require('./pw.js');
const url = process.argv[2] || 'http://127.0.0.1:5397/';
(async () => {
  const b = await chromium.launch({ args: ['--mute-audio'] });
  const out = {};
  const errs = [];
  const watch = (p) => { p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text())); };

  // ---- desktop: bins, stale warning
  {
    const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage(); watch(p);
    await p.goto(url); await p.waitForTimeout(400);
    const row = await p.evaluate(() => {
      __pt.startPark('s1', true); document.querySelector('#modal').classList.add('hidden');
      const P = __pt.park; P.cash = 50000; __pt.meta.tut = true;
      const gx = P.gate % P.W, y = P.H - 8;
      for (let yy = P.H - 2; yy >= y; yy--) P.placePath(gx, yy);
      for (let x = gx - 12; x <= gx + 12; x++) P.placePath(x, y);
      P.rebuildNetwork(); __pt.R.cam.z = 1.2; __pt.R.cam.x = gx; __pt.R.cam.y = y; return { gx, y };
    });
    await p.waitForTimeout(300);
    const scr = (x, y) => p.evaluate(([x, y]) => __pt.R.worldToScreen(x + 0.5, y + 0.5), [x, y]);
    const items = () => p.evaluate(() => [...__pt.park.item].filter(v => v).length);
    await p.click('#toolbar [data-tool=amenities]'); await p.waitForTimeout(200);
    await p.click('.card-item[data-type=bin]'); await p.waitForTimeout(200);
    // a tap one tile above the path row (on grass) should land on the path
    const [ox, oy] = await scr(row.gx - 10, row.y - 1);
    const i0 = await items();
    await p.mouse.click(ox, oy); await p.waitForTimeout(200);
    out.snap = { placed: (await items()) - i0, onRow: await p.evaluate(([x, y]) => __pt.park.item[__pt.park.idx(x, y)] > 0, [row.gx - 10, row.y]) };
    // drag along 18 tiles of path
    const [ax, ay] = await scr(row.gx - 8, row.y), [bx2, by2] = await scr(row.gx + 9, row.y);
    const i1 = await items();
    await p.mouse.move(ax, ay); await p.mouse.down();
    for (let k = 1; k <= 20; k++) { await p.mouse.move(ax + (bx2 - ax) * k / 20, ay); await p.waitForTimeout(15); }
    await p.mouse.up(); await p.waitForTimeout(200);
    out.drag = { tiles: 18, bins: (await items()) - i1 };
    await p.keyboard.press('Escape');
    await p.click('#toolchip button').catch(() => {});
    // stale warning: pause, build a ride away from paths, then lay a path to its front while paused
    const rr = await p.evaluate(([gx, y]) => {
      const P = __pt.park;
      const x = gx + 4, top = y - 8; // 3x3 carousel, bottom edge at top+3
      const r = P.build('carousel', x, top); P.rebuildNetwork();
      const bb = [...P.buildings.values()].find(q => q.type === 'carousel' && q.x === x);
      return { r, x, top, connected: bb && bb.connected };
    }, [row.gx, row.y]);
    await p.click('#btnPause'); await p.waitForTimeout(150);
    await p.click('#toolbar [data-tool=path]'); await p.waitForTimeout(150);
    const [px0, py0] = await scr(rr.x + 1, rr.top + 3), [px1, py1] = await scr(rr.x + 1, row.y - 1);
    await p.mouse.move(px0, py0); await p.mouse.down();
    for (let k = 1; k <= 8; k++) { await p.mouse.move(px0, py0 + (py1 - py0) * k / 8); await p.waitForTimeout(20); }
    await p.mouse.up(); await p.waitForTimeout(150);
    out.warning = { built: rr.r, before: rr.connected, afterPausedDrag: await p.evaluate((x) => { const bb = [...__pt.park.buildings.values()].find(q => q.type === 'carousel' && q.x === x); return bb.connected; }, rr.x), stillPaused: await p.evaluate(() => !document.querySelector('#paused').classList.contains('hidden')) };
    await p.screenshot({ path: 'shots/polish2-desk.png' });
    await p.context().close();
  }

  // ---- phone: camera return, smaller panel, tips
  {
    const ctx = await b.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });
    const p = await ctx.newPage(); watch(p);
    await p.goto(url); await p.waitForTimeout(400);
    await p.evaluate(() => { __pt.startPark('s1', true); __pt.meta.tut = true; document.querySelector('#modal').classList.add('hidden'); __pt.step(40); });
    await p.click('#btnPause'); await p.waitForTimeout(200);
    // a guest low on the screen
    const g = await p.evaluate(() => { const R = __pt.R; const P = __pt.park; let best = null; for (const g of P.guests) { if (g.state === 'ride') continue; const [sx, sy] = R.worldToScreen(g.x, g.y - 0.25); if (sy > 450 && sy < 640 && sx > 30 && sx < 345) { best = [sx, sy]; break; } } return { best, cam: [R.cam.x, R.cam.y] }; });
    out.camera = { foundGuest: !!g.best };
    if (g.best) {
      await p.touchscreen.tap(g.best[0], g.best[1]); await p.waitForTimeout(400);
      const opened = await p.evaluate(() => ({ kind: !document.querySelector('#panel').classList.contains('hidden'), cam: [__pt.R.cam.x, __pt.R.cam.y], h: document.querySelector('#panel').getBoundingClientRect().height }));
      await p.evaluate(() => { document.querySelector('#panel [data-act=close]') ? document.querySelector('#panel [data-act=close]').click() : null; });
      await p.waitForTimeout(100);
      const closedBtn = await p.evaluate(() => document.querySelector('#panel').classList.contains('hidden'));
      if (!closedBtn) await p.evaluate(() => document.querySelector('#toolbar [data-tool=park]').click()).then(() => p.evaluate(() => document.querySelector('#toolbar [data-tool=park]').click()));
      await p.waitForTimeout(900);
      const back = await p.evaluate(() => [__pt.R.cam.x, __pt.R.cam.y]);
      out.camera = { start: g.cam.map(v => +v.toFixed(2)), whileOpen: opened.cam.map(v => +v.toFixed(2)), afterClose: back.map(v => +v.toFixed(2)), panelH: Math.round(opened.h), vh: 812 };
    }
    // tips in Rainy Valley
    await p.evaluate(() => { __pt.startPark('s8', true); document.querySelector('#modal').classList.add('hidden'); });
    await p.waitForTimeout(600);
    const tip = () => p.evaluate(() => { const c = document.querySelector('#coach'); return c.classList.contains('hidden') ? null : c.textContent.slice(0, 70); });
    const t1 = await tip();
    await p.screenshot({ path: 'shots/polish2-tip.png' });
    await p.tap('#coach [data-act=tipnext]'); await p.waitForTimeout(400);
    const t2 = await tip();
    await p.tap('#coach [data-act=tipnext]'); await p.waitForTimeout(400);
    const t3 = await tip();
    out.tips = { t1, t2, t3, saved: await p.evaluate(() => JSON.parse(localStorage.getItem('park-tycoon:meta')).tips) };
    await ctx.close();
  }
  out.errs = errs;
  console.log(JSON.stringify(out, null, 1));
  await b.close();
})();
