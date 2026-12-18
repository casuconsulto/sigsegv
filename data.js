// sigsegv content definitions. systems read tags; content is data.
// adding/retuning content should not require new systems (spec §10).
'use strict';

const ELEMENTS = {
  neutral: { glyph: '○', shape: 'circle',   name: 'neutral' },
  fire:    { glyph: '🜂', shape: 'triangle', name: 'fire' },
  wood:    { glyph: '木', shape: 'leaf',     name: 'wood' },
  void:    { glyph: '∅', shape: 'ring',     name: 'void' },
  shield:  { glyph: '⬡', shape: 'hexagon',  name: 'shield' },
  poison:  { glyph: '☠', shape: 'droplet',  name: 'poison' },
};

// colorblind palettes: element -> color. shapes/glyphs always carry identity;
// palette only changes the color channel (spec §8). default is protanomaly-safe:
// reds pushed bright toward orange/magenta, nothing important on the red-green axis.
const PALETTES = {
  protanomaly:   { neutral:'#c9d4e6', fire:'#ffb454', wood:'#7ee787', void:'#59d8ff', shield:'#e6eefc', poison:'#ff7ad9' },
  protanopia:    { neutral:'#c9d4e6', fire:'#ffc44d', wood:'#8fd0ff', void:'#4dd2ff', shield:'#f2f6ff', poison:'#ff8ae2' },
  deuteranomaly: { neutral:'#c9d4e6', fire:'#ff9e4d', wood:'#ffe14d', void:'#59b7ff', shield:'#e6eefc', poison:'#ff7ad9' },
  deuteranopia:  { neutral:'#c9d4e6', fire:'#ffb84d', wood:'#fff06b', void:'#4da6ff', shield:'#f2f6ff', poison:'#ff8ae2' },
  tritanomaly:   { neutral:'#d8d8d8', fire:'#ff8a5c', wood:'#a8e063', void:'#ff7ad9', shield:'#ffffff', poison:'#b388ff' },
  tritanopia:    { neutral:'#d8d8d8', fire:'#ff7a59', wood:'#c0e88a', void:'#ff6bd5', shield:'#ffffff', poison:'#c39bff' },
  achromatopsia: { neutral:'#bdbdbd', fire:'#f2f2f2', wood:'#8a8a8a', void:'#d9d9d9', shield:'#ffffff', poison:'#6e6e6e' },
  standard:      { neutral:'#c9d4e6', fire:'#ff5c39', wood:'#4ade80', void:'#a78bfa', shield:'#e6eefc', poison:'#84cc16' },
};

// affinity multipliers: attacker element -> defender affinity.
// cycles adapted to the v1 element set (spec §3): fire burns wood, wood roots
// crack shield, void deletes poison, poison bypasses armor (handled in damage),
// shield resists everything moderately, same element resists itself, never immune.
const AFFINITY = {
  neutral: { neutral:1,    fire:1,    wood:1,    void:1,    shield:0.8, poison:1 },
  fire:    { neutral:1,    fire:0.7,  wood:1.5,  void:1,    shield:0.8, poison:1.3 },
  wood:    { neutral:1,    fire:0.75, wood:0.7,  void:1,    shield:1.4, poison:0.85 },
  void:    { neutral:1.1,  fire:1,    wood:1,    void:0.7,  shield:1.2, poison:1.4 },
  shield:  { neutral:0.6,  fire:0.6,  wood:0.6,  void:0.6,  shield:0.6, poison:0.6 },
  poison:  { neutral:1,    fire:0.75, wood:1.15, void:0.75, shield:1.1, poison:0.7 },
};

const RARITIES = ['common','uncommon','rare','epic','legendary','mythic','anomalous','cursed','ultimate'];
const RARITY_PIPS = { common:1, uncommon:2, rare:3, epic:4, legendary:5, mythic:6, anomalous:7, cursed:0, ultimate:8 };
const RARITY_POINTS = { common:1, uncommon:2, rare:3, epic:4, legendary:5, mythic:6, anomalous:7, cursed:2, ultimate:0 };

