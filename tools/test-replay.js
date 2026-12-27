// replay freeze guard (oz 2026-12-27): replays froze at the first
// upgrade choice. choices were captured; three defects froze playback:
// (1) openLevelup/pool screens stole the replay screen in resim and
//     nothing showed it again,
// (2) the live step clock advanced during choice/pause/shop
//     deliberation, so resim sat frozen for that whole duration,
// (3) pool-snack-pick was recorded with no resim handler (and pool
//     snack reroll/skip were not recorded at all).
// run: node tools/test-replay.js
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
function resimTo(data){
  let lvlSteps = 0, guard = 0;
  while (T.state().step < data.finalStep && guard++ < 200000){
    if (T.state().levelup) lvlSteps++;
    if (!T.resimStep()) break;
  }
  return lvlSteps;
}

// ---- pachinko: natural first upgrade choice, 10s deliberation ----
{
  T.start();
  const G = T.state();
  G.fw = G.fwMax = 100000; // survive to the choice; checkpoint carries it
  G.pointer = { x:0.5, y:0.6, active:true };
  for (let i=0;i<7200 && !G.levelup && !G.ended;i++){
    const foes = G.enemies.filter(e=>!e.dead);
    if (foes.length){ const t = foes.reduce((a,b)=>b.y>a.y?b:a);
      G.launcherX = Math.max(0.04, Math.min(0.96, t.x/420));
      G.pointer.x = G.launcherX; }
    drive(1);
  }
  ok(G.levelup, 'pachinko reaches first upgrade choice', `step ${G.step} t ${G.t}`);
  const stepAtChoice = G.step;
  drive(600); // 10 seconds of deliberation
  ok(G.step === stepAtChoice, 'step clock frozen during deliberation',
    `${stepAtChoice} -> ${G.step}`);
  ok(!hidden('screen-levelup'), 'levelup screen shown live');
  elements.get('cards').children[0].onclick();
  ok(!G.levelup, 'pick clears levelup live');
  const livePicks = JSON.stringify(G.picks);
  drive(300);
  const data = T.replayExportData();
  ok(data.inputs.some(i=>i.type==='pick'), 'pick captured as replay input',
    data.inputs.map(i=>i.type).join(','));
  T.openResim(JSON.parse(JSON.stringify(data)), 'screen-start');
  const lvlSteps = resimTo(data);
  ok(lvlSteps <= 2, 'resim does not sit at the choice', `${lvlSteps} levelup steps`);
  ok(!hidden('screen-replay') && hidden('screen-levelup'),
    'replay screen stays up through the choice');
  ok(JSON.stringify(T.state().picks) === livePicks, 'resim pick matches live pick',
    `${JSON.stringify(T.state().picks)} vs ${livePicks}`);
  ok(T.stateHash(T.state()) === data.finalHash, 'resim reproduces final hash',
    `${T.stateHash(T.state())} vs ${data.finalHash}`);
  T.closeReplay();

  // pre-fix export shape: deliberation baked in as dead steps. it may
  // wait at the choice, but the replay screen must survive and the
  // pick must eventually land.
  const old = JSON.parse(JSON.stringify(data));
  for (const inp of old.inputs) if (inp.type==='pick') inp.step += 600;
  old.finalStep += 600;
  T.openResim(old, 'screen-start');
  resimTo(old);
  ok(!T.state().levelup && !hidden('screen-replay'),
    'old export with baked-in deliberation still completes on the replay screen');
  T.closeReplay();
}

// ---- pool: snack pick (recorded, previously unhandled in resim) ----
{
  T.startPool(999);
  const G = T.state();
  drive(60);
  G.pendingLevelups = 1;
  T.captureCheckpoint(true);
  const cpStep = G.step;
  T.poolCheckTransitions(1/60);
  ok(G.levelup, 'pool snack choice opens');
  const stepAtChoice = G.step;
  drive(300);
  ok(G.step === stepAtChoice, 'pool step clock frozen during snack deliberation',
    `${stepAtChoice} -> ${G.step}`);
  elements.get('cards').children[0].onclick();
  ok(!G.levelup && G.picks.length === 1, 'snack pick applies live',
    JSON.stringify(G.picks));
  const livePicks = JSON.stringify(G.picks);
  drive(300);
  const data = T.replayExportData();
  ok(data.inputs.some(i=>i.type==='pool-snack-pick'), 'snack pick captured');
  T.openResim(JSON.parse(JSON.stringify(data)), 'screen-start');
  T.resimSeekStep(cpStep);
  const lvlSteps = resimTo(data);
  ok(lvlSteps <= 2, 'pool resim does not sit at the snack choice',
    `${lvlSteps} levelup steps`);
  ok(!T.state().levelup && JSON.stringify(T.state().picks) === livePicks,
    'pool resim applies the snack pick', JSON.stringify(T.state().picks));
  ok(!hidden('screen-replay') && hidden('screen-levelup'),
    'pool replay screen stays up through the choice');
  T.closeReplay();
}

// ---- pool: shop deliberation is not sim time either ----
{
  T.startPool(4242);
  const G = T.state();
  drive(60);
  G.pool.rackScore = G.pool.scoreTarget; // clear the rack
  T.poolRackEnd();
  ok(G.pool.phase === 'shop', 'rack clear opens shop', G.pool.phase);
  T.captureCheckpoint(true);
  const cpStep = G.step, rack = G.pool.rack;
  drive(600); // 10s browsing the shop
  ok(G.step === cpStep, 'step clock frozen in shop', `${cpStep} -> ${G.step}`);
  elements.get('btn-pool-next').onclick();
  ok(G.pool.phase === 'play' && G.pool.rack === rack+1, 'next rack starts live');
  drive(180);
  const data = T.replayExportData();
  T.openResim(JSON.parse(JSON.stringify(data)), 'screen-start');
  T.resimSeekStep(cpStep);
  resimTo(data);
  ok(T.state().pool.rack === rack+1 && T.state().pool.phase === 'play',
    'shop resim reaches next rack',
    `rack ${T.state().pool.rack} phase ${T.state().pool.phase}`);
  ok(!hidden('screen-replay') && hidden('screen-pool-shop'),
    'replay screen stays up through the shop');
  T.closeReplay();
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
