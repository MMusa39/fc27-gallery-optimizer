// FC 27 Gallery bonus tags.
// Scoring model (matches the FUTNEXT enhancer's implementation and in-game breakdowns):
//   total = base + sum of the 10 largest tag bonuses,
//   tag bonus = floor(pct/100 * sum of the scores of the cards that tag counts)
// kind:
//   "count"    - every card matching `match` counts
//   "largest"  - only the largest group by `key` counts (Same League/Club/Nation, Multiples!)
//   "distinct" - one card per distinct `key` value counts (Different League/Club/Nation);
//                the highest-scoring card of each value is assumed to be the one counted
// tiers: [minCards, pct] ascending. Values and rules match FUTNEXT's server-side tag
// definitions (Dec 2026): Bronze <=64, Silver 65-74, Gold >=75; Iconic = Base Icon (rarity 12)
// only; Heroic = Base Hero (rarity 72) only; Holographic = any foil card.
(function (factory) {
  const root = typeof window !== "undefined" ? window : globalThis;
  const api = factory(root);
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else { root.GalleryTags = api; root.__gxTagsFactory = factory; } // factory source is embedded in the offline viewer
})(function (root) {
  // Zones follow FUTNEXT/EA position ids: GK=0; SW..LWB (1-8) defenders; RDM..CAM (9-18)
  // midfielders; LAM and everything further forward attackers. A card counts if ANY of its
  // positions is in the zone.
  const ZONE = { GK: "GK", SW: "DEF", RWB: "DEF", RB: "DEF", RCB: "DEF", CB: "DEF", LCB: "DEF", LB: "DEF", LWB: "DEF",
    RDM: "MID", CDM: "MID", LDM: "MID", RM: "MID", RCM: "MID", CM: "MID", LCM: "MID", LM: "MID", RAM: "MID", CAM: "MID",
    LAM: "ATT", RF: "ATT", CF: "ATT", LF: "ATT", RW: "ATT", RS: "ATT", ST: "ATT", LS: "ATT", LW: "ATT" };
  const inZone = (c, z) => (c.positions && c.positions.length ? c.positions : [c.pos]).some(p => ZONE[p] === z);

  const TAGS = [
    { id: "firstOwner", label: "First Owner", kind: "count", match: c => c.firstOwner, tiers: [[5, 150], [10, 300], [20, 500]] },
    { id: "bronze", label: "Bronze", kind: "count", match: c => c.tier === "bronze", tiers: [[5, 20], [10, 40], [20, 80]] },
    { id: "silver", label: "Silver", kind: "count", match: c => c.tier === "silver", tiers: [[5, 15], [10, 30], [20, 60]] },
    { id: "golden", label: "Golden", kind: "count", match: c => c.tier === "gold", tiers: [[5, 1], [10, 2], [20, 4]] },
    { id: "iconic", label: "Iconic", kind: "count", match: c => c.rareflag === 12, tiers: [[2, 10], [4, 15], [6, 25]] },
    { id: "heroic", label: "Heroic", kind: "count", match: c => c.rareflag === 72, tiers: [[2, 8], [4, 12], [6, 20]] },
    { id: "holo", label: "Holographic", kind: "count", match: c => c.holo, tiers: [[2, 8], [4, 12], [6, 20]] },
    { id: "totw", label: "TOTW", kind: "count", match: c => c.rareflag === 3 || c.rareflag === 19, tiers: [[3, 4], [6, 8], [10, 15]] }, // 19: FUT Champions TOTW
    { id: "handsOnly", label: "Hands Only", kind: "count", match: c => inZone(c, "GK"), tiers: [[3, 3], [6, 6], [10, 15]] },
    { id: "ambidextrous", label: "Ambidextrous", kind: "count", match: c => c.wf >= 5, tiers: [[3, 3], [5, 6], [10, 12]] },
    { id: "skilled", label: "Skilled", kind: "count", match: c => c.sm >= 5, tiers: [[3, 3], [5, 6], [10, 12]] },
    { id: "defWall", label: "Defensive Wall", kind: "count", match: c => inZone(c, "DEF"), tiers: [[5, 3], [10, 6], [15, 10]] },
    { id: "midControl", label: "Midfield Control", kind: "count", match: c => inZone(c, "MID"), tiers: [[5, 3], [10, 6], [15, 10]] },
    { id: "allOutAttack", label: "All Out Attack", kind: "count", match: c => inZone(c, "ATT"), tiers: [[5, 3], [10, 6], [15, 10]] },
    { id: "multiples", label: "Multiples!", kind: "largest", key: c => c.assetId || c.playerId, tiers: [[2, 10], [3, 15], [4, 20]] },
    { id: "sameLeague", label: "Same League", kind: "largest", key: c => c.league, tiers: [[5, 1], [10, 2], [20, 8]] },
    { id: "sameClub", label: "Same Club", kind: "largest", key: c => c.club, tiers: [[5, 1], [10, 2], [20, 4]] },
    { id: "sameNation", label: "Same Nation", kind: "largest", key: c => c.nation, tiers: [[5, 1], [10, 2], [20, 4]] },
    { id: "diffLeague", label: "Different League", kind: "distinct", key: c => c.league, tiers: [[5, 1], [10, 2], [20, 4]] },
    { id: "diffClub", label: "Different Club", kind: "distinct", key: c => c.club, tiers: [[5, 1], [10, 2], [20, 4]] },
    { id: "diffNation", label: "Different Nation", kind: "distinct", key: c => c.nation, tiers: [[5, 1], [10, 2], [20, 4]] },
  ];

  // Convert FUTNEXT's tag definitions (as its Gallery screen loads them) into TAGS format,
  // so tier or rule changes EA makes are picked up without an extension update.
  // Rule kinds: firstOwner | eligible{key,scope,values} | sameValueCount{key} | differentValueCount{key}.
  // scope: 0 >= v0, 1 <= v0, 2 one of values, 3 between v0 and v1.
  const LABELS = { 1: "First Owner", 2: "Heroic", 3: "Same Nation", 4: "Bronze", 5: "Skilled", 6: "Different League",
    7: "Golden", 8: "Same Club", 10: "Hands Only", 11: "Silver", 12: "Holographic", 14: "Different Club", 15: "Multiples!",
    16: "Same League", 17: "Different Nation", 18: "TOTW", 19: "Iconic", 20: "Ambidextrous", 21: "Defensive Wall",
    22: "Midfield Control", 23: "All Out Attack" };
  const ZONES = ["GK", "DEF", "MID", "ATT"];
  const FIELD = { rating: c => c.rating, rareFlagId: c => c.rareflag, weakFoot: c => c.wf, skills: c => c.sm,
    clubId: c => c.club, leagueId: c => c.league, nationId: c => c.nation, assetId: c => c.assetId || c.playerId,
    foilCosmeticId: c => (c.holo ? 1 : 0) };
  function inScope(scope, v, values) {
    if (!Array.isArray(values) || !values.length) return false;
    const [a, b] = values;
    if (scope === 0) return v >= a;
    if (scope === 1) return v <= a;
    if (scope === 3) return b !== undefined && v >= a && v <= b;
    return values.includes(v);
  }
  function fromFutnext(list) {
    const out = [];
    for (const t of list || []) {
      const preds = [];
      let group = null, ok = true;
      for (const r of t.rules || []) {
        if (group) { ok = false; break; } // grouping must be the last rule
        if (r.kind === "firstOwner") preds.push(c => !!c.firstOwner);
        else if (r.kind === "eligible") {
          if (r.key === "zone") { const zs = (r.values || []).map(z => ZONES[z]); preds.push(c => zs.some(z => inZone(c, z))); }
          else if (FIELD[r.key]) { const f = FIELD[r.key]; preds.push(c => inScope(r.scope, f(c), r.values)); }
          else { ok = false; break; }
        } else if (r.kind === "sameValueCount" || r.kind === "differentValueCount") {
          if (!FIELD[r.key]) { ok = false; break; }
          group = { kind: r.kind === "sameValueCount" ? "largest" : "distinct", key: FIELD[r.key] };
        } else { ok = false; break; }
      }
      if (!ok || !Array.isArray(t.tiers) || !t.tiers.length) continue;
      const tiers = t.tiers.map(x => [x.requiredCards, x.bonusPercent]).sort((a, b) => a[0] - b[0]);
      const label = LABELS[t.id] || "Tag " + t.id;
      let all = c => preds.every(p => p(c));
      // The game also counts FUT Champions (red) TOTW cards, rarity 19, as TOTW.
      if (t.id === 18 && !group) { const base = all; all = c => base(c) || c.rareflag === 19; }
      if (group) out.push({ id: "fn" + t.id, label, kind: group.kind, key: group.key, filter: preds.length ? all : null, tiers });
      else out.push({ id: "fn" + t.id, label, kind: "count", match: all, tiers });
    }
    return out;
  }

  const api = { TAGS, inZone, fromFutnext };
  return api;
});
