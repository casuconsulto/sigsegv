// sigsegv v1 engine. content lives in data.js; systems read tags.
'use strict';
const $ = id => document.getElementById(id);
const clamp = (v,a,b)=>Math.max(a,Math.min(b,v));
const rand = (a,b)=>a+Math.random()*(b-a);
const choice = arr => arr[Math.floor(Math.random()*arr.length)];
const fmtTime = t => `${Math.floor(t/60)}:${String(Math.floor(t%60)).padStart(2,'0')}`;

// ---------- settings / codex / persistence ----------
const store = {
  get(k,d){ try{ const v=localStorage.getItem('sigsegv.'+k); return v?JSON.parse(v):d; }catch(e){ return d; } },
  set(k,v){ try{ localStorage.setItem('sigsegv.'+k, JSON.stringify(v)); }catch(e){} },
  del(k){ try{ localStorage.removeItem('sigsegv.'+k); }catch(e){} },
};
const settings = Object.assign({
  palette:'protanomaly', strength:100,
  reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
  shake:true, dmgnum:true, particles:1, textsize:1,
}, store.get('settings', {}));
const codex = Object.assign({ endings:{}, sets:{}, cursed:{}, secret:0, best:null, runs:0 }, store.get('codex', {}));
const tuning = Object.assign({}, TUNING_DEFAULTS, store.get('tuning', {}));

function hexLerp(a,b,k){
  const pa=[1,3,5].map(i=>parseInt(a.slice(i,i+2),16)), pb=[1,3,5].map(i=>parseInt(b.slice(i,i+2),16));
  return '#'+pa.map((v,i)=>Math.round(v+(pb[i]-v)*k).toString(16).padStart(2,'0')).join('');
}
function elColor(el){
  const pal = PALETTES[settings.palette] || PALETTES.protanomaly;
  const base = PALETTES.standard[el] || '#fff';
  return hexLerp(base, pal[el] || '#fff', settings.strength/100);
}

// ---------- game state ----------
let G = null; // run state
function baseStats(){
  return { dmgMul:1, cdMul:1, luck:0, armorCap:60, fortress:0, thorns:0, stillness:false,
    chainReaction:false, rootMul:1, vampirePct:0, checksum:false, echo:false, xpMul:1,
    rainbow:0, monoculture:0, daemon:false, burnMul:1, burnSpread:false,
    noRepair:false, hordeSpeedMul:1, orbOffline:false, ducks:0, armorRegen:0 };
}
function newRun(resume){
  G = {
    t:0, level:1, xp:0, xpNext:6, kills:0, rerolls:2, pity:0,
    fwMax:tuning.firewallHp, fw:tuning.firewallHp, armor:0,
    launcherX:0.5, launcherVX:0, stillTime:0, shake:0,
    orbsOwned:{ pebble:1 }, orbTimers:{}, picks:[], // picks: {id, lvl, curses:[ids]}
    enemies:[], balls:[], particles:[], texts:[], glyphs:[], ducks:[],
    spawnTimer:0, eliteTimer:42, bossSpawned:false, boss:null, phaseIdx:0,
    zeroDay:{ next:38, active:0, x:0.5, meter:0 },
    secretAvailable: Math.random()<0.6,
    guaranteedRare:false, nullifyOffered:false, supernovaArmed:false,
    treeProgress:0, ending:null, ended:false, paused:false, levelup:false,
    fireCount:0, echoTimer:4, daemonTimer:1.2, offlineTimer:30, offlineOrb:null, offlineUntil:0,
    setsActive:{}, saveTimer:0, freezeUntil:0, fwFlash:0, fwImpactX:0, impacts:0,
  };
  if (resume) Object.assign(G, resume, { enemies:resume.enemies||[], balls:[], particles:[], texts:[],
    glyphs:[], ducks:[], ending:null, ended:false, paused:false, levelup:false });
  rebuildStats();
  return G;
}
function findDef(id){
  return ORBS.find(o=>o.id===id) || PASSIVES.find(p=>p.id===id) ||
         ANOMALOUS.find(p=>p.id===id) || CURSED.find(p=>p.id===id) || SECRET.find(p=>p.id===id);
}
let S = baseStats();
function rebuildStats(){
  S = baseStats();
  if (!G) return;
  for (const pick of G.picks){
    const def = findDef(pick.id); if (!def) continue;
    for (let i=1;i<=pick.lvl;i++){
      if (def.apply) def.apply(S, G, i);
      if (pick.curses && i===1) for (const cid of pick.curses){
        const c = (def.cursePool||[]).find(x=>x.id===cid); if (c) c.apply(S,G);
      }
    }
  }
  S.armorCap = Math.max(0, S.armorCap);
  G.armor = clamp(G.armor, 0, S.armorCap);
}
// secret cursed payoff + dynamic conversions, computed live, never on the card
function effStats(){
  const e = Object.assign({}, S);
  for (const pick of G.picks){
    const def = findDef(pick.id);
    if (def && def.secret && def.rarity==='cursed'){
      const sec = def.secret(pick.lvl); e.dmgMul*=sec.dmgMul; e.cdMul*=sec.cdMul;
    }
  }
  if (S.fortress) e.dmgMul *= 1 + S.fortress * (S.armorCap/100);
  const pts = elementPoints();
  if (S.rainbow) e.dmgMul *= 1 + S.rainbow * Object.keys(pts).filter(k=>pts[k]>0).length;
  if (S.monoculture) e.dmgMul *= 1 + S.monoculture * Math.max(0,...Object.values(pts));
  if (G.setsActive.masterofnone) { e.dmgMul *= G.setsActive.masterofnone>=2?1.4:1.2; e.luck += G.setsActive.masterofnone>=2?6:3; }
  e.luck += tuning.rarityLuck;
  return e;
}
function elementPoints(){
  const pts = {};
  for (const [id,lvl] of Object.entries(G.orbsOwned)){
    const def = findDef(id); if (!def) continue;
    pts[def.tags.element] = (pts[def.tags.element]||0) + 2 + (lvl-1);
  }
  for (const pick of G.picks){
    const def = findDef(pick.id); if (!def) continue;
    const el = def.tags.element;
    pts[el] = (pts[el]||0) + RARITY_POINTS[def.rarity] * pick.lvl;
  }
  return pts;
}
function familiesTouched(){
  const fams = new Set();
  for (const id of Object.keys(G.orbsOwned)){ const d=findDef(id); if(d&&d.family) fams.add(d.family); }
  for (const p of G.picks){ const d=findDef(p.id); if(d&&d.family) fams.add(d.family); }
  return fams;
}
const familyCap = () => 3 + (G.t>=90?1:0) + (G.t>=180?1:0);
const orbSlotCap = () => 1 + [30,75,130,200].filter(x=>G.t>=x).length;
const passiveSlotCap = () => 2 + [60,150].filter(x=>G.t>=x).length;

// ---------- offers ----------
function offerPool(){
  const fams = familiesTouched(), cap = familyCap();
  const famOK = def => !def.family || fams.has(def.family) || fams.size < cap;
  const pool = [];
  const orbCount = Object.keys(G.orbsOwned).length;
  for (const o of ORBS){
    if (!famOK(o)) continue;
    if (G.orbsOwned[o.id] || orbCount < orbSlotCap()) pool.push(o);
  }
  const passiveCount = G.picks.length;
  for (const p of [...PASSIVES, ...ANOMALOUS, ...CURSED]){
    if (!famOK(p)) continue;
    const owned = G.picks.find(x=>x.id===p.id);
    if (owned && p.maxLevel && owned.lvl >= p.maxLevel && !G.picks.some(x=>findDef(x.id)?.rarity==='anomalous')) continue;
    if (owned || passiveCount < passiveSlotCap()) pool.push(p);
  }
  if (G.secretAvailable){
    const owned = G.picks.find(x=>x.id==='duck');
    if (!owned || owned.lvl < 4) pool.push(SECRET[0]);
  }
  return pool;
}
function rollOffers(n){
  const e = effStats();
  const w = rarityWeights(G.t, e.luck, G.pity);
  const pool = offerPool();
  // owned cursed weighted up after first take (spec §5)
  const weightOf = def => {
    let x = w[def.rarity] || 1;
    if (def.rarity==='cursed' && G.picks.some(p=>p.id===def.id)) x *= 6;
    if (def.secret) x = 2.2;
    return x;
  };
  const offers = [];
  // nullify: chosen ultimate appears as a card when conditions are met
  const nullify = ULTIMATES[0];
  if (G.t >= nullify.gate && (elementPoints().void||0) >= nullify.points && !G.ended){
    offers.push({ ultimate:nullify });
  }
  const avail = pool.slice();
  while (offers.length < n && avail.length){
    let total = avail.reduce((a,d)=>a+weightOf(d),0);
    if (G.guaranteedRare) total = avail.filter(d=>RARITY_PIPS[d.rarity]>=3).reduce((a,d)=>a+weightOf(d),0) || total;
    let r = Math.random()*total, idx = 0;
    for (let i=0;i<avail.length;i++){
      if (G.guaranteedRare && RARITY_PIPS[avail[i].rarity]<3) continue;
      r -= weightOf(avail[i]); if (r<=0){ idx=i; break; } idx=i;
    }
    const def = avail.splice(idx,1)[0];
    const offer = { def };
    if (def.cursePool){ // rolled per offer from themed pool, shown on card
      const poolCopy = def.cursePool.slice(), curses = [];
      for (let i=0;i<(def.curseCount||1) && poolCopy.length;i++)
        curses.push(poolCopy.splice(Math.floor(Math.random()*poolCopy.length),1)[0]);
      offer.curses = curses;
    }
    offers.push(offer);
  }
  if (offers.some(o=>o.def && RARITY_PIPS[o.def.rarity]>=4)) G.pity = 0; else G.pity++;
  G.guaranteedRare = false;
  return offers;
}
function applyOffer(offer){
  if (offer.ultimate){ startEnding(offer.ultimate); return; }
  const def = offer.def;
  if (def.kind === 'orb'){
    G.orbsOwned[def.id] = (G.orbsOwned[def.id]||0) + 1;
  } else {
    const owned = G.picks.find(p=>p.id===def.id);
    if (owned) owned.lvl++;
    else G.picks.push({ id:def.id, lvl:1, curses:(offer.curses||[]).map(c=>c.id) });
    if (def.id==='duck'){ codex.secret = Math.max(codex.secret, G.picks.find(p=>p.id==='duck').lvl); store.set('codex',codex); }
  }
  rebuildStats(); checkSets(); saveRun();
}
function checkSets(){
  const pts = elementPoints();
  for (const set of SET_BONUSES){
    let tier = 0;
    if (set.element){
      const p = pts[set.element]||0;
      tier = p>=set.evolved ? 2 : p>=set.threshold ? 1 : 0;
    } else if (set.diversity){
      const distinct = Object.keys(pts).filter(k=>k!=='neutral' && pts[k]>0).length;
      tier = distinct>=set.evolved ? 2 : distinct>=set.threshold ? 1 : 0;
    }
    if (tier > (G.setsActive[set.id]||0)){
      G.setsActive[set.id] = tier;
      banner(`set bonus unlocked: ${set.name}${tier>=2?' (evolved)':''}`);
      codex.sets[set.id] = Math.max(codex.sets[set.id]||0, tier); store.set('codex',codex);
    }
  }
}
function pairSynergyActive(){
  const effects = new Set();
  for (const id of Object.keys(G.orbsOwned)){ const d=findDef(id); if(d?.tags.effect) effects.add(d.tags.effect); }
  for (const p of G.picks){ const d=findDef(p.id); if(d?.tags.effect) effects.add(d.tags.effect); }
  return PAIR_SYNERGIES.filter(s=>s.needs.every(n=>effects.has(n)));
}

