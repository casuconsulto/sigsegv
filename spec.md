# sigsegv — spec v0.1

status: design talked out 2026-12-18, spec transcribed same session. v1 built same session against this spec (see acceptance checklist for proof level).
hosting: own subdomain (`sigsegv.casuconsulto.click`), entirely client-side, offline pwa.
references: Pachinko RPG (lane), Pegfall / Peglin / Ball x Pit (orb variety), Cell Survivor (rarity), Sparkforge (secret lines, shield/block, void), Kingdom Survivors (set bonuses), Culex from SMRPG (summoned/end bosses).

## 1. core loop

- portrait, phone-first browser game. desktop scales, same game.
- launcher at top, horde spawns at bottom and advances up toward the firewall line.
- **steer the launcher, auto-fire stream.** relative drag anywhere (thumb stays low), mouse move / arrows / a+d on desktop.
- **there are no pegs.** the advancing horde is conceptually the pegs.
- orbs are a loadout: each orb type fires on its own cooldown; the stream is the sum of timers.
- contact is per-orb; **bounce is default.** exceptions: pierce, ghost, boomerang return, splitter, magnet, bomb, etc.
- **barricade/firewall with hp.** enemies pile up at the line and chew it. firewall hp 0 = run ends, `segmentation fault (core dumped)`, exit code 139, crash dump score screen.
- continuous pressure: enemies stream in with escalating pulses and elites. kills fill an xp meter directly (no gem chasing). level-up pauses for pick-1-of-3, with reroll and skip-to-heal.
- pachinko slots appear as occasional timed **zero-day jackpot windows**: lit slot(s) at the bottom for a few seconds, orbs reaching through feed a meter, payout (ball shower / firewall repair / freeze).
- start with **pebble only, earn every slot.** orb and passive slot caps rise within a run as it goes longer.
- ball lifetime / hit cap and per ball-enemy contact cooldown, so nothing rests and melts a lane forever.

### balance philosophy (oz, 2026-12-18)

- imbalance is a feature. sometimes playing an imbalanced run is awesome.
- continuous pressure increasing over time means imbalance often becomes balanced as the horde catches up.
- design goal: it should always be possible to be one step ahead of the horde if decisions were good. not guaranteed for every build.
- no invisible rubber-banding. the horde catches up compositionally (faster/armored types, affinity clusters the build is weak against, elites with affixes), never by secret dps scaling.
- more broken = later game, with remote chances of later-phase passives appearing early.

### run length

- full game: median run 20+ minutes, phases, save/resume.
- **v1: compressed 3–5 minute sessions** so the shape can be iterated rapidly, then expanded. phases, slot cap, family cap, and ultimate conditions all run on the compressed clock in v1.

## 2. tags first

taxonomy of tags is the foundation. everything (orbs, passives, enemies, ultimates) is described in tags; systems read tags, content is data.

tag types:

- **element** — see §3.
- **behavior** — bounce, pierce, ghost, boomerang, splitter, magnet, chain, aoe, summon, aura, projectile.
- **effect** — burn, chill, freeze, shock, venom stacks, knockback, execute, repair, slow, **vampire** (effect tag any element can carry: poison drains over time, vampire transfers what is drained).
- **trigger** — on-hit, on-kill, on-crit, on-expire, on-breach, periodic, on-level.
- **scaling** — damage, cooldown, crit, luck, xp, firewall, size, speed, defense.
- **defense** — shield/overshield, block, armor, repair, thorns/retribution, reflect, fortify.
- **flavor** — hacker, esoterica, geometry, absurd. authored pair synergies and codex flavor.
- **rarity** — common, uncommon, rare, epic, legendary, mythic, anomalous, cursed, ultimate. also a tag, so offers, pity, and luck read the same field.
- **family** — one curated family tag per orb/passive, plus descriptive tags. family counts toward the hidden family cap and threshold synergies; descriptive tags feed authored pairs and conditional passives.

**hidden family cap:** everything is available at minute 0, but once the build touches the cap number of families, offers only come from families already in the build. early picks roll the run's identity. cap expands through the run at a slower pace. secret lines are exempt (run-rolled separately). generic stat passives are family-less and always offerable. family pips appear after touching two families so the rule is discoverable, not rigged-feeling.

**playstyle mechanics are upgrade-gated, never baseline.** stillness (defense rising while standing still, defense converting to attack, thorns) only matters when speccing into shield/block upgrades that enable it. same for curse-stacking and secret lines. base game stays steer-and-auto-fire simple.

## 3. elements and affinities

full roster: fire 🜂, water 🜄, earth 🜃, air 🜁 (alchemical symbols), frost (water in a crystal hexagon: chill/freeze), wood 木, metal 金 (wuxing), lightning (chain/shock), poison (venom stacks, armor bypass), chaos (eight-point star, random rolls), void ∅ (deletion, silence, anti-status), shield (armor economy), neutral baseline.

affinities follow cycles, not a flat chart:

- **wuxing overcoming** (bonus damage): wood parts earth, earth dams water, water extinguishes fire, fire melts metal, metal chops wood.
- **wuxing generating** (synergy/status amplification): wood feeds fire, fire creates earth, earth bears metal, metal enriches water, water nourishes wood. generating-pair set points may count extra.
- **alchemical oppositions** fire↔water, earth↔air: mutual bonus damage.
- frost inherits water's cycle position. lightning is air's violent child (beats water/metal, loses to earth). poison is wood/water decay (bypasses armor, weak to fire and void). chaos rolls its cycle position per hit. void sits outside the wheel: nullifies statuses, partial armor ignore, resisted by shield. shield resists everything moderately.
- same element resists itself, **never immune** — the player cannot choose which orb fires when.
- attunement: speccing into an element changes damage taken from enemy affinities by the same wheel.

### armor economy (shield/block)

- firewall has hp; player builds **armor** that enemies must deplete first.
- certain damage bypasses armor: poison always, void partially.
- shield orbs grant flat armor per fire and do little/no damage, or grant vampiric armor based on kills.
- shield enemies are super resistant to everything but deal less damage: time/lane blockers answered by poison/void.
- defense converts: e.g. `fortress theorem` adds a percentage of defense to damage. thorns/retribution returns damage to attackers at the line.

## 4. orbs, passives, synergies, set bonuses

- go wide: 12+ orb types in the full game. v1 ships the minimum set that proves each tag type (see §9).
- passives live in their own slots; duplicates level them. stat boosts can be global or by tag.
- stats beyond damage/cooldown: crit chance/damage, orb size, orb speed, lifetime/hit cap, status potency/duration, chain count, explosion radius, knockback, xp gain, firewall max hp/repair, defense, **luck**.
- **synergies: tag thresholds plus a few authored pair synergies.**
- **set bonuses** (Kingdom Survivors, expanded): stacking enough upgrades of an element/attack type unlocks a hidden bonus. points-based (rarity and level weight contributions), hidden until first unlocked then codex-recorded, evolved tiers when stacking past threshold, diversity sets (master-of-none style) for rainbow builds. thresholds land mid-run, not at the end. attunement points and set-bonus points may be the same number.

## 5. rarity, luck, pity

- rarity applies to orbs, passives, and enemy affixes.
- offer weights drift toward rarer classes as the run progresses; remote early chances of late-phase passives always exist.
- **luck is a boostable stat**: multiplies rare+ offer weights with diminishing returns; also touches crit, zero-day payouts, elite drop quality.
- **soft pity for epic and above:** every pick without epic+ quietly raises epic+ weights until one lands, then resets.
- enemy affix rarity = danger/reward. mythic-affix elite is a named event with a guaranteed high-rarity reward.

### anomalous (above mythic)

- truly game-breaking passives, carrying curses. one curse for strong, two for stupid, three for extreme. curses stack and show as icons.
- **curse attachment (oz, 2026-12-18): rolled randomly each offer and shown on the card, drawn from a themed pool specific to that card/branch.** different anomalous branches have different curse pools; a given branch always picks from the same pool. themed curses: the price rhymes with the power, but the exact price is a roll you read before deciding.
- anomalous can break other caps (cursed level cap, family cap).

### cursed (beside anomalous, not above)

- card visibly lists **only negative traits**; secret positive boosts stack and compound into massively powerful effects over time.
- negatives are exact and honest; the secret upside is guaranteed to overtake if you survive and stack.
- **must be leveled to maximum power:** each level makes the price steeper and the payoff more insane. cap level 5; anomalous can break the cap (overflow levels extrapolate both curves).
- duplicate offers level an owned cursed passive; offer system weights owned cursed passives up after first take.
- codex records observed payoff per level across runs. knowledge is meta-progression.

### secret lines

- Sparkforge PANDA mold: description just `???`, discernible only through experimentation. early tiers spawn small helpers, final tier is a brief giant-transformation demolition.
- **only secret lines are run-rolled** (~5 available per run); everything else is always available subject to the family cap.

## 6. enemies, elites, bosses

- **enemy = base type × elemental affinity × affixes.** base types include shambler, runner, brute, spitter, splitter, shielder. affixes include armored, swift, explosive, vampiric, cloaked, regenerating, thorned.
- affinity mix shifts over the run to ask the build different questions.
- phases shift composition every phase boundary, announced in-world (`warning: corruption spreading`).

boss taxonomy:

- **elites** — named rootkits, scaled base + affix stacks + health bar, pressure punctuation, high-rarity rewards.
- **phase bosses** — bespoke mechanics at phase transitions, build checks with chapters.
- **end bosses** — different ones as planned end states, reached through specific build paths, each its own codex ending.
- **summoned bosses** — some ultimates summon something stronger than the player can beat: a guaranteed loss that doesn't look like one (Culex). health bar moves, phases change, hope is maintained, the math was never there. codex records it honestly after.
- **mega boss** — at ~30 minutes with no endgame state reached, it arrives. nearly invincible, designed to end the run, beatable only by a smart build played well. killing it unlocks the **final ultimate**: universe collapse → simulation reboot → new game+ mode (to be figured out some day). anti-stall mechanism and ultimate trophy in one entity.

## 7. ultimates

- ultimate class sits above anomalous. a taxonomy of endings, discovered one at a time, codex as trophy case — fatalities, not power-ups.
- **hard gate:** can never be rolled before its phase. no remote chance, no luck shortcut. ultimates are endings you earn through deep commitment (high set-bonus points, evolved set bonus, phase threshold, specific conditions).
- niche/exotic ultimates come from combinations: element pairs, element+family, tag thresholds, diversity, secret lines. replayability is discovering all of them.
- taking/triggering an ultimate ends the run as a bespoke ending, not a death. crash dump and codex record the ending; score gets a win-state treatment.

