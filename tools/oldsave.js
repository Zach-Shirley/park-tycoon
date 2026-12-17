// Old-save test: loads tools/fixtures/v1-s1.json (saved 3 h ago by v1) and checks it resumes with offline earnings.
const { chromium } = require('./pw.js');
const fs = require('fs'), path = require('path');
const url = process.argv[2] || 'http://127.0.0.1:5397/';
const fix = fs.readFileSync(path.join(__dirname, 'fixtures/v1-s1.json'), 'utf8');
(async () => {
  const b = await chromium.launch({ args: ['--mute-audio'] });
  const ctx = await b.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await p.addInitScript((fix) => {
    if (sessionStorage.getItem('seeded')) return;
    const o = JSON.parse(fix); o.savedAt = Date.now() - 3 * 3600 * 1000;
    localStorage.setItem('park-tycoon:save:s1', JSON.stringify(o));
    localStorage.setItem('park-tycoon:meta', JSON.stringify({ v: 1, last: 's1', done: {}, ach: {}, muted: false, tut: true }));
    sessionStorage.setItem('seeded', '1');
  }, fix);
  await p.goto(url); await p.waitForTimeout(700);
  await p.screenshot({ path: 'shots/oldsave.png' });
  const r = await p.evaluate(() => ({ modal: document.querySelector('#modalCard').innerText.slice(0, 160), rides: __pt.park.rides.length, guests: __pt.park.guests.length, cash: Math.round(__pt.park.cash), staff: __pt.park.staff.length }));
  console.log(JSON.stringify(r), 'fixtureCash', JSON.parse(fix).cash);
  await p.click('.bigplay'); await p.waitForTimeout(1500);
  console.log('after play', await p.evaluate(() => ({ guests: __pt.park.guests.length, t: Math.round(__pt.park.t) })));
  console.log('errors', errs);
  await b.close();
})();
