// Entry-fee advisor: a low fee against a valuable park gets a hint naming the fair price; a fair fee gets none.
const { chromium } = require('./pw.js');
const url = process.argv[2] || 'http://127.0.0.1:5397/';
(async () => {
  const b = await chromium.launch({ args: ['--mute-audio'] });
  const errs = [];
  const p = await (await b.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true })).newPage();
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await p.goto(url); await p.waitForTimeout(400);
  await p.evaluate(() => { window.__toastLog = []; new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) window.__toastLog.push(n.textContent); }).observe(document.querySelector('#toasts'), { childList: true }); });
  const run = (fee) => p.evaluate((fee) => { window.__toastLog.length = 0; __pt.meta.tipsOff = true; __pt.startPark('s3', true); document.querySelector('#modal').classList.add('hidden'); const P = __pt.park; P.t = 200; P.parkValue = () => 40; P.entryFee = fee; }, fee);
  await run(6); await p.waitForTimeout(1200);
  const low = await p.evaluate(() => window.__toastLog.find(t => t.includes('entry fee')) || null);
  await run(26); await p.waitForTimeout(1200);
  const fair = await p.evaluate(() => window.__toastLog.find(t => t.includes('entry fee')) || null);
  console.log(JSON.stringify({ low, fair, errs }));
  await b.close();
})();
