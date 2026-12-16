// SBC squad model: picks a lineup for a formation from a pool of cards at the lowest total cost,
// meeting the challenge's requirements. Builds a mixed-integer program for GLPK and checks squads
// with an independent scorer (squad rating and chemistry the way the game works them out).
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.GallerySBC = api;
})(typeof self !== "undefined" ? self : this, function () {
  // GLPK's fixed constants, so models can be built without loading GLPK here.
  const GLP = { GLP_MIN: 1, GLP_MAX: 2, GLP_FR: 1, GLP_LO: 2, GLP_UP: 3, GLP_DB: 4, GLP_FX: 5, GLP_MSG_OFF: 0, GLP_UNDEF: 1, GLP_FEAS: 2, GLP_INFEAS: 3, GLP_NOFEAS: 4, GLP_OPT: 5, GLP_UNBND: 6 };
  const tick = () => new Promise(r => setTimeout(r, 0));

  // ---------- chemistry rules (EA's chemistry profile; thresholds can be replaced by live data) ----------
  const CHEM = {
    club: [2, 5, 8],     // players from the same club for +1/+2/+3
    league: [3, 5, 8],
    nation: [2, 5, 8],
    max: 3,
    // Icons and Heroes: full chemistry in position; Icons count twice for their nation,
    // Heroes twice for their league.
    iconNationWeight: 2,
    heroLeagueWeight: 2,
  };
  const ICON_RF = new Set([12]);   // rareflag of Icons
  const isIcon = c => c.icon || ICON_RF.has(c.rareflag);
  const isHero = c => !!c.hero || c.rareflag === 72;

  // Positions a card may stand in without losing chemistry.
  const inPos = (c, slotPos) => (c.positions || [c.pos]).includes(slotPos);

  // ---------- independent scorer ----------
  // squad: array of { card, slot } where slot.pos is the slot's position.
  function squadRating(cards) {
    const n = cards.length || 11;
    const sum = cards.reduce((t, c) => t + c.rating, 0);
    const avg = sum / n;
    let total = sum;
    for (const c of cards) if (c.rating > avg) total += c.rating - avg;
    return Math.floor(Math.round(total) / n);
  }
  function chemistry(squad, rules = CHEM) {
    const on = squad.filter(x => x.card && inPos(x.card, x.slot.pos));
    const count = (key, w) => { const m = new Map(); for (const { card } of on) m.set(card[key], (m.get(card[key]) || 0) + w(card)); return m; };
    const clubs = count("club", () => 1);
    const leagues = count("league", c => (isHero(c) ? rules.heroLeagueWeight : 1));
    const nations = count("nation", c => (isIcon(c) ? rules.iconNationWeight : 1));
    const pts = (n, t) => t.filter(x => n >= x).length;
    return squad.map(({ card, slot }) => {
      if (!card || !inPos(card, slot.pos)) return 0;
      if (isIcon(card) || isHero(card)) return rules.max;
      const v = pts(clubs.get(card.club) || 0, rules.club) + pts(leagues.get(card.league) || 0, rules.league) + pts(nations.get(card.nation) || 0, rules.nation);
      return Math.min(rules.max, v);
    });
  }

  // ---------- requirements ----------
  // A requirement: { type, op: ">=" | "<=" | "=", value, ids?: [...], count? }
  //  teamRating: squad rating op value
  //  chem: team chemistry op value;  playerChem: every player's chemistry >= value
  //  count: number of cards matching `match` op value (league/nation/club/rarity/quality/... ids)
  //  distinct: number of different leagues/nations/clubs (field) op value
  //  same: players from the same league/nation/club (field): ">=" means some group reaches value; "<=" every group at most value
  // Each count requirement carries a predicate `match(card)`.
  function evaluate(squad, reqs, rules = CHEM) {
    const cards = squad.map(x => x.card).filter(Boolean);
    const ch = chemistry(squad, rules);
    const teamChem = ch.reduce((a, b) => a + b, 0);
    const rating = squadRating(cards);
    const cmp = (a, op, b) => (op === ">=" ? a >= b : op === "<=" ? a <= b : a === b);
    const groups = f => { const m = new Map(); for (const c of cards) m.set(c[f], (m.get(c[f]) || 0) + 1); return m; };
    const failed = [];
    for (const r of reqs) {
      let ok = true;
      if (r.type === "teamRating") ok = cmp(rating, r.op, r.value);
      else if (r.type === "chem") ok = cmp(teamChem, r.op, r.value);
      else if (r.type === "playerChem") ok = ch.every((v, i) => !squad[i].card || v >= r.value);
      else if (r.type === "count") ok = cmp(cards.filter(r.match).length, r.op, r.value);
      else if (r.type === "distinct") ok = cmp(groups(r.field).size, r.op, r.value);
      else if (r.type === "same") {
        const g = [...groups(r.field).values()];
        ok = r.op === "<=" ? g.every(v => v <= r.value) : r.op === ">=" ? g.some(v => v >= r.value) : g.some(v => v === r.value) && g.every(v => v <= r.value);
      }
      if (!ok) failed.push(r);
    }
    const ids = new Set();
    const dupes = cards.some(c => { const k = c.playerId || c.id; if (ids.has(k)) return true; ids.add(k); return false; });
    return { rating, teamChem, chem: ch, failed, ok: !failed.length && !dupes && cards.length === squad.length };
  }

  // ---------- MILP ----------
  // pool: cards { id, playerId, rating, club, league, nation, rareflag, positions, cost, ... }
  // slots: [{ pos }] (11 for a full squad; prefilled slots can be removed by the caller)
  function buildModel(glpk, pool, slots, reqs, rules = CHEM, opts = {}) {
    const N = slots.length;
    const P = pool.length;
    const obj = [], cons = [], bin = [], gen = [], bounds = [];
    let cid = 0;
    const con = (vars, type, lb, ub) => cons.push({ name: "c" + (cid++), vars, bnds: { type, lb: lb || 0, ub: ub || 0 } });
    const LO = glpk.GLP_LO, UP = glpk.GLP_UP, FX = glpk.GLP_FX;
    const x = i => "x" + i, o = i => "o" + i, y = (i, t) => "y" + i + "_" + t;
    // in-position placements, by position type (the two CB slots are interchangeable)
    const types = [...new Set(slots.map(s => s.pos))];
    const cap = types.map(t => slots.filter(s => s.pos === t).length);
    const yv = pool.map((c, i) => types.map((t, j) => (inPos(c, t) ? y(i, j) : null)).filter(Boolean));
    for (let i = 0; i < P; i++) {
      bin.push(x(i), o(i)); yv[i].forEach(v => bin.push(v));
      obj.push({ name: x(i), coef: pool[i].cost + (opts.tieBreak ? opts.tieBreak(pool[i]) : 0) });
      // x = in-position placements + off-position
      con([{ name: x(i), coef: 1 }, { name: o(i), coef: -1 }, ...yv[i].map(v => ({ name: v, coef: -1 }))], FX, 0, 0);
    }
    // each position type: at most as many in-position players as it has slots; total players = N
    types.forEach((t, j) => {
      const vs = pool.map((c, i) => (inPos(c, t) ? { name: y(i, j), coef: 1 } : null)).filter(Boolean);
      if (vs.length) con(vs, UP, 0, cap[j]);
    });
    con(pool.map((c, i) => ({ name: x(i), coef: 1 })), FX, N, N);
    // the same player only once
    const byPlayer = new Map();
    pool.forEach((c, i) => { const k = c.playerId || c.id; (byPlayer.get(k) || byPlayer.set(k, []).get(k)).push(i); });
    for (const list of byPlayer.values()) if (list.length > 1) con(list.map(i => ({ name: x(i), coef: 1 })), UP, 0, 1);

    if (opts.fixed) pool.forEach((c, i) => { if (opts.fixed.has(c)) bounds.push({ name: x(i), type: FX, lb: 1, ub: 1 }); });
    if (opts.costCap != null) con(pool.map((c, i) => ({ name: x(i), coef: c.cost })), UP, 0, opts.costCap);
    const needChem = reqs.some(r => r.type === "chem" || r.type === "playerChem");
    if (opts.noOffPosition) for (let i = 0; i < P; i++) bounds.push({ name: o(i), type: FX, lb: 0, ub: 0 });
    if (needChem) {
      // link counts from in-position players; threshold indicators; per-player chemistry
      const inpos = i => yv[i].map(v => ({ name: v, coef: 1 }));
      const groups = (field, weight) => {
        const m = new Map();
        pool.forEach((c, i) => { if (isIcon(c) && field !== "nation") return; const k = c[field]; (m.get(k) || m.set(k, []).get(k)).push([i, weight(c)]); });
        return m;
      };
      const levels = {};
      for (const [field, thr, w] of [["club", rules.club, () => 1], ["league", rules.league, c => (isHero(c) ? rules.heroLeagueWeight : 1)], ["nation", rules.nation, c => (isIcon(c) ? rules.iconNationWeight : 1)]]) {
        levels[field] = new Map();
        for (const [k, members] of groups(field, w)) {
          const names = [];
          const most = Math.min(members.reduce((t, [, wt]) => t + wt, 0), N * 2);
          thr.forEach((t, lv) => {
            if (most < t) return; // this many can't come from the pool
            const b = `b_${field}_${String(k).replace(/\W/g, "_")}_${lv}`;
            bin.push(b); names.push(b);
            if (lv) con([{ name: b, coef: 1 }, { name: names[lv - 1], coef: -1 }], UP, 0, 0); // +2 needs +1
            // count >= t * b
            con([...members.flatMap(([i, wt]) => yv[i].map(v => ({ name: v, coef: wt }))), { name: b, coef: -t }], LO, 0, 0);
          });
          levels[field].set(k, names);
        }
      }
      const chs = [];
      pool.forEach((c, i) => {
        const ch = "ch" + i; gen.push(ch); chs.push(ch);
        bounds.push({ name: ch, type: glpk.GLP_DB, lb: 0, ub: rules.max });
        // ch <= max * in-position
        con([{ name: ch, coef: 1 }, ...inpos(i).map(v => ({ name: v.name, coef: -rules.max }))], UP, 0, 0);
        if (!(isIcon(c) || isHero(c))) {
          const ls = [...(levels.club.get(c.club) || []), ...(levels.league.get(c.league) || []), ...(levels.nation.get(c.nation) || [])];
          con([{ name: ch, coef: 1 }, ...ls.map(b => ({ name: b, coef: -1 }))], UP, 0, 0);
        }
      });
      for (const r of reqs) {
        if (r.type === "chem") {
          const t = r.op === ">=" ? LO : r.op === "<=" ? UP : FX;
          con(chs.map(n => ({ name: n, coef: 1 })), t, r.value, r.value);
        }
        if (r.type === "playerChem" && r.value > 0) {
          // every selected player: chemistry >= value, which also means in position
          pool.forEach((c, i) => {
            con([{ name: "ch" + i, coef: 1 }, { name: x(i), coef: -r.value }], LO, 0, 0);
            bounds.push({ name: o(i), type: FX, lb: 0, ub: 0 });
          });
        }
      }
    }
    for (const r of reqs) {
      const t = r.op === ">=" ? LO : r.op === "<=" ? UP : FX;
      if (r.type === "count") {
        const vs = pool.map((c, i) => (r.match(c) ? { name: x(i), coef: 1 } : null)).filter(Boolean);
        if (!vs.length) { if (r.op !== "<=" && r.value > 0) return { infeasible: r }; continue; }
        con(vs, t, r.value, r.value);
      } else if (r.type === "distinct" || r.type === "same") {
        const g = new Map();
        pool.forEach((c, i) => { const k = c[r.field]; (g.get(k) || g.set(k, []).get(k)).push(i); });
        if (r.type === "same" && r.op === "<=") {
          for (const list of g.values()) if (list.length > r.value) con(list.map(i => ({ name: x(i), coef: 1 })), UP, 0, r.value);
        } else if (r.type === "same") {
          const vs = [];
          let gi = 0;
          for (const list of g.values()) {
            if (list.length < r.value) continue;
            const v = `s_${r.field}_${gi++}`; bin.push(v); vs.push(v);
            con([...list.map(i => ({ name: x(i), coef: 1 })), { name: v, coef: -r.value }], LO, 0, 0);
            if (r.op === "=") con(list.map(i => ({ name: x(i), coef: 1 })), UP, 0, r.value);
          }
          if (!vs.length) return { infeasible: r };
          con(vs.map(n => ({ name: n, coef: 1 })), LO, 1, 0);
        } else {
          const us = [];
          let gi = 0;
          for (const list of g.values()) {
            const u = `u_${r.field}_${gi++}`; bin.push(u); us.push(u);
            if (r.op !== ">=") list.forEach(i => con([{ name: x(i), coef: 1 }, { name: u, coef: -1 }], UP, 0, 0)); // any selected -> counted
            if (r.op !== "<=") con([...list.map(i => ({ name: x(i), coef: 1 })), { name: u, coef: -1 }], LO, 0, 0); // counted -> some selected
          }
          con(us.map(n => ({ name: n, coef: 1 })), t, r.value, r.value);
        }
      } else if (r.type === "teamRating") {
        // EA: total = S + sum(max(0, r_i - S/N)) with S the sum of ratings; rating = floor(round(total)/N).
        // For a whole number k <= S, g(k) = k + sum(x_i * max(0, r_i - k/N)) <= total (g grows with k), and g(S) = total.
        // So "rating >= T" holds exactly when some k <= S has g(k) >= N*T - 0.5. One binary per k picks it.
        const rs = pool.map(c => c.rating);
        const rmax = Math.max(...rs), rmin = Math.min(...rs);
        bounds.push({ name: "S", type: glpk.GLP_DB, lb: N * rmin, ub: N * rmax });
        con([...pool.map((c, i) => ({ name: x(i), coef: c.rating })), { name: "S", coef: -1 }], FX, 0, 0);
        const need = (T) => N * (N * T - 0.5); // scaled by N
        if (r.op === ">=" || r.op === "=") {
          const K = need(r.value);
          let kLo = Math.max(N * rmin, N * r.value - 12 * N), kHi = Math.min(N * rmax, N * r.value + 12 * N);
          if (opts.fixed && opts.fixed.size) {
            const fixedSum = pool.filter(c => opts.fixed.has(c)).reduce((t, c) => t + c.rating, 0);
            const free = pool.filter(c => !opts.fixed.has(c)).map(c => c.rating).sort((a, b) => a - b), k = N - opts.fixed.size;
            kLo = Math.max(kLo, fixedSum + free.slice(0, k).reduce((a, b) => a + b, 0));
            kHi = Math.min(kHi, fixedSum + free.slice(-k).reduce((a, b) => a + b, 0));
          }
          if (opts.sumRange) { kLo = Math.max(kLo, opts.sumRange[0]); kHi = Math.min(kHi, opts.sumRange[1]); }
          if (kLo > kHi) return { infeasible: r };
          const zs = [];
          for (let k = kLo; k <= kHi; k++) {
            const z = "z" + k; bin.push(z); zs.push({ name: z, coef: 1 });
            // N*k + sum x_i*max(0, N*r_i - k) >= K - BIG*(1 - z)
            // tight: only as big as this k needs (the row holds by itself when N*k already reaches K)
            const BIG = K - N * k;
            if (BIG <= 0) continue;
            const terms = pool.map((c, i) => ({ name: x(i), coef: Math.min(BIG, Math.max(0, N * c.rating - k)) })).filter(t => t.coef > 0);
            con([...terms, { name: z, coef: -BIG }], LO, 0, 0);
          }
          con(zs, FX, 1, 1);
          // the chosen k is at most S
          con([...zs.map((z, idx) => ({ name: z.name, coef: kLo + idx })), { name: "S", coef: -1 }], UP, 0, 0);
        }
        if (r.op === "<=" || r.op === "=") {
          // rating <= T: total < N*(T+1) - 0.5. Upper bound on total: for k >= S, g(k) >= total, and g(S) = total.
          const K = need(r.value + 1);
          const kLo = N * rmin, kHi = N * rmax;
          const zs = [];
          for (let k = kLo; k <= kHi; k++) {
            const z = "q" + k; bin.push(z); zs.push({ name: z, coef: 1 });
            const terms = pool.map((c, i) => ({ name: x(i), coef: Math.max(0, N * c.rating - k) })).filter(t => t.coef > 0);
            const BIG = N * N * 100;
            con([...terms, { name: z, coef: BIG }], UP, 0, K - 1e-6 - N * k + BIG);
          }
          con(zs, FX, 1, 1);
          con([...zs.map((z, idx) => ({ name: z.name, coef: kLo + idx })), { name: "S", coef: -1 }], LO, 0, 0);
        }
      }
    }
    return {
      lp: { name: "sbc", objective: { direction: glpk.GLP_MIN, name: "cost", vars: obj }, subjectTo: cons, binaries: bin, generals: gen, bounds },
      read(result) {
        const v = result.vars;
        const chosen = pool.map((c, i) => (v[x(i)] > 0.5 ? i : -1)).filter(i => i >= 0);
        const squad = slots.map(s => ({ slot: s, card: null }));
        chosen.forEach(i => {
          const j = types.findIndex((t, jj) => v[y(i, jj)] > 0.5);
          if (j < 0) return;
          const q = squad.find(q => !q.card && q.slot.pos === types[j]);
          if (q) q.card = pool[i];
        });
        chosen.filter(i => !squad.some(q => q.card === pool[i])).forEach(i => { const q = squad.find(q => !q.card); if (q) q.card = pool[i]; });
        return squad;
      },
    };
  }

  // ---------- how far a squad is from meeting the requirements (0 = meets all) ----------
  function shortfall(squad, reqs, rules = CHEM) {
    const cards = squad.map(x => x.card);
    const N = cards.length;
    let bad = 0;
    const seen = new Set();
    for (const c of cards) { const k = c.playerId || c.id; if (seen.has(k)) bad += 50; seen.add(k); }
    let ch = null, teamChem = 0;
    const chem = () => { if (!ch) { ch = chemistry(squad, rules); teamChem = ch.reduce((a, b) => a + b, 0); } return ch; };
    for (const r of reqs) {
      const miss = (v) => (r.op === ">=" ? Math.max(0, r.value - v) : r.op === "<=" ? Math.max(0, v - r.value) : Math.abs(v - r.value));
      if (r.type === "teamRating") {
        const sum = cards.reduce((t, c) => t + c.rating, 0), avg = sum / N;
        let total = sum; for (const c of cards) if (c.rating > avg) total += c.rating - avg;
        const need = r.op === "<=" ? Math.max(0, Math.round(total) - (N * (r.value + 1) - 1)) : Math.max(0, N * r.value - Math.round(total));
        bad += need / N * 4 + (r.op === "=" ? Math.max(0, Math.round(total) - (N * (r.value + 1) - 1)) : 0);
      } else if (r.type === "chem") { chem(); bad += miss(teamChem) * 2; }
      else if (r.type === "playerChem") bad += chem().reduce((t, v) => t + Math.max(0, r.value - v), 0) * 2;
      else if (r.type === "count") bad += miss(cards.filter(r.match).length) * 6;
      else {
        const g = new Map(); for (const c of cards) g.set(c[r.field], (g.get(c[r.field]) || 0) + 1);
        if (r.type === "distinct") bad += miss(g.size) * 6;
        else if (r.op === "<=") bad += [...g.values()].reduce((t, v) => t + Math.max(0, v - r.value), 0) * 6;
        else bad += Math.max(0, r.value - Math.max(0, ...g.values())) * 6;
      }
    }
    return bad;
  }

  // ---------- fast search: a valid squad in a couple of seconds ----------
  // Local search over "replace the card in a slot" and "swap two slots", minimising shortfall first and
  // cost second, with random restarts. Returns the cheapest valid squad it saw.
  async function quickSolve(pool, slots, reqs, opts = {}) {
    const ms = opts.timeMs ?? 2000, rules = opts.rules || CHEM;
    const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
    const t0 = now();
    let seed = opts.seed || 12345;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    const N = slots.length;
    if (pool.length < N) return null;
    // Anything short of a requirement scores at least 1e9, so a squad counts as valid only at shortfall 0.
    const score = sq => { const b = shortfall(sq, reqs, rules); return (b > 0 ? 1e9 + b * 1e7 : 0) + sq.reduce((t, q) => t + q.card.cost, 0); };
    let best = null, bestCost = Infinity;
    const byCost = [...pool].sort((a, b) => a.cost - b.cost || a.rating - b.rating);
    let first = opts.start;
    while (now() - t0 < ms) {
      // start: the given squad the first time, then cheap cards, preferring ones that fit the slot
      const used = new Set(), usedP = new Set();
      const sq = slots.map(s => ({ slot: s, card: null }));
      if (first) { first.forEach((q, j) => { sq[j].card = q.card; used.add(q.card); usedP.add(q.card.playerId || q.card.id); }); first = null; }
      for (const q of sq) {
        if (q.card) continue;
        const opts2 = byCost.filter(c => !used.has(c) && !usedP.has(c.playerId || c.id));
        const fit = opts2.filter(c => inPos(c, q.slot.pos));
        const pickFrom = (fit.length ? fit : opts2).slice(0, 25);
        const c = pickFrom[Math.floor(rnd() * pickFrom.length)];
        q.card = c; used.add(c); usedP.add(c.playerId || c.id);
      }
      let cur = score(sq), improved = true, rounds = 0, lastYield = now();
      while (improved && now() - t0 < ms && rounds++ < 400) {
        improved = false;
        if (now() - lastYield > 40) { await tick(); lastYield = now(); }
        // swaps between slots (chemistry depends on who stands where)
        for (let a = 0; a < N && !improved; a++) for (let b = a + 1; b < N; b++) {
          [sq[a].card, sq[b].card] = [sq[b].card, sq[a].card];
          const v = score(sq);
          if (v < cur) { cur = v; improved = true; break; }
          [sq[a].card, sq[b].card] = [sq[b].card, sq[a].card];
        }
        // replacements, in random order of slots
        const order = [...Array(N).keys()].sort(() => rnd() - 0.5);
        for (const j of order) {
          if (improved) break;
          const out = sq[j].card;
          const inSquad = new Set(sq.map(q => q.card.playerId || q.card.id));
          let bestV = cur, bestC = null;
          for (const c of pool) {
            if (inSquad.has(c.playerId || c.id)) continue;
            sq[j].card = c;
            const v = score(sq);
            if (v < bestV) { bestV = v; bestC = c; }
          }
          sq[j].card = bestC || out;
          if (bestC) { cur = bestV; improved = true; }
        }
      }
      if (cur < 1e9) {
        const cost = sq.reduce((t, q) => t + q.card.cost, 0);
        if (cost < bestCost) { bestCost = cost; best = sq.map(q => ({ slot: q.slot, card: q.card })); }
      }
      if (opts.stopAtZero && bestCost === 0) break;
    }
    return best;
  }

  // ---------- shrinking the pool (exact) ----------
  // Cards that look the same to every requirement (and to chemistry, if it counts) are interchangeable
  // except for rating and cost. A card can't be in a cheapest squad if 11 other cards of different
  // players that look the same are at least as high rated and no dearer. Higher ratings never hurt a
  // ">=" squad-rating requirement, so this is only done when there is no "<=" or "=" rating rule.
  function reduce(pool, slots, reqs, size) {
    const N = size || slots.length;
    const needChem = reqs.some(r => r.type === "chem" || r.type === "playerChem");
    const ratingUp = !reqs.some(r => (r.type === "teamRating" && r.op !== ">=") || r.ratingSensitive);
    const types = [...new Set(slots.map(s => s.pos))];
    const fields = new Set();
    for (const r of reqs) if (r.field) fields.add(r.field);
    const sig = c => {
      const parts = [];
      if (needChem) parts.push(c.club, c.league, c.nation, isIcon(c) ? "I" : isHero(c) ? "H" : "", types.filter(t => inPos(c, t)).join("/"));
      else for (const f of fields) parts.push(c[f]);
      for (const r of reqs) if (r.match) parts.push(r.match(c) ? 1 : 0);
      if (!ratingUp) parts.push(c.rating);
      return parts.join("|");
    };
    const groups = new Map();
    for (const c of pool) { const k = sig(c); (groups.get(k) || groups.set(k, []).get(k)).push(c); }
    const keep = [];
    for (const list of groups.values()) {
      // best first: cheaper, then higher rated
      list.sort((a, b) => a.cost - b.cost || b.rating - a.rating);
      const kept = [];
      for (const c of list) {
        // dominated if N kept cards of other players are at least as high rated (all are no dearer)
        const better = new Set(kept.filter(k => k.rating >= c.rating && (k.playerId || k.id) !== (c.playerId || c.id)).map(k => k.playerId || k.id));
        if (better.size >= N) continue;
        kept.push(c);
      }
      keep.push(...kept);
    }
    return keep;
  }

  // ---------- exact search over a few freed slots ----------
  // Keep every slot except `free`; try every set of cards for the freed slots, cheapest first, never
  // going past `cap`. Returns the cheapest valid squad found (or null). Time-boxed.
  function refill(best, freeIdx, pool, reqs, cap, deadline, rules = CHEM) {
    const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
    const sq = best.map(q => ({ slot: q.slot, card: q.card }));
    const keepIds = new Set(sq.filter((q, j) => !freeIdx.includes(j)).map(q => q.card.playerId || q.card.id));
    const keptCost = sq.reduce((t, q, j) => t + (freeIdx.includes(j) ? 0 : q.card.cost), 0);
    let budget = cap - keptCost; // the freed cards must cost less than this in total
    const cands = pool.filter(c => !keepIds.has(c.playerId || c.id) && c.cost < budget).sort((a, b) => a.cost - b.cost);
    const k = freeIdx.length;
    let found = null, steps = 0;
    const chosen = [];
    // all ways to put the chosen cards into the freed slots
    const perms = (arr) => arr.length <= 1 ? [arr] : arr.flatMap((v, i) => perms(arr.slice(0, i).concat(arr.slice(i + 1))).map(p => [v, ...p]));
    const orders = perms([...Array(k).keys()]);
    // rating and counts don't depend on who stands where: check them once per set of cards
    const loose = reqs.filter(r => r.type !== "chem" && r.type !== "playerChem");
    const tight = loose.length !== reqs.length;
    function tryChosen() {
      chosen.forEach((c, n) => { sq[freeIdx[n]].card = c; });
      if (shortfall(sq, loose, rules) !== 0) return false;
      if (!tight) return true;
      for (const ord of orders) {
        ord.forEach((ci, n) => { sq[freeIdx[n]].card = chosen[ci]; });
        if (shortfall(sq, reqs, rules) === 0) return true;
      }
      return false;
    }
    function dfs(start, spent) {
      if ((++steps & 1023) === 0 && now() > deadline) return true;
      if (chosen.length === k) {
        if (tryChosen()) { found = sq.map(q => ({ slot: q.slot, card: q.card })); budget = spent; }
        return false;
      }
      const left = k - chosen.length;
      for (let i = start; i < cands.length; i++) {
        const c = cands[i];
        if (spent + c.cost * left >= budget) break; // sorted by cost: nothing further fits
        if (chosen.some(d => (d.playerId || d.id) === (c.playerId || c.id))) continue;
        chosen.push(c);
        const stop = dfs(i + 1, spent + c.cost);
        chosen.pop();
        if (stop) return true;
      }
      return false;
    }
    dfs(0, 0);
    return found;
  }

  // ---------- the solver ----------
  // No chemistry rule: the exact model, proven cheapest. With chemistry: the fast search, then rounds
  // that keep most of the squad, free 3-5 players (dearest first) and let the exact model pick the
  // cheapest replacements that still meet every requirement.
  // engine.solve(lp, options) -> Promise of GLPK's result (GLPK runs in the extension's background worker)
  async function solve(engine, pool0, slots, reqs, opts = {}) {
    const glpk = GLP;
    const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
    const t0 = now(), budget = opts.timeMs ?? 8000;
    const cost = sq => sq.reduce((t, q) => t + q.card.cost, 0);
    const pool = reduce(pool0, slots, reqs);
    if (pool.length < slots.length) return { ok: false, reason: "not enough cards", poolSize: pool.length };
    const needChem = reqs.some(r => r.type === "chem" || r.type === "playerChem");
    const run = (lp, secs) => engine.solve(lp, { msglev: glpk.GLP_MSG_OFF, tmlim: Math.max(1, Math.round(secs)) });
    const done = (squad, proven, how) => ({ ok: true, squad, cost: cost(squad), coins: squad.reduce((t, q) => t + (q.card.coins ?? q.card.cost), 0), proven, how, poolSize: pool.length, ms: Math.round(now() - t0), check: evaluate(squad, reqs) });
    if (!needChem && engine) {
      const m = buildModel(glpk, pool, slots, reqs);
      if (m.infeasible) return { ok: false, reason: "no cards meet a requirement", requirement: m.infeasible };
      const r = await run(m.lp, budget / 1000);
      if (r.result.status === glpk.GLP_OPT) return done(m.read(r.result), true, "exact");
      if (r.result.status === glpk.GLP_NOFEAS) return { ok: false, reason: "your cards can't meet these requirements", proven: true };
      if (r.result.status === glpk.GLP_FEAS) return done(m.read(r.result), false, "exact (time limit)");
    }
    // The cheapest squad with chemistry left out: no squad can cost less (a floor), and a good start.
    const loose = reqs.filter(r => r.type !== "chem" && r.type !== "playerChem");
    let floor = null, start = null;
    if (engine) {
      const m = buildModel(glpk, pool, slots, loose);
      if (m.infeasible) return { ok: false, reason: "no cards meet a requirement", requirement: m.infeasible };
      const r = await run(m.lp, Math.min(3, budget / 3000));
      if (r.result.status === glpk.GLP_NOFEAS) return { ok: false, reason: "your cards can't meet these requirements", proven: true };
      if (r.result.status === glpk.GLP_OPT) { start = m.read(r.result); floor = cost(start); }
      else if (r.result.status === glpk.GLP_FEAS) start = m.read(r.result);
    }
    if (start && evaluate(start, reqs).ok) return Object.assign(done(start, true, "exact"), { floor });
    // two starts: repair the no-chemistry squad, and fresh random squads; keep the cheaper
    const qt = Math.min(2500, budget * 0.3);
    const a = start ? await quickSolve(pool, slots, reqs, { timeMs: qt / 2, rules: opts.rules, seed: opts.seed, start }) : null;
    const b = await quickSolve(pool, slots, reqs, { timeMs: start ? qt / 2 : qt, rules: opts.rules, seed: (opts.seed || 1) + 7 });
    // improve both starts in turn (one start can be a dead end); `best` is the cheaper at any time
    const runs = [a, b].filter(Boolean).map(sq => ({ sq, stale: 0 }));
    let best = runs.length ? runs.reduce((x, y) => (cost(y.sq) < cost(x.sq) ? y : x)).sq : null;
    if (!best && !engine) return { ok: false, reason: "no squad found" };
    if (!best) {
      // the fast search found nothing: give the exact model the rest of the time
      const m = buildModel(glpk, pool, slots, reqs);
      const r = await run(m.lp, (budget - (now() - t0)) / 1000);
      if (r.result.status === glpk.GLP_NOFEAS) return { ok: false, reason: "your cards can't meet these requirements", proven: true };
      if (r.result.status !== glpk.GLP_OPT && r.result.status !== glpk.GLP_FEAS) return { ok: false, reason: "no squad found in time", floor };
      best = m.read(r.result);
      if (r.result.status === glpk.GLP_OPT) return Object.assign(done(best, true, "exact"), { floor });
    }
    let seed = opts.seed || 99;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    let rounds = 0, wins = 0;
    const N = slots.length;
    if (!runs.length) runs.push({ sq: best, stale: 0 });
    while (now() - t0 < budget && cost(best) > (floor || 0)) {
      const run_ = runs[rounds++ % runs.length];
      let cur = run_.sq;
      // free 2 slots most of the time, 3 when stuck; pick the dearer cards more often
      const k = run_.stale > 25 ? 3 : 2;
      const order = cur.map((q, j) => ({ j, w: q.card.cost + 1 + rnd() * (cost(cur) / N + 1) })).sort((x, y) => y.w - x.w);
      const pickFrom = order.slice(0, Math.min(N, k + 3 + (run_.stale % 5)));
      const freeIdx = [];
      while (freeIdx.length < k) { const p = pickFrom[Math.floor(rnd() * pickFrom.length)].j; if (!freeIdx.includes(p)) freeIdx.push(p); }
      const deadline = Math.min(t0 + budget, now() + (k === 2 ? 300 : 800));
      const sq = refill(cur, freeIdx, pool, reqs, cost(cur), deadline, opts.rules || CHEM);
      if (sq && cost(sq) < cost(cur)) { run_.sq = cur = sq; wins++; run_.stale = 0; } else run_.stale++;
      // every so often, let players swap slots (chemistry can rise without changing cards)
      if (run_.stale && run_.stale % 10 === 0) {
        const again = await quickSolve(pool, slots, reqs, { timeMs: 150, start: cur, rules: opts.rules, seed: seed + rounds });
        if (again && cost(again) < cost(cur)) { run_.sq = cur = again; wins++; run_.stale = 0; }
      }
      if (cost(cur) < cost(best)) best = cur;
      await tick();
      if (opts.onProgress) opts.onProgress({ cost: cost(best), floor, ms: now() - t0 });
    }
    return Object.assign(done(best, cost(best) === (floor ?? 0) && floor != null || cost(best) === 0, "search"), { rounds, wins, floor });
  }

  // Work Area SBCs (FC 27 "one-click" challenges): any number of eligible cards whose points
  // (card.score) add up to `need`. Exact: the cheapest set by 0/1 knapsack over "at least w points".
  // Returns the chosen cards, or null if all of them together fall short.
  function cover(cards, need) {
    if (need <= 0) return [];
    // Per points value, only the cheapest ceil(need / points) cards can ever be useful.
    const by = new Map();
    for (const c of cards) {
      if (!(c.score > 0)) continue;
      const k = Math.min(c.score, need);
      if (!by.has(k)) by.set(k, []);
      by.get(k).push(c);
    }
    const items = [];
    for (const [k, list] of by) { list.sort((a, b) => a.cost - b.cost); items.push(...list.slice(0, Math.ceil(need / k))); }
    if (items.reduce((t, c) => t + Math.min(c.score, need), 0) < need) return null;
    const W = need, n = items.length, f = new Float64Array(W + 1).fill(Infinity);
    f[0] = 0;
    const take = new Uint8Array(Math.ceil((n * (W + 1)) / 8));
    for (let i = 0; i < n; i++) {
      const s = Math.min(items[i].score, W), cost = items[i].cost, base = i * (W + 1);
      for (let w = W; w > 0; w--) {
        const v = cost + f[w > s ? w - s : 0];
        if (v < f[w]) { f[w] = v; const b = base + w; take[b >> 3] |= 1 << (b & 7); }
      }
    }
    const out = [];
    for (let i = n - 1, w = W; i >= 0 && w > 0; i--) {
      const b = i * (W + 1) + w;
      if (take[b >> 3] & (1 << (b & 7))) { out.push(items[i]); w = Math.max(0, w - Math.min(items[i].score, W)); }
    }
    return out;
  }

  return { GLP, refill, solve, shortfall, quickSolve, reduce, CHEM, inPos, isIcon, isHero, squadRating, chemistry, evaluate, buildModel, cover };
});
