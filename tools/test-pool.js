// round 33 guard: pool mode prototype.
// structure is sigsegv's (clear rack -> shop, horde advances per shot,
// pockets + damage-kills pay currency); Ultrapool is feel reference
// only (aim lines, pocket magnetism, rack placement, cocktail halves).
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

function settle(maxSteps=60*20){
  const G=T.state(); let n=0;
  while(G.pool.phase==='rolling' && n++<maxSteps) T.update(1/60);
  return n;
}

// start: rack 1 triangular, deck, currency, aim line
{
  T.startPool(12345);
  const G=T.state(), P=G.pool;
  ok(G.mode==='pool' && P.rack===1 && P.phase==='aim','pool starts rack 1 aiming');
  ok(G.enemies.length===10,'rack 1 triangular rack = 10 horde balls',G.enemies.length);
  ok(P.deck.join(',')==='pebble,ember' && P.currency===24,'starting deck + currency');
  const aim=T.poolAimLine();
  ok(!!aim && aim.t>0,'generous aim line computed');
  drawn.length=0; T.render();
  const texts=drawn.map(d=>d.text);
  ok(texts.includes('×2')&&texts.includes('×3'),'pocket multipliers rendered ×2/×3');
  ok(texts.some(t=>t.includes('firewall rail')),'firewall rail labeled');
}

// deterministic rack from seed
{
  T.startPool(777); const a=T.state().enemies.map(e=>[e.def.id,e.affinity,Math.round(e.x),Math.round(e.y),e.value].join(':')).join('|');
  T.startPool(777); const b=T.state().enemies.map(e=>[e.def.id,e.affinity,Math.round(e.x),Math.round(e.y),e.value].join(':')).join('|');
  ok(a===b,'same seed = same rack layout/values');
}

// strike: volley rolls, settles, horde advances one step
{
  T.startPool(12345);
  const G=T.state(), P=G.pool;
  const before=G.enemies.map(e=>e.y);
  P.aim=-Math.PI/2; P.power=0.35; P.spin=0.4;
  ok(T.poolStrike()===true && P.phase==='rolling' && P.balls.length>=1,'strike launches volley');
  settle();
  ok(P.phase==='aim'||P.phase==='shop','shot settles to next move/shop',P.phase);
  if(P.phase==='aim'){
    const moved=G.enemies.some((e,i)=>before[i]!=null && e.y<before[i]-2);
    ok(moved,'horde advanced toward firewall after the move');
  } else ok(true,'rack cleared in one shot (advance moot)');
  ok(P.shots===1,'move economy: one shot spent');
}

// pocketing enemy kills + pays pocket-multiplied; damage kill pays flat
{
  T.startPool(999);
  const G=T.state(), P=G.pool;
  const en=G.enemies[0], pk=T.poolPocketPos({fx:0,fy:0.5,mult:3,id:'ml',label:'×3'});
  en.x=pk.x; en.y=pk.y; en.vx=0; en.vy=0;
  const cur0=P.currency, val=en.value;
  T.poolPocketCheck(en,false);
  ok(en.dead && P.pocketed===1,'pocketing horde ball kills it');
  ok(P.currency>cur0+val,'pocket pays currency × pocket multiplier',`${cur0}->${P.currency} val=${val}`);
  const en2=G.enemies.find(e=>!e.dead); const cur1=P.currency;
  T.poolDamageEnemy(en2,99999,'neutral',null);
  ok(en2.dead && P.killed===1 && P.currency>cur1,'damage defeat also pays currency',`${cur1}->${P.currency}`);
  const types=T.sessionLog().entries.map(e=>e.type);
  ok(types.includes('pool-defeat')&&types.includes('pool-pay'),'session log records defeats + payments');
}

// cue pocket pays too; pocket magnetism pulls
{
  T.startPool(555);
  const G=T.state(), P=G.pool;
  const pk=T.poolPocketPos({fx:1,fy:0.5,mult:3,id:'mr',label:'×3'});
  const body={x:pk.x-48,y:pk.y,vx:0,vy:0,r:10};
  T.poolPocketCheck(body,false);
  ok(body.vx>0,'pocket magnetism pulls nearby body toward jaws',body.vx);
  P.phase='aim'; P.aim=Math.atan2(pk.y-(760-178-54),pk.x-210); // rough, direct check below instead
  const ball={def:T.findDef('pebble'),x:pk.x,y:pk.y,vx:0,vy:0,r:9,pocketed:false,dead:false};
  const cur=P.currency;
  T.poolPocketCheck(ball,true);
  ok(ball.pocketed && P.currency>cur,'cue ball pocket pays currency');
}

// rack clear -> shop -> buy ball -> next rack escalates; boss rack 5
{
  T.startPool(4242);
  const G=T.state(), P=G.pool;
  for(const en of [...G.enemies]) T.poolDefeatEnemy(en,'damage',null);
  G.enemies=[];
  T.poolSettleShot();
  // levelup snack may interpose; resolve it via skip path state
  if(G.levelup){ G.pendingLevelups=0; G.levelup=false; T.poolOpenShop(); }
  ok(P.phase==='shop' && Array.isArray(P.shop)&&P.shop.length>=6,'rack clear opens shop with items');
  const orbItem=P.shop.find(i=>i.kind==='orb');
  P.currency=999;
  const deckBefore=P.deck.length, ownedBefore=G.orbsOwned[orbItem.id]||0;
  ok(T.poolBuy(orbItem)===true,'buy ball from shop');
  ok((G.orbsOwned[orbItem.id]||0)===ownedBefore+1,'bought ball levels/adds to deck');
  ok(ownedBefore>0 || P.deck.length===deckBefore+1,'new ball joins rack/deck order');
  const buff=P.shop.find(i=>i.kind==='buff');
  ok(T.poolBuy(buff)===true && P.buffs[buff.id],'buy next-rack power-up');
  P.shop=null; T.poolNextRack();
  ok(P.rack===2 && G.enemies.length>10,'next rack escalates (more horde)',G.enemies.length);
  P.rack=4; T.poolNextRack();
  ok(P.rack===5 && G.enemies.some(e=>e.boss),'rack 5 is a boss rack');
}

