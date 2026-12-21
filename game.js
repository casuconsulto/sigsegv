// sigsegv v1 engine. content lives in data.js; systems read tags.
'use strict';
const $ = id => document.getElementById(id);
const clamp = (v,a,b)=>Math.max(a,Math.min(b,v));
// ui percentages, not decimals (oz 2026-12-21): multipliers read as %
const pct = m=>`${Math.round(m*100)}%`;
const rand = (a,b)=>a+rng()*(b-a);
const choice = arr => arr[Math.floor(rng()*arr.length)];
const fmtTime = t => `${Math.floor(t/60)}:${String(Math.floor(t%60)).padStart(2,'0')}`;

// ---------- settings / codex / persistence ----------
const store = {
  get(k,d){ try{ const v=localStorage.getItem('sigsegv.'+k); return v?JSON.parse(v):d; }catch(e){ return d; } },
  set(k,v){ try{ localStorage.setItem('sigsegv.'+k, JSON.stringify(v)); }catch(e){} },
  del(k){ try{ localStorage.removeItem('sigsegv.'+k); }catch(e){} },
};
const settings = Object.assign({
  palette:'protanomaly', strength:100, theme:'glitch', volume:0.5, muted:false,
  reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
  shake:true, dmgnum:true, particles:1, textsize:1,
}, store.get('settings', {}));
const codex = Object.assign({ endings:{}, sets:{}, cursed:{}, secret:0, best:null, runs:0, themes:{},
  universeCollapse:0, bestByEnding:{}, fusions:{} }, store.get('codex', {}));
codex.fusions = codex.fusions || {};
// generative glitch audio (oz round 11): webaudio only, no files, starts after
// user gesture, mute + volume in settings, reduced-motion quiets it.
let AC = null, masterGain = null, lastSfx = {};
function initAudio(){
  if (AC || typeof AudioContext === 'undefined') return;
  try {
    AC = new AudioContext();
    masterGain = AC.createGain();
    masterGain.gain.value = settings.muted ? 0 : settings.volume * 0.5;
    masterGain.connect(AC.destination);
  } catch(e){ AC = null; }
}
const EL_FREQ = { neutral:220, fire:180, wood:262, void:110, shield:330, poison:196,
  holy:523, dark:147, frost:659, earth:131, metal:440, lightning:880, air:392, chaos:311 };
function sfx(kind, element){
  if (RESIM || !AC || settings.muted) return;
  const now = AC.currentTime;
  if (lastSfx[kind] && now - lastSfx[kind] < 0.05) return; // throttle glitch
  lastSfx[kind] = now;
  const vol = settings.reduced ? 0.4 : 1;
  const tone = (freq, dur, type, gain, slideTo) => {
    const o = AC.createOscillator(), gn = AC.createGain();
    o.type = type || 'square'; o.frequency.setValueAtTime(freq, now);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(30,slideTo), now+dur);
    gn.gain.setValueAtTime(gain*vol, now);
    gn.gain.exponentialRampToValueAtTime(0.0001, now+dur);
    o.connect(gn); gn.connect(masterGain); o.start(now); o.stop(now+dur+0.02);
  };
  if (kind==='hit') tone((EL_FREQ[element]||220) * (0.9+Math.random()*0.2), 0.07, 'square', 0.05);
  else if (kind==='kill') tone(520, 0.12, 'sawtooth', 0.06, 90);
  else if (kind==='level'){ [440,554,659,880].forEach((f,i)=>setTimeout(()=>AC&&tone(f,0.16,'triangle',0.09), i*70)); }
  else if (kind==='ultimate') tone(880, 1.6, 'sawtooth', 0.12, 55);
  else if (kind==='boss') tone(98, 0.7, 'sawtooth', 0.14, 49);
  else if (kind==='bossdown'){ [659,523,392,262].forEach((f,i)=>setTimeout(()=>AC&&tone(f,0.2,'triangle',0.1), i*90)); }
  else if (kind==='zeroday') tone(1046, 0.25, 'triangle', 0.09, 1568);
  else if (kind==='breach') tone(160, 0.15, 'square', 0.08, 80);
}
const tuning = Object.assign({}, TUNING_DEFAULTS, store.get('tuning', {}));

function hexLerp(a,b,k){
  const pa=[1,3,5].map(i=>parseInt(a.slice(i,i+2),16)), pb=[1,3,5].map(i=>parseInt(b.slice(i,i+2),16));
  return '#'+pa.map((v,i)=>Math.round(v+(pb[i]-v)*k).toString(16).padStart(2,'0')).join('');
}
function themeUnlocked(id){
  const th = THEMES.find(t=>t.id===id);
  return !!th && (!th.unlock || !!codex.themes[th.unlock] || (codex.endings[th.unlock]||0)>0);
}
function currentTheme(){
  return THEMES.find(t=>t.id===settings.theme && themeUnlocked(t.id)) || THEMES[0];
}
function elColor(el){
  const pal = PALETTES[settings.palette] || PALETTES.protanomaly;
  const base = PALETTES.standard[el] || '#fff';
  let col = hexLerp(base, pal[el] || '#fff', settings.strength/100);
  if (settings.theme==='void' && themeUnlocked('void')) // void theme desaturates; glyph/shape identity untouched
    col = hexLerp(col, '#9aa4b2', 0.55);
  const tr = (typeof currentTraits==='function') ? currentTraits() : null;
  if (tr && tr.drift) col = hueRotate(col, tr.drift); // seed palette drift; glyph/shape identity untouched
  return col;
}

// ---------- seeded rng + fixed-step (round 17) ----------
// every run is seeded; rng state lives in G so saves resume the stream.
// fixed-step update (1/60) + step-indexed inputs = deterministic replay:
// seed + inputs re-simulates the run. snapshot ghost remains as fallback.
let pendingSeed = null;
let RESIM = false; // replay re-simulation: suppress recording/side effects
function rng(){
  if (!G) return Math.random();
  let a = G.rngState|0; a = a + 0x6D2B79F5 | 0; G.rngState = a;
  let t = Math.imul(a ^ a>>>15, 1 | a);
  t = t + Math.imul(t ^ t>>>7, 61 | t) ^ t;
  return ((t ^ t>>>14)>>>0) / 4294967296;
}
const STEP = 1/60;

// ---------- seed traits (oz round 21) ----------
// a seed is more than spawn/offer order: deterministic traits derived
// from the seed hash WITHOUT consuming the run rng stream (resim-safe).
// cosmetic + light behavioral only; no balance break. daily seed gets
// traits too, same for everyone that day.
function seedHash32(n){ let x=(n>>>0)||1; x=Math.imul(x^x>>>16,0x45d9f3b); x=Math.imul(x^x>>>16,0x45d9f3b); return (x^x>>>16)>>>0; }
function parseSeed(str){
  if (str==null) return null;
  const t=String(str).trim(); if (!t) return null;
  if (/^\d+$/.test(t)) return Number(t)>>>0;
  let h=2166136261; for (const c of t.toLowerCase()) h=Math.imul(h^c.charCodeAt(0),16777619);
  return h>>>0;
}
const GLYPH_SETS = [
  { name:'standard glyphs', map:{} },
  { name:'rune glyphs', map:{ fire:'ᚠ', water:'ᛚ', earth:'ᚢ', air:'ᚨ', frost:'ᛁ', wood:'ᛒ', metal:'ᛏ', lightning:'ᛋ', poison:'ᚦ', void:'ᚾ', holy:'ᛟ', dark:'ᛗ', shield:'ᛉ', neutral:'ᚱ', chaos:'ᛈ' } },
  { name:'sigil glyphs', map:{ fire:'♨', water:'≈', earth:'▦', air:'≋', frost:'✳', wood:'♣', metal:'⚙', lightning:'ϟ', poison:'☣', void:'○', holy:'✚', dark:'☽', shield:'⛨', neutral:'•', chaos:'⁂' } },
];
function seedTraits(seed){
  const h = seedHash32(seed>>>0);
  const pick = (arr,shift)=>arr[(h>>>shift)%arr.length];
  const drift = ((h>>>3)%25)-12; // palette hue jitter degrees
  const pattern = pick(['graph grid','dot lattice','diagonal hatch','concentric rings'],8);
  const gait = pick([
    { name:'steady horde', amp:0, freq:0 },
    { name:'wobbly horde', amp:9, freq:2.6 },
    { name:'drifting horde', amp:15, freq:1.4 },
    { name:'jitter horde', amp:5, freq:5.2 },
  ],11);
  const pegBias = pick(['staggered','diamond','ring','diagonal'],14);
  const flavor = pick([
    { name:'plain power-ups', rateMul:1, rarityMul:1 },
    { name:'generous power-ups', rateMul:1.25, rarityMul:1.15 },
    { name:'stingy power-ups', rateMul:0.8, rarityMul:1.3 },
    { name:'wild power-ups', rateMul:1.1, rarityMul:1.6 },
  ],17);
  const glyphSet = GLYPH_SETS[(h>>>20)%GLYPH_SETS.length];
  const labels = [];
  if (drift) labels.push(`palette drift ${drift>0?'+':''}${drift}°`);
  labels.push(pattern, gait.name, `${pegBias} peg bias`, flavor.name, glyphSet.name);
  return { drift, pattern, gait, pegBias, flavor, glyphSet, labels };
}
let homeSeed = null; // seed typed/shared on home, traits preview
function currentTraits(){
  const seed = G ? G.seed : (homeSeed!=null ? homeSeed : null);
  return seed==null ? null : seedTraits(seed);
}
function elGlyph(el){
  const tr = currentTraits();
  return (tr && tr.glyphSet.map[el]) || ELEMENTS[el]?.glyph || '?';
}
function hueRotate(hex, deg){
  if (!deg || !/^#[0-9a-f]{6}$/i.test(hex)) return hex;
  let [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
  const mx=Math.max(r,g,b), mn=Math.min(r,g,b), d=mx-mn;
  let h=0; if (d){ if(mx===r)h=((g-b)/d)%6; else if(mx===g)h=(b-r)/d+2; else h=(r-g)/d+4; h*=60; if(h<0)h+=360; }
  const l=(mx+mn)/2, sat=d? d/(1-Math.abs(2*l-1)) : 0;
  h=(h+deg+360)%360;
  const c=(1-Math.abs(2*l-1))*sat, x=c*(1-Math.abs((h/60)%2-1)), m=l-c/2;
  const rgb = h<60?[c,x,0]:h<120?[x,c,0]:h<180?[0,c,x]:h<240?[0,x,c]:h<300?[x,0,c]:[c,0,x];
  return '#'+rgb.map(v=>Math.round((v+m)*255).toString(16).padStart(2,'0')).join('');
}

// ---------- game state ----------
let G = null; // run state
function baseStats(){
  return { dmgMul:1, cdMul:1, luck:0, armorCap:60, fortress:0, fortressCurrent:0, wardPulse:0,
    thorns:0, thornsKbMul:1, thornsSlow:false, thornsSplash:false,
    stillness:false, stillRate:1, stillBlockCap:0.6, stillDecay:false, stillDmg:0, stillRootsDps:0,
    chainReaction:false, chainRadius:90, chainDmgMul:1, chainBurnTime:2.5, chainEcho:false, chainClusterBurn:false,
    rootMul:1, rootedVuln:0, rootSpread:false, rootDrag:false, vampirePct:0, vampRepair:0, vampOverheal:false,
    checksum:false, checksumEvery:11, checksumMul:3, checksumRefund:0,
    echo:false, echoInterval:4, echoCount:1, echoStrongest:false, echoDmgMul:1, xpMul:1,
    rainbow:0, rainbowLuck:0, monoculture:0, monoCd:0, monoStatusMul:1,
    daemon:false, daemonCount:1, daemonInterval:1.2, daemonShards:1, daemonOrbitSpeed:0.7, daemonDmgMul:1,
    burnMul:1, burnSpread:false, burnSpreadRadius:60, burnSpreadRate:1.5, burnSlow:0,
    wildfirePop:false, burnInstantSpread:false,
    searing:false, auraRadius:0, auraDps:0, auraIgnite:0, auraBurnBonus:0,
    auraPulseInterval:0, auraPulseMul:1, auraPulseDmg:0, auraPulseIgnite:false,
    napalm:false, poolRadius:0, poolTime:0, poolDps:0, poolOnHit:false, poolIgniteMul:1, poolChain:false,
    curseAmp:0.12, curseCapBonus:0, cursedVuln:0,
    absolution:false, absolutionHeal:0, absolutionRate:0, absolutionBonus:0,
    absolutionOverflow:false, absolutionElite:0, absolutionCleanse:false,
    tithe:false, tithePerCurse:0, titheLifesteal:0, titheCurseChance:0, titheBurst:false,
    critChance:0, execute:0, orbSpeedMul:1, orbRadiusMul:1, orbHitsBonus:0, cdRefundOnKill:0,
    impactMul:1, fwRegen:0, offerBonus:0, pityRate:1, zeroDayBonus:0, pityFeedsZeroDay:false,
    canopySurge:false, canopyBlockExplode:false, gcEliteArmor:0, gcOverflow:false, gcReroll:false,
    pactRepair:0, prismSplash:false,
    noRepair:false, hordeSpeedMul:1, orbOffline:false, ducks:0, armorRegen:0,
    aimDeviationDeg:0, twinEvery:0, twinBonus:0, knockbackBonus:0, knockbackMul:1,
    knockbackSlow:false, knockbackSplash:false, repulsionRadius:0, repulsionForce:0,
    chainBonus:0, chainDmgMul:1, chainRangeMul:1,
    chainRejump:false, skyBolt:false, chillVuln:0, chillTimeMul:1, freezeChance:0, shatter:false,
    seismic:0, seismicSlow:false, seismicChain:false,
    harvestEvery:0, harvestDmg:0, harvestRoot:false, harvestRepair:0,
    backfireDmg:0, backfireRadius:0, backfireIgnite:false, backfireKb:false, backfireArmor:0,
    ascendDmg:0, ascendArmor:0, ascendCleanse:false, ascendRepair:0, ascendScale:false,
    meditateDmg:0, meditateXp:0, meditateRate:1, meditateCd:0,
    hexPulse:0, hexSpread:false, hexTick:false, hexScale:false,
    killScale:0, killCap:0, killSpeed:false, timeScale:0, timeCd:0, timeDouble:false,
    despScale:0, despCd:0, despKb:false, despCrit:0,
    crowdScale:0, crowdCap:0, crowdSize:false,
    attuneStatus:0, attuneDmg:0, attuneSecond:false,
    loadedDice:false, diceReroll:false, diceDmg:0, diceRepair:false, diceLuckPer:0,
    magnetRadius:0, magnetPull:1, collectRadius:58, gcSweepPct:0, gcSweepPeriod:0, gcValueMul:1 };
}
function newRun(resume){
  G = {
    t:0, level:1, xp:0, xpNext:6, kills:0, rerolls:2, pity:0,
    fwMax:tuning.firewallHp, fwMaxBase:tuning.firewallHp, fw:tuning.firewallHp, armor:0,
    launcherX:0.5, launcherVX:0, stillTime:0, shake:0,
    orbsOwned:{ pebble:1 }, orbTimers:{}, picks:[], // picks: {id, lvl, curses:[ids]}
    enemies:[], balls:[], particles:[], texts:[], glyphs:[], ducks:[], burstsFx:[], popsFx:[],
    spawnTimer:0, eliteTimer:42, bossSpawned:false, bossesSpawned:{}, boss:null, phaseIdx:0,
    zeroDay:{ next:38, active:0, x:0.5, meter:0 },
    secretAvailable:false, rngState:0, seed:0, step:0, ultProgress:{}, armedUltimates:[],
    guaranteedRare:false, nullifyOffered:false, supernovaArmed:false,
    treeProgress:0, ending:null, ended:false, paused:false, levelup:false,
    fireCount:0, echoTimer:4, daemonTimer:1.2, offlineTimer:30, offlineOrb:null, offlineUntil:0,
    setsActive:{}, saveTimer:0, freezeUntil:0, fwFlash:0, fwImpactX:0, fwImpactGlyph:'✸', lastFwHit:null, shrapnel:[], impacts:0, wardTimer:6, rootsTimer:1,
    ultOffer:{}, currentOffers:[], damageLog:[], suppressUntil:0, suppressMag:0, sacrificeStacks:0, hexTimer:3,
    auraTimer:0.25, auraPulseTimer:3, auraPulseT:0, zones:[], absolutionBudget:0,
    pegEvent:null, pegNext:80, pegCount:0, attrCd:{},
    combo:0, comboTimer:0, comboBest:0, comboHalveAt:-9,
    powerups:[], activePower:{}, powerNext:40, hordeBuffUntil:0, showerQueue:0, showerTimer:0,
    xpOrbs:[], xpFlyers:[], pointer:{x:0.5,y:0.5,active:false}, gcSweepX:-1, gcSweepPrevX:-1,
    traits:{}, evoPending:null, evoQueue:[], customOrbs:{}, fusedParents:[],
    fusionChoice:null, fusionNext:75,
  };
  G.seed = pendingSeed!=null ? pendingSeed>>>0 : (Math.random()*4294967296)>>>0;
  pendingSeed = null;
  G.rngState = G.seed|0;
  G.secretAvailable = rng()<0.6;
  if (resume) Object.assign(G, resume, { enemies:resume.enemies||[], balls:[], particles:[], texts:[],
    glyphs:[], ducks:[], shrapnel:[], burstsFx:[], popsFx:[], ending:null, ended:false, paused:false, levelup:false,
    pegEvent:null, powerups:[] });
  if (G.pegNext==null) G.pegNext = G.t + 55; // old saves: first lattice soon, not instantly
  // searing split migration (round 20): old saves owning searing area
  // (was rare, now epic capstone) keep it and gain the searing orb it
  // now generalizes, so the build they earned is never taken away.
  if (resume && G.picks?.some(p=>p.id==='searing area') && !G.orbsOwned.searingorb)
    G.orbsOwned.searingorb = 1;
  G.popsFx = G.popsFx || [];
  G.xpOrbs = G.xpOrbs || []; G.xpFlyers = G.xpFlyers || [];
  G.pointer = G.pointer || {x:0.5,y:0.5,active:false};
  G.traits = G.traits || {};
  G.customOrbs = G.customOrbs || {}; CUSTOM_ORBS = G.customOrbs;
  // fusion consumption (oz screenshot): parents are gone for the run.
  // old saves derive the consumed set from owned fused defs' parents.
  G.fusedParents = [...new Set([...(G.fusedParents||[]),
    ...Object.keys(G.orbsOwned).flatMap(id=>findDef(id)?.parents||[])])];
  for (const pid of G.fusedParents){ delete G.orbsOwned[pid]; delete G.orbTimers[pid]; }
  G.attrCd = G.attrCd || {};
  replayReset(resume); sessionLogReset();
  rebuildStats();
  captureCheckpoint(true); // step-0 / resume-point state: resim anchor
  return G;
}
function findDef(id){
  return ORBS.find(o=>o.id===id) || PASSIVES.find(p=>p.id===id) ||
         ANOMALOUS.find(p=>p.id===id) || CURSED.find(p=>p.id===id) || SECRET.find(p=>p.id===id) ||
         (G?.customOrbs && G.customOrbs[id]) || CUSTOM_ORBS[id];
}
let CUSTOM_ORBS = {}; // fused defs, synced with G.customOrbs (snapshot restore)
function hasEffect(def, eff){
  return def?.tags?.effect===eff || (def?.effects||[]).includes(eff);
}
function isParent(def, id){ return def?.id===id || (def?.parents||[]).includes(id); }

// ---------- rolling 30s action replay (oz round 14, debugging) ----------
// Honest shape: snapshot GHOST replay, not deterministic re-simulation.
// The engine rolls rng() at dozens of call sites (daily seed swaps
// the whole generator), so seed+inputs alone cannot re-simulate a normal
// run yet. What we record, architected toward full replays:
//   seed/daily label + timestamped inputs (launcher samples, picks,
//   rerolls, skips, pause) + events (damage w/ source glyph, level-ups,
//   bosses, endings) — kept for the whole run under hard caps, this is
//   the future full-replay stream — plus 10hz entity snapshots in a
//   30s ring buffer, which is what the viewer plays back today.
// Full-run replay later = seed the RNG per run + replay inputs/events
// through update(); the export format already carries that stream.
const REPLAY_WINDOW = 30, REPLAY_HZ = 10;
let RP = null; // recorder, deliberately outside G so saveRun never sees it
const r3 = v => Math.round(v*1000)/1000;
function replayReset(resume){
  RP = { version:2, kind:'seeded-resim+rolling-30s-ghost',
    seed: G.seed, resumed: !!resume,
    daily:null, startedAt:new Date().toISOString(),
    inputs:[], events:[], frames:[], launcher:[], checkpoints:[],
    lastSnap:-1, lastInputT:-1, lastInputX:null, lastLauncherSample:null, lastCheckpointStep:-9999 };
}
function replayInput(type, data){
  if (RESIM || !RP || !G) return;
  RP.inputs.push(Object.assign({ t:r3(G.t), step:G.step||0, type }, data||{}));
  if (RP.inputs.length>20000) RP.inputs.splice(0, RP.inputs.length-20000);
}
function replayEvent(type, data){
  if (RESIM || !RP || !G) return;
  RP.events.push(Object.assign({ t:r3(G.t), step:G.step||0, type }, data||{}));
  if (RP.events.length>6000) RP.events.splice(0, RP.events.length-6000);
}
// one ghost frame: compact arrays, coords normalized to field size.
// enemy [x,y,r,hpFrac,shape,affinity,affixGlyphs,elite] · ball [x,y,r,element]
// zone [x,y,r,element]
function replaySnapshot(){
  if (RESIM || !RP || !G) return;
  RP.frames.push({
    t:r3(G.t), lx:r3(G.launcherX), fw:Math.round(G.fw), fwMax:Math.round(G.fwMax),
    armor:Math.floor(G.armor), level:G.level, kills:G.kills,
    fy:r3(firewallY()/H), ly:r3(launcherY()/H),
    enemies:G.enemies.filter(e=>!e.dead).slice(0,180).map(e=>[
      r3(e.x/W), r3(e.y/H), r3(e.r/W), r3(clamp(e.hp/Math.max(1,e.maxHp),0,1)),
      e.def.shape, e.affinity, (e.affixes||[]).map(a=>a.glyph).join(''), e.elite?1:0]),
    balls:G.balls.slice(0,240).map(b=>[r3(b.x/W), r3(b.y/H), r3(b.r/W), b.def.tags.element]),
    zones:(G.zones||[]).slice(0,32).map(z=>[r3(z.x/W), r3(z.y/H), r3(z.r/W), z.element]),
    pegs:(G.pegEvent?.pegs||[]).filter(pg=>!pg.dead).slice(0,64).map(pg=>[r3(pg.x/W),r3(pg.y/H),pg.solid?1:0,pg.charge||0]),
    combo:G.combo||0,
    // xp economy in ghost frames (round 28): totals + ground orbs +
    // flyers, so the fallback viewer shows what was on the field.
    // old exports lack these keys; drawReplay labels that honestly.
    xp:r3(G.xp||0), xpNext:G.xpNext||0,
    xpOrbs:(G.xpOrbs||[]).filter(o=>!o.dead).slice(0,60).map(o=>[
      r3(o.x/W), r3(o.y/H), r3(o.r/W), r3(o.value), o.tier||0, o.big?1:0,
      r3(clamp((o.life-o.age)/Math.max(1,o.life),0,1))]),
    xpFlyers:(G.xpFlyers||[]).slice(0,60).map(f=>[
      r3(f.x/W), r3(f.y/H), r3(f.value), r3(clamp(f.t/Math.max(0.01,f.dur),0,1))]),
    shrapnel:(G.shrapnel||[]).filter(sh=>sh.t>=0).slice(0,24).map(sh=>[r3(sh.x/W),r3(sh.y/H),sh.main?1:0,Math.round(sh.dmg||0)]),
    powerups:(G.powerups||[]).slice(0,8).map(pu=>[r3(pu.x/W),r3(pu.y/H),pu.type,pu.rarity,r3(pu.shieldHp/Math.max(1,pu.maxShield))]),
  });
  const cutoff = G.t - REPLAY_WINDOW - 0.5;
  while (RP.frames.length>2 && RP.frames[0].t < cutoff) RP.frames.shift();
  if (RP.frames.length>400) RP.frames.splice(0, RP.frames.length-400); // hard bound
  RP.lastSnap = G.t;
}
// called every animation frame; cheap no-op between 10hz ticks
function replayCapture(){
  if (RESIM) return;
  sessionLogTick();
  if (!RP || !G || G.paused || G.levelup || G.ended || G.ending) return;
  RP.finalStep = G.step||0;
  if ((G.step||0) - RP.lastCheckpointStep >= 600) captureCheckpoint(); // every ~10s
  if (G.t - RP.lastSnap >= 1/REPLAY_HZ) replaySnapshot();
}
function replayExportData(){
  if (!RP) return null;
  const frames = RP.frames;
  return {
    game:'sigsegv', replayVersion:2, kind:RP.kind,
    note:'resim: seed + checkpoints (full state incl rng, ~10s) + step-indexed inputs + launcher stream re-simulate the run. 10hz ghost snapshots (last 30s) kept as fallback viewer',
    seed:RP.seed, daily:RP.daily, resumed:RP.resumed, startedAt:RP.startedAt,
    field:{ w:Math.round(W), h:Math.round(H) },
    tuning:Object.assign({}, tuning),
    finalStep:RP.finalStep ?? (G?G.step:0),
    finalHash:G?stateHash(G):null,
    seedTraits:seedTraits(RP.seed).labels,
    exportedAt:new Date().toISOString(),
    window: frames.length ? { from:frames[0].t, to:frames[frames.length-1].t,
      seconds:r3(frames[frames.length-1].t-frames[0].t), hz:REPLAY_HZ } : null,
    build: G ? { level:G.level, kills:G.kills, time:r3(G.t),
      orbs:Object.assign({}, G.orbsOwned),
      picks:G.picks.map(p=>({ id:p.id, lvl:p.lvl, curses:p.curses||[] })),
      sets:Object.keys(G.setsActive||{}) } : null,
    legend:{ enemy:'[x,y,r,hpFrac,shape,affinity,affixGlyphs,elite] normalized coords',
      ball:'[x,y,r,element]', zone:'[x,y,r,element]',
      xpOrb:'[x,y,r,value,tier,big,lifeFrac]', xpFlyer:'[x,y,lockedValue,flightFrac]',
      xp:'frame xp/xpNext totals (absent in pre-round-28 exports)' },
    inputs:RP.inputs, events:RP.events, frames,
    launcher:RP.launcher, checkpoints:thinCheckpoints(RP.checkpoints),
  };
}
function downloadReplay(){
  const data = replayExportData(); if (!data) return;
  const blob = new Blob([JSON.stringify(data)], { type:'application/json' });
  const name = `sigsegv-replay-${data.seed}-${Math.round(data.window?.to||0)}s.json`;
  const file = (typeof File!=='undefined') ? new File([blob], name, { type:'application/json' }) : null;
  if (file && navigator.canShare && navigator.canShare({ files:[file] })){
    navigator.share({ files:[file], title:'sigsegv replay' }).catch(()=>{});
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href), 4000);
}
// ---------- replay resim (oz round 21) ----------
// viewer actually re-simulates: checkpoint (full state incl rngState)
// + step-indexed inputs + per-step launcher stream through update().
// scrub = restore nearest checkpoint <= target, step forward. ghost
// snapshots remain fallback for old exports without checkpoints.
function snapshotState(){
  if (!G) return null;
  const { currentOffers, ending, boss, ...rest } = G;
  const body = JSON.parse(JSON.stringify(rest, (k,v)=>{
    if (v===Infinity) return '__inf';
    if (v && typeof v==='object' && v.__custom) return v; // fused defs ride plain
    if (v && typeof v==='object' && v.id && (v.tags || v.shape) && (v.kind || v.weight!=null || v.radius!=null))
      return { __def:v.id };
    if (v instanceof Map) return { __map:[...v.entries()] };
    return v;
  }));
  return { step:G.step||0, t:r3(G.t), body,
    offers:(currentOffers||[]).map(o=> o.ultimate
      ? { ultimate:o.ultimate.id }
      : o.fusion ? { fusion:o.fusion.parents, recipe:o.fusion.recipeId||null }
      : { id:o.def.id, curses:(o.curses||[]).map(c=>c.id), borne:!!o.cursesBorne }),
    ending: ending ? { ult:ending.ult.id, t:ending.t, seed:ending.seed } : null };
}
function restoreSnapshot(snap){
  const body = JSON.parse(JSON.stringify(snap.body), (k,v)=>{
    if (v==='__inf') return Infinity;
    if (v && typeof v==='object' && v.__def)
      return findDef(v.__def) || ENEMIES.find(e=>e.id===v.__def) || v;
    if (v && typeof v==='object' && v.__map) return new Map(v.__map);
    return v;
  });
  G = body;
  G.customOrbs = G.customOrbs || {}; CUSTOM_ORBS = G.customOrbs;
  for (const b of (G.balls||[])) if (b.def && !b.def.tags) b.def = findDef(b.def.__def||b.def.id) || b.def;
  G.currentOffers = (snap.offers||[]).map(o=> o.ultimate
    ? { ultimate:ULTIMATES.find(u=>u.id===o.ultimate) }
    : o.fusion ? fusionOffer(o.fusion[0], o.fusion[1], o.recipe)
    : { def:findDef(o.id), cursesBorne:!!o.borne,
        curses:(o.curses||[]).map(cid=>(findDef(o.id)?.cursePool||[]).find(c=>c.id===cid)).filter(Boolean) });
  G.ending = snap.ending ? { ult:ULTIMATES.find(u=>u.id===snap.ending.ult),
    t:snap.ending.t, seed:snap.ending.seed } : null;
  G.boss = (G.enemies||[]).find(e=>e.boss && !e.dead) || null;
  G.particles = G.particles||[]; G.texts = G.texts||[]; G.shrapnel = G.shrapnel||[];
  rebuildStats();
  return G;
}
function stateHash(g){
  if (!g) return null;
  // xp economy included (round 28): totals, ground orbs, flyers, gc
  // sweep position — a resim that diverges on xp now diverges in hash
  const parts = [g.step, r3(g.t), g.level, g.kills, Math.round(g.fw*10), Math.floor(g.armor),
    g.rngState, JSON.stringify(g.orbsOwned),
    g.picks.map(p=>p.id+p.lvl).join(','),
    (g.enemies||[]).filter(e=>!e.dead).map(e=>`${Math.round(e.x)},${Math.round(e.y)},${Math.round(e.hp)}`).join(';'),
    (g.balls||[]).map(b=>`${Math.round(b.x)},${Math.round(b.y)}`).join(';'),
    `xp${r3(g.xp||0)}/${g.xpNext||0}`,
    (g.xpOrbs||[]).filter(o=>!o.dead).map(o=>`${Math.round(o.x)},${Math.round(o.y)},${r3(o.value)},${o.tier||0},${o.big?1:0},${r3(o.age||0)}`).join(';'),
    (g.xpFlyers||[]).map(f=>`${Math.round(f.x)},${Math.round(f.y)},${r3(f.value)},${r3(f.t||0)}`).join(';'),
    `gc${Math.round(g.gcSweepX??-1)}`];
  let h = 2166136261;
  const str = parts.join('|');
  for (let i=0;i<str.length;i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return (h>>>0).toString(16).padStart(8,'0');
}
function captureCheckpoint(force){
  if (RESIM || !RP || !G) return;
  if (!force && (G.step||0)-RP.lastCheckpointStep < 600) return;
  RP.lastCheckpointStep = G.step||0;
  RP.checkpoints.push(snapshotState());
  if (RP.checkpoints.length>160) RP.checkpoints.splice(1, RP.checkpoints.length-160);
}
function thinCheckpoints(cps){
  if (!cps || cps.length<=48) return cps||[];
  const keep = [cps[0]];
  const stride = (cps.length-2)/46;
  for (let i=1;i<47;i++) keep.push(cps[Math.round(i*stride)]);
  keep.push(cps[cps.length-1]);
  return keep;
}
// per-step launcher stream: sampled at the step boundary, exactly the
// x/vx update() will see. drag + keyboard both land here.
function recordLauncherSample(){
  if (RESIM || !RP || !G) return;
  const x = G.launcherX, vx = G.launcherVX||0; // raw floats: rounding drifts bounces
  const ptr = G.pointer || {x:0.5,y:0.5,active:false};
  const last = RP.lastLauncherSample;
  if (!last || last[1]!==x || last[2]!==vx || last[3]!==ptr.x || last[4]!==ptr.y || last[5]!==(ptr.active?1:0)){
    const sample = [G.step||0, x, vx, ptr.x, ptr.y, ptr.active?1:0];
    RP.launcher.push(sample);
    RP.lastLauncherSample = sample;
    if (RP.launcher.length>120000) RP.launcher.splice(0, RP.launcher.length-120000);
  }
}
function resimDataUsable(d){
  return !!(d && d.seed!=null && Array.isArray(d.inputs) &&
    ((d.checkpoints&&d.checkpoints.length) || (d.replayVersion>=2 && !d.resumed)));
}
function applyResimInput(inp){
  if (inp.type==='pick'){
    if (!G.levelup) return;
    let offer = (G.currentOffers||[]).find(o=> inp.ultimate
      ? o.ultimate?.id===inp.ultimate
      : inp.fusion ? (o.fusion && o.fusion.parents.join()===inp.fusion.join())
      : o.def?.id===inp.id);
    if (!offer && inp.fusion) offer = fusionOffer(inp.fusion[0], inp.fusion[1], inp.recipe);
    if (!offer) return;
    if (!offer.ultimate) declineOfferedUltimates();
    const evolved = applyOffer(offer);
    if (evolved){ renderEvolution(); return; }
    G.levelup = false;
    if (G.pendingLevelups>0){ G.pendingLevelups--; openLevelup(); }
  } else if (inp.type==='reroll'){ doReroll(); }
  else if (inp.type==='skip'){ doSkip(); }
  else if (inp.type==='ultimate-fire'){
    const ult = ULTIMATES.find(u=>u.id===inp.id);
    if (ult) startEnding(ult);
  } else if (inp.type==='pause'){ G.paused = true; }
  else if (inp.type==='resume'){ G.paused = false; }
  else if (inp.type==='tuning' && inp.key in TUNING_DEFAULTS) tuning[inp.key] = inp.value;
  else if (inp.type==='evo'){
    if (G.evoPending) applyEvolution(inp.trait);
    if (G.evoPending){ renderEvolution(); return; }
    G.levelup = false;
    if (G.pendingLevelups>0){ G.pendingLevelups--; openLevelup(); }
  } else if (inp.type==='fusion-choice'){
    applyFusionChoice(inp);
  }
}
function resimStep(){
  const d = RV.data; if (!d || !G) return false;
  const next = (G.step||0)+1;
  const ls = RV.launcherByStep.get(next);
  if (ls){ G.launcherX = ls[1]; G.launcherVX = ls[2];
    if (ls.length>3) G.pointer = { x:ls[3], y:ls[4], active:!!ls[5] }; }
  for (const inp of (RV.inputsByStep.get(next)||[])) applyResimInput(inp);
  G.step = next;
  update(STEP);
  if (next % 600 === 0 && !RV.checkpoints.some(c=>c.step===next))
    RV.checkpoints.push(snapshotState());
  return !G.ended && next < (d.finalStep||next);
}
function resimSeekStep(target){
  const d = RV.data; if (!d) return;
  target = clamp(Math.round(target), 0, d.finalStep||0);
  let cp = null;
  for (const c of RV.checkpoints) if (c.step<=target && (!cp || c.step>cp.step)) cp = c;
  if (!cp || (G && G.step>target && cp.step>target)) cp = RV.checkpoints[0];
  if (!G || G.step>target || (cp && cp.step>G.step)) restoreSnapshot(cp);
  let guard = 0;
  while (G.step < target && !G.ended && guard++ < 300000){
    if (!resimStep() && G.step>=target) break;
    if (G.ended) break;
  }
  RV.t = G.t;
  syncReplayControls();
}
function openResim(data, from){
  RV.live = { G, RP, SL, S, W, H, tuning:Object.assign({}, tuning) };
  RV.data = data; RV.mode = 'resim'; RV.from = from || 'screen-start';
  RV.checkpoints = (data.checkpoints||[]).slice();
  RV.inputsByStep = new Map();
  for (const inp of data.inputs||[]){
    const key = (inp.step||0)+1; // recorded at last executed step
    if (!RV.inputsByStep.has(key)) RV.inputsByStep.set(key, []);
    RV.inputsByStep.get(key).push(inp);
  }
  RV.launcherByStep = new Map((data.launcher||[]).map(s=>[s[0], s]));
  // legacy exports: launcher was an input type
  for (const inp of data.inputs||[])
    if (inp.type==='launcher') RV.launcherByStep.set((inp.step||0)+1, [inp.step+1, inp.x, 0]);
  if (data.tuning) Object.assign(tuning, data.tuning);
  // exports predating the collision prototype ran legacy overlap;
  // absence of the key means off, whatever the current default is
  if (!data.tuning || !('enemyCollision' in data.tuning)) tuning.enemyCollision = 0;
  if (data.field){ W = data.field.w; H = data.field.h; }
  RESIM = true;
  if (RV.checkpoints.length){
    restoreSnapshot(RV.checkpoints[0]);
  } else {
    pendingSeed = data.seed>>>0;
    newRun(null);
    RV.checkpoints = [snapshotState()];
  }
  G.daily = data.daily||null;
  RP = null; SL = null;
  RV.open = true; RV.t = G.t; RV.acc = 0;
  RV.playing = !settings.reduced;
  buildReplayMarkers(); syncReplayControls();
  $('replay-title').textContent = `↺ replay — resim seed ${data.seed}`;
  $('replay-note').textContent = 're-simulation: checkpoint + step-indexed inputs through the real engine. scrub seeks via checkpoints. ◆ pick · ▲ level · damage glyphs.';
  show('screen-replay');
}
function closeResim(){
  RESIM = false;
  if (RV.live){
    G = RV.live.G; RP = RV.live.RP; SL = RV.live.SL; S = RV.live.S;
    Object.assign(tuning, RV.live.tuning);
    RV.live = null;
  }
  resize();
}
function importReplayData(obj, from){
  const data = obj?.replay || obj;
  if (!data || data.game!=='sigsegv' || data.seed==null){
    banner('not a sigsegv replay/bundle file'); return false;
  }
  if (resimDataUsable(data)){ openResim(data, from); return true; }
  // old export (resumed, no checkpoints): ghost fallback
  RV.live = { G, RP, SL, S, W, H, tuning:Object.assign({}, tuning) };
  RP = { frames:data.frames||[], events:data.events||[], seed:data.seed };
  RV.data = data; RV.mode = 'ghost'; RV.from = from || 'screen-start';
  if (RP.frames.length<2){ banner('replay has no ghost frames'); closeResim(); return false; }
  RV.open = true; RV.t = RP.frames[0].t; RV.playing = !settings.reduced;
  $('replay-title').textContent = `↺ replay — ghost seed ${data.seed} (old export, no checkpoints)`;
  buildReplayMarkers(); syncReplayControls();
  show('screen-replay');
  return true;
}

// viewer state; render() branches to drawReplay() (ghost) while open;
// resim renders the real field through render()
const RV = { open:false, playing:false, t:0, speed:1, from:'screen-pause', mode:'ghost', data:null, live:null, checkpoints:[], acc:0 };
function replayFrameAt(t){
  const f = RP?.frames||[]; if (!f.length) return null;
  let lo=0, hi=f.length-1;
  while (lo<hi){ const mid=(lo+hi+1)>>1; if (f[mid].t<=t) lo=mid; else hi=mid-1; }
  return f[lo];
}
function openReplay(from){
  const data = replayExportData();
  if (data && resimDataUsable(data) && (data.finalStep||0)>30){
    openResim(data, from); return;
  }
  if (!RP || RP.frames.length<2){ banner('no replay yet — play a few seconds first'); return; }
  RV.mode='ghost'; RV.data=data; RV.live=null;
  RV.open = true; RV.from = from;
  RV.t = RP.frames[0].t;
  RV.playing = !settings.reduced; // reduced motion: starts paused, scrub manually
  $('replay-title').textContent = '↺ replay — last 30s (ghost)';
  buildReplayMarkers(); syncReplayControls();
  show('screen-replay');
}
function closeReplay(){
  const wasResim = RV.mode==='resim' || RV.live;
  RV.open = false; RV.playing = false;
  if (wasResim) closeResim();
  show(RV.from);
  if (RV.from==='screen-start') refreshStart();
}
function buildReplayMarkers(){
  const box = $('replay-markers'); box.innerHTML = '';
  const resim = RV.mode==='resim';
  const events = resim ? (RV.data.events||[]) : (RP?.events||[]);
  const f = RP?.frames||[];
  const t0 = resim ? 0 : (f[0]?.t||0);
  const span = resim ? Math.max(1, RV.data.finalStep||1)
    : Math.max(0.1, (f[f.length-1]?.t||0)-t0);
  for (const ev of events){
    const pos = resim ? (ev.step||0) : ev.t;
    if (pos<t0 || pos>t0+span) continue;
    let glyph=null, cls='';
    if (ev.type==='damage') glyph = ev.glyph||'✸';
    else if (ev.type==='levelup'){ glyph='▲'; cls='mk-level'; }
    else if (ev.type==='pick'){ glyph='◆'; cls='mk-pick'; }
    else if (ev.type==='boss') glyph='☠';
    if (!glyph) continue;
    const m = document.createElement('span');
    m.textContent = glyph; m.className = cls;
    m.style.left = ((pos-t0)/span*100)+'%';
    m.title = `${fmtTime(ev.t)} ${ev.type}${ev.source?' '+ev.source:''}${ev.amount?' -'+Math.round(ev.amount):''}${ev.id?' '+ev.id:''}`;
    m.onclick = ()=>{ RV.playing=false;
      if (RV.mode==='resim') resimSeekStep(ev.step||0);
      else { RV.t = ev.t; syncReplayControls(); } };
    box.appendChild(m);
  }
}
function syncReplayControls(){
  if (RV.mode==='resim' && RV.data){
    const finalStep = Math.max(1, RV.data.finalStep||1);
    $('replay-scrub').value = Math.round(clamp((G?.step||0)/finalStep,0,1)*1000);
    $('replay-time').textContent = `${fmtTime(G?.t||0)} · step ${G?.step||0}/${finalStep} · fw ${Math.ceil(G?.fw||0)} · hash ${stateHash(G)||'—'}`;
    $('btn-replay-play').textContent = RV.playing ? '⏸ pause' : '▶ play';
    $('btn-replay-speed').textContent = `speed ×${RV.speed}`;
    return;
  }
  const f = RP?.frames||[]; if (!f.length) return;
  const t0=f[0].t, t1=f[f.length-1].t, span=Math.max(0.1,t1-t0);
  $('replay-scrub').value = Math.round(clamp((RV.t-t0)/span,0,1)*1000);
  $('replay-time').textContent = `${fmtTime(RV.t)} / ${fmtTime(t1)} · fw ${replayFrameAt(RV.t)?.fw??'—'}`;
  $('btn-replay-play').textContent = RV.playing ? '⏸ pause' : '▶ play';
  $('btn-replay-speed').textContent = `speed ×${RV.speed}`;
}
function drawReplay(){
  const th = currentTheme();
  ctx.fillStyle = th.bg; ctx.fillRect(0,0,W,H);
  ctx.strokeStyle = th.grid; ctx.lineWidth = 1;
  for (let x=0;x<W;x+=28){ ctx.beginPath(); ctx.moveTo(x,0); ctx.lineTo(x,H); ctx.stroke(); }
  for (let y=0;y<H;y+=28){ ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(W,y); ctx.stroke(); }
  const fr = replayFrameAt(RV.t); if (!fr) return;
  const fy = fr.fy*H, ly = fr.ly*H;
  for (const z of fr.zones){
    ctx.strokeStyle = elColor(z[3]); ctx.lineWidth=2; ctx.setLineDash([6,5]);
    ctx.beginPath(); ctx.arc(z[0]*W, z[1]*H, z[2]*W, 0, 7); ctx.stroke(); ctx.setLineDash([]);
  }
  for (const pg of (fr.pegs||[])){ // peg lattice in ghost replay: ◉ solid / ○ breakable, charge pips
    ctx.strokeStyle='#d7e3f4'; ctx.lineWidth=2;
    ctx.beginPath(); ctx.arc(pg[0]*W, pg[1]*H, 7, 0, 7); ctx.stroke();
    ctx.fillStyle='#d7e3f4'; ctx.font='bold 11px monospace'; ctx.textAlign='center';
    ctx.fillText(pg[2]?'◉':'○', pg[0]*W, pg[1]*H+4);
    if (pg[3]) ctx.fillText('⚡'.repeat(Math.min(3,pg[3])), pg[0]*W, pg[1]*H-10);
  }
  for (const pu of (fr.powerups||[])){
    const def=POWERUPS.find(x=>x.id===pu[2]);
    ctx.strokeStyle='#ffd24d'; ctx.lineWidth=2.5; ctx.setLineDash([6,4]);
    ctx.beginPath(); ctx.arc(pu[0]*W,pu[1]*H,18,0,7); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle='#ffd24d'; ctx.font='bold 15px monospace'; ctx.textAlign='center';
    ctx.fillText(def?def.glyph:'✦', pu[0]*W, pu[1]*H+5);
  }
  for (const sh of (fr.shrapnel||[])){
    ctx.font=`bold ${sh[2]?26:20}px monospace`; ctx.textAlign='center';
    ctx.lineWidth=4; ctx.strokeStyle='#1a0d08'; ctx.strokeText('✸', sh[0]*W, sh[1]*H+8);
    ctx.fillStyle='#ffb199'; ctx.fillText('✸', sh[0]*W, sh[1]*H+8);
    if (sh[2]){ ctx.fillStyle='#ff7a59'; ctx.font='bold 13px monospace';
      ctx.fillText(`✸ -${sh[3]}`, sh[0]*W, fy-22); }
  }
  if (fr.combo>=2){ ctx.fillStyle='#ffd24d'; ctx.font='bold 18px monospace'; ctx.textAlign='right';
    ctx.fillText(`×${fr.combo} combo`, W-12, ly-40); }
  ctx.fillStyle = elColor('shield'); ctx.fillRect(0, fy, W, 5);
  ctx.font='13px monospace'; ctx.textAlign='center';
  for (let x=18;x<W;x+=36) ctx.fillText('⬡', x, fy+22);
  for (const e of fr.enemies){
    const x=e[0]*W, y=e[1]*H, r=Math.max(3,e[2]*W), col=elColor(e[5]);
    drawShape(e[4], x, y, r, '#1b2739', col);
    ctx.fillStyle=col; ctx.font=`bold ${Math.max(11,r)}px monospace`;
    ctx.fillText(elGlyph(e[5]), x, y+r*0.4);
    if (e[6]){ ctx.fillStyle='#ffd24d'; ctx.font='12px monospace'; ctx.fillText(e[6], x, y-r-12); }
    if (e[7] || e[3]<1){
      ctx.fillStyle='#0d1420'; ctx.fillRect(x-r, y-r-8, r*2, 4);
      ctx.fillStyle=e[7]?'#ffd24d':'#d7e3f4'; ctx.fillRect(x-r, y-r-8, r*2*e[3], 4);
    }
  }
  for (const b of fr.balls)
    drawShape(ELEMENTS[b[3]]?.shape||'circle', b[0]*W, b[1]*H, Math.max(2.5,b[2]*W), elColor(b[3]), '#0a0e14');
  // xp orbs above enemies+balls, same diamond/✦/pips as live (round 28);
  // absent in old exports — guarded, header labels the gap
  for (const o of (fr.xpOrbs||[])){
    const x=o[0]*W, y=o[1]*H, r=Math.max(5,o[2]*W);
    ctx.save(); ctx.translate(x,y); ctx.rotate(Math.PI/4);
    ctx.fillStyle='rgba(5,16,9,0.88)';
    ctx.beginPath(); ctx.rect(-r*0.86,-r*0.86,r*1.72,r*1.72); ctx.fill();
    ctx.fillStyle=o[5]?'#ffd24d':'#b8f7c9'; ctx.strokeStyle='#0c2b18'; ctx.lineWidth=2;
    ctx.beginPath(); ctx.rect(-r*0.72,-r*0.72,r*1.44,r*1.44); ctx.fill(); ctx.stroke();
    ctx.rotate(-Math.PI/4);
    ctx.fillStyle='#0c2b18'; ctx.font=`bold ${Math.round(r+3)}px monospace`;
    ctx.textAlign='center'; ctx.textBaseline='middle';
    ctx.fillText('✦',0,1); ctx.textBaseline='alphabetic';
    if (o[4]>0){ ctx.font='bold 9px monospace';
      const pips='▮'.repeat(Math.min(6,o[4]));
      ctx.lineWidth=3; ctx.strokeStyle='rgba(5,16,9,0.9)'; ctx.strokeText(pips,0,r+11);
      ctx.fillStyle='#ffd24d'; ctx.fillText(pips,0,r+11); }
    if (o[5]){ ctx.strokeStyle='#ffd24d'; ctx.lineWidth=2; ctx.setLineDash([4,4]);
      ctx.beginPath(); ctx.arc(0,0,r+5,0,7); ctx.stroke(); ctx.setLineDash([]); }
    ctx.restore();
  }
  for (const f of (fr.xpFlyers||[])){
    const k=clamp(f[3]||0,0,1), e=k*k;
    const x=f[0]*W+(W/2-f[0]*W)*e, y=f[1]*H+(26-f[1]*H)*e;
    ctx.fillStyle='#b8f7c9'; ctx.font='bold 13px monospace'; ctx.textAlign='center';
    ctx.fillText('✦',x,y);
  }
  const lx = fr.lx*W;
  ctx.strokeStyle = elColor('void'); ctx.lineWidth=2;
  ctx.beginPath(); ctx.arc(lx,ly,30,0,7); ctx.stroke();
  drawShape('triangle', lx, ly+8, 16, '#d7e3f4', elColor('fire'));
  ctx.fillStyle='#0a0e14'; ctx.font='bold 13px monospace'; ctx.fillText('▼', lx, ly+14);
  // damage attribution flash near the firewall, same glyphs as live play
  for (const ev of RP.events){
    if (ev.type!=='damage' || Math.abs(ev.t-RV.t)>0.35) continue;
    ctx.fillStyle='#ff7a59'; ctx.font='bold 18px monospace';
    ctx.fillText(`-${Math.round(ev.amount)} ${ev.glyph}`, W/2, fy-16);
  }
  ctx.fillStyle='#8494ab'; ctx.font='13px monospace'; ctx.textAlign='left';
  ctx.fillText(`↺ ghost ${fmtTime(fr.t)} · lv ${fr.level} · kills ${fr.kills} · ⬡ ${fr.fw}/${fr.fwMax} · armor ${fr.armor}`
    + (fr.xp!=null ? ` · ✦ xp ${Math.floor(fr.xp)}/${fr.xpNext} · orbs ${(fr.xpOrbs||[]).length}`
                   : ' · ✦ xp unrecorded (old export)'), 10, 24);
}


// ---------- running session log (oz round 15, debugging) ----------
// Structured whole-run event log from the code's perspective: offers shown,
// picks, damage with source, bosses, zero-day, ultimates, periodic state
// summaries. Bounded (cap + truncation counter), negligible perf (pushes
// only). Export .json / .log / clipboard from pause + crashdump; the debug
// bundle button packages this + the replay JSON together.
const BUILD = 'sigsegv round 39 (pool rack placement)';
let SL = null;
function sessionLogReset(){
  SL = { version:1, entries:[], truncated:0, lastSummary:-30, antiStallLogged:false };
}
function slog(type, data){
  if (RESIM || !SL) return;
  SL.entries.push(Object.assign({ t:G?r3(G.t):0, type }, data||{}));
  if (SL.entries.length>8000){
    const drop = SL.entries.length-8000;
    SL.entries.splice(0, drop); SL.truncated += drop;
  }
}
function buildSummary(){
  return { orbs:Object.assign({}, G.orbsOwned),
    picks:G.picks.map(p=>`${p.id} lv${p.lvl}`),
    sets:Object.keys(G.setsActive||{}), elements:elementPoints() };
}
function slogSummary(kind){
  if (!G) return;
  slog(kind||'summary', { level:G.level, kills:G.kills,
    fw:Math.round(G.fw), fwMax:Math.round(G.fwMax), armor:Math.floor(G.armor),
    enemies:G.enemies.length, build:buildSummary() });
}
// periodic summary + anti-stall phase marker, ticked from replayCapture
function sessionLogTick(){
  if (!SL || !G || G.paused || G.levelup || G.ended) return;
  if (G.t>=480 && !SL.antiStallLogged){
    SL.antiStallLogged = true;
    slog('anti-stall-phase', { note:'horde adapts: pierce/suppress/strip affixes enter' });
  }
  if (G.t - SL.lastSummary >= 30){ SL.lastSummary = G.t; slogSummary('summary'); }
}
function sessionLogData(){
  if (!SL) return null;
  return { game:'sigsegv', logVersion:1, build:BUILD,
    seed:RP?.seed||null, daily:RP?.daily||null,
    startedAt:RP?.startedAt||null, exportedAt:new Date().toISOString(),
    settings:Object.assign({}, settings), tuning:Object.assign({}, tuning),
    truncatedEntries:SL.truncated,
    note:SL.truncated?`oldest ${SL.truncated} entries dropped at 8000-entry cap`:'complete run log',
    entries:SL.entries };
}
function sessionLogText(){
  const d = sessionLogData(); if (!d) return '';
  const lines = [`# sigsegv session log — ${d.build}`,
    `# seed ${d.seed}${d.daily?' daily '+d.daily:''} started ${d.startedAt} exported ${d.exportedAt}`,
    `# settings ${JSON.stringify(d.settings)}`,
    d.truncatedEntries?`# WARNING truncated: ${d.note}`:'# complete run log'];
  for (const e of d.entries){
    const { t, type, ...rest } = e;
    const detail = Object.entries(rest).map(([k,v])=>
      `${k}=${typeof v==='object'?JSON.stringify(v):v}`).join(' ');
    lines.push(`[${fmtTime(t)}] ${type}${detail?' '+detail:''}`);
  }
  return lines.join('\n')+'\n';
}
function downloadText(name, text, type){
  const blob = new Blob([text], { type:type||'text/plain' });
  const file = (typeof File!=='undefined') ? new File([blob], name, { type:blob.type }) : null;
  if (file && navigator.canShare && navigator.canShare({ files:[file] })){
    navigator.share({ files:[file], title:name }).catch(()=>{}); return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href), 4000);
}
const logBaseName = () => `sigsegv-session-${RP?.seed||'run'}-${Math.round(G?.t||0)}s`;
function downloadSessionLogJson(){ downloadText(logBaseName()+'.json', JSON.stringify(sessionLogData(), null, 1), 'application/json'); }
function downloadSessionLogText(){ downloadText(logBaseName()+'.log', sessionLogText()); }
function copySessionLog(){
  const text = sessionLogText();
  if (navigator.clipboard?.writeText){
    navigator.clipboard.writeText(text).then(()=>banner('session log copied')).catch(()=>banner('copy failed — use .log download'));
  } else banner('clipboard unavailable — use .log download');
}
// full debug bundle: replay ghost + session log in one JSON
function downloadDebugBundle(){
  const bundle = { game:'sigsegv', bundleVersion:1, build:BUILD,
    exportedAt:new Date().toISOString(),
    replay:replayExportData(), sessionLog:sessionLogData() };
  downloadText(`sigsegv-debug-bundle-${RP?.seed||'run'}-${Math.round(G?.t||0)}s.json`,
    JSON.stringify(bundle), 'application/json');
}

let S = baseStats();
function rebuildStats(){
  S = baseStats();
  if (!G) return;
  // fwMax is derived: reset from base so blood pact / curses don't compound
  // on every rebuild (apply must be a pure stat derivation).
  G.fwMax = G.fwMaxBase || tuning.firewallHp;
  for (const pick of G.picks){
    const def = findDef(pick.id); if (!def) continue;
    for (let i=1;i<=pick.lvl;i++){
      if (def.apply) def.apply(S, G, i);
      if (pick.curses && i===1) for (const cid of pick.curses){
        const c = (def.cursePool||[]).find(x=>x.id===cid); if (c) c.apply(S,G);
      }
    }
  }
  for (const [defId, tids] of Object.entries(G.traits||{}))
    for (const tid of tids){
      const t = TRAITS.find(x=>x.id===tid);
      if (t?.apply) t.apply(S, G);
    }
  S.armorCap = Math.max(0, S.armorCap);
  // cap/max shrinkage (curse c-fw, blood pact) must not silently eat hp/armor:
  // record it in the damage log so the crashdump can name it.
  if (G.armor > S.armorCap && G.t>0) logDamage('⬡', G.armor-S.armorCap, 'armor cap shrank (curse)');
  G.armor = clamp(G.armor, 0, S.armorCap);
  if (G.fw > G.fwMax && G.t>0) logDamage('☠', G.fw-G.fwMax, 'firewall max shrank (curse)');
  G.fw = clamp(G.fw, 0, G.fwMax);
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
  if (S.fortressCurrent) e.dmgMul *= 1 + S.fortressCurrent * (G.armor/100);
  if (S.stillDmg && G.stillTime>=4/S.stillRate) e.dmgMul *= 1 + S.stillDmg;
  if (S.vampOverheal && G.armor>=S.armorCap-0.5 && S.armorCap>0) e.dmgMul *= 1.25;
  const pts = elementPoints();
  const distinctEls = Object.keys(pts).filter(k=>pts[k]>0).length;
  if (S.rainbow) e.dmgMul *= 1 + S.rainbow * distinctEls;
  if (S.rainbowLuck) e.luck += S.rainbowLuck * distinctEls;
  if (S.monoculture) e.dmgMul *= 1 + S.monoculture * Math.max(0,...Object.values(pts));
  if (G.setsActive.masterofnone) { e.dmgMul *= G.setsActive.masterofnone>=2?1.4:1.2; e.luck += G.setsActive.masterofnone>=2?6:3; }
  if (S.tithe){
    const curses = buildCurseCount();
    e.dmgMul *= 1 + S.tithePerCurse * curses;
    e.vampirePct += S.titheLifesteal * (1 + curses*0.5);
  }
  // taxonomy depth: scaling passives read live run state
  if (S.killScale) e.dmgMul *= 1 + Math.min(S.killCap, S.killScale * G.kills/100);
  if (S.timeScale){ e.dmgMul *= 1 + S.timeScale * (G.t/60);
    if (S.timeDouble && G.t>=600) e.dmgMul *= 2; }
  if (S.timeCd) e.cdMul *= 1 - Math.min(0.30, S.timeCd * (G.t/60));
  if (S.despScale){ const missing = 1 - G.fw/Math.max(1,G.fwMax);
    e.dmgMul *= 1 + S.despScale * missing;
    if (S.despCd) e.cdMul *= 1 - S.despCd * missing;
    if (S.despCrit && missing>0.7) e.critChance += S.despCrit; }
  if (S.crowdScale) e.dmgMul *= 1 + Math.min(S.crowdCap, S.crowdScale * G.enemies.length);
  if (S.meditateDmg && G.stillTime * S.meditateRate >= 2){
    e.dmgMul *= 1 + S.meditateDmg;
    if (S.meditateCd) e.cdMul *= 1 - S.meditateCd;
  }
  if (S.diceDmg) e.dmgMul *= 1 + S.diceDmg * (G.sacrificeStacks||0);
  if (S.diceLuckPer) e.luck += S.diceLuckPer * (G.sacrificeStacks||0);
  // combo thresholds + transient power-ups (round 18)
  if ((G.combo||0)>=25) e.critChance += 0.10;
  if ((G.combo||0)>=50) e.cdMul *= 0.85;
  if (powerActive('dmg')) e.dmgMul *= 1.30;
  if (powerActive('dmg2')) e.dmgMul *= 2;
  if (powerActive('cd')) e.cdMul *= 0.75;
  if (powerActive('nocd')) e.cdMul *= 0.15;
  if (powerActive('crit')) e.critChance += 0.20;
  e.luck += tuning.rarityLuck;
  return e;
}
function elementPoints(){
  const pts = {};
  for (const [id,lvl] of Object.entries(G.orbsOwned)){
    const def = findDef(id); if (!def) continue;
    if (def.elements?.length>=2){
      // hybrid split across every accumulated element (re-fusion: 3+)
      const share = (2 + (lvl-1)) / def.elements.length;
      for (const el of def.elements) pts[el] = (pts[el]||0) + share;
      continue;
    }
    pts[def.tags.element] = (pts[def.tags.element]||0) + 2 + (lvl-1);
  }
  for (const pick of G.picks){
    const def = findDef(pick.id); if (!def) continue;
    const el = def.tags.element;
    pts[el] = (pts[el]||0) + RARITY_POINTS[def.rarity] * pick.lvl;
  }
  // chaos counts as every element at half points for set bonuses (build-around)
  if (pts.chaos){
    for (const el of Object.keys(ELEMENTS))
      if (el!=='chaos') pts[el] = (pts[el]||0) + pts.chaos*0.5;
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

// ---------- prerequisites (oz round 3) ----------
// dead-without-X content stays out of the pool until a provider is in build.
function buildProvides(){
  const provided = new Set();
  for (const id of Object.keys(G.orbsOwned)){ const d=findDef(id); (d?.provides||[]).forEach(x=>provided.add(x)); }
  for (const pick of G.picks){ const d=findDef(pick.id); (d?.provides||[]).forEach(x=>provided.add(x)); }
  return provided;
}
function requiresMet(def){
  if (!def.requires) return true;
  return buildProvides().has(def.requires.effect);
}
function buildCurseCount(){
  let n = 0;
  for (const pick of G.picks){
    const def = findDef(pick.id);
    if (def?.rarity==='cursed') n += pick.lvl;
    n += (pick.curses||[]).length;
  }
  return n;
}
// curse stacks (dark): amplify damage taken. cap is a generous safety rail
// against literal infinity, not a balance nerf (oz: broken is fun).
function curseCapFor(ballLvl){
  return 10 + 3*Math.max(0,(ballLvl||1)-1) + S.curseCapBonus
    + (G.setsActive.eclipse>=2 ? 12 : 0);
}
function applyCurse(en, stacks, ballLvl){
  en.curseStacks = Math.min(curseCapFor(ballLvl), (en.curseStacks||0) + stacks);
  if (S.hexPulse && !en.dead && G){
    const total = S.hexScale ? G.enemies.reduce((a,o)=>a+(o.curseStacks||0),0) : 0;
    const dmg = S.hexPulse * (1 + total*0.03) * effStats().dmgMul;
    attrText('hexres', en.x, en.y-en.r-16, '☾ hex resonance', elColor('dark'));
    // resonance arcs ☾-to-☾: tethers to each enemy actually hit, no pulse ring
    for (const o of G.enemies)
      if (!o.dead && Math.hypot(o.x-en.x,o.y-en.y)<76){
        if (o!==en) arcFx(en.x, en.y, o.x, o.y, 'dark', 0.4);
        damageEnemy(o, dmg, 'dark', { quiet:o!==en }); }
    if (S.hexSpread){
      const near = G.enemies.find(o=>o!==en && !o.dead && !o.curseStacks && Math.hypot(o.x-en.x,o.y-en.y)<90);
      if (near) near.curseStacks = 1;
    }
  }
}
function cleanseEnemy(en, deep){
  const had = en.affixes.length;
  en.affixes = [];
  if (deep){ en.curseStacks = 0; en.armor = 0; }
  return had;
}
function deepestElement(){
  const pts = elementPoints();
  let best=null, bestV=-1;
  for (const [el,v] of Object.entries(pts)) if (v>bestV){ bestV=v; best=el; }
  return best;
}
function orbCooldown(def, e){
  const lvl = G.orbsOwned[def.id]||1;
  let cd = def.cooldown * orbLevelMods(def,lvl,G.traits?.[def.id]).cdMul * (e||effStats()).cdMul;
  if (S.monoCd && def.tags.element===deepestElement()) cd *= 1-S.monoCd;
  return Math.max(0.08, cd);
}

// ---------- offers ----------
// lv5 cap grammar (oz 2026-12-19): level five is the cap for most
// things that have a cap — qualitative steps per level, duplicates stop
// being dead picks. anomalous owned breaks the cap (the exception that
// proves it); cursed stays 5, secret duck stays 4. cap raise to lv6-8
// comes with the full ~20-minute version as a meta unlock (backlog).
const LEVEL_CAP = 5;
function levelCapFor(def){
  if (!def) return LEVEL_CAP;
  if (def.secret) return def.maxLevel || 4;
  if (def.rarity==='cursed') return 5;
  if (G?.picks?.some(x=>findDef(x.id)?.rarity==='anomalous')) return Infinity;
  return def.maxLevel || LEVEL_CAP;
}
function atLevelCap(def, lvl){ return lvl >= levelCapFor(def); }
function offerPool(){
  const fams = familiesTouched(), cap = familyCap();
  const famOK = def => !def.family || fams.has(def.family) || fams.size < cap;
  const pool = [];
  const orbCount = Object.keys(G.orbsOwned).length;
  for (const o of ORBS){
    if ((G.fusedParents||[]).includes(o.id)) continue; // consumed by fusion: gone for the run
    if (!famOK(o)) continue;
    if (!G.orbsOwned[o.id] && !requiresMet(o)) continue;
    if (G.orbsOwned[o.id] && atLevelCap(o, G.orbsOwned[o.id])) continue; // lv5 cap
    if (G.orbsOwned[o.id] || orbCount < orbSlotCap()) pool.push(o);
  }
  const passiveCount = G.picks.length;
  for (const p of [...PASSIVES, ...ANOMALOUS, ...CURSED]){
    if (!famOK(p)) continue;
    const owned = G.picks.find(x=>x.id===p.id);
    if (!owned && !requiresMet(p)) continue; // no dead picks (chain reaction w/o burn)
    if (owned && atLevelCap(p, owned.lvl)) continue; // lv5 cap (anomalous breaks it, cursed stays 5)
    if (owned || passiveCount < passiveSlotCap()) pool.push(p);
  }
  if (G.secretAvailable){
    const owned = G.picks.find(x=>x.id==='duck');
    if (!owned || owned.lvl < 4) pool.push(SECRET[0]);
  }
  return pool;
}

// ---------- fusions (oz 2026-12-19) ----------
// authored recipes = named special orbs, codex hints ???. generic: any
// two MAX-level (lv5) orbs fuse, effects stack, hybrid element (points
// split). fusion is NOT a level-up offer (Ball x Pit): a rare fusion
// bubble offers random level-ups OR fusing two lv5 orbs; a fused orb at
// lv5 can fuse again (triple hybrid, glyphs accumulate). consumes both
// parents, frees a slot, rarity = higher parent +1.
const RARITY_ORDER = ['common','uncommon','rare','epic','legendary','mythic'];
function makeFusedDef(aId, bId, recipeId){
  const a = findDef(aId), b = findDef(bId);
  if (!a || !b) return null;
  const recipe = recipeId ? FUSIONS.find(f=>f.id===recipeId)
    : FUSIONS.find(f=>f.parents.includes(aId) && f.parents.includes(bId));
  const dom = (RARITY_PIPS[a.rarity]||0) >= (RARITY_PIPS[b.rarity]||0) ? a : b;
  const rarIdx = Math.min(RARITY_ORDER.length-1,
    Math.max(RARITY_ORDER.indexOf(a.rarity), RARITY_ORDER.indexOf(b.rarity)) + 1);
  const behaviorPrio = ['pierce','boomerang','ghost','splitter','magnet','aoe','bounce'];
  const behavior = behaviorPrio.find(x=>a.tags.behavior===x || b.tags.behavior===x) || 'bounce';
  const effects = [...new Set([a.tags.effect, b.tags.effect,
    ...(a.effects||[]), ...(b.effects||[])].filter(Boolean))];
  // re-fusion (Ball x Pit): a fused parent contributes its leaf
  // parents + accumulated elements, so glyphs stack triple-hybrid style
  const leafParents = [...(a.parents||[aId]), ...(b.parents||[bId])];
  const elements = [...(a.elements||[a.tags.element]), ...(b.elements||[b.tags.element])];
  const def = {
    __custom:true, fusion:true, authored:!!recipe, recipeId:recipe?.id||null,
    id: recipe ? recipe.id : 'fuse:'+[...leafParents].sort().join('+'),
    name: recipe ? recipe.name : leafParents.map(id=>findDef(id)?.name||id).join('×'),
    kind:'orb', rarity:RARITY_ORDER[rarIdx], family:dom.family,
    parents:leafParents, directParents:[aId,bId], elements,
    tags:{ element:recipe?.element || dom.tags.element, behavior,
      effect:effects[0]||null, trigger:'on-hit' },
    effects,
    dmg:Math.round((a.dmg+b.dmg)*0.9*10)/10,
    cooldown:Math.round((a.cooldown+b.cooldown)/2*0.92*100)/100,
    speed:Math.round((a.speed+b.speed)/2), radius:Math.max(a.radius,b.radius),
    hits:Math.max(a.hits,b.hits)+1,
    desc: recipe ? recipe.desc
      : `${a.name} + ${b.name}: effects stack, hybrid ${elements.join('/')}`,
    provides:[...new Set([...(a.provides||[]), ...(b.provides||[])])],
  };
  for (const f of ['burnDps','burnTime','venomDps','venomTime','slowPct','slowTime',
                   'chain','magnet','split','explode'])
    if (a[f]!=null || b[f]!=null) def[f] = Math.max(a[f]||0, b[f]||0);
  for (const f of ['knockback','shred','armorPerHit','vampirePct'])
    if (a[f]!=null || b[f]!=null) def[f] = Math.round(((a[f]||0)+(b[f]||0))*0.85*100)/100;
  const aoe = [a.aoe,b.aoe].find(x=>x?.mode==='aura') || a.aoe || b.aoe;
  if (aoe) def.aoe = { ...aoe };
  if (recipe?.bonus){
    if (recipe.bonus.dmgMul) def.dmg = Math.round(def.dmg*recipe.bonus.dmgMul*10)/10;
    for (const f of ['explode','chain','knockback','armorPerHit','vampirePct'])
      if (recipe.bonus[f]!=null) def[f] = (def[f]||0) + recipe.bonus[f];
  }
  G.customOrbs = G.customOrbs || {};
  G.customOrbs[def.id] = def; CUSTOM_ORBS = G.customOrbs;
  return def;
}
function eligibleFusions(){
  const ids = Object.keys(G.orbsOwned).filter(id=>(G.orbsOwned[id]||0)>=5); // max level only (Ball x Pit)
  const out = [];
  for (let i=0;i<ids.length;i++) for (let j=i+1;j<ids.length;j++){
    const recipe = FUSIONS.find(f=>f.parents.includes(ids[i]) && f.parents.includes(ids[j]));
    out.push({ a:ids[i], b:ids[j], recipeId:recipe?.id||null, authored:!!recipe });
  }
  return out;
}
function fusionOffer(aId, bId, recipeId){
  const def = makeFusedDef(aId, bId, recipeId);
  return def ? { def, fusion:{ parents:[aId,bId], recipeId:def.recipeId } } : null;
}
function applyFusion(offer){
  const [aId,bId] = offer.fusion.parents;
  const def = offer.def;
  const lvl = Math.min(5, Math.max(G.orbsOwned[aId]||1, G.orbsOwned[bId]||1));
  const carriedTraits = [...new Set([...(G.traits?.[aId]||[]), ...(G.traits?.[bId]||[])])];
  delete G.orbsOwned[aId]; delete G.orbsOwned[bId];
  delete G.orbTimers[aId]; delete G.orbTimers[bId];
  // parents consumed everywhere (Ball x Pit rule): never re-offered,
  // in-flight parent balls become the fused orb, offline curse retargets.
  G.fusedParents = [...new Set([...(G.fusedParents||[]), aId, bId,
    ...(findDef(aId)?.parents||[]), ...(findDef(bId)?.parents||[])])];
  for (const ball of G.balls||[])
    if (ball.def && (ball.def.id===aId || ball.def.id===bId)) ball.def = def;
  if (G.offlineOrb===aId || G.offlineOrb===bId) G.offlineOrb = def.id;
  if (G.traits){ delete G.traits[aId]; delete G.traits[bId];
    if (carriedTraits.length) G.traits[def.id] = carriedTraits; }
  G.orbsOwned[def.id] = lvl;
  G.orbTimers[def.id] = 0;
  banner(`⬢ fusion: ${def.name} lv${lvl} (${findDef(aId)?.name||aId} + ${findDef(bId)?.name||bId})`);
  slog('fusion', { id:def.id, parents:[aId,bId], authored:def.authored, lvl, rarity:def.rarity });
  replayEvent('fusion', { id:def.id, parents:[aId,bId] });
  if (!RESIM && def.recipeId){
    codex.fusions[def.recipeId] = (codex.fusions[def.recipeId]||0)+1;
    store.set('codex', codex);
  }
  rebuildStats(); checkSets(); saveRun();
  return false;
}

// ---------- fusion bubble choice (Ball x Pit, oz 2026-12-19) ----------
// collect the rare fusion bubble -> choice screen: random level-ups
// across the build (count scales with run) OR fuse two max-level
// orbs (pick the pair). re-fusion allowed at lv5. step-indexed
// 'fusion-choice' replay input; random level-ups draw from run rng.
function fusionLevelupCount(){
  return Math.min(6, 2 + (rng()<0.5?1:0) + (G.t>240?1:0) + (G.t>480?1:0)
    + (Object.keys(G.orbsOwned).length + G.picks.length >= 6 ? 1 : 0));
}
function openFusionChoice(){
  G.fusionChoice = { stage:'root', first:null, levelups:fusionLevelupCount() };
  G.levelup = true;
  slog('fusion-choice-offer', { levelups:G.fusionChoice.levelups,
    eligible:eligibleFusions().length });
  replayEvent('fusion-choice', { phase:'offer', levelups:G.fusionChoice.levelups });
  renderFusionChoice();
}
function randomLevelupTargets(){
  const out = [];
  for (const [id,lvl] of Object.entries(G.orbsOwned)){
    const d = findDef(id); if (d && !atLevelCap(d,lvl)) out.push({ def:d, lvl });
  }
  for (const p of G.picks){
    const d = findDef(p.id); if (d && !atLevelCap(d,p.lvl)) out.push({ def:d, lvl:p.lvl });
  }
  return out;
}
function applyRandomLevelups(n){
  const gained = [];
  for (let i=0;i<n;i++){
    const targets = randomLevelupTargets();
    if (!targets.length) break;
    const { def } = targets[Math.floor(rng()*targets.length)];
    let newLvl;
    if (def.kind==='orb'){ G.orbsOwned[def.id]++; newLvl = G.orbsOwned[def.id]; }
    else { const p = G.picks.find(x=>x.id===def.id); p.lvl++; newLvl = p.lvl; }
    gained.push(`${def.name} lv${newLvl}`);
    slog(def.kind==='orb'?'orb-level':'passive-level',
      { id:def.id, lvl:newLvl, via:'fusion-bubble' });
    maybeEvolution(def, newLvl);
  }
  rebuildStats(); checkSets();
  banner(gained.length ? `⬢ random level-ups: ${gained.join(' · ')}`
    : '⬢ everything is maxed — nothing to level');
  slog('fusion-choice-levelups', { gained });
  return gained;
}
function finishFusionChoice(){
  G.fusionChoice = null;
  if (G.evoPending){ renderEvolution(); return; }
  G.levelup = false; if (!RESIM) hideScreens();
  if (G.pendingLevelups>0){ G.pendingLevelups--; openLevelup(); }
  saveRun();
}
function applyFusionChoice(inp){
  if (!G.fusionChoice) return false;
  if (inp.action==='levelups'){
    applyRandomLevelups(G.fusionChoice.levelups);
  } else if (inp.action==='fuse'){
    const [a,b] = inp.parents||[];
    if ((G.orbsOwned[a]||0)<5 || (G.orbsOwned[b]||0)<5) return false;
    const offer = fusionOffer(a,b,null);
    if (!offer) return false;
    applyFusion(offer);
  } else return false;
  finishFusionChoice();
  return true;
}
function renderFusionChoice(){
  const fc = G.fusionChoice; if (!fc || RESIM) return;
  G.levelup = true;
  const box = $('cards'); box.innerHTML = '';
  const card = (html, onclick, cls='r-epic') => {
    const btn = document.createElement('button');
    btn.className = 'card ' + cls; btn.innerHTML = html;
    btn.onclick = onclick; box.appendChild(btn); return btn;
  };
  if (fc.stage==='root'){
    $('levelup-title').textContent = '⬢ fusion bubble — choose';
    card(`<div class="cname">⬆ random level-ups ×${fc.levelups}</div>
      <div class="ctags">fusion bubble</div>
      <div>${fc.levelups} random level-ups across your build (orbs + passives, caps respected, evolutions trigger)</div>`,
      () => { replayInput('fusion-choice', { action:'levelups' });
              applyFusionChoice({ action:'levelups' }); });
    const pairs = eligibleFusions();
    const btn = card(`<div class="cname">⬢ fuse two max-level orbs</div>
      <div class="ctags">fusion bubble · ${pairs.length} pair${pairs.length===1?'':'s'} eligible</div>
      <div>${pairs.length
        ? 'pick two lv5 orbs: they become one orb, effects stack, slot freed. authored recipes get their name.'
        : 'needs two orbs at lv5 (max). none eligible yet — take the level-ups.'}</div>`,
      () => { fc.stage='first'; renderFusionChoice(); });
    btn.disabled = !pairs.length;
    $('btn-reroll').textContent = 'fusion bubble'; $('btn-reroll').disabled = true;
    $('btn-skip').textContent = 'choose one'; $('btn-skip').disabled = true;
  } else {
    const ids = Object.keys(G.orbsOwned).filter(id=>(G.orbsOwned[id]||0)>=5
      && id!==fc.first);
    $('levelup-title').textContent = fc.stage==='first'
      ? '⬢ fuse — pick first orb (lv5)' : '⬢ fuse — pick second orb (lv5)';
    for (const id of ids){
      const d = findDef(id);
      let note = '';
      if (fc.first){
        const recipe = FUSIONS.find(f=>f.parents.includes(fc.first) && f.parents.includes(id));
        note = recipe ? `<div>⬢ authored recipe: <b>${recipe.name}</b></div>`
          : '<div class="dim">generic fusion: effects stack</div>';
      }
      card(`<div class="cname">${(d.elements||[d.tags.element]).map(e=>ELEMENTS[e].glyph).join('⬢')} ${d.name} lv5</div>
        <div class="ctags">${d.rarity} · ${(d.elements||[d.tags.element]).join('/')} · ${d.tags.behavior}</div>${note}`,
        () => {
          if (fc.stage==='first'){ fc.first = id; fc.stage='second'; renderFusionChoice(); }
          else { const parents=[fc.first,id];
            replayInput('fusion-choice', { action:'fuse', parents });
            applyFusionChoice({ action:'fuse', parents }); }
        });
    }
    $('btn-reroll').textContent = '↩ back'; $('btn-reroll').disabled = false;
    $('btn-reroll').onclick = () => { fc.stage='root'; fc.first=null;
      $('btn-reroll').onclick = doReroll; renderFusionChoice(); };
    $('btn-skip').textContent = 'pick an orb'; $('btn-skip').disabled = true;
  }
  show('screen-levelup');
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
  // chosen ultimates appear as a card when conditions are met — but declining
  // one throttles it (oz round 5): 1st decline = 4-level offer cooldown,
  // 2nd decline = converts to an armed button, never eats a pick slot again.
  for (const ult of ULTIMATES.filter(u=>u.trigger==='chosen')){
    const st = G.ultOffer[ult.id] || {};
    if (st.armed) continue;
    if (G.level < (st.cooldownUntilLevel||0)) continue;
    if (G.t >= ult.gate && ultPointsMet(ult, elementPoints()) && !G.ended)
      offers.push({ ultimate:ult });
  }
  const avail = pool.slice();
  while (offers.length < n && avail.length){
    let total = avail.reduce((a,d)=>a+weightOf(d),0);
    if (G.guaranteedRare) total = avail.filter(d=>RARITY_PIPS[d.rarity]>=3).reduce((a,d)=>a+weightOf(d),0) || total;
    let r = rng()*total, idx = 0;
    for (let i=0;i<avail.length;i++){
      if (G.guaranteedRare && RARITY_PIPS[avail[i].rarity]<3) continue;
      r -= weightOf(avail[i]); if (r<=0){ idx=i; break; } idx=i;
    }
    const def = avail.splice(idx,1)[0];
    const offer = { def };
    if (def.cursePool){
      const owned = G.picks.find(p=>p.id===def.id);
      if (owned){
        // duplicate anomalous (round 28 audit): curses are the first-take
        // price (lv1 text: "and the curses below"; later levels name no
        // new price), so the card shows the curses already borne and
        // says no new curse — never a fresh roll that won't be applied.
        // the old fresh roll is still drawn and discarded so the rng
        // stream (and pre-fix resim exports) stay aligned; it is simply
        // never shown or applied.
        const poolCopy = def.cursePool.slice();
        for (let i=0;i<(def.curseCount||1) && poolCopy.length;i++)
          poolCopy.splice(Math.floor(rng()*poolCopy.length),1);
        offer.curses = (owned.curses||[])
          .map(cid=>def.cursePool.find(c=>c.id===cid)).filter(Boolean);
        offer.cursesBorne = true;
      } else { // rolled per offer from themed pool, shown on card
        const poolCopy = def.cursePool.slice(), curses = [];
        for (let i=0;i<(def.curseCount||1) && poolCopy.length;i++)
          curses.push(poolCopy.splice(Math.floor(rng()*poolCopy.length),1)[0]);
        offer.curses = curses;
      }
    }
    offers.push(offer);
  }
  // fusion never appears here (Ball x Pit): it arrives as a rare
  // field bubble with its own choice screen, gated on two lv5 orbs.
  if (offers.some(o=>o.def && RARITY_PIPS[o.def.rarity]>=4)) G.pity = 0;
  else { G.pity += S.pityRate||1; if (S.pityFeedsZeroDay) G.zeroDay.meter += 0.5; }
  G.guaranteedRare = false;
  return offers;
}
function applyOffer(offer){
  if (offer.ultimate){ replayEvent('ultimate-pick', { id:offer.ultimate.id });
    slog('ultimate-pick', { id:offer.ultimate.id }); startEnding(offer.ultimate); return; }
  if (offer.fusion) return applyFusion(offer);
  replayEvent('pick', { id:offer.def.id, curses:(offer.curses||[]).map(c=>c.id) });
  slog('pick', { id:offer.def.id, kind:offer.def.kind, rarity:offer.def.rarity,
    curses:(offer.curses||[]).map(c=>c.id) });
  const def = offer.def;
  if (def.kind === 'orb'){
    G.orbsOwned[def.id] = (G.orbsOwned[def.id]||0) + 1;
  } else {
    const owned = G.picks.find(p=>p.id===def.id);
    if (owned) owned.lvl++;
    else G.picks.push({ id:def.id, lvl:1, curses:(offer.curses||[]).map(c=>c.id) });
    if (def.id==='duck' && !RESIM){ codex.secret = Math.max(codex.secret, G.picks.find(p=>p.id==='duck').lvl); store.set('codex',codex); }
  }
  rebuildStats();
  if (def.id==='plating') gainArmor(25); // one-time grant, not in apply
  slog(def.kind==='orb'?'orb-level':'passive-level', { id:def.id,
    lvl:def.kind==='orb'?G.orbsOwned[def.id]:G.picks.find(p=>p.id===def.id)?.lvl });
  checkSets(); saveRun();
  const newLvl = def.kind==='orb' ? G.orbsOwned[def.id]
    : G.picks.find(p=>p.id===def.id)?.lvl;
  return maybeEvolution(def, newLvl);
}

// ---------- evolution traits (oz 2026-12-19) ----------
// at lv3 and lv5 an orb/passive evolves: pick 1 of 3 traits from the
// data-driven pool (generic + element + family + authored). shown in
// pause/cards, step-indexed replay input, session-logged.
function evolutionTierFor(def, lvl){
  if (lvl===3) return 1;
  if (lvl===5) return 2;
  return 0;
}
function maybeEvolution(def, lvl){
  const tier = evolutionTierFor(def, lvl);
  if (!tier) return false;
  const taken = G.traits?.[def.id] || [];
  if (taken.some(tid=>TRAITS.find(t=>t.id===tid)?.tier===tier || taken.length>=tier)) {
    // already evolved at this tier (or beyond): count check covers tier0 traits
    if (taken.length>=tier) return false;
  }
  const pool = traitPoolFor(def, tier).filter(t=>!taken.includes(t.id));
  if (!pool.length) return false;
  const options = [];
  const avail = pool.slice();
  while (options.length<3 && avail.length)
    options.push(avail.splice(Math.floor(rng()*avail.length),1)[0].id);
  if (G.evoPending){ // random level-ups can evolve several at once: queue
    (G.evoQueue=G.evoQueue||[]).push({ id:def.id, tier, lvl, options });
    slog('evolution-offer', { id:def.id, tier, lvl, options, queued:true });
    replayEvent('evolution', { id:def.id, tier, options });
    return true;
  }
  G.evoPending = { id:def.id, tier, lvl, options };
  slog('evolution-offer', { id:def.id, tier, lvl, options });
  replayEvent('evolution', { id:def.id, tier, options });
  return true;
}
function applyEvolution(traitId){
  const ev = G.evoPending; if (!ev) return false;
  if (!ev.options.includes(traitId)) return false;
  G.traits = G.traits || {};
  (G.traits[ev.id] = G.traits[ev.id] || []).push(traitId);
  const t = TRAITS.find(x=>x.id===traitId);
  slog('evolution-pick', { id:ev.id, tier:ev.tier, trait:traitId, name:t?.name });
  replayEvent('evolution-pick', { id:ev.id, trait:traitId });
  banner(`${findDef(ev.id)?.name||ev.id} evolved: ${t?.glyph||''} ${t?.name||traitId}`);
  G.evoPending = (G.evoQueue||[]).shift() || null;
  rebuildStats(); saveRun();
  return true;
}
function renderEvolution(){
  const ev = G.evoPending; if (!ev) return;
  const def = findDef(ev.id);
  G.levelup = true;
  if (!RESIM) $('levelup-title').textContent =
    `⬆ evolution — ${def?.name||ev.id} lv${ev.lvl} · pick a trait`;
  slog('evolution-shown', { id:ev.id, tier:ev.tier, options:ev.options });
  if (RESIM) return;
  const box = $('cards'); box.innerHTML = '';
  for (const tid of ev.options){
    const t = TRAITS.find(x=>x.id===tid); if (!t) continue;
    const btn = document.createElement('button');
    btn.className = 'card r-evolution';
    btn.innerHTML = `<div class="cname">${t.glyph} ${t.name}</div>
      <div class="ctags">evolution tier ${ev.tier} · ${def?.name||ev.id}</div>
      <div>${t.desc}</div>`;
    btn.onclick = () => {
      replayInput('evo', { id:ev.id, trait:tid });
      applyEvolution(tid);
      if (G.evoPending){ renderEvolution(); return; }
      if (G.mode==='pool'){ poolFinishLevelup(); return; }
      G.levelup = false; hideScreens();
      if (G.pendingLevelups>0){ G.pendingLevelups--; openLevelup(); }
    };
    box.appendChild(btn);
  }
  $('btn-reroll').textContent = 'evolution is forever';
  $('btn-reroll').disabled = true;
  $('btn-skip').textContent = 'no skipping evolution';
  $('btn-skip').disabled = true;
  show('screen-levelup');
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
      slog('set-unlock', { id:set.id, tier });
      if (!RESIM){ codex.sets[set.id] = Math.max(codex.sets[set.id]||0, tier); store.set('codex',codex); }
    }
  }
}
function pairSynergyActive(){
  const effects = new Set();
  for (const id of Object.keys(G.orbsOwned)){ const d=findDef(id); if(d?.tags.effect) effects.add(d.tags.effect); (d?.effects||[]).forEach(x=>effects.add(x)); }
  for (const p of G.picks){ const d=findDef(p.id); if(d?.tags.effect) effects.add(d.tags.effect); }
  return PAIR_SYNERGIES.filter(s=>s.needs.every(n=>effects.has(n)));
}

// ---------- spawning ----------
let W=400, H=700;
const firewallY = () => 178; // ward line under the launcher; horde climbs the field
const launcherY = () => 132;
function spawnEnemy(force){
  const t = G.t;
  const types = ENEMIES.filter(e=>t>=e.from);
  let def = force?.def;
  if (!def){
    let total = types.reduce((a,e)=>a+e.weight,0), r = rng()*total;
    for (const e of types){ r-=e.weight; if(r<=0){ def=e; break; } def=e; }
  }
  const affinities = ['neutral','neutral','fire','wood','void','poison','shield','holy','dark','frost','earth','metal','lightning','air','chaos'];
  const FAM_BY_AFFINITY = { fire:'pyro', wood:'verdant', void:'void', shield:'aegis', poison:'venom',
    holy:'lumen', dark:'umbral', frost:'rime', lightning:'storm', air:'storm', earth:'terra', metal:'terra', neutral:'kinetic', chaos:null };
  const affinity = def.forceAffinity || (t<40 ? 'neutral' : choice(affinities));
  // horde catches up compositionally (oz balance goal): gentle early ramp,
  // quadratic late escalation so qualitative leveling can't outrun it forever
  const hpScale = (1 + t/65) * (1 + Math.pow(Math.max(0,t-150)/115, 2))
    * (1 + Math.max(0,t-300)/55) * tuning.enemyHp; // overclock phase: even broken builds end
  const en = {
    def, affinity, x: rand(30, W-30), y: H + 30, r: def.radius,
    hp: def.hp*hpScale, maxHp: def.hp*hpScale, speed: def.speed*rand(0.85,1.15),
    dmg: def.dmg * (1 + Math.max(0,t-160)/115) * (1 + Math.max(0,t-300)/70) * (1 + Math.max(0,t-480)/240), xp: def.xp, affixes:[], burn:0, burnDps:0, venom:0, venomDps:0,
    slow:0, slowPct:0, chew:0, kbVy:0, stun:0, elite:false, name:null, armor:0, flash:0, curseStacks:0,
    family:FAM_BY_AFFINITY[affinity], seed:rng()*10,
  };
  const affixChance = clamp(0.04 + t/600, 0, 0.4);
  if (rng() < affixChance) addAffix(en);
  // anti-stall: past 8:00 a second affix roll ramps in (0% at 8:00 → 50% at 12:00)
  if (t>=480 && rng() < clamp((t-480)/240,0,1)*0.5) addAffix(en);
  if (force?.elite){
    en.elite = true; en.name = choice(ELITE_NAMES);
    en.hp = en.maxHp = en.maxHp * 6; en.r *= 1.5; en.dmg *= 1.6; en.xp *= 6;
    addAffix(en); addAffix(en);
    if (t>=480) addAffix(en, 'stripper'); // ⌫ elites strip armor on impact
    banner(`elite: ${en.name}`);
    slog('elite-spawn', { name:en.name, affinity:en.affinity, affixes:en.affixes.map(a=>a.id) });
  }
  G.enemies.push(en);
  return en;
}
function addAffix(en, forceId){
  const w = rarityWeights(G.t, effStats().luck, 0);
  const avail = AFFIXES.filter(a=>!en.affixes.some(x=>x.id===a.id)
    && (!a.from || G.t>=a.from) && (!a.eliteOnly || en.elite));
  if (!avail.length) return;
  // past 8:00 the horde answers: anti-stall affixes weighted up as ramp grows
  const weightOf = a => (w[a.rarity]||1) * (a.antiStall ? 1 + antiStallRamp()*5 : 1);
  let aff = forceId ? avail.find(a=>a.id===forceId) : null;
  if (!aff){
    let total = avail.reduce((a,x)=>a+weightOf(x),0), r = rng()*total; aff = avail[0];
    for (const a of avail){ r -= weightOf(a); if (r<=0){ aff=a; break; } }
  }
  en.affixes.push(aff);
  if (aff.hpMul){ en.hp*=aff.hpMul; en.maxHp*=aff.hpMul; }
  if (aff.speedMul) en.speed*=aff.speedMul;
  if (aff.armor) en.armor+=aff.armor;
}
function spawnBoss(def){
  def = def || BOSS;
  const hpScale = (1 + G.t/300) * tuning.enemyHp;
  const hp = def.hp * hpScale;
  const boss = { def, affinity: def.id==='kernelpanic'?'void':def.id==='memleak'?'dark':'shield',
    x:W/2, y:H+60, r:def.radius, hp, maxHp:hp,
    speed:def.speed, dmg:def.dmg * (1+Math.max(0,G.t-480)/240), xp:def.xp,
    affixes: def.id==='kernelpanic' ? AFFIXES.filter(a=>a.id==='piercer'||a.id==='suppressor') : [],
    burn:0, burnDps:0, venom:0, venomDps:0,
    slow:0, slowPct:0, chew:0, kbVy:0, stun:0, elite:true, boss:true, mega:!!def.mega,
    name:def.name, armor:0, flash:0, vulnUntil: def.id==='captcha'?0:G.t+99999, glyphTimer:0, spawnTimer:2 };
  G.boss = boss; G.bossSpawnedAt = G.t;
  G.enemies.push(boss);
  replayEvent('boss', { id:def.id, name:def.name });
  slog('boss-spawn', { id:def.id, name:def.name, hp:Math.round(boss.hp), mega:!!def.mega });
  banner(`${def.mega?'mega-boss':'phase boss'}: ${def.name} — ${def.mechanic}`);
  sfx('boss');
  return boss;
}

// ---------- combat ----------
function fireOrb(def, fromX, fromY, ghost, opts={}){
  const lvl = G.orbsOwned[def.id]||1;
  const mods = orbLevelMods(def, lvl, G.traits?.[def.id]);
  G.fireCount++;
  const checksumCrit = S.checksum && G.fireCount % S.checksumEvery === 0;
  const crit = checksumCrit || rng() < S.critChance;
  const critMul = checksumCrit ? S.checksumMul : 2;
  if (checksumCrit && S.checksumRefund)
    for (const id of Object.keys(G.orbTimers)) G.orbTimers[id] = Math.max(0, G.orbTimers[id]-S.checksumRefund);
  let count = opts.count || mods.count;
  if (!opts.count){ // fork() twin cast
    count += S.twinBonus||0;
    if (S.twinEvery && G.fireCount % S.twinEvery === 0) count += 1;
  }
  const sp = def.speed * tuning.orbSpeed * mods.speedMul * S.orbSpeedMul;
  for (let i=0;i<count;i++){
    // oz ruling: balls shoot straight down. steering moves the launcher,
    // never the angle; multi-shots fly parallel (x-offset only). off-center
    // variability exists only as a curse (aimDeviationDeg, ± uniform).
    const ang = S.aimDeviationDeg ? rand(-S.aimDeviationDeg, S.aimDeviationDeg)*Math.PI/180 : 0;
    G.balls.push({
      def, lvl, mods, x:fromX+(count>1?(i-(count-1)/2)*16:0), y:fromY,
      vx:Math.sin(ang)*sp, vy:Math.cos(ang)*sp,
      r:def.radius * mods.radiusMul * S.orbRadiusMul * (crit?1.7:1),
      hitsLeft:def.hits + mods.hitsBonus + S.orbHitsBonus, life:6, crit, ghost:!!ghost,
      dmg: def.dmg * mods.dmgMul * (crit?critMul:1) * (opts.dmgMul||1),
      hitCd:new Map(), returning:false, trail:[],
    });
  }
}
function damageEnemy(en, amount, element, opts={}){
  if (en.hp<=0) return;
  if (en.affixes?.some(a=>a.phased) && Math.floor(G.t*0.7+(en.seed||0))%2===0 && !opts.bypassShield){
    if (rng()<0.3) addText(en.x, en.y-en.r-6, '◐ phased', '#cfd8e6'); return; }
  if (en.affixes?.some(a=>a.mirror) && amount>20 && rng()<0.25){
    addText(en.x, en.y-en.r-6, '⧉ mirrored', '#ffd24d'); amount *= 0.25; }
  if (en.boss && G.t >= en.vulnUntil && !opts.bypassShield){
    addText(en.x, en.y-en.r-8, 'shielded', '#cfd8e6'); return;
  }
  let dmg = amount * (AFFINITY[element]?.[en.affinity] ?? 1);
  if (en.curseStacks) dmg *= 1 + en.curseStacks * (S.curseAmp + (G.setsActive.eclipse?0.06:0));
  if (en.curseStacks && S.cursedVuln) dmg *= 1 + S.cursedVuln;
  if (S.absolutionBonus && (en.affinity==='dark' || en.curseStacks>0)) dmg *= 1 + S.absolutionBonus;
  if (element==='holy' && G.setsActive.dawn && (en.affinity==='dark'||en.affinity==='void')) dmg *= 1.4;
  if (S.execute && en.hp < en.maxHp*0.2){ dmg *= 1 + S.execute;
    attrText('execute', en.x, en.y-en.r-14, '☠ execute', '#ffd24d'); }
  if (S.rootedVuln && en.slow>0) dmg *= 1 + S.rootedVuln;
  if (S.chillVuln && en.chill>0) dmg *= 1 + S.chillVuln;
  if (S.shatter && en.frozen>0) dmg *= 1.8;
  if (S.prismSplash && opts.crit){ dmg *= 1.3;
    glyphPop(en.x, en.y, 'chaos', '✳'); // crit multiplier only — no splash radius exists
    attrText('prism', en.x, en.y-en.r-14, '✳ prism splash', elColor('chaos')); }
  if (en.affinity==='shield' && element!=='poison' && element!=='void') dmg *= 0.55;
  if (G.setsActive.kindling>=2 && en.burn>0) dmg *= 1.25;
  if (opts.deleteArmor) en.armor = 0;
  if (en.armor>0 && element!=='poison'){
    const absorbed = Math.min(en.armor, dmg * (element==='void'?0.5:1));
    en.armor -= absorbed; dmg -= absorbed;
  }
  en.hp -= dmg; en.flash = 0.08;
  const thornAff = en.affixes?.find(a=>a.thorn);
  if (thornAff && en.hp>0 && G.t>(en.thornCd??-1) && amount>0){ // triggers on hit, even if armor ate it
    en.thornCd = G.t + 1;
    addText(en.x, en.y-en.r-14, '✦ thorned', '#ffd24d');
    damageFirewall(thornAff.thorn, 'neutral', en.x, '✦', { source:'thorned affix' });
  }
  if (dmg>=3) sfx('hit', element);
  if (settings.dmgnum && dmg>=1 && !opts.quiet) addText(en.x+rand(-8,8), en.y-en.r, String(Math.round(dmg)),
    opts.crit ? '#ffd24d' : '#d7e3f4', opts.crit);
  const vamp = (opts.vampirePct||0) + S.vampirePct;
  if (vamp>0 && dmg>0){
    gainArmor(dmg*vamp*0.35);
    if (S.vampRepair) gainFw(dmg*vamp*S.vampRepair);
    G.particles.push({kind:'tether', x:en.x, y:en.y, life:0.35, max:0.35, element:'poison'});
  }
  if (en.hp<=0) killEnemy(en, element);
}
function killEnemy(en, element){
  if (en.dead) return; en.dead = true;
  G.kills++;
  comboKill();
  if (powerActive('explodekills')){
    burst(en.x, en.y, 'fire', 16, 76);
    attrText('explodekills', en.x, en.y-en.r-12, '✸ kill explosion', elColor('fire'));
    for (const o of G.enemies)
      if (o!==en && !o.dead && Math.hypot(o.x-en.x,o.y-en.y)<76)
        damageEnemy(o, 18*effStats().dmgMul, 'fire');
  }
  if (S.harvestEvery && G.kills % S.harvestEvery === 0){
    addText(W/2, firewallY()+40, '木 harvest', elColor('wood'), true);
    burst(W/2, firewallY()+60, 'wood', 24); burstFx(W/2, firewallY()+60, 'wood', 190, {kind:'arc'}); // harvest nova: downward arc
    for (const o of G.enemies){
      if (o.dead || Math.hypot(o.x-W/2, o.y-(firewallY()+60)) > 190+o.r) continue;
      damageEnemy(o, S.harvestDmg*effStats().dmgMul, 'wood');
      if (S.harvestRoot && !o.dead){ o.slow=Math.max(o.slow,2); o.slowPct=Math.max(o.slowPct,0.5); }
    }
    if (S.harvestRepair) gainFw(S.harvestRepair);
  }
  if (S.killSpeed) for (const id of Object.keys(G.orbTimers))
    G.orbTimers[id] = Math.max(0, G.orbTimers[id]-0.02);
  if (S.absolution){
    const missing = 1 - G.fw/G.fwMax;
    let heal = S.absolutionHeal * (0.25 + missing) + (en.elite ? S.absolutionElite : 0);
    heal = Math.min(heal, G.absolutionBudget||0);
    G.absolutionBudget = Math.max(0, (G.absolutionBudget||0) - heal);
    gainFw(heal);
    if (S.absolutionOverflow && G.fw>=G.fwMax-0.01)
      gainArmor(heal*0.5);
    if (heal>0.2)
      G.particles.push({kind:'tether', x:en.x, y:en.y, life:0.35, max:0.35, element:'holy'});
    if (S.absolutionCleanse)
      for (const o of G.enemies) if(!o.dead && Math.hypot(o.x-en.x,o.y-en.y)<90) cleanseEnemy(o, true);
  }
  if (S.titheBurst && en.curseStacks>0) burstFx(en.x, en.y, 'dark', 80);
  if (S.titheBurst && en.curseStacks>0)
    for (const o of G.enemies) if(o!==en && !o.dead && Math.hypot(o.x-en.x,o.y-en.y)<80)
      applyCurse(o, Math.ceil(en.curseStacks/2), 1);
  dropXpOrb(en); // xp is physical now (oz): sweep it or lose it
  sfx('kill');
  burst(en.x, en.y, en.affinity, en.elite?26:10);
  if (en.def.splits) for (let i=0;i<en.def.splits;i++){
    const child = spawnEnemy({def:ENEMIES[0]});
    child.x = en.x+rand(-24,24); child.y = Math.max(en.y+rand(-10,10), firewallY()+26);
    child.hp = child.maxHp = en.maxHp*0.35; child.r = 11;
  }
  if (en.affixes.some(a=>a.explode) && S.canopyBlockExplode){
    // canopy ate the blast: show the absorb, don't just omit the shrapnel
    glyphPop(en.x, en.y, 'wood', '❧'); // negation marker, not an area
    addText(en.x, en.y-en.r-12, '❧ canopy absorbed ✸', elColor('wood'), true, true);
  }
  if (en.affixes.some(a=>a.explode) && !S.canopyBlockExplode){
    // explosive affix (oz round 21: bundle seed 2338250099 — shrapnel
    // fired 3x for -25.5, killing blow included, oz never saw it: one
    // 18px glyph, 0.5s flight, amid 27-51 enemies). now a volley:
    // 5 shards, staggered arcs, trails, target marker on the firewall,
    // warning text with the damage number. information, not particles:
    // never gated by particles/reduced-motion, own array, cap-safe.
    const dmg = en.affixes.find(a=>a.explode).explode;
    burst(en.x, en.y, 'fire', 18);
    glyphPop(en.x, en.y, 'fire', '✸');
    addText(en.x, en.y-en.r-14, `✸ shrapnel incoming -${Math.round(dmg)}`, '#ff7a59', true, true);
    slog('shrapnel-spawn', { dmg:Math.round(dmg*10)/10, x:Math.round(en.x), y:Math.round(en.y) });
    replayEvent('shrapnel', { dmg:Math.round(dmg) });
    const dist = Math.max(60, en.y - firewallY());
    const dur = clamp(0.55 + dist/700, 0.75, 1.25); // readable flight, even point-blank
    const tx = clamp(en.x, 24, W-24);
    for (let i=0;i<5;i++){
      const spread = (i-2)*16;
      G.shrapnel.push({ x:en.x, y:en.y, sx:en.x+spread*0.4, sy:en.y,
        tx:clamp(tx+spread,16,W-16), ty:firewallY(), t:-i*0.07, dur,
        dmg: i===2 ? dmg : 0, main:i===2, trail:[] });
    }
    if (G.shrapnel.length>60) G.shrapnel.splice(0, G.shrapnel.length-60);
  }
  if (S.cdRefundOnKill){ for (const id of Object.keys(G.orbTimers))
      G.orbTimers[id] = Math.max(0, G.orbTimers[id]-S.cdRefundOnKill);
    attrText('cdrefund', G.launcherX*W, launcherY()-58, '↺ cooldown refund', '#9fe8c1'); }
  if (S.pactRepair){ gainFw(S.pactRepair);
    attrText('pactrepair', en.x, en.y-en.r-12, '🩸 pact repair', elColor('poison')); }
  if (en.elite && S.gcEliteArmor){ gainArmor(S.gcEliteArmor);
    addText(en.x, en.y-en.r-14, `♻ gc armor +${S.gcEliteArmor}`, '#9fe8c1', true, true); }
  if (S.wildfirePop && en.burn>0 && !S.chainReaction){
    burst(en.x, en.y, 'fire', 14);
    for (const o of G.enemies) if(o!==en&&!o.dead&&Math.hypot(o.x-en.x,o.y-en.y)<70){
      arcFx(en.x, en.y, o.x, o.y, 'fire', 0.4); // flames jump to neighbors actually hit
      damageEnemy(o, 8*effStats().dmgMul, 'fire'); }
  }
  if (S.chainReaction && en.burn>0){
    burst(en.x, en.y, 'fire', 22);
    glyphPop(en.x, en.y, 'fire', '🜂');
    const blasts = S.chainEcho ? [1, 0.5] : [1];
    for (const scale of blasts)
      for (const other of G.enemies)
        if (other!==en && !other.dead && Math.hypot(other.x-en.x,other.y-en.y)<S.chainRadius){
          if (scale===1) arcFx(en.x, en.y, other.x, other.y, 'fire', 0.42); // fire tether to ignited neighbor
          other.burn = Math.max(other.burn, S.chainBurnTime);
          other.burnDps = Math.max(other.burnDps, 6*effStats().burnMul);
          damageEnemy(other, 12*S.chainDmgMul*scale*effStats().dmgMul, 'fire');
        }
    if (S.chainClusterBurn)
      for (const other of G.enemies)
        if (!other.dead && Math.hypot(other.x-en.x,other.y-en.y)<S.chainRadius*1.4){
          other.burn = Math.max(other.burn, S.chainBurnTime+1);
          other.burnDps = Math.max(other.burnDps, 6*effStats().burnMul);
        }
  }
  if (en.elite && !en.boss){ slog('elite-kill', { name:en.name, affinity:en.affinity,
      affixes:en.affixes.map(a=>a.id) });
    G.guaranteedRare = true; G.rerolls++; banner('elite down: rare+ guaranteed, +1 reroll'); }
  if (en.boss){
    slog('boss-kill', { id:en.def.id, name:en.name, mega:!!en.mega, kills:G.kills });
    banner(en.mega ? 'segfault prime killed — universe collapse recorded' : `${en.name} down`);
    G.guaranteedRare = true; G.rerolls+=2;
    if (en.mega && !RESIM){ codex.universeCollapse = (codex.universeCollapse||0)+1; store.set('codex',codex); }
    if (G.boss===en) G.boss=null;
    sfx('bossdown');
  }
}
// every xp multiplier in one place, evaluated at COLLECT time for xp
// orbs (round 28 audit): the flyer carries the locked value, so combo
// lapsing / a power-up expiring / gc level changing mid-flight cannot
// change what lands. instant gains (peg break, meditation) evaluate
// live, which is their collect moment.
function xpMultiplierNow(source){
  return S.xpMul * tuning.xpRate
    * ((G.combo||0)>=10 ? 1.25 : 1)
    * (powerActive('xp') ? 1.5 : 1) * (powerActive('xp2') ? 2 : 1)
    * (source==='gc' ? (S.gcValueMul||1) : 1);
}
function gainXp(n, opts={}){
  G.xp += opts.locked ? n : n * xpMultiplierNow();
  while (G.xp >= G.xpNext){
    G.xp -= G.xpNext; G.level++; replayEvent('levelup', { level:G.level }); slog('levelup', { level:G.level, kills:G.kills });
    if (S.ascendDmg){
      const dmg = S.ascendDmg * (S.ascendScale ? 1+G.level*0.15 : 1) * effStats().dmgMul;
      addText(G.launcherX*W, launcherY()-40, '✚ ascension', elColor('holy'), true);
      burst(G.launcherX*W, launcherY()+40, 'holy', 22); burstFx(G.launcherX*W, launcherY()+40, 'holy', S.ascendScale?260:170, {kind:'arc'}); // ascension: downward arc
      for (const o of G.enemies){
        if (o.dead || Math.hypot(o.x-G.launcherX*W, o.y-launcherY()) > (S.ascendScale?260:170)) continue;
        damageEnemy(o, dmg, 'holy');
        if (S.ascendCleanse && !o.dead) cleanseEnemy(o, false);
      }
      gainArmor(S.ascendArmor);
      if (S.ascendRepair) gainFw(S.ascendRepair);
    }
    if (S.gcOverflow){ const ov=Math.min(12, G.xp*0.6); gainArmor(ov);
      if (ov>0.5) attrText('gcoverflow', G.launcherX*W, launcherY()-58, `♻ gc overflow armor +${Math.round(ov)}`, '#9fe8c1', true); }
    G.xpNext = Math.round(6 + G.level*3.6 + G.level*G.level*0.12); // quadratic tail: lv40+ slows down
    G.pendingLevelups = (G.pendingLevelups||0)+1;
    sfx('level');
  }
}

// ---------- xp orbs (oz 2026-12-19) ----------
// kills drop physical xp orbs. low-friction (oz found sweeping
// annoying): orbs drift toward you — finger if touching, else the
// launcher — slowly accelerating, baseline magnet radius, expire ~20s.
// sweeping still collects faster; gc unchanged. elites/bosses drop big
// orbs. budget cap 60 on screen: overflow merges
// into an existing orb, multiplying its value (grows + tier pips) so
// hectic has a ceiling and value is never lost. magnet radius stat +
// magnet power-up pull orbs to the finger. garbage collector sweep
// auto-collects a level-scaled share as it passes. collecting extends
// combo decay slightly. pointer position is step-recorded (resim).
const XP_ORB_CAP = 60, XP_ORB_LIFE = 20, XP_BASE_MAGNET = 110;
function dropXpOrb(en){
  const value = en.xp * (en.boss?1:1);
  if (!G.xpOrbs) G.xpOrbs = [];
  if (G.xpOrbs.length >= XP_ORB_CAP){
    // merge into the nearest orb: value multiplies up, tier pips grow
    let best=null, bd=1e18;
    for (const o of G.xpOrbs){ const d=(o.x-en.x)**2+(o.y-en.y)**2; if(d<bd){bd=d;best=o;} }
    if (best){ best.value += value; best.tier = Math.min(6, Math.floor(Math.log2(1+best.value)));
      best.r = Math.min(20, 7+best.tier*2.2+(best.big?5:0)); best.age = Math.min(best.age, XP_ORB_LIFE-6);
      glyphPop(best.x, best.y, 'holy', '✦'); return best; }
  }
  const big = !!(en.elite || en.boss);
  const orb = { x:en.x, y:en.y, vx:rand(-26,26), vy:rand(-10,34),
    value, tier:Math.min(6,Math.floor(Math.log2(1+value))), big,
    r: big?13:7.5, age:0, life:XP_ORB_LIFE, seed:rng()*10 };
  orb.r += orb.tier*1.4;
  G.xpOrbs.push(orb);
  return orb;
}
function collectXpOrb(orb, source){
  orb.dead = true;
  // lock the full multiplier stack now (gc swept value, xpMul, combo,
  // xp power-ups, tuning rate): what you collect is what lands.
  const mul = xpMultiplierNow(source);
  const value = orb.value * mul;
  G.xpFlyers.push({ x:orb.x, y:orb.y, value, t:0, dur:0.38, tier:orb.tier,
    locked:true, mul:r3(mul), source });
  if (G.combo>0) G.comboTimer = Math.min(COMBO_WINDOW, (G.comboTimer||0)+0.12);
  slog('xp-collect', { value:r3(value), source, tier:orb.tier });
}
function magnetRadiusNow(){
  // baseline magnet for everyone (low-friction xp); attractor/power-up widen it
  return Math.max(XP_BASE_MAGNET, S.magnetRadius||0, powerActive('magnet') ? 190 : 0);
}
function xpOrbTick(dt){
  if (!G.xpOrbs) G.xpOrbs = [];
  if (!G.xpFlyers) G.xpFlyers = [];
  // fly-to-bar: xp lands on arrival, bar feedback reads as a haul
  for (const f of G.xpFlyers){
    f.t += dt;
    // locked flyers land at their collect-time value; pre-round-28
    // checkpoint flyers (no locked flag) keep the old arrival-time math
    if (f.t>=f.dur && !f.done){ f.done=true; gainXp(f.value, { locked:!!f.locked }); }
  }
  G.xpFlyers = G.xpFlyers.filter(f=>!f.done);
  const ptr = G.pointer || {x:0.5,y:0.5,active:false};
  // drift target: your finger while touching, else the launcher itself
  const px = ptr.active ? ptr.x*W : G.launcherX*W;
  const py = ptr.active ? ptr.y*H : launcherY();
  const magR = magnetRadiusNow();
  // garbage collector sweep: line crosses the field, collects its share
  const gcLvl = G.picks.find(p=>p.id==='gc')?.lvl || 0;
  if (gcLvl>0 && S.gcSweepPeriod>0){
    const period = S.gcSweepPeriod;
    G.gcSweepPrevX = G.gcSweepX;
    G.gcSweepX = ((G.t/period)%1) * (W+40) - 20;
    if (G.gcSweepPrevX>=0 && G.gcSweepX>=G.gcSweepPrevX){
      for (const orb of G.xpOrbs){
        if (orb.dead) continue;
        if (orb.x>=G.gcSweepPrevX && orb.x<G.gcSweepX && rng() < S.gcSweepPct)
          collectXpOrb(orb, 'gc');
      }
    }
  } else { G.gcSweepX = -1; G.gcSweepPrevX = -1; }
  for (const orb of G.xpOrbs){
    if (orb.dead) continue;
    orb.age += dt;
    if (orb.age >= orb.life){
      orb.dead = true;
      glyphPop(orb.x, orb.y, 'neutral', '✦'); // expired: visible loss
      slog('xp-expire', { value:r3(orb.value) });
      continue;
    }
    // drift to you: pop settles, then homes slowly, accelerating with
    // age (gentle at first so drops read, committed by ~8s). no rng.
    orb.vx *= Math.pow(0.12, dt); orb.vy *= Math.pow(0.12, dt);
    orb.x += (orb.vx + Math.sin(G.t*2.2+orb.seed)*5) * dt;
    orb.y += orb.vy * dt;
    const dx = px-orb.x, dy = py-orb.y, d = Math.hypot(dx,dy);
    if (d < (S.collectRadius||58) + orb.r){
      collectXpOrb(orb, ptr.active ? 'finger' : 'drift'); continue; }
    const homing = Math.min(175, 12 + orb.age*orb.age*1.15);
    orb.x += dx/(d||1) * homing * dt;
    orb.y += dy/(d||1) * homing * dt;
    if (d < magR){
      // inside magnet radius: stream in fast (attractor pull stat scales)
      const pull = (560 * (1 - d/magR) + 160) * (S.magnetPull||1);
      orb.x += dx/(d||1) * pull * dt;
      orb.y += dy/(d||1) * pull * dt;
    }
    orb.x = clamp(orb.x, 10, W-10);
    orb.y = clamp(orb.y, launcherY()-30, H-16);
  }
  G.xpOrbs = G.xpOrbs.filter(o=>!o.dead);
}
// drawn ABOVE enemies+balls (round 28 audit: dense horde occluded the
// economy), below particles/texts so firewall attribution stays on top.
// dark backing diamond + outline + ✦ glyph + tier pips: readable by
// shape/count, nothing by color alone (protanomaly-safe).
function renderXpOrbs(){ // visual-site: xp-orbs
  for (const orb of (G.xpOrbs||[])){
    const remain = orb.life - orb.age;
    // expiry blink is motion: reduced motion gets no blink, a steady
    // thicker shrinking ring + countdown pips instead (round 28)
    const blink = !settings.reduced && remain<4 && Math.floor(G.t*6)%2===0;
    ctx.save();
    ctx.globalAlpha = blink ? 0.3 : 1;
    ctx.translate(orb.x, orb.y);
    const r = orb.r;
    ctx.rotate(Math.PI/4); // diamond, not another circle
    ctx.fillStyle = 'rgba(5,16,9,0.88)'; // backing: separates from horde bodies
    ctx.beginPath(); ctx.rect(-r*0.86,-r*0.86,r*1.72,r*1.72); ctx.fill();
    ctx.fillStyle = orb.big ? '#ffd24d' : '#b8f7c9';
    ctx.strokeStyle = '#0c2b18'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.rect(-r*0.72,-r*0.72,r*1.44,r*1.44); ctx.fill(); ctx.stroke();
    ctx.rotate(-Math.PI/4);
    ctx.fillStyle = '#0c2b18'; ctx.font = `bold ${Math.round(r+3)}px monospace`;
    ctx.textAlign='center'; ctx.textBaseline='middle';
    ctx.fillText('✦', 0, 1);
    ctx.textBaseline='alphabetic';
    // tier pips under merged orbs: value reads without color
    if (orb.tier>0){ ctx.font='bold 9px monospace';
      const pips = '▮'.repeat(Math.min(6,orb.tier));
      ctx.lineWidth=3; ctx.strokeStyle='rgba(5,16,9,0.9)';
      ctx.strokeText(pips, 0, r+11);
      ctx.fillStyle='#ffd24d'; ctx.fillText(pips, 0, r+11); }
    if (orb.big){ ctx.strokeStyle='#ffd24d'; ctx.lineWidth=2; ctx.setLineDash([4,4]);
      ctx.beginPath(); ctx.arc(0,0,r+5,0,7); ctx.stroke(); ctx.setLineDash([]); }
    // expiry ring shrinks in last 3s
    if (remain<4){ ctx.strokeStyle='#ff7a59'; ctx.lineWidth=settings.reduced?3.5:2;
      ctx.beginPath(); ctx.arc(0,0,r+8,-Math.PI/2,-Math.PI/2+Math.PI*2*(remain/4)); ctx.stroke();
      if (settings.reduced){ // steady countdown pips: 3→1, no blink
        const left = clamp(Math.ceil(remain),1,3);
        ctx.font='bold 10px monospace';
        const pips = '▮'.repeat(left) + '▯'.repeat(3-left);
        ctx.lineWidth=3; ctx.strokeStyle='rgba(5,16,9,0.9)';
        ctx.strokeText(pips, 0, -r-11);
        ctx.fillStyle='#ff7a59'; ctx.fillText(pips, 0, -r-11); } }
    ctx.restore();
  }
  // fly-to-bar stream
  for (const f of (G.xpFlyers||[])){
    const k = clamp(f.t/f.dur,0,1), e = k*k;
    const x = f.x + (W/2-f.x)*e, y = f.y + (26-f.y)*e;
    ctx.fillStyle='#b8f7c9'; ctx.font='bold 13px monospace'; ctx.textAlign='center';
    ctx.fillText('✦', x, y);
  }
  // magnet radius at the finger: honest area, faint dashed
  const magR = magnetRadiusNow();
  if (G.pointer?.active){
    const enhanced = magR > XP_BASE_MAGNET;
    ctx.strokeStyle=`rgba(168,230,255,${enhanced?0.5:0.22})`; ctx.lineWidth=1.6; ctx.setLineDash([6,7]);
    ctx.beginPath(); ctx.arc(G.pointer.x*W, G.pointer.y*H, magR, 0, 7); ctx.stroke();
    ctx.setLineDash([]);
    if (enhanced){ ctx.fillStyle='rgba(168,230,255,0.9)'; ctx.font='bold 11px monospace'; ctx.textAlign='center';
      ctx.fillText('金 magnet', G.pointer.x*W, G.pointer.y*H-magR-6); }
  }
}

// anti-stall escalation (oz round 7): past 8:00 the horde fields answers to
// armor/healing builds. ramp 0 at 8:00 → 1 at 12:00, keeps growing slowly after.
function antiStallRamp(){ return G ? clamp((G.t-480)/240, 0, 1.5) : 0; }
// repair suppression: temporary healing/armor-gain reduction, applied by
// suppressor impacts. visible: ⊘ icon + % + timer on the firewall bar.
function gainMul(){ return (G && G.t < (G.suppressUntil||0)) ? 1-(G.suppressMag||0) : 1; }
function gainFw(n){ if (n>0) G.fw = clamp(G.fw + n*gainMul(), 0, G.fwMax); }
function gainArmor(n){ if (n>0) G.armor = clamp(G.armor + n*gainMul(), 0, S.armorCap); }
function logDamage(glyph, amount, source){
  if (!G || G.ended || !(amount>0.05)) return; // killing blow logs before endRun
  G.damageLog = G.damageLog || [];
  G.damageLog.push({ t:G.t, glyph, amount, source:source||'unknown' });
  replayEvent('damage', { glyph, amount:r3(amount), source:source||'unknown' });
  slog('firewall-damage', { glyph, amount:r3(amount), source:source||'unknown',
    fw:Math.round(G.fw), armor:Math.floor(G.armor) });
  if (G.damageLog.length>12) G.damageLog.splice(0, G.damageLog.length-12);
}
function damageFirewall(amount, element, impactX, sourceGlyph, opts={}){
  if (powerActive('invuln')){
    attrText('invuln', impactX||W/2, firewallY()-30, '⬡ invulnerable', elColor('shield'));
    return;
  }
  const fwBefore = G.fw, armorBefore = G.armor;
  let dmg = amount * (S.impactMul||1) * (G.setsActive.terra ? 0.85 : 1);
  // attunement: deep element points resist that affinity's chewing (spec §3)
  const pts = elementPoints();
  if (element && pts[element]) dmg *= clamp(1 - pts[element]*0.012, 0.6, 1);
  if (S.stillness) dmg *= 1 - clamp(G.stillTime*S.stillRate/4,0,1)*S.stillBlockCap;
  if (opts.pierce){ // ⇓ armor-piercing: fraction bypasses armor entirely
    const through = dmg*opts.pierce; G.fw -= through; dmg -= through;
    const absorbed = Math.min(G.armor, dmg); G.armor-=absorbed; G.fw -= (dmg-absorbed);
  }
  else if (element==='poison'){ G.fw -= dmg; } // poison bypasses armor
  else if (element==='void'){
    const absorbed = Math.min(G.armor, dmg*0.5); G.armor-=absorbed; G.fw -= (dmg-absorbed);
  } else {
    const absorbed = Math.min(G.armor, dmg); G.armor-=absorbed; G.fw -= (dmg-absorbed);
  }
  if (G.fw < fwBefore) comboBreach(); // breach = hp actually lost
  G.fwFlash = 0.28; if (impactX!=null) G.fwImpactX = impactX;
  // attribution (oz round 5): every firewall hit names its source by glyph,
  // on the impact point, as a floating number, and on the firewall bar.
  const glyph = sourceGlyph || (element && ELEMENTS[element] ? ELEMENTS[element].glyph : '✸');
  G.fwImpactGlyph = glyph;
  const lost = Math.max(0, (fwBefore-G.fw) + (armorBefore-G.armor));
  G.lastFwHit = { t:G.t, amount:lost, glyph, element:element||null, source:opts.source||null };
  logDamage(glyph, lost, opts.source || (element?`${element} impact`:'impact'));
  if (lost>=0.5) addText(G.fwImpactX||W/2, firewallY()-18, `-${Math.round(lost)} ${glyph}`, '#ff7a59', lost>=15, true);
  if (S.backfireDmg && lost>=0.5 && !G.ended){
    const bx = G.fwImpactX||W/2;
    addText(bx, firewallY()+26, '✸ backfire', elColor('fire'));
    burst(bx, firewallY()+20, 'fire', 14);
    burstFx(bx, firewallY(), 'fire', S.backfireRadius, {kind:'cone'}); // retaliation fan
    for (const o of G.enemies){
      // conical check matches the visual: downward fan from impact point,
      // half-angle ~55° from vertical, reach = backfireRadius
      const dx=o.x-bx, dy=o.y-firewallY();
      if (o.dead || dy < -o.r || Math.hypot(dx,dy) > S.backfireRadius+o.r) continue;
      if (Math.abs(dx) > Math.max(26, dy*1.43) + o.r) continue;
      damageEnemy(o, S.backfireDmg*effStats().dmgMul, 'fire');
      if (!o.dead && S.backfireIgnite) igniteEnemy(o, 1);
      if (!o.dead && S.backfireKb) o.kbVy = Math.max(o.kbVy||0, 130);
    }
    if (S.backfireArmor) gainArmor(S.backfireArmor);
  }
  if (S.despKb && G.fw < G.fwMax*0.3){
    let shoved = false;
    for (const o of G.enemies) if (!o.dead && o.y < firewallY()+70){
      o.kbVy = Math.max(o.kbVy||0, 80); shoved = true; }
    if (shoved) attrText('despkb', G.fwImpactX||W/2, firewallY()+44, '🜂 desperation shove', elColor('fire'));
  }
  if (settings.shake && !settings.reduced) G.shake = Math.min(7, G.shake+3);
  if (lost>=1) sfx('breach');
  if (G.fw<=0 && !G.ended){ G.fw=0; endRun(null); }
}
// aoe burst/nova ring fx (oz round 16: "bursts are not visible", "novas
// are not visible either"). root cause: burst() was ONLY 12-20 tiny 4px
// sparks living 0.25-0.6s, radius never drawn, fully gated by
// reduced-motion / particles=0, and silently dropped when the 420-particle
// cap filled in late chaos. a burst ring is gameplay information (where
// damage just landed, at what radius), so it is NOT a particle: it draws
// above enemies, expands to the true radius, holds, then fades; reduced
// motion gets a static full-radius ring that holds and fades (no expansion,
// no rotation, no strobe); particles setting never gates it.
function burstFx(x,y,element,radius,opts={}){ // visual-site: burst-fx
  if (!G || !(radius>0)) return;
  const fx = G.burstsFx = G.burstsFx || [];
  // opts.kind: 'ring' (true area) | 'arc' (downward segment, firewall-
  // centered) | 'spokes' (halo ✚ rays to true radius) | 'cone' (backfire
  // retaliation fan) | 'cracks' (seismic fissures). circle only when the
  // effect really is a circle (oz round 20 circle audit).
  fx.push({ x, y, element, r:radius, t:0, dur:opts.dur||0.72, kind:opts.kind||'ring' });
  if (fx.length>48) fx.splice(0, fx.length-48); // bounded; oldest drops
}
// glyph pop (round 20 honesty pass): event markers that affect nothing at
// a radius get a glyph + short radial spokes at the point — no area ring
// lying about reach. information, not particles: never motion/particle gated.
function glyphPop(x,y,element,glyph){ // visual-site: glyph-pop
  if (!G) return;
  const fx = G.popsFx = G.popsFx || [];
  fx.push({ x, y, element, glyph:glyph||ELEMENTS[element]?.glyph||'✸', t:0, dur:0.55 });
  if (fx.length>40) fx.splice(0, fx.length-40);
}
// jagged arc between two points (chain/tether/resonance language).
// element picks color; glyph head optional. deterministic offsets in render.
function arcFx(x,y,tx,ty,element,life){
  if (!G) return;
  G.particles.push({kind:'arc', x, y, tx, ty, life:life||0.36, max:life||0.36, element});
}
function burst(x,y,element,n,radius){
  if (radius) burstFx(x,y,element,radius);
  if (settings.reduced || settings.particles===0) return;
  n = Math.round(n*settings.particles);
  for (let i=0;i<n && G.particles.length<420;i++)
    // cosmetic only: Math.random so particle settings never perturb the
    // seeded gameplay stream (replay resim must not depend on particles)
    G.particles.push({kind:'spark', x, y, vx:(Math.random()*2-1)*130, vy:(Math.random()*2-1)*130,
      life:0.25+Math.random()*0.35, max:0.6, element});
}
function addText(x,y,str,color,big,force){
  // force = firewall attribution: never dropped by the floating-text cap,
  // late-game chaos was silently swallowing damage numbers (oz round 12).
  if (G.texts.length>40 && !force) return;
  if (force && G.texts.length>60) G.texts.splice(0, G.texts.length-60);
  G.texts.push({x,y,str,color,life:0.8,big:!!big});
}
function banner(msg){
  if (RESIM) return;
  const el = $('banner'); el.textContent = msg; el.classList.remove('hidden');
  clearTimeout(banner._t); banner._t = setTimeout(()=>el.classList.add('hidden'), 2600);
}

// ---------- ultimates / endings ----------
function declineOfferedUltimates(){
  for (const offer of (G.currentOffers||[])){
    if (!offer.ultimate) continue;
    const ult = offer.ultimate;
    const st = G.ultOffer[ult.id] = G.ultOffer[ult.id] || { declines:0, cooldownUntilLevel:0, armed:false };
    st.declines++;
    slog('ultimate-decline', { id:ult.id, declines:st.declines });
    if (st.declines >= 2 && !st.armed){
      st.armed = true;
      refreshArmedButton();
      banner(`${ult.glyph} ${ult.name} armed`);
      slog('ultimate-armed', { id:ult.id, via:'second-decline' });
    } else {
      st.cooldownUntilLevel = G.level + 4;
    }
  }
}
function ultPointsMet(ult, pts){
  if (ult.elements) return Object.entries(ult.elements).every(([el,n])=>(pts[el]||0)>=n);
  return (pts[ult.element]||0) >= ult.points;
}
function ultElementLabel(ult){
  return ult.elements ? Object.keys(ult.elements).join('+') : ult.element;
}
function refreshArmedButton(){
  if (RESIM) return;
  const btn = $('btn-ultimate'); if (!btn || !G) return;
  const id = (G.armedUltimates||[])[0] ||
    ULTIMATES.find(u=>u.trigger==='chosen' && G.ultOffer[u.id]?.armed)?.id;
  if (!id){ btn.classList.add('hidden'); return; }
  const ult = ULTIMATES.find(u=>u.id===id);
  btn.textContent = `${ult.glyph} ${ult.name} armed — fire it`;
  btn.classList.remove('hidden');
}
function checkUltimates(dt){
  const pts = elementPoints();
  for (const ult of ULTIMATES){
    if (G.t < ult.gate || G.ended || G.ending) continue;
    if (!ultPointsMet(ult, pts)) continue;
    if (ult.trigger==='inevitable'){
      G.ultProgress[ult.id] = (G.ultProgress[ult.id]||0) + dt/14;
      if (ult.id==='worldtree') G.treeProgress = G.ultProgress[ult.id];
      if (G.ultProgress[ult.id]>=1){ startEnding(ult); return; }
    } else if (ult.trigger==='armed' && !(G.armedUltimates||[]).includes(ult.id)){
      G.armedUltimates.push(ult.id);
      if (ult.id==='supernova') G.supernovaArmed = true;
      banner(`${ult.name} armed`);
      slog('ultimate-armed', { id:ult.id, via:'points' });
      refreshArmedButton();
    }
    // chosen ultimates are injected into level-up offers by rollOffers
  }
}
const ENDING_DURATION = 4.8; // multi-second staged sequence, tap to skip after 0.8s
function startEnding(ult){
  if (G.ending || G.ended) return;
  slog('ultimate-fire', { id:ult.id, trigger:ult.trigger });
  sfx('ultimate');
  G.ending = { ult, t:0, seed:rng()*1000 };
  G.levelup=false;
  if (!RESIM){ $('screen-levelup').classList.add('hidden');
    $('btn-supernova').classList.add('hidden');
    $('btn-ultimate').classList.add('hidden'); }
}
function endRun(ult){
  if (G.ended) return; G.ended = true;
  replaySnapshot(); // final ghost frame, incl. the killing moment
  replayEvent('ending', { id:ult?ult.id:'segfault' });
  slogSummary('final-summary');
  if (RESIM) return; // resim: state is the deliverable, no codex/ui writes
  slog('ending', { id:ult?ult.id:'segfault', level:G.level, kills:G.kills,
    cause:ult?ult.name:((G.damageLog||[]).length
      ? `${G.damageLog[G.damageLog.length-1].glyph} ${G.damageLog[G.damageLog.length-1].source}` : 'unknown') });
  store.del('save');
  codex.runs++;
  let themeUnlockedNow = null;
  if (ult){
    codex.endings[ult.id] = (codex.endings[ult.id]||0)+1;
    if (!codex.themes[ult.id]){
      codex.themes[ult.id] = true;
      themeUnlockedNow = THEMES.find(t=>t.unlock===ult.id);
    }
  }
  // cursed observed payoff recorded after the run (spec §5)
  for (const pick of G.picks){
    const def = findDef(pick.id);
    if (def?.rarity==='cursed') codex.cursed[def.id] = { lvl:pick.lvl, note:def.secret(pick.lvl).note };
  }
  const score = Math.round(G.kills*10 + G.t*5 + G.level*50) * (ult?2:1) * ((G.comboBest||0)>=100?2:1);
  if (!codex.best || score>codex.best.score) codex.best = { score, time:Math.round(G.t), ending:ult?ult.id:'segfault' };
  const endKey = ult?ult.id:'segfault';
  const prevBest = codex.bestByEnding[endKey];
  if (!prevBest || score>prevBest.score)
    codex.bestByEnding[endKey] = { score, time:Math.round(G.t), level:G.level, kills:G.kills };
  store.set('codex', codex);
  $('end-title').textContent = ult ? `${ult.glyph} ${ult.name} — ${ult.ending}` : 'segmentation fault (core dumped)';
  const pts = elementPoints();
  $('crashdump').textContent =
`exit code: ${ult?0:139}
seed: ${G.seed}${G.daily?' daily '+G.daily:''} · traits: ${seedTraits(G.seed).labels.join(', ')}
ending: ${ult?ult.name+' ('+ult.trigger+')':'firewall breached'+((G.damageLog||[]).length?` by ${G.damageLog[G.damageLog.length-1].glyph} ${G.damageLog[G.damageLog.length-1].source}`:'')}
time: ${fmtTime(G.t)}   level: ${G.level}   kills: ${G.kills}
score: ${score}${(G.comboBest||0)>=100?' (combo ×100: score ×2)':''}   best combo: ×${G.comboBest||0}
orbs: ${Object.entries(G.orbsOwned).map(([id,l])=>`${findDef(id).name} lv${l}`).join(', ')}
passives: ${G.picks.map(p=>`${findDef(p.id).name} lv${p.lvl}`).join(', ')||'none'}
elements: ${Object.entries(pts).filter(([,v])=>v>0).map(([k,v])=>`${ELEMENTS[k].glyph}${v}`).join(' ')}
sets: ${Object.keys(G.setsActive).join(', ')||'none'}${!ult && (G.damageLog||[]).length?`\nlast hits: ${G.damageLog.slice(-3).map(d=>`${d.glyph} -${Math.round(d.amount)} ${d.source} @${fmtTime(d.t)}`).join(' · ')}`:''}${themeUnlockedNow?`\ntheme unlocked: ${themeUnlockedNow.name} ${themeUnlockedNow.glyph}`:''}`;
  show('screen-end'); $('hud').classList.add('hidden');
}


// deterministic hash for ending set-dressing (stable frame to frame)
function eHash(n){ const x = Math.sin(n*127.1+311.7)*43758.5453; return x-Math.floor(x); }
function updateEnding(dt){
  const { ult, t } = G.ending;
  const cx = W/2, cy = H*0.45, lx = G.launcherX*W, ly = launcherY();
  const calm = settings.reduced;
  const pull = (o, tx, ty, strength, swirl) => {
    const dx = tx-o.x, dy = ty-o.y, d = Math.hypot(dx,dy)||1;
    o.x += (dx/d*strength + -dy/d*swirl) * dt;
    o.y += (dy/d*strength +  dx/d*swirl) * dt;
  };
  if (ult.id==='nullify'){
    const strength = calm ? 40 : 60 + t*90; // vortex accelerates
    for (const en of G.enemies) pull(en, cx, cy, strength, calm?0:strength*0.8);
    for (const b of G.balls) pull(b, cx, cy, strength*1.6, calm?0:strength*1.2);
    if (!calm && rng()<dt*22 && G.particles.length<420)
      G.particles.push({kind:'glyph', glyph:choice(['∅','0','1','{','}',';','木','🜂','⬡','☠']),
        x:rand(0,W), y:rand(0,H), life:rand(0.7,1.4), max:1.4, element:'void'});
  } else if (ult.id==='worldtree'){
    for (const en of G.enemies) en.y += 6*dt; // entombed, settling into wood
    for (const b of G.balls){ b.vy += 120*dt; b.x+=b.vx*dt; b.y+=b.vy*dt; }
    if (rng()<dt*10 && G.particles.length<420)
      G.particles.push({kind:'glyph', glyph:'木', x:rand(0,W), y:rand(0,H*0.3),
        vx:rand(-14,14), vy:rand(18,42), life:rand(1.2,2.2), max:2.2, element:'wood'});
  } else if (ult.id==='supernova'){
    if (t < 1.5){ // charge: everything leans into the collapsing star
      for (const b of G.balls) pull(b, lx, ly, calm?30:130, calm?0:60);
      for (const en of G.enemies) pull(en, lx, ly, calm?6:26, 0);
    } else { // detonation: shockwave throws the field outward
      const strength = calm ? 60 : Math.max(0, 520-(t-1.5)*180);
      for (const en of G.enemies) pull(en, en.x+(en.x-lx), en.y+(en.y-ly)+200, strength, 0);
      for (const b of G.balls) pull(b, b.x+(b.x-lx), b.y+(b.y-ly)+200, strength*1.4, 0);
      if (rng()<dt*(calm?8:30) && G.particles.length<420)
        G.particles.push({kind:'ember', x:rand(0,W), y:rand(0,H*0.7),
          vx:rand(-30,30), vy:rand(24,80), life:rand(0.8,1.8), max:1.8, element:'fire'});
    }
  }
  else { // rapture/eclipse/twilight/absolutezero/tectonic/tempest/heatdeath/assays
    const rise = ult.id==='rapture', sink = ult.id==='eclipse'||ult.id==='heatdeath';
    for (const en of G.enemies){
      if (rise) en.y -= (calm?26:64)*dt;
      else if (sink) pull(en, cx, cy, calm?24:70, calm?0:40);
      else if (ult.id==='absolutezero'){ /* frozen in place */ }
      else if (ult.id==='tectonic') en.y += (calm?20:70)*dt;
      else pull(en, en.x+(en.x-cx), en.y+(en.y-cy), calm?30:110, calm?0:60);
    }
    for (const b of G.balls){
      if (rise) b.y -= 90*dt; else pull(b, cx, cy, calm?30:120, calm?0:70);
    }
    if (!calm && rng()<dt*16 && G.particles.length<420)
      G.particles.push({kind:'glyph', glyph:ult.glyph, x:rand(0,W),
        y:rise?H*rand(0.4,1):rand(0,H*0.6), vx:rand(-12,12),
        vy:rise?rand(-70,-30):rand(16,44), life:rand(1,2), max:2, element:ult.element});
  }
  for (const p of G.particles){
    p.life -= dt;
    if (p.kind==='spark' || p.kind==='ember'){ p.x+=p.vx*dt; p.y+=p.vy*dt; }
    if (p.kind==='glyph' && ult.id==='nullify') pull(p, cx, cy, calm?50:190, calm?0:150);
    if (p.kind==='glyph' && ult.id!=='nullify'){ p.x+=(p.vx||0)*dt; p.y+=(p.vy||0)*dt; }
  }
  G.particles = G.particles.filter(p=>p.life>0);
  if (settings.shake && !calm && ((ult.id==='supernova'&&t>=1.5&&t<1.9)||(ult.id==='tectonic'&&t<2.2))) G.shake = 6;
  G.shake = Math.max(0, G.shake - dt*22);
}
function renderEnding(lx, ly){
  const { ult, t, seed } = G.ending;
  const calm = settings.reduced;
  const cx = W/2, cy = H*0.45;
  const ease = x => { x=clamp(x,0,1); return x*x*(3-2*x); };
  ctx.textAlign='center';
  if (ult.id==='nullify'){
    // stage 1: vortex rings + glyph rain collapsing into ø; stage 2: tears;
    // stage 3: void + core dump. darkness is gradual, never a strobe.
    const dark = ease((t-1.7)/2.0) * 0.97;
    ctx.fillStyle=`rgba(0,0,0,${dark})`; ctx.fillRect(0,0,W,H);
    for (let ring=0; ring<5; ring++){
      const rr = Math.max(14, (1-ease(t/3.4))*(150+ring*46) + 18);
      ctx.strokeStyle = elColor('void'); ctx.globalAlpha = 0.75-ring*0.12;
      ctx.lineWidth = 3; ctx.setLineDash([14,10]);
      ctx.beginPath();
      ctx.arc(cx, cy, rr, (calm?0:t*(0.7+ring*0.22))+ring, (calm?0:t*(0.7+ring*0.22))+ring+4.6);
      ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
    }
    ctx.fillStyle = elColor('void'); ctx.font='15px monospace';
    for (let i=0;i<42;i++){
      const a0 = eHash(seed+i)*Math.PI*2, r0 = 90+eHash(seed+i+99)*Math.max(W,H)*0.55;
      const k = ease(t/3.2);
      const ang = a0 + (calm?0:k*2.6), rad = r0*(1-k)+16;
      ctx.globalAlpha = 0.25+0.75*(1-k);
      ctx.fillText(['∅','0','1','{','}',';','⬡','☠'][i%8],
        cx+Math.cos(ang)*rad, cy+Math.sin(ang)*rad);
    }
    ctx.globalAlpha = 1;
    if (!calm && t<3.1){ // screen tears: offset glitch slices
      for (let i=0;i<7;i++){
        const y = eHash(seed+500+i+Math.floor(t*9))*H;
        ctx.fillStyle = i%2 ? 'rgba(89,216,255,0.20)' : 'rgba(255,122,217,0.16)';
        ctx.fillRect(eHash(seed+i+Math.floor(t*9))*60-30, y, W, 3+eHash(seed+i)*9);
      }
    }
    const glyphSize = 34 + ease(t/3.4)*(calm?90:150);
    ctx.fillStyle='#d7e3f4'; ctx.font=`bold ${glyphSize}px monospace`;
    ctx.fillText('∅', cx, cy+glyphSize*0.36);
    if (t>3.25){ // core dump types itself into the void
      const lines = ['core dumped to /dev/null'];
      ctx.font='14px monospace'; ctx.fillStyle='#8494ab';
      lines.forEach((line,i)=>{
        const shown = Math.floor(clamp((t-3.25-i*0.35)/0.5,0,1)*line.length);
        if (shown>0) ctx.fillText(line.slice(0,shown), cx, H*0.66+i*22);
      });
    }
  } else if (ult.id==='worldtree'){
    ctx.fillStyle=`rgba(16,34,20,${ease(t/2.6)*0.72})`; ctx.fillRect(0,0,W,H);
    // roots: seeded branching from the bottom, revealed by progress
    const prog = ease(t/3.0);
    ctx.strokeStyle = elColor('wood'); ctx.lineCap='round';
    const branch = (x,y,ang,len,wid,depth,path) => {
      if (depth<=0 || len<8) return;
      const reveal = clamp(prog*1.5 - (5-depth)*0.16, 0, 1);
      if (reveal<=0) return;
      const x2 = x+Math.cos(ang)*len*reveal, y2 = y+Math.sin(ang)*len*reveal;
      ctx.lineWidth = wid; ctx.globalAlpha = 0.55+depth*0.09;
      ctx.beginPath(); ctx.moveTo(x,y); ctx.lineTo(x2,y2); ctx.stroke();
      const sway = calm?0:Math.sin(t*1.3+path)*0.03;
      branch(x2,y2,ang-0.42+sway,len*0.74,Math.max(1,wid*0.66),depth-1,path*2+1);
      branch(x2,y2,ang+0.38+sway,len*0.74,Math.max(1,wid*0.66),depth-1,path*2+2);
    };
    for (let i=0;i<5;i++)
      branch((i+0.5)*W/5, H+6, -Math.PI/2+(eHash(seed+i)-0.5)*0.5, H*0.24, 7, 5, i+1);
    ctx.globalAlpha = 1;
    // trunk rises where the firewall stood; canopy blooms over the top
    const trunkH = H*0.82*ease(t/3.2);
    ctx.strokeStyle = elColor('wood'); ctx.lineWidth = 8+ease(t/3.2)*30;
    ctx.beginPath(); ctx.moveTo(cx,H); ctx.lineTo(cx,H-trunkH); ctx.stroke();
    const bloom = ease((t-1.2)/2.2);
    if (bloom>0){
      for (let i=0;i<26;i++){
        const a = eHash(seed+700+i)*Math.PI*2, rr = eHash(seed+800+i)*W*0.46*bloom;
        const x = cx+Math.cos(a)*rr, y = H*0.20+Math.sin(a)*rr*0.42;
        ctx.globalAlpha = 0.35+0.5*eHash(seed+900+i);
        drawShape('leaf', x, y, (10+eHash(seed+1000+i)*20)*bloom, elColor('wood'));
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = elColor('wood'); ctx.font=`bold ${26+bloom*34}px monospace`;
      ctx.fillText('木', cx, H*0.24);
    }
    // enemies entombed: wood hatch boxes close over them (pattern, not color)
    const entomb = ease((t-0.7)/2.0);
    if (entomb>0){
      ctx.strokeStyle = elColor('wood'); ctx.lineWidth = 2.5;
      for (const en of G.enemies){
        const r = en.r+7;
        ctx.globalAlpha = entomb;
        ctx.strokeRect(en.x-r, en.y-r, r*2, r*2);
        ctx.beginPath();
        ctx.moveTo(en.x-r, en.y+r); ctx.lineTo(en.x-r+2*r*entomb, en.y-r);
        ctx.moveTo(en.x-r, en.y-r); ctx.lineTo(en.x-r+2*r*entomb, en.y+r);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
  } else if (ult.id==='supernova'){
    if (t < 1.5){ // charge collapse: rings + spokes fall into a point
      const k = ease(t/1.5);
      for (let ring=0; ring<4; ring++){
        const rr = Math.max(4, (1-k)*(170+ring*44));
        ctx.strokeStyle = elColor('fire'); ctx.globalAlpha = 0.8-ring*0.15;
        ctx.lineWidth = 3; ctx.setLineDash([12,8]);
        ctx.beginPath(); ctx.arc(lx,ly,rr,calm?0:-t*1.4+ring,calm?0:-t*1.4+ring+4.8); ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.globalAlpha = 1;
      ctx.strokeStyle = elColor('fire'); ctx.lineWidth = 2;
      for (let i=0;i<12;i++){
        const a = i*Math.PI/6 + (calm?0:t*0.8);
        const r1 = 30+(1-k)*150, r2 = r1+26;
        ctx.beginPath();
        ctx.moveTo(lx+Math.cos(a)*r1, ly+Math.sin(a)*r1);
        ctx.lineTo(lx+Math.cos(a)*r2, ly+Math.sin(a)*r2); ctx.stroke();
      }
      const core = 40*(1-k)+7;
      drawShape('triangle', lx, ly, core, '#fff3d6', elColor('fire'));
    } else { // detonation: shockwave rings, capped glow (no full-screen flash)
      const dt2 = t-1.5;
      const glowR = 60+dt2*(calm?190:340);
      const grad = ctx.createRadialGradient(lx,ly,0,lx,ly,glowR);
      grad.addColorStop(0,`rgba(255,243,214,${calm?0.30:0.55})`);
      grad.addColorStop(0.55,`rgba(255,180,84,${calm?0.18:0.34})`);
      grad.addColorStop(1,'rgba(255,92,57,0)');
      ctx.fillStyle=grad; ctx.beginPath(); ctx.arc(lx,ly,glowR,0,7); ctx.fill();
      for (let ring=0; ring<4; ring++){
        const rr = Math.max(0, dt2*(calm?240:460) - ring*64);
        if (rr<=0) continue;
        ctx.strokeStyle = ring%2 ? '#f4f8ff' : elColor('fire');
        ctx.globalAlpha = clamp(1.15-dt2/2.8,0,1)*(1-ring*0.18);
        ctx.lineWidth = 7-ring*1.2; ctx.setLineDash(ring?[12,8]:[]);
        ctx.beginPath(); ctx.arc(lx,ly,rr,0,7); ctx.stroke(); ctx.setLineDash([]);
        // triangle shards riding the lead ring: pattern, not color alone
        if (ring===0) for (let i=0;i<12;i++){ const a=i*Math.PI/6;
          drawShape('triangle', lx+Math.cos(a)*rr, ly+Math.sin(a)*rr, 9, elColor('fire')); }
      }
      // white-hot core disc that holds, then shrinks (no full-screen flash)
      const coreR = Math.max(0, 54 - dt2*16);
      if (coreR>0){ ctx.globalAlpha=clamp(1-dt2/3,0,1); ctx.fillStyle='#fff3d6';
        ctx.beginPath(); ctx.arc(lx,ly,coreR,0,7); ctx.fill(); ctx.globalAlpha=1; }
      ctx.globalAlpha = 1;
      ctx.strokeStyle = elColor('fire'); ctx.lineWidth = 2.5;
      const spokeLen = clamp(dt2*300,0,Math.max(W,H));
      for (let i=0;i<16;i++){
        const a = i*Math.PI/8;
        ctx.globalAlpha = clamp(1.1-dt2/2.6,0,1)*0.85;
        ctx.beginPath();
        ctx.moveTo(lx+Math.cos(a)*40, ly+Math.sin(a)*40);
        ctx.lineTo(lx+Math.cos(a)*spokeLen, ly+Math.sin(a)*spokeLen); ctx.stroke();
      }
      ctx.globalAlpha = 1;
      const gs = 44+ease(dt2/1.8)*86;
      ctx.font=`bold ${gs}px monospace`;
      ctx.lineWidth=6; ctx.strokeStyle='#0a0e14'; // dark outline, light fill:
      ctx.strokeText('🜂', cx, H*0.42);            // was near-black glyph on glow
      ctx.fillStyle='#fff3d6'; ctx.fillText('🜂', cx, H*0.42);
    }
  }
  else { // staged generic: element rings/spokes/glyph, bespoke silhouettes
    const col = elColor(ult.element), k = ease(t/3.2);
    ctx.fillStyle = ult.id==='eclipse'||ult.id==='heatdeath'
      ? `rgba(2,2,8,${k*0.92})` : ult.id==='rapture'
      ? `rgba(38,32,10,${k*0.75})` : `rgba(6,10,16,${k*0.8})`;
    ctx.fillRect(0,0,W,H);
    if (ult.id==='twilight'){ // split field: dawn half / eclipse half
      ctx.fillStyle=`rgba(255,233,168,${k*0.16})`; ctx.fillRect(0,0,W/2,H);
      ctx.fillStyle=`rgba(80,50,160,${k*0.22})`; ctx.fillRect(W/2,0,W/2,H);
      ctx.strokeStyle='#d7e3f4'; ctx.lineWidth=3; ctx.setLineDash([10,8]);
      ctx.beginPath(); ctx.moveTo(W/2,0); ctx.lineTo(W/2,H); ctx.stroke(); ctx.setLineDash([]);
    }
    if (ult.id==='eclipse'){ // black disc eating a ring of light
      const r = 30+k*Math.min(W,H)*0.34;
      ctx.strokeStyle=elColor('holy'); ctx.lineWidth=6;
      ctx.beginPath(); ctx.arc(cx,cy,r+5,0,7); ctx.stroke();
      ctx.fillStyle='#020208'; ctx.beginPath(); ctx.arc(cx,cy,r,0,7); ctx.fill();
      ctx.strokeStyle=col; ctx.setLineDash([6,6]); ctx.lineWidth=2.5;
      ctx.beginPath(); ctx.arc(cx,cy,r+16,calm?0:t*0.5,calm?7:t*0.5+7); ctx.stroke(); ctx.setLineDash([]);
    }
    if (ult.id==='rapture'){ // light columns, everything rising
      ctx.strokeStyle=col; ctx.lineWidth=3;
      for (let i=0;i<9;i++){ const x=(i+0.5)*W/9;
        ctx.globalAlpha=0.25+0.6*k; ctx.setLineDash([14,10]);
        ctx.beginPath(); ctx.moveTo(x,H); ctx.lineTo(x,H-H*k); ctx.stroke(); }
      ctx.setLineDash([]); ctx.globalAlpha=1;
    }
    if (ult.id==='absolutezero'){ // frost lattice closing over field
      ctx.strokeStyle=col; ctx.lineWidth=2;
      for (let i=0;i<12;i++){ const x=(i+0.5)*W/12;
        ctx.globalAlpha=k*0.8; ctx.beginPath();
        ctx.moveTo(x,0); ctx.lineTo(x+(i%2?26:-26),H*k); ctx.stroke(); }
      ctx.globalAlpha=1;
    }
    for (let ring=0; ring<4; ring++){
      const rr = 24 + k*(120+ring*52);
      ctx.strokeStyle = ring%2 ? '#f4f8ff' : col;
      ctx.globalAlpha = (0.85-ring*0.16)*clamp(1.2-t/4.4,0,1);
      ctx.lineWidth = 4-ring*0.6; ctx.setLineDash(ring?[12,8]:[]);
      ctx.beginPath(); ctx.arc(cx,cy,rr,calm?0:t*(0.4+ring*0.18),calm?7:t*(0.4+ring*0.18)+7);
      ctx.stroke(); ctx.setLineDash([]);
      for (let i=0;i<8;i++){ const a=i*Math.PI/4+(calm?0:t*0.3);
        ctx.fillStyle=col; ctx.font='bold 15px monospace';
        ctx.fillText(ult.glyph, cx+Math.cos(a)*rr, cy+Math.sin(a)*rr+5); }
    }
    ctx.globalAlpha=1;
    const gs = 40+ease(t/2.6)*110;
    ctx.font=`bold ${gs}px monospace`; ctx.lineWidth=7; ctx.strokeStyle='#0a0e14';
    ctx.strokeText(ult.glyph, cx, cy+gs*0.36);
    ctx.fillStyle='#f4f8ff'; ctx.fillText(ult.glyph, cx, cy+gs*0.36);
  }
  // ending glyph particles (nullify rain / worldtree leaves / supernova embers)
  for (const p of G.particles){
    if (p.kind==='glyph'){
      ctx.fillStyle = elColor(p.element); ctx.globalAlpha = clamp(p.life/p.max,0,1);
      ctx.font='16px monospace'; ctx.fillText(p.glyph, p.x, p.y); ctx.globalAlpha=1;
    } else if (p.kind==='ember'){
      ctx.fillStyle = elColor('fire'); ctx.globalAlpha = clamp(p.life/p.max,0,1);
      drawShape('triangle', p.x, p.y, 4.5, elColor('fire')); ctx.globalAlpha=1;
    }
  }
  if (t>3.45){
    ctx.fillStyle='#d7e3f4'; ctx.font='bold 21px monospace';
    ctx.fillText(ult.ending, cx, H*0.78);
  }
  if (t>0.8 && t<ENDING_DURATION-0.4){
    ctx.fillStyle='rgba(215,227,244,0.75)'; ctx.font='13px monospace';
    ctx.fillText('tap to skip ▸', cx, H-26);
  }
}

// ---------- save / resume ----------
function saveRun(){
  if (RESIM || !G || G.ended || G.mode==='pool') return;
  const { enemies, balls, particles, texts, glyphs, ducks, boss, shrapnel, burstsFx, popsFx, currentOffers, pegEvent, powerups, ...rest } = G;
  store.set('save', { ...rest,
    // xp/dmg persisted (round 28): a resumed elite keeps its ×6 xp
    // (and ×1.6 dmg) instead of silently reverting to base def values
    enemies: enemies.filter(e=>!e.boss).slice(0,80).map(e=>({ defId:e.def.id, affinity:e.affinity,
      x:e.x, y:e.y, hp:e.hp, maxHp:e.maxHp, elite:e.elite, name:e.name, xp:e.xp, dmg:e.dmg })) });
}
function loadSave(){
  const s = store.get('save', null); if (!s) return null;
  s.enemies = (s.enemies||[]).map(e=>{ const def=ENEMIES.find(d=>d.id===e.defId)||ENEMIES[0];
    return { def, affinity:e.affinity, x:e.x, y:e.y, hp:e.hp, maxHp:e.maxHp, r:def.radius*(e.elite?1.5:1),
      // old saves lack xp/dmg: re-derive the elite multipliers so a
      // resumed elite from a pre-round-28 save still drops full xp
      speed:def.speed, dmg:e.dmg ?? def.dmg*(e.elite?1.6:1), xp:e.xp ?? def.xp*(e.elite?6:1),
      affixes:[], burn:0,burnDps:0,venom:0,venomDps:0,
      slow:0,slowPct:0,chew:0,elite:e.elite,name:e.name,armor:0,flash:0 }; });
  return s;
}


// ---------- attribution text (round 18 silent-economy pass) ----------
// numbers moving with no visible cause read as bugs. attrText names the
// source at the site, throttled per key so late chaos stays readable;
// force=true for rare/important events.
function attrText(key, x, y, str, color, force){ // visual-site: economy-attr
  if (!G) return;
  G.attrCd = G.attrCd || {};
  if (!force && G.t - (G.attrCd[key]||-9) < 1.6) return;
  G.attrCd[key] = G.t;
  addText(x, y, str, color, false, !!force);
}

// ---------- peg lattice events (oz 2026-12-19) ----------
// pegs are weather, not the board: a formation flies in occasionally,
// hangs 20-30s scrambling the straight-down stream, flies out. telegraphed
// ghost outline + diegetic dump line first. some pegs destructible (break
// = xp), some solid. pegs charge on hit; at 3 charge a peg chain-zaps
// (lightning arcs peg->enemy->enemy, no field ring) — scramble that pays
// off if you lean in. frequency
// rises late; never during boss intro window or an ultimate sequence.
const PEG_PATTERNS = ['staggered','diamond','ring','diagonal'];
function pegPatternPoints(name){
  const pts = [], cx = W/2, top = firewallY()+86, bot = Math.min(H-150, firewallY()+330);
  const midY = (top+bot)/2;
  if (name==='staggered'){
    for (let row=0; row<4; row++){
      const y = top + row*(bot-top)/3, n = 5 + (row%2);
      for (let i=0;i<n;i++) pts.push([W*(i+0.5)/n + (row%2?14:-14), y]);
    }
  } else if (name==='diamond'){
    const rx = W*0.36, ry = (bot-top)/2;
    for (let i=0;i<14;i++){ const a=i/14*Math.PI*2;
      pts.push([cx+Math.cos(a)*rx, midY+Math.sin(a)*ry]); }
    pts.push([cx,midY],[cx-rx*0.5,midY],[cx+rx*0.5,midY],[cx,midY-ry*0.5],[cx,midY+ry*0.5]);
  } else if (name==='ring'){
    const rx = W*0.34, ry = (bot-top)/2;
    for (let i=0;i<16;i++){ const a=i/16*Math.PI*2;
      pts.push([cx+Math.cos(a)*rx, midY+Math.sin(a)*ry]); }
    for (let i=0;i<8;i++){ const a=i/8*Math.PI*2+0.4;
      pts.push([cx+Math.cos(a)*rx*0.55, midY+Math.sin(a)*ry*0.55]); }
  } else { // diagonal wall with gaps
    for (let i=0;i<13;i++){
      if (i%4===2) continue; // the gaps are the way through
      pts.push([W*0.10 + i*(W*0.80/12), top + i*((bot-top)/12)]);
      pts.push([W*0.90 - i*(W*0.80/12), top + i*((bot-top)/12)]);
    }
  }
  return pts.map(([x,y])=>[clamp(x,26,W-26), clamp(y,firewallY()+52,H-110)]);
}
function pegEventTick(dt){
  const ev = G.pegEvent;
  if (!ev){
    if (G.t < (G.pegNext||80) || G.ending || G.ended) return;
    // never during boss intro: boss spawned in last 6s or about to (next 6s)
    const bossSoon = BOSSES.some(bd=>!G.bossesSpawned[bd.id] && bd.at-G.t<6 && bd.at-G.t>-1);
    const bossFresh = G.boss && !G.boss.dead && G.t-(G.bossSpawnedAt||-99)<6;
    if (bossSoon || bossFresh){ G.pegNext = G.t + 8; return; }
    const bias = currentTraits()?.pegBias;
    const pattern = choice(bias ? [...PEG_PATTERNS, bias, bias] : PEG_PATTERNS); // seed peg bias
    const pts = pegPatternPoints(pattern);
    const hpBase = 26 * (1 + G.t/240);
    G.pegEvent = { pattern, phase:'telegraph', t:0, hang:rand(20,30),
      pegs:pts.map(([x,y])=>{ const solid = rng()<0.35;
        return { x, y, tx:x, ty:y, r:9, solid, hp:solid?Infinity:hpBase*rand(0.8,1.3),
          maxHp:hpBase, charge:0, flash:0, dead:false, hitCd:0 }; }) };
    G.pegCount = (G.pegCount||0)+1;
    banner(`incoming: peg lattice [${pattern}]`);
    slog('peg-lattice-telegraph', { pattern, pegs:pts.length, hang:r3(G.pegEvent.hang) });
    replayEvent('peg-lattice', { pattern, phase:'telegraph' });
    return;
  }
  ev.t += dt;
  for (const pg of ev.pegs){ pg.flash=Math.max(0,(pg.flash||0)-dt); pg.hitCd=Math.max(0,(pg.hitCd||0)-dt); }
  if (ev.phase==='telegraph' && ev.t>=2.2){
    ev.phase='enter'; ev.t=0;
    // fly in from nearest side / top; reduced motion: calm fade-in place
    for (const pg of ev.pegs){
      if (settings.reduced){ pg.x=pg.tx; pg.y=pg.ty; }
      else if (pg.tx<W/2){ pg.x=-30; pg.y=pg.ty; } else { pg.x=W+30; pg.y=pg.ty; }
    }
    slog('peg-lattice-enter', { pattern:ev.pattern });
    replayEvent('peg-lattice', { pattern:ev.pattern, phase:'enter' });
  } else if (ev.phase==='enter'){
    const k = settings.reduced ? 1 : clamp(ev.t/1.1,0,1), ease = 1-(1-k)*(1-k);
    for (const pg of ev.pegs){
      const sx = pg.tx<W/2 ? -30 : W+30;
      pg.x = settings.reduced ? pg.tx : sx + (pg.tx-sx)*ease;
      pg.y = pg.ty;
    }
    if (k>=1){ ev.phase='hang'; ev.t=0;
      for (const pg of ev.pegs){ pg.x=pg.tx; pg.y=pg.ty; } }
  } else if (ev.phase==='hang'){
    if (ev.t>=ev.hang){ ev.phase='exit'; ev.t=0;
      banner('peg lattice departing');
      slog('peg-lattice-exit', { pattern:ev.pattern,
        remaining:ev.pegs.filter(pg=>!pg.dead).length });
      replayEvent('peg-lattice', { pattern:ev.pattern, phase:'exit' }); }
  } else if (ev.phase==='exit'){
    const k = settings.reduced ? 1 : clamp(ev.t/1.0,0,1), ease = k*k;
    for (const pg of ev.pegs){
      const ex = pg.tx<W/2 ? -40 : W+40;
      pg.x = settings.reduced ? pg.tx : pg.tx + (ex-pg.tx)*ease;
    }
    if (k>=1){
      G.pegEvent = null;
      // frequency rises late: ~95-130s early -> ~45-70s past 10:00
      const base = clamp(115 - G.t/9, 48, 115);
      G.pegNext = G.t + rand(base*0.85, base*1.2);
      slog('peg-lattice-gone', { nextIn:r3(G.pegNext-G.t) });
    }
  }
}
function pegZap(pg){
  // charged peg discharges as CHAIN lightning (oz 2026-12-19: no field
  // ring — too many fields on screen). peg -> nearest enemy within 150px
  // -> chains to nearby enemies, 4 jumps total, damage falls off per jump.
  const base = (16 + G.t/14) * effStats().dmgMul;
  addText(pg.x, pg.y-16, '⚡ peg chain', elColor('lightning'));
  let from = { x:pg.x, y:pg.y }, range = 150;
  const hitSet = new Set(); let jumps = 0;
  for (let jump=0; jump<4; jump++){
    let best=null, bd=range;
    for (const en of G.enemies){
      if (en.dead || hitSet.has(en)) continue;
      const dd = Math.hypot(en.x-from.x, en.y-from.y);
      if (dd<bd){ bd=dd; best=en; }
    }
    if (!best) break;
    hitSet.add(best); jumps++;
    G.particles.push({kind:'arc', x:from.x, y:from.y, tx:best.x, ty:best.y,
      life:0.38, max:0.38, element:'lightning'});
    damageEnemy(best, base*Math.pow(0.72,jump), 'lightning');
    from = best; range = 120;
  }
  slog('peg-zap', { x:Math.round(pg.x), y:Math.round(pg.y), jumps });
}
function pegBallCollide(b){
  const ev = G.pegEvent;
  if (!ev || (ev.phase!=='hang' && ev.phase!=='enter')) return;
  for (const pg of ev.pegs){
    if (pg.dead) continue;
    const dx=b.x-pg.x, dy=b.y-pg.y, d=Math.hypot(dx,dy), min=b.r+pg.r;
    if (d>=min || d===0) continue;
    // reflect velocity about the peg normal, keep most speed (pachinko)
    const nx=dx/d, ny=dy/d, dot=b.vx*nx+b.vy*ny;
    b.x = pg.x + nx*min; b.y = pg.y + ny*min;
    if (dot<0){ b.vx -= 1.82*dot*nx; b.vy -= 1.82*dot*ny; }
    if (pg.hitCd>0) continue;
    pg.hitCd = 0.18; pg.flash = 0.15;
    pg.charge = (pg.charge||0)+1;
    sfx('hit','lightning');
    if (!pg.solid){
      pg.hp -= Math.max(4, b.dmg*0.6);
      if (pg.hp<=0){ pg.dead=true;
        const xp = 2 + Math.floor(G.t/180);
        gainXp(xp);
        addText(pg.x, pg.y-14, `○ peg +${xp}xp`, '#d7e3f4');
        burst(pg.x, pg.y, 'neutral', 10); glyphPop(pg.x, pg.y, 'neutral', '○');
        slog('peg-break', { xp });
        continue;
      }
    }
    if (pg.charge>=3){ pg.charge=0; pegZap(pg); }
  }
}


// ---------- combo counter (oz 2026-12-19) ----------
// kills refresh a ~2.5s decay timer; lapse resets; a breach (firewall hp
// actually lost) halves it, at most once per 3s so pile impacts don't
// zero it instantly. thresholds: x10 +xp, x25 crit, x50 cooldown shave,
// x100 score x2 + dump line. high combo raises power-up odds (below).
const COMBO_WINDOW = 2.5;
function comboKill(){
  const before = G.combo||0;
  G.combo = before+1;
  if (!powerActive('combofreeze')) G.comboTimer = COMBO_WINDOW;
  else G.comboTimer = Math.max(G.comboTimer, COMBO_WINDOW);
  G.comboBest = Math.max(G.comboBest||0, G.combo);
  for (const th of [10,25,50,100]){
    if (before<th && G.combo>=th){
      const label = {10:'×10 combo: +xp',25:'×25 combo: +crit',
        50:'×50 combo: cooldowns shaved',100:'×100 combo: score ×2 — the horde notices'}[th];
      banner(label);
      addText(G.launcherX*W, launcherY()-76, label, '#ffd24d', true, true);
      slog('combo-threshold', { combo:G.combo, threshold:th });
      replayEvent('combo', { combo:G.combo, threshold:th });
    }
  }
}
function comboTick(dt){
  if (!G.combo) return;
  if (powerActive('combofreeze')){ G.comboTimer = Math.max(G.comboTimer, 0.5); return; }
  G.comboTimer -= dt;
  if (G.comboTimer<=0){
    if (G.combo>=10) slog('combo-lapse', { combo:G.combo });
    G.combo = 0; G.comboTimer = 0;
  }
}
function comboBreach(){
  if (!G.combo || G.t-(G.comboHalveAt||-9)<3) return;
  G.comboHalveAt = G.t;
  const before = G.combo;
  G.combo = Math.floor(G.combo/2);
  if (before>=4) addText(G.launcherX*W, launcherY()-76,
    `combo halved ×${before}→×${G.combo}`, '#ff7a59', true, true);
  slog('combo-halved', { before, after:G.combo });
}

// ---------- transient power-ups (oz 2026-12-19) ----------
// token inside a bubble/shield: break the shield (crack stages + shield
// bar, hp scales with run time, rarity = shell thickness/pattern), then
// hit the exposed core to collect. drifts up with the horde; anomalous
// drifts to the firewall and breach = lost + horde buff. same type
// refreshes, different types stack, anomalous never self-stacks (refresh).
const POWERUPS = [
  { id:'dmg',      name:'+damage',        rarity:'common',    glyph:'🜂', dur:12 },
  { id:'xp',       name:'+xp',            rarity:'common',    glyph:'✦', dur:12 },
  { id:'cd',       name:'cooldowns down', rarity:'common',    glyph:'↺', dur:12 },
  { id:'crit',     name:'+crit',          rarity:'common',    glyph:'★', dur:12 },
  { id:'repair',   name:'repair field',   rarity:'common',    glyph:'✚', dur:10 },
  { id:'dmg2',     name:'×2 damage',      rarity:'rare',      glyph:'🜂🜂', dur:10 },
  { id:'chainhit', name:'chain on hit',   rarity:'rare',      glyph:'⚡', dur:10 },
  { id:'magnet',   name:'magnet orbs',    rarity:'rare',      glyph:'金', dur:10 },
  { id:'freeze',   name:'horde freeze',   rarity:'rare',      glyph:'❄', dur:3 },
  { id:'xp2',      name:'double xp',      rarity:'rare',      glyph:'✦✦', dur:12 },
  { id:'pierce',   name:'pierce all',     rarity:'epic',      glyph:'➤', dur:8 },
  { id:'nocd',     name:'no cooldowns',   rarity:'epic',      glyph:'∞', dur:8 },
  { id:'splitbounce', name:'split on bounce', rarity:'epic',  glyph:'⑂', dur:8 },
  { id:'invuln',   name:'firewall invulnerable', rarity:'epic', glyph:'⬡', dur:8 },
  { id:'slowmo',   name:'horde slow-mo',  rarity:'anomalous', glyph:'◐', dur:10 },
  { id:'explodekills', name:'kills explode', rarity:'anomalous', glyph:'✸', dur:10 },
  { id:'homing',   name:'homing orbs',    rarity:'anomalous', glyph:'◎', dur:10 },
  { id:'combofreeze', name:'combo cannot decay', rarity:'anomalous', glyph:'×∞', dur:10 },
  { id:'fusion',   name:'fusion bubble',  rarity:'epic',      glyph:'⬢', dur:0 },
];
const PU_SHIELD = { common:30, rare:70, epic:140, anomalous:260 };
const PU_PIPS = { common:1, rare:3, epic:5, anomalous:7 };
function powerActive(id){ return G && (G.activePower?.[id]||0) > G.t; }
function powerupTick(dt){
  // spawn cadence; high combo spawns sooner and rolls rarer
  if (G.t >= (G.powerNext||40) && !G.ending){
    const comboBoost = G.combo>=100?3 : G.combo>=50?2.2 : G.combo>=25?1.7 : G.combo>=10?1.35 : 1;
    const flav = currentTraits()?.flavor || { rateMul:1, rarityMul:1 };
    const w = { common:62, rare:26*comboBoost*flav.rarityMul, epic:9*comboBoost*flav.rarityMul, anomalous:1.2*comboBoost*flav.rarityMul };
    let total = Object.values(w).reduce((a,b)=>a+b,0), r = rng()*total, rarity='common';
    for (const [k,v] of Object.entries(w)){ r-=v; if (r<=0){ rarity=k; break; } }
    const def = choice(POWERUPS.filter(x=>x.rarity===rarity && x.id!=='fusion'));
    const shield = PU_SHIELD[rarity] * (1 + G.t/180);
    const pu = { type:def.id, rarity, x:rand(50,W-50), y:H-70, r:20,
      shieldHp:shield, maxShield:shield, exposed:false,
      vy:rand(13,20)*(rarity==='anomalous'?1.35:1), sway:rng()*10, hitCd:new Map() };
    (G.powerups=G.powerups||[]).push(pu);
    banner(`${def.glyph} power-up [${rarity}]: ${def.name} — break its shield`);
    slog('powerup-spawn', { powerup:def.id, rarity, shield:Math.round(shield), combo:G.combo });
    replayEvent('powerup', { powerup:def.id, rarity, phase:'spawn' });
    G.powerNext = G.t + rand(30,46)/(comboBoost*flav.rateMul); // seed power-up flavor
  }
  // fusion bubble: rare, own cadence (Ball x Pit). first ~75s so a
  // build exists; choice is level-ups vs fusing two lv5 orbs.
  if (G.t >= (G.fusionNext??75) && !G.ending
      && !(G.powerups||[]).some(pu=>pu.type==='fusion')){
    const shield = PU_SHIELD.epic * (1 + G.t/180);
    (G.powerups=G.powerups||[]).push({ type:'fusion', rarity:'epic',
      x:rand(50,W-50), y:H-70, r:22, shieldHp:shield, maxShield:shield,
      exposed:false, vy:rand(11,15), sway:rng()*10, hitCd:new Map() });
    banner('⬢ fusion bubble — break its shield: level-ups or fuse two lv5 orbs');
    slog('powerup-spawn', { powerup:'fusion', rarity:'epic', shield:Math.round(shield), combo:G.combo });
    replayEvent('powerup', { powerup:'fusion', rarity:'epic', phase:'spawn' });
    G.fusionNext = G.t + rand(75,115);
  }
  for (const pu of (G.powerups||[])){
    pu.y -= pu.vy*dt;
    pu.x += Math.sin(G.t*1.6+pu.sway)*12*dt;
    pu.x = clamp(pu.x, 28, W-28);
    if (pu.y <= firewallY()+pu.r){
      pu.lost = true;
      const def = POWERUPS.find(x=>x.id===pu.type);
      if (pu.rarity==='anomalous'){
        G.hordeBuffUntil = G.t + 10;
        banner(`☠ anomalous power-up breached: horde enraged 10s`);
        addText(pu.x, firewallY()-24, '☠ horde enraged', '#ff7a59', true, true);
        slog('powerup-breach', { powerup:pu.type, rarity:pu.rarity, hordeBuff:10 });
      } else {
        addText(pu.x, firewallY()-24, `${def.glyph} power-up lost`, '#8494ab');
        slog('powerup-lost', { powerup:pu.type, rarity:pu.rarity });
      }
      replayEvent('powerup', { powerup:pu.type, rarity:pu.rarity, phase:'lost' });
    }
  }
  if (G.powerups) G.powerups = G.powerups.filter(pu=>!pu.lost && !pu.collected);
  if (powerActive('repair')) gainFw(G.fwMax*0.02*dt);
}
function collectPowerup(pu){
  const def = POWERUPS.find(x=>x.id===pu.type);
  pu.collected = true;
  if (pu.type==='fusion'){
    glyphPop(pu.x, pu.y, 'holy', '⬢');
    slog('powerup-collect', { powerup:'fusion', rarity:pu.rarity, combo:G.combo });
    replayEvent('powerup', { powerup:'fusion', rarity:pu.rarity, phase:'collect' });
    openFusionChoice();
    return;
  }
  G.activePower = G.activePower||{};
  G.activePower[pu.type] = G.t + def.dur; // same type refreshes; anomalous no self-stack
  if (pu.type==='freeze') G.freezeUntil = Math.max(G.freezeUntil, G.t+def.dur);
  banner(`${def.glyph} ${def.name} ${def.dur}s`);
  addText(pu.x, pu.y-30, `${def.glyph} ${def.name}`, '#ffd24d', true, true);
  glyphPop(pu.x, pu.y, pu.rarity==='anomalous'?'chaos':'holy', def.glyph);
  slog('powerup-collect', { powerup:pu.type, rarity:pu.rarity, dur:def.dur, combo:G.combo });
  replayEvent('powerup', { powerup:pu.type, rarity:pu.rarity, phase:'collect' });
}
function powerupBallCollide(b){
  for (const pu of (G.powerups||[])){
    if (pu.lost || pu.collected) continue;
    const dx=b.x-pu.x, dy=b.y-pu.y, d=Math.hypot(dx,dy), min=b.r+pu.r;
    if (d>=min || d===0) continue;
    const nx=dx/d, ny=dy/d, dot=b.vx*nx+b.vy*ny;
    b.x = pu.x + nx*min; b.y = pu.y + ny*min;
    if (dot<0){ b.vx -= 1.82*dot*nx; b.vy -= 1.82*dot*ny; }
    if (G.t-(pu.hitCd.get(b)||-9) < 0.22) continue;
    pu.hitCd.set(b, G.t);
    const def = POWERUPS.find(x=>x.id===pu.type);
    if (!pu.exposed){
      pu.shieldHp -= Math.max(4, b.dmg*0.8);
      burst(pu.x, pu.y, 'shield', 6);
      if (pu.shieldHp<=0){
        pu.shieldHp = 0; pu.exposed = true;
        addText(pu.x, pu.y-pu.r-16, `${def.glyph} core exposed — hit it!`, '#ffd24d', true, true);
        glyphPop(pu.x, pu.y, 'shield', '⬡');
        slog('powerup-shield-break', { powerup:pu.type, rarity:pu.rarity });
        replayEvent('powerup', { powerup:pu.type, rarity:pu.rarity, phase:'shield-break' });
      }
    } else collectPowerup(pu);
  }
}

// ---------- update ----------
function update(dt){
  if (!G || G.paused || G.levelup || G.ended) return;
  if (G.mode==='pool'){ poolUpdate(dt); return; }
  if (G.ending){
    G.ending.t += dt;
    updateEnding(dt);
    if (G.ending.t > ENDING_DURATION) endRun(G.ending.ult);
    return;
  }
  G.t += dt;
  if (G.hintIdx != null && G.hintIdx < HINTS.length){
    G.hintTimer -= dt;
    if (G.hintTimer<=0){ banner(HINTS[G.hintIdx]); G.hintIdx++; G.hintTimer = 3.2;
      if (G.hintIdx>=HINTS.length){ G.hintIdx=null; if (!RESIM) store.set('hintsSeen', true); } }
  }
  const e = effStats();
  // phases
  while (G.phaseIdx < PHASES.length-1 && G.t >= PHASES[G.phaseIdx+1].at){
    G.phaseIdx++;
    if (PHASES[G.phaseIdx].banner) banner(PHASES[G.phaseIdx].banner);
  }
  for (const bd of BOSSES)
    if (!G.bossesSpawned[bd.id] && G.t >= bd.at){ G.bossesSpawned[bd.id]=true; spawnBoss(bd); }
  // boss mechanics tick
  if (G.boss && !G.boss.dead){
    const b = G.boss;
    if (b.def.id==='forkbomb'){ b.spawnTimer-=dt;
      if (b.spawnTimer<=0){ b.spawnTimer=2.4;
        const c=spawnEnemy({def:ENEMIES[0]}); c.x=b.x+rand(-50,50); c.y=b.y+rand(-20,30);
        glyphPop(b.x, b.y, 'void', '⑂'); // fork cue: glyph pop at spawn site
        addText(c.x, c.y-c.r-10, '⑂ fork', elColor('void')); } }
    if (b.def.id==='memleak'){ b.hp=Math.min(b.maxHp, b.hp + b.maxHp*0.004*dt);
      b.r = Math.min(72, b.r + dt*0.35); }
    if (b.mega && rng()<dt*0.5){ const c=spawnEnemy({elite:true}); c.y=H+30; }
  }
  pegEventTick(dt);
  comboTick(dt);
  xpOrbTick(dt);
  powerupTick(dt);
  // spawning: continuous pressure + pulses
  G.spawnTimer -= dt;
  // faster pressure (oz playtest): ~40% shorter interval, pulses earlier
  const interval = clamp(0.82 - G.t/300, 0.24, 0.82) / tuning.spawnRate;
  if (G.spawnTimer<=0 && G.enemies.length<140){
    G.spawnTimer = interval;
    spawnEnemy();
    if (G.t>45 && rng()<0.4) spawnEnemy();
    if (G.t>110 && rng()<0.35) spawnEnemy();
    if (G.t>185 && rng()<0.3) spawnEnemy();
  }
  G.eliteTimer -= dt;
  if (G.eliteTimer<=0){ G.eliteTimer = rand(38,52); spawnEnemy({elite:true}); }
  // zero-day window
  const zd = G.zeroDay;
  const zdScale = 1 + G.t/240 + G.level/40; // payouts stay meaningful late
  if (zd.active>0){
    zd.active -= dt;
    if (zd.active<=0){
      const payout = choice(['repair','freeze','shower','armor']);
      slog('zero-day-payout', { payout, meter:zd.meter, scale:r3(zdScale) });
      if (payout==='repair'){ const amt=(18 + zd.meter*2)*zdScale; gainFw(amt);
        banner(`zero-day payout: firewall repaired (+${Math.round(amt)})`); }
      if (payout==='armor'){ const amt=(24 + zd.meter*3)*zdScale; gainArmor(amt);
        banner(`zero-day payout: armor (+${Math.round(amt)})`); }
      if (payout==='freeze'){ const dur=4+Math.min(4,G.t/180); G.freezeUntil = G.t+dur;
        banner(`zero-day payout: horde frozen ${dur.toFixed(0)}s`); }
      if (payout==='shower'){ const n=Math.round(14*zdScale);
        G.showerQueue = (G.showerQueue||0) + n; G.showerTimer = 0; // in-sim queue, not setTimeout (resim)
        banner(`zero-day payout: orb shower ×${n}`); }
      sfx('zeroday');
      zd.meter = 0; zd.next = G.t + rand(42,60) / (1+G.t/600);
    }
  } else if (G.t >= zd.next){
    zd.active = 8 + Math.min(4, G.t/240);
    zd.x = rand(0.2,0.8);
    zd.x2 = G.t>=480 ? rand(0.15,0.85) : null; // second slot past 8:00
    zd.meter = 0; banner(zd.x2?'zero-day windows: feed the lit slots':'zero-day window: feed the lit slot');
    slog('zero-day-open', { x:r3(zd.x), x2:zd.x2?r3(zd.x2):null, duration:r3(zd.active) });
  }
  // explosive-affix shrapnel in flight to the firewall (visible source)
  if (G.shrapnel?.length){
    for (const sh of G.shrapnel){
      sh.t += dt;
      if (sh.t < 0) continue; // staggered launch
      const k = clamp(sh.t/sh.dur, 0, 1);
      sh.x = sh.sx + (sh.tx-sh.sx)*k;
      sh.y = sh.sy + (sh.ty-sh.sy)*k - Math.sin(k*Math.PI)*44;
      sh.trail = sh.trail || [];
      sh.trail.push([sh.x, sh.y]);
      if (sh.trail.length>14) sh.trail.shift();
      if (k>=1 && !sh.done){ sh.done = true;
        burst(sh.tx, firewallY(), 'fire', 14);
        glyphPop(sh.tx, firewallY(), 'fire', '✸');
        if (sh.dmg>0) damageFirewall(sh.dmg, 'fire', sh.tx, '✸', { source:'explosive shrapnel' }); }
    }
    G.shrapnel = G.shrapnel.filter(sh=>!sh.done);
  }
  if (G.showerQueue>0){ G.showerTimer-=dt;
    if (G.showerTimer<=0){ G.showerTimer=0.05; G.showerQueue--;
      fireOrb(findDef(choice(Object.keys(G.orbsOwned))), rand(30,W-30), launcherY(), true); } }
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
      G.orbTimers[id] = orbCooldown(def, e);
      if (!(G.offlineOrb===id && G.t<G.offlineUntil))
        fireOrb(def, G.launcherX*W, launcherY());
    }
  }
  if (S.echo){ G.echoTimer-=dt; if(G.echoTimer<=0){ G.echoTimer=S.echoInterval;
    const ids = Object.keys(G.orbsOwned);
    const pickId = S.echoStrongest
      ? ids.reduce((a,id)=>findDef(id).dmg>findDef(a).dmg?id:a, ids[0]) : choice(ids);
    for (let i=0;i<S.echoCount;i++)
      fireOrb(findDef(pickId), G.launcherX*W+44+(i? -88:0), launcherY(), true, { dmgMul:S.echoDmgMul }); } }
  if (S.daemon){ G.daemonTimer-=dt; if(G.daemonTimer<=0){ G.daemonTimer=S.daemonInterval;
    for (let i=0;i<S.daemonCount;i++){
      const pos = daemonPos(i);
      fireOrb(findDef('nullshard'), pos.x, pos.y, true,
        { count:S.daemonShards, dmgMul:S.daemonDmgMul });
    } } }
  // ward pulse / still roots / firewall regrowth (passive level twists)
  if (S.wardPulse){ G.wardTimer-=dt; if (G.wardTimer<=0){ G.wardTimer=6;
    burst(W/2, firewallY()+30, 'shield', 18); burstFx(W/2, firewallY()+30, 'shield', 110, {kind:'arc'}); // ward pulse arc
    for (const en of G.enemies) if(!en.dead && Math.hypot(en.x-W/2, en.y-(firewallY()+30)) < 110+en.r)
      damageEnemy(en, S.wardPulse*e.dmgMul, 'shield'); } }
  if (S.stillRootsDps && G.stillTime>1){ G.rootsTimer-=dt; if (G.rootsTimer<=0){ G.rootsTimer=1;
    burstFx(W/2, firewallY()+65, 'wood', 130, {kind:'arc'}); // still-roots dps arc at true reach
    for (const en of G.enemies) if(!en.dead && Math.hypot(en.x-W/2, en.y-(firewallY()+65)) < 130+en.r)
      damageEnemy(en, S.stillRootsDps*e.dmgMul, 'wood'); } }
  if (S.fwRegen) gainFw(S.fwRegen*dt);
  if (S.absolution) G.absolutionBudget = Math.min(S.absolutionRate*1.5,
    (G.absolutionBudget||0) + S.absolutionRate*dt); // generous rail vs unkillable
  // aoe pool zones (napalm): left where fire orbs expire; element = effect
  if (G.zones?.length){
    G.zoneTimer = (G.zoneTimer==null?0.25:G.zoneTimer) - dt;
    for (const z of G.zones) z.life -= dt;
    if (G.zoneTimer<=0){
      G.zoneTimer = 0.25;
      for (const z of G.zones){
        if (z.life<=0) continue;
        for (const en of G.enemies){
          if (en.dead || Math.hypot(en.x-z.x,en.y-z.y) > z.r+en.r) continue;
          damageEnemy(en, z.dps*0.25*e.dmgMul, z.element, { quiet:true });
          if (!en.dead && z.element==='fire' && rng() < 0.35*S.poolIgniteMul){
            igniteEnemy(en, 1);
            if (S.poolChain && rng()<0.12 && G.zones.length<24)
              G.zones.push({x:en.x,y:en.y,r:z.r*0.8,life:S.poolTime,dps:z.dps,element:'fire',max:S.poolTime});
          }
        }
      }
    }
    G.zones = G.zones.filter(z=>z.life>0);
  }
  // searing aura (oz round 20 split): the rare searing ORB carries the
  // aura alone; epic searing AREA generalizes it to every orb (fire
  // conversion tradeoff in hit code). one tick per enemy regardless of
  // overlapping auras — more carriers = more coverage, not stacked dps.
  {
    const carriers = auraCarriers();
    if (carriers.length){
      const ap = auraParams();
      G.auraTimer = (G.auraTimer==null?0.25:G.auraTimer) - dt;
      G.auraPulseT = Math.max(0, (G.auraPulseT||0) - dt);
      if (ap.pulseInterval){
        G.auraPulseTimer = (G.auraPulseTimer==null?ap.pulseInterval:G.auraPulseTimer) - dt;
        if (G.auraPulseTimer<=0){
          G.auraPulseTimer = ap.pulseInterval; G.auraPulseT = 0.6;
          const pr = ap.radius * ap.pulseMul;
          for (const en of G.enemies){
            if (en.dead) continue;
            if (carriers.some(b=>Math.hypot(b.x-en.x,b.y-en.y) < pr+en.r)){
              damageEnemy(en, ap.pulseDmg*e.dmgMul, 'fire');
              if (ap.pulseIgnite && !en.dead) igniteEnemy(en, 1.4);
            }
          }
          for (const b of carriers) burst(b.x, b.y, 'fire', 4, pr); // pulse/nova ring per carrier
        }
      }
      if (G.auraTimer<=0){
        G.auraTimer = 0.25;
        const ar = auraRadiusNow();
        for (const en of G.enemies){
          if (en.dead) continue;
          if (!carriers.some(b=>Math.hypot(b.x-en.x,b.y-en.y) < ar+en.r)) continue;
          let dmg = ap.dps*0.25*e.dmgMul;
          if (en.burn>0) dmg *= 1 + ap.burnBonus;
          damageEnemy(en, dmg, 'fire', { quiet:true });
          if (!en.dead && rng() < ap.ignite) igniteEnemy(en, 1);
        }
      }
    } else G.auraPulseT = 0;
  }
  repulsionFieldTick(dt);
  // ducks // visual-site: secret-duck (secret line): wander and peck; tier 4 = giant duck demolition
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
    if (b.life<=0 && S.napalm && (b.def.tags.element==='fire' || S.searing) && !b.poolDropped){
      b.poolDropped = true;
      if ((G.zones=G.zones||[]).length<24)
        G.zones.push({x:b.x,y:b.y,r:S.poolRadius,life:S.poolTime,dps:S.poolDps,element:'fire',max:S.poolTime});
    }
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
      if (zd.active>0 && (Math.abs(b.x - zd.x*W) < 44 + Math.min(26,G.t/30)
          || (zd.x2!=null && Math.abs(b.x - zd.x2*W) < 44 + Math.min(26,G.t/30)))){
        zd.meter += 1 + S.zeroDayBonus; burst(b.x, H-30, 'neutral', 6); }
      if (b.def.tags.behavior!=='boomerang') b.life = 0;
    }
    pegBallCollide(b);
    powerupBallCollide(b);
    if (powerActive('homing') && G.enemies.length){
      let best=null, bd=1e9;
      for (const en of G.enemies){ if (en.dead) continue;
        const dd=Math.hypot(en.x-b.x,en.y-b.y); if (dd<bd){ bd=dd; best=en; } }
      if (best && bd>10){ const sp2=Math.hypot(b.vx,b.vy)||1;
        b.vx += (best.x-b.x)/bd*sp2*2.2*dt; b.vy += (best.y-b.y)/bd*sp2*2.2*dt; }
    }
    if (b.def.magnet || powerActive('magnet')){ // lodestone / magnet power-up drag
      const mr = Math.max(b.def.magnet ? b.def.magnet * (b.lvl>=2?1.4:1) : 0,
        powerActive('magnet') ? 90 : 0);
      for (const en of G.enemies){
        if (en.dead) continue;
        const dx=b.x-en.x, dy=b.y-en.y, dd=Math.hypot(dx,dy);
        if (dd>10 && dd<mr){ en.x += dx/dd*55*dt; if (dy>0) en.y += dy/dd*30*dt; // never drag horde up to firewall
          if (b.lvl>=5){ en.slow=Math.max(en.slow,0.4); en.slowPct=Math.max(en.slowPct,0.3); } }
      }
    }
    if (b.def.aoe?.mode==='aura' && b.def.aoe.radius>0 && !isParent(b.def,'searingorb')){ // orb-carried aura (glacier chill ring)
      b.auraT = (b.auraT||0) - dt;
      if (b.auraT<=0){ b.auraT = 0.3;
        const ar = b.def.aoe.radius * (b.lvl>=2?1.3:1);
        for (const en of G.enemies){
          if (en.dead || Math.hypot(en.x-b.x,en.y-b.y) > ar+en.r) continue;
          damageEnemy(en, 2.2*e.dmgMul, b.def.aoe.element, { quiet:true });
          if (!en.dead && b.def.aoe.element==='frost'){
            en.chill = Math.max(en.chill||0, 1.2);
            en.slow = Math.max(en.slow, 1.2);
            en.slowPct = Math.max(en.slowPct, 0.35);
            if ((b.lvl>=5) && rng()<0.10) en.frozen = Math.max(en.frozen||0, 0.8);
          }
        }
      }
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
        if (def.tags.element==='chaos'){ // rolls element per hit; glyph shows current roll
          const rollable = ['fire','wood','void','poison','holy','dark','frost','earth','metal','lightning','air'];
          b.rolled = choice(rollable);
          if (b.lvl>=2){ const r2 = choice(rollable);
            if ((AFFINITY[r2][en.affinity]||1) > (AFFINITY[b.rolled][en.affinity]||1)) b.rolled = r2; }
        }
        const hitEl = S.searing ? 'fire' : (b.rolled || def.tags.element);
        const momentum = def.family==='kinetic'
          ? 0.7 + Math.hypot(b.vx,b.vy)/Math.max(1,def.speed) * 0.6 : 1;
        damageEnemy(en, b.dmg*e.dmgMul*tuning.orbDamage*momentum, hitEl,
          { crit:b.crit, vampirePct:(def.vampirePct||0)*b.mods.effectMul, deleteArmor:isParent(def,'nullshard')&&b.lvl>=5 });
        if (S.searing && !en.dead && def.tags.effect!=='burn') igniteEnemy(en, 0.8);
        let statusMul = b.mods.effectMul * (S.monoStatusMul && def.tags.element===deepestElement() ? S.monoStatusMul : 1);
        if (S.attuneStatus){ const pts2 = Object.values(elementPoints()).sort((a,b)=>b-a);
          statusMul *= 1 + S.attuneStatus * ((pts2[0]||0) + (S.attuneSecond?(pts2[1]||0):0)); }
        if (hasEffect(def,'burn')){
          en.burn=def.burnTime*(1+0.15*(b.lvl-1));
          en.burnDps=Math.max(en.burnDps, def.burnDps*statusMul*e.burnMul);
          if (S.burnInstantSpread || (def.id==='ember' && b.lvl>=5))
            for (const o of G.enemies) if(o!==en&&!o.dead&&Math.hypot(o.x-en.x,o.y-en.y)<64){
              o.burn=Math.max(o.burn,en.burn*0.7); o.burnDps=Math.max(o.burnDps,en.burnDps*0.7); }
        }
        if (hasEffect(def,'venom')){
          en.venom=def.venomTime*(1+0.15*(b.lvl-1));
          en.venomDps=Math.max(en.venomDps, def.venomDps*statusMul);
          if (def.id==='venom' && b.lvl>=5){
            const near = G.enemies.find(o=>o!==en&&!o.dead&&Math.hypot(o.x-en.x,o.y-en.y)<70);
            if (near){ near.venom=Math.max(near.venom,en.venom*0.7); near.venomDps=Math.max(near.venomDps,en.venomDps*0.7); }
          }
        }
        if (hasEffect(def,'root-slow')){
          en.slow=def.slowTime*S.rootMul*statusMul;
          en.slowPct=Math.max(en.slowPct, clamp(def.slowPct*S.rootMul*Math.sqrt(statusMul),0,0.85));
          if (S.rootSpread || (def.id==='seed' && b.lvl>=5))
            for (const o of G.enemies) if(o!==en&&!o.dead&&Math.hypot(o.x-en.x,o.y-en.y)<64){
              o.slow=Math.max(o.slow,en.slow*0.6); o.slowPct=Math.max(o.slowPct,en.slowPct*0.7); }
          if (def.id==='thornseed' && b.lvl>=5) en.slow=Math.max(en.slow,1.2); // rooted-vuln window
        }
        if (hasEffect(def,'armor')){
          gainArmor(def.armorPerHit*b.mods.effectMul);
          if (def.id==='aegis' && b.lvl>=5) gainFw(0.6);
        }
        if (def.id==='siphon' && b.lvl>=5) gainFw(0.4);
        if (isParent(def,'halo')){ // aoe burst, holy: cleanse + bonus vs dark/void
          const pr = (def.aoe?.radius||78) * (b.lvl>=2?1.3:1);
          const deep = b.lvl>=5 || G.setsActive.dawn>=2;
          for (const o of G.enemies){
            if (o.dead || Math.hypot(o.x-en.x,o.y-en.y) > pr+o.r) continue;
            if (cleanseEnemy(o, deep) && !settings.reduced)
              addText(o.x, o.y-o.r-6, '✚ cleansed', elColor('holy'));
            if (o!==en && (o.affinity==='dark'||o.affinity==='void'))
              damageEnemy(o, b.dmg*0.7*e.dmgMul, 'holy');
          }
          burst(en.x, en.y, 'holy', 12); burstFx(en.x, en.y, 'holy', pr, {kind:'spokes'}); // halo ✚ spokes to true radius
        }
        if (isParent(def,'umbra') && !en.dead)
          applyCurse(en, b.lvl>=3?2:1, b.lvl);
        if (S.tithe && !en.dead && rng() < S.titheCurseChance)
          applyCurse(en, 1, 1);
        // --- content wave hit effects (data-driven fields) ---
        if (!en.dead && (hasEffect(def,'chill') || (def.id==='gust' && b.lvl>=5))){
          const rime = G.setsActive.rime ? 1.4 : 1;
          en.chill = Math.max(en.chill||0, (def.slowTime||1.5)*S.chillTimeMul*statusMul);
          en.slow = Math.max(en.slow, (def.slowTime||1.5)*S.chillTimeMul);
          en.slowPct = Math.max(en.slowPct, clamp((def.slowPct||0.3)*rime*Math.sqrt(statusMul),0,0.85));
          const fz = S.freezeChance + (G.setsActive.rime>=2?0.12:0) + (def.id==='frostbite'&&b.lvl>=5?0.15:0);
          if (fz && rng()<fz){ en.frozen = Math.max(en.frozen||0, 1);
            addText(en.x, en.y-en.r-8, '❄ frozen', elColor('frost')); }
        }
        if (S.knockbackBonus>0 && !en.dead){ // on-hit knockback marker; field ring already exists
          glyphPop(en.x, en.y, 'air', '🜁');
          attrText('repulsion', en.x, en.y-en.r-14, '🜁 repulsion', elColor('air'));
        }
        if (S.freezeChance>0 && en.chill>0 && !en.dead)
          attrText('permafrost', en.x, en.y-en.r-14, '❄ permafrost', elColor('frost'));
        const kb = ((def.knockback||0) + S.knockbackBonus) * S.knockbackMul;
        if (!en.dead && kb>0){
          const shove = (o, amt) => { o.kbVy = Math.max(o.kbVy||0, amt/clamp(o.r/16,0.7,2.6));
            o.y += amt*0.06; if (S.knockbackSlow){ o.slow=Math.max(o.slow,1.2); o.slowPct=Math.max(o.slowPct,0.35); } };
          shove(en, kb);
          if (S.knockbackSplash) for (const o of G.enemies)
            if (o!==en && !o.dead && Math.hypot(o.x-en.x,o.y-en.y)<70) shove(o, kb*0.6);
          if (S.seismic || (def.id==='boulder' && b.lvl>=5)){
            const slam = (S.seismic||10) * e.dmgMul;
            burst(en.x, en.y, 'earth', 8); burstFx(en.x, en.y, 'earth', S.seismic&&b.lvl>=2?84:64, {kind:'cracks'}); // seismic fissures
            for (const o of G.enemies)
              if (o!==en && !o.dead && Math.hypot(o.x-en.x,o.y-en.y)<(S.seismic&&b.lvl>=2?84:64)){
                damageEnemy(o, slam, 'earth');
                if (S.seismicSlow && !o.dead){ o.slow=Math.max(o.slow,1.4); o.slowPct=Math.max(o.slowPct,0.4); }
                if (S.seismicChain && !o.dead) o.kbVy = Math.max(o.kbVy||0, 90);
              }
          }
        }
        if (!en.dead && def.shred){
          const amt = def.shred*statusMul;
          if (def.id==='shrapnel' && b.lvl>=5) en.armor = 0;
          else en.armor = Math.max(0, en.armor - amt);
          if (amt>=4) addText(en.x, en.y-en.r-8, '金 shred', elColor('metal'));
        }
        if (!en.dead && def.chain){
          let targets = def.chain + (b.lvl>=2?1:0) + S.chainBonus + (G.setsActive.storm?1:0);
          const range = 120*S.chainRangeMul;
          let from = en; const hitSet = new Set([en]);
          const arcDmg = b.dmg*0.6*e.dmgMul*S.chainDmgMul*(G.setsActive.storm>=2?1.8:1);
          while (targets-- > 0){
            let best=null, bd=range;
            for (const o of G.enemies){ if (o.dead||hitSet.has(o)) continue;
              const dd=Math.hypot(o.x-from.x,o.y-from.y); if (dd<bd){ bd=dd; best=o; } }
            if (!best) break;
            hitSet.add(best);
            G.particles.push({kind:'arc', x:from.x, y:from.y, tx:best.x, ty:best.y, life:0.34, max:0.34, element:'lightning'});
            damageEnemy(best, arcDmg, 'lightning');
            from = best;
          }
          if ((S.chainRejump || (def.id==='tesla'&&b.lvl>=5)) && !en.dead)
            damageEnemy(en, arcDmg*0.5, 'lightning');
          if (S.skyBolt && G.fireCount%5===0 && G.enemies.length){
            const c = G.enemies.reduce((a,o)=>o.dead?a:(a&&a.y<o.y?a:o), null);
            if (c){ G.particles.push({kind:'arc', x:c.x, y:firewallY(), tx:c.x, ty:c.y, life:0.4, max:0.4, element:'lightning'});
              addText(c.x, c.y-c.r-12, '⚡', elColor('lightning'), true); burstFx(c.x, c.y, 'lightning', 80);
              for (const o of G.enemies) if (!o.dead && Math.hypot(o.x-c.x,o.y-c.y)<80)
                damageEnemy(o, 20*e.dmgMul, 'lightning'); }
          }
        }
        if (def.explode && !b.exploded){
          b.exploded = true;
          const pr = (def.aoe?.radius||62) * (b.lvl>=2?1.3:1);
          burst(b.x, b.y, 'fire', 20, pr); // fireburst explosion ring at true radius
          addText(b.x, b.y-14, '✸', elColor('fire'), true);
          for (const o of G.enemies){
            if (o.dead || Math.hypot(o.x-b.x,o.y-b.y) > pr+o.r) continue;
            damageEnemy(o, def.explode*(b.lvl>=3?1.6:1)*e.dmgMul, 'fire');
            if (!o.dead){ o.burn=Math.max(o.burn,def.burnTime); o.burnDps=Math.max(o.burnDps,def.burnDps*e.burnMul); }
          }
          if (def.id==='fireburst' && b.lvl>=5 && (G.zones=G.zones||[]).length<24)
            G.zones.push({x:b.x,y:b.y,r:46,life:2.5,dps:8,element:'fire',max:2.5});
        }
        if (def.split && !b.splitDone){
          b.splitDone = true;
          const n = def.split + (b.lvl>=5?1:0);
          for (let i=0;i<n;i++){
            const child = Object.assign({}, b, { x:b.x+(i-(n-1)/2)*18, y:b.y+6,
              vx:(i-(n-1)/2)*90, vy:Math.abs(b.vy)*0.7, r:b.r*0.7, hitsLeft:3,
              hitCd:new Map(), trail:[], splitDone:true, life:4 });
            G.balls.push(child);
          }
          addText(b.x, b.y-14, '木 split', elColor('wood'));
        }
        if (S.napalm && S.poolOnHit && b.hitsLeft<=1 && !b.poolDropped
            && (def.tags.element==='fire' || S.searing)){
          b.poolDropped = true;
          if ((G.zones=G.zones||[]).length<24)
            G.zones.push({x:b.x,y:b.y,r:S.poolRadius,life:S.poolTime,dps:S.poolDps,element:'fire',max:S.poolTime});
        }
        if (def.id==='pebble' && b.lvl>=5 && rng()<0.10)
          damageEnemy(en, b.dmg*e.dmgMul, 'neutral', { crit:true });
        if (powerActive('chainhit') && !en.dead){
          let best=null, bd=110;
          for (const o of G.enemies){ if (o===en||o.dead) continue;
            const dd=Math.hypot(o.x-en.x,o.y-en.y); if (dd<bd){ bd=dd; best=o; } }
          if (best){ G.particles.push({kind:'arc', x:en.x, y:en.y, tx:best.x, ty:best.y,
              life:0.3, max:0.3, element:'lightning'});
            damageEnemy(best, b.dmg*0.5*e.dmgMul, 'lightning'); }
        }
        if (def.tags.behavior==='bounce' && !powerActive('pierce')){
          // low restitution: deflect and keep falling, rarely back up
          const nx=(b.x-en.x)/(d||1), ny=(b.y-en.y)/(d||1), s2=Math.hypot(b.vx,b.vy);
          b.vx = nx*s2*tuning.restitution;
          b.vy = ny*s2*tuning.restitution + 60; // downward bias, pachinko-style
          b.hitsLeft--;
          if (powerActive('splitbounce') && !b.puSplit && G.balls.length<240){
            const child = Object.assign({}, b, { x:b.x+14, y:b.y, vx:-b.vx+60,
              hitsLeft:3, hitCd:new Map(), trail:[], puSplit:true, life:4 });
            G.balls.push(child);
            attrText('splitbounce', b.x, b.y-16, '⑂ split', elColor('metal'));
          }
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
      if (S.burnSpread && rng()<dt*S.burnSpreadRate)
        for (const o of G.enemies) if(o!==en&&!o.dead&&Math.hypot(o.x-en.x,o.y-en.y)<S.burnSpreadRadius){ o.burn=Math.max(o.burn,1.5); o.burnDps=Math.max(o.burnDps,en.burnDps*0.7); }
      if (en.hp<=0){ killEnemy(en,'fire'); continue; }
    }
    if (en.venom>0){ en.venom-=dt; en.hp -= en.venomDps*dt; // poison bypasses armor
      if (en.hp<=0){ killEnemy(en,'poison'); continue; } }
    if (en.affixes.some(a=>a.warded)){
      if (en.burn>0||en.venom>0||en.chill>0||en.curseStacks>0)
        attrText('warded'+Math.round(en.x), en.x, en.y-en.r-16, '⛨ warded: statuses wiped', '#e6eefc');
      en.burn=0; en.venom=0; en.chill=0; en.curseStacks=0; }
    const regen = en.affixes.find(a=>a.regen);
    if (regen){ en.hp = Math.min(en.maxHp, en.hp + regen.regen*dt);
      if (en.hp<en.maxHp) attrText('regen'+Math.round(en.x/40), en.x, en.y-en.r-16, '↻ regenerating', '#9fe8c1'); }
    en.slow = Math.max(0, en.slow-dt); if (en.slow===0) en.slowPct=0;
    en.chill = Math.max(0, (en.chill||0)-dt);
    en.frozen = Math.max(0, (en.frozen||0)-dt);
    const bannerBoost = G.enemies.some(o=>o!==en && !o.dead && o.affixes.some(a=>a.bannerAura)
      && Math.hypot(o.x-en.x,o.y-en.y)<110) ? 1.3 : 1;
    if (en.def.zigzag && !frozen) en.x += Math.sin(G.t*3+(en.seed||0))*46*dt;
    const gait = currentTraits()?.gait; // seed gait: light behavioral wobble
    if (gait?.amp && !frozen && !en.boss) en.x += Math.sin(G.t*gait.freq+(en.seed||0)*3)*gait.amp*dt;
    const speedMul = bannerBoost * (frozen||en.frozen>0?0:1) * (1-en.slowPct) * (en.burn>0 ? 1-S.burnSlow : 1)
      * ((G.orbsOwned.umbra>=5 && en.curseStacks) ? Math.max(0.45, 1-en.curseStacks*0.03) : 1)
      * S.hordeSpeedMul * tuning.enemySpeed
      * (powerActive('slowmo') ? 0.35 : 1)
      * (G.t<(G.hordeBuffUntil||0) ? 1.3 : 1);
    if (S.rootDrag && en.slow>0 && en.y < firewallY()+150) en.y += 14*dt;
    const targetY = firewallY() - en.r + 6;
    en.kbVy = en.kbVy||0; en.stun = Math.max(0,(en.stun||0)-dt);
    if (en.kbVy > 0){
      // knocked back down-field after impact; friction bleeds the shove off
      en.y += en.kbVy*dt;
      en.kbVy = Math.max(0, en.kbVy - 650*dt);
    } else if (en.stun > 0){
      // brief stun/re-approach beat: pile reads as repeated impacts
    } else if (en.y >= targetY - 0.5){
      en.y -= en.speed*speedMul*dt;
      if (en.y <= targetY + 0.5 && !frozen && en.frozen<=0){
        // impact: collide with the barricade, deal damage (armor first in
        // damageFirewall), get knocked back with weight by size
        en.y = targetY; G.impacts++;
        const pierce = en.affixes.find(a=>a.pierce);
        const suppress = en.affixes.find(a=>a.suppress);
        const strip = en.affixes.find(a=>a.strip);
        if (strip && G.armor>0){ // ⌫ strip armor first, attributed, then damage
          const stripped = Math.min(G.armor, strip.strip + antiStallRamp()*25);
          G.armor -= stripped;
          logDamage('⌫', stripped, `${en.name||en.def.name} stripped armor`);
          addText(en.x, firewallY()-34, `⌫ armor -${Math.round(stripped)}`, '#ffd24d', true, true);
          burst(en.x, firewallY(), 'shield', 16);
        }
        if (suppress){ // ⊘ repair suppression: mag ramps 45% → 85%
          G.suppressMag = Math.max(G.t<(G.suppressUntil||0)?G.suppressMag||0:0,
            clamp(0.45 + antiStallRamp()*0.4, 0, 0.85));
          G.suppressUntil = G.t + suppress.suppress;
          addText(en.x, firewallY()-34, `⊘ repair -${Math.round(G.suppressMag*100)}%`, '#c792ff', true, true);
        }
        damageFirewall(en.dmg, en.affinity, en.x,
          pierce ? '⇓' : suppress ? '⊘' : strip ? '⌫' : (ELEMENTS[en.affinity]?.glyph || '✸'),
          { ...(pierce ? { pierce: pierce.pierce } : {}),
            source:`${en.name||en.def.name}${en.affixes.length?' '+en.affixes.map(a=>a.glyph).join(''):''} impact` });
        burst(en.x, firewallY(), 'shield', en.boss?26:10);
        if (S.thorns>0){
          damageEnemy(en, S.thorns*e.dmgMul, 'shield');
          if (S.thornsSlow){ en.slow=Math.max(en.slow,1.6); en.slowPct=Math.max(en.slowPct,0.45); }
          if (S.thornsSplash) for (const o of G.enemies)
            if (o!==en&&!o.dead&&Math.hypot(o.x-en.x,o.y-en.y)<76)
              damageEnemy(o, S.thorns*0.5*e.dmgMul, 'shield');
        }
        const leech = en.affixes.find(a=>a.leechArmor);
        if (leech && G.armor>0){ const stolen=Math.min(G.armor, leech.leechArmor);
          G.armor-=stolen; logDamage('♥', stolen, `${en.name||en.def.name} leeched armor`);
          addText(en.x, firewallY()-34, `♥ armor -${Math.round(stolen)}`, '#ff7ad9', false, true); }
        const vamp = en.affixes.find(a=>a.vampHeal);
        if (vamp){ en.hp = Math.min(en.maxHp, en.hp + en.dmg*vamp.vampHeal);
          addText(en.x, en.y-en.r-16, '♥ vampiric heal', '#ff7ad9'); }
        const mass = clamp(en.r/16, 0.7, 2.6); // brutes/boss shove less, runners fly
        en.kbVy = tuning.barricadeKnockback * S.thornsKbMul / mass;
        en.stun = tuning.barricadeStun * (en.boss?0.5:1);
        en.flash = Math.max(en.flash, 0.12);
      }
    } else en.y = targetY;
    if (!tuning.enemyCollision){
      // separation so the pile reads as a pile (legacy overlap behavior,
      // kept verbatim: tuning toggle off reproduces pre-prototype hashes)
      for (const o of G.enemies){
        if (o===en||o.dead) continue;
        const dx=en.x-o.x, dy=en.y-o.y, d=Math.hypot(dx,dy), min=en.r+o.r;
        if (d>0 && d<min){ en.x += dx/d*(min-d)*0.3; en.y += dy/d*(min-d)*0.15; }
      }
    }
    en.x = clamp(en.x, en.r, W-en.r);
    en.y = Math.max(en.y, firewallY() - en.r + 6);
  }
  // enemy collision prototype (oz 2026-12-19): physical space, walls,
  // push chains. runs after movement/impacts so knockback velocity set
  // this step propagates into the pack behind.
  if (tuning.enemyCollision) enemyCollisionStep();
  G.enemies = G.enemies.filter(en=>!en.dead);
  for (const p of G.particles){ p.life-=dt; if(p.kind==='spark'){ p.x+=p.vx*dt; p.y+=p.vy*dt; } }
  G.particles = G.particles.filter(p=>p.life>0);
  for (const f of (G.burstsFx||[])) f.t += dt;
  if (G.burstsFx) G.burstsFx = G.burstsFx.filter(f=>f.t<f.dur);
  for (const f of (G.popsFx||[])) f.t += dt;
  if (G.popsFx) G.popsFx = G.popsFx.filter(f=>f.t<f.dur);
  for (const t of G.texts){ t.life-=dt; t.y-=34*dt; }
  G.texts = G.texts.filter(t=>t.life>0);
  G.shake = Math.max(0, G.shake - dt*22);
  G.fwFlash = Math.max(0, (G.fwFlash||0) - dt);
  G.stillTime = Math.abs(G.launcherVX)<4 ? G.stillTime+dt
    : (S.stillDecay ? Math.max(0, G.stillTime-dt*1.5) : 0);
  if (S.armorRegen) gainArmor(S.armorRegen * (S.canopySurge && G.armor<1 ? 3 : 1) * dt);
  if (G.setsActive.terra>=2) gainArmor(1.5*dt);
  if (S.hexTick){ G.hexTimer = (G.hexTimer==null?3:G.hexTimer) - dt;
    if (G.hexTimer<=0){ G.hexTimer = 3;
      for (const o of G.enemies) if (!o.dead && o.curseStacks>0){
        glyphPop(o.x, o.y, 'dark', '☾'); // single-target tick, no radius
        damageEnemy(o, S.hexPulse*0.8*e.dmgMul, 'dark', { quiet:true }); } } }
  if (S.meditateXp && G.stillTime*S.meditateRate>=2) gainXp(S.meditateXp*dt*2);
  checkUltimates(dt);
  if (G.pendingLevelups>0 && !G.ending){ G.pendingLevelups--; openLevelup(); }
  G.saveTimer -= dt;
  if (G.saveTimer<=0){ G.saveTimer=5; saveRun(); }
  updateHud();
}

// ---------- enemy collision prototype (oz 2026-12-19) ----------
// pachinko rpg horde can't overlap: they form walls, pushing one has
// downstream effects on the ones behind. soft separation, not rigid
// bodies: spatial-hash candidate pairs, 3 inverse-mass projection
// iterations per fixed step, firewall + side walls as constraints.
// knockback (kbVy, down-field) transfers through contact so a shove
// propagates row to row; front row alone reaches the firewall and
// chews, mass behind it can't stack onto the line. fully deterministic:
// pair order is index order, no rng, fixed-step only. tuning toggle
// enemyCollision (default on, prototype) off = legacy overlap path.
function enemyMass(en){
  return clamp((en.r/16)*(en.r/16), 0.35, 6) * (en.elite?1.8:1) * (en.boss?3:1);
}
function enemyCollisionStep(){
  const list = G.enemies;
  let n = 0, maxR = 0;
  for (const en of list) if (!en.dead){ n++; if (en.r>maxR) maxR=en.r; }
  if (n<2) return;
  // spatial hash, single-cell insertion; neighbor range widens only
  // when a boss-scale radius is on the field
  const CELL = 64, grid = new Map();
  for (let i=0;i<list.length;i++){
    const en = list[i]; if (en.dead) continue;
    const key = Math.floor(en.x/CELL)*4096 + Math.floor(en.y/CELL);
    let cell = grid.get(key);
    if (!cell){ cell = []; grid.set(key, cell); }
    cell.push(i);
  }
  const pairs = [];
  for (let i=0;i<list.length;i++){
    const en = list[i]; if (en.dead) continue;
    const range = Math.max(1, Math.ceil((en.r+maxR+6)/CELL));
    const ccx = Math.floor(en.x/CELL), ccy = Math.floor(en.y/CELL);
    for (let cx=ccx-range;cx<=ccx+range;cx++)
      for (let cy=ccy-range;cy<=ccy+range;cy++){
        const cell = grid.get(cx*4096+cy);
        if (!cell) continue;
        for (const j of cell){
          if (j<=i) continue;
          const o = list[j], min = en.r+o.r+6;
          // candidate margin: pairs near contact join so push chains
          // engage the moment a shove closes the gap
          if (Math.abs(o.x-en.x)<min && Math.abs(o.y-en.y)<min) pairs.push(i,j);
        }
      }
  }
  if (!pairs.length) return;
  const fy = firewallY();
  const invMass = new Float64Array(list.length), mass = new Float64Array(list.length);
  for (let i=0;i<list.length;i++){ if (list[i].dead) continue;
    mass[i] = enemyMass(list[i]); invMass[i] = 1/mass[i]; }
  for (let iter=0;iter<3;iter++){
    let worst = 0;
    for (let p=0;p<pairs.length;p+=2){
      const a = list[pairs[p]], b = list[pairs[p+1]];
      let dx = b.x-a.x, dy = b.y-a.y;
      const min = a.r+b.r;
      const d2 = dx*dx+dy*dy;
      if (d2 >= min*min) continue;
      let d = Math.sqrt(d2);
      if (d<0.001){ // exact overlap: deterministic split direction
        const ang = ((pairs[p]*31+pairs[p+1]*17)%360)*Math.PI/180;
        dx = Math.cos(ang); dy = Math.sin(ang); d = 0.001;
      }
      const ux = dx/d, uy = dy/d, overlap = min-d;
      if (overlap>worst) worst = overlap;
      const ia = invMass[pairs[p]], ib = invMass[pairs[p+1]], tot = ia+ib;
      // full positional correction, split by inverse mass: mites get
      // shoved, brutes/elites/bosses barely yield
      a.x -= ux*overlap*(ia/tot); a.y -= uy*overlap*(ia/tot);
      b.x += ux*overlap*(ib/tot); b.y += uy*overlap*(ib/tot);
      // knockback propagation: a body carrying kbVy into the one behind
      // it hands over a mass-scaled share, so the shove chains rows
      if (iter===0){
        if ((a.kbVy||0)>20 && uy>0.25){
          const share = a.kbVy*0.55*clamp(mass[pairs[p]]/mass[pairs[p+1]],0.3,2);
          if (share>(b.kbVy||0)) b.kbVy = share;
        }
        if ((b.kbVy||0)>20 && uy<-0.25){
          const share = b.kbVy*0.55*clamp(mass[pairs[p+1]]/mass[pairs[p]],0.3,2);
          if (share>(a.kbVy||0)) a.kbVy = share;
        }
      }
    }
    for (const en of list){
      if (en.dead) continue;
      if (en.x<en.r) en.x=en.r; else if (en.x>W-en.r) en.x=W-en.r;
      const minY = fy-en.r+6;
      if (en.y<minY) en.y=minY; else if (en.y>H+90) en.y=H+90;
    }
    if (worst<0.02) break; // settled: skip remaining iterations
  }
}

// searing area (oz 2026-12-18): every orb carries a fire aura; proximity
// hurts, not just collision. pulse expands the ring periodically (lv3+).
// repulsion field (oz 2026-12-19): a field affects EVERYTHING inside the
// area it expands to, not just what a ball hits. continuous outward push
// on every enemy within the true radius around the launcher; force falls
// off with distance and respects mass (size, elite, boss). on-hit
// knockback from the same passive still applies on top.
function repulsionFieldTick(dt){
  if (!S.repulsionRadius || !S.repulsionForce) return;
  const cx = G.launcherX*W, cy = launcherY(), R = S.repulsionRadius;
  for (const en of G.enemies){
    if (en.dead) continue;
    const dx = en.x-cx, dy = en.y-cy, d = Math.hypot(dx,dy);
    if (d > R + en.r) continue;
    const fall = Math.pow(clamp(1 - Math.max(0,d-en.r)/R, 0, 1), 1.5);
    if (fall <= 0) continue;
    const mass = clamp(en.r/16, 0.7, 2.6) * (en.elite?1.5:1) * (en.boss?1.8:1);
    const push = S.repulsionForce * S.knockbackMul * fall / mass;
    const ux = d>1 ? dx/d : 0, uy = d>1 ? dy/d : 1;
    en.x += ux*push*dt;
    en.y += uy*push*dt;
    if (S.knockbackSlow){ en.slow = Math.max(en.slow, 0.4); en.slowPct = Math.max(en.slowPct, 0.3); }
    if (push > 30)
      attrText('repulsion-field', en.x, en.y-en.r-14, '🜁 repulsion field', elColor('air'));
  }
}
function auraCarriers(){
  if (!G) return [];
  // searing area: every orb. searing orb alone: only its own balls.
  return S.searing ? G.balls : G.balls.filter(b=>isParent(b.def,'searingorb'));
}
function auraParams(){
  if (S.searing) return { radius:S.auraRadius, dps:S.auraDps, ignite:S.auraIgnite,
    burnBonus:S.auraBurnBonus, pulseInterval:S.auraPulseInterval,
    pulseMul:S.auraPulseMul, pulseDmg:S.auraPulseDmg, pulseIgnite:S.auraPulseIgnite };
  const lvl = G.orbsOwned.searingorb || G.orbsOwned[Object.keys(G.orbsOwned).find(id=>findDef(id)?.parents?.includes('searingorb'))] || 1;
  return { radius:40*(lvl>=2?1.25:1)+(lvl>=5?8:0), dps:7*(1+0.35*(lvl-1)),
    ignite:0.35, burnBonus:lvl>=3?0.35:0,
    pulseInterval:lvl>=4?3:0, pulseMul:1.9, pulseDmg:12, pulseIgnite:lvl>=5 };
}
function auraRadiusNow(){
  if (!auraCarriers().length && !S.searing && !G.orbsOwned.searingorb) return 0;
  const ap = auraParams();
  if (G.auraPulseT>0 && ap.pulseMul>1){
    const k = 1 - Math.abs(G.auraPulseT/0.6*2-1); // 0→1→0 over the pulse
    return ap.radius * (1 + (ap.pulseMul-1)*k);
  }
  return ap.radius;
}
function igniteEnemy(en, dpsMul){
  en.burn = Math.max(en.burn, 2.2);
  en.burnDps = Math.max(en.burnDps, 5*(dpsMul||1)*effStats().burnMul);
}
function daemonPos(i){
  const a = G.t*S.daemonOrbitSpeed + i*Math.PI; // second daemon: opposite phase
  return { x:W/2+Math.cos(a)*W*0.32, y:H*0.42+Math.sin(a)*70 };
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
  else if (shape==='sun'){
    ctx.arc(x,y,r*0.62,0,7);
    if (fill){ ctx.fillStyle=fill; ctx.fill(); }
    ctx.strokeStyle=stroke||fill; ctx.lineWidth=2;
    for(let i=0;i<8;i++){ const a=i*Math.PI/4;
      ctx.beginPath(); ctx.moveTo(x+Math.cos(a)*r*0.75,y+Math.sin(a)*r*0.75);
      ctx.lineTo(x+Math.cos(a)*r*1.15,y+Math.sin(a)*r*1.15); ctx.stroke(); }
    return;
  }
  else if (shape==='crescent'){
    ctx.arc(x,y,r,Math.PI*0.35,Math.PI*1.65);
    ctx.quadraticCurveTo(x+r*0.55,y,x+Math.cos(Math.PI*0.35)*r,y+Math.sin(Math.PI*0.35)*r);
    ctx.closePath();
  }
  else if (shape==='snow'){ for(let i=0;i<3;i++){ const a=i*Math.PI/3;
      ctx.moveTo(x-Math.cos(a)*r,y-Math.sin(a)*r); ctx.lineTo(x+Math.cos(a)*r,y+Math.sin(a)*r); } }
  else if (shape==='diamond'){ ctx.moveTo(x,y-r); ctx.lineTo(x+r*0.75,y); ctx.lineTo(x,y+r); ctx.lineTo(x-r*0.75,y); ctx.closePath(); }
  else if (shape==='bolt'){ ctx.moveTo(x+r*0.3,y-r); ctx.lineTo(x-r*0.55,y+r*0.15); ctx.lineTo(x,y+r*0.15);
    ctx.lineTo(x-r*0.3,y+r); ctx.lineTo(x+r*0.55,y-r*0.15); ctx.lineTo(x,y-r*0.15); ctx.closePath(); }
  else if (shape==='swirl'){ ctx.arc(x,y,r,0.3,4.6); ctx.arc(x,y,r*0.55,4.6,0.3,true); }
  else if (shape==='star'){ for(let i=0;i<10;i++){ const a=-Math.PI/2+i*Math.PI/5, rr=i%2?r*0.45:r;
      const px=x+Math.cos(a)*rr, py=y+Math.sin(a)*rr; i?ctx.lineTo(px,py):ctx.moveTo(px,py); } ctx.closePath(); }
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
    const cdTotal = Math.max(0.05, orbCooldown(def, e));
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
    // orb identity: element shape + glyph inside. fused orb = split disc:
    // both parent elements/glyphs in ONE slot (parents are gone, the
    // combined identity is what's left — never two parent discs).
    if (def.fusion && def.elements?.length>=2){
      // N-way split disc: one wedge + glyph per accumulated element
      const els = def.elements, n = els.length;
      els.forEach((e,i)=>{
        const a0 = -Math.PI/2 + i/n*Math.PI*2, a1 = -Math.PI/2 + (i+1)/n*Math.PI*2;
        ctx.beginPath(); ctx.moveTo(cx,cy);
        ctx.arc(cx,cy,r*0.62,a0,a1); ctx.closePath();
        ctx.fillStyle=elColor(e); ctx.fill();
        ctx.strokeStyle='#0a0e14'; ctx.lineWidth=1.5; ctx.stroke();
        const mid=(a0+a1)/2;
        ctx.fillStyle='#0a0e14';
        ctx.font=`bold ${Math.round(r*(n>2?0.4:0.52))}px monospace`; ctx.textAlign='center';
        ctx.fillText(ELEMENTS[e].glyph,
          cx+Math.cos(mid)*r*0.34, cy+Math.sin(mid)*r*0.34+r*0.16);
      });
      ctx.fillStyle='#ffd24d'; ctx.font=`bold ${Math.round(r*0.5)}px monospace`;
      ctx.fillText('⬢', cx, cy-r*0.72);
    } else {
      drawShape(ELEMENTS[el].shape, cx, cy, r*0.52, col, '#0a0e14');
      ctx.fillStyle='#0a0e14'; ctx.font=`bold ${Math.round(r*0.72)}px monospace`; ctx.textAlign='center';
      ctx.fillText(ELEMENTS[el].glyph, cx, cy+r*0.27);
    }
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
function drawThemeAmbient(th, t){ // visual-site: theme-ambient
  // theme set-dressing: glyph fields / framing / weather. deterministic hash
  // positions; reduced motion = static frame, no drift, no tears.
  const calm = settings.reduced;
  ctx.textAlign='center';
  if (th.id==='void'){
    ctx.fillStyle='rgba(170,180,195,0.16)'; ctx.font='20px monospace';
    for (let i=0;i<26;i++){
      const x=eHash(i*3+1)*W, y=((eHash(i*7+2)*H + (calm?0:t*7*(0.4+eHash(i))))%(H+30))-15;
      ctx.fillText('∅', x, y);
    }
    if (!calm && Math.floor(t*2)%7===0){ // screen-tear accent: one offset slice line
      const y=eHash(Math.floor(t*2))*H;
      ctx.fillStyle='rgba(200,210,225,0.10)'; ctx.fillRect(0,y,W,3);
      ctx.fillStyle='rgba(200,210,225,0.5)'; ctx.font='12px monospace';
      ctx.fillText('∅', eHash(Math.floor(t*2)+9)*W, y-4);
    }
  } else if (th.id==='wood'){
    // canopy framing across the top, root edge patterns down both sides
    ctx.fillStyle=elColor('wood'); ctx.font='22px monospace';
    for (let x=14;x<W;x+=34) ctx.fillText('木', x, 26+((x/34)%2)*14);
    ctx.strokeStyle=elColor('wood'); ctx.lineWidth=2; ctx.globalAlpha=0.55;
    for (const sx of [6,W-6]){
      ctx.beginPath(); ctx.moveTo(sx,0);
      for (let y=0;y<=H;y+=46) ctx.lineTo(sx+Math.sin(y*0.05+sx)*9, y);
      ctx.stroke();
      for (let y=60;y<H;y+=92){ ctx.beginPath(); ctx.moveTo(sx,y);
        ctx.lineTo(sx+(sx<W/2?26:-26), y+30); ctx.stroke(); }
    }
    ctx.globalAlpha=1;
    ctx.font='15px monospace'; // leaf particles: 木 drifting down
    for (let i=0;i<20;i++){
      const x=(eHash(i*5+3)*W + (calm?0:Math.sin(t*0.7+i)*16)+W)%W;
      const y=((eHash(i*11+4)*H + (calm?0:t*22*(0.5+eHash(i+40))))%(H+24))-12;
      ctx.fillText('木', x, y);
    }
  } else if (th.id==='dawn'){
    // sun disc + ray ticks top-center, ☀ glyphs rising, horizon line
    const sx=W/2, sy=54;
    ctx.strokeStyle=elColor('holy'); ctx.lineWidth=2.5;
    ctx.beginPath(); ctx.arc(sx,sy,22,0,7); ctx.stroke();
    for (let i=0;i<12;i++){ const a=i*Math.PI/6 + (calm?0:t*0.05);
      ctx.beginPath(); ctx.moveTo(sx+Math.cos(a)*27,sy+Math.sin(a)*27);
      ctx.lineTo(sx+Math.cos(a)*38,sy+Math.sin(a)*38); ctx.stroke(); }
    ctx.fillStyle=elColor('holy'); ctx.font='bold 18px monospace';
    ctx.fillText('☀', sx, sy+6);
    ctx.font='15px monospace'; ctx.globalAlpha=0.6;
    for (let i=0;i<16;i++){
      const x=eHash(i*7+3)*W;
      const y=H-(((eHash(i*11+5)*H + (calm?0:t*16*(0.4+eHash(i))))%(H+24))-12);
      ctx.fillText('☀', x, y);
    }
    ctx.globalAlpha=1;
  } else if (th.id==='eclipse'){
    // black disc with corona ring top-center, ☾ field, star ticks
    const sx=W/2, sy=54;
    ctx.fillStyle='#000'; ctx.beginPath(); ctx.arc(sx,sy,24,0,7); ctx.fill();
    ctx.strokeStyle=elColor('dark'); ctx.lineWidth=3;
    ctx.beginPath(); ctx.arc(sx,sy,26,0,7); ctx.stroke();
    ctx.setLineDash([4,6]); ctx.lineWidth=2;
    ctx.beginPath(); ctx.arc(sx,sy,34,calm?0:t*0.1,calm?7:t*0.1+7); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle=elColor('dark'); ctx.font='16px monospace';
    for (let i=0;i<20;i++){
      const x=eHash(i*13+7)*W, y=((eHash(i*17+9)*H + (calm?0:t*6*(0.4+eHash(i+30))))%(H+24))-12;
      ctx.fillText(i%3?'✦':'☾', x, y);
    }
  } else if (th.id==='twilight'){
    // split field: dawn half / eclipse half, ◐ seam glyphs down the middle
    ctx.globalAlpha=0.5; ctx.font='15px monospace';
    ctx.fillStyle=elColor('holy');
    for (let i=0;i<12;i++){ const x=eHash(i*7+1)*W*0.46, y=eHash(i*11+2)*H;
      ctx.fillText('☀', x, calm?y:(y+t*10)%H); }
    ctx.fillStyle=elColor('dark');
    for (let i=0;i<12;i++){ const x=W*0.54+eHash(i*13+4)*W*0.44, y=eHash(i*17+6)*H;
      ctx.fillText('☾', x, calm?y:(y+t*10)%H); }
    ctx.globalAlpha=0.85; ctx.fillStyle='#d7e3f4'; ctx.font='bold 16px monospace';
    for (let y=40;y<H;y+=86) ctx.fillText('◐', W/2, y);
    ctx.strokeStyle='rgba(215,227,244,0.35)'; ctx.lineWidth=1.5; ctx.setLineDash([8,8]);
    ctx.beginPath(); ctx.moveTo(W/2,0); ctx.lineTo(W/2,H); ctx.stroke(); ctx.setLineDash([]);
    ctx.globalAlpha=1;
  } else if (th.id==='thermal'){
    ctx.fillStyle=elColor('fire'); ctx.font='18px monospace';
    for (const [x,y] of [[20,30],[W-20,30],[20,H-18],[W-20,H-18]]) ctx.fillText('🜂', x, y);
    // ember rain: triangle embers falling, glyph-shaped not color-only
    for (let i=0;i<30;i++){
      const x=eHash(i*13+5)*W;
      const y=((eHash(i*17+6)*H + (calm?0:t*55*(0.5+eHash(i+80))))%(H+20))-10;
      drawShape('triangle', x, y, 3.5+eHash(i+9)*3, elColor('fire'));
    }
  }
}

// visual promise coverage (round 18): every `visual:` string in data.js is
// a promise; this registry names the render site that keeps it. nothing in
// the engine reads .visual at runtime, so tools/check-visuals.js enforces
// the contract: a new visual: promise without a coverage entry (or a
// coverage site whose marker vanished from the render code) fails the check.
const VISUAL_COVERAGE = {
  pebble:'orb-shape', ember:'orb-shape', seed:'orb-shape', nullshard:'orb-shape',
  aegis:'orb-shape', venom:'orb-shape', boomerang:'orb-shape', siphon:'tether',
  thornseed:'orb-shape', halo:'burst-fx', umbra:'orb-shape', frostbite:'orb-shape',
  glacier:'orb-shape', boulder:'orb-shape', shrapnel:'orb-shape', tesla:'orb-shape',
  gust:'orb-shape', chaosorb:'orb-shape', fireburst:'burst-fx', searingorb:'orb-shape', lodestone:'orb-shape',
  sprout:'orb-shape',
  sudo:'launcher-cues', overclock:'passive-visuals', entropy:'launcher-cues',
  plating:'firewall-cues', fortress:'passive-visuals', thorns:'firewall-cues',
  rooted:'launcher-cues', chainrxn:'glyph-pop', 'searing area':'orb-shape', napalm:'pool-zones',
  'deep roots':'passive-visuals', photosynthesis:'passive-visuals', canopy:'passive-visuals',
  fang:'tether', checksum:'launcher-cues', echo:'launcher-cues', gc:'passive-visuals',
  bloodpact:'passive-visuals', rainbow:'passive-visuals', monoculture:'passive-visuals',
  daemon:'launcher-cues', 'wildfire heart':'firewall-cues', absolution:'firewall-cues',
  'blood tithe':'launcher-cues', fork:'launcher-cues', repulsion:'launcher-cues',
  permafrost:'enemy-cues', static:'launcher-cues', seismic:'burst-fx',
  harvest:'launcher-cues', backfire:'burst-fx', ascension:'burst-fx',
  meditation:'launcher-cues', hexres:'glyph-pop', bloodlust:'launcher-cues',
  longgame:'launcher-cues', desperation:'launcher-cues', crowd:'launcher-cues',
  attunement:'launcher-cues', loadeddice:'launcher-cues',
  rmrf:'curse-cues', techdebt:'curse-cues', duck:'secret-duck', attractor:'xp-orbs',
  kindling:'set-visuals', dawn:'set-visuals', eclipse:'set-visuals', rime:'set-visuals',
  storm:'set-visuals', terra:'set-visuals', masterofnone:'set-visuals', wildfire:'enemy-cues',
  captcha:'boss-cues', forkbomb:'boss-cues', kernelpanic:'boss-cues',
  memleak:'boss-cues', segfaultprime:'boss-cues',
};

// nine owed passive visuals (round 17): each owned passive reads on field
// by shape/glyph/pattern, never color alone. lvl scales count/size.
function renderPassiveVisuals(fy, pts){ // visual-site: passive-visuals
  const lvl = id => G.picks.find(p=>p.id===id)?.lvl||0;
  const lx = G.launcherX*W, ly = launcherY();
  ctx.textAlign='center';
  let n;
  if ((n=lvl('overclock'))){ // gear teeth ticks, no full circle
    ctx.strokeStyle='#ffd24d'; ctx.lineWidth=3;
    const teeth=8+n, rot=settings.reduced?0:G.t*3;
    for (let i=0;i<teeth;i++){ const a=rot+i*Math.PI*2/teeth;
      ctx.beginPath();
      ctx.moveTo(lx+Math.cos(a)*(26+n), ly+Math.sin(a)*(26+n));
      ctx.lineTo(lx+Math.cos(a)*(34+n*2), ly+Math.sin(a)*(34+n*2));
      ctx.stroke(); }
    ctx.fillStyle='#ffd24d'; ctx.font='bold 13px monospace';
    ctx.fillText('⚙', lx+40+n*2, ly-22);
  }
  if ((n=lvl('fortress'))){ // crenellated battlements along firewall
    ctx.fillStyle=elColor('shield');
    for (let x=6;x<W;x+=34){ ctx.fillRect(x,fy-12-n*2,16,12+n*2); }
    ctx.font='bold 12px monospace'; ctx.fillText('♜', W/2, fy-18-n*2);
  }
  if ((n=lvl('deep roots'))){ // root tendrils below firewall into field
    ctx.strokeStyle=elColor('wood'); ctx.lineWidth=2.5;
    for (let i=0;i<5+n;i++){ const x=(i+0.5)*W/(5+n);
      ctx.beginPath(); ctx.moveTo(x,fy+8);
      ctx.quadraticCurveTo(x+Math.sin(i*5)*24, fy+70, x+Math.sin(i*9)*36, fy+110+n*12);
      ctx.stroke(); }
    ctx.fillStyle=elColor('wood'); ctx.font='bold 13px monospace';
    ctx.fillText('木', 24, fy+44);
  }
  if ((n=lvl('photosynthesis'))){ // sun + leaf motes drifting up
    ctx.fillStyle=elColor('holy'); ctx.font=`bold ${20+n*3}px monospace`;
    ctx.fillText('☀', 34, 150);
    ctx.fillStyle=elColor('wood'); ctx.font='14px monospace';
    for (let i=0;i<4+n*2;i++){
      const x=20+((i*67)%(W-40)), y=H-((G.t*22+i*97)%(H*0.7));
      ctx.fillText('❧', x, settings.reduced?H*0.5+i*30:y);
    }
  }
  if ((n=lvl('canopy'))){ // leaf arc over firewall
    ctx.strokeStyle=elColor('wood'); ctx.lineWidth=4+n; ctx.setLineDash([16,9]);
    ctx.beginPath(); ctx.arc(W/2, fy+90, W*0.52, Math.PI*1.08, Math.PI*1.92); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle=elColor('wood'); ctx.font='16px monospace';
    for (let i=0;i<7;i++){ const a=Math.PI*(1.12+i*0.13);
      ctx.fillText('❧', W/2+Math.cos(a)*W*0.52, fy+90+Math.sin(a)*W*0.52); }
  }
  if ((n=lvl('gc'))){ // sweep line collects xp orbs as it passes (real, not decorative)
    const sx = G.gcSweepX>=0 ? G.gcSweepX : W/2;
    ctx.strokeStyle='#9fe8c1'; ctx.lineWidth=2; ctx.setLineDash([3,6]);
    ctx.beginPath(); ctx.moveTo(sx,fy+16); ctx.lineTo(sx,H-10); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle='#9fe8c1'; ctx.font='bold 14px monospace'; ctx.textAlign='center';
    ctx.fillText(`♻ ${Math.round((S.gcSweepPct||0)*100)}%`, sx, fy+34);
  }
  if ((n=lvl('bloodpact'))){ // droplet sigils + chain links at firewall ends
    ctx.fillStyle=elColor('poison'); ctx.font=`bold ${16+n*2}px monospace`;
    for (let x=26;x<W;x+=52) ctx.fillText('🩸', x, fy+42);
    ctx.strokeStyle=elColor('poison'); ctx.lineWidth=2; ctx.setLineDash([6,4]);
    ctx.beginPath(); ctx.moveTo(8,fy+36); ctx.lineTo(W-8,fy+36); ctx.stroke(); ctx.setLineDash([]);
  }
  if ((n=lvl('rainbow'))){ // element glyph row along firewall (was screen-spanning arcs)
    const els=Object.keys(pts).filter(k=>pts[k]>0);
    ctx.font='bold 16px monospace';
    els.forEach((el,i)=>{
      const x=W/2+(i-(els.length-1)/2)*30;
      ctx.fillStyle=elColor(el);
      ctx.fillText(ELEMENTS[el].glyph, x, fy+58);
      ctx.fillRect(x-9, fy+63, 18, 3);
    });
  }
  if ((n=lvl('monoculture'))){ // single-element banner: repeated glyph row
    const el=deepestElement();
    if (el){ ctx.fillStyle=elColor(el); ctx.font=`bold ${15+n}px monospace`;
      for (let x=20;x<W;x+=40) ctx.fillText(ELEMENTS[el].glyph, x, 150);
      ctx.strokeStyle=elColor(el); ctx.lineWidth=2.5;
      ctx.beginPath(); ctx.moveTo(0,158); ctx.lineTo(W,158); ctx.stroke(); }
  }
}

// round 18 field cues: set bonuses, freeze field, peg lattice, curses.
// shape/glyph/pattern identity everywhere; nothing by color alone.
function renderSetVisuals(fy, pts){ // visual-site: set-visuals
  ctx.textAlign='center';
  const tier = id => G.setsActive[id]||0;
  if (tier('dawn')){ ctx.fillStyle=elColor('holy'); ctx.font='bold 16px monospace';
    for (let x=24;x<W;x+=48) ctx.fillText('☀', x, fy-16);
    ctx.strokeStyle=elColor('holy'); ctx.lineWidth=2;
    for (let x=24;x<W;x+=48){ ctx.beginPath(); ctx.moveTo(x,fy-24); ctx.lineTo(x,fy-34-tier('dawn')*6); ctx.stroke(); } }
  if (tier('eclipse')){ const lx=G.launcherX*W, ly=launcherY();
    ctx.fillStyle=elColor('dark'); ctx.font='bold 17px monospace';
    for (let i=0;i<3+tier('eclipse')*2;i++){ const a=(settings.reduced?0:G.t*0.7)+i*Math.PI*2/(3+tier('eclipse')*2);
      ctx.fillText('☾', lx+Math.cos(a)*44, ly+Math.sin(a)*44+6); } }
  if (tier('rime')){ ctx.fillStyle=elColor('frost'); ctx.font='bold 15px monospace';
    for (let x=20;x<W;x+=42) ctx.fillText('❄', x, fy+38);
    ctx.strokeStyle=elColor('frost'); ctx.lineWidth=2; ctx.setLineDash([3,5]);
    ctx.beginPath(); ctx.moveTo(0,fy+30); ctx.lineTo(W,fy+30); ctx.stroke(); ctx.setLineDash([]); }
  if (tier('storm')){ ctx.fillStyle=elColor('lightning'); ctx.font='bold 16px monospace';
    for (let x=28;x<W;x+=54) ctx.fillText('⚡', x, fy-16);
    ctx.strokeStyle=elColor('lightning'); ctx.lineWidth=1.8;
    for (let x=28;x<W;x+=54){ ctx.beginPath(); ctx.moveTo(x,fy-22);
      ctx.lineTo(x-5,fy-32); ctx.lineTo(x+3,fy-32); ctx.lineTo(x-3,fy-42); ctx.stroke(); } }
  if (tier('terra')){ ctx.fillStyle=elColor('earth');
    for (let x=4;x<W;x+=44) ctx.fillRect(x, fy+12, 30, 9+tier('terra')*3);
    ctx.font='bold 15px monospace';
    for (let x=26;x<W;x+=88) ctx.fillText('🜃', x, fy+40); }
  if (tier('masterofnone')){ // prism ring: one segment per element around launcher
    const lx=G.launcherX*W, ly=launcherY();
    const els=Object.keys(pts).filter(k=>pts[k]>0);
    els.forEach((el,i)=>{ const a0=i/els.length*Math.PI*2, a1=(i+0.82)/els.length*Math.PI*2;
      ctx.strokeStyle=elColor(el); ctx.lineWidth=3.5;
      ctx.beginPath(); ctx.arc(lx,ly,52,a0,a1); ctx.stroke();
      ctx.fillStyle=elColor(el); ctx.font='bold 12px monospace';
      ctx.fillText(ELEMENTS[el].glyph, lx+Math.cos((a0+a1)/2)*60, ly+Math.sin((a0+a1)/2)*60+4); }); }
}
function renderFreezeField(){
  if (!(G.t < G.freezeUntil)) return;
  const remain = G.freezeUntil - G.t;
  ctx.fillStyle='rgba(168,230,255,0.10)'; ctx.fillRect(0,firewallY(),W,H-firewallY());
  ctx.strokeStyle='rgba(168,230,255,0.5)'; ctx.lineWidth=2; ctx.setLineDash([10,8]);
  ctx.strokeRect(6,firewallY()+8,W-12,H-firewallY()-16); ctx.setLineDash([]);
  ctx.fillStyle=elColor('frost'); ctx.font='bold 17px monospace'; ctx.textAlign='center';
  for (let x=30;x<W;x+=64) for (let y=firewallY()+70;y<H-30;y+=96) ctx.fillText('❄',x,y);
  ctx.font='bold 16px monospace';
  ctx.fillText(`❄ horde frozen ${remain.toFixed(1)}s`, W/2, firewallY()+34);
}
function renderPegs(){
  const ev = G.pegEvent; if (!ev) return;
  ctx.textAlign='center';
  const alpha = ev.phase==='telegraph' ? 0.45 : ev.phase==='exit' && !settings.reduced
    ? clamp(1-ev.t,0.15,1) : 1;
  ctx.globalAlpha = alpha;
  for (const pg of ev.pegs){
    if (pg.dead) continue;
    const x = ev.phase==='telegraph' ? pg.tx : pg.x, y = pg.y;
    if (ev.phase==='telegraph'){
      ctx.strokeStyle='#d7e3f4'; ctx.lineWidth=2; ctx.setLineDash([4,4]);
      ctx.beginPath(); ctx.arc(x,y,pg.r+3,0,7); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle='#d7e3f4'; ctx.font='bold 12px monospace';
      ctx.fillText(pg.solid?'◉':'○', x, y+4);
      continue;
    }
    // solid ◉ filled double ring; breakable ○ hollow + hp arc. shape, not color.
    ctx.beginPath(); ctx.arc(x,y,pg.r,0,7);
    ctx.fillStyle = pg.flash>0 ? '#ffffff' : pg.solid ? '#d7e3f4' : '#16202f'; ctx.fill();
    ctx.strokeStyle = pg.solid ? '#ffd24d' : '#d7e3f4'; ctx.lineWidth = pg.solid?3:2.5; ctx.stroke();
    if (pg.solid){ ctx.beginPath(); ctx.arc(x,y,pg.r+4,0,7);
      ctx.strokeStyle='rgba(255,210,77,0.7)'; ctx.lineWidth=1.8; ctx.stroke(); }
    else { const frac=clamp(pg.hp/pg.maxHp,0,1);
      ctx.strokeStyle='#9fe8c1'; ctx.lineWidth=3;
      ctx.beginPath(); ctx.arc(x,y,pg.r+4,-Math.PI/2,-Math.PI/2+frac*Math.PI*2); ctx.stroke(); }
    ctx.fillStyle = pg.solid ? '#0a0e14' : '#d7e3f4'; ctx.font='bold 11px monospace';
    ctx.fillText(pg.solid?'◉':'○', x, y+4);
    if (pg.charge) { ctx.fillStyle=elColor('lightning'); ctx.font='bold 11px monospace';
      ctx.fillText('⚡'.repeat(pg.charge), x, y-pg.r-8); }
  }
  ctx.globalAlpha=1;
  ctx.fillStyle='#d7e3f4'; ctx.font='bold 13px monospace';
  const label = ev.phase==='telegraph'
    ? `◉ peg lattice [${ev.pattern}] in ${Math.max(0,2.2-ev.t).toFixed(1)}s — ◉ solid ○ breakable`
    : ev.phase==='hang' ? `◉ peg lattice [${ev.pattern}] ${Math.ceil(ev.hang-ev.t)}s`
    : `◉ peg lattice [${ev.pattern}] departing`;
  ctx.fillText(label, W/2, firewallY()+30);
}
function renderCurseCues(){ // visual-site: curse-cues
  const cues = [];
  if (S.noRepair) cues.push('⊘ no repair');
  const curseIds = G.picks.flatMap(p=>p.curses||[]);
  if (curseIds.includes('c-xp')) cues.push('▼ xp curse');
  if (curseIds.includes('c-speed') || S.hordeSpeedMul>1.01) cues.push('» horde faster');
  if (curseIds.includes('c-fw')) cues.push('☠ firewall curse');
  const debt = G.picks.find(p=>p.id==='techdebt')?.lvl||0;
  if (debt){ // technical debt palette shift: sickly wash grows with level
    ctx.fillStyle=`rgba(150,255,120,${0.035*debt})`; ctx.fillRect(0,0,W,H);
    cues.push(`☠ technical debt ×${debt}`);
  }
  if (!cues.length) return;
  ctx.font='bold 12px monospace'; ctx.textAlign='left';
  cues.forEach((c,i)=>{ const y=firewallY()+52+i*20;
    const tw=ctx.measureText(c).width;
    ctx.fillStyle='rgba(10,14,20,0.82)';
    ctx.beginPath(); ctx.roundRect(6,y-13,tw+14,18,8); ctx.fill();
    ctx.fillStyle='#ff9de2'; ctx.fillText(c,13,y); });
}
// launcher cues: inevitable-ult progress, scaling passives, harvest pips,
// meditation rings, echo ghost, fork double ring, sudo orbit, entropy/static
// motes. all glyph/shape, level/value-scaled.
function renderLauncherCues(lx, ly, pts){ // visual-site: launcher-cues
  ctx.textAlign='center';
  // inevitable ultimates: progress arc + glyph + % (run must not end unannounced)
  let ringI = 0;
  for (const ult of ULTIMATES){
    if (ult.trigger!=='inevitable') continue;
    const prog = G.ultProgress[ult.id]||0;
    const near = !prog && G.t>=ult.gate-20 && ultPointsMet(ult, pts);
    if (!prog && !near) continue;
    const r = 46 + ringI*10; ringI++;
    const col = elColor(ult.element);
    ctx.strokeStyle=col; ctx.lineWidth=3.5;
    if (near && !prog) ctx.setLineDash([5,6]);
    ctx.beginPath(); ctx.arc(lx,ly,r,-Math.PI/2,-Math.PI/2+Math.max(0.04,prog)*Math.PI*2); ctx.stroke();
    ctx.setLineDash([]);
    const a=-Math.PI/2+Math.max(0.04,prog)*Math.PI*2;
    ctx.fillStyle=col; ctx.font='bold 16px monospace';
    ctx.fillText(ult.glyph, lx+Math.cos(a)*r, ly+Math.sin(a)*r+6);
    if (prog) ctx.fillText(`${ult.glyph} ${Math.floor(prog*100)}%`, lx, ly-r-10);
  }
  // scaling passives: glyph + tier pips + live % under the launcher
  const rows = [];
  const pips = v => '▮'.repeat(clamp(Math.floor(v/0.25),0,5)) || '▯';
  if (S.killScale){ const v=Math.min(S.killCap,S.killScale*G.kills/100);
    rows.push(`☠ bloodlust ${pips(v)} +${Math.round(v*100)}%`); }
  if (S.timeScale){ const v=S.timeScale*(G.t/60)*(S.timeDouble&&G.t>=600?2:1);
    rows.push(`∅ long game ${pips(v)} +${Math.round(v*100)}%`); }
  if (S.despScale){ const v=S.despScale*(1-G.fw/Math.max(1,G.fwMax));
    rows.push(`🜂 desperation ${pips(v)} +${Math.round(v*100)}%`); }
  if (S.crowdScale){ const v=Math.min(S.crowdCap,S.crowdScale*G.enemies.length);
    rows.push(`🜁 crowd ${'🌀'.repeat(clamp(1+Math.floor(G.enemies.length/14),1,4))} +${Math.round(v*100)}%`); }
  if (S.attuneStatus){ const p=Object.values(pts).sort((a,b)=>b-a);
    const el=deepestElement();
    rows.push(`${ELEMENTS[el]?.glyph||'✳'} attunement ${p[0]||0}pts`); }
  if (S.loadedDice) rows.push(`⚄ loaded dice ×${G.sacrificeStacks||0} — the house notices`);
  if (S.harvestEvery){ const cur=G.kills%S.harvestEvery;
    rows.push(`木 harvest ${'▮'.repeat(Math.round(cur/S.harvestEvery*5))}${'▯'.repeat(5-Math.round(cur/S.harvestEvery*5))} ${cur}/${S.harvestEvery}`); }
  if (rows.length){
    ctx.font='bold 12px monospace';
    rows.forEach((row,i)=>{ const y=ly+66+i*17;
      const tw=ctx.measureText(row).width;
      ctx.fillStyle='rgba(10,14,20,0.78)';
      ctx.beginPath(); ctx.roundRect(lx-tw/2-7,y-12,tw+14,17,8); ctx.fill();
      ctx.fillStyle='#d7e3f4'; ctx.fillText(row,lx,y); });
  }
  // meditation: one ring + ☀ pips filling while still (ungated from rooted)
  if (S.meditateDmg && G.stillTime>0.3){
    const active = G.stillTime*S.meditateRate>=2;
    ctx.strokeStyle=elColor('holy'); ctx.lineWidth=active?3:2;
    const r=Math.max(18, 30-clamp(G.stillTime*2,0,10));
    ctx.beginPath(); ctx.arc(lx,ly,r,0,7); ctx.stroke();
    ctx.fillStyle=elColor('holy'); ctx.font='bold 13px monospace';
    const np=clamp(Math.floor(G.stillTime*S.meditateRate),1,5);
    for (let i=0;i<np;i++){ const a=-Math.PI/2+i*Math.PI*2/5;
      ctx.fillText('☀', lx+Math.cos(a)*(r+11), ly+Math.sin(a)*(r+11)+5); }
    if (active) ctx.fillText('☀ meditation', lx, ly-64);
  }
  // echo ghost launcher(s) beside the real one, countdown arc to next echo
  if (S.echo){
    const frac = 1-clamp(G.echoTimer/S.echoInterval,0,1);
    for (let i=0;i<S.echoCount;i++){
      const gx=lx+(i?-88:44), gy=ly;
      ctx.globalAlpha=0.55;
      ctx.strokeStyle=elColor('void'); ctx.lineWidth=2; ctx.setLineDash([5,5]);
      ctx.beginPath(); ctx.arc(gx,gy,24,0,7); ctx.stroke(); ctx.setLineDash([]);
      ctx.strokeStyle='#d7e3f4'; ctx.lineWidth=3;
      ctx.beginPath(); ctx.arc(gx,gy,24,-Math.PI/2,-Math.PI/2+frac*Math.PI*2); ctx.stroke();
      drawShape('triangle', gx, gy+6, 13, '#d7e3f4', elColor('void'));
      ctx.fillStyle=elColor('void'); ctx.font='bold 12px monospace';
      ctx.fillText('∅ echo', gx, gy-32);
      ctx.globalAlpha=1;
    }
  }
  // fork(): ⑂ glyph pair flanking the launcher, no rings
  if (S.twinBonus||S.twinEvery){
    ctx.fillStyle=elColor('metal'); ctx.font='bold 19px monospace';
    ctx.fillText('⑂', lx-38, ly+6);
    ctx.fillText('⑂', lx+38, ly+6);
  }
  // sudo: # glyphs orbit the launcher
  const sudoLvl = G.picks.find(p=>p.id==='sudo')?.lvl||0;
  if (sudoLvl){ ctx.fillStyle='#ffd24d'; ctx.font='bold 15px monospace';
    for (let i=0;i<2+sudoLvl;i++){ const a=(settings.reduced?0:G.t*1.3)+i*Math.PI*2/(2+sudoLvl);
      ctx.fillText('#', lx+Math.cos(a)*36, ly+Math.sin(a)*36+5); } }
  // entropy: ✦ motes drift around launcher (fortune, suggestive not numeric)
  const entLvl = G.picks.find(p=>p.id==='entropy')?.lvl||0;
  if (entLvl){ ctx.fillStyle='#ff9de2'; ctx.font='bold 14px monospace';
    for (let i=0;i<3+entLvl*2;i++){
      const a=(settings.reduced?i:G.t*0.6+i*2.4), r=30+((i*13)%18);
      ctx.fillText('✦', lx+Math.cos(a)*r, ly+Math.sin(a)*r*0.7+5); } }
  // static charge: ⚡ motes crackling on the launcher ring
  const staticLvl = G.picks.find(p=>p.id==='static')?.lvl||0;
  if (staticLvl){ ctx.fillStyle=elColor('lightning'); ctx.font='bold 14px monospace';
    for (let i=0;i<2+staticLvl;i++){ const a=(settings.reduced?i*1.7:G.t*2.6+i*2.1);
      ctx.fillText('⚡', lx+Math.cos(a)*31, ly+Math.sin(a)*31+5); } }
  // repulsion field: ONE true-radius ring + outward chevrons + a single
  // expanding echo ring (calm; oz: too many fields reads as noise).
  // everything inside the ring is being pushed — ring is the contract.
  if (S.repulsionRadius>0){
    const R = S.repulsionRadius, ac = elColor('air');
    ctx.globalAlpha = 0.05; ctx.fillStyle = ac;
    ctx.beginPath(); ctx.arc(lx,ly,R,0,7); ctx.fill();
    ctx.globalAlpha = 0.85; ctx.strokeStyle = ac; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(lx,ly,R,0,7); ctx.stroke();
    // no echo ring (round 20): chevrons carry push direction
    ctx.globalAlpha = 0.9; ctx.lineWidth = 2.5;
    const nCh = 12, rot = settings.reduced ? 0 : G.t*0.25;
    for (let i=0;i<nCh;i++){
      const a = rot + i*Math.PI*2/nCh, ca = Math.cos(a), sa = Math.sin(a);
      const tx = lx+ca*R, ty = ly+sa*R;
      ctx.beginPath();
      ctx.moveTo(tx-ca*11-sa*7, ty-sa*11+ca*7);
      ctx.lineTo(tx, ty);
      ctx.lineTo(tx-ca*11+sa*7, ty-sa*11-ca*7);
      ctx.stroke();
    }
    ctx.globalAlpha = 1; ctx.fillStyle = ac; ctx.font = 'bold 13px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('🜁 repulsion field', lx, ly+R+18);
  }
}

// combo + power-up tokens + active chips (round 18 addendum)
function renderComboPower(lx, ly){
  // combo counter near launcher: glyph+number, timer bar shrinks as it drains
  if ((G.combo||0)>=2){
    const frac = powerActive('combofreeze') ? 1 : clamp(G.comboTimer/COMBO_WINDOW,0,1);
    const size = 17 + Math.min(17, Math.log2(G.combo)*3.2);
    const x = clamp(lx+86, 70, W-70), y = ly-38;
    ctx.textAlign='center';
    ctx.fillStyle='rgba(10,14,20,0.82)';
    ctx.beginPath(); ctx.roundRect(x-52,y-size-8,104,size+30,10); ctx.fill();
    ctx.fillStyle = G.combo>=50 ? '#ffd24d' : '#d7e3f4';
    ctx.font=`bold ${Math.round(size)}px monospace`;
    ctx.fillText(`✳ ×${G.combo}`, x, y);
    ctx.font='bold 11px monospace';
    ctx.fillText(powerActive('combofreeze')?'combo ∞':'combo', x, y+14);
    // decay bar: width = remaining window (shrinks), threshold pips
    ctx.fillStyle='#26334a'; ctx.fillRect(x-44,y+19,88,5);
    ctx.fillStyle='#ffd24d'; ctx.fillRect(x-44,y+19,88*frac,5);
    ctx.fillStyle='#d7e3f4'; ctx.font='10px monospace';
    ctx.fillText([10,25,50,100].map(th=>G.combo>=th?'▮':'▯').join(''), x, y+36);
  }
  // active power-up chips with countdowns, left side under curse cues
  const actives = Object.entries(G.activePower||{}).filter(([,until])=>until>G.t);
  if (actives.length){
    ctx.textAlign='left'; ctx.font='bold 12px monospace';
    actives.forEach(([id,until],i)=>{
      const def=POWERUPS.find(x=>x.id===id); if (!def) return;
      const remain=until-G.t, frac=clamp(remain/def.dur,0,1);
      const y=firewallY()+118+i*24;
      const label=`${def.glyph} ${def.name} ${remain.toFixed(0)}s`;
      const tw=ctx.measureText(label).width;
      ctx.fillStyle='rgba(10,14,20,0.85)';
      ctx.beginPath(); ctx.roundRect(6,y-14,Math.max(tw+16,110),21,9); ctx.fill();
      ctx.strokeStyle=def.rarity==='anomalous'?'#ff9de2':'#ffd24d'; ctx.lineWidth=1.8;
      ctx.stroke();
      ctx.fillStyle='#ffd24d'; ctx.fillText(label,13,y);
      ctx.fillStyle='#26334a'; ctx.fillRect(13,y+3,Math.max(tw,94),3);
      ctx.fillStyle='#ffd24d'; ctx.fillRect(13,y+3,Math.max(tw,94)*frac,3);
    });
  }
  if (G.t<(G.hordeBuffUntil||0)){
    ctx.fillStyle='#ff7a59'; ctx.font='bold 14px monospace'; ctx.textAlign='center';
    ctx.fillText(`☠ horde enraged ${Math.ceil(G.hordeBuffUntil-G.t)}s`, W/2, firewallY()+52);
  }
}
function renderPowerups(){
  for (const pu of (G.powerups||[])){
    const def=POWERUPS.find(x=>x.id===pu.type); if (!def) continue;
    const pips=PU_PIPS[pu.rarity]||1;
    const shellW = 2 + pips*0.9; // rarity = shell thickness
    ctx.textAlign='center';
    if (!pu.exposed){
      // bubble/shield: thickness + dash pattern by rarity, crack stages
      const frac=clamp(pu.shieldHp/pu.maxShield,0,1);
      ctx.globalAlpha=0.16; ctx.fillStyle='#a8e6ff';
      ctx.beginPath(); ctx.arc(pu.x,pu.y,pu.r,0,7); ctx.fill(); ctx.globalAlpha=1;
      ctx.strokeStyle=pu.rarity==='anomalous'?'#ff9de2':'#a8e6ff'; ctx.lineWidth=shellW;
      ctx.setLineDash(pu.rarity==='common'?[8,5]:pu.rarity==='rare'?[5,4]:pu.rarity==='epic'?[3,3]:[]);
      ctx.beginPath(); ctx.arc(pu.x,pu.y,pu.r,0,7); ctx.stroke(); ctx.setLineDash([]);
      // no outer echo ring (round 20)
      // cracks: stage 1 below 66%, stage 2 below 33%
      const stage = frac<0.33?2:frac<0.66?1:0;
      if (stage){
        ctx.strokeStyle='#f4f8ff'; ctx.lineWidth=2;
        for (let i=0;i<stage*4;i++){ const a=i*1.7+pu.sway;
          ctx.beginPath();
          ctx.moveTo(pu.x+Math.cos(a)*pu.r*0.35, pu.y+Math.sin(a)*pu.r*0.35);
          ctx.lineTo(pu.x+Math.cos(a+0.4)*pu.r*0.7, pu.y+Math.sin(a+0.4)*pu.r*0.7);
          ctx.lineTo(pu.x+Math.cos(a)*pu.r, pu.y+Math.sin(a)*pu.r);
          ctx.stroke(); }
      }
      // shield bar above
      ctx.fillStyle='#0d1420'; ctx.fillRect(pu.x-24,pu.y-pu.r-18,48,6);
      ctx.fillStyle='#a8e6ff'; ctx.fillRect(pu.x-24,pu.y-pu.r-18,48*frac,6);
      ctx.strokeStyle='#d7e3f4'; ctx.lineWidth=1; ctx.strokeRect(pu.x-24,pu.y-pu.r-18,48,6);
    } else {
      // exposed core: single ring + inward chevrons (static under reduced motion)
      const pulse = settings.reduced?0:Math.sin(G.t*7)*3;
      ctx.strokeStyle='#ffd24d'; ctx.lineWidth=3.5;
      ctx.beginPath(); ctx.arc(pu.x,pu.y,pu.r-2+pulse,0,7); ctx.stroke();
      ctx.lineWidth=2.5;
      for (let i=0;i<4;i++){ const a=i*Math.PI/2+(settings.reduced?0:G.t*1.5);
        const ca=Math.cos(a), sa=Math.sin(a), rr=pu.r+9+pulse;
        ctx.beginPath();
        ctx.moveTo(pu.x+ca*(rr+8)-sa*6, pu.y+sa*(rr+8)+ca*6);
        ctx.lineTo(pu.x+ca*rr, pu.y+sa*rr);
        ctx.lineTo(pu.x+ca*(rr+8)+sa*6, pu.y+sa*(rr+8)-ca*6);
        ctx.stroke(); }
      ctx.fillStyle='#ffd24d'; ctx.font='bold 12px monospace';
      ctx.fillText('hit core!', pu.x, pu.y-pu.r-14);
    }
    // core glyph + rarity pips + name (glyph/pips, never color alone)
    ctx.fillStyle=pu.rarity==='anomalous'?'#ff9de2':'#ffd24d';
    ctx.font='bold 17px monospace';
    ctx.fillText(def.glyph, pu.x, pu.y+6);
    ctx.font='bold 11px monospace';
    ctx.fillText('◆'.repeat(pips), pu.x, pu.y+pu.r+16);
    ctx.fillStyle='#d7e3f4'; ctx.font='bold 11px monospace';
    ctx.fillText(`${def.name} [${pu.rarity}]`, pu.x, pu.y+pu.r+30);
    if (pu.rarity==='anomalous'){
      ctx.fillStyle='#ff9de2'; ctx.font='bold 12px monospace';
      ctx.fillText('☠ do not let it breach', pu.x, pu.y-pu.r-30);
    }
  }
}
function render(){
  if (RV.open && RV.mode!=='resim'){ drawReplay(); return; }
  if (RV.open && RV.mode==='resim'){
    // recorded field size may differ from this screen: letterbox-scale
    const r = canvas.parentElement.getBoundingClientRect();
    const dpr = Math.min(2, devicePixelRatio||1);
    const vs = Math.min(r.width/W, r.height/H);
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.fillStyle='#05080d'; ctx.fillRect(0,0,r.width,r.height);
    ctx.setTransform(dpr*vs,0,0,dpr*vs, dpr*(r.width-W*vs)/2, dpr*(r.height-H*vs)/2);
  }
  const th = currentTheme();
  ctx.fillStyle = th.bg; ctx.fillRect(0,0,W,H);
  // graph paper grid (thermal: denser heat grid)
  ctx.strokeStyle = th.grid; ctx.lineWidth = 1;
  const step = th.id==='thermal' ? 19 : 28;
  const bgPattern = currentTraits()?.pattern || 'graph grid'; // seed background pattern
  ctx.fillStyle = th.grid;
  if (bgPattern==='dot lattice'){
    for (let x=step/2;x<W;x+=step) for (let y=step/2;y<H;y+=step){ ctx.beginPath(); ctx.arc(x,y,1.6,0,7); ctx.fill(); }
  } else if (bgPattern==='diagonal hatch'){
    for (let x=-H;x<W;x+=step){ ctx.beginPath(); ctx.moveTo(x,0); ctx.lineTo(x+H,H); ctx.stroke(); }
  } else if (bgPattern==='concentric rings'){
    for (let r=step;r<Math.max(W,H);r+=step){ ctx.beginPath(); ctx.arc(W/2,H*0.55,r,0,7); ctx.stroke(); }
  } else {
    for (let x=0;x<W;x+=step){ ctx.beginPath(); ctx.moveTo(x,0); ctx.lineTo(x,H); ctx.stroke(); }
    for (let y=0;y<H;y+=step){ ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(W,y); ctx.stroke(); }
  }
  drawThemeAmbient(th, G ? G.t : performance.now()/1000);
  if (!G){ drawIdle(); return; }
  if (G.mode==='pool'){ renderPool(); return; }
  ctx.save();
  if (G.shake>0 && !settings.reduced) ctx.translate((eHash(Math.floor(G.t*60))-0.5)*2*G.shake, (eHash(Math.floor(G.t*60)+77)-0.5)*2*G.shake); // render never consumes rng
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
    // both slots drawn (slot 2 past 8:00 was functional but invisible)
    for (const [i,slotX] of [zd.x, zd.x2].entries()){
      if (slotX==null) continue;
      const sx = slotX*W, half = 44 + Math.min(26,G.t/30);
      ctx.strokeStyle = '#ffd24d'; ctx.lineWidth = 3; ctx.setLineDash(i?[3,5]:[8,6]);
      ctx.strokeRect(sx-half, H-58, half*2, 40); ctx.setLineDash([]);
      ctx.fillStyle = '#ffd24d'; ctx.font = 'bold 15px monospace'; ctx.textAlign='center';
      ctx.fillText(`0day${i?'②':'①'} ×${zd.meter} ${Math.ceil(zd.active)}s`, sx, H-32);
    }
  }
  // firewall: sigil ward // visual-site: firewall-cues, thickness/plating/spikes/flames = defense visual delta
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
    ctx.fillText(G.fwImpactGlyph||'✸', G.fwImpactX||W/2, fy-8);
  }
  ctx.font = '13px monospace'; ctx.textAlign='center';
  for (let x=18;x<W;x+=36) ctx.fillText('⬡', x, fy+22);
  if (S.thorns>0){ ctx.fillStyle = elColor('wood');
    for (let x=12;x<W;x+=24){ ctx.beginPath(); ctx.moveTo(x,fy); ctx.lineTo(x+6,fy-14); ctx.lineTo(x+12,fy); ctx.fill(); } }
  if (S.absolution){ ctx.fillStyle = elColor('holy'); ctx.font='14px monospace'; ctx.textAlign='center';
    for (let x=22;x<W;x+=44) ctx.fillText('✚', x, fy-6); }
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
      ctx.moveTo(x,y); for(let j=0;j<5;j++){ x+=(eHash(i*31+j*7)-0.5)*28; y+=44; ctx.lineTo(x,y); } ctx.stroke(); }
  }
  renderPassiveVisuals(fy, pts);
  renderSetVisuals(fy, pts);
  renderFreezeField();
  renderPegs();
  renderPowerups();
  renderCurseCues();
  // glyph runes
  for (const gl of G.glyphs){
    drawShape('hexagon', gl.x, gl.y, gl.r, '#16202f', '#ffd24d');
    ctx.fillStyle = '#ffd24d'; ctx.font='bold 16px monospace'; ctx.textAlign='center';
    ctx.fillText(gl.glyph, gl.x, gl.y+6);
  }
  // aoe pool zones: // visual-site: pool-zones disc + glyphs. outer ring = TRUE radius;
  // glyph count = remaining life (no inner ring, round 20).
  for (const z of (G.zones||[])){
    const zc = elColor(z.element), frac = clamp(z.life/(z.max||z.life),0,1);
    ctx.globalAlpha = 0.26+0.20*frac; ctx.fillStyle = zc;
    ctx.beginPath(); ctx.arc(z.x,z.y,z.r,0,7); ctx.fill(); ctx.globalAlpha=1;
    ctx.strokeStyle = zc; ctx.lineWidth=3;
    ctx.beginPath(); ctx.arc(z.x,z.y,z.r,0,7); ctx.stroke();
    // remaining life = glyph count (6 -> 1), no inner ring
    ctx.fillStyle = zc; ctx.font='bold 15px monospace'; ctx.textAlign='center';
    const ng = Math.max(1, Math.ceil(frac*6));
    for (let i=0;i<ng;i++){ const a=i*Math.PI/3 + (settings.reduced?0:G.t*0.8);
      ctx.fillText(elGlyph(z.element), z.x+Math.cos(a)*z.r*0.72, z.y+Math.sin(a)*z.r*0.72+5); }
    ctx.fillText(elGlyph(z.element), z.x, z.y+5);
  }
  // enemies: shape by base type, badge glyph by affinity, affix glyphs above // visual-site: enemy-cues
  const wildfireOn = pairSynergyActive().some(x=>x.id==='wildfire');
  const permafrostOn = G.picks.some(x=>x.id==='permafrost');
  for (const en of G.enemies){
    // affix effect cues at true radius (banner/warded) + shape cues
    if (en.affixes.some(a=>a.bannerAura)){
      ctx.globalAlpha=0.65;
      ctx.strokeStyle='#ffd24d'; ctx.lineWidth=2; ctx.setLineDash([9,7]);
      ctx.beginPath(); ctx.arc(en.x,en.y,110,0,7); ctx.stroke(); ctx.setLineDash([]);
      ctx.globalAlpha=1;
      ctx.fillStyle='#ffd24d'; ctx.font='bold 16px monospace'; ctx.textAlign='center';
      ctx.fillText('⚑ speed aura', en.x, en.y-116);
    }
    if (en.affixes.some(a=>a.warded)){ // one ring: it negates statuses, area-ish contract
      ctx.strokeStyle='#e6eefc'; ctx.lineWidth=3;
      ctx.beginPath(); ctx.arc(en.x,en.y,en.r+9,0,7); ctx.stroke();
      ctx.fillStyle='#e6eefc'; ctx.font='bold 15px monospace'; ctx.textAlign='center';
      ctx.fillText('⛨', en.x, en.y-en.r-20);
    }
    if (en.affixes.some(a=>a.speedMul)){ // swift: speed lines trailing below
      ctx.strokeStyle='#d7e3f4'; ctx.lineWidth=2.5;
      for (let i=-1;i<=1;i++){ ctx.beginPath();
        ctx.moveTo(en.x+i*8, en.y+en.r+4); ctx.lineTo(en.x+i*8, en.y+en.r+18); ctx.stroke(); }
      ctx.fillStyle='#d7e3f4'; ctx.font='bold 14px monospace'; ctx.textAlign='center';
      ctx.fillText('»', en.x+en.r+8, en.y+5);
    }
    if (en.affixes.some(a=>a.thorn)){ // thorned spikes
      ctx.fillStyle='#ffd24d';
      for (let i=0;i<8;i++){ const a=i*Math.PI/4;
        ctx.beginPath();
        ctx.moveTo(en.x+Math.cos(a)*(en.r+2), en.y+Math.sin(a)*(en.r+2));
        ctx.lineTo(en.x+Math.cos(a)*(en.r+11), en.y+Math.sin(a)*(en.r+11));
        ctx.lineTo(en.x+Math.cos(a+0.35)*(en.r+2), en.y+Math.sin(a+0.35)*(en.r+2));
        ctx.fill(); }
    }
    if (en.affixes.some(a=>a.regen) && en.hp<en.maxHp){ // ↻ badge + heal ticks rising
      ctx.fillStyle='#9fe8c1'; ctx.font='bold 16px monospace'; ctx.textAlign='center';
      ctx.fillText('↻', en.x-en.r-9, en.y+5);
      ctx.font='bold 12px monospace';
      for (let i=0;i<3;i++){ const ph=settings.reduced?0.5:((G.t*0.9+i/3)%1);
        ctx.globalAlpha=1-ph;
        ctx.fillText('+', en.x+(i-1)*10, en.y-en.r-4-ph*16); }
      ctx.globalAlpha=1;
    }
    if (en.affixes.some(a=>a.vampHeal)){ // ♥ badge; tether draws on actual heal (impact text)
      ctx.fillStyle='#ff7ad9'; ctx.font='bold 16px monospace'; ctx.textAlign='center';
      ctx.fillText('♥', en.x+en.r+10, en.y-en.r);
    }
    if (en.boss){ // distinct boss identity // visual-site: boss-cues: shape + one ring (mega two)
      ctx.strokeStyle='#ffd24d'; ctx.lineWidth=3.5;
      ctx.beginPath(); ctx.arc(en.x,en.y,en.r+10,0,7); ctx.stroke();
      if (en.mega){ ctx.setLineDash([10,7]); ctx.lineWidth=2.5;
        ctx.beginPath(); ctx.arc(en.x,en.y,en.r+19,settings.reduced?0:G.t*0.8,settings.reduced?7:G.t*0.8+7);
        ctx.stroke(); ctx.setLineDash([]); }
      if (en.def.id==='memleak' && en.hp<en.maxHp){ // regen cue: ↻ + heal ticks
        ctx.fillStyle='#9fe8c1'; ctx.font='bold 17px monospace'; ctx.textAlign='center';
        ctx.fillText('↻ regenerating', en.x, en.y-en.r-44);
      }
      if (en.def.id==='kernelpanic'){ ctx.fillStyle='#ffd24d'; ctx.font='bold 16px monospace';
        ctx.textAlign='center'; ctx.fillText('⇓⊘', en.x, en.y-en.r-44); }
    }
    const col = elColor(en.affinity);
    drawShape(en.def.shape, en.x, en.y, en.r, en.flash>0?'#ffffff':'#1b2739', col);
    ctx.fillStyle = col; ctx.font = `bold ${Math.max(12,en.r)}px monospace`; ctx.textAlign='center';
    ctx.fillText(elGlyph(en.affinity), en.x, en.y+en.r*0.4);
    if (en.family && FAMILIES[en.family]){ ctx.font='bold 12px monospace'; ctx.fillStyle='#aebdd2';
      ctx.fillText(FAMILIES[en.family].glyph, en.x+en.r*0.8, en.y-en.r*0.6); }
    if (en.affixes.length){ ctx.fillStyle='#ffd24d'; ctx.font='bold 14px monospace';
      ctx.fillText(en.affixes.map(a=>a.glyph).join(''), en.x, en.y-en.r-14); }
    if (en.curseStacks){ ctx.fillStyle=elColor('dark'); ctx.font='bold 12px monospace'; ctx.textAlign='center';
      ctx.fillText(`☾×${en.curseStacks}`, en.x, en.y-en.r-14-(en.affixes.length?13:0)); }
    if (en.burn>0) drawShape('triangle', en.x-en.r, en.y-en.r, 9, elColor('fire'));
    if (en.chill>0){ ctx.fillStyle=elColor('frost'); ctx.font='13px monospace'; ctx.textAlign='center';
      ctx.fillText(en.frozen>0?'❄❄':'❄', en.x+en.r, en.y-en.r); }
    if (en.frozen>0){ ctx.strokeStyle=elColor('frost'); ctx.lineWidth=2; ctx.setLineDash([2,3]);
      ctx.strokeRect(en.x-en.r-3, en.y-en.r-3, (en.r+3)*2, (en.r+3)*2); ctx.setLineDash([]); }
    if (en.venom>0) drawShape('droplet', en.x+en.r, en.y-en.r, 9, elColor('poison'));
    if (wildfireOn && en.burn>0 && en.slow>0){ // wildfire: roots catch fire
      ctx.fillStyle=elColor('fire'); ctx.font='bold 14px monospace'; ctx.textAlign='center';
      ctx.fillText('木🜂 wildfire', en.x, en.y+en.r+24);
    }
    if (permafrostOn && en.chill>0){ // ice cracks across chilled enemy
      ctx.strokeStyle=elColor('frost'); ctx.lineWidth=2;
      ctx.beginPath();
      ctx.moveTo(en.x-en.r,en.y-en.r*0.4); ctx.lineTo(en.x-en.r*0.2,en.y);
      ctx.lineTo(en.x+en.r*0.3,en.y-en.r*0.5); ctx.lineTo(en.x+en.r,en.y+en.r*0.2);
      ctx.moveTo(en.x-en.r*0.2,en.y); ctx.lineTo(en.x,en.y+en.r);
      ctx.stroke();
    }
    if (en.slow>0){ ctx.strokeStyle=elColor('wood'); ctx.lineWidth=2.5;
      ctx.beginPath(); ctx.moveTo(en.x-en.r,en.y+en.r); ctx.lineTo(en.x,en.y+en.r+10);
      ctx.lineTo(en.x+en.r,en.y+en.r); ctx.stroke(); }
    if (en.armor>0){ // plating arc segments on body edge, count = armor
      ctx.strokeStyle='#cfd8e6'; ctx.lineWidth=4;
      const segs=clamp(Math.ceil(en.armor/14),1,6);
      for (let i=0;i<segs;i++){ const a0=-Math.PI/2+i*Math.PI*2/6;
        ctx.beginPath(); ctx.arc(en.x,en.y,en.r+3,a0+0.12,a0+Math.PI*2/6-0.12); ctx.stroke(); } }
    if (en.affixes.some(a=>a.phased)){ // ghost alpha + ◐ badge, no ring
      const phasedOut = Math.floor(G.t*0.7+(en.seed||0))%2===0;
      if (phasedOut){ ctx.globalAlpha=0.45; ctx.fillStyle='#cfd8e6';
        ctx.beginPath(); ctx.arc(en.x,en.y,en.r+3,0,7); ctx.fill(); ctx.globalAlpha=1;
        ctx.font='bold 15px monospace'; ctx.textAlign='center';
        ctx.fillText('◐ phased', en.x, en.y-en.r-16); }
      else { ctx.fillStyle='#cfd8e6'; ctx.font='bold 14px monospace'; ctx.textAlign='center';
        ctx.fillText('◐', en.x+en.r+9, en.y+5); } }
    if (en.affixes.some(a=>a.antiStall)){ // ⇓⊘ badge, no ring
      ctx.fillStyle='#ffd24d'; ctx.font='bold 14px monospace'; ctx.textAlign='center';
      ctx.fillText(en.affixes.filter(a=>a.antiStall).map(a=>a.glyph).join(''), en.x-en.r-10, en.y-en.r); }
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
  // searing aura: faint true-radius ring (area is honest, oz) + flame
  // ticks at cardinal points carry identity. carriers = searing orb balls,
  // or every ball under searing area. pulse ring stronger (event, not state).
  {
    const carriers = auraCarriers();
    if (carriers.length){
      const ar = auraRadiusNow(), pulsing = G.auraPulseT>0;
      const fc = elColor('fire');
      for (const b of carriers){
        ctx.beginPath(); ctx.arc(b.x, b.y, ar, 0, 7);
        ctx.strokeStyle = fc; ctx.globalAlpha = pulsing?0.75:0.20;
        ctx.lineWidth = pulsing?3:1.4; ctx.stroke();
        ctx.globalAlpha = pulsing?0.10:0.035; ctx.fillStyle = fc;
        ctx.beginPath(); ctx.arc(b.x, b.y, ar, 0, 7); ctx.fill(); ctx.globalAlpha = 1;
        const rot = settings.reduced ? 0 : G.t*1.6;
        for (let i=0;i<4;i++){
          const a = rot + i*Math.PI/2;
          drawShape('triangle', b.x+Math.cos(a)*ar, b.y+Math.sin(a)*ar, pulsing?6.5:5, fc);
        }
      }
    }
  }
  // balls: shape+color by element, trail by behavior // visual-site: orb-shape
  for (const b of G.balls){
    const el = b.def.tags.element, col = elColor(el);
    if (b.trail.length>1){ ctx.strokeStyle=col; ctx.globalAlpha=0.65; ctx.lineWidth=2.5;
      ctx.beginPath(); b.trail.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y)); ctx.stroke(); ctx.globalAlpha=1; }
    ctx.globalAlpha = b.ghost?0.55:1;
    drawShape(ELEMENTS[el].shape, b.x, b.y, b.r, col, '#0a0e14');
    if (b.def.elements?.length>=2){
      // every accumulated element glyph orbits the ball (re-fusion stacks)
      const oa = performance.now()/300 + (b.seed||0);
      const others = b.def.elements.filter((e,i)=>!(i===b.def.elements.indexOf(el)));
      others.forEach((e2,i)=>{
        const a = oa + i/others.length*Math.PI*2;
        ctx.fillStyle = elColor(e2); ctx.font = 'bold 10px monospace'; ctx.textAlign='center';
        ctx.fillText(ELEMENTS[e2].glyph, b.x+Math.cos(a)*(b.r+5), b.y+Math.sin(a)*(b.r+5)+3);
      });
    }
    if (b.def.aoe?.mode==='aura' && b.def.aoe.radius>0 && b.def.id!=='searingorb'){
      const ar=b.def.aoe.radius*(b.lvl>=2?1.3:1);
      const ac=elColor(b.def.aoe.element);
      // ❄ edge ticks at true radius, no fill, no full ring
      ctx.strokeStyle=ac; ctx.lineWidth=2.5;
      ctx.fillStyle=ac; ctx.font='bold 14px monospace'; ctx.textAlign='center';
      for (let i=0;i<8;i++){ const a=i*Math.PI/4 + (settings.reduced?0:G.t*1.4);
        ctx.beginPath();
        ctx.moveTo(b.x+Math.cos(a)*(ar-7), b.y+Math.sin(a)*(ar-7));
        ctx.lineTo(b.x+Math.cos(a)*ar, b.y+Math.sin(a)*ar);
        ctx.stroke();
        if (i%2===0) ctx.fillText(ELEMENTS[b.def.aoe.element].glyph,
          b.x+Math.cos(a)*ar, b.y+Math.sin(a)*ar+5); } }
    if (b.def.magnet || powerActive('magnet')){
      const mr=Math.max(b.def.magnet?b.def.magnet*(b.lvl>=2?1.4:1):0, powerActive('magnet')?90:0);
      ctx.globalAlpha=0.75;
      ctx.strokeStyle=elColor('metal'); ctx.lineWidth=2.5;
      // inward chevrons at true radius edge, no ring; drag lines say the rest
      for (let i=0;i<8;i++){ const a=i*Math.PI/4+(settings.reduced?0:G.t*0.9);
        const ca=Math.cos(a), sa=Math.sin(a), tx=b.x+ca*mr, ty=b.y+sa*mr;
        ctx.beginPath();
        ctx.moveTo(tx+ca*10-sa*7, ty+sa*10+ca*7);
        ctx.lineTo(tx, ty);
        ctx.lineTo(tx+ca*10+sa*7, ty+sa*10-ca*7);
        ctx.stroke(); }
      ctx.setLineDash([4,4]); let drawn=0;
      for (const en of G.enemies){
        if (en.dead || drawn>=8) continue;
        if (Math.hypot(en.x-b.x,en.y-b.y)>mr) continue;
        ctx.beginPath(); ctx.moveTo(b.x,b.y); ctx.lineTo(en.x,en.y); ctx.stroke(); drawn++;
      }
      ctx.setLineDash([]); ctx.globalAlpha=1;
      ctx.fillStyle=elColor('metal'); ctx.font='bold 13px monospace'; ctx.textAlign='center';
      ctx.fillText('金 magnet', b.x, b.y-mr-6); }
    if (b.def.id==='umbra'){ // ☾ glyphs only, no touch ring
      ctx.fillStyle=elColor('dark'); ctx.font='bold 14px monospace'; ctx.textAlign='center';
      for (let i=0;i<4;i++){ const a=i*Math.PI/2+(settings.reduced?0:G.t*2);
        ctx.fillText('☾', b.x+Math.cos(a)*(b.r+12), b.y+Math.sin(a)*(b.r+12)+5); } }
    if (el==='chaos'){ ctx.fillStyle=elColor(b.rolled||'chaos'); ctx.font='bold 14px monospace'; ctx.textAlign='center';
      ctx.fillText(ELEMENTS[b.rolled||'chaos'].glyph, b.x, b.y-b.r-5); }
    if (S.searing && el!=='fire') // fire type marker on converted orbs
      drawShape('triangle', b.x, b.y-b.r-5, 4.5, elColor('fire'));
    if (b.crit){ ctx.fillStyle='#ffd24d'; ctx.font='bold 14px monospace'; ctx.textAlign='center';
      ctx.fillText('★', b.x, b.y-b.r-4); }
    ctx.globalAlpha=1;
  }
  // xp orbs above enemies+balls, below particles/texts (round 28):
  // the economy stays readable in a dense horde, firewall attribution
  // text (G.texts, drawn last) still lands on top of everything
  renderXpOrbs();
  // particles / tethers
  for (const p of G.particles){
    if (p.kind==='tether'){ // visual-site: tether // drain/heal thread to the LAUNCHER, glyph head, never motion-gated
      const tel = p.element||'poison';
      ctx.strokeStyle=elColor(tel); ctx.lineWidth=2.5; ctx.globalAlpha=clamp(p.life/p.max,0,1);
      ctx.setLineDash([6,4]);
      ctx.beginPath(); ctx.moveTo(p.x,p.y); ctx.lineTo(G.launcherX*W, launcherY()); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle=elColor(tel); ctx.font='bold 14px monospace'; ctx.textAlign='center';
      ctx.fillText(ELEMENTS[tel].glyph, (p.x+G.launcherX*W)/2, (p.y+launcherY())/2);
      ctx.globalAlpha=1; }
    else if (p.kind==='arc'){ ctx.strokeStyle=elColor(p.element||'lightning');
      ctx.lineWidth = G.picks.some(x=>x.id==='static') ? 4.5 : 3.5;
      ctx.globalAlpha=clamp(p.life/p.max,0,1);
      // jagged chain-lightning arc, deterministic offsets from endpoints
      const dx=p.tx-p.x, dy=p.ty-p.y, len=Math.hypot(dx,dy)||1;
      const px=-dy/len, py=dx/len;
      const seed = Math.sin(p.x*12.9898+p.y*78.233+p.tx*37.719+p.ty*11.135)*43758.5453;
      ctx.beginPath(); ctx.moveTo(p.x,p.y);
      for (let i=1;i<4;i++){
        const k=i/4, off=((seed*(i+3))%1-0.5)*26*(1-Math.abs(k-0.5));
        ctx.lineTo(p.x+dx*k+px*off, p.y+dy*k+py*off);
      }
      ctx.lineTo(p.tx,p.ty);
      ctx.stroke(); ctx.globalAlpha=1; }
    else { ctx.fillStyle=elColor(p.element); ctx.globalAlpha=p.life/p.max;
      ctx.fillRect(p.x-2,p.y-2,4,4); ctx.globalAlpha=1; }
  }
  // aoe burst fx: above enemies+balls. kind decides silhouette (round 20):
  // ring = true circular area; arc = downward segment (firewall-centered,
  // nothing above the line can be hit); spokes = halo ✚ rays to true
  // radius; cone = backfire retaliation fan; cracks = seismic fissures.
  // glyph/pattern identity, protanomaly-safe, no strobing. reduced motion:
  // static full-size shape, hold + fade.
  for (const f of (G.burstsFx||[])){
    const fc = elColor(f.element), glyph = elGlyph(f.element);
    const grow = settings.reduced ? 1 : clamp(f.t/0.18, 0, 1);
    const easeG = 1-(1-grow)*(1-grow);
    const rr = Math.max(3, f.r*easeG);
    const alpha = f.t<0.42 ? 1 : clamp(1-(f.t-0.42)/(f.dur-0.42), 0, 1);
    ctx.textAlign='center';
    if (f.kind==='arc'){
      // downward arc segment below firewall line + glyphs along it
      ctx.globalAlpha = 0.10*alpha; ctx.fillStyle = fc;
      ctx.beginPath(); ctx.moveTo(f.x,f.y);
      ctx.arc(f.x,f.y,rr,Math.PI*0.08,Math.PI*0.92); ctx.closePath(); ctx.fill();
      ctx.globalAlpha = alpha; ctx.strokeStyle = fc; ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.arc(f.x,f.y,rr,Math.PI*0.08,Math.PI*0.92); ctx.stroke();
      ctx.strokeStyle = '#f4f8ff'; ctx.lineWidth = 2; ctx.setLineDash([9,7]);
      ctx.beginPath(); ctx.arc(f.x,f.y,Math.max(2,rr-8),Math.PI*0.08,Math.PI*0.92);
      ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = fc; ctx.font='bold 17px monospace';
      const ng = clamp(Math.round(f.r/26), 4, 7);
      for (let i=0;i<ng;i++){ const a=Math.PI*(0.14+0.72*(ng===1?0.5:i/(ng-1)));
        ctx.fillText(glyph, f.x+Math.cos(a)*rr, f.y+Math.sin(a)*rr+6); }
      ctx.font='bold 22px monospace'; ctx.fillText(glyph, f.x, f.y+30);
    } else if (f.kind==='spokes'){
      ctx.globalAlpha = alpha; ctx.strokeStyle = fc; ctx.lineWidth = 3.5;
      ctx.fillStyle = fc; ctx.font='bold 16px monospace';
      for (let i=0;i<8;i++){ const a=i*Math.PI/4+(settings.reduced?0:f.t*1.2);
        ctx.beginPath();
        ctx.moveTo(f.x+Math.cos(a)*rr*0.35, f.y+Math.sin(a)*rr*0.35);
        ctx.lineTo(f.x+Math.cos(a)*rr, f.y+Math.sin(a)*rr);
        ctx.stroke();
        ctx.fillText(i%2?'✚':glyph, f.x+Math.cos(a)*rr, f.y+Math.sin(a)*rr+6); }
      ctx.font='bold 22px monospace'; ctx.fillText('✚', f.x, f.y+8);
    } else if (f.kind==='cone'){
      // retaliation fan: apex at impact, opens downward, half-angle ~55°
      const half = 0.96; // rad from vertical
      ctx.globalAlpha = 0.14*alpha; ctx.fillStyle = fc;
      ctx.beginPath(); ctx.moveTo(f.x,f.y);
      ctx.arc(f.x,f.y,rr,Math.PI/2-half,Math.PI/2+half); ctx.closePath(); ctx.fill();
      ctx.globalAlpha = alpha; ctx.strokeStyle = fc; ctx.lineWidth = 3.5;
      for (const sgn of [-1,1]){ const a=Math.PI/2+sgn*half;
        ctx.beginPath(); ctx.moveTo(f.x,f.y);
        ctx.lineTo(f.x+Math.cos(a)*rr, f.y+Math.sin(a)*rr); ctx.stroke(); }
      ctx.beginPath(); ctx.arc(f.x,f.y,rr,Math.PI/2-half,Math.PI/2+half); ctx.stroke();
      ctx.fillStyle = fc; ctx.font='bold 17px monospace';
      for (let i=0;i<5;i++){ const a=Math.PI/2-half+ (2*half)*i/4;
        ctx.fillText(glyph, f.x+Math.cos(a)*rr*0.8, f.y+Math.sin(a)*rr*0.8+6); }
      ctx.font='bold 20px monospace'; ctx.fillText('✸', f.x, f.y+26);
    } else if (f.kind==='cracks'){
      // radial fissure polylines + glyphs; earth is not a sonar ping
      ctx.globalAlpha = alpha; ctx.strokeStyle = fc; ctx.lineWidth = 3;
      ctx.fillStyle = fc; ctx.font='bold 15px monospace';
      for (let i=0;i<7;i++){
        const a=i*Math.PI*2/7 + (Math.sin(f.x*3+i*7)*0.2);
        let px=f.x, py=f.y;
        ctx.beginPath(); ctx.moveTo(px,py);
        for (let k=1;k<=3;k++){
          const d=rr*k/3, off=Math.sin(f.y+i*13+k*5)*rr*0.10;
          px=f.x+Math.cos(a)*d-Math.sin(a)*off;
          py=f.y+Math.sin(a)*d+Math.cos(a)*off;
          ctx.lineTo(px,py);
        }
        ctx.stroke();
        ctx.fillText(glyph, px, py+5);
      }
      ctx.font='bold 20px monospace'; ctx.fillText(glyph, f.x, f.y+7);
    } else { // ring: true circular area
      ctx.globalAlpha = 0.11*alpha; ctx.fillStyle = fc;
      ctx.beginPath(); ctx.arc(f.x,f.y,rr,0,7); ctx.fill();
      ctx.globalAlpha = alpha; ctx.strokeStyle = fc; ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.arc(f.x,f.y,rr,0,7); ctx.stroke();
      ctx.strokeStyle = '#f4f8ff'; ctx.lineWidth = 2; ctx.setLineDash([9,7]);
      ctx.beginPath(); ctx.arc(f.x,f.y,Math.max(2,rr-7),0,7); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = fc; ctx.font='bold 17px monospace';
      const ng = clamp(Math.round(f.r/22), 5, 8), rot = settings.reduced?0:f.t*2.2;
      for (let i=0;i<ng;i++){ const a=rot+i*Math.PI*2/ng;
        ctx.fillText(glyph, f.x+Math.cos(a)*rr, f.y+Math.sin(a)*rr+6); }
      ctx.font='bold 22px monospace'; ctx.fillText(glyph, f.x, f.y+8);
    }
    ctx.globalAlpha = 1;
  }
  // glyph pops: event markers, glyph + spokes, NO radius ring (honesty pass)
  for (const f of (G.popsFx||[])){
    const fc = elColor(f.element);
    const k = settings.reduced ? 1 : clamp(f.t/0.16,0,1);
    const alpha = f.t<0.32 ? 1 : clamp(1-(f.t-0.32)/(f.dur-0.32),0,1);
    const rr = 10 + 14*k;
    ctx.globalAlpha = alpha; ctx.strokeStyle = fc; ctx.lineWidth = 2.5;
    for (let i=0;i<6;i++){ const a=i*Math.PI/3+0.4;
      ctx.beginPath();
      ctx.moveTo(f.x+Math.cos(a)*rr*0.55, f.y+Math.sin(a)*rr*0.55);
      ctx.lineTo(f.x+Math.cos(a)*rr, f.y+Math.sin(a)*rr);
      ctx.stroke(); }
    ctx.fillStyle = fc; ctx.font='bold 19px monospace'; ctx.textAlign='center';
    ctx.fillText(f.glyph, f.x, f.y+7);
    ctx.globalAlpha = 1;
  }
  // explosive shrapnel volley (round 21): trails + big outlined ✸ heads
  // + target chevrons on the firewall where the main shard will land.
  // drawn late (above enemies/balls), never particle/motion gated.
  for (const sh of (G.shrapnel||[])){
    if (sh.main){ // impact target marker from spawn, even during stagger
      const pulse = settings.reduced ? 0 : Math.sin(G.t*10)*2;
      ctx.strokeStyle='#ff7a59'; ctx.lineWidth=3;
      ctx.beginPath(); ctx.moveTo(sh.tx-13-pulse, sh.ty-16); ctx.lineTo(sh.tx, sh.ty-4); ctx.lineTo(sh.tx+13+pulse, sh.ty-16); ctx.stroke();
      ctx.fillStyle='#ff7a59'; ctx.font='bold 13px monospace'; ctx.textAlign='center';
      ctx.fillText(`✸ -${Math.round(sh.dmg)}`, sh.tx, sh.ty-22);
    }
    if (sh.t < 0) continue;
    if (sh.trail?.length>1){
      ctx.strokeStyle = sh.main ? 'rgba(255,122,89,0.9)' : 'rgba(255,170,120,0.65)';
      ctx.lineWidth = sh.main ? 3.5 : 2.5; ctx.beginPath();
      sh.trail.forEach(([px,py],i)=> i?ctx.lineTo(px,py):ctx.moveTo(px,py));
      ctx.stroke();
    }
    ctx.font=`bold ${sh.main?26:20}px monospace`; ctx.textAlign='center';
    ctx.lineWidth=4; ctx.strokeStyle='#1a0d08';
    ctx.strokeText('✸', sh.x, sh.y+8);
    ctx.fillStyle='#ffb199'; ctx.fillText('✸', sh.x, sh.y+8);
  }
  // launcher + single summoning ring + passive glyph orbit (visual delta)
  const lx = G.launcherX*W, ly = launcherY();
  ctx.strokeStyle = elColor('void'); ctx.lineWidth=2;
  ctx.beginPath(); ctx.arc(lx,ly,30,0,7); ctx.stroke();
  for (let i=0;i<6;i++){ const a=i*Math.PI/3 + (settings.reduced?0:G.t*0.4);
    ctx.fillStyle=elColor('void'); ctx.font='11px monospace'; ctx.textAlign='center';
    ctx.fillText('∅', lx+Math.cos(a)*30, ly+Math.sin(a)*30+4); }
  // misaligned-barrel curse: deviation cone + wobbling barrel + ±N° label,
  // so off-center fire is readable before it happens (not color/motion alone;
  // reduced motion keeps cone+label, drops the wobble)
  const devDeg = S.aimDeviationDeg || 0;
  if (devDeg > 0){
    const dev = devDeg*Math.PI/180, coneLen = 96;
    ctx.strokeStyle='rgba(255,122,89,0.8)'; ctx.lineWidth=2; ctx.setLineDash([6,5]);
    for (const sgn of [-1,1]){
      ctx.beginPath(); ctx.moveTo(lx, ly+16);
      ctx.lineTo(lx + Math.sin(sgn*dev)*coneLen, ly+16 + Math.cos(sgn*dev)*coneLen); ctx.stroke();
    }
    ctx.setLineDash([]);
    const wob = settings.reduced ? 0 : Math.sin(G.t*7)*dev*0.8;
    ctx.save(); ctx.translate(lx, ly+8); ctx.rotate(wob);
    drawShape('triangle', 0, 0, 16, '#d7e3f4', elColor('fire'));
    ctx.fillStyle='#0a0e14'; ctx.font='bold 13px monospace'; ctx.textAlign='center';
    ctx.fillText('▼', 0, 6); ctx.restore();
    ctx.fillStyle='#ff7a59'; ctx.font='bold 12px monospace'; ctx.textAlign='center';
    ctx.fillText(`±${Math.round(devDeg)}°`, lx, ly+44);
  } else {
    drawShape('triangle', lx, ly+8, 16, '#d7e3f4', elColor('fire'));
    ctx.fillStyle='#0a0e14'; ctx.font='bold 13px monospace'; ctx.fillText('▼', lx, ly+14);
  }
  const glyphs = [];
  if (G.picks.some(p=>p.id==='sudo')) glyphs.push('#');
  if (S.luck>0) glyphs.push('✦'.repeat(Math.min(3,Math.ceil(S.luck/3))));
  if (S.echo) glyphs.push('∅');
  if (S.daemon) glyphs.push('∅'.repeat(S.daemonCount));
  if (S.checksum) glyphs.push(`★${G.fireCount%S.checksumEvery}/${S.checksumEvery}`);
  if (S.tithe) glyphs.push('☾'.repeat(Math.min(6,1+buildCurseCount())));
  if (S.twinBonus||S.twinEvery) glyphs.push('⑂');
  if (glyphs.length){ // single icon row on a backing pill, clear of the HUD
    const label = glyphs.join(' ');
    ctx.font='12px monospace';
    const tw = ctx.measureText(label).width;
    const gx = clamp(lx, tw/2+10, W-tw/2-10), gy = ly-50;
    ctx.fillStyle='rgba(10,14,20,0.82)';
    ctx.beginPath(); ctx.roundRect(gx-tw/2-8, gy-13, tw+16, 19, 9); ctx.fill();
    ctx.fillStyle='#8494ab'; ctx.textAlign='center';
    ctx.fillText(label, gx, gy);
  }
  renderLauncherCues(lx, ly, pts);
  renderComboPower(lx, ly);
  if (S.stillness && G.stillTime>0.3){
    ctx.strokeStyle=elColor('wood'); ctx.lineWidth=3;
    for (let i=-1;i<=1;i++){ ctx.beginPath(); ctx.moveTo(lx+i*14,ly+20);
      ctx.lineTo(lx+i*22, ly+20+clamp(G.stillTime*14,0,54)); ctx.stroke(); }
    ctx.fillStyle=elColor('shield'); ctx.font='12px monospace';
    ctx.fillText(`block ${'▮'.repeat(Math.round(clamp(G.stillTime/4,0,1)*5))}`, lx, ly+92);
  }
  if (S.daemon) for (let i=0;i<S.daemonCount;i++){
    const pos = daemonPos(i);
    drawShape('ring', pos.x, pos.y, 13, elColor('void'), '#0a0e14');
    ctx.fillStyle=elColor('void'); ctx.font='bold 13px monospace'; ctx.textAlign='center';
    ctx.fillText('∅', pos.x, pos.y+5);
    for (let k=0;k<S.daemonShards;k++){ // shard pips = volley size, not color alone
      ctx.beginPath(); ctx.arc(pos.x-8+k*16, pos.y-20, 3.5, 0, 7); ctx.fill(); }
  }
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
  if (G.ending) renderEnding(lx, ly);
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

// ---------- pool mode (round 38 redesign, oz) ----------
// Ultrapool-inspired, not copied: the balls you unlock ARE the rack.
// Pocket effect balls for score/currency and trigger on-spawn /
// on-hit / on-pocket effects. Horde bodies are barricades/obstacles:
// they block lanes and guard pockets, can be damaged or pocketed for
// a bonus, but defeating them is not the goal. Clear = reach the
// rack score target inside the move budget; escrow banks on clear.
const POOL_POCKETS = [
  { id:'tl', fx:0, fy:0, mult:2, label:'×2' }, { id:'tr', fx:1, fy:0, mult:2, label:'×2' },
  { id:'ml', fx:0, fy:0.5, mult:3, label:'×3' }, { id:'mr', fx:1, fy:0.5, mult:3, label:'×3' },
  { id:'bl', fx:0, fy:1, mult:2, label:'×2' }, { id:'br', fx:1, fy:1, mult:2, label:'×2' },
];
// foe mass (oz round 35): foes were 1.35 vs cue 1.0 — head-on the cue
// kept ~-10% speed (rebound, ~99% KE gone), a wall not a pool ball.
// lighter foes: cue keeps ~36% head-on, foe launches at ~128% cue speed.
const POOL_MASS = { ball:1, foe:0.5, elite:0.95, boss:2.4 };
const POOL_COMBO_PAY_CAP = 2; // combo contributes at most 200% to pocket pay
const POOL_PREVIEW_LENGTH = 560; // fixed total preview budget (px), fades to end
const POOL_RACK_CAP = 12;
function poolPreviewAlpha(dist){ return clamp(0.95*(1-dist/POOL_PREVIEW_LENGTH),0.04,0.95); }
// table feel (oz round 36): was floaty — exponential friction
// (keep=0.42^dt) meant fast-then-creep, max strike 950px/s. now a
// harder strike (max ~1320px/s) + pool-table friction: mostly
// constant rolling deceleration (cloth), a whisper of viscous drag,
// and a clean stop threshold instead of a long slow tail.
const POOL_PHYSICS = {
  strikeBase:400, strikeSpan:920, // speed = base + span*power^1.12
  ballDecel:235, foeDecel:275,    // px/s^2 rolling resistance
  viscous:0.90,                   // keep factor per second
  stopSpeed:16, railRest:0.88, ballRest:0.94,
};
function poolStrikeSpeed(power){
  return (POOL_PHYSICS.strikeBase + POOL_PHYSICS.strikeSpan*Math.pow(clamp(power,0,1),1.12))
    * clamp(1/Math.max(0.6,S.cdMul),1,1.35); // overclock translation
}
function poolRollFriction(body, dt){
  const sp = Math.hypot(body.vx,body.vy);
  if (sp<=0) return;
  const decel = (body.def && body.mods) ? POOL_PHYSICS.ballDecel : POOL_PHYSICS.foeDecel;
  let next = sp*Math.pow(POOL_PHYSICS.viscous,dt) - decel*dt;
  if (next < POOL_PHYSICS.stopSpeed && sp < 90) next = 0; // settle, no creep
  next = Math.max(0,next);
  body.vx *= next/sp; body.vy *= next/sp;
}
const POOL_BUFFS = [
  { id:'dmg', name:'hot chalk', glyph:'🜂', desc:'+45% pocket score for this rack', price:14 },
  { id:'magnet', name:'pocket magnet+', glyph:'◎', desc:'pockets pull much harder this rack', price:12 },
  { id:'bank', name:'bank chalk', glyph:'↩', desc:'bank shots score double this rack', price:10 },
  { id:'volley', name:'split cue', glyph:'⑂', desc:'+1 ball per volley this rack', price:18 },
  { id:'greed', name:'greedy felt', glyph:'¤', desc:'+50% currency from pockets this rack', price:16 },
];
function poolTable(){
  // round 35 (oz): no bottom bar — table runs to the bottom edge,
  // field fully visible. top leaves room for hud + slim pool strip.
  const left = 26, right = W-26, top = 146, bottom = Math.max(top+300, H-22);
  return { left, right, top, bottom, w:right-left, h:bottom-top,
    cx:(left+right)/2, cueY:bottom-54 };
}
function poolPocketPos(p){
  const t = poolTable();
  return { x:t.left + p.fx*t.w, y:t.top + p.fy*t.h, r:23, mult:p.mult, id:p.id, label:p.label };
}
const POOL_ADJACENCY_RANGE = 56;
function poolAdjacencyPairMul(a, b){
  if (!a || !b) return 1;
  let m = 1;
  if (a.family && a.family===b.family) m += 0.08;
  if (a.tags.element===b.tags.element) m += 0.05; else m += 0.03;
  return m;
}
function poolSpatialAdjacency(){
  // placement (oz round 39): adjacency is physical. rack balls within
  // range of each other synergize; dragging updates this live, and
  // confirming placement freezes it for the rack (balls then move).
  const P = G.pool;
  const balls = (P.rackBalls||[]).filter(b=>!b.dead && b.deckIndex>=0);
  let pairs = 0, mul = 1;
  const per = {}, perIndex = P.deck.map(()=>1), links = [];
  for (let i=0;i<balls.length;i++) for (let j=i+1;j<balls.length;j++){
    const a = balls[i], b = balls[j];
    const dist = Math.hypot(a.x-b.x, a.y-b.y);
    if (dist > POOL_ADJACENCY_RANGE) continue;
    const m = poolAdjacencyPairMul(a.def, b.def);
    if (m<=1) continue;
    pairs++; mul *= m;
    perIndex[a.deckIndex] *= Math.sqrt(m);
    perIndex[b.deckIndex] *= Math.sqrt(m);
    links.push({ a, b, mul:m, dist });
  }
  // clustering everything is a strategy, not an exponent: cap total
  // adjacency at 250% and scale per-ball shares down with it
  const CAP = 2.5;
  if (mul > CAP){
    const k = Math.log(CAP)/Math.log(mul);
    for (let i=0;i<perIndex.length;i++) perIndex[i] = Math.pow(perIndex[i], k);
    mul = CAP;
  }
  balls.forEach(b=>{ per[b.def.id] = Math.max(per[b.def.id]||1, perIndex[b.deckIndex]||1); });
  return { mul, pairs, per, perIndex, links, range:POOL_ADJACENCY_RANGE };
}
function poolAdjacency(forceLive=false){
  const P = G.pool;
  if (forceLive || P.phase==='place') return poolSpatialAdjacency();
  if (P.adjacencyFrozen) return P.adjacencyFrozen;
  // before a rack exists (shop): deck-order potential only. actual
  // adjacency is set by where the balls are placed next rack.
  const deck = P.deck;
  let pairs = 0, mul = 1;
  const per = {}, perIndex = deck.map(()=>1), links = [];
  for (let i=0;i<deck.length-1;i++){
    const m = poolAdjacencyPairMul(findDef(deck[i]), findDef(deck[i+1]));
    if (m>1){ pairs++; mul *= m; perIndex[i]*=Math.sqrt(m); perIndex[i+1]*=Math.sqrt(m);
      links.push({ deckA:i, deckB:i+1, mul:m }); }
  }
  deck.forEach((id,i)=>{ per[id] = Math.max(per[id]||1, perIndex[i]); });
  return { mul, pairs, per, perIndex, links, range:POOL_ADJACENCY_RANGE };
}
function poolPlacementValidity(ball, x=ball.x, y=ball.y){
  // anywhere on the table — except inside a pocket, a barricade, a
  // peg, another rack ball, or the cue's home spot.
  const P = G.pool, t = poolTable();
  if (x < t.left+ball.r+2 || x > t.right-ball.r-2 ||
      y < t.top+ball.r+2 || y > t.bottom-ball.r-2)
    return { ok:false, reason:'outside table' };
  for (const p of POOL_POCKETS){
    const pk = poolPocketPos(p);
    if (Math.hypot(x-pk.x,y-pk.y) < pk.r+ball.r+4)
      return { ok:false, reason:'in a pocket' };
  }
  const cue = poolCueHome();
  if (Math.hypot(x-cue.x,y-cue.y) < ball.r+17)
    return { ok:false, reason:'cue spot' };
  for (const en of G.enemies){
    if (!en.dead && Math.hypot(x-en.x,y-en.y) < ball.r+en.r+3)
      return { ok:false, reason:'barricade' };
  }
  for (const pg of P.pegs){
    if (Math.hypot(x-pg.x,y-pg.y) < ball.r+pg.r+3)
      return { ok:false, reason:'peg' };
  }
  for (const other of P.rackBalls){
    if (other!==ball && !other.dead && other.deckIndex>=0 &&
        Math.hypot(x-other.x,y-other.y) < ball.r+other.r+2)
      return { ok:false, reason:'overlaps a ball' };
  }
  return { ok:true, reason:'' };
}
function poolResolvePlacement(ball, wantX, wantY){
  // nearest valid spot to the desired one (auto-place default must
  // never start invalid just because a barricade guards the triangle)
  if (poolPlacementValidity(ball, wantX, wantY).ok) return { x:wantX, y:wantY };
  const t = poolTable();
  let best=null, bestD=1e18;
  for (let y=t.top+ball.r+4; y<=t.bottom-ball.r-4; y+=8)
    for (let x=t.left+ball.r+4; x<=t.right-ball.r-4; x+=8){
      if (!poolPlacementValidity(ball,x,y).ok) continue;
      const d=(x-wantX)**2+(y-wantY)**2;
      if (d<bestD){ bestD=d; best={x,y}; }
    }
  return best || { x:wantX, y:wantY };
}
function poolAutoPlace(){
  const P = G?.pool;
  if (!P || P.phase!=='place') return false;
  const layout = poolRackBallLayout(P.rack);
  // park everyone far away first so sequential resolving only checks
  // against already-placed balls, not stale positions
  P.rackBalls.forEach((b,i)=>{ b.x=-1000-i*60; b.y=-1000; });
  P.rackBalls.forEach((b,i)=>{
    const want = layout[i] || b;
    const pos = poolResolvePlacement(b, want.x, want.y);
    b.x=pos.x; b.y=pos.y; b.spawnX=pos.x; b.spawnY=pos.y; b.vx=0; b.vy=0;
  });
  P.placementDrag = null;
  slog('pool-placement-auto', { rack:P.rack, adjacency:pct(poolAdjacency().mul) });
  poolSyncControls(); updateHud();
  return true;
}
function poolPlacementDragStart(x, y){
  const P = G?.pool;
  if (!P || P.phase!=='place' || G.levelup || G.paused || G.ended) return false;
  let best=null, bd=1e18;
  for (const b of P.rackBalls){
    if (b.dead || b.deckIndex<0) continue;
    const d=Math.hypot(x-b.x,y-b.y);
    if (d<Math.max(38,b.r+18) && d<bd){ bd=d; best=b; }
  }
  if (!best) return false;
  P.placementSelected = best.deckIndex;
  P.placementDrag = { ball:best, dx:best.x-x, dy:best.y-y,
    startX:best.x, startY:best.y, valid:true, reason:'' };
  poolSyncControls();
  return true;
}
function poolPlacementDragMove(x, y){
  const P = G?.pool, d = P?.placementDrag;
  if (!d) return false;
  const t = poolTable(), b = d.ball;
  b.x = clamp(x+d.dx, t.left+b.r+2, t.right-b.r-2);
  b.y = clamp(y+d.dy, t.top+b.r+2, t.bottom-b.r-2);
  const v = poolPlacementValidity(b);
  d.valid = v.ok; d.reason = v.reason;
  poolSyncControls(); updateHud(); // adjacency updates live
  return true;
}
function poolPlacementDragEnd(){
  const P = G?.pool, d = P?.placementDrag;
  if (!d) return null;
  P.placementDrag = null;
  if (!d.valid){
    d.ball.x=d.startX; d.ball.y=d.startY; // invalid drop reverts
    banner(`can't place there: ${d.reason}`);
    slog('pool-placement-invalid', { rack:P.rack, id:d.ball.def.id, reason:d.reason });
    poolSyncControls(); updateHud();
    return 'invalid';
  }
  d.ball.spawnX=d.ball.x; d.ball.spawnY=d.ball.y;
  slog('pool-placement-move', { rack:P.rack, id:d.ball.def.id,
    x:Math.round(d.ball.x), y:Math.round(d.ball.y), adjacency:pct(poolAdjacency().mul) });
  poolSyncControls(); updateHud();
  return 'placed';
}
function poolConfirmPlacement(){
  const P = G?.pool;
  if (!P || P.phase!=='place') return false;
  const bad = P.rackBalls.find(b=>!b.dead && b.deckIndex>=0 && !poolPlacementValidity(b).ok);
  if (bad){ banner(`can't start: ${bad.def.name} is ${poolPlacementValidity(bad).reason}`);
    return false; }
  P.placementDrag = null;
  P.adjacencyFrozen = poolSpatialAdjacency();
  P.phase = 'play';
  for (const b of P.rackBalls){ b.spawnX=b.x; b.spawnY=b.y; b.vx=0; b.vy=0; }
  // on-spawn triggers fire when the rack actually starts, not while
  // the player is still arranging it
  for (const b of P.rackBalls) poolTriggerRackBall(b,'spawn',null);
  const positions = P.rackBalls.map(b=>({ id:b.def.id,
    x:Math.round(b.x), y:Math.round(b.y) }));
  slog('pool-placement-confirm', { rack:P.rack, positions,
    adjacency:pct(P.adjacencyFrozen.mul), pairs:P.adjacencyFrozen.pairs });
  replayInput('pool-placement', { rack:P.rack, positions });
  banner(P.rack%5===0
    ? `boss rack ${P.rack}: score ${P.scoreTarget} in ${P.movesMax} moves`
    : `rack ${P.rack}: score ${P.scoreTarget} in ${P.movesMax} moves`);
  poolSyncControls(); updateHud();
  return true;
}
function poolCurrencyMul(){ return (G.pool.buffs.greed ? 1.5 : 1) * poolAdjacency().mul; }
function poolPay(amount, x, y, why){
  const paid = Math.max(1, Math.round(amount * poolCurrencyMul()));
  return poolPayRaw(paid, x, y, why);
}
function poolPayRaw(paid, x, y, why){
  // escrow (oz round 37): rack earnings are held until the rack
  // clears. a failed attempt forfeits its escrow — retrying keeps
  // nothing, so failing on purpose is not a farm. clear banks it.
  const P = G.pool;
  if (P.phase==='play'){
    P.escrow = (P.escrow||0) + paid;
    addText(x, y, `+¤${paid} escrow ${why}`, '#ffd24d', paid>=20, true);
    slog('pool-pay', { amount:paid, why, escrow:P.escrow, currency:P.currency });
  } else {
    P.currency += paid; P.earned += paid;
    addText(x, y, `+¤${paid} ${why}`, '#ffd24d', paid>=20, true);
    slog('pool-pay', { amount:paid, why, currency:P.currency });
  }
  return paid;
}
function poolPayFrac(amount, x, y, why){
  // fractional currency (aegis/vampire/absolution translations): banks
  // fractions, pays whole ¤ when they add up. no invisible loss.
  const P = G.pool;
  P.fracCurrency += amount;
  const whole = Math.floor(P.fracCurrency);
  if (whole>=1){ P.fracCurrency -= whole; poolPay(whole/poolCurrencyMul(), x, y, why); }
}
function poolScore(amount, x, y, why){
  const pts = Math.max(1, Math.round(amount));
  G.pool.score += pts; G.pool.rackScore += pts;
  if (x!=null) addText(x, y, `+${pts}${why?' '+why:''}`, '#9fe8c1', pts>=100);
  return pts;
}
function poolGainXp(n){
  G.xp += n * S.xpMul;
  while (G.xp >= G.xpNext){
    G.xp -= G.xpNext; G.level++;
    G.xpNext = Math.round(6 + G.level*3.6 + G.level*G.level*0.12);
    G.pendingLevelups = (G.pendingLevelups||0)+1;
    slog('pool-levelup', { level:G.level });
    sfx('level');
  }
}
function poolEnemyDefForRack(rack){
  const pool = ENEMIES.filter(e=>rack>=1 + Math.floor(e.from/55));
  let total = pool.reduce((a,e)=>a+e.weight,0), r = rng()*total;
  for (const e of pool){ r-=e.weight; if (r<=0) return e; }
  return pool[0];
}
function poolMakeEnemy(def, x, y, rack, opts={}){
  const affinities = ['neutral','neutral','fire','wood','void','poison','shield','holy','dark','frost','earth','metal','lightning','air','chaos'];
  const affinity = opts.affinity || def.forceAffinity || (rack<2 ? 'neutral' : choice(affinities));
  const hpScale = (1 + (rack-1)*0.55) * (opts.boss?1:1);
  const hp = Math.round(def.hp * hpScale * (opts.elite?4:1));
  return { def, affinity, x, y, vx:0, vy:0, r:opts.r || clamp(def.radius,12,20),
    hp, maxHp:hp, speed:def.speed, dmg:def.dmg, xp:def.xp*(opts.elite?4:1),
    value:Math.max(2, Math.round((def.xp*3 + def.hp/9) * (1+(rack-1)*0.22) * (opts.elite?4:1))),
    affixes:[], burn:0, burnDps:0, venom:0, venomDps:0, slow:0, slowPct:0,
    curseStacks:0, armor:affinity==='shield'?Math.round(hp*0.25):0,
    elite:!!opts.elite, boss:!!opts.boss, barricade:true, name:opts.name||null, flash:0,
    seed:rng()*10, hitCd:{}, dead:false, rackRow:opts.row||0 };
}
function poolBallValue(def, lvl=1){
  return Math.max(6, Math.round((8 + def.dmg*1.35 + (RARITY_PIPS[def.rarity]||1)*4)
    * (1+(lvl-1)*0.35)));
}
function poolScoreTarget(rack, rackCount){
  return Math.round((70 + rack*35 + rackCount*8) * (rack%5===0?1.35:1));
}
function poolRackBallLayout(rack){
  // your unlocked balls, racked in deck order (adjacency is physical).
  const P=G.pool, t=poolTable(), balls=[];
  const rows=[]; let left=P.deck.length, row=0;
  while(left>0){ const n=Math.min(row+1,left); rows.push(n); left-=n; row++; }
  const spacing=Math.min(42,t.w/Math.max(3,rows.length+1));
  const apexY=t.top+t.h*0.20;
  let idx=0;
  rows.forEach((n,r)=>{
    for(let i=0;i<n;i++){
      const id=P.deck[idx], def=findDef(id), lvl=G.orbsOwned[id]||1;
      const mods=orbLevelMods(def,lvl,G.traits?.[id]);
      balls.push({ isRackBall:true, deckIndex:idx, def, lvl, mods,
        x:t.cx+(i-(n-1)/2)*spacing, y:apexY+r*spacing*0.88,
        vx:0, vy:0, r:clamp(11+def.radius*0.45,13,18),
        value:poolBallValue(def,lvl), hitsLeft:99, crit:false,
        trail:[], hitCd:{}, wallBounces:0, splitDone:false,
        dead:false, pocketed:false, respawned:false, triggerCd:0,
        spawnX:t.cx+(i-(n-1)/2)*spacing, spawnY:apexY+r*spacing*0.88 });
      idx++;
    }
  });
  return balls;
}
function poolBarricadeLayout(rack){
  // horde = barricades/obstacles, not the objective. They guard lanes
  // and pockets; pocketing/damaging one is a bonus, never required.
  const t=poolTable(), out=[], bossRack=rack%5===0;
  if (bossRack){
    const bd=BOSSES[Math.min(BOSSES.length-1,Math.floor(rack/5)-1)]||BOSS;
    const boss=poolMakeEnemy(ENEMIES[2],t.cx,t.top+t.h*0.48,rack,
      {boss:true,elite:true,r:34,name:bd.name,affinity:bd.id==='kernelpanic'?'void':'shield'});
    boss.def=bd; boss.hp=boss.maxHp=Math.round(220*(1+(rack-5)*0.3));
    boss.value=35+rack*3; boss.xp=12; out.push(boss);
  }
  const n=Math.min(8,1+rack+(bossRack?1:0));
  const spots=[[0.16,0.42],[0.84,0.42],[0.28,0.66],[0.72,0.66],
    [0.12,0.78],[0.88,0.78],[0.5,0.58],[0.38,0.34],[0.62,0.34]];
  for(let i=0;i<n;i++){
    const [fx,fy]=spots[(i+rack-1)%spots.length];
    const en=poolMakeEnemy(poolEnemyDefForRack(rack),t.left+fx*t.w,t.top+fy*t.h,rack,
      {row:i,elite:rack>=4&&i===0});
    en.value=Math.max(3,Math.round(en.value*0.45)); en.xp=Math.max(1,Math.round(en.xp*0.5));
    out.push(en);
  }
  return out;
}
function poolRackLayout(rack){ return poolBarricadeLayout(rack); } // legacy hook name
function poolPegs(rack){
  // pachinko pegs as pool obstacles: TRIAL (oz round 36 — "kinda
  // neat, makes it a little harder, not sure how i feel yet").
  // kept while he decides; removal is deleting this call's result.
  const t = poolTable(), pegs = [];
  const patterns = [
    [[0.22,0.52],[0.78,0.52],[0.5,0.62]],
    [[0.18,0.45],[0.82,0.45],[0.32,0.66],[0.68,0.66]],
    [[0.5,0.48],[0.2,0.62],[0.8,0.62],[0.36,0.78],[0.64,0.78]],
    [[0.14,0.55],[0.38,0.55],[0.62,0.55],[0.86,0.55],[0.5,0.74]],
  ];
  const pat = patterns[(rack-1)%patterns.length];
  for (const [fx,fy] of pat)
    pegs.push({ x:t.left+fx*t.w, y:t.top+fy*t.h, r:7, solid:rng()<0.4, hp:3, charge:0 });
  return pegs;
}
function startPool(seed){
  if (seed!=null) pendingSeed = seed>>>0;
  else {
    const typed = parseSeed($('seed-input')?.value);
    if (typed!=null) pendingSeed = typed;
  }
  newRun(null);
  G.mode = 'pool';
  G.orbsOwned = { pebble:1, ember:1, seed:1 };
  G.picks = [];
  G.pool = {
    rack:0, currency:24, earned:0, escrow:0, rackStartFrac:0, score:0, rackScore:0, shots:0, rackShots:0,
    deck:['pebble','ember','seed'], rackBalls:[], pocketBonus:{}, scoreTarget:0, selected:0, phase:'play', // place|play|shop|over (round 39: placement after rack 1)
    placementDrag:null, placementSelected:0, adjacencyFrozen:null,
    aim:-Math.PI/2, power:0.62, balls:[], pegs:[], buffs:{},
    cue:null, cueDrag:null, keyboardAiming:false, // cue ball persists where it lands (oz); live cue is a ball in P.balls
    lives:3, movesLeft:0, movesMax:0, moveBonusApplied:0, bonusMovesNext:0,
    fails:0, fracCurrency:0, clearTimer:null,
    combo:0, comboBest:0, pocketed:0, killed:0, shop:null,
    rerollCost:5, cocktailFirst:null, shotCombo:0,
  };
  rebuildStats(); checkSets();
  slog('pool-start', { seed:G.seed, seedTraits:seedTraits(G.seed).labels });
  replayInput('pool-start', { seed:G.seed });
  hideScreens(); $('hud').classList.remove('hidden');
  $('pool-controls').classList.remove('hidden');
  poolNextRack();
  banner('pool: pocket your effect balls to hit the score target inside your moves. horde bodies are barricades.');
  updateHud();
}
function poolNextRack(){
  const P = G.pool;
  P.rack++; P.rackScore = 0; P.rackShots = 0; P.balls = []; P.combo = 0; P.pocketBonus = {};
  P.escrow = 0; P.rackStartFrac = P.fracCurrency; // fresh attempt, empty escrow
  P.cue = null; P.cueDrag = null; P.keyboardAiming=false; // fresh rack re-spots cue
  P.clearTimer = null;
  // placement (oz round 39): first rack auto-places and starts; after
  // that the player drags rack balls anywhere before the rack starts.
  P.phase = P.rack===1 ? 'play' : 'place';
  P.shop = null; P.cocktailFirst = null;
  P.placementDrag = null; P.placementSelected = 0; P.adjacencyFrozen = null;
  G.enemies = poolBarricadeLayout(P.rack);
  P.rackBalls = poolRackBallLayout(P.rack);
  P.scoreTarget = poolScoreTarget(P.rack, P.rackBalls.length);
  P.pegs = poolPegs(P.rack);
  if (P.phase==='place') poolAutoPlace(); // auto-place default, drag from there
  else {
    P.adjacencyFrozen = poolSpatialAdjacency();
    for (const b of P.rackBalls) poolTriggerRackBall(b,'spawn',null);
  }
  // goal (round 38): pocket effect balls to reach scoreTarget inside
  // the move budget. barricades only interfere / pay bonuses.
  P.moveBonusApplied = poolMoveBonus();
  P.movesMax = poolMovesForRack(P.rack, P.rackBalls.length) + P.bonusMovesNext;
  P.bonusMovesNext = 0;
  P.movesLeft = P.movesMax;
  poolMirrorFw();
  G.t = (P.rack-1)*75; // rarity/family grammar reads run depth
  slog('pool-rack', { rack:P.rack, rackBalls:P.rackBalls.length, barricades:G.enemies.length, scoreTarget:P.scoreTarget,
    boss:P.rack%5===0, currency:P.currency, phase:P.phase });
  replayEvent('pool-rack', { rack:P.rack });
  if (P.phase==='place')
    banner(`place rack ${P.rack}: drag balls anywhere, then start — score ${P.scoreTarget} in ${P.movesMax} moves`);
  else if (P.rack%5===0) banner(`boss rack ${P.rack}: ${G.enemies.find(e=>e.boss)?.name||'boss'}`);
  poolSyncControls(); updateHud();
}
function poolMovesForRack(rack, rackBallCount){
  return 4 + Math.ceil(rackBallCount*0.8) + (rack%5===0?2:0) + poolMoveBonus();
}
function poolMoveBonus(){
  // modeTranslations (data.js): armor/block passives -> moves in pool;
  // blood pact's firewall-max tradeoff -> fewer moves.
  let bonus = 0;
  for (const p of G.picks){
    if (p.id==='plating' || p.id==='canopy' || p.id==='rooted') bonus += p.lvl;
    if (p.id==='bloodpact') bonus -= p.lvl;
  }
  return bonus;
}
function poolSyncMoveBonus(){
  const P = G.pool, bonus = poolMoveBonus();
  const delta = bonus - P.moveBonusApplied;
  if (delta){ P.moveBonusApplied = bonus; P.movesMax += delta; P.movesLeft += delta; }
  poolMirrorFw();
}
function poolMirrorFw(){
  // translation shim: pachinko stats that read missing firewall hp
  // (desperation) read missing moves in pool. pool has no firewall.
  const P = G.pool;
  if (P && P.movesMax>0) G.fw = G.fwMax * clamp(P.movesLeft/P.movesMax,0,1);
}
function poolCueHome(){
  const t = poolTable();
  return { x:t.cx, y:t.cueY };
}
function poolLiveCue(){
  return G.pool.balls.find(b=>b.isCue && !b.dead && !b.pocketed) || null;
}
function poolCuePos(){
  // cue ball remains exactly where it lands (oz 2026-12-21): the live
  // cue ball's continuous position, moving or stopped — never snapped
  // to a grid/home. only a pocketed cue (scratch) or a fresh rack
  // re-spots it, at the head spot, as the next shot's origin.
  const P = G.pool, live = poolLiveCue();
  if (live) return live;
  if (!P.cue) P.cue = poolCueHome();
  return P.cue;
}
// ultrapool aiming (oz): press down superimposes the cue stick, drag
// back to pull it, release to strike. drag back close to the press
// point cancels. pull vector = press -> current; shot goes opposite.
const POOL_CANCEL_PX = 30, POOL_FULL_PULL_PX = 230;
function poolCueDragStart(x, y){
  const P = G?.pool;
  // ultrapool (oz round 35): line up the next hit while balls roll —
  // drag may start any time during play, preview tracks the moving cue.
  if (!P || P.phase!=='play' || G.levelup || G.paused || G.ended) return false;
  P.cueDrag = { sx:x, sy:y, x, y, pull:0, cancel:true };
  poolSyncControls();
  return true;
}
function poolCueDragMove(x, y){
  const P = G?.pool, d = P?.cueDrag;
  if (!d) return false;
  d.x = x; d.y = y;
  const dx = x-d.sx, dy = y-d.sy;
  d.pull = Math.hypot(dx,dy);
  d.cancel = d.pull < POOL_CANCEL_PX;
  if (!d.cancel){
    P.aim = Math.atan2(-dy,-dx);
    P.power = clamp(0.15 + 0.85*(d.pull-POOL_CANCEL_PX)/(POOL_FULL_PULL_PX-POOL_CANCEL_PX), 0.15, 1);
  }
  poolSyncControls();
  return true;
}
function poolCueDragEnd(){
  const P = G?.pool, d = P?.cueDrag;
  if (!d) return null;
  P.cueDrag = null;
  if (d.cancel){ poolSyncControls(); return 'cancel'; } // preview gone on cancel/fire
  return poolStrike() ? 'fire' : 'cancel';
}
function poolSelectedDef(){
  const P = G.pool;
  P.selected = clamp(P.selected, 0, Math.max(0,P.deck.length-1));
  return findDef(P.deck[P.selected]);
}
function poolStrike(){
  const P = G.pool;
  // strike any time during play, cue moving or stopped (oz round 35).
  // each strike spends one move from the rack budget (no firewall:
  // moves are the pressure). out of moves = no strike; the rack fails
  // once the table calms with foes left.
  if (!P || P.phase!=='play' || G.levelup || G.paused || G.ended) return false;
  if (P.movesLeft<=0){ banner('out of moves — rack fails when the table calms'); return false; }
  const def = findDef('pebble'); const lvl = 1; // plain cue ball; effect balls live in the rack
  const mods = orbLevelMods(def, lvl, G.traits?.[def.id]);
  let count = mods.count + (P.buffs.volley?1:0);
  // modeTranslations: echo/daemon periodic summons -> every Nth strike
  // adds a volley ball (daemon's is a null shard, added below).
  if (S.echo && (P.rackShots+1)%Math.max(2,Math.round(S.echoInterval))===0) count += S.echoCount||1;
  const daemonBall = S.daemon && (P.rackShots+1)%3===0;
  // overclock cooldown -> strike speed (no cooldowns in move economy)
  const speed = poolStrikeSpeed(P.power);
  const ix = Math.cos(P.aim)*speed, iy = Math.sin(P.aim)*speed;
  let cue = poolLiveCue();
  if (!cue){
    const home = poolCuePos(); // scratch/fresh rack: head spot origin
    cue = { isCue:true, x:home.x, y:home.y, vx:0, vy:0, trail:[], hitCd:{},
      wallBounces:0, splitDone:false, dead:false, pocketed:false };
    P.balls.push(cue); P.cue = null;
  }
  // the cue ball takes on the selected orb and the strike impulse adds
  // to whatever velocity it already has — hitting a moving cue is real.
  Object.assign(cue, { def, lvl, mods,
    r:clamp(def.radius*mods.radiusMul*S.orbRadiusMul,7,15),
    hitsLeft:def.hits+mods.hitsBonus+S.orbHitsBonus,
    crit:rng()<effStats().critChance, wallBounces:0, splitDone:false });
  cue.vx += ix; cue.vy += iy;
  // extra volley balls spawn beside the cue and then persist like any
  // ball: they lay exactly where they stop until pocketed/rack end.
  for (let i=1;i<count;i++){
    const off = (i-(count-1)/2)*18;
    const px = -Math.sin(P.aim), py = Math.cos(P.aim);
    P.balls.push({ def, lvl, mods, isCue:false, x:cue.x+px*off, y:cue.y+py*off,
      vx:ix, vy:iy,
      r:clamp(def.radius*mods.radiusMul*S.orbRadiusMul,7,15),
      hitsLeft:def.hits+mods.hitsBonus+S.orbHitsBonus,
      crit:rng()<effStats().critChance, trail:[], hitCd:{}, wallBounces:0,
      splitDone:false, dead:false, pocketed:false });
  }
  // safety cap only: oldest stopped non-cue balls leave past 32 bodies
  while (P.balls.filter(b=>!b.dead).length>32){
    const old = P.balls.find(b=>!b.isCue && !b.dead && Math.hypot(b.vx,b.vy)<9);
    if (!old) break;
    old.dead = true;
  }
  P.balls = P.balls.filter(b=>!b.dead);
  if (daemonBall){
    const dd = findDef('nullshard'), dm = orbLevelMods(dd, 1, null);
    P.balls.push({ def:dd, lvl:1, mods:dm, isCue:false, x:cue.x, y:cue.y-16,
      vx:ix, vy:iy, r:7, hitsLeft:99, crit:false, trail:[], hitCd:{},
      wallBounces:0, splitDone:false, dead:false, pocketed:false });
  }
  P.keyboardAiming=false; P.shots++; P.rackShots++; P.shotCombo = 0; P.movesLeft--; poolMirrorFw();
  poolStatusTick(); // burn/venom/slow tick per move spent
  slog('pool-shot', { rack:P.rack, shot:P.rackShots, orb:'cue', lvl,
    aim:r3(P.aim), power:r3(P.power), count, movesLeft:P.movesLeft,
    cueMoving:Math.hypot(cue.vx-ix,cue.vy-iy)>9 });
  replayInput('pool-shot', { orb:'cue', aim:r3(P.aim), power:r3(P.power) });
  sfx('hit', def.tags.element);
  poolSyncControls(); updateHud();
  return true;
}

function poolNearestBarricade(x,y,maxD=220){
  let best=null,bd=maxD;
  for(const en of G.enemies){ if(en.dead)continue; const d=Math.hypot(en.x-x,en.y-y);
    if(d<bd){bd=d;best=en;} }
  return best;
}
function poolSpawnMiniRackBall(from, id){
  const P=G.pool; if(P.rackBalls.filter(b=>!b.dead).length>=18) return null;
  const def=findDef(id||from.def.id), lvl=1, mods=orbLevelMods(def,lvl,null);
  const b={isRackBall:true,mini:true,deckIndex:-1,def,lvl,mods,
    x:from.x+rand(-18,18),y:from.y+rand(-18,18),vx:rand(-70,70),vy:rand(-70,70),
    r:11,value:Math.max(4,Math.round(poolBallValue(def,1)*0.55)),hitsLeft:99,crit:false,
    trail:[],hitCd:{},wallBounces:0,splitDone:true,dead:false,pocketed:false,
    respawned:true,triggerCd:0.4,spawnX:from.spawnX,spawnY:from.spawnY};
  P.rackBalls.push(b); glyphPop(b.x,b.y,def.tags.element,'✦'); return b;
}
function poolTriggerRackBall(ball, trigger, pocket){
  // ultrapool grammar in sigsegv terms: rack balls carry triggers.
  // spawn = racked/summoned, hit = struck/contact, pocket = sunk.
  if(!ball || ball.dead && trigger!=='pocket') return;
  const P=G.pool, def=ball.def, el=def.tags.element;
  const adj=poolAdjacency().perIndex[ball.deckIndex]||1;
  const base=ball.value*adj;
  slog('pool-trigger',{trigger,id:def.id,element:el,pocket:pocket?.id||null,rack:P.rack});
  if(trigger==='spawn'){
    if(el==='wood') poolGainXp(1);
    else if(el==='holy'||el==='shield') poolScore(base*0.5,ball.x,ball.y-ball.r-10,'spawn ward');
    else if(el==='metal') poolPayFrac(0.6,ball.x,ball.y-ball.r-10,'spawn mint');
    else if(el==='void'){ const ids=POOL_POCKETS.map(x=>x.id); const id=choice(ids);
      P.pocketBonus[id]=(P.pocketBonus[id]||0)+1;
      addText(ball.x,ball.y-ball.r-12,`∅ pocket ${id} +1 mult`,elColor('void'),false,true); }
    else if(el==='chaos'){ if(rng()<0.5) poolScore(base,ball.x,ball.y-ball.r-10,'chaos spawn');
      else poolPayFrac(1,ball.x,ball.y-ball.r-10,'chaos spawn ¤'); }
    else poolScore(base*0.3,ball.x,ball.y-ball.r-10,'spawn');
    if(def.split) poolSpawnMiniRackBall(ball);
    return;
  }
  if(trigger==='hit'){
    if(ball.triggerCd>0) return; ball.triggerCd=0.45;
    poolScore(2+base*0.12,ball.x,ball.y-ball.r-10,'on hit');
    const en=poolNearestBarricade(ball.x,ball.y,240);
    if(en) poolApplyBallEffects(ball,en,360);
    if(def.armorPerHit) poolPayFrac(def.armorPerHit/3,ball.x,ball.y-ball.r-22,'aegis ¤');
    if(def.vampirePct) poolPayFrac(base*def.vampirePct*0.08,ball.x,ball.y-ball.r-22,'vampire ¤');
    if(el==='wood') poolGainXp(1);
    if(el==='metal') poolPayFrac(0.35,ball.x,ball.y-ball.r-22,'metal ¤');
    return;
  }
  if(trigger==='pocket'){
    // pocket effect beyond score/currency (paid by caller)
    if(def.explode){ burstFx(ball.x,ball.y,el,def.aoe?.radius||70);
      for(const en of G.enemies) if(!en.dead&&Math.hypot(en.x-ball.x,en.y-ball.y)<(def.aoe?.radius||70))
        poolDamageEnemy(en,def.explode*ball.mods.effectMul,el,ball); }
    if(def.chain){ let from=ball; const hit=new Set();
      for(let i=0;i<def.chain+(S.chainBonus||0);i++){ const en=poolNearestBarricade(from.x,from.y,190);
        if(!en||hit.has(en))break; hit.add(en); arcFx(from.x,from.y,en.x,en.y,'lightning',0.4);
        poolDamageEnemy(en,base*0.8,'lightning',ball); from=en; } }
    if(def.split) for(let i=0;i<def.split;i++) poolSpawnMiniRackBall(ball);
    if(el==='shield'||def.armorPerHit){ P.movesLeft++; poolMirrorFw();
      addText(ball.x,ball.y-34,'⬡ +1 move',elColor('shield'),true,true); }
    if(el==='wood') poolGainXp(2);
    if(el==='holy') poolScore(base*0.8,ball.x,ball.y-34,'holy pocket');
    if(el==='dark'){ const en=poolNearestBarricade(ball.x,ball.y,260);
      if(en) applyCurse(en,3,ball.lvl); }
    if(el==='void'||def.tags.behavior==='ghost'){
      if(!ball.respawned){ ball.respawned=true;
        const ghost={...ball,dead:false,pocketed:false,x:ball.spawnX,y:ball.spawnY,vx:0,vy:0,
          value:Math.max(4,Math.round(ball.value*0.6)),trail:[],hitCd:{},triggerCd:0.5};
        P.rackBalls.push(ghost); addText(ghost.x,ghost.y-24,'∅ respawn',elColor('void'),true,true); } }
    if(el==='chaos'&&rng()<0.4) poolSpawnMiniRackBall(ball,choice(ORBS).id);
  }
}
function poolPocketRackBall(ball,pocket){
  if(ball.pocketed) return;
  ball.pocketed=true; ball.dead=true;
  const P=G.pool;
  const comboMul=poolComboBump(pocket.x,pocket.y,'pocket');
  const pocketMul=pocket.mult+(P.pocketBonus[pocket.id]||0);
  const adj=poolAdjacency().perIndex[ball.deckIndex]||1;
  const score=ball.value*1.35*pocketMul*comboMul*adj*(P.buffs.dmg?1.45:1);
  poolScore(score,pocket.x,pocket.y-28,`pocket ${ball.def.name} ×${pocketMul}`);
  poolPay(ball.value*0.45*pocketMul*comboMul*adj,pocket.x,pocket.y+30,'effect ball pocketed');
  poolGainXp(Math.max(1,Math.round(ball.value/10)));
  P.pocketed++;
  burst(pocket.x,pocket.y,ball.def.tags.element,16);
  glyphPop(pocket.x,pocket.y,ball.def.tags.element,'◎');
  slog('pool-pocket-ball',{id:ball.def.id,pocket:pocket.id,pocketMul,combo:P.combo,
    score:Math.round(score),rackScore:P.rackScore,target:P.scoreTarget});
  replayEvent('pool-pocket-ball',{id:ball.def.id,pocket:pocket.id});
  poolTriggerRackBall(ball,'pocket',pocket);
  sfx('zeroday');
}
function poolComboBump(x, y, why){
  const P = G.pool;
  P.combo++; P.shotCombo++; P.comboBest = Math.max(P.comboBest, P.combo);
  G.combo = P.combo; G.comboBest = Math.max(G.comboBest||0, P.combo);
  if (P.combo>=3) addText(x, y-24, `✳ combo ×${P.combo} ${why}`, '#ffd24d', P.combo>=6, true);
  // combo pay cap (oz round 37): +25% per combo step, capped at
  // 200% — combo x pocket x chain was the exploding multiplier.
  return Math.min(POOL_COMBO_PAY_CAP, 1 + Math.max(0,P.combo-1)*0.25);
}
function poolNeighborBonus(en){
  // rack placement: same-affinity neighbors still standing pay a chain bonus
  let n = 0;
  for (const o of G.enemies)
    if (o!==en && !o.dead && o.affinity===en.affinity &&
        Math.hypot(o.x-en.x,o.y-en.y)<92) n++;
  return 1 + Math.min(3,n)*0.15;
}
function poolDefeatEnemy(en, route, pocket){
  if (en.dead) return;
  en.dead = true;
  const P = G.pool;
  G.kills++;
  const comboMul = poolComboBump(en.x, en.y, route);
  const pocketMul = pocket ? pocket.mult : 1;
  const chainMul = poolNeighborBonus(en);
  const score = en.value*10*pocketMul*comboMul*chainMul;
  poolScore(score, en.x, en.y-en.r-8, route==='pocket'?`pocket ${pocket.label}`:'kill');
  // both routes pay currency (oz): pocketing a horde ball kills it and
  // pays pocket-multiplied; defeating by damage pays flat value.
  poolPay(en.value*pocketMul*comboMul*chainMul, en.x, en.y+en.r+14,
    route==='pocket'?'barricade pocketed':'barricade broken');
  if (S.absolution) poolPayFrac(0.25, en.x, en.y+en.r+26, 'absolution ¤'); // repair/kill -> currency
  poolGainXp(en.xp);
  if (route==='pocket') P.pocketed++; else P.killed++;
  burst(en.x, en.y, en.affinity, en.elite?24:12);
  glyphPop(en.x, en.y, en.affinity, route==='pocket'?'◎':'✸');
  slog('pool-defeat', { route, def:en.def.id, affinity:en.affinity,
    value:en.value, pocket:pocket?.id||null, pocketMul, combo:P.combo,
    boss:!!en.boss, elite:!!en.elite });
  replayEvent('pool-defeat', { route, def:en.def.id });
  sfx('kill');
  if (en.boss) banner(`${en.name} barricade ${route==='pocket'?'pocketed':'broken'} — bonus only, target still rules`);
}
function poolDamageEnemy(en, amount, element, ball){
  if (en.dead || amount<=0) return 0;
  let dmg = amount * (AFFINITY[element]?.[en.affinity] ?? 1);
  if (en.curseStacks) dmg *= 1 + en.curseStacks*S.curseAmp;
  if (en.affinity==='shield' && element!=='poison' && element!=='void') dmg *= 0.55;
  if (en.armor>0 && element!=='poison'){
    const absorbed = Math.min(en.armor, dmg*(element==='void'?0.5:1));
    en.armor -= absorbed; dmg -= absorbed;
  }
  dmg = Math.max(0, dmg);
  en.hp -= dmg; en.flash = 0.1;
  poolScore(dmg, null, null);
  if (settings.dmgnum && dmg>=1)
    addText(en.x+rand(-8,8), en.y-en.r, String(Math.round(dmg)), ball?.crit?'#ffd24d':'#d7e3f4', ball?.crit);
  if (en.hp<=0) poolDefeatEnemy(en, 'damage', null);
  return dmg;
}
function poolApplyBallEffects(ball, en, impactSpeed){
  const def = ball.def, e = effStats();
  const adj = poolAdjacency().per[def.id] || 1;
  const speedMul = 0.65 + clamp(impactSpeed/620,0,1.15);
  const base = def.dmg * ball.mods.dmgMul * e.dmgMul * speedMul * adj
    * (ball.crit?2:1) * (G.pool.buffs.dmg?1.45:1);
  const element = def.tags.element==='chaos'
    ? choice(Object.keys(ELEMENTS).filter(x=>x!=='chaos')) : def.tags.element;
  poolDamageEnemy(en, base, element, ball);
  if (S.vampirePct && !def.vampirePct)
    poolPayFrac(base*S.vampirePct*0.06, en.x, en.y-en.r-14, 'fang ¤');
  if (en.dead) return;
  const eff = ball.mods.effectMul;
  if (def.burnDps){ en.burn = Math.max(en.burn, def.burnTime||2); en.burnDps = Math.max(en.burnDps, def.burnDps*eff*e.burnMul); }
  if (def.venomDps){ en.venom = Math.max(en.venom, def.venomTime||3); en.venomDps = Math.max(en.venomDps, def.venomDps*eff); }
  if (def.slowPct){ en.slow = Math.max(en.slow, def.slowTime||1.5); en.slowPct = Math.max(en.slowPct, def.slowPct*eff); }
  if (hasEffect(def,'curse')) applyCurse(en, 2+Math.floor(ball.lvl/2), ball.lvl);
  if (hasEffect(def,'cleanse')){ const had = cleanseEnemy(en,true);
    if (had) addText(en.x,en.y-en.r-14,'☀ cleansed',elColor('holy')); }
  if (def.armorPerHit) poolPayFrac(def.armorPerHit*eff/3, en.x, en.y-en.r-14, 'aegis ¤'); // armor/hit -> currency
  if (def.shred) en.armor = Math.max(0, en.armor-def.shred*eff);
  if (def.vampirePct) poolPayFrac(base*def.vampirePct*eff*0.06, en.x, en.y-en.r-14, 'vampire ¤'); // armor drain -> currency
  const kb = (def.knockback||0) + (S.knockbackBonus||0);
  if (kb){
    const d = Math.hypot(en.x-ball.x,en.y-ball.y)||1;
    en.vx += (en.x-ball.x)/d*kb*eff*0.55;
    en.vy += (en.y-ball.y)/d*kb*eff*0.55;
  }
  if (def.chain){
    let from = en; const hit = new Set([en]);
    for (let i=0;i<def.chain+(S.chainBonus||0);i++){
      let best=null, bd=150;
      for (const o of G.enemies){
        if (o.dead || hit.has(o)) continue;
        const d = Math.hypot(o.x-from.x,o.y-from.y);
        if (d<bd){ bd=d; best=o; }
      }
      if (!best) break;
      arcFx(from.x,from.y,best.x,best.y,'lightning',0.4);
      poolDamageEnemy(best, base*0.55, 'lightning', ball);
      hit.add(best); from = best;
    }
  }
  if (def.explode){
    burstFx(en.x,en.y,element,def.aoe?.radius||62);
    for (const o of G.enemies)
      if (o!==en && !o.dead && Math.hypot(o.x-en.x,o.y-en.y)<(def.aoe?.radius||62))
        poolDamageEnemy(o, def.explode*eff*e.dmgMul, element, ball);
  }
  if (def.split && !ball.splitDone){
    ball.splitDone = true;
    for (let i=0;i<def.split;i++){
      const a = Math.atan2(ball.vy,ball.vx) + (i?0.55:-0.55);
      const sp = Math.hypot(ball.vx,ball.vy)*0.8;
      G.pool.balls.push({ ...ball, isCue:false, x:ball.x, y:ball.y, vx:Math.cos(a)*sp, vy:Math.sin(a)*sp,
        r:Math.max(6,ball.r*0.8), trail:[], hitCd:{}, splitDone:true });
    }
  }
}
function poolPocketCheck(body, isBall){
  const P = G.pool;
  const magnetR = (P.buffs.magnet ? 92 : 62) + (S.magnetRadius||0)*0.35; // attractor -> pocket magnetism
  for (const p of POOL_POCKETS){
    const pk = poolPocketPos(p);
    const dx = pk.x-body.x, dy = pk.y-body.y, d = Math.hypot(dx,dy);
    if (d < magnetR && d>1 && Math.hypot(body.vx,body.vy)>12){
      // pocket magnetism (feel): generous pull near the jaws
      const pull = (1-d/magnetR) * (P.buffs.magnet?980:620);
      body.vx += dx/d*pull*STEP; body.vy += dy/d*pull*STEP;
    }
    if (d < pk.r-3){
      if (body.isRackBall){
        poolPocketRackBall(body, pk);
      } else if (isBall){
        if (body.pocketed) return true;
        body.pocketed = true; body.dead = true;
        // scratch: no score/currency farm, cue simply re-spots
        slog('pool-cue-pocket', { pocket:pk.id, mult:pk.mult, orb:body.def.id });
        if (body.isCue){ P.cue = null; // scratch: cue re-spots at head spot
          addText(pk.x, pk.y-52, 'scratch — cue re-spotted', '#ff7a59', true, true); }
        glyphPop(pk.x,pk.y,body.def.tags.element,'◎');
        sfx('zeroday');
      } else {
        poolDefeatEnemy(body, 'pocket', pk);
      }
      return true;
    }
  }
  return false;
}
function poolCollide(a, b, dt){
  const dx = b.x-a.x, dy = b.y-a.y;
  const min = a.r+b.r, d2 = dx*dx+dy*dy;
  if (d2>=min*min || d2===0) return 0;
  const d = Math.sqrt(d2), nx = dx/d, ny = dy/d, overlap = min-d;
  const ma = a.mass||1, mb = b.mass||1, total = ma+mb;
  a.x -= nx*overlap*(mb/total); a.y -= ny*overlap*(mb/total);
  b.x += nx*overlap*(ma/total); b.y += ny*overlap*(ma/total);
  const rvx = b.vx-a.vx, rvy = b.vy-a.vy;
  const rel = rvx*nx + rvy*ny;
  if (rel>=0) return 0;
  const rest = POOL_PHYSICS.ballRest;
  const impulse = -(1+rest)*rel/total;
  a.vx -= impulse*mb*nx; a.vy -= impulse*mb*ny;
  b.vx += impulse*ma*nx; b.vy += impulse*ma*ny;
  return Math.abs(rel);
}
function poolUpdate(dt){
  const P = G.pool;
  if (!P || G.paused || G.levelup || G.ended) return;
  G.t += dt;
  for (const fx of G.burstsFx) fx.t += dt;
  G.burstsFx = G.burstsFx.filter(f=>f.t<f.dur);
  for (const fx of G.popsFx) fx.t += dt;
  G.popsFx = G.popsFx.filter(f=>f.t<f.dur);
  for (const p of G.particles){ p.life -= dt; if(p.x!=null && p.vx!=null){ p.x+=p.vx*dt; p.y+=p.vy*dt; } }
  G.particles = G.particles.filter(p=>p.life>0);
  for (const tx of G.texts){ tx.life -= dt; tx.y -= 24*dt; }
  G.texts = G.texts.filter(tx=>tx.life>0);
  if (P.phase!=='play') return; // continuous table: physics always live in play
  const t = poolTable();
  // substep fast balls (round 36 harder strike ~1320px/s = 22px/step
  // at 60hz would tunnel small foes/pegs): cap travel ~7px/substep.
  const maxSp = Math.max(0,...P.balls.map(b=>Math.hypot(b.vx,b.vy)),
    ...P.rackBalls.map(b=>Math.hypot(b.vx,b.vy)),
    ...G.enemies.map(e=>Math.hypot(e.vx,e.vy)));
  const sub = clamp(Math.ceil(maxSp*dt/7),1,6), sdt = dt/sub;
  for (let stepI=0; stepI<sub; stepI++) poolPhysicsStep(sdt, t);
  poolCheckTransitions(dt);
  updateHud();
}
function poolPhysicsStep(dt, t){
  const P = G.pool;
  // repulsion translation: field around the cue ball pushes foes out
  if (S.repulsionRadius && S.repulsionForce){
    const cue = poolCuePos(), R = S.repulsionRadius*0.65;
    for (const en of G.enemies){
      if (en.dead) continue;
      const dx=en.x-cue.x, dy=en.y-cue.y, d=Math.hypot(dx,dy);
      if (d>1 && d<R){
        const fall = Math.pow(1-d/R,1.5);
        en.vx += dx/d*S.repulsionForce*fall*dt*2.2;
        en.vy += dy/d*S.repulsionForce*fall*dt*2.2;
      }
    }
  }
  const bodies = [];
  for (const b of P.balls) if (!b.dead){ b.mass = POOL_MASS.ball; bodies.push(b); }
  for (const b of P.rackBalls) if (!b.dead){ b.mass = POOL_MASS.ball; bodies.push(b); if(b.triggerCd>0)b.triggerCd-=dt; }
  for (const en of G.enemies) if (!en.dead){ en.mass = en.boss?POOL_MASS.boss:en.elite?POOL_MASS.elite:POOL_MASS.foe; bodies.push(en); }
  // no spin for now (oz round 35): roadmap only — future pull-back-
  // then-push-forward, push path determines spin. core pool first.
  for (const b of [...P.balls,...P.rackBalls]){
    if (b.dead) continue;
    const sp = Math.hypot(b.vx,b.vy);
    if (sp>20 && b.def.tags.behavior==='boomerang'){
      const cue = poolCuePos();
      b.vx += (cue.x-b.x)*0.55*dt; b.vy += (cue.y-b.y)*0.55*dt;
    }
    if (sp>20 && b.def.magnet){
      for (const en of G.enemies){
        if (en.dead) continue;
        const dx=b.x-en.x, dy=b.y-en.y, d=Math.hypot(dx,dy);
        if (d>1 && d<b.def.magnet*1.4){ en.vx += dx/d*260*dt; en.vy += dy/d*260*dt; }
      }
    }
    const lastTrail = b.trail[b.trail.length-1];
    if (!lastTrail || Math.hypot(b.x-lastTrail[0],b.y-lastTrail[1])>2){
      b.trail.push([b.x,b.y]); if (b.trail.length>16) b.trail.shift(); }
  }
  for (const body of bodies){
    body.x += body.vx*dt; body.y += body.vy*dt;
    poolRollFriction(body, dt);
    // rails (pocket jaws handled by magnetism/capture first)
    const isBall = !!body.mods;
    if (!poolPocketCheck(body, isBall)){
      if (body.x < t.left+body.r){ body.x=t.left+body.r; body.vx=Math.abs(body.vx)*POOL_PHYSICS.railRest;
        if (isBall) body.wallBounces++; }
      if (body.x > t.right-body.r){ body.x=t.right-body.r; body.vx=-Math.abs(body.vx)*POOL_PHYSICS.railRest;
        if (isBall) body.wallBounces++; }
      if (body.y < t.top+body.r){ body.y=t.top+body.r; body.vy=Math.abs(body.vy)*POOL_PHYSICS.railRest;
        if (isBall) body.wallBounces++; }
      if (body.y > t.bottom-body.r){ body.y=t.bottom-body.r; body.vy=-Math.abs(body.vy)*POOL_PHYSICS.railRest;
        if (isBall) body.wallBounces++; }
    }
    if (body.flash>0) body.flash -= dt;
  }
  // pegs bounce everything; charged pegs zap the nearest horde ball
  for (const body of bodies){
    if (body.dead) continue;
    for (const pg of P.pegs){
      const dx=body.x-pg.x, dy=body.y-pg.y, min=body.r+pg.r, d=Math.hypot(dx,dy);
      if (d<min && d>0){
        body.x = pg.x+dx/d*min; body.y = pg.y+dy/d*min;
        const vn = (body.vx*dx+body.vy*dy)/d;
        if (vn<0){ body.vx -= 1.9*vn*dx/d; body.vy -= 1.9*vn*dy/d; }
        if (body.mods && vn<-30){
          pg.charge++;
          if (!pg.solid && --pg.hp<=0){
            pg.dead = true; poolPay(3, pg.x, pg.y-14, 'peg break'); poolGainXp(1);
          } else if (pg.charge>=3){
            pg.charge = 0;
            let best=null,bd=170;
            for (const en of G.enemies){ if(en.dead)continue;
              const dd=Math.hypot(en.x-pg.x,en.y-pg.y); if(dd<bd){bd=dd;best=en;} }
            if (best){ arcFx(pg.x,pg.y,best.x,best.y,'lightning',0.4);
              poolDamageEnemy(best, 16*effStats().dmgMul, 'lightning', body); }
          }
        }
      }
    }
  }
  P.pegs = P.pegs.filter(p=>!p.dead);
  // body collisions: cue->enemy damages, enemy->enemy transfers a little
  for (let i=0;i<bodies.length;i++) for (let j=i+1;j<bodies.length;j++){
    const a=bodies[i], b=bodies[j];
    if (a.dead || b.dead) continue;
    const aBall = !!a.mods, bBall = !!b.mods;
    const aRack = !!a.isRackBall, bRack = !!b.isRackBall;
    const ghost = (aRack && a.def.tags.behavior==='ghost') || (bRack && b.def.tags.behavior==='ghost');
    let impact = 0;
    if (ghost && aBall!==bBall){
      const ball=aRack?a:b, en=aRack?b:a;
      if (Math.hypot(ball.x-en.x,ball.y-en.y)<ball.r+en.r)
        impact=Math.hypot(ball.vx-en.vx,ball.vy-en.vy);
    } else impact = poolCollide(a,b,dt);
    if (impact<42) continue;
    if (aRack || bRack){
      const rack=aRack?a:b, other=aRack?b:a;
      if (aRack&&bRack){ poolTriggerRackBall(a,'hit',null); poolTriggerRackBall(b,'hit',null); }
      else {
        poolTriggerRackBall(rack,'hit',null);
        if (!other.mods) poolDamageEnemy(other, impact*0.045, rack.def.tags.element, rack);
        if (other.isCue && other.wallBounces>0)
          poolScore(other.wallBounces*10*(P.buffs.bank?2:1),rack.x,rack.y-rack.r-20,'bank');
      }
      sfx('hit',rack.def.tags.element);
    } else if (aBall !== bBall){
      const ball=aBall?a:b, en=aBall?b:a;
      poolDamageEnemy(en, impact*0.035, 'neutral', ball); // cue chips barricades
      sfx('hit','neutral');
    } else if (!aBall && !bBall && impact>170){
      poolDamageEnemy(a,impact*0.03,'neutral',null);
      poolDamageEnemy(b,impact*0.03,'neutral',null);
    }
  }
  G.enemies = G.enemies.filter(e=>!e.dead);
  P.balls = P.balls.filter(b=>!b.dead);
  P.rackBalls = P.rackBalls.filter(b=>!b.dead);
}
function poolStatusTick(){
  // burn/venom/slow tick once per move spent (strike), as they ticked
  // per move before continuous play.
  const P = G.pool;
  for (const en of [...G.enemies]){
    if (en.dead) continue;
    if (en.burn>0){ en.burn--; poolDamageEnemy(en, en.burnDps, 'fire', null); }
    if (!en.dead && en.venom>0){ en.venom--; poolDamageEnemy(en, en.venomDps, 'poison', null); }
    if (en.slow>0) en.slow--;
  }
  G.enemies = G.enemies.filter(e=>!e.dead);
  slog('pool-move-tick', { rack:P.rack, shot:P.rackShots, movesLeft:P.movesLeft,
    currency:P.currency, enemies:G.enemies.length, combo:P.combo });
}
function poolCheckTransitions(dt){
  const P=G.pool;
  if(P.phase!=='play'||G.ended) return;
  if(P.rackScore>=P.scoreTarget){
    if(P.clearTimer==null) P.clearTimer=0.9;
    P.clearTimer-=dt;
    if(P.clearTimer<=0){P.clearTimer=null;poolRackCleared();}
    return;
  }
  P.clearTimer=null;
  const calm=[...P.balls,...P.rackBalls,...G.enemies].every(o=>Math.hypot(o.vx,o.vy)<25);
  if(!calm) return;
  if(P.movesLeft<=0 || !P.rackBalls.some(b=>!b.dead)){ poolRackFailed(); return; }
  if(G.pendingLevelups>0){G.pendingLevelups--;poolOpenLevelup();}
}
function poolRackFailed(){
  const P = G.pool;
  P.fails++; P.lives--;
  const forfeited = P.escrow||0;
  P.escrow = 0; P.fracCurrency = P.rackStartFrac||0; // attempt earns nothing
  slog('pool-rack-failed', { rack:P.rack, rackScore:P.rackScore, scoreTarget:P.scoreTarget, barricadesLeft:G.enemies.length,
    lives:P.lives, fails:P.fails, currency:P.currency, escrowForfeited:forfeited });
  if (P.lives<=0){ poolEnd(false); return; }
  // retry the same rack: foes/pegs reset, moves refill, balls re-spot.
  // banked currency/xp/deck/passives kept; this attempt's escrow is
  // forfeited and rack score resets (no currency or score farm).
  // thorns/backfire translation: on-breach retribution -> retry foes
  // start pre-damaged.
  banner(`target missed (${P.rackScore}/${P.scoreTarget}) — life lost, ¤${forfeited} escrow forfeited, place rack ${P.rack} again (${P.lives} ${P.lives===1?'life':'lives'} left)`);
  sfx('hit','fire');
  P.balls = []; P.cue = null; P.cueDrag = null; P.combo = 0;
  P.rackScore = 0; P.rackShots = 0; P.clearTimer = null;
  // retry is a fresh placement (round 39): rearrange before it starts;
  // on-spawn triggers wait for confirm, like any placed rack.
  P.phase = 'place'; P.placementDrag = null; P.placementSelected = 0;
  P.adjacencyFrozen = null;
  G.enemies = poolBarricadeLayout(P.rack);
  P.rackBalls = poolRackBallLayout(P.rack); P.pocketBonus={};
  P.pegs = poolPegs(P.rack);
  poolAutoPlace();
  const pre = Math.min(0.6, (S.thorns?0.10:0) + (S.backfireDmg?0.15:0));
  if (pre) for (const en of G.enemies) en.hp = Math.max(1, Math.round(en.hp*(1-pre)));
  P.moveBonusApplied = poolMoveBonus();
  P.movesMax = poolMovesForRack(P.rack, P.rackBalls.length);
  P.movesLeft = P.movesMax;
  poolMirrorFw(); poolSyncControls(); updateHud();
}
function poolRackCleared(){
  const P = G.pool;
  const surplus=Math.max(0,P.rackScore-P.scoreTarget);
  const bonus = 8 + P.rack*3 + P.movesLeft*2 + Math.min(25,Math.floor(Math.sqrt(surplus*2)));
  const banked = P.escrow||0; P.escrow = 0;
  P.currency += banked + bonus; P.earned += banked + bonus;
  poolScore(150+P.rack*50, W/2, poolTable().top+70, 'rack clear');
  slog('pool-rack-clear', { rack:P.rack, shots:P.rackShots, rackScore:P.rackScore, scoreTarget:P.scoreTarget, surplus, bonus,
    escrowBanked:banked, currency:P.currency, score:P.score });
  banner(`rack ${P.rack} target hit ${P.rackScore}/${P.scoreTarget} — ¤${banked} escrow banked + ¤${bonus} bonus`);
  sfx('level');
  P.buffs = {}; // shop power-ups last one rack
  P.phase = 'shop'; // attempt over: later pay (snack skip) is banked, not escrow
  if (G.pendingLevelups>0){ G.pendingLevelups--; poolOpenLevelup(true); return; }
  poolOpenShop();
}
function poolPassiveOffers(n){
  // in-round level-ups are mostly passives (snacks): passive pool only,
  // prerequisites + caps honored, rarity weights read rack depth.
  const w = rarityWeights(Math.min(300,(G.pool.rack-1)*45), effStats().luck, G.pity);
  const avail = [...PASSIVES, ...ANOMALOUS, ...CURSED].filter(p=>{
    const owned = G.picks.find(x=>x.id===p.id);
    if (!owned && !requiresMet(p)) return false;
    if (owned && atLevelCap(p, owned.lvl)) return false;
    return true;
  });
  const offers = [];
  while (offers.length<n && avail.length){
    let total = avail.reduce((a,d)=>a+(w[d.rarity]||1),0), r = rng()*total, idx=0;
    for (let i=0;i<avail.length;i++){ r-=w[avail[i].rarity]||1; if(r<=0){idx=i;break;} idx=i; }
    const def = avail.splice(idx,1)[0];
    const offer = { def };
    if (def.cursePool && !G.picks.some(p=>p.id===def.id)){
      const poolCopy = def.cursePool.slice(); offer.curses = [];
      for (let i=0;i<(def.curseCount||1)&&poolCopy.length;i++)
        offer.curses.push(poolCopy.splice(Math.floor(rng()*poolCopy.length),1)[0]);
    }
    offers.push(offer);
  }
  return offers;
}
function poolOpenLevelup(thenShop){
  G.levelup = true;
  G.pool.afterLevelupShop = !!thenShop;
  $('levelup-title').textContent = `level ${G.level} — snack (passive) pick 1`;
  const offers = poolPassiveOffers(3);
  slog('pool-snack-offers', { level:G.level, options:offers.map(o=>o.def.id) });
  const box = $('cards'); box.innerHTML = '';
  for (const offer of offers){
    const btn = document.createElement('button');
    btn.className = 'card r-' + offer.def.rarity;
    btn.innerHTML = cardHtml(offer) + poolTranslationHtml(offer.def.id);
    btn.onclick = () => {
      replayInput('pool-snack-pick', { id:offer.def.id });
      const evolved = applyOffer(offer);
      if (evolved){ renderEvolution(); return; }
      poolFinishLevelup();
    };
    box.appendChild(btn);
  }
  $('btn-reroll').textContent = `↻ reroll (${G.rerolls})`;
  $('btn-reroll').disabled = G.rerolls<=0;
  $('btn-reroll').onclick = () => {
    if (G.rerolls<=0) return;
    G.rerolls--; poolOpenLevelup(G.pool.afterLevelupShop);
  };
  $('btn-skip').textContent = 'skip → +¤8';
  $('btn-skip').disabled = false;
  $('btn-skip').onclick = () => {
    poolPayRaw(8, W/2, poolTable().top+90, 'snack skip');
    slog('pool-snack-skip', { currency:G.pool.currency, escrow:G.pool.escrow||0 });
    poolFinishLevelup();
  };
  show('screen-levelup');
}
function poolFinishLevelup(){
  G.levelup = false; hideScreens();
  $('btn-reroll').onclick = doReroll; $('btn-skip').onclick = doSkip;
  if (G.pendingLevelups>0){ G.pendingLevelups--; poolOpenLevelup(G.pool.afterLevelupShop); return; }
  if (G.pool.afterLevelupShop){ G.pool.afterLevelupShop=false; poolOpenShop(); return; }
  if (G.pool.phase!=='place') G.pool.phase = 'play';
  poolSyncMoveBonus(); poolSyncControls(); updateHud();
}
function poolShopRoll(){
  const P = G.pool;
  const w = rarityWeights(Math.min(300,P.rack*45), effStats().luck, G.pity);
  const pickWeighted = list => {
    let total=list.reduce((a,d)=>a+(w[d.rarity]||1),0), r=rng()*total;
    for (const d of list){ r-=w[d.rarity]||1; if(r<=0) return d; }
    return list[list.length-1];
  };
  const orbPool = ORBS.filter(o=>!(G.fusedParents||[]).includes(o.id) && (G.orbsOwned[o.id] || requiresMet(o)));
  const items = [];
  const used = new Set();
  for (let i=0;i<3 && orbPool.length;i++){
    let def = pickWeighted(orbPool), guard=0;
    while (used.has(def.id) && guard++<12) def = pickWeighted(orbPool);
    used.add(def.id);
    const copies=P.deck.filter(id=>id===def.id).length;
    items.push({ kind:'orb', id:def.id, sold:false,
      price:Math.round(10 + (RARITY_PIPS[def.rarity]||1)*7 + copies*5 + P.rack*1.5) });
  }
  const snack = poolPassiveOffers(1)[0];
  if (snack) items.push({ kind:'snack', id:snack.def.id,
    curses:(snack.curses||[]).map(c=>c.id), sold:false,
    price:Math.round(9 + (RARITY_PIPS[snack.def.rarity]||1)*6) });
  for (let i=0;i<2;i++){
    const buff = choice(POOL_BUFFS);
    items.push({ kind:'buff', id:buff.id, sold:false, price:buff.price });
  }
  items.push({ kind:'repair', id:'repair', sold:false, price:14 });
  items.push({ kind:'armor', id:'armor', sold:false, price:10 });
  return items;
}
function poolOpenShop(){
  const P = G.pool;
  P.phase = 'shop'; P.rerollCost = 5; P.cocktailFirst = null;
  if (!P.shop) P.shop = poolShopRoll();
  slog('pool-shop-open', { rack:P.rack, currency:P.currency,
    items:P.shop.map(i=>i.kind+':'+i.id+'@'+i.price) });
  $('pool-controls').classList.add('hidden');
  poolRenderShop();
  show('screen-pool-shop');
  updateHud();
}
function poolDeckChipsHTML(clickable, compact){
  const P = G.pool, adj = poolAdjacency();
  return P.deck.map((id,i)=>{
    const d = findDef(id), lvl = G.orbsOwned[id]||1;
    // in the shop adjacency isn't set yet — placement decides it
    const a = P.phase==='shop' ? 1 : (adj.per[id]||1);
    const glyphs = (d.elements||[d.tags.element]).map(e=>ELEMENTS[e].glyph).join('⬢');
    if (compact) return `<button class="pool-chip ${i===P.selected?'selected':''}" data-pool-deck="${i}"
      ${clickable?'':'disabled'} title="${d.name} lv${lvl} · deck position ${i+1}">${glyphs} lv${lvl}</button>`;
    return `<button class="pool-chip ${i===P.selected?'selected':''}" data-pool-deck="${i}"
      ${clickable?'':'disabled'} title="deck position ${i+1}">${glyphs}
      ${d.name} lv${lvl}${a>1?` <span class="adj">adj ${pct(a)}</span>`:''}</button>`;
  }).join('');
}
function poolTranslationHtml(id){
  const tr = modeTranslation('pool', id);
  if (!tr || tr.status==='native') return '';
  return `<div class="ctags">pool ${tr.status}: ${tr.pool}</div>`;
}
function poolRenderShop(){
  const P = G.pool;
  $('pool-shop-title').textContent = `rack ${P.rack} cleared — shop`;
  $('pool-shop-status').textContent =
    `¤${P.currency} · score ${P.score} · lives ${'♥'.repeat(Math.max(0,P.lives))} · next: place your rack balls anywhere — adjacency is set by placement`;
  $('pool-shop-deck').innerHTML = poolDeckChipsHTML(true);
  $('pool-shop-deck').querySelectorAll('[data-pool-deck]').forEach(btn=>{
    btn.onclick = () => {
      const i = Number(btn.dataset.poolDeck);
      if (i>0){ [P.deck[i-1],P.deck[i]] = [P.deck[i],P.deck[i-1]];
        slog('pool-deck-reorder', { deck:P.deck.slice() }); }
      P.selected = Math.max(0,i-1);
      poolRenderShop();
    };
  });
  const box = $('pool-shop-items'); box.innerHTML = '';
  const card = (html, onclick, disabled, cls='r-common') => {
    const btn = document.createElement('button');
    btn.className = 'card '+cls; btn.innerHTML = html; btn.disabled = !!disabled;
    btn.onclick = onclick; box.appendChild(btn); return btn;
  };
  for (const item of P.shop){
    if (item.kind==='orb'){
      const d = findDef(item.id), owned = G.orbsOwned[item.id]||0;
      const full = P.deck.length>=POOL_RACK_CAP;
      card(`<div class="cname">${ELEMENTS[d.tags.element].glyph} ${d.name}${owned?` — another rack ball (lv${owned})`:' — new rack ball'}</div>
        <div class="ctags">effect ball placed in your rack · pocket/on-hit/on-spawn triggers · ${d.rarity} ${'◆'.repeat(RARITY_PIPS[d.rarity]||1)} · ${d.family?FAMILIES[d.family].name:'generic'} · ${d.tags.element} · ${d.tags.behavior}</div>
        <div>${d.desc} pocket value ${poolBallValue(d,owned||1)}.</div>${poolTranslationHtml(d.id)}
        <div class="ctags">${item.sold?'sold':full?`rack full (${POOL_RACK_CAP}) — cocktail to free a slot`:`¤${item.price}`}</div>`,
        ()=>poolBuy(item), item.sold || full || P.currency<item.price, 'r-'+d.rarity);
    } else if (item.kind==='snack'){
      const d = findDef(item.id), owned = G.picks.find(p=>p.id===item.id)?.lvl||0;
      card(`<div class="cname">🍬 ${d.name}${owned?` lv${owned}→${owned+1}`:''}</div>
        <div class="ctags">snack passive · ${d.rarity} · ${d.tags.element}</div>
        <div>${owned?levelDeltaText(d,owned+1):d.desc}</div>${poolTranslationHtml(d.id)}
        <div class="ctags">${item.sold?'sold':`¤${item.price}`}</div>`,
        ()=>poolBuy(item), item.sold || P.currency<item.price, 'r-'+d.rarity);
    } else if (item.kind==='buff'){
      const b = POOL_BUFFS.find(x=>x.id===item.id);
      card(`<div class="cname">${b.glyph} ${b.name}</div>
        <div class="ctags">power-up · next rack</div><div>${b.desc}</div>
        <div class="ctags">${item.sold?'sold':`¤${item.price}`}</div>`,
        ()=>poolBuy(item), item.sold || P.currency<item.price, 'r-rare');
    } else if (item.kind==='repair'){
      card(`<div class="cname">♥ extra life</div><div class="ctags">service</div>
        <div>+1 life (rack retry)</div><div class="ctags">${item.sold?'sold':`¤${item.price}`}</div>`,
        ()=>poolBuy(item), item.sold || P.currency<item.price, 'r-uncommon');
    } else if (item.kind==='armor'){
      card(`<div class="cname">⬢ move plate</div><div class="ctags">service</div>
        <div>+2 moves next rack</div><div class="ctags">${item.sold?'sold':`¤${item.price}`}</div>`,
        ()=>poolBuy(item), item.sold || P.currency<item.price, 'r-uncommon');
    }
  }
  // cocktail fusion service (feel borrow): fuse two balls, both effects
  // kept, each component level halved separately.
  const cocktailCost = 18;
  if (P.deck.length>=2){
    if (!P.cocktailFirst){
      card(`<div class="cname">🍸 cocktail fusion — ¤${cocktailCost}</div>
        <div class="ctags">service · halves each level separately</div>
        <div>fuse two deck balls into one: both effects kept, component levels halved (lv5+lv3 → lv3+lv2 halves), deck slot freed. pick the first ball.</div>`,
        ()=>{ P.cocktailStage='first'; poolRenderShop(); },
        P.currency<cocktailCost, 'r-epic');
    }
    if (P.cocktailStage){
      for (const id of P.deck){
        if (id===P.cocktailFirst) continue;
        const d = findDef(id), lvl = G.orbsOwned[id]||1;
        const recipe = P.cocktailFirst
          ? FUSIONS.find(f=>f.parents.includes(P.cocktailFirst)&&f.parents.includes(id)) : null;
        card(`<div class="cname">🍸 ${d.name} lv${lvl} → half lv${Math.ceil(lvl/2)}</div>
          <div class="ctags">${P.cocktailFirst?'second ingredient':'first ingredient'}${recipe?` · authored: ${recipe.name}`:''}</div>`,
          ()=>{
            if (!P.cocktailFirst){ P.cocktailFirst=id; poolRenderShop(); }
            else poolCocktail(P.cocktailFirst, id, cocktailCost);
          }, false, 'r-epic');
      }
      card(`<div class="cname">↩ cancel cocktail</div>`,
        ()=>{ P.cocktailFirst=null; P.cocktailStage=null; poolRenderShop(); }, false);
    }
  }
  $('btn-pool-reroll').textContent = `↻ reroll shop (¤${P.rerollCost})`;
  $('btn-pool-reroll').disabled = P.currency<P.rerollCost;
  $('btn-pool-next').textContent = `⬢ place rack ${P.rack+1}${(P.rack+1)%5===0?' (boss)':''}`;
}
function poolBuy(item){
  const P = G.pool;
  if (item.sold || P.currency<item.price) return false;
  P.currency -= item.price; item.sold = true;
  slog('pool-buy', { kind:item.kind, id:item.id, price:item.price, currency:P.currency });
  replayInput('pool-buy', { kind:item.kind, id:item.id });
  if (item.kind==='orb'){
    const was = G.orbsOwned[item.id]||0;
    if(!was) G.orbsOwned[item.id]=1; // unlock type; buying again adds another rack copy
    P.deck.push(item.id);
    checkSets();
  } else if (item.kind==='snack'){
    const def = findDef(item.id);
    const owned = G.picks.find(p=>p.id===item.id);
    if (owned) owned.lvl++;
    else G.picks.push({ id:item.id, lvl:1, curses:item.curses||[] });
    rebuildStats(); checkSets();
    const lvl = G.picks.find(p=>p.id===item.id).lvl;
    if (maybeEvolution(def, lvl)){
      G.pool.afterLevelupShop = true; G.levelup = true; renderEvolution(); return true;
    }
  } else if (item.kind==='buff'){
    P.buffs[item.id] = true;
  } else if (item.kind==='repair'){
    P.lives++; // firewall repair -> extra life (pool has no firewall)
  } else if (item.kind==='armor'){
    P.bonusMovesNext += 2; // armor plate -> bonus moves next rack
  }
  rebuildStats(); checkSets();
  poolRenderShop(); updateHud();
  return true;
}
function poolCocktail(aId, bId, cost){
  const P = G.pool;
  if (P.currency<cost || aId===bId) return false;
  const aLvl = G.orbsOwned[aId]||1, bLvl = G.orbsOwned[bId]||1;
  const offer = fusionOffer(aId, bId, null);
  if (!offer) return false;
  P.currency -= cost;
  const def = offer.def;
  // cocktail halves: each component level halved separately, both
  // effects kept. result level = higher half; damage blends halves.
  def.cocktailLevels = { [aId]:Math.ceil(aLvl/2), [bId]:Math.ceil(bLvl/2) };
  const aMods = orbLevelMods(findDef(aId), def.cocktailLevels[aId]);
  const bMods = orbLevelMods(findDef(bId), def.cocktailLevels[bId]);
  def.cocktailDmgMul = Math.sqrt(aMods.dmgMul*bMods.dmgMul);
  def.dmg = Math.round(def.dmg * def.cocktailDmgMul * 10)/10;
  def.desc += ` cocktail halves: ${findDef(aId).name} lv${def.cocktailLevels[aId]} + ${findDef(bId).name} lv${def.cocktailLevels[bId]}.`;
  const pos = Math.min(P.deck.indexOf(aId), P.deck.indexOf(bId));
  applyFusion(offer);
  G.orbsOwned[def.id] = Math.max(def.cocktailLevels[aId], def.cocktailLevels[bId]);
  // remove one instance of each ingredient; extra copies stay racked
  P.deck.splice(P.deck.indexOf(aId),1); P.deck.splice(P.deck.indexOf(bId),1);
  if(P.deck.includes(aId)) G.orbsOwned[aId]=aLvl;
  if(P.deck.includes(bId)) G.orbsOwned[bId]=bLvl;
  P.deck.splice(Math.max(0,pos), 0, def.id);
  P.selected = Math.max(0,pos);
  P.cocktailFirst = null; P.cocktailStage = null;
  slog('pool-cocktail', { id:def.id, parents:[aId,bId],
    halves:def.cocktailLevels, cost, currency:P.currency });
  replayInput('pool-cocktail', { parents:[aId,bId] });
  banner(`🍸 cocktail: ${def.name} (halves lv${def.cocktailLevels[aId]}+lv${def.cocktailLevels[bId]})`);
  rebuildStats(); checkSets();
  poolRenderShop(); updateHud();
  return true;
}
function poolEnd(won){
  const P = G.pool;
  G.ended = true; P.phase = 'over';
  slog('pool-end', { rack:P.rack, score:P.score, currency:P.currency,
    earned:P.earned, pocketed:P.pocketed, killed:P.killed, shots:P.shots });
  $('pool-controls').classList.add('hidden');
  $('end-title').textContent = won ? 'pool: rack cleared' : 'segmentation fault (core dumped)';
  $('crashdump').textContent =
`mode: pool (prototype)
seed: ${G.seed} · traits: ${seedTraits(G.seed).labels.join(', ')}
ending: out of lives on rack ${P.rack} (score target missed)
score: ${P.score}   shots: ${P.shots}   best combo: ×${P.comboBest}
effect balls pocketed: ${P.pocketed}   barricades broken: ${P.killed}   rack fails: ${P.fails}
currency: ¤${P.currency} held · ¤${P.earned} earned (pocketing effect balls pays)
rack: ${P.deck.map(id=>`${findDef(id).name} lv${G.orbsOwned[id]||1}`).join(' → ')}
passives: ${G.picks.map(p=>`${findDef(p.id).name} lv${p.lvl}`).join(', ')||'none'}`;
  show('screen-end'); $('hud').classList.add('hidden');
}
function poolSyncControls(){
  const P = G?.pool; if (!P) return;
  const def = poolSelectedDef();
  const placing = P.phase==='place';
  $('pool-controls').classList.toggle('placing', placing);
  $('btn-pool-auto-place').classList.toggle('hidden', !placing);
  $('btn-pool-confirm-place').classList.toggle('hidden', !placing);
  $('btn-pool-confirm-place').textContent = `▶ start rack ${P.rack}`;
  $('btn-pool-confirm-place').disabled = !placing ||
    P.rackBalls.some(b=>!b.dead && b.deckIndex>=0 && !poolPlacementValidity(b).ok);
  $('pool-status').textContent = placing
    ? (P.placementDrag && !P.placementDrag.valid
        ? `✕ ${P.placementDrag.reason}`
        : `place · adj ${pct(poolAdjacency().mul)}`)
    : `rack ${P.rack}${P.rack%5===0?' ☠':''} · score ${P.rackScore}/${P.scoreTarget} · moves ${P.movesLeft} · ¤${P.currency}${P.escrow?` (+¤${P.escrow} escrow)`:''}`;
  if (!placing){
    $('pool-deck').innerHTML = poolDeckChipsHTML(true, true);
    $('pool-deck').querySelectorAll('[data-pool-deck]').forEach(btn=>{
      btn.onclick = () => { P.selected = Number(btn.dataset.poolDeck); poolSyncControls(); };
    });
  }
  if (P.cueDrag) $('pool-status').textContent = P.cueDrag.cancel
    ? 'release to cancel' : `power ${Math.round(P.power*100)}% — release to strike`;
  $('btn-pool-strike').disabled = P.phase!=='play' || P.movesLeft<=0;
}
function poolIsAiming(){
  const P=G?.pool;
  return !!P && P.phase==='play' && ((P.cueDrag&&!P.cueDrag.cancel)||P.keyboardAiming);
}
function poolAimLine(){
  // preview (oz round 36): path to first hit, cue deflection path,
  // and the struck ball's projected path — first projected bounce,
  // pool-honest. pegs and rails reflect the cue path too.
  const P = G.pool, cue = poolCuePos(), def = poolSelectedDef();
  if (!def) return null;
  const dx = Math.cos(P.aim), dy = Math.sin(P.aim);
  const t = poolTable();
  const cueR = 11;
  let bestT = POOL_PREVIEW_LENGTH, hit = null, hitPeg = null;
  const rayCircle = (ox, oy, rr) => {
    const proj = ox*dx+oy*dy;
    if (proj<0) return null;
    const perp2 = ox*ox+oy*oy-proj*proj;
    if (perp2>rr*rr) return null;
    return proj-Math.sqrt(Math.max(0,rr*rr-perp2));
  };
  for (const en of [...G.pool.rackBalls,...G.enemies]){
    if (en.dead) continue;
    const tt = rayCircle(en.x-cue.x, en.y-cue.y, en.r+cueR);
    if (tt!=null && tt<bestT){ bestT=tt; hit=en; hitPeg=null; }
  }
  for (const pg of P.pegs){
    const tt = rayCircle(pg.x-cue.x, pg.y-cue.y, pg.r+cueR);
    if (tt!=null && tt<bestT){ bestT=tt; hit=null; hitPeg=pg; }
  }
  let railAxis = null;
  const railTX = dx>0.01?(t.right-cueR-cue.x)/dx:dx<-0.01?(t.left+cueR-cue.x)/dx:1e9;
  const railTY = dy>0.01?(t.bottom-cueR-cue.y)/dy:dy<-0.01?(t.top+cueR-cue.y)/dy:1e9;
  const railT = Math.min(railTX, railTY);
  if (railT<bestT){ bestT=railT; hit=null; hitPeg=null; railAxis = railTX<railTY?'x':'y'; }
  const gx = cue.x+dx*bestT, gy = cue.y+dy*bestT; // ghost contact center
  let deflection = null, targetPath = null;
  if (hit){
    // normal ghost->target center; target leaves along it, cue keeps
    // the tangential component (mass/restitution scaled for length)
    let nx = hit.x-gx, ny = hit.y-gy; const nd = Math.hypot(nx,ny)||1;
    nx/=nd; ny/=nd;
    const dn = dx*nx+dy*ny;
    const txv = dx-dn*nx, tyv = dy-dn*ny, tmag = Math.hypot(txv,tyv);
    const remaining=Math.max(0,POOL_PREVIEW_LENGTH-bestT);
    const targetLen = Math.min(remaining*0.62, 70 + 150*Math.max(0,dn));
    targetPath = { x:hit.x, y:hit.y, dx:nx, dy:ny, len:targetLen,
      x2:hit.x+nx*targetLen, y2:hit.y+ny*targetLen };
    if (tmag>0.04){
      const cueLen = Math.min(Math.max(0,POOL_PREVIEW_LENGTH-bestT-targetLen), 45 + 130*tmag);
      deflection = { x:gx, y:gy, dx:txv/tmag, dy:tyv/tmag, len:cueLen,
        x2:gx+txv/tmag*cueLen, y2:gy+tyv/tmag*cueLen, kind:'ball' };
    } else {
      deflection = { x:gx, y:gy, dx:0, dy:0, len:0, x2:gx, y2:gy, kind:'dead-stop' };
    }
  } else if (hitPeg){
    let nx = gx-hitPeg.x, ny = gy-hitPeg.y; const nd = Math.hypot(nx,ny)||1;
    nx/=nd; ny/=nd;
    const dn = dx*nx+dy*ny;
    const rx = dx-2*dn*nx, ry = dy-2*dn*ny;
    const len=Math.min(170,Math.max(0,POOL_PREVIEW_LENGTH-bestT));
    deflection = { x:gx, y:gy, dx:rx, dy:ry, len,
      x2:gx+rx*len, y2:gy+ry*len, kind:'peg' };
  } else if (railAxis){
    const rx = railAxis==='x'?-dx:dx, ry = railAxis==='y'?-dy:dy;
    const len=Math.min(170,Math.max(0,POOL_PREVIEW_LENGTH-bestT));
    deflection = { x:gx, y:gy, dx:rx, dy:ry, len,
      x2:gx+rx*len, y2:gy+ry*len, kind:'rail' };
  }
  return { cue, dx, dy, t:bestT, previewLength:POOL_PREVIEW_LENGTH, hit, hitPeg, railAxis,
    x:gx, y:gy, deflection, targetPath };
}
function poolTouchDiagram(){
  // ultrapool touch diagram (oz round 36): circular second
  // representation at the touch point — mini cue + stick + power
  // arc; drag close enough to cancel and it pops a red X.
  const P = G?.pool, d = P?.cueDrag;
  if (!d) return null;
  const r = 46;
  return { x:clamp(d.x,r+4,W-r-4), y:clamp(d.y,r+4,H-r-4), r,
    power:P.power, cancel:d.cancel, aim:P.aim,
    pullFrac:clamp(d.pull/POOL_FULL_PULL_PX,0,1) };
}
function poolDrawFadingLine(x,y,x2,y2,startDist,color,width){
  const len=Math.hypot(x2-x,y2-y); if(len<1)return;
  const steps=Math.max(2,Math.ceil(len/18));
  ctx.lineWidth=width; ctx.lineCap='round';
  for(let i=0;i<steps;i++){
    const a=i/steps,b=(i+1)/steps;
    ctx.globalAlpha=poolPreviewAlpha(startDist+len*(a+b)/2);
    ctx.strokeStyle=color; ctx.beginPath();
    ctx.moveTo(x+(x2-x)*a,y+(y2-y)*a); ctx.lineTo(x+(x2-x)*b,y+(y2-y)*b); ctx.stroke();
  }
  ctx.globalAlpha=1; ctx.lineCap='butt';
}
function renderPool(){
  const P = G.pool, t = poolTable(), th = currentTheme();
  // table felt + rails; top rail carries moves/lives (no firewall)
  ctx.fillStyle = 'rgba(10,26,22,0.88)';
  ctx.fillRect(t.left-14,t.top-14,t.w+28,t.h+28);
  ctx.strokeStyle = elColor('shield'); ctx.lineWidth = 4;
  ctx.strokeRect(t.left-14,t.top-14,t.w+28,t.h+28);
  ctx.fillStyle = P.movesLeft<=2 ? '#ff3b30' : elColor('shield');
  ctx.fillRect(t.left-14,t.top-18,(t.w+28)*clamp(P.movesMax?P.movesLeft/P.movesMax:1,0,1),4);
  ctx.font='bold 12px monospace'; ctx.textAlign='center';
  ctx.fillStyle = P.movesLeft<=2 ? '#ff7a59' : elColor('shield');
  ctx.fillText(`score ${P.rackScore}/${P.scoreTarget} · moves ${P.movesLeft}/${P.movesMax} · lives ${'♥'.repeat(Math.max(0,P.lives))}`, t.cx, t.top-24);
  // pockets with multipliers + magnetism radius hint
  for (const p of POOL_POCKETS){
    const pk = poolPocketPos(p);
    ctx.strokeStyle='rgba(255,210,77,0.35)'; ctx.lineWidth=1.5; ctx.setLineDash([4,6]);
    ctx.beginPath(); ctx.arc(pk.x,pk.y,P.buffs.magnet?92:62,0,7); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle='#02040a'; ctx.strokeStyle='#ffd24d'; ctx.lineWidth=3;
    ctx.beginPath(); ctx.arc(pk.x,pk.y,pk.r,0,7); ctx.fill(); ctx.stroke();
    ctx.fillStyle='#ffd24d'; ctx.font='bold 13px monospace';
    ctx.fillText(`×${pk.mult+(P.pocketBonus[pk.id]||0)}`,pk.x,pk.y+4);
  }
  // pegs
  for (const pg of P.pegs){
    ctx.fillStyle = pg.solid ? '#d7e3f4' : 'rgba(215,227,244,0.35)';
    ctx.strokeStyle='#d7e3f4'; ctx.lineWidth=2;
    ctx.beginPath(); ctx.arc(pg.x,pg.y,pg.r,0,7); ctx.fill(); ctx.stroke();
    if (pg.charge){ ctx.fillStyle='#ffe14d'; ctx.font='bold 10px monospace';
      ctx.fillText('⚡'.repeat(pg.charge),pg.x,pg.y-pg.r-4); }
  }
  // placement phase (round 39): drag rack balls anywhere. adjacency
  // links + % update live; invalid spots get a red X + reason (shape
  // + label, not color alone); cue home spot is marked reserved.
  if (P.phase==='place'){
    ctx.strokeStyle='rgba(159,232,193,0.55)'; ctx.lineWidth=2; ctx.setLineDash([7,7]);
    ctx.strokeRect(t.left+3,t.top+3,t.w-6,t.h-6); ctx.setLineDash([]);
    const adj = poolAdjacency();
    for (const link of adj.links){
      ctx.strokeStyle='rgba(255,210,77,0.8)'; ctx.lineWidth=2.5; ctx.setLineDash([5,5]);
      ctx.beginPath(); ctx.moveTo(link.a.x,link.a.y); ctx.lineTo(link.b.x,link.b.y); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle='#ffd24d'; ctx.font='bold 11px monospace';
      ctx.fillText(pct(link.mul),(link.a.x+link.b.x)/2,(link.a.y+link.b.y)/2-6);
    }
    const cueHome = poolCueHome();
    ctx.strokeStyle='rgba(255,255,255,0.65)'; ctx.lineWidth=2; ctx.setLineDash([4,5]);
    ctx.beginPath(); ctx.arc(cueHome.x,cueHome.y,15,0,7); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle='rgba(255,255,255,0.8)'; ctx.font='bold 10px monospace';
    ctx.fillText('cue',cueHome.x,cueHome.y+28);
    ctx.fillStyle='#9fe8c1'; ctx.font='bold 14px monospace';
    ctx.fillText(`drag balls anywhere · adjacency ${pct(adj.mul)}`,t.cx,t.top+26);
    ctx.font='bold 11px monospace'; ctx.fillStyle='#d7e3f4';
    ctx.fillText(`score ${P.scoreTarget} in ${P.movesMax} moves when you start`,t.cx,t.top+44);
    const sel = P.rackBalls.find(b=>b.deckIndex===P.placementSelected && !b.dead);
    if (sel){
      ctx.strokeStyle='#ffffff'; ctx.lineWidth=3;
      ctx.beginPath(); ctx.arc(sel.x,sel.y,sel.r+7,0,7); ctx.stroke();
    }
    const drag = P.placementDrag;
    if (drag){
      // label above the finger so the dragged ball stays readable
      ctx.fillStyle='#ffd24d'; ctx.font='bold 13px monospace';
      ctx.fillText(`${drag.ball.def.name} · adj ${pct(adj.mul)}`,
        drag.ball.x, drag.ball.y-drag.ball.r-34);
    }
    if (drag && !drag.valid){
      const b=drag.ball, k=b.r*0.75;
      ctx.strokeStyle='#ff3b30'; ctx.lineWidth=6; ctx.lineCap='round';
      ctx.beginPath();
      ctx.moveTo(b.x-k,b.y-k); ctx.lineTo(b.x+k,b.y+k);
      ctx.moveTo(b.x+k,b.y-k); ctx.lineTo(b.x-k,b.y+k);
      ctx.stroke(); ctx.lineCap='butt';
      ctx.fillStyle='#ff7a59'; ctx.font='bold 12px monospace';
      ctx.fillText(`✕ ${drag.reason}`,b.x,b.y-b.r-16);
    }
  }
  // aim line + ghost + deflection (generous, Ultrapool feel)
  if (P.phase==='play' && (poolIsAiming() || P.cueDrag)){
    const aim = poolIsAiming() ? poolAimLine() : {cue:poolCuePos(),dx:Math.cos(P.aim),dy:Math.sin(P.aim)};
    if (aim){
      if(poolIsAiming()){
        poolDrawFadingLine(aim.cue.x,aim.cue.y,aim.x,aim.y,0,'#ffffff',2.5);
        ctx.globalAlpha=poolPreviewAlpha(aim.t);
        ctx.strokeStyle='#ffd24d'; ctx.lineWidth=2;
        ctx.beginPath(); ctx.arc(aim.x,aim.y,11,0,7); ctx.stroke(); ctx.globalAlpha=1;
      }
      // struck ball's projected path (element color, arrowhead)
      if (aim.targetPath){
        const tp = aim.targetPath;
        const hitColor=aim.hit.isRackBall?elColor(aim.hit.def.tags.element):elColor(aim.hit.affinity);
        poolDrawFadingLine(tp.x,tp.y,tp.x2,tp.y2,aim.t,hitColor,3);
        ctx.globalAlpha=poolPreviewAlpha(aim.t+tp.len); ctx.fillStyle=hitColor;
        ctx.beginPath();
        ctx.moveTo(tp.x2+tp.dx*9,tp.y2+tp.dy*9);
        ctx.lineTo(tp.x2-tp.dy*6,tp.y2+tp.dx*6);
        ctx.lineTo(tp.x2+tp.dy*6,tp.y2-tp.dx*6);
        ctx.closePath(); ctx.fill(); ctx.globalAlpha=1;
        ctx.fillStyle='#ffd24d'; ctx.font='bold 11px monospace';
        ctx.fillText(aim.hit.isRackBall?`${aim.hit.def.name} ${aim.hit.value} pts`:`barricade ¤${aim.hit.value}`,aim.hit.x,aim.hit.y-aim.hit.r-18);
      }
      // cue deflection after first contact (white) / dead-stop marker
      if (aim.deflection){
        const df = aim.deflection;
        if (df.len>0){
          poolDrawFadingLine(df.x,df.y,df.x2,df.y2,aim.t+(aim.targetPath?.len||0),'#ffffff',2.5);
          ctx.globalAlpha=poolPreviewAlpha(aim.t+df.len); ctx.fillStyle='#fff';
          ctx.beginPath();
          ctx.moveTo(df.x2+df.dx*8,df.y2+df.dy*8);
          ctx.lineTo(df.x2-df.dy*5,df.y2+df.dx*5);
          ctx.lineTo(df.x2+df.dy*5,df.y2-df.dx*5);
          ctx.closePath(); ctx.fill(); ctx.globalAlpha=1;
        } else {
          ctx.strokeStyle='#ffd24d'; ctx.lineWidth=2;
          ctx.beginPath(); ctx.arc(df.x,df.y,5,0,7); ctx.stroke();
        }
      }
      // cue preview disc only before first strike / after a scratch;
      // a live cue ball renders itself, moving or stopped
      if (!poolLiveCue() && poolIsAiming()){
        ctx.fillStyle='#fff'; ctx.strokeStyle='#0a0e14'; ctx.lineWidth=2;
        ctx.beginPath(); ctx.arc(aim.cue.x,aim.cue.y,11,0,7); ctx.fill(); ctx.stroke();
      }
      if (P.cueDrag){
        // superimposed cue stick: behind the cue ball, pulls back with drag
        const d = P.cueDrag, pull = clamp(d.pull,0,POOL_FULL_PULL_PX);
        const bx = -aim.dx, by = -aim.dy; // behind the ball
        const px2 = -by, py2 = bx;
        const tipGap = 16 + pull*0.55, len = 190;
        const tipX = aim.cue.x+bx*tipGap, tipY = aim.cue.y+by*tipGap;
        const buttX = tipX+bx*len, buttY = tipY+by*len;
        ctx.globalAlpha = d.cancel ? 0.35 : 0.95;
        ctx.fillStyle = '#d9a05b'; ctx.strokeStyle = '#5a3a17'; ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(tipX+px2*2.5, tipY+py2*2.5);
        ctx.lineTo(buttX+px2*7, buttY+py2*7);
        ctx.lineTo(buttX-px2*7, buttY-py2*7);
        ctx.lineTo(tipX-px2*2.5, tipY-py2*2.5);
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#59d8ff'; // chalk tip
        ctx.beginPath(); ctx.arc(tipX,tipY,3.5,0,7); ctx.fill();
        ctx.globalAlpha = 1;
        ctx.fillStyle = d.cancel ? '#ff7a59' : '#ffd24d';
        ctx.font = 'bold 14px monospace';
        ctx.fillText(d.cancel ? 'release to cancel' : `power ${Math.round(P.power*100)}%`,
          aim.cue.x, aim.cue.y-26);
        // touch diagram: second representation at the finger
        const td = poolTouchDiagram();
        if (td){
          ctx.fillStyle='rgba(5,10,16,0.82)';
          ctx.strokeStyle=td.cancel?'#ff3b30':'#ffd24d'; ctx.lineWidth=3;
          ctx.beginPath(); ctx.arc(td.x,td.y,td.r,0,7); ctx.fill(); ctx.stroke();
          if (td.cancel){
            // red X = release cancels (shape + color, not color alone)
            ctx.strokeStyle='#ff3b30'; ctx.lineWidth=7; ctx.lineCap='round';
            const k=td.r*0.42;
            ctx.beginPath();
            ctx.moveTo(td.x-k,td.y-k); ctx.lineTo(td.x+k,td.y+k);
            ctx.moveTo(td.x+k,td.y-k); ctx.lineTo(td.x-k,td.y+k);
            ctx.stroke(); ctx.lineCap='butt';
            ctx.fillStyle='#ff7a59'; ctx.font='bold 11px monospace';
            ctx.fillText('✕ cancel',td.x,td.y+td.r+16);
          } else {
            // power arc + mini cue ball + mini stick pulled back
            ctx.strokeStyle='#ffd24d'; ctx.lineWidth=5;
            ctx.beginPath();
            ctx.arc(td.x,td.y,td.r-5,-Math.PI/2,-Math.PI/2+Math.PI*2*td.power);
            ctx.stroke();
            const adx=Math.cos(td.aim), ady=Math.sin(td.aim);
            const gap=12+td.pullFrac*16;
            ctx.strokeStyle='#d9a05b'; ctx.lineWidth=5; ctx.lineCap='round';
            ctx.beginPath();
            ctx.moveTo(td.x-adx*gap,td.y-ady*gap);
            ctx.lineTo(td.x-adx*(gap+26),td.y-ady*(gap+26));
            ctx.stroke(); ctx.lineCap='butt';
            ctx.fillStyle='#fff'; ctx.strokeStyle='#0a0e14'; ctx.lineWidth=2;
            ctx.beginPath(); ctx.arc(td.x,td.y,9,0,7); ctx.fill(); ctx.stroke();
            ctx.strokeStyle='#9fe8c1'; ctx.lineWidth=3;
            ctx.beginPath();
            ctx.moveTo(td.x+adx*13,td.y+ady*13);
            ctx.lineTo(td.x+adx*30,td.y+ady*30);
            ctx.stroke();
            ctx.fillStyle='#ffd24d'; ctx.font='bold 12px monospace';
            ctx.fillText(`${Math.round(td.power*100)}%`,td.x,td.y+td.r+16);
          }
        }
      }
    }
  }
  // barricades: shape by type, glyph+bonus, hp arc, status badges
  for (const en of G.enemies){
    if (en.dead) continue;
    const col = elColor(en.affinity);
    drawShape(en.def.shape||'blob', en.x, en.y, en.r,
      en.flash>0?'#ffffff':col, en.boss?'#ffd24d':'#0a0e14');
    if (en.boss){ ctx.strokeStyle='#ffd24d'; ctx.lineWidth=3;
      ctx.beginPath(); ctx.arc(en.x,en.y,en.r+6,0,7); ctx.stroke(); }
    ctx.fillStyle='#0a0e14'; ctx.font=`bold ${Math.max(11,en.r)}px monospace`;
    ctx.fillText(elGlyph(en.affinity),en.x,en.y+4);
    ctx.strokeStyle='#9fe8c1'; ctx.lineWidth=3;
    ctx.beginPath(); ctx.arc(en.x,en.y,en.r+3,-Math.PI/2,
      -Math.PI/2+Math.PI*2*clamp(en.hp/en.maxHp,0,1)); ctx.stroke();
    ctx.fillStyle='#ffd24d'; ctx.font='bold 10px monospace';
    ctx.fillText(`▦ ¤${en.value}`,en.x,en.y+en.r+13);
    const badges = [en.burn>0?'🜂':'',en.venom>0?'☠':'',en.slow>0?'❄':'',
      en.curseStacks?`☾×${en.curseStacks}`:'',en.armor>0?'⬡':''].filter(Boolean).join(' ');
    if (badges){ ctx.fillStyle='#fff'; ctx.font='bold 11px monospace';
      ctx.fillText(badges,en.x,en.y-en.r-8); }
    if (en.name){ ctx.fillStyle='#ffd24d'; ctx.font='bold 12px monospace';
      ctx.fillText(en.name,en.x,en.y-en.r-22); }
  }
  // rack effect balls: the objective. value + trigger glyphs visible.
  for (const b of P.rackBalls){
    if(b.dead) continue;
    ctx.strokeStyle=elColor(b.def.tags.element); ctx.globalAlpha=0.5; ctx.lineWidth=2;
    ctx.beginPath(); b.trail.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y)); ctx.stroke(); ctx.globalAlpha=1;
    const els=b.def.elements||[b.def.tags.element];
    drawShape(ELEMENTS[els[0]].shape,b.x,b.y,b.r,elColor(els[0]),'#fff');
    ctx.strokeStyle='#ffd24d'; ctx.lineWidth=2;
    ctx.beginPath(); ctx.arc(b.x,b.y,b.r+3,0,7); ctx.stroke();
    ctx.fillStyle='#0a0e14'; ctx.font='bold 12px monospace';
    ctx.fillText(els.map(e=>elGlyph(e)).join(''),b.x,b.y+4);
    ctx.fillStyle='#ffd24d'; ctx.font='bold 10px monospace';
    ctx.fillText(P.phase==='place' ? `${b.def.name} ${b.value}` : `${b.value}`,b.x,b.y+b.r+13);
  }
  // cue volley balls + trails
  for (const b of P.balls){
    if (b.dead) continue;
    ctx.strokeStyle=elColor(b.def.tags.element); ctx.globalAlpha=0.55; ctx.lineWidth=2;
    ctx.beginPath();
    b.trail.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
    ctx.stroke(); ctx.globalAlpha=1;
    const els = b.def.elements||[b.def.tags.element];
    if(b.isCue){ctx.fillStyle='#fff';ctx.strokeStyle='#0a0e14';ctx.lineWidth=2;ctx.beginPath();ctx.arc(b.x,b.y,11,0,7);ctx.fill();ctx.stroke();}
    else {drawShape(ELEMENTS[els[0]].shape,b.x,b.y,b.r,elColor(els[0]),'#fff');
    ctx.fillStyle='#0a0e14'; ctx.font='bold 11px monospace';
    ctx.fillText(els.map(e=>elGlyph(e)).join(''),b.x,b.y+4);}
  }
  // fx + texts
  for (const p of G.particles){
    if (p.kind==='arc'){
      ctx.strokeStyle=elColor(p.element); ctx.globalAlpha=clamp(p.life/p.max,0,1);
      ctx.lineWidth=2.5; ctx.beginPath(); ctx.moveTo(p.x,p.y);
      ctx.lineTo((p.x+p.tx)/2+(eHash(p.x+p.y)-0.5)*22,(p.y+p.ty)/2+(eHash(p.y)-0.5)*22);
      ctx.lineTo(p.tx,p.ty); ctx.stroke(); ctx.globalAlpha=1;
    } else if (p.kind==='spark'){
      ctx.fillStyle=elColor(p.element); ctx.globalAlpha=clamp(p.life/p.max,0,1);
      ctx.fillRect(p.x-2,p.y-2,4,4); ctx.globalAlpha=1;
    }
  }
  for (const fx of G.burstsFx){
    const k = clamp(fx.t/fx.dur,0,1), r = settings.reduced?fx.r:fx.r*Math.min(1,k*3);
    ctx.strokeStyle=elColor(fx.element); ctx.globalAlpha=1-k; ctx.lineWidth=3;
    ctx.beginPath(); ctx.arc(fx.x,fx.y,r,0,7); ctx.stroke(); ctx.globalAlpha=1;
  }
  for (const fx of G.popsFx){
    const k = clamp(fx.t/fx.dur,0,1);
    ctx.fillStyle=elColor(fx.element); ctx.globalAlpha=1-k;
    ctx.font='bold 22px monospace'; ctx.fillText(fx.glyph,fx.x,fx.y-k*18);
    ctx.globalAlpha=1;
  }
  for (const tx of G.texts){
    ctx.globalAlpha=clamp(tx.life/0.8,0,1);
    ctx.fillStyle=tx.color; ctx.font=`bold ${tx.big?17:13}px monospace`;
    ctx.lineWidth=3; ctx.strokeStyle='rgba(5,8,13,0.9)';
    ctx.strokeText(tx.str,tx.x,tx.y); ctx.fillText(tx.str,tx.x,tx.y);
    ctx.globalAlpha=1;
  }
  if (P.combo>=3){
    ctx.fillStyle='#ffd24d'; ctx.font='bold 24px monospace';
    ctx.fillText(`✳ ×${P.combo} combo`,t.cx,t.top+34);
  }
}


// ---------- ui ----------
const SCREENS = ['screen-start','screen-levelup','screen-pause','screen-end','screen-codex','screen-settings','screen-tuning','screen-replay','screen-pool-shop'];
let backTo = 'screen-start';
function show(id){
  for (const s of SCREENS) $(s).classList.toggle('hidden', s!==id);
  if (id) backTo = id==='screen-settings'||id==='screen-codex'||id==='screen-tuning' ? backTo : id;
}
function hideScreens(){ for (const s of SCREENS) $(s).classList.add('hidden'); }
function updateHud(){
  if (RESIM || !G) return;
  if (G.mode==='pool'){
    const P=G.pool;
    $('timer').textContent = `rack ${P.rack}`;
    $('phase').textContent = P.phase==='shop' ? 'shop'
      : P.phase==='place' ? `pool · place rack ${P.rack}`
      : `pool · ${P.rackScore}/${P.scoreTarget}`;
    $('xpfill').style.width = clamp(G.xp/G.xpNext*100,0,100)+'%';
    $('xplabel').textContent = `lv ${G.level} · score ${P.score}`;
    $('fwfill').style.width = clamp(P.movesMax?P.movesLeft/P.movesMax*100:100,0,100)+'%';
    $('armorfill').style.width = '0%';
    $('fwlabel').textContent = `⬢ moves ${P.movesLeft}/${P.movesMax} · lives ${'♥'.repeat(Math.max(0,P.lives))}`;
    $('kills').textContent = `¤${P.currency} · pocketed ${P.pocketed} · barricades ${P.killed}`;
    $('families').classList.remove('hidden');
    $('families').textContent = `${P.phase==='place'?'placement':'rack'} adj ${pct(poolAdjacency().mul)}`;
    $('curses').textContent = P.combo>=3?`✳ combo ×${P.combo}`:'';
    $('setbonus').textContent = Object.keys(G.setsActive).join(' · ');
    return;
  }
  $('timer').textContent = fmtTime(G.t);
  $('phase').textContent = PHASES[G.phaseIdx].name;
  $('xpfill').style.width = clamp(G.xp/G.xpNext*100,0,100)+'%';
  $('xplabel').textContent = `lv ${G.level}`;
  $('fwfill').style.width = clamp(G.fw/G.fwMax*100,0,100)+'%';
  $('armorfill').style.width = clamp(G.armor/Math.max(1,S.armorCap)*100,0,100)+'%';
  const hit = G.lastFwHit && G.t - G.lastFwHit.t < 1.6 ? G.lastFwHit : null;
  const supp = G.t < (G.suppressUntil||0)
    ? ` · ⊘ repair -${Math.round((G.suppressMag||0)*100)}% ${Math.ceil(G.suppressUntil-G.t)}s` : '';
  $('fwlabel').textContent = `⬡ ${Math.ceil(G.fw)}/${Math.round(G.fwMax)} · armor ${Math.floor(G.armor)}${supp}${hit?` · -${Math.round(hit.amount)} ${hit.glyph}`:''}`;
  $('fwbar').classList.toggle('hit', (G.fwFlash||0) > 0);
  $('kills').textContent = `kills ${G.kills}`;
  const fams = familiesTouched();
  if (fams.size>=2){
    $('families').classList.remove('hidden');
    $('families').textContent = `families ${[...fams].map(f=>FAMILIES[f].glyph).join(' ')} ${fams.size}/${familyCap()}`;
  } else { // round 12: was only ever un-hidden, stale families from the
    // previous run showed at 0:05 of a fresh pebble-only run (oz screenshot)
    $('families').classList.add('hidden');
    $('families').textContent = '';
  }
  const curseIcons = G.picks.flatMap(p=>(p.curses||[]).map(()=>'☠'));
  // round 13 (oz): the dry-spell stat is invisible — no meter, no name in
  // the UI. sacrifice stacks stay: they're the loaded dice verb, not the stat.
  $('curses').textContent = [curseIcons.length?`curses ${curseIcons.join('')}`:'',
    G.sacrificeStacks?`⚄×${G.sacrificeStacks}`:''].filter(Boolean).join(' · ');
  $('setbonus').textContent = Object.entries(G.setsActive)
    .map(([id,tier])=>`${SET_BONUSES.find(s=>s.id===id).name.split(' (')[0]}${tier>=2?'★':''}`).join(' · ');
}
// full build view lives in the pause menu (oz round 2): the play field shows
// upgrades only through their visible effects + the orb cooldown shelf.
function scalingNote(id){
  // live current value for scaling passives (pause view; card states source)
  const e = effStats();
  switch(id){
    case 'bloodlust': return `now: +${Math.round(Math.min(S.killCap, S.killScale*G.kills/100)*100)}% damage (${G.kills} kills)`;
    case 'longgame': return `now: +${Math.round(S.timeScale*(G.t/60)*100)}% damage (${fmtTime(G.t)} survived)`;
    case 'desperation': return `now: +${Math.round(S.despScale*(1-G.fw/Math.max(1,G.fwMax))*100)}% damage (firewall ${Math.ceil(G.fw)}/${Math.round(G.fwMax)})`;
    case 'crowd': return `now: +${Math.round(Math.min(S.crowdCap, S.crowdScale*G.enemies.length)*100)}% damage (${G.enemies.length} enemies)`;
    case 'attunement': { const p=Object.values(elementPoints()).sort((a,b)=>b-a);
      return `now: statuses +${Math.round(S.attuneStatus*((p[0]||0)+(S.attuneSecond?(p[1]||0):0))*100)}% (deepest ${p[0]||0} pts)`; }
    case 'harvest': return `now: ${G.kills % (S.harvestEvery||25)}/${S.harvestEvery||25} kills to next nova`;
    case 'loadeddice': return `now: sacrifice ×${G.sacrificeStacks||0} — the house is watching`;
    case 'meditation': return `now: still ${G.stillTime.toFixed(1)}s${G.stillTime*S.meditateRate>=2?' — meditating':''}`;
    case 'attractor': return `now: magnet radius ${Math.round(S.magnetRadius)}px · pull ${pct(S.magnetPull||1)} · collect radius ${Math.round(S.collectRadius)}px`;
    case 'gc': return `now: sweep collects ${Math.round((S.gcSweepPct||0)*100)}% every ${(S.gcSweepPeriod||0).toFixed(2)}s · swept xp ${pct(S.gcValueMul||1)}`;
    case 'fortress': return `now: armor cap ${Math.round(S.armorCap)}, held ${Math.floor(G.armor)}`;
    case 'rainbow': return `now: ${Object.keys(elementPoints()).filter(k=>elementPoints()[k]>0).length} distinct elements`;
    case 'monoculture': return `now: deepest element ${Math.max(0,...Object.values(elementPoints()))} pts`;
    default: return '';
  }
}
function renderPauseBuild(){
  if (!G) return;
  const tagLine = d => [d.rarity, d.family?FAMILIES[d.family].name:'generic',
    `${ELEMENTS[d.tags.element].glyph} ${d.tags.element}`,
    d.tags.behavior, d.tags.effect, d.tags.trigger, d.tags.scaling, d.tags.defense]
    .filter(Boolean).join(' · ');
  const orbs = Object.entries(G.orbsOwned).map(([id,lvl])=>{
    const d=findDef(id);
    const m = orbLevelMods(d, lvl, G.traits?.[d.id]);
    const traitLine = (G.traits?.[d.id]||[]).map(tid=>{ const t=TRAITS.find(x=>x.id===tid);
      return t?`${t.glyph} ${t.name}`:tid; }).join(' · ');
    return `<li>${d.fusion&&d.elements?d.elements.map(e=>ELEMENTS[e].glyph).join('⬢'):ELEMENTS[d.tags.element].glyph} <b>${d.name}</b> lv${lvl}${d.fusion?` <span class="dim">(fusion of ${(d.parents||[]).map(p=>findDef(p)?.name||p).join(' + ')} — parents consumed)</span>`:''}
      <div class="dim">${tagLine(d)} · dmg ${d.dmg} at ${pct(m.dmgMul)} · cooldown ${d.cooldown}s at ${pct(m.cdMul)} · ${m.count}/fire</div>
      ${traitLine?`<div>⬆ ${traitLine}</div>`:''}
      <div>now: ${levelDeltaText(d, lvl)}</div>
      <div class="dim">${atLevelCap(d,lvl)?'MAX lv'+lvl+' (cap)':'next: '+levelDeltaText(d, lvl+1)}</div></li>`;
  }).join('') || '<li class="dim">none</li>';
  const passives = G.picks.map(pick=>{
    const d=findDef(pick.id);
    let extra = '';
    if (d.rarity==='cursed') extra = d.negatives(pick.lvl).map(n=>`<div class="curse">☠ ${n}</div>`).join('');
    if (pick.curses?.length) extra += pick.curses.map(cid=>{
      const c=(d.cursePool||[]).find(x=>x.id===cid);
      return c?`<div class="curse">☠ ${c.text}</div>`:'';
    }).join('');
    const reqLine = d.requires ? `<div class="dim">requires: ${d.requires.label} ✓</div>` : '';
    const scaleLine = scalingNote(d.id) ? `<div>${scalingNote(d.id)}</div>` : '';
    const nowLine = d.secret ? '<div>???</div>'
      : `<div>now: ${levelDeltaText(d, pick.lvl)}</div>
         <div class="dim">${atLevelCap(d,pick.lvl)?'MAX lv'+pick.lvl+' (cap)':'next: '+levelDeltaText(d, pick.lvl+1)}</div>`;
    const traitLine = (G.traits?.[d.id]||[]).map(tid=>{ const t=TRAITS.find(x=>x.id===tid);
      return t?`${t.glyph} ${t.name}`:tid; }).join(' · ');
    return `<li>${ELEMENTS[d.tags.element].glyph} <b>${d.name}</b> lv${pick.lvl}
      <div class="dim">${tagLine(d)}</div>${traitLine?`<div>⬆ ${traitLine}</div>`:''}${reqLine}${nowLine}${scaleLine}${extra}</li>`;
  }).join('') || '<li class="dim">none yet — level up and pick</li>';
  const fams = familiesTouched();
  const famLine = fams.size
    ? [...fams].map(f=>`${FAMILIES[f].glyph} ${FAMILIES[f].name}`).join(' · ') + ` (${fams.size}/${familyCap()})`
      + '<ul>' + [...fams].map(f=>`<li class="dim">${FAMILIES[f].glyph} ${FAMILIES[f].verb||''}</li>`).join('') + '</ul>'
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
  if (offer.fusion){
    const d = offer.def;
    const [pa,pb] = offer.fusion.parents.map(id=>findDef(id));
    return `<div class="cname">⬢ ${d.name}</div>
      <div class="ctags">fusion${d.authored?' · authored recipe':''} · ${d.rarity} ${'◆'.repeat(RARITY_PIPS[d.rarity]||1)} · ${d.elements.map(e=>ELEMENTS[e].glyph+' '+e).join(' / ')}</div>
      <div>${pa?.name} lv${G.orbsOwned[pa?.id]||'?'} + ${pb?.name} lv${G.orbsOwned[pb?.id]||'?'} → one orb, slot freed</div>
      <div>${d.desc}</div>
      <div class="dim">dmg ${d.dmg} · cooldown ${d.cooldown}s · effects: ${d.effects.join(', ')||'none'} · traits carry over</div>`;
  }
  if (offer.ultimate){
    const u = offer.ultimate;
    return `<div class="cname">${u.glyph} ${u.name}</div>
      <div class="ctags">ultimate · ${ultElementLabel(u)} · ${u.trigger} · <span class="pips">${'◆'.repeat(8)}</span></div>
      <div class="curse">taking this ends the run.</div>`;
  }
  const d = offer.def;
  const ownedLvl = d.kind==='orb' ? (G.orbsOwned[d.id]||0) : (G.picks.find(p=>p.id===d.id)?.lvl||0);
  const tags = [d.kind, d.rarity, d.family?FAMILIES[d.family].name:'generic',
    `${ELEMENTS[d.tags.element].glyph} ${d.tags.element}`,
    d.tags.behavior, d.aoe?`aoe:${d.aoe.mode}`:null, d.tags.effect, d.tags.trigger, d.tags.scaling, d.tags.defense].filter(Boolean).join(' · ');
  let body = '';
  if (d.requires)
    body += `<div class="ctags">requires: ${d.requires.label} ✓ in build</div>`;
  if (d.rarity==='cursed'){
    const nextLvl = ownedLvl+1;
    body = `<div>${d.desc}</div>` + body + d.negatives(nextLvl).map(n=>`<div class="curse">${n}</div>`).join('');
  } else if (ownedLvl>0){
    // duplicate: state exactly what the next level does before picking
    body += `<div class="levelup-delta">lv${ownedLvl}→${ownedLvl+1}: ${levelDeltaText(d, ownedLvl+1)}</div>`;
    if (ownedLvl+1===3 || ownedLvl+1===5)
      body += `<div class="ctags">⬆ evolution: pick 1 of 3 traits</div>`;
    if (d.kind==='orb'){
      const m = orbLevelMods(d, ownedLvl+1, G.traits?.[d.id]);
      body += `<div class="ctags">dmg ${pct(m.dmgMul)} · cooldown ${pct(m.cdMul)} · ${m.count} per fire</div>`;
    }
  } else {
    body += `<div>${d.desc}</div>`;
    if (d.kind==='orb') body += `<div class="ctags">dmg ${d.dmg} · cooldown ${d.cooldown}s</div>`;
    else if (d.levels) body += `<div class="clevels">${d.levels.slice(1).map((t,i)=>`lv${i+2}: ${t}`).join('<br>')}</div>`;
  }
  if (offer.cursesBorne)
    body += `<div class="curse">☠ no new curse — price already paid:</div>`
      + (offer.curses||[]).map(c=>`<div class="curse">☠ already borne: ${c.text.replace(/^curse: /,'')}</div>`).join('');
  else if (offer.curses) body += offer.curses.map(c=>`<div class="curse">☠ ${c.text}</div>`).join('');
  // filled pips only = rarity tier (common ◆ … anomalous ◆×7, ultimate ◆×8).
  // filled+empty totaling 6 read as "6 diamonds" and understated the ladder.
  const pips = d.rarity==='cursed' ? '☠☠☠' : '◆'.repeat(RARITY_PIPS[d.rarity]||1);
  return `<div class="cname">${ELEMENTS[d.tags.element].glyph} ${d.name}${ownedLvl?` lv${ownedLvl}→${ownedLvl+1}`:''}</div>
    <div class="ctags">${tags} · <span class="pips">${pips}</span></div>${body}`;
}
function openLevelup(){
  G.levelup = true;
  if (S.gcReroll) G.rerolls++;
  if (!RESIM) $('levelup-title').textContent = `level ${G.level} — pick 1`;
  renderOffers(rollOffers(3 + (S.offerBonus||0)));
  show('screen-levelup');
}
function renderOffers(offers){
  G.currentOffers = offers;
  slog('offers', { level:G.level, rerolls:G.rerolls, options:offers.map(o=>o.ultimate
    ? { ultimate:o.ultimate.id, trigger:o.ultimate.trigger }
    : { id:o.def.id, rarity:o.def.rarity, kind:o.def.kind,
        curses:(o.curses||[]).map(c=>c.id) }) });
  if (RESIM) return; // offers rolled identically; no DOM in resim
  const box = $('cards'); box.innerHTML = '';
  for (const offer of offers){
    const btn = document.createElement('button');
    btn.className = 'card r-' + (offer.ultimate ? 'ultimate' : offer.def.rarity);
    btn.innerHTML = cardHtml(offer);
    btn.onclick = () => {
      replayInput('pick', offer.ultimate ? { ultimate:offer.ultimate.id }
        : offer.fusion ? { fusion:offer.fusion.parents, recipe:offer.fusion.recipeId }
        : { id:offer.def.id, curses:(offer.curses||[]).map(c=>c.id) });
      if (!offer.ultimate) declineOfferedUltimates();
      const evolved = applyOffer(offer);
      if (evolved){ renderEvolution(); return; }
      G.levelup = false; hideScreens();
      if (G.pendingLevelups>0){ G.pendingLevelups--; openLevelup(); }
    };
    box.appendChild(btn);
  }
  $('btn-reroll').textContent = `↻ reroll (${G.rerolls})`;
  $('btn-reroll').disabled = G.rerolls<=0;
  $('btn-skip').textContent = S.noRepair ? 'skip (repair disabled by curse)' : 'skip → repair firewall +18%';
}
function doReroll(){
  if (G.rerolls<=0) return;
  replayInput('reroll'); slog('reroll', { left:G.rerolls-1 });
  G.rerolls--; if (S.diceReroll) G.pity += 1;
  declineOfferedUltimates(); renderOffers(rollOffers(3 + (S.offerBonus||0)));
}
function doSkip(){
  replayInput('skip'); slog('skip', { sacrificeStacks:G.sacrificeStacks||0, loadedDice:!!S.loadedDice });
  declineOfferedUltimates();
  if (S.loadedDice){ // sacrifice a pick to load the next offers
    G.sacrificeStacks = (G.sacrificeStacks||0) + 1;
    G.pity += 3; G.guaranteedRare = true;
    banner(`⚄ sacrifice ×${G.sacrificeStacks}: next offers loaded rare+`);
    if (S.diceRepair) gainFw(G.fwMax*0.10);
  }
  if (!S.noRepair) gainFw(G.fwMax*0.18);
  G.levelup = false; if (!RESIM) hideScreens();
  if (G.pendingLevelups>0){ G.pendingLevelups--; openLevelup(); }
}
$('btn-reroll').onclick = doReroll;
$('btn-skip').onclick = doSkip;
// daily seed run: same seed for everyone today (mulberry32 over date hash)
function dailySeed(){
  const d = new Date();
  const s = `${d.getFullYear()}-${d.getMonth()+1}-${d.getDate()}`;
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return { label:s, seed:h>>>0 };
}
function startDaily(){
  const { label, seed } = dailySeed();
  pendingSeed = seed;
  store.del('save');
  startGame(null);
  G.daily = label;
  if (RP){ RP.daily = label; }
  slog('daily-seed', { seed:RP.seed, label });
  banner(`daily seed: ${label}`);
}
const HINTS = [
  'drag anywhere — the launcher mirrors you. it fires itself.',
  'orbs bounce off the horde. the horde is the pegs — except when a peg lattice flies in.',
  'level up: pick 1 of 3. tags are the build.',
  'the firewall is your hp. armor eats hits first.',
  'tap to skip hints',
];
function startGame(resume){
  newRun(resume);
  G.mode = 'pachinko';
  $('pool-controls').classList.add('hidden');
  slog('run-start', { seed:RP.seed, seedTraits:seedTraits(RP.seed).labels, build:BUILD, resumed:!!resume,
    settings:Object.assign({}, settings), tuning:Object.assign({}, tuning) });
  hideScreens(); $('hud').classList.remove('hidden');
  $('btn-supernova').classList.add('hidden');
  refreshArmedButton();
  updateHud();
  banner(resume ? 'run resumed' : 'boot: hold the firewall');
  if (!resume && !store.get('hintsSeen', false)){
    G.hintIdx = 0; G.hintTimer = 3.2;
  }
}
$('btn-start').onclick = () => { initAudio(); store.del('save'); startGame(null); };
$('btn-pool').onclick = () => { initAudio(); startPool(); };
$('btn-daily').onclick = () => { initAudio(); startDaily(); };
$('btn-resume').onclick = () => startGame(loadSave());
$('btn-again').onclick = () => G?.mode==='pool' ? startPool() : startGame(null);
$('btn-end-home').onclick = () => { G=null; $('pool-controls').classList.add('hidden'); refreshStart(); show('screen-start'); };
$('btn-pause').onclick = pauseGame;
$('btn-pause-replay').onclick = () => openReplay('screen-pause');
$('btn-end-replay').onclick = () => openReplay('screen-end');
$('btn-replay-close').onclick = closeReplay;
for (const pre of ['pause','end']){
  $('btn-'+pre+'-bundle').onclick = downloadDebugBundle;
  $('btn-'+pre+'-log-json').onclick = downloadSessionLogJson;
  $('btn-'+pre+'-log-text').onclick = downloadSessionLogText;
  $('btn-'+pre+'-log-copy').onclick = copySessionLog;
}
$('btn-replay-export').onclick = downloadReplay;
$('btn-replay-play').onclick = () => {
  if (RV.mode==='resim'){
    if (!RV.playing && (G?.ended || (G?.step||0)>=(RV.data.finalStep||0)-1))
      resimSeekStep(0); // replay from top
    RV.playing = !RV.playing; syncReplayControls(); return;
  }
  const f = RP?.frames||[]; if (!f.length) return;
  if (!RV.playing && RV.t>=f[f.length-1].t-0.01) RV.t = f[0].t; // replay from top
  RV.playing = !RV.playing; syncReplayControls();
};
$('btn-replay-speed').onclick = () => {
  RV.speed = RV.speed>=4 ? 0.25 : RV.speed*2; syncReplayControls();
};
$('replay-scrub').addEventListener('input', e=>{
  RV.playing = false;
  if (RV.mode==='resim'){
    resimSeekStep((RV.data.finalStep||0) * (Number(e.target.value)/1000));
    return;
  }
  const f = RP?.frames||[]; if (!f.length) return;
  RV.t = f[0].t + (f[f.length-1].t-f[0].t) * (Number(e.target.value)/1000);
  syncReplayControls();
});
$('btn-unpause').onclick = () => { G.paused=false; replayInput('resume'); slog('resume'); hideScreens(); };
$('btn-quit').onclick = () => { saveRun(); G=null; $('hud').classList.add('hidden'); $('pool-controls').classList.add('hidden'); refreshStart(); show('screen-start'); };
function pauseGame(){
  if (!G || G.ended || G.levelup) return;
  G.paused = true; replayInput('pause'); slog('pause'); replaySnapshot(); saveRun();
  $('pause-stats').textContent = G.mode==='pool'
    ? `pool rack ${G.pool.rack} · score ${G.pool.score} · ¤${G.pool.currency} · pocketed ${G.pool.pocketed} · killed ${G.pool.killed} · seed ${G.seed} (${seedTraits(G.seed).labels.join(', ')})`
    : `${fmtTime(G.t)} · level ${G.level} · kills ${G.kills} · firewall ${Math.ceil(G.fw)}/${Math.round(G.fwMax)} · armor ${Math.floor(G.armor)} · seed ${G.seed} (${seedTraits(G.seed).labels.join(', ')})`;
  renderPauseBuild();
  show('screen-pause');
}
$('btn-supernova').onclick = () => { // legacy button, hidden; armed queue is generic now
  if (G?.supernovaArmed) startEnding(ULTIMATES.find(u=>u.id==='supernova'));
};
$('btn-ultimate').onclick = () => {
  const id = (G?.armedUltimates||[])[0] ||
    ULTIMATES.find(u=>u.trigger==='chosen' && G?.ultOffer[u.id]?.armed)?.id;
  const ult = ULTIMATES.find(u=>u.id===id);
  if (ult){ replayInput('ultimate-fire', { id:ult.id }); startEnding(ult); }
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
  const totalThings = ULTIMATES.length + SET_BONUSES.length + FUSIONS.length + (THEMES.length-1) + 1 + 1;
  const gotThings = ULTIMATES.filter(u=>codex.endings[u.id]).length
    + SET_BONUSES.filter(s=>codex.sets[s.id]).length
    + FUSIONS.filter(f=>codex.fusions[f.id]).length
    + THEMES.filter(t=>t.unlock && themeUnlocked(t.id)).length
    + (codex.secret?1:0) + (codex.universeCollapse?1:0);
  const pct = Math.round(gotThings/totalThings*100);
  const bestLines = Object.entries(codex.bestByEnding||{}).map(([k,v])=>
    `<li>${k}: ${v.score} pts · ${fmtTime(v.time)} · lv${v.level} · ${v.kills} kills</li>`).join('');
  $('codex-body').innerHTML = `
    <div><h3>codex ${pct}%</h3><div>${'▮'.repeat(Math.round(pct/5))}${'▯'.repeat(20-Math.round(pct/5))} ${gotThings}/${totalThings}</div></div>
    <div><h3>endings</h3><ul>${ult}</ul></div>
    <div><h3>best per ending</h3><ul>${bestLines||'<li class="locked">no runs yet</li>'}</ul></div>
    <div><h3>universe collapse</h3><ul><li class="${codex.universeCollapse?'':'locked'}">${codex.universeCollapse?`∅ recorded ×${codex.universeCollapse} — new game+ awaits`:'??? kill what ends runs'}</li></ul></div>
    <div><h3>set bonuses</h3><ul>${sets}</ul></div>
    <div><h3>fusions</h3><ul>${FUSIONS.map(f=>{
      const n = codex.fusions[f.id]||0;
      if (n) return `<li>⬢ <b>${f.name}</b> ×${n} — ${f.parents.map(id=>findDef(id)?.name||id).join(' + ')}</li>`;
      const known = f.parents.filter(id=>G?.orbsOwned?.[id]);
      return `<li class="locked">${known.length?known.map(id=>findDef(id)?.name).join(' + ')+' + ???':'??? + ???'}</li>`;
    }).join('')}</ul></div>
    <div><h3>cursed observations</h3><ul>${cursed}</ul></div>
    <div><h3>chaos</h3><ul><li>✳ chaos counts as every element at half points for set bonuses, and rolls its element per hit.</li></ul></div>
    <div><h3>themes</h3><ul>${THEMES.map(t=>`<li class="${themeUnlocked(t.id)?'':'locked'}">${themeUnlocked(t.id)?`${t.glyph} ${t.name}${settings.theme===t.id?' · active':''}`:'???'}</li>`).join('')}</ul></div>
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
function renderThemeSelects(){
  const sel = $('set-theme');
  sel.innerHTML = THEMES.map(t=>themeUnlocked(t.id)
    ? `<option value="${t.id}">${t.glyph} ${t.name}</option>`
    : `<option value="${t.id}" disabled>???</option>`).join('');
  sel.value = currentTheme().id;
  $('home-themes').innerHTML = THEMES.map(t=>themeUnlocked(t.id)
    ? `<button data-theme="${t.id}" class="${settings.theme===t.id?'theme-active':''}">${t.glyph} ${t.name}</button>`
    : `<button disabled class="theme-locked">???</button>`).join('');
  $('home-themes').querySelectorAll('button[data-theme]').forEach(b=>b.onclick=()=>{
    settings.theme=b.dataset.theme; applySettings(); });
}
function applySettings(){
  if (!themeUnlocked(settings.theme)) settings.theme='glitch';
  store.set('settings', settings);
  document.body.dataset.theme = currentTheme().id;
  renderThemeSelects();
  document.documentElement.style.setProperty('--cardscale', settings.textsize);
  $('set-palette').value = settings.palette;
  $('set-strength').value = settings.strength;
  $('set-strength-val').textContent = settings.strength+'%';
  $('set-reduced').checked = settings.reduced;
  $('set-shake').checked = settings.shake;
  $('set-dmgnum').checked = settings.dmgnum;
  $('set-particles').value = String(settings.particles);
  $('set-textsize').value = String(settings.textsize);
  $('set-volume').value = Math.round(settings.volume*100);
  $('set-volume-val').textContent = Math.round(settings.volume*100)+'%';
  $('set-muted').checked = settings.muted;
  if (masterGain) masterGain.gain.value = settings.muted ? 0 : settings.volume*0.5;
  $('palette-preview').innerHTML = Object.keys(ELEMENTS).map(el=>
    `<div style="background:${elColor(el)}" title="${el}">${ELEMENTS[el].glyph}</div>`).join('');
}
$('set-theme').onchange = e=>{ settings.theme=e.target.value; applySettings(); };
$('set-palette').onchange = e=>{ settings.palette=e.target.value; applySettings(); };
$('set-strength').oninput = e=>{ settings.strength=+e.target.value; applySettings(); };
$('set-reduced').onchange = e=>{ settings.reduced=e.target.checked; applySettings(); };
$('set-shake').onchange = e=>{ settings.shake=e.target.checked; applySettings(); };
$('set-dmgnum').onchange = e=>{ settings.dmgnum=e.target.checked; applySettings(); };
$('set-particles').onchange = e=>{ settings.particles=+e.target.value; applySettings(); };
$('set-textsize').onchange = e=>{ settings.textsize=+e.target.value; applySettings(); };
$('set-volume').oninput = e=>{ settings.volume=+e.target.value/100; initAudio(); applySettings(); };
$('set-muted').onchange = e=>{ settings.muted=e.target.checked; applySettings(); };

// nuke save: honest respec (round 32). two-step inline confirm, clears every
// sigsegv.* key, crashdump joke, reload to fresh state. local only — no
// server state exists.
$('btn-nuke').onclick = () => { $('nuke-confirm').classList.remove('hidden'); $('btn-nuke').disabled = true; };
$('btn-nuke-no').onclick = () => { $('nuke-confirm').classList.add('hidden'); $('btn-nuke').disabled = false; };
$('btn-nuke-yes').onclick = () => {
  const keys = [];
  try { for (let i=0;i<localStorage.length;i++){ const k=localStorage.key(i); if (k && k.startsWith('sigsegv.')) keys.push(k); } } catch(e){}
  keys.forEach(k=>{ try{ localStorage.removeItem(k); }catch(e){} });
  $('nuke-confirm').classList.add('hidden');
  const dump = $('nuke-dump');
  dump.textContent = `segmentation fault (core dumped)\ncore dumped to /dev/null\nsave nuked: ${keys.length} keys · exit code 139\nrebooting fresh…`;
  dump.classList.remove('hidden');
  setTimeout(()=>location.reload(), 1600);
};

// tuning panel: values reportable as numbers (spec §10)
function tuningDisplay(k){
  if (k==='enemyCollision') return tuning[k]?'on':'off';
  if (['orbSpeed','orbDamage','enemyHp','enemySpeed','spawnRate','xpRate','restitution'].includes(k))
    return pct(tuning[k]);
  return String(Math.round(tuning[k]*100)/100).replace(/\.0+$/,'');
}
function renderTuning(){
  const labels = { orbSpeed:'orb speed ×', orbDamage:'orb damage ×', enemyHp:'enemy hp ×',
    enemySpeed:'enemy speed ×', spawnRate:'spawn rate ×', firewallHp:'firewall hp (next run)',
    xpRate:'xp rate ×', rarityLuck:'bonus luck',
    gravity:'gravity px/s²', restitution:'bounce restitution',
    barricadeKnockback:'barricade knockback px/s', barricadeStun:'barricade stun s',
    enemyCollision:'enemy collision (prototype) — walls + push chains' };
  const ranges = { firewallHp:[60,300,10], rarityLuck:[0,20,1],
    gravity:[100,1200,10], restitution:[0.05,1,0.05],
    barricadeKnockback:[0,400,5], barricadeStun:[0,1,0.02] };
  $('tuning-body').innerHTML = Object.keys(TUNING_DEFAULTS).map(k=>{
    if (k==='enemyCollision') return `
    <label>${labels[k]} <span class="tval" id="tv-${k}">${tuning[k]?'on':'off'}</span>
      <input type="checkbox" id="t-${k}" ${tuning[k]?'checked':''}>
    </label>`;
    const [min,max,step] = ranges[k] || [0.3,2.5,0.05];
    return `
    <label>${labels[k]} <span class="tval" id="tv-${k}">${tuningDisplay(k)}</span>
      <input type="range" id="t-${k}" min="${min}" max="${max}" step="${step}"
        value="${tuning[k]}">
    </label>`; }).join('');
  for (const k of Object.keys(TUNING_DEFAULTS))
    $('t-'+k).oninput = e=>{
      tuning[k] = k==='enemyCollision' ? (e.target.checked?1:0) : +e.target.value;
      $('tv-'+k).textContent = tuningDisplay(k);
      store.set('tuning',tuning);
      // mid-run toggle is a replay input, so resim follows the A/B flip
      if (k==='enemyCollision') replayInput('tuning', { key:k, value:tuning[k] });
    };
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
function trackPointer(e, active){
  if (!G) return;
  const r = canvas.getBoundingClientRect();
  G.pointer = { x:clamp((e.clientX-r.left)/r.width,0,1),
    y:clamp((e.clientY-r.top)/r.height,0,1), active };
}
canvas.addEventListener('pointerdown', e=>{ initAudio(); trackPointer(e, true);
  if (G?.mode==='pool' && G.pool.phase==='place' && !G.levelup && !G.paused){
    canvas.setPointerCapture(e.pointerId);
    poolPlacementDragStart(G.pointer.x*W, G.pointer.y*H);
    return;
  }
  if (G?.mode==='pool' && G.pool.phase==='play' && !G.levelup && !G.paused){
    canvas.setPointerCapture(e.pointerId);
    poolCueDragStart(G.pointer.x*W, G.pointer.y*H);
    return;
  }
  if (G && G.hintIdx != null && G.t>1){ G.hintIdx=null; store.set('hintsSeen', true); banner('hints off'); }
  if (G?.ending && G.ending.t>0.8){ endRun(G.ending.ult); return; } // skip after first beat
  drag={x:e.clientX, startX:G?G.launcherX:0.5}; canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', e=>{
  if (!G) return;
  trackPointer(e, true); // finger sweep collects xp; mouse hover too
  if (G.mode==='pool'){
    if (G.pool.placementDrag) poolPlacementDragMove(G.pointer.x*W, G.pointer.y*H);
    else if (G.pool.cueDrag) poolCueDragMove(G.pointer.x*W, G.pointer.y*H);
    return;
  }
  if (drag){
    const nx = clamp(drag.startX + (e.clientX-drag.x)/W*1.6, 0.04, 0.96);
    G.launcherVX = (nx-G.launcherX)*W*8; G.launcherX = nx;
  } else if (e.pointerType==='mouse'){
    const r = canvas.getBoundingClientRect();
    const nx = clamp((e.clientX-r.left)/r.width, 0.04, 0.96);
    G.launcherVX = (nx-G.launcherX)*W*8; G.launcherX = nx;
  }
});
canvas.addEventListener('pointerup', e=>{ drag=null;
  if (G?.mode==='pool' && G.pool.placementDrag){ trackPointer(e,true);
    poolPlacementDragMove(G.pointer.x*W, G.pointer.y*H); poolPlacementDragEnd(); }
  else if (G?.mode==='pool' && G.pool.cueDrag){ trackPointer(e,true);
    poolCueDragMove(G.pointer.x*W, G.pointer.y*H); initAudio(); poolCueDragEnd(); }
  if (e.pointerType!=='mouse' && G?.pointer) G.pointer.active=false; });
canvas.addEventListener('pointercancel', ()=>{ drag=null;
  if (G?.pool?.placementDrag){
    const d=G.pool.placementDrag;
    d.ball.x=d.startX; d.ball.y=d.startY; G.pool.placementDrag=null;
    poolSyncControls();
  }
  if (G?.pool) G.pool.cueDrag = null;
  if (G?.pointer) G.pointer.active=false; });
const keys = {};
addEventListener('keydown', e=>{
  keys[e.key.toLowerCase()] = true;
  if (G?.ending && G.ending.t>0.8 && (e.key===' '||e.key==='Enter')){ endRun(G.ending.ult); return; }
  if (RV.open && e.key==='Escape'){ closeReplay(); return; }
  if (G?.mode==='pool' && G.pool.phase==='place' && !G.levelup){
    const P=G.pool;
    if (e.key===' '||e.key==='Enter'){ e.preventDefault(); poolConfirmPlacement(); return; }
    if (e.key==='Tab'){ e.preventDefault();
      P.placementSelected=(P.placementSelected+1)%Math.max(1,P.rackBalls.length);
      poolSyncControls(); return; }
    const ball=P.rackBalls.find(b=>b.deckIndex===P.placementSelected && !b.dead);
    const step=e.shiftKey?18:6;
    if (ball && e.key.startsWith('Arrow')){
      e.preventDefault();
      const t=poolTable(), sx=ball.x, sy=ball.y;
      if (e.key==='ArrowLeft') ball.x-=step;
      if (e.key==='ArrowRight') ball.x+=step;
      if (e.key==='ArrowUp') ball.y-=step;
      if (e.key==='ArrowDown') ball.y+=step;
      ball.x=clamp(ball.x,t.left+ball.r+2,t.right-ball.r-2);
      ball.y=clamp(ball.y,t.top+ball.r+2,t.bottom-ball.r-2);
      if (!poolPlacementValidity(ball).ok){ ball.x=sx; ball.y=sy; }
      else { ball.spawnX=ball.x; ball.spawnY=ball.y; }
      poolSyncControls(); updateHud(); return;
    }
  }
  if (G?.mode==='pool' && G.pool.phase==='play' && !G.levelup){
    if (e.key===' '||e.key==='Enter'){ e.preventDefault(); poolStrike(); return; }
    if (e.key==='Tab'){ e.preventDefault();
      G.pool.selected=(G.pool.selected+1)%G.pool.deck.length; poolSyncControls(); return; }
    if (e.key==='ArrowLeft'||e.key.toLowerCase()==='a'){G.pool.aim-=0.045;G.pool.keyboardAiming=true;}
    if (e.key==='ArrowRight'||e.key.toLowerCase()==='d'){G.pool.aim+=0.045;G.pool.keyboardAiming=true;}
    if (e.key==='ArrowUp'||e.key.toLowerCase()==='w'){G.pool.power=clamp(G.pool.power+0.04,0.15,1);G.pool.keyboardAiming=true;}
    if (e.key==='ArrowDown'||e.key.toLowerCase()==='s'){G.pool.power=clamp(G.pool.power-0.04,0.15,1);G.pool.keyboardAiming=true;}
    poolSyncControls();
  }
  if (e.key==='Escape' || e.key.toLowerCase()==='p') G?.paused ? $('btn-unpause').click() : pauseGame();
  if (e.key.toLowerCase()==='t') $('btn-tune').click();
});
addEventListener('keyup', e=>keys[e.key.toLowerCase()]=false);
function pollKeys(dt){
  if (!G || G.mode==='pool') return;
  let dir = 0;
  if (keys['arrowleft']||keys['a']) dir-=1;
  if (keys['arrowright']||keys['d']) dir+=1;
  if (dir){ G.launcherX = clamp(G.launcherX + dir*dt*0.85, 0.04, 0.96); G.launcherVX = dir*220; }
  else G.launcherVX *= 0.8;
}

// ---------- pool controls wiring ----------
$('btn-pool-collapse').onclick = () => {
  const bar = $('pool-controls'), collapsed = bar.classList.toggle('collapsed');
  $('btn-pool-collapse').textContent = collapsed ? '▸' : '▾';
  $('btn-pool-collapse').setAttribute('aria-expanded', String(!collapsed));
};
$('btn-pool-strike').onclick = () => { initAudio(); poolStrike(); };
$('btn-pool-auto-place').onclick = () => { if (G?.mode==='pool') poolAutoPlace(); };
$('btn-pool-confirm-place').onclick = () => { initAudio(); if (G?.mode==='pool') poolConfirmPlacement(); };
$('btn-pool-orb').onclick = () => {
  if (G?.mode!=='pool') return;
  G.pool.selected = (G.pool.selected+1)%G.pool.deck.length; poolSyncControls();
};
$('btn-pool-home').onclick = () => {
  G=null; $('hud').classList.add('hidden'); $('pool-controls').classList.add('hidden');
  refreshStart(); show('screen-start');
};
$('btn-pool-reroll').onclick = () => {
  const P=G?.pool; if (!P || P.currency<P.rerollCost) return;
  P.currency -= P.rerollCost; P.rerollCost += 4; P.shop = poolShopRoll();
  slog('pool-shop-reroll', { cost:P.rerollCost-4, currency:P.currency });
  poolRenderShop(); updateHud();
};
$('btn-pool-next').onclick = () => {
  if (G?.mode!=='pool') return;
  hideScreens(); $('pool-controls').classList.remove('hidden');
  G.pool.shop = null;
  poolNextRack();
};

// ---------- seed select / share + replay import (oz round 21) ----------
function refreshSeedUi(){
  const raw = $('seed-input').value;
  homeSeed = parseSeed(raw);
  $('seed-traits').textContent = homeSeed==null
    ? 'seeds shape spawns, offers, palette, glyphs, background, horde gait, peg bias, power-up flavor. share one: ?seed=word'
    : `seed ${homeSeed}${raw.trim() && !/^\d+$/.test(raw.trim()) ? ` ("${raw.trim()}")` : ''} · traits: ${seedTraits(homeSeed).labels.join(', ')}`;
}
function seedShareUrl(){
  const raw = $('seed-input').value.trim();
  const seed = parseSeed(raw);
  const base = location.origin + location.pathname;
  return seed==null ? base : `${base}?seed=${encodeURIComponent(raw || seed)}`;
}
$('seed-input').addEventListener('input', refreshSeedUi);
$('btn-seed-start').onclick = () => {
  initAudio();
  const seed = parseSeed($('seed-input').value);
  if (seed==null){ banner('type a seed first — number or word'); return; }
  pendingSeed = seed;
  store.del('save');
  startGame(null);
  banner(`seed ${seed}: ${seedTraits(seed).labels.join(', ')}`);
};
$('btn-seed-share').onclick = async () => {
  const url = seedShareUrl();
  const seed = parseSeed($('seed-input').value);
  const text = seed==null ? url : `sigsegv seed ${seed} (${seedTraits(seed).labels.join(', ')}): ${url}`;
  try {
    if (navigator.share){ await navigator.share({ title:'sigsegv seed', text, url }); return; }
    throw new Error('no share');
  } catch(e){
    try { await navigator.clipboard.writeText(text); banner('seed link copied'); }
    catch(e2){ banner(url); }
  }
};
function wireReplayImport(btnId){
  $(btnId).onclick = () => $('replay-file').click();
}
wireReplayImport('btn-import-replay');
wireReplayImport('btn-replay-import');
$('replay-file').addEventListener('change', async e=>{
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  try {
    const obj = JSON.parse(await file.text());
    importReplayData(obj, RV.open ? 'screen-replay' : 'screen-start');
  } catch(err){ banner('could not parse replay file'); }
});
// ?seed= share link: prefill + traits preview on home
(function(){
  const q = new URLSearchParams(location.search).get('seed');
  if (q){ $('seed-input').value = q; }
  refreshSeedUi();
})();

// ---------- boot / loop ----------
function refreshStart(){
  renderThemeSelects();
  $('btn-resume').classList.toggle('hidden', !store.get('save',null));
  $('best').textContent = codex.best
    ? `best: ${codex.best.score} pts · ${fmtTime(codex.best.time)} · ${codex.best.ending} · runs ${codex.runs}` : '';
}
// under-development pill: preview surfaces only, never canonical prod
if (!/preview/.test(location.hostname) && !/[?&]env=(preview|dev)/.test(location.search))
  $('devpill').style.display='none';
resize(); applySettings(); refreshStart(); show('screen-start');
let last = performance.now(), stepAcc = 0;
function frame(now){
  const dt = clamp((now-last)/1000, 0, 0.25); last = now;
  if (RV.open && RV.mode==='resim'){
    if (RV.playing){
      RV.acc = (RV.acc||0) + dt*RV.speed;
      let n = Math.floor(RV.acc/STEP); RV.acc -= n*STEP;
      n = Math.min(n, 240);
      while (n-->0){ if (!resimStep()){ RV.playing=false; break; } }
      RV.t = G?.t||0; syncReplayControls();
    }
  } else if (RV.open && RV.playing && RP?.frames.length){
    RV.t += dt*RV.speed;
    const t1 = RP.frames[RP.frames.length-1].t;
    if (RV.t>=t1){ RV.t=t1; RV.playing=false; }
    syncReplayControls();
  }
  if (!(RV.open && RV.mode==='resim')){
    stepAcc += dt;
    let steps = 0;
    while (stepAcc >= STEP && steps < 15){
      pollKeys(STEP); // keyboard inside fixed step (resim determinism)
      if (G) G.step=(G.step||0)+1;
      recordLauncherSample();
      update(STEP); stepAcc -= STEP; steps++;
    }
    if (steps>=15) stepAcc = 0; // tab was asleep; drop backlog, don't spiral
  }
  replayCapture(); render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// test hooks (headless verification)
window.__sigsegv = { start:()=>startGame(null), state:()=>G, stats:()=>effStats(),
  points:()=>elementPoints(), renderPauseBuild, pauseGame, offers:()=>rollOffers(3), apply:applyOffer,
  ultimates:ULTIMATES, data:{ORBS,PASSIVES,ANOMALOUS,CURSED,SECRET,ENEMIES},
  requiresMet, buildProvides, levelDeltaText, orbLevelMods, cardHtml, startEnding, declineOfferedUltimates, renderOffers, damageFirewall, logDamage, updateHud,
  endingDuration:ENDING_DURATION, statsRaw:()=>S,
  update, render, newRun, findDef, codex:()=>codex, themes:THEMES, themeUnlocked, currentTheme,
  settings:()=>settings, applySettings, endRun, store, startDaily, dailySeed, renderCodex, sfx,
  replay:()=>RP, replayExportData, replaySnapshot, replayCapture, openReplay, closeReplay, replayViewer:()=>RV, drawReplay,
  sessionLog:()=>SL, sessionLogData, sessionLogText, slog, downloadDebugBundle,
  visualCoverage:VISUAL_COVERAGE, pegPatternPoints, pegEventTick, rebuildStats, damageEnemy,
  powerups:POWERUPS, powerActive, comboKill, pegZap, repulsionFieldTick,
  seedTraits, parseSeed, stateHash, snapshotState, restoreSnapshot,
  openResim, importReplayData, resimSeekStep, resimStep, doReroll, doSkip,
  recordLauncherSample, captureCheckpoint, replayInput, openLevelup, openReplay, closeReplay, viewer:()=>RV,
  enemyCollisionStep, enemyMass, tuning:()=>tuning, dropXpOrb, xpOrbTick, collectXpOrb, magnetRadiusNow,
  gainXp, xpMultiplierNow, renderXpOrbs, saveRun, loadSave, rollOffers,
  levelCapFor, atLevelCap, offerPool, maybeEvolution, applyEvolution, renderEvolution, traits:()=>G?.traits,
  makeFusedDef, eligibleFusions, fusionOffer, applyFusion, hasEffect, snapshotState, restoreSnapshot,
  openFusionChoice, applyFusionChoice, renderFusionChoice, collectPowerup, powerupTick, applyRandomLevelups,
  startPool, poolStrike, poolUpdate, poolCheckTransitions, poolRackFailed, poolMovesForRack, poolCollide, poolTable, poolLiveCue, poolNextRack, poolOpenShop, poolBuy,
  poolCocktail, poolDefeatEnemy, poolDamageEnemy, poolPocketCheck, poolTable, poolPocketPos,
  poolAdjacency, poolAimLine, poolRackLayout, renderPool, poolSyncControls,
  poolCuePos, poolCueDragStart, poolCueDragMove, poolCueDragEnd, poolTouchDiagram,
  poolStrikeSpeed, poolPhysics:POOL_PHYSICS, poolRollFriction, pct,
  modeTranslations:MODE_TRANSLATIONS, modeTranslation, poolMass:POOL_MASS,
  poolComboBump, poolComboPayCap:POOL_COMBO_PAY_CAP, poolRackCleared,
  poolIsAiming, poolPreviewLength:POOL_PREVIEW_LENGTH, poolPreviewAlpha,
  poolBallValue, poolScoreTarget, poolPocketRackBall, poolTriggerRackBall,
  poolBarricadeLayout, poolRackBallLayout,
  poolPlacementDragStart, poolPlacementDragMove, poolPlacementDragEnd,
  poolConfirmPlacement, poolAutoPlace, poolPlacementValidity,
  poolSpatialAdjacency, poolAdjacencyRange:POOL_ADJACENCY_RANGE };
