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
  holy:    { glyph: '☀', shape: 'sun',      name: 'holy' },
  dark:    { glyph: '☾', shape: 'crescent', name: 'dark' },
  frost:   { glyph: '❄', shape: 'snow',     name: 'frost' },
  earth:   { glyph: '🜃', shape: 'block',    name: 'earth' },
  metal:   { glyph: '金', shape: 'diamond',  name: 'metal' },
  lightning:{ glyph: '⚡', shape: 'bolt',    name: 'lightning' },
  air:     { glyph: '🜁', shape: 'swirl',    name: 'air' },
  chaos:   { glyph: '✳', shape: 'star',     name: 'chaos' },
};

// colorblind palettes: element -> color. shapes/glyphs always carry identity;
// palette only changes the color channel (spec §8). default is protanomaly-safe:
// reds pushed bright toward orange/magenta, nothing important on the red-green axis.
const PALETTES = {
  protanomaly:   { neutral:'#c9d4e6', fire:'#ffb454', wood:'#7ee787', void:'#59d8ff', shield:'#e6eefc', poison:'#ff7ad9' , holy:'#ffe9a8', dark:'#b388ff', frost:'#a8e6ff', earth:'#c9a86a', metal:'#e8e8f0', lightning:'#ffe14d', air:'#b8f0e0', chaos:'#ff9de2' },
  protanopia:    { neutral:'#c9d4e6', fire:'#ffc44d', wood:'#8fd0ff', void:'#4dd2ff', shield:'#f2f6ff', poison:'#ff8ae2' , holy:'#fff3b0', dark:'#c39bff', frost:'#a8e6ff', earth:'#c9a86a', metal:'#e8e8f0', lightning:'#ffe14d', air:'#b8f0e0', chaos:'#ff9de2' },
  deuteranomaly: { neutral:'#c9d4e6', fire:'#ff9e4d', wood:'#ffe14d', void:'#59b7ff', shield:'#e6eefc', poison:'#ff7ad9' , holy:'#fff7cc', dark:'#7c6cff', frost:'#a8e6ff', earth:'#c9a86a', metal:'#e8e8f0', lightning:'#ffe14d', air:'#b8f0e0', chaos:'#ff9de2' },
  deuteranopia:  { neutral:'#c9d4e6', fire:'#ffb84d', wood:'#fff06b', void:'#4da6ff', shield:'#f2f6ff', poison:'#ff8ae2' , holy:'#fff7cc', dark:'#7c6cff', frost:'#a8e6ff', earth:'#c9a86a', metal:'#e8e8f0', lightning:'#ffe14d', air:'#b8f0e0', chaos:'#ff9de2' },
  tritanomaly:   { neutral:'#d8d8d8', fire:'#ff8a5c', wood:'#a8e063', void:'#ff7ad9', shield:'#ffffff', poison:'#b388ff' , holy:'#ffe9a8', dark:'#5c6cff', frost:'#a8e6ff', earth:'#c9a86a', metal:'#e8e8f0', lightning:'#ffe14d', air:'#b8f0e0', chaos:'#ff9de2' },
  tritanopia:    { neutral:'#d8d8d8', fire:'#ff7a59', wood:'#c0e88a', void:'#ff6bd5', shield:'#ffffff', poison:'#c39bff' , holy:'#ffe9a8', dark:'#5c6cff', frost:'#a8e6ff', earth:'#c9a86a', metal:'#e8e8f0', lightning:'#ffe14d', air:'#b8f0e0', chaos:'#ff9de2' },
  achromatopsia: { neutral:'#bdbdbd', fire:'#f2f2f2', wood:'#8a8a8a', void:'#d9d9d9', shield:'#ffffff', poison:'#6e6e6e' , holy:'#ffffff', dark:'#4d4d4d', frost:'#a8e6ff', earth:'#c9a86a', metal:'#e8e8f0', lightning:'#ffe14d', air:'#b8f0e0', chaos:'#ff9de2' },
  standard:      { neutral:'#c9d4e6', fire:'#ff5c39', wood:'#4ade80', void:'#a78bfa', shield:'#e6eefc', poison:'#84cc16' , holy:'#ffd60a', dark:'#6d28d9', frost:'#a8e6ff', earth:'#c9a86a', metal:'#e8e8f0', lightning:'#ffe14d', air:'#b8f0e0', chaos:'#ff9de2' },
};

// affinity multipliers: attacker element -> defender affinity.
// cycles adapted to the v1 element set (spec §3): fire burns wood, wood roots
// crack shield, void deletes poison, poison bypasses armor (handled in damage),
// shield resists everything moderately, same element resists itself, never immune.
for (const pal of Object.values(PALETTES)) Object.assign(pal, {
  frost:'#a8e6ff', earth:'#c9a86a', metal:'#d8dee9', lightning:'#fff06b', air:'#b8f2e6', chaos:'#ff7ad9',
});
PALETTES.achromatopsia.frost='#e8e8e8'; PALETTES.achromatopsia.earth='#7a7a7a';
PALETTES.achromatopsia.metal='#c8c8c8'; PALETTES.achromatopsia.lightning='#f5f5f5';
PALETTES.achromatopsia.air='#a8a8a8'; PALETTES.achromatopsia.chaos='#909090';

const AFFINITY = {
  neutral: { neutral:1,    fire:1,    wood:1,    void:1,    shield:0.8, poison:1,    holy:1,    dark:1 },
  fire:    { neutral:1,    fire:0.7,  wood:1.5,  void:1,    shield:0.8, poison:1.3,  holy:1,    dark:1.1 },
  wood:    { neutral:1,    fire:0.75, wood:0.7,  void:1,    shield:1.4, poison:0.85, holy:1,    dark:0.9 },
  void:    { neutral:1.1,  fire:1,    wood:1,    void:0.7,  shield:1.2, poison:1.4,  holy:1.3,  dark:1.3 },
  shield:  { neutral:0.6,  fire:0.6,  wood:0.6,  void:0.6,  shield:0.6, poison:0.6,  holy:0.6,  dark:0.6 },
  poison:  { neutral:1,    fire:0.75, wood:1.15, void:0.75, shield:1.1, poison:0.7,  holy:0.8,  dark:1.1 },
  holy:    { neutral:1,    fire:1,    wood:1,    void:1.3,  shield:0.9, poison:1.2,  holy:0.7,  dark:1.5 },
  dark:    { neutral:1.05, fire:0.9,  wood:1.1,  void:0.75, shield:0.9, poison:1,    holy:1.5,  dark:0.7 },
};

// fill affinity matrix for the expanded element set: defaults first
// (same-element resists 0.7, shield resists 0.8, never immune), then the
// wheel: wood parts earth, earth dams frost/water, frost extinguishes fire,
// fire melts metal, metal chops wood; lightning beats frost/metal, loses to
// earth; air disperses poison; void nullifies chaos.
for (const atk of Object.keys(ELEMENTS)){
  AFFINITY[atk] = AFFINITY[atk] || {};
  for (const def of Object.keys(ELEMENTS))
    if (AFFINITY[atk][def] == null)
      AFFINITY[atk][def] = atk===def ? 0.7 : def==='shield' ? 0.8 : atk==='shield' ? 0.6 : 1;
}
Object.assign(AFFINITY.frost,     { fire:1.5, earth:0.85, lightning:0.75 });
Object.assign(AFFINITY.fire,      { frost:1.2, metal:1.5, air:1.2 });
Object.assign(AFFINITY.earth,     { lightning:1.5, poison:1.2, frost:1.3, air:1.2 });
Object.assign(AFFINITY.wood,      { earth:1.5 });
Object.assign(AFFINITY.metal,     { wood:1.5, shield:1.3, earth:0.85 });
Object.assign(AFFINITY.lightning, { frost:1.5, metal:1.4, earth:0.6, air:1.2 });
Object.assign(AFFINITY.air,       { poison:1.3, earth:0.8, fire:0.85 });
Object.assign(AFFINITY.chaos,     { neutral:1.15, fire:1.15, wood:1.15, shield:1.0, poison:1.15, holy:1.15, dark:1.15, frost:1.15, earth:1.15, metal:1.15, lightning:1.15, air:1.15 });
Object.assign(AFFINITY.void,      { chaos:1.3, frost:1.1, earth:1.1, metal:1.1, lightning:1.1, air:1.1 });
Object.assign(AFFINITY.holy,      { chaos:1.2 });
Object.assign(AFFINITY.dark,      { chaos:1.2 });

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
  kinetic: { glyph: '➤', name: 'kinetic', verb:'verb: momentum — damage scales with ball speed' },
  pyro:    { glyph: '🜂', name: 'pyro', verb:'verb: ignite — burn spreads and pops' },
  verdant: { glyph: '木', name: 'verdant', verb:'verb: root — slows and drags the horde' },
  void:    { glyph: '∅', name: 'void', verb:'verb: delete — pierces, strips, nullifies' },
  aegis:   { glyph: '⬡', name: 'aegis (shield/block)', verb:'verb: fortify — armor, block, thorns' },
  venom:   { glyph: '☠', name: 'venom', verb:'verb: drain — poison and vampire transfer' },
  lumen:   { glyph: '☀', name: 'lumen (holy)', verb:'verb: cleanse — strips affixes, repairs' },
  umbral:  { glyph: '☾', name: 'umbral (dark)', verb:'verb: curse — stacks amplify everything' },
  rime:    { glyph: '❄', name: 'rime (frost)', verb:'verb: chill — slows toward frozen' },
  storm:   { glyph: '⚡', name: 'storm (lightning/air)', verb:'verb: arc — chain lightning and knockback' },
  terra:   { glyph: '🜃', name: 'terra (earth/metal)', verb:'verb: slam — knockback, shred, magnet' },
};

// aoe is a tag with a mode (oz 2026-12-18): behavior:'aoe' + aoe:{mode,element}.
// mode decides where the area lives; element decides what happens inside it.
//   aura  = traveling ring carried by the orb while fired (searing area)
//   pool  = zone left where the orb hits/expires (napalm)
//   burst = instant area on hit/death (chain reaction, halo pulse)
// per-orb/per-passive variants are data: give content an `aoe` field.
const AOE_MODES = {
  aura:  'traveling ring around the orb',
  pool:  'zone left on hit/expire',
  burst: 'instant area on hit/death',
};
const AOE_EFFECTS = { // element -> what the area does inside
  fire:'burns/ignites', wood:'roots/slows', void:'deletes (ticks + armor strip)',
  shield:'grants armor / ward pulse', poison:'venom ticks', holy:'cleanses affixes',
  dark:'curse stacks', neutral:'plain damage', frost:'chills (backlog element)',
};

