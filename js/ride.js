// Park Tycoon — ride your own coaster: a front-seat view along the track, drawn in 3D on a 2D canvas.
// The first half (rideLine) is plain geometry and runs in node; the second half draws it.
(function (root) {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports;
  const { DEFS } = node ? require('./data.js') : root.PT_DATA;
  const TAU = Math.PI * 2;
  const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];
  const STEP = 0.62;   // height of one track step, in tiles
  const BASE = 0.35;   // the lowest rail sits this high
  const SUB = 10;      // samples per tile of track
  const LOOP_R = 1;

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  // the map has y pointing south, so "right" is up × forward
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

  /** Every tile the train passes, starting and ending in the middle of the station. */
  function rideTiles(b) {
    const st = [];
    for (let k = 0; k < b.w; k++) st.push({ x: b.x + k, y: b.y, din: 0, dout: 0, h0: 0, h1: 0, t: 0, dh: 0, st: true, E: 0 });
    const mid = Math.floor(b.w / 2);
    return st.slice(mid).concat(b.tt || [], st.slice(0, mid));
  }
  function point(t, f) {
    const cx = t.x + 0.5, cy = t.y + 0.5;
    const ex = cx - DX[t.din] / 2, ey = cy - DY[t.din] / 2, xx = cx + DX[t.dout] / 2, xy = cy + DY[t.dout] / 2;
    const z = BASE + (t.h0 + (t.h1 - t.h0) * f) * STEP;
    if (t.t === 3) { // a loop leans a little to one side so the way out misses the way in
      const a = f * TAU, along = f + Math.sin(a) * LOOP_R, side = 0.3 * Math.sin(a);
      return [ex + DX[t.din] * along - DY[t.din] * side, ey + DY[t.din] * along + DX[t.din] * side, z];
    }
    if (t.din === t.dout) return [ex + (xx - ex) * f, ey + (xy - ey) * f, z];
    const u = 1 - f;
    return [u * u * ex + 2 * u * f * cx + f * f * xx, u * u * ey + 2 * u * f * cy + f * f * xy, z];
  }
  function smooth(a, r, skip) {
    const out = a.slice();
    for (let i = 0; i < a.length; i++) {
      if (skip && skip[i]) continue;
      let s = 0, w = 0;
      for (let k = -r; k <= r; k++) {
        const j = clamp(i + k, 0, a.length - 1);
        if (skip && skip[j]) continue;
        const g = Math.exp(-2.5 * k * k / (r * r));
        s += a[j] * g; w += g;
      }
      out[i] = s / w;
    }
    return out;
  }

  /** The line the train follows: for each sample its place, heading, which way is up, speed and time. */
  function rideLine(b) {
    const tiles = rideTiles(b), P = [], tile = [], loop = [], lift = [];
    tiles.forEach((t, k) => {
      const n = t.t === 3 ? SUB * 6 : SUB;
      for (let i = 0; i < n; i++) { P.push(point(t, i / n)); tile.push(k); loop.push(t.t === 3); lift.push(t.t === 3 ? (1 - Math.cos(i / n * TAU)) * LOOP_R : 0); }
    });
    const lt = tiles[tiles.length - 1];
    P.push(point(lt, 1)); tile.push(tiles.length - 1); loop.push(false); lift.push(0);
    const N = P.length;
    const z = smooth(P.map((p) => p[2]), 7); // round off the tops and bottoms, then stand the loops on that
    for (let i = 0; i < N; i++) P[i][2] = z[i] + lift[i];

    const F = P.map((p, i) => { const a = P[Math.max(0, i - 1)], c = P[Math.min(N - 1, i + 1)]; return norm([c[0] - a[0], c[1] - a[1], c[2] - a[2]]); });
    const len = P.map((p, i) => (i ? Math.hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1], p[2] - P[i - 1][2]) : 0));
    // speed: a slow chain lift, then whatever the last drop gives
    let V = P.map((p, i) => {
      const t = tiles[tile[i]];
      if (t.st) return 1.3;
      if (t.dh > 0) return 1.5;
      const v = 1.3 + 1.45 * Math.sqrt(Math.max(0, t.E - (p[2] - BASE) / STEP));
      return loop[i] ? Math.max(3, v) : v;
    });
    V = smooth(V, 9);
    // lean into turns, more at speed
    let bank = P.map((p, i) => { const t = tiles[tile[i]]; return t.t === 2 ? 1 : t.t === 1 ? -1 : 0; });
    bank = smooth(bank.map((s, i) => s * clamp(0.1 + (V[i] - 1.3) * 0.17, 0.05, 0.8)), 10, loop);
    const U = P.map((p, i) => {
      const f = F[i];
      if (loop[i]) { // up points at the middle of the loop
        const t = tiles[tile[i]]; let k = i; while (k > 0 && tile[k - 1] === tile[i]) k--;
        const a = (i - k) / (SUB * 6) * TAU;
        const u = [-Math.sin(a) * DX[t.din], -Math.sin(a) * DY[t.din], Math.cos(a)], d = dot(u, f);
        return norm([u[0] - f[0] * d, u[1] - f[1] * d, u[2] - f[2] * d]);
      }
      const d = f[2], u = norm([-f[0] * d, -f[1] * d, 1 - f[2] * d]), r = cross(u, f), c = Math.cos(bank[i]), s = Math.sin(bank[i]);
      return norm([u[0] * c + r[0] * s, u[1] * c + r[1] * s, u[2] * c + r[2] * s]);
    });
    const T = [0];
    for (let i = 1; i < N; i++) T.push(T[i - 1] + len[i] / Math.max(0.6, (V[i] + V[i - 1]) / 2));
    let top = 0, drop = 0, high = P[0][2];
    for (let i = 0; i < N; i++) {
      top = Math.max(top, V[i]);
      if (P[i][2] > P[Math.max(0, i - 1)][2]) high = P[i][2];
      drop = Math.max(drop, high - P[i][2]);
    }
    return { P, F, U, V, T, tile, tiles, loop, total: T[N - 1], top, drop };
  }
  /** Where the train is after t seconds: a fractional sample number. */
  function sampleAt(line, t) {
    const T = line.T;
    let a = 0, b = T.length - 1;
    if (t <= 0) return 0;
    if (t >= T[b]) return b;
    while (b - a > 1) { const m = (a + b) >> 1; if (T[m] <= t) a = m; else b = m; }
    return a + (t - T[a]) / Math.max(1e-6, T[b] - T[a]);
  }
  const MPH = 11, FEET = 16; // what a tile a second and a tile of height are called on screen

  // A small ready-made park with a coaster in it, for the title screen. Never saved.
  const SAMPLE = [[0, 1, 6], [0, 0, 1], [1, 0, 1], [1, 0, 1], [0, -1, 6], [3, 0, 1], [0, 1, 3], [0, -1, 3], [2, 0, 1], [0, 0, 1], [2, 0, 1], [0, 0, 1], [0, 1, 2], [2, -1, 1], [1, -1, 1], [4, 0, 3], [0, 0, 1]];
  function samplePark(Park) {
    const p = new Park('sandbox');
    p.cash = 1e7;
    p.unlocked.add('custom');
    for (const k of ['wheel', 'swings', 'ship', 'tower']) p.unlocked.add(k);
    const gx = p.gate % p.W, sy = p.H - 14, sx = gx - 3;
    for (let y = sy - 12; y < p.H - 1; y++) for (let x = gx - 22; x < gx + 22; x++) {
      if (!p.inB(x, y)) continue;
      const i = p.idx(x, y);
      if (p.terrain[i] === 1) p.terrain[i] = 0;
      if (y > sy - 1 && p.occ[i] >= 0) p.bulldoze(x, y);
      else if (p.occ[i] >= 0 && (x + y * 3) % 4) p.bulldoze(x, y);
    }
    for (let y = sy + 2; y < p.H - 1; y++) p.placePath(gx, y);
    for (let x = gx - 16; x <= gx + 16; x++) { p.placePath(x, sy + 2); p.placePath(x, sy + 7); }
    for (const [type, x, y] of [['carousel', gx - 6, sy + 4], ['wheel', gx + 3, sy + 4], ['swings', gx + 9, sy + 4], ['burger', gx - 9, sy + 5], ['drinks', gx + 7, sy + 5], ['ship', gx - 14, sy + 4], ['tower', gx + 13, sy + 5], ['cups', gx - 5, sy + 8], ['toilets', gx + 4, sy + 8]]) p.build(type, x, y);
    p.build('custom', sx, sy);
    const b = [...p.buildings.values()].find((o) => o.type === 'custom');
    if (!b) return null;
    for (let y = sy - 12; y <= sy; y++) for (let x = gx - 20; x < gx + 20; x++) if (p.inB(x, y) && p.occ[p.idx(x, y)] >= 0 && p.occ[p.idx(x, y)] !== b.id) p.bulldoze(x, y);
    for (const [t, dh, n] of SAMPLE) for (let k = 0; k < n; k++) p.addTrack(b, t, dh);
    if (!b.done) p.autoFinish(b);
    if (!b.done) return null;
    for (let k = 0; k < 160; k++) { // trees around the track, never on it
      const a = k * 2.4, r = 4 + (k % 17), x = Math.round(gx + Math.cos(a) * r * 1.2), y = Math.round(sy - 5 + Math.sin(a) * r * 0.7);
      if (p.canBuild('tree', x, y) === 'ok') p.build(k % 3 ? 'tree' : k % 2 ? 'pine' : 'flowers', x, y);
    }
    p.rebuildNetwork();
    for (let k = 0; k < 900; k++) p.tick(0.1);
    p.events.length = 0;
    return { park: p, b };
  }

  const api = { rideTiles, rideLine, sampleAt, samplePark, STEP, BASE, MPH, FEET };
  if (node) { module.exports = api; return; }

  // ---------- drawing ----------
  const rgbOf = new Map();
  function rgb(col) {
    let v = rgbOf.get(col);
    if (!v) { const n = parseInt(col.slice(1), 16); v = [(n >> 16) & 255, (n >> 8) & 255, n & 255]; rgbOf.set(col, v); }
    return v;
  }
  const FAR = 26, NEAR = 0.07;

  class Rider {
    /** park, coaster, canvas; night 0..1; reduced: gentler view for people who ask for less motion */
    constructor(park, b, canvas, night, reduced) {
      this.p = park; this.b = b; this.cv = canvas; this.c = canvas.getContext('2d');
      this.line = rideLine(b); this.t = 0; this.night = night > 0.35 ? 1 : 0; this.reduced = reduced;
      this.sky = this.night ? ['#0d1330', '#3a3866'] : ['#3f9be8', '#cfeaf7'];
      this.fog = this.night ? [52, 50, 88] : [196, 226, 226];
      this.cache = new Map(); this.arms = 0; this.col = b.cdef && b.cdef.color || DEFS.custom.color;
      this.ground();
      this.resize();
    }
    resize() {
      const dpr = Math.min(2, root.devicePixelRatio || 1), w = root.innerWidth, h = root.innerHeight;
      this.w = w; this.h = h; this.cv.width = Math.round(w * dpr); this.cv.height = Math.round(h * dpr);
      this.c.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    /** The still things: worked out once. */
    ground() {
      const p = this.p, boxes = [];
      for (const o of p.buildings.values()) {
        if (o === this.b) continue;
        boxes.push(o);
      }
      this.things = boxes;
      this.hills = [];
      for (let k = 0; k <= 40; k++) this.hills.push(0.035 + 0.03 * Math.sin(k * 1.7) + 0.022 * Math.sin(k * 0.63 + 2));
      this.hills[40] = this.hills[0];
    }
    colour(col, depth, light) {
      const f = Math.round(clamp((depth - 5) / (FAR - 5), 0, 1) * 8), l = Math.round((light === undefined ? 1 : light) * 10);
      const key = col + f + '_' + l;
      let v = this.cache.get(key);
      if (!v) {
        const c = rgb(col), n = this.night ? 0.5 : 1, m = f / 8 * 0.85;
        const mix = (k) => Math.round(clamp(c[k] * n * l / 10, 0, 255) * (1 - m) + this.fog[k] * m);
        v = `rgb(${mix(0)},${mix(1)},${mix(2)})`;
        this.cache.set(key, v);
      }
      return v;
    }
    /** world to camera: right, up, ahead */
    cam(p) {
      const x = p[0] - this.o[0], y = p[1] - this.o[1], z = p[2] - this.o[2], R = this.R, U = this.U, F = this.F;
      return [x * R[0] + y * R[1] + z * R[2], x * U[0] + y * U[1] + z * U[2], x * F[0] + y * F[1] + z * F[2]];
    }
    sx(q) { return this.w / 2 + q[0] / q[2] * this.k; }
    sy(q) { return this.h * 0.5 - q[1] / q[2] * this.k; }
    /** A flat shape, cut where it passes behind the camera. Returns its screen path or null. */
    shape(pts) {
      const q = pts.map((p) => this.cam(p)), out = [];
      for (let i = 0; i < q.length; i++) {
        const a = q[i], b = q[(i + 1) % q.length];
        if (a[2] >= NEAR) out.push(a);
        if ((a[2] >= NEAR) !== (b[2] >= NEAR)) { const f = (NEAR - a[2]) / (b[2] - a[2]); out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, NEAR]); }
      }
      return out.length > 2 ? out : null;
    }
    fill(poly, col, seam) {
      const c = this.c;
      c.fillStyle = col; c.beginPath();
      poly.forEach((q, i) => (i ? c.lineTo(this.sx(q), this.sy(q)) : c.moveTo(this.sx(q), this.sy(q))));
      c.closePath();
      c.fill();
      if (seam) { c.strokeStyle = col; c.lineWidth = 1; c.stroke(); }
    }
    quad(pts, col, light, bias) {
      const poly = this.shape(pts); if (!poly) return;
      let d = 0; for (const q of poly) d += q[2];
      d /= poly.length;
      if (d > FAR) return;
      this.list.push([d + (bias || 0), 0, poly, this.colour(col, d, light)]);
    }
    bar(a, b, width, col, light, bias) {
      let p = this.cam(a), q = this.cam(b);
      if (p[2] < NEAR && q[2] < NEAR) return;
      if (p[2] < NEAR || q[2] < NEAR) {
        const f = (NEAR - p[2]) / (q[2] - p[2]), m = [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, NEAR];
        if (p[2] < NEAR) p = m; else q = m;
      }
      const d = (p[2] + q[2]) / 2;
      if (d > FAR) return;
      this.list.push([d + (bias || 0), 1, p, q, clamp(width / d * this.k, 0.6, 60), this.colour(col, d, light)]);
    }
    /** something drawn flat to the viewer: draw(c, x, y, size of one tile in pixels) */
    sprite(pos, draw) {
      const q = this.cam(pos);
      if (q[2] < 0.35 || q[2] > FAR || Math.abs(q[0]) > q[2] * 2 + 2) return;
      this.list.push([q[2], 2, q, draw]);
    }
    box(x0, y0, x1, y1, z0, z1, col, roof) {
      const o = this.o;
      if (o[1] > y1) this.quad([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], col, 1);
      if (o[1] < y0) this.quad([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], col, 0.72);
      if (o[0] > x1) this.quad([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], col, 0.86);
      if (o[0] < x0) this.quad([[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]], col, 0.8);
      if (roof) { // a pointed roof
        const m = [(x0 + x1) / 2, (y0 + y1) / 2, z1 + Math.min(x1 - x0, y1 - y0) * 0.35], e = 0.12;
        const A = [x0 - e, y0 - e, z1], B = [x1 + e, y0 - e, z1], C = [x1 + e, y1 + e, z1], D = [x0 - e, y1 + e, z1];
        this.quad([A, B, m], roof, 0.75, -0.2); this.quad([B, C, m], roof, 0.9, -0.2); this.quad([C, D, m], roof, 1, -0.2); this.quad([D, A, m], roof, 0.82, -0.2);
      } else if (o[2] > z1) this.quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], col, 1.12, -0.1);
    }
    ring(cx, cy, z, r, col, light, n) {
      const pts = [];
      for (let k = 0; k < (n || 12); k++) pts.push([cx + Math.cos(k / (n || 12) * TAU) * r, cy + Math.sin(k / (n || 12) * TAU) * r, z]);
      this.quad(pts, col, light);
    }

    building(o, now) {
      const d = DEFS[o.type], cx = o.x + o.w / 2, cy = o.y + o.h / 2, t = now / 1000;
      const near = Math.hypot(cx - this.o[0], cy - this.o[1]);
      if (near > FAR) return;
      const tree = (h, r, dark, light) => {
        this.sprite([cx, cy, 0], (c, x, y, s) => {
          c.fillStyle = this.colour('#6b4a2f', near); c.fillRect(x - s * 0.06, y - s * h * 0.45, s * 0.12, s * h * 0.45);
          c.fillStyle = this.colour(dark, near); c.beginPath(); c.arc(x, y - s * h * 0.68, s * r, 0, TAU); c.fill();
          c.fillStyle = this.colour(light, near); c.beginPath(); c.arc(x - s * r * 0.25, y - s * h * 0.76, s * r * 0.66, 0, TAU); c.fill();
        });
      };
      if (d.cat === 'scenery') {
        if (o.type === 'pine') {
          this.sprite([cx, cy, 0], (c, x, y, s) => {
            c.fillStyle = this.colour('#6b4a2f', near); c.fillRect(x - s * 0.05, y - s * 0.3, s * 0.1, s * 0.3);
            for (let k = 0; k < 3; k++) {
              c.fillStyle = this.colour(k % 2 ? '#2f7d4f' : '#286b45', near);
              const b = y - s * (0.22 + k * 0.42), w = s * (0.42 - k * 0.1);
              c.beginPath(); c.moveTo(x - w, b); c.lineTo(x + w, b); c.lineTo(x, b - s * 0.72); c.fill();
            }
          });
        } else if (o.type === 'flowers') {
          this.sprite([cx, cy, 0], (c, x, y, s) => {
            c.fillStyle = this.colour('#4c9a45', near); c.beginPath(); c.ellipse(x, y - s * 0.08, s * 0.4, s * 0.12, 0, 0, TAU); c.fill();
            for (let k = 0; k < 7; k++) { c.fillStyle = this.colour(['#ff6b8b', '#ffd66b', '#ffffff', '#c78bff'][k % 4], near); c.beginPath(); c.arc(x + s * (k - 3) * 0.11, y - s * (0.16 + (k % 3) * 0.06), s * 0.06, 0, TAU); c.fill(); }
          });
        } else if (o.type === 'hedge' || o.type === 'topiary') this.box(o.x + 0.05, o.y + 0.2, o.x + 0.95, o.y + 0.8, 0, o.type === 'hedge' ? 0.4 : 0.9, '#3f8a3f');
        else if (o.type === 'statue' || o.type === 'fountain') { this.box(cx - 0.35, cy - 0.35, cx + 0.35, cy + 0.35, 0, 0.35, '#c9c4b8'); this.box(cx - 0.13, cy - 0.13, cx + 0.13, cy + 0.13, 0.35, 1.3, o.type === 'statue' ? '#d8d2c4' : '#7cc7ee'); }
        else tree(1.7, 0.52, '#3f8f3a', '#5db052');
        return;
      }
      if (d.cat !== 'ride') { // stalls and huts, with their sign on top
        this.box(o.x + 0.15, o.y + 0.15, o.x + o.w - 0.15, o.y + o.h - 0.15, 0, 1.05, '#fff3df', d.color);
        const icon = root.PT_RENDER.STALL_ICON[d.icon];
        if (icon) this.sprite([cx, cy, 2.1], (c, x, y, s) => { const sp = root.PT_RENDER.emojiSprite(icon, 48), k = s * 0.95; c.drawImage(sp, x - k / 2, y - k / 2, k, k); });
        return;
      }
      const lively = o.phase === 'run' || !o.queue ? 1 : 0.25, spin = t * lively * 1.1 + o.id;
      this.ring(cx, cy, 0.06, Math.min(o.w, o.h) / 2, '#c9bfae', 1, 14);
      if (o.type === 'wheel') {
        const r = 2, hz = 2.35, q = (a, k) => [cx + Math.cos(a) * r * k, cy, hz + Math.sin(a) * r * k];
        for (const s of [-0.35, 0.35]) { this.bar([cx - 0.9, cy + s, 0], [cx, cy, hz], 0.09, '#8a93a3'); this.bar([cx + 0.9, cy + s, 0], [cx, cy, hz], 0.09, '#8a93a3'); }
        for (let k = 0; k < 16; k++) {
          const a = spin * 0.3 + k / 16 * TAU;
          this.bar(q(a, 1), q(a + TAU / 16, 1), 0.08, d.color);
          if (k % 2 === 0) { this.bar(q(a, 0), q(a, 1), 0.03, '#d9dde6'); this.sprite(q(a, 1), (c, x, y, s) => { c.fillStyle = this.colour(['#ff6b8b', '#ffd66b', '#5bc0eb', '#7ed67e'][(k / 2) % 4], near); c.beginPath(); c.arc(x, y + s * 0.12, s * 0.17, 0, TAU); c.fill(); }); }
        }
      } else if (o.type === 'tower' || o.type === 'drop' || o.type === 'pendulum') {
        const top = o.type === 'tower' ? 5.4 : 5, z = 0.6 + (top - 1.4) * (0.5 + 0.5 * Math.sin(t * 0.7 + o.id));
        this.box(cx - 0.18, cy - 0.18, cx + 0.18, cy + 0.18, 0, top, '#dfe4ec');
        this.box(cx - 0.55, cy - 0.55, cx + 0.55, cy + 0.55, z, z + 0.45, d.color);
      } else if (o.type === 'ship') {
        const a = Math.sin(t * 1.6 * lively + o.id) * 0.75, hz = 2.5, at = (l, u) => [cx + Math.sin(a) * u + Math.cos(a) * l, cy, hz - Math.cos(a) * u + Math.sin(a) * l];
        for (const s of [-1.2, 1.2]) this.bar([cx + s, cy, 0], [cx, cy, hz], 0.1, '#8a93a3');
        this.bar([cx, cy, hz], at(0, 1.6), 0.06, '#8a93a3');
        this.quad([at(-1.4, 1.3), at(1.4, 1.3), at(0.9, 1.95), at(-0.9, 1.95)], d.color, 1);
      } else if (o.type === 'woodie' || o.type === 'looper') {
        const q = (k) => { const a = k / 28 * TAU; return [cx + Math.cos(a) * (o.w / 2 - 0.5), cy + Math.sin(a) * (o.h / 2 - 0.5), 1.4 + Math.sin(a * 3) * 1 + Math.cos(a) * 0.5]; };
        for (let k = 0; k < 28; k++) { const a = q(k), b = q(k + 1); this.bar(a, b, 0.12, d.color); if (k % 2) this.bar([a[0], a[1], 0], a, 0.06, '#8a7a66'); }
      } else if (o.type === 'manor') this.box(o.x + 0.3, o.y + 0.3, o.x + o.w - 0.3, o.y + o.h - 0.3, 0, 2, '#6d6580', '#3f3850');
      else if (d.wet) {
        this.quad([[o.x + 0.2, o.y + 0.2, 0.1], [o.x + o.w - 0.2, o.y + 0.2, 0.1], [o.x + o.w - 0.2, o.y + o.h - 0.2, 0.1], [o.x + 0.2, o.y + o.h - 0.2, 0.1]], '#4fb7ea', 1);
        if (o.type !== 'splash') { this.box(o.x + 0.4, o.y + 0.4, o.x + 1.3, o.y + 1.3, 0, 2.4, d.color); this.bar([o.x + 1, o.y + 1, 2.4], [o.x + o.w - 0.8, o.y + o.h - 0.8, 0.2], 0.35, d.color); }
      } else { // carousel, cups, swings, bumper cars and karts: a striped tent over things going round
        const r = Math.min(o.w, o.h) / 2 - 0.15, z = o.type === 'swings' ? 2.5 : 1.35, n = 10, m = [cx, cy, z + 0.75];
        this.bar([cx, cy, 0], [cx, cy, z], 0.22, '#f4e3b8');
        for (let k = 0; k < n; k++) {
          const a = k / n * TAU + spin * 0.4, b = (k + 1) / n * TAU + spin * 0.4;
          this.quad([[cx + Math.cos(a) * r, cy + Math.sin(a) * r, z], [cx + Math.cos(b) * r, cy + Math.sin(b) * r, z], m], k % 2 ? '#fff6e6' : d.color, 1);
          if (k % 2) this.bar([cx + Math.cos(a) * r * 0.85, cy + Math.sin(a) * r * 0.85, z], [cx + Math.cos(a) * r * (o.type === 'swings' ? 1.1 : 0.85), cy + Math.sin(a) * r * (o.type === 'swings' ? 1.1 : 0.85), 0.5], 0.05, '#e9c46a');
        }
      }
    }

    track() {
      const L = this.line, n = L.P.length, half = 0.17, pt = (i, side, up) => {
        const p = L.P[i], u = L.U[i], r = L.right || (L.right = L.U.map((q, k) => cross(q, L.F[k]))), q = r[i];
        return [p[0] + q[0] * side + u[0] * up, p[1] + q[1] * side + u[1] * up, p[2] + q[2] * side + u[2] * up];
      };
      for (let i = 0; i < n - 1;) {
        const p = L.P[i], far = Math.hypot(p[0] - this.o[0], p[1] - this.o[1], p[2] - this.o[2]);
        const step = far < 6 ? 1 : far < 13 ? 2 : 5, j = Math.min(n - 1, i + step);
        if (far < FAR + 1) {
          const t = L.tiles[L.tile[i]];
          this.bar(pt(i, 0, -0.16), pt(j, 0, -0.16), 0.11, this.dark || (this.dark = this.deeper(this.col)), 1, 0.05);
          this.bar(pt(i, -half, 0), pt(j, -half, 0), 0.05, this.col, 1.1);
          this.bar(pt(i, half, 0), pt(j, half, 0), 0.05, this.col, 1.1);
          if (far < 13 && i % 2 === 0) this.bar(pt(i, -half, -0.02), pt(i, half, -0.02), 0.045, t.dh > 0 ? '#ffe066' : '#5b4a3a', 1, 0.03);
          if (t.t === 4 && !t.st) this.tunnel(i, j, t);
          else if (!L.loop[i] && i % 10 < step && p[2] > 0.5) {
            const w = 0.12 + p[2] * 0.09, f = L.F[i], h = Math.hypot(f[0], f[1]) || 1, rx = -f[1] / h, ry = f[0] / h;
            this.bar([p[0] + rx * w, p[1] + ry * w, 0], pt(i, 0, -0.2), 0.07, '#e6ebf2', 0.95, 0.1);
            this.bar([p[0] - rx * w, p[1] - ry * w, 0], pt(i, 0, -0.2), 0.07, '#e6ebf2', 0.85, 0.1);
          }
        }
        i = j;
      }
      // tall frames that hold up the loops
      for (const t of L.tiles) if (t.t === 3) {
        const top = BASE + t.h0 * STEP + LOOP_R * 2, x = t.x + 0.5, y = t.y + 0.5, ax = DY[t.din] ? 1 : 0, ay = DX[t.din] ? 1 : 0;
        for (const s of [-1, 1]) this.bar([x + ax * s * 1.1, y + ay * s * 1.1, 0], [x + ax * s * 0.35, y + ay * s * 0.35, top + 0.15], 0.1, '#e6ebf2', 0.9);
        this.bar([x - ax * 0.35, y - ay * 0.35, top + 0.15], [x + ax * 0.35, y + ay * 0.35, top + 0.15], 0.1, '#e6ebf2', 0.9);
      }
    }
    deeper(col) { const c = rgb(col).map((v) => Math.round(v * 0.55).toString(16).padStart(2, '0')); return '#' + c.join(''); }
    tunnel(i, j, t) {
      const L = this.line, arch = (k) => {
        const p = L.P[k], f = L.F[k], h = Math.hypot(f[0], f[1]) || 1, rx = -f[1] / h, ry = f[0] / h, out = [];
        for (let a = 0; a <= 6; a++) { const s = Math.cos(a / 6 * Math.PI) * 0.8, z = Math.sin(a / 6 * Math.PI) * 1.35; out.push([p[0] + rx * s, p[1] + ry * s, z]); }
        return out;
      };
      const a = arch(i), b = arch(j), lamp = Math.floor(i / 10) % 2 === 0 && i % 10 < 2;
      for (let k = 0; k < 6; k++) this.quad([a[k], a[k + 1], b[k + 1], b[k]], !this.inside ? '#5fa04c' : lamp ? '#ffd98a' : '#4a3b30', !this.inside ? 0.78 + k * 0.05 : lamp ? 1.15 : 0.75 + (k % 2) * 0.12, 0.15);
    }

    sceneSky() {
      const c = this.c, w = this.w, h = this.h, F = this.F, U = this.U, R = this.R, k = this.k;
      // the horizon is where the view direction is level: a + b·x + c·y = 0
      const b = R[2] / k, m = -U[2] / k, a = F[2], len = Math.hypot(b, m) || 1e-6;
      const ang = Math.atan2(m, b), off = -a / len; // screen direction that points up into the sky, and how far the line is
      c.save(); c.translate(w / 2, h / 2); c.rotate(ang);
      const D = Math.hypot(w, h);
      let g = c.createLinearGradient(off, 0, off + k * 0.9, 0);
      g.addColorStop(0, this.sky[1]); g.addColorStop(1, this.sky[0]);
      c.fillStyle = g; c.fillRect(-D * 40, -D, D * 80, D * 2);
      g = c.createLinearGradient(off, 0, off - k * 0.55, 0);
      g.addColorStop(0, this.night ? 'rgb(48,58,82)' : 'rgb(150,205,150)'); g.addColorStop(0.25, this.night ? 'rgb(48,80,54)' : 'rgb(112,192,96)'); g.addColorStop(1, this.night ? 'rgb(50,88,44)' : 'rgb(98,184,80)');
      this.groundFill = g;
      c.restore();
      const far = (dir) => { const q = [dir[0] * R[0] + dir[1] * R[1] + dir[2] * R[2], dir[0] * U[0] + dir[1] * U[1] + dir[2] * U[2], dir[0] * F[0] + dir[1] * F[1] + dir[2] * F[2]]; return q[2] > 0.05 ? [this.sx(q), this.sy(q), q[2]] : null; };
      // sun or moon, and clouds
      const sun = far(norm([0.6, -1, 0.75]));
      if (sun) { c.fillStyle = this.night ? '#f4f1da' : '#fff4c0'; c.beginPath(); c.arc(sun[0], sun[1], k * (this.night ? 0.05 : 0.08), 0, TAU); c.fill(); }
      for (let n = 0; n < 11; n++) {
        const q = far(norm([Math.cos(n * 2.4), Math.sin(n * 2.4), 0.22 + (n % 4) * 0.13])); if (!q) continue;
        c.fillStyle = this.night ? 'rgba(120,125,170,0.25)' : 'rgba(255,255,255,0.8)';
        const s = k * (0.06 + (n % 3) * 0.02), roll = Math.atan2(R[2], U[2]);
        c.save(); c.translate(q[0], q[1]); c.rotate(roll);
        c.beginPath(); c.ellipse(0, 0, s * 1.7, s * 0.4, 0, 0, TAU); c.ellipse(-s * 0.5, -s * 0.28, s * 0.65, s * 0.42, 0, 0, TAU); c.ellipse(s * 0.45, -s * 0.35, s * 0.75, s * 0.52, 0, 0, TAU); c.fill();
        c.restore();
      }
      // ground
      c.save(); c.translate(w / 2, h / 2); c.rotate(ang); c.fillStyle = this.groundFill; c.fillRect(off - D * 60, -D * 2, D * 60, D * 4); c.restore();
      // far hills
      c.fillStyle = this.night ? '#2b3358' : '#8fc4a4';
      for (let n = 0; n < 40; n++) {
        const a0 = n / 40 * TAU, a1 = (n + 1) / 40 * TAU;
        const q = [far([Math.cos(a0), Math.sin(a0), -0.004]), far([Math.cos(a0), Math.sin(a0), this.hills[n]]), far([Math.cos(a1), Math.sin(a1), this.hills[n + 1]]), far([Math.cos(a1), Math.sin(a1), -0.004])];
        if (q.some((v) => !v)) continue;
        c.beginPath(); q.forEach((v, i) => (i ? c.lineTo(v[0], v[1]) : c.moveTo(v[0], v[1]))); c.closePath(); c.fill();
      }
    }
    floor() {
      const p = this.p, ox = Math.floor(this.o[0]), oy = Math.floor(this.o[1]), F = this.F, rad = 17;
      for (let y = oy - rad; y <= oy + rad; y++) for (let x = ox - rad; x <= ox + rad; x++) {
        if (!p.inB(x, y)) continue;
        const dx = x + 0.5 - this.o[0], dy = y + 0.5 - this.o[1];
        if (dx * dx + dy * dy > rad * rad || dx * F[0] + dy * F[1] - this.o[2] * F[2] < -1.5) continue;
        const i = y * p.W + x, col = p.path[i] ? '#e2cd9c' : p.terrain[i] === 1 ? '#3f9fe0' : (x + y) % 2 && dx * dx + dy * dy < 100 ? '#74c463' : null;
        if (!col) continue;
        const poly = this.shape([[x, y, 0], [x + 1, y, 0], [x + 1, y + 1, 0], [x, y + 1, 0]]);
        if (poly) this.fill(poly, this.colour(col, Math.hypot(dx, dy, this.o[2]) * 1.25));
      }
    }
    people() {
      let n = 0;
      for (const g of this.p.guests) {
        if (g.state === 'ride' || n > 140) continue;
        const dx = g.x - this.o[0], dy = g.y - this.o[1], far = dx * dx + dy * dy;
        if (far > 190) continue;
        n++;
        const d = Math.sqrt(far), s0 = g.kid ? 0.75 : 1;
        this.sprite([g.x, g.y, 0], (c, x, y, s) => {
          s *= s0;
          c.fillStyle = this.colour('#3d4457', d); c.fillRect(x - s * 0.08, y - s * 0.2, s * 0.16, s * 0.2);
          c.fillStyle = this.colour(g.shirt, d); c.fillRect(x - s * 0.11, y - s * 0.44, s * 0.22, s * 0.26);
          c.fillStyle = this.colour(g.skin, d); c.beginPath(); c.arc(x, y - s * 0.53, s * 0.1, 0, TAU); c.fill();
        });
      }
    }
    /** the front of your own car, and your hands going up on the drops */
    car(slope, bank) {
      const c = this.c, w = this.w, h = this.h, s = Math.min(w, h * 1.25) * 0.5, x = w / 2 + bank * s * 0.12, y = h;
      const up = this.arms;
      c.lineCap = 'round';
      for (const side of [-1, 1]) {
        const x0 = x + side * s * 0.72, y0 = y + s * 0.1, x1 = x + side * s * (0.3 + up * 0.34), y1 = y - s * (0.2 + up * 0.62), mx = x + side * s * (0.62 + up * 0.12), my = y - s * (0.08 + up * 0.22);
        c.strokeStyle = this.night ? '#8d7466' : '#e8b793'; c.lineWidth = s * 0.1;
        c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo(mx, my, x1, y1); c.stroke();
        c.strokeStyle = this.night ? '#29406b' : '#3a78d6'; c.lineWidth = s * 0.15;
        c.beginPath(); c.moveTo(x0, y0); c.lineTo(x0 + (mx - x0) * 0.55, y0 + (my - y0) * 0.55); c.stroke();
        if (up > 0.4) { c.strokeStyle = this.night ? '#8d7466' : '#e8b793'; c.lineWidth = s * 0.032; for (let k = -1.5; k <= 1.5; k++) { c.beginPath(); c.moveTo(x1 + k * s * 0.025, y1); c.lineTo(x1 + k * s * 0.045, y1 - s * 0.11); c.stroke(); } }
      }
      const g = c.createLinearGradient(0, y - s * 0.3, 0, y);
      g.addColorStop(0, this.colour(this.col, 0, 1.2)); g.addColorStop(1, this.colour(this.col, 0, 0.55));
      c.fillStyle = g;
      c.beginPath(); c.moveTo(x - s * 0.52, y); c.bezierCurveTo(x - s * 0.46, y - s * 0.2, x - s * 0.25, y - s * 0.27, x, y - s * 0.27); c.bezierCurveTo(x + s * 0.25, y - s * 0.27, x + s * 0.46, y - s * 0.2, x + s * 0.52, y); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.28)'; c.beginPath(); c.ellipse(x - s * 0.1, y - s * 0.2, s * 0.2, s * 0.028, -0.06, 0, TAU); c.fill();
      c.strokeStyle = this.night ? '#6d7380' : '#d8dde6'; c.lineWidth = s * 0.05;
      c.beginPath(); c.moveTo(x - s * 0.44, y); c.quadraticCurveTo(x - s * 0.4, y - s * 0.13, x - s * 0.26, y - s * 0.13); c.lineTo(x + s * 0.26, y - s * 0.13); c.quadraticCurveTo(x + s * 0.4, y - s * 0.13, x + s * 0.44, y); c.stroke();
    }

    /** Move on by dt seconds and draw. Returns false when the train is back in the station. */
    frame(dt, now) {
      const L = this.line;
      this.t = Math.min(L.total, this.t + dt);
      const s = sampleAt(L, this.t), i = Math.floor(s), f = s - i, j = Math.min(L.P.length - 1, i + 1);
      const mix = (A) => [A[i][0] + (A[j][0] - A[i][0]) * f, A[i][1] + (A[j][1] - A[i][1]) * f, A[i][2] + (A[j][2] - A[i][2]) * f];
      const P = mix(L.P), up = norm(mix(L.U)), fw = norm(mix(L.F));
      // look a little way down the track, so the view turns before the car does
      this.inside = L.tiles[L.tile[i]].t === 4;
      const a = Math.min(L.P.length - 1, i + 9), lead = L.loop[i] || L.loop[a] ? fw : norm([fw[0] + L.F[a][0] * 0.8, fw[1] + L.F[a][1] * 0.8, fw[2] + L.F[a][2] * 0.8]);
      const tilt = L.loop[i] ? -0.1 : -0.1 - 0.45 * Math.max(0, fw[2]);
      this.F = norm([lead[0] + up[0] * tilt, lead[1] + up[1] * tilt, lead[2] + up[2] * tilt]);
      const d = dot(up, this.F);
      this.U = norm([up[0] - this.F[0] * d, up[1] - this.F[1] * d, up[2] - this.F[2] * d]);
      this.R = cross(this.U, this.F);
      this.o = [P[0] + up[0] * 0.44, P[1] + up[1] * 0.44, P[2] + up[2] * 0.44];
      const v = this.speed = L.V[i] + (L.V[j] - L.V[i]) * f;
      this.height = Math.max(0, P[2] - BASE);
      const wide = this.reduced ? 0 : clamp((v - 2) * 0.03, 0, 0.14);
      this.k = Math.max(this.w * 0.62, this.h * 0.62) * (1 - wide);
      this.arms += ((fw[2] < -0.28 || L.loop[i] ? 1 : 0) - this.arms) * Math.min(1, dt * 7);

      const c = this.c;
      this.sceneSky(); this.floor();
      this.list = [];
      for (const o of this.things) this.building(o, now);
      this.box(this.b.x, this.b.y + 0.95, this.b.x + this.b.w, this.b.y + 1.9, 0, 0.42, '#c9bfae');
      for (let k = 0; k <= this.b.w; k += 2) this.bar([this.b.x + k, this.b.y + 1.8, 0.4], [this.b.x + k, this.b.y + 1.8, 2.1], 0.09, '#f4e3b8');
      this.quad([[this.b.x - 0.2, this.b.y + 0.75, 2.05], [this.b.x + this.b.w + 0.2, this.b.y + 0.75, 2.05], [this.b.x + this.b.w + 0.2, this.b.y + 2, 2.35], [this.b.x - 0.2, this.b.y + 2, 2.35]], this.col, 0.9);
      this.people(); this.track();
      this.list.sort((p, q) => q[0] - p[0]);
      c.lineCap = 'round';
      for (const e of this.list) {
        if (e[1] === 0) this.fill(e[2], e[3], true);
        else if (e[1] === 1) { c.strokeStyle = e[5]; c.lineWidth = e[4]; c.beginPath(); c.moveTo(this.sx(e[2]), this.sy(e[2])); c.lineTo(this.sx(e[3]), this.sy(e[3])); c.stroke(); }
        else { // upright things stay upright in the world when the view rolls
          const q = e[2], x = this.sx(q), y = this.sy(q), roll = Math.atan2(this.R[2], this.U[2]);
          c.save(); c.translate(x, y); if (Math.abs(roll) > 0.02) c.rotate(roll); e[3](c, 0, 0, this.k / q[2]); c.restore();
        }
      }
      this.car(fw[2], up[0] * this.R[0] + up[1] * this.R[1]);
      return this.t < L.total;
    }
  }
  api.Rider = Rider;
  root.PT_RIDE = api;
})(typeof window !== 'undefined' ? window : globalThis);