// offer weights drift rarer over the run; t = seconds. luck + pity multiply rare+.
function rarityWeights(t, luck, pity) {
  const k = Math.min(1, t / 240);
  const w = {
    common:    62 - 34 * k,
    uncommon:  24 + 4 * k,
    rare:      9 + 13 * k,
    epic:      3 + 8 * k,
    legendary: 1.2 + 4.3 * k,
    mythic:    0.7 + 3.2 * k,
    anomalous: 0.8 + 3.0 * k,
    cursed:    1.8 + 4.0 * k,
  };
  const luckMul = 1 + Math.min(2, luck * 0.12);
  const pityMul = 1 + pity * 0.35;
  for (const r of ['rare','epic','legendary','mythic','anomalous','cursed']) w[r] *= luckMul;
  for (const r of ['epic','legendary','mythic','anomalous']) w[r] *= pityMul;
  return w;
}

const FAMILIES = {
  kinetic: { glyph: '➤', name: 'kinetic' },
  pyro:    { glyph: '🜂', name: 'pyro' },
  verdant: { glyph: '木', name: 'verdant' },
  void:    { glyph: '∅', name: 'void' },
  aegis:   { glyph: '⬡', name: 'aegis (shield/block)' },
  venom:   { glyph: '☠', name: 'venom' },
};

// orbs: loadout types, each on its own cooldown. behavior/effect/trigger tags.
const ORBS = [
  { id:'pebble', name:'pebble', kind:'orb', rarity:'common', family:'kinetic',
    tags:{ element:'neutral', behavior:'bounce', effect:null, trigger:'on-hit' },
    dmg:7, cooldown:0.55, speed:430, radius:7, hits:6,
    desc:'a plain rock. bounces through the horde.',
    visual:'plain circle, short dotted trail' },
  { id:'ember', name:'ember', kind:'orb', rarity:'common', family:'pyro',
    tags:{ element:'fire', behavior:'bounce', effect:'burn', trigger:'on-hit' },
    dmg:6, cooldown:0.8, speed:410, radius:7, hits:5, burnDps:4, burnTime:2.5,
    desc:'sets what it touches burning.',
    visual:'triangle orb, flame-shaped particles' },
  { id:'seed', name:'seed', kind:'orb', rarity:'common', family:'verdant',
    tags:{ element:'wood', behavior:'bounce', effect:'root-slow', trigger:'on-hit' },
    dmg:5, cooldown:0.9, speed:390, radius:7, hits:6, slowPct:0.45, slowTime:2,
    desc:'roots what it touches: slowed, sprouting.',
    visual:'leaf orb, root tendrils on slowed enemies' },
  { id:'nullshard', name:'null shard', kind:'orb', rarity:'rare', family:'void',
    tags:{ element:'void', behavior:'pierce', effect:null, trigger:'on-hit' },
    dmg:11, cooldown:1.4, speed:520, radius:6, hits:99,
    desc:'pierces straight through. deletes a line of horde. partially ignores armor.',
    visual:'ring orb with slash, straight glyph trail' },
  { id:'aegis', name:'aegis orb', kind:'orb', rarity:'uncommon', family:'aegis',
    tags:{ element:'shield', behavior:'bounce', effect:'armor', trigger:'on-hit' },
    dmg:2, cooldown:1.6, speed:360, radius:10, hits:4, armorPerHit:3,
    desc:'barely damages. every hit grants firewall armor.',
    visual:'big hexagon orb, plating grows on the firewall' },
  { id:'venom', name:'venom drop', kind:'orb', rarity:'uncommon', family:'venom',
    tags:{ element:'poison', behavior:'bounce', effect:'venom', trigger:'on-hit' },
    dmg:4, cooldown:1.0, speed:400, radius:7, hits:5, venomDps:5, venomTime:3,
    desc:'poison stacks and drains. bypasses armor.',
    visual:'droplet orb, skull-glyph drip particles' },
  { id:'boomerang', name:'boomerang', kind:'orb', rarity:'uncommon', family:'kinetic',
    tags:{ element:'neutral', behavior:'boomerang', effect:null, trigger:'on-hit' },
    dmg:9, cooldown:1.8, speed:460, radius:8, hits:99,
    desc:'flies to the bottom, returns to the launcher, pierces both ways.',
    visual:'spinning chevron, arc trail' },
  { id:'siphon', name:'siphon', kind:'orb', rarity:'rare', family:'venom',
    tags:{ element:'void', behavior:'bounce', effect:'vampire', trigger:'on-hit' },
    dmg:8, cooldown:1.3, speed:420, radius:7, hits:5, vampirePct:0.25,
    desc:'vampire: a share of damage dealt returns as firewall armor.',
    visual:'ring orb, tether line back to the firewall on drain' },
  { id:'thornseed', name:'thorn seed', kind:'orb', rarity:'rare', family:'verdant',
    tags:{ element:'wood', behavior:'pierce', effect:'root-slow', trigger:'on-hit' },
    dmg:9, cooldown:1.7, speed:480, radius:6, hits:99, slowPct:0.3, slowTime:1.6,
    desc:'piercing thorn that roots a whole lane.',
    visual:'leaf spear, root lines along its path' },
];