// orbs: loadout types, each on its own cooldown. behavior/effect/trigger tags.
const ORBS = [
  { id:'pebble', name:'pebble', kind:'orb', rarity:'common', family:'kinetic',
    tags:{ element:'neutral', behavior:'bounce', effect:null, trigger:'on-hit' },
    dmg:7, cooldown:0.55, speed:430, radius:7, hits:6,
    desc:'bounces through the horde.',
    visual:'plain circle, short dotted trail' },
  { id:'ember', name:'ember', kind:'orb', rarity:'common', family:'pyro',
    provides:['burn'],
    tags:{ element:'fire', behavior:'bounce', effect:'burn', trigger:'on-hit' },
    dmg:6, cooldown:0.8, speed:410, radius:7, hits:5, burnDps:4, burnTime:2.5,
    desc:'sets what it touches burning.',
    visual:'triangle orb, flame-shaped particles' },
  { id:'seed', name:'seed', kind:'orb', rarity:'common', family:'verdant',
    provides:['root-slow'],
    tags:{ element:'wood', behavior:'bounce', effect:'root-slow', trigger:'on-hit' },
    dmg:5, cooldown:0.9, speed:390, radius:7, hits:6, slowPct:0.45, slowTime:2,
    desc:'roots what it touches: slowed, sprouting.',
    visual:'leaf orb, root tendrils on slowed enemies' },
  { id:'nullshard', name:'null shard', kind:'orb', rarity:'rare', family:'void',
    tags:{ element:'void', behavior:'pierce', effect:null, trigger:'on-hit' },
    dmg:11, cooldown:1.4, speed:520, radius:6, hits:99,
    desc:'pierces straight through, partially ignores armor.',
    visual:'ring orb with slash, straight glyph trail' },
  { id:'aegis', name:'aegis orb', kind:'orb', rarity:'uncommon', family:'aegis',
    provides:['armor'],
    tags:{ element:'shield', behavior:'bounce', effect:'armor', trigger:'on-hit' },
    dmg:2, cooldown:1.6, speed:360, radius:10, hits:4, armorPerHit:3,
    desc:'every hit grants firewall armor.',
    visual:'big hexagon orb, plating grows on the firewall' },
  { id:'venom', name:'venom drop', kind:'orb', rarity:'uncommon', family:'venom',
    provides:['venom'],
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
    provides:['vampire'],
    tags:{ element:'void', behavior:'bounce', effect:'vampire', trigger:'on-hit' },
    dmg:8, cooldown:1.3, speed:420, radius:7, hits:5, vampirePct:0.25,
    desc:'a share of damage dealt returns as firewall armor.',
    visual:'ring orb, tether line back to the firewall on drain' },
  { id:'thornseed', name:'thorn seed', kind:'orb', rarity:'rare', family:'verdant',
    provides:['root-slow'],
    tags:{ element:'wood', behavior:'pierce', effect:'root-slow', trigger:'on-hit' },
    dmg:9, cooldown:1.7, speed:480, radius:6, hits:99, slowPct:0.3, slowTime:1.6,
    desc:'piercing thorn that roots a whole lane.',
    visual:'leaf spear, root lines along its path' },
  { id:'halo', name:'halo', kind:'orb', rarity:'uncommon', family:'lumen',
    provides:['cleanse'], aoe:{ mode:'burst', element:'holy', radius:78 },
    tags:{ element:'holy', behavior:'aoe', effect:'cleanse', trigger:'on-hit' },
    dmg:9, cooldown:1.9, speed:330, radius:13, hits:4,
    desc:'each hit pulses: bonus vs dark/void, strips enemy affixes.',
    visual:'sun orb with ray ticks, ✚ spokes at true pulse radius on hit' },
  { id:'umbra', name:'umbra', kind:'orb', rarity:'rare', family:'umbral',
    provides:['curse'], aoe:{ mode:'aura', element:'dark', radius:0 },
    tags:{ element:'dark', behavior:'ghost', effect:'curse', trigger:'on-hit' },
    dmg:6, cooldown:1.5, speed:380, radius:9, hits:99,
    desc:'passes through the horde, cursing what it touches. curse stacks amplify damage taken.',
    visual:'crescent orb, ☾ stack counter over cursed enemies' },
  { id:'frostbite', name:'frostbite', kind:'orb', rarity:'common', family:'rime',
    provides:['chill'],
    tags:{ element:'frost', behavior:'bounce', effect:'chill', trigger:'on-hit' },
    dmg:5, cooldown:0.85, speed:400, radius:7, hits:5, slowPct:0.38, slowTime:2.2,
    desc:'water with detail: chills what it touches, deep and slow.',
    visual:'snowflake orb, ❄ marker over chilled enemies' },
  { id:'glacier', name:'glacier', kind:'orb', rarity:'rare', family:'rime',
    provides:['chill'], aoe:{ mode:'aura', element:'frost', radius:44 },
    tags:{ element:'frost', behavior:'aoe', effect:'chill', trigger:'periodic' },
    dmg:4, cooldown:2.2, speed:280, radius:12, hits:4, slowPct:0.3, slowTime:1.6,
    desc:'enemies near it slow, hit or not.',
    visual:'big snow orb, ❄ ticks at true aura radius, no fill' },
  { id:'boulder', name:'boulder', kind:'orb', rarity:'uncommon', family:'terra',
    provides:['knockback'],
    tags:{ element:'earth', behavior:'bounce', effect:'knockback', trigger:'on-hit' },
    dmg:12, cooldown:1.6, speed:320, radius:12, hits:4, knockback:150,
    desc:'knocks the horde back down-field.',
    visual:'block orb, dust glyphs, enemies visibly shoved' },
  { id:'shrapnel', name:'shrapnel', kind:'orb', rarity:'uncommon', family:'terra',
    provides:['shred'],
    tags:{ element:'metal', behavior:'pierce', effect:'shred', trigger:'on-hit' },
    dmg:8, cooldown:1.2, speed:500, radius:6, hits:99, shred:8,
    desc:'metal pierces a lane and shreds enemy armor.',
    visual:'diamond orb, armor plates crack off in glyphs' },
  { id:'tesla', name:'tesla coil', kind:'orb', rarity:'rare', family:'storm',
    provides:['chain'],
    tags:{ element:'lightning', behavior:'bounce', effect:'chain', trigger:'on-hit' },
    dmg:7, cooldown:1.3, speed:440, radius:7, hits:4, chain:2,
    desc:'hits arc to nearby enemies.',
    visual:'bolt orb, ⚡ arc lines jump between enemies' },
  { id:'gust', name:'gust', kind:'orb', rarity:'common', family:'storm',
    provides:['knockback'],
    tags:{ element:'air', behavior:'bounce', effect:'knockback', trigger:'on-hit' },
    dmg:4, cooldown:0.7, speed:480, radius:8, hits:5, knockback:110,
    desc:'little damage, shoves everything it touches back.',
    visual:'swirl orb, spiral trail, enemies blown down-field' },
  { id:'chaosorb', name:'chaos orb', kind:'orb', rarity:'epic', family:null,
    provides:['chaos'],
    tags:{ element:'chaos', behavior:'bounce', effect:'chaos', trigger:'on-hit' },
    dmg:9, cooldown:1.1, speed:420, radius:8, hits:5,
    desc:'rolls its element on every hit.',
    visual:'star orb, element glyph flickers above it each hit' },
  { id:'fireburst', name:'fireburst', kind:'orb', rarity:'uncommon', family:'pyro',
    provides:['burn'], aoe:{ mode:'burst', element:'fire', radius:62 },
    tags:{ element:'fire', behavior:'aoe', effect:'burn', trigger:'on-hit' },
    dmg:8, cooldown:1.5, speed:380, radius:9, hits:2, explode:14, burnDps:4, burnTime:2,
    desc:'explodes on hit, igniting the cluster.',
    visual:'triangle orb, ✸ burst ring with triangle shards' },
  { id:'searingorb', name:'searing orb', kind:'orb', rarity:'rare', family:'pyro',
    provides:['burn'], aoe:{ mode:'aura', element:'fire', radius:40 },
    tags:{ element:'fire', behavior:'aoe', effect:'burn', trigger:'periodic' },
    dmg:6, cooldown:1.6, speed:360, radius:9, hits:4, burnDps:4, burnTime:2.2,
    desc:'enemies near it burn, hit or not.',
    visual:'triangle orb, faint true-radius fire ring + flame ticks, pulse ring on nova' },
  { id:'lodestone', name:'lodestone', kind:'orb', rarity:'rare', family:'terra',
    provides:['magnet'],
    tags:{ element:'metal', behavior:'magnet', effect:'magnet', trigger:'periodic' },
    dmg:5, cooldown:1.8, speed:340, radius:10, hits:5, magnet:95,
    desc:'drags nearby enemies toward it as it falls.',
    visual:'diamond orb, drag lines + inward chevrons, enemies slide toward it' },
  { id:'sprout', name:'sprout', kind:'orb', rarity:'uncommon', family:'verdant',
    provides:['root-slow'],
    tags:{ element:'wood', behavior:'splitter', effect:'root-slow', trigger:'on-hit' },
    dmg:6, cooldown:1.4, speed:400, radius:8, hits:3, slowPct:0.3, slowTime:1.5, split:2,
    desc:'splits into two sprouts on first hit; they root what they touch.',
    visual:'leaf orb that forks into smaller leaves' },
];

