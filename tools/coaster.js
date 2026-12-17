// Custom coaster: place the station from the drawer, lay track with the panel buttons, finish the loop,
// check guests ride it and that it survives a reload. Phone + desktop, muted.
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
    await p.locator('.scn[data-id=sandbox]').scrollIntoViewIfNeeded();
    await tap('.scn[data-id=sandbox]'); await p.waitForTimeout(250); await tap('.bigplay'); await p.waitForTimeout(300);
    // clear ground beside the entrance and lay a path to the station's front
    const st = await p.evaluate(() => {
      const P = __pt.park; P.buyResearch("custom"); const gx = P.gate % P.W; const sy = P.H - 9, sx = gx + 3;
      for (let y = sy - 9; y < sy + 3; y++) for (let x = sx - 3; x < sx + 14; x++) for (let k = 0; k < 3; k++) P.bulldoze(x, y);
      for (let x = gx; x < sx + 17; x++) P.placePath(x, sy + 2);
      for (let y = sy - 2; y <= sy + 1; y++) { P.placePath(sx + 9, y); P.placePath(sx + 15, y); } // paths the track must cross
      for (let y = sy + 2; y < P.H - 1; y++) P.placePath(gx, y);
      __pt.R.cam.x = sx + 4; __pt.R.cam.y = sy - 2; __pt.R.cam.z = 1;
      return [sx, sy];
    });
    await tap('#toolbar [data-tool=rides]'); await p.waitForTimeout(200);
    await p.locator('.card-item[data-type=custom]').scrollIntoViewIfNeeded();
    await tap('.card-item[data-type=custom]'); await p.waitForTimeout(200);
    // find which tap puts the station at the spot (ghost is centred on the finger)
    const [sx, sy] = await p.evaluate(([x, y]) => __pt.R.worldToScreen(x + 2, y + 1), st);
    if (t) await p.touchscreen.tap(sx, sy); else await p.mouse.click(sx, sy);
    await p.waitForTimeout(300);
    const placed = await p.evaluate(() => { const c = [...__pt.park.buildings.values()].find(b => b.type === 'custom'); return c ? [c.x, c.y, c.done, document.querySelector('#panel h3').textContent] : null; });
    await p.waitForTimeout(300);
    // lift hill, turn, drop, a camel hill, then auto-finish
    // climb, cross a path high up, drop, loop, tunnel under a second path
    const seq = ['0,1', '0,1', '0,1', '0,1', '0,0', '0,0', '0,-1', '0,-1', '0,-1', '0,-1', '3,0', '4,0', '0,0', '1,1', '2,-1'];
    for (const s of seq) {
      const [tt, dh] = s.split(',');
      const sel = `#panel [data-act=trk][data-t="${tt}"][data-dh="${dh}"]`;
      if (!(await p.locator(sel).isVisible())) { await tap(`#panel [data-act=trkTab][data-k="${+tt >= 3 || (+tt && +dh) ? 2 : 1}"]`); await p.waitForTimeout(60); }
      await tap(sel); await p.waitForTimeout(60);
    }
    await p.screenshot({ path: `shots/coaster-${d}-building.png` });
    await tap('#panel [data-act=trkTab][data-k="1"]').catch(() => {});
    const mid = await p.evaluate(() => { const c = [...__pt.park.buildings.values()].find(b => b.type === 'custom'); return [c.track.length, c.cdef.exc, c.cdef.int, c.track.map(x => x.t + ':' + x.dh).join(' '), __pt.park.over[__pt.park.idx(c.x + 9, c.y)] === c.id, __pt.park.over[__pt.park.idx(c.x + 15, c.y)] === c.id, !!__pt.park.path[__pt.park.idx(c.x + 15, c.y)]]; });
    await tap('#panel [data-act=trkAuto]'); await p.waitForTimeout(300);
    const done = await p.evaluate(() => { const c = [...__pt.park.buildings.values()].find(b => b.type === 'custom'); return { loops: c.cdef.loops, tunnels: c.cdef.tunnels, pieces: c.track.length, done: c.done, open: c.open, connected: c.connected, exc: c.cdef.exc, int: c.cdef.int, cyc: c.cdef.cyc }; });
    await p.evaluate(() => __pt.step(90)); await p.waitForTimeout(200);
    if (!t) await p.mouse.move(5, 400); // the panel holds still while hovered
    await p.evaluate(() => __pt.step(0.05)); await p.waitForTimeout(1200);
    const feedback = await p.evaluate(() => { const c = [...__pt.park.buildings.values()].find(b => b.type === 'custom'); return [...document.querySelectorAll('#panel .muted')].map(e => e.textContent).filter(t => /Riders said|Too intense/.test(t)).concat([JSON.stringify({ g: __pt.park.guests.length, mr: c.mr, lmr: c.lmr, t: Math.round(__pt.park.t), ref: document.querySelector('#panel h3') && document.querySelector('#panel h3').textContent })]); });
    await p.screenshot({ path: `shots/coaster-${d}-panel.png` });
    // catch a train mid-run for the screenshot
    await p.evaluate(() => { const c = [...__pt.park.buildings.values()].find(b => b.type === 'custom'); for (let k = 0; k < 400 && !(c.phase === 'run' && c.runT > c.cdef.cyc * 0.3); k++) __pt.step(0.1); __pt.paused = true; });
    await tap('#panel [data-act=close]').catch(() => {});
    await p.waitForTimeout(250);
    await p.screenshot({ path: `shots/coaster-${d}-running.png` });
    await p.evaluate(() => { const c = [...__pt.park.buildings.values()].find(b => b.type === 'custom'); __pt.R.cam.x = c.x + 11; __pt.R.cam.y = c.y; __pt.R.cam.z = 1.7; document.querySelectorAll('.toast').forEach(t => t.remove()); });
    await p.waitForTimeout(250);
    await p.screenshot({ path: `shots/coaster-${d}-close.png` });
    const riders = await p.evaluate(() => [...__pt.park.buildings.values()].find(b => b.type === 'custom').riders_total);
    await p.evaluate(() => __pt.savePark ? __pt.savePark() : null);
    const reactBefore = await p.evaluate(() => { const c = [...__pt.park.buildings.values()].find(b => b.type === 'custom'); return JSON.stringify(c.mr) + JSON.stringify(c.lmr) + c.mScared; });
    await p.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await p.reload(); await p.waitForTimeout(600);
    const after = await p.evaluate(() => { const c = [...__pt.park.buildings.values()].find(b => b.type === 'custom'); return c ? [c.track.length, c.done, c.open, c.cdef.exc, JSON.stringify(c.mr) + JSON.stringify(c.lmr) + c.mScared] : null; });
    console.log(d, JSON.stringify({ placed, mid, done, riders, after, reactBefore, feedback: feedback.slice(0, 2) }));
    await ctx.close();
  }
  console.log('errors', errs);
  await b.close();
})();