// ---------- spawning ----------
let W=400, H=700;
const firewallY = () => 158; // ward line under the launcher; horde climbs the field
const launcherY = () => 112;
function spawnEnemy(force){
  const t = G.t;
  const types = ENEMIES.filter(e=>t>=e.from);
  let def = force?.def;
  if (!def){
    let total = types.reduce((a,e)=>a+e.weight,0), r = Math.random()*total;
    for (const e of types){ r-=e.weight; if(r<=0){ def=e; break; } def=e; }
  }
  const affinities = ['neutral','neutral','fire','wood','void','poison','shield'];
  const affinity = def.forceAffinity || (t<40 ? 'neutral' : choice(affinities));
  const hpScale = (1 + t/70) * tuning.enemyHp; // gentler hp ramp offsets faster spawns
  const en = {
    def, affinity, x: rand(30, W-30), y: H + 30, r: def.radius,
    hp: def.hp*hpScale, maxHp: def.hp*hpScale, speed: def.speed*rand(0.85,1.15),
    dmg: def.dmg, xp: def.xp, affixes:[], burn:0, burnDps:0, venom:0, venomDps:0,
    slow:0, slowPct:0, chew:0, kbVy:0, stun:0, elite:false, name:null, armor:0, flash:0,
  };
  const affixChance = clamp(0.04 + t/600, 0, 0.4);
  if (Math.random() < affixChance) addAffix(en);
  if (force?.elite){
    en.elite = true; en.name = choice(ELITE_NAMES);
    en.hp = en.maxHp = en.maxHp * 6; en.r *= 1.5; en.dmg *= 1.6; en.xp *= 6;
    addAffix(en); addAffix(en);
    banner(`elite: ${en.name}`);
  }
  G.enemies.push(en);
  return en;
}
function addAffix(en){
  const w = rarityWeights(G.t, effStats().luck, 0);
  const avail = AFFIXES.filter(a=>!en.affixes.some(x=>x.id===a.id));
  if (!avail.length) return;
  let total = avail.reduce((a,x)=>a+(w[x.rarity]||1),0), r = Math.random()*total, aff = avail[0];
  for (const a of avail){ r -= (w[a.rarity]||1); if (r<=0){ aff=a; break; } }
  en.affixes.push(aff);
  if (aff.hpMul){ en.hp*=aff.hpMul; en.maxHp*=aff.hpMul; }
  if (aff.speedMul) en.speed*=aff.speedMul;
  if (aff.armor) en.armor+=aff.armor;
}
function spawnBoss(){
  const hp = BOSS.hp * tuning.enemyHp;
  G.boss = { def:BOSS, affinity:'shield', x:W/2, y:H+60, r:BOSS.radius, hp, maxHp:hp,
    speed:BOSS.speed, dmg:BOSS.dmg, xp:BOSS.xp, affixes:[], burn:0, burnDps:0, venom:0, venomDps:0,
    slow:0, slowPct:0, chew:0, kbVy:0, stun:0, elite:true, boss:true, name:BOSS.name, armor:0, flash:0,
    vulnUntil:0, glyphTimer:0 };
  G.enemies.push(G.boss);
  banner(`phase boss: ${BOSS.name} — hit the glyph runes`);
}

// ---------- combat ----------
function fireOrb(def, fromX, fromY, ghost){
  const lvl = G.orbsOwned[def.id]||1;
  G.fireCount++;
  const crit = S.checksum && G.fireCount % 11 === 0;
  const ang = rand(-0.16, 0.16) + clamp(G.launcherVX*0.0006,-0.3,0.3);
  const sp = def.speed * tuning.orbSpeed;
  G.balls.push({
    def, x:fromX, y:fromY, vx:Math.sin(ang)*sp, vy:Math.cos(ang)*sp,
    r:def.radius * (crit?1.7:1), hitsLeft:def.hits, life:6, crit, ghost:!!ghost,
    dmg: def.dmg * (1 + 0.35*(lvl-1)) * (crit?3:1), hitCd:new Map(), returning:false, trail:[],
  });
}
function damageEnemy(en, amount, element, opts={}){
  if (en.hp<=0) return;
  if (en.boss && G.t >= en.vulnUntil && !opts.bypassShield){
    addText(en.x, en.y-en.r-8, 'shielded', '#cfd8e6'); return;
  }
  let dmg = amount * (AFFINITY[element]?.[en.affinity] ?? 1);
  if (en.affinity==='shield' && element!=='poison' && element!=='void') dmg *= 0.55;
  if (G.setsActive.kindling>=2 && en.burn>0) dmg *= 1.25;
  if (en.armor>0 && element!=='poison'){
    const absorbed = Math.min(en.armor, dmg * (element==='void'?0.5:1));
    en.armor -= absorbed; dmg -= absorbed;
  }
  en.hp -= dmg; en.flash = 0.08;
  if (settings.dmgnum && dmg>=1) addText(en.x+rand(-8,8), en.y-en.r, String(Math.round(dmg)),
    opts.crit ? '#ffd24d' : '#d7e3f4', opts.crit);
  const vamp = (opts.vampirePct||0) + S.vampirePct;
  if (vamp>0 && dmg>0){
    G.armor = clamp(G.armor + dmg*vamp*0.35, 0, S.armorCap);
    if (!settings.reduced) G.particles.push({kind:'tether', x:en.x, y:en.y, life:0.25, max:0.25});
  }
  if (en.hp<=0) killEnemy(en, element);
}
function killEnemy(en, element){
  if (en.dead) return; en.dead = true;
  G.kills++;
  gainXp(en.xp);
  burst(en.x, en.y, en.affinity, en.elite?26:10);
  if (en.def.splits) for (let i=0;i<en.def.splits;i++){
    const child = spawnEnemy({def:ENEMIES[0]});
    child.x = en.x+rand(-24,24); child.y = en.y+rand(-10,10);
    child.hp = child.maxHp = en.maxHp*0.35; child.r = 11;
  }
  if (en.affixes.some(a=>a.explode)) damageFirewall(en.affixes.find(a=>a.explode).explode, 'fire');
  if (S.chainReaction && en.burn>0){
    burst(en.x, en.y, 'fire', 22);
    for (const other of G.enemies)
      if (other!==en && !other.dead && Math.hypot(other.x-en.x,other.y-en.y)<90){
        other.burn = 2.5; other.burnDps = Math.max(other.burnDps, 6*effStats().burnMul);
        damageEnemy(other, 12*effStats().dmgMul, 'fire');
      }
  }
  if (en.elite && !en.boss){ G.guaranteedRare = true; G.rerolls++; banner('elite down: rare+ guaranteed, +1 reroll'); }
  if (en.boss){ banner('captcha golem solved'); G.guaranteedRare = true; G.rerolls+=2; G.boss=null; }
}
function gainXp(n){
  G.xp += n * S.xpMul * tuning.xpRate;
  while (G.xp >= G.xpNext){
    G.xp -= G.xpNext; G.level++;
    G.xpNext = Math.round(6 + G.level*3.6);
    G.pendingLevelups = (G.pendingLevelups||0)+1;
  }
}
function damageFirewall(amount, element, impactX){
  let dmg = amount;
  // attunement: deep element points resist that affinity's chewing (spec §3)
  const pts = elementPoints();
  if (element && pts[element]) dmg *= clamp(1 - pts[element]*0.012, 0.6, 1);
  if (S.stillness) dmg *= 1 - clamp(G.stillTime/4,0,1)*0.6;
  if (element==='poison'){ G.fw -= dmg; } // poison bypasses armor
  else if (element==='void'){
    const absorbed = Math.min(G.armor, dmg*0.5); G.armor-=absorbed; G.fw -= (dmg-absorbed);
  } else {
    const absorbed = Math.min(G.armor, dmg); G.armor-=absorbed; G.fw -= (dmg-absorbed);
  }
  G.fwFlash = 0.28; if (impactX!=null) G.fwImpactX = impactX;
  if (settings.shake && !settings.reduced) G.shake = Math.min(7, G.shake+3);
  if (G.fw<=0 && !G.ended){ G.fw=0; endRun(null); }
}
function burst(x,y,element,n){
  if (settings.reduced || settings.particles===0) return;
  n = Math.round(n*settings.particles);
  for (let i=0;i<n && G.particles.length<420;i++)
    G.particles.push({kind:'spark', x, y, vx:rand(-130,130), vy:rand(-130,130),
      life:rand(0.25,0.6), max:0.6, element});
}
function addText(x,y,str,color,big){
  if (G.texts.length>40) return;
  G.texts.push({x,y,str,color,life:0.8,big:!!big});
}
function banner(msg){
  const el = $('banner'); el.textContent = msg; el.classList.remove('hidden');
  clearTimeout(banner._t); banner._t = setTimeout(()=>el.classList.add('hidden'), 2600);
}

