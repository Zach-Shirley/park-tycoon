// Phone checks from the tester pass: a blocked placement shows its footprint and a clear reason; path items say they go on a path.
const { chromium } = require('./pw.js');
const url = process.argv[2] || 'http://127.0.0.1:5397/';
(async () => {
  const b = await chromium.launch({ args: ['--mute-audio'] });
  const errs = [];
  const ctx = await b.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });
  const p = await ctx.newPage();
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await p.goto(url); await p.waitForTimeout(400);
  await p.evaluate(() => { __pt.startPark('s1', true); document.querySelector('#modal').classList.add('hidden'); });
  await p.waitForTimeout(300);
  const toastText = async () => p.evaluate(() => [...document.querySelectorAll('.toast')].map(t => t.textContent).pop() || '');
  // carousel dropped onto the entrance path
  await p.tap('#toolbar [data-tool=rides]'); await p.waitForTimeout(200);
  await p.tap('.card-item[data-type=carousel]'); await p.waitForTimeout(200);
  const [gx, gy] = await p.evaluate(() => { const P = __pt.park; return __pt.R.worldToScreen((P.gate % P.W) + 0.5, P.H - 3.5); });
  await p.touchscreen.tap(gx, gy); await p.waitForTimeout(250);
  const blocked = await toastText();
  const ghost = await p.evaluate(() => document.querySelector('canvas') && true);
  await p.screenshot({ path: 'shots/feedback-blocked.png' });
  // litter bin tapped on grass
  await p.tap('#toolchip button', { timeout: 800 }).catch(() => {}); // placing a ride already ends the tool
  await p.waitForTimeout(100);
  await p.tap('#toolbar [data-tool=amenities]').catch(() => p.tap('#toolbar [data-tool=facilities]')); await p.waitForTimeout(200);
  await p.locator('.card-item[data-type=bin]').scrollIntoViewIfNeeded();
  await p.tap('.card-item[data-type=bin]'); await p.waitForTimeout(200);
  const [bx, by] = await p.evaluate(() => { const P = __pt.park; return __pt.R.worldToScreen((P.gate % P.W) + 3.5, P.H - 3.5); });
  await p.touchscreen.tap(bx, by); await p.waitForTimeout(250);
  const bin = (await toastText()) || ('snapped: ' + await p.evaluate(() => [...__pt.park.item].filter(v => v).length) + ' item(s) placed');
  console.log(JSON.stringify({ blocked, bin, errs }));
  await b.close();
})();