// passives: stat boosts, rule-benders, tradeoffs. every one has a visual delta.
// passives: stat boosts, rule-benders, tradeoffs. every one has a visual delta.
// leveling is qualitative (oz round 3): `levels[lvl-1]` is the delta text for
// taking that level, apply(s,g,lvl) applies exactly that level's delta (rebuild
// calls it once per owned level, so apply must stay a pure stat derivation —
// no one-time grants, no mutating run state beyond fwMax which rebuild resets).
// `requires` gates dead-without-X content out of the offer pool until a
// provider is in the build (see provides on orbs/passives).
const PASSIVES = [
  { id:'sudo', name:'sudo', kind:'passive', rarity:'common', family:null,
    tags:{ element:'neutral', scaling:'damage', trigger:'periodic' },
    desc:'+18% damage. you are root now.', visual:'root glyph # orbits the launcher',
    levels:['+18% damage','+15% damage, cooldowns 4% faster','+5% crit chance (2×)',
      '+20% damage, orbs 10% bigger','execute: enemies under 15% hp take +50% damage'],
    beyond:'+12% damage, +2% crit chance',
    apply:(s,g,lvl)=>{ if(lvl===1)s.dmgMul*=1.18; else if(lvl===2){s.dmgMul*=1.15;s.cdMul*=0.96;}
      else if(lvl===3)s.critChance+=0.05; else if(lvl===4){s.dmgMul*=1.20;s.orbRadiusMul*=1.10;}
      else if(lvl===5)s.execute+=0.5; else {s.dmgMul*=1.12;s.critChance+=0.02;} } },
  { id:'overclock', name:'overclock', kind:'passive', rarity:'common', family:null,
    tags:{ element:'neutral', scaling:'cooldown', trigger:'periodic' },
    desc:'-12% orb cooldowns.', visual:'gear ticks around the launcher, ⚙ glyph',
    levels:['cooldowns -12%','cooldowns -10%, orbs 8% faster','orbs survive +1 hit',
      'cooldowns -12%, orbs 10% faster','kills refund 0.15s of every cooldown'],
    beyond:'cooldowns -6%, orbs 5% faster',
    apply:(s,g,lvl)=>{ if(lvl===1)s.cdMul*=0.88; else if(lvl===2){s.cdMul*=0.90;s.orbSpeedMul*=1.08;}
      else if(lvl===3)s.orbHitsBonus+=1; else if(lvl===4){s.cdMul*=0.88;s.orbSpeedMul*=1.10;}
      else if(lvl===5)s.cdRefundOnKill+=0.15; else {s.cdMul*=0.94;s.orbSpeedMul*=1.05;} } },
  { id:'entropy', name:'entropy', kind:'passive', rarity:'uncommon', family:null,
    tags:{ element:'neutral', scaling:'luck', trigger:'periodic' },
    desc:'+3 luck: rarer offers, better jackpots.', visual:'sparkle motes around the launcher',
    levels:['+3 luck','+3 luck, zero-day slots fill twice as fast','fortune turns twice as fast after a dry spell',
      '+4 luck','+4 luck; dry spells also feed the zero-day meter'],
    beyond:'+3 luck',
    apply:(s,g,lvl)=>{ if(lvl===1)s.luck+=3; else if(lvl===2){s.luck+=3;s.zeroDayBonus+=1;}
      else if(lvl===3)s.pityRate*=2; else if(lvl===4)s.luck+=4;
      else if(lvl===5){s.luck+=4;s.pityFeedsZeroDay=true;} else s.luck+=3; } },
  { id:'plating', name:'plating', kind:'passive', rarity:'common', family:'aegis',
    provides:['armor'],
    tags:{ element:'shield', scaling:'defense', defense:'armor', trigger:'periodic' },
    desc:'+40 armor cap, +25 armor now.', visual:'extra plating segments on the firewall',
    levels:['+40 armor cap, +25 armor now','+40 armor cap, armor regrows 0.5/s',
      'firewall impact damage -15%','+60 armor cap, armor regrows +1/s',
      'impacts reflect 8 thorn damage'],
    beyond:'+40 armor cap, armor regrows +0.5/s',
    apply:(s,g,lvl)=>{ if(lvl===1)s.armorCap+=40; else if(lvl===2){s.armorCap+=40;s.armorRegen+=0.5;}
      else if(lvl===3)s.impactMul*=0.85; else if(lvl===4){s.armorCap+=60;s.armorRegen+=1;}
      else if(lvl===5)s.thorns+=8; else {s.armorCap+=40;s.armorRegen+=0.5;} } },
  { id:'fortress', name:'fortress theorem', kind:'passive', rarity:'rare', family:'aegis',
    tags:{ element:'shield', scaling:'defense', defense:'fortify', trigger:'periodic' },
    desc:'+1% damage per 4 armor cap.', visual:'sigil ward ring thickens around the firewall',
    levels:['+1% damage per 4 armor cap','conversion +50% stronger',
      'current armor also converts (+1% per 8 armor held)','+30 armor cap, conversion +50%',
      'ward pulse: every 6s, enemies near the firewall take damage'],
    beyond:'conversion +25%, +20 armor cap',
    apply:(s,g,lvl)=>{ if(lvl===1)s.fortress+=0.25; else if(lvl===2)s.fortress*=1.5;
      else if(lvl===3)s.fortressCurrent+=0.125; else if(lvl===4){s.armorCap+=30;s.fortress*=1.5;}
      else if(lvl===5)s.wardPulse+=18; else {s.fortress*=1.25;s.armorCap+=20;} } },
  { id:'thorns', name:'thorns', kind:'passive', rarity:'uncommon', family:'aegis',
    tags:{ element:'shield', defense:'thorns', trigger:'on-breach' },
    desc:'enemies chewing the firewall take retribution damage.', visual:'spikes grow along the firewall line',
    levels:['impacting enemies take 9 retribution','retribution +9, impact knockback +40%',
      'retribution +12, impactors are rooted-slowed','retribution +16, knockback +40%',
      'retribution splashes to neighbors of the impactor'],
    beyond:'retribution +12, knockback +20%',
    apply:(s,g,lvl)=>{ if(lvl===1)s.thorns+=9; else if(lvl===2){s.thorns+=9;s.thornsKbMul*=1.4;}
      else if(lvl===3){s.thorns+=12;s.thornsSlow=true;} else if(lvl===4){s.thorns+=16;s.thornsKbMul*=1.4;}
      else if(lvl===5)s.thornsSplash=true; else {s.thorns+=12;s.thornsKbMul*=1.2;} } },
  { id:'rooted', name:'rooted process', kind:'passive', rarity:'rare', family:'aegis',
    tags:{ element:'shield', defense:'block', trigger:'periodic' },
    desc:'standing still builds block: up to -60% firewall damage taken. moving resets it.',
    visual:'roots grow from the launcher while still; block pips fill',
    levels:['stillness builds block to -60% damage taken','block builds twice as fast, cap -70%',
      'moving decays block instead of resetting it','at full block, +25% damage',
      'roots damage enemies near the firewall while still'],
    beyond:'block cap +5% (max -85%), builds faster',
    apply:(s,g,lvl)=>{ s.stillness=true;
      if(lvl===2){s.stillRate*=2;s.stillBlockCap=0.70;}
      else if(lvl===3)s.stillDecay=true; else if(lvl===4)s.stillDmg+=0.25;
      else if(lvl===5)s.stillRootsDps+=10;
      else if(lvl>5){s.stillBlockCap=Math.min(0.85,s.stillBlockCap+0.05);s.stillRate*=1.25;} } },
  { id:'chainrxn', name:'chain reaction', kind:'passive', rarity:'rare', family:'pyro',
    provides:['burn'], requires:{ effect:'burn', label:'burn source (e.g. ember orb)' },
    tags:{ element:'fire', effect:'burn', trigger:'on-kill' },
    desc:'burning enemies explode on death, igniting neighbors.', visual:'fire tethers arc to neighbors actually ignited',
    levels:['burning enemies explode on death, igniting neighbors','explosion radius +40%',
      'explosions hit 60% harder and burn longer','explosions echo: a second, smaller blast',
      'explosions leave the whole cluster burning'],
    beyond:'explosion damage +40%, radius +20%',
    apply:(s,g,lvl)=>{ s.chainReaction=true;
      if(lvl===2)s.chainRadius*=1.4; else if(lvl===3){s.chainDmgMul*=1.6;s.chainBurnTime+=1.5;}
      else if(lvl===4)s.chainEcho=true; else if(lvl===5)s.chainClusterBurn=true;
      else if(lvl>5){s.chainDmgMul*=1.4;s.chainRadius*=1.2;} } },
  { id:'searing area', name:'searing area', kind:'passive', rarity:'epic', family:'pyro',
    provides:['burn'], requires:{ effect:'burn', label:'burn source (searing orb, ember, fireburst)' },
    aoe:{ mode:'aura', element:'fire' },
    tags:{ element:'fire', behavior:'aoe', effect:'burn', trigger:'periodic' },
    desc:'every orb gains fire type and a searing aura. overrides each orb element.',
    visual:'faint true-radius fire ring + flame ticks around every orb',
    levels:['all orbs become fire and sear enemies within 34px (6 dps aura, ignites)',
      'aura radius 44px, aura damage +50%, ignite chance up',
      'every 3s the aura pulses outward (180% radius) for burst damage',
      'aura radius 52px; burning enemies in the aura take +35% aura damage',
      'pulse becomes a nova: every 2.4s, 220% radius, ignites everything it touches'],
    beyond:'aura radius +6px, aura damage +25%',
    apply:(s,g,lvl)=>{ s.searing=true;
      if(lvl===1){ s.auraRadius=34; s.auraDps=6; s.auraIgnite=0.30; }
      else if(lvl===2){ s.auraRadius=44; s.auraDps*=1.5; s.auraIgnite=0.45; }
      else if(lvl===3){ s.auraPulseInterval=3; s.auraPulseMul=1.8; s.auraPulseDmg=10; }
      else if(lvl===4){ s.auraRadius=52; s.auraBurnBonus=0.35; }
      else if(lvl===5){ s.auraPulseInterval=2.4; s.auraPulseMul=2.2; s.auraPulseDmg=18; s.auraPulseIgnite=true; s.auraDps*=1.4; }
      else { s.auraRadius+=6; s.auraDps*=1.25; } } },
  { id:'napalm', name:'napalm', kind:'passive', rarity:'rare', family:'pyro',
    provides:['burn'], aoe:{ mode:'pool', element:'fire' },
    tags:{ element:'fire', behavior:'aoe', effect:'burn', trigger:'on-expire' },
    desc:'fire orbs leave a burning pool where they expire.',
    visual:'burning disc at true radius, glyph count shows remaining life',
    levels:['fire orbs leave a 46px burning pool for 2.5s where they expire (8 dps)',
      'pools last 4s and burn 50% hotter',
      'pools also drop where fire orbs hit their last enemy',
      'pool radius 62px; enemies in pools ignite twice as fast',
      'pools chain: a pool igniting an enemy can spark a fresh pool under it'],
    beyond:'pool damage +35%, radius +6px',
    apply:(s,g,lvl)=>{ s.napalm=true;
      if(lvl===1){ s.poolRadius=46; s.poolTime=2.5; s.poolDps=8; }
      else if(lvl===2){ s.poolTime=4; s.poolDps*=1.5; }
      else if(lvl===3) s.poolOnHit=true;
      else if(lvl===4){ s.poolRadius=62; s.poolIgniteMul=2; }
      else if(lvl===5) s.poolChain=true;
      else { s.poolDps*=1.35; s.poolRadius+=6; } } },
  { id:'deep roots', name:'deep roots', kind:'passive', rarity:'uncommon', family:'verdant',
    requires:{ effect:'root-slow', label:'root-slow source (e.g. seed orb)' },
    tags:{ element:'wood', effect:'root-slow', trigger:'on-hit' },
    desc:'root-slow is 50% stronger and lasts longer.', visual:'root tendrils get thicker and branch',
    levels:['root-slow 50% stronger and longer','root-slow +40% again',
      'rooted enemies take +20% damage from everything','root-slow spreads to neighbors on hit',
      'rooted enemies near the firewall are dragged back down-field'],
    beyond:'root-slow +30%, rooted vulnerability +10%',
    apply:(s,g,lvl)=>{ if(lvl===1)s.rootMul*=1.5; else if(lvl===2)s.rootMul*=1.4;
      else if(lvl===3)s.rootedVuln+=0.20; else if(lvl===4)s.rootSpread=true;
      else if(lvl===5)s.rootDrag=true; else {s.rootMul*=1.3;s.rootedVuln+=0.10;} } },
  { id:'photosynthesis', name:'photosynthesis', kind:'passive', rarity:'uncommon', family:'verdant',
    tags:{ element:'wood', scaling:'xp', trigger:'periodic' },
    desc:'+15% xp.', visual:'leaves sprout along the firewall line',
    levels:['+15% xp','+15% xp, firewall regrows 0.4 hp/s','+20% xp',
      'level-ups offer 4 cards instead of 3','firewall regrowth doubles, +15% xp'],
    beyond:'+15% xp, firewall regrows +0.2 hp/s',
    apply:(s,g,lvl)=>{ if(lvl===1)s.xpMul*=1.15; else if(lvl===2){s.xpMul*=1.15;s.fwRegen+=0.4;}
      else if(lvl===3)s.xpMul*=1.20; else if(lvl===4)s.offerBonus+=1;
      else if(lvl===5){s.fwRegen*=2;s.xpMul*=1.15;} else {s.xpMul*=1.15;s.fwRegen+=0.2;} } },
  { id:'canopy', name:'canopy', kind:'passive', rarity:'rare', family:'verdant',
    provides:['armor'],
    tags:{ element:'wood', defense:'armor', trigger:'periodic' },
    desc:'+30 armor cap; armor regrows 1/s.', visual:'canopy arc over the firewall, leaves falling',
    levels:['+30 armor cap, armor regrows 1/s','+30 armor cap, regrowth +1/s',
      'regrowth triples while armor is empty','+50 armor cap, regrowth +1.5/s',
      'canopy absorbs explosive-affix blasts entirely'],
    beyond:'+30 armor cap, regrowth +1/s',
    apply:(s,g,lvl)=>{ if(lvl===1){s.armorCap+=30;s.armorRegen+=1;}
      else if(lvl===2){s.armorCap+=30;s.armorRegen+=1;}
      else if(lvl===3)s.canopySurge=true; else if(lvl===4){s.armorCap+=50;s.armorRegen+=1.5;}
      else if(lvl===5)s.canopyBlockExplode=true; else {s.armorCap+=30;s.armorRegen+=1;} } },
  { id:'fang', name:'vampire fang', kind:'passive', rarity:'rare', family:'venom',
    provides:['vampire'],
    tags:{ element:'poison', effect:'vampire', trigger:'on-hit' },
    desc:'8% of damage returns as armor.', visual:'tether threads from hits to the firewall',
    levels:['all orbs gain vampire 8% (damage → armor)','vampire +6%',
      'vampire also repairs firewall hp','vampire +8%, +30 armor cap',
      'full armor: vampire overflow becomes bonus damage'],
    beyond:'vampire +5%',
    apply:(s,g,lvl)=>{ if(lvl===1)s.vampirePct+=0.08; else if(lvl===2)s.vampirePct+=0.06;
      else if(lvl===3)s.vampRepair+=0.10; else if(lvl===4){s.vampirePct+=0.08;s.armorCap+=30;}
      else if(lvl===5)s.vampOverheal=true; else s.vampirePct+=0.05; } },
  { id:'checksum', name:'checksum', kind:'passive', rarity:'uncommon', family:'kinetic',
    tags:{ element:'neutral', scaling:'crit', trigger:'periodic' },
    desc:'every 11th orb fired crits for 3×.', visual:'the 11th orb is a big starred orb; counter pips under launcher',
    levels:['every 11th orb crits for 3×','every 9th orb crits','crits hit 4× and grow bigger',
      'every 7th orb crits','checksum crits refund 0.5s of every cooldown'],
    beyond:'crits 1 orb sooner (min every 5th), +0.5× crit damage',
    apply:(s,g,lvl)=>{ s.checksum=true;
      if(lvl===2)s.checksumEvery=9; else if(lvl===3)s.checksumMul=4;
      else if(lvl===4)s.checksumEvery=7; else if(lvl===5)s.checksumRefund+=0.5;
      else if(lvl>5){s.checksumEvery=Math.max(5,s.checksumEvery-1);s.checksumMul+=0.5;} } },
  { id:'echo', name:'echo', kind:'passive', rarity:'epic', family:'void',
    tags:{ element:'void', behavior:'summon', trigger:'periodic' },
    desc:'every 4s, a ghost copy of a random orb fires itself.', visual:'translucent echo launcher beside the real one',
    levels:['every 4s a ghost orb fires itself','echo every 3.2s',
      'echo copies your strongest orb','two ghost orbs per echo',
      'echo every 2.4s, ghosts hit 50% harder'],
    beyond:'echo 0.3s sooner (min 1.6s)',
    apply:(s,g,lvl)=>{ s.echo=true;
      if(lvl===2)s.echoInterval=3.2; else if(lvl===3)s.echoStrongest=true;
      else if(lvl===4)s.echoCount=2; else if(lvl===5){s.echoInterval=2.4;s.echoDmgMul*=1.5;}
      else if(lvl>5)s.echoInterval=Math.max(1.6,s.echoInterval-0.3); } },
  { id:'gc', name:'garbage collector', kind:'passive', rarity:'uncommon', family:null,
    tags:{ element:'neutral', scaling:'xp', trigger:'periodic' },
    desc:'sweep line auto-collects 20% of xp orbs it passes. +25% xp.',
    visual:'♻ sweep line crosses field collecting xp orbs, % label',
    levels:['sweep collects 20% of xp orbs, +25% xp','sweep collects 40%, faster, elite kills grant armor',
      'sweep collects 60%, xp overflow past a level-up becomes armor',
      'sweep collects 80%, faster, swept xp worth more',
      'sweep collects 100% — full automation, +1 reroll at every level-up'],
    beyond:'+20% xp',
    apply:(s,g,lvl)=>{ const pct=[0,0.2,0.4,0.6,0.8,1][Math.min(5,lvl)];
      s.gcSweepPct=Math.max(s.gcSweepPct,pct);
      s.gcSweepPeriod=8.2-Math.min(5,lvl)*0.95; // lv1 7.25s -> lv5 3.45s
      if(lvl===1)s.xpMul*=1.25; else if(lvl===2){s.xpMul*=1.20;s.gcEliteArmor+=20;}
      else if(lvl===3)s.gcOverflow=true; else if(lvl===4){s.xpMul*=1.25;s.gcValueMul*=1.3;}
      else if(lvl===5){s.gcReroll=true;s.gcValueMul*=1.3;} else s.xpMul*=1.20; } },
  { id:'attractor', name:'attractor', kind:'passive', rarity:'rare', family:'terra',
    tags:{ element:'metal', effect:'magnet', scaling:'xp' },
    desc:'magnet radius 80px.',
    visual:'faint dashed magnet ring at finger, xp orbs stream in',
    levels:['magnet radius 80px, pull 100%','magnet radius 115px, pull 115%, collect radius +14',
      'magnet radius 155px, orbs pulled faster (pull 145%)','magnet radius 200px, pull 170%, collect radius +14',
      'magnet radius 260px, pull 200% — the field comes to you'],
    beyond:'magnet radius +30px, pull +15%',
    apply:(s,g,lvl)=>{ s.magnetRadius=Math.max(s.magnetRadius,[0,80,115,155,200,260][Math.min(5,lvl)]+(lvl>5?(lvl-5)*30:0));
      s.magnetPull=Math.max(s.magnetPull||1,[0,1,1.15,1.45,1.7,2][Math.min(5,lvl)]+(lvl>5?(lvl-5)*0.15:0));
      if(lvl===2||lvl===4)s.collectRadius+=14; } },
  { id:'bloodpact', name:'blood pact', kind:'passive', rarity:'rare', family:'venom',
    tags:{ element:'poison', scaling:'damage', trigger:'periodic' },
    desc:'+45% damage, -25% firewall max hp.', visual:'firewall line cracks and drips glyphs',
    levels:['+45% damage, -25% firewall max hp','+25% damage, gain vampire 4%',
      'execute: enemies under 20% hp take +60%','+35% damage, orbs 10% faster',
      'the pact feeds: kills repair the firewall slightly'],
    beyond:'+25% damage',
    apply:(s,g,lvl)=>{ if(lvl===1){s.dmgMul*=1.45;g.fwMax*=0.75;}
      else if(lvl===2){s.dmgMul*=1.25;s.vampirePct+=0.04;}
      else if(lvl===3)s.execute+=0.6; else if(lvl===4){s.dmgMul*=1.35;s.orbSpeedMul*=1.10;}
      else if(lvl===5)s.pactRepair+=0.15; else s.dmgMul*=1.25; } },
  { id:'rainbow', name:'rainbow', kind:'passive', rarity:'epic', family:null,
    tags:{ element:'neutral', scaling:'damage', trigger:'periodic' },
    desc:'+12% damage per distinct element in your build.', visual:'element glyph row along the firewall, one per element owned',
    levels:['+12% damage per distinct element','+8% more per element',
      '+2 luck per distinct element','+10% more per element, orbs 5% bigger',
      'prism: +5% crit chance, crits splash light (bonus damage)'],
    beyond:'+6% per element, +1 luck per element',
    apply:(s,g,lvl)=>{ if(lvl===1)s.rainbow+=0.12; else if(lvl===2)s.rainbow+=0.08;
      else if(lvl===3)s.rainbowLuck+=2; else if(lvl===4){s.rainbow+=0.10;s.orbRadiusMul*=1.05;}
      else if(lvl===5){s.critChance+=0.05;s.prismSplash=true;}
      else {s.rainbow+=0.06;s.rainbowLuck+=1;} } },
  { id:'monoculture', name:'monoculture', kind:'passive', rarity:'epic', family:null,
    tags:{ element:'neutral', scaling:'damage', trigger:'periodic' },
    desc:'+8% damage per point in your deepest element.', visual:'one huge glyph of your deepest element behind the launcher',
    levels:['+8% damage per point in your deepest element','+5% more per point',
      'orbs of your deepest element cool down 25% faster','+6% more per point',
      'deepest-element statuses (burn/venom/root) 60% stronger'],
    beyond:'+4% per point',
    apply:(s,g,lvl)=>{ if(lvl===1)s.monoculture+=0.08; else if(lvl===2)s.monoculture+=0.05;
      else if(lvl===3)s.monoCd+=0.25; else if(lvl===4)s.monoculture+=0.06;
      else if(lvl===5)s.monoStatusMul*=1.6; else s.monoculture+=0.04; } },
  { id:'daemon', name:'daemon', kind:'passive', rarity:'legendary', family:'void',
    tags:{ element:'void', behavior:'summon', trigger:'periodic' },
    desc:'orbits the field, firing null shards.', visual:'small ∅ daemon circling the field',
    levels:['a daemon orbits, firing a null shard every 1.2s',
      'daemon fires every 0.95s and orbits faster',
      'daemon fires 2 shards per volley',
      'a second daemon joins, opposite phase',
      'daemons fire every 0.7s, shards hit 60% harder'],
    beyond:'daemons fire 0.05s sooner (min 0.45s), shards +20% damage',
    apply:(s,g,lvl)=>{ s.daemon=true;
      if(lvl===2){s.daemonInterval=0.95;s.daemonOrbitSpeed*=1.5;}
      else if(lvl===3)s.daemonShards=2; else if(lvl===4)s.daemonCount=2;
      else if(lvl===5){s.daemonInterval=0.7;s.daemonDmgMul*=1.6;}
      else if(lvl>5){s.daemonInterval=Math.max(0.45,s.daemonInterval-0.05);s.daemonDmgMul*=1.2;} } },
  { id:'wildfire heart', name:'wildfire heart', kind:'passive', rarity:'mythic', family:'pyro',
    provides:['burn'], requires:{ effect:'burn', label:'burn source (e.g. ember orb)' },
    tags:{ element:'fire', effect:'burn', trigger:'on-hit' },
    desc:'burn damage 300% and burn spreads to nearby enemies.', visual:'firewall line itself smolders with triangle flames',
    levels:['burn damage 300%, burn spreads to neighbors','burn +80% more, spreads farther/faster',
      'burning enemies move 25% slower','burning deaths pop for splash damage',
      'igniting an enemy instantly ignites its neighbors'],
    beyond:'burn damage 160%',
    apply:(s,g,lvl)=>{ if(lvl===1){s.burnMul*=3;s.burnSpread=true;}
      else if(lvl===2){s.burnMul*=1.8;s.burnSpreadRadius*=1.6;s.burnSpreadRate*=1.8;}
      else if(lvl===3)s.burnSlow+=0.25; else if(lvl===4)s.wildfirePop=true;
      else if(lvl===5)s.burnInstantSpread=true; else s.burnMul*=1.6; } },
  { id:'absolution', name:'absolution', kind:'passive', rarity:'epic', family:'lumen',
    provides:['cleanse'],
    tags:{ element:'holy', effect:'cleanse', trigger:'on-kill' },
    desc:'kills repair the firewall, more when it is hurt.',
    visual:'✚ glyphs rise from kills to the firewall; ✚ marks along the line',
    levels:['kills repair the firewall (more when hp is missing)',
      '+30% damage vs dark and cursed enemies',
      'repair overflow becomes armor',
      'elite kills repair 12 hp; repair rate up',
      'kills pulse cleanse: nearby enemies lose their affixes'],
    beyond:'repair per kill +25%, repair rate up',
    apply:(s,g,lvl)=>{ s.absolution=true;
      if(lvl===1){ s.absolutionHeal=0.6; s.absolutionRate=10; }
      else if(lvl===2) s.absolutionBonus=0.30;
      else if(lvl===3) s.absolutionOverflow=true;
      else if(lvl===4){ s.absolutionElite=12; s.absolutionRate=16; }
      else if(lvl===5){ s.absolutionCleanse=true; s.absolutionHeal*=1.5; }
      else { s.absolutionHeal*=1.25; s.absolutionRate+=4; } } },
  { id:'blood tithe', name:'blood tithe', kind:'passive', rarity:'epic', family:'umbral',
    provides:['curse'],
    tags:{ element:'dark', effect:'curse', trigger:'on-hit' },
    desc:'curses curse the horde back; the dark pays you in armor.',
    visual:'☾ glyphs orbit the launcher, one per curse you carry',
    levels:['+10% damage per curse in your build; hits curse enemies; lifesteal into armor',
      'curse stacks amplify 16% each (was 12%); curse cap +6',
      'lifesteal doubles; cursed enemies you kill burst curse onto neighbors',
      '+8% more damage per curse; hits always curse',
      'the tithe collects: curse cap +12, cursed enemies take +25% from everything'],
    beyond:'+6% damage per curse, curse cap +4',
    apply:(s,g,lvl)=>{ s.tithe=true;
      if(lvl===1){ s.tithePerCurse=0.10; s.titheLifesteal=0.05; s.titheCurseChance=0.35; }
      else if(lvl===2){ s.curseAmp=0.16; s.curseCapBonus+=6; }
      else if(lvl===3){ s.titheLifesteal*=2; s.titheBurst=true; }
      else if(lvl===4){ s.tithePerCurse+=0.08; s.titheCurseChance=1; }
      else if(lvl===5){ s.curseCapBonus+=12; s.cursedVuln=0.25; }
      else { s.tithePerCurse+=0.06; s.curseCapBonus+=4; } } },
  { id:'fork', name:'fork()', kind:'passive', rarity:'rare', family:'kinetic',
    tags:{ element:'neutral', behavior:'twin-cast', trigger:'periodic' },
    desc:'casts fork extra orbs.', visual:'⑂ glyph pair flanking the launcher',
    levels:['every 4th cast forks +1 orb','every 3rd cast forks +1 orb',
      'every cast forks +1 orb','every 2nd cast forks another +1 orb',
      'every cast forks +2 orbs'],
    beyond:'cooldowns -8%',
    apply:(s,g,lvl)=>{ if(lvl===1)s.twinEvery=4; else if(lvl===2)s.twinEvery=3;
      else if(lvl===3){s.twinEvery=0;s.twinBonus+=1;}
      else if(lvl===4)s.twinEvery=2;
      else if(lvl===5){s.twinEvery=0;s.twinBonus+=1;}
      else s.cdMul*=0.92; } },
  { id:'repulsion', name:'repulsion field', kind:'passive', rarity:'uncommon', family:'storm',
    provides:['knockback'],
    tags:{ element:'air', effect:'knockback', trigger:'periodic' },
    desc:'everything near the launcher is pushed outward. orbs knock back on hit.',
    visual:'true-radius ring around launcher with outward chevrons; everything inside is pushed',
    levels:['repulsion field (150px) pushes everything inside it; orbs knock back on hit',
      'field wider (168px) and stronger, knockback +60%',
      'field wider (180px); enemies inside it are slowed',
      'field wider (198px) and stronger, knockback +60%, orbs 10% faster',
      'field widest (220px); knockback splashes: neighbors get shoved too'],
    beyond:'field stronger and slightly wider, knockback +40%',
    apply:(s,g,lvl)=>{ if(lvl===1){s.knockbackBonus+=70;s.repulsionRadius=150;s.repulsionForce=70;}
      else if(lvl===2){s.knockbackBonus*=1.6;s.repulsionRadius+=18;s.repulsionForce*=1.4;}
      else if(lvl===3){s.knockbackSlow=true;s.repulsionRadius+=12;}
      else if(lvl===4){s.knockbackBonus*=1.6;s.orbSpeedMul*=1.10;s.repulsionRadius+=18;s.repulsionForce*=1.4;}
      else if(lvl===5){s.knockbackSplash=true;s.repulsionRadius+=22;s.repulsionForce*=1.2;}
      else {s.knockbackBonus*=1.4;s.repulsionForce*=1.3;s.repulsionRadius=Math.min(240,s.repulsionRadius+6);} } },
  { id:'permafrost', name:'permafrost', kind:'passive', rarity:'rare', family:'rime',
    requires:{ effect:'chill', label:'chill source (e.g. frostbite orb)' },
    tags:{ element:'frost', effect:'chill', trigger:'on-hit' },
    desc:'chilled enemies take more damage and can freeze solid.', visual:'ice cracks spread over chilled enemies',
    levels:['chilled enemies take +25% damage','chill lasts 60% longer',
      'chilled enemies can freeze solid for 1s','chilled take +25% more, freeze chance up',
      'frozen enemies shatter: bonus damage when they thaw-hit'],
    beyond:'chilled take +15% more',
    apply:(s,g,lvl)=>{ if(lvl===1)s.chillVuln+=0.25; else if(lvl===2)s.chillTimeMul*=1.6;
      else if(lvl===3)s.freezeChance+=0.15; else if(lvl===4){s.chillVuln+=0.25;s.freezeChance+=0.10;}
      else if(lvl===5)s.shatter=true; else s.chillVuln+=0.15; } },
  { id:'static', name:'static charge', kind:'passive', rarity:'rare', family:'storm',
    requires:{ effect:'chain', label:'chain source (e.g. tesla coil orb)' },
    tags:{ element:'lightning', effect:'chain', trigger:'on-hit' },
    desc:'chain arcs jump farther and hit harder.', visual:'⚡ arcs get thicker, static motes on the launcher',
    levels:['chain arcs +1 target','chain damage +60%',
      'chain arcs +1 target, jump farther','chain damage +60%, arcs can re-jump',
      'every 5th hit calls a sky bolt on the densest cluster'],
    beyond:'chain damage +40%',
    apply:(s,g,lvl)=>{ if(lvl===1)s.chainBonus+=1; else if(lvl===2)s.chainDmgMul*=1.6;
      else if(lvl===3){s.chainBonus+=1;s.chainRangeMul*=1.5;}
      else if(lvl===4){s.chainDmgMul*=1.6;s.chainRejump=true;}
      else if(lvl===5)s.skyBolt=true; else s.chainDmgMul*=1.4; } },
  { id:'seismic', name:'seismic', kind:'passive', rarity:'uncommon', family:'terra',
    requires:{ effect:'knockback', label:'knockback source (e.g. boulder or gust orb)' },
    tags:{ element:'earth', effect:'knockback', trigger:'on-hit' },
    desc:'knocked enemies slam into their neighbors.', visual:'radial crack lines where knocked enemies slam',
    levels:['knocked enemies damage neighbors they slam into','slam damage +80%, wider',
      'knockback +50% from all sources','slams also slow the cluster',
      'slams can chain: slammed enemies slam others'],
    beyond:'slam damage +50%',
    apply:(s,g,lvl)=>{ if(lvl===1)s.seismic+=10; else if(lvl===2)s.seismic*=1.8;
      else if(lvl===3)s.knockbackMul*=1.5; else if(lvl===4)s.seismicSlow=true;
      else if(lvl===5)s.seismicChain=true; else s.seismic*=1.5; } },
{ id:'harvest', name:'harvest', kind:'passive', rarity:'uncommon', family:'verdant',
    tags:{ element:'wood', trigger:'on-kill', scaling:'kills' },
    desc:'every 25 kills, a nova reaps the field.',
    visual:'kill counter pips under launcher, 木 downward arc on trigger',
    levels:['every 25 kills: nova damages everything near the firewall',
      'nova every 20 kills, hits harder','nova also roots survivors',
      'nova every 15 kills','harvest also repairs firewall per nova'],
    beyond:'nova damage +50%',
    apply:(s,g,lvl)=>{ if(lvl===1){s.harvestEvery=25;s.harvestDmg=14;}
      else if(lvl===2){s.harvestEvery=20;s.harvestDmg*=1.6;}
      else if(lvl===3)s.harvestRoot=true;
      else if(lvl===4)s.harvestEvery=15;
      else if(lvl===5)s.harvestRepair=6; else s.harvestDmg*=1.5; } },
  { id:'backfire', name:'backfire', kind:'passive', rarity:'rare', family:'pyro',
    tags:{ element:'fire', trigger:'on-breach', defense:'thorns' },
    desc:'firewall impacts backfire.',
    visual:'✸ retaliation cone below every impact point',
    levels:['impacts blast nearby enemies','blast radius +50%, hits harder',
      'blasts ignite','blasts also knock back','breach blasts repair a little armor'],
    beyond:'blast damage +50%',
    apply:(s,g,lvl)=>{ if(lvl===1){s.backfireDmg=12;s.backfireRadius=70;}
      else if(lvl===2){s.backfireRadius*=1.5;s.backfireDmg*=1.6;}
      else if(lvl===3)s.backfireIgnite=true;
      else if(lvl===4)s.backfireKb=true;
      else if(lvl===5)s.backfireArmor=3; else s.backfireDmg*=1.5; } },
  { id:'ascension', name:'ascension', kind:'passive', rarity:'uncommon', family:'lumen',
    tags:{ element:'holy', trigger:'on-level', scaling:'level' },
    desc:'leveling up bursts with light and grants armor.',
    visual:'✚ downward arc expands from the launcher on level-up',
    levels:['level-up: light burst + 10 armor','burst hits harder, +15 armor',
      'burst cleanses affixes','level-up also repairs firewall',
      'burst scales with level, huge radius'],
    beyond:'burst damage +50%',
    apply:(s,g,lvl)=>{ if(lvl===1){s.ascendDmg=16;s.ascendArmor=10;}
      else if(lvl===2){s.ascendDmg*=1.6;s.ascendArmor=15;}
      else if(lvl===3)s.ascendCleanse=true;
      else if(lvl===4)s.ascendRepair=8;
      else if(lvl===5)s.ascendScale=true; else s.ascendDmg*=1.5; } },
  { id:'meditation', name:'meditation', kind:'passive', rarity:'rare', family:'aegis',
    tags:{ element:'shield', trigger:'while-still', scaling:'stillness' },
    desc:'while still, damage and xp grow.',
    visual:'one ring + ☀ pips around the launcher while still',
    levels:['while still 2s+: +30% damage','still damage +20%, +20% xp while still',
      'stillness builds twice as fast','while still: cooldowns -20%',
      'deep still: +60% damage, orbs 20% bigger'],
    beyond:'still damage +20%',
    apply:(s,g,lvl)=>{ if(lvl===1)s.meditateDmg=0.30;
      else if(lvl===2){s.meditateDmg+=0.20;s.meditateXp=0.20;}
      else if(lvl===3)s.meditateRate=2;
      else if(lvl===4)s.meditateCd=0.20;
      else if(lvl===5){s.meditateDmg+=0.60;} else s.meditateDmg+=0.20; } },
  { id:'hexres', name:'hex resonance', kind:'passive', rarity:'rare', family:'umbral',
    requires:{ effect:'curse', label:'curse source (e.g. umbra orb)' },
    tags:{ element:'dark', trigger:'on-curse-stack', effect:'curse' },
    desc:'cursed enemies pulse damage when a stack lands.',
    visual:'☾ tethers arc from each newly cursed enemy to neighbors hit',
    levels:['cursing an enemy pulses damage to it and neighbors',
      'pulse hits harder, wider','pulse can curse a neighbor too',
      'cursed enemies pulse every few seconds on their own',
      'resonance scales with total curse stacks on field'],
    beyond:'pulse damage +50%',
    apply:(s,g,lvl)=>{ if(lvl===1)s.hexPulse=8;
      else if(lvl===2)s.hexPulse*=1.7;
      else if(lvl===3)s.hexSpread=true;
      else if(lvl===4)s.hexTick=true;
      else if(lvl===5)s.hexScale=true; else s.hexPulse*=1.5; } },
  { id:'bloodlust', name:'bloodlust', kind:'passive', rarity:'uncommon', family:'venom',
    tags:{ element:'poison', scaling:'kills', trigger:'on-kill' },
    desc:'+4% damage per 100 kills (cap +120%).',
    visual:'☠ counter grows beside the kill count',
    levels:['+4% damage per 100 kills (cap +120%)','+3% more per 100 kills',
      'cap rises to +200%','kills also grant brief speed','+4% more per 100 kills, cap +300%'],
    beyond:'+2% per 100 kills',
    apply:(s,g,lvl)=>{ if(lvl===1){s.killScale=0.04;s.killCap=1.2;}
      else if(lvl===2)s.killScale+=0.03;
      else if(lvl===3)s.killCap=2.0;
      else if(lvl===4)s.killSpeed=true;
      else if(lvl===5){s.killScale+=0.04;s.killCap=3.0;} else s.killScale+=0.02; } },
  { id:'longgame', name:'the long game', kind:'passive', rarity:'rare', family:'void',
    tags:{ element:'void', scaling:'time', trigger:'periodic' },
    desc:'+6% damage per minute survived.',
    visual:'∅ clock ring fills around the launcher each minute',
    levels:['+6% damage per minute survived','+4% more per minute',
      'cooldowns -2% per minute (cap -30%)','+6% more per minute',
      'past 10 minutes: damage doubles again'],
    beyond:'+4% per minute',
    apply:(s,g,lvl)=>{ if(lvl===1)s.timeScale=0.06;
      else if(lvl===2)s.timeScale+=0.04;
      else if(lvl===3)s.timeCd=0.02;
      else if(lvl===4)s.timeScale+=0.06;
      else if(lvl===5)s.timeDouble=true; else s.timeScale+=0.04; } },
  { id:'desperation', name:'desperation', kind:'passive', rarity:'rare', family:'pyro',
    tags:{ element:'fire', scaling:'missing-hp', trigger:'periodic' },
    desc:'damage grows as firewall hp falls.',
    visual:'firewall flames grow as hp drops',
    levels:['+50% damage at zero firewall hp, scaling with missing hp',
      '+40% more at zero hp','cooldowns faster as hp drops',
      'impacts below 30% hp knock back hard','at zero-ish hp: crits everywhere'],
    beyond:'+30% more at zero hp',
    apply:(s,g,lvl)=>{ if(lvl===1)s.despScale=0.5;
      else if(lvl===2)s.despScale+=0.4;
      else if(lvl===3)s.despCd=0.25;
      else if(lvl===4)s.despKb=true;
      else if(lvl===5)s.despCrit=0.25; else s.despScale+=0.3; } },
  { id:'crowd', name:'crowd control', kind:'passive', rarity:'uncommon', family:'storm',
    tags:{ element:'air', scaling:'enemy-count', trigger:'periodic' },
    desc:'+1.5% damage per enemy on field (cap +90%).',
    visual:'spiral glyphs multiply with the crowd',
    levels:['+1.5% damage per enemy on field (cap +90%)','+1% more per enemy',
      'cap rises to +150%','orbs 1% bigger per 10 enemies','+1.5% more per enemy, cap +240%'],
    beyond:'+0.8% per enemy',
    apply:(s,g,lvl)=>{ if(lvl===1){s.crowdScale=0.015;s.crowdCap=0.9;}
      else if(lvl===2)s.crowdScale+=0.01;
      else if(lvl===3)s.crowdCap=1.5;
      else if(lvl===4)s.crowdSize=true;
      else if(lvl===5){s.crowdScale+=0.015;s.crowdCap=2.4;} else s.crowdScale+=0.008; } },
  { id:'attunement', name:'attunement', kind:'passive', rarity:'epic', family:null,
    tags:{ element:'neutral', scaling:'element-points', trigger:'periodic' },
    desc:'statuses +6% per point in your deepest element.',
    visual:'deepest element glyph rings the launcher, size = points',
    levels:['statuses +6% per deepest-element point','+4% more per point',
      'deepest element damage +3% per point','+5% more status per point',
      'attunement also counts second-deepest element'],
    beyond:'+3% status per point',
    apply:(s,g,lvl)=>{ if(lvl===1)s.attuneStatus=0.06;
      else if(lvl===2)s.attuneStatus+=0.04;
      else if(lvl===3)s.attuneDmg=0.03;
      else if(lvl===4)s.attuneStatus+=0.05;
      else if(lvl===5)s.attuneSecond=true; else s.attuneStatus+=0.03; } },
  { id:'loadeddice', name:'loaded dice', kind:'passive', rarity:'epic', family:null,
    tags:{ element:'neutral', scaling:'luck', trigger:'on-skip' },
    desc:'skipping a pick loads the next offers rare+.',
    visual:'⚄ dice glyphs by the launcher; sacrifice stacks shown',
    levels:['skipping a pick: next offers guaranteed rare+ — the house owes you',
      'rerolling also loads the dice a little','+3 luck; sacrifice stacks give +5% damage each',
      'skipping also repairs firewall +10%','sacrifice stacks never decay, +2 luck each'],
    beyond:'+2 luck',
    apply:(s,g,lvl)=>{ if(lvl===1)s.loadedDice=true;
      else if(lvl===2)s.diceReroll=true;
      else if(lvl===3){s.luck+=3;s.diceDmg=0.05;}
      else if(lvl===4)s.diceRepair=true;
      else if(lvl===5)s.diceLuckPer=2; else s.luck+=2; } },

];

