// headless audit harness (round 28): loads data.js + game.js in a vm
// with DOM/canvas stubs and asserts the round-27 audit-gap fixes plus
// determinism (same snapshot stepped twice -> identical stateHash).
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

// ---- 1. attractor pull-speed stat ----
{
  const G = freshRun();
  const pulls = [];
  for (let lvl=1; lvl<=5; lvl++){
    G.picks = [{ id:'attractor', lvl, curses:[] }];
    T.rebuildStats();
    pulls.push(T.statsRaw().magnetPull);
  }
  ok(pulls.every((p,i)=>i===0 || p>pulls[i-1]), 'attractor pull rises every level', pulls.join(','));
  ok(approx(pulls[2],1.45) && approx(pulls[4],2), 'pull lv3 ×1.45, lv5 ×2 (card text)', pulls.join(','));
  // behavioral: same orb, same distance, lv5 streams farther than lv1
  const dist = lvl => {
    G.picks = [{ id:'attractor', lvl, curses:[] }]; T.rebuildStats();
    G.pointer = { x:0.5, y:0.5, active:true }; // 210,380
    G.xpOrbs = [{ x:210, y:300, vx:0, vy:0, value:1, tier:0, big:false, r:8, age:0, life:12, seed:0 }];
    G.xpFlyers = [];
    const y0 = G.xpOrbs[0].y;
    T.xpOrbTick(1/60);
    return G.xpOrbs.length ? Math.abs(G.xpOrbs[0].y-y0) : 999; // collected = fastest
  };
  ok(dist(5) > dist(1), 'lv5 orb streams faster than lv1 in xpOrbTick');
  G.pointer.active = false;
}

// ---- 2. render order: xp above enemies/balls, below attribution text ----
{
  const src = fs.readFileSync(path.join(root,'game.js'),'utf8');
  const renderBody = src.slice(src.indexOf('function render(){'));
  const iEnemy = renderBody.indexOf('for (const en of G.enemies)');
  const iBall = renderBody.indexOf('for (const b of G.balls)');
  const iXp = renderBody.indexOf('renderXpOrbs();');
  const iText = renderBody.indexOf('for (const t of G.texts)');
  ok(iEnemy>=0 && iBall>iEnemy && iXp>iBall && iText>iXp,
    'render order enemies < balls < xp orbs < attribution texts',
    [iEnemy,iBall,iXp,iText].join(','));
}

// ---- 3. reduced-motion expiry: no blink, steady pips ----
{
  const G = freshRun();
  G.t = 10.0; // floor(10*6)%2===0 -> blink phase for non-reduced
  G.xpOrbs = [{ x:100, y:300, vx:0, vy:0, value:5, tier:2, big:true, r:13, age:10.5, life:12, seed:0 }];
  const alphas = () => drawn.filter(d=>d.kind==='alpha').map(d=>d.value);
  T.settings().reduced = false; drawn.length = 0; T.renderXpOrbs();
  ok(alphas().includes(0.3), 'non-reduced expiry blinks (alpha 0.3 phase)');
  T.settings().reduced = true; drawn.length = 0; T.renderXpOrbs();
  ok(!alphas().includes(0.3), 'reduced motion: no expiry blink');
  ok(drawn.some(d=>d.kind==='fillText' && /^[▮▯]{3}$/.test(d.text)),
    'reduced motion: steady countdown pips drawn',
    drawn.filter(d=>d.kind==='fillText').map(d=>d.text).join('|'));
  ok(drawn.some(d=>d.kind==='fillText' && d.text==='▮▮'),
    'tier pips preserved above horde');
  T.settings().reduced = false;
}

