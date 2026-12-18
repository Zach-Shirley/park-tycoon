// Park overview chart: a placeholder before the first month, then guest and rating lines with goal lines.
const { chromium } = require('./pw.js');
const url = process.argv[2] || 'http://127.0.0.1:5397/';
(async () => {
  const b = await chromium.launch({ args: ['--mute-audio'] });
  const errs = [];
  const p = await (await b.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true })).newPage();
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await p.goto(url); await p.waitForTimeout(400);
  await p.evaluate(() => { __pt.meta.tut = true; __pt.startPark('s1', true); document.querySelector('#modal').classList.add('hidden'); });
  await p.tap('#toolbar [data-tool=park]'); await p.waitForTimeout(400);
  const before = await p.evaluate(() => (document.querySelector('#panel').textContent.match(/📈[^.]*\./) || [null])[0]);
  await p.tap('#toolbar [data-tool=park]'); await p.waitForTimeout(200);
  // play five months through the sim
  await p.evaluate(() => { const P = __pt.park; for (let k = 0; k < 600 * 20; k++) P.tick(0.05); P.events.length = 0; });
  await p.tap('#toolbar [data-tool=park]'); await p.waitForTimeout(600);
  const after = await p.evaluate(() => { const s = document.querySelector('#panel .trend svg'); return s ? { lines: s.querySelectorAll('polyline').length, goals: s.querySelectorAll('line').length, points: s.querySelector('polyline').getAttribute('points').split(' ').length, label: document.querySelector('#panel .trend .muted').textContent } : null; });
  await p.screenshot({ path: 'shots/trend.png' });
  console.log(JSON.stringify({ before, after, errs }));
  await b.close();
})();