// passives: stat boosts, rule-benders, tradeoffs. every one has a visual delta.
const PASSIVES = [
  { id:'sudo', name:'sudo', kind:'passive', rarity:'common', family:null,
    tags:{ element:'neutral', scaling:'damage', trigger:'periodic' },
    desc:'+18% damage. you are root now.', visual:'root glyph # orbits the launcher',
    apply:s=>{ s.dmgMul *= 1.18; } },
  { id:'overclock', name:'overclock', kind:'passive', rarity:'common', family:null,
    tags:{ element:'neutral', scaling:'cooldown', trigger:'periodic' },
    desc:'-12% orb cooldowns.', visual:'launcher ring spins faster, motion-blur trails',
    apply:s=>{ s.cdMul *= 0.88; } },
  { id:'entropy', name:'entropy', kind:'passive', rarity:'uncommon', family:null,
    tags:{ element:'neutral', scaling:'luck', trigger:'periodic' },
    desc:'+3 luck: rarer offers, better jackpots.', visual:'sparkle motes around the launcher',
    apply:s=>{ s.luck += 3; } },
  { id:'plating', name:'plating', kind:'passive', rarity:'common', family:'aegis',
    tags:{ element:'shield', scaling:'defense', defense:'armor', trigger:'periodic' },
    desc:'+40 armor cap, +25 armor now.', visual:'extra plating segments on the firewall',
    apply:(s,g)=>{ s.armorCap += 40; g.armor = Math.min(s.armorCap, g.armor + 25); } },
  { id:'fortress', name:'fortress theorem', kind:'passive', rarity:'rare', family:'aegis',
    tags:{ element:'shield', scaling:'defense', defense:'fortify', trigger:'periodic' },
    desc:'defense converts: +1% damage per 4 armor cap.', visual:'sigil ward ring thickens around the firewall',
    apply:s=>{ s.fortress += 0.25; } },
  { id:'thorns', name:'thorns', kind:'passive', rarity:'uncommon', family:'aegis',
    tags:{ element:'shield', defense:'thorns', trigger:'on-breach' },
    desc:'enemies chewing the firewall take retribution damage.', visual:'spikes grow along the firewall line',
    apply:s=>{ s.thorns += 9; } },
  { id:'rooted', name:'rooted process', kind:'passive', rarity:'rare', family:'aegis',
    tags:{ element:'shield', defense:'block', trigger:'periodic' },
    desc:'standing still builds block: up to -60% firewall damage taken. moving resets it.',
    visual:'roots grow from the launcher while still; block pips fill',
    apply:s=>{ s.stillness = true; } },
  { id:'chainrxn', name:'chain reaction', kind:'passive', rarity:'rare', family:'pyro',
    tags:{ element:'fire', effect:'burn', trigger:'on-kill' },
    desc:'burning enemies explode on death, igniting neighbors.', visual:'explosion rings with triangle shards',
    apply:s=>{ s.chainReaction = true; } },
  { id:'deep roots', name:'deep roots', kind:'passive', rarity:'uncommon', family:'verdant',
    tags:{ element:'wood', effect:'root-slow', trigger:'on-hit' },
    desc:'root-slow is 50% stronger and lasts longer.', visual:'root tendrils get thicker and branch',
    apply:s=>{ s.rootMul *= 1.5; } },
  { id:'photosynthesis', name:'photosynthesis', kind:'passive', rarity:'uncommon', family:'verdant',
    tags:{ element:'wood', scaling:'xp', trigger:'periodic' },
    desc:'+15% xp, roots drink the light.', visual:'leaves sprout along the firewall line',
    apply:s=>{ s.xpMul *= 1.15; } },
  { id:'canopy', name:'canopy', kind:'passive', rarity:'rare', family:'verdant',
    tags:{ element:'wood', defense:'armor', trigger:'periodic' },
    desc:'+30 armor cap; armor regrows 1/s.', visual:'canopy arc over the firewall, leaves falling',
    apply:s=>{ s.armorCap += 30; s.armorRegen = (s.armorRegen||0) + 1; } },
  { id:'fang', name:'vampire fang', kind:'passive', rarity:'rare', family:'venom',
    tags:{ element:'poison', effect:'vampire', trigger:'on-hit' },
    desc:'all orbs gain vampire: 8% of damage returns as armor.', visual:'tether threads from hits to the firewall',
    apply:s=>{ s.vampirePct += 0.08; } },
  { id:'checksum', name:'checksum', kind:'passive', rarity:'uncommon', family:'kinetic',
    tags:{ element:'neutral', scaling:'crit', trigger:'periodic' },
    desc:'every 11th orb fired crits for 3×.', visual:'the 11th orb is a big starred orb; counter pips under launcher',
    apply:s=>{ s.checksum = true; } },
  { id:'echo', name:'echo', kind:'passive', rarity:'epic', family:'void',
    tags:{ element:'void', behavior:'summon', trigger:'periodic' },
    desc:'every 4s, a ghost copy of a random orb fires itself.', visual:'translucent echo launcher beside the real one',
    apply:s=>{ s.echo = true; } },
  { id:'gc', name:'garbage collector', kind:'passive', rarity:'uncommon', family:null,
    tags:{ element:'neutral', scaling:'xp', trigger:'on-kill' },
    desc:'+25% xp. nothing is wasted.', visual:'xp motes stream from kills to the meter',
    apply:s=>{ s.xpMul *= 1.25; } },
  { id:'bloodpact', name:'blood pact', kind:'passive', rarity:'rare', family:'venom',
    tags:{ element:'poison', scaling:'damage', trigger:'periodic' },
    desc:'+45% damage, -25% firewall max hp.', visual:'firewall line cracks and drips glyphs',
    apply:(s,g)=>{ s.dmgMul *= 1.45; g.fwMax *= 0.75; g.fw = Math.min(g.fw, g.fwMax); } },
  { id:'rainbow', name:'rainbow', kind:'passive', rarity:'epic', family:null,
    tags:{ element:'neutral', scaling:'damage', trigger:'periodic' },
    desc:'+12% damage per distinct element in your build.', visual:'prism shards orbit, one per element owned',
    apply:s=>{ s.rainbow += 0.12; } },
  { id:'monoculture', name:'monoculture', kind:'passive', rarity:'epic', family:null,
    tags:{ element:'neutral', scaling:'damage', trigger:'periodic' },
    desc:'+8% damage per point in your deepest element.', visual:'one huge glyph of your deepest element behind the launcher',
    apply:s=>{ s.monoculture += 0.08; } },
  { id:'daemon', name:'daemon', kind:'passive', rarity:'legendary', family:'void',
    tags:{ element:'void', behavior:'summon', trigger:'periodic' },
    desc:'a daemon orbits the field, firing null shards on its own.', visual:'small ∅ daemon circling the field',
    apply:s=>{ s.daemon = true; } },
  { id:'wildfire heart', name:'wildfire heart', kind:'passive', rarity:'mythic', family:'pyro',
    tags:{ element:'fire', effect:'burn', trigger:'on-hit' },
    desc:'burn damage ×3 and burn spreads to nearby enemies.', visual:'firewall line itself smolders with triangle flames',
    apply:s=>{ s.burnMul *= 3; s.burnSpread = true; } },
];

