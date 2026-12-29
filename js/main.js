// Park Tycoon — app shell: loop, input, UI panels, saves.
(function () {
  'use strict';
  const { DEFS, STAFF, CAMPAIGNS, SCENARIOS, ACHIEVEMENTS, MONTH_SECONDS } = PT_DATA;
  const { Park, YEAR_SECONDS } = PT_SIM;
  const { Renderer, THOUGHT_EMOJI } = PT_RENDER;
  const A = PT_AUDIO;
  const PFX = 'park-tycoon:';
  const OFFLINE_CAP = 8 * 3600; // seconds
  const OFFLINE_RATE = 0.5;

  const $ = (s) => document.querySelector(s);
  const canvas = $('#view');
  const R = new Renderer(canvas);

  // ---------- storage ----------
  function load(key, def) { try { const v = localStorage.getItem(PFX + key); return v ? JSON.parse(v) : def; } catch (e) { return def; } }
  function store(key, v) { try { localStorage.setItem(PFX + key, JSON.stringify(v)); return true; } catch (e) { return false; } }
  const meta = Object.assign({ v: 1, last: null, done: {}, ach: {}, muted: false, visitors: 0, tut: false, speed: 1 }, load('meta', {}));
  function saveMeta() { store('meta', meta); }
  function clearToasts(key) { for (const t of [...document.querySelectorAll('#toasts .toast')]) if (t.dataset.key === key) t.remove(); }
  A.setMuted(!!meta.muted);

  // ---------- state ----------
  let park = null;
  let speed = meta.speed || 1;
  let paused = false;
  let holdClock = false; // a brand-new park waits for its first ride before the clock runs
  let tool = null; // {kind:'path'|'build'|'bulldoze', type}
  let drawerCat = null;
  let panel = null; // {kind, ref, tab}
  let selected = null, selectedGuest = null, follow = false;
  let ghost = null;
  let lastSave = 0, lastHud = 0, lastPanel = 0, lastAch = 0;
  let hiddenAt = 0;
  let visitorsSeen = 0, repairsSeen = 0;

  // ---------- formatting ----------
  function fmt(n) {
    const neg = n < 0; n = Math.abs(n);
    let s;
    if (n >= 1e12) s = (n / 1e12).toFixed(2) + 'T';
    else if (n >= 1e9) s = (n / 1e9).toFixed(2) + 'B';
    else if (n >= 1e6) s = (n / 1e6).toFixed(2) + 'M';
    else s = Math.round(n).toLocaleString('en-US');
    return (neg ? '-' : '') + s;
  }
  const money = (n) => (n < 0 ? '-$' : '$') + fmt(Math.abs(n));
  const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ---------- toasts ----------
  function toast(msg, cls, ms, key) {
    if (key) clearToasts(key);
    for (const t of [...$('#toasts').children]) if (t.innerHTML === msg) t.remove();
    const el = document.createElement('div');
    el.className = 'toast ' + (cls || '');
    if (key) el.dataset.key = key;
    el.innerHTML = msg;
    $('#toasts').appendChild(el);
    while ($('#toasts').children.length > 4) $('#toasts').firstChild.remove();
    setTimeout(() => el.remove(), ms || 2600);
  }

  // ---------- park lifecycle ----------
  function savePark() {
    if (!park) return;
    const ok = store('save:' + park.scn.id, park.toSave());
    meta.last = park.scn.id; saveMeta();
    lastSave = performance.now();
    if (!ok && !savePark.warned) { savePark.warned = true; toast('⚠️ Could not save: browser storage is full. Restart an old scenario from the menu to free space.', '', 6000); }
    return ok;
  }
  function startPark(id, fresh) {
    if (park) savePark();
    holdClock = false;
    const saved = !fresh && load('save:' + id, null);
    let offline = null;
    if (saved) {
      try {
        park = Park.fromSave(saved);
        const away = (Date.now() - (saved.savedAt || Date.now())) / 1000;
        offline = applyOffline(away);
      } catch (e) { console.error(e); park = new Park(id); toast('Old save could not be read; started fresh.'); }
    } else {
      park = new Park(id);
    }
    meta.last = id; saveMeta();
    visitorsSeen = park.stats.visitors; repairsSeen = park.stats.repairs;
    selected = null; selectedGuest = null; closePanel(); setTool(null); closeDrawer();
    // camera: start near the entrance
    R.resize();
    R.cam.z = window.innerWidth < 640 ? 0.85 : 1.15;
    R.cam.x = park.W / 2; R.cam.y = park.H - (R.vh / (R.cam.z * 32)) * 0.42;
    clampCam();
    hideModal();
    updateHud(true);
    if (offline) showOffline(offline);
    else if (!saved) showIntro();
    savePark();
  }
  function applyOffline(away) {
    if (!park || away < 60) return null;
    const secs = Math.min(away, OFFLINE_CAP);
    const rate = Math.max(0, park.incomeRate);
    const yearCap = rate * YEAR_SECONDS; // never more than one in-game year of profit
    const raw = rate * secs * OFFLINE_RATE;
    const earned = Math.round(Math.min(raw, yearCap));
    if (earned <= 0) return { away, secs, earned: 0 };
    park.cash += earned;
    park.fin.entry += earned; // shows up in this month's income
    return { away, secs, earned, yearCapped: raw > yearCap };
  }
  function showOffline(o) {
    const h = (s) => s >= 3600 ? (s / 3600).toFixed(1) + ' h' : Math.round(s / 60) + ' min';
    showModal(`<h2>Welcome back!</h2>
      <p>You were away for <b>${h(o.away)}</b>${o.away > OFFLINE_CAP ? ' (counted up to 8 h)' : ''}.</p>
      <p>${o.earned > 0 ? `Your park kept a skeleton crew running and earned <b class="pos">${money(o.earned)}</b> (half your usual net rate${o.yearCapped ? ', capped at one park-year of profit' : ''}).` : 'Your park was not making a profit, so nothing was earned while you were away.'}</p>
      <p class="muted">The calendar waits for you: guests, goals and breakdowns only move while you play.</p>
      <button class="bigplay" data-act="closeModal">Back to the park</button>`);
  }
  function showIntro() {
    const s = park.scn;
    showModal(`<h2>${esc(s.name)}</h2><p>${esc(s.blurb)}</p>
      ${s.sandbox ? '<p>No goals. Build whatever you like.</p>' : `<p><b>Goal:</b> ${s.goalGuests} guests in the park and a rating of ${s.goalRating}${coasterGoal(s)}, all at once, by <b>${park.deadlineText()}</b>.</p>`}
      ${s.hot ? '<p>🥵 <b>Hot summers:</b> from June to August heatwaves make guests thirsty and send them to water rides (💦). The Splash Pad is ready to build.</p>' : ''}
      ${s.rainy ? '<p>🌧️ <b>Rainy here:</b> open-air rides empty in the rain. Covered rides (☂️) and water rides (💦) keep running, and River Rapids is ready to build.</p>' : ''}
      <p class="muted">Starting cash ${money(park.cash)}. Guests arrive at the gate at the bottom of the map.</p>
      <button class="bigplay" data-act="openGates">Open the gates</button>`);
  }

  // ---------- modal ----------
  function showModal(html) { $('#modalCard').innerHTML = html; $('#modal').classList.remove('hidden'); }
  function hideModal() { $('#modal').classList.add('hidden'); }
  function scenarioUnlocked(i) {
    const s = SCENARIOS[i];
    if (s.sandbox || i < 2 || meta.done[s.id] || load('save:' + s.id, null)) return true;
    if (s.after) return !!meta.done[s.after];
    return !!meta.done[SCENARIOS[i - 1].id];
  }
  function coasterGoal(s) { return s.goalCoaster ? ` and a custom coaster with excitement ${s.goalCoaster}+` : ''; }
  function showTitle() {
    const last = meta.last;
    const rows = SCENARIOS.map((s, i) => {
      const un = scenarioUnlocked(i);
      const has = !!load('save:' + s.id, null);
      const st = meta.done[s.id] ? '<span class="st pos">✓ Done</span>' : (has ? '<span class="st">In progress</span>' : (un ? '<span class="st">New</span>' : '<span class="st">🔒</span>'));
      return `<div class="scn ${un ? '' : 'locked'}" data-act="${un ? 'pick' : 'lockedScn'}" data-id="${s.id}">
        <div class="t">${esc(s.name)}</div>${st}
        <div class="d">${s.sandbox ? 'No goals, $1M' : `${s.goalGuests} guests · rating ${s.goalRating}${s.goalCoaster ? ' · 🎢 ' + s.goalCoaster + '+' : ''} · ${s.years * 8} months`} — ${esc(s.blurb)}</div>
      </div>`;
    }).join('');
    const got = Object.keys(meta.ach).length;
    showModal(`<h1>Park Tycoon</h1>
      <p>Lay paths, build rides and stalls, hire staff and keep the crowds smiling.</p>
      <button class="bigplay" data-act="play">${last && load('save:' + last, null) ? '▶ Continue ' + esc(SCENARIOS.find(s => s.id === last).name) : '▶ Play'}</button>
      <button class="btn samplebtn" data-act="sample">🎢 Ride a sample coaster</button>
      <h2 style="margin-top:14px">Scenarios</h2>${rows}
      <div class="btns" style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">
        <button class="btn" data-act="achievements">🏆 Achievements ${got}/${ACHIEVEMENTS.length}</button>
        ${park ? '<button class="btn" data-act="closeModal">Back to park</button>' : ''}
      </div>`);
  }
  function showScnMenu(id) {
    const s = SCENARIOS.find(x => x.id === id);
    const has = !!load('save:' + id, null);
    if (!has) { startPark(id, true); return; }
    showModal(`<h2>${esc(s.name)}</h2><p>${esc(s.blurb)}</p>
      <button class="bigplay" data-act="cont" data-id="${id}">▶ Continue</button>
      <button class="btn" data-act="restart" data-id="${id}">Restart from scratch</button>
      <button class="btn" data-act="title">Back</button>`);
  }
  function showAchievements() {
    const rows = ACHIEVEMENTS.map(a => `<div class="ach ${meta.ach[a.id] ? '' : 'lock'}"><span>${meta.ach[a.id] ? '🏆' : '🔒'}</span><span><b>${esc(a.name)}</b><div>${esc(a.desc)}</div></span></div>`).join('');
    showModal(`<h2>Achievements ${Object.keys(meta.ach).length}/${ACHIEVEMENTS.length}</h2>${rows}<div style="margin-top:12px"><button class="btn pri" data-act="title">Back</button></div>`);
  }
  $('#modal').addEventListener('click', (e) => {
    const t = e.target.closest('[data-act]');
    if (!t) return;
    A.unlock(); A.play('click');
    const act = t.dataset.act, id = t.dataset.id;
    if (act === 'closeModal') hideModal();
    else if (act === 'openGates') { hideModal(); if (park && !park.rides.length && park.t < 1) holdClock = true; updateHud(); }
    else if (act === 'play') { const last = meta.last; if (last && load('save:' + last, null)) startPark(last); else startPark('s1', true); }
    else if (act === 'pick') showScnMenu(id);
    else if (act === 'cont') startPark(id);
    else if (act === 'restart') { if (confirm('Restart this scenario? Your progress in it will be lost.')) { localStorage.removeItem(PFX + 'save:' + id); startPark(id, true); } }
    else if (act === 'retry') { localStorage.removeItem(PFX + 'save:' + id); startPark(id, true); }
    else if (act === 'title') { savePark(); showTitle(); }
    else if (act === 'sample') { const s = PT_RIDE.samplePark(Park); if (s) startRide(s.park, s.b, true); }
    else if (act === 'achievements') showAchievements();
    else if (act === 'lockedScn') toast('Finish the previous scenario to unlock this one.');
  });

  // ---------- HUD ----------
  function updateHud(force) {
    if (!park) return;
    const cash = $('#stCash');
    cash.textContent = money(park.cash);
    cash.classList.toggle('neg', park.cash < 0);
    $('#stGuests').textContent = '👥 ' + fmt(park.guests.length);
    $('#stRating').textContent = '⭐ ' + Math.round(park.rating);
    $('#stDate').textContent = `${meta.night !== false && R.darkness(park) > 0.2 ? '🌙 ' : '☀️ '}${park.weather.rain ? '🌧️ ' : ''}${park.weather.hot ? '🥵 ' : ''}${park.monthName} ${park.day}, Year ${park.year}`;
    const s = park.scn, g = $('#goal');
    if (s.sandbox) { g.textContent = '🏖️ Sandbox'; g.className = ''; }
    else {
      const gp = Math.min(1, park.guests.length / s.goalGuests), rp = Math.min(1, park.rating / s.goalRating);
      const left = s.years * YEAR_SECONDS - park.t;
      const monthsLeft = Math.max(0, Math.ceil(left / MONTH_SECONDS));
      g.className = park.completed ? 'won' : (park.failed ? 'lost' : '');
      g.innerHTML = park.completed ? '🏆 Goal complete!' :
        `🎯 👥${park.guests.length}/${s.goalGuests}<span class="bar"><i style="width:${gp * 100}%"></i></span> ⭐${Math.round(park.rating)}/${s.goalRating}<span class="bar"><i style="width:${rp * 100}%"></i></span>${s.goalCoaster ? ` 🎢${park.bestCustomExc().toFixed(1)}/${s.goalCoaster} ` : ''}${park.failed ? 'Deadline passed' : monthsLeft + ' mo left'}`;
    }
    $('#btnPause').classList.toggle('on', paused || holdClock);
    $('#btnPause').textContent = paused || holdClock ? '▶' : '⏸';
    $('#btnSpeed').textContent = speed + '×';
    $('#btnMute').textContent = meta.muted ? '🔇' : '🔊';
    if (holdClock && park.rides.length) { holdClock = false; toast('🎢 Your first ride is in, so the clock is running. Guests are on their way!', 'good', 3500); }
    $('#paused').classList.toggle('hidden', !paused && !holdClock);
    $('#paused').textContent = paused ? '⏸ Paused' : '⏳ Clock starts with your first ride';
    { const sb = $('#subhud').getBoundingClientRect().bottom; $('#coach').style.top = Math.round(sb + 8) + 'px'; }
  }
  $('#btnPause').onclick = () => { A.unlock(); if (holdClock) { holdClock = false; paused = false; A.play('click'); updateHud(); return; } paused = !paused; A.play('click'); updateHud(); toast(paused ? '⏸ Paused. Tap ▶ to carry on.' : '▶ Running again.', '', 1400, 'pause'); };
  $('#btnSpeed').onclick = () => { A.unlock(); speed = speed === 1 ? 2 : speed === 2 ? 4 : 1; paused = false; meta.speed = speed; saveMeta(); A.play('click'); updateHud(); };
  $('#btnMute').onclick = () => { meta.muted = !meta.muted; A.setMuted(meta.muted); saveMeta(); A.unlock(); A.play('click'); updateHud(); };
  $('#btnMenu').onclick = () => { A.unlock(); A.play('click'); savePark(); showTitle(); };
  $('#goal').onclick = () => openPanel('park', null, 'overview');

  // ---------- toolbar & drawer ----------
  const CATS = {
    rides: () => Object.keys(DEFS).filter(k => DEFS[k].cat === 'ride'),
    food: () => Object.keys(DEFS).filter(k => ['food', 'drink', 'shop', 'umbrella'].includes(DEFS[k].cat)),
    amenities: () => ['toilets', 'aid', 'bench', 'bin', 'lamp'],
    scenery: () => Object.keys(DEFS).filter(k => DEFS[k].cat === 'scenery'),
  };
  const thumbCache = {};
  function thumb(type) { if (!thumbCache[type]) thumbCache[type] = R.thumb(type, 60); return thumbCache[type].cloneNode ? cloneCanvas(thumbCache[type]) : thumbCache[type]; }
  function cloneCanvas(src) { const c = document.createElement('canvas'); c.width = src.width; c.height = src.height; c.style.width = src.style.width; c.style.height = src.style.height; c.getContext('2d').drawImage(src, 0, 0); return c; }
  function openDrawer(cat) {
    drawerCat = cat;
    const d = $('#drawer');
    d.innerHTML = '';
    for (const type of CATS[cat]()) {
      const def = DEFS[type];
      const un = park.unlocked.has(type);
      const el = document.createElement('button');
      el.className = 'card-item' + (un ? '' : ' locked') + (un && park.cash < park.costOf(type) ? ' poor' : '') + (tool && tool.type === type ? ' sel' : '');
      el.dataset.type = type;
      el.appendChild(thumb(type));
      const info = def.custom ? '<span class="ex">You design the track</span>' : def.cat === 'ride' ? `<span class="ex">Thrill ${def.exc.toFixed(1)} · Intensity ${def.int.toFixed(1)}${def.wet ? " · 💦" : def.covered ? " · ☂️" : ""}</span>` : `<span class="ex">${esc(def.desc.split('.')[0])}</span>`;
      el.insertAdjacentHTML('beforeend', `<span class="nm">${esc(def.name)}</span>${info}<span class="cost">${un ? money(park.costOf(type)) : '🔬 ' + money(def.research)}</span>`);
      el.title = def.desc;
      d.appendChild(el);
    }
    d.classList.remove('hidden');
    markToolbar();
    requestAnimationFrame(revealPath);
  }
  // The build drawer covers the bottom of the screen (a third of a phone). If no path is left in view
  // above it, ease the camera so the nearest path sits in the open band, where the player will build.
  function revealPath() {
    if (!park || !drawerCat) return;
    measureCover();
    const top = cover.t, bot = R.vh - cover.b, band = bot - top;
    if (band < 80) return;
    const cx = R.vw / 2 - cover.r / 2, cy = top + band / 2;
    let best = null, bd = Infinity, inView = false;
    const P = park;
    for (let i = 0; i < P.path.length; i++) {
      if (!P.path[i]) continue;
      const [sx, sy] = R.worldToScreen((i % P.W) + 0.5, ((i / P.W) | 0) + 0.5);
      if (sx > 20 && sx < R.vw - cover.r - 20 && sy > top + 24 && sy < bot - 24) { inView = true; break; }
      const dd = Math.hypot(sx - cx, sy - cy);
      if (dd < bd) { bd = dd; best = [sx, sy]; }
    }
    if (inView || !best) return;
    const k = R.cam.z * 32, save = { x: R.cam.x, y: R.cam.y };
    R.cam.x += (best[0] - cx) / k; R.cam.y += (best[1] - (bot - band * 0.3)) / k;
    clampCam();
    camGoal = { x: R.cam.x, y: R.cam.y }; R.cam.x = save.x; R.cam.y = save.y;
  }
  function closeDrawer() { drawerCat = null; $('#drawer').classList.add('hidden'); markToolbar(); }
  $('#drawer').addEventListener('click', (e) => {
    const el = e.target.closest('.card-item'); if (!el) return;
    A.unlock();
    const type = el.dataset.type;
    if (!park.unlocked.has(type)) { A.play('error'); toast(`${DEFS[type].name} must be bought in 🔬 Research first (${money(DEFS[type].research)}).`); openPanel('research'); return; }
    A.play('click');
    setTool({ kind: 'build', type });
    closeDrawer();
  });
  function markToolbar() {
    for (const b of document.querySelectorAll('#toolbar button')) {
      const t = b.dataset.tool;
      const on = (drawerCat === t) || (tool && tool.kind === 'path' && t === 'path') || (tool && tool.kind === 'bulldoze' && t === 'bulldoze') || (panel && panel.kind === t);
      b.classList.toggle('on', !!on);
    }
  }
  $('#toolbar').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || !park) return;
    A.unlock(); A.play('click');
    const t = b.dataset.tool;
    if (t === 'path') { if (tool && tool.kind === 'path') setTool(null); else { setTool({ kind: 'path' }); closeDrawer(); } return; }
    if (t === 'bulldoze') { if (tool && tool.kind === 'bulldoze') setTool(null); else { setTool({ kind: 'bulldoze' }); closeDrawer(); } return; }
    if (CATS[t]) { if (drawerCat === t) closeDrawer(); else { closePanel(); openDrawer(t); } return; }
    closeDrawer();
    if (panel && panel.kind === t) closePanel(); else openPanel(t, null, t === 'park' ? 'overview' : null);
  });
  function setTool(t) {
    tool = t; ghost = null;
    canvas.classList.toggle('build', !!t);
    const chip = $('#toolchip');
    if (!t) chip.classList.add('hidden');
    else {
      let label = '';
      if (t.kind === 'path') label = '🛤️ Paths: drag to lay · $12 a tile, bridges $40';
      else if (t.kind === 'bulldoze') label = '🚜 Remove: tap or drag';
      else if (t.kind === 'land') label = `🗺️ Buy land: tap a plot · ${money(park.landPrice())} each`;
      else { const d = DEFS[t.type]; label = `${esc(d.name)} · ${money(park.costOf(t.type))}` + (d.cat === 'pathitem' ? ' · tap a path, or drag along it' : (d.cat === 'scenery' ? ' · drag to plant' : ' · entrance faces the path')); }
      chip.innerHTML = `<span>${label}</span><button data-act="done">Done</button>`;
      chip.classList.remove('hidden');
    }
    markToolbar();
  }
  $('#toolchip').addEventListener('click', (e) => { if (e.target.closest('[data-act=done]')) { A.play('click'); setTool(null); } });

  // ---------- panels ----------
  let panelOpenT = 0;
  function openPanel(kind, ref, tab) {
    panel = { kind, ref, tab: tab || (panel && panel.kind === kind ? panel.tab : null) };
    if (kind !== 'guest') selectedGuest = null;
    if (kind !== 'building') selected = null;
    renderPanel();
    $('#panel').classList.remove('hidden');
    markToolbar();
  }
  function closePanel() { if (camHome) { camGoal = camHome; camHome = null; } panel = null; selected = null; selectedGuest = null; follow = false; $('#panel').classList.add('hidden'); markToolbar(); }
  // guests and rating month by month (last 12 months plus now), with the goal lines
  function trendChart(p) {
    const pts = p.history.slice(-12).map(f => ({ g: f.guests || 0, r: f.rating || 0, l: f.label })).concat([{ g: p.guests.length, r: Math.round(p.rating), l: 'now' }]);
    if (pts.length < 2) return '<div class="muted" style="margin:6px 0">📈 A chart of guests and rating appears here after the first month.</div>';
    const s = p.scn, W = 290, H = 84, pad = 4;
    const gMax = Math.max(10, s.goalGuests || 0, ...pts.map(q => q.g)) * 1.08;
    const X = i => pad + i * (W - pad * 2) / (pts.length - 1);
    const Yg = v => H - pad - v / gMax * (H - pad * 2), Yr = v => H - pad - v / 999 * (H - pad * 2);
    const line = (f, col) => `<polyline fill="none" stroke="${col}" stroke-width="2.2" stroke-linejoin="round" points="${pts.map((q, i) => X(i).toFixed(1) + ',' + f(q).toFixed(1)).join(' ')}"/>`;
    const goal = (y, col) => `<line x1="${pad}" x2="${W - pad}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${col}" stroke-width="1" stroke-dasharray="4 4" opacity="0.7"/>`;
    return `<div class="trend"><div class="muted">📈 Last ${pts.length - 1} months · <span style="color:#6be38b">● guests</span> <span style="color:#ffd43b">● rating</span>${s.sandbox ? '' : ' · dashed = goal'}</div>
      <svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" preserveAspectRatio="none" role="img" aria-label="Guests and rating by month">
        ${s.sandbox ? '' : goal(Yg(s.goalGuests), '#6be38b') + goal(Yr(s.goalRating), '#ffd43b')}
        ${line(q => Yg(q.g), '#6be38b')}${line(q => Yr(q.r), '#ffd43b')}
      </svg></div>`;
  }
  function bar(v, col) { return `<span class="bar"><i style="width:${Math.max(0, Math.min(100, v))}%;background:${col}"></i></span>`; }
  function needRow(label, v, col) { return `<div class="need"><span>${label}</span>${bar(v, col)}<span>${Math.round(v)}</span></div>`; }
  function renderPanel() {
    if (!panel || !park) return;
    const el = $('#panel');
    let h = '<button class="x" data-act="close">✕</button>';
    const p = park;
    if (panel.kind === 'building') {
      const b = panel.ref;
      if (!p.buildings.has(b.id)) { closePanel(); return; }
      const d = p.rdef(b);
      const status = b.tt && !b.done ? '<span class="tag warn">Building track</span>' : b.broken ? '<span class="tag bad">Broken down</span>' : !b.open ? '<span class="tag warn">Closed</span>' : !b.connected ? '<span class="tag bad">No path</span>' : (d.cat === 'ride' ? (b.phase === 'run' ? '<span class="tag">Running</span>' : '<span class="tag">Loading</span>') : '<span class="tag">Open</span>');
      h += `<h3>${esc(d.name)} ${status}</h3>`;
      if (d.cat === 'scenery') {
        h += `<p class="muted">${esc(d.desc)} Beauty +${d.beauty} nearby.</p><div class="btns"><button class="btn" data-act="demolish">${b.natural ? 'Clear ($10)' : 'Remove'}</button></div>`;
      } else {
        if (b.tt) h += trackPanel(p, b, d);
        if (!b.connected) h += `<p class="muted">⚠️ Guests can't reach this. Lay a path from the park to the tile in front of it (the bottom side works best).</p>`;
        const building = b.tt && !b.done;
        if (d.cat !== 'aid' && !building) {
          const val = d.cat === 'ride' ? p.rideValue(b) : p.stallValue(b);
          h += `<div class="row"><span>${d.cat === 'ride' ? 'Ticket price' : 'Price'}</span><div class="stepper"><button data-act="price-">−</button><b>${money(b.price)}</b><button data-act="price+">+</button></div></div>`;
          h += `<div class="muted">Guests think it's worth about <b>${money(Math.round(val * 10) / 10)}</b>. ${b.price > val * 1.4 ? '<span class="neg">Most will refuse at this price.</span>' : b.price > val ? 'Some will grumble.' : 'Good value.'}</div>`;
        }
        if (building) { /* stats come once the loop is finished */ }
        else if (d.cat === 'ride') {
          const ex = p.effExc(b);
          h += `<div class="need"><span>Excitement</span>${bar(ex * 10, '#ffb347')}<span>${ex.toFixed(1)}</span></div>`;
          h += `<div class="need"><span>Intensity</span>${bar(d.int * 10, '#ff6b8b')}<span>${d.int.toFixed(1)}</span></div>`;
          const age = (p.t - b.built) / YEAR_SECONDS;
          const insp = (p.t - b.lastInspect) / MONTH_SECONDS;
          h += `<div class="grid"><div><span>Queue</span><b>${b.queue.length}</b></div><div><span>Riding</span><b>${b.riders.length}/${d.cap}</b></div>
            <div><span>Riders this mo</span><b>${b.monthRiders}</b></div><div><span>Last month</span><b>${b.lastMonthRiders || 0}</b></div>
            <div><span>Income total</span><b>${money(b.totalIncome)}</b></div><div><span>Upkeep</span><b>${money(p.upkeepOf(b))}/mo</b></div>
            <div><span>Age</span><b>${age.toFixed(1)} yr</b></div><div><span>Inspected</span><b>${insp < 0.1 ? 'just now' : insp.toFixed(1) + ' mo ago'}</b></div></div>`;
          const fade = 1 - Math.max(0.55, 1 - age * 0.11);
          if (fade > 0.04) h += `<div class="muted">🕰️ Age has worn excitement down ${Math.round(fade * 100)}% and raised upkeep. Refurbish to make it new again.</div>`;
          const mr = b.mr || [0, 0, 0, 0], lmr = b.lmr || [0, 0, 0, 0];
          const rx = mr.map((v, k) => v + lmr[k]), rt = rx.reduce((a, v) => a + v, 0);
          if (rt) h += `<div class="muted">Riders said (this + last month): 🤩 ${rx[0]} loved it · 🙂 ${rx[1]} fine · 😱 ${rx[2]} too intense · 🥱 ${rx[3]} dull</div>`;
          const sc = (b.mScared || 0) + (b.lmScared || 0);
          const share = p.tooIntenseShare(b);
          if (share > 0.03 && p.guests.length >= 15) h += `<div class="muted">😨 Too intense for about ${Math.round(share * 100)}% of the guests here now${sc ? `; ${sc} looked and walked away` : ''}.${d.custom && share > 0.4 ? ' Smaller drops, fewer loops and hills bring it down.' : ''}</div>`;
          if (b.excBonus > 0.05) h += `<div class="muted">🌸 Scenery nearby adds ${Math.round(b.excBonus * 15)}% excitement.</div>`;
        } else {
          h += `<div class="grid"><div><span>Queue</span><b>${b.queue.length}</b></div><div><span>Served this mo</span><b>${b.monthRiders}</b></div>
            <div><span>Income total</span><b>${money(b.totalIncome)}</b></div><div><span>Upkeep</span><b>${money(p.upkeepOf(b))}/mo</b></div></div>`;
        }
        h += `<div class="btns">`;
        h += `<button class="btn" data-act="toggle">${b.open ? '🚫 Close to guests' : '✅ Reopen to guests'}</button>`;
        if (b.broken) h += `<button class="btn gold" data-act="repair">Repair now ${money(p.repairCost(b))}</button>`;
        if (d.cat === 'ride' && p.rideAge(b) > 0.5) h += `<button class="btn gold" data-act="refurb">Refurbish ${money(p.refurbCost(b))}</button>`;
        h += `<button class="btn" data-act="demolish">Demolish +${money(p.refundOf(b))}</button></div>`;
        if (b.broken && !p.staff.some(s => s.kind === 'mechanic')) h += `<p class="muted">Hire a mechanic (👷 Staff) and breakdowns get fixed for free.</p>`;
      }
    } else if (panel.kind === 'guest') {
      const g = panel.ref;
      if (g.gone || !p.guests.includes(g)) { h += '<h3>Guest left</h3><p class="muted">They went home.</p>'; el.innerHTML = h; return; }
      const mood = g.happy > 75 ? '😄' : g.happy > 50 ? '🙂' : g.happy > 30 ? '😐' : '😠';
      let doing = 'Walking around';
      if (g.state === 'queue') { const b = [...p.buildings.values()].find(b => b.queue.includes(g)); doing = 'Queuing for ' + (b ? DEFS[b.type].name : 'a ride'); }
      else if (g.state === 'ride') doing = 'On a ride';
      else if (g.state === 'sit') doing = 'Resting on a bench';
      else if (g.state === 'sick') doing = 'Feeling sick';
      else if (g.goal > 0) { const b = p.buildings.get(g.goal); doing = 'Heading to ' + (b ? DEFS[b.type].name : '…'); }
      else if (g.goal === -2) doing = 'Heading home';
      else if (g.goal === -3) doing = 'Looking for a bench';
      h += `<h3>${mood} ${esc(g.name)}</h3><div class="muted">${doing}${g.thought && g.thoughtT > 0 ? ' · ' + (THOUGHT_EMOJI[g.thought] || '') + ' ' + thoughtText(g.thought) : ''}</div>`;
      h += needRow('Happiness', g.happy, '#6be38b') + needRow('Hunger', g.hunger, '#ffb347') + needRow('Thirst', g.thirst, '#5ec8ff') + needRow('Toilet', g.toilet, '#c9a2ff') + needRow('Energy', g.energy, '#ffe066') + needRow('Wants thrills', g.thrill, '#ff6b8b');
      h += `<div class="grid"><div><span>Cash</span><b>${money(g.cash)}</b></div><div><span>Spent</span><b>${money(g.spent)}</b></div><div><span>Rides</span><b>${g.ridesTaken}</b></div><div><span>Max thrill</span><b>${g.tolMax.toFixed(1)}</b></div></div>`;
      h += `<div class="btns"><button class="btn ${follow ? 'pri' : ''}" data-act="follow">${follow ? 'Following' : 'Follow'}</button></div>`;
    } else if (panel.kind === 'staffmember') {
      const s = panel.ref;
      h += `<h3>${esc(s.name)} <span class="tag">${STAFF[s.kind].name}</span></h3><p class="muted">${STAFF[s.kind].desc}</p><div class="grid"><div><span>Jobs done</span><b>${s.worked}</b></div><div><span>Wage</span><b>${money(p.wageOf(s.kind))}/mo</b></div></div><div class="btns"><button class="btn" data-act="fireThis">Fire</button></div>`;
    } else if (panel.kind === 'staff') {
      h += `<h3>👷 Staff</h3><p class="muted">Staff walk the paths on their own. Wages are paid monthly.</p>`;
      for (const k in STAFF) {
        const s = STAFF[k], n = p.staff.filter(x => x.kind === k).length, un = p.unlocked.has('staff:' + k);
        h += `<div class="ritem ${un ? '' : 'owned'}"><span style="font-size:26px;text-align:center">${{ cleaner: '🧹', mechanic: '🔧', entertainer: '🐻' }[k]}</span><span><span class="nm">${s.name}s: ${n}</span><div class="ds">${s.desc} Hire ${money(s.hire)}, ${money(p.wageOf(k))}/mo.</div></span>
          <span style="display:flex;flex-direction:column;gap:4px">${un ? `<button class="btn pri" data-act="hire" data-k="${k}">Hire</button><button class="btn" data-act="fire" data-k="${k}" ${n ? '' : 'disabled'}>Fire</button>` : `<button class="btn" data-act="gotoResearch">🔬 ${money(s.research)}</button>`}</span></div>`;
      }
      const litter = p.litterCount, broken = p.rides.filter(b => b.broken).length;
      h += `<p class="muted" style="margin-top:8px">Litter on paths: <b>${litter}</b> · Broken rides: <b>${broken}</b></p>`;
    } else if (panel.kind === 'research') {
      h += `<h3>🔬 Research shop</h3><p class="muted">Buy new rides, stalls, scenery and park services. Everything bought stays unlocked in this park.</p><div class="rlist">`;
      for (const r of p.researchList()) {
        const icon = DEFS[r.key] ? '' : `<span style="font-size:26px;text-align:center">${r.cat === 'staff' ? '🐻' : '⚙️'}</span>`;
        h += `<div class="ritem ${r.owned ? 'owned' : ''}">${DEFS[r.key] ? `<span data-thumb="${r.key}"></span>` : icon}<span><span class="nm">${esc(r.name)}</span><div class="ds">${esc(r.desc)}${DEFS[r.key] && DEFS[r.key].custom ? ` Station ${money(p.costOf(r.key))}, then track by the piece.` : DEFS[r.key] && DEFS[r.key].cat === 'ride' ? ` Thrill ${DEFS[r.key].exc}, build ${money(p.costOf(r.key))}.${DEFS[r.key].wet ? ' 💦 Runs in the rain.' : DEFS[r.key].covered ? ' ☂️ Covered.' : ''}` : ''}</div></span>
          ${r.owned ? '<b class="pos">✓</b>' : `<button class="btn ${p.cash >= r.cost ? 'pri' : ''}" data-act="buy" data-k="${r.key}">${money(r.cost)}</button>`}</div>`;
      }
      h += '</div>';
    } else if (panel.kind === 'park') {
      const tab = panel.tab || 'overview';
      h += `<h3>🏰 ${esc(p.scn.name)}</h3><div class="tabs">${['overview', 'money', 'marketing', 'awards'].map(t => `<button class="${t === tab ? 'on' : ''}" data-act="tab" data-t="${t}">${{ overview: 'Overview', money: 'Finances', marketing: 'Marketing', awards: 'Awards' }[t]}</button>`).join('')}</div>`;
      if (tab === 'overview') {
        const s = p.scn;
        h += s.sandbox ? '<p class="muted">Sandbox: no goal.</p>' : `<p><b>Goal:</b> ${s.goalGuests} guests and rating ${s.goalRating}${coasterGoal(s)} by ${p.deadlineText()}. ${p.completed ? '<b class="pos">Complete!</b>' : p.failed ? '<b class="neg">Deadline passed, keep going for fun.</b>' : ''}</p>`;
        if (p.scn.own) h += `<div class="row"><span>Land: ${p.owned.reduce((a, v) => a + v, 0)} of ${p.W * p.H} tiles owned</span><button class="btn pri" data-act="land">🗺️ Buy land</button></div><div class="muted">Plots are 4×4. Each one costs more than the last (next ${money(p.landPrice())}).</div>`;
        if (p.year > 1) h += `<div class="muted">📈 Prices have risen ${Math.round((p.inflation() - 1) * 100)}% since opening: construction, upkeep and wages.</div>`;
        h += `<div class="row"><span>Entry fee</span><div class="stepper"><button data-act="fee-">−</button><b>${money(p.entryFee)}</b><button data-act="fee+">+</button></div></div>`;
        const fair = 8 + p.parkValue() * 0.5;
        h += `<div class="muted">Visitors find about <b>${money(Math.round(fair))}</b> fair for this park. ${p.entryFee > fair ? '<span class="neg">Fewer people will come.</span>' : ''} A high entry fee also makes guests stingier at rides.</div>`;
        h += `<div class="grid"><div><span>Guests</span><b>${p.guests.length}</b></div><div><span>Want to visit</span><b>${Math.round(p.targetGuests)}${p.pathCapped ? ' 🛤️' : ''}</b></div>
          <div><span>Avg happiness</span><b>${Math.round(p.avgHappy)}</b></div><div><span>Rating</span><b>${Math.round(p.rating)}</b></div>
          <div><span>Rides open</span><b>${p.rides.filter(b => b.open && b.connected).length}</b></div><div><span>Park value</span><b>${p.parkValue().toFixed(0)}</b></div>
          <div><span>Visitors ever</span><b>${fmt(p.stats.visitors)}</b></div><div><span>Litter</span><b>${p.litterCount}</b></div></div>`;
        h += trendChart(p);
        const th = Object.entries(Object.keys(p.thoughts).length > 2 ? mergeCounts(p.thoughts, p.lastThoughts) : p.lastThoughts).sort((a, b) => b[1] - a[1]).slice(0, 8);
        h += `<div class="muted" style="margin-top:6px">What guests are thinking:</div><div class="thoughts">${th.map(([k, n]) => `<span>${THOUGHT_EMOJI[k] || ''} ${thoughtText(k)} ×${n}</span>`).join('') || '<span>Nothing yet</span>'}</div>`;
        if (p.pathCapped) h += `<p class="neg">🛤️ The park is full: about 5 guests fit per path tile (${p.pathTiles} tiles). Lay more paths, or more people won't come, even with ads.</p>`;
        h += `<p class="muted">Rating rises with happy guests and more rides; litter, broken rides and sick guests drag it down. More rides and a better rating bring more visitors.</p>`;
      } else if (tab === 'money') {
        const cur = p.fin, last = p.history[p.history.length - 1];
        const rowsI = [['entry', 'Entry fees'], ['rides', 'Ride tickets'], ['food', 'Food & drink'], ['shops', 'Souvenirs']];
        const rowsE = [['build', 'Construction'], ['wages', 'Staff'], ['upkeep', 'Upkeep & repairs'], ['research', 'Research'], ['marketing', 'Marketing'], ['interest', 'Loan interest']];
        const col = (f, k) => f ? money(f[k] || 0) : '—';
        const tot = (f, keys) => f ? keys.reduce((s, [k]) => s + (f[k] || 0), 0) : 0;
        h += `<table class="fin"><tr><td></td><td><b>This month</b></td><td><b>Last month</b></td></tr>`;
        for (const [k, n] of rowsI) h += `<tr><td>${n}</td><td class="pos">${col(cur, k)}</td><td class="pos">${col(last, k)}</td></tr>`;
        for (const [k, n] of rowsE) h += `<tr><td>${n}</td><td class="neg">${col(cur, k)}</td><td class="neg">${col(last, k)}</td></tr>`;
        const net = (f) => f ? tot(f, rowsI) - tot(f, rowsE) : 0;
        h += `<tr class="tot"><td>Profit</td><td class="${net(cur) >= 0 ? 'pos' : 'neg'}">${money(net(cur))}</td><td class="${net(last) >= 0 ? 'pos' : 'neg'}">${last ? money(net(last)) : '—'}</td></tr></table>`;
        h += `<p class="muted">Staff wages and upkeep are charged at the end of each month.</p>`;
        h += `<div class="row"><span>Loan</span><b>${money(p.loan)} / ${money(p.maxLoan())}</b></div><div class="muted">1% interest a month. The limit grows each year.</div>
          <div class="btns"><button class="btn" data-act="borrow">Borrow $5,000</button><button class="btn" data-act="repay" ${p.loan ? '' : 'disabled'}>Repay $5,000</button></div>`;
      } else if (tab === 'marketing') {
        const active = p.t < p.campaign.until;
        h += active ? `<p>📣 Campaign running: ${Math.ceil((p.campaign.until - p.t) / MONTH_SECONDS)} month(s) left, +${Math.round(p.campaign.boost * 100)}% visitors.</p>` : '<p class="muted">No campaign running.</p>';
        for (const k in CAMPAIGNS) { const c = CAMPAIGNS[k]; h += `<div class="ritem"><span style="font-size:24px;text-align:center">${{ flyers: '📄', radio: '📻', tv: '📺' }[k]}</span><span><span class="nm">${c.name}</span><div class="ds">${c.desc}</div></span><button class="btn ${p.cash >= c.cost ? 'pri' : ''}" data-act="campaign" data-k="${k}">${money(c.cost)}</button></div>`; }
        h += `<p class="muted">Marketing brings people to the gate, but only a good park keeps them.</p>`;
      } else if (tab === 'awards') {
        h += ACHIEVEMENTS.map(a => `<div class="ach ${meta.ach[a.id] ? '' : 'lock'}"><span>${meta.ach[a.id] ? '🏆' : '🔒'}</span><span><b>${esc(a.name)}</b><div>${esc(a.desc)}</div></span></div>`).join('');
      }
      h += `<div class="btns" style="margin-top:12px"><button class="btn" data-act="menu">Scenarios & menu</button><button class="btn" data-act="night">${meta.night !== false ? '🌙 Day & night: on' : '☀️ Day & night: off'}</button></div>`;
    }
    el.innerHTML = h;
    for (const t of el.querySelectorAll('[data-thumb]')) t.appendChild(R.thumb(t.dataset.thumb, 44));
  }
  function mergeCounts(a, b) { const o = Object.assign({}, b); for (const k in a) o[k] = (o[k] || 0) + a[k]; return o; }
  const THOUGHT_TEXT = { hungry: "I'm hungry", thirsty: "I'm thirsty", toilet: 'Need a restroom', tired: "I'm tired", wow: 'That was amazing!', happy: 'Having fun', sick: 'I feel sick', woozy: 'So dizzy', pricey: 'Too expensive', queue: 'Queue too long', broken: 'Ride broke down', litter: 'So much litter', angry: "I'm going home", bored: 'Nothing to do', pretty: 'What a pretty park', broke: 'Out of money', yum: 'Tasty!', relief: 'Phew', rested: 'Feeling better', crowded: 'Too crowded', rain: "It's raining", dry: 'Nice and dry', hot: "It's so hot", cool: 'So refreshing!', scared: 'Rides look too scary', intense: 'That was too intense!', dull: 'That was dull', lost: "I'm lost" };
  function thoughtText(k) { return THOUGHT_TEXT[k] || k; }

  $('#panel').addEventListener('click', (e) => {
    const t = e.target.closest('[data-act]'); if (!t || !park) return;
    if (performance.now() - panelOpenT < 350) return; // the tap that opened the panel must not press a button in it
    A.unlock();
    const act = t.dataset.act, k = t.dataset.k;
    const p = park;
    let res = null;
    const b = panel && panel.kind === 'building' ? panel.ref : null;
    switch (act) {
      case 'close': closePanel(); A.play('click'); return;
      case 'price-': b.price = Math.max(0, Math.round((b.price - (b.price > 20 ? 1 : 0.5)) * 2) / 2); break;
      case 'price+': b.price = Math.min(99, Math.round((b.price + (b.price >= 20 ? 1 : 0.5)) * 2) / 2); break;
      case 'toggle': if (b.tt && !b.done) { toast('Finish the track first: it has to loop back into the station.'); break; } b.open = !b.open; break;
      case 'trk': res = p.addTrack(b, +t.dataset.t, +t.dataset.dh); trackResult(b, res); if (res !== 'cash') res = null; break;
      case 'trkTab': trkTab = +k; break;
      case 'trkHelp': { const b2 = panel.ref; trkHelp = !(trkHelp === null ? !b2.track.length : trkHelp); break; }
      case 'trkUndo': res = p.undoTrack(b); if (res === 'ok') { A.play('remove'); res = null; } else { toast('Nothing to remove.'); res = null; } break;
      case 'trkAuto': res = p.autoFinish(b); if (res === 'blocked') { A.play('error'); toast("Can't find a clear way back. Undo a few pieces or clear space, and come down to the ground first if you're high up."); res = null; } else if (res === 'ok') trackResult(b, 'ok'); break;
      case 'rideIt': startRide(p, b); return;
      case 'trkEdit': if (confirm('Edit the track? The coaster closes until you finish the loop again.')) { p.undoTrack(b); } break;
      case 'repair': res = p.callRepair(b); break;
      case 'refurb': res = p.refurbish(b); if (res === 'ok') { A.play('buy'); toast(`${DEFS[b.type].name} refurbished: good as new.`, 'good'); } break;
      case 'land': setTool({ kind: 'land' }); closePanel(); A.play('click'); return;
      case 'demolish': {
        const d = DEFS[b.type];
        if (d.cat !== 'scenery' && !confirm(`Demolish ${d.name}? You get ${money(p.refundOf(b))} back.`)) return;
        const r = p.bulldoze(b.x, b.y);
        if (!r) res = 'cash'; else { A.play('remove'); closePanel(); return; }
        break;
      }
      case 'follow': follow = !follow; break;
      case 'hire': res = p.hire(k); if (res === 'ok') toast(`${STAFF[k].name} hired. They start at the gate.`, 'good'); break;
      case 'fire': p.fire(k); break;
      case 'fireThis': { const i = p.staff.indexOf(panel.ref); if (i >= 0) p.staff.splice(i, 1); closePanel(); return; }
      case 'gotoResearch': openPanel('research'); return;
      case 'buy': res = p.buyResearch(k); if (res === 'ok') { A.play('buy'); toast(`Unlocked: ${esc(researchName(k))}`, 'good'); if (drawerCat) openDrawer(drawerCat); } break;
      case 'tab': panel.tab = t.dataset.t; break;
      case 'fee-': p.entryFee = Math.max(0, p.entryFee - 1); break;
      case 'fee+': p.entryFee = Math.min(200, p.entryFee + 1); break;
      case 'borrow': res = p.borrow(5000); if (res === 'max') toast('Loan limit reached for this year.'); break;
      case 'repay': res = p.repay(5000); break;
      case 'campaign': res = p.runCampaign(k); if (res === 'ok') toast(`📣 ${CAMPAIGNS[k].name} started.`, 'good'); break;
      case 'menu': savePark(); showTitle(); return;
      case 'night': meta.night = meta.night === false; saveMeta(); break;
    }
    if (res === 'cash') { A.play('error'); toast('Not enough cash.'); } else if (act !== 'buy') A.play('click');
    renderPanel(); updateHud();
  });
  let trkTab = 1, trkHelp = null;
  function trackPanel(p, b, d) {
    let h = '';
    if (!b.done) {
      const e = p.trackEnd(b);
      const plan = p.autoFinishPlan(b);
      const pc = (dh) => money(p.trackPieceCost(dh));
      const showHelp = trkHelp === null ? !b.track.length : trkHelp;
      if (showHelp) h += `<p class="muted trkhelp">Lay track from the yellow square. It has to come back into the left end of the station, heading right, at ground level. ⤴ climbs on a chain lift; ⤵ drops. Turns can climb or drop too, and turns taken at speed bank. Track 2+ high can pass over paths, and tunnels go under them. Loops need a drop of 3+ first. Big drops, hills and loops thrill; too many make it too intense.</p>`;
      h += `<div class="trkbar">
        <button class="tabb ${trkTab === 1 ? 'on' : ''}" data-act="trkTab" data-k="1">Basic</button>
        <button class="tabb ${trkTab === 2 ? 'on' : ''}" data-act="trkTab" data-k="2">Turns & tricks</button>
        <button class="tabb" data-act="trkHelp">${showHelp ? 'Hide help' : '❓ Help'}</button>
        <button class="btn undo" data-act="trkUndo" title="Undo (Backspace)">⌫ Undo</button>
      </div>`;
      h += `<div class="trk tab-${trkTab}">
        <button class="btn g1" data-act="trk" data-t="1" data-dh="0" title="Left (← key)">↰<small>Left</small></button>
        <button class="btn g1" data-act="trk" data-t="0" data-dh="0" title="Straight (↑ key)">↑<small>Straight</small></button>
        <button class="btn g1" data-act="trk" data-t="2" data-dh="0" title="Right (→ key)">↱<small>Right</small></button>
        <button class="btn g1" data-act="trk" data-t="0" data-dh="1" title="Up (U)">⤴<small>Up</small></button>
        <button class="btn g1" data-act="trk" data-t="0" data-dh="-1" title="Down (J)">⤵<small>Down</small></button>
        <button class="btn g2" data-act="trk" data-t="3" data-dh="0" title="Loop (L): needs a drop of 3+ before it">➰<small>Loop</small></button>
        <button class="btn g2" data-act="trk" data-t="4" data-dh="0" title="Tunnel (T): ground level, can pass under paths">🕳️<small>Tunnel</small></button>
        <button class="btn g2" data-act="trk" data-t="1" data-dh="1" title="Climbing left (Q)">↰<small>Left ⤴</small></button>
        <button class="btn g2" data-act="trk" data-t="2" data-dh="1" title="Climbing right (E)">↱<small>Right ⤴</small></button>
        <button class="btn g2" data-act="trk" data-t="1" data-dh="-1" title="Dropping left (Shift+←)">↰<small>Left ⤵</small></button>
        <button class="btn g2" data-act="trk" data-t="2" data-dh="-1" title="Dropping right (Shift+→)">↱<small>Right ⤵</small></button>
      </div>`;
      h += `<div class="muted">Pieces <b>${b.track.length}</b> · height <b>${e.h}</b> · ${pc(0)} a piece, ${pc(1)} uphill · speed ${p.trackSpeed(b)}</div>`;
      if (b.track.length) h += `<div class="muted">So far: excitement <b>${d.exc.toFixed(1)}</b>, intensity <b>${d.int.toFixed(1)}</b></div>`;
      h += `<div class="btns"><button class="btn gold" data-act="trkAuto" ${plan ? '' : 'disabled'}>Finish the loop ${plan ? money(plan.cost) + ' (' + plan.plan.length + ' pieces)' : '(no clear way back)'}</button></div>`;
    } else {
      h += `<div class="muted">🎢 ${d.pieces} pieces · top height ${d.maxH} · biggest drop ${d.maxDrop} · ${d.crests} hill${d.crests === 1 ? '' : 's'} · ${d.turns} turns${d.loops ? ' · ' + d.loops + ' loop' + (d.loops > 1 ? 's' : '') : ''}${d.tunnels ? ' · ' + d.tunnels + ' tunnel' : ''} · ${d.cyc}s ride</div>`;
      h += `<div class="btns"><button class="btn pri rideit" data-act="rideIt">🎢 Ride it</button><button class="btn" data-act="trkEdit">Edit track</button></div>`;
    }
    return h;
  }
  function trackResult(b, res) {
    const p = park;
    if (res === 'ok') {
      A.play(b.done ? 'buy' : 'path', 40);
      const e = p.trackEnd(b);
      if (window.innerWidth < 640) revealAbovePanel(e.x + 0.5, e.y + 0.5);
      else { const [sx, sy] = R.worldToScreen(e.x + 0.5, e.y + 0.5); if (sx < 60 || sy < 60 || sx > R.vw - 380 || sy > R.vh - 90) { R.cam.x = e.x + 0.5 + 4; R.cam.y = e.y + 0.5; clampCam(); } }
      if (b.done) { p.rebuildNetwork(); toast(b.connected ? `Loop complete! Excitement ${b.cdef.exc.toFixed(1)}. Now ride it yourself: tap 🎢 Ride it.` : 'Loop complete! Now connect the station to a path.', 'good', 3500); }
    } else if (res === 'blocked') { A.play('error'); toast("Track can't go there: it needs clear, owned ground (no paths, rides or trees)."); }
    else if (res === 'high') { A.play('error'); toast('That is as high as track goes.'); }
    else if (res === 'low') { A.play('error'); toast('Already at ground level.'); }
    else if (res === 'slow') { A.play('error'); toast('Loops need speed: build a drop of 3 or more just before one.'); }
    else if (res === 'ground') { A.play('error'); toast('Tunnels start at ground level. Drop down first.'); }
    else if (res === 'long') { A.play('error'); toast('That is the longest a track can be.'); }
  }
  function researchName(k) { const r = park.researchList().find(x => x.key === k); return r ? r.name : k; }

  // ---------- camera & input ----------
  // screen space hidden by the HUD, menus, banner and panel, so the map can scroll out from under them
  let cover = { t: 0, b: 0, r: 0 };
  function measureCover() {
    const vis = (sel) => { const el = $(sel); return el && !el.classList.contains('hidden') ? el.getBoundingClientRect() : null; };
    const sub = vis('#subhud'), hud = vis('#hud');
    const t = Math.max(hud ? hud.bottom : 0, sub ? sub.bottom : 0);
    let bot = R.vh, r = 0;
    for (const sel of ['#toolbar', '#drawer', '#toolchip']) { const rc = vis(sel); if (rc) bot = Math.min(bot, rc.top); }
    const pn = vis('#panel');
    if (pn) { if (window.innerWidth < 640) bot = Math.min(bot, pn.top); else r = R.vw - pn.left; }
    cover = { t: Math.max(0, t), b: Math.max(0, R.vh - bot), r: Math.max(0, r) };
  }
  function clampCam() {
    if (!park) return;
    const z = R.cam.z, k = z * 32;
    const hw = R.vw / k / 2, hh = R.vh / k / 2;
    const m = 2;
    const ct = cover.t / k, cb = cover.b / k, cr = cover.r / k;
    const minX = hw - m, maxX = park.W + m - hw + cr;
    const minY = hh - m - ct, maxY = park.H + m - hh + cb;
    R.cam.x = minX > maxX ? (minX + maxX) / 2 : Math.max(minX, Math.min(maxX, R.cam.x));
    R.cam.y = minY > maxY ? (minY + maxY) / 2 : Math.max(minY, Math.min(maxY, R.cam.y));
  }
  function zoomAt(sx, sy, f) {
    const [wx, wy] = R.screenToWorld(sx, sy);
    R.cam.z = Math.max(0.35, Math.min(2.6, R.cam.z * f));
    const [wx2, wy2] = R.screenToWorld(sx, sy);
    R.cam.x += wx - wx2; R.cam.y += wy - wy2;
    clampCam();
  }
  const pointers = new Map();
  let gesture = null; // {mode:'pan'|'paint'|'place'|'pinch', ...}
  function tileAt(sx, sy) { const [wx, wy] = R.screenToWorld(sx, sy); return [Math.floor(wx), Math.floor(wy), wx, wy]; }
  function isPaintTool() { return tool && (tool.kind === 'path' || tool.kind === 'bulldoze' || (tool.kind === 'build' && (DEFS[tool.type].cat === 'scenery' && DEFS[tool.type].w === 1 || DEFS[tool.type].cat === 'pathitem'))); }
  function updateGhost(sx, sy) {
    if (!tool || !park) { ghost = null; return; }
    const [tx, ty, wx, wy] = tileAt(sx, sy);
    if (tool.kind === 'path') { ghost = { tiles: [{ x: tx, y: ty, ok: park.inB(tx, ty) && !park.path[park.idx(tx, ty)] && park.occ[park.idx(tx, ty)] < 0 && ty < park.H - 1 }] }; return; }
    if (tool.kind === 'bulldoze') { ghost = { tiles: [{ x: tx, y: ty, ok: false }] }; return; }
    if (tool.kind === 'land') {
      if (!park.inB(tx, ty)) { ghost = null; return; }
      const [px, py] = park.plotOf(tx, ty), ok = !park.plotOwned(px, py), tiles = [];
      for (let y = py; y < Math.min(park.H, py + 4); y++) for (let x = px; x < Math.min(park.W, px + 4); x++) tiles.push({ x, y, ok });
      ghost = { tiles }; return;
    }
    const d = DEFS[tool.type];
    let x = Math.floor(wx - d.w / 2 + 0.5), y = Math.floor(wy - d.h / 2 + 0.5);
    // near the map edge (often just above the banner), keep the footprint on the map instead of hanging off it
    if (d.w > 1 || d.h > 1) { if (park.inB(Math.floor(wx), Math.floor(wy))) { x = Math.max(0, Math.min(park.W - d.w, x)); y = Math.max(0, Math.min(park.H - 1 - d.h, y)); } }
    // rides and stalls: if the centred spot doesn't fit or misses the path, try the spots one tile over that still
    // cover the tapped tile, and take the nearest one that fits with its front on a path (even sizes are ambiguous)
    if (d.cat !== 'pathitem' && d.cat !== 'scenery' && !d.custom && park.inB(Math.floor(wx), Math.floor(wy))) {
      const fits = (cx, cy) => park.canBuild(tool.type, cx, cy) === 'ok';
      const onPath = (cx, cy) => { for (let k = cx; k < cx + d.w; k++) if (park.inB(k, cy + d.h) && park.path[park.idx(k, cy + d.h)]) return true; for (let k = cy; k < cy + d.h; k++) for (const sx of [cx - 1, cx + d.w]) if (park.inB(sx, k) && park.path[park.idx(sx, k)]) return true; return false; };
      if (!(fits(x, y) && onPath(x, y))) {
        const tx0 = Math.floor(wx), ty0 = Math.floor(wy);
        let best = null, bs = -1;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const cx = x + dx, cy = y + dy;
          if (tx0 < cx || tx0 >= cx + d.w || ty0 < cy || ty0 >= cy + d.h || !fits(cx, cy)) continue;
          const sc = (onPath(cx, cy) ? 10 : 0) - Math.abs(dx) - Math.abs(dy);
          if (sc > bs) { bs = sc; best = [cx, cy]; }
        }
        if (best && (bs >= 8 || !fits(x, y))) [x, y] = best;
      }
    }
    const ok = park.canBuild(tool.type, x, y) === 'ok';
    const tiles = [];
    const free = (xx, yy) => { if (!park.inB(xx, yy) || yy === park.H - 1) return false; const i = park.idx(xx, yy); return d.cat === 'pathitem' ? !!park.path[i] : !park.terrain[i] && !park.path[i] && park.occ[i] < 0 && park.over[i] < 0 && !!park.owned[i]; };
    for (let yy = y; yy < y + d.h; yy++) for (let xx = x; xx < x + d.w; xx++) tiles.push({ x: xx, y: yy, ok: ok || free(xx, yy) });
    ghost = { type: tool.type, x, y, ok, tiles, show: true };
  }
  function blockReason(gh) {
    const p = park, seen = new Set();
    for (const t of gh.tiles) {
      if (!p.inB(t.x, t.y) || t.y === p.H - 1) { seen.add('edge'); continue; }
      const i = p.idx(t.x, t.y);
      if (p.terrain[i]) seen.add('water');
      else if (p.path[i]) seen.add('path');
      else if (p.occ[i] >= 0) { const ob = p.buildings.get(p.occ[i]); seen.add(ob && DEFS[ob.type].cat === 'scenery' ? 'tree' : 'building'); }
      else if (p.over[i] >= 0) seen.add('track');
    }
    const txt = { tree: 'Trees are in the way (🚜 Remove clears them).', water: 'Water is in the way.', path: 'It would sit on a path.', building: 'Something is already built there.', track: 'Coaster track runs overhead.', edge: 'It hangs off the edge of the map.' };
    return [...seen].map(k => txt[k]).join(' ') || 'The red squares are blocked.';
  }
  let lastPaint = null;
  function paintAt(sx, sy) {
    const [tx, ty] = tileAt(sx, sy);
    const pts = [];
    if (lastPaint) { // fill gaps along the drag
      let [x0, y0] = lastPaint; const dx = Math.abs(tx - x0), dy = Math.abs(ty - y0);
      const sxn = x0 < tx ? 1 : -1, syn = y0 < ty ? 1 : -1; let err = dx - dy;
      while (!(x0 === tx && y0 === ty)) { const e2 = 2 * err; if (e2 > -dy) { err -= dy; x0 += sxn; } else { err += dx; y0 += syn; } pts.push([x0, y0]); }
    } else pts.push([tx, ty]);
    const first = !lastPaint;
    lastPaint = [tx, ty];
    if (tool.kind === 'build' && DEFS[tool.type].cat === 'pathitem') { for (const [x, y] of pts) placePathItem(x, y, first); return; }
    for (const [x, y] of pts) applyTool(x, y, true);
  }
  // bins, benches and lamps: a tap just off the path snaps onto it; a drag drops one every few tiles
  const ITEM_GAP = { bin: 3, bench: 2, lamp: 3 };
  let dragItems = [];
  function placePathItem(x, y, first) {
    const p = park;
    if (first) dragItems = [];
    if (!p.inB(x, y)) return;
    if (!p.path[p.idx(x, y)] || p.item[p.idx(x, y)]) {
      if (!first) return;
      let best = null, bd = 9;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (!p.inB(nx, ny) || !p.path[p.idx(nx, ny)] || p.item[p.idx(nx, ny)] || p.idx(nx, ny) === p.gate) continue;
        const d = dx * dx + dy * dy; if (d < bd) { bd = d; best = [nx, ny]; }
      }
      if (best) [x, y] = best;
    }
    const gap = ITEM_GAP[tool.type] || 2;
    if (!first && dragItems.some(([ix, iy]) => Math.max(Math.abs(ix - x), Math.abs(iy - y)) < gap)) return;
    if (!first && (!p.path[p.idx(x, y)] || p.item[p.idx(x, y)])) return;
    const before = p.ver;
    applyTool(x, y, true);
    if (p.ver !== before) dragItems.push([x, y]);
  }
  let paintErr = 0;
  function applyTool(x, y, painting) {
    const p = park;
    if (!p.inB(x, y)) return;
    let r;
    if (tool.kind === 'path') { r = p.placePath(x, y); if (r === 'ok') A.play('path', 40); else if (p.inB(x, y) && p.occ[p.idx(x, y)] >= 0 && performance.now() - paintErr > 1500) { const ob = p.buildings.get(p.occ[p.idx(x, y)]); if (ob && DEFS[ob.type].cat === 'scenery') { paintErr = performance.now(); toast(`🌳 A ${DEFS[ob.type].name.toLowerCase()} is in the way, so the path has a gap there. Clear it with 🚜 Remove.`, '', 4000, 'place'); } } }
    else if (tool.kind === 'bulldoze') { r = p.bulldoze(x, y); if (r) { A.play('remove', 80); if (selected && !p.buildings.has(selected.id)) closePanel(); } }
    else {
      const d = DEFS[tool.type];
      const bx = painting ? x : x, by = y;
      r = p.build(tool.type, bx, by);
      if (r === 'ok') {
        A.play('place', 50);
        if (d.cat !== 'scenery' && d.cat !== 'pathitem') {
          p.rebuildNetwork();
          const b = p.buildings.get(p.occ[p.idx(bx, by)]);
          if (b && b.tt) { panelOpenT = performance.now(); setTool(null); openPanel('building', b); selected = b; toast('Station built. Now lay the track, piece by piece, and bring it back to the station.', 'good', 4000); }
          else {
            // one ride or stall per pick, so a stray tap can't buy a second one
            const again = d.cat === 'ride' ? '🎢 Rides' : (CATS.food().includes(tool.type) ? '🍔 Food' : '🚻 Facilities');
            setTool(null);
            if (b && !b.connected) toast('Built! Now connect its front to a path so guests can get in.');
            else toast(`${d.name} open for business! Pick it again in ${again} to build another.`, 'good', 2600);
          }
        }
      }
    }
    if (r === 'ok' && (!tool || tool.kind === 'build')) clearToasts('place');
    if (r === 'cash' && performance.now() - paintErr > 1200) { paintErr = performance.now(); A.play('error'); toast('Not enough cash. Borrow in 🏰 Park → Finances, or earn more first.', '', 2600, 'place'); }
    else if (r === 'blocked' && !painting) { A.play('error'); toast("Can't build there.", '', 2600, 'place'); }
    else if (r === 'blocked' && tool.kind === 'build' && DEFS[tool.type].cat === 'pathitem' && p.inB(x, y) && !p.path[p.idx(x, y)] && performance.now() - paintErr > 1500) { paintErr = performance.now(); A.play('error'); toast(`${DEFS[tool.type].name}s go on a path tile: tap the path itself.`, '', 2600, 'place'); }
    else if (r === 'blocked' && p.inB(x, y) && !p.owned[p.idx(x, y)] && performance.now() - paintErr > 1500) { paintErr = performance.now(); toast("You don't own that land yet. Buy it in 🏰 Park → Buy land."); }
  }
  let camHome = null, camGoal = null;
  function revealAbovePanel(wx, wy) {
    if (window.innerWidth >= 640) return;
    const [, sy] = R.worldToScreen(wx, wy);
    if (sy < R.vh * 0.38) return;
    if (!camHome) camHome = { x: R.cam.x, y: R.cam.y };
    camGoal = null;
    R.cam.y += (sy - R.vh * 0.26) / (R.cam.z * 32); clampCam();
  }
  function pickAt(sx, sy) {
    const p = park;
    panelOpenT = performance.now();
    const [tx, ty, wx, wy] = tileAt(sx, sy);
    // guests/staff first (small targets), within 0.55 tiles of their feet/body
    let best = null, bd = 0.5;
    for (const s of p.staff) { const d = Math.hypot(s.x - wx, s.y - 0.25 - wy); if (d < bd) { bd = d; best = ['staff', s]; } }
    for (const g of p.guests) { if (g.state === 'ride') continue; const d = Math.hypot(g.x - wx, g.y - 0.25 - wy); if (d < bd) { bd = d; best = ['guest', g]; } }
    if (best) {
      A.play('click');
      revealAbovePanel(best[1].x, best[1].y);
      if (best[0] === 'guest') { selectedGuest = best[1]; follow = false; openPanel('guest', best[1]); selectedGuest = best[1]; }
      else openPanel('staffmember', best[1]);
      return;
    }
    if (p.inB(tx, ty) && p.occ[p.idx(tx, ty)] >= 0) {
      const b = p.buildings.get(p.occ[p.idx(tx, ty)]);
      if (DEFS[b.type].cat === 'scenery' && !b.natural) { /* fallthrough to show */ }
      A.play('click');
      openPanel('building', b); selected = b;
      revealAbovePanel(b.x + b.w / 2, b.y + b.h / 2);
      return;
    }
    if (p.inB(tx, ty) && p.over[p.idx(tx, ty)] >= 0 && !p.path[p.idx(tx, ty)]) {
      const b = p.buildings.get(p.over[p.idx(tx, ty)]);
      if (b) { A.play('click'); openPanel('building', b); selected = b; return; }
    }
    closePanel();
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (!park) return;
    A.unlock();
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      gesture = { mode: 'pinch', d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
      lastPaint = null;
      return;
    }
    if (pointers.size > 2) return;
    if (e.button === 1 || e.button === 2 || !tool) { gesture = { mode: 'pan', moved: 0, button: e.button }; return; }
    if (isPaintTool()) { gesture = { mode: 'paint' }; lastPaint = null; paintAt(e.clientX, e.clientY); }
    else { gesture = { mode: 'place', moved: 0 }; updateGhost(e.clientX, e.clientY); }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!park) return;
    const pt = pointers.get(e.pointerId);
    if (!pt) { if (e.pointerType === 'mouse') updateGhost(e.clientX, e.clientY); return; }
    const dx = e.clientX - pt.x, dy = e.clientY - pt.y;
    pt.x = e.clientX; pt.y = e.clientY;
    if (!gesture) return;
    if (gesture.mode === 'pinch' && pointers.size >= 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y), cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
      R.cam.x -= (cx - gesture.cx) / (R.cam.z * 32); R.cam.y -= (cy - gesture.cy) / (R.cam.z * 32);
      if (gesture.d > 0) zoomAt(cx, cy, d / gesture.d);
      gesture.d = d; gesture.cx = cx; gesture.cy = cy; clampCam();
    } else if (gesture.mode === 'pan') {
      gesture.moved += Math.abs(dx) + Math.abs(dy);
      R.cam.x -= dx / (R.cam.z * 32); R.cam.y -= dy / (R.cam.z * 32); clampCam();
      if (gesture.moved > 6) { follow = false; camHome = null; camGoal = null; }
      if (gesture.moved > 60 && !meta.panTip) { meta.panTip = true; saveMeta(); }
      if (e.pointerType === 'mouse') updateGhost(e.clientX, e.clientY);
    } else if (gesture.mode === 'paint') { paintAt(e.clientX, e.clientY); updateGhost(e.clientX, e.clientY); }
    else if (gesture.mode === 'place') { gesture.moved += Math.abs(dx) + Math.abs(dy); updateGhost(e.clientX, e.clientY); }
  });
  function endPointer(e) {
    const pt = pointers.get(e.pointerId);
    pointers.delete(e.pointerId);
    if (!gesture || !pt) return;
    if (gesture.mode === 'pinch') { if (pointers.size === 0) gesture = null; return; }
    if (gesture.mode === 'paint' && park.netDirty) { park.rebuildNetwork(); if (selected) renderPanel(); }
    if (gesture.mode === 'pan' && gesture.moved < 8 && gesture.button === 0 && e.type === 'pointerup') pickAt(e.clientX, e.clientY);
    if (gesture.mode === 'place' && e.type === 'pointerup' && tool && tool.kind === 'land') {
      const [tx, ty] = tileAt(e.clientX, e.clientY);
      const r = park.buyLand(tx, ty);
      if (r === 'ok') { A.play('buy'); toast(`Plot bought. Next one: ${money(park.landPrice())}`, 'good', 1800); setTool({ kind: 'land' }); }
      else if (r === 'cash') { A.play('error'); toast(`Not enough cash: a plot costs ${money(park.landPrice())}.`); }
      else if (r === 'owned') toast('You already own that plot.');
    }
    if (gesture.mode === 'place' && e.type === 'pointerup' && tool && tool.kind === 'build') {
      updateGhost(e.clientX, e.clientY);
      if (ghost) {
        const r = park.canBuild(tool.type, ghost.x, ghost.y);
        if (r === 'ok') { clearToasts('place'); applyTool(ghost.x, ghost.y, false); }
        else if (r === 'cash') { A.play('error'); toast('Not enough cash.', '', 2600, 'place'); }
        else {
          A.play('error');
          const dd = DEFS[tool.type];
          toast(ghost.tiles.some(t => park.inB(t.x, t.y) && !park.owned[park.idx(t.x, t.y)]) ? "You don't own that land yet. Buy it in 🏰 Park → Buy land." : `Doesn't fit: ${dd.name} needs ${dd.w}×${dd.h} clear grass. ${blockReason(ghost)} Press and drag to slide it into place.`, '', 3500, 'place');
          if (e.pointerType !== 'mouse') { const gk = ghost; setTimeout(() => { if (ghost === gk) ghost = null; }, 1600); }
        }
      }
      if (e.pointerType !== 'mouse' && !(ghost && ghost.ok === false)) ghost = null;
    }
    if (gesture.mode === 'paint') lastPaint = null;
    gesture = null;
  }
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !pointers.size) ghost = null; });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
  const keys = new Set();
  window.addEventListener('keydown', (e) => {
    if (riding) { if (e.key === 'Escape') endRide(); return; }
    if (!park || !$('#modal').classList.contains('hidden')) return;
    const tb = panel && panel.kind === 'building' && panel.ref.tt && !panel.ref.done ? panel.ref : null;
    if (tb) {
      const m = e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') ? [e.key === 'ArrowLeft' ? 1 : 2, -1] : { q: [1, 1], Q: [1, 1], e: [2, 1], E: [2, 1], ArrowLeft: [1, 0], ArrowUp: [0, 0], ArrowRight: [2, 0], u: [0, 1], U: [0, 1], j: [0, -1], J: [0, -1], l: [3, 0], L: [3, 0], t: [4, 0], T: [4, 0] }[e.key];
      if (m) { e.preventDefault(); trackResult(tb, park.addTrack(tb, m[0], m[1])); renderPanel(); updateHud(); return; }
      if (e.key === 'Backspace') { e.preventDefault(); if (park.undoTrack(tb) === 'ok') A.play('remove'); renderPanel(); updateHud(); return; }
    }
    if (e.key === 'Escape') { if (tool) setTool(null); else if (drawerCat) closeDrawer(); else closePanel(); }
    else if (e.key === ' ') { e.preventDefault(); paused = !paused; updateHud(); }
    else if (e.key === '1' || e.key === '2' || e.key === '3') { speed = [1, 2, 4][+e.key - 1]; paused = false; meta.speed = speed; saveMeta(); updateHud(); }
    else if (e.key === 'b' || e.key === 'B') setTool(tool && tool.kind === 'bulldoze' ? null : { kind: 'bulldoze' });
    else if (e.key === 'p' || e.key === 'P') setTool(tool && tool.kind === 'path' ? null : { kind: 'path' });
    else if (e.key === '+' || e.key === '=') zoomAt(R.vw / 2, R.vh / 2, 1.2);
    else if (e.key === '-') zoomAt(R.vw / 2, R.vh / 2, 1 / 1.2);
    keys.add(e.key.toLowerCase());
  });
  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => keys.clear()); // keyup is missed after Alt-Tab
  window.addEventListener('resize', () => { R.resize(); measureCover(); clampCam(); if (riding) riding.view.resize(); });

  // ---------- achievements ----------
  function unlockAch(id) {
    if (meta.ach[id]) return;
    meta.ach[id] = Date.now(); saveMeta();
    const a = ACHIEVEMENTS.find(x => x.id === id);
    if (!a) return;
    achQueue.push(a);
    if (achQueue.length === 1) showAch();
  }
  // one award at a time, so several at once don't cover the park
  const achQueue = [];
  function showAch() {
    const a = achQueue[0]; if (!a) return;
    A.play('ach');
    toast(`🏆 <b>${esc(a.name)}</b> — ${esc(a.desc)}`, 'tach', 2600, 'ach');
    setTimeout(() => { achQueue.shift(); showAch(); }, 2700);
  }
  function checkAch() {
    const p = park; if (!p) return;
    const n = p.guests.length;
    if (p.stats.rides > 0) unlockAch('firstride');
    if (p.stats.served > 0) unlockAch('firstfood');
    const isCoaster = b => b.type === 'woodie' || b.type === 'looper' || (b.tt && b.done);
    if (p.rides.some(b => b.tt && b.done && b.cdef.exc >= 7)) unlockAch('designer');
    if (p.scn.sandbox) { if (p.rides.some(isCoaster)) unlockAch('coaster'); return; }
    if (n >= 50) unlockAch('g50'); if (n >= 150) unlockAch('g150'); if (n >= 400) unlockAch('g400'); if (n >= 800) unlockAch('g800'); if (n >= 1200) unlockAch('g1200');
    if (p.rating >= 700) unlockAch('r700'); if (p.rating >= 850) unlockAch('r850');
    if (p.cash >= 50000 && !p.scn.sandbox) unlockAch('cash50k'); if (p.cash >= 500000 && !p.scn.sandbox) unlockAch('cash500k');
    if (p.rides.filter(b => b.open).length >= 10) unlockAch('rides10');
    if (p.rides.some(isCoaster)) unlockAch('coaster');
    if (p.researchList().every(r => r.owned) && !p.scn.sandbox) unlockAch('allresearch');
    if ((meta.repairs || 0) >= 25) unlockAch('repairs25');
    if (p.staff.length >= 10) unlockAch('staff10');
    if (n >= 200 && p.litterCount === 0) unlockAch('clean');
    if (p.stats.scenery >= 100) unlockAch('scenery100');
    const vis = meta.visitorsBase || 0;
    if (vis >= 5000) unlockAch('visitors5k');
    if (p.completed && !meta.done[p.scn.id]) { meta.done[p.scn.id] = true; saveMeta(); }
    if (p.completed && /^s\d$/.test(p.scn.id)) unlockAch(p.scn.id);
  }
  function syncCounters() {
    if (!park) return;
    const dv = park.stats.visitors - visitorsSeen; if (dv > 0) { meta.visitorsBase = (meta.visitorsBase || 0) + dv; }
    const dr = park.stats.repairs - repairsSeen; if (dr > 0) { meta.repairs = (meta.repairs || 0) + dr; }
    visitorsSeen = park.stats.visitors; repairsSeen = park.stats.repairs;
  }

  // ---------- one-time hints ----------
  let hintT = 0, litterWarnT = -1e9, litterHigh = 0, queueWarnT = -1e9, feeWarnT = -1e9;
  function hints() {
    if (!park || paused || !$('#modal').classList.contains('hidden')) return;
    hintT += 0.25;
    if (!meta.panTip && hintT > 5) { meta.panTip = true; saveMeta(); toast('👆 Drag the map to look around. Pinch or scroll to zoom.', '', 6000); }
    // litter: warn when it is clearly piling up (checked every 0.25 s real time, needs 3 s in a row)
    const lit = park.litterCount, lim = Math.max(10, park.guests.length * 0.06);
    litterHigh = lit > lim ? litterHigh + 1 : 0;
    if (litterHigh >= 8 && park.t - litterWarnT > MONTH_SECONDS * 2) { litterWarnT = park.t; toast(`🗑️ Litter is piling up (${lit} pieces) and dragging the rating down. Hire more 👷 Cleaners and put Litter Bins on busy paths.`, '', 6000); }
    const qn = (park.thoughts.queue || 0);
    if (qn > Math.max(12, park.guests.length * 0.2) && park.t - queueWarnT > MONTH_SECONDS * 2) {
      let worst = null, wq = 0;
      for (const b of park.rides) { const q = b.queue.length / (park.rdef(b).cap || 10); if (q > wq) { wq = q; worst = b; } }
      if (worst && worst.queue.length >= 8) { queueWarnT = park.t; toast(`⏳ Long queues: ${worst.queue.length} waiting at the ${esc(DEFS[worst.type].name)}. Build a second one nearby so guests spread out, or tap it and raise the ticket price.`, '', 6500); }
    }
    // entry fee well under what visitors find fair: say how much they'd pay (fair price as in the Park panel)
    const fairFee = Math.round(8 + park.parkValue() * 0.5);
    if (!park.scn.sandbox && park.t > MONTH_SECONDS && park.entryFee < fairFee * 0.6 && fairFee - park.entryFee >= 5 && park.t - feeWarnT > MONTH_SECONDS * 3) { feeWarnT = park.t; toast(`💵 Guests would pay about ${money(fairFee)} to get in, but the entry fee is ${money(park.entryFee)}. Raise the entry fee in 🏰 Park.`, '', 6500); }
    if (!meta.dipTip && !park.scn.sandbox && park.t < MONTH_SECONDS * 2 && park.rating < 470 && park.guests.length >= 5) { meta.dipTip = true; saveMeta(); toast('⭐ The rating dips at first: a new park has few rides. More rides, happy guests and clean paths raise it. Tap ⭐ for details.', '', 7000); }
  }
  function ratingInfo() {
    const r = park.ratingParts();
    const target = Math.round(Math.max(0, Math.min(999, r.happy + r.rides + r.thrill + r.litter + r.broken)));
    const line = (l, v) => `<div class="row"><span>${l}</span><b class="${v < 0 ? 'neg' : ''}">${v > 0 ? '+' : ''}${Math.round(v)}</b></div>`;
    showModal(`<h2>⭐ Park rating ${Math.round(park.rating)}</h2>
      <p class="muted">The rating drifts toward <b>${target}</b>, a little each second.${target > park.rating + 5 ? ' It is rising.' : target < park.rating - 5 ? ' It is falling.' : ' It is steady.'}</p>
      ${line('Guest happiness (avg ' + Math.round(park.avgHappy) + ')', r.happy)}${line('Rides open (' + r.nRides + ', counts up to 12)', r.rides)}${line('Ride thrills', r.thrill)}${line('Litter (' + park.litterCount + ')', r.litter)}${r.nBroken ? line('Broken rides (' + r.nBroken + ')', r.broken) : ''}
      <p class="muted">A new park starts at 500 and usually dips at first, because it has only a few rides. More rides, happy guests and clean paths raise it. A higher rating brings more visitors.</p>
      <button class="bigplay" data-act="closeModal">Back to the park</button>`);
  }
  $('#stRating').addEventListener('click', () => { if (park) { A.unlock(); A.play('click'); ratingInfo(); } });

  // ---------- coach (first minutes) ----------
  const COACH = [
    { txt: 'Tap <b>🎢 Rides</b>, pick the <b>Carousel</b>, then tap the grass beside the path. Its entrance (▼) must touch the path.', done: p => p.rides.some(b => b.connected) },
    { txt: 'Guests get hungry and thirsty. From <b>🍔 Food</b>, build a <b>Burger Grill</b> and a <b>Drinks Cart</b> next to a path.', done: p => p.stalls.food.length >= 1 && p.stalls.drink.length >= 1 },
    { txt: 'Everyone needs a restroom! Build <b>Restrooms</b> from <b>🚻 Facilities</b>.', done: p => p.stalls.toilet.length >= 1 },
    { txt: 'Litter drags the rating down fast. In <b>🚻 Facilities</b> pick the <b>Litter Bin</b>, then drag along a path to drop a few.', done: p => { let n = 0; for (let i = 0; i < p.item.length; i++) if (p.item[i] === 2) n++; return n >= 3; } },
    { txt: 'Open <b>👷 Staff</b> and hire a <b>Cleaner</b> and a <b>Mechanic</b>. Litter and breakdowns pile up fast.', done: p => p.staff.length >= 2 },
    { txt: 'Now grow: tap <b>🛤️ Path</b> and drag to lay new paths, then add more rides. Tap any guest to see what they need.', done: p => p.rides.filter(b => b.connected).length >= 3 },
  ];
  // short tips for every other scenario: shown one at a time, "Got it" moves on
  const SCN_TIPS = {
    s2: ['A river splits this map. Drag <b>🛤️ Path</b> straight across the water to build a bridge ($40 a tile).', 'Fill both banks: guests walk further for new rides, but put food, drinks and restrooms on each side.'],
    s3: ['Money is tight. Start with cheap rides like the <b>Carousel</b> and <b>Spinning Cups</b>, and only buy research when you have spare cash.', 'Guests here are thrifty. In <b>🏰 Park</b>, keep the entry fee near the price visitors find fair.'],
    s4: ['Trees block building. Use <b>🚜 Remove</b> to clear spots (it costs a little), and keep some trees near paths: beauty makes guests happier.', 'You start with only the middle of the map. Buy more plots in <b>🏰 Park → Buy land</b> as you grow.'],
    s5: ['Wealthy guests notice looks. Flowers, trees and fountains near paths lift happiness and the rating.', 'Big goal, long deadline: research bigger rides early and buy land from <b>🏰 Park</b> as you need it.'],
    s6: ['The big one. Hire about one <b>Mechanic</b> for every five rides and keep cleaners ahead of the litter.', 'Grow in rings: buy land, extend paths, then fill them. Bigger rides from <b>🔬 Research</b> draw bigger crowds.'],
    s7: ['The <b>Custom Coaster</b> is ready. Build its station from <b>🎢 Rides</b>, then lay track: a tall lift hill, a big drop and a few hills make it exciting.', 'The better your best custom coaster, the more fans come. The goal needs one with excitement 7 or more.'],
    s9: ['Heatwaves hit from June to August (🥵 by the date). Guests get thirsty fast and want <b>water rides (💦)</b>: Splash Pad, Water Slides, River Rapids, Log Flume.', 'Build extra <b>Drinks Carts</b> before summer, and Water Slides from <b>🔬 Research</b> when you can.'],
    s8: ['It rains a lot here. <b>Covered (☂️)</b> and <b>water (💦)</b> rides keep running in the rain; open-air rides empty out.', 'Build <b>Umbrella Stands</b> from <b>🍔 Food</b>. They sell only in the rain, and guests with an umbrella stay happier.'],
  };
  function updateCoach() {
    const el = $('#coach');
    if (park && park.scn.id !== 's1' && SCN_TIPS[park.scn.id] && !meta.tipsOff) {
      const tips = SCN_TIPS[park.scn.id], seen = (meta.tips || {})[park.scn.id] || 0;
      if (seen >= tips.length || !$('#modal').classList.contains('hidden')) { el.classList.add('hidden'); return; }
      const key = park.scn.id + seen;
      if (el.dataset.step !== key) { el.innerHTML = `<button class="skip" data-act="tipsoff">no tips</button>${seen + 1}/${tips.length} · ${tips[seen]} <button class="gotit" data-act="tipnext">Got it</button>`; el.dataset.step = key; }
      el.classList.remove('hidden');
      return;
    }
    if (!park || meta.tut || park.scn.id !== 's1') { el.classList.add('hidden'); return; }
    const step = COACH.findIndex(s => !s.done(park));
    if (step < 0) { meta.tut = true; saveMeta(); el.classList.add('hidden'); toast('You know the basics. Hit the goal before the deadline!', 'good', 3500); return; }
    const html = `<button class="skip" data-act="skipcoach">skip tips</button>${step + 1}/${COACH.length} · ${COACH[step].txt}`;
    if (el.dataset.step !== String(step)) { el.innerHTML = html; el.dataset.step = step; }
    el.classList.remove('hidden');
  }
  $('#coach').addEventListener('click', (e) => {
    if (e.target.closest('[data-act=skipcoach]')) { meta.tut = true; saveMeta(); updateCoach(); }
    else if (e.target.closest('[data-act=tipnext]')) { A.play('click'); meta.tips = meta.tips || {}; meta.tips[park.scn.id] = (meta.tips[park.scn.id] || 0) + 1; saveMeta(); updateCoach(); }
    else if (e.target.closest('[data-act=tipsoff]')) { meta.tipsOff = true; saveMeta(); updateCoach(); }
  });

  // ---------- events from sim ----------
  function drainEvents() {
    const p = park;
    let pays = 0;
    for (const e of p.events) {
      switch (e.k) {
        case 'pay': if (pays++ < 3 && Math.random() < 0.5) { R.addFloater(e.x, e.y, '+$' + e.v); A.play('cash', 350); } break;
        case 'ride': { const b = p.buildings.get(e.id); if (b && p.rdef(b).int > 6 && Math.random() < 0.4) A.play('scream', 1500); break; }
        case 'break': { const b = p.buildings.get(e.id); A.play('breakdown', 500); R.addFloater(e.x, e.y, 'Broke down!', '#ff8a8a'); if (b && !p.staff.some(s => s.kind === 'mechanic')) toast(`🔧 ${DEFS[b.type].name} broke down. Hire a mechanic or tap it to repair.`); break; }
        case 'fixed': R.addFloater(e.x, e.y, 'Fixed!', '#8ef0a5'); A.play('fixed', 400); break;
        case 'sick': break;
        case 'month': A.play('month'); if (p.month % 8 === 0) toast(`🎉 Year ${p.year} begins.`, 'good'); savePark(); break;
        case 'win': A.play('win'); meta.done[p.scn.id] = true; saveMeta(); checkAch(); showWin(); break;
        case 'rain': toast(park.stalls.umbrella.length ? '🌧️ Rain! Outdoor rides empty out. Umbrella stands are busy.' : '🌧️ Rain! Outdoor rides empty out. Build an ☂️ Umbrella Stand (🍔 Food) to keep guests happy.', '', 3500); break;
        case 'heat': toast('🥵 Heatwave! Guests get thirsty fast and flock to water rides (💦). Keep the drinks flowing.', '', 4000); break;
        case 'cool': toast('🌤️ The heat has eased.', 'good', 1800); break;
        case 'sun': toast('☀️ The rain has stopped.', 'good', 1800); break;
        case 'fail': A.play('error'); showFail(); break;
      }
    }
    p.events.length = 0;
  }
  function showWin() {
    const i = SCENARIOS.findIndex(s => s.id === park.scn.id);
    const id = park.scn.id;
    const opened = SCENARIOS.filter((s, j) => !s.sandbox && (s.after ? s.after === id : j === i + 1));
    const next = opened[0];
    showModal(`<h1>Goal complete!</h1><p><b>${esc(park.scn.name)}</b> hit ${park.guests.length} guests and a ${Math.round(park.rating)} rating in ${park.monthName} of Year ${park.year}.</p>
      ${opened.length ? `<p>Unlocked: <b>${opened.map(s => esc(s.name)).join('</b> and <b>')}</b>.</p>` : ''}
      <button class="bigplay" data-act="closeModal">Keep building here</button>
      ${next ? `<button class="btn pri" data-act="pick" data-id="${next.id}">Play ${esc(next.name)} →</button>` : ''}
      <button class="btn" data-act="retry" data-id="${id}">Play this one again from scratch</button>`);
  }
  function showFail() {
    const p = park, s = p.scn;
    const miss = [];
    if (p.guests.length < s.goalGuests) miss.push(`${s.goalGuests - p.guests.length} more guests (${p.guests.length} of ${s.goalGuests})`);
    if (p.rating < s.goalRating) miss.push(`a rating ${Math.ceil(s.goalRating - p.rating)} higher (${Math.round(p.rating)} of ${s.goalRating})`);
    if (s.goalCoaster && p.bestCustomExc() < s.goalCoaster) miss.push(`a custom coaster with excitement ${s.goalCoaster}+ (best ${p.bestCustomExc().toFixed(1)})`);
    const th = Object.entries(mergeCounts(p.thoughts, p.lastThoughts)).filter(([k]) => ['hungry', 'thirsty', 'toilet', 'litter', 'queue', 'pricey', 'crowded', 'bored', 'broken', 'rain', 'hot', 'lost', 'tired'].includes(k)).sort((a, b) => b[1] - a[1]).slice(0, 3);
    showModal(`<h1>⏰ Time's up</h1><p><b>${esc(s.name)}</b> reached the end of Oct, Year ${s.years} without hitting the goal.</p>
      ${miss.length ? `<p>You needed ${miss.join(' and ')}.</p>` : ''}
      ${th.length ? `<p class="muted">Guests' biggest complaints: ${th.map(([k, n]) => (THOUGHT_EMOJI[k] || '') + ' ' + thoughtText(k) + ' ×' + n).join(', ')}.</p>` : ''}
      <button class="bigplay" data-act="retry" data-id="${s.id}">Try again from scratch</button>
      <button class="btn" data-act="closeModal">Keep building here (the goal no longer counts)</button>
      <button class="btn" data-act="title">Scenarios</button>`);
  }

  // ---------- riding your own coaster ----------
  // The park stands still while you ride, so a ride never costs you anything.
  let riding = null;
  function startRide(p, b, sample) {
    if (!b || !b.tt || !b.done) return;
    clearToasts('ach');
    if (!sample) savePark();
    const calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    $('#ride').classList.remove('hidden'); $('#rideEnd').classList.add('hidden');
    riding = { view: new PT_RIDE.Rider(p, b, $('#rideView'), !sample && meta.night !== false ? R.darkness(p) : 0, calm), p, b, sample, over: false };
    A.play('click');
  }
  function endRide() {
    if (!riding) return;
    const s = riding.sample;
    riding = null;
    $('#ride').classList.add('hidden');
    if (!s) { updateHud(); if (panel) renderPanel(); }
  }
  function rideFrame(dt, now) {
    const r = riding;
    if (r.over) return;
    const on = r.view.frame(dt, now);
    $('#rideSpeed').textContent = Math.round(r.view.speed * PT_RIDE.MPH);
    $('#rideHigh').textContent = Math.round(r.view.height * PT_RIDE.FEET);
    if (on) return;
    r.over = true;
    const d = r.b.cdef, L = r.view.line;
    $('#rideEnd').innerHTML = `<h2>What a ride!</h2>
      <div class="rs"><div><b>${d.exc.toFixed(1)}</b><span>excitement</span></div><div><b>${Math.round(L.top * PT_RIDE.MPH)}</b><span>top mph</span></div><div><b>${Math.round(L.drop * PT_RIDE.FEET)}</b><span>ft drop</span></div></div>
      <button class="btn pri ridebig" data-ride="again">🎢 Ride again</button>
      ${r.sample ? '<p>Build one like this in the sandbox: buy <b>Custom Coaster</b> in 🔬 Research, then lay the track.</p><button class="btn pri" data-ride="sandbox">Build my own</button> <button class="btn" data-ride="off">Back</button>' : '<button class="btn" data-ride="off">Back to the park</button>'}`;
    $('#rideEnd').classList.remove('hidden');
  }
  $('#rideOff').onclick = () => { A.play('click'); endRide(); };
  $('#rideEnd').addEventListener('click', (e) => {
    const t = e.target.closest('[data-ride]'); if (!t || !riding) return;
    const k = t.dataset.ride, r = riding;
    A.play('click');
    if (k === 'again') startRide(r.p, r.b, r.sample);
    else { endRide(); if (k === 'sandbox') showScnMenu('sandbox'); }
  });

  // ---------- main loop ----------
  let lastT = performance.now();
  let fpsAcc = 0, fpsN = 0;
  window.__pt = { get park() { return park; }, get ghost() { return ghost; }, get tool() { return tool; }, R, startPark, meta, get fps() { return fpsN ? 1000 / (fpsAcc / fpsN) : 0; }, step: (s) => { for (let k = 0; k < s * 20; k++) park.tick(0.05); park.events.length = 0; } };
  function frame(now) {
    requestAnimationFrame(frame);
    let dt = (now - lastT) / 1000; lastT = now;
    fpsAcc += dt * 1000; fpsN++; if (fpsN > 120) { fpsAcc /= 2; fpsN /= 2; }
    dt = Math.min(dt, 0.25);
    if (riding) { rideFrame(Math.min(dt, 0.06), now); return; }
    if (!park) return;
    if (!paused && !holdClock && $('#modal').classList.contains('hidden')) {
      let simDt = dt * speed;
      while (simDt > 0) { const s = Math.min(0.06, simDt); park.tick(s); simDt -= s; }
      drainEvents();
    }
    // keyboard pan
    const pan = 14 * dt / R.cam.z;
    if (keys.has('w') || keys.has('arrowup')) R.cam.y -= pan;
    if (keys.has('s') || keys.has('arrowdown')) R.cam.y += pan;
    if (keys.has('a') || keys.has('arrowleft')) R.cam.x -= pan;
    if (keys.has('d') || keys.has('arrowright')) R.cam.x += pan;
    if (follow && selectedGuest && !selectedGuest.gone) { // keep the guest in the middle of the part of the screen you can see
      const k = R.cam.z * 32, ox = cover.r / 2 / k, oy = (cover.b - cover.t) / 2 / k;
      R.cam.x += (selectedGuest.x + ox - R.cam.x) * 0.1; R.cam.y += (selectedGuest.y + oy - R.cam.y) * 0.1; camHome = null;
    }
    if (camGoal) { R.cam.x += (camGoal.x - R.cam.x) * 0.18; R.cam.y += (camGoal.y - R.cam.y) * 0.18; if (Math.hypot(camGoal.x - R.cam.x, camGoal.y - R.cam.y) < 0.05) camGoal = null; }
    clampCam();
    R.draw(park, now, { ghost, selected, selectedGuest, night: meta.night !== false });
    if (now - lastHud > 250) { lastHud = now; updateHud(); updateCoach(); measureCover(); hints(); }
    if (panel && now - lastPanel > 500 && !document.querySelector('#panel:hover')) { lastPanel = now; renderPanel(); }
    if (now - lastAch > 1000) { lastAch = now; syncCounters(); checkAch(); }
    if (now - lastSave > 15000) savePark();
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hiddenAt = Date.now(); savePark(); }
    else if (hiddenAt && park) {
      const o = paused ? null : applyOffline((Date.now() - hiddenAt) / 1000);
      hiddenAt = 0;
      if (o) showOffline(o);
    }
  });
  // already saved when it was hidden; saving again would reset the time away
  window.addEventListener('pagehide', () => { if (!document.hidden) savePark(); });

  // ---------- boot ----------
  R.resize();
  if (meta.last && load('save:' + meta.last, null)) {
    startPark(meta.last);
  } else {
    showTitle();
  }
  requestAnimationFrame(frame);
})();
