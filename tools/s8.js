// Rainy Valley (s8): locked until Riverside Fair is done, intro explains rain, rain is frequent; finishing s7/s8 gives their achievements without errors.
const { chromium } = require('./pw.js');
const url = process.argv[2] || 'http://127.0.0.1:5397/';
(async () => {
  const b = await chromium.launch({ args: ['--mute-audio'] });
  const errs = [];
  const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await p.goto(url); await p.waitForTimeout(400);
  const card = () => p.evaluate(() => { const e = document.querySelector('.scn[data-id=s8]'); return e ? e.className + ' | ' + e.textContent.replace(/\s+/g, ' ').trim().slice(0, 120) : null; });
  const r = { lockedCard: await card() };
  await p.evaluate(() => { __pt.meta.done.s2 = true; localStorage.setItem('park-tycoon:meta', JSON.stringify(__pt.meta)); });
  await p.reload(); await p.waitForTimeout(400);
  r.openCard = await card();
  await p.click('.scn[data-id=s8]'); await p.waitForTimeout(400);
  r.intro = await p.evaluate(() => document.querySelector('#modalCard').textContent.replace(/\s+/g, ' ').slice(0, 260));
  r.rapidsUnlocked = await p.evaluate(() => __pt.park.unlocked.has('rapids'));
  r.rainShare = await p.evaluate(() => { const P = __pt.park; let w = 0, n = 0; for (let i = 0; i < 4000; i++) { __pt.step(0.5); if (P.weather.rain) w++; n++; } return +(w / n).toFixed(2); });
  // force wins for s7 and s8 (the s7 achievement used to be missing and threw)
  for (const id of ['s7', 's8']) {
    await p.evaluate((id) => { __pt.startPark(id, true); const P = __pt.park; P.completed = true; P.events.push({ k: 'win' }); }, id);
    await p.evaluate(() => document.querySelector('#modal').classList.add('hidden'));
    await p.waitForTimeout(1500);
  }
  r.ach = await p.evaluate(() => ['s7', 's8'].map(k => !!__pt.meta.ach[k]));
  r.errs = errs;
  console.log(JSON.stringify(r, null, 1));
  await b.close();
})();