// ---------- ultimates / endings ----------
function checkUltimates(dt){
  const pts = elementPoints();
  for (const ult of ULTIMATES){
    if (G.t < ult.gate || G.ended || G.ending) continue;
    if ((pts[ult.element]||0) < ult.points) continue;
    if (ult.trigger==='inevitable'){
      G.treeProgress += dt/14; // roots complete ~14s after commitment is deep enough
      if (G.treeProgress>=1) startEnding(ult);
    } else if (ult.trigger==='armed' && !G.supernovaArmed){
      G.supernovaArmed = true;
      $('btn-supernova').classList.remove('hidden');
      banner('supernova armed — fire it when you choose');
    }
    // chosen (nullify) is injected into level-up offers by rollOffers
  }
}
function startEnding(ult){
  if (G.ending || G.ended) return;
  G.ending = { ult, t:0 };
  $('screen-levelup').classList.add('hidden'); G.levelup=false;
  $('btn-supernova').classList.add('hidden');
}
function endRun(ult){
  if (G.ended) return; G.ended = true;
  store.del('save');
  codex.runs++;
  if (ult) codex.endings[ult.id] = (codex.endings[ult.id]||0)+1;
  // cursed observed payoff recorded after the run (spec §5)
  for (const pick of G.picks){
    const def = findDef(pick.id);
    if (def?.rarity==='cursed') codex.cursed[def.id] = { lvl:pick.lvl, note:def.secret(pick.lvl).note };
  }
  const score = Math.round(G.kills*10 + G.t*5 + G.level*50) * (ult?2:1);
  if (!codex.best || score>codex.best.score) codex.best = { score, time:Math.round(G.t), ending:ult?ult.id:'segfault' };
  store.set('codex', codex);
  $('end-title').textContent = ult ? `${ult.glyph} ${ult.name} — ${ult.ending}` : 'segmentation fault (core dumped)';
  const pts = elementPoints();
  $('crashdump').textContent =
`exit code: ${ult?0:139}
ending: ${ult?ult.name+' ('+ult.trigger+')':'firewall breached'}
time: ${fmtTime(G.t)}   level: ${G.level}   kills: ${G.kills}
score: ${score}${ult?' (win-state ×2)':''}
orbs: ${Object.entries(G.orbsOwned).map(([id,l])=>`${findDef(id).name} lv${l}`).join(', ')}
passives: ${G.picks.map(p=>`${findDef(p.id).name} lv${p.lvl}`).join(', ')||'none'}
elements: ${Object.entries(pts).filter(([,v])=>v>0).map(([k,v])=>`${ELEMENTS[k].glyph}${v}`).join(' ')}
sets: ${Object.keys(G.setsActive).join(', ')||'none'}`;
  show('screen-end'); $('hud').classList.add('hidden');
}

// ---------- save / resume ----------
function saveRun(){
  if (!G || G.ended) return;
  const { enemies, balls, particles, texts, glyphs, ducks, boss, ...rest } = G;
  store.set('save', { ...rest,
    enemies: enemies.filter(e=>!e.boss).slice(0,80).map(e=>({ defId:e.def.id, affinity:e.affinity,
      x:e.x, y:e.y, hp:e.hp, maxHp:e.maxHp, elite:e.elite, name:e.name })) });
}
function loadSave(){
  const s = store.get('save', null); if (!s) return null;
  s.enemies = (s.enemies||[]).map(e=>{ const def=ENEMIES.find(d=>d.id===e.defId)||ENEMIES[0];
    return { def, affinity:e.affinity, x:e.x, y:e.y, hp:e.hp, maxHp:e.maxHp, r:def.radius*(e.elite?1.5:1),
      speed:def.speed, dmg:def.dmg, xp:def.xp, affixes:[], burn:0,burnDps:0,venom:0,venomDps:0,
      slow:0,slowPct:0,chew:0,elite:e.elite,name:e.name,armor:0,flash:0 }; });
  return s;
}

