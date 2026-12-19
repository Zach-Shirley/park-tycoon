// Placement assist: 2x2 stalls tapped anywhere in the tile next to a path land with their front on the path,
// and a 3x3 ride tapped right next to the path slides back onto the grass beside it.
const { chromium } = require('./pw.js');
const url = process.argv[2] || 'http://127.0.0.1:5397/';
(async () => {
  const b = await chromium.launch({ args: ['--mute-audio'] });
  const errs = [];
  const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await p.goto(url); await p.waitForTimeout(400);
  const row = await p.evaluate(() => {
    __pt.meta.tut = true; __pt.meta.tipsOff = true; __pt.startPark('s1', true); document.querySelector('#modal').classList.add('hidden');
    const P = __pt.park; P.cash = 90000; const gx = P.gate % P.W, y = P.H - 9;
    for (let yy = P.H - 2; yy >= y; yy--) P.placePath(gx, yy);
    for (let x = 2; x < P.W - 2; x++) P.placePath(x, y);
    P.rebuildNetwork(); __pt.R.cam.z = 1.4; __pt.R.cam.x = gx; __pt.R.cam.y = y - 2; return { gx, y };
  });
  await p.waitForTimeout(300);
  const res = [];
  await p.click('#toolbar [data-tool=food]'); await p.waitForTimeout(200);
  await p.click('.card-item[data-type=burger]'); await p.waitForTimeout(200);
  // tap the tile directly above the path, at different spots inside it
  let x = 3;
  for (const [fx, fy] of [[0.1, 0.1], [0.9, 0.1], [0.1, 0.9], [0.9, 0.9], [0.5, 0.5]]) {
    const [sx, sy] = await p.evaluate(([x, y]) => __pt.R.worldToScreen(x, y), [x + fx, row.y - 1 + fy]);
    if (!(await p.evaluate(() => __pt.tool))) { await p.click('#toolbar [data-tool=food]'); await p.waitForTimeout(200); await p.click('.card-item[data-type=burger]'); await p.waitForTimeout(200); }
    await p.mouse.move(sx, sy); await p.mouse.click(sx, sy); await p.waitForTimeout(150);
    const r = await p.evaluate(([x, y]) => { const P = __pt.park; P.rebuildNetwork(); const bb = [...P.buildings.values()].filter(q => q.type === 'burger').pop(); return bb ? { x: bb.x, y: bb.y, connected: bb.connected } : null; }, [x, row.y]);
    res.push(r); x += 3;
  }
  await p.keyboard.press('Escape'); await p.click('#toolchip button').catch(() => {});
  // 3x3 tapped on the tile just above the path (centred, it would overlap the path)
  await p.click('#toolbar [data-tool=rides]'); await p.waitForTimeout(200);
  await p.click('.card-item[data-type=cups]'); await p.waitForTimeout(200);
  const cx = await p.evaluate((y) => { const P = __pt.park; for (let x = 16; x < P.W - 4; x++) if (P.canBuild('cups', x, y - 3) === 'ok') return x; return -1; }, row.y);
  const [sx, sy] = await p.evaluate(([x, y]) => __pt.R.worldToScreen(x, y), [cx + 1.5, row.y - 0.5]);
  await p.mouse.move(sx, sy); await p.mouse.click(sx, sy); await p.waitForTimeout(200);
  const cups = await p.evaluate(() => { const P = __pt.park; P.rebuildNetwork(); const bb = [...P.buildings.values()].find(q => q.type === 'cups'); return bb ? { x: bb.x, y: bb.y, connected: bb.connected } : null; });
  console.log(JSON.stringify({ pathRow: row.y, burgers: res, cups, errs }));
  await b.close();
})();