// anomalous: game-breaking power, curses rolled per offer from a themed pool,
// shown on the card before picking (spec §5, oz 2026-12-18).
const ANOMALOUS = [
  { id:'rmrf', name:'rm -rf /', kind:'passive', rarity:'anomalous', family:'void',
    tags:{ element:'void', scaling:'damage', trigger:'periodic' }, curseCount:2,
    desc:'damage ×2.2. delete everything, including parts of yourself.',
    visual:'field edges glitch and tear; deleted glyphs rain',
    cursePool:[
      { id:'c-fw',    text:'curse: -30% firewall max hp', apply:(s,g)=>{ g.fwMax*=0.7; g.fw=Math.min(g.fw,g.fwMax); } },
      { id:'c-norepair', text:'curse: skip-to-heal repairs nothing', apply:s=>{ s.noRepair=true; } },
      { id:'c-xp',    text:'curse: -25% xp gain', apply:s=>{ s.xpMul*=0.75; } },
      { id:'c-speed', text:'curse: horde moves 15% faster', apply:s=>{ s.hordeSpeedMul*=1.15; } },
      { id:'c-offline', text:'curse: a random orb goes offline for 5s every 30s', apply:s=>{ s.orbOffline=true; } },
    ],
    apply:s=>{ s.dmgMul *= 2.2; } },
];