// cocktail fusion halves each level separately, both effects kept
{
  T.startPool(31337);
  const G=T.state(), P=G.pool;
  G.orbsOwned={ember:5,glacier:3}; P.deck=['ember','glacier']; P.currency=100;
  T.poolOpenShop();
  ok(T.poolCocktail('ember','glacier',18)===true,'cocktail fusion applies in shop');
  ok(P.deck.length===1,'cocktail frees a deck slot',P.deck.join(','));
  const def=T.findDef(P.deck[0]);
  ok(def.cocktailLevels.ember===3 && def.cocktailLevels.glacier===2,
    'component levels halved separately lv5+lv3 -> lv3+lv2',JSON.stringify(def.cocktailLevels));
  ok(def.effects.includes('burn')&&def.effects.includes('chill'),'both effects kept');
  ok(P.currency===82,'cocktail cost paid');
}

// adjacency placement synergy
{
  T.startPool(222);
  const G=T.state(), P=G.pool;
  G.orbsOwned={ember:1,fireburst:1,pebble:1};
  P.deck=['ember','fireburst','pebble'];
  const adj=T.poolAdjacency();
  ok(adj.mul>1.1,'same-family adjacent deck placement synergizes',adj.mul);
  P.deck=['ember','pebble','fireburst'];
  ok(T.poolAdjacency().mul<adj.mul,'reordering deck changes adjacency bonus');
}

// in-round xp levelup offers passives (snacks) only
{
  T.startPool(8080);
  const G=T.state();
  G.xp=999; // force via gain path
  // poolGainXp is internal; defeat enemies to gain xp instead
  T.startPool(8080);
  const G2=T.state();
  for(const en of [...G2.enemies].slice(0,8)) T.poolDefeatEnemy(en,'damage',null);
  ok(G2.level>1||G2.pendingLevelups>0,'kills/pockets grant xp toward snack level-ups',
    `lv${G2.level} pending${G2.pendingLevelups}`);
}


// round 34: ultrapool cue drag + persistent cue ball + percentages + home
{
  T.startPool(20261221);
  const G=T.state(), P=G.pool, cue0={...T.poolCuePos()};
  // press superimposes cue; small drag back cancels on release
  ok(T.poolCueDragStart(210,600)===true && !!P.cueDrag,'press down starts cue drag');
  T.poolCueDragMove(214,612);
  ok(P.cueDrag.cancel===true,'drag close to press point = cancel zone');
  ok(T.poolCueDragEnd()==='cancel' && P.phase==='aim' && P.shots===0,
    'release in cancel zone cancels shot, no move spent');
  // drag back (down) fires up; power scales with pull
  T.poolCueDragStart(210,520); T.poolCueDragMove(210,720);
  ok(Math.abs(P.aim+Math.PI/2)<0.01,'pull back down aims up',P.aim);
  ok(P.power>0.8,'long pull = high power %',P.power);
  drawn.length=0; T.render();
  ok(drawn.some(d=>/power \d+%/.test(d.text)),'power shown as percentage while aiming');
  ok(T.poolCueDragEnd()==='fire' && P.phase==='rolling','release past cancel zone strikes');
  ok(P.balls[0].isCue===true,'first volley ball is the cue ball');
  settle();
  if(P.phase==='aim'){
    const cue1=T.poolCuePos();
    ok(Math.hypot(cue1.x-cue0.x,cue1.y-cue0.y)>20,
      'cue ball remains where it lands, no reset to center',JSON.stringify(cue1));
    // next shot starts from landed position
    const before={...cue1}; P.aim=-Math.PI/2; P.power=0.2; P.spin=0;
    T.poolStrike();
    ok(Math.abs(P.balls[0].x-before.x)<19 && Math.abs(P.balls[0].y-before.y)<1,
      'next shot struck from landed cue position');
    settle();
  } else ok(true,'rack cleared (cue persistence moot)');
  // scratch: pocketed cue re-spots at head spot
  T.startPool(777); const G2=T.state(), P2=G2.pool;
  P2.cue={x:80,y:200};
  const pk=T.poolPocketPos({fx:0,fy:0.5,mult:3,id:'ml',label:'×3'});
  const ball={def:T.findDef('pebble'),isCue:true,x:pk.x,y:pk.y,vx:0,vy:0,r:9,pocketed:false,dead:false};
  T.poolPocketCheck(ball,true);
  const home=T.poolCuePos();
  ok(ball.pocketed && home.y>400,'pocketed cue (scratch) re-spots at head spot',JSON.stringify(home));
  ok(T.pct(1.23)==='123%' && T.pct(0.87)==='87%','multipliers format as percentages');
  const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
  const css=fs.readFileSync(path.join(root,'style.css'),'utf8');
  ok((html.match(/<details class="home-fold">/g)||[]).length===3,
    'home plumbing behind 3 expandables');
  ok(html.indexOf('btn-start')<html.indexOf('home-fold') &&
     html.indexOf('seed-input')>html.indexOf('home-fold'),
    'home core first, seed plumbing folded');
  ok(css.includes('#screen-start') && css.includes('overflow-y:auto') &&
     css.includes('max-width:420px'),'home mobile-first scroll, capped width (390px safe)');
  ok(!html.includes('pool-power'),'pool power slider gone (drag sets power)');
}

console.log(`\n${pass} pass, ${fail} fail`);
process.exit(fail?1:0);
