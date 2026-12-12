const assert = require("assert");
const { solve, scoreSet } = require("../src/solver.js");
const { TAGS } = require("../src/tags.js");

let seed = 7;
const r = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const pick = a => a[Math.floor(r() * a.length)];
const POS = ["GK", "CB", "LB", "RB", "CDM", "CM", "CAM", "LM", "RM", "ST", "LW", "RW"];
const GOLD = { 75: 90, 76: 100, 77: 120, 78: 140, 79: 160, 80: 180, 81: 280, 82: 340, 83: 410, 84: 830, 85: 2100, 86: 4100, 87: 5500, 88: 8300, 89: 11000, 90: 14000 };

function card(i, o = {}) {
  const rating = o.rating ?? 55 + Math.floor(r() * 36);
  const tier = rating >= 75 ? "gold" : rating >= 65 ? "silver" : "bronze";
  const icon = o.icon ?? r() < 0.05, hero = o.hero ?? r() < 0.05, totw = o.totw ?? r() < 0.08;
  return {
    rareflag: o.rareflag ?? (icon ? 12 : hero ? 72 : totw ? 3 : 0),
    id: "c" + i, name: "P" + i, rating, tier,
    score: o.score ?? (GOLD[rating] || 20 + rating),
    league: o.league ?? pick([13, 16, 19, 31, 53]),
    club: o.club ?? pick([1, 2, 3, 4, 5, 6, 7, 8]),
    nation: o.nation ?? pick([14, 18, 21, 27, 45, 52]),
    pos: o.pos ?? pick(POS),
    positions: o.positions,
    sm: o.sm ?? pick([2, 3, 4, 5]), wf: o.wf ?? pick([2, 3, 4, 5]),
    firstOwner: o.firstOwner ?? r() < 0.3,
    holo: o.holo ?? r() < 0.05,
    playerId: o.playerId ?? "p" + Math.floor(r() * 1000),
  };
}

// 1. Published numbers: per-tag floor on qualifying cards.
{
  const cards = [card(1, { score: 4950, nation: 1, club: 1, league: 1, pos: "GK", firstOwner: false, icon: false, hero: false, totw: false, holo: false, sm: 1, wf: 1, rating: 60, playerId: "x" })];
  const t = TAGS.find(t => t.id === "diffNation");
  assert.strictEqual(Math.floor(4950 * t.tiers[1][1] / 100), 99); // FUTWIZ Marseille example
  assert.strictEqual(Math.floor(71089 * 8 / 100), 5687);           // fc-tracker Same League example
  assert.strictEqual(Math.floor(71089 * 4 / 100), 2843);           // fc-tracker Golden example
  assert.ok(scoreSet(cards).total === 4950);
  console.log("ok  published rounding examples");
}

// 2. Bonus applies only to qualifying cards.
{
  const cards = [];
  for (let i = 0; i < 5; i++) cards.push(card(i, { score: 100, rating: 60, firstOwner: true, nation: i, club: i, league: i, pos: "GK", sm: 1, wf: 1, icon: false, hero: false, totw: false, holo: false, playerId: "a" + i }));
  cards.push(card(9, { score: 10000, rating: 90, firstOwner: false, nation: 99, club: 99, league: 99, pos: "GK", sm: 1, wf: 1, icon: false, hero: false, totw: false, holo: false, playerId: "z" }));
  const s = scoreSet(cards);
  const fo = s.tags.find(t => t.id === "firstOwner");
  assert.strictEqual(fo.bonus, 750); // 150% of 500, not of 10,500
  console.log("ok  per-tag qualifying base");
}

