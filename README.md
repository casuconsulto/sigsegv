# sigsegv

hold the firewall. a glitch horde is climbing toward it — invalid
memory access with legs — and you steer a launcher that auto-fires
orbs bouncing through them. there are no pegs; the horde is the
pegs. level up, pick 1 of 3, build something broken, and discover
which of the eleven endings your build was secretly pointed at.

play it at https://sigsegv.casuconsulto.click (the maintainer's
personal site estate). it is entirely client-side: an offline pwa (progressive web app)
with no server, no accounts, and no external dependencies — install
it and play in airplane mode.

## modes

- **pachinko run** — the main game. drag anywhere to steer the
  launcher (mouse/arrows/a+d on desktop); it auto-fires each orb
  type on its own cooldown, and orbs bounce through the advancing
  horde. kills fill an xp meter; level-ups pause for pick-1-of-3
  (reroll, or skip to repair the firewall). enemies that reach the
  line chew through it; firewall hp 0 ends the run in a
  segmentation fault. elites with affixes, phase bosses, timed
  jackpot slots, and a hidden family cap that quietly narrows your
  offers once your build has an identity.
- **pool** — the same content re-dealt as billiards: your balls sit
  in a 10-slot triangle rack (reserve mini-triangle holds 6 more).
  pocket balls for score until shots run out or the table clears;
  the target is checked at rack end. pachinko opponents and affixes
  are buyable balls with translated effects — curse or beneficial.
  shop between racks: buy, sell, swap slots, drag-merge duplicates
  to level, cocktail two balls into one, snacks as run passives.
  endless racks, boss ball every fifth, provoked endgame states.

## content

content is data, systems read tags: 22 orbs, 41 passives, 9 enemy
types, 4 bosses, authored fusions (two max-level orbs can fuse),
and **11 ultimates** — build-defining endings (nullify, world tree,
supernova, rapture, eclipse, twilight, absolute zero, tectonic,
tempest, heat death, the assay) gated behind deep elemental
commitment. some are chosen from a level-up card, some arm
themselves, some are inevitable once your build crosses the line;
each ending permanently unlocks a theme. elements interact through
affinity cycles (the wuxing five-element overcoming cycle, elemental opposition), not a
flat chart. also: daily seed, custom seeds with share links,
replay import/export, and a codex.

imbalance is a feature: the horde catches up compositionally
(faster/armored types, affinity clusters your build is weak
against), never by secret dps scaling.

## accessibility

nothing is depicted by color alone — shape, glyph, and pattern
always ride along. colorblind palettes with a protanomaly-safe
default, reduced-motion mode (honors `prefers-reduced-motion`), no
strobing. a hidden tuning panel sits behind the gear button / `t`
key.

## run locally

```sh
python3 -m http.server 8000
# then open http://localhost:8000/
```

no build step. guard tests (node, no dependencies) live in
`tools/` — e.g. `node tools/test-audit.js`,
`node tools/test-pool.js`, `node tools/check-visuals.js`.

## structure

- `index.html`, `style.css` — the page and screens.
- `data.js` — all content: orbs, passives, enemies, bosses,
  ultimates, themes, fusions, pool translations. described by
  tags; systems read the tags.
- `game.js` — the systems: simulation, rendering, offers,
  ultimates/endings, pool mode, persistence.
- `sw.js`, `manifest.webmanifest` — offline pwa shell.
- `spec.md` — the design contract. `tools/` — headless guard tests.
  `research/` — reference material.
- `casu.json`, `casu-plugin.js`, `index.md` — declarations for
  casu, the maintainer's infra/registry tool; not needed to play.

## glossary

| term | meaning |
|---|---|
| registry | the list of projects and their deploy manifests |
| estate | the whole set of projects and servers |