// ---------- update ----------
function update(dt){
  if (!G || G.paused || G.levelup || G.ended) return;
  if (G.ending){
    G.ending.t += dt;
    if (G.ending.t > 3.6) endRun(G.ending.ult);
    return;
  }
  G.t += dt;
  const e = effStats();
  // phases
  while (G.phaseIdx < PHASES.length-1 && G.t >= PHASES[G.phaseIdx+1].at){
    G.phaseIdx++;
    if (PHASES[G.phaseIdx].banner) banner(PHASES[G.phaseIdx].banner);
  }
  if (!G.bossSpawned && G.t >= BOSS.at){ G.bossSpawned = true; spawnBoss(); }
  // spawning: continuous pressure + pulses
  G.spawnTimer -= dt;
  // faster pressure (oz playtest): ~40% shorter interval, pulses earlier
  const interval = clamp(0.82 - G.t/300, 0.24, 0.82) / tuning.spawnRate;
  if (G.spawnTimer<=0 && G.enemies.length<140){
    G.spawnTimer = interval;
    spawnEnemy();
    if (G.t>45 && Math.random()<0.4) spawnEnemy();
    if (G.t>110 && Math.random()<0.35) spawnEnemy();
    if (G.t>185 && Math.random()<0.3) spawnEnemy();
  }
  G.eliteTimer -= dt;
  if (G.eliteTimer<=0){ G.eliteTimer = rand(38,52); spawnEnemy({elite:true}); }
  // zero-day window
  const zd = G.zeroDay;
  if (zd.active>0){
    zd.active -= dt;
    if (zd.active<=0){
      const payout = choice(['repair','freeze','shower']);
      if (payout==='repair'){ G.fw = clamp(G.fw + 18 + zd.meter*2, 0, G.fwMax); banner(`zero-day payout: firewall repaired (+${Math.round(18+zd.meter*2)})`); }
      if (payout==='freeze'){ G.freezeUntil = G.t+4; banner('zero-day payout: horde frozen 4s'); }
      if (payout==='shower'){ for(let i=0;i<14;i++) setTimeout(()=>{ if(G&&!G.ended) fireOrb(findDef(choice(Object.keys(G.orbsOwned))), rand(30,W-30), launcherY(), true); }, i*70);
        banner('zero-day payout: orb shower'); }
      zd.meter = 0; zd.next = G.t + rand(42,60);
    }
  } else if (G.t >= zd.next){ zd.active = 8; zd.x = rand(0.2,0.8); zd.meter = 0; banner('zero-day window: feed the lit slot'); }
  // orb offline curse
  if (S.orbOffline){
    G.offlineTimer -= dt;
    if (G.offlineTimer<=0){ G.offlineTimer = 30; G.offlineOrb = choice(Object.keys(G.orbsOwned)); G.offlineUntil = G.t+5;
      banner(`${findDef(G.offlineOrb).name} offline (curse)`); }
  }
  // firing: stream is sum of per-orb cooldown timers
  for (const [id] of Object.entries(G.orbsOwned)){
    G.orbTimers[id] = (G.orbTimers[id]||0) - dt;
    if (G.orbTimers[id]<=0){
      const def = findDef(id);
      G.orbTimers[id] = def.cooldown * e.cdMul;
      if (!(G.offlineOrb===id && G.t<G.offlineUntil))
        fireOrb(def, G.launcherX*W, launcherY());
    }
  }
  if (S.echo){ G.echoTimer-=dt; if(G.echoTimer<=0){ G.echoTimer=4;
    fireOrb(findDef(choice(Object.keys(G.orbsOwned))), G.launcherX*W+44, launcherY(), true); } }
  if (S.daemon){ G.daemonTimer-=dt; if(G.daemonTimer<=0){ G.daemonTimer=1.2;
    const a=G.t*0.7; fireOrb(findDef('nullshard'), W/2+Math.cos(a)*W*0.32, H*0.42+Math.sin(a)*70, true); } }
  // ducks (secret line): wander and peck; tier 4 = giant duck demolition
  const duckLvl = S.ducks||0;
  while (G.ducks.length < Math.min(duckLvl,3))
    G.ducks.push({x:rand(40,W-40), y:rand(H*0.4,H*0.7), vx:rand(-40,40), vy:rand(-30,30), peck:0});
  for (const d of G.ducks){
    d.x+=d.vx*dt; d.y+=d.vy*dt;
    if (d.x<24||d.x>W-24) d.vx*=-1; if (d.y<firewallY()+40||d.y>H-40) d.vy*=-1;
    d.peck-=dt;
    if (d.peck<=0){ d.peck=0.5;
      for (const en of G.enemies) if (!en.dead && Math.hypot(en.x-d.x,en.y-d.y)<46)
        damageEnemy(en, 7*e.dmgMul, 'neutral');
    }
  }
  if (duckLvl>=4 && !G.giantDuckDone){
    G.giantDuckDone = true; banner('???');
    for (const en of G.enemies) if (!en.boss) damageEnemy(en, 400, 'neutral');
    G.shake = settings.reduced?0:8;
  }
  // balls
  for (const b of G.balls){
    b.life -= dt;
    // pachinko fall (oz playtest): strong gravity, balls tend to the bottom.
    // boomerang return is exempt so its homing still beats gravity.
    if (!b.returning) b.vy += tuning.gravity*dt;
    const sp = Math.hypot(b.vx,b.vy), maxSp = b.def.speed*1.45;
    if (sp>maxSp){ b.vx*=maxSp/sp; b.vy*=maxSp/sp; }
    b.x += b.vx*dt; b.y += b.vy*dt;
    if (!settings.reduced){ b.trail.push({x:b.x,y:b.y}); if(b.trail.length>7) b.trail.shift(); }
    if (b.x<b.r){ b.x=b.r; b.vx=Math.abs(b.vx)*0.7; }
    if (b.x>W-b.r){ b.x=W-b.r; b.vx=-Math.abs(b.vx)*0.7; }
    if (b.y<b.r+70){ b.y=b.r+70; b.vy=Math.abs(b.vy)*tuning.restitution; }
    if (b.def.tags.behavior==='boomerang' && !b.returning && b.y>H-60) b.returning=true;
    if (b.returning){
      const tx=G.launcherX*W, ty=launcherY(), dx=tx-b.x, dy=ty-b.y, d=Math.hypot(dx,dy)||1;
      b.vx += dx/d*1150*dt; b.vy += dy/d*1150*dt;
      if (d<26) b.life=0;
    }
    if (b.y > H-8){
      if (zd.active>0 && Math.abs(b.x - zd.x*W) < 44){ zd.meter++; burst(b.x, H-30, 'neutral', 6); }
      if (b.def.tags.behavior!=='boomerang') b.life = 0;
    }
    // glyph runes (boss mechanic)
    for (const gl of G.glyphs){
      if (Math.hypot(b.x-gl.x,b.y-gl.y) < b.r+gl.r){
        gl.hp--; burst(gl.x,gl.y,'shield',10);
        if (gl.hp<=0){ gl.dead=true;
          if (G.boss){ G.boss.vulnUntil = G.t+7; banner('captcha cracked: boss vulnerable 7s'); } }
        if (b.def.tags.behavior==='bounce'){ b.vy=-Math.abs(b.vy)*tuning.restitution; }
      }
    }
    for (const en of G.enemies){
      if (en.dead) continue;
      const d = Math.hypot(b.x-en.x, b.y-en.y);
      if (d < b.r+en.r){
        const last = b.hitCd.get(en)||0;
        if (G.t-last < 0.22) continue;
        b.hitCd.set(en, G.t);
        const def = b.def;
        damageEnemy(en, b.dmg*e.dmgMul*tuning.orbDamage, def.tags.element,
          { crit:b.crit, vampirePct:def.vampirePct||0 });
        if (def.tags.effect==='burn'){ en.burn=def.burnTime; en.burnDps=Math.max(en.burnDps, def.burnDps*e.burnMul); }
        if (def.tags.effect==='venom'){ en.venom=def.venomTime; en.venomDps=Math.max(en.venomDps, def.venomDps); }
        if (def.tags.effect==='root-slow'){ en.slow=def.slowTime*S.rootMul; en.slowPct=Math.max(en.slowPct, clamp(def.slowPct*S.rootMul,0,0.85)); }
        if (def.tags.effect==='armor') G.armor = clamp(G.armor + def.armorPerHit, 0, S.armorCap);
        if (def.tags.behavior==='bounce'){
          // low restitution: deflect and keep falling, rarely back up
          const nx=(b.x-en.x)/(d||1), ny=(b.y-en.y)/(d||1), s2=Math.hypot(b.vx,b.vy);
          b.vx = nx*s2*tuning.restitution;
          b.vy = ny*s2*tuning.restitution + 60; // downward bias, pachinko-style
          b.hitsLeft--;
        }
        if (b.hitsLeft<=0){ b.life=0; break; }
      }
    }
  }
  G.balls = G.balls.filter(b=>b.life>0);
  G.glyphs = G.glyphs.filter(g=>!g.dead);
  // boss glyphs orbit
  if (G.boss && !G.boss.dead){
    G.boss.glyphTimer -= dt;
    if (G.t>=G.boss.vulnUntil && G.glyphs.length<3 && G.boss.glyphTimer<=0){
      G.boss.glyphTimer = 1.2;
      G.glyphs.push({x:G.boss.x+rand(-120,120), y:rand(H*0.35,H*0.6), r:17, hp:2, glyph:choice(['7','∅','木','🜂','⬡','☠'])});
    }
  }
  // enemies
  const frozen = G.t < G.freezeUntil;
  for (const en of G.enemies){
    if (en.dead) continue;
    en.flash = Math.max(0, en.flash-dt);
    if (en.burn>0){ en.burn-=dt;
      const wild = pairSynergyActive().length && en.slow>0 ? 2 : 1;
      en.hp -= en.burnDps*wild*dt;
      if (S.burnSpread && Math.random()<dt*1.5)
        for (const o of G.enemies) if(o!==en&&!o.dead&&Math.hypot(o.x-en.x,o.y-en.y)<60){ o.burn=Math.max(o.burn,1.5); o.burnDps=Math.max(o.burnDps,en.burnDps*0.7); }
      if (en.hp<=0){ killEnemy(en,'fire'); continue; }
    }
    if (en.venom>0){ en.venom-=dt; en.hp -= en.venomDps*dt; // poison bypasses armor
      if (en.hp<=0){ killEnemy(en,'poison'); continue; } }
    const regen = en.affixes.find(a=>a.regen);
    if (regen) en.hp = Math.min(en.maxHp, en.hp + regen.regen*dt);
    en.slow = Math.max(0, en.slow-dt); if (en.slow===0) en.slowPct=0;
    const speedMul = (frozen?0:1) * (1-en.slowPct) * S.hordeSpeedMul * tuning.enemySpeed;
    const targetY = firewallY() - en.r + 6;
    en.kbVy = en.kbVy||0; en.stun = Math.max(0,(en.stun||0)-dt);
    if (en.kbVy > 0){
      // knocked back down-field after impact; friction bleeds the shove off
      en.y += en.kbVy*dt;
      en.kbVy = Math.max(0, en.kbVy - 650*dt);
    } else if (en.stun > 0){
      // brief stun/re-approach beat: pile reads as repeated impacts
    } else if (en.y > targetY){
      en.y -= en.speed*speedMul*dt;
      if (en.y <= targetY && !frozen){
        // impact: collide with the barricade, deal damage (armor first in
        // damageFirewall), get knocked back with weight by size
        en.y = targetY; G.impacts++;
        damageFirewall(en.dmg, en.affinity, en.x);
        burst(en.x, firewallY(), 'shield', en.boss?26:10);
        if (S.thorns>0) damageEnemy(en, S.thorns*e.dmgMul, 'shield');
        const vamp = en.affixes.find(a=>a.vampHeal);
        if (vamp) en.hp = Math.min(en.maxHp, en.hp + en.dmg*vamp.vampHeal);
        const mass = clamp(en.r/16, 0.7, 2.6); // brutes/boss shove less, runners fly
        en.kbVy = tuning.barricadeKnockback / mass;
        en.stun = tuning.barricadeStun * (en.boss?0.5:1);
        en.flash = Math.max(en.flash, 0.12);
      }
    } else en.y = targetY;
    // separation so the pile reads as a pile
    for (const o of G.enemies){
      if (o===en||o.dead) continue;
      const dx=en.x-o.x, dy=en.y-o.y, d=Math.hypot(dx,dy), min=en.r+o.r;
      if (d>0 && d<min){ en.x += dx/d*(min-d)*0.3; en.y += dy/d*(min-d)*0.15; }
    }
    en.x = clamp(en.x, en.r, W-en.r);
    en.y = Math.max(en.y, firewallY() - en.r + 6);
  }
  G.enemies = G.enemies.filter(en=>!en.dead);
  for (const p of G.particles){ p.life-=dt; if(p.kind==='spark'){ p.x+=p.vx*dt; p.y+=p.vy*dt; } }
  G.particles = G.particles.filter(p=>p.life>0);
  for (const t of G.texts){ t.life-=dt; t.y-=34*dt; }
  G.texts = G.texts.filter(t=>t.life>0);
  G.shake = Math.max(0, G.shake - dt*22);
  G.fwFlash = Math.max(0, (G.fwFlash||0) - dt);
  G.stillTime = Math.abs(G.launcherVX)<4 ? G.stillTime+dt : 0;
  if (S.armorRegen) G.armor = clamp(G.armor + S.armorRegen*dt, 0, S.armorCap);
  checkUltimates(dt);
  if (G.pendingLevelups>0 && !G.ending){ G.pendingLevelups--; openLevelup(); }
  G.saveTimer -= dt;
  if (G.saveTimer<=0){ G.saveTimer=5; saveRun(); }
  updateHud();
}

