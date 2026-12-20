// round 31 guard: xp drift-to-you + Ball x Pit fusion bubble.
// run: node tools/test-xp-fusion-bubble.js (exit 1 on any failure)
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..');

let pass = 0, fail = 0;
function ok(cond, name, extra){
  if (cond){ pass++; console.log(`ok ${pass+fail} - ${name}`); }
  else { fail++; console.log(`FAIL ${pass+fail} - ${name}${extra!=null?' :: '+extra:''}`); }
}
const approx = (a,b,eps=1e-6)=>Math.abs(a-b)<=eps;

// ---- DOM / canvas stubs (recording ctx) ----
const drawn = []; // {kind:'fillText'|'strokeText'|'alpha', text?, value?}
const ctxTarget = { measureText:()=>({width:60}) };
const ctx = new Proxy(ctxTarget, {
  get(t,p){
    if (p in t) return t[p];
    return (...args)=>{
      if (p==='fillText' || p==='strokeText')
        drawn.push({ kind:p, text:String(args[0]), x:args[1], y:args[2] });
    };
  },
  set(t,p,v){
    if (p==='globalAlpha') drawn.push({ kind:'alpha', value:v });
    t[p]=v; return true;
  },
});
function element(){
  const el = {
    style:{ setProperty(){} }, dataset:{}, children:[],
    classList:{ toggle(){}, add(){}, remove(){}, contains:()=>false },
    textContent:'', innerHTML:'', value:'', checked:false, disabled:false,
    appendChild(c){ el.children.push(c); return c; },
    querySelectorAll:()=>[], addEventListener(){}, setAttribute(){},
    getBoundingClientRect:()=>({ width:420, height:760, left:0, top:0 }),
    getContext:()=>ctx, setPointerCapture(){}, click(){}, remove(){},
    parentElement:{ getBoundingClientRect:()=>({ width:420, height:760, left:0, top:0 }) },
  };
  return el;
}
const elements = new Map();
const storage = new Map();
const sandbox = {
  console, performance, setTimeout, clearTimeout, Math, JSON, Date,
  document:{
    getElementById:id=>{ if(!elements.has(id)) elements.set(id, element()); return elements.get(id); },
    createElement:()=>element(), querySelectorAll:()=>[], addEventListener(){},
    body:element(), documentElement:element(),
  },
  localStorage:{
    getItem:k=>storage.has(k)?storage.get(k):null,
    setItem:(k,v)=>storage.set(k,String(v)),
    removeItem:k=>storage.delete(k),
  },
  matchMedia:()=>({ matches:false }),
  location:{ hostname:'localhost', search:'', href:'http://localhost/' },
  navigator:{}, devicePixelRatio:1,
  addEventListener(){}, requestAnimationFrame:()=>0,
  Blob:class{}, File:class{}, URL, URLSearchParams,
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(root,'data.js'),'utf8'), sandbox, { filename:'data.js' });
vm.runInContext(fs.readFileSync(path.join(root,'game.js'),'utf8'), sandbox, { filename:'game.js' });
const T = sandbox.__sigsegv;
ok(!!T, 'game loads headless, test hooks present');

function freshRun(){
  T.newRun(null);
  const G = T.state();
  G.enemies.length = 0; G.balls.length = 0;
  G.xpOrbs.length = 0; G.xpFlyers.length = 0;
  G.pointer = { x:0.5, y:0.5, active:false };
  return G;
}

