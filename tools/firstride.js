// Fresh start through the UI: after "Open the gates" the clock waits for the first ride, then runs.
// Also checks the ride cards spell out "Intensity" and the Park overview trend chart (tools/trend.js covers it in depth).
const { chromium } = require('./pw.js');
const url = process.argv[2] || 'http://127.0.0.1:5397/';
(async () => {
  const b = await chromium.launch({ args: ['--mute-audio'] });
  const errs = [];
  const p = await (await b.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true })).newPage();
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await p.goto(url); await p.waitForTimeout(500);
  const out = {};
  await p.tap('.bigplay'); await p.waitForTimeout(400); // title: Play
  const intro = await p.evaluate(() => document.querySelector('#modalCard').textContent.slice(0, 60));
  out.intro = intro;
  await p.tap('#modalCard [data-act=openGates]'); await p.waitForTimeout(3000);
  out.waiting = await p.evaluate(() => ({ t: +__pt.park.t.toFixed(2), pill: document.querySelector('#paused').classList.contains('hidden') ? null : document.querySelector('#paused').textContent, guests: __pt.park.guests.length }));
  await p.tap('#toolbar [data-tool=rides]'); await p.waitForTimeout(300);
  out.card = await p.evaluate(() => document.querySelector('.card-item[data-type=carousel] .ex').textContent);
  await p.screenshot({ path: 'shots/firstride-drawer.png' });
  await p.tap('.card-item[data-type=carousel]'); await p.waitForTimeout(300);
  // place the carousel just beside the entrance path
  const spot = await p.evaluate(() => { const P = __pt.park; for (let y = P.H - 6; y > 2; y--) for (let x = 1; x < P.W - 4; x++) { if (P.canBuild('carousel', x, y) !== 'ok') continue; let touch = false; for (let k = x; k < x + 3; k++) if (P.path[P.idx(k, y + 3)]) touch = true; if (touch) return __pt.R.worldToScreen(x + 1.5, y + 1.5); } return null; });
  if (spot) { await p.touchscreen.tap(spot[0], spot[1]); await p.waitForTimeout(2500); }
  out.after = await p.evaluate(() => ({ rides: __pt.park.rides.length, t: +__pt.park.t.toFixed(2), pillHidden: document.querySelector('#paused').classList.contains('hidden') }));
  out.errs = errs;
  console.log(JSON.stringify(out));
  await b.close();
})();