// ---------- render ----------
const canvas = $('game'), ctx = canvas.getContext('2d');
function resize(){
  const r = canvas.parentElement.getBoundingClientRect();
  const dpr = Math.min(2, devicePixelRatio||1);
  W = r.width; H = r.height;
  canvas.width = W*dpr; canvas.height = H*dpr;
  ctx.setTransform(dpr,0,0,dpr,0,0);
}
addEventListener('resize', resize);
function drawShape(shape,x,y,r,fill,stroke){
  ctx.beginPath();
  if (shape==='circle'||shape==='blob') ctx.arc(x,y,r,0,7);
  else if (shape==='triangle'){ ctx.moveTo(x,y-r); ctx.lineTo(x+r,y+r*0.8); ctx.lineTo(x-r,y+r*0.8); ctx.closePath(); }
  else if (shape==='leaf'){ ctx.moveTo(x,y-r); ctx.quadraticCurveTo(x+r,y,x,y+r); ctx.quadraticCurveTo(x-r,y,x,y-r); }
  else if (shape==='ring'){ ctx.arc(x,y,r,0,7); }
  else if (shape==='hexagon'||shape==='block'){
    const n = shape==='hexagon'?6:4;
    for(let i=0;i<n;i++){ const a=Math.PI/n + i*2*Math.PI/n;
      const px=x+Math.cos(a)*r, py=y+Math.sin(a)*r; i?ctx.lineTo(px,py):ctx.moveTo(px,py); }
    ctx.closePath();
  }
  else if (shape==='droplet'){ ctx.moveTo(x,y-r); ctx.quadraticCurveTo(x+r,y+r*0.4,x,y+r);
    ctx.quadraticCurveTo(x-r,y+r*0.4,x,y-r); }
  else if (shape==='dart'){ ctx.moveTo(x,y-r); ctx.lineTo(x+r*0.7,y+r); ctx.lineTo(x-r*0.7,y+r); ctx.closePath(); }
  else ctx.arc(x,y,r,0,7);
  if (fill){ ctx.fillStyle=fill; ctx.fill(); }
  if (stroke){ ctx.strokeStyle=stroke; ctx.lineWidth=2; ctx.stroke(); }
  if (shape==='ring' && stroke){ ctx.beginPath(); ctx.moveTo(x-r*0.7,y+r*0.7); ctx.lineTo(x+r*0.7,y-r*0.7);
    ctx.strokeStyle=stroke; ctx.stroke(); }
}
// cooldown indicators (oz playtest, Pachinko RPG style): each owned orb type
// sits above the firewall/back wall in a circle that fills as its cooldown
// progresses. shape + glyph + ring pattern, never color alone.
function drawCooldowns(){
  const ids = Object.keys(G.orbsOwned);
  if (!ids.length) return;
  const e = effStats();
  const r = ids.length<=5 ? 16 : ids.length<=7 ? 14 : 12;
  const gap = r*2 + 7;
  const totalW = ids.length*gap - 7;
  const startX = W/2 - totalW/2 + r;
  const cy = firewallY() - r - 7; // shelf just above the back wall
  ids.forEach((id,i)=>{
    const def = findDef(id), el = def.tags.element, col = elColor(el);
    const cx = startX + i*gap;
    const cdTotal = Math.max(0.05, def.cooldown * e.cdMul);
    const remaining = clamp(G.orbTimers[id]||0, 0, cdTotal);
    const frac = 1 - remaining/cdTotal;
    const offline = G.offlineOrb===id && G.t<G.offlineUntil;
    // backing disc so it reads over the field/launcher
    ctx.beginPath(); ctx.arc(cx,cy,r+3,0,7);
    ctx.fillStyle='rgba(10,14,20,0.82)'; ctx.fill();
    // empty ring: dashed pattern (the unfilled portion reads by pattern)
    ctx.beginPath(); ctx.arc(cx,cy,r,0,7);
    ctx.strokeStyle='rgba(215,227,244,0.35)'; ctx.lineWidth=3.5;
    ctx.setLineDash([3,4]); ctx.stroke(); ctx.setLineDash([]);
    // filled arc: solid, clockwise from top
    if (frac>0.01){
      ctx.beginPath(); ctx.arc(cx,cy,r,-Math.PI/2,-Math.PI/2+frac*Math.PI*2);
      ctx.strokeStyle=col; ctx.lineWidth=3.5; ctx.stroke();
    }
    // orb identity: element shape + glyph inside
    drawShape(ELEMENTS[el].shape, cx, cy, r*0.52, col, '#0a0e14');
    ctx.fillStyle='#0a0e14'; ctx.font=`bold ${Math.round(r*0.72)}px monospace`; ctx.textAlign='center';
    ctx.fillText(ELEMENTS[el].glyph, cx, cy+r*0.27);
    // level pips under the disc
    const lvl = G.orbsOwned[id];
    ctx.fillStyle='#d7e3f4'; ctx.font='8px monospace';
    ctx.fillText('▮'.repeat(Math.min(lvl,5)), cx, cy+r+11);
    if (offline){ // curse: crossed out, not just recolored
      ctx.strokeStyle='#ff7a59'; ctx.lineWidth=3;
      ctx.beginPath(); ctx.moveTo(cx-r,cy-r); ctx.lineTo(cx+r,cy+r);
      ctx.moveTo(cx+r,cy-r); ctx.lineTo(cx-r,cy+r); ctx.stroke();
    } else if (frac>=0.99){ // ready tick
      ctx.fillStyle='#ffd24d'; ctx.font=`bold ${Math.round(r*0.8)}px monospace`;
      ctx.fillText('✓', cx+r*0.75, cy-r*0.55);
    }
  });
}
function render(){
  ctx.fillStyle = '#0a0e14'; ctx.fillRect(0,0,W,H);
  // graph paper grid
  ctx.strokeStyle = 'rgba(89,216,255,0.07)'; ctx.lineWidth = 1;
  for (let x=0;x<W;x+=28){ ctx.beginPath(); ctx.moveTo(x,0); ctx.lineTo(x,H); ctx.stroke(); }
  for (let y=0;y<H;y+=28){ ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(W,y); ctx.stroke(); }
  if (!G){ drawIdle(); return; }
  ctx.save();
  if (G.shake>0 && !settings.reduced) ctx.translate(rand(-G.shake,G.shake), rand(-G.shake,G.shake));
  const pts = elementPoints();
  // world tree roots creeping (inevitable buildup visual)
  const treeP = G.ending?.ult.id==='worldtree' ? 1 : clamp((pts.wood||0)/ULTIMATES[1].points,0,1)*0.55 + G.treeProgress*0.45;
  if (treeP>0.05){
    ctx.strokeStyle = elColor('wood'); ctx.lineWidth = 2+treeP*5; ctx.globalAlpha = 0.5+treeP*0.5;
    for (let i=0;i<7;i++){
      const x = (i+0.5)*W/7;
      ctx.beginPath(); ctx.moveTo(x, H);
      ctx.quadraticCurveTo(x+Math.sin(i*7)*30, H-(H*0.75)*treeP*0.6, x+Math.sin(i*3)*18, H-(H*0.8)*treeP);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  // zero-day slot
  const zd = G.zeroDay;
  if (zd.active>0){
    const sx = zd.x*W;
    ctx.strokeStyle = '#ffd24d'; ctx.lineWidth = 3; ctx.setLineDash([8,6]);
    ctx.strokeRect(sx-44, H-58, 88, 40); ctx.setLineDash([]);
    ctx.fillStyle = '#ffd24d'; ctx.font = 'bold 15px monospace'; ctx.textAlign='center';
    ctx.fillText(`0day ×${zd.meter} ${Math.ceil(zd.active)}s`, sx, H-32);
  }
  // firewall: sigil ward, thickness/plating/spikes/flames = defense visual delta
  const fwHit = (G.fwFlash||0) > 0;
  const fy = firewallY() + (fwHit && settings.shake && !settings.reduced
    ? Math.sin(G.t*90)*2.5*(G.fwFlash/0.28) : 0);
  const plating = G.picks.filter(p=>p.id==='plating').reduce((a,p)=>a+p.lvl,0);
  ctx.fillStyle = fwHit ? '#ff3b30' : elColor('shield');
  ctx.fillRect(0, fy, W, 5 + plating*2 + (G.armor>0?3:0));
  if (fwHit){ // red flash + diagonal hatch + impact burst glyph: not color alone
    ctx.strokeStyle = 'rgba(255,59,48,0.9)'; ctx.lineWidth = 2;
    for (let x=-20;x<W;x+=16){ ctx.beginPath(); ctx.moveTo(x,fy+16); ctx.lineTo(x+10,fy-4); ctx.stroke(); }
    ctx.fillStyle = '#ff3b30'; ctx.font = 'bold 20px monospace'; ctx.textAlign='center';
    ctx.fillText('✸', G.fwImpactX||W/2, fy-8);
  }
  ctx.font = '13px monospace'; ctx.textAlign='center';
  for (let x=18;x<W;x+=36) ctx.fillText('⬡', x, fy+22);
  if (S.thorns>0){ ctx.fillStyle = elColor('wood');
    for (let x=12;x<W;x+=24){ ctx.beginPath(); ctx.moveTo(x,fy); ctx.lineTo(x+6,fy-14); ctx.lineTo(x+12,fy); ctx.fill(); } }
  if (G.setsActive.kindling || S.burnMul>1){ ctx.fillStyle = elColor('fire');
    for (let x=10;x<W;x+=30) drawShape('triangle', x, fy-8, 7, elColor('fire')); }
  if (G.setsActive.masterofnone){
    const els = Object.keys(pts).filter(k=>pts[k]>0);
    els.forEach((el,i)=>{ ctx.fillStyle=elColor(el);
      ctx.fillRect(W/2-els.length*9+i*18, fy+28, 14, 6); });
  }
  // cursed cracks
  if (G.picks.some(p=>findDef(p.id)?.rarity==='cursed')){
    ctx.strokeStyle = 'rgba(255,122,217,0.5)'; ctx.lineWidth = 1.5;
    for (let i=0;i<6;i++){ ctx.beginPath(); let x=(i+0.5)*W/6, y=70;
      ctx.moveTo(x,y); for(let j=0;j<5;j++){ x+=rand(-14,14); y+=44; ctx.lineTo(x,y); } ctx.stroke(); }
  }
  // glyph runes
  for (const gl of G.glyphs){
    drawShape('hexagon', gl.x, gl.y, gl.r, '#16202f', '#ffd24d');
    ctx.fillStyle = '#ffd24d'; ctx.font='bold 16px monospace'; ctx.textAlign='center';
    ctx.fillText(gl.glyph, gl.x, gl.y+6);
  }
  // enemies: shape by base type, badge glyph by affinity, affix glyphs above
  for (const en of G.enemies){
    const col = elColor(en.affinity);
    drawShape(en.def.shape, en.x, en.y, en.r, en.flash>0?'#ffffff':'#1b2739', col);
    ctx.fillStyle = col; ctx.font = `bold ${Math.max(12,en.r)}px monospace`; ctx.textAlign='center';
    ctx.fillText(ELEMENTS[en.affinity].glyph, en.x, en.y+en.r*0.4);
    if (en.affixes.length){ ctx.fillStyle='#ffd24d'; ctx.font='12px monospace';
      ctx.fillText(en.affixes.map(a=>a.glyph).join(''), en.x, en.y-en.r-14); }
    if (en.burn>0) drawShape('triangle', en.x-en.r, en.y-en.r, 6, elColor('fire'));
    if (en.venom>0) drawShape('droplet', en.x+en.r, en.y-en.r, 6, elColor('poison'));
    if (en.slow>0){ ctx.strokeStyle=elColor('wood'); ctx.lineWidth=2;
      ctx.beginPath(); ctx.moveTo(en.x-en.r,en.y+en.r); ctx.lineTo(en.x,en.y+en.r+10);
      ctx.lineTo(en.x+en.r,en.y+en.r); ctx.stroke(); }
    if (en.armor>0){ ctx.strokeStyle='#cfd8e6'; ctx.setLineDash([4,4]);
      ctx.beginPath(); ctx.arc(en.x,en.y,en.r+4,0,7); ctx.stroke(); ctx.setLineDash([]); }
    if (en.elite || en.hp<en.maxHp){
      const w = en.r*2, frac = clamp(en.hp/en.maxHp,0,1);
      ctx.fillStyle='#0d1420'; ctx.fillRect(en.x-w/2, en.y-en.r-9, w, 5);
      ctx.fillStyle = en.elite?'#ffd24d':'#d7e3f4'; ctx.fillRect(en.x-w/2, en.y-en.r-9, w*frac, 5);
      if (en.name){ ctx.fillStyle='#ffd24d'; ctx.font='bold 12px monospace';
        ctx.fillText(en.boss?`${en.name} ${G.t<en.vulnUntil?'— vulnerable!':'— shielded'}`:en.name, en.x, en.y-en.r-24); }
    }
  }
  // ducks
  for (const d of G.ducks){
    ctx.font='24px monospace'; ctx.textAlign='center'; ctx.fillText('🦆', d.x, d.y);
  }
  if (G.giantDuckDone && G.t<999 && false) {}
  // balls: shape+color by element, trail by behavior
  for (const b of G.balls){
    const el = b.def.tags.element, col = elColor(el);
    if (b.trail.length>1){ ctx.strokeStyle=col; ctx.globalAlpha=0.4; ctx.lineWidth=2;
      ctx.beginPath(); b.trail.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y)); ctx.stroke(); ctx.globalAlpha=1; }
    ctx.globalAlpha = b.ghost?0.55:1;
    drawShape(ELEMENTS[el].shape, b.x, b.y, b.r, col, '#0a0e14');
    if (b.crit){ ctx.fillStyle='#ffd24d'; ctx.font='bold 14px monospace'; ctx.textAlign='center';
      ctx.fillText('★', b.x, b.y-b.r-4); }
    ctx.globalAlpha=1;
  }
  // particles / tethers
  for (const p of G.particles){
    if (p.kind==='tether'){ ctx.strokeStyle=elColor('poison'); ctx.globalAlpha=p.life/p.max;
      ctx.beginPath(); ctx.moveTo(p.x,p.y); ctx.lineTo(p.x, firewallY()); ctx.stroke(); ctx.globalAlpha=1; }
    else { ctx.fillStyle=elColor(p.element); ctx.globalAlpha=p.life/p.max;
      ctx.fillRect(p.x-2,p.y-2,4,4); ctx.globalAlpha=1; }
  }
  // launcher + summoning ring + passive glyph orbit (visual delta)
  const lx = G.launcherX*W, ly = launcherY();
  ctx.strokeStyle = elColor('void'); ctx.lineWidth=2;
  ctx.beginPath(); ctx.arc(lx,ly,30,0,7); ctx.stroke();
  ctx.beginPath(); ctx.arc(lx,ly,38,0,7); ctx.strokeStyle='rgba(89,216,255,.35)'; ctx.stroke();
  for (let i=0;i<6;i++){ const a=i*Math.PI/3 + (settings.reduced?0:G.t*0.4);
    ctx.fillStyle=elColor('void'); ctx.font='11px monospace'; ctx.textAlign='center';
    ctx.fillText('∅', lx+Math.cos(a)*38, ly+Math.sin(a)*38+4); }
  drawShape('triangle', lx, ly+8, 16, '#d7e3f4', elColor('fire'));
  ctx.fillStyle='#0a0e14'; ctx.font='bold 13px monospace'; ctx.fillText('▼', lx, ly+14);
  const glyphs = [];
  if (G.picks.some(p=>p.id==='sudo')) glyphs.push('#');
  if (S.luck>0) glyphs.push('✦'.repeat(Math.min(3,Math.ceil(S.luck/3))));
  if (S.echo) glyphs.push('∅echo');
  if (S.daemon) glyphs.push('daemon');
  if (S.checksum) glyphs.push(`★${G.fireCount%11}/11`);
  ctx.fillStyle='#8494ab'; ctx.font='12px monospace';
  glyphs.forEach((g,i)=>ctx.fillText(g, lx, ly-48-i*15));
  if (S.stillness && G.stillTime>0.3){
    ctx.strokeStyle=elColor('wood'); ctx.lineWidth=3;
    for (let i=-1;i<=1;i++){ ctx.beginPath(); ctx.moveTo(lx+i*14,ly+20);
      ctx.lineTo(lx+i*22, ly+20+clamp(G.stillTime*14,0,54)); ctx.stroke(); }
    ctx.fillStyle=elColor('shield'); ctx.font='12px monospace';
    ctx.fillText(`block ${'▮'.repeat(Math.round(clamp(G.stillTime/4,0,1)*5))}`, lx, ly+92);
  }
  if (S.daemon){ const a=G.t*0.7, dx=W/2+Math.cos(a)*W*0.32, dy=H*0.42+Math.sin(a)*70;
    drawShape('ring', dx, dy, 13, elColor('void'), '#0a0e14'); }
  drawCooldowns();
  // anomalous glitch tear
  if (G.picks.some(p=>findDef(p.id)?.rarity==='anomalous') && !settings.reduced){
    ctx.fillStyle='rgba(255,122,89,0.12)';
    for (let i=0;i<4;i++) ctx.fillRect(rand(0,W), rand(0,H), rand(20,90), 3);
  }
  // damage numbers
  ctx.textAlign='center';
  for (const t of G.texts){ ctx.fillStyle=t.color; ctx.globalAlpha=clamp(t.life/0.8,0,1);
    ctx.font=`bold ${t.big?20:13}px monospace`; ctx.fillText(t.str,t.x,t.y); ctx.globalAlpha=1; }
  // ending sequences: parameterized by ultimate element/trigger
  if (G.ending){
    const { ult, t } = G.ending, k = clamp(t/3.2,0,1);
    if (ult.id==='nullify'){
      ctx.fillStyle=`rgba(0,0,0,${k})`; ctx.fillRect(0,0,W,H);
      ctx.fillStyle='#d7e3f4'; ctx.font=`${40+k*120}px monospace`; ctx.textAlign='center';
      ctx.fillText('∅', W/2, H/2);
    } else if (ult.id==='supernova'){
      const r = k*Math.max(W,H);
      const grad = ctx.createRadialGradient(lx,ly,0,lx,ly,r);
      grad.addColorStop(0,'rgba(255,255,240,0.98)'); grad.addColorStop(0.5,'rgba(255,180,84,0.85)');
      grad.addColorStop(1,'rgba(255,92,57,0)');
      ctx.fillStyle=grad; ctx.beginPath(); ctx.arc(lx,ly,r,0,7); ctx.fill();
      ctx.fillStyle='#0a0e14'; ctx.font='bold 34px monospace'; ctx.textAlign='center';
      if (k>0.55) ctx.fillText('🜂', W/2, H/2);
    } else if (ult.id==='worldtree'){
      ctx.fillStyle=`rgba(20,40,24,${k*0.75})`; ctx.fillRect(0,0,W,H);
      ctx.strokeStyle=elColor('wood'); ctx.lineWidth=10+k*26;
      ctx.beginPath(); ctx.moveTo(W/2,H); ctx.lineTo(W/2,H*(1-k*0.85)); ctx.stroke();
      ctx.fillStyle=elColor('wood'); ctx.font='bold 44px monospace'; ctx.textAlign='center';
      if (k>0.5) ctx.fillText('木', W/2, H*0.3);
    }
    if (k>0.6){ ctx.fillStyle='#d7e3f4'; ctx.font='bold 20px monospace'; ctx.textAlign='center';
      ctx.fillText(ult.ending, W/2, H*0.72); }
  }
  ctx.restore();
  // scanlines (static, reduced-motion safe)
  if (!settings.reduced){
    ctx.fillStyle='rgba(0,0,0,0.14)';
    for (let y=0;y<H;y+=4) ctx.fillRect(0,y,W,1);
  }
}
function drawIdle(){
  ctx.fillStyle='#8494ab'; ctx.font='15px monospace'; ctx.textAlign='center';
  ctx.fillText('∅', W/2, H/2);
}

