// Litter warning toast appears once litter piles up; research list marks rain-proof rides.
const { chromium } = require('./pw.js');
const url = process.argv[2] || 'http://127.0.0.1:5397/';
(async () => {
  const b = await chromium.launch({ args: ['--mute-audio'] });
  const errs = [];
  const p = await (await b.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true })).newPage();
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await p.goto(url); await p.waitForTimeout(400);
  await p.evaluate(() => { __pt.startPark('s1', true); document.querySelector('#modal').classList.add('hidden'); const P = __pt.park; let n = 0; for (let i = 0; i < P.path.length && n < 12; i++) if (P.path[i]) { P.litter[i] = 5; n++; } P.rebuildLitterField(); });
  await p.waitForTimeout(4500);
  const toast = await p.evaluate(() => [...document.querySelectorAll('.toast')].map(t => t.textContent).find(t => t.includes('Litter')) || null);
  await p.evaluate(() => document.querySelector('#toolbar [data-tool=research]').click()); await p.waitForTimeout(400);
  const research = await p.evaluate(() => document.querySelector('#panel').textContent.match(/(💦|☂️)[^.]*\./g));
  console.log(JSON.stringify({ toast, research, errs }));
  await b.close();
})();
