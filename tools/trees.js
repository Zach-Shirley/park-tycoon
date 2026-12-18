// Path-space cap is explained in the Park panel; a path dragged over a tree says why there is a gap.
const { chromium } = require('./pw.js');
(async () => {
  const b = await chromium.launch({ args: ['--mute-audio'] });
  const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto((process.argv[2] || 'http://127.0.0.1:5397/')); await p.waitForTimeout(400);
  const r = await p.evaluate(() => {
    __pt.meta.tipsOff = true; __pt.startPark('s4', true); document.querySelector('#modal').classList.add('hidden');
    const P = __pt.park; P.netDirty = true; P.tick(0.05);
    return { pathTiles: P.pathTiles, target: Math.round(P.targetGuests), capped: P.pathCapped };
  });
  // force a cap: lots of value, few paths
  await p.evaluate(() => { const P = __pt.park; P.rating = 900; P.parkValue = () => 200; P.computeTarget(); document.querySelector('#toolbar [data-tool=park]').click(); });
  await p.waitForTimeout(400);
  const panel = await p.evaluate(() => (document.querySelector('#panel').textContent.match(/🛤️ The park is full[^.]*\./) || [null])[0]);
  // path dragged over a tree
  const tree = await p.evaluate(() => { const P = __pt.park; for (const b of P.buildings.values()) if (b.natural && b.type !== 'rock') { const ok = P.inB(b.x - 1, b.y) && P.owned[P.idx(b.x - 1, b.y)] && P.inB(b.x + 1, b.y) && P.owned[P.idx(b.x + 1, b.y)] && P.occ[P.idx(b.x - 1, b.y)] < 0 && P.occ[P.idx(b.x + 1, b.y)] < 0; if (ok) { __pt.R.cam.x = b.x; __pt.R.cam.y = b.y; return [b.x, b.y, b.type]; } } return null; });
  let treeToast = null;
  if (tree) {
    await p.waitForTimeout(200);
    await p.click('#toolbar [data-tool=path]');
    const a = await p.evaluate(([x, y]) => __pt.R.worldToScreen(x - 0.5, y + 0.5), tree), c = await p.evaluate(([x, y]) => __pt.R.worldToScreen(x + 1.5, y + 0.5), tree);
    await p.mouse.move(a[0], a[1]); await p.mouse.down(); for (let k = 1; k <= 10; k++) { await p.mouse.move(a[0] + (c[0] - a[0]) * k / 10, a[1]); await p.waitForTimeout(20); } await p.mouse.up();
    await p.waitForTimeout(200);
    treeToast = await p.evaluate(() => [...document.querySelectorAll('.toast')].map(t => t.textContent).find(t => t.includes('in the way')) || null);
  }
  console.log(JSON.stringify({ r, panel, tree, treeToast, errs }));
  await b.close();
})();
