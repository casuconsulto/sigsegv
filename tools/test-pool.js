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

function settle(maxSteps=60*90){
  // continuous play: run until table calm (or shop/levelup/end)
  const G=T.state(); let n=0;
  while(n++<maxSteps){
    if(G.pool.phase!=='play' || G.levelup || G.ended) break;
    const calm=[...G.pool.balls,...G.pool.rackBalls,...G.enemies].every(o=>o.vx===0&&o.vy===0);
    if(calm && n>5) break;
    T.update(1/60);
  }
  return n;
}

// start: rack 1 triangular, deck, currency, aim line
{
  T.startPool(12345);
  const G=T.state(), P=G.pool;
  ok(G.mode==='pool' && P.rack===1 && P.phase==='play','pool starts rack 1 in continuous play');
  ok(P.lives===3 && P.movesLeft===P.movesMax && P.movesMax===7,'move budget + lives, no firewall',`${P.movesLeft}/${P.movesMax}`);
  ok(P.rackBalls.length===3 && G.enemies.length===2 && G.enemies.every(e=>e.barricade),'rack 1: 3 effect balls + 2 horde barricades',`${P.rackBalls.length}/${G.enemies.length}`);
  ok(P.scoreTarget===T.poolScoreTarget(1,3) && P.rackScore<P.scoreTarget,'score target is the objective',`${P.rackScore}/${P.scoreTarget}`);
  ok(P.deck.join(',')==='pebble,ember,seed' && P.currency===24,'starting rack balls + currency');
  const aim=T.poolAimLine();
  ok(!!aim && aim.t>0,'generous aim line computed');
  drawn.length=0; T.render();
  const texts=drawn.map(d=>d.text);
  ok(texts.includes('×2')&&texts.includes('×3'),'pocket multipliers rendered ×2/×3');
  ok(texts.some(t=>t.includes('score')&&t.includes('moves')&&t.includes('lives')),'score/moves/lives rail labeled, no firewall');
  ok(!texts.some(t=>t.includes('firewall')),'no firewall text in pool render');
}

// deterministic rack from seed
{
  T.startPool(777); const a=T.state().enemies.map(e=>[e.def.id,e.affinity,Math.round(e.x),Math.round(e.y),e.value].join(':')).join('|');
  T.startPool(777); const b=T.state().enemies.map(e=>[e.def.id,e.affinity,Math.round(e.x),Math.round(e.y),e.value].join(':')).join('|');
  ok(a===b,'same seed = same rack layout/values');
}

// strike: spends a move, balls persist where they stop (no snap)
{
  T.startPool(12345);
  const G=T.state(), P=G.pool;
  const moves0=P.movesLeft;
  P.aim=-Math.PI/2; P.power=0.35;
  ok(T.poolStrike()===true && P.phase==='play' && P.balls.length>=1,'strike launches volley, play continues');
  ok(P.movesLeft===moves0-1,'strike spends one move');
  settle();
  ok(P.phase==='play'||P.phase==='shop','table calms in play/shop',P.phase);
  ok(P.shots===1,'move economy: one shot spent');
  if(P.phase==='play' && P.balls.length){
    const pos=P.balls.map(b=>[b.x,b.y]);
    for(let i=0;i<120;i++) T.update(1/60);
    const same=P.balls.every((b,i)=>pos[i] && b.x===pos[i][0] && b.y===pos[i][1]);
    ok(same,'stopped balls lay exactly where they stop, no snap over 2s');
  } else ok(true,'balls pocketed/cleared (no-snap moot)');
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
  ok(P.currency===cur0 && P.escrow>val,'pocket pays escrow × pocket multiplier, banked only on clear',`cur=${P.currency} escrow=${P.escrow} val=${val}`);
  const en2=G.enemies.find(e=>!e.dead); const esc1=P.escrow;
  T.poolDamageEnemy(en2,99999,'neutral',null);
  ok(en2.dead && P.killed===1 && P.escrow>esc1 && P.currency===cur0,'damage defeat also pays escrow',`escrow ${esc1}->${P.escrow}`);
  const types=T.sessionLog().entries.map(e=>e.type);
  ok(types.includes('pool-defeat')&&types.includes('pool-pay'),'session log records defeats + payments');
}

