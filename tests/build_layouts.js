// Builds ring layouts with the same code the web app runs (web/geom.js) and writes them to tests/out/layouts.json
// for tests/test_geometry.py. FULL=1 builds every shape for both rods (slow, a few minutes).
const fs = require('fs'), path = require('path');
const G = require('../web/geom.js'), T = require('../web/tabs.js');
const out = {}, full = process.env.FULL === '1', t0 = Date.now();
for (const s of Object.keys(G.SHAPES)) {
  const r = G.buildRings(s, 154, T.centre.ext, 0.4, 0.7, 5);
  out[`${s}@154mm`] = {...r, kind: 'size'};
}
const rodShapes = full ? Object.keys(G.SHAPES) : ['circle', 'heart', 'star', 'squarespin', 'eye', 'plus'];
for (const s of rodShapes) for (const rod of ['large', 'small']) {
  const r = G.buildForRod(s, rod, T.centre.ext, 0.4, 5);
  out[`${s}@${rod}-rod`] = {...r, kind: 'rod', rod, span: G.ROD_SPAN[rod]};
}
fs.mkdirSync(path.join(__dirname, 'out'), {recursive: true});
fs.writeFileSync(path.join(__dirname, 'out', 'layouts.json'), JSON.stringify(out));
console.log(`built ${Object.keys(out).length} layouts in ${((Date.now() - t0) / 1000).toFixed(0)} s`);

// The app's ready-made layouts (web/layouts, made by tools/prebuild_layouts.js) must cover every shape at the starting size,
// with no left-over files from removed shapes.
const want = new Set(Object.keys(G.SHAPES).map(s => `${s}_large.json`));
const have = new Set(fs.readdirSync(path.join(__dirname, '..', 'web', 'layouts')));
const missing = [...want].filter(f => !have.has(f)), extra = [...have].filter(f => !want.has(f));
if (missing.length || extra.length) {
  console.error('web/layouts is out of date. Missing:', missing.join(', ') || 'none', '| Left over:', extra.join(', ') || 'none',
    '\nRun: node tools/prebuild_layouts.js --missing (and delete left-over files)');
  process.exit(1);
}
console.log(`ready-made layouts: all ${want.size} present`);

// Our twisting rod (web/rods.js, made by tools/make_rods.py) is made for any hole spacing: check it is exact and
// watertight for both preset sizes and for free sizes.
const {rodFor} = require('../web/rods.js');
for (const span of [G.ROD_SPAN.large, G.ROD_SPAN.small, 30, 60, 120]) {
  const r = rodFor(span), t = r.tri, e = new Map(), k = i => [t[i], t[i + 1], t[i + 2]].map(v => v.toFixed(4)).join(',');
  for (let i = 0; i < t.length; i += 9) { const a = [k(i), k(i + 3), k(i + 6)]; for (let j = 0; j < 3; j++) { const key = a[j] + '|' + a[(j + 1) % 3]; e.set(key, (e.get(key) || 0) + 1); } }
  let bad = 0; for (const [key, n] of e) { const [p, q] = key.split('|'); if (n !== 1 || e.get(q + '|' + p) !== 1) bad++; }
  if (bad || Math.abs(r.eyelet - r.hook - span) > 0.001) { console.error(`rod for ${span} mm: ${bad} open edges, hook to eyelet ${r.eyelet - r.hook}`); process.exit(1); }
}
console.log('twisting rod: exact and watertight for 5 hole spacings');

// Every file the app loads carries the app's version (?v=), so browsers never mix a new page with cached old files.
const html = fs.readFileSync(path.join(__dirname, '..', 'web', 'index.html'), 'utf8'), ver = require('../package.json').version;
const tags = [...html.matchAll(/src="[a-z]+\.js\?v=([\d.]+)"/g)].map(m => m[1]), app = (html.match(/APP_VERSION = '([\d.]+)'/) || [])[1];
if (tags.length < 4 || tags.some(v => v !== ver) || app !== ver) { console.error(`version mismatch: package ${ver}, APP_VERSION ${app}, script tags ${tags}`); process.exit(1); }
console.log(`version ${ver} in package.json, APP_VERSION and all ${tags.length} script tags`);
