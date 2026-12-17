// Render perf with a big crowd: node tools/rperf.js [guests]
const { chromium } = require('./pw.js');
const N = +(process.argv[2] || 1200);
(async () => {
  const b = await chromium.launch({ args: ['--mute-audio'] });
  for (const d of ['desk', 'phone']) {
    const t = d === 'phone';
    const ctx = await b.newContext({ viewport: t ? { width: 375, height: 812 } : { width: 1280, height: 800 }, hasTouch: t, isMobile: t, deviceScaleFactor: t ? 2 : 1 });
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto('http://127.0.0.1:5397/'); await p.waitForTimeout(300);
    await p.evaluate(([N, process_night, PAN]) => {
      __pt.startPark('sandbox', true);
      document.querySelector('#modal').classList.add('hidden');
      const P = __pt.park, W = P.W, H = P.H, D = PT_DATA.DEFS;
      for (const k in D) P.unlocked.add(k);
      for (let y = H - 5; y > 3; y -= 7) for (let x = 2; x < W - 2; x++) { if (P.occ[P.idx(x, y)] >= 0) P.bulldoze(x, y); P.placePath(x, y); }
      for (const ax of [2, W >> 1, W - 3]) for (let y = 4; y < H - 1; y++) { if (P.occ[P.idx(ax, y)] >= 0) P.bulldoze(ax, y); P.placePath(ax, y); }
      const types = ['carousel', 'cups', 'swings', 'wheel', 'bumper', 'manor', 'ship', 'burger', 'drinks', 'toilets', 'woodie', 'drop', 'flume', 'looper', 'karts', 'tower'];
      let k = 0;
      for (let y = H - 5; y > 3; y -= 7) for (let x = 3; x < W - 8; x += 5) { const t = types[k++ % types.length]; const d = D[t]; for (let yy = y - d.h; yy < y; yy++) for (let xx = x; xx < x + d.w; xx++) if (P.occ[P.idx(xx, yy)] >= 0) P.bulldoze(xx, yy); P.build(t, x, y - d.h); }
      P.tick(0.05);
      for (let i = 0; i < N; i++) P.spawnGuest(true);
      P.computeTarget = function () { this.targetGuests = N; return N; };
      for (let i = 0; i < P.path.length; i += 3) if (P.path[i] && !P.item[i]) P.item[i] = 3;
      P.ver++; P.t = 76.5 + 90 * 2; if (process_night === 0) __pt.meta.night = false; window.__pan = PAN;
    }, [N, +(process.argv[3] ?? 1), process.argv[4] === "pan"]);
    const res = {};
    for (const z of [1, 0.45]) {
      await p.evaluate((z) => { __pt.R.cam.z = z; __pt.R.cam.x = __pt.park.W / 2; __pt.R.cam.y = __pt.park.H / 2; }, z);
      await p.waitForTimeout(1500);
      const fr = await p.evaluate(() => new Promise(r => { let n = 0, t0 = performance.now(); const f = () => { n++; if (window.__pan) { __pt.R.cam.x = __pt.park.W / 2 + Math.sin(n / 20) * 8; __pt.R.cam.y = __pt.park.H / 2 + Math.cos(n / 25) * 5; } if (performance.now() - t0 < 2000) requestAnimationFrame(f); else r(n / ((performance.now() - t0) / 1000)); }; requestAnimationFrame(f); }));
      res['z' + z] = Math.round(fr);
      await p.screenshot({ path: `shots/rperf-${d}-z${z}.png` });
    }
    console.log(d, JSON.stringify({ guests: await p.evaluate(() => __pt.park.guests.length), fps: res, errs }));
    await ctx.close();
  }
  await b.close();
})();