// ---------- ui ----------
const SCREENS = ['screen-start','screen-levelup','screen-pause','screen-end','screen-codex','screen-settings','screen-tuning'];
let backTo = 'screen-start';
function show(id){
  for (const s of SCREENS) $(s).classList.toggle('hidden', s!==id);
  if (id) backTo = id==='screen-settings'||id==='screen-codex'||id==='screen-tuning' ? backTo : id;
}
function hideScreens(){ for (const s of SCREENS) $(s).classList.add('hidden'); }
function updateHud(){
  if (!G) return;
  $('timer').textContent = fmtTime(G.t);
  $('phase').textContent = PHASES[G.phaseIdx].name;
  $('xpfill').style.width = clamp(G.xp/G.xpNext*100,0,100)+'%';
  $('xplabel').textContent = `lv ${G.level}`;
  $('fwfill').style.width = clamp(G.fw/G.fwMax*100,0,100)+'%';
  $('armorfill').style.width = clamp(G.armor/Math.max(1,S.armorCap)*100,0,100)+'%';
  $('fwlabel').textContent = `⬡ firewall ${Math.ceil(G.fw)}/${Math.round(G.fwMax)} · armor ${Math.floor(G.armor)}`;
  $('kills').textContent = `kills ${G.kills}`;
  const fams = familiesTouched();
  if (fams.size>=2){
    $('families').classList.remove('hidden');
    $('families').textContent = `families ${[...fams].map(f=>FAMILIES[f].glyph).join(' ')} ${fams.size}/${familyCap()}`;
  }
  const curseIcons = G.picks.flatMap(p=>(p.curses||[]).map(()=>'☠'));
  $('curses').textContent = curseIcons.length ? `curses ${curseIcons.join('')}` : '';
  $('setbonus').textContent = Object.entries(G.setsActive)
    .map(([id,tier])=>`${SET_BONUSES.find(s=>s.id===id).name.split(' (')[0]}${tier>=2?'★':''}`).join(' · ');
}
// full build view lives in the pause menu (oz round 2): the play field shows
// upgrades only through their visible effects + the orb cooldown shelf.
function renderPauseBuild(){
  if (!G) return;
  const tagLine = d => [d.rarity, d.family?FAMILIES[d.family].name:'generic',
    `${ELEMENTS[d.tags.element].glyph} ${d.tags.element}`,
    d.tags.behavior, d.tags.effect, d.tags.trigger, d.tags.scaling, d.tags.defense]
    .filter(Boolean).join(' · ');
  const orbs = Object.entries(G.orbsOwned).map(([id,lvl])=>{
    const d=findDef(id);
    return `<li>${ELEMENTS[d.tags.element].glyph} <b>${d.name}</b> lv${lvl}
      <div class="dim">${tagLine(d)} · dmg ${d.dmg} · cooldown ${d.cooldown}s</div></li>`;
  }).join('') || '<li class="dim">none</li>';
  const passives = G.picks.map(pick=>{
    const d=findDef(pick.id);
    let extra = '';
    if (d.rarity==='cursed') extra = d.negatives(pick.lvl).map(n=>`<div class="curse">☠ ${n}</div>`).join('');
    if (pick.curses?.length) extra += pick.curses.map(cid=>{
      const c=(d.cursePool||[]).find(x=>x.id===cid);
      return c?`<div class="curse">☠ ${c.text}</div>`:'';
    }).join('');
    return `<li>${ELEMENTS[d.tags.element].glyph} <b>${d.name}</b> lv${pick.lvl}
      <div class="dim">${tagLine(d)}</div><div>${d.desc}</div>${extra}</li>`;
  }).join('') || '<li class="dim">none yet — level up and pick</li>';
  const fams = familiesTouched();
  const famLine = fams.size
    ? [...fams].map(f=>`${FAMILIES[f].glyph} ${FAMILIES[f].name}`).join(' · ') + ` (${fams.size}/${familyCap()})`
    : 'none yet';
  const pts = elementPoints();
  const ptsLine = Object.entries(pts).filter(([,v])=>v>0)
    .map(([el,v])=>`${ELEMENTS[el].glyph} ${el} ${v}`).join(' · ') || 'none yet';
  const sets = SET_BONUSES.map(set=>{
    const tier = G.setsActive[set.id]||0;
    return `<li class="${tier?'':'dim'}">${tier
      ? `<b>${set.name}</b>${tier>=2?' (evolved ★)':''} — ${set.desc}`
      : '??? undiscovered set bonus'}</li>`;
  }).join('');
  const pairs = pairSynergyActive().map(syn=>
    `<li><b>${syn.name}</b> — ${syn.desc}</li>`).join('');
  const curseLines = G.picks.flatMap(pick=>{
    const d=findDef(pick.id), out=[];
    if (d.rarity==='cursed') out.push(...d.negatives(pick.lvl).map(n=>`${d.name}: ${n}`));
    for (const cid of pick.curses||[]){
      const c=(d.cursePool||[]).find(x=>x.id===cid);
      if (c) out.push(`${d.name}: ${c.text}`);
    }
    return out;
  });
  $('pause-build').innerHTML = `
    <div><h3>orbs (${Object.keys(G.orbsOwned).length}/${orbSlotCap()} slots)</h3><ul>${orbs}</ul></div>
    <div><h3>passives (${G.picks.length}/${passiveSlotCap()} slots)</h3><ul>${passives}</ul></div>
    <div><h3>families</h3><div>${famLine}</div>
      <h3 style="margin-top:10px">element points</h3><div>${ptsLine}</div></div>
    <div><h3>set bonuses</h3><ul>${sets}${pairs}</ul></div>
    <div><h3>curses</h3>${curseLines.length
      ? `<ul>${curseLines.map(c=>`<li class="curse">☠ ${c}</li>`).join('')}</ul>`
      : '<div class="dim">none. clean build.</div>'}</div>`;
}
function cardHtml(offer){
  if (offer.ultimate){
    const u = offer.ultimate;
    return `<div class="cname">${u.glyph} ${u.name}</div>
      <div class="ctags">ultimate · ${u.element} · ${u.trigger} · <span class="pips">${'◆'.repeat(8)}</span></div>
      <div>${u.desc}</div><div class="curse">taking this ends the run.</div>`;
  }
  const d = offer.def;
  const ownedLvl = d.kind==='orb' ? (G.orbsOwned[d.id]||0) : (G.picks.find(p=>p.id===d.id)?.lvl||0);
  const tags = [d.kind, d.rarity, d.family?FAMILIES[d.family].name:'generic',
    `${ELEMENTS[d.tags.element].glyph} ${d.tags.element}`,
    d.tags.behavior, d.tags.effect, d.tags.trigger, d.tags.scaling, d.tags.defense].filter(Boolean).join(' · ');
  let body = '';
  if (d.rarity==='cursed'){
    const nextLvl = ownedLvl+1;
    body = `<div>${d.desc}</div>` + d.negatives(nextLvl).map(n=>`<div class="curse">${n}</div>`).join('');
  } else {
    body = `<div>${d.desc}</div>`;
    if (d.kind==='orb') body += `<div class="ctags">dmg ${d.dmg} · cooldown ${d.cooldown}s${ownedLvl?' · level up: +35% dmg':''}</div>`;
  }
  if (offer.curses) body += offer.curses.map(c=>`<div class="curse">☠ ${c.text}</div>`).join('');
  const pips = d.rarity==='cursed' ? '☠☠☠' : '◆'.repeat(RARITY_PIPS[d.rarity]) + '◇'.repeat(Math.max(0,6-RARITY_PIPS[d.rarity]));
  return `<div class="cname">${ELEMENTS[d.tags.element].glyph} ${d.name}${ownedLvl?` lv${ownedLvl}→${ownedLvl+1}`:''}</div>
    <div class="ctags">${tags} · <span class="pips">${pips}</span></div>${body}`;
}
function openLevelup(){
  G.levelup = true;
  $('levelup-title').textContent = `level ${G.level} — pick 1`;
  renderOffers(rollOffers(3));
  show('screen-levelup');
}
function renderOffers(offers){
  const box = $('cards'); box.innerHTML = '';
  for (const offer of offers){
    const btn = document.createElement('button');
    btn.className = 'card r-' + (offer.ultimate ? 'ultimate' : offer.def.rarity);
    btn.innerHTML = cardHtml(offer);
    btn.onclick = () => {
      applyOffer(offer);
      G.levelup = false; hideScreens();
      if (G.pendingLevelups>0){ G.pendingLevelups--; openLevelup(); }
    };
    box.appendChild(btn);
  }
  $('btn-reroll').textContent = `↻ reroll (${G.rerolls})`;
  $('btn-reroll').disabled = G.rerolls<=0;
  $('btn-skip').textContent = S.noRepair ? 'skip (repair disabled by curse)' : 'skip → repair firewall +18%';
}
$('btn-reroll').onclick = () => { if (G.rerolls>0){ G.rerolls--; renderOffers(rollOffers(3)); } };
$('btn-skip').onclick = () => {
  if (!S.noRepair) G.fw = clamp(G.fw + G.fwMax*0.18, 0, G.fwMax);
  G.levelup = false; hideScreens();
  if (G.pendingLevelups>0){ G.pendingLevelups--; openLevelup(); }
};
function startGame(resume){
  newRun(resume);
  hideScreens(); $('hud').classList.remove('hidden');
  $('btn-supernova').classList.add('hidden');
  updateHud();
  banner(resume ? 'run resumed' : 'boot: hold the firewall');
}
$('btn-start').onclick = () => { store.del('save'); startGame(null); };
$('btn-resume').onclick = () => startGame(loadSave());
$('btn-again').onclick = () => startGame(null);
$('btn-end-home').onclick = () => { G=null; refreshStart(); show('screen-start'); };
$('btn-pause').onclick = pauseGame;
$('btn-unpause').onclick = () => { G.paused=false; hideScreens(); };
$('btn-quit').onclick = () => { saveRun(); G=null; $('hud').classList.add('hidden'); refreshStart(); show('screen-start'); };
function pauseGame(){
  if (!G || G.ended || G.levelup) return;
  G.paused = true; saveRun();
  $('pause-stats').textContent = `${fmtTime(G.t)} · level ${G.level} · kills ${G.kills} · firewall ${Math.ceil(G.fw)}/${Math.round(G.fwMax)} · armor ${Math.floor(G.armor)}`;
  renderPauseBuild();
  show('screen-pause');
}
$('btn-supernova').onclick = () => {
  if (G?.supernovaArmed) startEnding(ULTIMATES.find(u=>u.id==='supernova'));
};
document.addEventListener('visibilitychange', ()=>{ if (document.hidden && G && !G.ended){ saveRun(); if(!G.levelup) pauseGame(); } });
addEventListener('blur', ()=>{ if (G && !G.ended){ saveRun(); if(!G.levelup && !G.paused) pauseGame(); } });

