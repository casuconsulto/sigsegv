// fusion consumption guard (oz screenshot 2026-12-19): parents gone
// everywhere — shelf, loadout, pause, offers; split-disc identity.
// run: node tools/test-audit.js   (exit 1 on any failure)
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


// generic fusion pebble+umbra (oz screenshot case)
{
  const G = freshRun();
  G.orbsOwned = { pebble:3, umbra:3 }; G.orbTimers = { pebble:0.5, umbra:0.5 };
  G.balls = [{ def:T.findDef('pebble') }, { def:T.findDef('umbra') }];
  const offer = T.fusionOffer('pebble','umbra',null);
  ok(!!offer && !offer.def.authored, 'generic fusion offer made');
  T.applyFusion(offer);
  const ids = Object.keys(G.orbsOwned);
  ok(ids.length===1 && ids[0]===offer.def.id, 'one slot: only fused orb owned', ids.join(','));
  ok(!G.orbsOwned.pebble && !G.orbsOwned.umbra && !G.orbTimers.pebble && !G.orbTimers.umbra,
    'parents + timers gone');
  ok(G.fusedParents.includes('pebble') && G.fusedParents.includes('umbra'), 'consumed set recorded');
  ok(G.balls.every(b=>b.def.id===offer.def.id), 'in-flight parent balls converted');
  const pool = T.offerPool().map(d=>d.id);
  ok(!pool.includes('pebble') && !pool.includes('umbra'), 'parents never re-offered', pool.join(','));
  let reoffered = false;
  for (let i=0;i<200;i++) for (const o of T.offers())
    if (o.def && (o.def.id==='pebble'||o.def.id==='umbra')) reoffered = true;
  ok(!reoffered, '200 offer rolls: no parent cards');
  // shelf: one disc, both glyphs + fusion marker
  G.balls.length = 0; drawn.length = 0; T.render();
  const texts = drawn.filter(d=>d.kind==='fillText').map(d=>d.text);
  ok(texts.includes('⬢'), 'shelf split disc carries fusion marker');
  ok(texts.filter(t=>t==='☾').length>=1, 'shelf shows umbra glyph in split disc');
}
// authored fusion halo+umbra -> twilight
{
  const G = freshRun();
  G.orbsOwned = { halo:4, umbra:3 }; G.orbTimers = {};
  const offer = T.fusionOffer('halo','umbra',null);
  ok(offer.def.authored, 'authored recipe recognized');
  T.applyFusion(offer);
  ok(Object.keys(G.orbsOwned).length===1 && !G.orbsOwned.halo && !G.orbsOwned.umbra,
    'authored: parents consumed, one slot');
  const pool = T.offerPool().map(d=>d.id);
  ok(!pool.includes('halo') && !pool.includes('umbra'), 'authored parents not re-offered');
}
// old save with parents re-picked alongside fusion: resume purges parents
{
  const G = freshRun();
  G.orbsOwned = { pebble:3, umbra:3 };
  const offer = T.fusionOffer('pebble','umbra',null);
  T.applyFusion(offer);
  const save = JSON.parse(JSON.stringify({ orbsOwned:{...G.orbsOwned, pebble:1, umbra:1},
    orbTimers:{}, customOrbs:G.customOrbs, picks:[], traits:{} }));
  T.newRun(save);
  const ids = Object.keys(T.state().orbsOwned);
  ok(ids.length===1 && ids[0]===offer.def.id, 'resume purge: parents gone from old save', ids.join(','));
}
console.log(fail ? `\n${fail} FAIL` : `\nall ${pass} fusion checks pass`);
process.exit(fail?1:0);