// cue pocket pays too; pocket magnetism pulls
{
  T.startPool(555);
  const G=T.state(), P=G.pool;
  const pk=T.poolPocketPos({fx:1,fy:0.5,mult:3,id:'mr',label:'×3'});
  const body={x:pk.x-48,y:pk.y,vx:-60,vy:0,r:10}; // moving body: magnetism pulls
  T.poolPocketCheck(body,false);
  ok(body.vx>-60,'pocket magnetism pulls moving body toward jaws',body.vx);
  P.phase='play';
  const ball={def:T.findDef('pebble'),x:pk.x,y:pk.y,vx:0,vy:0,r:9,pocketed:false,dead:false};
  const cur=P.currency, esc=P.escrow;
  T.poolPocketCheck(ball,true);
  ok(ball.pocketed && P.escrow===esc && P.currency===cur,'cue scratch pays nothing (no farm)');
  const rb=P.rackBalls[0], score0=P.rackScore;
  rb.x=pk.x; rb.y=pk.y; rb.vx=0; rb.vy=0; T.poolPocketCheck(rb,true);
  ok(rb.pocketed && P.rackScore>score0 && P.escrow>esc,'pocketing effect ball scores + escrow currency');
}

// rack clear -> shop -> buy ball -> next rack escalates; boss rack 5
{
  T.startPool(4242);
  const G=T.state(), P=G.pool;
  for(const rb of [...P.rackBalls]){ const pk=T.poolPocketPos({fx:1,fy:0.5,mult:3,id:'mr',label:'×3'});
    rb.x=pk.x;rb.y=pk.y;rb.vx=0;rb.vy=0;T.poolPocketCheck(rb,true); }
  P.rackScore=Math.max(P.rackScore,P.scoreTarget);
  for(let i=0;i<90 && P.phase==='play' && !G.levelup;i++) T.update(1/60);
  // levelup snack may interpose; resolve it via skip path state
  if(G.levelup){ G.pendingLevelups=0; G.levelup=false; T.poolOpenShop(); }
  ok(P.phase==='shop' && Array.isArray(P.shop)&&P.shop.length>=6,'rack clear opens shop with items');
  const orbItem=P.shop.find(i=>i.kind==='orb');
  P.currency=999;
  const deckBefore=P.deck.length, ownedBefore=G.orbsOwned[orbItem.id]||0;
  ok(T.poolBuy(orbItem)===true,'buy ball from shop');
  ok((G.orbsOwned[orbItem.id]||0)===Math.max(1,ownedBefore),'bought ball unlocks type or adds copy');
  ok(P.deck.length===deckBefore+1,'bought ball joins rack (copy if already unlocked)');
  const buff=P.shop.find(i=>i.kind==='buff');
  ok(T.poolBuy(buff)===true && P.buffs[buff.id],'buy next-rack power-up');
  P.shop=null; T.poolNextRack();
  ok(P.rack===2 && P.rackBalls.length===P.deck.length && G.enemies.length===3,'next rack: deck balls racked, barricades grow',`${P.rackBalls.length}/${G.enemies.length}`);
  P.rack=4; T.poolNextRack();
  ok(P.rack===5 && G.enemies.some(e=>e.boss&&e.barricade),'rack 5 boss is a barricade, not objective');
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

// adjacency placement synergy (round 39: physical, not deck order)
{
  T.startPool(222);
  const G=T.state(), P=G.pool;
  G.orbsOwned={ember:1,fireburst:1,pebble:1};
  P.deck=['ember','fireburst','pebble']; P.rack=1; T.poolNextRack();
  ok(P.phase==='place','rack 2 opens in placement phase');
  const adj=T.poolAdjacency();
  ok(adj.mul>1.1 && adj.links.length>=2,'same-family balls placed near each other synergize',adj.mul);
  // drag one ball far away: adjacency drops live
  const far=P.rackBalls[2], t=T.poolTable();
  far.x=t.left+40; far.y=t.bottom-90;
  ok(T.poolAdjacency().mul<adj.mul,'moving a ball away drops adjacency live');
  far.x=P.rackBalls[0].x+42; far.y=P.rackBalls[0].y;
  ok(T.poolAdjacency().mul>1.05,'moving it back restores adjacency');
}

// in-round xp levelup offers passives (snacks) only
{
  T.startPool(8080);
  const G=T.state();
  G.xp=999; // force via gain path
  // poolGainXp is internal; defeat enemies to gain xp instead
  T.startPool(8080);
  const G2=T.state(); G2.pool.deck=Array(10).fill('seed'); G2.orbsOwned.seed=1; G2.pool.rack=3; T.poolNextRack();
  for(const rb of [...G2.pool.rackBalls]) T.poolPocketRackBall(rb,T.poolPocketPos({fx:0,fy:0,mult:2,id:'tl',label:'×2'}));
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
  ok(T.poolCueDragEnd()==='cancel' && P.phase==='play' && P.shots===0,
    'release in cancel zone cancels shot, no move spent');
  // drag back (down) fires up; power scales with pull
  T.poolCueDragStart(210,520); T.poolCueDragMove(270,680);
  ok(P.aim<-Math.PI/2 && P.aim>-Math.PI,'pull back down-right aims up-left',P.aim);
  ok(P.power>0.6,'long pull = high power %',P.power);
  drawn.length=0; T.render();
  ok(drawn.some(d=>/power \d+%/.test(d.text)),'power shown as percentage while aiming');
  ok(T.poolCueDragEnd()==='fire' && P.phase==='play','release past cancel zone strikes');
  ok(P.balls[0].isCue===true,'first volley ball is the cue ball');
  settle();
  if(P.phase==='play'){
    const cue1=T.poolCuePos();
    ok(Math.hypot(cue1.x-cue0.x,cue1.y-cue0.y)>20,
      'cue ball remains where it lands, no reset to center',JSON.stringify(cue1));
    // next shot starts from landed position
    const before={...cue1}; P.aim=-Math.PI/2; P.power=0.2;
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

// round 35: no bottom bar, strike moving cue, no spin, moves/lives,
// light foes, modeTranslations
{
  const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
  const css=fs.readFileSync(path.join(root,'style.css'),'utf8');
  const game=fs.readFileSync(path.join(root,'game.js'),'utf8');
  ok(!html.includes('pool-spin') && !html.includes('pool-sliders'),'spin control removed from pool hud');
  ok(html.includes('btn-pool-collapse'),'pool hud collapsible');
  const controlsCss=css.slice(css.indexOf('#pool-controls {'),css.indexOf('#pool-status'));
  ok(controlsCss.includes('top:') && !controlsCss.includes('bottom:'),
    'pool hud is a top strip, no bottom bar over the field',controlsCss);
  ok(!/P\.spin|pool-spin|english wax/.test(game),'spin mechanic removed from game code');
  T.startPool(1357);
  const t=T.poolTable();
  ok(t.bottom>=700,'table runs to bottom edge, field fully visible',t.bottom);
}
{
  // ultrapool: line up + strike while cue still moving; preview tracks
  T.startPool(2468);
  const G=T.state(), P=G.pool;
  P.aim=-Math.PI/2; P.power=0.9;
  T.poolStrike();
  for(let i=0;i<12;i++) T.update(1/60);
  const cue=T.poolLiveCue();
  ok(!!cue && Math.hypot(cue.vx,cue.vy)>80,'cue still rolling after strike',cue&&Math.hypot(cue.vx,cue.vy));
  const aim1={cue:{...T.poolAimLine().cue}};
  ok(T.poolCueDragStart(200,600)===true,'drag starts while balls moving');
  T.poolCueDragMove(200,760);
  for(let i=0;i<10;i++) T.update(1/60);
  const aim2=T.poolAimLine();
  ok(Math.hypot(aim2.cue.x-aim1.cue.x,aim2.cue.y-aim1.cue.y)>5,
    'preview line tracks the moving cue ball');
  const moves0=P.movesLeft, shots0=P.shots;
  ok(T.poolCueDragEnd()==='fire' && P.shots===shots0+1 && P.movesLeft===moves0-1,
    'strike while moving counts as a move');
  settle();
}
{
  // moves run out with foes left: life lost, rack retries; lives out = end
  T.startPool(9753);
  const G=T.state(), P=G.pool;
  P.movesLeft=1; P.aim=Math.PI/2; P.power=0.15; // weak shot down, foes remain
  T.poolStrike();
  ok(T.poolStrike()===false,'no strike with zero moves left');
  settle();
  for(let i=0;i<30 && P.fails===0;i++) T.update(1/60);
  ok(P.fails===1 && P.lives===2 && P.rack===1 && P.rackBalls.length===3 && P.movesLeft===P.movesMax,
    'out of moves: life lost, rack retries with moves refilled',
    `fails${P.fails} lives${P.lives} rack${P.rackBalls.length} moves${P.movesLeft}/${P.movesMax}`);
  ok(P.phase==='place','retry goes through placement again');
  ok(T.poolConfirmPlacement()===true && P.phase==='play','confirm placement starts retry');
  P.lives=1; P.movesLeft=0;
  for(const b of [...P.balls,...P.rackBalls]){b.vx=0;b.vy=0;} for(const e of G.enemies){e.vx=0;e.vy=0;}
  T.update(1/60);
  ok(G.ended===true && P.phase==='over','last life lost ends the pool run');
}
{
  // foe mass: cue retains pool feel, energy never created
  const M=T.poolMass;
  ok(M.foe<M.ball && M.elite<=M.ball && M.boss>M.ball,'foes lighter than cue, boss heavy',JSON.stringify(M));
  const cue={x:100,y:100,vx:600,vy:0,r:10,mass:M.ball};
  const foe={x:118,y:100,vx:0,vy:0,r:14,mass:M.foe};
  const ke0=0.5*M.ball*600*600;
  T.poolCollide(cue,foe,1/60);
  const ke1=0.5*M.ball*(cue.vx**2+cue.vy**2)+0.5*M.foe*(foe.vx**2+foe.vy**2);
  ok(cue.vx>600*0.3,'cue retains >30% speed head-on (was ~-10%)',cue.vx);
  ok(foe.vx>600,'light foe launches faster than incoming cue',foe.vx);
  ok(ke1<ke0 && ke1>ke0*0.5,'collision dissipates, never creates energy',`${ke0}->${Math.round(ke1)}`);
  const cue2={x:100,y:100,vx:424,vy:-424,r:10,mass:M.ball};
  const foe2={x:114,y:86,vx:0,vy:0,r:14,mass:M.elite};
  const keA=0.5*M.ball*(424**2+424**2);
  T.poolCollide(cue2,foe2,1/60);
  const keB=0.5*M.ball*(cue2.vx**2+cue2.vy**2)+0.5*M.elite*(foe2.vx**2+foe2.vy**2);
  ok(keB<=keA,'angled elite collision creates no energy',`${Math.round(keA)}->${Math.round(keB)}`);
}
{
  // modeTranslations: every orb/passive covered, pachinko identity
  const MT=T.modeTranslations;
  ok(!!MT && !!MT.pool && !!MT.pachinko,'modeTranslations table present');
  const missing=[...T.data.ORBS,...T.data.PASSIVES]
    .filter(d=>!T.modeTranslation('pool',d.id)).map(d=>d.id);
  ok(missing.length===0,'every orb+passive has a pool translation',missing.join(','));
  const statuses=new Set([...T.data.ORBS,...T.data.PASSIVES]
    .map(d=>T.modeTranslation('pool',d.id).status));
  ok([...statuses].every(x=>['native','translated','partial','gap'].includes(x)),
    'translation statuses are native/translated/partial/gap',[...statuses].join(','));
  ok(T.modeTranslation('pool','aegis').status==='translated' &&
     T.modeTranslation('pool','plating').effect.movesPerRack,
     'firewall/armor effects translate to currency/moves');
  const gaps=[...T.data.ORBS,...T.data.PASSIVES]
    .filter(d=>['gap','partial'].includes(T.modeTranslation('pool',d.id).status));
  ok(gaps.length>0,'gaps documented, not hidden',gaps.map(d=>d.id).join(','));
  // plating actually grants moves; bloodpact takes them
  T.startPool(1122);
  const G=T.state(), P=G.pool, base=P.movesMax;
  G.picks.push({id:'plating',lvl:2,curses:[]});
  ok(T.poolMovesForRack(1,3)===base+2,'plating translation: +moves per rack');
  G.picks.push({id:'bloodpact',lvl:1,curses:[]});
  ok(T.poolMovesForRack(1,3)===base+1,'bloodpact translation: -move tradeoff');
}


// round 36: harder strike + table friction, touch diagram,
// deflection preview, growing rack, pegs on trial
{
  ok(T.poolStrikeSpeed(1)>1250,'full-power strike much harder than old 950',T.poolStrikeSpeed(1));
  ok(T.poolStrikeSpeed(0.15)>450 && T.poolStrikeSpeed(0.62)>850,
    'low/mid power also launch with force',
    `${Math.round(T.poolStrikeSpeed(0.15))}/${Math.round(T.poolStrikeSpeed(0.62))}`);
  // rolling friction: constant-ish decel, clean stop, no creep tail
  const body={def:{},mods:{},vx:900,vy:0};
  let t=0; while(body.vx>0 && t<12){ T.poolRollFriction(body,1/60); t+=1/60; }
  ok(body.vx===0 && t>2.5 && t<5,'struck ball rolls then settles in pool time, no floaty creep',t.toFixed(2)+'s');
  const slow={def:{},mods:{},vx:60,vy:0};
  for(let i=0;i<60;i++) T.poolRollFriction(slow,1/60);
  ok(slow.vx===0,'slow ball stops cleanly within a second');
  const foe={vx:600,vy:0}; let ft=0;
  while(foe.vx>0 && ft<12){ T.poolRollFriction(foe,1/60); ft+=1/60; }
  ok(ft<t,'foe balls settle faster than cue balls (cloth + mass feel)',ft.toFixed(2)+'s');
}
{
  // rack grows progressively; boss rack interrupts at 5
  const counts=[];
  for(const rack of [1,2,3,4,6,7,8]){ T.startPool(1000+rack); const P=T.state().pool;
    P.rack=rack-1; T.poolNextRack(); counts.push(T.state().enemies.length); }
  ok(counts.join(',')==='2,3,4,5,7,8,8','barricades grow 2->3->4->5->(boss)->7->8 cap',counts.join(','));
  T.startPool(424242);
  ok(T.state().pool.pegs.length>0,'pachinko peg obstacles kept on trial');
  ok(T.poolMovesForRack(1,3)===7 && T.poolMovesForRack(3,6)===9 &&
     T.poolMovesForRack(6,12)===14,'move budget sized to rack balls');
}
{
  // touch diagram: at finger, power arc state, red X in cancel zone
  T.startPool(60606);
  const G=T.state(), P=G.pool;
  T.poolCueDragStart(210,600); T.poolCueDragMove(213,610);
  let td=T.poolTouchDiagram();
  ok(!!td && td.cancel===true && Math.abs(td.x-213)<1,'touch diagram follows finger, cancel state',JSON.stringify(td));
  drawn.length=0; T.render();
  ok(drawn.some(d=>d.text.includes('✕ cancel')),'cancel zone pops red X diagram label');
  T.poolCueDragMove(210,780);
  td=T.poolTouchDiagram();
  ok(td.cancel===false && td.power>0.6,'pulled diagram shows power state',JSON.stringify(td));
  drawn.length=0; T.render();
  ok(drawn.some(d=>/^\d+%$/.test(d.text)),'touch diagram shows power %');
  T.poolCueDragEnd(); settle();
}
{
  // preview: path to hit + cue deflection + target path; head-on dead stop
  T.startPool(70707);
  const G=T.state(), P=G.pool, cue=T.poolCuePos();
  const en=P.rackBalls[0];
  P.rackBalls=[en]; G.enemies=[]; P.pegs=[];
  en.x=cue.x+14; en.y=cue.y-180; en.vx=0; en.vy=0; // offset cut shot
  P.aim=-Math.PI/2;
  let aim=T.poolAimLine();
  ok(aim.hit===en && !!aim.targetPath && aim.targetPath.len>40,
    'preview shows struck ball projected path');
  ok(aim.deflection && aim.deflection.len>20 && Math.abs(aim.deflection.dx)>0.3,
    'preview shows cue deflection bounce path',JSON.stringify(aim.deflection));
  const dot=aim.deflection.dx*aim.targetPath.dx+aim.deflection.dy*aim.targetPath.dy;
  ok(Math.abs(dot)<0.25,'cue deflection roughly perpendicular to target path (pool geometry)',dot.toFixed(2));
  en.x=cue.x; // dead head-on
  aim=T.poolAimLine();
  ok(aim.deflection.kind==='dead-stop' && aim.deflection.len===0,
    'head-on preview honestly shows cue dead stop');
  // rail first hit reflects
  P.rackBalls=[]; G.enemies=[]; P.aim=Math.PI; // straight left into rail
  aim=T.poolAimLine();
  ok(aim.railAxis==='x' && aim.deflection.dx>0.9,'rail preview shows reflected bounce path');
  // peg first hit reflects
  P.pegs=[{x:cue.x,y:cue.y-120,r:7,solid:true,hp:3,charge:0}];
  P.aim=-Math.PI/2+0.08;
  aim=T.poolAimLine();
  ok(!!aim.hitPeg && aim.deflection.kind==='peg','peg preview shows deflection off obstacle');
}
{
  // naive auto-aim sim: rack 1 clearable inside its 6 moves, table settles
  let clears=0; const shots=[];
  for(const seed of [11,222,3333,44444,555555]){
    T.startPool(seed);
    const G=T.state(), P=G.pool;
    let guard=0;
    while(P.phase==='play' && P.rackScore<P.scoreTarget && P.movesLeft>0 && guard++<10){
      const cue=T.poolCuePos(), en=P.rackBalls.find(b=>!b.dead); if(!en) break;
      const pockets=[{fx:0,fy:0,mult:2,id:'tl'},{fx:1,fy:0,mult:2,id:'tr'},{fx:0,fy:.5,mult:3,id:'ml'},{fx:1,fy:.5,mult:3,id:'mr'},{fx:0,fy:1,mult:2,id:'bl'},{fx:1,fy:1,mult:2,id:'br'}].map(x=>T.poolPocketPos(x));
      const pk=pockets.sort((a,b)=>Math.hypot(a.x-en.x,a.y-en.y)-Math.hypot(b.x-en.x,b.y-en.y))[0];
      const pd=Math.hypot(pk.x-en.x,pk.y-en.y)||1;
      const gx=en.x-(pk.x-en.x)/pd*(en.r+11), gy=en.y-(pk.y-en.y)/pd*(en.r+11);
      P.aim=Math.atan2(gy-cue.y,gx-cue.x); P.power=0.75;
      if(!T.poolStrike()) break;
      settle();
      if(G.levelup){ G.pendingLevelups=0; G.levelup=false; }
    }
    shots.push(P.rackShots);
    if(P.rackScore>=P.scoreTarget || P.phase==='shop') clears++;
  }
  ok(clears>=3,'auto-aim hits rack 1 score target within moves (5 seeds)',`clears${clears} shots${shots.join(',')}`);
}

// round 37: escrow until clear (no fail farm) + combo pay cap
{
  // fail forfeits escrow + fractional currency; banked untouched
  T.startPool(60637);
  const G=T.state(), P=G.pool;
  const en=G.enemies[0]; T.poolDefeatEnemy(en,'damage',null);
  ok(P.escrow>0 && P.currency===24,'earnings sit in escrow during attempt',`escrow=${P.escrow}`);
  P.fracCurrency=0.9;
  P.lives=3; T.poolRackFailed();
  ok(P.escrow===0 && P.currency===24 && P.earned===0 && P.fracCurrency===P.rackStartFrac,
    'failed attempt forfeits escrow, keeps nothing (farm dead)',
    `escrow=${P.escrow} cur=${P.currency} earned=${P.earned}`);
  ok(T.sessionLog().entries.some(e=>e.type==='pool-rack-failed'&&e.escrowForfeited>0),
    'forfeited escrow logged');
  // clear banks escrow + bonus
  T.startPool(60638);
  const G2=T.state(), P2=G2.pool;
  for(const rb of [...P2.rackBalls]) T.poolPocketRackBall(rb,T.poolPocketPos({fx:1,fy:0.5,mult:3,id:'mr',label:'×3'}));
  P2.rackScore=Math.max(P2.rackScore,P2.scoreTarget);
  const esc=P2.escrow; G2.pendingLevelups=0;
  for(let i=0;i<90 && P2.phase==='play';i++) T.update(1/60);
  ok(P2.phase==='shop' && P2.escrow===0 && P2.currency>=24+esc && P2.earned>=esc,
    'rack clear banks escrow + clear bonus',`esc=${esc} cur=${P2.currency} earned=${P2.earned}`);
  ok(T.sessionLog().entries.some(e=>e.type==='pool-rack-clear'&&e.escrowBanked===esc),
    'banked escrow logged');
}
{
  // combo pay contribution capped at 200%
  T.startPool(60639);
  const G=T.state(), P=G.pool;
  let mul=0; for(let i=0;i<30;i++) mul=T.poolComboBump(0,0,'test');
  ok(P.combo===30 && mul===2,'combo x30 pays capped 200%, not 825%',mul);
  T.startPool(60640); const P2=T.state().pool;
  let m2=0; for(let i=0;i<3;i++) m2=T.poolComboBump(0,0,'test');
  ok(m2===1.5,'small combo still pays +25%/step under cap',m2);
}
// round 38 redesign: pocket effect balls, barricades, fading preview
{
  T.startPool(38038);
  const G=T.state(),P=G.pool;
  ok(T.poolIsAiming()===false,'no reticle/preview before aiming');
  drawn.length=0;T.render();
  ok(!drawn.some(d=>/pts|barricade ¤/.test(d.text)),'preview labels absent when not aiming');
  T.poolCueDragStart(210,600);T.poolCueDragMove(210,760);
  ok(T.poolIsAiming()===true,'preview only while actively aiming');
  const aim=T.poolAimLine();
  ok(aim.previewLength===560 && aim.t<=560,'preview fixed longer length budget',aim.t);
  ok(T.poolPreviewAlpha(0)>0.9 && T.poolPreviewAlpha(280)<0.55 && T.poolPreviewAlpha(560)<=0.05,
    'preview fades/decays toward end');
  ok(T.poolCueDragEnd()==='fire' && T.poolIsAiming()===false,'reticle gone after fire');
  settle();
}
{
  T.startPool(38039);
  const G=T.state(),P=G.pool;
  const types=T.sessionLog().entries.filter(e=>e.type==='pool-trigger'&&e.trigger==='spawn');
  ok(types.length>=3,'rack balls fire on-spawn triggers',types.length);
  const rb=P.rackBalls[1],score0=P.rackScore;rb.triggerCd=0;
  T.poolTriggerRackBall(rb,'hit',null);
  ok(P.rackScore>score0,'rack ball on-hit trigger scores');
  const pk=T.poolPocketPos({fx:0,fy:.5,mult:3,id:'ml',label:'×3'});
  const esc0=P.escrow,score1=P.rackScore;
  T.poolPocketRackBall(rb,pk);
  ok(rb.pocketed&&P.rackScore>score1&&P.escrow>esc0,'on-pocket trigger + score + escrow');
  // barricades are not objective: removing all does not clear rack
  G.enemies=[];P.rackScore=0;P.movesLeft=3;
  for(const b of [...P.balls,...P.rackBalls]){b.vx=0;b.vy=0;}
  T.update(1/60);
  ok(P.phase==='play','clearing barricades alone does not clear rack');
  P.rackScore=P.scoreTarget;
  for(let i=0;i<70&&P.phase==='play'&&!G.levelup;i++)T.update(1/60);
  if(G.levelup){G.levelup=false;G.pendingLevelups=0;T.poolOpenShop();}
  ok(P.phase==='shop','score target clears rack to shop');
}
{
  // shop buys another rack copy; void respawn + aegis move pocket triggers
  T.startPool(38040);
  const G=T.state(),P=G.pool;
  T.poolOpenShop();P.currency=999;
  const item=P.shop.find(i=>i.kind==='orb');const before=P.deck.length;
  ok(T.poolBuy(item)&&P.deck.length===before+1&&P.deck[P.deck.length-1]===item.id,
    'shop ball is placed in rack next rack');
  T.startPool(38041);
  const G2=T.state(),P2=G2.pool;
  G2.orbsOwned={aegis:1,nullshard:1};P2.deck=['aegis','nullshard'];P2.rack=0;T.poolNextRack();
  const moves0=P2.movesLeft;
  T.poolPocketRackBall(P2.rackBalls[0],T.poolPocketPos({fx:0,fy:0,mult:2,id:'tl',label:'×2'}));
  ok(P2.movesLeft===moves0+1,'aegis pocket trigger grants +1 move');
  const before2=P2.rackBalls.length;
  T.poolPocketRackBall(P2.rackBalls.find(b=>b.def.id==='nullshard'),
    T.poolPocketPos({fx:1,fy:0,mult:2,id:'tr',label:'×2'}));
  ok(P2.rackBalls.some(b=>b.def.id==='nullshard'&&!b.dead),'void ball respawns once after pocket');
}

// round 39: rack placement after first rack (oz)
{
  // first rack auto-places and starts immediately
  T.startPool(39039);
  const G=T.state(), P=G.pool;
  ok(P.rack===1 && P.phase==='play','first rack auto-places, no placement phase');
  ok(T.sessionLog().entries.some(e=>e.type==='pool-trigger'&&e.trigger==='spawn'),
    'first rack spawn triggers fire immediately');
  // clear -> shop -> next is placement, spawn triggers wait for confirm
  for(const rb of [...P.rackBalls]) T.poolPocketRackBall(rb,T.poolPocketPos({fx:1,fy:0.5,mult:3,id:'mr',label:'×3'}));
  P.rackScore=Math.max(P.rackScore,P.scoreTarget); G.pendingLevelups=0;
  for(let i=0;i<90 && P.phase==='play';i++) T.update(1/60);
  if(G.levelup){G.levelup=false;G.pendingLevelups=0;T.poolOpenShop();}
  ok(P.phase==='shop','rack 1 clear opens shop');
  const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
  ok(html.includes('btn-pool-auto-place')&&html.includes('btn-pool-confirm-place'),
    'placement auto/start controls exist');
  const spawnsBefore=T.sessionLog().entries.filter(e=>e.type==='pool-trigger'&&e.trigger==='spawn').length;
  T.poolNextRack();
  ok(P.rack===2 && P.phase==='place','rack 2 starts in placement phase');
  ok(T.sessionLog().entries.filter(e=>e.type==='pool-trigger'&&e.trigger==='spawn').length===spawnsBefore,
    'spawn triggers do not fire during placement');
  ok(T.poolStrike()===false && P.shots===0,'cannot strike during placement');
  ok(P.rackBalls.every(b=>T.poolPlacementValidity(b).ok),'auto-place default is valid everywhere');
  // drag a ball anywhere valid on the table
  const t=T.poolTable(), ball=P.rackBalls[0];
  const start={x:ball.x,y:ball.y};
  ok(T.poolPlacementDragStart(ball.x,ball.y)===true,'press on rack ball starts placement drag');
  T.poolPlacementDragMove(t.left+70,t.top+t.h*0.72);
  ok(Math.hypot(ball.x-start.x,ball.y-start.y)>80,'ball drags anywhere on table',
    `${start.x},${start.y} -> ${ball.x},${ball.y}`);
  drawn.length=0; T.render();
  ok(drawn.some(d=>d.text.includes('drag balls anywhere')&&d.text.includes('adjacency')),
    'placement instructions + live adjacency rendered');
  ok(T.poolPlacementDragEnd()==='placed','valid drop places the ball');
  const placed={x:ball.x,y:ball.y};
  // invalid drop (into a pocket) reverts with reason
  const pk=T.poolPocketPos({fx:0,fy:0,mult:2,id:'tl',label:'×2'});
  T.poolPlacementDragStart(ball.x,ball.y);
  T.poolPlacementDragMove(pk.x,pk.y);
  ok(P.placementDrag.valid===false && P.placementDrag.reason==='in a pocket',
    'pocket placement flagged invalid live');
  drawn.length=0; T.render();
  ok(drawn.some(d=>d.text.includes('✕ in a pocket')),'invalid spot shows red X + reason');
  ok(T.poolPlacementDragEnd()==='invalid' && ball.x===placed.x && ball.y===placed.y,
    'invalid drop reverts to previous spot');
  // auto-place resets to the default triangle
  ok(T.poolAutoPlace()===true && Math.hypot(ball.x-placed.x,ball.y-placed.y)>40,
    'auto-place resets arrangement');
  ok(P.rackBalls.every(b=>T.poolPlacementValidity(b).ok),'auto-place valid after reset');
  // confirm: adjacency freezes, spawn triggers fire, positions persist
  const adjBefore=T.poolAdjacency().mul;
  const positions=P.rackBalls.map(b=>[b.x,b.y]);
  ok(T.poolConfirmPlacement()===true && P.phase==='play','confirm starts the rack');
  ok(T.sessionLog().entries.filter(e=>e.type==='pool-trigger'&&e.trigger==='spawn').length>spawnsBefore,
    'spawn triggers fire on confirm');
  ok(Math.abs(T.poolAdjacency().mul-adjBefore)<1e-9,'adjacency frozen at confirm value');
  P.rackBalls.forEach((b,i)=>{ b.x+=120; b.y+=80; });
  ok(Math.abs(T.poolAdjacency().mul-adjBefore)<1e-9,
    'adjacency stays frozen while balls move in play');
  P.rackBalls.forEach((b,i)=>{ b.x=positions[i][0]; b.y=positions[i][1]; });
  ok(T.sessionLog().entries.some(e=>e.type==='pool-placement-confirm'&&e.rack===2),
    'placement confirm logged with positions');
  // shop copy joins placement next rack; boss rack also places first
  P.rack=4; T.poolNextRack();
  ok(P.rack===5 && P.phase==='place' && G.enemies.some(e=>e.boss),
    'boss rack also goes through placement');
  ok(P.rackBalls.every(b=>T.poolPlacementValidity(b).ok),
    'boss rack auto-place avoids the boss barricade');
}

console.log(`\n${pass} pass, ${fail} fail`);
process.exit(fail?1:0);
