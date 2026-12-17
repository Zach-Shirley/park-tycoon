// Park Tycoon — tiny synthesized sound kit (no audio files).
(function (root) {
  'use strict';
  let ctx = null, master = null, muted = false;
  const last = {};
  function ensure() {
    if (ctx) return ctx;
    const AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.35;
    master.connect(ctx.destination);
    return ctx;
  }
  function tone(freq, dur, type, vol, slide, delay) {
    const c = ensure(); if (!c || muted) return;
    const t = c.currentTime + (delay || 0);
    const o = c.createOscillator(), g = c.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol || 0.3, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, vol, freq) {
    const c = ensure(); if (!c || muted) return;
    const n = Math.floor(c.sampleRate * dur);
    const buf = c.createBuffer(1, n, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const s = c.createBufferSource(); s.buffer = buf;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq || 800;
    const g = c.createGain(); g.gain.value = vol || 0.2;
    s.connect(f); f.connect(g); g.connect(master); s.start();
  }
  const SFX = {
    click: () => tone(660, 0.05, 'triangle', 0.15),
    place: () => { tone(180, 0.12, 'square', 0.12, 0.6); noise(0.08, 0.15, 400); },
    path: () => tone(320, 0.04, 'triangle', 0.08),
    remove: () => { noise(0.18, 0.2, 300); tone(140, 0.15, 'sawtooth', 0.08, 0.5); },
    cash: () => { tone(1320, 0.07, 'square', 0.06); tone(1760, 0.12, 'square', 0.06, 1, 0.06); },
    error: () => tone(160, 0.18, 'sawtooth', 0.12, 0.8),
    breakdown: () => { tone(300, 0.25, 'sawtooth', 0.14, 0.4); noise(0.3, 0.2, 200); },
    fixed: () => { tone(523, 0.09, 'triangle', 0.15); tone(784, 0.14, 'triangle', 0.15, 1, 0.09); },
    buy: () => { tone(523, 0.08, 'triangle', 0.18); tone(659, 0.08, 'triangle', 0.18, 1, 0.08); tone(784, 0.16, 'triangle', 0.18, 1, 0.16); },
    win: () => { [523, 659, 784, 1046, 784, 1046].forEach((f, k) => tone(f, 0.22, 'triangle', 0.2, 1, k * 0.13)); },
    ach: () => { tone(880, 0.1, 'triangle', 0.18); tone(1175, 0.2, 'triangle', 0.18, 1, 0.1); },
    scream: () => tone(900 + Math.random() * 300, 0.5, 'sine', 0.04, 0.7),
    month: () => tone(440, 0.08, 'sine', 0.08),
  };
  function play(name, minGap) {
    if (muted) return;
    const now = performance.now();
    if (minGap && last[name] && now - last[name] < minGap) return;
    last[name] = now;
    try { SFX[name] && SFX[name](); } catch (e) { /* audio is optional */ }
  }
  function setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : 0.35; }
  function unlock() { const c = ensure(); if (c && c.state === 'suspended') c.resume(); }
  root.PT_AUDIO = { play, setMuted, unlock, get muted() { return muted; } };
})(this);
