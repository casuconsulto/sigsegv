// pool redesign guard (oz spec 2026-12-22): triangle rack, opponent
// balls, stored value, trigger dispatch, snacks, provoked endgames.
// run: node tools/test-pool.js
'use strict';
const fs=require('fs'), path=require('path'), vm=require('vm');
const root=path.join(__dirname,'..');
let pass=0,fail=0;
function ok(c,n,x){ if(c){pass++;console.log(`ok ${pass+fail} - ${n}`);} else {fail++;console.log(`FAIL ${pass+fail} - ${n}${x!=null?' :: '+x:''}`);} }
const drawn=[];
const ctxTarget={measureText:()=>({width:60})};
const ctx=new Proxy(ctxTarget,{get(t,p){ if(p in t)return t[p];
  return (...a)=>{ if(p==='fillText'||p==='strokeText')drawn.push({kind:p,text:String(a[0])}); };},
  set(t,p,v){t[p]=v;return true;}});
function element(){ const el={style:{setProperty(){}},dataset:{},children:[],
  classList:{toggle(){},add(){},remove(){},contains:()=>false},
  textContent:'',innerHTML:'',value:'',checked:false,disabled:false,
  appendChild(c){el.children.push(c);return c;},querySelectorAll:()=>[],
  addEventListener(){},setAttribute(){},click(){},remove(){},
  getBoundingClientRect:()=>({width:420,height:760,left:0,top:0}),
  getContext:()=>ctx,setPointerCapture(){},
  parentElement:{getBoundingClientRect:()=>({width:420,height:760,left:0,top:0})}};
  return el; }
const elements=new Map(), storage=new Map();
const sandbox={console,performance,setTimeout,clearTimeout,Math,JSON,Date,
  document:{getElementById:id=>{if(!elements.has(id))elements.set(id,element());return elements.get(id);},
    createElement:()=>element(),querySelectorAll:()=>[],addEventListener(){},
    body:element(),documentElement:element()},
  localStorage:{getItem:k=>storage.has(k)?storage.get(k):null,
    setItem:(k,v)=>storage.set(k,String(v)),removeItem:k=>storage.delete(k)},
  matchMedia:()=>({matches:false}),
  location:{hostname:'localhost',search:'',href:'http://localhost/',origin:'http://localhost',pathname:'/'},
  navigator:{},devicePixelRatio:1,addEventListener(){},requestAnimationFrame:()=>0,
  Blob:class{},File:class{},URL,URLSearchParams};
sandbox.window=sandbox; sandbox.globalThis=sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(root,'data.js'),'utf8'),sandbox,{filename:'data.js'});
vm.runInContext(fs.readFileSync(path.join(root,'game.js'),'utf8'),sandbox,{filename:'game.js'});
const T=sandbox.__sigsegv;
ok(!!T?.startPool,'pool hooks present');

function settle(maxSteps=60*90){
  // continuous play: run until table calm (or shop/levelup/end)
  const G=T.state(); let n=0;
  while(n++<maxSteps){
    if(G.pool.phase!=='play' || G.levelup || G.ended) break;
    const calm=[...G.pool.balls,...G.pool.rackBalls].every(o=>o.vx===0&&o.vy===0);
    if(calm && n>5) break;
    T.update(1/60);
  }
  return n;
}