// anomalous: game-breaking power, curses rolled per offer from a themed pool,
// shown on the card before picking (spec §5, oz 2026-12-18).
const ANOMALOUS = [
  { id:'rmrf', name:'rm -rf /', kind:'passive', rarity:'anomalous', family:'void',
    tags:{ element:'void', scaling:'damage', trigger:'periodic' }, curseCount:2,
    desc:'damage 220%. delete everything, including parts of yourself.',
    visual:'field edges glitch and tear; deleted glyphs rain',
    cursePool:[
      { id:'c-fw',    text:'curse: -30% firewall max hp', apply:(s,g)=>{ g.fwMax*=0.7; g.fw=Math.min(g.fw,g.fwMax); } },
      { id:'c-norepair', text:'curse: skip-to-heal repairs nothing', apply:s=>{ s.noRepair=true; } },
      { id:'c-xp',    text:'curse: -25% xp gain', apply:s=>{ s.xpMul*=0.75; } },
      { id:'c-speed', text:'curse: horde moves 15% faster', apply:s=>{ s.hordeSpeedMul*=1.15; } },
      { id:'c-offline', text:'curse: a random orb goes offline for 5s every 30s', apply:s=>{ s.orbOffline=true; } },
      { id:'c-misaligned', text:'curse: misaligned barrel — shots deviate ±12° off center', apply:s=>{ s.aimDeviationDeg+=12; } },
    ],
    levels:['damage 220% (and the curses below)','damage 150%, cooldowns -15%',
      'execute: enemies under 20% hp take +80%','damage 160%, orbs +1 hit, 10% bigger',
      'kills refund 0.2s of every cooldown'],
    beyond:'damage 140%',
    apply:(s,g,lvl)=>{ if(lvl===1)s.dmgMul*=2.2; else if(lvl===2){s.dmgMul*=1.5;s.cdMul*=0.85;}
      else if(lvl===3)s.execute+=0.8; else if(lvl===4){s.dmgMul*=1.6;s.orbHitsBonus+=1;s.orbRadiusMul*=1.10;}
      else if(lvl===5)s.cdRefundOnKill+=0.2; else s.dmgMul*=1.4; } },
];