// 2b. Only the 10 largest tag bonuses count.
{
  const { MAX_TAGS } = require("../src/solver.js");
  assert.strictEqual(MAX_TAGS, 10);
  // 5 gold, same league/club/nation, 5* skills+WF, attackers, first owner: many tags active at once.
  const mk = (i, o) => card(900 + i, Object.assign({ score: 1000, rating: 80, league: 1, club: 1, nation: 1, pos: "ST", sm: 5, wf: 5,
    firstOwner: true, icon: false, hero: false, totw: true, holo: true, playerId: "same" }, o));
  const cards = [0, 1, 2, 3, 4].map(i => mk(i, { league: i < 5 ? 1 : 2 }));
  const s = scoreSet(cards);
  const positive = s.tags.filter(t => t.bonus > 0).sort((a, b) => b.bonus - a.bonus);
  assert.ok(positive.length > 10, "fixture should activate more than 10 tags, got " + positive.length);
  const expected = positive.slice(0, 10).reduce((a, t) => a + t.bonus, 0);
  assert.strictEqual(s.bonus, expected);
  assert.strictEqual(positive.filter(t => t.counted).length, 10);
  console.log(`ok  top-10 rule: ${positive.length} tags active, 10 counted`);
}

// 2c. Position tags use every position a card can play.
{
  const c = card(950, { pos: "CM", positions: ["CM", "RW"], score: 100 });
  const others = [1, 2, 3, 4].map(i => card(950 + i, { pos: "ST", positions: ["ST"], score: 100 }));
  const att = scoreSet([c, ...others]).tags.find(t => t.id === "allOutAttack");
  assert.strictEqual(att.count, 5);
  console.log("ok  position zones count secondary positions");
}

// 3. Brute force vs solver on small random pools.
function combos(n, k, start = 0, acc = [], out = []) {
  if (acc.length === k) { out.push([...acc]); return out; }
  for (let i = start; i < n; i++) { acc.push(i); combos(n, k, i + 1, acc, out); acc.pop(); }
  return out;
}
let worse = 0, trials = 40;
for (let trial = 0; trial < trials; trial++) {
  const pool = Array.from({ length: 16 }, (_, i) => card(trial * 100 + i));
  const size = 7;
  let opt = 0;
  for (const c of combos(pool.length, size)) opt = Math.max(opt, scoreSet(c.map(i => pool[i])).total);
  const res = solve(pool, size, { timeMs: 150, seed: trial + 1 });
  if (res.total < opt) { worse++; console.log(`trial ${trial}: solver ${res.total} vs optimum ${opt}`); }
  assert.ok(res.total <= opt);
}
console.log(`ok  brute force: optimal in ${trials - worse}/${trials} trials`);
assert.ok(worse <= 1);

// 4. Big club: performance and gain over Autocomplete.
{
  const pool = Array.from({ length: 3000 }, (_, i) => card(10000 + i));
  const res = solve(pool, 30, { timeMs: 2000 });
  console.log(`ok  3000-card club, 30-card set: total ${res.total} vs autocomplete ${res.autocompleteTotal} (${res.ms} ms, ${res.iterations} iterations, searched ${res.searchedPool})`);
  assert.ok(res.total >= res.autocompleteTotal);
  assert.strictEqual(new Set(res.cards.map(c => c.id)).size, 30);
}

// 5. Locks and exclusions honored.
{
  const pool = Array.from({ length: 200 }, (_, i) => card(50000 + i));
  const res = solve(pool, 11, { timeMs: 300, lockedIds: ["c50000", "c50001"], excludedIds: ["c50002"] });
  const ids = res.cards.map(c => c.id);
  assert.ok(ids.includes("c50000") && ids.includes("c50001") && !ids.includes("c50002"));
  console.log("ok  locks and exclusions");
}

// 6. Exact tag rules from FUTNEXT's definitions.
{
  const t = id => TAGS.find(x => x.id === id);
  assert.ok(t("iconic").match({ rareflag: 12 }) && !t("iconic").match({ rareflag: 21 }));
  assert.ok(t("heroic").match({ rareflag: 72 }) && !t("heroic").match({ rareflag: 18 }));
  assert.deepStrictEqual(t("totw").tiers, [[3, 4], [6, 8], [10, 15]]);
  console.log("ok  tag rules: Base Icon / Base Hero only, TOTW 4/8/15");
}

