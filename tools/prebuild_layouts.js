// Builds every shape at the app's starting size (the one that fits the original large rod) and default settings (centre blend 40 %, ring rotation 5)
// and writes them to web/layouts/<shape>_<rod>.json, so the app can show a shape at once instead of
// calculating it for 4-10 seconds. Ring points are stored in micrometres as base64 Int16 steps.
//   node tools/prebuild_layouts.js            (all shapes)
//   node tools/prebuild_layouts.js --missing  (only shapes without a file yet)
// Run it again after changing a shape in web/geom.js, and delete layouts of shapes that were removed.
const fs = require('fs'), path = require('path');
const web = path.join(__dirname, '..', 'web');
global.ClipperLib = require(path.join(web, 'clipper.js'));
const TABS = require(path.join(web, 'tabs.js'));
const G = require(path.join(web, 'geom.js'));

const out = path.join(web, 'layouts');
fs.mkdirSync(out, { recursive: true });

function packRing(pts) {
  const q = pts.map(([x, y]) => [Math.round(x * 1000), Math.round(y * 1000)]);
  const d = new Int16Array((q.length - 1) * 2);
  for (let i = 1; i < q.length; i++) {
    const dx = q[i][0] - q[i - 1][0], dy = q[i][1] - q[i - 1][1];
    if (Math.abs(dx) > 32767 || Math.abs(dy) > 32767) return { p: q };   // a long step: store plainly
    d[2 * i - 2] = dx; d[2 * i - 1] = dy;
  }
  return { s: q[0], d: Buffer.from(d.buffer).toString('base64') };
}

let total = 0;
for (const shape of Object.keys(G.SHAPES)) for (const rod of ['large']) {   // the size the app starts at
  const file = path.join(out, `${shape}_${rod}.json`);
  if (process.argv.includes('--missing') && fs.existsSync(file)) continue;
  const t = Date.now();
  const g = G.buildForRod(shape, rod, TABS.centre.ext, 0.4, 5);
  const { rings, ...rest } = g;
  const json = JSON.stringify({ v: 1, ...rest, rings: rings.map(packRing) });
  fs.writeFileSync(file, json);
  total += json.length;
  console.log(`${shape}_${rod}`.padEnd(20), String(Date.now() - t).padStart(6), 'ms', (json.length / 1024).toFixed(0).padStart(5), 'KB');
}
console.log('total', (total / 1048576).toFixed(1), 'MB');
