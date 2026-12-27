// SBC solver: on an SBC challenge's squad page, finds the cheapest squad from your club and SBC
// storage that meets the challenge's requirements (with your filters), and can place it in the
// squad. It never buys and never submits: cards to buy are only suggested, and you press Submit yourself.
// GLPK runs in this page (bundled; its wasm comes from GitHub);
// without it (the phone bookmark) the search still runs, without proofs.
(function () {
  "use strict";
  if (window.__gxSbcLoaded) return;
  window.__gxSbcLoaded = true;
  const M = window.GallerySBC;
  const A = () => window.__gxApi || {};
  const svc = () => (typeof services !== "undefined" ? services : window.services); // eslint-disable-line no-undef
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const fmt = n => Math.round(n).toLocaleString("en-US");

  // ---------- GLPK, in this page ----------
  // Bundled with the rest (see tools/build-bookmarklet.js); its glpk.wasm downloads from GitHub on first use.
  const WASM_URL = "https://raw.githubusercontent.com/MMusa39/fc27-gallery-optimizer/main/vendor/glpk/glpk.wasm";
  let glpkP = null;
  async function engine() {
    if (!window.GalleryGLPK) return null;
    if (!glpkP) glpkP = (window.__gxGlpkWasm || !window.__gxRepoFetch
      ? fetch(window.__gxGlpkWasm || WASM_URL).then(r => { if (!r.ok) throw new Error("HTTP " + r.status); return r.arrayBuffer(); })
      : window.__gxRepoFetch("vendor/glpk/glpk.wasm", "buffer"))
      .then(b => window.GalleryGLPK({ wasmBinary: new Uint8Array(b) }))
      .then(g => { window.__gxGlpkOk = true; return g; })
      .catch(e => { glpkP = null; console.warn("[gx] GLPK didn't load", e); return null; });
    const g = await glpkP;
    return g ? { solve: async (lp, options) => g.solve(lp, options) } : null;
  }

  // ---------- the open challenge ----------
  let current = null;
  // A squad challenge is on screen while any of these views shows it: the requirements panel beside the
  // squad (computer layout) or the squad view itself (the only one on a phone, where the panel opens only
  // when you tap the requirements). The button stays until all of them are gone.
  const live = new Set();
  function showing(view, ch) {
    if (!ch || !ch.eligibilityRequirements) return;
    live.add(view); current = ch; work = null; showFab(true);
  }
  function gone(view) {
    if (!live.delete(view)) return;
    for (const v of live) { try { const el = v.getRootElement && v.getRootElement(); if (el && !el.isConnected) live.delete(v); } catch (_) {} } // removed without notice
    if (live.size) return;
    current = null; showFab(false); closePanel();
  }
  function hookView(name, method) {
    const V = window[name];
    if (!V || !V.prototype || !V.prototype[method]) return false;
    if (V.prototype.__gxSbc) return true;
    const show = V.prototype[method], destroy = V.prototype.destroyGeneratedElements;
    V.prototype[method] = function (ch) { try { showing(this, ch); } catch (_) {} return show.apply(this, arguments); };
    if (destroy) V.prototype.destroyGeneratedElements = function () { try { gone(this); } catch (_) {} return destroy.apply(this, arguments); };
    V.prototype.__gxSbc = true;
    return true;
  }
  const hookPanel = () => hookView("UTSBCSquadDetailPanelView", "render") & hookView("UTSBCSquadOverviewView", "updateChallenge");
  // Work Area SBCs (FC 27 "one-click" challenges: add cards until their points reach a target).
  let work = null; // the Work Area screen's controller while it's open
  function hookWork() {
    const C = window.UTOneClickSBCWorkAreaViewController;
    if (!C || !C.prototype) return false;
    if (C.prototype.__gxSbc) return true;
    const appear = C.prototype.viewDidAppear, leave = C.prototype.viewWillDisappear;
    C.prototype.viewDidAppear = function () {
      const r = appear.apply(this, arguments);
      try { work = this; current = this.getViewModel().getChallenge(); showFab(true); } catch (_) {}
      return r;
    };
    C.prototype.viewWillDisappear = function () {
      try { if (work === this) { work = null; current = null; showFab(false); closePanel(); } } catch (_) {}
      return leave.apply(this, arguments);
    };
    C.prototype.__gxSbc = true;
    return true;
  }
  let tries = 0;
  const hookTimer = setInterval(() => { const a = hookPanel(), b = hookWork(); if ((a && b) || ++tries > 300) clearInterval(hookTimer); }, 1000);

  // ---------- requirements ----------
  // EA keys (SBCEligibilityKey) and scopes: 0 at least, 1 at most, 2 exactly.
  const OP = { 0: ">=", 1: "<=", 2: "=" };
  const FIELD = { 4: "nation", 5: "league", 6: "club", 7: "nation", 8: "league", 9: "club", 10: "nation", 11: "league", 12: "club" };
  const tierOf = c => c.tier || (c.rating >= 75 ? 3 : c.rating >= 65 ? 2 : 1);
  function reqLabel(r) { try { return r.buildString ? r.buildString() : ""; } catch (_) { return ""; } }
  function parseReqs(ch, N) {
    const out = [], skipped = [];
    let playerCount = 0;
    (ch.eligibilityRequirements || []).forEach((r, idx) => {
      const coll = (r.kvPairs && (r.kvPairs._collection || r.kvPairs)) || {};
      const entries = Object.entries(coll).map(([k, v]) => [Number(k), (Array.isArray(v) ? v : [v]).map(Number)]).filter(([k]) => k !== 41); // 41 goes with 40: "each player"
      const op = OP[r.scope] || ">=";
      const all = r.count == null || r.count < 0; // applies to every player
      const label = reqLabel(r);
      const add = q => out.push(Object.assign(q, { idx, label, raw: r }));
      // "every player matches" -> no player may fail; otherwise count the matching players
      const countOf = (match, sensitive, rarity) => all
        ? add({ type: "count", op: "<=", value: 0, match: c => !match(c), ratingSensitive: sensitive })
        : add({ type: "count", op, value: r.count, match, ratingSensitive: sensitive, rarity });
      if (!entries.length) return;
      if (entries.length > 1) { // several kinds in one rule: "players from X or Y"
        const ms = entries.map(([k, v]) => FIELD[k] ? (c => v.includes(c[FIELD[k]])) : k === 18 || k === 21 ? (c => v.includes(c.rareflag)) : k === 25 ? (c => (c.groups || []).some(g => v.includes(Number(g)))) : k === 15 ? (c => M.isIcon(c)) : null);
        if (ms.some(m => !m)) return skipped.push({ idx, label });
        return countOf(c => ms.some(m => m(c)), false, entries.some(([k]) => [15, 18, 21, 25].includes(k)));
      }
      const [key, v] = entries[0];
      switch (key) {
        case 19: add({ type: "teamRating", op, value: v[0] }); break;
        case 35: add({ type: "chem", op, value: v[0] }); break;
        case 36: add({ type: "playerChem", op: ">=", value: v[0] }); break;
        case 10: case 11: case 12: { const f = FIELD[key]; countOf(c => v.includes(c[f])); break; }
        case 21: case 18: countOf(c => v.includes(c.rareflag), false, true); break;
        case 25: countOf(c => (c.groups || []).some(g => v.includes(Number(g))), false, true); break;
        case 15: countOf(c => M.isIcon(c), false, true); break;
        case 30: countOf(c => c.firstOwner); break;
        case 3: { // player quality: bronze 1, silver 2, gold 3
          const q = v[0];
          const ok = op === ">=" ? (c => tierOf(c) >= q) : op === "<=" ? (c => tierOf(c) <= q) : (c => tierOf(c) === q);
          add({ type: "count", op: "<=", value: 0, match: c => !ok(c), ratingSensitive: true });
          break;
        }
        case 17: countOf(c => v.includes(tierOf(c)), true); break;
        case 40: { // OVR of each player (Work Area SBCs)
          const x = v[0], m = op === ">=" ? (c => c.rating >= x) : op === "<=" ? (c => c.rating <= x) : (c => c.rating === x);
          if (all) add({ type: "count", op: "<=", value: 0, match: c => !m(c), ratingSensitive: true });
          else add({ type: "count", op: ">=", value: r.count, match: m, ratingSensitive: true });
          break;
        }
        case 26: countOf(c => c.rating >= v[0], true); break;
        case 27: countOf(c => c.rating === v[0], true); break;
        case 28: countOf(c => c.rating <= v[0], true); break;
        case 4: case 5: case 6: add({ type: "same", field: FIELD[key], op, value: v[0] }); break;
        case 7: case 8: case 9: add({ type: "distinct", field: FIELD[key], op, value: v[0] }); break;
        case 2: if (N && v[0] < N) playerCount = v[0]; break; // fewer players than open slots
        default: skipped.push({ idx, label: label || `requirement type ${key}` });
      }
    });
    return { reqs: out, skipped, playerCount };
  }

  // ---------- the squad's slots ----------
  function posId(p) {
    if (p == null) return null;
    // EA's slot positions look like { id: 4 "RCB", typeId: 5 "CB" }; players are listed by the general
    // position (typeId), so that's the one to match.
    if (typeof p === "object") return posId(p.typeId ?? p.generalPosition ?? p.id ?? p.positionId);
    const n = Number(p);
    return Number.isFinite(n) ? n : null;
  }
  function readSlots(ch) {
    const sq = ch.squad;
    if (!sq) throw new Error("This challenge has no squad loaded yet. Open it once, then try again.");
    const field = sq.getFieldPlayers ? sq.getFieldPlayers() : (sq.getPlayers ? sq.getPlayers().slice(0, 11) : []);
    let form = null;
    try { form = (sq.getFormation && sq.getFormation()) || sq.formation || sq._formation || null; } catch (_) {}
    const gen = form && (form.generalPositions || form.positions || form._generalPositions);
    return field.map((slot, i) => {
      let p = null;
      try { p = slot.getPosition ? slot.getPosition() : null; } catch (_) {}
      p = posId(p ?? slot.position ?? slot.positionId ?? slot.generalPosition ?? (gen ? gen[i] : null));
      let brick = false; try { brick = !!(slot.isBrick && slot.isBrick()); } catch (_) {}
      let item = null; try { item = slot.item && slot.item.isValid && slot.item.isValid() ? slot.item : null; } catch (_) {}
      return { index: i, pos: p, brick, item };
    });
  }
  const posName = id => { try { return UTLocalizationUtil.positionIdToName(id, svc().Localization); } catch (_) { return String(id); } }; // eslint-disable-line no-undef

  // ---------- your cards ----------
  function toCard(it) {
    let tier = 0; try { tier = it.getTier ? it.getTier() : 0; } catch (_) {}
    let tradeable = true; try { tradeable = it.isTradeable ? it.isTradeable() : !it.untradeable; } catch (_) {}
    let loan = false; try { loan = !!(it.isLimitedUse && it.isLimitedUse()); } catch (_) {}
    let academy = false; try { academy = !!(it.isEnrolledInAcademy && it.isEnrolledInAcademy()); } catch (_) {}
    const def = it.definitionId;
    const positions = [...new Set([it.preferredPosition, ...(it.possiblePositions || [])].map(posId).filter(x => x != null))];
    let name = ""; try { name = A().playerName ? A().playerName({ id: String(def), defId: def, assetId: it.databaseId || it.assetId }) : ""; } catch (_) {}
    if (!name) try { name = it.getStaticData ? it.getStaticData().name : ""; } catch (_) {}
    return { id: String(it.id), item: it, definitionId: def, playerId: it.databaseId || it.assetId || (def & 16777215), name: name || "#" + def,
      rating: it.rating, club: it.teamId, league: it.leagueId, nation: it.nationId, rareflag: it.rareflag, groups: it.groups || [], tier,
      positions, pos: positions[0], tradeable, loan, academy, firstOwner: it.owners === 1, icon: it.rareflag === 12, hero: it.rareflag === 72,
      score: it.sbsScore || 0, value: it._marketAverage || 0 };
  }
  async function activeSquadIds() {
    try {
      const S = svc().Squad;
      const r = await A().observe(S.requestSquadById(S.getActiveSquadId()));
      const sq = (r && ((r.data && r.data.squad) || (r.response && r.response.squad))) || null;
      return new Set(sq ? sq.getPlayers().map(p => p.item && String(p.item.id)).filter(Boolean) : []);
    } catch (_) { return new Set(); }
  }
  async function gatherCards(f, say, leftOut) {
    const api = A();
    say("Reading your club…");
    const club = await api.pageAll(c => svc().Club.search(c), "club");
    let storage = [];
    if (f.storage) { say("Reading SBC storage…"); try { storage = await api.pageAll(c => svc().Item.searchStorageItems(c), "SBC storage"); } catch (_) {} }
    const active = f.excludeActive ? await activeSquadIds() : new Set();
    const seen = new Set();
    const cards = [];
    const inStorage = new Set(storage.map(it => it && it.id));
    for (const it of [...club, ...storage]) {
      if (!it || (it.isPlayer && !it.isPlayer())) continue;
      const c = toCard(it);
      c.storage = inStorage.has(it.id);
      if (seen.has(c.id)) continue;
      seen.add(c.id);
      const out = c.loan ? "on loan" : c.academy ? "in an evolution" : active.has(c.id) ? "in your active squad" : "";
      if (out) { if (leftOut) leftOut.push({ c, why: out }); continue; }
      cards.push(c);
    }
    return cards;
  }
  // Cards you never want used in an SBC, by card (definitionId: that version of the player), in club or storage.
  // Kept per FC account (persona), like the Gallery's history: each account has its own list.
  const PKEY = "gx-sbc-protected-v1";
  const pkey = () => { let id = ""; try { const p = A().persona && A().persona(); id = p && p.id ? String(p.id) : ""; } catch (_) {} return id ? PKEY + ":" + id : PKEY; };
  const loadP = () => {
    const k = pkey();
    try {
      let raw = localStorage.getItem(k);
      if (raw == null && k !== PKEY && localStorage.getItem(PKEY) != null) { // a list made before lists were per account goes to the first account that opens it
        raw = localStorage.getItem(PKEY); localStorage.setItem(k, raw); localStorage.removeItem(PKEY);
      }
      const o = JSON.parse(raw || "{}"); return o && typeof o === "object" ? o : {};
    } catch (_) { return {}; }
  };
  const saveP = o => { try { localStorage.setItem(pkey(), JSON.stringify(o)); } catch (_) {} };
  // Special cards: all, or (when off) only the types you allow, plus whatever the SBC itself requires.
  const spOk = (c, f) => f.specials || c.rareflag <= 1 || (f.spTypes || []).includes(c.rareflag);
  function applyFilters(cards, f) {
    const prot = loadP();
    return cards.filter(c => !(!c.buy && prot[c.definitionId]) &&
      c.rating >= f.minRating && c.rating <= f.maxRating &&
      (!f.untradeableOnly || !c.tradeable) &&
      f.quality.includes(tierOf(c)) &&
      spOk(c, f) &&
      !f.excluded.includes(c.id));
  }
  // What a card costs to use: tradeable cards their sell value (FUTNEXT price), untradeables nothing.
  // A tiny extra for higher-rated cards keeps valuable untradeables for later when cheaper ones do.
  // Coins decide. Between equally priced cards (above all free untradeables), a small extra of 0.5% of
  // what EA values the card at keeps the more valuable ones for later.
  const roughValue = r => (r < 65 ? 150 + r : r < 75 ? 200 + (r - 65) * 10 : r < 80 ? 500 : r < 83 ? 900 : Math.round(Math.pow(r - 81, 2.6) * 400 + 600));
  // What using a card gives up: the fodder price of its rating (cheapest common card of that rating on the
  // market), even for untradeables, never less for a higher rating; special cards at least EA's own value.
  // Coins decide; this only chooses between equally priced cards (above all your free untradeables), and a
  // lower rating wins a tie, so cheap fodder goes first and better cards are kept.
  let fodderV = {};
  const valueOf = c => {
    const base = fodderV[c.rating] > 0 ? fodderV[c.rating] : roughValue(c.rating);
    return (c.rareflag > 1 && c.value > base ? c.value : base) + c.rating * 0.01;
  };
  const costOf = c => c.coins + 0.005 * valueOf(c);
  const FODDER_KEY = "gx-fodder-v1", FODDER_TTL = 60 * 60e3;
  async function loadFodder(ratings, say) {
    const api = A();
    let cache = {};
    try { cache = JSON.parse(localStorage.getItem(FODDER_KEY) || "{}"); } catch (_) {}
    const plat = platformKey();
    if (cache.plat !== plat || Date.now() - (cache.at || 0) > FODDER_TTL) cache = { plat, at: Date.now(), p: {} };
    const want = [...new Set(ratings)].filter(r => !(r in cache.p));
    if (want.length && api.marketCards && await api.futnextHere()) {
      const market = (await api.marketCards()).filter(c => c.rareflag <= 1);
      const ask = [];
      for (const r of want) ask.push(...market.filter(c => c.rating === r).slice(0, 12));
      if (ask.length) {
        const pr = await api.getPrices(ask.map(c => String(c.id)), (d, n) => say(`Getting fodder prices from FUTNEXT: ${d} of ${n}\u2026`));
        for (const c of ask) { const v = pr.prices[c.id]; if (v > 0 && !(cache.p[c.rating] <= v)) cache.p[c.rating] = v; }
      }
      for (const r of want) if (!(r in cache.p)) cache.p[r] = 0; // none priced: use the estimate
      try { localStorage.setItem(FODDER_KEY, JSON.stringify(cache)); } catch (_) {}
    }
    // Never cheaper for a higher rating.
    const out = {};
    let run = 0;
    for (let r = 40; r <= 99; r++) { const v = cache.p[r] > 0 ? cache.p[r] : 0; run = Math.max(run, v); if (run) out[r] = run; }
    fodderV = out;
  }
  async function priceCards(cards, say) {
    const api = A();
    try { await loadFodder(cards.map(c => c.rating), say); } catch (_) {}
    const trade = cards.filter(c => c.tradeable);
    let prices = {}, source = "none";
    if (trade.length && api.futnextHere && await api.futnextHere()) {
      say(`Getting prices for ${trade.length} tradeable cards from FUTNEXT…`);
      try { prices = (await api.getPrices([...new Set(trade.map(c => String(c.definitionId)))])).prices || {}; source = "futnext"; } catch (_) {}
    }
    const rough = roughValue;
    let estimated = 0;
    for (const c of cards) {
      if (!c.tradeable) c.coins = 0;
      else if (prices[c.definitionId] > 0) c.coins = prices[c.definitionId];
      else { c.coins = rough(c.rating); c.estimated = true; estimated++; }
      c.cost = costOf(c);
    }
    return { source, estimated };
  }

  // ---------- cards to buy ----------
  // Every card on the market (saved by Gallery Sync), priced through FUTNEXT. Only a shortlist is
  // priced: the likely-cheap cards for each rating and slot position, and cards that meet a rule.
  // ---------- rules that need particular cards (a TOTW, a league, ...) ----------
  const needsCards = q => q.type === "count" && q.op !== "<=" && q.value > 0;
  // Special cards an SBC demands (min. 1 TOTW) may come from outside the normal filters: ones you haven't
  // allowed, and ones above your maximum rating up to the separate cap for required cards (f.reqMax, blank =
  // the same maximum). Only as many as the rule needs; those under the normal maximum go first, then the
  // lowest rated. Returns those cards, how many a single squad may use, and the rules.
  const reqCap = f => Math.max(f.maxRating, Number(f.reqMax) || 0);
  const outside = (c, f) => !spOk(c, f) || c.rating > f.maxRating;
  function requiredSpecials(all, cards, reqs, f) {
    const usable = q => new Set(cards.filter(q.match).map(c => c.playerId)).size;
    const rules = reqs.filter(q => needsCards(q) && q.rarity && !cards.some(c => c.rareflag <= 1 && q.match(c)));
    const have = new Set(cards.map(c => c.id));
    const extra = rules.length ? applyFilters(all, Object.assign({}, f, { specials: true, maxRating: reqCap(f) })).filter(c => c.rareflag > 1 && !have.has(c.id) && rules.some(q => q.match(c))) : [];
    extra.sort((a, b) => (a.rating > f.maxRating ? 1 : 0) - (b.rating > f.maxRating ? 1 : 0) || a.rating - b.rating);
    const open = !f.specials || reqCap(f) > f.maxRating;
    return { cards: extra, rules, n: open ? rules.reduce((t, q) => t + Math.max(0, q.value - usable(q)), 0) : 0 };
  }
  // Why a rule can't be met: which of your matching cards each filter is keeping out.
  function whyMissing(all, leftOut, usable, reqs, f) {
    const prot = loadP(), ok = new Set(usable.map(c => c.id)), notes = [];
    const why = (c, q) => prot[c.definitionId] ? "on your never-use list" : f.excluded.includes(c.id) ? "excluded" : c.rating > (q.rarity && c.rareflag > 1 ? reqCap(f) : f.maxRating) ? (q.rarity && c.rareflag > 1 && f.reqMax > f.maxRating ? `rated above your cap of ${f.reqMax} for required cards` : `rated above your maximum of ${f.maxRating}`) : c.rating < f.minRating ? `rated below your minimum of ${f.minRating}`
      : f.untradeableOnly && c.tradeable ? "tradeable (you're using untradeables only)" : !f.quality.includes(tierOf(c)) ? "a quality you've unticked" : !spOk(c, f) ? "special cards you haven't allowed" : "";
    for (const q of reqs.filter(needsCards)) {
      const have = new Set(all.filter(c => ok.has(c.id) && q.match(c)).map(c => c.playerId)).size;
      if (have >= q.value) continue;
      const by = new Map();
      for (const x of [...all.filter(c => !ok.has(c.id)).map(c => ({ c, why: why(c, q) })), ...leftOut]) if (x.why && q.match(x.c)) by.set(x.why, (by.get(x.why) || 0) + 1);
      notes.push(`\u201c${q.label || "A requirement"}\u201d needs ${q.value} and ${have ? `only ${have} can be used` : "none can be used"}. ` + (by.size
        ? `You also have ${[...by].map(([w, n]) => `${n} ${w}`).join(", ")}.${q.rarity && [...by.keys()].some(w => w.startsWith("rated above")) ? ` To use one without raising the maximum for the other cards, set \u201cRequired special cards up to\u201d.` : ""}`
        : `No ${have ? "other " : ""}matching card was found in your club${f.storage ? " or SBC storage" : " (SBC storage isn't included)"}.`));
    }
    return notes.join(" ");
  }
  const POSID = { GK: 0, RWB: 2, RB: 3, CB: 5, LB: 7, LWB: 8, CDM: 10, RM: 12, CM: 14, LM: 16, CAM: 18, CF: 21, RW: 23, ST: 25, LW: 27 };
  const posIdOf = n => { if (typeof n === "number") return n; const E = window.PlayerPosition, v = E && E[n]; return typeof v === "number" ? v : POSID[n]; };
  async function marketPool(f, club, reqs, slots, say) {
    const api = A();
    if (!api.marketCards) return { error: "Cards to buy need the full extension (not the phone bookmark)." };
    const all = await api.marketCards();
    if (!all.length) return { error: "To suggest cards to buy, open the Gallery and press Sync once, so the optimizer knows every card on the market." };
    if (!(await api.futnextHere())) return { error: "Prices for cards to buy come from the FUTNEXT enhancer. Install it (or turn it on) and reload the Web App." };
    const owned = new Set(club.map(c => String(c.definitionId)));
    const cards = all.filter(c => !owned.has(String(c.id))).map(c => ({
      id: "m" + c.id, buy: true, item: null, definitionId: Number(c.defId || c.id), playerId: c.playerId, name: api.playerName ? api.playerName(c) : c.name,
      rating: c.rating, club: c.club, league: c.league, nation: c.nation, rareflag: c.rareflag, groups: [], tier: c.rating >= 75 ? 3 : c.rating >= 65 ? 2 : 1,
      positions: (c.positions || [c.pos]).map(posIdOf).filter(x => x != null), tradeable: true, firstOwner: false,
      icon: !!c.icon || c.rareflag === 12, hero: !!c.hero || c.rareflag === 72, score: c.score || 0 }))
      .filter(c => (slots.length ? c.positions.length : c.score > 0) && applyFilters([c], Object.assign({}, f, { untradeableOnly: false })).length)
      .filter(c => reqs.every(q => !(q.type === "count" && q.op === "<=" && q.value === 0) || !q.match(c)));
    const common = c => (c.rareflag <= 1 ? 0 : 1);
    const order = (a, b) => common(a) - common(b) || a.rating - b.rating;
    const pick = new Set();
    const byRating = new Map();
    cards.forEach(c => { if (!byRating.has(c.rating)) byRating.set(c.rating, []); byRating.get(c.rating).push(c); });
    const wanted = [...new Set(slots.map(s => s.pos))];
    for (const list of byRating.values()) {
      list.sort(order);
      if (!wanted.length) list.slice(0, 8).forEach(c => pick.add(c)); // Work Area: the likely-cheap cards of each rating
      for (const p of wanted) list.filter(c => c.positions.includes(p)).slice(0, 3).forEach(c => pick.add(c));
    }
    for (const q of reqs) if (q.type === "count" && q.op !== "<=") cards.filter(q.match).sort(order).slice(0, 80).forEach(c => pick.add(c));
    const short = [...pick].slice(0, 1200);
    const r = await api.getPrices(short.map(c => String(c.definitionId)), (d, n) => say(`Getting market prices from FUTNEXT: ${d} of ${n}…`));
    if (r.asked && r.failed === r.asked) return { error: "FUTNEXT didn't return prices. Make sure you're signed in to FUTNEXT, then try again." };
    const priced = short.filter(c => r.prices[c.definitionId] > 0);
    priced.forEach(c => { c.coins = r.prices[c.definitionId]; c.cost = costOf(c); });
    return { cards: priced };
  }

  // ---------- live market check ----------
  // A price only counts once at least 3 of that card are listed at or below it, so the price we use
  // is the 3rd-cheapest Buy Now listing. Searches go one at a time, 2-4 s apart (as FUTNEXT does),
  // to stay well clear of EA's search limits.
  const TIERS = [{ min: 100000, inc: 1000 }, { min: 50000, inc: 500 }, { min: 10000, inc: 250 }, { min: 1000, inc: 100 }, { min: 150, inc: 50 }, { min: 0, inc: 150 }];
  const tiers = () => (window.UTCurrencyInputControl && UTCurrencyInputControl.PRICE_TIERS) || TIERS; // eslint-disable-line no-undef
  const incAt = v => tiers().find(t => v >= t.min).inc;
  const roundStep = v => { v = Math.max(200, Math.round(v)); const i = incAt(v); return Math.round(v / i) * i; };
  const stepBelow = v => Math.max(150, v - incAt(v - 1));
  const LIVE_KEY = "gx-live-prices-v1", LIVE_TTL = 15 * 60e3;
  const liveCache = (() => { try { return JSON.parse(localStorage.getItem(LIVE_KEY) || "{}"); } catch (_) { return {}; } })();
  let lastSearch = 0, searches = 0;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  async function marketSearch(defId, maxBuy) {
    const gap = window.__gxSearchGapMs != null ? window.__gxSearchGapMs : 2000 + Math.random() * 2000;
    const wait = lastSearch + gap - Date.now();
    if (wait > 0) await sleep(wait);
    const c = new UTSearchCriteriaDTO(); // eslint-disable-line no-undef
    c.type = "player"; c.defId = [defId]; c.maxBuy = maxBuy;
    try { c.category = SearchCategory.ANY; } catch (_) {} // eslint-disable-line no-undef
    const bids = [0, 150, 200, 250, 300].filter(b => b < maxBuy - 100);
    c.minBid = bids[Math.floor(Math.random() * bids.length)] || 0; // varies the search, as the Web App's own repeat searches do
    try { svc().Item.clearTransferMarketCache(); } catch (_) {}
    const r = await A().observe(svc().Item.searchTransferMarket(c, 1));
    lastSearch = Date.now(); searches++;
    if (!r || !r.success) { const e = new Error("EA stopped answering market searches" + (r && r.status ? ` (status ${r.status})` : "")); e.market = true; throw e; }
    const items = (r.data && r.data.items) || (r.response && r.response.items) || [];
    if (items.some(i => i.definitionId !== defId)) return { prices: [], full: false }; // EA filled in other cards: none of this one
    const prices = items.map(i => { try { return (i._auction || i.getAuctionData()).buyNowPrice; } catch (_) { return 0; } })
      .filter(p => p > 0 && p <= maxBuy).sort((a, b) => a - b);
    return { prices, full: items.length >= 20 };
  }
  // -> { price } (3rd-cheapest listing) or { price: null, cap } when fewer than 3 are listed up to `cap`.
  async function livePrice(defId, ref) {
    const key = platformKey() + ":" + defId, hit = liveCache[key];
    if (hit && Date.now() - hit[1] < LIVE_TTL) return { price: hit[0], cached: true };
    let cap = roundStep(ref), found = null;
    for (let k = 0; k < 4 && !found; k++) {
      const r = await marketSearch(defId, cap);
      if (r.prices.length >= 3) found = { price: r.prices[2], full: r.full };
      else cap = roundStep(cap * (k < 2 ? 1.2 : 1.5));
    }
    if (!found) return { price: null, cap: stepBelow(cap) };
    // A full page may hide cheaper listings: look lower while 3 or more still show up.
    for (let k = 0; k < 3 && found.full; k++) {
      const r = await marketSearch(defId, stepBelow(found.price));
      if (r.prices.length >= 3) found = { price: r.prices[2], full: r.full }; else break;
    }
    liveCache[key] = [found.price, Date.now()];
    try { localStorage.setItem(LIVE_KEY, JSON.stringify(liveCache)); } catch (_) {}
    return { price: found.price };
  }
  const platformKey = () => { try { return A().platform(); } catch (_) { return "x"; } };

  // ---------- placing the squad (never submits) ----------
  async function fillSquad(ch, plan) {
    const sq = ch.squad;
    const slots = readSlots(ch);
    const all = sq.getPlayers ? sq.getPlayers() : [];
    const byIndex = new Map(plan.map(p => [p.index, p.card]));
    const items = all.map((slot, i) => {
      const c = byIndex.get(i);
      if (!c) return i < slots.length && slots[i].brick ? null : null;
      const e = new UTItemEntity(); // eslint-disable-line no-undef
      if (c.buy) { e.id = c.definitionId; e.definitionId = c.definitionId; e.concept = true; e.stackCount = 1; return e; } // a placeholder to buy
      Object.assign(e, c.item); e.concept = false; // your own card, as the Web App's own items are copied
      return e;
    });
    sq.removeAllItems();
    sq.setPlayers(items, true);
    await A().observe(svc().SBC.saveChallenge(ch));
    let loaded = null;
    try { const r = await A().observe(svc().SBC.sbcDAO.loadChallenge(ch.id, ch.isInProgress ? ch.isInProgress() : true)); loaded = r && ((r.data && r.data.squad) || (r.response && r.response.squad)); } catch (_) {} // EA answers in response.squad
    if (loaded && loaded.getPlayers) sq.setPlayers(loaded.getPlayers().map(p => (p && (p.getItem ? p.getItem() : p.item)) || null), true);
    try { ch.onDataChange && ch.onDataChange.notify({ squad: sq }); } catch (_) {}
    // EA's own check of each requirement
    return (ch.eligibilityRequirements || []).map(r => { let met = null; try { met = ch.isRequirementMet ? !!ch.isRequirementMet(r) : null; } catch (_) {} return { label: reqLabel(r), met }; });
  }

  // ---------- panel ----------
  const KEY = "gx-sbc-filters-v1";
  const defaults = { minRating: 40, maxRating: 99, untradeableOnly: false, quality: [1, 2, 3], specials: true, spTypes: [], excludeActive: true, storage: true, excluded: [], reqMax: 0, seconds: 8, buyIfNeeded: true, buyAlways: false, liveCheck: true,
    mode: "cheap", rbIgnorePos: true, rbSort: "asc", rbStorageFirst: true, rbMaxRounds: 20 };
  const loadF = () => { try { return Object.assign({}, defaults, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (_) { return Object.assign({}, defaults); } };
  const saveF = f => { try { localStorage.setItem(KEY, JSON.stringify(f)); } catch (_) {} };
  let host = null, root = null, fab = null, state = { busy: false, msg: "", result: null, check: null };

  const CSS = `
    :host{all:initial} [hidden]{display:none!important}
    .fab{position:fixed;right:18px;bottom:76px;z-index:2147483000;background:#1d6ff2;color:#fff;border:0;border-radius:24px;padding:11px 18px;font:800 13px/1 system-ui,sans-serif;letter-spacing:.08em;box-shadow:0 6px 20px rgba(0,0,0,.45);cursor:pointer}
    .wrap{position:fixed;inset:0;z-index:2147483001;background:rgba(3,8,16,.72);display:flex;align-items:flex-start;justify-content:center;overflow:auto;font:14px/1.4 system-ui,sans-serif;color:#e8f0fb}
    .card{background:#0c1626;border:1px solid #23344f;border-radius:16px;margin:28px 12px;width:min(980px,100%);padding:18px 20px;box-shadow:0 20px 60px rgba(0,0,0,.6)}
    h2{margin:0 0 4px;font-size:20px} h3{margin:16px 0 8px;font-size:14px;color:#9fb3cc;text-transform:uppercase;letter-spacing:.06em}
    .mut{color:#8ea3bd}.small{font-size:12px}.row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.sp{flex:1}
    .btn{background:#152338;border:1px solid #2a3d5a;color:inherit;border-radius:9px;padding:8px 13px;font:600 13px system-ui,sans-serif;cursor:pointer}
    .btn.pri{background:#22e3c3;color:#04201b;border-color:#22e3c3}.btn:disabled{opacity:.5;cursor:default}
    .reqs{display:grid;gap:4px}.req{background:#101d31;border:1px solid #1f3049;border-radius:8px;padding:6px 10px;font-size:13px}.req.skip{border-color:#7a5a12;color:#ffd36b}.req.ok{border-color:#1f7a5c}.req.no{border-color:#8a2a2a}
    .f{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:10px}
    label{display:flex;gap:8px;align-items:center;background:#101d31;border:1px solid #1f3049;border-radius:8px;padding:8px 10px}
    input[type=number]{width:62px;background:#0a1322;color:inherit;border:1px solid #2a3d5a;border-radius:6px;padding:4px}
    .tabs{display:flex;gap:6px;margin-top:14px;background:#0a1322;border:1px solid #23344f;border-radius:12px;padding:4px}
    .tab{flex:1;background:none;border:0;color:#9fb3cc;border-radius:9px;padding:9px 12px;font:700 13px system-ui,sans-serif;cursor:pointer}
    .tab.on{background:#1d6ff2;color:#fff}
    select{background:#0a1322;color:inherit;border:1px solid #2a3d5a;border-radius:6px;padding:4px;font:inherit}
    .stats{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px;margin-top:10px}.stat{background:#101d31;border:1px solid #1f3049;border-radius:10px;padding:10px}.stat b{display:block;font-size:18px;margin-top:2px}
    table{width:100%;border-collapse:collapse;margin-top:8px;font-size:13px}td,th{padding:6px 8px;border-bottom:1px solid #1c2b42;text-align:left}th{color:#8ea3bd;font-weight:600}
    .tag{display:inline-block;border-radius:10px;padding:1px 7px;font-size:11px;font-weight:700;background:#16263d}.tag.free{background:#123c2f;color:#5ff0c4}.tag.est{background:#3a2d12;color:#ffd36b}.tag.buy{background:#3a1d12;color:#ffb38a}.tag.ok{background:#123c2f;color:#5ff0c4}
    .x{background:none;border:0;color:#ff9b9b;cursor:pointer;font-size:12px}
    .note{background:#2a2108;border:1px solid #5a4510;color:#ffe2a0;border-radius:10px;padding:9px 12px;margin-top:10px;font-size:13px}
    .good{background:#0d2a20;border-color:#1f7a5c;color:#b6f5dc}
  `;
  function ensureHost() {
    if (host) return;
    host = document.createElement("div");
    host.id = "gx-sbc-host";
    document.documentElement.appendChild(host);
    root = host.attachShadow({ mode: "open" });
    root.innerHTML = `<style>${CSS}</style><button class="fab" hidden>SBC SOLVER</button><div class="wrap" hidden></div>`;
    fab = root.querySelector(".fab");
    fab.addEventListener("click", openPanel);
    root.querySelector(".wrap").addEventListener("click", onClick);
    root.querySelector(".wrap").addEventListener("change", onChange);
    root.querySelector(".wrap").addEventListener("input", e => {
      const t = e.target; if (!t.dataset || !t.dataset.pf) return;
      if (t.dataset.pf === "q") state.pq = t.value; else if (t.dataset.pf === "min") state.pmin = Number(t.value) || 0; else if (t.dataset.pf === "only") state.ponly = t.checked;
      drawPList();
    });
  }
  function showFab(on) { ensureHost(); fab.hidden = !on; }
  function closePanel() { if (root) root.querySelector(".wrap").hidden = true; }
  let lastRep = null; // the repeat plan survives closing the panel (you submit a round, then come back)
  function openPanel() {
    ensureHost();
    state = { busy: false, msg: "", result: null, check: null };
    if (lastRep && current && lastRep.chId === current.id) state.rep = lastRep;
    root.querySelector(".wrap").hidden = false; draw();
  }

  function priceCell(c) {
    if (!c.tradeable) return '<span class="tag free">untradeable</span>';
    const live = c.live && !c.thin ? ` <span class="tag ok" title="${c.ref !== c.coins ? "Reference price " + fmt(c.ref) + ". " : ""}At least 3 listed at or below this price.">market \u2713</span>` : "";
    const thin = c.thin ? ` <span class="tag est" title="Fewer than 3 listed up to ${fmt(c.thin)}">few listed</span>` : "";
    const v = c.buy ? `<span class="tag buy" title="Not owned: buy it yourself before submitting">to buy \u00b7 ${fmt(c.coins)}</span>` : c.estimated && !c.live ? `<span class="tag est">~${fmt(c.coins)}</span>` : fmt(c.coins);
    return v + live + thin;
  }
  // ---------- Never use in SBCs: browse your club and storage, tick the cards to keep out of every solution ----------
  function findCard(def) {
    const pools = [state.pcards || [], (state.result && (state.result.cards || (state.result.plan || []).map(x => x.card))) || [],
      ...((state.rep && state.rep.rounds) || []).map(r => r.squad.map(q => q.card))];
    for (const pool of pools) { const c = pool.find(x => x && x.definitionId === def); if (c) return c; }
    return null;
  }
  async function openProtect() {
    state.view = "protect"; state.pq = state.pq || ""; state.pmin = state.pmin || 0; state.ponly = false; state.pcards = null;
    draw();
    try {
      const own = await gatherCards({ storage: true, excludeActive: false }, () => {});
      const byDef = new Map();
      for (const c of own) { const k = c.definitionId, have = byDef.get(k); if (!have) byDef.set(k, Object.assign({ n: 1 }, c)); else { have.n++; have.storage = have.storage || c.storage; have.tradeable = have.tradeable || c.tradeable; } }
      state.pcards = [...byDef.values()].sort((a, b) => b.rating - a.rating || a.name.localeCompare(b.name));
    } catch (e) { state.pcards = []; state.perr = e.message || String(e); }
    if (state.view === "protect") drawPList();
  }
  const rarityLabel = rf => { if (!(rf > 1)) return ""; try { const t = svc().Localization.localize("item.raretype" + rf); return t && !/raretype/.test(t) ? t : ""; } catch (_) { return ""; } };
  // The special types to choose from: every one in the synced card list; without a sync, just TOTW.
  let spList = null;
  function spOptions() {
    if (!spList) {
      spList = [3];
      Promise.resolve(A().marketCards ? A().marketCards() : []).then(cs => {
        const all = new Set([3]); for (const c of cs || []) if (c.rareflag > 1) all.add(c.rareflag);
        if (all.size > 1) { spList = [...all]; if (!loadF().specials && !state.busy) draw(); }
      }).catch(() => {});
    }
    return spList.map(rf => ({ rf, name: rarityLabel(rf) || (rf === 3 ? "Team of the Week" : "") })).filter(o => o.name).sort((a, b) => a.name.localeCompare(b.name));
  }
  function protectHtml() {
    return `<div class="card">
      <div class="row"><div><h2>Never use in SBCs</h2><div class="mut small">Tick the cards the solver must never use, in any mode (Cheapest, Repeat, Work Area). It applies to every SBC and goes by card, so a player's other versions can still be used. Buy suggestions aren't affected. This list belongs to the FC account you're logged into.</div></div><span class="sp"></span><button class="btn pri" data-a="pdone">Done</button></div>
      <div class="f" style="margin-top:10px">
        <label style="flex:1">Search <input type="text" data-pf="q" value="${esc(state.pq)}" placeholder="player name" style="flex:1;width:auto"></label>
        <label>Rated at least <input type="number" data-pf="min" value="${state.pmin || ""}" min="40" max="99" style="width:60px"></label>
        <label><input type="checkbox" data-pf="only" ${state.ponly ? "checked" : ""}> Only ticked</label>
        <button class="x" data-a="pclear">untick all</button>
      </div>
      <div class="plist"></div>
    </div>`;
  }
  // Only the list is redrawn while typing, so the search box keeps its focus.
  function drawPList() {
    const box = root && root.querySelector(".plist");
    if (!box) return;
    const P = loadP(), ticked = Object.keys(P).length;
    if (!state.pcards) { box.innerHTML = `<p class="mut">Reading your club and SBC storage\u2026</p>`; return; }
    const q = (state.pq || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
    let list = state.pcards.filter(c => (!state.pmin || c.rating >= state.pmin) && (!state.ponly || P[c.definitionId]) && (!q || c.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().includes(q)));
    // ticked cards you no longer own still show under "Only ticked", so they can be unticked
    if (state.ponly) for (const d of Object.keys(P)) if (!state.pcards.some(c => String(c.definitionId) === d)) list.push({ definitionId: d, name: P[d].name || "#" + d, rating: P[d].r || "", rareflag: P[d].rf, gone: true });
    const shown = list.slice(0, 200);
    const sumRow = c => `<tr data-pick="${esc(c.definitionId)}" style="cursor:pointer"><td><input type="checkbox" ${P[c.definitionId] ? "checked" : ""} tabindex="-1" style="pointer-events:none"></td><td>${esc(c.name)}${rarityLabel(c.rareflag) ? ` <span class="tag">${esc(rarityLabel(c.rareflag))}</span>` : ""}${c.gone ? ' <span class="tag">not in club now</span>' : ""}${c.storage ? ' <span class="tag">storage</span>' : ""}${c.gone || c.tradeable ? "" : ' <span class="tag free">untradeable</span>'}${c.n > 1 ? ` <span class="mut small">\u00d7${c.n}</span>` : ""}</td><td>${c.rating}</td></tr>`;
    box.innerHTML = `<div class="mut small" style="margin-top:8px">${ticked} ticked \u00b7 ${list.length} shown of ${state.pcards.length} cards${list.length > shown.length ? ` (first ${shown.length}; narrow the search for more)` : ""}${state.perr ? ` \u00b7 couldn't read everything: ${esc(state.perr)}` : ""}</div>
      <table><tr><th></th><th>Card</th><th>OVR</th></tr>${shown.map(sumRow).join("")}</table>`;
  }
  // ---------- FUTNEXT price beside each card ----------
  // For every card shown, untradeables too. Shown for information only: the solver's costs don't use it.
  // Prices load after the squads are on screen and are written into their cells, without a redraw.
  let fnMap = new Map(), fnOff = false;
  const fnReset = () => { fnMap = new Map(); fnOff = false; }; // on each solve; FUTNEXT's answers are cached for an hour anyway
  const fnCell = c => `<td data-fn="${esc(c.definitionId)}">${fnText(c.definitionId)}</td>`;
  const fnText = d => { const v = fnMap.get(String(d)); return v > 0 ? fmt(v) : v === undefined && !fnOff ? '<span class="mut">\u2026</span>' : '<span class="mut">\u2013</span>'; };
  const fnTotal = cards => `<span data-fnsum="${esc(cards.map(c => c.definitionId).join(","))}">${fnSumText(cards.map(c => c.definitionId))}</span>`;
  function fnSumText(defs) {
    const vs = defs.map(d => fnMap.get(String(d)));
    if (!fnOff && vs.some(v => v === undefined)) return "\u2026";
    const known = vs.filter(v => v > 0);
    return known.length ? fmt(known.reduce((t, v) => t + v, 0)) + (known.length < vs.length ? ` (${vs.length - known.length} without a price)` : "") : "\u2013";
  }
  const FN_NOTE = "No FUTNEXT prices: the FUTNEXT enhancer isn't answering in this browser.";
  function fnPaint() {
    root.querySelectorAll("[data-fn]").forEach(el => { el.innerHTML = fnText(el.dataset.fn); });
    root.querySelectorAll("[data-fnsum]").forEach(el => { el.textContent = fnSumText(el.dataset.fnsum.split(",")); });
    root.querySelectorAll("[data-fnnote]").forEach(el => { el.textContent = fnOff ? FN_NOTE : ""; });
  }
  async function fnLoad() {
    const map = fnMap, ids = [...new Set([...root.querySelectorAll("[data-fn]")].map(el => el.dataset.fn))].filter(d => d && !map.has(d));
    if (fnOff || !ids.length) return;
    ids.forEach(d => map.set(d, undefined)); // asked for
    let prices = null;
    try { const api = A(); if (api.futnextHere && await api.futnextHere()) prices = (await api.getPrices(ids)).prices || {}; } catch (_) {}
    if (map !== fnMap) return; // solved again meanwhile
    if (prices) ids.forEach(d => map.set(d, prices[d] || 0)); else fnOff = true;
    fnPaint();
  }
  function draw() { drawPanel(); fnLoad(); }
  function drawPanel() {
    const wrap = root.querySelector(".wrap");
    if (state.view === "protect") { wrap.innerHTML = protectHtml(); drawPList(); return; }
    const ch = current;
    if (!ch) { wrap.innerHTML = `<div class="card"><h2>SBC solver</h2><p class="mut">Open an SBC challenge's squad first.</p><button class="btn" data-a="close">Close</button></div>`; return; }
    const f = loadF();
    let slots = [], parsed = { reqs: [], skipped: [] }, slotErr = "";
    const wi = work ? workInfo() : null;
    if (wi) { parsed = parseReqs(ch, 0); const each = parsed.reqs.filter(q => q.type === "count" && q.op === "<=" && q.value === 0); parsed.reqs.filter(q => !each.includes(q)).forEach(q => parsed.skipped.push({ idx: q.idx })); }
    else try { slots = readSlots(ch); parsed = parseReqs(ch, slots.filter(s => !s.brick).length); } catch (e) { slotErr = e.message; }
    const skippedIdx = new Set(parsed.skipped.map(s => s.idx));
    const reqs = (ch.eligibilityRequirements || []).map((r, i) => {
      const chk = state.check && state.check[i];
      const cls = skippedIdx.has(i) ? "skip" : chk ? (chk.met ? "ok" : chk.met === false ? "no" : "") : "";
      return `<div class="req ${cls}">${esc(reqLabel(r) || "Requirement " + (i + 1))}${skippedIdx.has(i) ? " — <b>not modelled; check it yourself</b>" : ""}${chk && chk.met != null ? (chk.met ? " ✔" : " ✖") : ""}</div>`;
    }).join("");
    const q = n => f.quality.includes(n) ? "checked" : "";
    const r = state.result;
    let res = "";
    if (state.combos && !r) {
      const C = state.combos;
      const rows = C.list.map((x, i) => `<tr><td><b>${esc(comboText(x.combo))}</b></td><td>${fmt(x.pts)}</td><td>${x.n}</td><td>${x.owned}${x.owned < x.n ? ` <span class="mut">(buy ${x.n - x.owned})</span>` : ""}</td><td>${fmt(x.coins)}</td><td>${x.buy ? fmt(x.buy) : '<span class="tag free">none</span>'}</td><td><button class="btn" data-combo="${i}">Use</button></td></tr>`).join("");
      res = `<h3>Rating combinations</h3>
        <div class="mut small">Ways to reach ${fmt(C.need)} points, ranked by fodder value: every card counts at the cheapest market price of its rating${C.futnext ? " (FUTNEXT)" : ""}, even if yours is untradeable, since it's an 84 (say) you could use elsewhere. Points are what a common card of that rating is worth (special versions are worth more). Your own cards fill each mix first; "To buy" is the coins for the rest.</div>
        ${C.prices && C.prices.length ? `<div class="mut small" style="margin-top:6px">Fodder prices: ${C.prices.map(([r, p]) => `<b>${r}</b> ${fmt(p)}`).join(" \u00b7 ")}</div>` : ""}
        ${C.futnext ? "" : `<div class="note">No FUTNEXT prices, so ratings are valued by a rough estimate and only mixes you can make from your own cards are listed.</div>`}
        ${C.list.length ? `<table><tr><th>Ratings</th><th>Points</th><th>Cards</th><th>You own</th><th>Fodder value</th><th>To buy</th><th></th></tr>${rows}</table>` : `<div class="note">No mix of ratings in your range reaches the target.</div>`}`;
    } else if (r && r.ok && r.kind === "work") {
      const owned = r.cards.filter(c => !c.buy).length, batches = Math.ceil(owned / r.limit);
      const rows = r.cards.map((c, i) => `<tr><td>${c.buy ? "" : Math.floor(r.cards.slice(0, i).filter(x => !x.buy).length / r.limit) + 1}</td><td>${esc(c.name)}${c.storage ? ' <span class="tag">storage</span>' : ""}</td><td>${c.rating}</td><td>${fmt(c.score)}</td><td>${priceCell(c)}</td>${fnCell(c)}<td><button class="x" data-x="${esc(c.id)}" title="Don't use this card">exclude</button>${c.buy ? "" : ` <button class="x" data-protect="${c.definitionId}" title="Never use this card in any SBC">never use</button>`}</td></tr>`).join("");
      res = `<h3>Solution</h3>
        <div class="stats"><div class="stat"><span class="mut small">Cost (sell value used${r.buyCoins ? " + buys" : ""})</span><b>${fmt(r.coins)}</b></div>${r.buyCoins ? `<div class="stat"><span class="mut small">Suggested buys: ${r.buys} card${r.buys === 1 ? "" : "s"}</span><b>${fmt(r.buyCoins)}</b></div>` : ""}<div class="stat"><span class="mut small">Points</span><b>${fmt(r.points)} / ${fmt(r.need)}</b></div><div class="stat"><span class="mut small">Cards</span><b>${r.cards.length}${batches > 1 ? ` (${batches} submissions)` : ""}</b></div><div class="stat"><span class="mut small">${r.combo ? "Your mix" : "Result"}</span><b>${r.combo ? esc(r.combo) : "Proven cheapest"}</b></div></div>
        ${r.combo && state.combos ? `<div class="row" style="margin-top:8px"><button class="btn" data-a="backcombos">\u2190 Other combinations</button></div>` : ""}
        ${batches > 1 ? `<div class="note">The Work Area takes ${r.limit} cards per submission, so this takes ${batches}. "Select" picks the first ${r.limit}; after you submit them, press Solve again.</div>` : ""}
        ${r.unmodelled ? `<div class="note">Some requirements aren't modelled (yellow); check them yourself.</div>` : ""}
        ${r.checked ? `<div class="note good">${r.checked} tradeable card${r.checked === 1 ? "" : "s"} checked on the market: each price is one at which at least 3 are listed.</div>` : ""}
        ${r.liveNote ? `<div class="note">${esc(r.liveNote)}</div>` : ""}
        ${r.estimated ? `<div class="note">${r.estimated} card prices are rough estimates (no FUTNEXT price).</div>` : ""}
        <div class="mut small">FUTNEXT total: ${fnTotal(r.cards)} <span data-fnnote>${fnOff ? FN_NOTE : ""}</span></div>
        <table><tr><th>Sub.</th><th>Player</th><th>OVR</th><th>Points</th><th>Value</th><th>FUTNEXT</th><th></th></tr>${rows}</table>
        <div class="row" style="margin-top:12px"><span class="mut small">Selecting only ticks cards in the Work Area${r.buys ? "; buy the suggested cards yourself" : ""}. It never buys or submits; you press Submit.</span><span class="sp"></span><button class="btn pri" data-a="fill" ${state.busy || !owned ? "disabled" : ""}>Select${batches > 1 ? ` first ${r.limit}` : ""} in Work Area</button></div>`;
    } else if (r && r.ok) {
      const rows = r.plan.map(p => `<tr><td>${esc(posName(p.pos))}</td><td>${esc(p.card.name)}</td><td>${p.card.rating}</td><td>${p.chem}</td><td>${priceCell(p.card)}</td>${fnCell(p.card)}<td><button class="x" data-x="${esc(p.card.id)}" title="Don't use this card">exclude</button>${p.card.buy ? "" : ` <button class="x" data-protect="${p.card.definitionId}" title="Never use this card in any SBC">never use</button>`}</td></tr>`).join("");
      res = `<h3>Solution</h3>
        <div class="stats"><div class="stat"><span class="mut small">Cost (sell value used${r.buyCoins ? " + buys" : ""})</span><b>${fmt(r.coins)}</b></div>${r.buyCoins ? `<div class="stat"><span class="mut small">Suggested buys: ${r.buys} card${r.buys === 1 ? "" : "s"}</span><b>${fmt(r.buyCoins)}</b></div>` : ""}<div class="stat"><span class="mut small">Squad rating</span><b>${r.check.rating}</b></div><div class="stat"><span class="mut small">Chemistry</span><b>${r.check.teamChem}</b></div><div class="stat"><span class="mut small">Result</span><b>${r.proven ? "Proven cheapest" : "Best found"}</b></div></div>
        ${!r.proven && r.floor != null ? `<div class="note">No squad can cost less than ${fmt(r.floor)} (cheapest with chemistry left out). This one costs ${fmt(r.coins)}.</div>` : ""}
        ${r.checked ? `<div class="note good">${r.checked} tradeable card${r.checked === 1 ? "" : "s"} checked on the market: each price is one at which at least 3 are listed.${r.proven ? " \u201cProven cheapest\u201d uses those prices, and FUTNEXT prices for cards it didn't pick." : ""}</div>` : ""}
        ${r.liveNote ? `<div class="note">${esc(r.liveNote)}</div>` : ""}
        ${r.estimated ? `<div class="note">${r.estimated} card prices are rough estimates (no FUTNEXT price).</div>` : ""}
        <div class="mut small">FUTNEXT total: ${fnTotal(r.plan.map(p => p.card))} <span data-fnnote>${fnOff ? FN_NOTE : ""}</span></div>
        <table><tr><th>Slot</th><th>Player</th><th>OVR</th><th>Chem</th><th>Value</th><th>FUTNEXT</th><th></th></tr>${rows}</table>
        <div class="row" style="margin-top:12px"><span class="mut small">Placing replaces the players in this squad${r.buys ? ". Cards to buy go in as placeholders: buy them yourself" : ""}. It never buys or submits; you press Submit.</span><span class="sp"></span><button class="btn pri" data-a="fill" ${state.busy ? "disabled" : ""}>Place in squad</button></div>`;
    } else if (r && !r.ok) res = `<div class="note">${esc(r.reason || "No squad found.")}</div>`;
    const repeat = !wi && f.mode === "repeat";
    if (repeat) res = state.rep ? repeatHtml(state.rep, f) : r && !r.ok ? res : ""; // an error still shows
    wrap.innerHTML = `<div class="card">
      <div class="row"><div><h2>${esc(ch.name || "SBC")}</h2><div class="mut small">${wi ? `Cheapest cards to reach ${fmt(wi.target)} points${wi.done ? ` (${fmt(wi.done)} already submitted)` : ""}` : repeat ? "Fills the squad like EA's squad builder, round after round, to show how many times you can do this SBC" : "Cheapest squad"} from your club${f.storage ? " and SBC storage" : ""}. Untradeable cards count as free; tradeable cards cost what you could sell them for.</div></div><span class="sp"></span><button class="btn" data-a="close">Close</button></div>
      ${slotErr ? `<div class="note">${esc(slotErr)}</div>` : ""}
      ${slots.length && slots.some(s => !s.brick && s.pos == null) ? `<div class="note">Couldn't read this formation's positions, so chemistry can't be worked out yet.</div>` : ""}
      ${wi ? "" : `<div class="tabs"><button class="tab ${repeat ? "" : "on"}" data-mode="cheap">Cheapest squad</button><button class="tab ${repeat ? "on" : ""}" data-mode="repeat">Repeat (squad builder)</button></div>`}
      <h3>Requirements</h3><div class="reqs">${reqs || '<span class="mut">None</span>'}</div>
      <h3>Filters</h3>
      <div class="f">
        ${repeat ? `<label><input type="checkbox" data-f="rbIgnorePos" ${f.rbIgnorePos ? "checked" : ""}> Ignore position</label>
        <label>Sort <select data-f="rbSort"><option value="asc" ${f.rbSort === "asc" ? "selected" : ""}>Rating low to high</option><option value="desc" ${f.rbSort === "desc" ? "selected" : ""}>Rating high to low</option></select></label>
        <label><input type="checkbox" data-f="rbStorageFirst" ${f.rbStorageFirst ? "checked" : ""}> Prioritize SBC storage</label>
        <label>Up to <input type="number" data-f="rbMaxRounds" value="${f.rbMaxRounds}" min="1" max="100"> rounds</label>` : ""}
        <label>Rating <input type="number" data-f="minRating" value="${f.minRating}" min="40" max="99"> to <input type="number" data-f="maxRating" value="${f.maxRating}" min="40" max="99"></label>
        ${wi ? "" : `<label title="For special cards the SBC demands, like a TOTW. Uses only as many as it needs, the lowest rated first. Blank: same maximum as the other cards.">Required special cards up to <input type="number" data-f="reqMax" value="${f.reqMax || ""}" min="40" max="99" placeholder="same"></label>`}
        <label><input type="checkbox" data-f="untradeableOnly" ${f.untradeableOnly ? "checked" : ""}> Only my untradeables (buys still suggested)</label>
        <label><input type="checkbox" data-q="1" ${q(1)}> Bronze <input type="checkbox" data-q="2" ${q(2)}> Silver <input type="checkbox" data-q="3" ${q(3)}> Gold</label>
        <label title="Off: only the special cards an SBC requires, and the types you allow here"><input type="checkbox" data-f="specials" ${f.specials ? "checked" : ""}> Allow all special cards</label>
        ${f.specials ? "" : `<label style="flex-wrap:wrap">Only allow ${f.spTypes.map(rf => `<span class="tag">${esc(rarityLabel(rf) || "Type " + rf)} <button class="x" data-spdel="${rf}" title="Don't allow">\u2715</button></span>`).join("")}<select data-spadd><option value="">${f.spTypes.length ? "+ another type" : "ones the SBC requires, or add a type"}</option>${spOptions().filter(o => !f.spTypes.includes(o.rf)).map(o => `<option value="${o.rf}">${esc(o.name)}</option>`).join("")}</select></label>`}
        <label><input type="checkbox" data-f="excludeActive" ${f.excludeActive ? "checked" : ""}> Keep my active squad out</label>
        <label><input type="checkbox" data-f="storage" ${f.storage ? "checked" : ""}> Use SBC storage</label>
        ${repeat ? "" : `<label><input type="checkbox" data-f="buyIfNeeded" ${f.buyIfNeeded ? "checked" : ""}> Suggest cards to buy if my club can't do it</label>`}
        ${repeat ? "" : `<label><input type="checkbox" data-f="buyAlways" ${f.buyAlways ? "checked" : ""}> Also suggest cards to buy when that's cheaper than using my cards</label>`}
        ${repeat ? "" : `<label><input type="checkbox" data-f="liveCheck" ${f.liveCheck ? "checked" : ""}> Check prices on the market (3+ listed)</label>`}
        ${wi || repeat ? "" : `<label>Search for <input type="number" data-f="seconds" value="${f.seconds}" min="3" max="60"> seconds</label>`}
        ${f.excluded.length ? `<label>${f.excluded.length} excluded card${f.excluded.length === 1 ? "" : "s"} <button class="x" data-a="unexclude">clear</button></label>` : ""}
        <label>Never used: ${Object.keys(loadP()).length} <button class="x" data-a="protect">choose\u2026</button></label>
      </div>
      <div class="row" style="margin-top:14px"><span class="mut small">${esc(state.msg)}</span><span class="sp"></span>${wi ? `<button class="btn" data-a="combos" ${state.busy ? "disabled" : ""}>Rating combinations</button>` : ""}<button class="btn pri" data-a="solve" ${state.busy ? "disabled" : ""}>${state.busy ? "Solving…" : repeat ? "Solve repeats" : "Solve"}</button></div>
      ${res}
    </div>`;
  }
  function onChange(e) {
    const t = e.target, f = loadF();
    if (t.dataset.pf) { if (t.dataset.pf === "only") { state.ponly = t.checked; drawPList(); } return; }
    if (t.dataset.spadd != null) { if (t.value) { f.spTypes = [...new Set([...f.spTypes, Number(t.value)])]; saveF(f); draw(); } return; }
    if (t.dataset.q) { const n = Number(t.dataset.q); f.quality = t.checked ? [...new Set([...f.quality, n])] : f.quality.filter(x => x !== n); }
    else if (t.dataset.f) f[t.dataset.f] = t.type === "checkbox" ? t.checked : t.tagName === "SELECT" ? t.value : Number(t.value);
    saveF(f);
    if (t.dataset.f === "specials") draw();
    if (t.dataset.f === "mode") { state.result = null; state.check = null; state.msg = ""; draw(); }
  }
  function onClick(e) {
    const t = e.target.closest("[data-a],[data-x],[data-combo],[data-mode],[data-protect],[data-pick],[data-spdel]");
    if (!t) { if (e.target.classList.contains("wrap")) closePanel(); return; }
    if (t.dataset.mode) { const f = loadF(); f.mode = t.dataset.mode; saveF(f); state.result = null; state.check = null; state.msg = ""; draw(); return; }
    if (t.dataset.protect) { // "never use" on a card in a solution: protect it and solve again without it
      const P = loadP(), card = findCard(Number(t.dataset.protect));
      P[t.dataset.protect] = card ? { name: card.name, r: card.rating, rf: card.rareflag } : { name: "#" + t.dataset.protect };
      saveP(P);
      const f = loadF(); if (!work && f.mode === "repeat") repeatNow(); else solveNow();
      return;
    }
    if (t.dataset.pick) { // the club browser's checkbox rows
      const P = loadP(), d = t.dataset.pick, c = (state.pcards || []).find(x => String(x.definitionId) === d);
      if (P[d]) delete P[d]; else P[d] = c ? { name: c.name, r: c.rating, rf: c.rareflag } : { name: "#" + d };
      saveP(P); drawPList();
      return;
    }
    if (t.dataset.spdel) { const f = loadF(); f.spTypes = f.spTypes.filter(x => x !== Number(t.dataset.spdel)); saveF(f); draw(); return; }
    if (t.dataset.combo != null) { comboNow(Number(t.dataset.combo)); return; }
    if (t.dataset.x) { const f = loadF(); f.excluded = [...new Set([...f.excluded, t.dataset.x])]; saveF(f); if (!work && f.mode === "repeat") repeatNow(); else solveNow(); return; }
    const a = t.dataset.a;
    if (a === "close") closePanel();
    else if (a === "unexclude") { const f = loadF(); f.excluded = []; saveF(f); draw(); }
    else if (a === "protect") openProtect();
    else if (a === "pdone") { state.view = null; draw(); }
    else if (a === "pclear") { saveP({}); drawPList(); }
    else if (a === "solve") { if (!work && loadF().mode === "repeat") repeatNow(); else solveNow(); }
    else if (a === "placeround") placeRound();
    else if (a === "asksubmit" && state.rep) { state.rep.confirm = true; draw(); }
    else if (a === "nosubmit" && state.rep) { state.rep.confirm = false; draw(); }
    else if (a === "dosubmit") submitRounds();
    else if (a === "stopsubmit" && state.rep) { state.rep.halt = true; }
    else if (a === "combos") combosNow();
    else if (a === "backcombos") { state.result = null; state.msg = ""; draw(); }
    else if (a === "fill") placeNow();
  }
  const say = m => { state.msg = m; draw(); };

  // Checks the chosen tradeable cards on the market; if a price moves, solves again with it.
  // ---------- Work Area SBCs ----------
  function workInfo() {
    const vm = work.getViewModel(), ch = vm.getChallenge();
    const target = ch.scoreRequirement || 0, done = ch.submittedScore || 0;
    let limit = 30; try { limit = vm.getSelectionLimit() || 30; } catch (_) {}
    return { vm, ch, target, done, need: Math.max(0, target - done), limit };
  }
  async function solveWork(f) {
    const { ch, need, limit } = workInfo();
    const { reqs, skipped } = parseReqs(ch, 0);
    const each = reqs.filter(q => q.type === "count" && q.op === "<=" && q.value === 0); // rules every card must meet
    const other = reqs.filter(q => !each.includes(q));
    const eligible = c => c.score > 0 && each.every(q => !q.match(c));
    const cards = applyFilters(await gatherCards(f, say), f).filter(eligible);
    const priced = await priceCards(cards, say);
    const run = pool => { const pick = M.cover(pool, need); return pick ? { ok: true, cards: pick } : { ok: false, reason: "Your cards don't have enough points between them" }; };
    const canBuy = true; // "Untradeable only" is about your own cards; suggestions to buy are still allowed
    let pool = cards, r = f.buyAlways && canBuy ? { ok: false } : run(pool), marketNote = "";
    if (!r.ok && canBuy && (f.buyIfNeeded || f.buyAlways)) {
      say(f.buyAlways ? "Looking at market prices\u2026" : "Your cards don't reach the target. Looking for cards to buy\u2026");
      const m = await marketPool(f, cards, reqs, [], say);
      if (m.error) marketNote = m.error; else { pool = cards.concat(m.cards); r = run(pool); }
    }
    const lc = f.liveCheck && r.ok ? await checkLive(r, pool, run, x => x.cards) : { r, liveNote: "" };
    r = lc.r;
    if (!r.ok) {
      r.reason = (r.reason || "No selection found") + (marketNote ? ". " + marketNote : "") + (skipped.length || other.length ? ". Some requirements aren't modelled; see the list." : "");
      state.result = Object.assign(r, { kind: "work" }); state.msg = ""; return;
    }
    state.result = workResult(r.cards, need, limit, lc.liveNote, skipped.length + other.length, true);
    state.msg = `Done. ${cards.length} eligible cards checked.`;
    if (priced.source !== "futnext" && cards.some(c => c.tradeable)) state.msg += " Prices are rough estimates: install FUTNEXT for real prices.";
  }
  function workResult(cards, need, limit, liveNote, unmodelled, proven, combo) {
    // Most points first, so the first submission makes the most progress.
    const list = cards.slice().sort((a, b) => (a.buy - b.buy) || b.score - a.score);
    const buys = list.filter(c => c.buy);
    return { ok: true, kind: "work", cards: list, need, limit, proven, combo,
      coins: list.reduce((t, c) => t + c.coins, 0), points: list.reduce((t, c) => t + c.score, 0),
      buys: buys.length, buyCoins: buys.reduce((t, c) => t + c.coins, 0), liveNote,
      checked: list.filter(c => c.live).length, estimated: list.filter(c => c.estimated && !c.live).length, unmodelled };
  }

  // Rating combinations: every common card of a rating is worth the same points (84 = 830, 85 = 2,100,
  // 86 = 4,100 ...), so a Work Area target can be met by mixes of ratings. Mixes are ranked by fodder value:
  // each card counts at the cheapest market price of its rating, even if yours is untradeable (using it
  // still uses up an 84 you could use elsewhere). Your own cards fill a mix first; the rest are to buy.
  async function ratingCombos(f) {
    const api = A(), { ch, need, limit } = workInfo();
    const { reqs } = parseReqs(ch, 0);
    const each = reqs.filter(q => q.type === "count" && q.op === "<=" && q.value === 0);
    const eligible = c => each.every(q => !q.match(c));
    if (!api.marketCards) throw new Error("Rating combinations need the full extension.");
    const market = (await api.marketCards()).filter(c => c.score > 0 && c.rareflag <= 1);
    if (!market.length) throw new Error("Open the Gallery and press Sync once, so the optimizer knows every card's points.");
    // Base points of each rating: what its common cards are worth.
    const tally = {};
    for (const c of market) { const t = (tally[c.rating] = tally[c.rating] || {}); t[c.score] = (t[c.score] || 0) + 1; }
    const base = {};
    for (const r in tally) base[r] = Number(Object.entries(tally[r]).sort((a, b) => b[1] - a[1])[0][0]);
    const ratings = Object.keys(base).map(Number)
      .filter(r => r >= f.minRating && r <= f.maxRating && base[r] * limit >= need && eligible({ rating: r, rareflag: 1, tier: r >= 75 ? 3 : r >= 65 ? 2 : 1 }))
      .sort((a, b) => b - a);
    if (!ratings.length) throw new Error("No rating in your filter range can reach the target.");
    // Your cards, by rating.
    const mine = applyFilters(await gatherCards(f, say), f).filter(c => c.score > 0 && eligible(c));
    await priceCards(mine, say);
    const own = {};
    for (const c of mine) (own[c.rating] = own[c.rating] || []).push(c);
    for (const r in own) own[r].sort((a, b) => a.cost - b.cost);
    // Cheapest common card of each rating on the market (FUTNEXT prices).
    const fodder = {};
    if (await api.futnextHere()) {
      const ask = [];
      for (const r of ratings) ask.push(...market.filter(c => c.rating === r).slice(0, 60));
      const pr = await api.getPrices(ask.map(c => String(c.id)), (d, n) => say(`Getting fodder prices from FUTNEXT: ${d} of ${n}\u2026`));
      for (const c of ask) {
        const p = pr.prices[c.id];
        if (p > 0 && (!fodder[c.rating] || p < fodder[c.rating].coins)) fodder[c.rating] = { card: c, coins: p };
      }
    }
    const unit = r => (fodder[r] ? fodder[r].coins : roughValue(r)); // what one card of this rating is worth
    const costK = (r, k) => {
      const o = own[r] || [], owned = Math.min(k, o.length);
      const canBuy = !!fodder[r];
      if (k > o.length && !canBuy) return null;
      const buy = (k - owned) * (canBuy ? fodder[r].coins : 0);
      // Value ranks the mixes; a hair extra per card bought prefers your own cards when values tie.
      return { cost: k * unit(r) + (k - owned) * 0.01, coins: k * unit(r), buy, owned };
    };
    const MAXN = 400, top = [];
    const dfs = (i, pts, n, acc, combo) => {
      if (pts >= need) {
        top.push({ combo: combo.slice(), pts, n, cost: acc.cost, coins: acc.coins, buy: acc.buy, owned: acc.owned });
        top.sort((a, b) => a.cost - b.cost || a.n - b.n);
        if (top.length > MAXN) top.pop();
        return;
      }
      if (i >= ratings.length || n >= limit) return;
      if (top.length >= MAXN && acc.cost >= top[MAXN - 1].cost) return;
      const r = ratings[i], p = base[r];
      for (let k = Math.min(limit - n, Math.ceil((need - pts) / p)); k >= 0; k--) {
        const c = k ? costK(r, k) : { cost: 0, coins: 0, buy: 0, owned: 0 };
        if (!c) continue;
        if (k) combo.push([r, k]);
        dfs(i + 1, pts + k * p, n + k, { cost: acc.cost + c.cost, coins: acc.coins + c.coins, buy: acc.buy + c.buy, owned: acc.owned + c.owned }, combo);
        if (k) combo.pop();
      }
    };
    dfs(0, 0, 0, { cost: 0, coins: 0, buy: 0, owned: 0 }, []);
    // Drop mixes another mix beats outright: no more cards, card for card no more fodder value, and no
    // more to buy (e.g. 6x84 + 83 when 6x84 + 81 does the job for less). Trade-offs stay.
    const vec = x => x.combo.flatMap(([r, k]) => Array(k).fill(unit(r))).sort((a, b) => b - a);
    const ratingsDesc = x => x.combo.flatMap(([r, k]) => Array(k).fill(r));
    top.sort((a, b) => a.cost - b.cost || a.buy - b.buy || a.n - b.n || ratingsDesc(a).reduce((t, r) => t + r, 0) - ratingsDesc(b).reduce((t, r) => t + r, 0));
    const kept = [];
    for (const b of top) {
      const vb = vec(b);
      const beaten = kept.some(a => { const va = vec(a); return a.n <= b.n && a.buy <= b.buy && va.every((v, i) => v <= vb[i]); });
      if (!beaten) kept.push(b);
    }
    const prices = ratings.filter(r => fodder[r]).map(r => [r, fodder[r].coins]);
    return { list: kept.slice(0, 15), prices, own, fodder, base, need, limit, futnext: Object.keys(fodder).length > 0 };
  }
  const comboText = combo => combo.map(([r, k]) => (k > 1 ? `${k}\u00d7` : "") + r).join(" + ");
  // Turns a chosen mix into cards: yours first, then the cheapest card of that rating to buy (checked live).
  async function useCombo(i, f) {
    const C = state.combos, x = C.list[i];
    const cards = [];
    for (const [r, k] of x.combo) {
      const o = (C.own[r] || []).slice(0, k);
      cards.push(...o);
      for (let j = o.length; j < k; j++) {
        const m = C.fodder[r].card, api = A();
        cards.push({ id: "m" + m.id + "#" + j, buy: true, item: null, definitionId: Number(m.defId || m.id), name: api.playerName ? api.playerName(m) : m.name,
          rating: m.rating, rareflag: m.rareflag, score: m.score, tradeable: true, coins: C.fodder[r].coins, cost: C.fodder[r].coins });
      }
    }
    let liveNote = "";
    if (f.liveCheck) {
      try {
        const seen = {};
        for (const c of cards.filter(c => c.buy)) {
          if (!seen[c.definitionId]) { say(`Checking the market: ${c.name}\u2026`); seen[c.definitionId] = await livePrice(c.definitionId, c.coins); }
          const lp = seen[c.definitionId];
          c.live = true; c.ref = c.coins;
          if (lp.price == null) { c.thin = lp.cap; liveNote = `Fewer than 3 of ${c.name} are listed up to ${fmt(lp.cap)}; the price shown may not hold.`; }
          else c.coins = lp.price;
        }
      } catch (e) { if (!e.market) throw e; liveNote = e.message + ", so some prices weren't checked."; }
    }
    const res = workResult(cards, C.need, C.limit, liveNote, 0, false, comboText(x.combo));
    return res;
  }

  // Selects the first submission's cards in the Work Area (as tapping them would). Never submits.
  function fillWork(list, limit) {
    const { vm } = workInfo();
    const tabs = vm._tabStates && vm._tabStates.keys ? [...vm._tabStates.keys()] : [];
    const storageTab = tabs.find(k => /stor/i.test(k)) || "storage", clubTab = tabs.find(k => /club/i.test(k)) || "club";
    vm.clearSelection();
    let n = 0;
    for (const c of list) {
      if (c.buy || n >= limit) continue;
      const it = c.item;
      vm._itemEntityMap.set(it.id, it); vm._itemScoreMap.set(it.id, c.score); vm._itemTabMap.set(it.id, c.storage ? storageTab : clubTab);
      if (vm.selectItem(it)) n++;
    }
    try { vm._recalculateSelectedScore(); } catch (_) {}
    for (const fn of ["_refreshSelectionControls", "_updateProgressBar", "_refreshCurrentPage"]) { try { work[fn](); } catch (_) {} }
    let points = null; try { points = vm.getSelectedScore(); } catch (_) {}
    return { n, points };
  }

  async function checkLive(r, pool, run, picked) {
    let liveNote = "";
    try {
      for (let round = 0; round < 6 && r.ok; round++) {
        const todo = picked(r).filter(c => c.tradeable && c.coins > 0 && !c.live);
        if (!todo.length) break;
        let changed = false;
        for (let i = 0; i < todo.length; i++) {
          const c = todo[i];
          say(`Checking the market: ${c.name} (${i + 1} of ${todo.length}, ${searches} searches so far)\u2026`);
          const lp = await livePrice(c.definitionId, c.coins);
          c.live = true; c.ref = c.coins;
          if (lp.price == null) {
            if (c.buy) { c.gone = true; changed = true; } // fewer than 3 for sale: don't plan on buying it
            else c.thin = lp.cap; // your card: keep it, but say the market is thin
            continue;
          }
          if (lp.price !== c.coins) { c.coins = lp.price; c.cost = costOf(c); changed = true; }
        }
        if (!changed) break;
        pool = pool.filter(c => !c.gone);
        say("Prices moved. Solving again\u2026");
        r = await run(pool);
      }
    } catch (e) {
      if (!e.market) throw e;
      liveNote = e.message + ", so some prices weren't checked. Try again in a few minutes.";
    }
    return { r, pool, liveNote };
  }

  async function solveNow() {
    if (state.busy || !current) return;
    const ch = current, f = loadF();
    state.busy = true; state.result = null; state.check = null; fnReset(); draw();
    try {
      if (work) { await solveWork(f); state.busy = false; draw(); return; }
      const allSlots = readSlots(ch);
      let slots = allSlots.filter(s => !s.brick);
      if (slots.some(s => s.pos == null)) throw new Error("Couldn't read this formation's positions.");
      const { reqs, skipped, playerCount } = parseReqs(ch, slots.length);
      if (playerCount && playerCount < slots.length) slots = slots.slice(0, playerCount); // only as many players as it asks for
      const leftOut = [], all = await gatherCards(f, say, leftOut);
      let cards = applyFilters(all, f), fBuy = f;
      const must = requiredSpecials(all, cards, reqs, f);
      if (must.n) {
        cards = cards.concat(must.cards); fBuy = Object.assign({}, f, { specials: true, maxRating: reqCap(f) });
        reqs.push({ type: "count", op: "<=", value: must.n, match: c => outside(c, f), label: `At most ${must.n} card${must.n === 1 ? "" : "s"} outside your filters` });
      }
      const priced = await priceCards(cards, say);
      say(`Searching ${cards.length} cards…`);
      const eng = await engine();
      const slotList = slots.map(s => ({ pos: s.pos, index: s.index }));
      const run = pool => M.solve(eng, pool, slotList, reqs, {
        timeMs: f.seconds * 1000,
        onProgress: p => { state.msg = `Searching… best so far ${fmt(p.cost)}`; const el = root.querySelector(".row .mut.small"); if (el) el.textContent = state.msg; },
      });
      const canBuy = true; // "Untradeable only" is about your own cards; suggestions to buy are still allowed
      let pool = cards;
      let r = f.buyAlways && canBuy ? { ok: false } : null;
      if (!r) {
        // Required cards from outside the filters: first with only the lowest rated, then, if no squad works, any of them.
        const low = new Set(), who = new Set();
        for (const c of must.n ? must.cards : []) if (who.size < must.n && !who.has(c.playerId)) { who.add(c.playerId); low.add(c.id); }
        if (low.size < must.cards.length && must.n) r = await run(cards.filter(c => low.has(c.id) || !outside(c, f)));
        if (!r || !r.ok) r = await run(pool);
      }
      let marketNote = "";
      if (!r.ok && canBuy && (f.buyIfNeeded || f.buyAlways)) {
        say(f.buyAlways ? "Looking at market prices…" : "Your club can't complete this. Looking for cards to buy…");
        const m = await marketPool(fBuy, cards, reqs, slots, say);
        if (m.cards && must.n) m.cards = m.cards.filter(c => !outside(c, f) || must.rules.some(q => q.match(c))); // only a required card may break your filters
        if (m.error) marketNote = m.error;
        else { say(`Searching ${cards.length} of your cards and ${m.cards.length} to buy…`); pool = cards.concat(m.cards); r = await run(pool); }
      }
      const lc = f.liveCheck && r.ok ? await checkLive(r, pool, run, x => x.squad.map(q => q.card)) : { r, pool, liveNote: "" };
      r = lc.r; pool = lc.pool;
      const liveNote = lc.liveNote;
      if (r.ok) {
        r.coins = r.squad.reduce((t, q) => t + q.card.coins, 0);
        r.liveNote = liveNote;
        r.checked = r.squad.filter(q => q.card.live).length;
        const buys = r.squad.filter(q => q.card.buy);
        r.buys = buys.length; r.buyCoins = buys.reduce((t, q) => t + q.card.coins, 0);
      } else if (marketNote) r.reason = (r.reason || "No squad found") + ". " + marketNote;
      if (r.ok) {
        const ch2 = M.chemistry(r.squad);
        r.plan = r.squad.map((q, j) => ({ index: q.slot.index, pos: q.slot.pos, card: q.card, chem: ch2[j] }));
        r.estimated = r.squad.filter(q => q.card.estimated && !q.card.live).length;
      }
      if (!r.ok && skipped.length) r.reason = (r.reason || "No squad found") + ". Some requirements aren't modelled; see the list.";
      if (!r.ok) { const w = whyMissing(all, leftOut, cards, reqs, f); if (w) r.reason = w + (marketNote ? " " + marketNote : ""); }
      if (r.ok && r.coins === 0) r.proven = true; // nothing can cost less than free
      state.result = r;
      state.msg = r.ok ? `Done in ${(r.ms / 1000).toFixed(1)} s${eng ? "" : " (no optimiser in this browser: search only)"}.` : "";
      if (priced.source !== "futnext" && cards.some(c => c.tradeable)) state.msg += " Prices are rough estimates: install FUTNEXT for real prices.";
    } catch (e) {
      state.result = { ok: false, reason: e.message || String(e) };
      state.msg = "";
    }
    state.busy = false;
    draw();
  }
  async function combosNow() {
    if (state.busy || !work) return;
    state.busy = true; state.result = null; state.combos = null; draw();
    try {
      state.combos = await ratingCombos(loadF());
      state.msg = `${state.combos.list.length} combinations.`;
    } catch (e) { state.result = { ok: false, kind: "work", reason: e.message || String(e) }; state.msg = ""; }
    state.busy = false; draw();
  }
  async function comboNow(i) {
    if (state.busy || !state.combos) return;
    state.busy = true; draw();
    try { state.result = await useCombo(i, loadF()); state.msg = "Here are the cards for that mix."; }
    catch (e) { state.result = { ok: false, kind: "work", reason: e.message || String(e) }; }
    state.busy = false; draw();
  }
  // ---------- Repeat with squad builder ----------
  // How often a repeatable SBC can be done from your cards, filled the way EA's squad builder does it: the
  // cards that pass your filters, sorted (SBC storage first if asked, then by rating, untradeables ahead of
  // tradeables at the same rating), each slot taking the first card that fits. A round that misses the squad
  // rating has its lowest cards swapped for the next ones up until it's reached. It never submits.
  function setOf(ch) {
    try {
      const R = svc().SBC.repository;
      const e = (R.sets && (R.sets.get(ch.setId) || R.sets.get(String(ch.setId)))) || (R.getSetById && R.getSetById(ch.setId));
      return (e && (e.value || e)) || null;
    } catch (_) { return null; }
  }
  function repeatsLeft(ch) {
    try {
      const set = setOf(ch);
      if (!set) return { n: Infinity, text: "unknown" };
      if (set.repeatabilityMode === "UNLIMITED") return { n: Infinity, text: "unlimited" };
      if (set.repeatabilityMode === "NON_REPEATABLE") return { n: 1, text: "once (not repeatable)", multi: set.challengesCount > 1 };
      const n = Math.max(0, Number(set.getRepeatsRemaining ? set.getRepeatsRemaining() : (set.repeats || 0) - (set.timesCompleted || 0)) || 0);
      return { n, text: `${n} more${set.repeatabilityMode === "REFRESH" ? " (until it refreshes)" : ""}`, multi: set.challengesCount > 1 };
    } catch (_) { return { n: Infinity, text: "unknown" }; }
  }
  function repeatPlan(cards, slots, reqs, f, cap, special) {
    const order = (a, b) => (f.rbStorageFirst ? (b.storage ? 1 : 0) - (a.storage ? 1 : 0) : 0) ||
      (f.rbSort === "desc" ? b.rating - a.rating : a.rating - b.rating) ||
      (a.tradeable ? 1 : 0) - (b.tradeable ? 1 : 0) || (a.rareflag > 1 ? 1 : 0) - (b.rareflag > 1 ? 1 : 0);
    const pool = cards.slice().sort(order);
    const mustPool = pool.concat(special || []); // cards outside the filters only for a rule that needs one, after any that fit
    const byRating = cards.slice().sort((a, b) => a.rating - b.rating || order(a, b));
    const fits = (c, pos) => f.rbIgnorePos || M.inPos(c, pos);
    const needRating = reqs.filter(q => q.type === "teamRating" && q.op !== "<=").reduce((m, q) => Math.max(m, q.value), 0);
    const counts = reqs.filter(q => q.type === "count");
    // Rules that need cards, scarcest first (one TOTW before ten golds): their places are filled first.
    const need = counts.filter(needsCards).map(q => ({ q, n: mustPool.filter(q.match).length })).sort((a, b) => a.n - b.n).map(x => x.q);
    const used = new Set(), rounds = [];
    let stop = "", missing = null;
    while (rounds.length < cap) {
      const squad = [], players = new Set(), free = slots.slice();
      const n = (q, skip, add) => squad.filter(x => x !== skip && q.match(x.card)).length + (add && q.match(add) ? 1 : 0);
      const under = (c, skip) => counts.every(q => q.op === ">=" || n(q, skip, c) <= q.value); // breaks no "at most" rule
      const put = (sl, c) => { free.splice(free.indexOf(sl), 1); squad.push({ index: sl.index, pos: sl.pos, card: c }); players.add(c.playerId); used.add(c.id); };
      missing = null;
      for (const q of need) {
        while (!missing && n(q) < q.value) {
          let sl = null;
          const c = mustPool.find(x => q.match(x) && !used.has(x.id) && !players.has(x.playerId) && under(x) && (sl = free.find(y => fits(x, y.pos))));
          if (c) put(sl, c); else missing = { q, left: mustPool.filter(x => q.match(x) && !used.has(x.id)).length };
        }
        if (missing) break;
      }
      if (missing) {
        squad.forEach(q => used.delete(q.card.id));
        if (rounds.length) stop = `Not enough cards left for another round: \u201c${missing.q.label || "a requirement"}\u201d needs ${missing.q.value} and you have ${missing.left} left.`;
        break;
      }
      for (const sl of free.slice()) {
        const c = pool.find(x => !used.has(x.id) && !players.has(x.playerId) && fits(x, sl.pos) && under(x));
        if (!c) break;
        put(sl, c);
      }
      if (squad.length < slots.length) {
        squad.forEach(q => used.delete(q.card.id));
        stop = rounds.length ? `Not enough cards left for another round (only ${squad.length} of ${slots.length} slots could be filled).` : `Your cards that pass these filters fill only ${squad.length} of ${slots.length} slots.`;
        break;
      }
      squad.sort((a, b) => a.index - b.index);
      // Raise the squad rating if the SBC asks for one: swap the lowest card for the next one up, and repeat,
      // never giving up a card another rule needs.
      const keeps = (c, q) => under(c, q) && counts.every(r => r.op === "<=" || n(r, q, c) >= r.value);
      for (let k = 0; needRating && M.squadRating(squad.map(q => q.card)) < needRating && k < 200; k++) {
        const low = squad.slice().sort((a, b) => a.card.rating - b.card.rating);
        let swapped = false;
        for (const q of low) {
          const others = new Set(squad.filter(x => x !== q).map(x => x.card.playerId));
          const up = byRating.find(x => x.rating > q.card.rating && !used.has(x.id) && !others.has(x.playerId) && fits(x, q.pos) && keeps(x, q));
          if (!up) continue;
          used.delete(q.card.id); used.add(up.id); q.card = up; swapped = true; break;
        }
        if (!swapped) break;
      }
      const ev = M.evaluate(squad.map(q => ({ slot: { pos: q.pos, index: q.index }, card: q.card })), reqs);
      const round = { squad, rating: ev.rating, chem: ev.teamChem };
      if (!ev.ok) {
        round.failed = ev.failed.map(q => q.label || "a requirement");
        if (!round.failed.length) round.failed = ["the same player twice"];
        squad.forEach(q => used.delete(q.card.id));
        rounds.push(round);
        stop = `Round ${rounds.length} can't meet the requirements with these filters, so the plan stops there.`;
        break;
      }
      rounds.push(round);
    }
    return { rounds, stop, missing };
  }
  async function repeatNow() {
    if (state.busy || !current || work) return;
    const ch = current, f = loadF();
    state.busy = true; state.result = null; state.check = null; fnReset(); draw();
    try {
      let slots = readSlots(ch).filter(s => !s.brick);
      if (!f.rbIgnorePos && slots.some(s => s.pos == null)) throw new Error("Couldn't read this formation's positions. Tick \u201cIgnore position\u201d.");
      const { reqs, skipped, playerCount } = parseReqs(ch, slots.length);
      if (playerCount && playerCount < slots.length) slots = slots.slice(0, playerCount);
      const fAll = Object.assign({}, f, { storage: f.storage || f.rbStorageFirst });
      const leftOut = [], all = await gatherCards(fAll, say, leftOut), cards = applyFilters(all, f);
      const special = requiredSpecials(all, cards, reqs, f).cards;
      const left = repeatsLeft(ch);
      const cap = Math.max(0, Math.min(f.rbMaxRounds || 20, left.n));
      const plan = cap ? repeatPlan(cards, slots, reqs, f, cap, special) : { rounds: [], stop: "EA doesn't allow any more repeats of this SBC right now." };
      if (cap && !plan.rounds.length) {
        const w = whyMissing(all, leftOut, cards.concat(special), reqs, fAll);
        plan.stop = w || plan.stop || (plan.missing ? `\u201c${plan.missing.q.label || "A requirement"}\u201d can't be met together with the other requirements using these cards.` : "");
      }
      const good = plan.rounds.filter(r => !r.failed);
      if (!plan.stop && good.length === cap && cap < left.n) plan.stop = `Stopped at ${cap} rounds (your \u201cUp to\u201d limit); you may have cards for more.`;
      state.rep = lastRep = { chId: ch.id, rounds: plan.rounds, stop: plan.stop, left, next: 0, size: slots.length, unmodelled: skipped.length,
        fromStorage: good.reduce((t, r) => t + r.squad.filter(q => q.card.storage).length, 0) };
      state.msg = `${good.length} round${good.length === 1 ? "" : "s"} from ${cards.length} cards.`;
    } catch (e) { state.rep = null; state.msg = ""; state.result = { ok: false, reason: e.message || String(e) }; }
    state.busy = false; draw();
  }
  function repeatHtml(R, f) {
    const good = R.rounds.filter(r => !r.failed).length;
    const rounds = R.rounds.map((rd, k) => {
      const rows = rd.squad.map(q => `<tr><td>${f.rbIgnorePos ? "" : esc(posName(q.pos))}</td><td>${esc(q.card.name)}${q.card.storage ? ' <span class="tag">storage</span>' : ""}${q.card.tradeable ? "" : ' <span class="tag free">untradeable</span>'}</td><td>${q.card.rating}</td>${fnCell(q.card)}<td><button class="x" data-x="${esc(q.card.id)}" title="Don't use this card">exclude</button>${q.card.buy ? "" : ` <button class="x" data-protect="${q.card.definitionId}" title="Never use this card in any SBC">never use</button>`}</td></tr>`).join("");
      return `<h3>Round ${k + 1}${rd.failed ? " \u2014 doesn't meet the requirements" : k < R.next ? " \u2014 placed" : ""}</h3>
        ${rd.failed ? `<div class="note">Fails: ${esc(rd.failed.join("; "))}</div>` : ""}
        <div class="mut small">Squad rating ${rd.rating}${f.rbIgnorePos ? "" : ` \u00b7 chemistry ${rd.chem}`} \u00b7 FUTNEXT total ${fnTotal(rd.squad.map(q => q.card))}</div>
        <table><tr><th>Slot</th><th>Player</th><th>OVR</th><th>FUTNEXT</th><th></th></tr>${rows}</table>`;
    }).join("");
    return `<h3>Repeat plan</h3>
      <div class="stats"><div class="stat"><span class="mut small">Times you can complete it</span><b>${good}</b></div><div class="stat"><span class="mut small">EA allows</span><b>${esc(R.left.text)}</b></div><div class="stat"><span class="mut small">Cards used</span><b>${good * R.size}</b></div><div class="stat"><span class="mut small">From SBC storage</span><b>${R.fromStorage}</b></div></div>
      ${R.stop ? `<div class="note">${esc(R.stop)}</div>` : ""}
      ${R.left.multi ? `<div class="note">This set has more than one challenge; the plan covers only this one.</div>` : ""}
      ${R.unmodelled ? `<div class="note">Some requirements aren't modelled (yellow); check them yourself.</div>` : ""}
      <div class="mut small" data-fnnote>${fnOff ? FN_NOTE : ""}</div>
      ${R.running ? `<div class="note good">Submitting round ${R.next + 1} of ${R.target}\u2026 <button class="btn" data-a="stopsubmit">Stop after this round</button></div>` : ""}
      ${R.confirm && !R.running ? approveHtml(R) : ""}
      <div class="row" style="margin-top:12px"><span class="mut small">Excluding a card plans every round again. "Place" fills this squad with one round for you to submit. "Submit rounds" does them all for you, after you approve the list.</span><span class="sp"></span>${R.next < good && !R.running ? `<button class="btn" data-a="placeround" ${state.busy ? "disabled" : ""}>Place round ${R.next + 1} in squad</button><button class="btn pri" data-a="asksubmit" ${state.busy ? "disabled" : ""}>Submit ${good - R.next} round${good - R.next === 1 ? "" : "s"}\u2026</button>` : ""}</div>
      ${rounds}`;
  }
  function approveHtml(R) {
    const todo = R.rounds.slice(R.next).filter(r => !r.failed), cards = todo.flatMap(r => r.squad.map(q => q.card));
    const trade = cards.filter(c => c.tradeable), top = cards.reduce((m, c) => Math.max(m, c.rating), 0);
    return `<div class="note"><b>Submit ${todo.length} round${todo.length === 1 ? "" : "s"}?</b> This uses ${cards.length} cards, gone for good: ${cards.filter(c => c.storage).length} from SBC storage, ${trade.length} tradeable, highest rated ${top}. Each round is placed, checked against EA's own requirement check, then submitted, about 4 seconds apart. It stops at the first round that doesn't check out or that EA refuses.
      <div class="row" style="margin-top:8px"><button class="btn pri" data-a="dosubmit">Yes, submit ${todo.length}</button><button class="btn" data-a="nosubmit">Cancel</button></div></div>`;
  }
  // Submits the planned rounds one after another, only after you approve. Before each submit, EA's own check
  // of every requirement has to pass and the squad has to hold exactly the planned cards.
  async function submitRounds() {
    const R = state.rep, ch = current;
    if (!R || !ch || state.busy || R.running) return;
    const set = setOf(ch);
    if (!set) { state.msg = "Couldn't find this SBC's set, so nothing was submitted."; R.confirm = false; draw(); return; }
    const todo = R.rounds.slice(R.next).filter(r => !r.failed);
    R.confirm = false; R.running = true; R.stop = ""; R.target = R.next + todo.length; R.halt = false;
    state.busy = true; draw();
    const wait = ms => new Promise(r => setTimeout(r, window.__gxSbcGapMs != null ? window.__gxSbcGapMs : ms));
    const chemOn = () => { try { return !!svc().Chemistry.isFeatureEnabled(); } catch (_) { return true; } };
    let done = 0, why = "";
    try {
      for (const rd of todo) {
        if (R.halt) { why = "Stopped as you asked."; break; }
        if (!ch.squad) { try { await A().observe(svc().SBC.loadChallenge(ch)); } catch (_) {} await wait(1500); }
        const check = await fillSquad(ch, rd.squad.map(q => ({ index: q.index, card: q.card })));
        state.check = check;
        const want = rd.squad.map(q => String(q.card.id)).sort();
        let have = [];
        try { have = ch.squad.getPlayers().map(p => { const it = p && (p.getItem ? p.getItem() : p.item); return it && it.isValid && !it.isValid() ? null : it && it.id; }).filter(x => x != null && !(typeof x === "number" && x <= 0)).map(String).sort(); } catch (_) {}
        if (have.join() !== want.join()) { why = `Round ${R.next + 1}: the squad didn't hold the planned cards after placing (a card may be gone), so it wasn't submitted.`; break; }
        if (check.some(c => c.met === false)) { why = `Round ${R.next + 1}: EA says ${check.filter(c => c.met === false).map(c => c.label).join("; ")} isn't met, so it wasn't submitted.`; break; }
        await wait(1500);
        let res = await A().observe(svc().SBC.submitChallenge(ch, set, true, chemOn()));
        if (res && !res.success && res.error && /CHEMISTRY/i.test(String(res.error.code || res.error))) {
          await wait(500); try { svc().Chemistry.resetCustomProfiles && svc().Chemistry.resetCustomProfiles(); await A().observe(svc().Chemistry.requestChemistryProfiles()); } catch (_) {}
          await wait(1000); res = await A().observe(svc().SBC.submitChallenge(ch, set, true, chemOn()));
        }
        if (!res || !res.success) { why = `EA refused round ${R.next + 1} (status ${(res && (res.status || (res.error && res.error.code))) || "?"}). Stopped.`; break; }
        R.next++; done++;
        state.msg = `Submitted ${done} of ${todo.length}\u2026`; draw();
        await wait(2500 + Math.random() * 1500);
      }
    } catch (e) { why = "Stopped by an error: " + (e.message || e); }
    R.running = false; state.busy = false;
    state.msg = `Submitted ${done} round${done === 1 ? "" : "s"}.${why ? " " + why : ""}${done ? " Rewards are in your Store/Unassigned." : ""}`;
    if (why) R.stop = why;
    try { ch.onDataChange && ch.onDataChange.notify({ squad: ch.squad }); } catch (_) {}
    draw();
  }
  async function placeRound() {
    const R = state.rep;
    if (!R || !current || state.busy) return;
    const rd = R.rounds[R.next];
    if (!rd || rd.failed) return;
    state.busy = true; say(`Placing round ${R.next + 1}\u2026`);
    try {
      state.check = await fillSquad(current, rd.squad.map(q => ({ index: q.index, card: q.card })));
      const unmet = state.check.filter(c => c.met === false).length;
      R.next++;
      state.msg = unmet ? `Placed round ${R.next}. EA reports ${unmet} requirement${unmet === 1 ? "" : "s"} not met; see the list.` : `Placed round ${R.next}. Submit it in the Web App, then open this challenge again${R.next < R.rounds.filter(r => !r.failed).length ? ` and place round ${R.next + 1}` : ""}.`;
    } catch (e) { state.msg = "Couldn't place the round: " + (e.message || e); }
    state.busy = false; draw();
  }
  window.__gxSbcState = () => state;
  async function placeNow() {
    if (!state.result || !state.result.ok || !current) return;
    if (state.result.kind === "work") {
      try {
        const r = state.result, done = fillWork(r.cards, r.limit), batches = Math.ceil(r.cards.filter(c => !c.buy).length / r.limit);
        state.msg = `Selected ${done.n} card${done.n === 1 ? "" : "s"}${done.points != null ? ` (${fmt(done.points)} points)` : ""} in the Work Area.` +
          (batches > 1 ? ` That's submission 1 of ${batches}: submit it, then press Solve again for the next.` : " Review and submit when you're happy.") +
          (r.buys ? ` Buy the ${r.buys} suggested card${r.buys === 1 ? "" : "s"} yourself first.` : "");
      } catch (e) { state.msg = "Couldn't select the cards: " + (e.message || e); }
      draw(); return;
    }
    state.busy = true; say("Placing the squad…");
    try {
      state.check = await fillSquad(current, state.result.plan);
      const unmet = state.check.filter(c => c.met === false).length;
      state.msg = unmet ? `Placed. EA reports ${unmet} requirement${unmet === 1 ? "" : "s"} not met; see the list.` : (state.result.buys ? `Placed. Buy the ${state.result.buys} suggested card${state.result.buys === 1 ? "" : "s"} yourself, then review and submit.` : "Placed. Review it in the Web App and submit when you're happy.");
    } catch (e) { state.msg = "Couldn't place the squad: " + (e.message || e); }
    state.busy = false; draw();
  }
})();