// codex
function renderCodex(){
  const ult = ULTIMATES.map(u=>{
    const n = codex.endings[u.id]||0;
    return `<li class="${n?'':'locked'}">${n?`${u.glyph} <b>${u.name}</b> (${u.trigger}) ×${n} — ${u.ending}`:'??? undiscovered ending'}</li>`;
  }).join('');
  const sets = SET_BONUSES.map(s=>{
    const tier = codex.sets[s.id]||0;
    return `<li class="${tier?'':'locked'}">${tier?`<b>${s.name}</b>${tier>=2?' (evolved)':''} — ${s.desc}`:'??? undiscovered set bonus'}</li>`;
  }).join('');
  const cursed = Object.entries(codex.cursed).map(([id,v])=>
    `<li><b>${findDef(id).name}</b> lv${v.lvl} — ${v.note}</li>`).join('') || '<li class="locked">no cursed observations yet</li>';
  $('codex-body').innerHTML = `
    <div><h3>endings</h3><ul>${ult}</ul></div>
    <div><h3>set bonuses</h3><ul>${sets}</ul></div>
    <div><h3>cursed observations</h3><ul>${cursed}</ul></div>
    <div><h3>secret line</h3><ul><li class="${codex.secret?'':'locked'}">${codex.secret?`??? reached tier ${codex.secret}`:'???'}</li></ul></div>
    <div><h3>record</h3><ul><li>runs: ${codex.runs}</li>
    <li>best: ${codex.best?`${codex.best.score} pts · ${fmtTime(codex.best.time)} · ${codex.best.ending}`:'—'}</li></ul></div>`;
}
$('btn-codex').onclick = () => { backTo='screen-start'; renderCodex(); show('screen-codex'); };
$('btn-end-codex').onclick = () => { backTo='screen-end'; renderCodex(); show('screen-codex'); };
$('btn-settings').onclick = () => { backTo='screen-start'; show('screen-settings'); };
$('btn-pause-settings').onclick = () => { backTo='screen-pause'; show('screen-settings'); };
$('btn-tune').onclick = () => { backTo = G && !G.ended ? null : 'screen-start'; if(G&&!G.ended) G.paused=true; renderTuning(); show('screen-tuning'); };
document.querySelectorAll('.btn-back').forEach(b=>b.onclick=()=>{
  if (backTo) show(backTo);
  else { hideScreens(); if (G) G.paused=false; }
});