// cursed: card lists ONLY negatives. secret compounding upside, leveled to max
// power; price steepens, payoff gets insane (spec §5). cap 5, anomalous breaks it.
const CURSED = [
  { id:'techdebt', name:'technical debt', kind:'passive', rarity:'cursed', family:'venom',
    tags:{ element:'poison', scaling:'damage', trigger:'periodic' }, maxLevel:5,
    negatives: lvl => [
      `-${8*lvl}% damage`, `-${6*lvl}% xp gain`, `horde +${4*lvl}% speed`,
    ],
    desc:'it compiles. nobody knows why. nobody touches it.',
    visual:'cracks spread across the field edges; palette shifts sickly',
    // visible price, applied per level taken (incremental):
    apply:(s,g,lvl)=>{ s.dmgMul*=0.92; s.xpMul*=0.94; s.hordeSpeedMul*=1.04; },
    // secret payoff: compounding, overtakes the price by level 3, insane by 5.
    // recorded in codex as observed after the run, never shown on the card.
    secret: lvl => ({ dmgMul: Math.pow(1.35, lvl), cdMul: Math.pow(0.94, lvl),
                       note:`observed: damage compounds ×${Math.pow(1.35,lvl).toFixed(2)}, cooldowns shrink` }),
  },
];

// secret line shape (v1: one line, run-rolled availability, description ???).
const SECRET = [
  { id:'duck', name:'???', kind:'passive', rarity:'rare', family:null, secret:true, maxLevel:4,
    tags:{ element:'neutral', behavior:'summon', trigger:'periodic' },
    desc:'???', visual:'a small duck. then more ducks. then—',
    apply:(s,g,lvl)=>{ s.ducks = lvl; } },
];

const ENEMIES = [
  { id:'shambler', name:'shambler', hp:16, speed:26, radius:15, dmg:4, xp:1, shape:'blob', from:0, weight:10 },
  { id:'runner',   name:'runner',   hp:10, speed:52, radius:12, dmg:3, xp:1, shape:'dart', from:25, weight:6 },
  { id:'brute',    name:'brute',    hp:70, speed:17, radius:24, dmg:10, xp:3, shape:'block', from:55, weight:4 },
  { id:'splitter', name:'fork()',   hp:22, speed:30, radius:16, dmg:4, xp:2, shape:'blob', from:80, weight:4, splits:2 },
  { id:'shielder', name:'shielder', hp:55, speed:20, radius:20, dmg:2, xp:3, shape:'hexagon', from:95, weight:3, forceAffinity:'shield' },
];

