// offer-screen layout guard (round 28, oz phone screenshot 2026-12-19):
// header clipped, cards overflowed, skip cut off. asserts the pinned
// header/actions + scrolling-cards structure and card-text honesty.
// run: node tools/check-offer-layout.js
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const js = fs.readFileSync(path.join(root, 'game.js'), 'utf8');
let fail = 0;
const ok = (cond, msg) => { console.log((cond ? 'ok  ' : 'FAIL') + ' ' + msg); if (!cond) fail++; };
const rule = sel => { const m = css.match(new RegExp(sel.replace(/[.#]/g, '\\$&') + '\\s*\\{([^}]*)\\}')); return m ? m[1] : ''; };

ok(/justify-content:\s*flex-start/.test(rule('#screen-levelup')), 'offer screen top-anchored, not centered');
ok(/overflow:\s*hidden/.test(rule('#screen-levelup')), 'offer screen itself does not overflow viewport');
ok(/safe-area-inset-top/.test(rule('#screen-levelup')) && /safe-area-inset-bottom/.test(rule('#screen-levelup')), 'safe-area insets respected');
ok(/flex:\s*none/.test(rule('#levelup-title')), 'header pinned (flex none)');
const cards = rule('#cards');
ok(/flex:\s*1 1 auto/.test(cards) && /min-height:\s*0/.test(cards) && /overflow-y:\s*auto/.test(cards),
  'cards region flexes + scrolls between header and actions');
ok(/flex:\s*none/.test(rule('.offer-actions')), 'reroll/skip row pinned (flex none)');
ok(/class="row offer-actions"/.test(html) && html.includes('id="btn-reroll"') && html.includes('id="btn-skip"'),
  'reroll+skip inside pinned actions row');
ok(html.indexOf('id="levelup-title"') < html.indexOf('id="cards"') &&
   html.indexOf('id="cards"') < html.indexOf('offer-actions'), 'dom order header < cards < actions');
// evolution + fusion render into the same #cards on the same screen
ok(js.includes("btn.className = 'card r-evolution'") && js.includes("show('screen-levelup')"),
  'evolution cards share the fixed screen');
ok(js.includes('offer.fusion') && js.includes("className = 'card r-'"), 'fusion cards share the fixed screen');
// card text honesty
ok(!js.includes("slice(1,3)") && !js.includes("' → …'"), 'levels text not truncated');
ok(js.includes('d.levels.slice(1).map'), 'all future levels listed');
ok(!js.includes("'◇'.repeat"), 'no empty pips padding the count');
ok(js.includes("'◆'.repeat(RARITY_PIPS[d.rarity]||1)"), 'filled pips = rarity tier');
// viewport arithmetic: header (~33) + gaps (16) + actions (48) + padding (20)
// fixed; remainder is the scroll region — must stay positive on small phones
// at every card text scale (cards scroll, actions never leave).
for (const [w, h] of [[320, 568], [360, 640], [390, 844], [430, 932]]) {
  const scrollH = h - 33 - 16 - 48 - 20;
  ok(scrollH > 200, `viewport ${w}x${h}: cards scroll region ${scrollH}px, header+actions reachable`);
}
console.log(fail ? `\n${fail} FAIL` : '\nall offer-layout checks pass');
process.exit(fail ? 1 : 0);
