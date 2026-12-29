// Riding your own coaster, through the UI: the sample ride on the title screen, then a coaster built in the sandbox,
// ridden from its panel. The park must stand still meanwhile and the sample must never be saved. Phone + desktop, muted.
const { chromium } = require('./pw.js');
const url = process.argv[2] || 'http://127.0.0.1:5397/';
(async () => {
  const b = await chromium.launch({ args: ['--mute-audio'] });
  const errs = [], out = {};
  for (const d of ['phone', 'desk']) {
    const t = d === 'phone', o = out[d] = {};
    const ctx = await b.newContext({ viewport: t ? { width: 390, height: 844 } : { width: 1366, height: 768 }, hasTouch: t, isMobile: t });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(d + ' ' + e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(d + ' ' + m.text()));
    await p.goto(url); await p.waitForTimeout(500);
    const tap = async (sel) => { if (t) await p.tap(sel); else await p.click(sel); await p.waitForTimeout(250); };
    const shown = (sel) => p.evaluate((s) => { const e = document.querySelector(s); return !!e && !!e.getClientRects().length; }, sel);
    // hurry a ride to its last moment
    const hurry = () => p.evaluate(() => { if (!PT_RIDE.quick) { const f = PT_RIDE.Rider.prototype.frame; PT_RIDE.quick = true; PT_RIDE.Rider.prototype.frame = function (dt, now) { return f.call(this, window.__fast ? 3 : dt, now); }; } window.__fast = true; });
    await tap('[data-act=sample]');
    o.sample = await shown('#rideView'); await p.waitForTimeout(700);
    await hurry(); await p.waitForSelector('#rideEnd:not(.hidden)', { timeout: 20000 });
    o.sampleSaved = await p.evaluate(() => Object.keys(localStorage).filter((k) => /save:/.test(k)).length);
    await tap('[data-ride=sandbox]');
    o.sandbox = await p.evaluate(() => __pt.park && __pt.park.scn.id);
    await tap('.bigplay');
    await p.evaluate(() => {
      window.__fast = false;
      const P = __pt.park, gx = P.gate % P.W, y = P.H - 12, x = gx + 3;
      P.buyResearch('custom');
      for (let yy = y - 8; yy < P.H - 1; yy++) for (let xx = x - 4; xx < x + 16; xx++) for (let k = 0; k < 3; k++) P.bulldoze(xx, yy);
      for (let yy = y + 2; yy < P.H - 1; yy++) P.placePath(gx, yy);
      for (let xx = gx; xx < x + 5; xx++) P.placePath(xx, y + 2);
      P.build('custom', x, y);
      __pt.R.cam.x = x + 2; __pt.R.cam.y = y + 1; __pt.R.cam.z = 1;
    });
    await p.waitForTimeout(300);
    const at = await p.evaluate(() => { const c = [...__pt.park.buildings.values()].find((k) => k.type === 'custom'); return __pt.R.worldToScreen(c.x + 2, c.y + 1); });
    if (t) await p.touchscreen.tap(at[0], at[1]); else await p.mouse.click(at[0], at[1]);
    await p.waitForTimeout(600);
    o.tooEarly = await shown('[data-act=rideIt]'); // no ride on an unfinished track
    for (const s of ['0,1', '0,1', '0,1', '0,0', '0,-1', '0,-1', '0,-1']) { const [a, h] = s.split(','); await tap(`#panel [data-act=trk][data-t="${a}"][data-dh="${h}"]`); }
    await tap('#panel [data-act=trkAuto]'); await p.waitForTimeout(400);
    o.button = await shown('[data-act=rideIt]');
    await p.screenshot({ path: `shots/ride-${d}-panel.png` });
    await tap('[data-act=rideIt]');
    const before = await p.evaluate(() => [__pt.park.t, __pt.park.cash]);
    await p.waitForTimeout(1500);
    await p.screenshot({ path: `shots/ride-${d}.png` });
    await hurry(); await p.waitForSelector('#rideEnd:not(.hidden)', { timeout: 20000 });
    const after = await p.evaluate(() => [__pt.park.t, __pt.park.cash]);
    o.stoodStill = before[0] === after[0] && before[1] === after[1];
    await p.evaluate(() => { window.__fast = false; });
    await tap('[data-ride=again]'); o.again = !(await shown('#rideEnd'));
    if (t) await tap('#rideOff'); else await p.keyboard.press('Escape');
    await p.waitForTimeout(600);
    o.off = !(await shown('#ride'));
    o.runsOn = await p.evaluate(() => __pt.park.t) > after[0];
    if (!(o.sample && o.sampleSaved === 0 && o.sandbox === 'sandbox' && !o.tooEarly && o.button && o.stoodStill && o.again && o.off && o.runsOn)) errs.push(d + ' a check failed');
    await ctx.close();
  }
  console.log(JSON.stringify(Object.assign(out, { errs })));
  await b.close();
})();