const AFFIXES = [
  { id:'armored', name:'armored', rarity:'uncommon', glyph:'▦', hpMul:1.6, armor:14 },
  { id:'swift', name:'swift', rarity:'uncommon', glyph:'»', speedMul:1.55 },
  { id:'regen', name:'regenerating', rarity:'rare', glyph:'↻', regen:3 },
  { id:'thorned', name:'thorned', rarity:'rare', glyph:'✦', thorn:2 },
  { id:'explosive', name:'explosive', rarity:'epic', glyph:'✸', explode:26 },
  { id:'vampiric', name:'vampiric', rarity:'epic', glyph:'♥', vampHeal:0.5 },
  { id:'mythic-affix', name:'anomalous process', rarity:'mythic', glyph:'☠', hpMul:2.6, speedMul:1.25, armor:20 },
];

const ELITE_NAMES = ['rootkit','null pointer','fork bomb','pop-up imp','captcha golem','segfault','buffer overflow','zombie process','kernel panic','memory leak'];

// phase boss (v1: one, bespoke mechanic): captcha golem — invulnerable except
// during vulnerability windows opened by hitting its orbiting glyph runes.
const BOSS = { id:'captcha', name:'captcha golem', at:140, hp:900, speed:11, radius:44, dmg:16, xp:40,
  mechanic:'shielded: hit the orbiting glyph runes to open a vulnerability window' };

const PHASES = [
  { at:0,   name:'boot',              banner:null },
  { at:55,  name:'escalation',        banner:'warning: escalation' },
  { at:110, name:'corruption',        banner:'warning: corruption spreading' },
  { at:170, name:'kernel panic',      banner:'warning: kernel panic approaches' },
  { at:240, name:'overclock',         banner:'warning: overclock — hold the line' },
];

// set bonuses: points-based, hidden until unlocked (spec §4).
const SET_BONUSES = [
  { id:'kindling', name:'kindling (fire set)', element:'fire', threshold:5, evolved:9,
    desc:'burn damage ×2; evolved: burning enemies take +25% from everything',
    visual:'triangle flames lick along the firewall' },
  { id:'masterofnone', name:'master of none (diversity set)', diversity:4, threshold:4, evolved:6,
    desc:'+20% damage and +3 luck for a rainbow build; evolved: +40% and +6',
    visual:'prism ring around the launcher, one segment per element' },
];

// authored pair synergy (spec §4): tag threshold + authored pairs.
const PAIR_SYNERGIES = [
  { id:'wildfire', name:'wildfire', needs:['burn','root-slow'],
    desc:'rooted enemies burn twice as hard', visual:'roots catch fire where they hold enemies' },
];

// ultimates: taxonomy of endings. hard phase gate, deep commitment (spec §7).
const ULTIMATES = [
  { id:'nullify', name:'nullify', element:'void', trigger:'chosen', gate:115, points:7,
    ending:'process exited with code 0', glyph:'∅',
    desc:'take this card and the level is swallowed, including you. by decision.' },
  { id:'worldtree', name:'world tree', element:'wood', trigger:'inevitable', gate:115, points:7,
    ending:'root access granted', glyph:'木',
    desc:'roots have been creeping all run. when they complete, the firewall is a trunk and the horde is forest. you cannot stop it.' },
  { id:'supernova', name:'supernova', element:'fire', trigger:'armed', gate:115, points:7,
    ending:'thermal shutdown', glyph:'🜂',
    desc:'armed. the launcher becomes a star when you fire it. every second you wait is greed.' },
];

// tuning defaults: hidden panel edits these live; values reportable (spec §10).
const TUNING_DEFAULTS = {
  orbSpeed: 1, orbDamage: 1, enemyHp: 1, enemySpeed: 1, spawnRate: 1,
  firewallHp: 120, xpRate: 1, rarityLuck: 0,
  gravity: 620, restitution: 0.45, // pachinko fall, low bounce (oz playtest 2026-12-18)
  barricadeKnockback: 155, barricadeStun: 0.26, // impact weight at the firewall (oz round 2)
};