// cursed: card lists ONLY negatives. secret compounding upside, leveled to max
// power; price steepens, payoff gets insane (spec §5). cap 5, anomalous breaks it.
const CURSED = [
  { id:'techdebt', name:'technical debt', kind:'passive', rarity:'cursed', family:'venom',
    tags:{ element:'poison', scaling:'damage', trigger:'periodic' }, maxLevel:5,
    negatives: lvl => [
      `-${8*lvl}% damage`, `-${6*lvl}% xp gain`, `horde +${4*lvl}% speed`,
      `shots deviate ±${3*lvl}° off center`,
    ],
    desc:'it compiles. nobody knows why. nobody touches it.',
    visual:'cracks spread across the field edges; palette shifts sickly; launcher wobbles off center',
    // visible price, applied per level taken (incremental):
    apply:(s,g,lvl)=>{ s.dmgMul*=0.92; s.xpMul*=0.94; s.hordeSpeedMul*=1.04; s.aimDeviationDeg+=3; },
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
  { id:'mite',     name:'mite',     hp:6,  speed:64, radius:9,  dmg:2, xp:1, shape:'blob',    from:130, weight:5 },
  { id:'weaver',   name:'weaver',   hp:26, speed:40, radius:14, dmg:5, xp:2, shape:'dart',    from:170, weight:4, zigzag:true },
  { id:'bulwark',  name:'bulwark',  hp:180,speed:12, radius:30, dmg:14,xp:6, shape:'block',   from:230, weight:2 },
  { id:'leech',    name:'leech',    hp:34, speed:34, radius:15, dmg:3, xp:3, shape:'droplet', from:200, weight:3, forceAffinity:'poison' },
];

const AFFIXES = [
  { id:'armored', name:'armored', rarity:'uncommon', glyph:'▦', hpMul:1.6, armor:14 },
  { id:'swift', name:'swift', rarity:'uncommon', glyph:'»', speedMul:1.55 },
  { id:'regen', name:'regenerating', rarity:'rare', glyph:'↻', regen:3 },
  { id:'thorned', name:'thorned', rarity:'rare', glyph:'✦', thorn:2 },
  { id:'explosive', name:'explosive', rarity:'epic', glyph:'✸', explode:26 },
  { id:'vampiric', name:'vampiric', rarity:'epic', glyph:'♥', vampHeal:0.5 },
  { id:'mythic-affix', name:'anomalous process', rarity:'mythic', glyph:'☠', hpMul:2.6, speedMul:1.25, armor:20 },
  // anti-stall escalation (oz round 7): horde answers defensive builds
  // compositionally past 8:00 — player build is never nerfed, the horde adapts.
  { id:'piercer', name:'armor-piercing', rarity:'rare', glyph:'⇓', from:480, pierce:0.65, antiStall:true },
  { id:'suppressor', name:'repair-suppressing', rarity:'epic', glyph:'⊘', from:480, suppress:6, antiStall:true },
  { id:'stripper', name:'armor-stripping', rarity:'epic', glyph:'⌫', from:480, strip:15, eliteOnly:true, antiStall:true },
  { id:'phased', name:'phased', rarity:'rare', glyph:'◐', phased:true },
  { id:'banner', name:'banner-bearer', rarity:'rare', glyph:'⚑', bannerAura:true },
  { id:'warded', name:'warded', rarity:'epic', glyph:'⛨', warded:true },
  { id:'leeching', name:'leeching', rarity:'rare', glyph:'♥', leechArmor:6 },
  { id:'mirrored', name:'mirrored', rarity:'legendary', glyph:'⧉', mirror:0.25 },
];

const ELITE_NAMES = ['rootkit','null pointer','fork bomb','pop-up imp','captcha golem','segfault','buffer overflow','zombie process','kernel panic','memory leak'];

// phase boss (v1: one, bespoke mechanic): captcha golem — invulnerable except
// during vulnerability windows opened by hitting its orbiting glyph runes.
const BOSS = { id:'captcha', name:'captcha golem', at:140, hp:900, speed:11, radius:44, dmg:16, xp:40, shape:'hexagon', glyph:'⬡', visual:'big hexagon golem, glyph runes orbit',
  mechanic:'shielded: hit the orbiting glyph runes to open a vulnerability window' };
// phase bosses at intervals, bespoke mechanics; mega-boss ~25min designed to
// end the run, beatable by a smart build; killing it records universe-collapse
// unlock in codex (new game+ pinball stays backlog).
const BOSSES = [
  BOSS,
  { id:'forkbomb', name:'fork bomb', at:300, hp:2600, speed:10, radius:42, dmg:20, xp:70, shape:'star', glyph:'⑂', visual:'star body, ⑂ glyph pop at each spawn',
    mechanic:'spawner: forks shamblers as it climbs; kill the children or drown' },
  { id:'kernelpanic', name:'kernel panic', at:480, hp:5200, speed:10, radius:46, dmg:26, xp:110, shape:'diamond', glyph:'∅', visual:'diamond body, ⇓⊘ badge',
    mechanic:'anti-stall incarnate: impacts pierce armor and suppress repair' },
  { id:'memleak', name:'memory leak', at:660, hp:9000, speed:9, radius:48, dmg:30, xp:160, shape:'droplet', glyph:'↻', visual:'droplet body grows, ↻ glyph + heal ticks',
    mechanic:'regenerates and grows; burst it or it out-heals you' },
  { id:'segfaultprime', name:'segfault prime', at:1500, hp:42000, speed:8, radius:56, dmg:60, xp:500, mega:true, shape:'ring', glyph:'☠', visual:'ring body, double ring, ☠ core',
    mechanic:'mega-boss: designed to end the run. kill it and the universe collapses.' },
];

const PHASES = [
  { at:0,   name:'boot',              banner:null },
  { at:55,  name:'escalation',        banner:'warning: escalation' },
  { at:110, name:'corruption',        banner:'warning: corruption spreading' },
  { at:170, name:'kernel panic',      banner:'warning: kernel panic approaches' },
  { at:240, name:'overclock',         banner:'warning: overclock — hold the line' },
  { at:480, name:'horde adapts',      banner:'warning: horde adapts — ⇓ pierces armor · ⊘ suppresses repair · ⌫ strips armor' },
];

// set bonuses: points-based, hidden until unlocked (spec §4).
const SET_BONUSES = [
  { id:'kindling', name:'kindling (fire set)', element:'fire', threshold:5, evolved:9,
    desc:'burn damage ×2; evolved: burning enemies take +25% from everything',
    visual:'triangle flames lick along the firewall' },
  { id:'dawn', name:'dawn (holy set)', element:'holy', threshold:5, evolved:9,
    desc:'holy damage +40% vs dark/void; evolved: cleansing also strips curse stacks and armor',
    visual:'sun glyphs along the firewall, rays at dawn line' },
  { id:'eclipse', name:'eclipse (dark set)', element:'dark', threshold:5, evolved:9,
    desc:'curse stacks amplify +6% more each; evolved: curse cap +12',
    visual:'crescent glyphs eclipse the launcher ring' },
  { id:'rime', name:'rime (frost set)', element:'frost', threshold:5, evolved:9,
    desc:'chill 40% stronger; evolved: chilled enemies can freeze solid',
    visual:'❄ glyphs along the firewall, frost creeping up the line' },
  { id:'storm', name:'storm (lightning set)', element:'lightning', threshold:5, evolved:9,
    desc:'chain arcs +1 target; evolved: chain damage +80%',
    visual:'⚡ glyphs crackle along the firewall' },
  { id:'terra', name:'terra (earth set)', element:'earth', threshold:5, evolved:9,
    desc:'firewall impact damage -15%; evolved: armor regrows 1.5/s',
    visual:'🜃 glyphs and stone segments along the firewall' },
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
  },
  { id:'worldtree', name:'world tree', element:'wood', trigger:'inevitable', gate:115, points:7,
    ending:'root access granted', glyph:'木',
  },
  { id:'supernova', name:'supernova', element:'fire', trigger:'armed', gate:115, points:7,
    ending:'thermal shutdown', glyph:'🜂',
  },
  { id:'rapture', name:'rapture', element:'holy', trigger:'inevitable', gate:115, points:7,
    ending:'called home', glyph:'☀' },
  { id:'eclipse', name:'eclipse', element:'dark', trigger:'armed', gate:115, points:7,
    ending:'the light is spoken for', glyph:'☾' },
  { id:'twilight', name:'twilight', element:'holy', elements:{holy:5,dark:5}, trigger:'chosen', gate:140, points:5,
    ending:'both, neither', glyph:'◐' },
  { id:'absolutezero', name:'absolute zero', element:'frost', trigger:'inevitable', gate:115, points:7,
    ending:'entropy postponed', glyph:'❄' },
  { id:'tectonic', name:'tectonic', element:'earth', trigger:'armed', gate:115, points:7,
    ending:'the floor resigns', glyph:'🜃' },
  { id:'tempest', name:'tempest', element:'lightning', elements:{lightning:5,air:4}, trigger:'chosen', gate:130, points:5,
    ending:'weather, weaponized', glyph:'⚡' },
  { id:'heatdeath', name:'heat death', element:'chaos', trigger:'inevitable', gate:150, points:8,
    ending:'maximum entropy achieved', glyph:'✳' },
  { id:'assays', name:'the assay', element:'metal', trigger:'armed', gate:115, points:7,
    ending:'everything weighed', glyph:'金' },
];