// start: pebble trio in triangle, no barricades, aim line
{
  T.startPool(12345);
  const G=T.state(), P=G.pool;
  ok(G.mode==='pool' && P.rack===1 && P.phase==='play','pool starts rack 1 in play');
  ok(P.lives===3 && P.movesLeft===P.movesMax,'lives + move budget',`${P.movesLeft}/${P.movesMax}`);
  ok(P.slots.length===10 && P.reserve.length===6,'triangle 10 slots + reserve 6');
  ok(P.slots.slice(0,3).every(x=>x&&x.id==='pebble') && P.slots.slice(3).every(x=>!x),'pebble trio start, apex + row 2');
  ok(P.rackBalls.length===3 && G.enemies.length===0,'no barricades, nothing randomly placed');
  ok(P.deck.join(',')==='pebble,pebble,pebble' && P.currency===24,'deck mirrors slots + currency');
  ok(P.scoreTarget===T.poolScoreTarget(1,3),'score target set',`${P.rackScore}/${P.scoreTarget}`);
  const aim=T.poolAimLine();
  ok(!!aim && aim.t>0,'aim line computed');
  drawn.length=0; T.render();
  const texts=drawn.map(d=>d.text);
  ok(texts.includes('×2')&&texts.includes('×3'),'pocket multipliers rendered');
  ok(!texts.some(t=>t.includes('firewall')||t.includes('barricade')),'no firewall/barricade text');
}
// slot geometry + adjacency frozen
{
  ok(T.poolSlotNeighbors(0).sort().join()=='1,2','apex neighbors');
  ok(T.poolSlotNeighbors(4).length===6,'center slot has 6 neighbors');
  ok(T.poolSlotNeighbors(6).sort().join()=='3,7','bottom corner neighbors');
  const p0=T.poolSlotPos(0),p1=T.poolSlotPos(1),p2=T.poolSlotPos(2),p9=T.poolSlotPos(9);
  ok(p0.y<p1.y && p1.y===p2.y && p1.x<p0.x && p0.x<p2.x && p9.y>p1.y,'triangle geometry 1-2-3-4');
  T.startPool(4242); const P=T.state().pool;
  const adj=T.poolAdjacency();
  ok(adj.mul>1 && adj.links.length===3,'slot adjacency from neighbors',adj.mul);
  ok(P.adjacencyFrozen && P.adjacencyFrozen.mul===adj.mul,'adjacency frozen at rack start');
  P.slots[3]=T.poolMakeInst('ember'); T.poolSyncDeck();
  ok(T.poolAdjacency().mul===adj.mul,'frozen adjacency ignores mid-rack slot change');
}
// deterministic rack from seed
{
  T.startPool(777); const a=T.state().pool.rackBalls.map(b=>[b.def.id,Math.round(b.x),Math.round(b.y),b.value].join(':')).join('|');
  T.startPool(777); const b=T.state().pool.rackBalls.map(x=>[x.def.id,Math.round(x.x),Math.round(x.y),x.value].join(':')).join('|');
  ok(a===b,'same seed = same rack');
}
// strike spends shot, scratch respots + shot spent
{
  T.startPool(12345); const G=T.state(), P=G.pool;
  const moves0=P.movesLeft; P.aim=-Math.PI/2; P.power=0.35;
  ok(T.poolStrike()===true && P.movesLeft===moves0-1,'strike spends one shot');
  settle();
  ok(P.phase==='play'||P.phase==='shop','table calms',P.phase);
  T.startPool(555); const P2=T.state().pool;
  const pk=T.poolPocketPos({fx:1,fy:0.5,mult:3,id:'mr'});
  const body={x:pk.x-48,y:pk.y,vx:-60,vy:0,r:10};
  T.poolPocketCheck(body,false);
  ok(body.vx>-60,'pocket magnetism pulls toward jaws',body.vx);
  const cue={def:T.findDef('pebble'),isCue:true,x:pk.x,y:pk.y,vx:0,vy:0,r:9,pocketed:false,dead:false};
  P2.balls.push(cue); const cur=P2.currency, esc=P2.escrow;
  T.poolPocketCheck(cue,true);
  ok(cue.pocketed && P2.cue===null && P2.escrow===esc && P2.currency===cur,'scratch: cue respots, pays nothing');
}
// rack does NOT end on target; ends on exhaustion, target checked then
{
  T.startPool(31337); const G=T.state(), P=G.pool;
  P.rackScore=P.scoreTarget+50;
  for(let i=0;i<180;i++) T.update(1/60);
  ok(P.phase==='play','reaching target does not end rack');
  P.movesLeft=0; P.escrow=10; const cur=P.currency;
  for(let i=0;i<30&&P.phase==='play';i++) T.update(1/60);
  ok(P.phase==='shop'||G.levelup,'shots exhausted ends rack -> shop',P.phase);
  ok(P.currency>cur+10,'clear payout banks escrow + convex surplus + unused shots',`${cur}->${P.currency}`);
  ok(P.lives===3,'clear keeps lives');
}
// convex surplus: bigger overshoot pays disproportionately
{
  const payout=surplus=>{ T.startPool(2024); const P=T.state().pool;
    P.rackScore=P.scoreTarget+surplus; P.movesLeft=0; P.escrow=0; P.phase='play';
    const cur=P.currency; T.poolRackEnd(); return P.currency-cur; };
  const small=payout(50), big=payout(400);
  ok(big>small*3,'surplus conversion convex',`${small} vs ${big}`);
}
// fail: life + rack earnings lost, banked kept, shop before retry
{
  T.startPool(606); const G=T.state(), P=G.pool;
  P.currency=77; P.escrow=25; P.rackScore=0; P.movesLeft=0;
  T.poolRackEnd();
  ok(P.lives===2 && P.currency===77 && P.escrow===0,'fail loses life + rack earnings, banked kept');
  ok(P.phase==='shop' && P.retry===true,'shop before retry');
  T.poolNextRack();
  ok(P.rack===1 && P.phase==='play' && P.movesLeft===P.movesMax,'retry same rack, shots refill');
}
// all rack balls pocketed ends rack early
{
  T.startPool(808); const P=T.state().pool;
  P.rackScore=P.scoreTarget+10;
  for(const b of [...P.rackBalls]){ b.x=0;b.y=0; }
  P.rackBalls=[]; P.movesLeft=5;
  for(let i=0;i<30&&P.phase==='play';i++) T.update(1/60);
  ok(P.phase==='shop'||T.state().levelup,'all pocketed ends rack with shots left',P.phase);
}
// endless scaling: target + shots grow
{
  ok(T.poolScoreTarget(10,6)>T.poolScoreTarget(5,6)&&T.poolScoreTarget(5,6)>T.poolScoreTarget(1,6),'target scales with rack');
  ok(T.poolMovesForRack(11,6)>T.poolMovesForRack(1,6),'shots scale with rack');
  ok(T.poolScoreTarget(5,6)>T.poolScoreTarget(4,6)*1.1,'boss rack target bump');
}
// shop: buy into slot/reserve, swap, sell, merge
{
  T.startPool(111); const P=T.state().pool;
  P.phase='shop'; P.shop=T.state().pool.shop||null; T.poolOpenShop();
  ok(P.shop.some(i=>i.kind==='orb')&&P.shop.some(i=>i.kind==='snack'),'shop rolls balls + snack');
  P.currency=500;
  const item={kind:'orb',id:'opp-armored',price:22,sold:false};
  ok(T.poolBuy(item)===true && P.slots[3]?.id==='opp-armored','buy opponent ball into empty slot');
  ok(T.poolSwapSlots({zone:'slot',i:3},{zone:'reserve',i:0}) && P.reserve[0]?.id==='opp-armored' && !P.slots[3],'swap slot <-> reserve');
  const price=T.poolSellPrice(P.reserve[0]), cur=P.currency;
  ok(T.poolSellInst({zone:'reserve',i:0})===price && P.currency===cur+price && !P.reserve[0],'sell pays from stored value');
  P.slots[3]=T.poolMakeInst('ember'); P.slots[4]=T.poolMakeInst('ember'); T.poolSyncDeck();
  const v0=P.slots[4].value;
  ok(T.poolMergeInsts({zone:'slot',i:3},{zone:'slot',i:4}) && !P.slots[3] && P.slots[4].lvl===2 && P.slots[4].value>v0,'drag-merge same type levels up, value grows');
  ok(T.poolMergeInsts({zone:'slot',i:4},{zone:'slot',i:0})===false,'merge different types refused');
  // full rack+reserve refuses buy
  for(let i=0;i<10;i++) if(!P.slots[i])P.slots[i]=T.poolMakeInst('pebble');
  for(let i=0;i<6;i++) if(!P.reserve[i])P.reserve[i]=T.poolMakeInst('pebble');
  T.poolSyncDeck();
  ok(T.poolBuy({kind:'orb',id:'ember',price:1,sold:false})===false,'buy refused when rack+reserve full');
}
// cocktail stays, instance-based
{
  T.startPool(222); const P=T.state().pool; P.phase='shop'; P.currency=200;
  P.slots[3]=T.poolMakeInst('ember',3); P.slots[4]=T.poolMakeInst('frostbite',3); T.poolSyncDeck();
  const a=P.slots[3].uid,b=P.slots[4].uid;
  ok(T.poolCocktail(a,b,18)===true && P.slots[3] && !P.slots[4],'cocktail fuses two instances into one slot');
  ok(P.slots[3].cocktailLevels && Object.keys(P.slots[3].cocktailLevels).length===2,'cocktail halves recorded');
}
// opponent balls: defs, visuals, effects, no killing
{
  const opps=T.poolBalls.filter(b=>b.opponent&&!b.boss);
  ok(opps.length>=10,'opponent ball defs present',opps.length);
  ok(opps.every(b=>b.glyph&&b.shape&&b.desc&&!b.desc.includes('\n')),'opponent glyph/shape + one-line card');
  for(const id of ['opp-armored','opp-explosive','opp-phased','opp-mirrored','opp-banner','opp-regen','opp-thorned','opp-vampiric','opp-warded','opp-swift'])
    ok(!!T.findDef(id),`opponent def ${id}`);
  T.startPool(333); const P=T.state().pool;
  P.slots[3]=T.poolMakeInst('opp-warded'); P.slots[4]=T.poolMakeInst('opp-thorned');
  P.slots[5]=T.poolMakeInst('opp-regen'); T.poolSyncDeck(); P.rack=0; T.poolNextRack();
  const warded=P.rackBalls.find(b=>b.def.id==='opp-warded');
  const pk=T.poolPocketPos({fx:0,fy:0,mult:2,id:'tl'});
  warded.x=pk.x; warded.y=pk.y; T.poolPocketCheck(warded,true);
  ok(!warded.dead && !warded.pocketed,'warded first pocket attempt fails');
  warded.x=pk.x; warded.y=pk.y; T.poolPocketCheck(warded,true);
  ok(warded.pocketed,'warded second pocket lands');
  const thorned=P.rackBalls.find(b=>b.def.id==='opp-thorned');
  const moves=P.movesLeft; thorned.x=pk.x; thorned.y=pk.y; T.poolPocketCheck(thorned,true);
  ok(P.movesLeft===moves-1,'thorned pocket costs a shot');
  const regen=P.rackBalls.find(b=>b.def.id==='opp-regen');
  const rv=regen.inst.value; T.poolDispatch('shot-start',{});
  // shot-start ball effects run via status tick; call effect directly too
  T.poolBallEffect(regen,'shot-start',{});
  ok(regen.inst.value>rv,'regen value regrows');
}
// boss rack: boss ball occupies empty slot, temp
{
  T.startPool(444); const P=T.state().pool;
  P.rack=4; T.poolNextRack();
  ok(P.rack===5 && P.rackBalls.some(b=>b.def.boss&&b.temp),'boss ball on boss rack');
  ok(P.slots.filter(Boolean).length===3,'boss ball not owned');
}
// stored value + buffs + converters
{
  T.startPool(555); const P=T.state().pool;
  P.slots[3]=T.poolMakeInst('sediment'); P.slots[4]=T.poolMakeInst('gardener');
  P.slots[5]=T.poolMakeInst('lichen'); T.poolSyncDeck(); P.rack=0; T.poolNextRack();
  const sed=P.slots[3], score0=P.rackScore;
  const applied=T.poolBuffInst(sed,3,'test');
  ok(applied===4,'gardener amplifies buffs +1',applied);
  ok(P.rackScore>score0,'sediment converts buff to score');
  ok(sed.value>=12,'stored value persists on instance',sed.value);
  const body=P.rackBalls.find(b=>b.instUid===sed.uid);
  ok(body.value===sed.value,'body value synced with instance');
}
// trigger families: at least one def each, effects fire
{
  const fams={pocket:['ledger','collector','juggler'],copier:['mirror-shard','matryoshka','printer-daemon'],
    buff:['sediment','gardener','lichen'],transform:['blueprint','zombie-process','echo-parrot'],
    physics:['cyclone','egg-packet','plush-process'],economy:['golden-process','piggy-daemon'],
    shots:['smiley','bunny-process']};
  for(const [fam,ids] of Object.entries(fams))
    ok(ids.every(id=>!!T.findDef(id)),`effect family ${fam}`);
  T.startPool(666); const P=T.state().pool;
  P.slots[3]=T.poolMakeInst('ledger'); P.slots[4]=T.poolMakeInst('golden-process');
  P.slots[5]=T.poolMakeInst('smiley'); T.poolSyncDeck(); P.rack=0; T.poolNextRack();
  const pk=T.poolPocketPos({fx:0,fy:0,mult:2,id:'tl'});
  const ledger=P.rackBalls.find(b=>b.def.id==='ledger');
  const bonus0=Object.values(P.pocketBonus).reduce((a,b)=>a+b,0);
  ledger.x=pk.x;ledger.y=pk.y; T.poolPocketCheck(ledger,true);
  ok(Object.values(P.pocketBonus).reduce((a,b)=>a+b,0)>bonus0,'ledger raises pocket mults');
  const golden=P.rackBalls.find(b=>b.def.id==='golden-process');
  const esc=P.escrow; golden.x=pk.x;golden.y=pk.y; T.poolPocketCheck(golden,true);
  ok(P.escrow>esc,'golden process pays on pocket');
  const smiley=P.rackBalls.find(b=>b.def.id==='smiley');
  const moves=P.movesLeft; smiley.x=pk.x;smiley.y=pk.y; T.poolPocketCheck(smiley,true);
  ok(P.movesLeft===moves+1,'smiley +1 shot');
  // blueprint transform on hit
  P.slots[3]=T.poolMakeInst('blueprint'); T.poolSyncDeck(); P.rack=0; T.poolNextRack();
  const bp=P.rackBalls.find(b=>b.def.id==='blueprint');
  const peb=P.rackBalls.find(b=>b.def.id==='pebble');
  T.poolTriggerRackBall(bp,'hit',null,peb);
  ok(bp.def.id==='pebble','blueprint becomes copy on hit');
  // enter-shop growth
  P.slots[3]=T.poolMakeInst('piggy-daemon'); T.poolSyncDeck();
  const pv=P.slots[3].value; P.phase='shop'; P.shop=null; T.poolOpenShop();
  ok(P.slots[3].value>pv,'piggybank grows entering shop');
}
// snacks: cap grows, sell triggers, threshold/round-end shapes
{
  ok(T.poolSnacks.length>=12,'snack defs present',T.poolSnacks.length);
  T.startPool(777); const P=T.state().pool;
  ok(T.poolSnackCap()===2,'snack cap starts 2');
  P.rack=7; ok(T.poolSnackCap()===4,'snack cap grows through run');
  P.rack=1; P.phase='shop'; P.currency=500; P.shop=null; T.poolOpenShop();
  ok(T.poolBuy({kind:'snack',id:'love-cake',price:20,sold:false})===true && T.poolHasSnack('love-cake'),'buy snack');
  const lives=P.lives, cur=P.currency;
  ok(T.poolSellSnack('love-cake')>0 && P.lives===lives+1 && P.currency>cur,'sell-trigger snack heals + pays');
  P.snacks.push({id:'croissant'}); P.rack=0; T.poolNextRack();
  ok(P.slots.filter(Boolean).every(x=>x.value>=11),'croissant buffs rack at round start');
  P.snacks.push({id:'muffin'});
  P.rackScore=P.scoreTarget+5; P.movesLeft=0;
  const pocketed0=P.pocketed; T.poolRackEnd();
  ok(P.pocketed>pocketed0,'muffin pockets highest at round end');
}
// ultimates: mechanism + conditions, fire ends run named
{
  ok(T.poolUltimates.length>=3,'at least 3 pool ultimates');
  T.startPool(888); const G=T.state(), P=G.pool;
  for(const pk of ['tl','tr','ml','mr','bl','br']) P.pocketBonus[pk]=2;
  ok(T.poolCheckUltimates().includes('pool-ledger-closed'),'ledger closed arms at all pockets +3');
  ok(T.poolFireUltimate('pool-ledger-closed')===true && G.ended,'firing ultimate ends run');
  T.startPool(889); const P2=T.state().pool;
  for(let i=0;i<7;i++) P2.slots[i]=T.poolMakeInst('ember');
  T.poolSyncDeck();
  ok(T.poolCheckUltimates().includes('pool-monochrome'),'monochrome arms at 7 of one element');
  for(const pk of ['tl','tr','ml','mr','bl','br']) P2.oppPockets[pk]=true;
  ok(T.poolCheckUltimates().includes('pool-hostile-takeover'),'hostile takeover arms');
  ok(T.poolFireUltimate('pool-full-rack')===false,'unarmed ultimate cannot fire');
}
// save/resume mid-shop
{
  T.startPool(999); const P=T.state().pool;
  P.phase='shop'; P.currency=123; P.slots[3]=T.poolMakeInst('opp-swift');
  P.snacks.push({id:'cereal'}); T.poolSyncDeck(); P.shop=null; T.poolOpenShop();
  const saved=T.poolLoadSave();
  ok(!!saved && saved.pool.phase==='shop' && saved.pool.currency===123,'mid-shop save written');
  ok(T.poolResume()===true,'resume works');
  const P2=T.state().pool;
  ok(P2.phase==='shop' && P2.currency===123 && P2.slots[3]?.id==='opp-swift' && T.poolHasSnack('cereal'),'resume restores shop state');
}
// replay inputs recorded for shop actions
{
  T.startPool(1010); const P=T.state().pool;
  P.phase='shop'; P.currency=500; P.shop=null; T.poolOpenShop();
  T.poolBuy({kind:'orb',id:'ember',price:10,sold:false});
  T.poolSwapSlots({zone:'slot',i:3},{zone:'reserve',i:0});
  T.poolSellInst({zone:'reserve',i:0});
  const types=(T.replay().inputs||[]).map(i=>i.type);
  ok(types.includes('pool-buy')&&types.includes('pool-swap')&&types.includes('pool-sell'),'shop actions recorded as replay inputs',types.join(','));
}
// copy rules: one trigger line, no audit notes, lowercase banners data
{
  ok(T.poolBalls.every(b=>b.desc.length<=72 && !/pool partial|audit|translation/.test(b.desc)),'pool cards one line, no audit notes');
  ok(T.poolSnacks.every(b=>b.desc.length<=72),'snack cards one line');
  ok(T.poolBalls.every(b=>b.desc===b.desc.toLowerCase()),'pool card copy lowercase');
}
// pachinko untouched smoke
{
  T.start(); const G=T.state();
  ok(G.mode!=='pool' && G.enemies!==undefined,'pachinko still starts');
}

