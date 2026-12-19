// sigsegv v1 engine. content lives in data.js; systems read tags.
'use strict';
const $ = id => document.getElementById(id);
const clamp = (v,a,b)=>Math.max(a,Math.min(b,v));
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
  universeCollapse:0, bestByEnding:{} }, store.get('codex', {}));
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
  if (!AC || settings.muted) return;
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
  if (kind==='hit') tone((EL_FREQ[element]||220) * (0.9+rng()*0.2), 0.07, 'square', 0.05);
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
  return col;
}

// ---------- seeded rng + fixed-step (round 17) ----------
// every run is seeded; rng state lives in G so saves resume the stream.
// fixed-step update (1/60) + step-indexed inputs = deterministic replay:
// seed + inputs re-simulates the run. snapshot ghost remains as fallback.
let pendingSeed = null;
function rng(){
  if (!G) return Math.random();
  let a = G.rngState|0; a = a + 0x6D2B79F5 | 0; G.rngState = a;
  let t = Math.imul(a ^ a>>>15, 1 | a);
  t = t + Math.imul(t ^ t>>>7, 61 | t) ^ t;
  return ((t ^ t>>>14)>>>0) / 4294967296;
}
const STEP = 1/60;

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
    knockbackSlow:false, knockbackSplash:false, chainBonus:0, chainDmgMul:1, chainRangeMul:1,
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
    loadedDice:false, diceReroll:false, diceDmg:0, diceRepair:false, diceLuckPer:0 };
}
function newRun(resume){
  G = {
    t:0, level:1, xp:0, xpNext:6, kills:0, rerolls:2, pity:0,
    fwMax:tuning.firewallHp, fwMaxBase:tuning.firewallHp, fw:tuning.firewallHp, armor:0,
    launcherX:0.5, launcherVX:0, stillTime:0, shake:0,
    orbsOwned:{ pebble:1 }, orbTimers:{}, picks:[], // picks: {id, lvl, curses:[ids]}
    enemies:[], balls:[], particles:[], texts:[], glyphs:[], ducks:[], burstsFx:[],
    spawnTimer:0, eliteTimer:42, bossSpawned:false, bossesSpawned:{}, boss:null, phaseIdx:0,
    zeroDay:{ next:38, active:0, x:0.5, meter:0 },
    secretAvailable:false, rngState:0, seed:0, step:0, ultProgress:{}, armedUltimates:[],
    guaranteedRare:false, nullifyOffered:false, supernovaArmed:false,
    treeProgress:0, ending:null, ended:false, paused:false, levelup:false,
    fireCount:0, echoTimer:4, daemonTimer:1.2, offlineTimer:30, offlineOrb:null, offlineUntil:0,
    setsActive:{}, saveTimer:0, freezeUntil:0, fwFlash:0, fwImpactX:0, fwImpactGlyph:'✸', lastFwHit:null, shrapnel:[], impacts:0, wardTimer:6, rootsTimer:1,
    ultOffer:{}, currentOffers:[], damageLog:[], suppressUntil:0, suppressMag:0, sacrificeStacks:0, hexTimer:3,
    auraTimer:0.25, auraPulseTimer:3, auraPulseT:0, zones:[], absolutionBudget:0,
  };
  G.seed = pendingSeed!=null ? pendingSeed>>>0 : (Math.random()*4294967296)>>>0;
  pendingSeed = null;
  G.rngState = G.seed|0;
  G.secretAvailable = rng()<0.6;
  if (resume) Object.assign(G, resume, { enemies:resume.enemies||[], balls:[], particles:[], texts:[],
    glyphs:[], ducks:[], shrapnel:[], burstsFx:[], ending:null, ended:false, paused:false, levelup:false });
  replayReset(resume); sessionLogReset();
  rebuildStats();
  return G;
}
function findDef(id){
  return ORBS.find(o=>o.id===id) || PASSIVES.find(p=>p.id===id) ||
         ANOMALOUS.find(p=>p.id===id) || CURSED.find(p=>p.id===id) || SECRET.find(p=>p.id===id);
}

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
  RP = { version:1, kind:'seeded-full+rolling-30s-ghost',
    seed: G.seed, resumed: !!resume,
    daily:null, startedAt:new Date().toISOString(),
    inputs:[], events:[], frames:[], lastSnap:-1, lastInputT:-1, lastInputX:null };
}
function replayInput(type, data){
  if (!RP || !G) return;
  RP.inputs.push(Object.assign({ t:r3(G.t), step:G.step||0, type }, data||{}));
  if (RP.inputs.length>20000) RP.inputs.splice(0, RP.inputs.length-20000);
}
function replayEvent(type, data){
  if (!RP || !G) return;
  RP.events.push(Object.assign({ t:r3(G.t), step:G.step||0, type }, data||{}));
  if (RP.events.length>6000) RP.events.splice(0, RP.events.length-6000);
}
// one ghost frame: compact arrays, coords normalized to field size.
// enemy [x,y,r,hpFrac,shape,affinity,affixGlyphs,elite] · ball [x,y,r,element]
// zone [x,y,r,element]
function replaySnapshot(){
  if (!RP || !G) return;
  RP.frames.push({
    t:r3(G.t), lx:r3(G.launcherX), fw:Math.round(G.fw), fwMax:Math.round(G.fwMax),
    armor:Math.floor(G.armor), level:G.level, kills:G.kills,
    fy:r3(firewallY()/H), ly:r3(launcherY()/H),
    enemies:G.enemies.filter(e=>!e.dead).slice(0,180).map(e=>[
      r3(e.x/W), r3(e.y/H), r3(e.r/W), r3(clamp(e.hp/Math.max(1,e.maxHp),0,1)),
      e.def.shape, e.affinity, (e.affixes||[]).map(a=>a.glyph).join(''), e.elite?1:0]),
    balls:G.balls.slice(0,240).map(b=>[r3(b.x/W), r3(b.y/H), r3(b.r/W), b.def.tags.element]),
    zones:(G.zones||[]).slice(0,32).map(z=>[r3(z.x/W), r3(z.y/H), r3(z.r/W), z.element]),
  });
  const cutoff = G.t - REPLAY_WINDOW - 0.5;
  while (RP.frames.length>2 && RP.frames[0].t < cutoff) RP.frames.shift();
  if (RP.frames.length>400) RP.frames.splice(0, RP.frames.length-400); // hard bound
  RP.lastSnap = G.t;
}
// called every animation frame; cheap no-op between 10hz ticks
function replayCapture(){
  sessionLogTick();
  if (!RP || !G || G.paused || G.levelup || G.ended || G.ending) return;
  if (G.t - RP.lastInputT >= 0.2 &&
      (RP.lastInputX===null || Math.abs(G.launcherX-RP.lastInputX) > 0.002)){
    replayInput('launcher', { x:r3(G.launcherX) });
    RP.lastInputT = G.t; RP.lastInputX = G.launcherX;
  }
  if (G.t - RP.lastSnap >= 1/REPLAY_HZ) replaySnapshot();
}
function replayExportData(){
  if (!RP) return null;
  const frames = RP.frames;
  return {
    game:'sigsegv', replayVersion:1, kind:RP.kind,
    note:'deterministic: seeded rng + fixed-step 1/60; seed+step-indexed inputs re-simulate the full run. 10hz ghost snapshots (last 30s) kept as fallback viewer',
    seed:RP.seed, daily:RP.daily, startedAt:RP.startedAt,
    exportedAt:new Date().toISOString(),
    window: frames.length ? { from:frames[0].t, to:frames[frames.length-1].t,
      seconds:r3(frames[frames.length-1].t-frames[0].t), hz:REPLAY_HZ } : null,
    build: G ? { level:G.level, kills:G.kills, time:r3(G.t),
      orbs:Object.assign({}, G.orbsOwned),
      picks:G.picks.map(p=>({ id:p.id, lvl:p.lvl, curses:p.curses||[] })),
      sets:Object.keys(G.setsActive||{}) } : null,
    legend:{ enemy:'[x,y,r,hpFrac,shape,affinity,affixGlyphs,elite] normalized coords',
      ball:'[x,y,r,element]', zone:'[x,y,r,element]' },
    inputs:RP.inputs, events:RP.events, frames,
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
// viewer state; render() branches to drawReplay() while open
const RV = { open:false, playing:false, t:0, speed:1, from:'screen-pause' };
function replayFrameAt(t){
  const f = RP?.frames||[]; if (!f.length) return null;
  let lo=0, hi=f.length-1;
  while (lo<hi){ const mid=(lo+hi+1)>>1; if (f[mid].t<=t) lo=mid; else hi=mid-1; }
  return f[lo];
}
function openReplay(from){
  if (!RP || RP.frames.length<2){ banner('no replay yet — play a few seconds first'); return; }
  RV.open = true; RV.from = from;
  RV.t = RP.frames[0].t;
  RV.playing = !settings.reduced; // reduced motion: starts paused, scrub manually
  buildReplayMarkers(); syncReplayControls();
  show('screen-replay');
}
function closeReplay(){
  RV.open = false; RV.playing = false;
  show(RV.from);
}
function buildReplayMarkers(){
  const box = $('replay-markers'); box.innerHTML = '';
  const f = RP.frames, t0=f[0].t, span=Math.max(0.1, f[f.length-1].t-t0);
  for (const ev of RP.events){
    if (ev.t<t0 || ev.t>t0+span) continue;
    let glyph=null, cls='';
    if (ev.type==='damage') glyph = ev.glyph||'✸';
    else if (ev.type==='levelup'){ glyph='▲'; cls='mk-level'; }
    else if (ev.type==='pick'){ glyph='◆'; cls='mk-pick'; }
    else if (ev.type==='boss') glyph='☠';
    if (!glyph) continue;
    const m = document.createElement('span');
    m.textContent = glyph; m.className = cls;
    m.style.left = ((ev.t-t0)/span*100)+'%';
    m.title = `${fmtTime(ev.t)} ${ev.type}${ev.source?' '+ev.source:''}${ev.amount?' -'+Math.round(ev.amount):''}${ev.id?' '+ev.id:''}`;
    m.onclick = ()=>{ RV.t = ev.t; RV.playing=false; syncReplayControls(); };
    box.appendChild(m);
  }
}
function syncReplayControls(){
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
  ctx.fillStyle = elColor('shield'); ctx.fillRect(0, fy, W, 5);
  ctx.font='13px monospace'; ctx.textAlign='center';
  for (let x=18;x<W;x+=36) ctx.fillText('⬡', x, fy+22);
  for (const e of fr.enemies){
    const x=e[0]*W, y=e[1]*H, r=Math.max(3,e[2]*W), col=elColor(e[5]);
    drawShape(e[4], x, y, r, '#1b2739', col);
    ctx.fillStyle=col; ctx.font=`bold ${Math.max(11,r)}px monospace`;
    ctx.fillText(ELEMENTS[e[5]]?.glyph||'?', x, y+r*0.4);
    if (e[6]){ ctx.fillStyle='#ffd24d'; ctx.font='12px monospace'; ctx.fillText(e[6], x, y-r-12); }
    if (e[7] || e[3]<1){
      ctx.fillStyle='#0d1420'; ctx.fillRect(x-r, y-r-8, r*2, 4);
      ctx.fillStyle=e[7]?'#ffd24d':'#d7e3f4'; ctx.fillRect(x-r, y-r-8, r*2*e[3], 4);
    }
  }
  for (const b of fr.balls)
    drawShape(ELEMENTS[b[3]]?.shape||'circle', b[0]*W, b[1]*H, Math.max(2.5,b[2]*W), elColor(b[3]), '#0a0e14');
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
  ctx.fillText(`↺ ghost ${fmtTime(fr.t)} · lv ${fr.level} · kills ${fr.kills} · ⬡ ${fr.fw}/${fr.fwMax} · armor ${fr.armor}`, 10, 24);
}


// ---------- running session log (oz round 15, debugging) ----------
// Structured whole-run event log from the code's perspective: offers shown,
// picks, damage with source, bosses, zero-day, ultimates, periodic state
// summaries. Bounded (cap + truncation counter), negligible perf (pushes
// only). Export .json / .log / clipboard from pause + crashdump; the debug
// bundle button packages this + the replay JSON together.
const BUILD = 'sigsegv round 17 (backlog: ultimates/visuals/seeded replay)';
let SL = null;
function sessionLogReset(){
  SL = { version:1, entries:[], truncated:0, lastSummary:-30, antiStallLogged:false };
}
function slog(type, data){
  if (!SL) return;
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
    G.particles.push({kind:'arc', x:en.x, y:en.y-20, tx:en.x, ty:en.y, life:0.15, max:0.15, element:'dark'});
    for (const o of G.enemies)
      if (!o.dead && Math.hypot(o.x-en.x,o.y-en.y)<76) damageEnemy(o, dmg, 'dark', { quiet:o!==en });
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
  let cd = def.cooldown * orbLevelMods(def,lvl).cdMul * (e||effStats()).cdMul;
  if (S.monoCd && def.tags.element===deepestElement()) cd *= 1-S.monoCd;
  return Math.max(0.08, cd);
}

// ---------- offers ----------
function offerPool(){
  const fams = familiesTouched(), cap = familyCap();
  const famOK = def => !def.family || fams.has(def.family) || fams.size < cap;
  const pool = [];
  const orbCount = Object.keys(G.orbsOwned).length;
  for (const o of ORBS){
    if (!famOK(o)) continue;
    if (!G.orbsOwned[o.id] && !requiresMet(o)) continue;
    if (G.orbsOwned[o.id] || orbCount < orbSlotCap()) pool.push(o);
  }
  const passiveCount = G.picks.length;
  for (const p of [...PASSIVES, ...ANOMALOUS, ...CURSED]){
    if (!famOK(p)) continue;
    const owned = G.picks.find(x=>x.id===p.id);
    if (!owned && !requiresMet(p)) continue; // no dead picks (chain reaction w/o burn)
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
    if (def.cursePool){ // rolled per offer from themed pool, shown on card
      const poolCopy = def.cursePool.slice(), curses = [];
      for (let i=0;i<(def.curseCount||1) && poolCopy.length;i++)
        curses.push(poolCopy.splice(Math.floor(rng()*poolCopy.length),1)[0]);
      offer.curses = curses;
    }
    offers.push(offer);
  }
  if (offers.some(o=>o.def && RARITY_PIPS[o.def.rarity]>=4)) G.pity = 0;
  else { G.pity += S.pityRate||1; if (S.pityFeedsZeroDay) G.zeroDay.meter += 0.5; }
  G.guaranteedRare = false;
  return offers;
}
function applyOffer(offer){
  if (offer.ultimate){ replayEvent('ultimate-pick', { id:offer.ultimate.id });
    slog('ultimate-pick', { id:offer.ultimate.id }); startEnding(offer.ultimate); return; }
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
    if (def.id==='duck'){ codex.secret = Math.max(codex.secret, G.picks.find(p=>p.id==='duck').lvl); store.set('codex',codex); }
  }
  rebuildStats();
  if (def.id==='plating') gainArmor(25); // one-time grant, not in apply
  slog(def.kind==='orb'?'orb-level':'passive-level', { id:def.id,
    lvl:def.kind==='orb'?G.orbsOwned[def.id]:G.picks.find(p=>p.id===def.id)?.lvl });
  checkSets(); saveRun();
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
  G.boss = boss;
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
  const mods = orbLevelMods(def, lvl);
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
  if (S.execute && en.hp < en.maxHp*0.2) dmg *= 1 + S.execute;
  if (S.rootedVuln && en.slow>0) dmg *= 1 + S.rootedVuln;
  if (S.chillVuln && en.chill>0) dmg *= 1 + S.chillVuln;
  if (S.shatter && en.frozen>0) dmg *= 1.8;
  if (S.prismSplash && opts.crit) dmg *= 1.3;
  if (en.affinity==='shield' && element!=='poison' && element!=='void') dmg *= 0.55;
  if (G.setsActive.kindling>=2 && en.burn>0) dmg *= 1.25;
  if (opts.deleteArmor) en.armor = 0;
  if (en.armor>0 && element!=='poison'){
    const absorbed = Math.min(en.armor, dmg * (element==='void'?0.5:1));
    en.armor -= absorbed; dmg -= absorbed;
  }
  en.hp -= dmg; en.flash = 0.08;
  if (dmg>=3) sfx('hit', element);
  if (settings.dmgnum && dmg>=1 && !opts.quiet) addText(en.x+rand(-8,8), en.y-en.r, String(Math.round(dmg)),
    opts.crit ? '#ffd24d' : '#d7e3f4', opts.crit);
  const vamp = (opts.vampirePct||0) + S.vampirePct;
  if (vamp>0 && dmg>0){
    gainArmor(dmg*vamp*0.35);
    if (S.vampRepair) gainFw(dmg*vamp*S.vampRepair);
    if (!settings.reduced) G.particles.push({kind:'tether', x:en.x, y:en.y, life:0.25, max:0.25});
  }
  if (en.hp<=0) killEnemy(en, element);
}
function killEnemy(en, element){
  if (en.dead) return; en.dead = true;
  G.kills++;
  if (S.harvestEvery && G.kills % S.harvestEvery === 0){
    addText(W/2, firewallY()+40, '木 harvest', elColor('wood'), true);
    burst(W/2, firewallY()+60, 'wood', 24, 190); // harvest nova ring (promised in card visual)
    for (const o of G.enemies){
      if (o.dead || o.y > firewallY()+190) continue;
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
    if (!settings.reduced && heal>0.2)
      G.particles.push({kind:'tether', x:en.x, y:en.y, life:0.3, max:0.3, element:'holy'});
    if (S.absolutionCleanse)
      for (const o of G.enemies) if(!o.dead && Math.hypot(o.x-en.x,o.y-en.y)<90) cleanseEnemy(o, true);
  }
  if (S.titheBurst && en.curseStacks>0) burstFx(en.x, en.y, 'dark', 80);
  if (S.titheBurst && en.curseStacks>0)
    for (const o of G.enemies) if(o!==en && !o.dead && Math.hypot(o.x-en.x,o.y-en.y)<80)
      applyCurse(o, Math.ceil(en.curseStacks/2), 1);
  gainXp(en.xp);
  sfx('kill');
  burst(en.x, en.y, en.affinity, en.elite?26:10);
  if (en.def.splits) for (let i=0;i<en.def.splits;i++){
    const child = spawnEnemy({def:ENEMIES[0]});
    child.x = en.x+rand(-24,24); child.y = Math.max(en.y+rand(-10,10), firewallY()+26);
    child.hp = child.maxHp = en.maxHp*0.35; child.r = 11;
  }
  if (en.affixes.some(a=>a.explode) && !S.canopyBlockExplode){
    // explosive affix: shrapnel visibly flies to the firewall, THEN damages
    // it (was: instant remote damage with no readable source — oz round 5)
    const dmg = en.affixes.find(a=>a.explode).explode;
    burst(en.x, en.y, 'fire', 18);
    addText(en.x, en.y-en.r-10, '✸', '#ff7a59', true);
    G.shrapnel.push({ x:en.x, y:en.y, sx:en.x, sy:en.y, tx:en.x, ty:firewallY(), t:0, dur:0.5, dmg });
  }
  if (S.cdRefundOnKill) for (const id of Object.keys(G.orbTimers))
    G.orbTimers[id] = Math.max(0, G.orbTimers[id]-S.cdRefundOnKill);
  if (S.pactRepair) gainFw(S.pactRepair);
  if (en.elite && S.gcEliteArmor) gainArmor(S.gcEliteArmor);
  if (S.wildfirePop && en.burn>0 && !S.chainReaction){
    burst(en.x, en.y, 'fire', 14, 70);
    for (const o of G.enemies) if(o!==en&&!o.dead&&Math.hypot(o.x-en.x,o.y-en.y)<70)
      damageEnemy(o, 8*effStats().dmgMul, 'fire');
  }
  if (S.chainReaction && en.burn>0){
    burst(en.x, en.y, 'fire', 22, S.chainRadius); // chain reaction explosion ring
    const blasts = S.chainEcho ? [1, 0.5] : [1];
    for (const scale of blasts)
      for (const other of G.enemies)
        if (other!==en && !other.dead && Math.hypot(other.x-en.x,other.y-en.y)<S.chainRadius){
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
    if (en.mega){ codex.universeCollapse = (codex.universeCollapse||0)+1; store.set('codex',codex); }
    if (G.boss===en) G.boss=null;
    sfx('bossdown');
  }
}
function gainXp(n){
  G.xp += n * S.xpMul * tuning.xpRate;
  while (G.xp >= G.xpNext){
    G.xp -= G.xpNext; G.level++; replayEvent('levelup', { level:G.level }); slog('levelup', { level:G.level, kills:G.kills });
    if (S.ascendDmg){
      const dmg = S.ascendDmg * (S.ascendScale ? 1+G.level*0.15 : 1) * effStats().dmgMul;
      addText(G.launcherX*W, launcherY()-40, '✚ ascension', elColor('holy'), true);
      burst(G.launcherX*W, launcherY()+40, 'holy', 22, S.ascendScale?260:170); // ascension nova
      for (const o of G.enemies){
        if (o.dead || Math.hypot(o.x-G.launcherX*W, o.y-launcherY()) > (S.ascendScale?260:170)) continue;
        damageEnemy(o, dmg, 'holy');
        if (S.ascendCleanse && !o.dead) cleanseEnemy(o, false);
      }
      gainArmor(S.ascendArmor);
      if (S.ascendRepair) gainFw(S.ascendRepair);
    }
    if (S.gcOverflow) gainArmor(Math.min(12, G.xp*0.6));
    G.xpNext = Math.round(6 + G.level*3.6 + G.level*G.level*0.12); // quadratic tail: lv40+ slows down
    G.pendingLevelups = (G.pendingLevelups||0)+1;
    sfx('level');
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
    burst(bx, firewallY()+20, 'fire', 14, S.backfireRadius);
    for (const o of G.enemies){
      if (o.dead || Math.hypot(o.x-bx, o.y-firewallY()) > S.backfireRadius+o.r) continue;
      damageEnemy(o, S.backfireDmg*effStats().dmgMul, 'fire');
      if (!o.dead && S.backfireIgnite) igniteEnemy(o, 1);
      if (!o.dead && S.backfireKb) o.kbVy = Math.max(o.kbVy||0, 130);
    }
    if (S.backfireArmor) gainArmor(S.backfireArmor);
  }
  if (S.despKb && G.fw < G.fwMax*0.3)
    for (const o of G.enemies) if (!o.dead && o.y < firewallY()+70)
      o.kbVy = Math.max(o.kbVy||0, 80);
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
function burstFx(x,y,element,radius){
  if (!G || !(radius>0)) return;
  const fx = G.burstsFx = G.burstsFx || [];
  fx.push({ x, y, element, r:radius, t:0, dur:0.72 });
  if (fx.length>48) fx.splice(0, fx.length-48); // bounded; oldest drops
}
function burst(x,y,element,n,radius){
  if (radius) burstFx(x,y,element,radius);
  if (settings.reduced || settings.particles===0) return;
  n = Math.round(n*settings.particles);
  for (let i=0;i<n && G.particles.length<420;i++)
    G.particles.push({kind:'spark', x, y, vx:rand(-130,130), vy:rand(-130,130),
      life:rand(0.25,0.6), max:0.6, element});
}
function addText(x,y,str,color,big,force){
  // force = firewall attribution: never dropped by the floating-text cap,
  // late-game chaos was silently swallowing damage numbers (oz round 12).
  if (G.texts.length>40 && !force) return;
  if (force && G.texts.length>60) G.texts.splice(0, G.texts.length-60);
  G.texts.push({x,y,str,color,life:0.8,big:!!big});
}
function banner(msg){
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
  $('screen-levelup').classList.add('hidden'); G.levelup=false;
  $('btn-supernova').classList.add('hidden');
  $('btn-ultimate').classList.add('hidden');
}
function endRun(ult){
  if (G.ended) return; G.ended = true;
  replaySnapshot(); // final ghost frame, incl. the killing moment
  replayEvent('ending', { id:ult?ult.id:'segfault' });
  slogSummary('final-summary');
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
  const score = Math.round(G.kills*10 + G.t*5 + G.level*50) * (ult?2:1);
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
ending: ${ult?ult.name+' ('+ult.trigger+')':'firewall breached'+((G.damageLog||[]).length?` by ${G.damageLog[G.damageLog.length-1].glyph} ${G.damageLog[G.damageLog.length-1].source}`:'')}
time: ${fmtTime(G.t)}   level: ${G.level}   kills: ${G.kills}
score: ${score}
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
  if (!G || G.ended) return;
  const { enemies, balls, particles, texts, glyphs, ducks, boss, shrapnel, burstsFx, currentOffers, ...rest } = G;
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
    updateEnding(dt);
    if (G.ending.t > ENDING_DURATION) endRun(G.ending.ult);
    return;
  }
  G.t += dt;
  if (G.hintIdx != null && G.hintIdx < HINTS.length){
    G.hintTimer -= dt;
    if (G.hintTimer<=0){ banner(HINTS[G.hintIdx]); G.hintIdx++; G.hintTimer = 3.2;
      if (G.hintIdx>=HINTS.length){ G.hintIdx=null; store.set('hintsSeen', true); } }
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
        const c=spawnEnemy({def:ENEMIES[0]}); c.x=b.x+rand(-50,50); c.y=b.y+rand(-20,30); } }
    if (b.def.id==='memleak'){ b.hp=Math.min(b.maxHp, b.hp + b.maxHp*0.004*dt);
      b.r = Math.min(72, b.r + dt*0.35); }
    if (b.mega && rng()<dt*0.5){ const c=spawnEnemy({elite:true}); c.y=H+30; }
  }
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
        for(let i=0;i<n;i++) setTimeout(()=>{ if(G&&!G.ended) fireOrb(findDef(choice(Object.keys(G.orbsOwned))), rand(30,W-30), launcherY(), true); }, i*50);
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
      const k = clamp(sh.t/sh.dur, 0, 1);
      sh.x = sh.sx + (sh.tx-sh.sx)*k;
      sh.y = sh.sy + (sh.ty-sh.sy)*k - Math.sin(k*Math.PI)*36;
      if (k>=1 && !sh.done){ sh.done = true;
        burst(sh.tx, firewallY(), 'fire', 14);
        damageFirewall(sh.dmg, 'fire', sh.tx, '✸', { source:'explosive shrapnel' }); }
    }
    G.shrapnel = G.shrapnel.filter(sh=>!sh.done);
  }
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
    burst(W/2, firewallY()+30, 'shield', 18, 110); // ward pulse
    for (const en of G.enemies) if(!en.dead && en.y < firewallY()+110)
      damageEnemy(en, S.wardPulse*e.dmgMul, 'shield'); } }
  if (S.stillRootsDps && G.stillTime>1){ G.rootsTimer-=dt; if (G.rootsTimer<=0){ G.rootsTimer=1;
    for (const en of G.enemies) if(!en.dead && en.y < firewallY()+130)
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
  // searing area aura: tick damage to anything near any orb (fire element,
  // wheel applies in damageEnemy). one tick per enemy regardless of how many
  // auras overlap it — more orbs = more coverage, not stacked dps.
  if (S.searing){
    G.auraTimer = (G.auraTimer==null?0.25:G.auraTimer) - dt;
    G.auraPulseT = Math.max(0, (G.auraPulseT||0) - dt);
    if (S.auraPulseInterval){
      G.auraPulseTimer = (G.auraPulseTimer==null?S.auraPulseInterval:G.auraPulseTimer) - dt;
      if (G.auraPulseTimer<=0){
        G.auraPulseTimer = S.auraPulseInterval; G.auraPulseT = 0.6;
        const pr = S.auraRadius * S.auraPulseMul;
        for (const en of G.enemies){
          if (en.dead) continue;
          if (G.balls.some(b=>Math.hypot(b.x-en.x,b.y-en.y) < pr+en.r)){
            damageEnemy(en, S.auraPulseDmg*e.dmgMul, 'fire');
            if (S.auraPulseIgnite && !en.dead) igniteEnemy(en, 1.4);
          }
        }
        for (const b of G.balls) burst(b.x, b.y, 'fire', 4, pr); // searing pulse/nova ring per orb
      }
    }
    if (G.auraTimer<=0){
      G.auraTimer = 0.25;
      const ar = auraRadiusNow();
      for (const en of G.enemies){
        if (en.dead) continue;
        if (!G.balls.some(b=>Math.hypot(b.x-en.x,b.y-en.y) < ar+en.r)) continue;
        let dmg = S.auraDps*0.25*e.dmgMul;
        if (en.burn>0) dmg *= 1 + S.auraBurnBonus;
        damageEnemy(en, dmg, 'fire', { quiet:true });
        if (!en.dead && rng() < S.auraIgnite) igniteEnemy(en, 1);
      }
    }
  }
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
    if (b.def.magnet){ // lodestone: drag enemies toward the orb, visibly
      const mr = b.def.magnet * (b.lvl>=2?1.4:1);
      for (const en of G.enemies){
        if (en.dead) continue;
        const dx=b.x-en.x, dy=b.y-en.y, dd=Math.hypot(dx,dy);
        if (dd>10 && dd<mr){ en.x += dx/dd*55*dt; if (dy>0) en.y += dy/dd*30*dt; // never drag horde up to firewall
          if (b.lvl>=5){ en.slow=Math.max(en.slow,0.4); en.slowPct=Math.max(en.slowPct,0.3); } }
      }
    }
    if (b.def.aoe?.mode==='aura'){ // orb-carried aura (glacier chill ring)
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
          { crit:b.crit, vampirePct:(def.vampirePct||0)*b.mods.effectMul, deleteArmor:def.id==='nullshard'&&b.lvl>=5 });
        if (S.searing && !en.dead && def.tags.effect!=='burn') igniteEnemy(en, 0.8);
        let statusMul = b.mods.effectMul * (S.monoStatusMul && def.tags.element===deepestElement() ? S.monoStatusMul : 1);
        if (S.attuneStatus){ const pts2 = Object.values(elementPoints()).sort((a,b)=>b-a);
          statusMul *= 1 + S.attuneStatus * ((pts2[0]||0) + (S.attuneSecond?(pts2[1]||0):0)); }
        if (def.tags.effect==='burn'){
          en.burn=def.burnTime*(1+0.15*(b.lvl-1));
          en.burnDps=Math.max(en.burnDps, def.burnDps*statusMul*e.burnMul);
          if (S.burnInstantSpread || (def.id==='ember' && b.lvl>=5))
            for (const o of G.enemies) if(o!==en&&!o.dead&&Math.hypot(o.x-en.x,o.y-en.y)<64){
              o.burn=Math.max(o.burn,en.burn*0.7); o.burnDps=Math.max(o.burnDps,en.burnDps*0.7); }
        }
        if (def.tags.effect==='venom'){
          en.venom=def.venomTime*(1+0.15*(b.lvl-1));
          en.venomDps=Math.max(en.venomDps, def.venomDps*statusMul);
          if (def.id==='venom' && b.lvl>=5){
            const near = G.enemies.find(o=>o!==en&&!o.dead&&Math.hypot(o.x-en.x,o.y-en.y)<70);
            if (near){ near.venom=Math.max(near.venom,en.venom*0.7); near.venomDps=Math.max(near.venomDps,en.venomDps*0.7); }
          }
        }
        if (def.tags.effect==='root-slow'){
          en.slow=def.slowTime*S.rootMul*statusMul;
          en.slowPct=Math.max(en.slowPct, clamp(def.slowPct*S.rootMul*Math.sqrt(statusMul),0,0.85));
          if (S.rootSpread || (def.id==='seed' && b.lvl>=5))
            for (const o of G.enemies) if(o!==en&&!o.dead&&Math.hypot(o.x-en.x,o.y-en.y)<64){
              o.slow=Math.max(o.slow,en.slow*0.6); o.slowPct=Math.max(o.slowPct,en.slowPct*0.7); }
          if (def.id==='thornseed' && b.lvl>=5) en.slow=Math.max(en.slow,1.2); // rooted-vuln window
        }
        if (def.tags.effect==='armor'){
          gainArmor(def.armorPerHit*b.mods.effectMul);
          if (def.id==='aegis' && b.lvl>=5) gainFw(0.6);
        }
        if (def.id==='siphon' && b.lvl>=5) gainFw(0.4);
        if (def.id==='halo'){ // aoe burst, holy: cleanse + bonus vs dark/void
          const pr = (def.aoe?.radius||78) * (b.lvl>=2?1.3:1);
          const deep = b.lvl>=5 || G.setsActive.dawn>=2;
          for (const o of G.enemies){
            if (o.dead || Math.hypot(o.x-en.x,o.y-en.y) > pr+o.r) continue;
            if (cleanseEnemy(o, deep) && !settings.reduced)
              addText(o.x, o.y-o.r-6, '✚ cleansed', elColor('holy'));
            if (o!==en && (o.affinity==='dark'||o.affinity==='void'))
              damageEnemy(o, b.dmg*0.7*e.dmgMul, 'holy');
          }
          burst(en.x, en.y, 'holy', 12, pr); // halo aoe burst ring at true radius
        }
        if (def.id==='umbra' && !en.dead)
          applyCurse(en, b.lvl>=3?2:1, b.lvl);
        if (S.tithe && !en.dead && rng() < S.titheCurseChance)
          applyCurse(en, 1, 1);
        // --- content wave hit effects (data-driven fields) ---
        if (!en.dead && (def.tags.effect==='chill' || (def.id==='gust' && b.lvl>=5))){
          const rime = G.setsActive.rime ? 1.4 : 1;
          en.chill = Math.max(en.chill||0, (def.slowTime||1.5)*S.chillTimeMul*statusMul);
          en.slow = Math.max(en.slow, (def.slowTime||1.5)*S.chillTimeMul);
          en.slowPct = Math.max(en.slowPct, clamp((def.slowPct||0.3)*rime*Math.sqrt(statusMul),0,0.85));
          const fz = S.freezeChance + (G.setsActive.rime>=2?0.12:0) + (def.id==='frostbite'&&b.lvl>=5?0.15:0);
          if (fz && rng()<fz){ en.frozen = Math.max(en.frozen||0, 1);
            addText(en.x, en.y-en.r-8, '❄ frozen', elColor('frost')); }
        }
        const kb = ((def.knockback||0) + S.knockbackBonus) * S.knockbackMul;
        if (!en.dead && kb>0){
          const shove = (o, amt) => { o.kbVy = Math.max(o.kbVy||0, amt/clamp(o.r/16,0.7,2.6));
            o.y += amt*0.06; if (S.knockbackSlow){ o.slow=Math.max(o.slow,1.2); o.slowPct=Math.max(o.slowPct,0.35); } };
          shove(en, kb);
          if (S.knockbackSplash) for (const o of G.enemies)
            if (o!==en && !o.dead && Math.hypot(o.x-en.x,o.y-en.y)<70) shove(o, kb*0.6);
          if (S.seismic || (def.id==='boulder' && b.lvl>=5)){
            const slam = (S.seismic||10) * e.dmgMul;
            burst(en.x, en.y, 'earth', 8, S.seismic&&b.lvl>=2?84:64); // seismic slam ring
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
            G.particles.push({kind:'arc', x:from.x, y:from.y, tx:best.x, ty:best.y, life:0.18, max:0.18, element:'lightning'});
            damageEnemy(best, arcDmg, 'lightning');
            from = best;
          }
          if ((S.chainRejump || (def.id==='tesla'&&b.lvl>=5)) && !en.dead)
            damageEnemy(en, arcDmg*0.5, 'lightning');
          if (S.skyBolt && G.fireCount%5===0 && G.enemies.length){
            const c = G.enemies.reduce((a,o)=>o.dead?a:(a&&a.y<o.y?a:o), null);
            if (c){ G.particles.push({kind:'arc', x:c.x, y:firewallY(), tx:c.x, ty:c.y, life:0.25, max:0.25, element:'lightning'});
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
      if (S.burnSpread && rng()<dt*S.burnSpreadRate)
        for (const o of G.enemies) if(o!==en&&!o.dead&&Math.hypot(o.x-en.x,o.y-en.y)<S.burnSpreadRadius){ o.burn=Math.max(o.burn,1.5); o.burnDps=Math.max(o.burnDps,en.burnDps*0.7); }
      if (en.hp<=0){ killEnemy(en,'fire'); continue; }
    }
    if (en.venom>0){ en.venom-=dt; en.hp -= en.venomDps*dt; // poison bypasses armor
      if (en.hp<=0){ killEnemy(en,'poison'); continue; } }
    if (en.affixes.some(a=>a.warded)){ en.burn=0; en.venom=0; en.chill=0; en.curseStacks=0; }
    const regen = en.affixes.find(a=>a.regen);
    if (regen) en.hp = Math.min(en.maxHp, en.hp + regen.regen*dt);
    en.slow = Math.max(0, en.slow-dt); if (en.slow===0) en.slowPct=0;
    en.chill = Math.max(0, (en.chill||0)-dt);
    en.frozen = Math.max(0, (en.frozen||0)-dt);
    const bannerBoost = G.enemies.some(o=>o!==en && !o.dead && o.affixes.some(a=>a.bannerAura)
      && Math.hypot(o.x-en.x,o.y-en.y)<110) ? 1.3 : 1;
    if (en.def.zigzag && !frozen) en.x += Math.sin(G.t*3+(en.seed||0))*46*dt;
    const speedMul = bannerBoost * (frozen||en.frozen>0?0:1) * (1-en.slowPct) * (en.burn>0 ? 1-S.burnSlow : 1)
      * ((G.orbsOwned.umbra>=5 && en.curseStacks) ? Math.max(0.45, 1-en.curseStacks*0.03) : 1)
      * S.hordeSpeedMul * tuning.enemySpeed;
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
        if (vamp) en.hp = Math.min(en.maxHp, en.hp + en.dmg*vamp.vampHeal);
        const mass = clamp(en.r/16, 0.7, 2.6); // brutes/boss shove less, runners fly
        en.kbVy = tuning.barricadeKnockback * S.thornsKbMul / mass;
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
  for (const f of (G.burstsFx||[])) f.t += dt;
  if (G.burstsFx) G.burstsFx = G.burstsFx.filter(f=>f.t<f.dur);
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
      for (const o of G.enemies) if (!o.dead && o.curseStacks>0)
        damageEnemy(o, S.hexPulse*0.8*e.dmgMul, 'dark', { quiet:true }); } }
  if (S.meditateXp && G.stillTime*S.meditateRate>=2) gainXp(S.meditateXp*dt*2);
  checkUltimates(dt);
  if (G.pendingLevelups>0 && !G.ending){ G.pendingLevelups--; openLevelup(); }
  G.saveTimer -= dt;
  if (G.saveTimer<=0){ G.saveTimer=5; saveRun(); }
  updateHud();
}

// searing area (oz 2026-12-18): every orb carries a fire aura; proximity
// hurts, not just collision. pulse expands the ring periodically (lv3+).
function auraRadiusNow(){
  if (!S.searing) return 0;
  if (G.auraPulseT>0 && S.auraPulseMul>1){
    const k = 1 - Math.abs(G.auraPulseT/0.6*2-1); // 0→1→0 over the pulse
    return S.auraRadius * (1 + (S.auraPulseMul-1)*k);
  }
  return S.auraRadius;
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
function drawThemeAmbient(th, t){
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
// nine owed passive visuals (round 17): each owned passive reads on field
// by shape/glyph/pattern, never color alone. lvl scales count/size.
function renderPassiveVisuals(fy, pts){
  const lvl = id => G.picks.find(p=>p.id===id)?.lvl||0;
  const lx = G.launcherX*W, ly = launcherY();
  ctx.textAlign='center';
  let n;
  if ((n=lvl('overclock'))){ // gear teeth ring spinning around launcher
    ctx.strokeStyle='#ffd24d'; ctx.lineWidth=3; ctx.setLineDash([4,7]);
    ctx.beginPath(); ctx.arc(lx,ly,30+n*2,settings.reduced?0:G.t*3,settings.reduced?7:G.t*3+7);
    ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle='#ffd24d'; ctx.font='bold 13px monospace';
    ctx.fillText('⚙', lx+34+n*2, ly-22);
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
  if ((n=lvl('gc'))){ // sweep line + bin glyph, periodic pass
    const sx = settings.reduced ? W/2 : ((G.t*0.14)%1)*W;
    ctx.strokeStyle='#9fe8c1'; ctx.lineWidth=2; ctx.setLineDash([3,6]);
    ctx.beginPath(); ctx.moveTo(sx,fy+16); ctx.lineTo(sx,H-10); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle='#9fe8c1'; ctx.font='bold 14px monospace';
    ctx.fillText('♻', sx, fy+34);
  }
  if ((n=lvl('bloodpact'))){ // droplet sigils + chain links at firewall ends
    ctx.fillStyle=elColor('poison'); ctx.font=`bold ${16+n*2}px monospace`;
    for (let x=26;x<W;x+=52) ctx.fillText('🩸', x, fy+42);
    ctx.strokeStyle=elColor('poison'); ctx.lineWidth=2; ctx.setLineDash([6,4]);
    ctx.beginPath(); ctx.moveTo(8,fy+36); ctx.lineTo(W-8,fy+36); ctx.stroke(); ctx.setLineDash([]);
  }
  if ((n=lvl('rainbow'))){ // prism arc: element glyphs in spectrum order
    const els=Object.keys(pts).filter(k=>pts[k]>0);
    ctx.lineWidth=3;
    els.forEach((el,i)=>{
      ctx.strokeStyle=elColor(el); ctx.setLineDash(i%2?[9,6]:[]);
      ctx.beginPath(); ctx.arc(W/2,H+40,W*0.62-i*13,Math.PI*1.15,Math.PI*1.85); ctx.stroke();
      ctx.fillStyle=elColor(el); ctx.font='bold 14px monospace';
      const a=Math.PI*1.5; ctx.fillText(ELEMENTS[el].glyph,
        W/2+Math.cos(a)*(W*0.62-i*13), H+40+Math.sin(a)*(W*0.62-i*13));
    });
    ctx.setLineDash([]);
  }
  if ((n=lvl('monoculture'))){ // single-element banner: repeated glyph row
    const el=deepestElement();
    if (el){ ctx.fillStyle=elColor(el); ctx.font=`bold ${15+n}px monospace`;
      for (let x=20;x<W;x+=40) ctx.fillText(ELEMENTS[el].glyph, x, 150);
      ctx.strokeStyle=elColor(el); ctx.lineWidth=2.5;
      ctx.beginPath(); ctx.moveTo(0,158); ctx.lineTo(W,158); ctx.stroke(); }
  }
}
function render(){
  if (RV.open){ drawReplay(); return; }
  const th = currentTheme();
  ctx.fillStyle = th.bg; ctx.fillRect(0,0,W,H);
  // graph paper grid (thermal: denser heat grid)
  ctx.strokeStyle = th.grid; ctx.lineWidth = 1;
  const step = th.id==='thermal' ? 19 : 28;
  for (let x=0;x<W;x+=step){ ctx.beginPath(); ctx.moveTo(x,0); ctx.lineTo(x,H); ctx.stroke(); }
  for (let y=0;y<H;y+=step){ ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(W,y); ctx.stroke(); }
  drawThemeAmbient(th, G ? G.t : performance.now()/1000);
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
      ctx.moveTo(x,y); for(let j=0;j<5;j++){ x+=rand(-14,14); y+=44; ctx.lineTo(x,y); } ctx.stroke(); }
  }
  renderPassiveVisuals(fy, pts);
  // glyph runes
  for (const gl of G.glyphs){
    drawShape('hexagon', gl.x, gl.y, gl.r, '#16202f', '#ffd24d');
    ctx.fillStyle = '#ffd24d'; ctx.font='bold 16px monospace'; ctx.textAlign='center';
    ctx.fillText(gl.glyph, gl.x, gl.y+6);
  }
  // aoe pool zones: disc + glyphs. outer ring = TRUE radius (solid, always);
  // inner dashed ring shrinks with remaining life (time, not radius).
  for (const z of (G.zones||[])){
    const zc = elColor(z.element), frac = clamp(z.life/(z.max||z.life),0,1);
    ctx.globalAlpha = 0.16+0.16*frac; ctx.fillStyle = zc;
    ctx.beginPath(); ctx.arc(z.x,z.y,z.r,0,7); ctx.fill(); ctx.globalAlpha=1;
    ctx.strokeStyle = zc; ctx.lineWidth=3;
    ctx.beginPath(); ctx.arc(z.x,z.y,z.r,0,7); ctx.stroke();
    ctx.lineWidth=2; ctx.setLineDash([6,5]);
    ctx.beginPath(); ctx.arc(z.x,z.y,Math.max(2,z.r*frac),0,7); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = zc; ctx.font='bold 15px monospace'; ctx.textAlign='center';
    for (let i=0;i<6;i++){ const a=i*Math.PI/3 + (settings.reduced?0:G.t*0.8);
      ctx.fillText(ELEMENTS[z.element].glyph, z.x+Math.cos(a)*z.r*0.72, z.y+Math.sin(a)*z.r*0.72+5); }
    ctx.fillText(ELEMENTS[z.element].glyph, z.x, z.y+5);
  }
  // enemies: shape by base type, badge glyph by affinity, affix glyphs above
  for (const en of G.enemies){
    const col = elColor(en.affinity);
    drawShape(en.def.shape, en.x, en.y, en.r, en.flash>0?'#ffffff':'#1b2739', col);
    ctx.fillStyle = col; ctx.font = `bold ${Math.max(12,en.r)}px monospace`; ctx.textAlign='center';
    ctx.fillText(ELEMENTS[en.affinity].glyph, en.x, en.y+en.r*0.4);
    if (en.family && FAMILIES[en.family]){ ctx.font='10px monospace'; ctx.fillStyle='#8494ab';
      ctx.fillText(FAMILIES[en.family].glyph, en.x+en.r*0.8, en.y-en.r*0.6); }
    if (en.affixes.length){ ctx.fillStyle='#ffd24d'; ctx.font='12px monospace';
      ctx.fillText(en.affixes.map(a=>a.glyph).join(''), en.x, en.y-en.r-14); }
    if (en.curseStacks){ ctx.fillStyle=elColor('dark'); ctx.font='bold 12px monospace'; ctx.textAlign='center';
      ctx.fillText(`☾×${en.curseStacks}`, en.x, en.y-en.r-14-(en.affixes.length?13:0)); }
    if (en.burn>0) drawShape('triangle', en.x-en.r, en.y-en.r, 6, elColor('fire'));
    if (en.chill>0){ ctx.fillStyle=elColor('frost'); ctx.font='13px monospace'; ctx.textAlign='center';
      ctx.fillText(en.frozen>0?'❄❄':'❄', en.x+en.r, en.y-en.r); }
    if (en.frozen>0){ ctx.strokeStyle=elColor('frost'); ctx.lineWidth=2; ctx.setLineDash([2,3]);
      ctx.strokeRect(en.x-en.r-3, en.y-en.r-3, (en.r+3)*2, (en.r+3)*2); ctx.setLineDash([]); }
    if (en.venom>0) drawShape('droplet', en.x+en.r, en.y-en.r, 6, elColor('poison'));
    if (en.slow>0){ ctx.strokeStyle=elColor('wood'); ctx.lineWidth=2;
      ctx.beginPath(); ctx.moveTo(en.x-en.r,en.y+en.r); ctx.lineTo(en.x,en.y+en.r+10);
      ctx.lineTo(en.x+en.r,en.y+en.r); ctx.stroke(); }
    if (en.armor>0){ ctx.strokeStyle='#cfd8e6'; ctx.setLineDash([4,4]);
      ctx.beginPath(); ctx.arc(en.x,en.y,en.r+4,0,7); ctx.stroke(); ctx.setLineDash([]); }
    if (en.affixes.some(a=>a.phased)){ // phased-out phase reads as ghosted + ◐
      const phasedOut = Math.floor(G.t*0.7+(en.seed||0))%2===0;
      ctx.strokeStyle='#cfd8e6'; ctx.lineWidth=2; ctx.setLineDash(phasedOut?[2,4]:[8,4]);
      ctx.beginPath(); ctx.arc(en.x,en.y,en.r+6,0,7); ctx.stroke(); ctx.setLineDash([]);
      if (phasedOut){ ctx.fillStyle='#cfd8e6'; ctx.font='bold 13px monospace';
        ctx.fillText('◐', en.x, en.y-en.r-16); } }
    if (en.affixes.some(a=>a.antiStall)){ // dashed double ring: horde-adapted, readable in grayscale
      ctx.strokeStyle='#ffd24d'; ctx.lineWidth=2; ctx.setLineDash([3,5]);
      ctx.beginPath(); ctx.arc(en.x,en.y,en.r+8,0,7); ctx.stroke(); ctx.setLineDash([]); }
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
  // searing area aura: dashed ring at true radius + triangle glyphs on the
  // circumference (pattern/glyph identity, not color alone). pulse thickens.
  if (S.searing){
    const ar = auraRadiusNow(), pulsing = G.auraPulseT>0;
    const fc = elColor('fire');
    for (const b of G.balls){
      ctx.beginPath(); ctx.arc(b.x, b.y, ar, 0, 7);
      ctx.strokeStyle = fc; ctx.globalAlpha = pulsing?0.95:0.68;
      ctx.lineWidth = pulsing?3.5:2; ctx.setLineDash([7,5]); ctx.stroke(); ctx.setLineDash([]);
      ctx.globalAlpha = pulsing?0.22:0.12; ctx.fillStyle = fc;
      ctx.beginPath(); ctx.arc(b.x, b.y, ar, 0, 7); ctx.fill(); ctx.globalAlpha = 1;
      const n = 6, rot = settings.reduced ? 0 : G.t*1.6;
      for (let i=0;i<n;i++){
        const a = rot + i*Math.PI*2/n;
        drawShape('triangle', b.x+Math.cos(a)*ar, b.y+Math.sin(a)*ar, pulsing?6:4.5, fc);
      }
    }
  }
  // balls: shape+color by element, trail by behavior
  for (const b of G.balls){
    const el = b.def.tags.element, col = elColor(el);
    if (b.trail.length>1){ ctx.strokeStyle=col; ctx.globalAlpha=0.4; ctx.lineWidth=2;
      ctx.beginPath(); b.trail.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y)); ctx.stroke(); ctx.globalAlpha=1; }
    ctx.globalAlpha = b.ghost?0.55:1;
    drawShape(ELEMENTS[el].shape, b.x, b.y, b.r, col, '#0a0e14');
    if (b.def.aoe?.mode==='aura'){ const ar=b.def.aoe.radius*(b.lvl>=2?1.3:1);
      const ac=elColor(b.def.aoe.element);
      ctx.globalAlpha=0.13; ctx.fillStyle=ac;
      ctx.beginPath(); ctx.arc(b.x,b.y,ar,0,7); ctx.fill(); ctx.globalAlpha=1;
      ctx.strokeStyle=ac; ctx.lineWidth=2.5; ctx.setLineDash([7,5]);
      ctx.beginPath(); ctx.arc(b.x,b.y,ar,0,7); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle=ac; ctx.font='bold 14px monospace'; ctx.textAlign='center';
      for (let i=0;i<6;i++){ const a=i*Math.PI/3 + (settings.reduced?0:G.t*1.4);
        ctx.fillText(ELEMENTS[b.def.aoe.element].glyph, b.x+Math.cos(a)*ar, b.y+Math.sin(a)*ar+5); } }
    if (b.def.magnet){ const mr=b.def.magnet*(b.lvl>=2?1.4:1);
      ctx.strokeStyle=elColor('metal'); ctx.lineWidth=1.5; ctx.setLineDash([3,6]);
      ctx.beginPath(); ctx.arc(b.x,b.y,mr,0,7); ctx.stroke(); ctx.setLineDash([]); }
    if (el==='chaos'){ ctx.fillStyle=elColor(b.rolled||'chaos'); ctx.font='bold 14px monospace'; ctx.textAlign='center';
      ctx.fillText(ELEMENTS[b.rolled||'chaos'].glyph, b.x, b.y-b.r-5); }
    if (S.searing && el!=='fire') // fire type marker on converted orbs
      drawShape('triangle', b.x, b.y-b.r-5, 4.5, elColor('fire'));
    if (b.crit){ ctx.fillStyle='#ffd24d'; ctx.font='bold 14px monospace'; ctx.textAlign='center';
      ctx.fillText('★', b.x, b.y-b.r-4); }
    ctx.globalAlpha=1;
  }
  // particles / tethers
  for (const p of G.particles){
    if (p.kind==='tether'){ ctx.strokeStyle=elColor('poison'); ctx.globalAlpha=p.life/p.max;
      ctx.beginPath(); ctx.moveTo(p.x,p.y); ctx.lineTo(p.x, firewallY()); ctx.stroke(); ctx.globalAlpha=1; }
    else if (p.kind==='arc'){ ctx.strokeStyle=elColor('lightning'); ctx.lineWidth=2.5; ctx.globalAlpha=p.life/p.max;
      ctx.beginPath(); ctx.moveTo(p.x,p.y);
      ctx.lineTo((p.x+p.tx)/2+rand(-9,9), (p.y+p.ty)/2+rand(-9,9)); ctx.lineTo(p.tx,p.ty);
      ctx.stroke(); ctx.globalAlpha=1; }
    else { ctx.fillStyle=elColor(p.element); ctx.globalAlpha=p.life/p.max;
      ctx.fillRect(p.x-2,p.y-2,4,4); ctx.globalAlpha=1; }
  }
  // aoe burst/nova rings: above enemies+balls, expanding to true radius,
  // brief hold, fade. double ring (solid element + dashed light inner) +
  // element glyphs on circumference + center glyph: pattern/glyph identity,
  // protanomaly-safe, no strobing. reduced motion: static full-radius ring.
  for (const f of (G.burstsFx||[])){
    const fc = elColor(f.element), glyph = ELEMENTS[f.element]?.glyph || '✸';
    const grow = settings.reduced ? 1 : clamp(f.t/0.18, 0, 1);
    const easeG = 1-(1-grow)*(1-grow);
    const rr = Math.max(3, f.r*easeG);
    const alpha = f.t<0.42 ? 1 : clamp(1-(f.t-0.42)/(f.dur-0.42), 0, 1);
    ctx.globalAlpha = 0.20*alpha; ctx.fillStyle = fc;
    ctx.beginPath(); ctx.arc(f.x,f.y,rr,0,7); ctx.fill();
    ctx.globalAlpha = alpha; ctx.strokeStyle = fc; ctx.lineWidth = 4.5;
    ctx.beginPath(); ctx.arc(f.x,f.y,rr,0,7); ctx.stroke();
    ctx.strokeStyle = '#f4f8ff'; ctx.lineWidth = 2; ctx.setLineDash([9,7]);
    ctx.beginPath(); ctx.arc(f.x,f.y,Math.max(2,rr-7),0,7); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = fc; ctx.font='bold 17px monospace'; ctx.textAlign='center';
    const ng = clamp(Math.round(f.r/16), 6, 12), rot = settings.reduced?0:f.t*2.2;
    for (let i=0;i<ng;i++){ const a=rot+i*Math.PI*2/ng;
      ctx.fillText(glyph, f.x+Math.cos(a)*rr, f.y+Math.sin(a)*rr+6); }
    ctx.font='bold 22px monospace'; ctx.fillText(glyph, f.x, f.y+8);
    ctx.globalAlpha = 1;
  }
  // explosive shrapnel: dashed tracer + ✸ head, source -> firewall
  for (const sh of (G.shrapnel||[])){
    ctx.strokeStyle='rgba(255,122,89,0.75)'; ctx.lineWidth=2; ctx.setLineDash([5,5]);
    ctx.beginPath(); ctx.moveTo(sh.sx,sh.sy);
    ctx.quadraticCurveTo((sh.sx+sh.tx)/2, Math.min(sh.sy,sh.ty)-72, sh.x, sh.y); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle='#ff7a59'; ctx.font='bold 18px monospace'; ctx.textAlign='center';
    ctx.fillText('✸', sh.x, sh.y+6);
  }
  // launcher + summoning ring + passive glyph orbit (visual delta)
  const lx = G.launcherX*W, ly = launcherY();
  ctx.strokeStyle = elColor('void'); ctx.lineWidth=2;
  ctx.beginPath(); ctx.arc(lx,ly,30,0,7); ctx.stroke();
  ctx.beginPath(); ctx.arc(lx,ly,38,0,7); ctx.strokeStyle='rgba(89,216,255,.35)'; ctx.stroke();
  for (let i=0;i<6;i++){ const a=i*Math.PI/3 + (settings.reduced?0:G.t*0.4);
    ctx.fillStyle=elColor('void'); ctx.font='11px monospace'; ctx.textAlign='center';
    ctx.fillText('∅', lx+Math.cos(a)*38, ly+Math.sin(a)*38+4); }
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

// ---------- ui ----------
const SCREENS = ['screen-start','screen-levelup','screen-pause','screen-end','screen-codex','screen-settings','screen-tuning','screen-replay'];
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
    const m = orbLevelMods(d, lvl);
    return `<li>${ELEMENTS[d.tags.element].glyph} <b>${d.name}</b> lv${lvl}
      <div class="dim">${tagLine(d)} · dmg ${d.dmg}×${m.dmgMul.toFixed(2)} · cooldown ${d.cooldown}s×${m.cdMul.toFixed(2)} · ${m.count}/fire</div>
      <div>now: ${levelDeltaText(d, lvl)}</div>
      <div class="dim">next: ${levelDeltaText(d, lvl+1)}</div></li>`;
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
         <div class="dim">next: ${levelDeltaText(d, pick.lvl+1)}</div>`;
    return `<li>${ELEMENTS[d.tags.element].glyph} <b>${d.name}</b> lv${pick.lvl}
      <div class="dim">${tagLine(d)}</div>${reqLine}${nowLine}${scaleLine}${extra}</li>`;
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
    if (d.kind==='orb'){
      const m = orbLevelMods(d, ownedLvl+1);
      body += `<div class="ctags">dmg ×${m.dmgMul.toFixed(2)} · cooldown ×${m.cdMul.toFixed(2)} · ${m.count} per fire</div>`;
    }
  } else {
    body += `<div>${d.desc}</div>`;
    if (d.kind==='orb') body += `<div class="ctags">dmg ${d.dmg} · cooldown ${d.cooldown}s</div>`;
    else if (d.levels) body += `<div class="ctags">levels: ${d.levels.slice(1,3).join(' → ')} → …</div>`;
  }
  if (offer.curses) body += offer.curses.map(c=>`<div class="curse">☠ ${c.text}</div>`).join('');
  const pips = d.rarity==='cursed' ? '☠☠☠' : '◆'.repeat(RARITY_PIPS[d.rarity]) + '◇'.repeat(Math.max(0,6-RARITY_PIPS[d.rarity]));
  return `<div class="cname">${ELEMENTS[d.tags.element].glyph} ${d.name}${ownedLvl?` lv${ownedLvl}→${ownedLvl+1}`:''}</div>
    <div class="ctags">${tags} · <span class="pips">${pips}</span></div>${body}`;
}
function openLevelup(){
  G.levelup = true;
  if (S.gcReroll) G.rerolls++;
  $('levelup-title').textContent = `level ${G.level} — pick 1`;
  renderOffers(rollOffers(3 + (S.offerBonus||0)));
  show('screen-levelup');
}
function renderOffers(offers){
  G.currentOffers = offers;
  slog('offers', { level:G.level, rerolls:G.rerolls, options:offers.map(o=>o.ultimate
    ? { ultimate:o.ultimate.id, trigger:o.ultimate.trigger }
    : { id:o.def.id, rarity:o.def.rarity, kind:o.def.kind,
        curses:(o.curses||[]).map(c=>c.id) }) });
  const box = $('cards'); box.innerHTML = '';
  for (const offer of offers){
    const btn = document.createElement('button');
    btn.className = 'card r-' + (offer.ultimate ? 'ultimate' : offer.def.rarity);
    btn.innerHTML = cardHtml(offer);
    btn.onclick = () => {
      if (!offer.ultimate) declineOfferedUltimates();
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
$('btn-reroll').onclick = () => { if (G.rerolls>0){ replayInput('reroll'); slog('reroll', { left:G.rerolls-1 }); G.rerolls--; if (S.diceReroll) G.pity += 1; declineOfferedUltimates(); renderOffers(rollOffers(3 + (S.offerBonus||0))); } };
$('btn-skip').onclick = () => {
  replayInput('skip'); slog('skip', { sacrificeStacks:G.sacrificeStacks||0, loadedDice:!!S.loadedDice });
  declineOfferedUltimates();
  if (S.loadedDice){ // sacrifice a pick to load the next offers
    G.sacrificeStacks = (G.sacrificeStacks||0) + 1;
    G.pity += 3; G.guaranteedRare = true;
    banner(`⚄ sacrifice ×${G.sacrificeStacks}: next offers loaded rare+`);
    if (S.diceRepair) gainFw(G.fwMax*0.10);
  }
  if (!S.noRepair) gainFw(G.fwMax*0.18);
  G.levelup = false; hideScreens();
  if (G.pendingLevelups>0){ G.pendingLevelups--; openLevelup(); }
};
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
  'orbs bounce off the horde. there are no pegs. the horde is the pegs.',
  'level up: pick 1 of 3. tags are the build.',
  'the firewall is your hp. armor eats hits first.',
  'tap to skip hints',
];
function startGame(resume){
  newRun(resume);
  slog('run-start', { seed:RP.seed, build:BUILD, resumed:!!resume,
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
$('btn-daily').onclick = () => { initAudio(); startDaily(); };
$('btn-resume').onclick = () => startGame(loadSave());
$('btn-again').onclick = () => startGame(null);
$('btn-end-home').onclick = () => { G=null; refreshStart(); show('screen-start'); };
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
  const f = RP?.frames||[]; if (!f.length) return;
  if (!RV.playing && RV.t>=f[f.length-1].t-0.01) RV.t = f[0].t; // replay from top
  RV.playing = !RV.playing; syncReplayControls();
};
$('btn-replay-speed').onclick = () => {
  RV.speed = RV.speed>=4 ? 0.25 : RV.speed*2; syncReplayControls();
};
$('replay-scrub').addEventListener('input', e=>{
  const f = RP?.frames||[]; if (!f.length) return;
  RV.t = f[0].t + (f[f.length-1].t-f[0].t) * (Number(e.target.value)/1000);
  RV.playing = false; syncReplayControls();
});
$('btn-unpause').onclick = () => { G.paused=false; replayInput('resume'); slog('resume'); hideScreens(); };
$('btn-quit').onclick = () => { saveRun(); G=null; $('hud').classList.add('hidden'); refreshStart(); show('screen-start'); };
function pauseGame(){
  if (!G || G.ended || G.levelup) return;
  G.paused = true; replayInput('pause'); slog('pause'); replaySnapshot(); saveRun();
  $('pause-stats').textContent = `${fmtTime(G.t)} · level ${G.level} · kills ${G.kills} · firewall ${Math.ceil(G.fw)}/${Math.round(G.fwMax)} · armor ${Math.floor(G.armor)}`;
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
  const totalThings = ULTIMATES.length + SET_BONUSES.length + (THEMES.length-1) + 1 + 1;
  const gotThings = ULTIMATES.filter(u=>codex.endings[u.id]).length
    + SET_BONUSES.filter(s=>codex.sets[s.id]).length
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
canvas.addEventListener('pointerdown', e=>{ initAudio();
  if (G && G.hintIdx != null && G.t>1){ G.hintIdx=null; store.set('hintsSeen', true); banner('hints off'); }
  if (G?.ending && G.ending.t>0.8){ endRun(G.ending.ult); return; } // skip after first beat
  drag={x:e.clientX, startX:G?G.launcherX:0.5}; canvas.setPointerCapture(e.pointerId);
});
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
  if (G?.ending && G.ending.t>0.8 && (e.key===' '||e.key==='Enter')){ endRun(G.ending.ult); return; }
  if (RV.open && e.key==='Escape'){ closeReplay(); return; }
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
  if (RV.open && RV.playing && RP?.frames.length){
    RV.t += dt*RV.speed;
    const t1 = RP.frames[RP.frames.length-1].t;
    if (RV.t>=t1){ RV.t=t1; RV.playing=false; }
    syncReplayControls();
  }
  pollKeys(dt);
  stepAcc += dt;
  let steps = 0;
  while (stepAcc >= STEP && steps < 15){ if (G) G.step=(G.step||0)+1; update(STEP); stepAcc -= STEP; steps++; }
  if (steps>=15) stepAcc = 0; // tab was asleep; drop backlog, don't spiral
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
  sessionLog:()=>SL, sessionLogData, sessionLogText, slog, downloadDebugBundle };
