// Checks the line the train follows when you ride a coaster, without a browser: node tools/rideline.js
// Builds the sample park's coaster plus many random ones, and looks for jumps, a camera that flips, or a ride that never ends.
const { Park } = require('../js/sim.js');
const { rideLine, sampleAt, samplePark } = require('../js/ride.js');
let bad = 0, checked = 0;
const fail = (m) => { bad++; if (bad < 20) console.log('FAIL', m); };

function check(b, name) {
  checked++;
  const L = rideLine(b), n = L.P.length;
  let jump = 0, flip = 1, low = 9, turn = 1;
  for (let i = 0; i < n; i++) {
    const p = L.P[i], u = L.U[i], f = L.F[i];
    if (![...p, ...u, ...f, L.V[i], L.T[i]].every(Number.isFinite)) return fail(name + ': not a number at ' + i);
    if (Math.abs(u[0] * f[0] + u[1] * f[1] + u[2] * f[2]) > 0.02) fail(name + ': up is not square to the track at ' + i);
    low = Math.min(low, p[2]);
    if (!i) continue;
    const q = L.P[i - 1], v = L.U[i - 1], g = L.F[i - 1];
    jump = Math.max(jump, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]));
    flip = Math.min(flip, u[0] * v[0] + u[1] * v[1] + u[2] * v[2]);
    turn = Math.min(turn, f[0] * g[0] + f[1] * g[1] + f[2] * g[2]);
    if (!(L.T[i] > L.T[i - 1])) fail(name + ': time stands still at ' + i);
  }
  if (jump > 0.25) fail(`${name}: a jump of ${jump.toFixed(2)} tiles`);
  if (flip < 0.86) fail(`${name}: the camera flips (${flip.toFixed(2)})`);
  if (turn < 0.86) fail(`${name}: a kink in the track (${turn.toFixed(2)})`);
  if (low < 0.2) fail(`${name}: the track goes underground (${low.toFixed(2)})`);
  const a = L.P[0], z = L.P[n - 1];
  if (Math.hypot(a[0] - z[0], a[1] - z[1], a[2] - z[2]) > 0.05) fail(name + ': the ride does not end where it began');
  if (sampleAt(L, -1) !== 0 || sampleAt(L, 1e9) !== n - 1) fail(name + ': before the start or after the end');
  return { pieces: b.tt.length, seconds: +L.total.toFixed(1), topMph: Math.round(L.top * 11), drop: +L.drop.toFixed(1) };
}

const t0 = Date.now(), s = samplePark(Park);
if (!s) fail('the sample park has no finished coaster');
else console.log('sample', JSON.stringify(check(s.b, 'sample')), 'excitement', s.b.cdef.exc, 'intensity', s.b.cdef.int, 'loops', s.b.cdef.loops, 'tunnels', s.b.cdef.tunnels, 'guests', s.park.guests.length, 'made in', Date.now() - t0, 'ms');

let seed = 7;
const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return Math.floor(seed / 0x7fffffff * n); };
const secs = [];
for (let k = 0; k < 400; k++) {
  const p = new Park('sandbox');
  p.cash = 1e8; p.unlocked.add('custom');
  for (const b of [...p.buildings.values()]) p.removeBuilding(b, 0);
  p.terrain.fill(0);
  if (p.build('custom', 26, 24) !== 'ok') { fail('could not place a station'); break; }
  const b = [...p.buildings.values()].find((o) => o.type === 'custom');
  for (let i = 0, n = 6 + rnd(50); i < n; i++) p.addTrack(b, [0, 0, 0, 1, 2, 3, 4][rnd(7)], rnd(3) - 1);
  if (!b.done) p.autoFinish(b);
  if (b.done) { const r = check(b, 'random ' + k); if (r) secs.push(r.seconds); }
}
secs.sort((a, b) => a - b);
console.log(`${checked} coasters checked, ride length ${secs[0]} to ${secs[secs.length - 1]} s, middle ${secs[secs.length >> 1]} s`);
console.log(bad ? bad + ' problem(s)' : 'all fine');
process.exit(bad ? 1 : 0);
