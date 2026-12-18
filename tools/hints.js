// Phone + desktop checks for the overnight polish: pan hint, rating dip hint and breakdown, PAUSED pill off the map,
// map can scroll out from under the toolbar / drawer / top HUD, scenario cards say months.
const { chromium } = require('./pw.js');
const url = process.argv[2] || 'http://127.0.0.1:5397/';
(async () => {
  const b = await chromium.launch({ args: ['--mute-audio'] });
  const out = {};
  for (const [name, vp, mob] of [['phone', { width: 375, height: 812 }, true], ['desk', { width: 1280, height: 800 }, false]]) {
    const errs = [];
    const ctx = await b.newContext({ viewport: vp, hasTouch: mob, isMobile: mob });
    const p = await ctx.newPage();
    p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
    await p.goto(url); await p.waitForTimeout(500);
    const r = {};
    r.card = await p.evaluate(() => [...document.querySelectorAll('.scn .d')].map(d => d.textContent.split('—')[0].trim()).slice(0, 3));
    await p.evaluate(() => { localStorage.removeItem('park-tycoon:save:s1'); __pt.startPark('s1', true); document.querySelector('#modal').classList.add('hidden'); });
    await p.waitForTimeout(6000);
    const toasts = async () => p.evaluate(() => [...document.querySelectorAll('.toast')].map(t => t.textContent));
    r.panHint = (await toasts()).some(t => t.includes('Drag the map'));
    // dip hint: put guests in and drop the rating
    await p.evaluate(() => { const P = __pt.park; for (let i = 0; i < 8 && P.spawnGuest; i++) P.spawnGuest(); P.rating = 440; });
    await p.waitForTimeout(800);
    r.guests = await p.evaluate(() => __pt.park.guests.length);
    r.dipHint = (await toasts()).some(t => t.includes('rating dips'));
    // rating breakdown
    await p.click('#stRating'); await p.waitForTimeout(250);
    r.ratingModal = await p.evaluate(() => { const m = document.querySelector('#modal'); return m.classList.contains('hidden') ? null : m.textContent.replace(/\s+/g, ' ').slice(0, 160); });
    await p.evaluate(() => document.querySelector('#modal').classList.add('hidden'));
    // paused pill sits in the top bar area, not mid-map
    await p.keyboard.press('Space').catch(() => {});
    await p.evaluate(() => { if (document.querySelector('#paused').classList.contains('hidden')) document.querySelector('#btnPause').click(); });
    await p.waitForTimeout(300);
    r.paused = await p.evaluate(() => { const e = document.querySelector('#paused'); const rc = e.getBoundingClientRect(); return { shown: !e.classList.contains('hidden'), top: Math.round(rc.top), bottom: Math.round(rc.bottom), vh: innerHeight }; });
    await p.evaluate(() => document.querySelector('#btnPause').click());
    // open a drawer, scroll to the bottom, check the map's bottom edge clears it
    await p.click('#toolbar [data-tool=rides]'); await p.waitForTimeout(300);
    await p.evaluate(() => { __pt.R.cam.y = 9999; __pt.R.cam.x = -999; }); await p.waitForTimeout(600);
    r.bottom = await p.evaluate(() => { const P = __pt.park; const [, sy] = __pt.R.worldToScreen(0, P.H); const [sx] = __pt.R.worldToScreen(0, 0); return { mapBottom: Math.round(sy), drawerTop: Math.round(document.querySelector('#drawer').getBoundingClientRect().top), mapLeft: Math.round(sx) }; });
    await p.evaluate(() => { __pt.R.cam.y = -9999; }); await p.waitForTimeout(600);
    r.top = await p.evaluate(() => { const [, sy] = __pt.R.worldToScreen(0, 0); return { mapTop: Math.round(sy), subhudBottom: Math.round(document.querySelector('#subhud').getBoundingClientRect().bottom) }; });
    await p.screenshot({ path: `shots/hints-${name}.png` });
    r.errs = errs;
    out[name] = r;
    await ctx.close();
  }
  console.log(JSON.stringify(out, null, 1));
  await b.close();
})();
