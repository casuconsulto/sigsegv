// empty-offer strand + horde mass toggle guard (oz 2026-12-27):
// lv35 upgrade screen with zero cards and a dead skip button —
// offer pool legitimately exhausted (all slots maxed) and skip
// stayed disabled from the evolution screen. plus horde mass:
// beefier, more numerous, slower, one A/B toggle.
// run: node tools/test-offers-horde.js
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..');
let pass = 0, fail = 0;
function ok(c, n, x){ if (c){ pass++; console.log(`ok ${pass+fail} - ${n}`); }
  else { fail++; console.log(`FAIL ${pass+fail} - ${n}${x!=null?' :: '+x:''}`); } }
const ctx = new Proxy({ measureText:()=>({ width:60 }) },
  { get(t,p){ if (p in t) return t[p]; return ()=>{}; },
    set(t,p,v){ t[p]=v; return true; } });
function element(){
  const el = { style:{ setProperty(){} }, dataset:{}, children:[], _cls:new Set(), _html:'',
    textContent:'', value:'', checked:false, disabled:false,
    appendChild(c){ el.children.push(c); return c; },
    querySelectorAll:()=>[], addEventListener(){}, setAttribute(){},
    click(){}, remove(){},
    getBoundingClientRect:()=>({ width:420, height:760, left:0, top:0 }),
    getContext:()=>ctx, setPointerCapture(){},
    parentElement:{ getBoundingClientRect:()=>({ width:420, height:760, left:0, top:0 }) } };
  el.classList = {
    toggle(c,f){ if (f===undefined) f = !el._cls.has(c);
      f ? el._cls.add(c) : el._cls.delete(c); return f; },
    add(c){ el._cls.add(c); }, remove(c){ el._cls.delete(c); },
    contains:c=>el._cls.has(c) };
  Object.defineProperty(el, 'innerHTML',
    { get:()=>el._html, set:v=>{ el._html=v; if (v==='') el.children=[]; } });
  return el;
}
const elements = new Map(), storage = new Map();
const sandbox = { console, performance, setTimeout, clearTimeout, Math, JSON, Date,
  document:{ getElementById:id=>{ if (!elements.has(id)) elements.set(id, element());
               return elements.get(id); },
    createElement:()=>element(), querySelectorAll:()=>[], addEventListener(){},
    body:element(), documentElement:element() },
  localStorage:{ getItem:k=>storage.has(k)?storage.get(k):null,
    setItem:(k,v)=>storage.set(k,String(v)), removeItem:k=>storage.delete(k) },
  matchMedia:()=>({ matches:false }),
  location:{ hostname:'localhost', search:'', href:'http://localhost/',
    origin:'http://localhost', pathname:'/' },
  navigator:{}, devicePixelRatio:1, addEventListener(){},
  requestAnimationFrame:()=>0, Blob:class{}, File:class{}, URL, URLSearchParams };
sandbox.window = sandbox; sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(root,'data.js'),'utf8'), sandbox, { filename:'data.js' });
vm.runInContext(fs.readFileSync(path.join(root,'game.js'),'utf8'), sandbox, { filename:'game.js' });
const T = sandbox.__sigsegv;
const hidden = id => elements.get(id)?._cls.has('hidden');
let now = performance.now();
function drive(n){ for (let i=0;i<n;i++){ now += 1000/60; T.frame(now); } }

// ---- skip button re-enabled after evolution/fusion disabled it ----
{
  T.seed(777); T.start();
  const skip = elements.get('btn-skip'), reroll = elements.get('btn-reroll');
  skip.disabled = true; skip.onclick = ()=>{};
  reroll.disabled = true; reroll.onclick = ()=>{};
  T.openLevelup();
  ok(T.state().levelup && elements.get('cards').children.length > 0,
    'upgrade screen opens with cards');
  ok(skip.disabled === false && skip.onclick === T.doSkip,
    'skip re-enabled with live handler');
  ok(reroll.onclick === T.doReroll, 'reroll handler restored');
  skip.onclick();
  ok(!T.state().levelup, 'skip actually skips');
}