// ending-unlocked themes (oz round 8): each ultimate ending permanently
// unlocks a theme. reskins that feel like themselves — glyph fields, framing,
// particles, css vars — not palette swaps. colorblind palette applies on top.
const THEMES = [
  { id:'glitch', name:'glitch', glyph:'▚', unlock:null, bg:'#0a0e14', grid:'rgba(89,216,255,0.07)' },
  { id:'void', name:'void', glyph:'∅', unlock:'nullify', bg:'#030405', grid:'rgba(160,170,185,0.05)' },
  { id:'wood', name:'wood', glyph:'木', unlock:'worldtree', bg:'#071008', grid:'rgba(126,231,135,0.06)' },
  { id:'thermal', name:'thermal', glyph:'🜂', unlock:'supernova', bg:'#120806', grid:'rgba(255,140,60,0.09)' },
  { id:'dawn', name:'dawn', glyph:'☀', unlock:'rapture', bg:'#141106', grid:'rgba(255,233,168,0.08)' },
  { id:'eclipse', name:'eclipse', glyph:'☾', unlock:'eclipse', bg:'#08060f', grid:'rgba(179,136,255,0.07)' },
  { id:'twilight', name:'twilight', glyph:'◐', unlock:'twilight', bg:'#0d0a12', grid:'rgba(255,233,168,0.05)' },
];


// orb leveling (oz round 3): multi-axis, not static +damage. mods are pure
// functions of (def, lvl); twists are the per-orb qualitative beats shown on
// duplicate cards. count>1 = extra projectiles per fire.
const ORB_TWISTS = {
  pebble:    ['+30% damage, cooldown -8%','bigger rock, +1 hit','throws 2 pebbles per fire','pebbles crit 10% of the time'],
  ember:     ['burn 40% hotter, cooldown -8%','+1 hit, burn lasts longer','throws 2 embers per fire','embers ignite neighbors on hit'],
  seed:      ['root-slow 35% stronger, cooldown -8%','+1 hit, bigger seed','throws 2 seeds per fire','roots spread to neighbors on hit'],
  nullshard: ['+35% damage, faster shard','shard widens (bigger, still pierces)','fires 2 parallel shards','shards delete armor entirely'],
  aegis:     ['+60% armor per hit, cooldown -8%','much bigger hex, +1 hit','throws 2 aegis orbs per fire','hits also repair firewall hp'],
  venom:     ['venom 40% stronger, cooldown -8%','+1 hit, venom lasts longer','throws 2 venom drops per fire','venom splashes to a neighbor on hit'],
  boomerang: ['+35% damage, faster return','throws 2 boomerangs','boomerangs grow and hit harder on return','3 boomerangs, wider arcs'],
  siphon:    ['vampire share up, cooldown -8%','+1 hit, bigger ring','throws 2 siphons per fire','drain also repairs firewall hp'],
  thornseed: ['root-slow stronger, +30% damage','thorn widens, faster','fires 2 parallel thorns','rooted enemies take +25% damage'],
  halo:      ['pulse radius +30%, cooldown -8%','bigger sun, +1 hit','throws 2 halos per fire','pulse also cleanses curse stacks and armor'],
  umbra:     ['curse cap +3, cooldown -8%','umbra widens, curses 2 stacks per pass','throws 2 umbras per fire','curse cap +6; cursed enemies slow as stacks grow'],
  frostbite: ['chill 35% stronger, cooldown -8%','+1 hit, chill lasts longer','throws 2 frostbites per fire','chilled enemies can freeze solid'],
  glacier:   ['chill ring +30% radius','bigger glacier, +1 hit','throws 2 glaciers per fire','ring freezes enemies that stay in it'],
  boulder:   ['knockback +50%, cooldown -8%','bigger boulder, +1 hit','throws 2 boulders per fire','impacts slam neighbors'],
  shrapnel:  ['shred +60%, faster','shard widens','fires 2 parallel shrapnel','shreds armor entirely'],
  tesla:     ['chain +1 target','+1 hit, chain hits harder','throws 2 tesla coils per fire','arcs re-jump to a second ring'],
  gust:      ['knockback +50%, cooldown -8%','+1 hit, faster gust','throws 2 gusts per fire','gusts also chill slightly'],
  chaosorb:  ['rolls twice, keeps the better element','bigger orb, +1 hit','throws 2 chaos orbs per fire','rolled element also applies its status'],
  fireburst: ['burst radius +30%','+1 hit, burst hits harder','throws 2 firebursts per fire','burst leaves a napalm pool'],
  lodestone: ['magnet field +40%','bigger lodestone, +1 hit','throws 2 lodestones per fire','field also slows what it drags'],
  sprout:    ['split sprouts root harder','+1 hit, bigger sprout','throws 2 sprouts per fire','splits into 3'],
};
// authored fusions (oz 2026-12-19): named recipes, codex hints ???.
// generic fusion: any two MAX-level (lv5) orbs stack effects, hybrid
// element. via rare fusion bubble choice, never a level-up card.
const FUSIONS = [
  { id:'thermalshock', name:'thermal shock', parents:['searingorb','glacier'], element:'fire',
    desc:'burning aura meets chill aura: enemies shatter between temperatures', bonus:{dmgMul:1.25} },
  { id:'twilightorb', name:'twilight orb', parents:['halo','umbra'], element:'holy',
    desc:'cleanse and curse in one body: dawn and dusk share a shell', bonus:{dmgMul:1.2} },
  { id:'railgun', name:'railgun', parents:['tesla','lodestone'], element:'metal',
    desc:'magnet drag lines enemies up, chain lightning walks the line', bonus:{dmgMul:1.3, chain:2} },
  { id:'magmastone', name:'magma stone', parents:['ember','boulder'], element:'fire',
    desc:'a burning boulder: knockback, burn, and it explodes', bonus:{explode:26} },
  { id:'venomfang', name:'venom fang', parents:['venom','siphon'], element:'poison',
    desc:'venom that drinks: poison ticks feed the firewall', bonus:{vampirePct:0.04} },
  { id:'stormseed', name:'storm seed', parents:['gust','sprout'], element:'air',
    desc:'splits on hit, every child shoves', bonus:{knockback:60} },
  { id:'nullbloom', name:'null bloom', parents:['nullshard','seed'], element:'void',
    desc:'pierces the horde and roots what it passes', bonus:{dmgMul:1.2} },
  { id:'dawnward', name:'dawn ward', parents:['aegis','halo'], element:'shield',
    desc:'armor per hit, cleanse burst: the wall that prays', bonus:{armorPerHit:1.2} },
];
// evolution traits (oz 2026-12-19): at lv3 and lv5 an orb/passive
// evolves — pick 1 of 3 traits. data-driven pools: generic + element +
// family + authored-per-id. orb traits modify orbLevelMods; stat traits
// apply like passive levels in rebuildStats. tier 2 = lv5 pool (stronger).
const TRAITS = [
  // generic orb
  { id:'t-heavy', name:'heavy', glyph:'⬢', for:'orb', tier:0, desc:'+35% damage', orb:{dmgMul:1.35} },
  { id:'t-rapid', name:'rapid', glyph:'»', for:'orb', tier:0, desc:'cooldown -18%', orb:{cdMul:0.82} },
  { id:'t-wide', name:'wide', glyph:'◎', for:'orb', tier:0, desc:'+30% size, +1 hit', orb:{radiusMul:1.3,hits:1} },
  { id:'t-potent', name:'potent', glyph:'✦', for:'orb', tier:0, desc:'status/effect 50% stronger', orb:{effectMul:1.5} },
  { id:'t-swift', name:'swift', glyph:'➤', for:'orb', tier:0, desc:'+30% speed, +15% damage', orb:{speedMul:1.3,dmgMul:1.15} },
  { id:'t-twin', name:'twin cast', glyph:'⑂', for:'orb', tier:2, desc:'+1 projectile per fire', orb:{count:1} },
  { id:'t-colossal', name:'colossal', glyph:'⬣', for:'orb', tier:2, desc:'+70% damage, +40% size, cooldown +10%', orb:{dmgMul:1.7,radiusMul:1.4,cdMul:1.1} },
  { id:'t-relentless', name:'relentless', glyph:'↻', for:'orb', tier:2, desc:'cooldown -30%, +2 hits', orb:{cdMul:0.7,hits:2} },
  // generic any (stat)
  { id:'t-might', name:'might', glyph:'🜂', for:'any', tier:0, desc:'+12% all damage', apply:s=>{s.dmgMul*=1.12;} },
  { id:'t-haste', name:'haste', glyph:'⚡', for:'any', tier:0, desc:'all cooldowns -8%', apply:s=>{s.cdMul*=0.92;} },
  { id:'t-fortune', name:'fortune', glyph:'⚄', for:'any', tier:0, desc:'+3 luck, +15% xp', apply:s=>{s.luck+=3;s.xpMul*=1.15;} },
  { id:'t-ward', name:'warding', glyph:'⬡', for:'any', tier:0, desc:'+30 armor cap, armor regrows 0.5/s', apply:s=>{s.armorCap+=30;s.armorRegen+=0.5;} },
  { id:'t-crit', name:'deadeye', glyph:'★', for:'any', tier:2, desc:'+10% crit chance, +15% damage', apply:s=>{s.critChance+=0.10;s.dmgMul*=1.15;} },
  { id:'t-overdrive', name:'overdrive', glyph:'▲', for:'any', tier:2, desc:'+25% damage, cooldowns -12%', apply:s=>{s.dmgMul*=1.25;s.cdMul*=0.88;} },
  // element authored
  { id:'t-kindled', name:'kindled', glyph:'🜂', for:'any', element:'fire', tier:0, desc:'burn spreads to neighbors', apply:s=>{s.burnSpread=true;s.burnMul*=1.25;} },
  { id:'t-deepfreeze', name:'deep freeze', glyph:'❄', for:'any', element:'frost', tier:0, desc:'chill can freeze solid, chilled take +15%', apply:s=>{s.freezeChance+=0.12;s.chillVuln+=0.15;} },
  { id:'t-stormheart', name:'stormheart', glyph:'⚡', for:'any', element:'lightning', tier:0, desc:'chains jump +1, chain damage +40%', apply:s=>{s.chainBonus+=1;s.chainDmgMul*=1.4;} },
  { id:'t-hexdeep', name:'hexdeep', glyph:'☾', for:'any', element:'dark', tier:0, desc:'curse cap +6, curse amp +6%', apply:s=>{s.curseCapBonus+=6;s.curseAmp+=0.06;} },
  { id:'t-dawnkeeper', name:'dawnkeeper', glyph:'☀', for:'any', element:'holy', tier:0, desc:'firewall regrows 0.8/s, +20 armor cap', apply:s=>{s.fwRegen+=0.8;s.armorCap+=20;} },
  { id:'t-rooted-deep', name:'deep anchor', glyph:'木', for:'any', element:'wood', tier:0, desc:'root-slow +40%, rooted vulnerability +10%', apply:s=>{s.rootMul*=1.4;s.rootedVuln+=0.10;} },
  { id:'t-nulltouch', name:'null touch', glyph:'∅', for:'orb', element:'void', tier:2, desc:'+50% damage, pierces everything (+9 hits)', orb:{dmgMul:1.5,hits:9} },
  { id:'t-seismic-heart', name:'seismic heart', glyph:'🜃', for:'any', element:'earth', tier:0, desc:'knockback +40%', apply:s=>{s.knockbackMul*=1.4;} },
  { id:'t-venomous', name:'venomous', glyph:'☣', for:'any', element:'poison', tier:0, desc:'vampire +3%, execute +30%', apply:s=>{s.vampirePct+=0.03;s.execute+=0.3;} },
  // authored per-id
  { id:'t-meteor', name:'meteor', glyph:'☄', for:'orb', defId:'pebble', tier:2, desc:'pebbles are meteors: +120% damage, +60% size', orb:{dmgMul:2.2,radiusMul:1.6} },
  { id:'t-compactor', name:'compactor', glyph:'♻', for:'passive', defId:'gc', tier:0, desc:'sweep 25% faster, swept xp +30%', apply:s=>{s.gcSweepPeriod*=0.75;s.gcValueMul*=1.3;} },
  { id:'t-event-horizon', name:'event horizon', glyph:'◉', for:'passive', defId:'attractor', tier:2, desc:'magnet radius +120px', apply:s=>{s.magnetRadius+=120;} },
  { id:'t-echo-chamber', name:'echo chamber', glyph:'⑂', for:'passive', defId:'echo', tier:2, desc:'echo fires +1 ghost', apply:s=>{s.echoCount+=1;} },
];
function traitPoolFor(def, tier){
  return TRAITS.filter(t=>{
    if (t.tier && t.tier!==tier) return false;
    if (t.defId) return t.defId===def.id;
    if (t.for!=='any' && t.for!==def.kind) return false;
    if (t.element && t.element!==def.tags.element) return false;
    if (t.family && t.family!==def.family) return false;
    return true;
  });
}
function orbLevelMods(def, lvl, traitIds){
  const l = Math.max(1, lvl);
  const m = {
    dmgMul: 1 + 0.30*(l-1),
    cdMul: Math.max(0.55, Math.pow(0.92, l-1)),
    radiusMul: 1 + 0.07*(l-1),
    speedMul: 1 + 0.04*(l-1),
    hitsBonus: Math.floor((l-1)/2),
    effectMul: 1 + 0.35*(l-1),
    count: 1,
  };
  if (def.id==='boomerang') m.count = l>=5?3 : l>=3?2 : 1;
  else if (def.tags.behavior==='pierce') m.count = l>=4?2 : 1;
  else m.count = l>=4?2 : 1;
  for (const tid of (traitIds||[])){
    const t = TRAITS.find(x=>x.id===tid);
    if (!t?.orb) continue;
    if (t.orb.dmgMul) m.dmgMul*=t.orb.dmgMul;
    if (t.orb.cdMul) m.cdMul*=t.orb.cdMul;
    if (t.orb.radiusMul) m.radiusMul*=t.orb.radiusMul;
    if (t.orb.speedMul) m.speedMul*=t.orb.speedMul;
    if (t.orb.effectMul) m.effectMul*=t.orb.effectMul;
    if (t.orb.hits) m.hitsBonus+=t.orb.hits;
    if (t.orb.count) m.count+=t.orb.count;
  }
  return m;
}
// delta text for taking `lvl` of a def (card + pause build view).
function levelDeltaText(def, lvl){
  if (!def) return '';
  if (def.kind==='orb'){
    if (lvl<=1) return def.desc;
    const twists = ORB_TWISTS[def.id]||[];
    return twists[lvl-2] || '+30% damage, cooldown -8%, status 35% stronger';
  }
  if (def.rarity==='cursed') return def.negatives(lvl).join(', ');
  if (def.secret) return '???';
  if (def.levels) return def.levels[lvl-1] || def.beyond || def.desc;
  return def.desc;
}

