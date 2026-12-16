// SBC model vs. brute force on small squads, using the GLPK shipped in vendor/. Run: node test/test-sbc.mjs
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
const require = createRequire(import.meta.url);
const M = require("../src/sbc-model.js");
const GLPK = (await import(new URL("../vendor/glpk/glpk.js", import.meta.url).href)).default;
const glpk = await GLPK();
let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const POS = ["GK", "CB", "LB", "RB", "CDM", "CM", "CAM", "LM", "RM", "LW", "RW", "ST"];
const ALT = { CB: ["CB", "CDM"], LB: ["LB", "LWB", "LM"], RB: ["RB", "RWB", "RM"], CM: ["CM", "CDM", "CAM"], CAM: ["CAM", "CM", "CF"], ST: ["ST", "CF"], LW: ["LW", "LM"], RW: ["RW", "RM"], LM: ["LM", "LW"], RM: ["RM", "RW"], CDM: ["CDM", "CM"], GK: ["GK"] };
const CLUB_LEAGUE = [...Array(200)].map((_, c) => c % 10);
function card(i, opt = {}) {
  const pos = POS[Math.floor(rnd() * POS.length)];
  if (opt.real) {
    const club = Math.floor(Math.pow(rnd(), 1.5) * 200), league = CLUB_LEAGUE[club];
    const nation = rnd() < 0.5 ? league : Math.floor(Math.pow(rnd(), 2) * 40);
    const c = card(i, {});
    return Object.assign(c, { club, league, nation });
  }
  const rating = opt.rating || Math.floor(60 + rnd() * rnd() * 32);
  const tradeable = rnd() < 0.6;
  const price = rating < 75 ? 200 + Math.floor(rnd() * 200) : rating < 83 ? 300 + Math.floor(rnd() * 800) : Math.floor(Math.pow(rating - 80, 3) * 120 + rnd() * 2000);
  return { id: String(i), playerId: 1000 + Math.floor(rnd() * (opt.players || 100000)), rating, pos, positions: ALT[pos],
    club: Math.floor(rnd() * (opt.clubs || 40)), league: Math.floor(rnd() * (opt.leagues || 8)), nation: Math.floor(rnd() * (opt.nations || 20)),
    rareflag: rnd() < 0.08 ? 3 : rnd() < 0.5 ? 1 : 0, cost: tradeable ? price : 0, tradeable };
}
const F433 = ["GK", "LB", "CB", "CB", "RB", "CM", "CM", "CAM", "LW", "ST", "RW"].map(pos => ({ pos }));
function solve(pool, slots, reqs, ms = 30000, extra = {}) {
  const m = M.buildModel(glpk, pool, slots, reqs, M.CHEM, extra);
  if (m.infeasible) return { status: "infeasible-pre" };
  const t = Date.now();
  const r = glpk.solve(m.lp, { msglev: glpk.GLP_MSG_OFF, tmlim: ms / 1000, mipgap: 0 });
  const dt = Date.now() - t;
  if (![glpk.GLP_OPT, glpk.GLP_FEAS].includes(r.result.status)) return { status: r.result.status, dt };
  const squad = m.read(r.result);
  return { status: r.result.status === glpk.GLP_OPT ? "optimal" : "feasible", dt, squad, cost: squad.reduce((t, q) => t + (q.card ? q.card.cost : 0), 0), ev: M.evaluate(squad, reqs), nvars: m.lp.binaries.length };
}

// 1) brute force on small cases: 5 slots, ~13 cards
const SMALL = ["GK", "CB", "CM", "ST", "ST"].map(pos => ({ pos }));
function* combos(n, k, st = 0, acc = []) { if (acc.length === k) { yield acc.slice(); return; } for (let i = st; i < n; i++) { acc.push(i); yield* combos(n, k, i + 1, acc); acc.pop(); } }
function* perms(a) { if (a.length <= 1) { yield a.slice(); return; } for (let i = 0; i < a.length; i++) { const r = a.slice(0, i).concat(a.slice(i + 1)); for (const p of perms(r)) yield [a[i], ...p]; } }
let ok = 0, bad = 0, both = 0;
for (let t = 0; t < 60; t++) {
  const pool = [...Array(12)].map((_, i) => card(i, { clubs: 4, leagues: 3, nations: 4 }));
  const reqs = [];
  const roll = rnd();
  reqs.push({ type: "teamRating", op: ">=", value: 64 + Math.floor(rnd() * 12) });
  if (roll < 0.7) reqs.push({ type: "chem", op: ">=", value: 1 + Math.floor(rnd() * 8) });
  if (rnd() < 0.4) reqs.push({ type: "count", op: ">=", value: 1, match: c => c.rareflag === 3 });
  if (rnd() < 0.4) reqs.push({ type: "same", field: "club", op: "<=", value: 2 });
  if (rnd() < 0.3) reqs.push({ type: "distinct", field: "nation", op: ">=", value: 3 });
  if (rnd() < 0.3) reqs.push({ type: "same", field: "league", op: ">=", value: 3 });
  let best = Infinity;
  for (const c of combos(pool.length, SMALL.length)) {
    const cost = c.reduce((t, i) => t + pool[i].cost, 0);
    if (cost >= best) continue;
    for (const p of perms(c)) {
      const sq = SMALL.map((s, j) => ({ slot: s, card: pool[p[j]] }));
      if (M.evaluate(sq, reqs).ok) { best = cost; break; }
    }
  }
  const r = solve(pool, SMALL, reqs);
  if (best === Infinity) { if (r.status !== "optimal") ok++; else { bad++; console.log("should be infeasible", t, r.cost); } continue; }
  both++;
  if (r.status === "optimal" && r.cost === best && r.ev.ok) ok++; else { bad++; console.log("case", t, "milp", r.status, r.cost, r.ev && r.ev.failed.map(f => f.type), "brute", best); }
}
console.log(`brute force: ${ok}/${ok + bad} match (${both} feasible)`);
// Work Area SBCs: cheapest cards whose points reach a target, vs. every subset.
let cok = 0, cbad = 0;
for (let t = 0; t < 300; t++) {
  const n = 1 + Math.floor(rnd() * 12), need = Math.floor(rnd() * 400);
  const cs = [...Array(n)].map((_, i) => ({ id: i, score: Math.floor(rnd() * 150), cost: rnd() < 0.3 ? 0.01 * Math.floor(rnd() * 10) : Math.floor(rnd() * 1000) }));
  let best = Infinity;
  for (let m = 0; m < 1 << n; m++) { let sc = 0, c = 0; for (let i = 0; i < n; i++) if (m >> i & 1) { sc += cs[i].score; c += cs[i].cost; } if (sc >= need && c < best) best = c; }
  const r = M.cover(cs, need);
  const rc = r ? r.reduce((a, c) => a + c.cost, 0) : Infinity, rs = r ? r.reduce((a, c) => a + c.score, 0) : 0;
  if ((best === Infinity && r === null) || (r && Math.abs(rc - best) < 1e-9 && rs >= need)) cok++; else cbad++;
}
console.log(`work area (points target) vs brute force: ${cok}/${cok + cbad} match`);
if (bad || cbad) process.exit(1);
