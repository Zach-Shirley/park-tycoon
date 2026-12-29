// Runs every headless browser test (audio muted in each) one after another and fails if any test crashes,
// times out, or reports page/console errors. Usage: node tools/all.js [url]
// coaster.js places a coaster station through the UI, which is what caught the 0b3d140 regression.
const { spawnSync } = require('child_process');
const path = require('path');
const ALL = ['ui', 'oldsave', 'land', 'coaster', 'feedback', 'hints', 'rapids', 's8', 's9', 'litter', 'polish2', 'endq', 'trees', 'fee', 'snap', 'firstride', 'trend', 'drawer', 'ride'];
const TESTS = process.env.PT_TESTS ? process.env.PT_TESTS.split(',') : ALL;
const url = process.argv[2];
let bad = 0;
for (const t of TESTS) {
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [path.join(__dirname, t + '.js')].concat(url ? [url] : []), { encoding: 'utf8', timeout: 420000 });
  const out = (r.stdout || '') + (r.stderr || '');
  const flat = out.replace(/\s+/g, '');
  const lists = [...flat.matchAll(/(?:"errs"|errors):?\[([^\]]*)\]/g)].map(m => m[1]);
  const errs = lists.filter(x => x.length);
  const ok = r.status === 0 && !r.error && lists.length > 0 && !errs.length;
  if (!ok) bad++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${t} (${((Date.now() - t0) / 1000).toFixed(0)}s)${ok ? '' : ' ' + (r.error ? r.error.message : '') + ' exit=' + r.status + ' ' + (errs.join(' | ') || (lists.length ? '' : 'no error list printed')).slice(0, 300)}`);
}
console.log(bad ? `${bad} test(s) failed` : 'all passed');
process.exit(bad ? 1 : 0);