// tuning defaults: hidden panel edits these live; values reportable (spec §10).
const TUNING_DEFAULTS = {
  orbSpeed: 1, orbDamage: 1, enemyHp: 1, enemySpeed: 1, spawnRate: 1,
  firewallHp: 120, xpRate: 1, rarityLuck: 0,
  gravity: 620, restitution: 0.45, // pachinko fall, low bounce (oz playtest 2026-12-18)
  barricadeKnockback: 155, barricadeStun: 0.26, // impact weight at the firewall (oz round 2)
  enemyCollision: 1, // prototype (oz 2026-12-19): enemies take physical space, walls + push chains. default ON so oz feels it; tuning toggle off = old overlap behavior, same-seed A/B
  hordeMass: 1, // prototype (oz 2026-12-27): beefier, more numerous, slower horde — a mass approaching, not mad shapes. default ON so oz feels it; tuning toggle off = old horde, same-seed A/B
};


// ---------- pool redesign defs (oz 2026-12-22) ----------
// opponent balls: pachinko opponents/affixes depicted as balls, effects
// translated; effect balls: trigger families. one trigger line per card.
function poolBallDef(id,name,rarity,element,glyph,shape,family,desc,pool,extra={}){
  return { id,name,kind:'poolball',rarity,family,glyph,shape,desc,pool,
    tags:{element,behavior:extra.behavior||'bounce',effect:extra.effect||null,trigger:pool.on},
    dmg:extra.dmg??7,cooldown:1,speed:420,radius:extra.radius??8,hits:99,
    mass:extra.mass??1,value:extra.value??12,price:extra.price??16,
    opponent:!!extra.opponent,boss:!!extra.boss,visual:extra.visual||'' };
}
const POOL_BALLS = [
  // opponent balls (affix translations)
  poolBallDef('opp-armored','armored','uncommon','earth','▦','block','terra','heavy. high value. barely moves off the break.',{on:'spawn',do:'none'},{opponent:true,mass:2.2,value:26,price:22,radius:11}),
  poolBallDef('opp-explosive','explosive','epic','fire','✸','star','pyro','pocket: scatter every ball near the pocket.',{on:'pocket-self',do:'scatter',amt:520},{opponent:true,value:20,price:30}),
  poolBallDef('opp-phased','phased','rare','void','◐','ring','umbral','balls pass through it until first hit.',{on:'hit-ball',do:'solidify'},{opponent:true,value:18,price:26}),
  poolBallDef('opp-mirrored','mirrored','legendary','chaos','⧉','diamond','kinetic','hit: copy the effect of the ball that hit it.',{on:'hit-ball',do:'mirror'},{opponent:true,value:22,price:44}),
  poolBallDef('opp-banner','banner-bearer','rare','holy','⚑','hexagon','lumen','round start: adjacent slots +2 value.',{on:'round-start',do:'buff-adjacent',amt:2},{opponent:true,value:16,price:28}),
  poolBallDef('opp-regen','regenerating','rare','wood','↻','droplet','verdant','shot start: +2 value while on table.',{on:'shot-start',do:'grow',amt:2},{opponent:true,value:14,price:26}),
  poolBallDef('opp-thorned','thorned','rare','poison','✦','star','venom','pocket: lose a shot. high value.',{on:'pocket-self',do:'lose-shot'},{opponent:true,value:30,price:24}),
  poolBallDef('opp-vampiric','vampiric','epic','dark','♥','droplet','umbral','shot start: drain 1 value from adjacent balls.',{on:'shot-start',do:'drain-adjacent',amt:1},{opponent:true,value:18,price:32}),
  poolBallDef('opp-warded','warded','epic','shield','⛨','hexagon','aegis','first pocket attempt each rack fails.',{on:'pocket-self',do:'ward'},{opponent:true,value:24,price:34}),
  poolBallDef('opp-swift','swift','uncommon','air','»','dart','storm','light. launches far. pocket: launch a random ball.',{on:'pocket-self',do:'launch-random',amt:520},{opponent:true,mass:0.55,value:10,price:18}),
  // boss balls (boss racks; also buyable after seen)
  poolBallDef('boss-captcha','captcha golem','mythic','shield','⬡','hexagon','aegis','only pockets in ×3 pockets.',{on:'pocket-self',do:'boss-captcha'},{opponent:true,boss:true,mass:2.4,value:60,price:60,radius:13}),
  poolBallDef('boss-forkbomb','fork bomb','mythic','chaos','⑂','star','kinetic','pocket: spawn two pebbles.',{on:'pocket-self',do:'spawn-pebbles',n:2},{opponent:true,boss:true,value:50,price:55,radius:12}),
  poolBallDef('boss-kernelpanic','kernel panic','mythic','void','∅','diamond','umbral','hit: every pocket −1 mult this rack.',{on:'hit-ball',do:'pocket-mult-all',amt:-1},{opponent:true,boss:true,value:55,price:58,radius:12}),
  poolBallDef('boss-memleak','memory leak','mythic','wood','↻','droplet','verdant','shot start: +4 value. grows.',{on:'shot-start',do:'grow',amt:4},{opponent:true,boss:true,mass:1.6,value:34,price:52,radius:12}),
  poolBallDef('boss-segfaultprime','segfault prime','anomalous','dark','☠','ring','umbral','pocket: every pocket +1 mult.',{on:'pocket-self',do:'pocket-mult-all',amt:1},{opponent:true,boss:true,mass:2,value:70,price:80,radius:13}),
  // pocket manipulation
  poolBallDef('ledger','ledger','legendary','metal','▤','block','terra','pocket: two random pockets +1 mult.',{on:'pocket-self',do:'pocket-mult-random',n:2,amt:1},{value:16,price:48}),
  poolBallDef('collector','collector','rare','dark','☾','ring','umbral','pocket: that pocket +1 mult, pull nearest ball in.',{on:'pocket-self',do:'pocket-mult-pull',amt:1},{value:16,price:32}),
  poolBallDef('yin-yang','yin-yang','uncommon','chaos','◐','ring','kinetic','pocket: another pocket +1 mult, −4 score.',{on:'pocket-self',do:'pocket-mult-trade',amt:1,score:-4},{value:12,price:20}),
  poolBallDef('juggler','juggler','rare','air','◎','blob','storm','pocket: move that pocket\u2019s bonus to its neighbors.',{on:'pocket-self',do:'pocket-transfer'},{value:14,price:30}),
  poolBallDef('bouncer','bouncer','epic','earth','▦','block','terra','spawn: block a random pocket this rack.',{on:'spawn',do:'pocket-block'},{value:22,price:30}),
  // copiers / spawners
  poolBallDef('mirror-shard','mirror shard','rare','metal','⧉','diamond','kinetic','spawn: copy of the front ball joins the table.',{on:'spawn',do:'copy-front'},{value:12,price:34}),
  poolBallDef('matryoshka','matryoshka process','rare','neutral','◎','blob','kinetic','pocket: spawn itself one level lower.',{on:'pocket-self',do:'spawn-self-lower'},{value:16,price:32}),
  poolBallDef('printer-daemon','printer daemon','rare','lightning','⎙','block','storm','pocket: spawn two blueprint balls.',{on:'pocket-self',do:'spawn-blueprints',n:2},{value:14,price:34}),
  poolBallDef('rollback','rollback','legendary','void','↩','ring','umbral','pocket a leveled ball: spawn a level 1 copy.',{on:'pocket-any',do:'copy-leveled'},{value:16,price:48}),
  // buff converters / amplifiers
  poolBallDef('sediment','sediment','common','earth','∴','blob','terra','receive buff: score that amount.',{on:'receive-buff',do:'buff-to-score'},{value:8,price:14}),
  poolBallDef('gardener','kernel gardener','legendary','wood','木','leaf','verdant','every buff is +1 bigger.',{on:'receive-buff',do:'buff-amplify',amt:1},{value:14,price:48}),
  poolBallDef('bramble','bramble','uncommon','wood','✦','leaf','verdant','receive buff: increase it by 1.',{on:'receive-buff',do:'buff-enlarge',amt:1},{value:10,price:20}),
  poolBallDef('lichen','lichen','uncommon','wood','❋','leaf','verdant','receive buff: +1 to another random ball.',{on:'receive-buff',do:'buff-pass',amt:1},{value:10,price:20}),
  // transform on contact
  poolBallDef('blueprint','blueprint','common','lightning','▦','block','storm','hit a ball: become a copy of it.',{on:'hit-ball',do:'become-copy'},{value:8,price:14}),
  poolBallDef('zombie-process','zombie process','rare','poison','☠','blob','venom','hit a weaker ball: convert it.',{on:'hit-ball',do:'convert-weaker'},{opponent:true,value:16,price:32}),
  poolBallDef('echo-parrot','echo parrot','rare','air','»','dart','storm','pocket: repeat the last pocket effect.',{on:'pocket-self',do:'repeat-last'},{value:14,price:32}),
  // physics / launch
  poolBallDef('cyclone','cyclone','rare','air','↻','ring','storm','pocket: launch every ball toward center.',{on:'pocket-self',do:'launch-center',amt:460},{value:14,price:30}),
  poolBallDef('egg-packet','egg packet','uncommon','neutral','○','blob','kinetic','hit wall: pocket itself at ×2.',{on:'hit-wall',do:'self-pocket',amt:2},{value:10,price:18}),
  poolBallDef('plush-process','plush process','common','neutral','✿','blob','kinetic','pocket: launch another ball at random.',{on:'pocket-self',do:'launch-random',amt:560},{value:10,price:14}),
  poolBallDef('pinball','pinball','common','metal','●','blob','kinetic','hit: +1 value.',{on:'hit-ball',do:'grow',amt:1},{value:8,price:14}),
  // economy
  poolBallDef('golden-process','golden process','common','metal','¤','blob','terra','pocket: +¤6.',{on:'pocket-self',do:'pay',amt:6},{value:8,price:16}),
  poolBallDef('piggy-daemon','piggybank daemon','uncommon','metal','¤','blob','terra','enter shop: +3 value. sell price follows value.',{on:'enter-shop',do:'grow',amt:3},{value:12,price:20}),
  poolBallDef('incubator','incubator','uncommon','fire','○','blob','pyro','enter shop: +2 value.',{on:'enter-shop',do:'grow',amt:2},{value:12,price:20}),
  // shot economy
  poolBallDef('smiley','smiley','uncommon','holy','☀','blob','lumen','pocket: +1 shot.',{on:'pocket-self',do:'gain-shot',amt:1},{value:10,price:22}),
  poolBallDef('bunny-process','bunny process','rare','neutral','»','dart','kinetic','round end: pocket itself at ×2, +1 shot next rack.',{on:'round-end',do:'round-end-pocket',amt:2},{value:14,price:32}),
];
function poolSnackDef(id,name,rarity,desc,pool,price=18){
  return { id,name,kind:'snack',rarity,desc,pool,price,glyph:'🍬',
    tags:{element:'neutral',behavior:'passive',effect:null,trigger:pool.on} };
}
const POOL_SNACKS = [
  poolSnackDef('big-nacho','big nacho','rare','spawn reserve balls as an extra row.',{on:'round-start',do:'reserve-row'},30),
  poolSnackDef('small-nacho','small nacho','rare','bottom row stays home. other rows double value.',{on:'round-start',do:'small-rack'},30),
  poolSnackDef('apex-double','apex double','uncommon','front ball counts double.',{on:'round-start',do:'apex-double'},22),
  poolSnackDef('mooncake','mooncake','rare','pocket 8 in a rack: trigger every pocket effect.',{on:'threshold',do:'trigger-all-pocket',n:8},34),
  poolSnackDef('after-eight','after eight','rare','pockets −1 mult until 8 pocketed, then +2.',{on:'threshold',do:'after-eight',n:8},32),
  poolSnackDef('classic-taco','classic taco','uncommon','3 pockets in one shot: all pockets +2 score.',{on:'threshold',do:'taco',n:3},24),
  poolSnackDef('tiger-roll','tiger roll','rare','round end: launch every ball.',{on:'round-end',do:'launch-all'},30),
  poolSnackDef('muffin','muffin','uncommon','round end: pocket your highest-value ball.',{on:'round-end',do:'pocket-highest'},24),
  poolSnackDef('love-cake','love cake','uncommon','sell: +1 life.',{on:'sell',do:'heal'},20),
  poolSnackDef('vitamins','vitamins','uncommon','sell: gain an upgrade ball.',{on:'sell',do:'upgrade-ball'},20),
  poolSnackDef('halo-halo','halo-halo','uncommon','sell: reroll the shop free.',{on:'sell',do:'reroll-shop'},18),
  poolSnackDef('cereal','cereal','common','first ball pocketed each rack: +2 value forever.',{on:'pocket-any',do:'cereal',amt:2},16),
  poolSnackDef('chocolate','chocolate','common','first ball hit each shot: +1 value.',{on:'hit-ball',do:'chocolate',amt:1},16),
  poolSnackDef('black-olive','black olive','common','round start: −1 shot, +¤8.',{on:'round-start',do:'olive'},14),
  poolSnackDef('crisp-sandwich','crisp sandwich','uncommon','pockets −1 mult, +5 score each.',{on:'round-start',do:'crisp'},22),
  poolSnackDef('croissant','croissant','uncommon','round start: every rack ball +1 value.',{on:'round-start',do:'buff-all',amt:1},22),
  poolSnackDef('pyro-snack','kindling snack','rare','fire build: pocket a fire ball, buff another fire ball +3.',{on:'pocket-any',do:'element-buff',element:'fire',amt:3},28),
];
const POOL_ULTIMATES = [
  { id:'pool-ledger-closed', name:'ledger closed', glyph:'▤', ending:'the books balance. process exited with code 0',
    desc:'every pocket at +3 mult or more, then fire it.' },
  { id:'pool-monochrome', name:'monochrome', glyph:'◐', ending:'one color, no survivors',
    desc:'seven rack balls of one element, then fire it.' },
  { id:'pool-hostile-takeover', name:'hostile takeover', glyph:'☠', ending:'the horde works for you now',
    desc:'pocket an opponent ball in every pocket across the run, then fire it.' },
  { id:'pool-full-rack', name:'full rack', glyph:'⬢', ending:'ten balls, no reserve, no regrets',
    desc:'clear a rack with a full triangle and empty reserve, then fire it.' },
];