// ---- 4. multipliers locked at collect, not arrival ----
{
  const G = freshRun();
  G.xp = 0; G.xpNext = 1e9; G.combo = 12; // combo ×1.25
  G.activePower = { xp: G.t+10 };          // xp power ×1.5
  const orb = { x:100, y:300, value:10, tier:3, big:false, r:10, age:0, life:12 };
  G.xpOrbs = [orb];
  T.collectXpOrb(orb, 'finger');
  const flyer = G.xpFlyers[0];
  ok(flyer.locked && approx(flyer.value, 10*1.25*1.5), 'collect locks combo+power multipliers', flyer.value);
  G.combo = 0; G.activePower = {}; // both lapse mid-flight
  T.xpOrbTick(0.5); // flyer arrives
  ok(approx(G.xp, 18.75), 'arrival lands locked value despite lapse', G.xp);
  // gc swept multiplier locked too
  G.xp = 0; G.picks = [{ id:'gc', lvl:5, curses:[] }]; T.rebuildStats();
  const orb2 = { x:100, y:300, value:10, tier:3, big:false, r:10, age:0, life:12 };
  G.xpOrbs = [orb2]; T.collectXpOrb(orb2, 'gc');
  const lockedGc = G.xpFlyers[G.xpFlyers.length-1].value; // gcValueMul + xpMul, locked
  G.picks = []; T.rebuildStats(); // gc gone before arrival
  T.xpOrbTick(0.5);
  ok(lockedGc > 10 && approx(G.xp, lockedGc), 'gc swept value locked at collect', G.xp);
}

// ---- 5. resumed elite keeps ×6 xp (new save + old save) ----
{
  const G = freshRun();
  const def = T.data.ENEMIES[0];
  G.enemies = [{ def, affinity:'neutral', x:100, y:400, hp:50, maxHp:96, r:def.radius*1.5,
    elite:true, name:'test-elite', xp:def.xp*6, dmg:def.dmg*1.6, affixes:[] }];
  T.saveRun();
  const loaded = T.loadSave();
  ok(loaded.enemies[0].xp === def.xp*6, 'resumed elite drops full ×6 xp', loaded.enemies[0].xp);
  // old save shape: no xp/dmg fields at all
  const raw = JSON.parse(storage.get('sigsegv.save'));
  delete raw.enemies[0].xp; delete raw.enemies[0].dmg;
  storage.set('sigsegv.save', JSON.stringify(raw));
  const loadedOld = T.loadSave();
  ok(loadedOld.enemies[0].xp === def.xp*6, 'pre-fix save elite re-derives ×6 xp', loadedOld.enemies[0].xp);
}

// ---- 6. stateHash + ghost frames cover xp economy; old ghost imports ----
{
  const G = freshRun();
  const h0 = T.stateHash(G);
  G.xpOrbs = [{ x:100, y:300, value:7, tier:2, big:false, r:10, age:1, life:12 }];
  const h1 = T.stateHash(G);
  G.xpFlyers = [{ x:100, y:300, value:7, t:0.1, dur:0.38, locked:true }];
  const h2 = T.stateHash(G);
  G.xp += 5;
  const h3 = T.stateHash(G);
  ok(h0!==h1 && h1!==h2 && h2!==h3, 'stateHash moves with xp orbs, flyers, totals',
    [h0,h1,h2,h3].join(','));
  T.replaySnapshot();
  const frame = T.replay().frames[T.replay().frames.length-1];
  ok(frame.xpOrbs.length===1 && frame.xpOrbs[0][3]===7 && frame.xpFlyers.length===1
     && frame.xp===G.xp && frame.xpNext===G.xpNext,
    'ghost frame carries xp orbs, flyers, totals');
  // old export: frames without any xp keys must import + draw, labeled
  const oldFrame = { t:5, lx:0.5, fw:80, fwMax:100, armor:0, level:3, kills:9,
    fy:0.12, ly:0.9, enemies:[], balls:[], zones:[], combo:0 };
  const oldExport = { game:'sigsegv', seed:12345, resumed:true, replayVersion:1,
    frames:[oldFrame, { ...oldFrame, t:6 }], events:[], inputs:[] };
  let imported = false, drew = false;
  try {
    imported = T.importReplayData(oldExport, 'screen-start');
    drawn.length = 0; T.drawReplay(); drew = true;
  } catch(e){ ok(false, 'old ghost export imports without crash', e.message); }
  ok(imported && drew, 'old ghost export imports and draws');
  ok(drawn.some(d=>d.kind==='fillText' && d.text.includes('xp unrecorded (old export)')),
    'old ghost honestly labels unrecorded xp');
  T.closeReplay();
}

