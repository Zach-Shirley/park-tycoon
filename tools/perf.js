// Tick cost at large guest counts: node tools/perf.js [guests]
const { Park } = require('../js/sim.js');
const { runBot } = require('./sim-player.js');
const N = +(process.argv[2] || 1500);
const p = new Park('sandbox');
const W = p.W, H = p.H;
for (let y = H - 5; y > 3; y -= 7) for (let x = 2; x < W - 2; x++) { if (p.occ[p.idx(x, y)] >= 0) p.bulldoze(x, y); p.placePath(x, y); }
for (const ax of [2, W >> 1, W - 3]) for (let y = 4; y < H - 1; y++) { if (p.occ[p.idx(ax, y)] >= 0) p.bulldoze(ax, y); p.placePath(ax, y); }
const types = ['carousel', 'cups', 'swings', 'wheel', 'bumper', 'manor', 'ship', 'burger', 'drinks', 'toilets', 'pizza', 'icecream'];
for (const t of Object.keys(require('../js/data.js').DEFS)) p.unlocked.add(t);
let k = 0;
for (let y = H - 5; y > 3; y -= 7) for (let x = 3; x < W - 6; x += 4) { const t = types[k++ % types.length]; const D = require('../js/data.js').DEFS[t]; for (let yy = y - D.h; yy < y; yy++) for (let xx = x; xx < x + D.w; xx++) if (p.occ[p.idx(xx, yy)] >= 0) p.bulldoze(xx, yy); p.build(t, x, y - D.h); }
for (let s = 0; s < 12; s++) p.hire('cleaner');
p.tick(0.05);
for (let i = 0; i < N; i++) p.spawnGuest(true);
p.targetGuests = N; p.computeTarget = function () { this.targetGuests = N; return N; };
let t0 = process.hrtime.bigint(), worst = 0;
const steps = 600;
for (let i = 0; i < steps; i++) { const a = process.hrtime.bigint(); p.tick(0.05); p.events.length = 0; worst = Math.max(worst, Number(process.hrtime.bigint() - a) / 1e6); }
const avg = Number(process.hrtime.bigint() - t0) / 1e6 / steps;
console.log(JSON.stringify({ guests: p.guests.length, buildings: p.buildings.size, avgTickMs: +avg.toFixed(3), worstMs: +worst.toFixed(1) }));
const a = process.hrtime.bigint(); p.rebuildNetwork(); console.log('rebuildNetwork ms', Number(process.hrtime.bigint() - a) / 1e6);