// ---------- per-mode translations (oz round 35) ----------
// every orb/passive needs a translation per mode. pachinko is the
// authored default (identity, unchanged). pool has no firewall, no
// cooldown stream, no launcher, no xp orbs: firewall/armor effects
// become moves/lives/currency, cooldown becomes strike speed, the
// launcher is the cue ball. status: native = works as authored in
// pool; translated = implemented mapping; partial = core works, a
// named piece is a gap; gap = no pool effect yet, documented, never
// silently pretending. gaps are the work list for future rounds.
const MODE_TRANSLATIONS = {
  pachinko: { default: 'identity — defs exactly as authored, unchanged' },
  pool: {
    defaults: {
      firewall: 'no firewall: score target inside move budget + lives; miss target = lose a life, retry rack',
      rackBalls: 'unlocked orbs are effect balls placed in the rack; pocket them for score/currency, triggers on spawn/hit/pocket',
      horde: 'horde bodies are barricades/obstacles guarding lanes+pockets; damage/pocket for bonus, never the objective',
      armor: 'armor gain -> fractional currency; armor cap/block -> +moves per rack',
      cooldown: 'no cooldown stream: cooldown reduction -> strike speed',
      launcher: 'plain cue ball strikes rack balls; field effects center on cue',
      xpOrbs: 'xp direct on pocket/trigger; magnet -> pocket magnetism',
      breach: 'rack fail/retry; on-breach effects fire on retry',
      periodic: 'timers -> every-Nth-strike triggers',
    },
    orbs: {
      pebble:     { status:'native', pool:'rack ball: plain value ball, on-hit score' },
      ember:      { status:'native', pool:'rack ball: on-hit burn on nearest barricade, pocket score' },
      seed:       { status:'partial', pool:'rack ball: spawn/hit/pocket xp, root-slow on barricades' },
      nullshard:  { status:'native', pool:'rack ball: void spawn enriches a pocket +1 mult, respawns once pocketed' },
      aegis:      { status:'translated', pool:'rack ball: on-hit fractional ¤, pocket +1 move', effect:{ currencyPerHit:'armorPerHit/3' } },
      venom:      { status:'native', pool:'rack ball: on-hit venom on barricades' },
      boomerang:  { status:'partial', pool:'rack ball: curves back toward cue while rolling' },
      siphon:     { status:'translated', pool:'rack ball: vampire fractional ¤ on hit, void respawn', effect:{ currencyFromDamage:'vampirePct*6%' } },
      thornseed:  { status:'native', pool:'rack ball: root-slow + xp triggers' },
      halo:       { status:'partial', pool:'rack ball: spawn ward score, pocket holy bonus' },
      umbra:      { status:'native', pool:'rack ball: ghost through barricades, pocket curses + respawn' },
      frostbite:  { status:'native', pool:'rack ball: on-hit chill on barricades' },
      glacier:    { status:'partial', pool:'rack ball: on-hit chill; aura ring gap' },
      boulder:    { status:'native', pool:'rack ball: heavy value, launches barricades/rack balls' },
      shrapnel:   { status:'native', pool:'rack ball: shreds barricade armor on hit' },
      tesla:      { status:'native', pool:'rack ball: on-hit/pocket chain arcs to barricades' },
      gust:       { status:'native', pool:'rack ball: fast shove, high pocket value' },
      chaosorb:   { status:'native', pool:'rack ball: spawn/hit/pocket chaos rolls, may summon mini ball' },
      fireburst:  { status:'native', pool:'rack ball: pocket explosion damages barricades' },
      searingorb: { status:'partial', pool:'rack ball: burn on hit; aura ring gap' },
      lodestone:  { status:'native', pool:'rack ball: drags barricades toward it while rolling' },
      sprout:     { status:'native', pool:'rack ball: spawn/pocket splits into mini rack balls' },
    },
    passives: {
      sudo:          { status:'native', pool:'+damage' },
      overclock:     { status:'translated', pool:'cooldown reduction -> strike speed (cap +35%)', effect:{ strikeSpeed:'1/cdMul capped' } },
      entropy:       { status:'native', pool:'luck feeds shop/snack rarity' },
      plating:       { status:'translated', pool:'armor cap -> +1 move per rack per level', effect:{ movesPerRack:'+lvl' } },
      fortress:      { status:'partial', pool:'damage from armor cap native; held-armor conversion gap (no armor held)' },
      thorns:        { status:'translated', pool:'on-fail retribution -> retry barricades start 10% pre-damaged', effect:{ retryPreDamage:'10%' } },
      rooted:        { status:'translated', pool:'stillness block -> +1 move per rack per level', effect:{ movesPerRack:'+lvl' } },
      chainrxn:      { status:'gap', pool:'burning foes exploding on death not wired in pool yet' },
      'searing area':{ status:'gap', pool:'every-ball searing aura + fire conversion not wired in pool yet' },
      napalm:        { status:'gap', pool:'burning pool zones where balls expire not wired in pool yet' },
      'deep roots':  { status:'partial', pool:'root-slow applies; strength multiplier gap' },
      photosynthesis:{ status:'partial', pool:'+xp native; firewall regrow gap (no firewall)' },
      canopy:        { status:'translated', pool:'armor cap -> +1 move per rack per level; regrow gap', effect:{ movesPerRack:'+lvl' } },
      fang:          { status:'translated', pool:'vampire on all balls -> fractional ¤ from damage', effect:{ currencyFromDamage:'vampirePct*6%' } },
      checksum:      { status:'gap', pool:'every-Nth-orb crit counter not wired in pool yet' },
      echo:          { status:'translated', pool:'periodic ghost orb -> +volley ball every Nth strike', effect:{ everyNthStrike:'echoInterval' } },
      gc:            { status:'partial', pool:'+xp native; xp-orb sweep gap (xp is direct)' },
      attractor:     { status:'translated', pool:'xp magnet radius -> pocket magnetism radius', effect:{ pocketMagnet:'+35% of magnetRadius' } },
      bloodpact:     { status:'translated', pool:'+damage native; -firewall max -> -1 move per rack per level', effect:{ movesPerRack:'-lvl' } },
      rainbow:       { status:'native', pool:'damage per distinct element in deck/picks' },
      monoculture:   { status:'native', pool:'damage per deepest element point' },
      daemon:        { status:'translated', pool:'orbiting daemon -> null shard volley ball every 3rd strike', effect:{ everyNthStrike:3 } },
      'wildfire heart':{ status:'partial', pool:'burn damage multiplier applies; burn spread gap' },
      absolution:    { status:'translated', pool:'repair per kill -> fractional ¤ per kill', effect:{ currencyPerKill:0.25 } },
      'blood tithe': { status:'partial', pool:'curse scaling + lifesteal-as-¤ via vampire path; contagion gap' },
      fork:          { status:'gap', pool:'twin-cast extra orbs not wired in pool yet' },
      repulsion:     { status:'translated', pool:'field around cue ball pushes barricades; knockback native', effect:{ fieldCenter:'cue ball' } },
      permafrost:    { status:'gap', pool:'chilled vulnerability/freeze not wired in pool yet' },
      static:        { status:'partial', pool:'chain bonus jumps native; arc damage multiplier gap' },
      seismic:       { status:'partial', pool:'foe-on-foe slam damage native; seismic multiplier gap' },
      harvest:       { status:'gap', pool:'kill-count nova not wired in pool yet' },
      backfire:      { status:'translated', pool:'on-fail blast -> retry barricades start 15% pre-damaged', effect:{ retryPreDamage:'15%' } },
      ascension:     { status:'gap', pool:'level-up burst/armor not wired in pool yet' },
      meditation:    { status:'gap', pool:'stillness scaling not wired in pool yet (cue stillness unmeasured)' },
      hexres:        { status:'gap', pool:'curse-stack resonance pulse not wired in pool yet' },
      bloodlust:     { status:'native', pool:'damage scales with kills' },
      longgame:      { status:'native', pool:'damage scales with pool run time' },
      desperation:   { status:'translated', pool:'missing firewall hp -> missing moves fraction', effect:{ reads:'movesLeft/movesMax' } },
      crowd:         { status:'native', pool:'damage/score scaling per barricade on table' },
      attunement:    { status:'partial', pool:'element points read; status multiplier gap' },
      loadeddice:    { status:'partial', pool:'skip sacrifice loads offers; pool snack skip pays ¤8 instead — dice gap' },
    },
    special: {
      rmrf:     { status:'partial', pool:'damage native; self-deletion curses read pachinko state — audit per curse' },
      techdebt: { status:'partial', pool:'secret positives compound; negatives read pachinko state — audit per negative' },
      duck:     { status:'gap', pool:'secret duck line not translated to pool yet' },
    },
  },
};
function modeTranslation(mode, id){
  if (mode==='pachinko') return { status:'native', pool:'as authored' };
  const t = MODE_TRANSLATIONS[mode];
  if (!t) return null;
  return t.orbs?.[id] || t.passives?.[id] || t.special?.[id] || null;
}