// 7. Catalog: 256 sets and set rules.
{
  const C = require("../src/catalog.js");
  assert.strictEqual(C.SETS.length, 256);
  assert.strictEqual(C.SETS.reduce((a, s) => a + s.id, 0), 32896);
  const ctx = { linkedTeam: id => ({ 116009: 1 })[id] || id, rarityName: rf => ({ 42: "POTM Bundesliga", 114: "POTM Serie A", 3: "Team of the Week" })[rf] || "" };
  const set = name => C.SETS.find(s => s.name === name);
  const arsenal = C.matcher(set("Arsenal"), ctx);
  assert.ok(arsenal({ club: 1 }) && arsenal({ club: 116009 }) && !arsenal({ club: 5 }));
  const westHam = C.matcher(set("West Ham"), ctx); // women-only set
  assert.ok(westHam({ club: 116014 }) && !westHam({ club: 19 }));
  const potm = C.matcher(set("POTM"), ctx);
  assert.ok(potm({ rareflag: 114 }) && !potm({ rareflag: 3 }));
  const pl = C.matcher(set("Premier League"), ctx);
  assert.ok(pl({ league: 13 }) && !pl({ league: 2216 }));
  assert.strictEqual(set("Arsenal").size, 20);
  assert.deepStrictEqual(set("Paris FC").grades, [10, 5000, 20000, 60000, 125000]);
  console.log("ok  catalog: 256 sets; men-or-women, women-only, rarity and league rules");
}

// 8. Live FUTNEXT tag definitions (captured 2026-12-11) convert to rules that score
//    exactly like the built-in TAGS.
{
  const { fromFutnext } = require("../src/tags.js");
  const raw = `3|sameValueCount:nationId|5>1,10>2,20>4
17|differentValueCount:nationId|5>1,10>2,20>4
8|sameValueCount:clubId|5>1,10>2,20>4
14|differentValueCount:clubId|5>1,10>2,20>4
16|sameValueCount:leagueId|5>1,10>2,20>8
6|differentValueCount:leagueId|5>1,10>2,20>4
4|eligible:rating:1:[64]|5>20,10>40,20>80
11|eligible:rating:3:[65,74]|5>15,10>30,20>60
7|eligible:rating:0:[75]|5>1,10>2,20>4
12|eligible:foilCosmeticId:0:[1]|2>8,4>12,6>20
19|eligible:rareFlagId:2:[12]|2>10,4>15,6>25
2|eligible:rareFlagId:2:[72]|2>8,4>12,6>20
18|eligible:rareFlagId:2:[3]|3>4,6>8,10>15
1|firstOwner|5>150,10>300,20>500
10|eligible:zone:2:[0]|3>3,6>6,10>15
15|sameValueCount:assetId|2>10,3>15,4>20
20|eligible:weakFoot:0:[5]|3>3,5>6,10>12
5|eligible:skills:0:[5]|3>3,5>6,10>12
21|eligible:zone:2:[1]|5>3,10>6,15>10
22|eligible:zone:2:[2]|5>3,10>6,15>10
23|eligible:zone:2:[3]|5>3,10>6,15>10`;
  const scopeOf = { 0: 0, 1: 1, 2: 2, 3: 3 };
  const defs = raw.split("\n").map(line => {
    const [id, rule, tiers] = line.split("|");
    const [kind, key, scope, values] = rule.split(":");
    const r = { kind };
    if (key) r.key = key;
    if (scope !== undefined) { r.scope = scopeOf[scope]; r.values = JSON.parse(values); }
    return { id: +id, rules: [r], tiers: tiers.split(",").map(t => { const [a, b] = t.split(">"); return { requiredCards: +a, bonusPercent: +b }; }) };
  });
  const live = fromFutnext(defs);
  assert.strictEqual(live.length, 21);
  const ZP = ["GK", "CB", "LB", "RWB", "CDM", "CM", "CAM", "RM", "ST", "LW", "RW", "CF"];
  let same = 0;
  for (let t = 0; t < 300; t++) {
    const set = Array.from({ length: 5 + (t % 26) }, (_, i) => card(70000 + t * 50 + i, {
      rareflag: [0, 0, 3, 12, 72, 21, 18][Math.floor(r() * 7)], holo: r() < 0.15, pos: pick(ZP), positions: [pick(ZP), pick(ZP)],
      playerId: "p" + Math.floor(r() * 8), assetId: undefined }));
    const a = scoreSet(set, TAGS), b = scoreSet(set, live);
    assert.strictEqual(b.total, a.total, `trial ${t}: live ${b.total} vs built-in ${a.total}`);
    same++;
  }
  console.log(`ok  live FUTNEXT tag rules score identically to built-in rules (${same} random sets)`);
}