// ---- empty offer pool converts to repair, never strands ----
{
  T.seed(778); T.start();
  const G = T.state();
  G.t = 300; G.level = 35; G.secretAvailable = false;
  G.orbsOwned = Object.fromEntries(T.data.ORBS.slice(0,5).map(o=>[o.id,5]));
  G.picks = T.data.PASSIVES.slice(0,4).map(p=>({ id:p.id, lvl:5, curses:[] }));
  for (const u of T.ultimates) G.ultOffer[u.id] = { declines:0, armed:false, cooldownUntilLevel:999 };
  T.rebuildStats();
  ok(T.offerPool().length === 0, 'maxed build exhausts offer pool',
    T.offerPool().map(d=>d.id).join(','));
  G.fw = 50; G.pendingLevelups = 1;
  T.openLevelup(); // first of two pending levels
  ok(!G.levelup && hidden('screen-levelup'),
    'empty choice converts instead of stranding');
  ok(G.fw > 50, 'conversion repairs firewall', `fw ${G.fw}`);
  ok(G.pendingLevelups === 0, 'pending levels all converted');
}

// pool snack offers cannot practically empty (anomalous is uncapped
// and pool has no passive slot cap); poolOpenLevelup still guards it.

// ---- horde mass: hp, radius, speed, spawn rate ----
function spawnOne(mass){
  T.tuning().hordeMass = mass;
  T.seed(31337); T.start();
  const en = T.spawnEnemy({ def:T.data.ENEMIES[0] });
  return { hp:en.maxHp, r:en.r };
}
{
  const off = spawnOne(0), on = spawnOne(1);
  ok(Math.abs(on.hp/off.hp - 2) < 0.01, 'horde mass doubles enemy hp',
    `${off.hp} -> ${on.hp}`);
  ok(Math.abs(on.r/off.r - 1.1) < 0.01, 'horde mass beefs radius',
    `${off.r} -> ${on.r}`);
}
function climb(mass){
  T.tuning().hordeMass = mass;
  T.seed(31338); T.start();
  const G = T.state();
  G.enemies = []; G.balls = []; G.orbTimers = { pebble:9999 };
  const en = T.spawnEnemy({ def:T.data.ENEMIES[0] });
  en.x = 30; en.y = 600; en.affixes = [];
  G.launcherX = 0.95;
  drive(60);
  return 600 - en.y;
}
{
  const off = climb(0), on = climb(1);
  ok(off > 10 && Math.abs(on/off - 0.6) < 0.08, 'horde mass slows climb to 60%',
    `${off.toFixed(1)}px vs ${on.toFixed(1)}px in 1s`);
}
function spawnCount(mass){
  T.tuning().hordeMass = mass;
  T.seed(31339); T.start();
  const G = T.state();
  G.fw = G.fwMax = 100000;
  let n = 0;
  for (let i=0;i<1800;i++){ drive(1); n += G.enemies.length; G.enemies = []; }
  return n;
}
{
  const off = spawnCount(0), on = spawnCount(1);
  ok(on > off * 1.35, 'horde mass spawns substantially more',
    `${off} -> ${on} in 30s`);
  T.tuning().hordeMass = 1; // restore default for any later suites in-process
}

// ---- fusion bubble: no fuse card when unusable, count hidden ----
{
  T.seed(4242); T.start();
  const G = T.state();
  T.openFusionChoice(); // fresh build: no lv5 pair
  const cards = elements.get('cards').children;
  ok(cards.length === 1, 'no fusion card when no pair eligible',
    `${cards.length} cards`);
  ok(!/×\d|\d+ random/.test(cards[0].innerHTML),
    'random level-up count hidden before taking', cards[0].innerHTML);
  const [a, b] = T.data.ORBS.slice(0,2).map(o=>o.id);
  G.orbsOwned[a] = 5; G.orbsOwned[b] = 5;
  T.openFusionChoice();
  const cards2 = elements.get('cards').children;
  ok(cards2.length === 2 && /fuse two/.test(cards2[1].innerHTML),
    'fusion card appears when a pair is eligible');
  ok(!/×\d|\d+ random/.test(cards2[0].innerHTML),
    'count still hidden with fusion available');
}

// ---- armed ultimate tappable above choice screens ----
{
  const css = fs.readFileSync(path.join(root,'style.css'),'utf8');
  const m = css.match(/#btn-supernova, #btn-ultimate \{([^}]*)\}/);
  ok(!!m && /z-index:\s*6/.test(m[1]),
    'armed button stacks above .screen (z 5)');
  ok(!!m && /bottom:\s*132px/.test(m[1]),
    'armed button clears the reroll/skip row');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
