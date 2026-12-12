// Gallery set optimizer: pick exactly `size` cards from `pool` to maximize
// base + tag bonuses. Pure JS, no dependencies; runs in Node and the browser.
(function (factory) {
  const root = typeof window !== "undefined" ? window : globalThis;
  const api = factory(root);
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else { root.GallerySolver = api; root.__gxSolverFactory = factory; } // factory source is embedded in the offline viewer
})(function (root) {
  const TAGS_DEFAULT =
    (typeof module !== "undefined" && module.exports)
      ? require("./tags.js").TAGS
      : root.GalleryTags.TAGS;

  // In-game, only the 10 largest tag bonuses are added to a set's score.
  const MAX_TAGS = 10;
  function topSum(bonuses) {
    if (bonuses.length <= MAX_TAGS) return bonuses.reduce((a, b) => a + b, 0);
    const sorted = Array.from(bonuses).sort((a, b) => b - a);
    let s = 0;
    for (let i = 0; i < MAX_TAGS; i++) s += sorted[i];
    return s;
  }

  function tierPct(tiers, count) {
    let pct = 0;
    for (const [min, p] of tiers) if (count >= min) pct = p;
    return pct;
  }

  // Precompile cards: integer keys and per-tag match flags so scoring is fast.
  function compile(pool, tags) {
    const keyMaps = tags.map(() => new Map());
    const cards = pool.map((c, idx) => {
      const m = new Uint8Array(tags.length);
      const k = new Int32Array(tags.length);
      tags.forEach((t, ti) => {
        if (t.kind === "count") m[ti] = t.match(c) ? 1 : 0;
        else {
          if (t.filter && !t.filter(c)) { k[ti] = -1; return; }
          const raw = t.key(c);
          if (raw === undefined || raw === null || raw === "" || raw === 0) { k[ti] = -1; return; }
          let id = keyMaps[ti].get(raw);
          if (id === undefined) { id = keyMaps[ti].size; keyMaps[ti].set(raw, id); }
          k[ti] = id;
        }
      });
      return { idx, score: Math.max(0, Math.floor(c.score || 0)), m, k, src: c };
    });
    return cards;
  }

  // Full breakdown for a set of compiled cards.
  function evaluate(set, tags, detail) {
    let base = 0;
    for (const c of set) base += c.score;
    const all = [];
    const parts = detail ? [] : null;
    for (let ti = 0; ti < tags.length; ti++) {
      const t = tags[ti];
      let count = 0, contrib = 0, members = null, bestKey;
      if (t.kind === "count") {
        for (const c of set) if (c.m[ti]) { count++; contrib += c.score; }
        if (detail) members = set.filter(c => c.m[ti]);
      } else if (t.kind === "largest") {
        const cnt = new Map(), sum = new Map();
        for (const c of set) {
          const key = c.k[ti]; if (key < 0) continue;
          cnt.set(key, (cnt.get(key) || 0) + 1);
          sum.set(key, (sum.get(key) || 0) + c.score);
        }
        for (const [key, n] of cnt) {
          const s = sum.get(key);
          if (n > count || (n === count && s > contrib)) { count = n; contrib = s; bestKey = key; }
        }
        if (detail) members = set.filter(c => c.k[ti] === bestKey && bestKey !== undefined);
      } else { // distinct
        const best = new Map(), who = new Map();
        for (const c of set) {
          const key = c.k[ti]; if (key < 0) continue;
          const b = best.get(key);
          if (b === undefined || c.score > b) { best.set(key, c.score); who.set(key, c); }
        }
        count = best.size;
        for (const s of best.values()) contrib += s;
        if (detail) members = [...who.values()];
      }
      const pct = tierPct(t.tiers, count);
      const b = pct ? Math.floor((contrib * pct) / 100) : 0;
      all.push(b);
      if (detail && count > 0) {
        const next = t.tiers.find(([min]) => min > count);
        parts.push({ id: t.id, label: t.label, count, pct, contrib, bonus: b, nextAt: next ? next[0] : null, nextPct: next ? next[1] : null,
          members: (members || []).map(c => String(c.src.id)) }); // the cards that count toward this bonus
      }
    }
    const bonus = topSum(all);
    if (detail) {
      // Mark which tags actually count (the MAX_TAGS largest bonuses).
      const ranked = parts.filter(p => p.bonus > 0).sort((a, b) => b.bonus - a.bonus);
      ranked.forEach((p, i) => { p.counted = i < MAX_TAGS; });
      parts.forEach(p => { if (p.counted === undefined) p.counted = false; });
    }
    return detail ? { base, bonus, total: base + bonus, tags: parts } : base + bonus;
  }

  function rng(seed) {
    let s = seed >>> 0 || 1;
    return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  }

  // Optimistic per-card value: its score plus the top-tier % of each count tag it matches.
  function weighted(c, tags) {
    let pct = 0;
    tags.forEach((t, ti) => { if (t.kind === "count" && c.m[ti]) pct += t.tiers[t.tiers.length - 1][1]; });
    return c.score * (1 + pct / 100);
  }

  // Shrink a huge pool to cards that could plausibly matter.
  function reducePool(cards, tags, size, cap) {
    if (cards.length <= cap) return cards;
    const keep = new Set();
    const byW = [...cards].sort((a, b) => b.w - a.w);
    byW.slice(0, Math.floor(cap / 2)).forEach(c => keep.add(c));
    tags.forEach((t, ti) => {
      if (t.kind === "count") {
        byW.filter(c => c.m[ti]).slice(0, size + 5).forEach(c => keep.add(c));
      } else {
        const groups = new Map();
        for (const c of byW) {
          const key = c.k[ti]; if (key < 0) continue;
          if (!groups.has(key)) groups.set(key, []);
          const g = groups.get(key);
          if (t.kind === "distinct" ? g.length < 1 : g.length < size) g.push(c);
        }
        const ranked = [...groups.values()].sort((a, b) =>
          b.length - a.length || b.reduce((s, c) => s + c.w, 0) - a.reduce((s, c) => s + c.w, 0));
        const take = t.kind === "distinct" ? ranked.length : 12;
        ranked.slice(0, take).forEach(g => g.forEach(c => keep.add(c)));
      }
    });
    return [...keep];
  }

  function solve(pool, size, opts = {}) {
    const tags = opts.tags || TAGS_DEFAULT;
    const timeMs = opts.timeMs ?? 1500;
    const rand = rng(opts.seed ?? 12345);
    const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
    const t0 = now();

    let cards = compile(pool, tags);
    const locked = new Set((opts.lockedIds || []).map(String));
    const excluded = new Set((opts.excludedIds || []).map(String));
    cards = cards.filter(c => !excluded.has(String(c.src.id)));
    cards.forEach(c => { c.w = weighted(c, tags); });
    const lockedCards = cards.filter(c => locked.has(String(c.src.id)));
    if (cards.length < size) return { ok: false, reason: `Only ${cards.length} eligible cards for a ${size}-card set.` };
    if (lockedCards.length > size) return { ok: false, reason: "More locked cards than set slots." };
    const work = reducePool(cards, tags, size, opts.poolCap ?? 400);
    lockedCards.forEach(c => { if (!work.includes(c)) work.push(c); });
    const isLocked = c => locked.has(String(c.src.id));

    const fill = (start) => {
      const set = [...new Set([...lockedCards, ...start])].slice(0, size);
      const inSet = new Set(set);
      for (const c of [...work].sort((a, b) => b.w - a.w)) {
        if (set.length >= size) break;
        if (!inSet.has(c)) { set.push(c); inSet.add(c); }
      }
      return set;
    };

    const scratch = new Float64Array(tags.length);
    // Incremental state: per-tag counters so a swap is scored without a full re-evaluation.
    function makeState(set) {
      const st = { set: [...set], base: 0, cnt: new Int32Array(tags.length), sum: new Float64Array(tags.length),
        groups: tags.map(() => new Map()), tb: new Float64Array(tags.length), bonus: 0 };
      for (const c of st.set) add(st, c);
      for (let ti = 0; ti < tags.length; ti++) st.tb[ti] = tagBonus(st, ti);
      st.bonus = topSum(st.tb);
      return st;
    }
    function add(st, c) {
      st.base += c.score;
      for (let ti = 0; ti < tags.length; ti++) {
        if (tags[ti].kind === "count") { if (c.m[ti]) { st.cnt[ti]++; st.sum[ti] += c.score; } continue; }
        const key = c.k[ti]; if (key < 0) continue;
        let g = st.groups[ti].get(key);
        if (!g) { g = { n: 0, s: 0, scores: [] }; st.groups[ti].set(key, g); }
        g.n++; g.s += c.score; g.scores.push(c.score);
      }
    }
    function remove(st, c) {
      st.base -= c.score;
      for (let ti = 0; ti < tags.length; ti++) {
        if (tags[ti].kind === "count") { if (c.m[ti]) { st.cnt[ti]--; st.sum[ti] -= c.score; } continue; }
        const key = c.k[ti]; if (key < 0) continue;
        const g = st.groups[ti].get(key);
        g.n--; g.s -= c.score; g.scores.splice(g.scores.indexOf(c.score), 1);
        if (g.n === 0) st.groups[ti].delete(key);
      }
    }
    function tagBonus(st, ti) {
      const t = tags[ti];
      let count = 0, contrib = 0;
      if (t.kind === "count") { count = st.cnt[ti]; contrib = st.sum[ti]; }
      else if (t.kind === "largest") {
        for (const g of st.groups[ti].values()) if (g.n > count || (g.n === count && g.s > contrib)) { count = g.n; contrib = g.s; }
      } else {
        for (const g of st.groups[ti].values()) { count++; let b = 0; for (const x of g.scores) if (x > b) b = x; contrib += b; }
      }
      const pct = tierPct(t.tiers, count);
      return pct ? Math.floor((contrib * pct) / 100) : 0;
    }
    function touches(c, ti) { return tags[ti].kind === "count" ? c.m[ti] === 1 : c.k[ti] >= 0; }
    // Value of the set after swapping out -> c (state restored afterwards).
    function trySwap(st, out, c) {
      remove(st, out); add(st, c);
      const tb = scratch;
      for (let ti = 0; ti < tags.length; ti++) {
        tb[ti] = (touches(out, ti) || touches(c, ti)) ? tagBonus(st, ti) : st.tb[ti];
      }
      const v = st.base + topSum(tb);
      remove(st, c); add(st, out);
      return v;
    }
    function applySwap(st, i, c) {
      const out = st.set[i];
      remove(st, out); add(st, c); st.set[i] = c;
      for (let ti = 0; ti < tags.length; ti++) st.tb[ti] = tagBonus(st, ti);
      st.bonus = topSum(st.tb);
    }

    // First-improvement 1-for-1 swaps (randomized order) until no improvement.
    function localSearch(set) {
      const st = makeState(set);
      const inSet = new Set(st.set);
      let improved = true;
      while (improved) {
        improved = false;
        const order = st.set.map((_, i) => i).sort(() => rand() - 0.5);
        for (const i of order) {
          const out = st.set[i];
          if (isLocked(out)) continue;
          const cur = st.base + st.bonus;
          let bestV = cur, bc = null;
          for (const c of work) {
            if (inSet.has(c)) continue;
            const v = trySwap(st, out, c);
            if (v > bestV) { bestV = v; bc = c; }
          }
          if (bc) { inSet.delete(out); inSet.add(bc); applySwap(st, i, bc); improved = true; }
        }
      }
      return { set: st.set, value: st.base + st.bonus };
    }

    // Force the best k cards satisfying a predicate in, dropping the weakest-contributing others.
    function pushCards(set, candidates, k) {
      const s = [...set];
      const inSet = new Set(s);
      let added = 0;
      for (const c of candidates) {
        if (added >= k) break;
        if (inSet.has(c)) continue;
        // remove the card whose removal costs least (excluding locked and cards we just added)
        let worst = -1, worstVal = -Infinity;
        for (let i = 0; i < s.length; i++) {
          if (isLocked(s[i]) || candidates.includes(s[i])) continue;
          const out = s[i]; s[i] = c;
          const v = evaluate(s, tags);
          s[i] = out;
          if (v > worstVal) { worstVal = v; worst = i; }
        }
        if (worst < 0) break;
        inSet.delete(s[worst]); s[worst] = c; inSet.add(c); added++;
      }
      return s;
    }

    // Starting points.
    const seeds = [];
    seeds.push(fill([]));
    seeds.push(fill([...work].sort((a, b) => b.score - a.score)));
    tags.forEach((t, ti) => {
      if (t.kind === "count") {
        const q = work.filter(c => c.m[ti]).sort((a, b) => b.w - a.w);
        if (q.length >= t.tiers[0][0]) seeds.push(fill(q.slice(0, size)));
      } else if (t.kind === "largest") {
        const groups = new Map();
        for (const c of work) { const key = c.k[ti]; if (key < 0) continue; (groups.get(key) || groups.set(key, []).get(key)).push(c); }
        [...groups.values()].filter(g => g.length >= t.tiers[0][0])
          .sort((a, b) => b.length - a.length).slice(0, 4)
          .forEach(g => seeds.push(fill(g.sort((a, b) => b.w - a.w).slice(0, size))));
      }
    });

    let best = null;
    const consider = (r) => { if (!best || r.value > best.value) best = { set: [...r.set], value: r.value }; };
    for (const s of seeds) { consider(localSearch(s)); if (now() - t0 > timeMs) break; }

    // Iterated local search: tier pushes + random kicks from the incumbent.
    let iter = 0;
    while (now() - t0 < timeMs) {
      iter++;
      let s;
      if (rand() < 0.6) {
        const ti = Math.floor(rand() * tags.length);
        const t = tags[ti];
        if (t.kind === "count") {
          const cnt = best.set.filter(c => c.m[ti]).length;
          const next = t.tiers.find(([min]) => min > cnt);
          const q = work.filter(c => c.m[ti]).sort((a, b) => b.w - a.w);
          if (!next || q.length < next[0]) continue;
          s = pushCards(best.set, q, next[0] - cnt);
        } else if (t.kind === "largest") {
          const groups = new Map();
          for (const c of work) { const key = c.k[ti]; if (key < 0) continue; (groups.get(key) || groups.set(key, []).get(key)).push(c); }
          const gs = [...groups.values()].filter(g => g.length >= t.tiers[0][0]);
          if (!gs.length) continue;
          const g = gs[Math.floor(rand() * gs.length)].sort((a, b) => b.w - a.w);
          const gset = new Set(g);
          const cur = best.set.filter(c => gset.has(c)).length;
          const next = t.tiers.find(([min]) => min > cur && min <= Math.min(g.length, size));
          if (!next) continue;
          s = pushCards(best.set, g, next[0] - cur);
        } else {
          const kick = 1 + Math.floor(rand() * 3);
          s = randomKick(best.set, kick);
        }
      } else {
        s = randomKick(best.set, 2 + Math.floor(rand() * Math.max(1, Math.floor(size / 3))));
      }
      consider(localSearch(s));
    }

    function randomKick(set, k) {
      const s = [...set];
      const inSet = new Set(s);
      for (let j = 0; j < k; j++) {
        const i = Math.floor(rand() * s.length);
        if (isLocked(s[i])) continue;
        const c = work[Math.floor(rand() * work.length)];
        if (inSet.has(c)) continue;
        inSet.delete(s[i]); s[i] = c; inSet.add(c);
      }
      return s;
    }

    const detail = evaluate(best.set, tags, true);
    const autocomplete = evaluate([...cards].sort((a, b) => b.score - a.score).slice(0, size), tags);
    return {
      ok: true,
      cards: best.set.map(c => c.src).sort((a, b) => b.score - a.score),
      ...detail,
      autocompleteTotal: autocomplete,
      iterations: iter,
      poolSize: cards.length,
      searchedPool: work.length,
      ms: Math.round(now() - t0),
    };
  }

  // Score an explicit list of raw cards (for testing against in-game numbers).
  function scoreSet(rawCards, tags = TAGS_DEFAULT) {
    return evaluate(compile(rawCards, tags), tags, true);
  }

  // ---------- cheapest way to reach a score ----------
  // owned: cards you already have (free). market: cards you could buy, each with `price`.
  // Bought cards are never first-owner. Two plans:
  //   lowPeak  - the lowest "most expensive single buy" (buy, place, sell, repeat), then the lowest total
  //   lowTotal - the lowest sum of all buys
  // EA keeps 5% of every sale, so reselling each bought card at its price loses about 5% of the total.
  function planOf(set, tags) {
    const cards = set.map(c => c.src);
    const buy = cards.filter(c => c.price > 0).sort((a, b) => b.price - a.price);
    const detail = evaluate(set, tags, true);
    return { ...detail, cards: cards.sort((a, b) => b.score - a.score), buy, peakPrice: buy.length ? buy[0].price : 0,
      totalPrice: buy.reduce((t, c) => t + c.price, 0), resaleLoss: buy.reduce((t, c) => t + Math.ceil(c.price * 0.05), 0) };
  }
  function cheapest(owned, market, size, target, opts = {}) {
    const tags = opts.tags || TAGS_DEFAULT;
    const ms = opts.timeMs ?? 150, budgetMs = opts.budgetMs ?? 8000;
    const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
    const t0 = now();
    const ownedIds = new Set(owned.map(c => String(c.id)));
    const own = owned.map(c => Object.assign({}, c, { price: 0 }));
    const mk = market.filter(c => c.price > 0 && !ownedIds.has(String(c.id)))
      .map(c => Object.assign({}, c, { firstOwner: false, foKnown: true }));
    const best = pool => (pool.length >= size ? solve(pool, size, { tags, timeMs: ms, poolCap: opts.poolCap ?? 400, seed: opts.seed }) : null);

    const mine = best(own);
    if (mine && mine.total >= target) {
      const p = planOf(compile(mine.cards, tags), tags);
      return { ok: true, already: true, lowPeak: p, lowTotal: p };
    }
    const all = own.concat(mk);
    const top = best(all);
    if (!top || top.total < target) return { ok: false, best: top ? top.total : mine ? mine.total : 0, poolSize: all.length };

    // Lowest peak: binary search on the price cap (a higher cap never makes the target harder).
    const prices = [...new Set(mk.map(c => c.price))].sort((a, b) => a - b);
    let lo = 0, hi = prices.length - 1, atCap = top;
    while (lo < hi && now() - t0 < budgetMs * 0.6) {
      const mid = (lo + hi) >> 1;
      const r = best(own.concat(mk.filter(c => c.price <= prices[mid])));
      if (r && r.total >= target) { hi = mid; atCap = r; } else lo = mid + 1;
    }
    const cap = prices[hi];

    // Then make each lineup cheaper with swaps that keep it at or above the target.
    function cheaper(startCards, pool) {
      const comp = compile(pool, tags);
      const byId = new Map(comp.map(c => [String(c.src.id), c]));
      const set = startCards.map(c => byId.get(String(c.id))).filter(Boolean);
      if (set.length !== size) return null;
      const cost = c => c.src.price || 0;
      const cands = [...comp].sort((a, b) => cost(a) - cost(b) || b.score - a.score);
      let improved = true, guard = 0;
      while (improved && guard++ < 200 && now() - t0 < budgetMs) {
        improved = false;
        const inSet = new Set(set);
        const order = set.map((c, i) => i).filter(i => cost(set[i]) > 0).sort((a, b) => cost(set[b]) - cost(set[a]));
        for (const i of order) {
          const out = set[i];
          let tried = 0;
          for (const c of cands) {
            if (cost(c) >= cost(out)) break;
            if (inSet.has(c)) continue;
            if (++tried > 400) break;
            set[i] = c;
            if (evaluate(set, tags) >= target) { inSet.delete(out); inSet.add(c); improved = true; break; }
            set[i] = out;
          }
        }
      }
      // Two-card swaps among the bought cards, using the cheapest cards not in the lineup.
      if (now() - t0 < budgetMs) {
        let again = true;
        while (again && now() - t0 < budgetMs) {
          again = false;
          const inSet = new Set(set);
          const bought = set.map((c, i) => i).filter(i => cost(set[i]) > 0);
          const pick = cands.filter(c => !inSet.has(c)).slice(0, 30);
          outer: for (let a = 0; a < bought.length; a++) for (let b = a + 1; b < bought.length; b++) {
            const i = bought[a], j = bought[b], oi = set[i], oj = set[j], was = cost(oi) + cost(oj);
            for (let x = 0; x < pick.length; x++) for (let y = x + 1; y < pick.length; y++) {
              if (cost(pick[x]) + cost(pick[y]) >= was) continue;
              set[i] = pick[x]; set[j] = pick[y];
              if (evaluate(set, tags) >= target) { again = true; break outer; }
              set[i] = oi; set[j] = oj;
            }
          }
        }
      }
      return set;
    }
    // From your own best lineup, add purchases one swap at a time (most points per coin first)
    // until the target is reached. Candidates: your cards plus the strongest and best-value buys.
    function repair(startCards, pool) {
      const comp = compile(pool, tags);
      comp.forEach(c => { c.w = weighted(c, tags); });
      const byId = new Map(comp.map(c => [String(c.src.id), c]));
      const set = startCards.map(c => byId.get(String(c.id))).filter(Boolean);
      if (set.length !== size) return null;
      const cost = c => c.src.price || 0;
      const buys = comp.filter(c => cost(c) > 0);
      const short = new Set([...buys].sort((a, b) => b.w - a.w).slice(0, 250)
        .concat([...buys].sort((a, b) => b.w / cost(b) - a.w / cost(a)).slice(0, 250))
        .concat(comp.filter(c => !cost(c))));
      const cands = [...short];
      let cur = evaluate(set, tags), steps = 0;
      while (cur < target && steps++ < size * 2 && now() - t0 < budgetMs) {
        const inSet = new Set(set);
        let pick = null, pickRatio = -1, reach = null, reachCost = Infinity;
        for (let i = 0; i < set.length; i++) {
          const out = set[i];
          for (const c of cands) {
            if (inSet.has(c)) continue;
            set[i] = c;
            const v = evaluate(set, tags);
            set[i] = out;
            const extra = Math.max(1, cost(c) - cost(out));
            if (v >= target && extra < reachCost) { reach = [i, c]; reachCost = extra; }
            if (v > cur && (v - cur) / extra > pickRatio) { pickRatio = (v - cur) / extra; pick = [i, c]; }
          }
        }
        const mv = reach || pick;
        if (!mv) return null;
        set[mv[0]] = mv[1];
        cur = evaluate(set, tags);
      }
      return cur >= target ? set.map(c => c.src) : null;
    }

    const plans = [];
    const capPool = own.concat(mk.filter(c => c.price <= cap));
    for (const start of [atCap.cards, mine && repair(mine.cards, capPool)]) {
      if (!start) continue;
      const set = cheaper(start, capPool);
      if (set && evaluate(set, tags) >= target) plans.push(planOf(set, tags));
    }
    if (!plans.length) plans.push(planOf(compile(atCap.cards, tags), tags));
    const better = (a, b, key, tie) => a[key] < b[key] || (a[key] === b[key] && a[tie] < b[tie]);
    const lowPeak = plans.reduce((a, b) => (better(b, a, "peakPrice", "totalPrice") ? b : a));

    // Lowest total: also start from the best lineups under a few caps and from your own lineup.
    let lowTotal = plans.reduce((a, b) => (better(b, a, "totalPrice", "peakPrice") ? b : a));
    const starts = [mine && (() => repair(mine.cards, all))()];
    const caps = [...new Set([prices[Math.min(prices.length - 1, hi + 1)], prices[Math.floor((hi + prices.length) / 2)], prices[prices.length - 1]])];
    for (const c of caps) {
      if (now() - t0 > budgetMs) break;
      const r = c === prices[prices.length - 1] ? top : best(own.concat(mk.filter(x => x.price <= c)));
      if (r && r.total >= target) starts.push(r.cards);
    }
    for (const st of starts) {
      if (!st || now() - t0 > budgetMs) continue;
      const set = cheaper(st, all);
      if (!set || evaluate(set, tags) < target) continue;
      const p = planOf(set, tags);
      if (better(p, lowTotal, "totalPrice", "peakPrice")) lowTotal = p;
    }
    return { ok: true, already: false, lowPeak, lowTotal, ms: Math.round(now() - t0) };
  }

  const api = { solve, scoreSet, cheapest, tierPct, MAX_TAGS };
  return api;
});