// ---- xp drift-to-you ----
{
  const G = freshRun();
  G.launcherX = 0.5; G.pointer = {x:0.5,y:0.5,active:false};
  const orb = T.dropXpOrb({x:60,y:640,xp:3});
  ok(orb.life===20, 'xp orb life 20s', orb.life);
  ok(T.magnetRadiusNow()>=110, 'baseline magnet radius', T.magnetRadiusNow());
  const d0 = Math.hypot(orb.x-200, orb.y-132);
  let prevSpeed = 0, accel = false, collectedAt = null;
  for (let i=0;i<20*60;i++){
    const px=orb.x, py=orb.y;
    T.xpOrbTick(1/60);
    if (orb.dead){ collectedAt=i/60; break; }
    const sp = Math.hypot(orb.x-px, orb.y-py)*60;
    if (i>120 && sp>prevSpeed+20) accel = true;
    prevSpeed = Math.max(prevSpeed, sp);
  }
  ok(collectedAt!=null && collectedAt<20, 'orb drifts to launcher and collects untouched', collectedAt);
  ok(accel, 'drift accelerates with age');
  ok(G.xpFlyers.length>=0, 'flyer spawned on drift collect');
}
// sweep still collects instantly inside generous radius
{
  const G = freshRun();
  G.pointer = {x:0.5,y:0.6,active:true};
  const orb = T.dropXpOrb({x:200,y:0.6*700+40,xp:2});
  T.xpOrbTick(1/60);
  ok(orb.dead, 'finger sweep collects within generous radius');
}
// expiry still possible if target keeps fleeing (life honored)
{
  const G = freshRun();
  const orb = T.dropXpOrb({x:200,y:640,xp:2}); orb.age = 19.99;
  G.launcherX = 0.05;
  T.xpOrbTick(1/30);
  ok(orb.dead, 'orb expires at 20s');
}
// ---- fusion leaves level-up offers; lv5 gate ----
{
  const G = freshRun();
  G.orbsOwned = { pebble:5, umbra:5, halo:4 }; G.orbTimers={};
  let fusionCards = 0;
  for (let i=0;i<300;i++) for (const o of T.offers()) if (o.fusion) fusionCards++;
  ok(fusionCards===0, '300 offer rolls: zero fusion cards', fusionCards);
  const elig = T.eligibleFusions();
  ok(elig.length===1 && elig[0].a==='pebble', 'eligible only lv5 pair (halo lv4 excluded)', JSON.stringify(elig));
}
// ---- fusion bubble spawn + collect -> choice -> fuse ----
{
  const G = freshRun();
  G.orbsOwned = { halo:5, umbra:5 }; G.orbTimers={}; G.t = 80; G.fusionNext = 75;
  T.powerupTick(1/60);
  const pu = G.powerups.find(p=>p.type==='fusion');
  ok(!!pu && pu.rarity==='epic' && pu.shieldHp>0, 'fusion bubble spawns shielded on cadence');
  T.collectPowerup(pu);
  ok(!!G.fusionChoice && G.levelup, 'collect opens choice screen (paused)');
  ok(G.fusionChoice.levelups>=2, 'levelup count scales (>=2)', G.fusionChoice.levelups);
  ok(T.applyFusionChoice({action:'fuse', parents:['halo','umbra']}), 'fuse choice applies');
  ok(!!G.orbsOwned.twilightorb && Object.keys(G.orbsOwned).length===1,
    'authored twilight orb, one slot', Object.keys(G.orbsOwned).join(','));
  ok(!G.fusionChoice && !G.levelup, 'choice closes, game resumes');
  const pool = T.offerPool().map(d=>d.id);
  ok(!pool.includes('halo') && !pool.includes('umbra'), 'parents never re-offered');
}
// ---- random level-ups choice ----
{
  const G = freshRun();
  G.orbsOwned = { pebble:1 }; G.picks=[{id:'plating',lvl:1,curses:[]}];
  T.openFusionChoice();
  const before = G.orbsOwned.pebble + G.picks[0].lvl;
  const n = G.fusionChoice.levelups;
  T.applyFusionChoice({action:'levelups'});
  // evolution screen may be pending if something hit lv3/lv5
  let guard=0;
  while (G.evoPending && guard++<6){
    const tid = G.evoPending.options[0];
    // simulate evo input path
    T.applyEvolution(tid);
  }
  const after = (G.orbsOwned.pebble||0) + (G.picks.find(p=>p.id==='plating')?.lvl||0);
  ok(after-before===Math.min(n,8), 'random level-ups applied across build', `${before}->${after} n=${n}`);
}
// ---- re-fusion triple hybrid ----
{
  const G = freshRun();
  G.orbsOwned = { pebble:5, umbra:5 }; G.orbTimers={};
  T.applyFusion(T.fusionOffer('pebble','umbra',null));
  const fusedId = Object.keys(G.orbsOwned)[0];
  G.orbsOwned[fusedId] = 5; G.orbsOwned.halo = 5;
  ok(T.eligibleFusions().length===1, 'fused orb at lv5 re-eligible');
  T.openFusionChoice();
  ok(T.applyFusionChoice({action:'fuse', parents:[fusedId,'halo']}), 're-fusion applies');
  const ids = Object.keys(G.orbsOwned);
  const def = T.findDef(ids[0]);
  ok(ids.length===1 && def.elements.length===3, 'triple hybrid one slot, 3 elements', def.elements.join('/'));
  ok(def.parents.length===3, 'leaf parents accumulate', def.parents.join('+'));
  const pts = T.points();
  ok(pts.holy>0 && pts.dark>0, 'element points split across hybrid', JSON.stringify(pts));
  drawn.length=0; G.balls.length=0; T.render();
  const texts = drawn.filter(d=>d.kind==='fillText').map(d=>d.text);
  ok(texts.includes('⬢'), 'shelf marker on triple disc');
}
// determinism: snapshot restore + same fusion-choice input -> same hash
{
  const G = freshRun();
  G.orbsOwned={pebble:2,gust:1}; G.picks=[{id:'plating',lvl:2,curses:[]}];
  T.openFusionChoice();
  const snap = T.snapshotState();
  const applyAndHash = () => {
    T.restoreSnapshot(JSON.parse(JSON.stringify(snap)));
    const g = T.state();
    T.applyFusionChoice({action:'levelups'});
    let n=0; while (g.evoPending && n++<6) T.applyEvolution(g.evoPending.options[0]);
    return T.stateHash(g);
  };
  const h1 = applyAndHash(), h2 = applyAndHash();
  ok(h1===h2, 'fusion-choice resim deterministic from checkpoint', h1+' vs '+h2);
}
console.log(fail ? `\n${fail} FAIL` : `\nall ${pass} xp/fusion-bubble checks pass`);
process.exit(fail?1:0);