// 9. Live FUTNEXT set list converts, including a set the snapshot doesn't have.
{
  const C = require("../src/catalog.js");
  const cats = [{ name: "Rarities", sets: [
    { id: 102, name: "Heroes", requiredCards: 5, description: "Requires Heroes players to complete.", images: [{ type: "rarity", id: 72 }],
      grades: [10, 50000, 75000, 100000, 200000].map((t, i) => ({ threshold: t, rewards: i === 4 ? [{ type: "event_token_1", value: 75 }] : [] })) },
    { id: 999, name: "Winter Wildcards", requiredCards: 6, description: "Requires Winter Wildcards Player Items to complete.", images: [{ type: "rarity", id: 200 }],
      grades: [10, 1000, 2000, 3000, 4000].map(t => ({ threshold: t, rewards: [] })) },
  ] }, { name: "Premier League / Barclays WSL", sets: [
    { id: 30, name: "Arsenal", requiredCards: 20, description: "Requires 20 Arsenal Men or Women players to complete.", images: [{ type: "club", id: 1 }],
      grades: [10, 1, 2, 3, 4].map(t => ({ threshold: t, rewards: [] })) } ] }];
  const sets = C.fromFutnext(cats);
  assert.strictEqual(sets.length, 3);
  const ctx = { linkedTeam: id => (id === 116009 ? 1 : id), rarityName: rf => ({ 200: "Winter Wildcards" })[rf] || "" };
  const heroes = C.matcher(sets[0], ctx), ww = C.matcher(sets[1], ctx), ars = C.matcher(sets[2], ctx);
  assert.ok(heroes({ club: 114605, rareflag: 18 }));          // known set keeps its verified rule
  assert.ok(ww({ rareflag: 200 }) && !ww({ rareflag: 3 }));   // new set: generic rarity rule
  assert.ok(ars({ club: 116009 }) && sets[2].menOrWomen);
  assert.strictEqual(sets[0].sTokens, 75);
  console.log("ok  live set list converts (known rules kept, new rarity set handled)");
}

// 10. Hosted set list: parses, and name-based requirements resolve through EA's data.
{
  const C = require("../src/catalog.js");
  const j = require("../catalog/catalog.json");
  assert.strictEqual(C.fromRemote(j).sets.length, 256);
  assert.strictEqual(C.fromRemote({ sets: [{ id: 1, name: "x", size: 5, req: "c1", grades: [1, 2, 3, 4, 5], cat: "y" }] }), null); // too short = rejected
  const ctx = { linkedTeam: id => (id === 116009 ? 1 : id), rarityName: rf => ({ 200: "Winter Wildcards", 201: "Winter Wildcards Hero" })[rf] || "",
    clubIdByName: n => ({ arsenal: 1 })[n.toLowerCase()] || 0, leagueIdByName: n => ({ "premier league": 13 })[n.toLowerCase()] || 0 };
  const m = req => C.matcher({ id: "new", req, menOrWomen: true }, ctx);
  assert.ok(m("club:Arsenal")({ club: 116009 }) && !m("club:Arsenal")({ club: 5 }));
  assert.ok(m("league:Premier League")({ league: 13 }) && !m("league:Premier League")({ league: 16 }));
  assert.ok(m("rarity:Winter Wildcards")({ rareflag: 201 }) && !m("rarity:Winter Wildcards")({ rareflag: 3 }));
  assert.ok(m("holo")({ holo: true }) && !m("holo")({}) && m("any")({}));
  assert.ok(!m("club:Nowhere FC")({ club: 1 }));
  const totw = C.matcher({ id: 99, req: "r3/3" }, ctx);
  const T = require("../src/tags.js"), tt = T.TAGS.find(x => x.id === "totw");
  assert.ok(tt.match({ rareflag: 19 }) && tt.match({ rareflag: 3 }) && !tt.match({ rareflag: 18 }), "TOTW bonus counts FUT Champions TOTW");
  const fnT = T.fromFutnext([{ id: 18, rules: [{ kind: "eligible", key: "rareFlagId", scope: 2, values: [3] }], tiers: [{ requiredCards: 3, bonusPercent: 4 }] }])[0];
  assert.ok(fnT && fnT.match({ rareflag: 19 }) && fnT.match({ rareflag: 3 }) && !fnT.match({ rareflag: 1 }), "FUTNEXT's TOTW bonus too");
  assert.ok(totw({ rareflag: 3 }) && totw({ rareflag: 19 }) && !totw({ rareflag: 18 }) && !totw({ rareflag: 1 }), "TOTW set takes TOTW and FUT Champions TOTW cards");
  console.log("ok  hosted set list: 256 sets parse; club/league/rarity names resolve; unknown names match nothing");
}