// ---- 7. duplicate anomalous card shows borne curses, applies none ----
{
  const G = freshRun();
  const rmrf = T.data.ANOMALOUS[0];
  const borne = rmrf.cursePool.slice(0,2);
  G.picks = [{ id:'rmrf', lvl:1, curses:borne.map(c=>c.id) }];
  T.rebuildStats();
  // roll until rmrf duplicate is offered (bounded; pool may offer others)
  let offer = null;
  for (let i=0;i<400 && !offer;i++)
    offer = T.rollOffers(3).find(o=>o.def && o.def.id==='rmrf') || null;
  ok(!!offer, 'duplicate anomalous eventually offered');
  if (offer){
    ok(offer.cursesBorne === true
       && offer.curses.map(c=>c.id).join() === borne.map(c=>c.id).join(),
      'duplicate offer carries borne curses, not a re-roll',
      (offer.curses||[]).map(c=>c.id).join());
    const html = T.cardHtml(offer);
    ok(html.includes('no new curse') && html.includes('already borne'),
      'card text says no new curse / already borne');
    const xpMulBefore = T.statsRaw().xpMul;
    T.apply(offer);
    const pick = G.picks.find(p=>p.id==='rmrf');
    ok(pick.lvl===2 && pick.curses.join()===borne.map(c=>c.id).join(),
      'applying duplicate adds level, no new curses', pick.curses.join());
    ok(approx(T.statsRaw().xpMul, xpMulBefore), 'curse stats unchanged by duplicate');
  }
}

// ---- determinism: same snapshot, stepped twice, identical hash ----
{
  const G = freshRun();
  G.pointer = { x:0.5, y:0.6, active:true };
  // seed some field state so xp economy participates
  for (let i=0;i<8;i++)
    G.xpOrbs.push({ x:60+i*40, y:320+i*18, vx:0, vy:0, value:2+i, tier:1,
      big:i===0, r:9, age:i*0.4, life:12, seed:i });
  const snap = T.snapshotState();
  const run = () => {
    T.restoreSnapshot(JSON.parse(JSON.stringify(snap)));
    const g = T.state();
    for (let i=0;i<900;i++){ g.step=(g.step||0)+1; T.update(1/60); }
    return { hash:T.stateHash(g), kills:g.kills, xp:g.xp, level:g.level };
  };
  const a = run(), b = run();
  ok(a.hash===b.hash && a.kills===b.kills && approx(a.xp,b.xp),
    'scripted seeded resim: hash equality across repeat runs (xp in hash)',
    JSON.stringify({a,b}));
}

// ---- full resim: export, re-simulate to final step, hash must match ----
{
  const G = freshRun();
  G.pointer = { x:0.5, y:0.6, active:true };
  for (let i=0;i<1200;i++){
    G.step = (G.step||0)+1;
    T.recordLauncherSample();
    T.update(1/60);
    if (G.levelup){ // take first offer like a player would
      const offer = (G.currentOffers||[])[0];
      if (offer){ T.replayInput('pick', offer.ultimate ? { ultimate:offer.ultimate.id }
        : offer.fusion ? { fusion:offer.fusion.parents, recipe:offer.fusion.recipeId }
        : { id:offer.def.id, curses:(offer.curses||[]).map(c=>c.id) });
        const evolved = T.apply(offer);
        if (evolved){ const t0 = T.state().evoPending?.options?.[0];
          if (t0){ T.replayInput('evo', { trait:t0.id }); T.applyEvolution(t0.id); } }
      }
      G.levelup = false;
      if (G.pendingLevelups>0){ G.pendingLevelups--; T.openLevelup(); }
    }
    T.replayCapture();
    if (G.ended) break;
  }
  const data = T.replayExportData();
  ok(data.finalHash === T.stateHash(G), 'export finalHash matches live state');
  T.openResim(JSON.parse(JSON.stringify(data)), 'screen-start');
  T.resimSeekStep(data.finalStep);
  const rg = T.state();
  ok(T.stateHash(rg) === data.finalHash,
    'resim to final step reproduces finalHash (xp economy in hash)',
    `${T.stateHash(rg)} vs ${data.finalHash} step ${rg.step}/${data.finalStep}`);
  T.closeReplay();
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
