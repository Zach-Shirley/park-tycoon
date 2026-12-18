// River Rapids: places, runs, takes riders, and keeps its queue when it rains (rain-proof water ride) while an open-air ride empties.
const { chromium } = require('./pw.js');
const url = process.argv[2] || 'http://127.0.0.1:5397/';
(async () => {
  const b = await chromium.launch({ args: ['--mute-audio'] });
  const errs = [];
  const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await p.goto(url); await p.waitForTimeout(400);
  const placed = await p.evaluate(() => {
    __pt.startPark('s1', true); document.querySelector('#modal').classList.add('hidden');
    const P = __pt.park; P.cash = 200000;
    P.unlocked.add('rapids'); P.unlocked.add('swings'); P.unlocked.add('splash'); P.unlocked.add('slides'); P.unlocked.add('pendulum');
    const gx = P.gate % P.W, row = P.H - 9;
    for (let y = P.H - 2; y >= row; y--) P.placePath(gx, y);
    for (let x = 2; x < P.W - 2; x++) P.placePath(x, row);
    P.rebuildNetwork();
    const DEFS0 = (t) => PT_DATA.DEFS[t].h - 1;
    const put = (type) => {
      for (let y = P.H - 10 - DEFS0(type); y > 2; y--) for (let x = 2; x < P.W - 6; x++) {
        if (P.canBuild(type, x, y) !== 'ok') continue;
        P.build(type, x, y); P.tick(0.05);
        const bb = [...P.buildings.values()].find(q => q.type === type && q.x === x && q.y === y);
        if (bb && bb.connected) return [x, y, bb.id];
        if (bb) P.removeBuilding(bb);
      }
      return null;
    };
    return { rapids: put('rapids'), swings: put('swings'), cups: put('cups'), splash: put('splash'), slides: put('slides'), pendulum: put('pendulum') };
  });
  // run with a crowd
  await p.evaluate(() => { const P = __pt.park; P.weather.until = P.t + 9999; for (let i = 0; i < 120; i++) P.spawnGuest(true); __pt.step(60); });
  const before = await p.evaluate(() => { const P = __pt.park; const o = {}; for (const q of P.rides) o[q.type] = { q: q.queue.length, riders: q.monthRiders }; return o; });
  await p.evaluate(() => { const P = __pt.park; P.weather.until = P.t; __pt.step(1); });
  const after = await p.evaluate(() => { const P = __pt.park; const o = { rain: P.weather.rain }; for (const q of P.rides) o[q.type] = { q: q.queue.length }; return o; });
  await p.evaluate(() => { __pt.step(15); });
  const during = await p.evaluate(() => { const P = __pt.park; const o = {}; for (const q of P.rides) o[q.type] = { q: q.queue.length, riders: q.monthRiders }; return o; });
  await p.evaluate((pl) => { const R = __pt.R; R.cam.z = 2; R.cam.x = pl.rapids[0] + 2.5; R.cam.y = pl.rapids[1] + 2; }, placed);
  await p.waitForTimeout(500);
  await p.evaluate(() => { document.querySelectorAll('.toast').forEach(t => t.remove()); document.querySelector('#coach').style.display = 'none'; });
  await p.screenshot({ path: 'shots/rapids.png', clip: { x: 340, y: 180, width: 600, height: 420 } });
  await p.evaluate((pl) => { const R = __pt.R; R.cam.z = 1.6; R.cam.x = pl.splash ? pl.splash[0] + 4 : R.cam.x; R.cam.y = pl.splash ? pl.splash[1] + 2 : R.cam.y; __pt.park.weather.hot = true; }, placed);
  await p.waitForTimeout(600);
  await p.screenshot({ path: 'shots/water.png' });
  await p.evaluate((pl) => { const R = __pt.R; if (pl.pendulum) { R.cam.z = 2; R.cam.x = pl.pendulum[0] + 1.5; R.cam.y = pl.pendulum[1] + 0.5; } }, placed);
  await p.waitForTimeout(700);
  await p.screenshot({ path: 'shots/pendulum.png', clip: { x: 440, y: 200, width: 400, height: 380 } });
  await p.click('#toolbar [data-tool=rides]'); await p.waitForTimeout(300);
  const card = await p.evaluate(() => { const e = document.querySelector('.card-item[data-type=rapids]'); return e ? e.textContent : null; });
  await p.locator('.card-item[data-type=rapids]').scrollIntoViewIfNeeded();
  await p.screenshot({ path: 'shots/rapids-drawer.png' });
  console.log(JSON.stringify({ placed, before, after, during, card, errs }));
  await b.close();
})();
