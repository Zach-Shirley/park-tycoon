// Park Tycoon — simulation core. No DOM. Runs in the browser and in node.
(function (root) {
  'use strict';
  const D = (typeof module !== 'undefined' && module.exports) ? require('./data.js') : root.PT_DATA;
  const { DEFS, STAFF, SERVICES, CAMPAIGNS, MONTHS, MONTH_SECONDS, SCENARIOS, FIRST, LAST } = D;

  const INF = 65535;
  const DX4 = [1, 0, -1, 0], DY4 = [0, 1, 0, -1];
  const GOAL_NONE = -1, GOAL_EXIT = -2, GOAL_BENCH = -3;
  const ITEM = { bench: 1, bin: 2, lamp: 3 };
  const ITEM_KEYS = [null, 'bench', 'bin', 'lamp'];
  const YEAR_SECONDS = MONTH_SECONDS * MONTHS.length;
  const SAVE_VERSION = 1;
  const SHIRTS = ['#e0475f', '#f2a33a', '#4aa3df', '#3fb07a', '#9b6bd6', '#f5d33f', '#ef6fb0', '#2fc4b2', '#ff7a3d', '#6d8cff', '#f4f4f4', '#2d3142'];
  const SKINS = ['#f6d3b3', '#e8b48f', '#c98d62', '#9c6a43', '#6f4a2e', '#f1c7a1'];
  const PANTS = ['#3b4a6b', '#5b4636', '#2d2d33'];
  const HAIRS = ['#2b1d14', '#5a3a22', '#a8743c', '#e3c27a', '#1c1c1c', '#8a3b22', '#c9c9c9'];

  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  function rleEncode(arr) {
    const out = [];
    let i = 0;
    while (i < arr.length) {
      const v = arr[i]; let n = 1;
      while (i + n < arr.length && arr[i + n] === v) n++;
      out.push(n === 1 ? String(v) : v + 'x' + n);
      i += n;
    }
    return out.join(',');
  }
  function rleDecode(s, len, Ctor) {
    const a = new (Ctor || Uint8Array)(len);
    if (!s) return a;
    let k = 0;
    for (const part of s.split(',')) {
      const j = part.indexOf('x');
      const v = j < 0 ? +part : +part.slice(0, j);
      const n = j < 0 ? 1 : +part.slice(j + 1);
      for (let q = 0; q < n && k < len; q++) a[k++] = v;
    }
    return a;
  }

  function scenarioById(id) { return SCENARIOS.find(s => s.id === id) || SCENARIOS[0]; }

  class Park {
    constructor(scnId, opts) {
      opts = opts || {};
      const scn = scenarioById(scnId);
      this.scn = scn;
      this.W = scn.w; this.H = scn.h;
      const N = this.W * this.H;
      this.terrain = new Uint8Array(N);
      this.path = new Uint8Array(N);
      this.item = new Uint8Array(N);
      this.occ = new Int32Array(N).fill(-1);
      this.over = new Int32Array(N).fill(-1); // raised or tunnel coaster track: paths may share the tile
      this.litter = new Uint8Array(N);
      this.vomit = new Uint8Array(N);
      this.beauty = new Float32Array(N);
      this.owned = new Uint8Array(N).fill(1);
      this.landBought = 0;
      this.crowd = new Uint16Array(N);
      this.buildings = new Map();
      this.nextId = 1;
      this.guests = [];
      this.nextGuestId = 1;
      this.staff = [];
      this.nextStaffId = 1;
      this.cash = scn.cash;
      this.loan = 0;
      this.entryFee = scn.sandbox ? 10 : 6;
      this.t = 0;
      this.rating = 500;
      this.unlocked = new Set();
      for (const k in DEFS) if (!DEFS[k].research) this.unlocked.add(k);
      for (const k in STAFF) if (!STAFF[k].research) this.unlocked.add('staff:' + k);
      for (const k of scn.unlock || []) this.unlocked.add(k);
      this.services = new Set();
      this.fin = this.blankMonth();
      this.history = [];
      this.campaign = { boost: 0, until: 0 };
      this.stats = { visitors: 0, repairs: 0, scenery: 0, rideCount: 0, built: 0, peakGuests: 0, served: 0, rides: 0, vomits: 0 };
      this.thoughts = {}; this.lastThoughts = {};
      this.completed = false; this.failed = false; this.completedAt = 0;
      this.incomeRate = 0; // EMA of net $/game-second for offline earnings
      this.events = [];
      this.rand = mulberry32((opts.seed || scn.seed) * 7919 + 13);
      this.netDirty = true; this.beautyDirty = true; this.listsDirty = true;
      this.fields = new Map();
      this.exitField = null; this.benchField = null; this.litterField = null;
      this.litterCount = 0; this.litterFieldT = 0;
      this.secT = 0; this.spawnAcc = 0;
      this.targetGuests = 0;
      this.avgHappy = 60;
      this.gate = (this.H - 1) * this.W + (this.W >> 1);
      this.ver = 1;
      this.weather = { rain: false, until: 90 }; // first spell can't start in the first 90 s
      if (!opts.blank) this.generate();
      this.rebuildLists();
    }

    blankMonth() { return { entry: 0, rides: 0, food: 0, shops: 0, build: 0, wages: 0, upkeep: 0, research: 0, marketing: 0, interest: 0 }; }

    // ---------- map generation ----------
    generate() {
      const { W, H, scn } = this;
      const r = mulberry32(scn.seed);
      const gx = W >> 1;
      const keep = (x, y) => Math.abs(x - gx) <= 3 && y >= H - 8; // keep entrance clear
      const blob = (cx, cy, rad) => {
        for (let y = Math.max(0, cy - rad - 2); y <= Math.min(H - 1, cy + rad + 2); y++)
          for (let x = Math.max(0, cx - rad - 2); x <= Math.min(W - 1, cx + rad + 2); x++) {
            const d = Math.hypot(x - cx, (y - cy) * 1.2) + (r() - 0.5) * 1.6;
            if (d < rad && !keep(x, y)) this.terrain[y * W + x] = 1;
          }
      };
      for (let p = 0; p < (scn.ponds || 0); p++) blob(4 + Math.floor(r() * (W - 8)), 3 + Math.floor(r() * (H - 14)), 2 + Math.floor(r() * 2.5));
      if (scn.lake) blob(Math.floor(W * 0.5), Math.floor(H * 0.2), Math.floor(Math.min(W, H) * 0.16));
      if (scn.river) {
        let y = Math.floor(H * 0.42);
        for (let x = 0; x < W; x++) {
          if (r() < 0.3) y += r() < 0.5 ? -1 : 1;
          y = Math.max(6, Math.min(H - 12, y));
          for (let k = 0; k < 3; k++) this.terrain[(y + k) * W + x] = 1;
        }
      }
      // land: later scenarios start with only part of the map
      if (scn.own) {
        this.owned.fill(0);
        const [ow, oh] = scn.own;
        // snap to the 4x4 plot grid so every plot is all-or-nothing
        const x0 = Math.max(0, Math.floor((gx - (ow >> 1)) / 4) * 4), x1 = Math.min(W, Math.ceil((gx + (ow >> 1)) / 4) * 4);
        const y0 = Math.max(0, Math.floor((H - oh) / 4) * 4);
        for (let y = y0; y < H; y++) for (let x = x0; x < x1; x++) this.owned[y * W + x] = 1;
      }
      // entrance spine
      for (let y = H - 1; y >= H - 5; y--) this.path[y * W + gx] = 1;
      for (let x = gx - 2; x <= gx + 2; x++) this.path[(H - 5) * W + x] = 1;
      // trees
      let placed = 0, tries = 0;
      while (placed < scn.trees && tries < scn.trees * 20) {
        tries++;
        const x = Math.floor(r() * W), y = Math.floor(r() * (H - 1));
        const i = y * W + x;
        if (keep(x, y) || this.terrain[i] || this.path[i] || this.occ[i] >= 0) continue;
        const type = r() < 0.35 ? 'pine' : (r() < 0.12 ? 'flowers' : 'tree');
        this.addBuilding(type, x, y, true);
        placed++;
      }
      this.netDirty = true;
    }

    // ---------- helpers ----------
    idx(x, y) { return y * this.W + x; }
    inB(x, y) { return x >= 0 && y >= 0 && x < this.W && y < this.H; }
    get month() { return Math.floor(this.t / MONTH_SECONDS); }
    get year() { return Math.floor(this.month / MONTHS.length) + 1; }
    get monthName() { return MONTHS[this.month % MONTHS.length]; }
    get day() { return Math.floor((this.t % MONTH_SECONDS) / MONTH_SECONDS * 30) + 1; }
    emit(e) { if (this.events.length < 400) this.events.push(e); }
    spend(cat, amt) { this.cash -= amt; this.fin[cat] = (this.fin[cat] || 0) + amt; }
    earn(cat, amt) { this.cash += amt; this.fin[cat] = (this.fin[cat] || 0) + amt; this.incomeAcc = (this.incomeAcc || 0) + amt; }
    think(g, k) {
      if (g.thought === k && g.thoughtT > 0) return;
      g.thought = k; g.thoughtT = 4;
      this.thoughts[k] = (this.thoughts[k] || 0) + 1;
    }

    // ---------- building ----------
    footprintOk(type, x, y) {
      const d = DEFS[type];
      if (d.cat === 'pathitem') {
        if (!this.inB(x, y)) return false;
        const i = this.idx(x, y);
        return this.path[i] === 1 && i !== this.gate && this.item[i] !== ITEM[type];
      }
      for (let yy = y; yy < y + d.h; yy++) for (let xx = x; xx < x + d.w; xx++) {
        if (!this.inB(xx, yy)) return false;
        const i = this.idx(xx, yy);
        if (this.terrain[i] !== 0 || this.path[i] || this.occ[i] >= 0 || this.over[i] >= 0 || !this.owned[i]) return false;
        if (yy === this.H - 1) return false;
      }
      return true;
    }
    canAfford(n) { return this.cash >= n; }
    inflation() { return 1 + 0.08 * (this.year - 1); }
    costOf(type) {
      const d = DEFS[type];
      if (d.cat === 'scenery' || d.cat === 'pathitem') return d.cost;
      return Math.round(d.cost * this.inflation() / 10) * 10;
    }
    landPrice() { return Math.round((this.scn.land || 60) * 16 * (1 + this.landBought / 20)); }
    plotOf(x, y) { return [Math.floor(x / 4) * 4, Math.floor(y / 4) * 4]; }
    plotOwned(px, py) {
      for (let y = py; y < Math.min(this.H, py + 4); y++) for (let x = px; x < Math.min(this.W, px + 4); x++) if (!this.owned[y * this.W + x]) return false;
      return true;
    }
    buyLand(x, y) {
      if (!this.inB(x, y)) return 'blocked';
      const [px, py] = this.plotOf(x, y);
      if (this.plotOwned(px, py)) return 'owned';
      const cost = this.landPrice();
      if (this.cash < cost) return 'cash';
      this.spend('build', cost);
      for (let yy = py; yy < Math.min(this.H, py + 4); yy++) for (let xx = px; xx < Math.min(this.W, px + 4); xx++) this.owned[yy * this.W + xx] = 1;
      this.landBought++; this.ver++;
      this.emit({ k: 'land', x: px + 2, y: py + 2 });
      return 'ok';
    }
    refurbCost(b) { return Math.round(this.costOf(b.type) * 0.35 / 10) * 10; }
    refurbish(b) {
      const c = this.refurbCost(b);
      if (this.cash < c) return 'cash';
      this.spend('upkeep', c);
      b.built = this.t; b.lastInspect = this.t; b.broken = false;
      this.beautyDirty = true;
      this.emit({ k: 'fixed', id: b.id, x: b.x + b.w / 2, y: b.y + b.h / 2 });
      return 'ok';
    }
    rideAge(b) { return (this.t - b.built) / YEAR_SECONDS; }
    upkeepOf(b) {
      const d = this.rdef(b);
      if (!d.upkeep) return 0;
      return Math.round(d.upkeep * this.inflation() * (1 + 0.25 * this.rideAge(b)));
    }
    wageOf(kind) { return Math.round(STAFF[kind].wage * (1 + 0.06 * (this.year - 1))); }
    canBuild(type, x, y) {
      const d = DEFS[type];
      if (!d || !this.unlocked.has(type)) return 'locked';
      if (!this.footprintOk(type, x, y)) return 'blocked';
      if (!this.canAfford(this.costOf(type))) return 'cash';
      return 'ok';
    }
    build(type, x, y) {
      const why = this.canBuild(type, x, y);
      if (why !== 'ok') return why;
      const d = DEFS[type];
      const paid = this.costOf(type);
      this.spend('build', paid);
      if (d.cat === 'pathitem') {
        this.item[this.idx(x, y)] = ITEM[type]; this.ver++;
        if (type === 'bench') this.netDirty = true;
        if (type === 'lamp') this.beautyDirty = true;
      } else {
        const nb = this.addBuilding(type, x, y, false);
        nb.paid = paid;
        if (d.cat === 'scenery') this.stats.scenery++;
        if (d.cat === 'ride') this.stats.rideCount++;
      }
      this.stats.built++;
      this.emit({ k: 'build', x: x + d.w / 2, y: y + d.h / 2, type });
      return 'ok';
    }
    addBuilding(type, x, y, natural) {
      const d = DEFS[type];
      const b = {
        id: this.nextId++, type, x, y, w: d.w, h: d.h, natural: !!natural,
        price: d.price || 0, open: true, broken: false, brokeAt: 0, entry: -1, connected: false,
        queue: [], riders: [], phase: 'load', loadT: 0, runT: 0, anim: this.rand() * 6.28, serveT: 0,
        built: this.t, lastInspect: this.t, income: 0, totalIncome: 0, riders_total: 0, monthRiders: 0, lastMonthRiders: 0,
        mechanic: 0, excBonus: 0,
      };
      if (d.custom) { b.track = []; b.tt = []; b.done = false; b.open = false; b.cdef = this.coasterStats([]); b.tb = [x, y, x + d.w, y + d.h]; }
      this.buildings.set(b.id, b);
      for (let yy = y; yy < y + d.h; yy++) for (let xx = x; xx < x + d.w; xx++) this.occ[this.idx(xx, yy)] = b.id;
      if (d.cat === 'scenery') this.beautyDirty = true; else this.netDirty = true;
      this.listsDirty = true; this.ver++;
      return b;
    }
    removeBuilding(b, refund) {
      const d = DEFS[b.type];
      for (let yy = b.y; yy < b.y + b.h; yy++) for (let xx = b.x; xx < b.x + b.w; xx++) this.occ[this.idx(xx, yy)] = -1;
      if (b.tt) for (const t of b.tt) { const i = this.idx(t.x, t.y); if (this.occ[i] === b.id) this.occ[i] = -1; if (this.over[i] === b.id) this.over[i] = -1; }
      for (const g of b.queue) this.releaseGuest(g, b, null);
      for (const g of b.riders) this.releaseGuest(g, b, null);
      b.queue = []; b.riders = [];
      this.buildings.delete(b.id);
      this.fields.delete(b.id);
      for (const s of this.staff) if (s.task === b.id) { s.task = 0; s.goal = GOAL_NONE; }
      if (refund) this.cash += refund;
      if (d.cat === 'scenery') this.beautyDirty = true; else this.netDirty = true;
      this.listsDirty = true; this.ver++;
    }
    placePath(x, y) {
      if (!this.inB(x, y) || y === this.H - 1) return 'blocked';
      const i = this.idx(x, y);
      if (this.path[i] || this.occ[i] >= 0 || !this.owned[i]) return 'blocked';
      const cost = this.terrain[i] === 1 ? 40 : 12;
      if (!this.canAfford(cost)) return 'cash';
      this.spend('build', cost);
      this.path[i] = 1; this.ver++;
      this.netDirty = true;
      return 'ok';
    }
    // Clears whatever is on the tile, top layer first. Returns what was removed.
    bulldoze(x, y) {
      if (!this.inB(x, y)) return null;
      const i = this.idx(x, y);
      if (!this.owned[i]) return null;
      if (this.occ[i] >= 0) {
        const b = this.buildings.get(this.occ[i]);
        const d = DEFS[b.type];
        if (d.cat === 'scenery') {
          const fee = b.natural ? 10 : 0;
          if (this.cash < fee) return null;
          this.spend('build', fee);
          this.removeBuilding(b, b.natural ? 0 : Math.floor(d.cost * 0.25));
        } else {
          this.removeBuilding(b, this.refundOf(b));
        }
        return b.type;
      }
      if (this.item[i]) {
        const k = ITEM_KEYS[this.item[i]];
        this.item[i] = 0; this.netDirty = true; this.beautyDirty = true; this.ver++;
        return k;
      }
      if (this.path[i]) {
        if (i === this.gate || i === this.gate - this.W) return null;
        this.path[i] = 0; this.litter[i] = 0; this.vomit[i] = 0; this.ver++;
        this.netDirty = true;
        return 'path';
      }
      if (this.over[i] >= 0) {
        const b = this.buildings.get(this.over[i]);
        if (b) { this.removeBuilding(b, this.refundOf(b)); return b.type; }
      }
      return null;
    }

    // ---------- custom coaster track ----------
    // Track starts at the station's right end heading east and must return into its left end heading east, level.
    // piece: { t: 0 straight | 1 left | 2 right, dh: -1 | 0 | 1 }
    trackPieceCost(dh, t) { return Math.round((t === 3 ? 1200 : t === 4 ? 400 : dh > 0 ? 300 : 220) * this.inflation() / 10) * 10; }
    // share: the piece is raised (height 2+) or a tunnel, so it may cross a path
    trackTileOk(x, y, share) {
      if (!this.inB(x, y) || y === this.H - 1) return false;
      const i = this.idx(x, y);
      if (this.path[i] && (!share || i === this.gate || i === this.gate - this.W || this.item[i] === 1)) return false;
      return this.terrain[i] <= 1 && this.occ[i] < 0 && this.over[i] < 0 && !!this.owned[i];
    }
    trackSpeed(b) { const tt = b.tt || []; const l = tt[tt.length - 1]; return l ? l.E - l.h1 : 0; }
    trackEnd(b) {
      const tt = b.tt || [];
      if (!tt.length) return { x: b.x + b.w - 1, y: b.y, dir: 0, h: 0 };
      const l = tt[tt.length - 1];
      return { x: l.x, y: l.y, dir: l.dout, h: l.h1 };
    }
    canAddTrack(b, t, dh) {
      if (b.done) return 'done';
      if ((b.track || []).length >= 140) return 'long';
      const e = this.trackEnd(b);
      const nx = e.x + DX4[e.dir], ny = e.y + DY4[e.dir];
      if (t >= 3 && dh) return 'blocked';
      if (t === 4 && e.h > 0) return 'ground';
      if (t === 3 && this.trackSpeed(b) < 3) return 'slow';
      if (!this.trackTileOk(nx, ny, t === 4 || Math.min(e.h, e.h + dh) >= 2)) return 'blocked';
      if (e.h + dh > 8) return 'high';
      if (e.h + dh < 0) return 'low';
      if (this.cash < this.trackPieceCost(dh, t)) return 'cash';
      return 'ok';
    }
    addTrack(b, t, dh) {
      const why = this.canAddTrack(b, t, dh);
      if (why !== 'ok') return why;
      const c = this.trackPieceCost(dh, t);
      this.spend('build', c); b.paid = (b.paid || 0) + c;
      b.track.push({ t, dh });
      this.refreshTrack(b);
      return 'ok';
    }
    undoTrack(b) {
      if (!b.track || !b.track.length) return 'empty';
      const pc = b.track.pop();
      const l = b.tt[b.tt.length - 1];
      const li = this.idx(l.x, l.y);
      if (this.occ[li] === b.id) this.occ[li] = -1;
      if (this.over[li] === b.id) this.over[li] = -1;
      const c = this.trackPieceCost(pc.dh, pc.t);
      this.cash += c; b.paid = Math.max(0, (b.paid || 0) - c);
      this.refreshTrack(b);
      return 'ok';
    }
    // Walks the piece list, claims tiles, and works out the ride's stats.
    refreshTrack(b) {
      const tt = [];
      let x = b.x + b.w - 1, y = b.y, dir = 0, h = 0, E = 0;
      for (const pc of b.track) {
        x += DX4[dir]; y += DY4[dir];
        const dout = pc.t === 1 ? (dir + 3) % 4 : pc.t === 2 ? (dir + 1) % 4 : dir;
        if (pc.dh > 0) E = h + pc.dh; else if (pc.t === 3) E = Math.max(h, E - 1);
        const hi = Math.min(h, h + pc.dh) >= 2 || pc.t === 4;
        tt.push({ x, y, din: dir, dout, h0: h, h1: h + pc.dh, t: pc.t, dh: pc.dh, E, hi });
        dir = dout; h += pc.dh;
        if (this.inB(x, y)) { const i = this.idx(x, y); if (hi) { this.over[i] = b.id; if (this.occ[i] === b.id) this.occ[i] = -1; } else this.occ[i] = b.id; }
      }
      b.tt = tt; b.tver = (b.tver || 0) + 1;
      const l = tt[tt.length - 1];
      const wasDone = b.done;
      b.done = !!l && l.x === b.x - 1 && l.y === b.y && l.dout === 0 && l.h1 === 0;
      if (!b.done) { b.open = false; if (b.phase === 'run') { for (const g of b.riders) this.releaseGuest(g, b, null); b.riders = []; b.phase = 'load'; } }
      else if (!wasDone && b.openWhenDone !== false) b.open = true;
      let x0 = b.x, y0 = b.y, x1 = b.x + b.w, y1 = b.y + b.h;
      for (const t of tt) { x0 = Math.min(x0, t.x); y0 = Math.min(y0, t.y); x1 = Math.max(x1, t.x + 1); y1 = Math.max(y1, t.y + 1); }
      b.tb = [x0, y0, x1, y1];
      b.cdef = this.coasterStats(tt);
      this.ver++; this.netDirty = true;
    }
    coasterStats(tt) {
      const n = tt.length;
      let maxH = 0, maxDrop = 0, run = 0, totalDrop = 0, turns = 0, crests = 0, lastUp = -9, lift = 0, loops = 0, tunnels = 0;
      for (let k = 0; k < n; k++) {
        const t = tt[k];
        maxH = Math.max(maxH, t.h1);
        if (t.dh < 0) { run++; totalDrop++; if (run === 1 && k - lastUp <= 3) crests++; } else run = 0;
        maxDrop = Math.max(maxDrop, run);
        if (t.dh > 0) { lastUp = k; lift++; }
        if (t.t === 1 || t.t === 2) turns++;
        else if (t.t === 3) loops++;
        else if (t.t === 4) tunnels++;
      }
      let exc = 1 + Math.min(2, n * 0.035) + Math.min(3, maxDrop * 0.7) + Math.min(1, totalDrop * 0.06) + Math.min(1.2, turns * 0.06) + Math.min(1.2, crests * 0.4) + Math.min(1.4, loops * 0.7) + Math.min(0.9, tunnels * 0.15);
      const int = Math.min(10, 0.8 + maxDrop * 0.85 + Math.min(2.2, turns * 0.07) + crests * 0.3 + loops * 0.9);
      if (int > 8.6) exc *= Math.max(0.45, 1 - (int - 8.6) * 0.3);
      exc = Math.min(9.6, exc);
      if (!n) exc = 0;
      return Object.assign({}, DEFS.custom, {
        exc: Math.round(exc * 10) / 10, int: Math.round(int * 10) / 10, cyc: Math.round(7 + n * 0.3 + lift * 0.4), cap: n >= 36 ? 24 : 16,
        rel: Math.max(0.86, 0.93 - n * 0.0006), upkeep: 50 + n * 2,
        pieces: n, maxH, maxDrop, crests, turns, loops, tunnels,
      });
    }
    // Shortest way back to the station from the end of the track, dropping to ground on the way.
    autoFinishPlan(b) {
      if (b.done) return null;
      const e = this.trackEnd(b);
      const { W, H } = this;
      const goalX = b.x - 1, goalY = b.y;
      if (!this.trackTileOk(goalX, goalY) && !(e.x === goalX && e.y === goalY)) return null;
      const key = (x, y, d) => (y * W + x) * 4 + d;
      const prev = new Map();
      const start = key(e.x, e.y, e.dir);
      prev.set(start, -1);
      const q = [[e.x, e.y, e.dir]];
      let found = -1;
      for (let h = 0; h < q.length && found < 0; h++) {
        const [x, y, d] = q[h];
        if (q.length > 40000) break;
        const nx = x + DX4[d], ny = y + DY4[d];
        if (!this.trackTileOk(nx, ny)) continue;
        for (let t = 0; t < 3; t++) {
          const nd = t === 1 ? (d + 3) % 4 : t === 2 ? (d + 1) % 4 : d;
          const k = key(nx, ny, nd);
          if (prev.has(k)) continue;
          prev.set(k, key(x, y, d) * 4 + t);
          if (nx === goalX && ny === goalY) { if (nd === 0) { found = k; break; } continue; }
          q.push([nx, ny, nd]);
        }
      }
      if (found < 0) return null;
      const ts = [], tiles = new Set();
      for (let k = found; prev.get(k) !== -1; ) { const v = prev.get(k); ts.push(v % 4); tiles.add(Math.floor(k / 4)); k = Math.floor(v / 4); }
      ts.reverse();
      if (tiles.size !== ts.length) return null; // would cross itself
      if (ts.length < e.h) return null;
      const plan = ts.map((t, k) => ({ t, dh: k < e.h ? -1 : 0 }));
      let cost = 0; for (const pc of plan) cost += this.trackPieceCost(pc.dh, pc.t);
      return { plan, cost };
    }
    autoFinish(b) {
      const pl = this.autoFinishPlan(b);
      if (!pl) return 'blocked';
      if (this.cash < pl.cost) return 'cash';
      for (const pc of pl.plan) { const r = this.addTrack(b, pc.t, pc.dh); if (r !== 'ok') return r; }
      return 'ok';
    }

    refundOf(b) { return Math.floor((b.paid || DEFS[b.type].cost) * 0.5); }

    // ---------- network ----------
    rebuildLists() {
      this.listsDirty = false;
      this.rides = []; this.stalls = { food: [], drink: [], shop: [], toilet: [], aid: [], umbrella: [] };
      for (const b of this.buildings.values()) {
        const c = DEFS[b.type].cat;
        if (c === 'ride') this.rides.push(b);
        else if (this.stalls[c]) this.stalls[c].push(b);
      }
    }
    computeEntry(b) {
      const { W } = this;
      const cands = [];
      const cx = b.x + (b.w - 1) / 2;
      for (let x = b.x; x < b.x + b.w; x++) { cands.push([x, b.y + b.h, Math.abs(x - cx)]); }
      for (let y = b.y; y < b.y + b.h; y++) { cands.push([b.x - 1, y, 10 + Math.abs(y - b.y - b.h + 1)]); cands.push([b.x + b.w, y, 10 + Math.abs(y - b.y - b.h + 1)]); }
      for (let x = b.x; x < b.x + b.w; x++) { cands.push([x, b.y - 1, 20 + Math.abs(x - cx)]); }
      cands.sort((a, c) => a[2] - c[2]);
      for (const [x, y] of cands) if (this.inB(x, y) && this.path[y * W + x]) return y * W + x;
      return -1;
    }
    bfs(sources) {
      const { W, H, path } = this;
      const N = W * H;
      const f = new Uint16Array(N).fill(INF);
      const q = new Int32Array(N);
      let h = 0, t = 0;
      for (const s of sources) if (s >= 0 && path[s] && f[s] === INF) { f[s] = 0; q[t++] = s; }
      while (h < t) {
        const i = q[h++]; const d = f[i] + 1;
        const x = i % W;
        if (x > 0 && path[i - 1] && f[i - 1] === INF) { f[i - 1] = d; q[t++] = i - 1; }
        if (x < W - 1 && path[i + 1] && f[i + 1] === INF) { f[i + 1] = d; q[t++] = i + 1; }
        if (i >= W && path[i - W] && f[i - W] === INF) { f[i - W] = d; q[t++] = i - W; }
        if (i < N - W && path[i + W] && f[i + W] === INF) { f[i + W] = d; q[t++] = i + W; }
      }
      return f;
    }
    rebuildNetwork() {
      this.netDirty = false;
      if (this.listsDirty) this.rebuildLists();
      this.exitField = this.bfs([this.gate]);
      const benches = [];
      let pathTiles = 0;
      for (let i = 0; i < this.path.length; i++) if (this.path[i]) { pathTiles++; if (this.item[i] === 1) benches.push(i); }
      this.pathTiles = pathTiles;
      this.benchField = benches.length ? this.bfs(benches) : null;
      this.fields.clear();
      for (const b of this.buildings.values()) {
        const c = DEFS[b.type].cat;
        if (c === 'scenery') continue;
        b.entry = this.computeEntry(b);
        b.connected = b.entry >= 0 && this.exitField[b.entry] !== INF;
        if (b.entry >= 0) this.fields.set(b.id, this.bfs([b.entry]));
      }
      // move guests and staff that are off-path
      for (const a of this.guests) this.fixStranded(a);
      for (const a of this.staff) this.fixStranded(a);
    }
    fixStranded(a) {
      if (a.state !== 'walk' && a.state !== 'sit') return;
      const i = a.ty * this.W + a.tx;
      if (this.path[i]) return;
      for (let r = 1; r <= 4; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        const x = a.tx + dx, y = a.ty + dy;
        if (this.inB(x, y) && this.path[y * this.W + x]) { a.tx = a.px = x; a.ty = a.py = y; a.x = x + 0.5; a.y = y + 0.5; a.state = 'walk'; a.goal = GOAL_NONE; return; }
      }
      a.tx = a.px = this.gate % this.W; a.ty = a.py = this.H - 1; a.x = a.tx + 0.5; a.y = a.ty + 0.5; a.state = 'walk'; a.goal = GOAL_NONE;
    }
    rebuildBeauty() {
      this.beautyDirty = false;
      const { W, H } = this;
      const bf = this.beauty; bf.fill(0);
      const add = (cx, cy, val, rad) => {
        for (let y = Math.max(0, Math.floor(cy - rad)); y <= Math.min(H - 1, Math.ceil(cy + rad)); y++)
          for (let x = Math.max(0, Math.floor(cx - rad)); x <= Math.min(W - 1, Math.ceil(cx + rad)); x++) {
            const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
            if (d <= rad) bf[y * W + x] += val * (1 - d / (rad + 1));
          }
      };
      for (const b of this.buildings.values()) {
        const d = DEFS[b.type];
        if (d.cat === 'scenery') add(b.x + b.w / 2, b.y + b.h / 2, d.beauty, d.radius);
      }
      for (let i = 0; i < this.item.length; i++) if (this.item[i] === 3) add(i % W + 0.5, Math.floor(i / W) + 0.5, 1.5, 2);
      let total = 0;
      for (const b of this.buildings.values()) {
        const d = DEFS[b.type];
        if (d.cat === 'scenery') { total += d.beauty; continue; }
        if (d.cat !== 'ride') continue;
        let s = 0, n = 0;
        for (let y = b.y - 2; y < b.y + b.h + 2; y++) for (let x = b.x - 2; x < b.x + b.w + 2; x++) if (this.inB(x, y)) { s += bf[y * W + x]; n++; }
        b.excBonus = Math.min(1, (s / Math.max(1, n)) / 8);
      }
      this.beautyTotal = total;
    }
    rdef(b) { return b.cdef || DEFS[b.type]; }
    effExc(b) {
      const d = this.rdef(b);
      const age = (this.t - b.built) / YEAR_SECONDS;
      return d.exc * (1 + 0.15 * b.excBonus) * Math.max(0.55, 1 - age * 0.11);
    }
    rideValue(b) {
      // most a typical guest will pay for this ride
      const feeDamp = 1 - Math.min(0.4, this.entryFee / 90);
      return (this.effExc(b) * 1.6 + 1.6) * this.scn.wealth * feeDamp;
    }
    stallValue(b) {
      const d = DEFS[b.type];
      if (d.cat === 'toilet') return 1;
      if (d.cat === 'aid') return 3;
      return d.price * 1.6 * this.scn.wealth;
    }

    // ---------- guests ----------
    spawnGuest(atRandomPath) {
      const r = this.rand;
      const wealth = this.scn.wealth * (1 + (this.year - 1) * 0.08);
      const g = {
        id: this.nextGuestId++,
        name: FIRST[Math.floor(r() * FIRST.length)] + ' ' + LAST[Math.floor(r() * LAST.length)],
        x: 0, y: 0, tx: 0, ty: 0, px: 0, py: 0,
        ox: (r() - 0.5) * 0.56, oy: (r() - 0.5) * 0.5,
        state: 'walk', goal: GOAL_NONE, goalCat: '', wanderT: 0, failT: 0, stuckT: 0,
        hunger: r() * 35, thirst: r() * 35, toilet: r() * 30, energy: 70 + r() * 30,
        thrill: 30 + r() * 40, happy: 60 + r() * 25, nausea: 0,
        cash: Math.round((60 + r() * 120) * wealth), spent: 0, holding: 0, litterT: 0,
        tolMax: 2.5 + r() * 7.5, stay: 200 + r() * 240, age: 0,
        speed: 1.05 + r() * 0.35, rides: {}, ridesTaken: 0, queueT: 0, sitT: 0, sickT: 0,
        thought: '', thoughtT: 0,
        shirt: SHIRTS[Math.floor(r() * SHIRTS.length)], pants: r() < 0.5 ? '#3b4a6b' : (r() < 0.5 ? '#5b4636' : '#2d2d33'),
        skin: SKINS[Math.floor(r() * SKINS.length)], hair: HAIRS[Math.floor(r() * HAIRS.length)],
        kid: r() < 0.25, balloon: r() < 0.06 ? SHIRTS[Math.floor(r() * 9)] : null, phase: r() * 6.28,
      };
      if (g.kid) { g.tolMax = Math.min(g.tolMax, 5.5); g.speed *= 1.1; }
      if (atRandomPath) {
        const tiles = [];
        for (let i = 0; i < this.path.length; i++) if (this.path[i] && this.exitField && this.exitField[i] !== INF) tiles.push(i);
        const i = tiles.length ? tiles[Math.floor(r() * tiles.length)] : this.gate;
        g.tx = g.px = i % this.W; g.ty = g.py = Math.floor(i / this.W);
        g.age = r() * g.stay * 0.6;
      } else {
        g.tx = g.px = this.gate % this.W; g.ty = g.py = this.H - 1;
      }
      g.x = g.tx + 0.5 + g.ox; g.y = g.ty + 0.5 + g.oy;
      this.guests.push(g);
      return g;
    }
    admitGuest() {
      const g = this.spawnGuest(false);
      if (this.entryFee > 0) {
        if (g.cash < this.entryFee) { this.guests.pop(); return null; }
        g.cash -= this.entryFee; g.spent += this.entryFee;
        this.earn('entry', this.entryFee);
      }
      this.stats.visitors++;
      return g;
    }
    releaseGuest(g, b, thought) {
      g.state = 'walk'; g.goal = GOAL_NONE; g.wanderT = 0;
      const e = b && b.entry >= 0 ? b.entry : this.gate;
      g.tx = g.px = e % this.W; g.ty = g.py = Math.floor(e / this.W);
      if (g.x === 0 && g.y === 0) { g.x = g.tx + 0.5; g.y = g.ty + 0.5; }
      if (thought) this.think(g, thought);
    }
    removeGuest(g) {
      g.gone = true;
    }

    chooseGoal(g, i) {
      const r = this.rand;
      g.goal = GOAL_NONE; g.goalCat = '';
      const leaveSoon = g.age > g.stay || g.happy < 12 || g.energy < 6 || (g.cash < 1 && g.age > 60);
      if (leaveSoon) {
        if (g.happy < 12) this.think(g, 'angry');
        else if (g.cash < 1) this.think(g, 'broke');
        g.goal = GOAL_EXIT; return;
      }
      const distScale = this.services.has('maps') ? 22 : 12;
      const pickStall = (cat, thought) => {
        let best = null, bs = -1;
        for (const b of this.stalls[cat]) {
          if (!b.open || !b.connected) continue;
          const f = this.fields.get(b.id); if (!f) continue;
          const d = f[i]; if (d === INF) continue;
          if (b.price > g.cash) continue;
          const val = this.stallValue(b);
          if (b.price > val * 1.5) continue;
          const s = 1 / (1 + d / distScale) / (1 + b.queue.length / 6) * (b.price > val ? 0.5 : 1);
          if (s > bs) { bs = s; best = b; }
        }
        if (best) { g.goal = best.id; g.goalCat = cat; return true; }
        if (thought) this.think(g, thought);
        return false;
      };
      if (g.nausea > 60 && this.stalls.aid.length && pickStall('aid', null)) return;
      if (this.weather.rain && !g.umbrella && g.cash >= 8) { if (pickStall('umbrella', null)) return; }
      const needs = [];
      if (g.toilet > 62) needs.push(['toilet', g.toilet + 8, 'toilet']);
      if (g.hunger > 58) needs.push(['food', g.hunger, 'hungry']);
      if (g.thirst > 58) needs.push(['drink', g.thirst, 'thirsty']);
      needs.sort((a, b) => b[1] - a[1]);
      for (const [cat, , th] of needs) {
        if (pickStall(cat, null)) { if (r() < 0.25) this.think(g, th); return; }
        this.think(g, th);
        g.happy -= 1.5;
      }
      if (g.energy < 28 && this.benchField && this.benchField[i] !== INF) { g.goal = GOAL_BENCH; return; }
      if (g.energy < 28 && r() < 0.3) this.think(g, 'tired');
      // ride choice
      let best = [], tooPricey = 0, tooWild = 0, rained = 0;
      for (const b of this.rides) {
        if (!b.open || b.broken || !b.connected) continue;
        const f = this.fields.get(b.id); if (!f) continue;
        const d = f[i]; if (d === INF) continue;
        const def = this.rdef(b);
        if (def.int > g.tolMax + 0.6) { tooWild++; if (!g.sc) g.sc = {}; if (!g.sc[b.id]) { g.sc[b.id] = 1; b.mScared = (b.mScared || 0) + 1; } continue; }
        if (this.weather.rain && !def.covered && !def.wet && !(g.umbrella && r() < 0.25)) { rained++; continue; }
        if (b.price > g.cash) continue;
        const val = this.rideValue(b);
        if (b.price > val * 1.4) { tooPricey++; continue; }
        const exc = this.effExc(b);
        const n = g.rides[b.id] || 0;
        const fit = def.int < g.tolMax - 6 ? 0.6 : 1;
        let s = exc * fit / (1 + n * 1.6) / (1 + d / distScale) / (1 + b.queue.length / (def.cap * 2.5));
        if (this.weather.hot && def.wet) s *= 1.8;
        if (b.price > val) s *= 0.55;
        s *= 0.7 + r() * 0.6;
        best.push([s, b]);
      }
      if (best.length && g.thrill > 25) {
        best.sort((a, b) => b[0] - a[0]);
        const pick = best[Math.min(best.length - 1, r() < 0.65 ? 0 : (r() < 0.6 ? 1 : 2))][1];
        g.goal = pick.id; g.goalCat = 'ride';
        return;
      }
      if (rained && !best.length && r() < 0.5) this.think(g, 'rain');
      else if (tooPricey && r() < 0.5) { this.think(g, 'pricey'); g.happy -= 1; }
      else if (!best.length && tooWild && r() < 0.3) this.think(g, 'scared');
      else if (!best.length && this.rides.length === 0 && r() < 0.3) this.think(g, 'bored');
      if (g.happy > 70 && g.cash > 8 && r() < 0.15 && this.stalls.shop.length && pickStall('shop', null)) return;
      g.wanderT = 3 + r() * 5;
    }

    stepToward(a, i, field) {
      const { W, path } = this;
      const x = i % W, y = (i / W) | 0;
      const cur = field[i];
      let bx = -1, by = -1, n = 0;
      const tryN = (nx, ny) => {
        if (!this.inB(nx, ny)) return;
        const j = ny * W + nx;
        if (!path[j] || field[j] >= cur) return;
        n++;
        if (this.rand() * n < 1) { bx = nx; by = ny; }
      };
      tryN(x - 1, y); tryN(x + 1, y); tryN(x, y - 1); tryN(x, y + 1);
      if (bx < 0) return false;
      a.px = x; a.py = y; a.tx = bx; a.ty = by;
      return true;
    }
    wanderStep(a, i) {
      const { W, path } = this;
      const x = i % W, y = (i / W) | 0;
      const opts = [];
      const add = (nx, ny) => { if (this.inB(nx, ny) && path[ny * W + nx]) opts.push([nx, ny]); };
      add(x - 1, y); add(x + 1, y); add(x, y - 1); add(x, y + 1);
      if (!opts.length) return false;
      let choices = opts.filter(o => !(o[0] === a.px && o[1] === a.py));
      if (!choices.length) choices = opts;
      // keep walking straight more often than turning
      const sx = x - a.px, sy = y - a.py;
      const straight = choices.find(o => o[0] - x === sx && o[1] - y === sy);
      const c = straight && this.rand() < 0.55 ? straight : choices[Math.floor(this.rand() * choices.length)];
      a.px = x; a.py = y; a.tx = c[0]; a.ty = c[1];
      return true;
    }

    onGuestTile(g) {
      const W = this.W;
      const i = g.ty * W + g.tx;
      // litter habits
      if (g.holding) {
        g.litterT -= 1;
        if (this.hasBinNear(i)) { g.holding = 0; }
        else if (g.litterT <= 0) {
          if (this.litter[i] < 9) { this.litter[i]++; this.litterCount++; }
          g.holding = 0;
        }
      }
      const dirt = this.litter[i] + this.vomit[i] * 2;
      if (dirt >= 2) { g.happy -= 0.25 * Math.min(dirt, 8); if (dirt >= 3) this.think(g, 'litter'); }
      const be = this.beauty[i];
      if (be > 4) { g.happy += Math.min(1.2, be * 0.06); if (be > 10 && this.rand() < 0.03) this.think(g, 'pretty'); }
      if (this.crowd[i] > 8) { g.happy -= 0.3; if (this.rand() < 0.04) this.think(g, 'crowded'); }

      // arrived?
      if (g.goal > 0) {
        const b = this.buildings.get(g.goal);
        if (!b || !b.open || (b.broken && DEFS[b.type].cat === 'ride')) { g.goal = GOAL_NONE; }
        else if (i === b.entry) { this.arrive(g, b); return; }
      } else if (g.goal === GOAL_EXIT && i === this.gate) { this.removeGuest(g); return; }
      else if (g.goal === GOAL_BENCH && this.item[i] === 1) { g.state = 'sit'; g.sitT = 6 + this.rand() * 6; g.goal = GOAL_NONE; return; }

      if (g.goal === GOAL_NONE) {
        if (g.wanderT > 0) { this.wanderStep(g, i); return; }
        this.chooseGoal(g, i);
      }
      let field = null;
      if (g.goal > 0) field = this.fields.get(g.goal);
      else if (g.goal === GOAL_EXIT) field = this.exitField;
      else if (g.goal === GOAL_BENCH) field = this.benchField;
      if (field && field[i] !== INF && this.stepToward(g, i, field)) return;
      if (g.goal === GOAL_EXIT) {
        g.stuckT += 1;
        if (g.stuckT > 25) { this.removeGuest(g); return; }
      } else if (g.goal !== GOAL_NONE) { g.goal = GOAL_NONE; g.wanderT = 2 + this.rand() * 3; }
      if (!this.wanderStep(g, i)) { g.stuckT += 1; if (g.stuckT > 30) this.removeGuest(g); }
    }
    hasBinNear(i) {
      const { W, item } = this;
      if (item[i] === 2) return true;
      const x = i % W;
      return (x > 0 && item[i - 1] === 2) || (x < W - 1 && item[i + 1] === 2) || (i >= W && item[i - W] === 2) || (item[i + W] === 2);
    }
    arrive(g, b) {
      const d = this.rdef(b);
      if (b.price > g.cash) { g.goal = GOAL_NONE; g.wanderT = 2; this.think(g, 'broke'); return; }
      if (d.cat === 'ride') {
        const est = (b.queue.length / d.cap) * (d.cyc + 5);
        const patience = 50 + g.happy * 0.8;
        if (est > patience) { g.goal = GOAL_NONE; g.wanderT = 3; g.rides[b.id] = (g.rides[b.id] || 0) + 0.5; this.think(g, 'queue'); g.happy -= 2; return; }
      } else if (b.queue.length > 14) { g.goal = GOAL_NONE; g.wanderT = 2; this.think(g, 'queue'); return; }
      g.state = 'queue'; g.queueT = 0;
      b.queue.push(g);
    }
    queueSlot(b, k) {
      const e = b.entry;
      const ex = e % this.W, ey = (e / this.W) | 0;
      const col = k % 4, row = ((k / 4) | 0) % 5;
      return [ex + 0.18 + col * 0.21, ey + 0.14 + row * 0.18];
    }

    updateGuest(g, dt) {
      // needs drift
      g.age += dt;
      if (this.weather.rain && !g.umbrella && g.state !== 'sit') { g.happy = Math.max(0, g.happy - dt * 0.12); g.age += dt * 0.5; if (this.rand() < dt * 0.02) this.think(g, 'rain'); }
      g.hunger = Math.min(100, g.hunger + dt * 0.30);
      const hot = this.weather.hot;
      g.thirst = Math.min(100, g.thirst + dt * (hot ? 0.55 : 0.38));
      if (hot && g.state !== 'sit' && g.state !== 'ride') { g.happy = Math.max(0, g.happy - dt * 0.015); if (this.rand() < dt * 0.01) this.think(g, 'hot'); }
      g.toilet = Math.min(100, g.toilet + dt * 0.22);
      const tire = this.services.has('umbrellas') ? 0.075 : 0.1;
      if (g.state !== 'sit') g.energy = Math.max(0, g.energy - dt * tire);
      g.thrill = Math.min(100, g.thrill + dt * 0.45);
      if (g.nausea > 0) g.nausea = Math.max(0, g.nausea - dt * 0.5);
      let dh = 0;
      if (g.hunger > 75) dh -= (g.hunger - 75) * 0.012;
      if (g.thirst > 75) dh -= (g.thirst - 75) * 0.012;
      if (g.toilet > 80) dh -= (g.toilet - 80) * 0.03;
      if (g.energy < 25) dh -= (25 - g.energy) * 0.01;
      if (g.thrill > 85) dh -= 0.06;
      if (g.nausea > 50) dh -= 0.08;
      g.happy = Math.max(0, Math.min(100, g.happy + dh * dt));
      if (g.thoughtT > 0) g.thoughtT -= dt;
      if (g.toilet >= 100) { g.toilet = 0; g.happy -= 35; this.think(g, 'angry'); g.goal = GOAL_EXIT; }
      if (g.nausea > 72 && g.state === 'walk' && this.rand() < dt * 0.5) {
        const i = g.ty * this.W + g.tx;
        if (this.path[i] && this.vomit[i] < 3) { this.vomit[i]++; this.litterCount += 2; }
        g.nausea = 15; g.happy -= 8; g.state = 'sick'; g.sickT = 1.6; this.stats.vomits++;
        this.think(g, 'sick'); this.emit({ k: 'sick', x: g.x, y: g.y });
      }

      switch (g.state) {
        case 'walk': {
          if (g.wanderT > 0) g.wanderT -= dt;
          const tx = g.tx + 0.5 + g.ox, ty = g.ty + 0.5 + g.oy;
          const dx = tx - g.x, dy = ty - g.y;
          const dist = Math.hypot(dx, dy);
          const step = g.speed * dt * (g.energy < 20 ? 0.7 : 1);
          if (dist <= step) { g.x = tx; g.y = ty; this.onGuestTile(g); }
          else { g.x += dx / dist * step; g.y += dy / dist * step; }
          g.phase += dt * 9 * g.speed;
          break;
        }
        case 'queue': {
          g.queueT += dt;
          if (g.queueT > 40) { g.happy -= dt * 0.12; if (this.rand() < dt * 0.05) this.think(g, 'queue'); }
          break;
        }
        case 'sit': {
          g.energy = Math.min(100, g.energy + dt * 7);
          g.happy = Math.min(100, g.happy + dt * 0.3);
          g.sitT -= dt;
          if (g.sitT <= 0 || g.energy >= 98) { g.state = 'walk'; g.goal = GOAL_NONE; if (this.rand() < 0.3) this.think(g, 'rested'); }
          break;
        }
        case 'sick': {
          g.sickT -= dt;
          if (g.sickT <= 0) g.state = 'walk';
          break;
        }
      }
    }

    // ---------- rides & stalls ----------
    updateRide(b, dt) {
      const d = this.rdef(b);
      if (b.broken) {
        for (const g of b.queue) { g.queueT += dt; }
        if (b.queue.length && this.t - b.brokeAt > 6) {
          for (const g of b.queue) { this.releaseGuest(g, b, 'broken'); g.happy -= 6; g.wanderT = 2; }
          b.queue = [];
        }
        return;
      }
      if (!b.open) {
        if (b.queue.length) { for (const g of b.queue) this.releaseGuest(g, b, null); b.queue = []; }
      }
      if (b.phase === 'load') {
        b.loadT += dt;
        const loadTime = this.services.has("tickets") ? 2.5 : 4;
        if (b.queue.length && (b.queue.length >= d.cap || b.loadT >= loadTime)) {
          const n = Math.min(d.cap, b.queue.length);
          const boarding = b.queue.splice(0, n);
          for (const g of boarding) {
            if (g.cash < b.price) { this.releaseGuest(g, b, 'broke'); continue; }
            g.cash -= b.price; g.spent += b.price;
            this.earn('rides', b.price); b.income += b.price; b.totalIncome += b.price;
            g.state = 'ride';
            b.riders.push(g);
          }
          if (b.riders.length) { b.phase = 'run'; b.runT = 0; this.emit({ k: 'ride', id: b.id }); }
          b.loadT = 0;
        }
        if (!b.queue.length) b.loadT = Math.min(b.loadT, 2);
      } else {
        b.runT += dt;
        if (b.runT >= d.cyc) {
          const exc = this.effExc(b);
          for (const g of b.riders) {
            const over = d.int - g.tolMax;
            let joy = exc * 3.6 + 4;
            if (over > 0) { joy *= 0.55; g.nausea += over * 14 + d.int * 3; }
            else g.nausea += d.int * 2.2;
            if (d.int < g.tolMax - 6) joy *= 0.65;
            const n = g.rides[b.id] || 0;
            joy /= (1 + n * 0.5);
            g.happy = Math.min(100, g.happy + joy * 0.45);
            g.thrill = Math.max(0, g.thrill - exc * 11 - 12);
            g.energy = Math.max(0, g.energy - 2.5);
            g.rides[b.id] = n + 1; g.ridesTaken++;
            this.stats.rides++; b.riders_total++; b.monthRiders++;
            // what riders thought: 0 loved it, 1 fine, 2 too intense, 3 dull
            const dull = over <= 0 && (d.int < g.tolMax - 6 || exc < 3);
            const cooled = this.weather.hot && d.wet;
            if (cooled) { g.thirst = Math.max(0, g.thirst - 20); g.happy = Math.min(100, g.happy + 6); }
            const kind = over > 0 ? 2 : (dull && !cooled) ? 3 : exc > 6.5 ? 0 : 1;
            if (!b.mr) b.mr = [0, 0, 0, 0];
            b.mr[kind]++;
            this.releaseGuest(g, b, cooled && kind !== 2 ? 'cool' : kind === 2 ? (g.nausea > 55 ? 'woozy' : 'intense') : kind === 0 ? 'wow' : kind === 3 ? (this.rand() < 0.5 ? 'dull' : null) : (g.nausea > 55 ? 'woozy' : (this.rand() < 0.35 ? 'happy' : null)));
          }
          b.riders = [];
          b.phase = 'load'; b.loadT = 0;
          // breakdowns
          const age = (this.t - b.built) / YEAR_SECONDS;
          const sinceInsp = (this.t - b.lastInspect) / MONTH_SECONDS;
          const p = (1 - d.rel) * 0.45 * (1 + age * 0.8) * (sinceInsp < 1.5 ? 0.45 : 1);
          if (this.rand() < p) {
            b.broken = true; b.brokeAt = this.t;
            this.emit({ k: 'break', id: b.id, x: b.x + b.w / 2, y: b.y + b.h / 2 });
          }
        }
      }
      b.anim += dt * (b.phase === 'run' ? 1 : 0);
    }
    updateStall(b, dt) {
      const d = DEFS[b.type];
      if (!b.open) { if (b.queue.length) { for (const g of b.queue) this.releaseGuest(g, b, null); b.queue = []; } return; }
      for (const g of b.queue) g.queueT += dt;
      if (!b.queue.length) { b.serveT = 0; return; }
      b.serveT += dt;
      if (b.serveT < d.serve) return;
      b.serveT = 0;
      const g = b.queue.shift();
      if (g.cash < b.price) { this.releaseGuest(g, b, 'broke'); return; }
      if (b.price > 0) {
        g.cash -= b.price; g.spent += b.price; b.income += b.price; b.totalIncome += b.price;
        this.earn(d.cat === 'shop' ? 'shops' : 'food', b.price);
        this.emit({ k: 'pay', x: b.x + b.w / 2, y: b.y, v: b.price });
      }
      b.monthRiders++; b.riders_total++; this.stats.served++;
      let th = null;
      if (d.cat === 'food') { g.hunger = Math.max(0, g.hunger - d.fill); g.thirst = Math.min(100, g.thirst + 6); if (d.quench) g.thirst = Math.max(0, g.thirst - d.quench); g.holding = 1; g.litterT = 5 + this.rand() * 8; th = 'yum'; }
      else if (d.cat === 'drink') { g.thirst = Math.max(0, g.thirst - d.fill); g.toilet = Math.min(100, g.toilet + 14); g.holding = 2; g.litterT = 4 + this.rand() * 6; th = 'yum'; }
      else if (d.cat === 'toilet') { g.toilet = 0; th = 'relief'; }
      else if (d.cat === 'shop') { g.happy = Math.min(100, g.happy + d.joy); g.hat = true; th = 'happy'; }
      else if (d.cat === 'aid') { g.nausea = 0; g.happy = Math.min(100, g.happy + 8); th = 'rested'; }
      else if (d.cat === 'umbrella') { g.umbrella = true; g.happy = Math.min(100, g.happy + 4); th = 'dry'; }
      if (d.joy && d.cat !== 'shop') g.happy = Math.min(100, g.happy + d.joy);
      if (b.price > this.stallValue(b)) g.happy -= 3;
      this.releaseGuest(g, b, th);
    }

    // ---------- staff ----------
    hire(kind) {
      const s = STAFF[kind];
      if (!s || !this.unlocked.has('staff:' + kind)) return 'locked';
      if (this.cash < s.hire) return 'cash';
      this.spend('wages', s.hire);
      const gx = this.gate % this.W;
      const a = { id: this.nextStaffId++, kind, x: gx + 0.5, y: this.H - 0.5, tx: gx, ty: this.H - 1, px: gx, py: this.H - 1, state: 'walk', goal: GOAL_NONE, task: 0, busyT: 0, phase: 0, name: FIRST[Math.floor(this.rand() * FIRST.length)], wanderT: 0, worked: 0 };
      this.staff.push(a);
      return 'ok';
    }
    fire(kind) {
      for (let k = this.staff.length - 1; k >= 0; k--) if (this.staff[k].kind === kind) { this.staff.splice(k, 1); return true; }
      return false;
    }
    rebuildLitterField() {
      const src = [];
      for (let i = 0; i < this.litter.length; i++) if ((this.litter[i] || this.vomit[i]) && this.path[i]) src.push(i);
      this.litterField = src.length ? this.bfs(src) : null;
      this.litterCount = 0;
      for (const i of src) this.litterCount += this.litter[i] + this.vomit[i] * 2;
    }
    updateStaff(s, dt) {
      const speed = (this.services.has('training') ? 1.75 : 1.35);
      if (s.state === 'work') {
        s.busyT -= dt;
        if (s.busyT <= 0) {
          s.state = 'walk';
          const i = s.ty * this.W + s.tx;
          if (s.kind === 'cleaner') {
            if (this.vomit[i]) { this.vomit[i]--; this.litterCount -= 2; } else if (this.litter[i]) { this.litter[i]--; this.litterCount--; }
            s.worked++;
          } else if (s.kind === 'mechanic' && s.task) {
            const b = this.buildings.get(s.task);
            if (b) {
              if (b.broken) { b.broken = false; this.stats.repairs++; this.emit({ k: 'fixed', id: b.id, x: b.x + b.w / 2, y: b.y + b.h / 2 }); }
              b.lastInspect = this.t; b.mechanic = 0; s.worked++;
            }
            s.task = 0;
          }
        }
        return;
      }
      if (s.kind === 'entertainer') s.phase += dt * 6;
      const tx = s.tx + 0.5, ty = s.ty + 0.5;
      const dx = tx - s.x, dy = ty - s.y;
      const dist = Math.hypot(dx, dy);
      const step = speed * dt * (s.kind === 'entertainer' ? 0.6 : 1);
      s.phase += dt * 9;
      if (dist > step) { s.x += dx / dist * step; s.y += dy / dist * step; return; }
      s.x = tx; s.y = ty;
      const i = s.ty * this.W + s.tx;
      if (s.wanderT > 0) s.wanderT -= 1;
      if (s.kind === 'cleaner') {
        if (this.path[i] && (this.litter[i] || this.vomit[i])) { s.state = 'work'; s.busyT = this.services.has('training') ? 0.8 : 1.2; return; }
        const f = this.litterField;
        if (f && f[i] !== INF && f[i] < 40 && this.stepToward(s, i, f)) return;
        this.wanderStep(s, i) || this.fixStranded(s);
      } else if (s.kind === 'mechanic') {
        if (!s.task) this.assignMechanic(s, i);
        if (s.task) {
          const b = this.buildings.get(s.task);
          if (!b) { s.task = 0; }
          else if (i === b.entry) { s.state = 'work'; s.busyT = (b.broken ? 6 : 3) * (this.services.has('training') ? 0.65 : 1); return; }
          else {
            const f = this.fields.get(b.id);
            if (f && f[i] !== INF && this.stepToward(s, i, f)) return;
            b.mechanic = 0; s.task = 0;
          }
        }
        this.wanderStep(s, i) || this.fixStranded(s);
      } else {
        this.wanderStep(s, i) || this.fixStranded(s);
      }
    }
    assignMechanic(s, i) {
      let best = null, bd = INF;
      for (const b of this.rides) {
        if (!b.broken || b.mechanic) continue;
        const f = this.fields.get(b.id); if (!f || f[i] === INF) continue;
        if (f[i] < bd) { bd = f[i]; best = b; }
      }
      if (!best) {
        let oldest = MONTH_SECONDS * 1.2;
        for (const b of this.rides) {
          if (b.mechanic || b.broken) continue;
          const f = this.fields.get(b.id); if (!f || f[i] === INF) continue;
          const since = this.t - b.lastInspect;
          if (since > oldest) { oldest = since; best = b; }
        }
      }
      if (best) { best.mechanic = s.id; s.task = best.id; }
    }
    callRepair(b) {
      // paid emergency repair crew when no mechanic is around
      if (!b.broken) return 'ok';
      const cost = Math.round(DEFS[b.type].cost * 0.05 + 150);
      if (this.cash < cost) return 'cash';
      this.spend('upkeep', cost);
      b.broken = false; b.lastInspect = this.t; this.stats.repairs++;
      this.emit({ k: 'fixed', id: b.id, x: b.x + b.w / 2, y: b.y + b.h / 2 });
      return 'ok';
    }
    repairCost(b) { return Math.round(DEFS[b.type].cost * 0.05 + 150); }

    // ---------- shop / park ----------
    buyResearch(key) {
      let cost;
      if (key.startsWith('svc:')) { const s = SERVICES[key.slice(4)]; if (!s || this.services.has(key.slice(4))) return 'owned'; cost = s.cost; }
      else if (key.startsWith('staff:')) { const s = STAFF[key.slice(6)]; if (!s || this.unlocked.has(key)) return 'owned'; cost = s.research; }
      else { const d = DEFS[key]; if (!d || this.unlocked.has(key)) return 'owned'; cost = d.research; }
      if (this.cash < cost) return 'cash';
      this.spend('research', cost);
      if (key.startsWith('svc:')) this.services.add(key.slice(4)); else this.unlocked.add(key);
      this.emit({ k: 'research', key });
      return 'ok';
    }
    researchList() {
      const out = [];
      for (const k in DEFS) if (DEFS[k].research) out.push({ key: k, name: DEFS[k].name, cost: DEFS[k].research, cat: DEFS[k].cat, owned: this.unlocked.has(k), desc: DEFS[k].desc });
      for (const k in STAFF) if (STAFF[k].research) out.push({ key: 'staff:' + k, name: STAFF[k].name + 's', cost: STAFF[k].research, cat: 'staff', owned: this.unlocked.has('staff:' + k), desc: STAFF[k].desc });
      for (const k in SERVICES) out.push({ key: 'svc:' + k, name: SERVICES[k].name, cost: SERVICES[k].cost, cat: 'service', owned: this.services.has(k), desc: SERVICES[k].desc });
      out.sort((a, b) => a.cost - b.cost);
      return out;
    }
    runCampaign(key) {
      const c = CAMPAIGNS[key];
      if (!c) return 'bad';
      if (this.cash < c.cost) return 'cash';
      this.spend('marketing', c.cost);
      this.campaign = { boost: c.boost, until: Math.max(this.t, this.campaign.until) + c.months * MONTH_SECONDS, key };
      return 'ok';
    }
    maxLoan() { return 20000 + 10000 * (this.year - 1); }
    borrow(n) { n = Math.min(n, this.maxLoan() - this.loan); if (n <= 0) return 'max'; this.loan += n; this.cash += n; return 'ok'; }
    repay(n) { n = Math.min(n, this.loan, Math.max(0, this.cash)); if (n <= 0) return 'none'; this.loan -= n; this.cash -= n; return 'ok'; }

    parkValue() {
      let v = 0;
      for (const b of this.rides) if (b.open && b.connected) v += this.effExc(b);
      return v;
    }
    computeTarget() {
      const v = this.parkValue();
      let stalls = 0;
      for (const c in this.stalls) for (const b of this.stalls[c]) if (b.open && b.connected) stalls++;
      const rf = Math.max(0.3, Math.min(1.5, (this.rating - 200) / 450));
      const fair = 8 + v * 0.5;
      const e = this.entryFee;
      const ff = e === 0 ? 1.12 : e <= fair ? 1 : Math.max(0.05, 1 - (e - fair) / (fair * 1.5));
      const boost = this.t < this.campaign.until ? this.campaign.boost : 0;
      let base = v * 9 + Math.min(stalls, 20) * 4 + 8;
      if (this.scn.coasterFans) for (const b of this.rides) if (b.tt && b.done && b.open && b.connected) { const x = this.effExc(b); base += x * x * this.scn.coasterFans; }
      if (base > 500) base = 500 + Math.pow(base - 500, 0.85); // big parks need ever more to grow
      let target = base * rf * ff * (1 + boost);
      this.pathCapped = target > (this.pathTiles || 0) * 5;
      target = Math.min(target, (this.pathTiles || 0) * 5, 2500);
      this.targetGuests = target;
      return target;
    }
    ratingParts() {
      const n = this.guests.length;
      let sum = 0;
      for (const g of this.guests) sum += g.happy;
      this.avgHappy = n ? sum / n : 60;
      let rides = 0, exc = 0, broken = 0;
      for (const b of this.rides) { if (b.broken) broken++; if (b.open && b.connected) { rides++; exc += this.effExc(b); } }
      return { happy: 120 + this.avgHappy * 5.5, rides: Math.min(rides, 12) * 12, thrill: Math.min(exc, 80) * 1.2, litter: -Math.min(250, this.litterCount * (n > 0 ? 2.5 : 0.5)), broken: -broken * 35, nRides: rides, nBroken: broken };
    }
    computeRating() {
      const r = this.ratingParts();
      const t = r.happy + r.rides + r.thrill + r.litter + r.broken;
      return Math.max(0, Math.min(999, t));
    }

    monthEnd() {
      let wages = 0;
      for (const s of this.staff) wages += this.wageOf(s.kind);
      this.spend('wages', wages);
      let upkeep = 0;
      for (const b of this.buildings.values()) { upkeep += this.upkeepOf(b); b.lastMonthRiders = b.monthRiders; b.monthRiders = 0; b.lmr = b.mr || [0, 0, 0, 0]; b.mr = [0, 0, 0, 0]; b.lmScared = b.mScared || 0; b.mScared = 0; b.lastIncome = b.income; b.income = 0; }
      this.spend('upkeep', upkeep);
      if (this.loan > 0) this.spend('interest', Math.round(this.loan * 0.01));
      const f = this.fin;
      f.label = this.monthName + ' Y' + this.year;
      f.guests = this.guests.length; f.rating = Math.round(this.rating);
      this.history.push(f);
      if (this.history.length > 24) this.history.shift();
      this.fin = this.blankMonth();
      this.lastThoughts = this.thoughts; this.thoughts = {};
      this.beautyDirty = true; // ride ages shift excitement a little
      this.emit({ k: 'month' });
    }
    checkGoal() {
      const s = this.scn;
      if (s.sandbox || this.completed) return;
      if (this.guests.length >= s.goalGuests && this.rating >= s.goalRating && (!s.goalCoaster || this.bestCustomExc() >= s.goalCoaster)) {
        this.completed = true; this.completedAt = this.t;
        this.emit({ k: 'win' });
      } else if (!this.failed && this.t >= s.years * YEAR_SECONDS) {
        this.failed = true;
        this.emit({ k: 'fail' });
      }
    }
    tooIntenseShare(b) {
      const d = this.rdef(b); let n = 0;
      for (const g of this.guests) if (d.int > g.tolMax + 0.6) n++;
      return this.guests.length ? n / this.guests.length : 0;
    }
    bestCustomExc() { let m = 0; for (const b of this.rides) if (b.tt && b.done) m = Math.max(m, b.cdef.exc); return m; }
    deadlineText() {
      if (this.scn.sandbox) return 'No deadline';
      return 'End of Oct, Year ' + this.scn.years;
    }

    updateWeather() {
      const w = this.weather;
      const summer = [3, 4, 5].includes(this.month % MONTHS.length);
      if (w.hot && (!summer || w.rain || this.t > (w.hotUntil || 0))) { w.hot = false; w.heatCheck = this.t + 70 + this.rand() * 70; this.emit({ k: 'cool' }); }
      if (!w.hot && !w.rain && summer && this.scn.hot && this.t >= (w.heatCheck || 0)) {
        w.heatCheck = this.t + 20;
        if (this.rand() < this.scn.hot * 0.35) { w.hot = true; w.hotUntil = this.t + 50 + this.rand() * 60; this.emit({ k: 'heat' }); }
      }
      if (this.t < w.until) return;
      const r = this.rand;
      const wet = this.scn.rainy || 0; // rainy scenarios: shorter dry spells, longer showers
      if (w.rain) { w.rain = false; w.until = this.t + (140 + r() * 260) / (1 + 2 * wet); this.emit({ k: 'sun' }); }
      else {
        w.rain = true; w.until = this.t + (25 + r() * 35) * (1 + wet) * (this.scn.hot ? 0.6 : 1);
        // outdoor queues give up
        for (const b of this.rides) {
          if (DEFS[b.type].covered || DEFS[b.type].wet || !b.queue.length) continue;
          for (const g of b.queue) { if (g.umbrella && r() < 0.5) continue; this.releaseGuest(g, b, 'rain'); g.wanderT = 2; }
          b.queue = b.queue.filter(g => g.state === 'queue');
        }
        this.emit({ k: 'rain' });
      }
    }
    tick(dt) {
      if (this.listsDirty) this.rebuildLists();
      if (this.netDirty) this.rebuildNetwork();
      if (this.beautyDirty) this.rebuildBeauty();
      const prevMonth = this.month;
      this.t += dt;
      this.updateWeather();
      // crowd map
      const crowd = this.crowd; crowd.fill(0);
      for (const g of this.guests) if (g.state === 'walk') crowd[g.ty * this.W + g.tx]++;
      for (const g of this.guests) if (g.state !== 'ride' && g.state !== 'queue') this.updateGuest(g, dt);
      for (const b of this.rides) this.updateRide(b, dt);
      for (const c in this.stalls) for (const b of this.stalls[c]) this.updateStall(b, dt);
      // queued guests still get needs and shuffle into place
      for (const b of this.buildings.values()) {
        if (!b.queue.length) continue;
        for (let k = 0; k < b.queue.length; k++) {
          const g = b.queue[k];
          this.updateGuestQueued(g, dt);
          if (b.entry >= 0) {
            const [qx, qy] = this.queueSlot(b, k);
            const dx = qx - g.x, dy = qy - g.y, d = Math.hypot(dx, dy);
            const st = 1.2 * dt;
            if (d > st) { g.x += dx / d * st; g.y += dy / d * st; g.phase += dt * 8; } else { g.x = qx; g.y = qy; }
          }
        }
      }
      for (const b of this.rides) for (const g of b.riders) this.updateGuestQueued(g, dt);
      // remove guests who left
      let w = 0;
      for (let k = 0; k < this.guests.length; k++) { const g = this.guests[k]; if (!g.gone) this.guests[w++] = g; }
      this.guests.length = w;
      // staff
      this.litterFieldT -= dt;
      if (this.litterFieldT <= 0) { this.rebuildLitterField(); this.litterFieldT = 1.5; }
      for (const s of this.staff) this.updateStaff(s, dt);
      // entertainers cheer guests nearby
      this.secT += dt;
      if (this.secT >= 1) {
        this.secT -= 1;
        const ents = this.staff.filter(s => s.kind === 'entertainer');
        if (ents.length) for (const g of this.guests) {
          for (const e of ents) if (Math.abs(g.x - e.x) < 2.5 && Math.abs(g.y - e.y) < 2.5) { g.happy = Math.min(100, g.happy + 1.6); if (g.state === 'queue') g.queueT = Math.max(0, g.queueT - 2); if (this.rand() < 0.02) this.think(g, 'happy'); break; }
        }
        const target = this.computeRating();
        this.rating += (target - this.rating) * 0.04;
        this.computeTarget();
        this.stats.peakGuests = Math.max(this.stats.peakGuests, this.guests.length);
        // offline-earnings estimate: EMA of net income per game second (upkeep+wages amortized)
        let monthly = 0;
        for (const s of this.staff) monthly += this.wageOf(s.kind);
        for (const b of this.buildings.values()) monthly += this.upkeepOf(b);
        const net = (this.incomeAcc || 0) - monthly / MONTH_SECONDS;
        this.incomeAcc = 0;
        this.incomeRate += (net - this.incomeRate) * 0.01;
        this.checkGoal();
      }
      // arrivals
      const n = this.guests.length;
      const tgt = this.targetGuests;
      if (n < tgt) {
        this.spawnAcc += dt * Math.min(3 + tgt / 300, 0.15 + (tgt - n) / 35);
        while (this.spawnAcc >= 1) { this.spawnAcc -= 1; this.admitGuest(); }
      } else this.spawnAcc = 0;
      if (this.month !== prevMonth) this.monthEnd();
    }
    updateGuestQueued(g, dt) {
      g.age += dt * 0.5;
      g.hunger = Math.min(100, g.hunger + dt * 0.3);
      g.thirst = Math.min(100, g.thirst + dt * 0.38);
      g.toilet = Math.min(100, g.toilet + dt * 0.22);
      if (g.thoughtT > 0) g.thoughtT -= dt;
      if (g.state === 'queue' && g.queueT > 45) g.happy = Math.max(0, g.happy - dt * 0.1);
    }

    // ---------- save / load ----------
    // Guests are stored as compact arrays. Queuing or riding guests come back walking at that spot.
    packGuest(g) {
      const r1 = v => Math.round(v * 10) / 10;
      const ix = (arr, v) => Math.max(0, arr.indexOf(v));
      return [g.name, r1(g.x), r1(g.y), g.tx, g.ty, Math.round(g.hunger), Math.round(g.thirst), Math.round(g.toilet), Math.round(g.energy), Math.round(g.thrill), Math.round(g.happy), Math.round(g.nausea),
        Math.round(g.cash), Math.round(g.spent), r1(g.tolMax), Math.round(g.stay), Math.round(g.age), Math.round(g.speed * 100) / 100, g.ridesTaken,
        ix(SHIRTS, g.shirt), ix(PANTS, g.pants), ix(SKINS, g.skin), ix(HAIRS, g.hair), g.kid ? 1 : 0, g.balloon ? ix(SHIRTS, g.balloon) : -1, g.hat ? 1 : 0, g.holding || 0, r1(g.ox), r1(g.oy), g.goal === GOAL_EXIT ? 1 : 0, g.umbrella ? 1 : 0];
    }
    unpackGuest(a) {
      const g = this.spawnGuest(false);
      const [name, x, y, tx, ty, hunger, thirst, toilet, energy, thrill, happy, nausea, cash, spent, tolMax, stay, age, speed, ridesTaken, sh, pa, sk, ha, kid, bal, hat, holding, ox, oy, leaving, umb] = a;
      Object.assign(g, { name, x, y, tx, ty, px: tx, py: ty, hunger, thirst, toilet, energy, thrill, happy, nausea, cash, spent, tolMax, stay, age, speed, ridesTaken,
        shirt: SHIRTS[sh] || SHIRTS[0], pants: PANTS[pa] || PANTS[0], skin: SKINS[sk] || SKINS[0], hair: HAIRS[ha] || HAIRS[0], kid: !!kid, balloon: bal >= 0 ? SHIRTS[bal] : null, hat: !!hat, holding: holding || 0,
        ox: ox || 0, oy: oy || 0, goal: leaving ? GOAL_EXIT : GOAL_NONE, state: 'walk', umbrella: !!umb });
      if (!this.inB(g.tx, g.ty) || !this.path[g.ty * this.W + g.tx]) { g.tx = Math.floor(x); g.ty = Math.floor(y); g.px = g.tx; g.py = g.ty; }
      this.fixStranded(g);
      return g;
    }
    toSave() {
      const bs = [];
      for (const b of this.buildings.values()) bs.push([b.id, b.type, b.x, b.y, b.price, b.open ? 1 : 0, Math.round(b.built), b.broken ? 1 : 0, Math.round(b.lastInspect), Math.round(b.totalIncome), b.riders_total, b.natural ? 1 : 0, b.paid || 0, b.track ? b.track.map(pc => String.fromCharCode(48 + pc.t * 3 + pc.dh + 1)).join('') : 0].concat(b.mr || b.lmr || b.mScared || b.lmScared ? [(b.mr || [0, 0, 0, 0]).concat(b.lmr || [0, 0, 0, 0], [b.mScared || 0, b.lmScared || 0])] : []));
      return {
        v: SAVE_VERSION, scn: this.scn.id, savedAt: Date.now(),
        terrain: rleEncode(this.terrain), path: rleEncode(this.path), item: rleEncode(this.item),
        litter: rleEncode(this.litter), vomit: rleEncode(this.vomit),
        b: bs, nextId: this.nextId,
        staff: this.staff.map(s => [s.kind, s.tx, s.ty]),
        cash: Math.round(this.cash), loan: this.loan, fee: this.entryFee, t: this.t, rating: this.rating,
        unlocked: [...this.unlocked], services: [...this.services],
        fin: this.fin, history: this.history, campaign: this.campaign, stats: this.stats,
        thoughts: this.thoughts, lastThoughts: this.lastThoughts, weather: this.weather,
        completed: this.completed, failed: this.failed, completedAt: this.completedAt,
        guests: this.guests.length, incomeRate: this.incomeRate,
        gs: this.guests.map(g => this.packGuest(g)),
        owned: rleEncode(this.owned), landBought: this.landBought,
      };
    }
    static fromSave(o) {
      const p = new Park(o.scn, { blank: true });
      const N = p.W * p.H;
      p.terrain = rleDecode(o.terrain, N); p.path = rleDecode(o.path, N); p.item = rleDecode(o.item, N);
      p.litter = rleDecode(o.litter, N); p.vomit = rleDecode(o.vomit, N);
      if (o.owned) p.owned = rleDecode(o.owned, N); else p.owned.fill(1); // v1 saves owned everything
      p.landBought = o.landBought || 0;
      for (const a of o.b || []) {
        const [id, type, x, y, price, open, built, broken, lastInspect, totalIncome, rt, natural, paid] = a;
        if (!DEFS[type]) continue;
        p.nextId = id;
        const b = p.addBuilding(type, x, y, !!natural);
        if (DEFS[type].custom) { b.track = String(a[13] || '').split('').map(ch => { const v = ch.charCodeAt(0) - 48; return { t: Math.floor(v / 3), dh: (v % 3) - 1 }; }); b.openWhenDone = false; p.refreshTrack(b); b.openWhenDone = true; }
        if (Array.isArray(a[14]) && a[14].length >= 10) { const r = a[14]; b.mr = r.slice(0, 4); b.lmr = r.slice(4, 8); b.mScared = r[8]; b.lmScared = r[9]; }
        b.price = price; b.open = !!open; b.built = built; b.broken = !!broken; b.brokeAt = o.t || 0; b.lastInspect = lastInspect; b.totalIncome = totalIncome || 0; b.riders_total = rt || 0; b.paid = paid || 0;
      }
      p.nextId = Math.max(p.nextId, o.nextId || 1);
      p.cash = o.cash; p.loan = o.loan || 0; p.entryFee = o.fee ?? 6; p.t = o.t || 0; p.rating = o.rating ?? 500;
      p.unlocked = new Set(o.unlocked || []);
      for (const k in DEFS) if (!DEFS[k].research) p.unlocked.add(k);
      for (const k in STAFF) if (!STAFF[k].research) p.unlocked.add('staff:' + k);
      p.services = new Set(o.services || []);
      if (o.fin) p.fin = Object.assign(p.blankMonth(), o.fin);
      p.history = o.history || []; p.campaign = o.campaign || { boost: 0, until: 0 };
      p.stats = Object.assign(p.stats, o.stats || {});
      p.thoughts = o.thoughts || {}; p.lastThoughts = o.lastThoughts || {};
      if (o.weather) p.weather = Object.assign({ rain: false, until: 0 }, o.weather); else p.weather = { rain: false, until: p.t + 90 };
      p.completed = !!o.completed; p.failed = !!o.failed; p.completedAt = o.completedAt || 0;
      p.incomeRate = o.incomeRate || 0;
      p.rebuildLists(); p.rebuildNetwork(); p.rebuildBeauty(); p.rebuildLitterField();
      for (const [kind, x, y] of o.staff || []) {
        if (!STAFF[kind]) continue;
        p.staff.push({ id: p.nextStaffId++, kind, x: x + 0.5, y: y + 0.5, tx: x, ty: y, px: x, py: y, state: 'walk', goal: GOAL_NONE, task: 0, busyT: 0, phase: 0, name: FIRST[Math.floor(p.rand() * FIRST.length)], wanderT: 0, worked: 0 });
      }
      for (const s of p.staff) p.fixStranded(s);
      if (Array.isArray(o.gs)) {
        for (const a of o.gs) { try { p.unpackGuest(a); } catch (e) { /* skip a bad record */ } }
      } else { // saves before guests were stored individually
        const count = Math.min(o.guests || 0, 2500);
        for (let k = 0; k < count; k++) p.spawnGuest(true);
      }
      // guests already counted as scared off a ride stay counted
      for (const g of p.guests) for (const b of p.rides) if (p.rdef(b).int > g.tolMax + 0.6) { if (!g.sc) g.sc = {}; g.sc[b.id] = 1; }
      p.computeTarget();
      return p;
    }
  }

  const api = { Park, INF, ITEM, ITEM_KEYS, GOAL_EXIT, GOAL_BENCH, GOAL_NONE, YEAR_SECONDS, rleEncode, rleDecode, scenarioById, mulberry32, SAVE_VERSION };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PT_SIM = api;
})(this);