trigger types (part of each ultimate's identity):

- **chosen** — appears as a card when conditions are met; taking it ends the run by decision. `nullify`.
- **inevitable** — builds progressively with mounting visual pressure, fires automatically when conditions complete. `world tree`.
- **armed** — conditions arm it, a button appears, player fires it when they choose; every second after arming is a greed decision. `supernova`.

ending sequences run on one parameterized renderer (field transformation, palette shift, particle behavior, glyph rain, camera move, final text) driven by the ultimate's tags, with hand-tuned hero endings where it matters. forty ultimates = forty data rows once the shape is proved.

## 8. visuals and accessibility

theme: **glitch horde climbing a firewall, undertones of esoterica, hacker culture, geometry/math, absurdism/meme culture.** graph-paper grid, scanlines, halftone, summoning ring around the launcher, firewall as sigil ward, enemies as corrupted geometry dissolving into glyph noise. meme layer stays undertone; no dated meme images.

**no invisible power (oz, 2026-12-18):** every upgrade must materially change rendering. if a passive can't answer "what does the player see change," it doesn't ship.

tag → render channels:

- element → color, particle type, trail shape
- behavior → motion signature
- family → motif geometry
- rarity → border/glow/card glitch, plus pips/border patterns
- level → intensity; cursed cracks and palette shift; stillness roots
- stats → luck sparkle, defense firewall thickness/plating, cooldown motion blur

a build screenshot should read run state without a menu. **late-game chaos is the payoff; let it melt.** performance caps on entities/particles are the only ceiling.

accessibility (spec requirements, not options):

- **nothing by color alone, always on.** oz is color blind (protanomaly). elements are shape+icon+pattern; rarity is pips/border patterns; affinity is glyph badges and chevrons, never red/green; bars are segmented with icons/counts; statuses have particle shapes.
- selectable colorblind filters/palettes: protanomaly/protanopia, deuteranomaly/deuteranopia, tritanomaly/tritanopia, achromatopsia, with live preview strip and strength slider. protanomaly palette pushes reds brighter toward orange/magenta; nothing important lives in the red-green axis alone.
- **grayscale screenshot test:** elements, rarities, affinities, and build state must remain readable with color removed entirely.
- respect `prefers-reduced-motion`; in-game toggles for reduce motion/glitch/flash, screen shake off, particle density. reduced mode keeps the visual delta through static accretion (plating, sigils, roots, glyphs, thicker lines, silhouettes). no information by motion alone.
- no full-screen strobing ever; flash floor is not a toggle.
- relative drag one thumb, keyboard on desktop, pause on tab blur, generous tap targets, scalable card text, damage numbers toggle, readable codex.
- accessibility changes the rendering channel, never power or information.

## 9. v1 scope — prove the shape, then explode

v1 is the lab version: minimum required for each tag type to have a working thing, specified well, then combinatorial explosion based on what was learned.

- **3–5 minute runs**, all clocks compressed.
- **three ultimates, one per trigger type, defined super clearly:**
  - `nullify` (void, chosen) — the card, the decision, the level swallowed including you, single ∅, `process exited with code 0`.
  - `world tree` (wood, inevitable) — roots creep up the field all run; firewall becomes trunk, horde becomes forest, `root access granted`.
  - `supernova` (fire, armed) — arms, button appears, launcher becomes a star when fired, `thermal shutdown`.
- **minimum tag set, every type represented:** elements fire / wood / void / shield / poison (+ neutral pebble), behaviors bounce / pierce / boomerang, effects burn / root-slow / vampire, triggers on-hit / on-kill / periodic, scaling damage / cooldown / luck / defense, defense shield / block / thorns, rarities common→mythic plus one anomalous (themed curse pool) and one cursed, a few families, one secret line shape.
- **elites plus one phase boss**, defined super clearly. end bosses, summoned bosses, mega boss specified as data shapes, deferred.
- set bonuses: one element set + one diversity set, points-based, hidden until unlocked.
- codex: endings, set bonuses, cursed observations, secret line. local storage only.
- offline pwa from day one: service worker caches the shell, installable, playable in airplane mode. save/resume run + codex in local storage. no server, no accounts.

deferred to post-v1 explosion: full element roster and cycles beyond v1 minimum, forty ultimates, full orb/passive pools, end/summoned/mega bosses, new game+, meta progression beyond codex knowledge (variety unlocks, not raw power — undecided).

## 10. anti-iteration process

- this spec + acceptance checklist before code. build against the spec; amend the spec as the build teaches.
- orbs, enemies, passives, synergies, set bonuses, ultimates, bosses are **data definitions**. adding/retuning content must not require new systems.
- hidden tuning panel (gravity, cooldowns, damage, enemy hp/speed, rarity weights, phase timing) so feel tweaks are reported as numbers.
- architecture leaves room for fusion/evolution, floors/paths, meta variety unlocks without painting into a corner.

### acceptance checklist (v1)

proof level 2026-12-18: node vm harness with dom/canvas stubs running the real
game code, simulated runs with auto-steer + auto-pick; local http serve + curl.
no real browser on the vm, so anything visual/device is owed oz's phone.

- [x] playable start to death and start to each of the three ultimate endings
  (simulated: death, nullify, world tree, supernova all reached; runs 114–232s)
- [x] restart, pause on focus loss, save/resume mid-run (save round-trip in harness; pause-on-blur wired, device check owed)
- [ ] 3–5 minute median session on oz's phone, performance holds in late-run chaos (sim median ~2–3.5 min; phone check owed, tuning panel exists for this)
- [ ] every v1 upgrade passes the screenshot-diff visual delta test (visual deltas implemented per data `visual` field; screenshot diff owed a real browser/phone)
- [ ] grayscale screenshot test passes (shape/glyph/pattern channels implemented; achromatopsia palette included; screenshot owed)
- [x] reduced-motion mode preserves all information and visual delta (toggle + prefers-reduced-motion; static accretion stays)
- [x] colorblind palettes selectable with live preview; protanomaly default-safe
- [x] anomalous card shows rolled curses from its themed pool before picking (verified in offer simulation: 2 curses, always from pool)
- [x] cursed card shows only negatives; codex records observed payoff after the run
- [ ] offline: airplane-mode reload plays; codex and saves persist (sw + manifest served 200 via curl; airplane test owed oz's phone)
- [x] tuning panel reachable and values reportable (⚙ / `t`, copy-values button)

### build amendments (what the build taught)

- firewall geometry: the ward line sits under the launcher near the top, horde
  climbs the field to it. first build had it at the bottom and the horde
  spawned on top of it (simulated death ~20s). orbs fall past the horde and
  expire at the field bottom, where the zero-day slot lives.
- ultimate commitment threshold is 7 element points (not 8): wood's v1 sources
  (seed/thorn seed/deep roots/photosynthesis/canopy) couldn't reach 8 without
  luck. gate stays 115s.
- anomalous/cursed offer weights raised above first draft so v1 actually shows
  them within a few runs; still remote early.
- save/resume restores run state and enemies; in-flight balls/particles are
  not restored (acceptable, they regenerate in seconds).

## 11. open questions

- family list finalization after shield/block and expanded elements; family cap size and expansion schedule exact numbers (tuning).
- offer rules detail: category weighting, reroll cost/limits, skip-to-heal amount, duplicate handling at slot cap / max level.
- orb/passive leveling model: authored level changes vs choices, max levels by rarity.
- set bonus thresholds, active-set cap, automatic vs chosen, attunement math.
- phase names/timing in full game; elite cadence; zero-day frequency/payouts.
- secret lines: how many, themes, codex discovery rules.
- meta progression between runs beyond codex knowledge.
- new game+ shape (post mega boss).
- exact tuning numbers are tuning-panel/playtest territory, not pre-balanced here.

## 12. research backlog (ad screenshots, 2026-12-18)

oz captured Pachinko RPG ad cards; ideas to consider, audited against v1:

already in v1 under our names:
- spell power (+25% all orbs) = `sudo`
- quick cast (all orbs 15% faster) = `overclock`
- orb level-ups dropping faster = orb leveling/cooldown scaling

not yet in v1, candidates for the combinatorial explosion:
- **aura**: BUILT as searing area (fire+aura, see round 4). aoe is a tag with modes, below.
- **knockback passive**: BUILT (gust orb + repulsion passive, round 9).
- **twin cast / fork()**: BUILT (fork() passive, round 9).
- **chain spark**: BUILT (tesla orb, lightning element, round 9).
- **napalm pools**: BUILT as napalm passive (fire+pool, see round 4).
- **sprout split**: BUILT (sprout orb, round 9).
- **fireburst**: BUILT (fireburst orb, round 9).

### ad screenshots round 2 (oz captures, 2026-12-19)

six frames from the Pachinko RPG ad, filed at `research/pachinko-rpg-ad/`.
visual inspection only; ideas to consider, no implementation implied.

what the ad shows:
- **peg grid in the upper field**: staggered rows of silver pegs between
  barricade and horde; balls deflect off pegs before reaching enemies.
  (sigsegv ruling stands: no pegs, horde is the pegs. noted as the one
  structural difference, not a candidate.)
- **x12 combo counter**: big center-screen "x12 COMBO!" — consecutive
  hits/kills counted and celebrated in place.
- **orb power stat**: top-right "⚡ ORB POWER 120", a single headline
  number for build strength. coins top-left (11), hearts top-center (3).
- **coins fly to the top bar**: kill rewards stream upward as coin
  sprites into the barricade/HUD; big explosion frame is a coin fountain.
- **x2 multiplier pickups**: pink x2 discs sitting on the field and on
  the barricade, collected by play, doubling something (coins/xp/damage
  unclear from frames).
- **enemy types by silhouette**: teal ghost blobs, green stitched
  zombies, mice, orange helmet-wearers (helmet = armored read), round
  yellow-green blobs, pink barrels (explosive read). hp bars under some.
- **lightning chain from the player**: bolt arcs from the character
  down into the horde, chaining enemy to enemy.
- **big explosion + coin fountain**: huge ring blast clearing a zone,
  coins erupting everywhere, damage numbers in thousands.
- **damage numbers**: floating per-hit numbers (153, 210, 1893, 16471).
- **barricade with progress slider + devil icon**: the wall carries a
  horizontal progress bar ending in a red devil face — wave/boss
  progress read directly on the barricade.
- **character with torch**: little figure stands on the barricade
  holding a flaming torch; in other frames he moves along the wall and
  coins collect where he stands. launcher-as-character.

already have equivalents:
- orb power headline ≈ sudo/overclock scaling + pause build view
  (no single headline number; deliberate, taxonomy over one stat).
- hearts ≈ firewall hp + armor bar (segmented, attributed).
- lightning chain ≈ tesla orb chain spark (round 9), arcs from orb
  hits rather than from the launcher.
- big explosion ≈ burst/nova rings at true radius (round 16) +
  supernova; coin fountain ≈ zero-day payout shower.
- damage numbers: present, floating per hit.
- enemy silhouettes: base type × affinity × affix with shape/glyph
  identity; helmet-as-armor ≈ armored/shielder reads. barrels ≈
  explosive affix with visible shrapnel.
- barricade progress ≈ phase timer + boss schedule (not drawn on the
  firewall itself).

new ideas worth considering:
- **combo counter**: consecutive-hit/kill streak with a center-screen
  multiplier readout. could feed scaling (combo as a scaling axis),
  zero-day meter, or score only. visible, juicy, cheap. candidate.
- **field multiplier pickups**: x2 discs on the field/barricade that
  orbs or the launcher collect — temporary xp/score/damage doubling.
  a reason to steer somewhere specific, which steering currently
  lacks beyond threat response. candidate.
- **xp/coin fly-to-bar feedback**: kills emit motes that stream to
  the xp bar/firewall, making economy visible (no invisible power
  applied to income). candidate, pairs with combo.
- **wave progress on the firewall**: progress slider + boss glyph
  riding the firewall line itself, diegetic instead of HUD. candidate.
- **launcher character**: a little figure (glitch cat?) standing on
  the firewall at launcher x, torch-equivalent = element glyph flame.
  pure identity/juice; the launcher is currently a triangle in a ring.
  candidate.

## 13. playtest feedback round 1 (oz, 2026-12-18)

from Pachinko RPG comparison, applied to preview:

- **cooldown indicators**: each owned orb type sits above the firewall/back wall in a circle that fills clockwise as its cooldown progresses. element shape + glyph inside, dashed empty ring vs solid filled arc, level pips below, ✓ when ready, ✕ when cursed offline. nothing by color alone. discs shrink as loadout grows (r16 → r14 → r12; full 9-orb shelf fits phone width).
- **enemies come in more quickly**: spawn interval 1.15→0.82s base (floor 0.32→0.24s), pulse extras earlier (45s/110s/185s). compensated so session length holds: enemy hp ramp 1+t/55 → 1+t/70, xp curve 6+4.2·lv → 6+3.6·lv. sim median 146s → 151s, inside the 3–5 min lab target's lower half.
- **balls less bouncy, more pachinko**: gravity 260 → 620 px/s², bounce restitution 0.92 → 0.45 with downward bias, wall bounce damped. balls tend to the bottom and rarely come back up (sim upward-velocity samples 34% → 8%). boomerang return exempt from gravity, homing strengthened 900 → 1150, still pierces both ways.
- tuning panel now exposes gravity, restitution, and spawn rate as reportable numbers.

backlog capture (not designed, not built): **pinball variant as new game+** — oz, 2026-12-18: pachinko roguelite is overdone; after the mega-boss universe-collapse → simulation reboot, ng+ could be "a whole new world": a pinball-based variant of sigsegv (flippers, ramps, bumpers as enemies?). someday, post-reboot.

### round 2 (oz, 2026-12-18, screenshot lv8 @1:49)

- **pause/settings icons centered**: drawn shapes (css bars / svg gear) grid-centered in their buttons, no font-glyph metrics.
- **cache update flow fixed**: oz's phone served the cached old build. sw.js now: versioned cache name (`sigsegv-v2-round2`, bump per deploy), skipWaiting + clients.claim, stale-cache purge on activate, **network-first for navigations/html/js/css/manifest** with cache fallback offline, cache-first icons. registration uses `updateViaCache:'none'` + `reg.update()`, and a controllerchange reloads once. expected on device: one reload may be needed to pick up the new worker itself; after that, deploys land on next load, offline still works from cache.
- **bottom upgrade chips removed from the play field** (oz: "a bit of a mess"). full build view moved to the **pause menu**: owned orbs + passives with levels/tags/descriptions, families touched vs cap, element points, set bonuses (undiscovered stay ???), authored pair synergies, curses incl. cursed negatives. scrollable. play field shows upgrades only via visible effects + orb cooldown shelf.
- **barricade weight**: enemies no longer walk over the firewall and stand chewing. reaching the line = impact: deals its damage (armor first; poison bypasses, void half), knocked back down-field (155 px/s ÷ mass by radius, friction 650 px/s², ~18px for a shambler, less for brutes/boss), 0.26s stun/re-approach (boss half). firewall shakes and flashes red with diagonal hatch + ✸ impact glyph (not color alone; reduced-motion keeps hatch/glyph, drops shake). pile-up reads as repeated impacts. tuning sliders: barricadeKnockback, barricadeStun. sim (12 seeded auto runs, same seeds): median 65s pre-change → 69s, impacts 30–240/run; all three endings + death still reachable; forced full-build pause render verified.
- **owed visual deltas** (data.js claims a visual the field doesn't distinctly show yet; chips are not coming back, these need real field effects): overclock (ring spin speed not tied to stacks), fortress theorem (ward ring), deep roots (tendril thickness/branching), photosynthesis (leaves on firewall), canopy (arc + falling leaves), garbage collector (xp motes), blood pact (cracked/dripping firewall), rainbow (prism shards per element), monoculture (huge deepest-element glyph). entropy's ✦ glyph and echo's text label are weak-but-visible; upgrade them with the same pass.

### round 3 (oz, 2026-12-18, screenshot lv7 pick: chain reaction / daemon / echo)

- **prerequisites / dependencies**: content can declare `requires:{effect,label}` and providers declare `provides:[effect]`. offer pool filters out unmet-prereq content (duplicates of owned content always allowed — prereq was met at first take). card shows `requires: burn source (e.g. ember orb) ✓ in build` so the system is legible; pause build view shows it too.
  - audit of all v1 passives/orbs for dead-without-X, gated: **chain reaction** (needs burn source: ember), **wildfire heart** (needs burn source: ember; chain reaction also provides burn once owned), **deep roots** (needs root-slow source: seed / thorn seed).
  - audited and deliberately NOT gated (work standalone): fortress theorem (base armor cap 60 already converts), rainbow/monoculture (pay out at 1 element / deepest points from pebble), echo/daemon (fire ghost orbs regardless of loadout), fang (grants vampire to all orbs itself), thorns/rooted/canopy/plating (firewall economy exists baseline), all orbs (each applies its own effect), rm -rf /, technical debt, ??? duck. providers registered: ember→burn, seed/thornseed→root-slow, venom→venom, aegis/plating/canopy→armor, siphon/fang→vampire, chain reaction/wildfire heart→burn.
  - pool does not starve: 3000 offer rolls at run start, always 3 cards, zero dead picks; gated content enters pool once provider owned. remote high-rarity unchanged (rarity weights untouched).
- **leveling is qualitative, not static +damage** (oz: "just increasing damage each level seems kinda static", daemon leveling was opaque):
  - every passive/anomalous has a data-driven level table (`levels[]` delta text + `apply(s,g,lvl)` per-level delta, pure stat derivation; rebuild resets fwMax from base so blood pact/curses no longer compound per rebuild, plating's +25 armor is a one-time grant on pick). levels change rate/count/radius/behavior: e.g. checksum crits sooner→harder→refunds cooldowns; echo faster→copies strongest→two ghosts; photosynthesis gains firewall regrowth then a 4th offer card; rooted decays instead of resetting, then roots damage the pile.
  - **daemon table**: lv1 orbit + shard/1.2s → lv2 fires 0.95s, orbits faster → lv3 **2 shards per volley** (pips over daemon) → lv4 **second daemon, opposite phase** → lv5 0.7s volleys, shards +60% → beyond: faster/harder.
  - orbs level multi-axis via `orbLevelMods(def,lvl)`: damage, cooldown, radius, speed, hits, status potency all scale, plus per-orb twists (`ORB_TWISTS`): most orbs throw **2 per fire at lv4** (boomerang lv3, 3 at lv5; pierce orbs fire parallel pairs), lv5 twists (ember ignites neighbors, aegis repairs hp, null shard deletes armor, thorn roots hard, pebble crits…).
  - duplicate offer cards state the exact next-level delta (`lv2→3: daemon fires 2 shards per volley`); new picks preview upcoming levels. pause build view shows `now:` current level effect + `next:` delta for every orb/passive. cursed cards still list only negatives; secret line still ???.
  - side effect to watch: qualitative levels are stronger than flat damage — auto-play sim initially lengthened (one run hit 420s at lv50); late escalation + xp tail (below) brought 12 seeded auto runs to median ~140s, range 118–253s, endings death×5/worldtree×3/nullify×4 (supernova forced-verified). imbalance is a feature per §balance; feel tuning is oz's phone call, tuning panel unchanged.
- **ultimates have staged animation/flair** (oz: nullify "just made the ø grow and everything go dark"): 4.8s sequences, **tap/space to skip after 0.8s**, reduced-motion = calmer variant (no tears/shake, slower pulls, capped glow), no full-screen flash/strobing, identity by glyph/shape/pattern not color alone. save/codex flow unchanged (codex records at sequence end or skip).
  - **nullify**: vortex rings + glyph rain spiral-collapse into ∅ while enemies/orbs are physically pulled in, screen-tear glitch slices, gradual void, core-dump lines type into the dark (`process exited with code 0`).
  - **world tree**: seeded branching roots climb the field, trunk rises through the firewall line, canopy of leaf shapes blooms, enemies entombed in wood-hatch boxes, 木 leaves fall.
  - **supernova**: charge collapse (rings/spokes fall into a point at the launcher, "critical mass"), then detonation shockwave rings + radial spokes throw the field outward, ember field rains, 🜂 over the crater.
  - sim: all three endings staged ~4.8s and recorded in codex, normal + reduced-motion; death still reachable in auto runs.
- sw cache bumped to `sigsegv-v3-round3`.
  - follow-up from sim: one auto run hit the 420s cap at lv50 (horde never caught up). added late escalation so it does: enemy hp ramp gains a quadratic term after 150s, enemy impact damage scales after 160s, and past 300s (overclock phase) both gain another linear multiplier so even broken builds eventually end. early game unchanged.
  - xp curve gained a quadratic tail (`6 + 3.6·lv + 0.12·lv²`) so lv40+ builds stop compounding every few seconds; early levels near-unchanged.

### round 4 (oz, 2026-12-18 evening): searing area, aoe tag system, holy/dark

- **aoe is a tag with a mode** (oz): `behavior:'aoe'` + `aoe:{mode,element}` in data; cards show `aoe:aura|pool|burst`. mode = where the area lives, element = what happens inside (`AOE_MODES`/`AOE_EFFECTS` in data.js): aura = traveling ring carried while fired, pool = zone left on hit/expire, burst = instant area on hit/death. element effects: fire burns/ignites, frost chills (backlog element), poison ticks, holy cleanses, dark curses, void deletes ticks, wood roots, shield wards. per-orb/per-passive variants are data, not new systems.
  - variant matrix backlog (examples, not built): frost+aura (chill ring), poison+pool (venom puddle), void+pool (deletion zone), dark+aura (curse ring — umbra is ghost+curse for now), holy+aura (cleanse ring), wood+pool (root thicket), shield+burst (ward nova), fire+burst orb (fireburst, still backlog).
- **searing area** (rare, pyro, oz's ad steal, clarified: ALL orbs get fire type + aoe aura, proximity hurts not just collision): lv1 r34 aura 6dps + ignite, orbs count as fire/burn source (provides burn → chain reaction/wildfire heart unlock without ember; collision element converts to fire + ignites) → lv2 r44, dps +50%, ignite up → lv3 pulse ×1.8 radius burst every 3s → lv4 r52, burning enemies in aura +35% aura dmg → lv5 nova pulse ×2.2 every 2.4s ignites everything touched, dps up → beyond radius/dps. visual: dashed ring at true radius + triangle glyphs on circumference, pulse thickens; converted orbs carry a triangle marker. aura tick once per enemy regardless of overlapping auras (coverage scales, dps doesn't stack per orb). tradeoff to know: fire conversion overrides collision element (venom loses poison armor-bypass, null shard loses void half-armor) while searing is owned.
- **napalm** (rare, pyro, fire+pool): fire orbs (or all orbs under searing) leave a burning pool where they expire: lv1 46px/2.5s/8dps → lv2 4s +50% → lv3 pools also on last hit → lv4 62px, ignite ×2 → lv5 pools chain-spark fresh pools → beyond dps/radius. zone render: hatched disc + element glyphs, shrinking ring = remaining life.
- **holy + dark elements** (oz approved): void = absence/deletes, dark = presence/corrupts, holy = order/light/purifies. holy↔dark mutual bonus ×1.5 (fire↔water pattern), void outside the wheel nullifies both (void→holy/dark ×1.3; dark→void ×0.75, holy→void ×1.3), same-element resists itself ×0.7, never immune. glyphs ☀ holy (sun shape with ray ticks) / ☾ dark (crescent), ✚ cleanse marker; pattern/glyph identity, palettes extended for all colorblind modes. enemy affinities roll holy/dark after 40s. families lumen ☀ / umbral ☾. element points + set bonuses include them: **dawn** (holy set: holy +40% vs dark/void, evolved cleanse strips curse/armor), **eclipse** (dark set: curse amp +6%/stack, evolved cap +12).
  - **halo** orb (uncommon, lumen, holy, aoe:burst): slow (1.9s), huge (r13), hit pulses 78px — strips affixes in pulse, bonus damage vs dark/void. twists: pulse +30% → bigger/+1 hit → 2 per fire → deep cleanse (curse stacks + armor).
  - **umbra** orb (rare, umbral, dark, ghost): passes through horde cursing what it touches; curse stacks +12% damage taken each. twists: cap +3 → 2 stacks/pass → 2 per fire → cap +6, cursed slow.
  - **absolution** passive (epic, lumen): kills repair firewall scaled by missing hp → +30% vs dark/cursed → overflow to armor → elite kills +12, rate up → kills pulse-cleanse nearby. ✚ rise from kills, ✚ along firewall.
  - **blood tithe** passive (epic, umbral): +10% damage per curse in your build, hits curse enemies, lifesteal into armor → curse amp 16%, cap +6 → lifesteal ×2, cursed deaths burst curse → +8%/curse, hits always curse → cap +12, cursed +25% from everything. ☾ orbit count = curses carried.
  - ultimates **rapture** (holy) / **eclipse** (dark): backlog only, not built.
- **caps are safety rails, not balance** (oz: "sometimes broken games are fun games"): curse cap 10 base, +3/umbra level (22 at lv5), +6/+12 blood tithe, +12 eclipse evolved — at 12–22%/stack that's +120% to +500% damage taken, deliberately stupid late. absolution repair budget 10 hp/s (16 at lv4+) with missing-hp scaling — sim: 200 instant kills in 10s healed 10→14.8hp, rail holds against literal unkillable, normal play won't feel it. searing aura dps doesn't stack per overlapping orb but radius/pulse/ignite all scale. if a cap prevents a fun broken build, raise it and note the number here.
- sim: aura damages+ignites non-colliding enemy, outside-aura untouched; chain reaction gated before / offerable after searing; curse caps 10/22 exact; halo strips affixes + pulse bonus vs dark; napalm pool ticks; offers fill 3 (500 rolls); holy/dark affinities spawn; auto runs with forced searing/halo+absolution/umbra+tithe/searing+napalm builds end in death 47–119s in the random-pick harness (harness picks worse than oz, treat as smoke test); all three endings reachable. sw cache `sigsegv-v5-searing-holydark`.

### round 5 (oz, 2026-12-18 evening): ultimates show, don't tell

- oz triggered nullify and, after the animation, text popped up explaining what it did. rule: **ending flow carries no explanatory prose** — no narrating what the ultimate did or means, anywhere (animation captions, end/score screen, ultimate card, codex). the animation is the explanation.
- removed: nullify dump line `nullify: level swallowed, player included`; supernova captions `critical mass` and `ember field: nothing left to chew`; crashdump `(win-state ×2)` parenthetical; ultimate card descriptions (all three `desc` fields deleted — card shows glyph/name/tags + `taking this ends the run.`); supernova banner shortened to `supernova armed`.
- what remains is diegetic only: glyph + one terse dump line per ending (`process exited with code 0` + `core dumped to /dev/null` / `root access granted` / `thermal shutdown`), `tap to skip ▸`, then end screen title (`∅ nullify — process exited with code 0` etc.) and crashdump fields (exit code / ending / time / level / kills / score / orbs / passives / elements / sets). codex endings line unchanged: glyph, name, trigger, count, dump line. death screen unchanged (`segmentation fault (core dumped)`, exit 139).
- verified headless: all three endings run to completion, codex increments each, canvas word capture contains only the lines above. sw cache `sigsegv-v6-show-dont-tell`.
- follow-up same evening (screenshot lv22, 3:33, kills 971, kernel panic, field mostly clear, enemies at bottom): oz kept taking damage from something unreadable; nullify offered every level after skipping; HUD text overlap (`daemon` label into firewall bar/families line).
  - **damage audit**: only two firewall damage sources exist in code — enemy barricade impact, and the **explosive affix (✸, 26 dmg) which damaged the firewall instantly from wherever the enemy died**, no impact marker, no source. that was the invisible damage: enemies dying at the bottom of a clear field still hit the firewall. no spitter projectiles, no poison/curse ticks to firewall, technical debt/anomalous curses deal no direct firewall damage, boss damages only by impact.
  - fix is attribution, not removal: explosive death launches visible **shrapnel** (dashed tracer + ✸ head + ✸ marker at death point) that flies to the firewall over 0.5s and damages on arrival. every firewall hit now records source glyph: impact point shows source glyph (affinity glyph for impacts, ✸ for shrapnel), floating `-N glyph` at the line, firewall bar label appends `-N glyph` for 1.6s and the bar gets a danger outline while flashing. armor-only loss counts in the number.
  - **ultimate offer throttling** (chosen ultimates generally): declining (picking another card, skip, or reroll) puts the ultimate on **4-level offer cooldown**; declining a second time converts it to an **armed button** (`∅ nullify armed — fire it`, like supernova) and it never occupies a pick slot again. state persists in save.
  - **HUD overlap**: launcher/firewall shifted down 20px (132/178); passive glyph labels are one icon row on a backing pill (∅ per daemon, no word stack climbing into the HUD); hud-sub is nowrap with ellipsis (set bonus truncates first), firewall label shortened (`⬡ 86/120 · armor 43`), phase label truncates.
  - verified forced states: explosive death at field bottom = fw unchanged + 1 shrapnel, after flight fw -26 with `✸` attribution + `-26 ✸` text; nullify decline → absent 4 levels (offers still fill 3) → returns → decline → armed button visible, absent from offers thereafter; all three endings still complete + codex; no-steer auto sim same shape pre/post (death ~35-44s both). sw cache `sigsegv-v7-attribution`.

### round 6 (oz, 2026-12-18 evening): straight down, off-center is a curse

- oz ruling: **balls shoot straight down.** steering moves launcher position only, never aim. baseline found in code and removed: ±0.16 rad (~±9°) random jitter per shot, up to ±0.3 rad (~±17°) angle from launcher velocity, and 0.14 rad/step multi-shot fan spread. multi-shots now fly parallel (x-offset only); daemon/echo/shower shots also straight down.
- **off-center variability is curse-only** (`aimDeviationDeg`, uniform ±N° per shot, stacks additively): anomalous `rm -rf /` themed pool gains `misaligned barrel — shots deviate ±12° off center` (rolled per offer, shown on card like other curses); cursed `technical debt` negatives gain `shots deviate ±3°/level` (±15° at lv5, shown in negatives list). both together = ±27°, deliberately stupid.
- visual: cursed launcher shows dashed deviation cone at true ±angle, barrel wobbles within it, `±N°` label under launcher. reduced motion keeps cone+label, drops wobble. not color/motion alone.
- verified headless: 200 baseline shots at max launcher velocity = exactly 0.0000° (vx=0, vy>0); multi-shot x 194/210/226 all 0°; techdebt lv3 = ±9° (2000 shots max 9.00°, sd 5.22 vs uniform 5.20); misaligned = ±12° (max 12.00°); stacked = 27°; no-steer auto sim death 31–33s (smoke shape unchanged). sw cache `sigsegv-v8-straight-down`.

### round 7 (oz, 2026-12-18 evening): anti-stall escalation

- oz's run: 14:55, lv54, 4507 kills — healing/armor regen outpaced horde damage; he was steering into damage to end his own run. rule: **do not nerf the player build; the horde answers compositionally.**
- past 8:00 (`horde adapts` phase, banner names the glyphs), ramp 0 at 8:00 → 1 at 12:00 (cap 1.5):
  - **⇓ armor-piercing** affix (rare, from 480s): 65% of impact damage bypasses armor entirely. impact attribution glyph ⇓.
  - **⊘ repair-suppressing** affix (epic, from 480s): impact suppresses all healing/armor gain by 45%→85% (ramp) for 6s, refresh on impact. all 15 gain sites route through `gainFw`/`gainArmor`. visible: floating `⊘ repair -N%`, firewall bar appends `⊘ repair -N% Ts`.
  - **⌫ armor-stripping** (epic, elite-only, from 480s; elites past 8:00 always carry it): impact strips 15 + 25×ramp armor before damage, floating `⌫ armor -N` attributed.
  - second affix roll ramps in past 8:00 (0% → 50% at 12:00); anti-stall affixes weighted ×(1+5×ramp) in affix rolls; impact damage gains another multiplier `1+(t-480)/240` past 8:00.
  - anti-stall enemies wear a dashed double ring + affix glyph — readable in grayscale, not color alone.
- before 8:00 nothing changes: affixes time-gated (`from:480`), impact formula identical, suppression impossible.
- sim (headless, harness picks/steers worse than oz): oz's exact build preset at 6:00 (pebble6/boomerang6/aegis5/halo5/siphon5, gc4/overclock10/tithe6/rooted8/absolution3) parked center breached at 10:34, steered-to-densest at 10:20 — dies on its own ~2.5 min after adaptation starts, no self-help. normal auto-pick run died 8:11 lv37 with zero anti-stall sightings before 480s. suppression uptime after 480s was low (0–4%) in sim — pierce + impact scaling carried the breach; suppression is the answer when absolution/vampire healing is the stall engine. sw cache `sigsegv-v9-anti-stall`.

### round 8 (oz, 2026-12-18 evening): ending-unlocked themes

- each ultimate ending permanently unlocks a theme: **nullify → void** (near-black, ∅ glyph field drifting, desaturated element colors, occasional screen-tear slice), **world tree → wood** (木 canopy framing across the top, root edge patterns down both sides, 木 leaf particles), **supernova → thermal** (ember rain of triangle embers, denser heat grid, 🜂 corner glyphs). default **glitch** unchanged.
- reskins, not palette swaps: canvas set-dressing (`drawThemeAmbient`, deterministic hash positions) + css vars per `body[data-theme]` + h1 treatment. colorblind palette still applies on top (void desaturation happens after palette; glyph/shape identity never touched). reduced motion: static ambient, no drift/tears/rain motion.
- unlock persists in codex (`codex.themes`, localStorage; prior endings count too). first reach: crashdump gains diegetic line `theme unlocked: void ∅`. codex gains themes section (locked = `???`). theme select on home (button row, locked = disabled `???`) and in settings (select, locked options disabled `???`). selecting a locked theme falls back to glitch.
- verified headless: fresh profile glitch-only; endRun(nullify) unlocks void only; fresh context with same localStorage keeps unlock; locked thermal selection falls back to glitch; render with void ambient ok. sw cache `sigsegv-v10-themes`.

### round 9 (oz, 2026-12-18 evening): taxonomy content wave

- elements 8 → 14: **frost ❄** (water with detail: chill/freeze), **earth 🜃**, **metal 金**, **lightning ⚡**, **air 🜁**, **chaos ✳** — each with own shape (snow/block/diamond/bolt/swirl/star), palette colors in all colorblind modes, full affinity matrix (wuxing: wood parts earth, earth dams frost, frost extinguishes fire, fire melts metal, metal chops wood; lightning beats frost/metal loses to earth; air disperses poison; void nullifies chaos; same-element 0.7, never immune). enemy affinities roll the new elements after 40s.
- families 8 → 11: **rime ❄**, **storm ⚡** (lightning/air), **terra 🜃** (earth/metal). set bonuses: **rime** (chill +40%, evolved freeze), **storm** (chain +1, evolved chain dmg +80%), **terra** (impact -15%, evolved armor regen 1.5/s) — glyphs along firewall like other sets.
- orbs 11 → 21: frostbite (chill), glacier (frost aura ring carried down), boulder (earth knockback), shrapnel (metal pierce+shred), tesla coil (lightning chain spark, visible ⚡ arcs), gust (air knockback), chaos orb (rolls element per hit, glyph above shows current roll, lv2 rolls twice keeps better), fireburst (exploding fire, burst+ignite, lv5 napalm pool), lodestone (magnet: drags enemies toward it, never upward to the firewall), sprout (splits into 2, lv5 3). all with qualitative twists lv2–5 shown on duplicate cards.
- passives 24 → 29: **fork()** twin cast (every 4th → 3rd → every cast +1 → +2), repulsion field (all orbs knockback), permafrost (requires chill), static charge (requires chain; sky bolt lv5), seismic (requires knockback; slam neighbors). prerequisites keep dead picks out; provides registered (chill/chain/knockback/shred/magnet/chaos).
- generic systems, data-driven: chill/frozen timers + ❄ markers, knockback shove, chain arcs (particle kind arc), shred, explode burst, split, magnet field, orb-carried aura tick. no invisible power/damage: arcs, rings, glyphs, floating labels.
- verified: 3000 offer rolls at run start — always 3 cards, 0 dead picks; forced new-content build sim (8 new orbs + fork/permafrost/static/seismic) arcs chaining (max 30 arc particles), rime/storm/terra/masterofnone sets evolved, render ok. magnet initially dragged horde upward — fixed to horizontal/downward pull only. sw cache `sigsegv-v11-content`.

### round 10 (oz, 2026-12-18 evening): taxonomy depth wave

- **triggers**: harvest (on-kill nova every 25→15 kills), backfire (on-breach blast at impact point), ascension (on-level light burst + armor), meditation (while-still damage/xp/cooldown), hex resonance (on-curse-stack pulse; requires curse source). all visible: rings, glyphs, counters.
- **scaling**: bloodlust (kills), the long game (run time, doubles past 10:00 at lv5), desperation (missing firewall hp), crowd control (enemy count), attunement (element points → status strength). cards state the scaling source; pause build view shows live current value (`now: +37% damage (412 kills)` etc., also for fortress/rainbow/monoculture/harvest/loaded dice/meditation).
- **chaos**: counts as every element at half points for set bonuses (chaos orb lv5 = 6 chaos pts → +3 to every other element), on top of rolling element per hit. explained on card + codex chaos section.
- **family verbs**: every family has a verb, stated in pause build view — kinetic momentum (damage scales with ball speed at hit, 0.7×–1.3×), pyro ignite, verdant root, void delete, aegis fortify, venom drain, lumen cleanse, umbral curse, rime chill, storm arc, terra slam.
- **rarity interaction**: loaded dice — skipping a pick sacrifices it: next offers guaranteed rare+, +3 pity, sacrifice stacks visible (⚄×N), stacks convert to damage/luck at higher levels. pity meter now always in HUD sub (`pity ◆◆◇`).
- passives 29 → 40. verified: 3000 offer rolls 0 short / 0 dead; chaos half-points exact; depth build sim (all 11 new passives lv3) triggers firing, dmgMul 5.49 by death at 2:09 in glass preset, pause+render ok. sw cache `sigsegv-v12-depth`.

### round 11 (oz, 2026-12-18 evening): bosses, enemy taxonomy, zero-day scaling, audio, meta, onboarding

- **bosses**: phase bosses at intervals with bespoke mechanics — captcha golem 2:20 (glyph runes), fork bomb 5:00 (spawns shamblers), kernel panic 8:00 (pierce+suppress affixes, anti-stall incarnate), memory leak 11:00 (regenerates and grows), **segfault prime mega-boss 25:00** (designed to end the run; killing it records universe-collapse unlock in codex, new game+ pinball stays backlog). named elites/rootkits unchanged.
- **enemy taxonomy**: new types mite/weaver (zigzag)/bulwark/leech; new affixes phased ◐ (periodic intangibility), banner-bearer ⚑ (speed aura), warded ⛨ (status immune), leeching ♥ (steals armor on impact), mirrored ⧉ (reflects big hits down). enemies carry a family mirroring player families by affinity, glyph shown beside affinity badge. anti-build answers stay compositional.
- **zero-day scaling**: payouts scale with run time + level (repair/armor/freeze/shower ×(1+t/240+lv/40)), slot widens, window lengthens, second slot past 8:00, windows come slightly more often late.
- **audio**: generative glitch audio via webaudio, no files — element-pitched hit blips, kill sweep, level arpeggio, ultimate dive, boss/boss-down/zero-day/breach cues, throttled. starts only after user gesture; volume + mute in settings; reduced-motion quiets it.
- **meta**: codex completion % with pip bar (endings+sets+themes+secret+universe collapse), best score/time per ending, daily seed run (mulberry32 over date hash; same offers/spawns for everyone that day), universe-collapse codex section.
- **onboarding**: first run only, diegetic banner hints sequence, tap skips, never again (localStorage).
- verified headless: boss schedule spawns all five at 141/301/481/661/1501s, mega kill records universeCollapse=1, daily seed offer sequence identical across two fresh contexts, hints armed first run, codex+render ok, audio guards absent AudioContext. sw cache `sigsegv-v13-bosses`.
- prod flip remains oz's call; preview only.

### round 12 (oz, 2026-12-18 22:37 CST): stale HUD + invisible-death audit

- oz screenshot 0:05 lv1: HUD showed previous run's `families ▽ ⚡ ☾ 4/4` + pity. root cause: families line was only ever un-hidden (≥2 families), never cleared on new run — DOM stale text, not state carryover (fresh run verified pebble-only, picks 0, pity 0). fixed: hide+clear below 2 families; pity meter only when pity>0 / sacrifice / loaded dice (reverses round-10 always-on).
- firewall bar at full hp was orange hatch = read as stuck damage flash. now calm teal hatch at rest, red hatch only while hit.
- invisible-death audit (all rounds): only two direct firewall damage calls (enemy impact, explosive shrapnel) — both attributed — but attribution could vanish: floating damage text dropped past 40 texts in late chaos; strip ⌫ / leech ♥ armor loss and curse fwMax/armorCap shrinkage (c-fw, blood pact) were unlogged; crashdump named no cause. fixes: firewall texts force past cap; `damageLog` records every hp/armor loss with glyph+source+time; crashdump `ending: firewall breached by ∅ kernel panic ⇓⊘ impact` + `last hits:` recap (last 3).
- phased ◐ now renders ghosted dashed ring + ◐ during intangible phase. splitter children spawn below firewall line. enemies parked exactly on the line (separation push) now impact instead of silently sticking.
- verified headless: fresh run families hidden/cleared, pity line empty; pierce/poison/strip/leech/death all logged; forced text survives cap; crashdump names killer + recap; stuck-at-line enemy damages firewall with attribution. sw cache `sigsegv-v14-attribution2`.

### round 13 (oz, 2026-12-18 22:41 CST): pity is an invisible stat

- oz ruling: pity should be an invisible stat — nothing directly mentions it; things that affect it carry text that suggests what it does.
- removed: HUD pity meter/pips (round-10/12), pause scaling note value. sacrifice stacks ⚄×N stay (the loaded-dice verb, not the stat).
- reworded suggestive: loaded dice "the house notices sacrifice" / "the house owes you" / "rerolling also loads the dice a little" / pause "the house is watching"; entropy "fortune turns a little kinder", lv3 "fortune turns twice as fast after a dry spell", lv5 "dry spells also feed the zero-day meter".
- mechanics unchanged: soft pity epic+ accumulation/reset, loaded dice +3 on skip / +1 reroll, entropy pityRate/pityFeedsZeroDay. internal variable names keep `pity`; grep of served js/html/css shows no user-visible "pity" string. sw cache `sigsegv-v15-dry-spell`.

### round 14 (oz, 2026-12-18 22:42 CST): rolling 30-second action replay

- oz: "support a rolling action replay of the last 30 seconds for debugging purposes. later on i kinda want to support full replays but this would be useful for debugging."
- honest shape: **snapshot ghost replay, not deterministic re-simulation.** engine rolls `Math.random()` at dozens of call sites (daily seed swaps the generator wholesale), so seed+inputs cannot re-simulate a normal run yet.
- recorder (`RP`, outside `G` so save/resume never carries it): seed/daily label + timestamped inputs (launcher samples 5hz change-only, picks, rerolls, skips, pause/resume) + events (firewall damage with source glyph, level-ups, bosses, endings) kept whole-run under hard caps (20k inputs / 6k events) — that stream is the future full-replay path — plus 10hz entity snapshots (enemies/balls/zones, compact normalized arrays with shape/affinity/affix glyphs/hp fraction) in a 30s ring (hard cap 400 frames).
- UI: `↺ replay last 30s` on pause + crashdump. viewer over the live canvas: play/pause, scrub bar, speed ×0.25–×4, timeline markers (damage source glyphs, ▲ level, ◆ pick, ☠ boss, click to seek), damage attribution flash at the firewall, ghost header (time/level/kills/fw/armor). reduced motion: viewer starts paused, scrub manually. esc closes back to pause/crashdump.
- export: `⇩ export json` (share sheet where available, else download) — versioned `rolling-30s-ghost` JSON with seed/daily, build, legend, inputs, events, frames. debug-report ready.
- full-run replay path (future): seed the RNG per run (mulberry32 like daily), then replay the recorded input/event stream through `update()`; export format already carries it. blockers: every `Math.random()` call site must route through the seeded generator, and frame dt must be fixed-step for bit-exactness.
- verified headless: 45s sim → 264 frames spanning 30.4s (level-up pauses excluded), inputs/events/picks/levels recorded, export ~165–204KB early game; synthetic late chaos (149 enemies/123 balls) snapshot 0.94ms ⇒ ~9.4ms/s at 10hz, export ~3.0MB worst case; viewer open/scrub/draw/close ok. sw cache `sigsegv-v16-replay`.

### round 15 (oz, 2026-12-18 22:43 CST): running session log + debug bundle

- structured whole-run event log (`SL`, outside `G` like the replay recorder): run-start (seed, build, settings, tuning), daily-seed, every offers-shown (options with rarity/kind/curses, ultimate offers), pick + resulting orb/passive level, reroll, skip, level-ups, set unlocks, elite/boss spawn+kills, zero-day open/payout, ultimate decline/armed/fire/pick, every firewall damage/armor event with source glyph + fw/armor after, anti-stall phase start (8:00), pause/resume, periodic summary every 30s (level/kills/fw/armor/enemies/full build), final summary + ending with cause.
- bounded: 8000-entry cap, oldest dropped with truncation counter surfaced in export header/note. perf: pushes only, no per-frame work beyond a 30s timer check.
- export on pause + crashdump: `session log .json`, `session log .log` (human-readable `[m:ss] type key=value`), `copy log` (clipboard), and **`⇩ debug bundle`** = replay JSON + session log in one file. share sheet where available, else download.
- verified headless: 146s sim to natural death, 110 entries covering run-start/offers/pick/orb+passive levels/reroll/skip/levelup/summary/zero-day/elite/boss-spawn/firewall-damage/final-summary/ending-with-cause; log JSON ~15.5KB, text ~12.7KB, bundle ~455KB with 288 replay frames. post-ending damage no longer logs. sw cache `sigsegv-v17-session-log`.

### round 16 (oz, 2026-12-19 15:30 CST): bursts and novas are not visible

- oz: "bursts aare not visibler", addendum "novas are not visible either" (supernova detonation, searing nova, any nova-named effect, same standard).
- root cause: aoe burst mode had **no ring visual at all**. `burst()` was only 12–20 tiny 4px sparks living 0.25–0.6s with fading alpha; the damage radius was never drawn; it was fully gated by reduced-motion and particles=0; and sparks silently dropped when the 420-particle cap filled in late chaos. harvest nova's card promised a 木 nova ring that did not exist; searing pulse/nova only thickened the aura ring. supernova's 🜂 glyph was near-black on its own glow, rings faded fast.
- fix: burst/nova rings are gameplay information, not particles. new `burstsFx` layer drawn **above enemies+balls**: expanding ring to the **true radius** (0.18s), hold to 0.42s, fade by 0.72s; double ring (solid element + dashed light inner) + element glyphs on circumference + center glyph (pattern/glyph identity, protanomaly-safe, no strobing). reduced motion: static full-radius ring, hold+fade, no expansion/rotation. particles setting never gates it. cap 48 fx.
- wired with true radii: halo burst, fireburst, chain reaction, wildfire pop, harvest nova (190), ascension nova, searing pulse/nova per orb, tithe burst, backfire, ward pulse, seismic slam, sky bolt.
- supernova: 4 shockwave rings (alternating element/light, thicker, slower fade), triangle shards on lead ring, white-hot core disc that holds, larger charge core, 🜂 glyph light fill + dark outline, stronger spokes. still no full-screen flash.
- aura/pool audit: pool outer ring now solid at true radius (was shrinking ring = radius misread) with inner dashed life ring, stronger fill, bold glyphs + center glyph. orb-carried aura gets fill + glyph circumference; searing aura alpha/fill raised.
- verified headless (canvas-recording harness): rings drawn at exact radii (halo 101, fireburst 81) under reduced-motion + particles=0 with sparks still gated; glyph counts; full-radius hold at 0.5s; expiry; fx cap 48; pool ring at true radius; supernova shockwave ring >200px + outlined glyph; sim smoke. sw cache `sigsegv-v18-bursts`.


## round 17 — backlog wave (2026-12-19, oz: backlog + prod)
- ultimates 3→11: rapture (holy inevitable), eclipse (dark armed), twilight (holy+dark combo, chosen, elements:{holy:5,dark:5}), absolute zero (frost inevitable), tectonic (earth armed), tempest (lightning+air chosen), heat death (chaos inevitable), the assay (metal armed). generic armed queue + inevitable progress; staged show-don't-tell sequences (split-field twilight, eclipse disc, rapture columns, frost lattice; generic ring/glyph staging for rest). themes dawn/eclipse/twilight unlock from rapture/eclipse/twilight.
- nine owed passive field visuals: overclock gear ring, fortress battlements, deep roots tendrils, photosynthesis sun/leaf motes, canopy arc, garbage collector sweep, blood pact droplet chain, rainbow prism arcs, monoculture glyph banner. shape/glyph/pattern, level-scaled.
- seeded RNG (mulberry32, state in G/save) + fixed-step 1/60 update + step-indexed inputs: replay export is seed+inputs deterministic full run; 30s snapshot ghost kept as fallback viewer. daily seed = pendingSeed, no Math.random swap. old saves: resume assigns fresh seed if absent (rngState in save going forward).
- palettes completed for frost/earth/metal/lightning/air/chaos.
- pinball new game+ stays backlog.

## round 18 — peg lattice events + missing-visuals pass + combo/power-ups (2026-12-19, oz)

- **peg lattice events** (oz: peg grid "not always there... flying in and out occasionally to add difficulty"): temporary formations — staggered rows / diamond / ring / diagonal-with-gaps — telegraphed 2.2s (ghost dashed outline + `incoming: peg lattice [pattern]` dump line + countdown label), fly in from sides (reduced motion: calm in place), hang 20–30s, fly out. balls bounce off pegs (reflection, speed kept). ◉ solid pegs (35%, double ring) vs ○ breakable (hp scales with run time, hp arc, break = xp). pegs charge on hit (⚡ pips); at 3 charge a peg zaps enemies within 105px (lightning, true-radius ring). first lattice ~80s, interval ~95–130s early → ~45–70s late. never during boss intro (6s window) or ultimate sequence. session log + replay events + ghost snapshot pegs.
- **missing-visuals pass** (audit: every `visual:` promise in data.js was unread by the engine and had drifted): zero-day slot ② drawn; inevitable-ultimate progress arcs + % around launcher (rapture/absolute zero/heat death/world tree, dashed approach ring); set field visuals dawn ☀/eclipse ☾ orbit/rime ❄/storm ⚡/terra 🜃 + master-of-none prism ring + wildfire 木🜂 on rooted-burning enemies; scaling passives field rows with tier pips + live % (bloodlust/long game/desperation/crowd/attunement) + harvest kill pips + loaded-dice ⚄ row; meditation concentric rings ungated from rooted; banner aura 110px dashed ring + label, warded double ring + status-wipe cue, regen ↻ ring, thorned spikes (affix now actually chips the firewall, attributed ✦), vampiric ♥ ring, swift speed lines; dawn/eclipse/twilight theme ambient (sun disc+rays / black disc+corona / split field ◐ seam); boss shapes distinct per boss (hexagon/star/diamond/droplet/ring + rings + glyph, fork ⑂ spawn cue, memory-leak ↻ regenerating, kernel-panic ⇓⊘); zero-day freeze frost field + timer; still-roots 130px ring, hex-resonance 76px pulse, repulsion spiral + air rings, permafrost cracks, static ⚡ motes + thicker arcs; echo ghost launcher(s) with countdown arc, fork() double ring, sudo # orbit, entropy ✦ motes; silent-economy attribution (execute/prism splash/cd-refund/gc overflow+elite armor/pact repair/canopy blast absorb) throttled per source; curse cues (⊘ no repair / ▼ xp / » horde faster) + technical-debt sickly palette wash scaling with level; weak items strengthened (status icons 6→9px, affix glyphs bold 14, family glyph 12, trail/pool/aura alpha up, magnet drag lines + label, chain arcs 0.18→0.34s thicker, vampire/absolution tether to launcher not motion-gated, umbra ☾ touch ring).
- **visual-promise drift guard**: `VISUAL_COVERAGE` registry in game.js maps every `visual:` promise (77) to a render site; `tools/check-visuals.js` fails if a promise lacks coverage or a site marker vanishes from render code.
- **combo counter** (oz addendum): kills refresh ~2.5s decay, lapse resets, breach (firewall hp actually lost) halves (max once/3s). ✳ ×N near launcher, size grows with combo, decay bar shrinks, threshold pips. ×10 +25% xp, ×25 +10% crit, ×50 cooldowns ×0.85, ×100 score ×2 + dump line. high combo raises power-up spawn rate + rarity odds. best combo in crashdump.
- **transient power-ups** (oz addendum): 18 types — common +dmg/+xp/cd/crit/repair-field; rare ×2 dmg/chain-on-hit/magnet/freeze/double-xp; epic pierce-all/no-cooldowns/split-on-bounce/firewall-invuln; anomalous (very rare) horde slow-mo/kills-explode/homing/combo-no-decay ~10s. delivery: token in bubble/shield — break shield first (crack stages at 66/33%, shield bar, hp scales with run time, rarity = shell thickness/dash pattern/pips ◆×1/3/5/7), then hit exposed core to collect. drifts up with horde; anomalous drifts faster to firewall, breach = lost + horde enraged 10s. active chips with countdown bars by launcher; same type refreshes, different stack, anomalous no self-stack. session log + replay events + ghost snapshot tokens/combo.
- verified headless (canvas-recording harness): patterns in bounds; peg telegraph→enter→hang→exit, bounce reflection, charge→zap, break→xp, boss-intro gate; render-everything scene asserts 30+ cue strings + banner ring r110; dawn/eclipse/twilight ambient; thorned chips firewall; combo count/thresholds/lapse/breach-halve; power-up spawn→shield-break→collect→active, anomalous breach enrage, combo/chip/token render strings + pips; daily-seed determinism (identical kills/level/hash twice); 105s god-mode longevity (peg + power-up events, combo best 37). check-visuals: 77 promises covered. sw cache `sigsegv-v21-peg-visuals-combo`.

## round 19 — repulsion true field + peg chain zap (2026-12-19, oz)

- oz: "the repulsion field thing works it makes sense but if it's a field it should affect everything that's within the area it expands to not just what it hits." verified: it was hit-only knockback with a spiral drawn around the launcher. fix: **true field** — continuous outward push on every enemy inside the true radius around the launcher (150px lv1 → 220px lv5), force falls off with distance ((1-d/R)^1.5), respects mass (size clamp, elite ×1.5, boss ×1.8). lv3 slows everything inside. on-hit knockback + lv5 splash still apply on top. render: one true-radius ring + outward chevrons + single expanding echo ring + `🜁 repulsion field` label (calm, no fill wash).
- oz addendum: peg charge zap should NOT send a field out — too many fields, overwhelming. peg zap is now **chain lightning**: peg → nearest enemy within 150px → chains to nearby enemies (4 jumps, 120px jump range, ×0.72 damage falloff per jump), jagged arcs, **no radius ring**. arc rendering now 3-segment jagged with deterministic offsets (was single midpoint + `rand()` in render).
- field audit (same bug class): searing aura, orb aura (glacier), pool zones, magnet drag, banner aura already affected everything in radius — verified in code. fixed area/visual mismatches: ward pulse, still-roots dps, harvest nova were horizontal bands wider than their drawn rings → now true radial checks matching the ring. desperation shove kept as line band but now attributed (`🜂 desperation shove`). magnet power-up field (90px around every orb) was invisible → ring + drag lines drawn like lodestone.
- field visual density calmed (oz: overwhelming): searing aura fill 0.20→0.07 / ring alpha 0.68→0.42 / glyphs 6→4 per orb; orb aura fill 0.22→0.10; burst/nova fill 0.20→0.11, ring 4.5→3.5px, circumference glyphs capped 8; banner aura ring alpha 0.65. true-radius info kept everywhere.
- verified headless (vm harness, 18 asserts): enemy inside radius pushed outward with zero ball hits (dy 17px/1s at d=100), outside unaffected, elite brute pushed ~half of small enemy, falloff center ≫ edge, lv3 slow, render ring at exact 150 + label; peg chain 4 jumps with falloff, far enemies untouched, zero burst rings spawned, no-target = no arcs; ward+roots center damaged / corner outside rings untouched; 60s sim smoke. check-visuals 77/77. sw cache `sigsegv-v22-repulsion-field`.

## round 20 — circle packages a→b→c + searing split (2026-12-19, oz)

- oz: "a bunch of things make a bunch of circles" — audit found three multipliers: per-ball rings, one generic double-ring burst reused for ~20 events (several not area effects at all), concentric launcher stack. packages sequenced honesty → density → theme, batched in one commit.
- **a honesty**: lying burst rings removed — prism splash, hex tick, repulsion on-hit, fork-bomb spawn, power-up collect/shield-break, canopy absorb, peg break now `glyphPop` (glyph + short spokes at the point, no radius ring). pops are information, never particle/motion gated.
- **b density**: magnet ring → drag lines + inward chevrons at true edge; umbra ring → ☾ glyphs; launcher diet (summoning single ring, fork() ⑂ glyph pair, overclock gear ticks no circle, meditation one ring + ☀ pips; inevitable-ult arcs + repulsion ring stay — they carry information; repulsion echo ring dropped); enemy status rings → badges/arcs (armor plating arc segments count=armor, phased ghost alpha + ◐, anti-stall ⇓⊘ badge, regen ↻ + heal ticks, vampiric ♥ badge, warded keeps one ring, boss one ring / mega two); pools drop inner life ring (glyph count = remaining life); rainbow arcs → element glyph row along firewall; firewall-centered pulses (harvest/ascension/ward/still-roots) → downward arc segment only; glacier aura → ❄ edge ticks no fill; halo → ✚ spokes to true radius; power-up bubble outer echo dropped, exposed core single ring + inward chevrons.
- **c theme**: hex resonance arcs ☾-to-☾ tethers to enemies actually hit; backfire is a downward retaliation **cone** (visual fan + conical check, half-angle ~55°, reach = backfireRadius); chain reaction + wildfire pop fire tethers arc to neighbors actually ignited; seismic radial crack-line fissures + 🜃 glyphs. burst fx kinds: ring (true circular area only) / arc / spokes / cone / cracks.
- **searing split** (oz: all-balls aura is overpowered early, should be later/higher rarity): new rare orb **searing orb** — single orb type carrying aura+pulse (40px, lv2 50px, lv4 pulse ×1.9, lv5 nova ignite), fire, burn source. **searing area** rare → **epic**, prerequisite burn source (searing orb/ember/fireburst), generalizes aura to every orb, fire-conversion tradeoff stays. aura render per oz: faint true-radius ring (area is honest) + flame ticks at cardinal points; pulse ring stronger. save migration: resumes owning old searing area keep it and gain searing orb lv1.
- verified headless (vm harness, 27 asserts): searing orb aura damages nearby / pebble doesn't / far untouched; searing area generalizes to pebble; requires gate unmet→met; migration grants orb + keeps passive; prism/hex-tick pops with zero rings; backfire cone hits below / misses far side / kind=cone; chain reaction ignites neighbor + fire tether arc + no ring; all-on render (badges, pools, all 5 burst kinds, pops, fork pair) + reduced-motion render; 90s sim smoke. check-visuals 78/78 (searing orb promise added). sw cache `sigsegv-v23-circles-searing`.

## round 21 — shrapnel volley + replay resim + seed traits (2026-12-19, oz)
- **shrapnel forensics** (oz bundle seed 2338250099, 138s, resumed run, pebble/gust/chaos): explosive-affix shrapnel fired 3× for −25.5 each (1:54, 2:02, 2:17), third was the killing blow — oz never saw it. root cause: one 18px ✸ glyph, 0.5s flight, amid 27–51 enemies + 11–16 balls, no warning/target; ghost frames didn't record shrapnel at all, so the replay couldn't show it either. fix: **volley** — 5 shards staggered arcs (main carries damage), trails, big outlined ✸ heads drawn above enemies/balls, target chevrons + `✸ -N` on the firewall from spawn, `✸ shrapnel incoming -N` warning text, flight 0.75–1.25s scaled by distance, glyph-pop on launch/arrival, `shrapnel-spawn` session-log + replay event, ghost frames include shrapnel. information, never particle/motion gated, cap-safe.
- **replay resim** (oz: "replays should be resims if possible... knowing the state of the seed at any given moment"): viewer re-simulates through the real `update()`. recorder now captures **checkpoints** (full state incl. rngState, ~every 10s + step-0/resume anchor), **per-step launcher stream** (raw x/vx at step boundary — rounding drifted bounces by 1px and broke hash equality), pick/reroll/skip/ultimate/pause inputs step-indexed, field size + tuning. scrub = restore nearest checkpoint ≤ target, step forward; play/pause/speed/markers as before; hash shown in viewer. determinism leaks plugged: sfx/render/particle rng no longer consume the gameplay stream, zero-day shower setTimeout → in-sim queue, keyboard polling inside fixed step. **import** replay/bundle file from home or viewer; old exports (resumed, no checkpoints — like oz's bundle) fall back to ghost with honest label. verified headless: scripted 95s seeded run (8 picks, 2 rerolls, 1 skip) → export → resim final hash identical (`18d4e614`), build/kills/level identical, scrub back/forward stable, live state restored on close, old bundle imports as ghost. 17/17 asserts.
- **seed select/share + traits** (oz: "selecting a specific seed... seeds did more than influence enemies"): home seed input (number or word, words hash), seeded-run button, share button (navigator.share/clipboard, `?seed=` url prefills + traits preview), crashdump + pause + session log show seed + traits. **seed traits** deterministic from seed hash without consuming run rng: palette hue drift ±12°, glyph variant set (standard/rune/sigil, field render), background pattern (grid/dots/hatch/rings), enemy gait (steady/wobbly/drifting/jitter), peg pattern bias, power-up flavor (rate/rarity). cosmetic + light behavioral, no balance break; daily seed unchanged and gets traits too. sw cache `sigsegv-v24-shrapnel-resim-seeds`.

## round 22 — design discussion, not yet authorized (2026-12-19 ~19:43–19:47 CST, oz)

discussion only; nothing below is built or queued. oz's open call: evolution trait picks first, or fusions first. xp-orb shape below was riffed and refined by oz but not given a build yes.

- **xp orbs** (oz): defeated enemies drop xp orbs; collecting is manual — run finger over them. steering finger gains a second job: every xp sweep is aim not being done, leveling pace becomes a skill. shape riffed: orbs drift down-field, expire ~12s with blink warning, generous touch radius, elites/bosses drop big orbs, fly-to-bar feedback on collect. finger occlusion on phone is the named risk.
- **orb budget** (oz): cap max orbs on screen (~60 riffed); past budget, new drops merge into existing orbs and multiply their value instead of adding more — hectic has a ceiling, value never lost, merged orb grows with tier pips. more-on-screen vs worth-more resolved toward worth-more past the cap.
- **garbage collector rework** (oz): gc progressively auto-collects xp as it levels — partial attraction/sweep early, full sweep at max level; sweep speed also rises with level; keeps its xp boost (value multiplier, not more drops). riffed ladder under lv5 cap: 20/40/60/80/100% sweep collect. oz's framing: he played it, saw what gc did, and the automation fantasy suggested itself.
- **magnet** (oz): separate magnet power-up/passive with a magnet radius stat — orbs inside radius stream to the finger instead of requiring direct contact; radius shown honestly (dashed ring at touch point).
- **lv5 cap grammar** (oz): level five is the cap for most things that have a cap — good balance, qualitative steps per level. cap raise comes with the full ~20-minute version (riffed: lv6–8 as meta unlock gated behind endings/codex). anomalous breaking cap stays the exception.
- **evolutions** (oz): multi-tiered — at an evolution level (riffed lv3 and lv5), pick 1 of 3 traits that power the orb/passive up decently and qualitatively; each tier another pick, builds diverge. duplicates become exciting instead of arithmetic.
- **fusions** (oz): specific authored recipes → special orbs (riffed examples: searing + glacier = thermal shock, halo + umbra = twilight, tesla + lodestone = railgun; recipe hinted in codex once one ingredient owned, `???` before; fusion consumes both slots, frees one). generic fusion fallback: any two orbs combine and stack both effects (riffed: both lv3+, element dominant/hybrid, result rarity = higher ingredient +1, offered as special card when eligible, never forced).

## round 23 — enemy collision prototype (2026-12-19, oz)

oz, from pachinko rpg observation: individual enemies can't overlap, so they form walls and pushing one has downstream effects on the ones behind; physical space might make a different game. oz picked prototype toggle first for same-seed A/B.

- **soft separation solver**: spatial hash (single-cell insertion, neighbor range widens for boss radii), candidate pairs with near-contact margin, 3 inverse-mass projection iterations per fixed step with early exit when settled. mass from radius², elite ×1.8, boss ×3 — mites yield, brutes/bosses barely move. firewall line + side walls + spawn floor as constraints.
- **walls + front-row chewing**: packed horde forms a surface; only the front row reaches the firewall and impacts, mass behind is held off the line by separation. gaps carved are lanes.
- **knockback propagation**: kbVy transfers through contact mass-scaled, so barricade shoves and knockback chain row to row instead of stopping at the front body.
- **toggle**: tuning panel checkbox `enemy collision (prototype)`, **default on** so the prototype is felt immediately; off restores legacy overlap path verbatim (verified: scripted 45s seed run hash identical to pre-prototype code). mid-run flip is a step-indexed replay input; pre-prototype replay exports (no key) resim with collision off.
- **determinism/perf**: no rng in solver, pair order deterministic, fixed-step only; resim hash stable across repeat runs. 320 packed enemies: 0.30ms/step headless main-realm node (vm-context harness reads ~5ms from cross-realm deopt, not representative). spawn cap stays 140 in game.
- owed: oz phone verdict — wall feel, push chains, density/perf late, whether prototype becomes default grammar or stays toggle.

## round 24 — xp orbs + magnet + gc sweep (2026-12-19, oz build-all)

- **xp orbs**: kills drop physical xp orbs (diamond ✦, tier pips, elite/boss big orbs with dashed ring). drift + sway, expire ~12s with blink + shrinking expiry ring, uncollected xp lost. finger/touch sweep collects at generous radius (46px base), mouse hover too; fly-to-bar stream, xp lands on arrival. collecting extends combo decay +0.12s per orb.
- **orb budget**: cap 60 on screen; overflow merges into nearest orb, value adds, tier pips (log2) + radius grow, age refreshed — hectic ceiling, value never lost.
- **magnet**: new rare passive `attractor` (magnet radius 80→260px by level, collect radius up at lv2/4) + existing magnet power-up also pulls xp orbs (150px). faint dashed ring + 金 label at finger — honest area.
- **garbage collector rework**: sweep line is real now — crosses field collecting 20/40/60/80/100% of xp orbs it passes (lv1–5), period 7.25s→3.45s, swept xp value multiplier at lv4/5, % label on line. existing xpMul/elite-armor/overflow/reroll beats kept.
- **resim**: pointer position/active step-recorded in launcher stream (old samples without pointer still parse); xp orbs/flyers in checkpoint state.

## round 25 — lv5 cap grammar (2026-12-19, oz build-all)

audit: orbs and most passives were uncapped (only cursed maxLevel 5 + duck 4 enforced); `levels[]` arrays already 5 deep with `beyond:` text. now `levelCapFor()`: default cap 5 for orbs + passives, cursed stays 5, secret duck 4, owning an anomalous breaks the cap (beyond levels reachable again). offer pool excludes capped duplicates; pause shows `MAX lv5 (cap)` instead of a next delta. old saves above cap keep their levels, just stop being offered. future: cap raise lv6–8 as meta unlock with the full ~20-minute version.

## round 26 — evolution traits (2026-12-19, oz build-all)

at lv3 and lv5 an orb/passive evolves: pick 1 of 3 traits, no skip/reroll. data-driven `TRAITS` pools — generic orb (heavy/rapid/wide/potent/swift, tier2 twin/colossal/relentless), generic stat (might/haste/fortune/warding, tier2 deadeye/overdrive), element-authored (kindled, deep freeze, stormheart, hexdeep, dawnkeeper, deep anchor, null touch, seismic heart, venomous), per-id authored (meteor pebble, compactor gc, event horizon attractor, echo chamber). orb traits fold into `orbLevelMods`; stat traits apply in `rebuildStats`. pause + duplicate cards show traits/evolution incoming. step-indexed `evo` replay input; session-logged offers/picks.

## round 27 — fusions (2026-12-19, oz build-all)

authored recipes (8): thermal shock (searing+glacier), twilight orb (halo+umbra), railgun (tesla+lodestone), magma stone (ember+boulder), venom fang (venom+siphon), storm seed (gust+sprout), null bloom (nullshard+seed), dawn ward (aegis+halo) — named special orbs with bonus fields, codex `??? + ???` hints (parent named once owned), completion denominator includes them. generic fusion: any two lv3+ orbs, effects stack (`effects[]` union, hit dispatch via `hasEffect`), hybrid element (points split both, second glyph orbits ball), behavior by priority, numeric fields union. fusion card appears as extra offer when eligible (authored first, ~60% of rolls), consumes both parents, frees a slot, result level = higher parent, rarity = higher +1, evolution traits carry over. dynamic defs in `G.customOrbs` (plain data, snapshot/save/replay safe, `fusion` pick input).

## round 28 — offer screen layout (2026-12-19, oz phone screenshot)

level-up screen was centered flex: 3 tall cards exceeded the phone viewport and overflow clipped header off top + skip off bottom, no scroll. now header pinned top, reroll/skip pinned bottom (safe-area insets), cards scroll between; cards compacted (13px/16px name, tighter tags). levels text lists every future level (was `→ …` truncated). rarity pips filled-only = tier (filled+empty totaling 6 read as six diamonds, understated the 7/8 ladder). evolution + fusion cards share the same screen/structure. guard: `tools/check-offer-layout.js`.

## round 29 — audit polish (2026-12-19, sigsegv round 27 audit gaps)

polish/bugfix pass, no new features, no balance change beyond making existing promises true. (1) attractor pull-speed is real: `magnetPull` stat ×1/1.15/1.45/1.7/2 by level (+0.15 beyond cap), card text states it per level, pause shows radius/pull/collect live; gc pause line likewise. (2) xp orbs render above enemies+balls, below particles/attribution texts, with dark backing diamond + outline + ✦ + tier pips (shape/count, protanomaly-safe). (3) expiry blink gated by reduced motion: steady thicker shrinking ring + ▮▮▯ countdown pips, no blink. (4) xp multipliers lock at collect: `xpMultiplierNow(source)` (xpMul, tuning rate, combo ×1.25, xp/xp2 power-ups, gc swept value) evaluated in `collectXpOrb`, flyer carries locked value; pre-fix checkpoint flyers keep arrival math. (5) resumed elites keep ×6 xp (and ×1.6 dmg): save persists xp/dmg, old saves re-derive elite multipliers on load. (6) `stateHash` covers xp totals/orbs/flyers/gc sweep; ghost frames carry xp/xpNext/xpOrbs/xpFlyers and the ghost viewer draws them above the horde; old exports import and label `xp unrecorded (old export)`. (7) duplicate anomalous card is truthful: curses are the first-take price (lv1 text), so duplicates show curses already borne + "no new curse" instead of a re-rolled price never applied (roll still drawn/discarded to keep the rng/resim stream aligned; borne flag survives checkpoint snapshot/restore). guard: `tools/test-audit.js` (26 asserts incl. export→resim→finalHash equality and scripted seeded hash equality).

## round 30 — fusion parents consumed everywhere (2026-12-19, oz screenshot)

pebble+umbra generic fusion left parent discs in the cooldown shelf: parents were deleted from loadout but re-offered as fresh lv1 orbs (slot freed), and the fused disc wore the dominant parent's glyph, indistinguishable from umbra. Ball x Pit rule now: `G.fusedParents` consumed set — parents never re-offered, in-flight parent balls convert to the fused orb, offline curse retargets, old saves purge re-picked parents on resume. shelf: fused orb is one split disc, both element halves + both glyphs + ⬢ marker; pause names parents as consumed. guard: `tools/test-fusion.js` (generic + authored + resume).

## round 31 — xp drift-to-you + Ball x Pit fusion bubble (2026-12-19, oz)

oz: xp sweeping was annoying; drift-to-you was the concession he was imagining. fusion handling should take Ball x Pit inspiration: not offered at level-ups — a collectible power-up gives random level-ups across the build or lets you fuse two max-level orbs. re-fusion approved ("sure").

- **xp drift-to-you**: orbs home toward finger (touching) or launcher (not touching), speed accelerating with age (12px/s → 175 cap), baseline magnet radius 110px for everyone (attractor/power-up widen), collect radius 46→58, expiry 12s→20s (warning ring last 4s). sweeping still collects faster; gc sweep unchanged. no rng in drift (resim-safe).
- **fusion bubble**: fusion card removed from level-up offers entirely. rare shielded bubble (epic shell, first ~75s, then every 75–115s) → choice screen: **random level-ups ×N** (N=2–6, scales with time/build size, caps respected, evolutions queue and trigger) or **fuse two lv5 orbs** (pick pair in two steps; authored recipes named in the picker; disabled with explanation when no pair eligible).
- **lv5 gate**: eligible fusions are max-level pairs only (was lv3+). **re-fusion**: fused orb at lv5 fuses again — leaf parents + elements accumulate (triple hybrid), element points split across all accumulated elements, shelf disc splits N ways with a glyph per element, ball orbit glyphs stack. parents consumed, never re-offered (round 30 rule holds).
- **log/replay**: `fusion-choice` step-indexed input (levelups | fuse+parents), session-log offer/levelups/fusion entries, checkpoint snapshot carries choice state; random level-ups draw run rng so resim reproduces.
- verified headless: `tools/test-xp-fusion-bubble.js` 25/25 (drift collect untouched + acceleration, sweep, expiry, 300 rolls zero fusion cards, lv5 gate, bubble spawn→choice→authored fuse, random level-ups, triple re-fusion, checkpoint determinism); fusion/audit/visuals/offer-layout guards still green. sw cache `sigsegv-v33-xp-drift-fusion-bubble`.
- owed: oz phone verdict — xp friction now, fusion bubble cadence, level-up count feel.

## round 32 — mode roadmap + honest nuke save (2026-12-19, oz)

design discussion filed; mode select NOT built yet (pool/pinball unbuilt — a lock-in screen now would trap players in pachinko with no unlock path). nuke save built (below).

### game modes

same build grammar everywhere (orbs, passives, elements, families, fusions, evolutions); each mode changes the verb.

- **named starting three** (mode select at first launch): **pachinko** (current game — steer launcher, auto-fire stream, horde climbs the firewall), **pool** (move economy: turn-based shots, aim/power/strike one volley per move within a per-rack move budget (round 35: no firewall in pool; spin is roadmap); currency from kills/combos/pockets; **shop between racks** buys power-ups/orbs/passives/rerolls; in-round level-ups mostly passives), **pinball** (flippers, plunger launcher, horde as playfield targets, drain = breach).
- **first pick locks**: you know the other two exist — visible on the select screen — but you're stuck in your chosen mode until you unlock another one. after the first unlock, jump between unlocked modes at will.
- **extra modes are secret but advertised**: tower (place orbs as turrets, horde pathfinds), draft (auto-battler, build between waves), bastion (you are the central tower, upgrade it, last as long as you can), boss rush (phase bosses back to back), breakout (paddle at bottom, balls bounce up into enemy bricks — pachinko inverted, ball x pit vein), arena survivor (move freely, orbs orbit/fire, horde from all sides), deckbuilder (hand of orb cards, energy per turn, play to fire). on the mode select screen they appear as `???` mystery slots — visible, non-selectable — so players know there's more without knowing what. unlock via beating segfault prime / achievements; named starting modes likewise unlock through play.
- **incremental is the final unlock** (oz, 2026-12-19): the last mystery slot, after segfault prime. the reveal — that's what the whole game has actually been: every mode has been earning currency for the incremental the whole time, an idle megaplex wearing other games as departments. each mode is a department generating currency based on best runs/builds there (pachinko kills, pool racks, pinball scores, …). idle upgrades buy automation/meta for the other modes (auto-collect xp in pachinko, aim assists, pool shop discounts, …); playing modes raises department output, idle buys meta power. prestige = universe collapse (already an ending). endgame loop closes the game on itself.
- **secret modifiers** (duck, null, mirror, combo): cheats/easter eggs that layer on top of any mode, fully secret — no indicators anywhere.
- **nuke save is the unofficial respec**: local save, player's machine, can't prevent it and shouldn't try. honest button in settings (built round 32) instead of a workaround.

### nuke save (built)

settings → `nuke save`: two-step inline confirm, clears every `sigsegv.*` localStorage key (save, codex, settings, tuning, hints), shows a crashdump joke (`segmentation fault (core dumped)` / `core dumped to /dev/null` / exit 139), then reloads to a fresh state. no server state exists to clear.

## round 33 — pool mode prototype (2026-12-19, oz)

oz: "POOL PROTOTYPE." Ultrapool is the reference implementation for pool mechanics **feel**, not structure to copy (oz correction same night): borrow aim lines, pocket magnetism, rack placement, cocktail fusion halves; do **not** import score-target / fixed 10-round / surplus-triangular structure. sigsegv structure stays.

- **entry**: home `⬢ pool (prototype)` button beside pachinko start. no mode-select lock-in yet — pachinko players untouched, first-pick commitment waits for pinball + unlock grammar.
- **move economy**: turn-based shots. pick a deck orb, drag to aim (generous dashed aim line + ghost contact + deflection line + target value), power + spin/english sliders (spin = strike offset, curves the ball and kicks off rails, decays as it rolls), strike = one orb volley (count from orb level mods). balls bounce horde balls, rails, and pegs; pegs charge → chain zap, breakable pegs pay.
- **horde advances one step per move** toward the firewall rail after the shot settles (status ticks resolve between moves). breach damages firewall (armor eats first); firewall at zero ends the run with a pool crashdump. endless escalating racks: triangular rack 10 → 15 → 21 balls, hp/value scale, **boss rack every 5** (named boss ball + ring of adds).
- **pockets + kills both pay** (oz): 6 pockets, corners ×2, sides ×3, magnetism radius drawn dashed. pocketing a horde ball kills it and pays value × pocket multiplier × combo × rack-placement chain bonus; defeating by damage pays flat value; cue ball pocket pays too. score is a record, never a target. combo counts pockets/kills/cue pockets within the rack run.
- **rack placement matters**: deck order adjacency synergizes (same family +8%, same element +5%, different-element neighbor +3%; chips show `adj ×N`, shop click moves a chip left to reorder); back rack rows pay more; same-affinity neighbors still standing add a chain bonus.
- **shop between racks** (clear rack → shop): buy balls for the rack/deck (new or level-up, deck cap 8), snack passives, next-rack power-ups (hot chalk / pocket magnet+ / english wax / split cue / greedy felt), firewall repair, armor plate, reroll escalating, **cocktail fusion** service ¤18 — fuse two deck balls, both effects kept, each component level halved separately (lv5+lv3 → lv3+lv2 halves), deck slot freed. clear bonus + fewer-shots bonus pay into the shop.
- **in-round xp level-ups are snacks**: kills/pockets grant xp; level-up pick-1-of-3 passives only (prerequisites/caps/curses honored), reroll, skip → +¤8. evolutions at lv3/lv5 work in pool from snacks and shop buys.
- **reuse**: same data/orbs/elements/families/affinities, seeded rng (seed input honored), session log (`pool-*` entries: start/rack/shot/defeat/pay/breach/shop/buy/cocktail/end), replay inputs for shots/buys/cocktail. pool state never writes the pachinko save; no pool resume in prototype.
- verified headless: `tools/test-pool.js` 33/33 (rack layout, determinism, strike/settle/advance, pocket-kill pays multiplied, damage-kill pays, magnetism, cue pocket pays, clear→shop→buy→escalate, boss rack 5, cocktail halves, adjacency reorder, snack xp); visuals/offer-layout/fusion/xp-bubble/audit guards still green. naive auto-aim sim clears rack 1 in 9 shots. sw cache `sigsegv-v35-pool-prototype`.
- owed: oz phone verdict — aim/spin feel, pocket magnetism generosity, shot pacing, currency rates, shop prices, boss rack.

## round 34 — home declutter + pool cue (2026-12-21, oz)

- **home decluttered**: initial load was super crowded. core surface only — title, tag, resume (when present), pachinko + pool mode buttons, daily/codex/accessibility row, best. plumbing behind expandables: how to play, seeds + replays, themes. mobile-first, scrolls, capped 420px, no horizontal overflow at 390px.
- **pool ultrapool aiming**: press down superimposes the cue stick behind the cue ball; drag back pulls the cue back (tip gap + power % scale with pull); release strikes; drag back close to the press point (under 30px pull) shows `release to cancel` and cancels with no move spent. power slider removed — drag is power. spin slider stays, shown as %.
- **cue ball persists**: remains where it lands between shots; next shot struck from there. only a pocketed cue (scratch, labeled) or a fresh rack re-spots it at the head spot. spent cue (hits exhausted) keeps rolling without damage instead of vanishing.
- **percentages not decimals in ui**: adjacency/damage/cooldown/pull/swept-xp/tuning multipliers and card text read as % (e.g. adj 123%), never ×1.23.
- verified headless: `tools/test-pool.js` 49/49 (drag cancel/fire/power %, cue persistence + next-shot origin, scratch re-spot, pct formatting, home expandables/order/width, power slider gone); other guards green.
- owed: oz phone verdict — home feel, cue pull/cancel feel, cue-position strategy.

## round 35 — pool continuous cue, no bottom bar, spin roadmap, moves/lives, translations (2026-12-21, oz)

- **no bottom bar**: the pool control bar obscured most of the play. replaced with a slim collapsible top strip under the main hud (status chip + scrolling compact deck chips + orb/strike/home/collapse edge buttons). table runs to the bottom edge; field fully visible. mobile-first, no horizontal overflow.
- **strike while moving (ultrapool)**: aim+rolling are one continuous `play` phase. press/drag/release works while balls roll; the preview line + cue stick track the moving cue ball every frame; strike impulse adds to the cue's existing velocity. keyboard aim/strike likewise anytime.
- **no snapping**: cue and volley/split balls lay exactly where they stop, continuous positions persist between strikes; spent balls no longer vanish. only scratch (pocketed cue) or a fresh rack/retry re-spots the cue. horde teleport-advance removed with the firewall (below).
- **spin removed, roadmap only**: spin slider, q/e keys, curve physics, rail kick, and the english-wax shop buff are gone (bank chalk replaces it: bank shots score double). future spin design (oz): pull the cue back, then push it forward — the push path determines spin. core pool gameplay first, seasoning later.
- **no firewall in pool; move economy is the goal**: defeat every foe within the rack's move budget (`7 + ceil(foes×55%) + 4 on boss racks + translation bonus`; rack 1 = 13 moves). each strike spends a move; status ticks (burn/venom/slow) resolve per move spent. out of moves with foes left once the table calms = lose a life (3 lives) and retry the rack (foes/pegs reset, moves refill, currency/xp/deck kept, rack score resets); out of lives ends the run. shop services translated: firewall repair -> extra life, armor plate -> +2 moves next rack. moves/lives on the top rail + hud bar; no firewall text anywhere in pool.
- **foe mass / momentum**: foes were mass 1.35 vs cue 1.0 — head-on the cue kept ~-10% speed (rebound, ~99% of KE gone): a wall, not a pool ball. now `POOL_MASS = { ball:1, foe:0.5, elite:0.95, boss:2.4 }`: cue keeps ~36% head-on, a normal foe launches at ~128% of cue speed, elites ~cue mass, boss still heavy. verified in tests: head-on + angled collisions dissipate energy, never create it.
- **per-mode translation table**: `MODE_TRANSLATIONS` in data.js (+ `modeTranslation(mode,id)`); pachinko = identity as authored, unchanged. every orb (22) and passive (41) has a pool entry with status native/translated/partial/gap; anomalous/cursed/duck in `special`. defaults: firewall -> moves/lives, armor gain -> fractional currency, armor cap/block -> +moves/rack, cooldown -> strike speed, launcher -> cue ball, xp orbs -> direct xp + pocket magnetism, breach -> rack fail/retry, periodic timers -> every-Nth-strike. implemented translations include aegis/siphon/fang/absolution (currency), plating/canopy/rooted/bloodpact (moves), overclock (strike speed), echo/daemon (Nth-strike balls), attractor (pocket magnetism), repulsion (field around cue), thorns/backfire (retry pre-damage), desperation (missing-moves fraction via fw mirror shim). pool shop/snack cards show the translation line when not native.
- **documented gaps** (status gap/partial in the table, not hidden): chain reaction, searing area, napalm zones, checksum, fork twin-cast, permafrost, harvest, ascension, meditation stillness, hex resonance, duck line; partials include aura rings (glacier/searing/halo pulse), wildfire spread, deep-roots multiplier, fortress held-armor, gc sweep, loaded dice, attunement status multiplier, seismic/static multipliers, photosynthesis/canopy regrow, blood-tithe contagion, rmrf/techdebt curse audit.
- verified headless: `tools/test-pool.js` 76/76 (top-strip/no-bottom-bar, spin gone, strike-while-moving + preview tracking, no-snap positions over 2s, moves fail/retry/lives-end, mass/energy, translation coverage + plating/bloodpact move math); visuals 79/79, offer-layout, fusion 14/14, xp-fusion-bubble 25/25, audit 26/26 green. naive auto-aim sim clears rack 1 in 6–9 of 13 moves across 5 seeds (currency runs hot, ~¤190–260/rack vs ~¤20 shop prices — economy tuning owed).
- owed: oz phone verdict — top-strip hud, strike-while-moving feel, move budget generosity, foe lightness/pocket rate, currency rates.

## round 36 — pool table feel, touch diagram, deflection preview, growing rack (2026-12-21, oz)

- **more force, less floaty**: max strike 950 → ~1320px/s (`400 + 920·power^1.12`, overclock translation still scales). friction was exponential (`keep=0.42^dt` balls / `0.30` foes: fast, then a long slow creep). now pool-table cloth: constant rolling deceleration (235px/s² balls, 275 foes) + whisper of viscous drag (`0.90^dt`) + clean stop under 16px/s once slow — balls roll decisively and settle, no tail. rails 0.92 → 0.88 restitution, ball collisions 0.94. physics substeps cap travel ~7px/substep so the harder strike can't tunnel small foes/pegs.
- **ultrapool touch diagram**: at the touch point, a circular second representation of the shot — mini cue ball, mini stick pulled back with the drag, direction tick, power arc + power %. drag back close enough to cancel and the circle pops a red ✕ + `✕ cancel` (shape + label, not color alone). clamped on-screen.
- **preview shows the first bounce**: path to first contact, the struck ball's projected path (element color, arrowhead, length by cut angle), and the cue's deflection path (white, tangential component — pool geometry, roughly perpendicular to target path). dead head-on honestly shows a dead-stop marker, no fake deflection. rail-first and peg-first hits reflect the cue path.
- **rack grows progressively**: rack 1 = 2 rows/3 balls, rack 2 = 6, rack 3 = 10, rack 4 = 15, rack 5 boss, rack 6 = 21, rack 7+ = 28 cap (hp/elites carry escalation past cap). move budget resized to the rack: `3 + ceil(foes×85%) + 4 boss + translation bonus` (3 foes = 6 moves … 28 = 27).
- **pegs on trial**: pachinko pegs as pool obstacles kept for now — oz: "kinda neat, makes it a little harder, not sure how i feel about that yet." verdict pending; removal is trivial if he lands no.
- verified headless: `tools/test-pool.js` 95/95 (strike speeds, friction settle times, rack sequence 3/6/10/15/21/28, touch diagram cancel-X/power render, deflection geometry incl. perpendicularity + dead-stop + rail/peg reflection, auto-aim clears rack 1 in budget across 5 seeds); visuals 79/79, offer-layout, fusion 14/14, xp-fusion-bubble 25/25, audit 26/26 green. sw cache `sigsegv-v38-pool-table-feel`.
- owed: oz phone verdict — strike force/table feel, touch diagram readability under finger, preview usefulness, rack pacing, pegs yes/no.

## round 37 — pool economy: escrow + combo pay cap (2026-12-21, oz)

- **escrow until clear**: all rack earnings (pockets, damage kills, cue pocket, peg breaks, fractional translation currency, snack-skip ¤8) land in escrow during the attempt, shown in the hud as `(+¤N escrow)` and in floating text. clearing banks escrow + clear bonus; failing forfeits the whole escrow (fractional currency resets to rack-start) — retrying keeps nothing, so failing on purpose is no longer a farm. banked currency/xp/deck/passives still kept on retry.
- **combo pay cap**: combo contributes +25% per step to pocket/kill pay, capped at 200% (`POOL_COMBO_PAY_CAP = 2`). combo ×30 paid 825% before, pays 200% now. combo counter/score thresholds unchanged in shape.
- **prices untouched** per oz. naive auto-aim sim (6 seeds, buys nothing, dismisses snacks): rack 1 banked ¤46–105 vs shop ¤10–33; rack 2 ¤125–362 (one run ended, ¤0 kept from failed racks — farm dead); rack 3 ¤337–999 vs shop ¤10–36, down from ¤1,290–1,730 pre-tune. still hot by rack 3 — foe value / price scaling is the next lever if oz's phone verdict agrees.
- verified headless: `tools/test-pool.js` 102/102 (escrow hold/forfeit/bank, fractional reset, combo cap at ×30 and under cap); visuals 79/79, offer-layout, fusion 14/14, xp-fusion-bubble 25/25, audit 26/26 green. sw cache `sigsegv-v39-pool-escrow`.
- owed: oz phone verdict — escrow feel (does forfeiting sting right), currency rates vs shop.

## round 38 — pool redesign: pocket effect balls, barricades, fading preview (2026-12-21, oz)

oz: preview/reticle still showed after firing; preview should be longer, fixed-length, and fade/decay toward its end. Bigger redesign: "the point of it is more to get them in the pockets rather than defeat them... the things that you unlock are balls that you hit... balls that you unlock between rounds are balls that you place in the rack and then they'll have different effects like on pocket, on summon, on spawn or whatever. Like Ultra Pool." Enemies become barricades/obstacles. Research note: Ultrapool's grammar is limited shots vs score target, pocketed effect balls, pockets carrying multipliers, shop buying balls for the rack/deck, snacks as passives, cocktails fusing balls; sigsegv borrows that grammar, not its exact structure/economy.

- **preview only while aiming**: reticle, ghost, target/deflection paths, and cue preview disc render only during an active non-cancel cue drag (or keyboard aiming). After fire/cancel they are gone; cue stick + touch diagram still show during the drag itself, including red-X cancel. Strike-while-moving kept: starting a new drag while balls roll brings the preview back, tracking the moving cue.
- **fixed-length fading preview**: total preview budget is fixed at 560px across cue path + struck-ball path + cue deflection (longer than round 36's ~120px branches). Every segment's opacity decays with distance along the preview (`poolPreviewAlpha`, ~95% at cue to ~4% at the fixed end), so the end visibly dissolves instead of stopping hard.
- **your balls are the rack**: starting rack is pebble + ember + seed. Unlocked/bought orbs are placed in the rack in deck order (adjacency synergy is physical rack order); buying an already-unlocked ball adds another copy to the rack (cap 12), it does not just level a cue volley. Plain white cue ball strikes them. Cocktail fusion still fuses two rack balls, halves kept, extra copies of parents stay racked.
- **triggers**: rack balls fire on-spawn (racked/summoned: xp, ward score, mint currency, void enriches a pocket +1 mult, chaos rolls, splitter summons a mini ball), on-hit (score + element effect against nearest barricade: burn/venom/chill/curse/cleanse/chain/explode/shred/knockback via existing orb data; aegis/vampire fractional currency; wood xp; metal currency), and on-pocket (main score/currency plus explode/chain/split, aegis/shield +1 move, wood xp, holy bonus, dark curse, void/ghost respawn once at rack spot at reduced value, chaos may summon a mini ball). Session log records `pool-trigger` and `pool-pocket-ball`.
- **horde = barricades**: horde bodies guard lanes/pockets (2 on rack 1, growing to 8; boss rack 5 is a big boss barricade). They can be damaged, broken, or pocketed for bonus score/currency/xp, but clearing them does **not** clear the rack and is never required.
- **goal/economy**: reach the rack score target (`70 + rack×35 + rackBalls×8`, boss racks ×135%) inside the move budget (`4 + ceil(rackBalls×80%) + boss 2 + translation bonus`; rack 1 = target 129 in 7 moves). Pocket score = ball value ×135% × pocket mult (corners ×2, sides ×3, plus void pocket bonuses) × combo (pay cap 200% kept) × adjacency. Currency from pocketed effect balls goes to escrow and banks only on target clear (round 37 escrow kept); clear bonus pays unused moves + capped surplus conversion. Cue scratch pays nothing and re-spots. Miss target when moves run out or no rack balls remain: lose a life, escrow forfeited, retry. Shop between racks buys rack balls, snack passives, next-rack power-ups, extra life, move plate, rerolls, cocktails. In-round xp level-ups remain snack passive picks.
- **translations adapted**: `MODE_TRANSLATIONS.pool` defaults now state rack-ball/barricade grammar; orb entries rewritten as rack-ball triggers; passive gaps remain documented honestly.
- verified headless: `tools/test-pool.js` 118/118 (preview absent before aiming/after fire, fixed 560px budget, alpha fade, spawn/hit/pocket triggers, barricades-alone don't clear, score target clears to shop, shop copy placed in rack, aegis +move, void respawn, ghost-ball auto-aim sim hits rack-1 target across 5 seeds); visuals 79/79, offer-layout, fusion 14/14, xp-fusion-bubble 25/25, audit 26/26 green. sw cache `sigsegv-v40-pool-redesign`.
- owed: oz phone verdict — preview fade/readability, target/move generosity, trigger legibility, barricade interference, currency rates.

## round 39 — pool rack placement (2026-12-21, oz)

oz: "you should be able to place balls anywhere in the rack... decide where the balls go after the first round."

- **first rack auto**: rack 1 auto-places in the triangle and starts immediately, spawn triggers firing as before.
- **placement phase after that**: every later rack (from the shop's `⬢ place rack N`, boss racks, and retries after a fail) opens in `place` phase before play. Rack balls start auto-placed in the default triangle; drag any ball anywhere on the table, `auto-place` resets the arrangement, `▶ start rack N` confirms. Same slim top strip (status + auto-place + start), no bottom bar; keyboard: tab cycles balls, arrows nudge, enter starts.
- **adjacency is physical now**: balls within 56px of each other synergize (same family +8%, same element +5%, different element +3% per link), links drawn dashed with % labels, total adjacency in the status/hud updating live while dragging, capped at 250% so full clustering is a strategy not an exponent. Confirming freezes adjacency for the rack — balls moving in play don't change it. Shop no longer pretends deck order sets adjacency; it says placement decides.
- **invalid spots**: inside a pocket, overlapping a barricade/peg/another rack ball, on the cue home spot, or off-table. Flagged live with red ✕ + reason (shape + label), drop reverts, start stays disabled while any ball is invalid. Auto-place resolves to the nearest valid spot, so barricades guarding the triangle never make the default illegal.
- **spawn triggers wait**: on-spawn effects fire on confirm when the rack actually starts, not while arranging. No striking during placement. Placement positions + adjacency logged (`pool-placement-*`) and recorded as a replay input.
- verified headless: `tools/test-pool.js` 146/146 (first rack auto, rack 2/boss/retry placement, drag anywhere, live adjacency up/down, pocket-invalid revert, auto-place reset, spawn-on-confirm, adjacency frozen in play); other guards green. sw cache `sigsegv-v41-pool-placement`.
- owed: oz phone verdict — drag feel under finger, adjacency range/cap, placement friction per rack.

## round 40 — replay freeze at upgrade choice (2026-12-27, oz bug report)

oz: "replays freeze upon the first upgrade choice because they don't capture it I guess?" Choices were captured (`pick`/`reroll`/`skip`/`evo`/`fusion-choice` step-indexed inputs); playback froze three other ways, all reproduced headless before fixing:

- **screen steal**: `openLevelup` (and pool levelup/shop/start/end) called `show()` during resim, replacing the replay screen with a choice screen nothing ever dismissed. The sim kept running invisibly behind it. Resim now rolls offers/shop identically with no DOM/screen/store side effects.
- **deliberation dead-steps**: the live frame loop advanced `G.step` while `update()` was gated by levelup/pause, so a replay sat at each choice for the player's real deliberation time (601 dead steps for a 10s pick in repro). Step is the resim clock: it no longer advances during levelup, pause, ended, or pool shop. Pre-fix exports still complete, they just wait out the baked-in deliberation on the replay screen.
- **pool snack pick unhandled**: `pool-snack-pick` was recorded with no resim handler, so pool replays froze for real at the first snack choice; pool snack reroll/skip were not recorded at all. All three are recorded and handled now. Choice inputs that arrive before the choice opened (checkpoint taken first) open it and land; diverged offers/evo options rebuild/fall back instead of freezing. The anomalous glitch tear also drew from the seeded rng in render — cosmetic, now `Math.random`, so render rate cannot perturb resim.
- verified headless: new `tools/test-replay.js` 22/22 (frame-driven natural first choice + 10s deliberation, step frozen, replay screen survives, resim hash = final hash; old-export shape completes; pool snack pick and shop deliberation likewise). audit 26, fusion 14, pool 117, xp-fusion-bubble 25 green; check-offer-layout + check-visuals failures pre-date this round (verified on HEAD). sw cache `sigsegv-v46-replay-choice`, preview only.
- owed: oz phone verdict — replay through an upgrade choice on device; prod flip still his call.

## round 41 — empty upgrade screen + horde mass toggle (2026-12-27, oz)

oz screenshots: lv34 pick screen with one card, lv35 with zero cards and a skip button that did nothing. Two defects: the offer pool legitimately exhausts when every orb/passive slot is maxed (5 orbs + 4 passives at lv5, family cap full) and `rollOffers` returned an empty choice screen; and skip stayed `disabled` from the evolution screen because `renderOffers` never reset it (reroll was reset, skip was not — reroll count ticking 10→9 in the screenshots is the tell). Fixes: `renderOffers` always restores reroll/skip handlers and enabled state; an empty offer roll (open or reroll, pachinko or pool snack) converts the level to the skip repair/¤8 and play continues, pending levels included. The armed-ultimate button peeking behind the choice buttons is cosmetic, untouched.

- **horde mass** (oz: "more beefy with more health, in larger numbers, but also move more slowly so they look like a large horde slowly approaching rather than a loose association of mad shapes… needs a toggle to try A/B-ing"): one tuning toggle, default ON like enemy collision so it gets felt, off = old horde same-seed. Multipliers: enemy hp ×2, spawn rate ×1.6 (cap 140→200), climb speed ×0.6 (bosses exempt), radius ×1.1. Mid-run flip is a replay input; pre-toggle exports resim with it off. First-pass numbers from same-seed bot A/B (3 seeds, first-card bot, 180s cap): peak alive roughly 2–3× (30→83, 15→49, 33→64), survival longer on 2 of 3 seeds (slower arrival + xp/combo snowball), shorter on one — a feel difference, not an early wall. Numbers are oz's to move after playing it.
- verified headless: new `tools/test-offers-horde.js` 12/12 (skip re-enabled after evolution disable, maxed build pool empty → conversion repairs + pending drained, hp ×2 / radius ×1.1 / climb 60% / spawn count up). audit 26, fusion 14, pool 117, replay 22, xp-fusion 25 green. sw cache `sigsegv-v47-horde-mass`, preview only.
- owed: oz phone verdict — horde mass feel on/off same seed, empty-choice conversion at maxed build; prod flip still his call.

## round 42 — armed button above choices, fusion card honesty (2026-12-27, oz)

- armed ultimate button (assay) was trapped under the level-up screen (`.screen` z 5, button unstacked, overlapping the reroll/skip row): now z 6 and raised clear of the row, tappable during upgrade/fusion/evolution choices; `startEnding` already cleared levelup state, so firing mid-choice is the exit it looked like.
- fusion bubble root: the fuse card no longer renders at all when no lv5 pair is eligible (was shown disabled with an explanation). a choice you cannot take is not displayed.
- random level-ups card hides its count (was `×N` in the title and body); the post-take banner naming what leveled is the reveal. count roll and rng stream unchanged.
- verified headless: `tools/test-offers-horde.js` 18/18, other suites green. sw `sigsegv-v48-armed-above`, preview only. owed: oz phone check that the raised armed button reads well in normal play, not just over choices.

## round 43 — prod flip (2026-12-30, oz)

oz said "prod flip" in main chat. preview v48 promoted to canonical as the prod ingest bundle (switch stays prod, no development badge): pool redesign, replay-choice fix, empty-offer/skip fix, horde mass toggle, armed button above choices. local game files verified byte-identical to preview before shipping; all suites green (222). canonical verified after: sw `sigsegv-v48-armed-above`, `X-Served-From: prod`, deploy token observed live at canonical `/.deploy-token`, game.js hash matches preview/local. rollback: ingest rollback to previous bundle (v43). owed: oz phone check on canonical (sw update may need a reload), horde mass verdict still open.