// settings wiring
function applySettings(){
  store.set('settings', settings);
  document.documentElement.style.setProperty('--cardscale', settings.textsize);
  $('set-palette').value = settings.palette;
  $('set-strength').value = settings.strength;
  $('set-strength-val').textContent = settings.strength+'%';
  $('set-reduced').checked = settings.reduced;
  $('set-shake').checked = settings.shake;
  $('set-dmgnum').checked = settings.dmgnum;
  $('set-particles').value = String(settings.particles);
  $('set-textsize').value = String(settings.textsize);
  $('palette-preview').innerHTML = Object.keys(ELEMENTS).map(el=>
    `<div style="background:${elColor(el)}" title="${el}">${ELEMENTS[el].glyph}</div>`).join('');
}
$('set-palette').onchange = e=>{ settings.palette=e.target.value; applySettings(); };
$('set-strength').oninput = e=>{ settings.strength=+e.target.value; applySettings(); };
$('set-reduced').onchange = e=>{ settings.reduced=e.target.checked; applySettings(); };
$('set-shake').onchange = e=>{ settings.shake=e.target.checked; applySettings(); };
$('set-dmgnum').onchange = e=>{ settings.dmgnum=e.target.checked; applySettings(); };
$('set-particles').onchange = e=>{ settings.particles=+e.target.value; applySettings(); };
$('set-textsize').onchange = e=>{ settings.textsize=+e.target.value; applySettings(); };

// tuning panel: values reportable as numbers (spec §10)
function renderTuning(){
  const labels = { orbSpeed:'orb speed ×', orbDamage:'orb damage ×', enemyHp:'enemy hp ×',
    enemySpeed:'enemy speed ×', spawnRate:'spawn rate ×', firewallHp:'firewall hp (next run)',
    xpRate:'xp rate ×', rarityLuck:'bonus luck',
    gravity:'gravity px/s²', restitution:'bounce restitution',
    barricadeKnockback:'barricade knockback px/s', barricadeStun:'barricade stun s' };
  const ranges = { firewallHp:[60,300,10], rarityLuck:[0,20,1],
    gravity:[100,1200,10], restitution:[0.05,1,0.05],
    barricadeKnockback:[0,400,5], barricadeStun:[0,1,0.02] };
  $('tuning-body').innerHTML = Object.keys(TUNING_DEFAULTS).map(k=>{
    const [min,max,step] = ranges[k] || [0.3,2.5,0.05];
    return `
    <label>${labels[k]} <span class="tval" id="tv-${k}">${tuning[k]}</span>
      <input type="range" id="t-${k}" min="${min}" max="${max}" step="${step}"
        value="${tuning[k]}">
    </label>`; }).join('');
  for (const k of Object.keys(TUNING_DEFAULTS))
    $('t-'+k).oninput = e=>{ tuning[k]=+e.target.value; $('tv-'+k).textContent=tuning[k]; store.set('tuning',tuning); };
}
$('btn-tuning-copy').onclick = async () => {
  const text = 'sigsegv tuning: ' + JSON.stringify(tuning);
  try { await navigator.clipboard.writeText(text); $('btn-tuning-copy').textContent='copied ✓'; }
  catch(e){ $('btn-tuning-copy').textContent = text; }
  setTimeout(()=>$('btn-tuning-copy').textContent='copy values', 2000);
};
$('btn-tuning-reset').onclick = () => { Object.assign(tuning, TUNING_DEFAULTS); store.set('tuning',tuning); renderTuning(); };

// ---------- input: relative drag, mouse, keys ----------
let drag = null;
canvas.addEventListener('pointerdown', e=>{ drag={x:e.clientX, startX:G?G.launcherX:0.5}; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', e=>{
  if (!G) return;
  if (drag){
    const nx = clamp(drag.startX + (e.clientX-drag.x)/W*1.6, 0.04, 0.96);
    G.launcherVX = (nx-G.launcherX)*W*8; G.launcherX = nx;
  } else if (e.pointerType==='mouse'){
    const r = canvas.getBoundingClientRect();
    const nx = clamp((e.clientX-r.left)/r.width, 0.04, 0.96);
    G.launcherVX = (nx-G.launcherX)*W*8; G.launcherX = nx;
  }
});
canvas.addEventListener('pointerup', ()=>drag=null);
canvas.addEventListener('pointercancel', ()=>drag=null);
const keys = {};
addEventListener('keydown', e=>{
  keys[e.key.toLowerCase()] = true;
  if (e.key==='Escape' || e.key.toLowerCase()==='p') G?.paused ? $('btn-unpause').click() : pauseGame();
  if (e.key.toLowerCase()==='t') $('btn-tune').click();
});
addEventListener('keyup', e=>keys[e.key.toLowerCase()]=false);
function pollKeys(dt){
  if (!G) return;
  let dir = 0;
  if (keys['arrowleft']||keys['a']) dir-=1;
  if (keys['arrowright']||keys['d']) dir+=1;
  if (dir){ G.launcherX = clamp(G.launcherX + dir*dt*0.85, 0.04, 0.96); G.launcherVX = dir*220; }
  else G.launcherVX *= 0.8;
}

// ---------- boot / loop ----------
function refreshStart(){
  $('btn-resume').classList.toggle('hidden', !store.get('save',null));
  $('best').textContent = codex.best
    ? `best: ${codex.best.score} pts · ${fmtTime(codex.best.time)} · ${codex.best.ending} · runs ${codex.runs}` : '';
}
resize(); applySettings(); refreshStart(); show('screen-start');
let last = performance.now();
function frame(now){
  const dt = clamp((now-last)/1000, 0, 0.05); last = now;
  pollKeys(dt); update(dt); render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// test hooks (headless verification)
window.__sigsegv = { start:()=>startGame(null), state:()=>G, stats:()=>effStats(),
  points:()=>elementPoints(), renderPauseBuild, pauseGame, offers:()=>rollOffers(3), apply:applyOffer,
  ultimates:ULTIMATES, data:{ORBS,PASSIVES,ANOMALOUS,CURSED,SECRET,ENEMIES},
  update, render, newRun, findDef, codex:()=>codex };
