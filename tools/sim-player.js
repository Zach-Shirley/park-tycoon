// Headless simulated player: builds a sensible park and reports how long each scenario takes.
// Usage: node tools/sim-player.js [scenarioId|all] [maxYears] [skill 0..1]
// PT_SEED=n makes the player's own choices repeatable (the park itself is already seeded).
if (process.env.PT_SEED) { let a = (+process.env.PT_SEED >>> 0) || 1; Math.random = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const { Park, YEAR_SECONDS } = require('../js/sim.js');
const D = require('../js/data.js');
const { DEFS } = D;

function fmtT(sec) { const m = Math.floor(sec / 60); return m + 'm' + String(Math.floor(sec % 60)).padStart(2, '0'); }

function runBot(scnId, maxYears, skill, log) {
  const p = new Park(scnId);
  const W = p.W, H = p.H, gx = W >> 1;
  const streets = [];
  for (let y = H - 5; y > 3; y -= 7) streets.push(y);
  let builtStreets = 0;
  let wantLand = false;
  const badSpots = new Set(), coasterLog = [];
  const nat = (i) => { const b = p.buildings.get(p.occ[i]); return !b || b.natural || !b.tt; };
  const buyLand = () => {
    // cheapest useful plot: unowned, next to owned land, nearest the gate
    let best = null, bd = 1e9;
    for (let py = 0; py < H; py += 4) for (let px = 0; px < W; px += 4) {
      if (p.plotOwned(px, py)) continue;
      let adj = false;
      for (let y = py - 1; y <= py + 4 && !adj; y++) for (let x = px - 1; x <= px + 4; x++) if (p.inB(x, y) && p.owned[p.idx(x, y)] && !(x >= px && x < px + 4 && y >= py && y < py + 4)) { adj = true; break; }
      if (!adj) continue;
      // prefer plots on or just above a street the bot has laid
      let near = false;
      for (let s = 0; s < builtStreets; s++) { const sy = streets[s]; if (py <= sy && py + 4 > sy - 6) near = true; }
      const d = Math.abs(px + 2 - gx) + (near ? 0 : 40) + Math.abs(py + 2 - H) * 0.3;
      if (d < bd) { bd = d; best = [px, py]; }
    }
    if (best) return p.buyLand(best[0], best[1]) === 'ok';
    return false;
  };
  const think = () => {
    if (wantLand && p.cash > p.landPrice() * 3) { if (buyLand()) buyLand(); wantLand = false; }
    for (const b of (p.rides || [])) if (p.rideAge(b) > 2.5 && p.cash > p.refurbCost(b) * 4) p.refurbish(b);
    // 1. extend road network gradually
    // re-lay built streets across newly bought land
    for (let s = 0; s < builtStreets; s++) { const y = streets[s]; for (let x = 2; x < W - 2; x++) { const i = p.idx(x, y); if (!p.path[i] && p.owned[i]) { if (p.occ[i] >= 0 && nat(i)) p.bulldoze(x, y); p.placePath(x, y); } } if (s > 0) for (const ax of [2, gx, W - 3]) for (let yy = y; yy <= streets[s - 1]; yy++) { const i = p.idx(ax, yy); if (!p.path[i] && p.owned[i]) { if (p.occ[i] >= 0 && nat(i)) p.bulldoze(ax, yy); p.placePath(ax, yy); } } }
    if (builtStreets < streets.length && p.cash > 1500) {
      const y = streets[builtStreets];
      let ok = true;
      for (let x = 2; x < W - 2; x++) { if (!p.path[p.idx(x, y)] && p.occ[p.idx(x, y)] >= 0 && nat(p.idx(x, y))) p.bulldoze(x, y); if (p.placePath(x, y) === 'cash') { ok = false; break; } }
      // avenues linking streets
      if (builtStreets > 0) for (const ax of [2, gx, W - 3]) for (let yy = y; yy <= streets[builtStreets - 1]; yy++) { if (p.occ[p.idx(ax, yy)] >= 0 && nat(p.idx(ax, yy))) p.bulldoze(ax, yy); p.placePath(ax, yy); }
      if (ok) builtStreets++;
    }
    const nGuests = p.guests.length;
    p.rebuildLists && p.listsDirty && p.rebuildLists();
    const rides = p.rides || [];
    const count = c => (p.stalls ? (p.stalls[c] || []).length : 0);
    const place = (type) => {
      const d = DEFS[type];
      if (p.cash < p.costOf(type)) return false;
      // find a spot whose bottom edge touches a street
      const cands = [];
      for (let s = 0; s < builtStreets; s++) {
        const y = streets[s];
        for (let x = 3; x < W - 3 - d.w; x++) {
          const top = y - d.h;
          let clear = true;
          for (let yy = top; yy < y && clear; yy++) for (let xx = x; xx < x + d.w; xx++) {
            const i = p.idx(xx, yy);
            if (p.path[i] || p.terrain[i] || !p.owned[i] || p.over[i] >= 0) { clear = false; break; }
            if (p.occ[i] >= 0) { const b = p.buildings.get(p.occ[i]); if (!b.natural) { clear = false; break; } }
          }
          if (clear) cands.push([Math.abs(x - gx) + s * 6, x, top]);
        }
      }
      if (!cands.length) { wantLand = true; return false; }
      cands.sort((a, b) => a[0] - b[0]);
      const [, x, y] = cands[0];
      for (let yy = y; yy < y + d.h; yy++) for (let xx = x; xx < x + d.w; xx++) if (p.occ[p.idx(xx, yy)] >= 0) p.bulldoze(xx, yy);
      return p.build(type, x, y) === 'ok';
    };
    if (builtStreets === 0) return;
    // Coaster scenario: design a custom coaster (lift, big drop, loop, camel hill) as soon as it's affordable.
    if (p.scn.goalCoaster && p.unlocked.has('custom') && !rides.some(b => b.tt && b.done) && p.cash > 16500 * p.inflation()) {
      // two-row hairpin: lift east, turn back, drop, loop, two camel hills, back into the station
      const SEQ = [[0, 1, 5], [1, 0, 2], [0, -1, 5], [3, 0, 1], [0, 1, 1], [0, -1, 1], [0, 1, 1], [0, -1, 1], [1, 0, 2], [0, 0, 1]];
      const len = 6;
      const d = DEFS.custom;
      outer: for (let s = 0; s < builtStreets; s++) {
        const y = streets[s], top = y - d.h;
        for (let x = 4; x < W - 6 - d.w - len; x++) {
          if (badSpots.has(x + ',' + top)) continue;
          if ([2, gx, W - 3].some(ax => ax >= x - 2 && ax < x + d.w + len)) continue;
          let clear = true;
          for (let yy = top - 1; yy < y && clear; yy++) for (let xx = x - 2; xx < x + d.w + len && clear; xx++) {
            const i = p.idx(xx, yy);
            if (yy > top && (xx < x || xx >= x + d.w)) continue;
            if (p.path[i] || p.terrain[i] || !p.owned[i] || p.over[i] >= 0) clear = false;
            else if (p.occ[i] >= 0 && !p.buildings.get(p.occ[i]).natural) clear = false;
          }
          if (!clear) continue;
          for (let xx = x - 2; xx < x + d.w + len; xx++) for (const yy of [top - 1, top]) if (p.occ[p.idx(xx, yy)] >= 0) p.bulldoze(xx, yy);
          for (let xx = x; xx < x + d.w; xx++) if (p.occ[p.idx(xx, top + 1)] >= 0) p.bulldoze(xx, top + 1);
          if (p.build('custom', x, top) !== 'ok') { badSpots.add(x + ',' + top); continue; }
          const b = p.buildings.get(p.occ[p.idx(x, top)]);
          let ok = true;
          for (const [t, dh, n] of SEQ) for (let k = 0; k < n && ok; k++) ok = p.addTrack(b, t, dh) === 'ok';
          if (ok && !b.done) { // the way back must stay off streets and avenues (low track there would cut the park)
            const pl = p.autoFinishPlan(b);
            if (!pl) ok = false;
            else {
              const e = p.trackEnd(b); let cx = e.x, cy = e.y, dir = e.dir;
              for (const pc of pl.plan) { cx += [1, 0, -1, 0][dir]; cy += [0, 1, 0, -1][dir]; dir = pc.t === 1 ? (dir + 3) % 4 : pc.t === 2 ? (dir + 1) % 4 : dir; if (streets.includes(cy) || [2, gx, W - 3].includes(cx)) ok = false; }
              if (ok) ok = p.autoFinish(b) === 'ok';
            }
          }
          if (!ok) { badSpots.add(x + ',' + top); while (b.track.length) p.undoTrack(b); p.removeBuilding(b, p.refundOf(b)); continue; }
          b.price = Math.max(1, Math.round(p.rideValue(b)));
          coasterLog.push({ t: Math.round(p.t), exc: b.cdef.exc, int: b.cdef.int, pieces: b.track.length, cost: b.paid });
          break outer;
        }
      }
    }
    // facilities scale with crowd
    if (count('toilet') < 1 + Math.floor(nGuests / 90)) place('toilets');
    if (count('food') < 1 + Math.floor(nGuests / 60)) place(p.unlocked.has('pizza') && Math.random() < 0.5 ? 'pizza' : 'burger');
    if (count('drink') < 1 + Math.floor(nGuests / 70)) place('drinks');
    if (nGuests > 40 && count('umbrella') < 1 + Math.floor(nGuests / 250)) place('umbrella');
    if (p.unlocked.has('aid') && count('aid') < Math.floor(nGuests / 300)) place('aid');
    if (p.unlocked.has('gifts') && count('shop') < Math.floor(nGuests / 200)) place('gifts');
    // staff
    const st = k => p.staff.filter(s => s.kind === k).length;
    if (st('cleaner') < 1 + Math.floor(nGuests / 70) && p.cash > 600) p.hire('cleaner');
    if (st('mechanic') < Math.ceil(rides.length / 5) && p.cash > 600) p.hire('mechanic');
    if (p.unlocked.has('staff:entertainer') && st('entertainer') < Math.floor(nGuests / 250) && p.cash > 1500) p.hire('entertainer');
    // path items
    if (p.cash > 800) for (let i = 0, n = 0; i < p.path.length && n < 6; i++) {
      if (!p.path[i] || p.item[i] || i === p.gate) continue;
      const x = i % W, y = (i / W) | 0;
      if ((x + y) % 4 === 0) { p.build('bin', x, y); n++; } else if ((x + y) % 4 === 2 && skill > 0.3) { p.build('bench', x, y); n++; }
    }
    // research: buy the cheapest locked ride when comfortable
    const list = p.researchList().filter(r => !r.owned && r.key !== 'custom');
    const nextR = list[0];
    if (nextR && p.cash > nextR.cost * (1.4 - skill * 0.3) + 1500) p.buyResearch(nextR.key);
    // rides: best-value affordable, prefer new types
    const rideTypes = Object.keys(DEFS).filter(k => DEFS[k].cat === 'ride' && !DEFS[k].custom && p.unlocked.has(k));
    const have = {};
    for (const b of rides) have[b.type] = (have[b.type] || 0) + 1;
    const dry = k => ((p.scn.rainy && (DEFS[k].covered || DEFS[k].wet)) || (p.scn.hot && DEFS[k].wet) ? 1.5 : 1); // a player who read the scenario favors rain-proof rides
    rideTypes.sort((a, b) => (DEFS[b].exc * dry(b) / (1 + (have[b] || 0))) - (DEFS[a].exc * dry(a) / (1 + (have[a] || 0))));
    for (const t of rideTypes) {
      if (p.cash > p.costOf(t) + 800) { if (place(t)) break; }
    }
    // prices
    for (const b of rides) b.price = Math.max(1, Math.round(p.rideValue(b) * (0.8 + skill * 0.15)));
    const v = p.parkValue();
    p.entryFee = Math.max(0, Math.round((8 + v * 0.5) * (0.7 + skill * 0.2)));
    // scenery when rich
    if (p.cash > 6000 * (1.5 - skill)) {
      for (let k = 0; k < 10; k++) {
        const b = rides[Math.floor(Math.random() * rides.length)]; if (!b) break;
        const x = b.x - 1 + Math.floor(Math.random() * (b.w + 2)), y = b.y - 1;
        if (p.canBuild('flowers', x, y) === 'ok') p.build(Math.random() < 0.5 ? 'flowers' : 'tree', x, y);
      }
    }
    if (p.cash > 20000 && p.t > p.campaign.until && p.guests.length < p.scn.goalGuests) p.runCampaign('radio');
    // pay emergency repairs if no mechanics
    for (const b of rides) if (b.broken && st('mechanic') === 0) p.callRepair(b);
  };
  const dt = 0.1;
  let nextThink = 0, nextLog = 0;
  const end = maxYears * YEAR_SECONDS;
  let completedAt = null;
  const t0 = Date.now();
  let maxTick = 0;
  while (p.t < end) {
    const a = Date.now();
    p.tick(dt);
    p.events.length = 0;
    maxTick = Math.max(maxTick, Date.now() - a);
    if (p.t >= nextThink) { think(); nextThink = p.t + 8; }
    if (log && p.t >= nextLog) {
      nextLog = p.t + 120;
      const pv = p.parkValue();
      if (p.history.length) console.log("  fin", JSON.stringify(p.history[p.history.length-1]));
      console.log(`${p.monthName} Y${p.year} t=${fmtT(p.t)} cash=${Math.round(p.cash)} guests=${p.guests.length}/${Math.round(p.targetGuests)} rating=${Math.round(p.rating)} happy=${p.avgHappy.toFixed(0)} rides=${p.rides.length} pv=${pv.toFixed(0)} litter=${p.litterCount} staff=${p.staff.length} land=${p.landBought} fee=${p.entryFee} visitors=${p.stats.visitors} vomits=${p.stats.vomits} repairs=${p.stats.repairs} thoughts=${JSON.stringify(topThoughts(p.lastThoughts))}`);
    }
    if (p.completed && completedAt === null) { completedAt = p.t; if (!log) break; }
  }
  return { scn: scnId, coaster: coasterLog, completedAt, guests: p.guests.length, rating: Math.round(p.rating), cash: Math.round(p.cash), wall: Date.now() - t0, maxTick, years: p.year, rides: p.rides.length, rainproof: p.rides.filter(b => DEFS[b.type].covered || DEFS[b.type].wet).length };
}
function topThoughts(t) { return Object.entries(t || {}).sort((a, b) => b[1] - a[1]).slice(0, 5); }

if (require.main === module) {
  const which = process.argv[2] || 's1';
  const maxYears = +(process.argv[3] || 0);
  const skill = +(process.argv[4] || 0.7);
  const ids = which === 'all' ? D.SCENARIOS.filter(s => !s.sandbox).map(s => s.id) : [which];
  for (const id of ids) {
    const s = D.SCENARIOS.find(x => x.id === id);
    const r = runBot(id, maxYears || s.years || 3, skill, which !== 'all');
    console.log(JSON.stringify({ ...r, deadline: s.years * YEAR_SECONDS, completedAt: r.completedAt && fmtT(r.completedAt) }));
  }
}
module.exports = { runBot };
