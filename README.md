# sigsegv

glitch horde climbing a firewall. steer the launcher, auto-fire orbs that
bounce through the horde (there are no pegs, the horde is the pegs), level up,
pick 1 of 3, discover endings.

- entirely client-side, offline pwa: serve the folder statically, install it,
  play in airplane mode. no server, no accounts, no external dependencies.
- `spec.md` is the design contract. content is data (`data.js`); systems read
  tags (`game.js`).
- v1 lab build: 3–5 minute compressed runs, minimum tag set, three ultimates
  (nullify / world tree / supernova), elites + one phase boss.
- accessibility: nothing by color alone (shape + glyph + pattern always),
  colorblind palettes with protanomaly-safe default, reduced-motion mode,
  no strobing. hidden tuning panel behind ⚙ / `t`.

run locally: `python3 -m http.server` in this folder, open the page.
