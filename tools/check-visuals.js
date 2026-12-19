// visual promise drift check (round 18): every `visual:` in data.js must
// have a VISUAL_COVERAGE entry in game.js, and every coverage site must
// still have its `// visual-site: <site>` marker in the render code.
// exit 1 naming each broken promise. run: node tools/check-visuals.js
'use strict';
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const data = fs.readFileSync(path.join(root,'data.js'),'utf8');
const game = fs.readFileSync(path.join(root,'game.js'),'utf8');
// ids carrying a visual: promise (track last { id:'...' } seen)
const promised = [];
let cur = null;
for (const line of data.split('\n')){
  const m = line.match(/\{\s*id:'([^']+)'/);
  if (m) cur = m[1];
  if (line.includes('visual:') && cur) promised.push(cur);
}
// coverage registry keys + sites
const covBlock = game.match(/const VISUAL_COVERAGE = \{([\s\S]*?)\n\};/);
if (!covBlock){ console.error('VISUAL_COVERAGE registry not found'); process.exit(1); }
const coverage = {};
for (const m of covBlock[1].matchAll(/(?:'([^']+)'|(\w+)):'([\w-]+)'/g))
  coverage[m[1]||m[2]] = m[3];
const sites = new Set([...game.matchAll(/visual-site: ([\w-]+)/g)].map(m=>m[1]));
let fail = 0;
for (const id of promised){
  if (!coverage[id]){ console.error(`missing coverage: ${id} promises a visual, no render site registered`); fail++; }
  else if (!sites.has(coverage[id])){ console.error(`dead site: ${id} -> ${coverage[id]} (marker gone from render code)`); fail++; }
}
for (const [id,site] of Object.entries(coverage))
  if (!sites.has(site)){ console.error(`coverage site missing marker: ${id} -> ${site}`); fail++; }
console.log(`visual promises: ${promised.length}, coverage entries: ${Object.keys(coverage).length}, sites: ${sites.size}`);
if (fail){ console.error(`${fail} broken visual promise(s)`); process.exit(1); }
console.log('all visual promises covered');
