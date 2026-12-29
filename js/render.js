// Park Tycoon — canvas renderer. World units: 32 px per tile.
(function (root) {
  'use strict';
  const { DEFS } = root.PT_DATA;
  const T = 32;
  const TAU = Math.PI * 2;

  const emojiCache = new Map();
  function emojiSprite(ch, size) {
    const key = ch + size;
    let c = emojiCache.get(key);
    if (c) return c;
    c = document.createElement('canvas');
    c.width = c.height = Math.ceil(size * 1.3);
    const x = c.getContext('2d');
    x.font = size + 'px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(ch, c.width / 2, c.height / 2 + size * 0.06);
    emojiCache.set(key, c);
    return c;
  }
  const THOUGHT_EMOJI = { hot: '🥵', cool: '💦', hungry: '🍔', thirsty: '🥤', toilet: '🚻', tired: '😴', wow: '🤩', happy: '😊', sick: '🤢', woozy: '😵', pricey: '💸', queue: '⏳', broken: '🔧', litter: '🗑️', angry: '😠', bored: '😐', pretty: '🌸', broke: '👛', yum: '😋', relief: '😌', rested: '🙂', crowded: '😣', rain: '☔', dry: '☂️', scared: '😨', intense: '😱', dull: '🥱', lost: '❓' };
  const STALL_ICON = { burger: '🍔', cup: '🥤', cone: '🍦', pizza: '🍕', gift: '🎁', umbrella: '☂️', wc: '🚻', aid: '⛑️' };

  function hash(i) { i = (i ^ 61) ^ (i >>> 16); i = i + (i << 3); i = i ^ (i >>> 4); i = Math.imul(i, 0x27d4eb2d); i = i ^ (i >>> 15); return (i >>> 0) / 4294967296; }
  function shade(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    if (amt < 0) { r *= 1 + amt; g *= 1 + amt; b *= 1 + amt; } else { r += (255 - r) * amt; g += (255 - g) * amt; b += (255 - b) * amt; }
    return 'rgb(' + (r | 0) + ',' + (g | 0) + ',' + (b | 0) + ')';
  }
  function rr(c, x, y, w, h, r) { c.beginPath(); c.roundRect ? c.roundRect(x, y, w, h, r) : c.rect(x, y, w, h); }
  function ell(c, x, y, rx, ry) { c.beginPath(); c.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, TAU); }

  // ---------- custom coaster track ----------
  const DX4 = [1, 0, -1, 0], DY4 = [0, 1, 0, -1];
  const HZ = 9; // px per track height step
  const LOOP_R = 13;
  function trackPt(t, f) {
    const cx = (t.x + 0.5) * T, cy = (t.y + 0.5) * T;
    const ex = cx - DX4[t.din] * T / 2, ey = cy - DY4[t.din] * T / 2;
    const xx = cx + DX4[t.dout] * T / 2, xy = cy + DY4[t.dout] * T / 2;
    let px, py;
    if (t.t === 3) { // vertical loop: forward, up and over, back down
      const a = f * TAU, along = Math.sin(a) * LOOP_R * 0.9;
      px = ex + (xx - ex) * f + DX4[t.din] * along; py = ey + (xy - ey) * f + DY4[t.din] * along * 0.35;
      return [px, py, t.h0 * HZ + (1 - Math.cos(a)) * LOOP_R];
    }
    if (t.din === t.dout) { px = ex + (xx - ex) * f; py = ey + (xy - ey) * f; }
    else { const u = 1 - f; px = u * u * ex + 2 * u * f * cx + f * f * xx; py = u * u * ey + 2 * u * f * cy + f * f * xy; }
    return [px, py, (t.h0 + (t.h1 - t.h0) * f) * HZ];
  }
  // Full loop: track pieces, then the station row back to the start.
  function circuit(b) {
    if (b._circ && b._circV === b.tver) return b._circ;
    const tiles = (b.tt || []).slice();
    for (let k = 0; k < b.w; k++) tiles.push({ x: b.x + k, y: b.y, din: 0, dout: 0, h0: 0, h1: 0, t: 0, dh: 0, st: true });
    // time per tile: slow chain lifts, fast after drops
    const times = []; let E = 0, tot = 0;
    for (const t of tiles) {
      let dt;
      if (t.dh > 0) { dt = 1.6; E = Math.max(E, t.h1); }
      else { const v = 1 + 0.6 * Math.sqrt(Math.max(0, E - Math.min(t.h0, t.h1))); dt = 1 / v; }
      if (t.st) { dt = 1.2; E = 0; }
      times.push(tot); tot += dt;
    }
    times.push(tot);
    b._circ = { tiles, times, tot }; b._circV = b.tver;
    return b._circ;
  }
  function circPt(ci, s) {
    const n = ci.tiles.length;
    s = ((s % n) + n) % n;
    const k = Math.floor(s);
    return trackPt(ci.tiles[k], s - k);
  }
  function drawTrackTile(c, t) {
    const col = DEFS.custom.color;
    const hm = Math.max(t.h0, t.h1);
    const [mx, my, mh] = trackPt(t.t === 3 ? Object.assign({}, t, { t: 0 }) : t, 0.5);
    if (t.t === 4) { // tunnel mound
      const cx = (t.x + 0.5) * T, cy = (t.y + 0.5) * T;
      c.fillStyle = '#4f8a3f'; rr(c, t.x * T + 2, t.y * T + 3, T - 4, T - 6, 10); c.fill();
      c.fillStyle = '#5fa04c'; rr(c, t.x * T + 5, t.y * T + 5, T - 10, T - 14, 8); c.fill();
      c.fillStyle = '#2a2420';
      for (const d of [t.din, (t.dout + 2) % 4]) { // openings face the way in and out
        const ox = cx - DX4[d] * (T / 2 - 4), oy = cy - DY4[d] * (T / 2 - 4);
        ell(c, ox, oy, DX4[d] ? 3 : 8, DX4[d] ? 8 : 3.5); c.fill();
      }
      return;
    }
    const banked = (t.t === 1 || t.t === 2) && t.E - Math.min(t.h0, t.h1) >= 3;
    if (hm > 0) {
      c.strokeStyle = '#7d8794'; c.lineWidth = 2.2;
      c.beginPath(); c.moveTo(mx - 4, my + 2); c.lineTo(mx - 1, my - mh); c.moveTo(mx + 4, my + 2); c.lineTo(mx + 1, my - mh); c.stroke();
      if (mh > 20) { c.lineWidth = 1; c.beginPath(); c.moveTo(mx - 3, my - mh * 0.4); c.lineTo(mx + 3, my - mh * 0.7); c.stroke(); }
      c.fillStyle = '#5b6470'; c.fillRect(mx - 6, my, 12, 3);
    }
    const steps = t.t === 3 ? 24 : 4;
    if (t.t === 3) { // loop supports
      c.strokeStyle = '#7d8794'; c.lineWidth = 1.6;
      c.beginPath(); c.moveTo(mx - 6, my + 2); c.lineTo(mx, my - mh - LOOP_R * 2); c.lineTo(mx + 6, my + 2); c.stroke();
    } else {
      c.strokeStyle = t.dh > 0 ? '#3a3f48' : '#5a4632'; c.lineWidth = 1.5;
      for (let f = 0.15; f < 1; f += 0.35) {
        const [ax, ay, ah] = trackPt(t, f), [bx, by] = trackPt(t, Math.min(1, f + 0.05));
        const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1;
        c.beginPath(); c.moveTo(ax - dy / L * 5, ay - ah + dx / L * 5); c.lineTo(ax + dy / L * 5, ay - ah - dx / L * 5); c.stroke();
      }
    }
    c.lineCap = 'round';
    for (const [w, sc, off] of [[3.4, col, 0], [1, shade(col, 0.45), 1]]) {
      c.strokeStyle = sc; c.lineWidth = w;
      c.beginPath();
      for (let k = 0; k <= steps; k++) { const [x, y, h] = trackPt(t, k / steps); if (k === 0) c.moveTo(x, y - h - off); else c.lineTo(x, y - h - off); }
      c.stroke();
    }
    if (banked) { // fast turns lean in: a raised outer rail
      c.strokeStyle = shade(col, -0.3); c.lineWidth = 2;
      c.beginPath();
      for (let k = 0; k <= steps; k++) { const [x, y, h] = trackPt(t, k / steps); if (k === 0) c.moveTo(x, y - h - 4); else c.lineTo(x, y - h - 4); }
      c.stroke();
    }
    c.lineCap = 'butt';
    if (t.dh > 0) { // chain lift dashes
      c.strokeStyle = '#ffe066'; c.lineWidth = 1; c.setLineDash([2, 3]);
      const [ax, ay, ah] = trackPt(t, 0), [bx, by, bh] = trackPt(t, 1);
      c.beginPath(); c.moveTo(ax, ay - ah); c.lineTo(bx, by - bh); c.stroke(); c.setLineDash([]);
    }
  }
  function drawTrack(c, b, p) {
    const tt = b.tt || [];
    if (!tt.length) return;
    const onPath = (t) => p.path[t.y * p.W + t.x];
    // shadow
    c.strokeStyle = 'rgba(0,0,0,0.16)'; c.lineWidth = 7; c.lineCap = 'round';
    c.beginPath();
    for (let k = 0; k < tt.length; k++) { if (tt[k].t === 4) continue; const a0 = trackPt(tt[k], 0), a1 = trackPt(tt[k], 1); c.moveTo(a0[0], a0[1] + 3); c.lineTo(a1[0], a1[1] + 3); }
    c.stroke(); c.lineCap = 'butt';
    const order = tt.map((t, k) => k).sort((a, b2) => tt[a].y - tt[b2].y || a - b2);
    for (const k of order) {
      const t = tt[k];
      if (onPath(t)) continue; // tunnels stay hidden; raised track over paths is drawn above the guests
      drawTrackTile(c, t);
    }
  }
  function drawTrain(c, b) {
    const d = b.cdef;
    const running = b.phase === 'run';
    const prog = running ? Math.min(1, b.runT / d.cyc) : 0;
    const ci = circuit(b);
    const n = ci.tiles.length;
    let s = n; // parked in the station, nose at its exit
    if (running) {
      const tt = prog * ci.tot;
      let k = 0; while (k < n - 1 && ci.times[k + 1] < tt) k++;
      s = k + (tt - ci.times[k]) / Math.max(1e-6, ci.times[k + 1] - ci.times[k]);
    }
    const cars = d.cap > 16 ? 6 : 4;
    for (let k = cars - 1; k >= 0; k--) {
      const ss = s - 0.15 - k * 0.55;
      const tile = ci.tiles[Math.floor(((ss % n) + n) % n)];
      if (tile.t === 4) continue; // inside a tunnel
      const [px, py, hz] = circPt(ci, ss);
      c.fillStyle = 'rgba(0,0,0,0.18)'; ell(c, px, py + 3, 6, 3); c.fill();
      c.fillStyle = k === 0 ? '#2a2a33' : (k % 2 ? '#f2c14e' : '#3a8ee0');
      rr(c, px - 5.5, py - hz - 6, 11, 7, 2.5); c.fill();
      if (k * 4 < b.riders.length) riderDot(c, px - 2.2, py - hz - 7, riderCol(b, k * 4));
      if (k * 4 + 1 < b.riders.length) riderDot(c, px + 2.2, py - hz - 7, riderCol(b, k * 4 + 1));
    }
  }
  // Where the next piece goes while building.
  function drawTrackCursor(c, b, now) {
    const tt = b.tt || [];
    const l = tt[tt.length - 1];
    const x = l ? l.x : b.x + b.w - 1, y = l ? l.y : b.y, dir = l ? l.dout : 0, h = l ? l.h1 : 0;
    const nx = x + DX4[dir], ny = y + DY4[dir];
    const pulse = 0.5 + 0.5 * Math.sin(now * 0.006);
    c.fillStyle = `rgba(255,224,102,${0.25 + 0.25 * pulse})`; c.fillRect(nx * T, ny * T, T, T);
    c.strokeStyle = '#ffe066'; c.lineWidth = 2; c.strokeRect(nx * T + 1, ny * T + 1, T - 2, T - 2);
    const ax = (nx + 0.5) * T, ay = (ny + 0.5) * T - h * HZ;
    c.save(); c.translate(ax, ay); c.rotate(dir * Math.PI / 2);
    c.fillStyle = '#fff'; c.beginPath(); c.moveTo(9, 0); c.lineTo(-5, -7); c.lineTo(-5, 7); c.closePath(); c.fill();
    c.restore();
    // goal marker: the tile left of the station
    const gx = (b.x - 1) * T, gy = b.y * T;
    c.strokeStyle = `rgba(120,255,140,${0.5 + 0.4 * pulse})`; c.setLineDash([4, 3]); c.strokeRect(gx + 2, gy + 2, T - 4, T - 4); c.setLineDash([]);
    if (h > 0) { c.fillStyle = '#fff'; c.font = 'bold 10px sans-serif'; c.textAlign = 'center'; c.fillText('▲' + h, ax, ay - 12); }
  }

  // ---------- scenery (also used for thumbnails) ----------
  function drawScenery(c, type, x0, y0, seed) {
    const s = seed || 0.5;
    const cx = x0 + T / 2, cy = y0 + T / 2;
    switch (type) {
      case 'tree': {
        c.fillStyle = 'rgba(0,0,0,0.18)'; ell(c, cx + 3, cy + 9, 12, 5); c.fill();
        c.fillStyle = '#7a5030'; c.fillRect(cx - 2, cy, 4, 10);
        const g = ['#3f8f3a', '#4ea446', '#62b955'];
        const bx = cx + (s - 0.5) * 4;
        c.fillStyle = g[0]; ell(c, bx, cy - 4, 12, 11); c.fill();
        c.fillStyle = g[1]; ell(c, bx - 3, cy - 7, 9, 8); c.fill();
        c.fillStyle = g[2]; ell(c, bx - 5, cy - 10, 4.5, 4); c.fill();
        break;
      }
      case 'pine': {
        c.fillStyle = 'rgba(0,0,0,0.18)'; ell(c, cx + 3, cy + 10, 9, 4); c.fill();
        c.fillStyle = '#6b4428'; c.fillRect(cx - 2, cy + 3, 4, 8);
        const greens = ['#2e6f3e', '#367d47', '#3f8c50'];
        for (let k = 0; k < 3; k++) {
          c.fillStyle = greens[k];
          c.beginPath(); const yy = cy + 6 - k * 8; const w = 12 - k * 3;
          c.moveTo(cx - w, yy); c.lineTo(cx + w, yy); c.lineTo(cx, yy - 13); c.closePath(); c.fill();
        }
        break;
      }
      case 'palm': {
        c.fillStyle = 'rgba(0,0,0,0.18)'; ell(c, cx + 3, cy + 10, 9, 4); c.fill();
        c.strokeStyle = '#9a7144'; c.lineWidth = 3.5; c.beginPath(); c.moveTo(cx, cy + 10); c.quadraticCurveTo(cx + 5, cy, cx + 2, cy - 12); c.stroke();
        c.fillStyle = '#3d9a4a';
        for (let k = 0; k < 6; k++) { const a = k / 6 * TAU + s; c.beginPath(); c.ellipse(cx + 2 + Math.cos(a) * 7, cy - 12 + Math.sin(a) * 4, 8, 2.6, a, 0, TAU); c.fill(); }
        c.fillStyle = '#6a4a2a'; ell(c, cx + 2, cy - 11, 2.5, 2.5); c.fill();
        break;
      }
      case 'flowers': {
        c.fillStyle = '#7a5a3a'; rr(c, x0 + 4, y0 + 6, T - 8, T - 10, 6); c.fill();
        c.fillStyle = '#4f9a44'; rr(c, x0 + 5, y0 + 7, T - 10, T - 12, 5); c.fill();
        const cols = ['#ff5c7a', '#ffd23f', '#ffffff', '#b46bff', '#ff8a3d'];
        for (let k = 0; k < 9; k++) {
          const fx = x0 + 8 + hash(k * 7 + s * 99) * (T - 16), fy = y0 + 10 + hash(k * 13 + s * 37) * (T - 18);
          c.fillStyle = cols[(k + Math.floor(s * 5)) % cols.length]; ell(c, fx, fy, 2.4, 2.4); c.fill();
        }
        break;
      }
      case 'hedge': {
        c.fillStyle = 'rgba(0,0,0,0.15)'; rr(c, x0 + 2, y0 + 10, T - 2, T - 10, 5); c.fill();
        c.fillStyle = '#2f7a36'; rr(c, x0 + 1, y0 + 6, T - 2, T - 10, 6); c.fill();
        c.fillStyle = '#3d9445'; rr(c, x0 + 3, y0 + 7, T - 6, 7, 4); c.fill();
        break;
      }
      case 'statue': {
        c.fillStyle = 'rgba(0,0,0,0.2)'; ell(c, cx + 3, cy + 10, 10, 4); c.fill();
        c.fillStyle = '#9a9aa4'; c.fillRect(cx - 8, cy + 2, 16, 9);
        c.fillStyle = '#b8b8c2'; c.fillRect(cx - 6, cy - 2, 12, 5);
        c.fillStyle = '#c9c9d3'; c.fillRect(cx - 3, cy - 14, 6, 13); ell(c, cx, cy - 16, 3.5, 3.5); c.fill();
        c.fillRect(cx + 2, cy - 18, 2, 9);
        break;
      }
      case 'topiary': {
        c.fillStyle = 'rgba(0,0,0,0.18)'; ell(c, cx + 3, cy + 10, 10, 4); c.fill();
        c.fillStyle = '#8a5a3a'; c.fillRect(cx - 6, cy + 4, 12, 7);
        c.fillStyle = '#3a8c42'; ell(c, cx, cy - 2, 8, 7); c.fill(); ell(c, cx + 5, cy - 10, 4.5, 4.5); c.fill();
        ell(c, cx + 3, cy - 17, 1.8, 5); c.fill(); ell(c, cx + 7, cy - 17, 1.8, 5); c.fill();
        break;
      }
      case 'fountain': {
        const fx = x0 + T, fy = y0 + T;
        c.fillStyle = 'rgba(0,0,0,0.18)'; ell(c, fx + 3, fy + 6, 27, 20); c.fill();
        c.fillStyle = '#b9b2a4'; ell(c, fx, fy + 2, 27, 21); c.fill();
        c.fillStyle = '#4fa8e8'; ell(c, fx, fy + 1, 22, 16); c.fill();
        c.fillStyle = '#7cc4f5'; ell(c, fx - 5, fy - 3, 9, 5); c.fill();
        c.fillStyle = '#c9c2b4'; ell(c, fx, fy - 2, 6, 5); c.fill(); c.fillRect(fx - 2.5, fy - 12, 5, 10);
        break;
      }
    }
  }

  function drawPathItem(c, kind, x0, y0) {
    if (kind === 1) { // bench
      c.fillStyle = 'rgba(0,0,0,0.2)'; c.fillRect(x0 + 6, y0 + 6, 21, 5);
      c.fillStyle = '#8b5a33'; c.fillRect(x0 + 5, y0 + 2, 22, 3); c.fillRect(x0 + 5, y0 + 6, 22, 3);
      c.fillStyle = '#4a4a50'; c.fillRect(x0 + 6, y0 + 9, 2, 3); c.fillRect(x0 + 24, y0 + 9, 2, 3);
    } else if (kind === 2) { // bin
      c.fillStyle = 'rgba(0,0,0,0.2)'; ell(c, x0 + 28, y0 + 29, 4, 2); c.fill();
      c.fillStyle = '#2f8a4f'; rr(c, x0 + 23, y0 + 20, 8, 9, 2); c.fill();
      c.fillStyle = '#3fb067'; c.fillRect(x0 + 22, y0 + 19, 10, 3);
    } else if (kind === 3) { // lamp
      c.fillStyle = 'rgba(0,0,0,0.2)'; ell(c, x0 + 5, y0 + 29, 3, 1.5); c.fill();
      c.fillStyle = '#3a3a44'; c.fillRect(x0 + 3.5, y0 + 13, 2.5, 16);
      c.fillStyle = '#ffe9a6'; ell(c, x0 + 4.7, y0 + 12, 3.5, 3.5); c.fill();
    }
  }

  // ---------- rides & stalls ----------
  function pad(c, x0, y0, w, h, col) {
    c.fillStyle = 'rgba(0,0,0,0.12)'; rr(c, x0 + 2, y0 + 4, w - 2, h - 2, 8); c.fill();
    c.fillStyle = '#cfc7b8'; rr(c, x0 + 1, y0 + 1, w - 2, h - 2, 8); c.fill();
    c.strokeStyle = col; c.lineWidth = 2; rr(c, x0 + 3, y0 + 3, w - 6, h - 6, 6); c.stroke();
  }
  function riderDot(c, x, y, col) { c.fillStyle = col || '#f6d3b3'; ell(c, x, y, 2.2, 2.2); c.fill(); }
  function riderCol(b, k) { const g = b.riders[k]; return g ? g.shirt : null; }

  function drawRide(c, b, now, ghost) {
    const d = b.cdef || DEFS[b.type];
    const x0 = b.x * T, y0 = b.y * T, w = b.w * T, h = b.h * T;
    const cx = x0 + w / 2, cy = y0 + h / 2;
    const a = b.anim || 0;
    const running = b.phase === 'run';
    const prog = running ? Math.min(1, b.runT / d.cyc) : 0;
    const ramp = running ? Math.min(1, prog * 6, (1 - prog) * 6) : 0;
    const col = d.color;
    switch (b.type) {
      case 'carousel': {
        pad(c, x0, y0, w, h, col);
        const r = w * 0.42;
        c.fillStyle = '#a8443f'; ell(c, cx, cy + 6, r, r * 0.8); c.fill();
        c.fillStyle = '#f3e6cf'; ell(c, cx, cy + 3, r, r * 0.8); c.fill();
        const rot = a * 1.6;
        for (let k = 0; k < 8; k++) {
          const ang = rot + k / 8 * TAU;
          const hx = cx + Math.cos(ang) * r * 0.75, hy = cy + 3 + Math.sin(ang) * r * 0.6;
          const bob = Math.sin(now * 0.004 * (running ? 3 : 0) + k) * 2;
          c.strokeStyle = '#d4af37'; c.lineWidth = 1; c.beginPath(); c.moveTo(hx, hy - 14); c.lineTo(hx, hy + 2); c.stroke();
          c.fillStyle = k % 2 ? '#fff' : '#ffd6a0'; ell(c, hx, hy - 2 + bob, 5, 3); c.fill();
          if (k < b.riders.length / 2) riderDot(c, hx, hy - 6 + bob, riderCol(b, k));
        }
        // canopy
        const cr = r * 0.62;
        for (let k = 0; k < 12; k++) {
          c.fillStyle = k % 2 ? col : '#fff6e8';
          c.beginPath(); c.moveTo(cx, cy - 20);
          c.ellipse(cx, cy - 10, cr, cr * 0.55, 0, rot * 0.5 + k / 12 * TAU, rot * 0.5 + (k + 1) / 12 * TAU); c.closePath(); c.fill();
        }
        c.fillStyle = '#d4af37'; ell(c, cx, cy - 21, 3, 3); c.fill();
        break;
      }
      case 'cups': {
        pad(c, x0, y0, w, h, col);
        const r = w * 0.43;
        c.fillStyle = '#e9d9ff'; ell(c, cx, cy + 2, r, r * 0.82); c.fill();
        c.strokeStyle = '#b79be0'; c.lineWidth = 2; ell(c, cx, cy + 2, r * 0.9, r * 0.74); c.stroke();
        const cols = ['#ff6b8b', '#ffd24a', '#5ed1a5', '#6ab7ff', '#c084fc', '#ff9f5a'];
        for (let k = 0; k < 6; k++) {
          const ang = a * 1.2 + k / 6 * TAU;
          const px = cx + Math.cos(ang) * r * 0.58, py = cy + 2 + Math.sin(ang) * r * 0.46;
          c.fillStyle = 'rgba(0,0,0,0.15)'; ell(c, px + 1, py + 3, 8, 5.5); c.fill();
          c.fillStyle = cols[k]; ell(c, px, py, 8, 6); c.fill();
          c.fillStyle = shade(cols[k], -0.25); ell(c, px, py - 1, 5.5, 3.6); c.fill();
          const spin = a * 5 + k;
          for (let q = 0; q < 2; q++) { if (k * 2 + q < b.riders.length) riderDot(c, px + Math.cos(spin + q * 3.1) * 3, py - 1 + Math.sin(spin + q * 3.1) * 2, riderCol(b, k * 2 + q)); }
        }
        c.fillStyle = col; ell(c, cx, cy + 2, 6, 5); c.fill();
        break;
      }
      case 'swings': {
        pad(c, x0, y0, w, h, col);
        c.fillStyle = 'rgba(0,0,0,0.12)'; ell(c, cx, cy + 6, w * 0.42, h * 0.32); c.fill();
        const topY = cy - 40;
        c.fillStyle = '#7b8ca3'; c.fillRect(cx - 3, topY, 6, cy - topY + 8);
        const spinR = 10 + ramp * 24;
        const rot = a * 2.2;
        const chairs = [];
        for (let k = 0; k < 12; k++) {
          const ang = rot + k / 12 * TAU;
          chairs.push([Math.sin(ang), cx + Math.cos(ang) * spinR, topY + 6 + Math.sin(ang) * spinR * 0.45 + 22 - ramp * 6, k]);
        }
        chairs.sort((p, q) => p[0] - q[0]);
        const drawChair = ([depth, x, y, k]) => {
          c.strokeStyle = 'rgba(60,60,70,0.7)'; c.lineWidth = 1; c.beginPath(); c.moveTo(cx + (x - cx) * 0.4, topY + 6); c.lineTo(x, y); c.stroke();
          c.fillStyle = k % 2 ? '#ffd24a' : '#ff6b8b'; c.fillRect(x - 3, y, 6, 3);
          if (k < b.riders.length) riderDot(c, x, y - 1, riderCol(b, k));
        };
        chairs.filter(ch => ch[0] < 0).forEach(drawChair);
        for (let k = 0; k < 10; k++) { c.fillStyle = k % 2 ? col : '#ffffff'; c.beginPath(); c.moveTo(cx, topY - 10); c.ellipse(cx, topY + 4, 18, 8, 0, rot + k / 10 * TAU, rot + (k + 1) / 10 * TAU); c.closePath(); c.fill(); }
        chairs.filter(ch => ch[0] >= 0).forEach(drawChair);
        break;
      }
      case 'wheel': {
        pad(c, x0, y0, w, h, col);
        const R = w * 0.62;
        const hx = cx, hy = y0 + h - R - 10;
        c.strokeStyle = '#6d7a8c'; c.lineWidth = 4;
        c.beginPath(); c.moveTo(cx - 22, y0 + h - 8); c.lineTo(hx, hy); c.lineTo(cx + 22, y0 + h - 8); c.stroke();
        c.strokeStyle = col; c.lineWidth = 3; ell(c, hx, hy, R, R); c.stroke();
        c.lineWidth = 1; c.strokeStyle = shade(col, 0.3); ell(c, hx, hy, R * 0.92, R * 0.92); c.stroke();
        const rot = a * 0.35;
        c.strokeStyle = 'rgba(255,255,255,0.75)'; c.lineWidth = 1;
        for (let k = 0; k < 8; k++) { const ang = rot + k / 8 * TAU; c.beginPath(); c.moveTo(hx, hy); c.lineTo(hx + Math.cos(ang) * R, hy + Math.sin(ang) * R); c.stroke(); }
        const gc = ['#ff6b8b', '#ffd24a', '#5ed1a5', '#6ab7ff'];
        for (let k = 0; k < 8; k++) {
          const ang = rot + k / 8 * TAU;
          const gx = hx + Math.cos(ang) * R, gy = hy + Math.sin(ang) * R;
          c.fillStyle = gc[k % 4]; rr(c, gx - 5, gy, 10, 8, 3); c.fill();
          c.fillStyle = '#333'; c.fillRect(gx - 0.5, gy - 2, 1, 2);
          if (k * 2 < b.riders.length) riderDot(c, gx - 2, gy + 3, riderCol(b, k * 2));
          if (k * 2 + 1 < b.riders.length) riderDot(c, gx + 2, gy + 3, riderCol(b, k * 2 + 1));
        }
        c.fillStyle = '#d4af37'; ell(c, hx, hy, 4, 4); c.fill();
        break;
      }
      case 'bumper': {
        c.fillStyle = 'rgba(0,0,0,0.14)'; rr(c, x0 + 3, y0 + 5, w - 4, h - 4, 10); c.fill();
        c.fillStyle = '#f2c94c'; rr(c, x0 + 1, y0 + 1, w - 2, h - 2, 10); c.fill();
        c.fillStyle = '#3a3d4a'; rr(c, x0 + 6, y0 + 6, w - 12, h - 12, 8); c.fill();
        c.fillStyle = 'rgba(255,255,255,0.06)'; rr(c, x0 + 8, y0 + 8, w - 16, (h - 16) / 2, 6); c.fill();
        const cols = ['#ff4d6d', '#4dabf7', '#51cf66', '#ffd43b', '#cc5de8', '#ff922b', '#22b8cf', '#f06595', '#94d82d', '#fab005'];
        for (let k = 0; k < 10; k++) {
          let px, py, ang;
          if (running) {
            const tt = a * 0.9 + k * 1.7;
            px = cx + Math.sin(tt * 1.3 + k) * (w / 2 - 16) * Math.cos(tt * 0.37 + k * 0.5);
            py = cy + Math.cos(tt * 1.1 + k * 2) * (h / 2 - 15) * Math.sin(tt * 0.29 + k);
            ang = tt * 1.3 + k;
          } else { px = x0 + 14 + (k % 5) * ((w - 28) / 4); py = y0 + 14 + Math.floor(k / 5) * (h - 28); ang = Math.PI / 2; }
          c.save(); c.translate(px, py); c.rotate(ang);
          c.fillStyle = '#222'; rr(c, -6, -5, 12, 10, 4); c.fill();
          c.fillStyle = cols[k]; rr(c, -5, -4, 10, 8, 3); c.fill();
          c.restore();
          if (running && k < b.riders.length) riderDot(c, px, py - 1, riderCol(b, k));
          c.strokeStyle = '#555'; c.lineWidth = 0.6; c.beginPath(); c.moveTo(px, py); c.lineTo(px, py - 10); c.stroke();
        }
        break;
      }
      case 'manor': {
        c.fillStyle = 'rgba(0,0,0,0.2)'; rr(c, x0 + 4, y0 + 8, w - 4, h - 6, 4); c.fill();
        c.fillStyle = '#4b4560'; c.fillRect(x0 + 6, y0 + 22, w - 12, h - 28);
        c.fillStyle = '#2f2a40'; c.beginPath(); c.moveTo(x0 + 2, y0 + 24); c.lineTo(cx, y0 - 8); c.lineTo(x0 + w - 2, y0 + 24); c.closePath(); c.fill();
        c.fillStyle = '#2f2a40'; c.fillRect(x0 + w - 24, y0 - 4, 8, 18);
        for (let k = 0; k < 3; k++) {
          const flick = 0.55 + 0.45 * Math.sin(now * 0.003 + k * 2 + b.id) * Math.sin(now * 0.0071 + k);
          c.fillStyle = `rgba(255,214,100,${0.4 + flick * 0.6})`;
          c.fillRect(x0 + 16 + k * (w - 40) / 2, y0 + 36, 8, 10);
        }
        c.fillStyle = '#1b1726'; rr(c, cx - 7, y0 + h - 22, 14, 16, 6); c.fill();
        const gy = y0 + 4 + Math.sin(now * 0.002 + b.id) * 6;
        c.fillStyle = 'rgba(240,240,255,0.8)'; ell(c, x0 + w - 14 + Math.sin(now * 0.001) * 6, gy, 5, 6); c.fill();
        c.fillStyle = '#222'; c.fillRect(x0 + w - 16 + Math.sin(now * 0.001) * 6, gy - 2, 1.5, 2); c.fillRect(x0 + w - 13 + Math.sin(now * 0.001) * 6, gy - 2, 1.5, 2);
        break;
      }
      case 'pendulum': {
        pad(c, x0, y0, w, h, col);
        const px = cx, py = y0 - 30;
        // A-frame legs
        c.strokeStyle = '#8a8f98'; c.lineWidth = 5;
        c.beginPath(); c.moveTo(cx - 40, y0 + h - 8); c.lineTo(px, py); c.lineTo(cx + 40, y0 + h - 8); c.stroke();
        c.strokeStyle = '#6c717a'; c.lineWidth = 2; c.beginPath(); c.moveTo(cx - 28, y0 + h - 30); c.lineTo(cx + 28, y0 + h - 30); c.stroke();
        // the arm swings further as the cycle builds, past level at the peak
        const amp = running ? Math.min(1, prog * 3, (1 - prog) * 3) : 0;
        const swing = Math.sin(now * 0.0028) * 1.75 * amp;
        const L = 78;
        const ex = px + Math.sin(swing) * L, ey = py + Math.cos(swing) * L;
        c.strokeStyle = '#3d3f46'; c.lineWidth = 6; c.beginPath(); c.moveTo(px, py); c.lineTo(ex, ey); c.stroke();
        c.strokeStyle = col; c.lineWidth = 3; c.beginPath(); c.moveTo(px, py); c.lineTo(ex, ey); c.stroke();
        // spinning gondola: a disc of outward-facing seats
        const spin = running ? now * 0.004 : 0;
        c.fillStyle = 'rgba(0,0,0,0.18)'; ell(c, ex, ey + 4, 22, 8); c.fill();
        c.fillStyle = shade(col, -0.25); ell(c, ex, ey + 2, 21, 8); c.fill();
        c.fillStyle = col; ell(c, ex, ey, 21, 8); c.fill();
        c.fillStyle = '#ffd43b'; ell(c, ex, ey, 6, 2.5); c.fill();
        for (let k = 0; k < 10; k++) {
          const ang = spin + k / 10 * TAU, sx = ex + Math.cos(ang) * 17, sy = ey + Math.sin(ang) * 6;
          c.fillStyle = k % 2 ? '#fff' : '#ffd43b'; ell(c, sx, sy, 2.6, 2); c.fill();
          if (k < b.riders.length / 2 && Math.sin(ang) > -0.3) riderDot(c, sx, sy - 2, riderCol(b, k));
        }
        c.fillStyle = '#3d3f46'; ell(c, px, py, 5, 5); c.fill();
        break;
      }
      case 'ship': {
        pad(c, x0, y0, w, h, col);
        const px = cx, py = y0 + 2;
        c.strokeStyle = '#6d5a48'; c.lineWidth = 4;
        c.beginPath(); c.moveTo(cx - 34, y0 + h - 8); c.lineTo(px, py); c.lineTo(cx + 34, y0 + h - 8); c.stroke();
        const swing = running ? Math.sin(a * 1.6) * 1.05 * ramp : 0;
        c.save(); c.translate(px, py); c.rotate(swing);
        c.strokeStyle = '#555'; c.lineWidth = 2; c.beginPath(); c.moveTo(-14, 52); c.lineTo(0, 0); c.lineTo(14, 52); c.stroke();
        c.fillStyle = '#8a5530'; c.beginPath(); c.moveTo(-44, 46); c.quadraticCurveTo(0, 74, 44, 46); c.lineTo(36, 54); c.quadraticCurveTo(0, 78, -36, 54); c.closePath(); c.fill();
        c.fillStyle = '#b5713a'; c.beginPath(); c.moveTo(-44, 46); c.quadraticCurveTo(0, 66, 44, 46); c.lineTo(44, 44); c.quadraticCurveTo(0, 62, -44, 44); c.closePath(); c.fill();
        for (let k = 0; k < Math.min(18, b.riders.length); k++) riderDot(c, -34 + (k % 9) * 8.5, 50 + Math.floor(k / 9) * 4 + Math.abs(k % 9 - 4) * 0.6, riderCol(b, k));
        c.fillStyle = col; c.fillRect(-2, 10, 3, 30);
        c.restore();
        break;
      }
      case 'karts': {
        c.fillStyle = 'rgba(0,0,0,0.12)'; rr(c, x0 + 3, y0 + 5, w - 4, h - 4, 30); c.fill();
        c.fillStyle = '#55555e'; rr(c, x0 + 1, y0 + 1, w - 2, h - 2, 30); c.fill();
        c.fillStyle = '#5aa84d'; rr(c, x0 + 22, y0 + 22, w - 44, h - 44, 14); c.fill();
        c.setLineDash([6, 6]); c.strokeStyle = '#ffffff'; c.lineWidth = 2; rr(c, x0 + 3, y0 + 3, w - 6, h - 6, 28); c.stroke();
        c.strokeStyle = '#e03131'; c.lineDashOffset = 6; rr(c, x0 + 3, y0 + 3, w - 6, h - 6, 28); c.stroke(); c.setLineDash([]); c.lineDashOffset = 0;
        c.fillStyle = '#fff'; for (let k = 0; k < 4; k++) c.fillRect(cx - 2 + (k % 2) * 4, y0 + h - 21 + Math.floor(k / 2) * 4 * 0 + (k > 1 ? 10 : 0), 4, 4);
        const cols = ['#ff4d6d', '#4dabf7', '#ffd43b', '#51cf66', '#cc5de8', '#ff922b', '#22b8cf', '#f06595'];
        const rx = w / 2 - 12, ry = h / 2 - 12;
        for (let k = 0; k < 8; k++) {
          const u = (running ? a * (0.9 + k * 0.04) : 0) - k * 0.55;
          const px = cx + Math.cos(u) * rx, py = cy + Math.sin(u) * ry;
          c.save(); c.translate(px, py); c.rotate(u + Math.PI / 2 * 0 + Math.atan2(Math.cos(u) * ry, -Math.sin(u) * rx));
          c.fillStyle = '#222'; c.fillRect(-6, -4, 12, 8);
          c.fillStyle = cols[k]; c.fillRect(-5, -3, 10, 6);
          c.restore();
          if (k < b.riders.length && running) riderDot(c, px, py - 1, riderCol(b, k));
        }
        break;
      }
      case 'splash': {
        c.fillStyle = 'rgba(0,0,0,0.12)'; rr(c, x0 + 3, y0 + 5, w - 4, h - 4, 14); c.fill();
        c.fillStyle = '#d9eef7'; rr(c, x0 + 1, y0 + 1, w - 2, h - 2, 14); c.fill();
        c.fillStyle = '#8fd3f0'; rr(c, x0 + 7, y0 + 7, w - 14, h - 14, 10); c.fill();
        c.strokeStyle = col; c.lineWidth = 2; rr(c, x0 + 3, y0 + 3, w - 6, h - 6, 12); c.stroke();
        // spray jets in a ring and one in the middle; they pulse while running
        const jets = [[0, 0]]; for (let k = 0; k < 6; k++) jets.push([Math.cos(k / 6 * TAU) * w * 0.28, Math.sin(k / 6 * TAU) * h * 0.26]);
        jets.forEach(([jx, jy], k) => {
          const px = cx + jx, py = cy + jy;
          c.fillStyle = '#e8590c'; ell(c, px, py, 3, 2); c.fill();
          const on = running ? 0.5 + 0.5 * Math.sin(now * 0.006 + k * 1.3) : 0.15;
          const hgt = 6 + on * (k ? 12 : 20);
          c.strokeStyle = 'rgba(255,255,255,0.85)'; c.lineWidth = k ? 2 : 3;
          c.beginPath(); c.moveTo(px, py); c.quadraticCurveTo(px + 2, py - hgt, px + 4, py - hgt * 0.4); c.stroke();
          c.beginPath(); c.moveTo(px, py); c.quadraticCurveTo(px - 2, py - hgt, px - 4, py - hgt * 0.4); c.stroke();
          if (on > 0.6) { c.fillStyle = 'rgba(255,255,255,0.7)'; ell(c, px + (hash(k + Math.floor(now / 120)) - 0.5) * 8, py - hgt * 0.7, 1.5, 1.5); c.fill(); }
        });
        for (let k = 0; k < Math.min(14, b.riders.length); k++) {
          const ang = k * 2.39 + (running ? now * 0.0012 * (k % 2 ? 1 : -1) : 0);
          riderDot(c, cx + Math.cos(ang) * w * (0.14 + (k % 3) * 0.06), cy + 2 + Math.sin(ang) * h * (0.14 + (k % 3) * 0.05), riderCol(b, k));
        }
        break;
      }
      case 'slides': {
        c.fillStyle = 'rgba(0,0,0,0.12)'; rr(c, x0 + 3, y0 + 5, w - 4, h - 4, 12); c.fill();
        c.fillStyle = '#e9e2d0'; rr(c, x0 + 1, y0 + 1, w - 2, h - 2, 12); c.fill();
        // splash pool at the bottom
        c.fillStyle = '#4aa8e0'; rr(c, x0 + 6, y0 + h - 40, w - 12, 32, 10); c.fill();
        c.fillStyle = 'rgba(255,255,255,0.35)'; for (let k = 0; k < 4; k++) { ell(c, x0 + 18 + k * 18, y0 + h - 24 + Math.sin(now * 0.004 + k) * 2, 6, 1.5); c.fill(); }
        // tower top-left
        const tx = x0 + 16, ty = y0 + 10;
        c.fillStyle = '#9aa3ad'; c.fillRect(tx - 2, ty, 4, 44); c.fillRect(tx + 14, ty, 4, 44);
        c.fillStyle = '#c9ced4'; c.fillRect(tx - 6, ty - 12, 30, 12);
        c.fillStyle = col; c.fillRect(tx - 8, ty - 16, 34, 5);
        // two tubes winding down to the pool
        const tube = (cl, a1, a2) => { c.strokeStyle = shade(cl, -0.25); c.lineWidth = 9; c.beginPath(); c.moveTo(tx + 8, ty - 4); c.bezierCurveTo(x0 + w + a1, y0 + 20, x0 - 10 + a2, y0 + h * 0.55, x0 + w * 0.5, y0 + h - 30); c.stroke(); c.strokeStyle = cl; c.lineWidth = 6; c.stroke(); };
        tube('#ffd43b', 10, 0); tube(col, -18, 26);
        // a rider sliding down each tube, splashes at the bottom
        if (running) for (let k = 0; k < 2; k++) {
          const u = ((prog * 3 + k * 0.5) % 1);
          const a1 = k ? -18 : 10, a2 = k ? 26 : 0;
          const p0 = [tx + 8, ty - 4], p1 = [x0 + w + a1, y0 + 20], p2 = [x0 - 10 + a2, y0 + h * 0.55], p3 = [x0 + w * 0.5, y0 + h - 30];
          const m = 1 - u, bx = m * m * m * p0[0] + 3 * m * m * u * p1[0] + 3 * m * u * u * p2[0] + u * u * u * p3[0], by = m * m * m * p0[1] + 3 * m * m * u * p1[1] + 3 * m * u * u * p2[1] + u * u * u * p3[1];
          if (k < b.riders.length) riderDot(c, bx, by, riderCol(b, k));
          if (u > 0.9) { c.fillStyle = 'rgba(255,255,255,0.85)'; for (let q = 0; q < 4; q++) { ell(c, p3[0] - 8 + hash(q + k * 9 + Math.floor(now / 80)) * 16, p3[1] - 2 - hash(q * 5 + Math.floor(now / 80)) * 8, 2, 2); c.fill(); } }
        }
        for (let k = 2; k < Math.min(8, b.riders.length); k++) riderDot(c, x0 + 14 + (k - 2) * 8, y0 + h - 20 + (k % 2) * 4, riderCol(b, k));
        break;
      }
      case 'rapids': {
        c.fillStyle = 'rgba(0,0,0,0.12)'; rr(c, x0 + 3, y0 + 5, w - 4, h - 4, 20); c.fill();
        c.fillStyle = '#7fb069'; rr(c, x0 + 1, y0 + 1, w - 2, h - 2, 18); c.fill();
        const rx = w / 2 - 17, ry = h / 2 - 17;
        const pt = (u) => [cx + Math.cos(u) * rx * (1 + 0.1 * Math.sin(3 * u)), cy + Math.sin(u) * ry * (1 + 0.14 * Math.cos(2 * u))];
        const trace = () => { c.beginPath(); for (let k = 0; k <= 48; k++) { const [px, py] = pt(k / 48 * TAU); if (k) c.lineTo(px, py); else c.moveTo(px, py); } c.closePath(); };
        c.lineJoin = 'round';
        trace(); c.strokeStyle = '#a3906e'; c.lineWidth = 22; c.stroke();
        trace(); c.strokeStyle = '#3c9fd6'; c.lineWidth = 16; c.stroke();
        c.setLineDash([3, 7]); c.lineDashOffset = -now * 0.05; trace(); c.strokeStyle = 'rgba(255,255,255,0.75)'; c.lineWidth = 3; c.stroke(); c.setLineDash([]); c.lineDashOffset = 0;
        // rocks on the island
        c.fillStyle = '#8d8f96';
        for (let k = 0; k < 5; k++) { ell(c, cx - 26 + hash(k + 7) * 52, cy - 14 + hash(k + 19) * 28, 4 + hash(k) * 4, 3 + hash(k + 3) * 2); c.fill(); }
        c.fillStyle = '#4f8f3a'; ell(c, cx + 4, cy - 2, 8, 6); c.fill();
        // dock at the bottom
        c.fillStyle = '#9b7247'; c.fillRect(cx - 14, y0 + h - 14, 28, 9);
        const N = 3;
        for (let k = 0; k < N; k++) {
          const u = Math.PI / 2 + (running ? prog * TAU : 0) + k * TAU / N;
          const [px, py] = pt(u);
          c.fillStyle = 'rgba(0,0,0,0.18)'; ell(c, px + 1, py + 2, 8, 6); c.fill();
          c.fillStyle = '#f08a24'; ell(c, px, py, 8, 6.5); c.fill();
          c.fillStyle = '#ffd9a8'; ell(c, px, py - 0.5, 5, 4); c.fill();
          const spin = (running ? now * 0.004 : 0) + k;
          for (let q = 0; q < 4; q++) if (k * 4 + q < b.riders.length) riderDot(c, px + Math.cos(spin + q * TAU / 4) * 4.5, py + Math.sin(spin + q * TAU / 4) * 3.4, riderCol(b, k * 4 + q));
          if (running && hash(k + Math.floor(now / 160)) < 0.35) { c.fillStyle = 'rgba(255,255,255,0.85)'; for (let q = 0; q < 3; q++) { ell(c, px - 8 + hash(q + k * 5 + Math.floor(now / 90)) * 16, py - 6 + hash(q * 7 + Math.floor(now / 90)) * 4, 1.8, 1.8); c.fill(); } }
        }
        break;
      }
      case 'tower': {
        pad(c, x0, y0, w, h, col);
        const top = y0 - 92;
        c.fillStyle = '#c9d2dc'; c.fillRect(cx - 4, top, 8, cy - top + 10);
        c.fillStyle = '#9fb0c2'; c.fillRect(cx + 1, top, 3, cy - top + 10);
        const lift = running ? (1 - Math.cos(prog * TAU)) / 2 : 0;
        const ry = cy + 4 - lift * (cy - top - 18);
        c.fillStyle = 'rgba(0,0,0,0.15)'; ell(c, cx, cy + 10, 22 - lift * 8, 8 - lift * 3); c.fill();
        c.fillStyle = col; ell(c, cx, ry + 4, 22, 9); c.fill();
        c.fillStyle = '#e8fbff'; ell(c, cx, ry, 20, 7); c.fill();
        const rot = a * 0.6;
        for (let k = 0; k < Math.min(10, b.riders.length); k++) { const ang = rot + k / 10 * TAU; if (Math.sin(ang) > -0.2) riderDot(c, cx + Math.cos(ang) * 16, ry + Math.sin(ang) * 4, riderCol(b, k)); }
        c.fillStyle = col; ell(c, cx, top, 6, 4); c.fill();
        break;
      }
      case 'drop': {
        pad(c, x0, y0, w, h, col);
        const top = y0 - 118;
        c.fillStyle = '#7e8796'; c.fillRect(cx - 5, top, 10, cy - top + 10);
        c.fillStyle = '#ff3b3b'; for (let k = 0; k < 6; k++) c.fillRect(cx - 5, top + k * 22, 10, 3);
        let lift = 0;
        if (running) { if (prog < 0.7) lift = prog / 0.7; else if (prog < 0.82) lift = 1; else lift = Math.max(0, 1 - Math.pow((prog - 0.82) / 0.18, 2)); }
        const ry = cy - lift * (cy - top - 12);
        c.fillStyle = shade(col, -0.2); ell(c, cx, ry + 4, 17, 7); c.fill();
        c.fillStyle = col; ell(c, cx, ry, 17, 6); c.fill();
        for (let k = 0; k < Math.min(8, b.riders.length); k++) riderDot(c, cx - 13 + k * 3.7, ry + 6 + (k % 2), riderCol(b, k));
        c.fillStyle = '#ffd43b'; ell(c, cx, top, 6, 4); c.fill();
        break;
      }
      case 'flume': {
        c.fillStyle = 'rgba(0,0,0,0.12)'; rr(c, x0 + 3, y0 + 5, w - 4, h - 4, 24); c.fill();
        c.fillStyle = '#6cbf5b'; rr(c, x0 + 1, y0 + 1, w - 2, h - 2, 22); c.fill();
        c.strokeStyle = '#d9cbb0'; c.lineWidth = 16; rr(c, x0 + 12, y0 + 12, w - 24, h - 24, 18); c.stroke();
        c.strokeStyle = '#47a3e6'; c.lineWidth = 11; rr(c, x0 + 12, y0 + 12, w - 24, h - 24, 18); c.stroke();
        c.strokeStyle = 'rgba(255,255,255,0.5)'; c.lineWidth = 2; c.setLineDash([5, 9]); c.lineDashOffset = -now * 0.03; rr(c, x0 + 12, y0 + 12, w - 24, h - 24, 18); c.stroke(); c.setLineDash([]);
        // lift hill tower
        c.fillStyle = '#8a6a48'; c.fillRect(x0 + w - 44, y0 + 2, 26, 22);
        c.fillStyle = '#a48058'; c.fillRect(x0 + w - 44, y0 - 10, 26, 12);
        c.fillStyle = '#47a3e6'; c.fillRect(x0 + w - 40, y0 - 8, 18, 6);
        const per = 2 * (w - 24) + 2 * (h - 24);
        const pathPt = (s) => {
          s = ((s % per) + per) % per;
          const ww = w - 24, hh = h - 24;
          if (s < ww) return [x0 + 12 + s, y0 + 12];
          s -= ww; if (s < hh) return [x0 + 12 + ww, y0 + 12 + s];
          s -= hh; if (s < ww) return [x0 + 12 + ww - s, y0 + 12 + hh];
          s -= ww; return [x0 + 12, y0 + 12 + hh - s];
        };
        for (let k = 0; k < 4; k++) {
          const [px, py] = pathPt((running ? prog * per : 0) + k * per / 4);
          c.fillStyle = '#8b5a33'; rr(c, px - 7, py - 4, 14, 8, 4); c.fill();
          c.fillStyle = '#a8723f'; rr(c, px - 5, py - 3, 10, 6, 3); c.fill();
          for (let q = 0; q < 2; q++) if (k * 4 + q < b.riders.length) riderDot(c, px - 2 + q * 4, py - 1, riderCol(b, k * 4 + q));
        }
        if (running && ((prog * 4) % 1) < 0.15) {
          c.fillStyle = 'rgba(255,255,255,0.8)';
          for (let k = 0; k < 7; k++) { ell(c, x0 + 14 + hash(k + Math.floor(now / 90)) * 22, y0 + 6 + hash(k * 3 + Math.floor(now / 90)) * 14, 2.2, 2.2); c.fill(); }
        }
        break;
      }
      case 'woodie':
      case 'looper': {
        const steel = b.type === 'looper';
        c.fillStyle = 'rgba(0,0,0,0.1)'; rr(c, x0 + 3, y0 + 5, w - 4, h - 4, 18); c.fill();
        c.fillStyle = steel ? '#cfd6de' : '#d8c8a8'; rr(c, x0 + 1, y0 + 1, w - 2, h - 2, 18); c.fill();
        const rx = w / 2 - 14, ry = h / 2 - 14;
        const N = 64;
        const hgt = (u) => steel ? 10 + 26 * Math.max(0, Math.sin(u * 2 + 0.6)) + 30 * Math.exp(-Math.pow((u - 4.2), 2) * 4) : 8 + 22 * Math.abs(Math.sin(u * 1.5 + 0.4));
        const pt = (u) => [cx + Math.cos(u) * rx, cy + Math.sin(u) * ry, hgt(u)];
        // supports
        c.strokeStyle = steel ? '#8b97a6' : '#8a6a44'; c.lineWidth = steel ? 1.5 : 1.2;
        for (let k = 0; k < N; k += steel ? 4 : 2) {
          const [px, py, hz] = pt(k / N * TAU);
          c.beginPath(); c.moveTo(px, py); c.lineTo(px, py - hz); c.stroke();
          if (!steel && k % 4 === 0) { c.beginPath(); c.moveTo(px - 3, py); c.lineTo(px, py - hz); c.lineTo(px + 3, py); c.stroke(); }
        }
        if (steel) { // vertical loop
          const lx = cx - rx * 0.1, ly = cy + ry - 4;
          c.strokeStyle = col; c.lineWidth = 3.5; ell(c, lx, ly - 26, 13, 22); c.stroke();
          c.strokeStyle = '#8b97a6'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(lx - 8, ly); c.lineTo(lx, ly - 48); c.lineTo(lx + 8, ly); c.stroke();
        }
        c.strokeStyle = steel ? col : '#6b4a2a'; c.lineWidth = 3.2;
        c.beginPath();
        for (let k = 0; k <= N; k++) { const [px, py, hz] = pt(k / N * TAU); if (k === 0) c.moveTo(px, py - hz); else c.lineTo(px, py - hz); }
        c.stroke();
        c.strokeStyle = steel ? shade(col, 0.4) : '#b08850'; c.lineWidth = 1;
        c.beginPath();
        for (let k = 0; k <= N; k++) { const [px, py, hz] = pt(k / N * TAU); if (k === 0) c.moveTo(px, py - hz - 1); else c.lineTo(px, py - hz - 1); }
        c.stroke();
        // station
        c.fillStyle = steel ? '#2d3142' : '#6b4a2a'; c.fillRect(cx - 18, y0 + h - 16, 36, 12);
        c.fillStyle = col; c.fillRect(cx - 20, y0 + h - 20, 40, 5);
        // train
        const u0 = running ? Math.PI / 2 + prog * TAU * 2 : Math.PI / 2;
        for (let k = 0; k < 6; k++) {
          const u = u0 - k * 0.16;
          const [px, py, hz] = pt(u);
          c.fillStyle = k === 0 ? '#222' : (steel ? '#2b6fe0' : '#c0392b');
          rr(c, px - 5, py - hz - 5, 10, 6, 2); c.fill();
          if (k * 4 < b.riders.length) riderDot(c, px - 2, py - hz - 6, riderCol(b, k * 4));
          if (k * 4 + 1 < b.riders.length) riderDot(c, px + 2, py - hz - 6, riderCol(b, k * 4 + 1));
        }
        break;
      }
      case 'custom': {
        // station: platform row on top, entrance hall below
        c.fillStyle = 'rgba(0,0,0,0.14)'; rr(c, x0 + 2, y0 + 4, w - 2, h - 2, 6); c.fill();
        c.fillStyle = '#9aa3ad'; c.fillRect(x0, y0 + 4, w, T - 8);
        c.fillStyle = '#5a4632'; for (let k = 0; k < b.w * 3; k++) c.fillRect(x0 + k * T / 3 + 3, y0 + 9, 3, T - 18);
        c.fillStyle = col; c.fillRect(x0, y0 + T / 2 - 3, w, 2.5); c.fillRect(x0, y0 + T / 2 + 2, w, 2.5);
        c.fillStyle = shade(col, -0.25); rr(c, x0 + 2, y0 + T, w - 4, T - 4, 5); c.fill();
        c.fillStyle = shade(col, 0.15); rr(c, x0 + 2, y0 + T - 3, w - 4, 8, 3); c.fill();
        c.fillStyle = '#fff3c4'; c.font = 'bold 9px sans-serif'; c.textAlign = 'center'; c.fillText('COASTER', cx, y0 + T + 17);
        c.fillStyle = '#e8e2d4'; c.fillRect(cx - 6, y0 + h - 9, 12, 9);
        if (!b.tt || !b.tt.length) { // where the track leaves and returns
          c.fillStyle = 'rgba(255,255,255,0.85)';
          c.beginPath(); c.moveTo(x0 + w + 2, y0 + T / 2 - 6); c.lineTo(x0 + w + 12, y0 + T / 2); c.lineTo(x0 + w + 2, y0 + T / 2 + 6); c.fill();
          c.beginPath(); c.moveTo(x0 - 12, y0 + T / 2 - 6); c.lineTo(x0 - 2, y0 + T / 2); c.lineTo(x0 - 12, y0 + T / 2 + 6); c.fill();
        }
        break;
      }
      default:
        pad(c, x0, y0, w, h, col);
    }
  }

  function drawStall(c, b, now) {
    const d = DEFS[b.type];
    const x0 = b.x * T, y0 = b.y * T, w = b.w * T, h = b.h * T;
    const cx = x0 + w / 2;
    c.fillStyle = 'rgba(0,0,0,0.18)'; rr(c, x0 + 6, y0 + 14, w - 6, h - 12, 5); c.fill();
    if (d.cat === 'toilet' || d.cat === 'aid') {
      c.fillStyle = d.cat === 'aid' ? '#f4f4f4' : '#dfe8f5'; c.fillRect(x0 + 5, y0 + 18, w - 10, h - 24);
      c.fillStyle = d.cat === 'aid' ? '#d9534f' : '#4a6fa8'; c.beginPath(); c.moveTo(x0 + 1, y0 + 20); c.lineTo(cx, y0 + 2); c.lineTo(x0 + w - 1, y0 + 20); c.closePath(); c.fill();
      c.fillStyle = '#5c6b80'; c.fillRect(x0 + 12, y0 + h - 18, 9, 12); c.fillRect(x0 + w - 21, y0 + h - 18, 9, 12);
      if (d.cat === 'aid') { c.fillStyle = '#d9534f'; c.fillRect(cx - 7, y0 + 26, 14, 4); c.fillRect(cx - 2, y0 + 21, 4, 14); }
      else { const e = emojiSprite('🚻', 14); c.drawImage(e, cx - e.width / 2, y0 + 20); }
    } else {
      c.fillStyle = '#f6efe2'; c.fillRect(x0 + 6, y0 + 20, w - 12, h - 26);
      c.fillStyle = '#9a7650'; c.fillRect(x0 + 6, y0 + h - 16, w - 12, 6);
      for (let k = 0; k < 6; k++) {
        c.fillStyle = k % 2 ? '#ffffff' : d.color;
        c.beginPath();
        const sx = x0 + 3 + k * (w - 6) / 6;
        c.moveTo(sx, y0 + 12); c.lineTo(sx + (w - 6) / 6, y0 + 12); c.lineTo(sx + (w - 6) / 6, y0 + 24); c.arc(sx + (w - 6) / 12, y0 + 24, (w - 6) / 12, 0, Math.PI); c.closePath(); c.fill();
      }
      c.fillStyle = shade(d.color, -0.2); c.fillRect(x0 + 3, y0 + 8, w - 6, 5);
      const e = emojiSprite(STALL_ICON[d.icon] || '⭐', 18);
      const bob = Math.sin(now * 0.003 + b.id) * 1.5;
      c.fillStyle = '#fff'; ell(c, cx, y0 + 1 + bob, 11, 11); c.fill();
      c.strokeStyle = d.color; c.lineWidth = 2; ell(c, cx, y0 + 1 + bob, 11, 11); c.stroke();
      c.drawImage(e, cx - e.width / 2, y0 + 1 + bob - e.height / 2);
    }
  }

  // ---------- people ----------
  function drawGuest(c, g, z, rain) {
    const x = g.x * T, y = g.y * T;
    const s = g.kid ? 0.78 : 1;
    if (z < 0.5) { c.fillStyle = g.shirt; c.fillRect(x - 2, y - 6, 4, 6); return; }
    const walking = g.state === 'walk';
    const bob = walking ? Math.abs(Math.sin(g.phase)) * 1.2 : 0;
    const sit = g.state === 'sit';
    c.fillStyle = 'rgba(0,0,0,0.22)'; c.fillRect(x - 3 * s, y - 0.5, 6 * s, 2);
    if (!sit) {
      const leg = walking ? Math.sin(g.phase) * 1.6 : 0;
      c.fillStyle = g.pants; c.fillRect(x - 2.2 * s + leg * 0.4, y - 4 * s, 1.8 * s, 4 * s); c.fillRect(x + 0.4 * s - leg * 0.4, y - 4 * s, 1.8 * s, 4 * s);
    }
    const by = y - (sit ? 7 : 10) * s - bob;
    c.fillStyle = g.shirt; c.fillRect(x - 3 * s, by, 6 * s, 6.5 * s);
    c.fillStyle = g.skin; c.fillRect(x - 2.2 * s, by - 4.6 * s, 4.4 * s, 4.4 * s);
    c.fillStyle = g.hair; c.fillRect(x - 2.4 * s, by - 5.2 * s, 4.8 * s, 1.8 * s);
    if (g.hat) { c.fillStyle = '#e0475f'; c.fillRect(x - 3 * s, by - 6.4 * s, 6 * s, 1.6 * s); c.fillRect(x - 2 * s, by - 8 * s, 4 * s, 2 * s); }
    if (g.nausea > 55) { c.fillStyle = 'rgba(80,200,80,0.55)'; c.fillRect(x - 2.2 * s, by - 4.6 * s, 4.4 * s, 4.4 * s); }
    if (g.balloon) {
      const bx = x + 5, byy = by - 14 + Math.sin(g.phase * 0.3) * 1;
      c.strokeStyle = 'rgba(60,60,60,0.6)'; c.lineWidth = 0.6; c.beginPath(); c.moveTo(x + 2.5, by + 2); c.lineTo(bx, byy + 4); c.stroke();
      c.fillStyle = g.balloon; ell(c, bx, byy, 3.2, 4); c.fill();
    }
    if (g.holding) { c.fillStyle = g.holding === 2 ? '#e8f4ff' : '#f2c14e'; c.fillRect(x + 2.8 * s, by + 2, 2, 2.6); }
    if (rain && g.umbrella) {
      c.strokeStyle = '#333'; c.lineWidth = 0.7; c.beginPath(); c.moveTo(x + 1, by + 3); c.lineTo(x + 1, by - 8); c.stroke();
      c.fillStyle = g.shirt; c.beginPath(); c.ellipse(x + 1, by - 8, 6.5, 3.6, 0, Math.PI, 0); c.fill();
    }
  }
  function drawStaff(c, s) {
    const x = s.x * T, y = s.y * T;
    const col = { cleaner: '#3fa34d', mechanic: '#3a6fd9', entertainer: '#e0a32a' }[s.kind];
    const walking = s.state === 'walk';
    const bob = walking ? Math.abs(Math.sin(s.phase)) * 1.2 : 0;
    c.fillStyle = 'rgba(0,0,0,0.22)'; c.fillRect(x - 3.5, y - 0.5, 7, 2);
    if (s.kind === 'entertainer') {
      // a big friendly mascot
      const by = y - 14 - bob;
      c.fillStyle = '#f5a623'; ell(c, x, by + 6, 6, 7); c.fill();
      c.fillStyle = '#ffd27a'; ell(c, x, by - 3, 6, 6); c.fill();
      ell(c, x - 5, by - 8, 2.5, 3); c.fill(); ell(c, x + 5, by - 8, 2.5, 3); c.fill();
      c.fillStyle = '#222'; c.fillRect(x - 2.5, by - 4, 1.4, 1.6); c.fillRect(x + 1.2, by - 4, 1.4, 1.6);
      c.fillStyle = '#e0475f'; c.fillRect(x - 1.5, by - 1, 3, 1.2);
      return;
    }
    const leg = walking ? Math.sin(s.phase) * 1.6 : 0;
    c.fillStyle = '#2d3142'; c.fillRect(x - 2.2 + leg * 0.4, y - 4, 1.8, 4); c.fillRect(x + 0.4 - leg * 0.4, y - 4, 1.8, 4);
    const by = y - 10.5 - bob;
    c.fillStyle = col; c.fillRect(x - 3.2, by, 6.4, 7);
    c.fillStyle = '#f1c7a1'; c.fillRect(x - 2.2, by - 4.6, 4.4, 4.4);
    c.fillStyle = col; c.fillRect(x - 2.8, by - 5.6, 5.6, 2);
    if (s.kind === 'cleaner') { c.strokeStyle = '#8b5a33'; c.lineWidth = 1; c.beginPath(); c.moveTo(x + 3, by + 1); c.lineTo(x + 6, y); c.stroke(); c.fillStyle = '#d9b26a'; c.fillRect(x + 4.5, y - 1.5, 4, 2); }
    if (s.kind === 'mechanic' && s.state === 'work') { c.fillStyle = '#bbb'; c.fillRect(x + 3, by + Math.sin(s.phase * 3) * 2, 4, 1.5); }
  }

  // ---------- renderer ----------
  class Renderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.cache = document.createElement('canvas');
      this.cacheVer = -1;
      this.cam = { x: 0, y: 0, z: 1 };
      this.dpr = 1;
      this.floaters = [];
      this.sparks = [];
    }
    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.dpr = dpr;
      const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
      this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(h * dpr);
      this.vw = w; this.vh = h;
    }
    screenToWorld(sx, sy) {
      const z = this.cam.z;
      return [(sx - this.vw / 2) / (z * T) + this.cam.x, (sy - this.vh / 2) / (z * T) + this.cam.y];
    }
    worldToScreen(wx, wy) {
      const z = this.cam.z;
      return [(wx - this.cam.x) * z * T + this.vw / 2, (wy - this.cam.y) * z * T + this.vh / 2];
    }
    buildCache(p) {
      const { W, H } = p;
      const cv = this.cache;
      if (cv.width !== W * T || cv.height !== H * T) { cv.width = W * T; cv.height = H * T; }
      const c = cv.getContext('2d');
      // grass
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * W + x;
        const hsh = hash(i * 31 + 7);
        if (p.terrain[i] === 1) {
          c.fillStyle = '#3d9be0'; c.fillRect(x * T, y * T, T, T);
          c.fillStyle = 'rgba(255,255,255,0.18)'; c.fillRect(x * T + hsh * 18, y * T + 8 + hash(i) * 14, 9, 1.5);
          // shore
          const land = (xx, yy) => p.inB(xx, yy) && p.terrain[yy * W + xx] === 0;
          c.fillStyle = '#e6d6a2';
          if (land(x, y - 1)) c.fillRect(x * T, y * T, T, 3);
          if (land(x, y + 1)) c.fillRect(x * T, y * T + T - 3, T, 3);
          if (land(x - 1, y)) c.fillRect(x * T, y * T, 3, T);
          if (land(x + 1, y)) c.fillRect(x * T + T - 3, y * T, 3, T);
        } else {
          c.fillStyle = (x + y) % 2 ? '#6fc35d' : '#6abd58'; c.fillRect(x * T, y * T, T, T);
          c.fillStyle = 'rgba(40,110,40,0.25)';
          for (let k = 0; k < 3; k++) c.fillRect(x * T + hash(i * 3 + k) * 28, y * T + hash(i * 5 + k) * 28, 2, 3);
          if (hsh < 0.05) { c.fillStyle = hsh < 0.025 ? '#fff6a8' : '#ffffff'; c.fillRect(x * T + 12, y * T + 18, 2, 2); }
        }
      }
      // paths
      const isP = (xx, yy) => p.inB(xx, yy) && p.path[yy * W + xx];
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (!p.path[i]) continue;
        const X = x * T, Y = y * T;
        if (p.terrain[i] === 1) {
          c.fillStyle = '#9a6b40'; c.fillRect(X, Y, T, T);
          c.fillStyle = '#7b5230'; for (let k = 0; k < 4; k++) c.fillRect(X, Y + k * 8 + 7, T, 1.2);
          c.fillStyle = '#5a3a20';
          if (!isP(x - 1, y)) c.fillRect(X, Y, 3, T);
          if (!isP(x + 1, y)) c.fillRect(X + T - 3, Y, 3, T);
          if (!isP(x, y - 1)) c.fillRect(X, Y, T, 3);
          if (!isP(x, y + 1)) c.fillRect(X, Y + T - 3, T, 3);
          continue;
        }
        c.fillStyle = '#dcc79e'; c.fillRect(X, Y, T, T);
        c.fillStyle = 'rgba(150,120,80,0.25)';
        for (let k = 0; k < 4; k++) c.fillRect(X + hash(i * 7 + k) * 29, Y + hash(i * 11 + k) * 29, 2, 2);
        c.fillStyle = '#b8a070';
        if (!isP(x - 1, y)) c.fillRect(X, Y, 3, T);
        if (!isP(x + 1, y)) c.fillRect(X + T - 3, Y, 3, T);
        if (!isP(x, y - 1)) c.fillRect(X, Y, T, 3);
        if (!isP(x, y + 1)) c.fillRect(X, Y + T - 3, T, 3);
      }
      // path items
      for (let i = 0; i < p.item.length; i++) if (p.item[i]) drawPathItem(c, p.item[i], (i % W) * T, Math.floor(i / W) * T);
      // scenery sorted by y
      const sc = [];
      for (const b of p.buildings.values()) if (DEFS[b.type].cat === 'scenery') sc.push(b);
      sc.sort((a, b) => (a.y + a.h) - (b.y + b.h));
      for (const b of sc) drawScenery(c, b.type, b.x * T, b.y * T, hash(b.id * 17));
      for (const b of p.buildings.values()) if (b.tt) drawTrack(c, b, p);
      // land you don't own: dim it and fence the edge
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (p.owned[i]) continue;
        c.fillStyle = 'rgba(30,12,24,0.42)'; c.fillRect(x * T, y * T, T, T);
      }
      c.strokeStyle = '#8a5a33'; c.lineWidth = 3; c.setLineDash([7, 4]);
      c.beginPath();
      const own = (xx, yy) => !p.inB(xx, yy) || p.owned[yy * W + xx];
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        if (!p.owned[y * W + x]) continue;
        if (!own(x, y - 1)) { c.moveTo(x * T, y * T); c.lineTo(x * T + T, y * T); }
        if (!own(x, y + 1)) { c.moveTo(x * T, y * T + T); c.lineTo(x * T + T, y * T + T); }
        if (!own(x - 1, y)) { c.moveTo(x * T, y * T); c.lineTo(x * T, y * T + T); }
        if (!own(x + 1, y)) { c.moveTo(x * T + T, y * T); c.lineTo(x * T + T, y * T + T); }
      }
      c.stroke(); c.setLineDash([]);
      // entrance gate
      const gx = (p.gate % W) * T, gy = (H - 1) * T;
      c.fillStyle = '#7a2e3a'; c.fillRect(gx - 22, gy - 6, 10, 38); c.fillRect(gx + T + 12, gy - 6, 10, 38);
      c.fillStyle = '#c23a4f'; rr(c, gx - 26, gy - 18, T + 52, 15, 4); c.fill();
      c.fillStyle = '#ffe9a6'; c.font = 'bold 10px sans-serif'; c.textAlign = 'center'; c.fillText('PARK', gx + T / 2, gy - 7);
      this.cacheVer = p.ver;
    }

    draw(p, now, ui) {
      const c = this.ctx;
      if (this.cacheVer !== p.ver) this.buildCache(p);
      const z = this.cam.z, dpr = this.dpr;
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.fillStyle = '#4f9a45'; c.fillRect(0, 0, this.canvas.width, this.canvas.height);
      const sc = z * dpr;
      const ox = (this.vw / 2 - this.cam.x * z * T) * dpr, oy = (this.vh / 2 - this.cam.y * z * T) * dpr;
      c.setTransform(sc, 0, 0, sc, ox, oy);
      c.imageSmoothingEnabled = z < 1;
      c.drawImage(this.cache, 0, 0);
      // visible bounds (tiles)
      const [wx0, wy0] = this.screenToWorld(0, 0), [wx1, wy1] = this.screenToWorld(this.vw, this.vh);
      const vx0 = Math.max(0, Math.floor(wx0) - 1), vy0 = Math.max(0, Math.floor(wy0) - 1), vx1 = Math.min(p.W - 1, Math.ceil(wx1) + 1), vy1 = Math.min(p.H - 1, Math.ceil(wy1) + 4);
      // water shimmer
      for (let y = vy0; y <= vy1; y++) for (let x = vx0; x <= vx1; x++) {
        const i = y * p.W + x;
        if (p.terrain[i] === 1 && !p.path[i]) {
          const ph = (now * 0.001 + hash(i) * 6) % 3;
          if (ph < 1) { c.fillStyle = `rgba(255,255,255,${0.25 * Math.sin(ph * Math.PI)})`; c.fillRect(x * T + 6 + hash(i * 3) * 14, y * T + 10 + hash(i * 9) * 12, 8, 1.5); }
        }
        if (p.litter[i] || p.vomit[i]) {
          for (let k = 0; k < p.litter[i]; k++) {
            const h1 = hash(i * 13 + k), h2 = hash(i * 29 + k);
            c.fillStyle = ['#ffffff', '#f2c14e', '#e85d5d', '#7ec8f2'][k % 4];
            c.fillRect(x * T + 5 + h1 * 20, y * T + 5 + h2 * 20, 3, 2.2);
          }
          for (let k = 0; k < p.vomit[i]; k++) { c.fillStyle = 'rgba(140,190,60,0.85)'; ell(c, x * T + 9 + hash(i + k * 5) * 14, y * T + 10 + hash(i * 3 + k) * 12, 4.5, 3); c.fill(); }
        }
      }
      // ghost tiles under build cursor
      if (ui && ui.ghost) this.drawGhostTiles(c, p, ui.ghost);
      // sort dynamic things
      const list = [];
      for (const b of p.buildings.values()) {
        const cat = DEFS[b.type].cat;
        if (cat === 'scenery') { if (b.type === 'fountain' && b.x + 2 >= vx0 && b.x <= vx1 && b.y + 2 >= vy0 && b.y <= vy1) list.push([b.y + b.h - 0.01, 3, b]); continue; }
        if (b.tb) { if (b.tb[2] < vx0 - 1 || b.tb[0] > vx1 + 1 || b.tb[3] < vy0 || b.tb[1] > vy1 + 5) continue; }
        else if (b.x + b.w < vx0 - 3 || b.x > vx1 + 1 || b.y + b.h < vy0 || b.y > vy1 + 5) continue;
        list.push([b.y + b.h - 0.01, 0, b]);
      }
      const gs = [];
      for (const g of p.guests) {
        if (g.state === 'ride') continue;
        if (g.x < vx0 || g.x > vx1 + 1 || g.y < vy0 || g.y > vy1 + 1) continue;
        list.push([g.y, 1, g]); gs.push(g);
      }
      for (const s of p.staff) if (s.x >= vx0 && s.x <= vx1 + 1 && s.y >= vy0 && s.y <= vy1 + 1) list.push([s.y, 2, s]);
      list.sort((a, b) => a[0] - b[0]);
      const rain = !!(p.weather && p.weather.rain);
      for (const [, k, o] of list) {
        if (k === 0) {
          const cat = DEFS[o.type].cat;
          if (ui && ui.selected === o) { c.strokeStyle = '#ffe066'; c.lineWidth = 3; rr(c, o.x * T - 2, o.y * T - 2, o.w * T + 4, o.h * T + 4, 8); c.stroke(); }
          if (cat === 'ride') drawRide(c, o, now); else drawStall(c, o, now);
          if (o.tt && !o.done && ui && ui.selected === o) drawTrackCursor(c, o, now);
          this.drawStatus(c, o, now);
        } else if (k === 1) drawGuest(c, o, z, rain);
        else if (k === 2) drawStaff(c, o);
        else if (k === 3) this.drawFountainSpray(c, o, now);
      }
      // coaster track over paths and trains go above guests
      for (const [, k, o] of list) {
        if (k !== 0 || !o.tt) continue;
        for (const t of o.tt) if (t.t !== 4 && p.path[t.y * p.W + t.x]) drawTrackTile(c, t);
        if (o.done) drawTrain(c, o);
      }
      if (ui && ui.ghost && ui.ghost.type && ui.ghost.show) this.drawGhostBuilding(c, p, ui.ghost, now);
      if (ui && ui.night !== false) this.drawNight(c, p, now, vx0, vy0, vx1, vy1, sc, ox, oy);
      if (ui && ui.selectedGuest) { const g = ui.selectedGuest; c.strokeStyle = '#ffe066'; c.lineWidth = 1.5; ell(c, g.x * T, g.y * T, 7, 3.5); c.stroke(); }
      if (rain) this.drawRain(c, now);
      // thoughts
      if (z >= 0.65) {
        let shown = 0;
        for (const g of gs) {
          if (g.thoughtT <= 0 || !g.thought || shown > 40) continue;
          const e = THOUGHT_EMOJI[g.thought]; if (!e) continue;
          shown++;
          const a = Math.min(1, g.thoughtT, (4 - g.thoughtT) * 3);
          c.globalAlpha = a;
          const x = g.x * T, y = g.y * T - 26;
          c.fillStyle = '#fff'; ell(c, x, y, 8, 7); c.fill();
          c.beginPath(); c.moveTo(x - 2, y + 5); c.lineTo(x, y + 10); c.lineTo(x + 3, y + 5); c.fill();
          const sp = emojiSprite(e, 11);
          c.drawImage(sp, x - sp.width / 2, y - sp.height / 2);
          c.globalAlpha = 1;
        }
      }
      // floaters
      for (let k = this.floaters.length - 1; k >= 0; k--) {
        const f = this.floaters[k];
        f.t += 1 / 60;
        if (f.t > 1.4) { this.floaters.splice(k, 1); continue; }
        c.globalAlpha = Math.max(0, 1 - f.t / 1.4);
        c.font = 'bold 11px sans-serif'; c.textAlign = 'center';
        c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillText(f.text, f.x * T + 1, f.y * T - f.t * 22 + 1);
        c.fillStyle = f.col || '#7CFC8a'; c.fillText(f.text, f.x * T, f.y * T - f.t * 22);
        c.globalAlpha = 1;
      }
    }
    lightSprite(rgb, a) {
      const key = rgb + a;
      this.lights = this.lights || {};
      if (this.lights[key]) return this.lights[key];
      const s = document.createElement('canvas'); s.width = s.height = 64;
      const x = s.getContext('2d');
      const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(0.5, `rgba(${rgb},${a * 0.55})`); g.addColorStop(1, `rgba(${rgb},0)`);
      x.fillStyle = g; x.fillRect(0, 0, 64, 64);
      return (this.lights[key] = s);
    }
    drawRain(c, now) {
      c.save(); c.setTransform(1, 0, 0, 1, 0, 0);
      const W = this.canvas.width, H = this.canvas.height, d = this.dpr;
      c.fillStyle = 'rgba(40,55,80,0.18)'; c.fillRect(0, 0, W, H);
      c.strokeStyle = 'rgba(200,220,255,0.45)'; c.lineWidth = 1.2 * d;
      c.beginPath();
      const n = Math.min(260, Math.round(W * H / (d * d) / 2600));
      for (let k = 0; k < n; k++) {
        const sp = 0.7 + hash(k * 3 + 1) * 0.5;
        const y = (hash(k) * H + now * sp * d) % H;
        const x = (hash(k * 7 + 2) * W + y * 0.2) % W;
        c.moveTo(x, y); c.lineTo(x - 3 * d, y - 12 * d);
      }
      c.stroke();
      c.restore();
    }
    darkness(p) {
      const DAY = 90; // game seconds per day/night cycle
      const ph = (p.t % DAY) / DAY;
      const v = (Math.cos(2 * Math.PI * (ph - 0.85)) - 0.55) / 0.45;
      return Math.max(0, Math.min(1, v)) * 0.58;
    }
    drawNight(c, p, now, vx0, vy0, vx1, vy1, sc, ox, oy) {
      const dark = this.darkness(p);
      if (dark < 0.02) return;
      // The light layer is drawn in map space at 8 px per tile and rebuilt only when the map,
      // the light level or which rides are lit changes, so panning and zooming reuse it.
      const S = 8, K = S / T;
      const W = p.W * S, H = p.H * S;
      const m = this.nightCv || (this.nightCv = document.createElement('canvas'));
      let lit = '';
      for (const b of p.rides || []) lit += (b.open && !b.broken) ? '1' : '0';
      const key = [W, H, p.ver, Math.round(dark * 40), lit].join('|');
      if (this.nightKey !== key) {
        this.nightKey = key;
        if (m.width !== W || m.height !== H) { m.width = W; m.height = H; }
        const n = m.getContext('2d');
        n.globalCompositeOperation = 'source-over'; n.globalAlpha = 1;
        n.setTransform(1, 0, 0, 1, 0, 0);
        n.clearRect(0, 0, W, H);
        n.fillStyle = `rgba(14,18,52,${dark})`; n.fillRect(0, 0, W, H);
        n.setTransform(K, 0, 0, K, 0, 0);
        n.globalCompositeOperation = 'destination-out';
        const hs = this.lightSprite('0,0,0', 1);
        const lights = [];
        const hole = (x, y, r, k) => { n.globalAlpha = k; n.drawImage(hs, x - r, y - r, r * 2, r * 2); };
        for (let i = 0; i < p.item.length; i++) if (p.item[i] === 3) { const x = (i % p.W) * T + 5, y = Math.floor(i / p.W) * T + 12; hole(x, y, T * 2.6, 0.95); lights.push([x, y, 50, '255,200,110']); }
        for (const b of p.buildings.values()) {
          const d = DEFS[b.type];
          if (d.cat === 'scenery') continue;
          const cx = (b.x + b.w / 2) * T, cy = (b.y + b.h / 2) * T;
          const on = b.open && !b.broken;
          hole(cx, cy, Math.max(b.w, b.h) * T * (on ? 0.85 : 0.5), on ? 0.85 : 0.4);
          if (on) lights.push([cx, cy, Math.max(b.w, b.h) * T * 0.7, d.cat === 'ride' ? '255,150,190' : '255,210,140']);
        }
        hole((p.gate % p.W) * T + T / 2, (p.H - 1) * T, T * 3, 0.9);
        n.globalCompositeOperation = 'source-over';
        n.globalAlpha = 0.16 * dark / 0.58;
        for (const [x, y, r, rgb] of lights) n.drawImage(this.lightSprite(rgb, 1), x - r, y - r, r * 2, r * 2);
        n.globalAlpha = 1;
      }
      // c already has the world transform
      c.imageSmoothingEnabled = true;
      c.drawImage(m, 0, 0, p.W * T, p.H * T);
      // outside the map: plain dark
      c.fillStyle = `rgba(14,18,52,${dark})`;
      const big = 4000;
      c.fillRect(-big, -big, p.W * T + big * 2, big); c.fillRect(-big, p.H * T, p.W * T + big * 2, big);
      c.fillRect(-big, 0, big, p.H * T); c.fillRect(p.W * T, 0, big, p.H * T);
      // twinkling bulbs on running rides
      for (const b of p.rides || []) {
        if (!b.open || b.broken || b.x + b.w < vx0 || b.x > vx1 + 1 || b.y + b.h < vy0 || b.y > vy1 + 1) continue;
        const x0 = b.x * T, y0 = b.y * T, w = b.w * T, h = b.h * T, cols = ['#ffe08a', '#ff8fb1', '#8fd3ff'];
        for (let k = 0; k < 10; k++) {
          const on = ((Math.floor(now / 300) + k) % 3) !== 0;
          if (!on) continue;
          const u = k / 10, px = u < 0.5 ? x0 + 4 + u * 2 * (w - 8) : x0 + w - 4 - (u - 0.5) * 2 * (w - 8);
          const py = u < 0.5 ? y0 + h - 3 : y0 + 3;
          c.fillStyle = cols[k % 3]; c.globalAlpha = dark / 0.58; c.fillRect(px - 1.2, py - 1.2, 2.4, 2.4);
        }
        c.globalAlpha = 1;
      }
    }
    drawFountainSpray(c, b, now) {
      const fx = b.x * T + T, fy = b.y * T + T - 12;
      for (let k = 0; k < 10; k++) {
        const ph = ((now * 0.0012 + k / 10) % 1);
        const ang = k / 10 * TAU;
        const r = ph * 16, hgt = Math.sin(ph * Math.PI) * 14;
        c.fillStyle = `rgba(210,240,255,${0.9 - ph * 0.6})`;
        ell(c, fx + Math.cos(ang) * r, fy + Math.sin(ang) * r * 0.6 - hgt + 6, 1.6, 1.6); c.fill();
      }
    }
    drawStatus(c, b, now) {
      const x = (b.x + b.w / 2) * T, y = b.y * T - (DEFS[b.type].cat === 'ride' ? 6 : 12);
      let icon = null;
      if (b.broken) icon = '🔧';
      else if (!b.open) icon = '⛔';
      else if (!b.connected) icon = '⚠️';
      if (!icon) return;
      if (b.broken) {
        for (let k = 0; k < 3; k++) { const ph = (now * 0.0008 + k / 3) % 1; c.fillStyle = `rgba(90,90,90,${0.5 - ph * 0.5})`; ell(c, x + Math.sin(ph * 6 + k) * 5, b.y * T + 10 - ph * 30, 4 + ph * 6, 4 + ph * 6); c.fill(); }
      }
      const pulse = 1 + Math.sin(now * 0.008) * 0.12;
      const sp = emojiSprite(icon, 16);
      c.fillStyle = 'rgba(255,255,255,0.9)'; ell(c, x, y, 12 * pulse, 12 * pulse); c.fill();
      c.drawImage(sp, x - sp.width / 2, y - sp.height / 2);
    }
    drawGhostTiles(c, p, gh) {
      for (const t of gh.tiles || []) {
        c.fillStyle = t.ok ? 'rgba(120,255,140,0.35)' : 'rgba(255,80,80,0.4)';
        c.fillRect(t.x * T, t.y * T, T, T);
      }
    }
    drawGhostBuilding(c, p, gh, now) {
      const d = DEFS[gh.type];
      c.globalAlpha = gh.ok ? 0.75 : 0.4;
      const fake = { id: 1, type: gh.type, x: gh.x, y: gh.y, w: d.w, h: d.h, anim: now * 0.001, phase: 'load', runT: 0, riders: [], open: true, connected: true };
      if (d.cat === 'ride') drawRide(c, fake, now);
      else if (d.cat === 'scenery') { drawScenery(c, gh.type, gh.x * T, gh.y * T, 0.5); }
      else if (d.cat === 'pathitem') { drawPathItem(c, { bench: 1, bin: 2, lamp: 3 }[gh.type], gh.x * T, gh.y * T); }
      else drawStall(c, fake, now);
      c.globalAlpha = 1;
      // entrance hint arrow
      if (d.cat !== 'scenery' && d.cat !== 'pathitem') {
        c.fillStyle = gh.ok ? '#fff' : '#ffb3b3';
        const ax = (gh.x + d.w / 2) * T, ay = (gh.y + d.h) * T + 4;
        c.beginPath(); c.moveTo(ax - 5, ay); c.lineTo(ax + 5, ay); c.lineTo(ax, ay + 7); c.closePath(); c.fill();
      }
    }
    addFloater(x, y, text, col) { if (this.floaters.length < 40) this.floaters.push({ x, y, text, col, t: 0 }); }

    // thumbnail for build menu cards
    thumb(type, size) {
      const d = DEFS[type];
      const cv = document.createElement('canvas');
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      cv.width = cv.height = size * dpr;
      cv.style.width = cv.style.height = size + 'px';
      const c = cv.getContext('2d');
      const extra = { wheel: 1.6, swings: 1.3, tower: 3.6, drop: 4.4, ship: 1.2 }[type] || (d.cat === 'scenery' ? 1.2 : 1.1);
      const wpx = d.w * T, hpx = d.h * T * extra;
      const s = Math.min(size / (wpx + 8), size / (hpx + 8)) * dpr;
      c.setTransform(s, 0, 0, s, (size * dpr - wpx * s) / 2, (size * dpr - d.h * T * s) / 2 + (hpx - d.h * T) * s / 2);
      const fake = { id: 3, type, x: 0, y: 0, w: d.w, h: d.h, anim: 0.7, phase: 'load', runT: 0, riders: [], open: true, connected: true };
      if (d.cat === 'ride') drawRide(c, fake, 0);
      else if (d.cat === 'scenery') drawScenery(c, type, 0, 0, 0.4);
      else if (d.cat === 'pathitem') { c.fillStyle = '#dcc79e'; c.fillRect(0, 0, T, T); drawPathItem(c, { bench: 1, bin: 2, lamp: 3 }[type], 0, 0); }
      else drawStall(c, fake, 0);
      return cv;
    }
  }

  root.PT_RENDER = { Renderer, THOUGHT_EMOJI, STALL_ICON, emojiSprite, drawGuest, T };
})(this);