// opponent effects: explosive/phased/mirrored/banner/vampiric/swift/armored
{
  T.startPool(1212); const P=T.state().pool;
  P.slots[3]=T.poolMakeInst('opp-banner'); P.slots[4]=T.poolMakeInst('opp-vampiric');
  P.slots[5]=T.poolMakeInst('opp-explosive'); P.slots[6]=T.poolMakeInst('opp-armored');
  T.poolSyncDeck(); P.rack=0; T.poolNextRack();
  ok(P.slots[4].value>18||P.slots[0].value>11,'banner buffs adjacent slots at round start');
  const arm=P.rackBalls.find(b=>b.def.id==='opp-armored');
  ok(arm.mass>2 && arm.value>=26,'armored heavy + high value');
  const vamp=P.rackBalls.find(b=>b.def.id==='opp-vampiric');
  const adjBefore=T.poolSlotNeighbors(4).map(j=>P.slots[j]?.value||0);
  T.poolBallEffect(vamp,'shot-start',{});
  ok(T.poolSlotNeighbors(4).some((j,k)=>P.slots[j]&&P.slots[j].value<adjBefore[k]),'vampiric drains adjacent value');
  const exp=P.rackBalls.find(b=>b.def.id==='opp-explosive');
  const near=P.rackBalls.find(b=>b!==exp&&!b.dead);
  near.x=exp.x+40; near.y=exp.y; near.vx=0; near.vy=0;
  const pk=T.poolPocketPos({fx:0,fy:0,mult:2,id:'tl'});
  exp.x=pk.x; exp.y=pk.y; near.x=pk.x+40; near.y=pk.y;
  T.poolPocketCheck(exp,true);
  ok(Math.hypot(near.vx,near.vy)>0,'explosive scatters nearby balls on pocket');
  P.slots[3]=T.poolMakeInst('opp-phased'); P.slots[4]=T.poolMakeInst('opp-mirrored');
  P.slots[5]=T.poolMakeInst('opp-swift'); T.poolSyncDeck(); P.rack=0; T.poolNextRack();
  const phased=P.rackBalls.find(b=>b.def.id==='opp-phased');
  ok(phased.phased===true,'phased starts pass-through');
  T.poolTriggerRackBall(phased,'hit',null,P.rackBalls[0]);
  ok(phased.phased===false,'phased solidifies on first hit');
  const mirrored=P.rackBalls.find(b=>b.slot===4);
  ok(mirrored.def.id==='pebble','mirrored copies hitter effect via dispatch');
  const swift=P.rackBalls.find(b=>b.def.id==='opp-swift');
  ok(swift.mass<1,'swift light');
}
// families: spawners/physics/shot-economy round-end
{
  T.startPool(1313); const P=T.state().pool;
  P.slots[3]=T.poolMakeInst('matryoshka',3); P.slots[4]=T.poolMakeInst('printer-daemon');
  P.slots[5]=T.poolMakeInst('cyclone'); P.slots[6]=T.poolMakeInst('bunny-process');
  T.poolSyncDeck(); P.rack=0; T.poolNextRack();
  const pk=T.poolPocketPos({fx:0,fy:0,mult:2,id:'tl'});
  const mat=P.rackBalls.find(b=>b.def.id==='matryoshka');
  mat.x=pk.x;mat.y=pk.y; T.poolPocketCheck(mat,true);
  ok(P.rackBalls.some(b=>b.def.id==='matryoshka'&&b.lvl===2&&!b.dead),'matryoshka spawns itself lower');
  const printer=P.rackBalls.find(b=>b.def.id==='printer-daemon');
  printer.x=pk.x;printer.y=pk.y; T.poolPocketCheck(printer,true);
  ok(P.rackBalls.filter(b=>b.def.id==='blueprint'&&!b.dead).length>=2,'printer spawns blueprints');
  const cyc=P.rackBalls.find(b=>b.def.id==='cyclone');
  const other=P.rackBalls.find(b=>b!==cyc&&!b.dead); other.vx=0;other.vy=0;
  cyc.x=pk.x;cyc.y=pk.y; T.poolPocketCheck(cyc,true);
  ok(Math.hypot(other.vx,other.vy)>0,'cyclone launches balls');
  P.rackScore=P.scoreTarget+5; P.movesLeft=0;
  T.poolRackEnd();
  ok(P.bonusMovesNext>=1,'bunny round-end grants next-rack shot');
}
// snack threshold + rack-shape
{
  T.startPool(1414); const P=T.state().pool;
  P.snacks.push({id:'classic-taco'},{id:'big-nacho'});
  P.reserve[0]=T.poolMakeInst('ember'); T.poolSyncDeck(); P.rack=0; T.poolNextRack();
  ok(P.rackBalls.some(b=>b.def.id==='ember'&&b.slot===-2),'big nacho spawns reserve row');
  P.shotPocketed=3; const score0=P.rackScore;
  T.poolDispatch('threshold',{});
  ok(P.rackScore>score0,'classic taco threshold fires');
  P.snacks=[{id:'small-nacho'}]; P.rack=0; T.poolNextRack();
  ok(!P.rackBalls.some(b=>b.slot>=6),'small nacho holds bottom row home');
}
// full-rack ultimate condition
{
  T.startPool(1515); const P=T.state().pool;
  for(let i=0;i<10;i++) P.slots[i]=T.poolMakeInst('pebble');
  T.poolSyncDeck(); P.rackScore=P.scoreTarget+1; P.movesLeft=0;
  T.poolRackEnd();
  ok(P.ultArmed.includes('pool-full-rack'),'full rack arms on clear, empty reserve');
}
// mid-rack save resumes at rack start (explicit)
{
  T.startPool(1616); const P=T.state().pool;
  P.slots[3]=T.poolMakeInst('ember'); T.poolSyncDeck(); P.rack=2; T.poolNextRack();
  ok(T.poolResume()===true,'mid-rack resume works');
  const P2=T.state().pool;
  ok(P2.rack===3 && P2.phase==='play' && P2.slots[3]?.id==='ember','resume restarts current rack with owned balls');
}

console.log(`\n${pass} pass, ${fail} fail`);
process.exit(fail?1:0);