// Cheapest way to reach a score: compare with every possible lineup on small random cases.
{
  const S = require("../src/solver.js");
  const rnd = seed => { let s = seed; return () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; }; };
  let peakOk = 0, totalOk = 0, worst = 0;
  const N = 120;
  for (let t = 0; t < N; t++) {
    const r = rnd(t + 7);
    const card = (i, owned) => ({ id: String(i), score: Math.floor(500 + r() * 4000), rating: 60 + Math.floor(r() * 30), league: 1 + Math.floor(r() * 3),
      club: 1 + Math.floor(r() * 5), nation: 1 + Math.floor(r() * 4), rareflag: [0, 1, 3, 12][Math.floor(r() * 4)], positions: [["ST", "CM", "CB", "GK"][Math.floor(r() * 4)]],
      sm: 1 + Math.floor(r() * 4), wf: 1 + Math.floor(r() * 4), firstOwner: owned && r() < 0.3, holo: r() < 0.1, price: owned ? 0 : Math.floor(200 + r() * 20000) });
    const owned = [...Array(3 + Math.floor(r() * 4))].map((_, i) => card(i, true));
    const market = [...Array(8 + Math.floor(r() * 6))].map((_, i) => card(100 + i, false));
    const size = 5, all = owned.concat(market), combos = [];
    (function rec(st, a) { if (a.length === size) { combos.push(a.slice()); return; } for (let i = st; i < all.length; i++) { a.push(all[i]); rec(i + 1, a); a.pop(); } })(0, []);
    const scored = combos.map(c => ({ c, s: S.scoreSet(c.map(x => Object.assign({}, x, { firstOwner: x.price > 0 ? false : x.firstOwner }))).total }));
    const target = Math.floor(Math.max(...scored.map(x => x.s)) * (0.6 + r() * 0.35));
    const feasible = scored.filter(x => x.s >= target);
    const peakOpt = Math.min(...feasible.map(x => Math.max(0, ...x.c.map(y => y.price))));
    const totalOpt = Math.min(...feasible.map(x => x.c.reduce((a, y) => a + y.price, 0)));
    const res = S.cheapest(owned, market, size, target, { timeMs: 60 });
    assert.ok(res.ok, "a reachable target must be found");
    assert.ok(res.lowPeak.total >= target && res.lowTotal.total >= target, "plans must reach the target");
    assert.ok(res.lowPeak.cards.every(c => !(c.price > 0) || !c.firstOwner), "bought cards are never first-owner");
    if (res.lowPeak.peakPrice === peakOpt) peakOk++;
    if (res.lowTotal.totalPrice === totalOpt) totalOk++;
    if (totalOpt > 0) worst = Math.max(worst, res.lowTotal.totalPrice / totalOpt - 1);
  }
  assert.ok(peakOk === N, `lowest peak found in ${peakOk}/${N}`);
  assert.ok(totalOk >= N * 0.97 && worst < 0.15, `lowest total found in ${totalOk}/${N}, worst ${worst}`);
  console.log(`ok  cheapest completion vs. every possible lineup: lowest peak ${peakOk}/${N}, lowest total ${totalOk}/${N} (worst +${(worst * 100).toFixed(1)}%)`);
}
