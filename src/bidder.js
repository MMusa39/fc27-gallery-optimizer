// Auto-bid: on the Transfers screens, bids one amount you choose on cards of a rating you choose that end
// within a time you choose, until your Transfer Targets are full. In timed mode it keeps going for the
// minutes you set: clears outbid and lost cards from your targets, sends won cards where you choose,
// and bids again, repeating until the time is up (then it waits for its last bids and tidies up). It only runs while you've pressed Start,
// never bids above your amount, never uses Buy Now, paces itself like a person, and stops at the first
// sign of trouble from EA (captcha, not enough coins, targets full, or repeated errors).
(function () {
  "use strict";
  if (window.__gxBidLoaded) return;
  window.__gxBidLoaded = true;
  const svc = () => (typeof services !== "undefined" ? services : window.services); // eslint-disable-line no-undef
  const A = () => window.__gxApi || {};
  const fmt = n => Math.round(n).toLocaleString("en-US");
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const gap = (lo, hi) => (window.__gxBidGapMs != null ? window.__gxBidGapMs : lo + Math.random() * (hi - lo));

  // ---------- EA prices ----------
  const TIERS = [{ min: 100000, inc: 1000 }, { min: 50000, inc: 500 }, { min: 10000, inc: 250 }, { min: 1000, inc: 100 }, { min: 150, inc: 50 }, { min: 0, inc: 150 }];
  const tiers = () => (window.UTCurrencyInputControl && UTCurrencyInputControl.PRICE_TIERS) || TIERS; // eslint-disable-line no-undef
  const incAt = v => tiers().find(t => v >= t.min).inc;
  const validBid = v => { v = Math.max(150, Math.floor(v)); const i = incAt(v); return Math.floor(v / i) * i; }; // round down to a valid price
  const nextBid = a => (a.currentBid > 0 ? a.currentBid + incAt(a.currentBid) : a.startingBid); // the least EA accepts now
  const stepBelow = v => Math.max(0, v - incAt(Math.max(150, v - 1)));

  // ---------- which screens ----------
  const live = new Set();
  function hook(name) {
    const C = window[name];
    if (!C || !C.prototype || !C.prototype.viewDidAppear) return false;
    if (C.prototype.__gxBid) return true;
    const appear = C.prototype.viewDidAppear, leave = C.prototype.viewWillDisappear;
    C.prototype.viewDidAppear = function () { const r = appear.apply(this, arguments); try { live.add(this); showFab(true); } catch (_) {} return r; };
    C.prototype.viewWillDisappear = function () {
      try { live.delete(this); if (!live.size && !run) { showFab(false); closePanel(); } } catch (_) {}
      return leave ? leave.apply(this, arguments) : undefined;
    };
    C.prototype.__gxBid = true;
    return true;
  }
  const SCREENS = ["UTTransfersHubViewController", "UTMarketSearchFiltersViewController", "UTWatchListViewController"];
  let tries = 0;
  const timer = setInterval(() => { const ok = SCREENS.map(hook).every(Boolean); if (ok || ++tries > 300) clearInterval(timer); }, 1000);

  // ---------- settings ----------
  const KEY = "gx-bid-v1";
  const defaults = { mode: "fixed", rating: 86, rarity: 0, quality: "any", amount: 7000, maxMinutes: 5, maxCoins: 0, runMinutes: 0, sendTo: "club", keepGoing: false, maxSearches: 400 };
  const REGULAR = 0; // FC 27 files every regular (non-special) card under rarity 0
  const ANY = -1;
  const tierOf = r => (r >= 75 ? "gold" : r >= 65 ? "silver" : "bronze");
  // One rating at a time (minRating/maxRating are kept equal to it for the code below).
  const loadS = () => {
    let s;
    try { s = Object.assign({}, defaults, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (_) { s = Object.assign({}, defaults); }
    if (s.minRating && !s.ratingSet) s.rating = s.minRating; // settings saved by the earlier version
    s.rating = Number(s.rating) || 0; s.rarity = s.rarity === "" || s.rarity == null ? 0 : Number(s.rarity);
    if (!["any", "bronze", "silver", "gold"].includes(s.quality)) s.quality = "any";
    if (s.mode !== "cycle") s.mode = "fixed";
    s.minRating = s.rating || 0; s.maxRating = s.rating || 99;
    return s;
  };
  const saveS = s => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (_) {} };

  // ---------- EA calls ----------
  const observe = o => (A().observe ? A().observe(o) : new Promise(res => o.observe(window, (x, r) => { x.unobserve(window); res(r); })));
  const itemsOf = r => (r && ((r.data && r.data.items) || (r.response && r.response.items))) || [];
  const errOf = r => (r && (r.error && (r.error.code || r.error) || r.status)) || 0;
  const TARGETS_PILE = () => (window.ItemPile ? ItemPile.INBOX : 8); // eslint-disable-line no-undef
  function targetsLimit() { try { return repositories.Item.getPileSize(TARGETS_PILE()) || 50; } catch (_) { return 50; } } // eslint-disable-line no-undef
  async function targetsCount() {
    const r = await observe(svc().Item.requestWatchedItems());
    if (!r || !r.success) throw stop("Couldn't read your Transfer Targets" + (r && r.status ? ` (status ${r.status})` : ""));
    return itemsOf(r).length;
  }
  // EA's search ignores its rating filter, and a list of cards only searches the first one. So, like
  // FUTNEXT's rating search: take the players of your rating(s) from EA's own player list (players.json,
  // regular cards only), keep the cheapest few of each rating (FUTNEXT prices; those are the ones that go
  // for fodder bids), and search them one player at a time, in rotation. Each search finds that player's
  // cards whether or not anyone has bid on them yet.
  const PER_RATING = 8;
  const rarityName = rf => { if (rf === REGULAR) return "Regular"; try { const t = svc().Localization.localize("item.raretype" + rf); return t && !/raretype/.test(t) ? t : "Rarity " + rf; } catch (_) { return "Rarity " + rf; } };
  let rarities = null; // [[code, name, count]] from the cards the Gallery Sync saved
  async function loadRarities() {
    if (rarities) return rarities;
    const tally = {};
    try { for (const c of (A().marketCards ? await A().marketCards() : [])) if (c.rareflag > 1) tally[c.rareflag] = (tally[c.rareflag] || 0) + 1; } catch (_) {}
    rarities = Object.entries(tally).map(([k, n]) => [Number(k), rarityName(Number(k)), n]).sort((a, b) => a[1].localeCompare(b[1]));
    return rarities;
  }
  async function playerList() {
    if (Array.isArray(window.__gxPlayers)) return window.__gxPlayers; // tests
    const url = performance.getEntriesByType("resource").map(e => e.name).find(n => /\/items\/web\/players\.json/.test(n));
    if (!url) throw stop("Couldn't find EA's player list. Reload the Web App and try again.");
    const pj = await (await fetch(url)).json();
    return (pj.Players || []).map(p => ({ id: p.id, r: p.r, name: [p.f, p.l].filter(Boolean).join(" ") || p.c || "" }));
  }
  // Every player by name (EA's list, Icons included) for the Player box.
  let index = null;
  async function playerIndex() {
    if (index) return index;
    if (Array.isArray(window.__gxPlayers)) return (index = window.__gxPlayers.map(p => Object.assign({ key: (p.name || "").toLowerCase() }, p)));
    const url = performance.getEntriesByType("resource").map(e => e.name).find(n => /\/items\/web\/players\.json/.test(n));
    if (!url) return [];
    const pj = await (await fetch(url)).json();
    const fold = t => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    index = [...(pj.Players || []), ...(pj.LegendsPlayers || [])].map(p => {
      const full = [p.f, p.l].filter(Boolean).join(" "), name = p.c || full;
      return { id: p.id, r: p.r, name, key: fold(name + " " + full) };
    });
    return index;
  }
  const labelOf = p => `${p.name} (${p.r})`;
  // A chosen player: their regular card, or their special versions from the Gallery Sync's card list.
  async function pickPlayer(s) {
    const api = A(), mc = api.marketCards ? await api.marketCards() : [];
    const versions = mc.filter(c => Number(c.playerId || c.assetId) === s.playerId || Number(c.defId || c.id) === s.playerId)
      .map(c => ({ id: Number(c.defId || c.id), r: c.rating, rareflag: c.rareflag, name: s.playerName }));
    const base = { id: s.playerId, r: s.playerRating || 0, rareflag: REGULAR, name: s.playerName };
    if (!versions.some(v => v.id === base.id)) versions.unshift(base);
    let list = s.rarity === ANY ? versions : versions.filter(v => (s.rarity === REGULAR ? v.id === base.id : v.rareflag === s.rarity));
    if (s.rating) list = list.filter(v => !v.r || v.r === s.rating);
    if (s.quality !== "any") list = list.filter(v => !v.r || tierOf(v.r) === s.quality);
    return list;
  }
  // Rating + a special rarity: those exact cards (from the Gallery Sync's card list), cheapest first.
  async function pickSpecials(s, amount) {
    const api = A();
    const cards = (api.marketCards ? await api.marketCards() : []).filter(c => c.rating === s.rating && c.rareflag === s.rarity)
      .map(c => ({ id: Number(c.defId || c.id), r: c.rating, name: (api.playerName ? api.playerName(c) : c.name) || c.name || "#" + c.id }));
    if (!cards.length) return { players: [], priced: false };
    let prices = {};
    if (api.futnextHere && await api.futnextHere()) { try { prices = (await api.getPrices(cards.map(p => String(p.id)))).prices || {}; } catch (_) {} }
    const priced = Object.keys(prices).length > 0;
    if (!priced) return { players: cards, priced };
    const known = cards.map(p => Object.assign(p, { price: prices[p.id] || 0 })).filter(p => p.price > 0).sort((a, b) => a.price - b.price);
    const worth = known.filter(p => p.price <= amount * 1.6);
    if (!worth.length && known.length) return { players: [], priced, tooDear: known[0] };
    return { players: worth.slice(0, PER_RATING), priced };
  }
  async function pickPlayers(s, amount) {
    const api = A();
    const special = new Set();
    let synced = 0;
    try { for (const c of (api.marketCards ? await api.marketCards() : [])) { synced++; if (c.rareflag === 12 || c.rareflag === 72 || c.icon || c.hero) special.add(Number(c.defId || c.id)); } } catch (_) {}
    if (!synced) log("No Gallery Sync in this browser, so Heroes can't be told apart up front; any that come up are dropped after one search. (Syncing the Gallery here once avoids that.)");
    const players = (await playerList()).filter(p => p.r >= s.minRating && p.r <= s.maxRating && !special.has(p.id));
    let prices = {};
    if (players.length && api.futnextHere && await api.futnextHere()) {
      try { prices = (await api.getPrices(players.map(p => String(p.id)), (d, n) => log(`Getting prices from FUTNEXT: ${d} of ${n}\u2026`))).prices || {}; } catch (_) {}
    }
    const priced = Object.keys(prices).length > 0;
    const out = [];
    for (let r = s.minRating; r <= s.maxRating; r++) {
      const list = players.filter(p => p.r === r).map(p => Object.assign({}, p, { price: prices[p.id] || 0 }));
      if (!priced) { out.push(...list); continue; } // no prices: search them all
      const known = list.filter(p => p.price > 0).sort((a, b) => a.price - b.price);
      const worth = known.filter(p => p.price <= amount * 1.6);
      if (!worth.length && known.length) return { players: [], priced, tooDear: known[0] };
      out.push(...worth.slice(0, PER_RATING));
    }
    return { players: out, priced };
  }
  // target: { id } for one card, or { rarity } for every card of a rarity.
  function criteria(target, amount) {
    const c = new UTSearchCriteriaDTO(); // eslint-disable-line no-undef
    c.type = "player";
    if (target.id != null) c.defId = [target.id];
    else {
      if (target.rarity != null && target.rarity >= 0) c.rarities = [target.rarity];
      if (target.level && target.level !== "any") c.level = target.level;
    }
    c.maxBid = amount;                  // current bid, or starting price with no bids, up to your amount (each card is
                                        // checked below: with bids, your amount must beat the current bid by a step)
    c.minBuy = amount + incAt(amount);  // Buy Now above your amount (never a Buy Now)
    return c;
  }
  // EA gives an auction's id as a number in search results but as text in your Transfer Targets: compare as text.
  const tid = a => String(a && a.tradeId);
  const auction = it => { try { return it._auction || it.getAuctionData(); } catch (_) { return null; } };

  // ---------- your targets ----------
  const PILE = () => window.ItemPile || { CLUB: 7, TRANSFER: 5, PURCHASED: 6 }; // eslint-disable-line no-undef
  async function readTargets() {
    const r = await observe(svc().Item.requestWatchedItems());
    if (!r || !r.success) {
      if (errOf(r) === CAPTCHA) throw stop("EA wants a captcha. Stopped: solve it in the Web App before using the market again, and give it a rest.");
      throw stop("Couldn't read your Transfer Targets" + (r && r.status ? ` (status ${r.status})` : ""));
    }
    const items = itemsOf(r);
    // The list alone can carry stale auction states (a card you've been outbid on still showing you on top),
    // so refresh them, as the Web App and FUTNEXT do; EA updates the cards in place.
    if (items.length && svc().Item.refreshAuctions) {
      try {
        const rr = await observe(svc().Item.refreshAuctions(items));
        if (rr && !rr.success && errOf(rr) === CAPTCHA) throw stop("EA wants a captcha. Stopped: solve it in the Web App before using the market again, and give it a rest.");
      } catch (e) { if (e && e.stop) throw e; }
    }
    return items;
  }
  const is = (a, m) => { try { return !!a[m](); } catch (_) { return false; } };
  // When your targets are full (and at the end of a timed run): clears expired cards you didn't win and
  // sends won cards on. Cards still running, outbid or not, are left until they finish. Returns what's left.
  async function tidy(s) {
    run.lastTidy = Date.now();
    const items = await readTargets();
    tally(items);
    const won = [], drop = [], keep = [];
    for (const it of items) {
      const a = auction(it);
      if (!a) { keep.push(it); continue; }
      if (is(a, "isWon")) won.push(it);
      else if (is(a, "isExpired") || is(a, "isClosedTrade")) drop.push(it);
      else keep.push(it);
    }
    if (drop.length) {
      await sleep(gap(900, 1900));
      const r = await observe(svc().Item.untarget(drop));
      if (r && r.success) log(`Cleared ${drop.length} expired card${drop.length === 1 ? "" : "s"} from your targets.`);
      else { keep.push(...drop); log(`Couldn't clear expired cards (status ${errOf(r)}).`); }
    }
    const running = keep.filter(it => auction(it) && !drop.includes(it));
    if (won.length) keep.push(...await sendWon(won, s.sendTo));
    // Any that finished while the others were being sent on need another round before the run may end.
    if (running.some(it => { const a = auction(it); return is(a, "isWon") || is(a, "isExpired") || is(a, "isClosedTrade"); })) run.lastTidy = 0;
    count(keep);
    return keep;
  }
  // Won and lost tally for this run's bids (and an all-time total kept in this browser).
  const TALLY = "gx-bid-tally-v1";
  const allTime = () => { try { return Object.assign({ won: 0, lost: 0, spent: 0 }, JSON.parse(localStorage.getItem(TALLY) || "{}")); } catch (_) { return { won: 0, lost: 0, spent: 0 }; } };
  function addAllTime(k, n) { const t = allTime(); t[k] += n; try { localStorage.setItem(TALLY, JSON.stringify(t)); } catch (_) {} }
  function tally(items) {
    for (const it of items) {
      const a = auction(it);
      if (!a || !run.mine.has(tid(a))) continue;
      if (is(a, "isWon")) {
        if (run.wonIds.has(tid(a))) continue;
        run.wonIds.add(tid(a)); run.spent += a.currentBid || 0;
        addAllTime("won", 1); addAllTime("spent", a.currentBid || 0);
        log(`Won ${cardName(it)} for ${fmt(a.currentBid || 0)}.`);
      } else if ((is(a, "isExpired") || is(a, "isClosedTrade")) && !run.lostIds.has(tid(a)) && !run.wonIds.has(tid(a))) {
        run.lostIds.add(tid(a)); addAllTime("lost", 1);
      }
    }
    run.won = run.wonIds.size; run.lost = run.lostIds.size;
  }
  function gaveUp(it) { const a = auction(it); if (a && run.mine.has(tid(a)) && !run.lostIds.has(tid(a))) { run.lostIds.add(tid(a)); addAllTime("lost", 1); run.lost = run.lostIds.size; } }
  // Coins held in bids you're winning, and how many of this run's bids are still running.
  function count(items) {
    const live = it => { const a = auction(it); return a && is(a, "isActiveTrade"); };
    run.held = items.reduce((t, it) => { const a = auction(it); return t + (live(it) && is(a, "isHighestBid") ? a.currentBid : 0); }, 0);
    run.winning = items.filter(it => live(it) && is(auction(it), "isHighestBid")).length;
    run.liveMine = items.filter(it => live(it) && run.mine.has(tid(auction(it)))).length;
    draw();
  }
  const cardName = it => { try { return `${A().playerName ? A().playerName({ id: String(it.definitionId), defId: it.definitionId, assetId: it.databaseId }) || "a card" : "a card"} (${it.rating})`; } catch (_) { return "a card"; } };
  // Won cards: to your club (duplicates to the transfer list), the transfer list, or unassigned; if a pile is
  // full, the next one. Returns any that couldn't be moved (they stay in your targets).
  async function sendWon(all, to) {
    const P = PILE();
    // A card that hasn't left the targets after two rounds isn't tried again in this run.
    const won = all.filter(it => (run.tries.get(String(it.id)) || 0) < 2), stuck = all.filter(it => !won.includes(it));
    if (!won.length) return stuck;
    won.forEach(it => run.tries.set(String(it.id), (run.tries.get(String(it.id)) || 0) + 1));
    // EA only takes moves to the club, the transfer list and SBC storage; anything else it treats as "club".
    // Unassigned isn't a move: a won card is already there, and also holds a target (see leaveInUnassigned).
    const order = { club: [P.CLUB, P.TRANSFER], transfer: [P.TRANSFER], unassigned: [] }[to] || [P.CLUB, P.TRANSFER];
    const name = p => (p === P.CLUB ? "your club" : "your transfer list");
    let left = won.slice();
    for (const pile of order) {
      if (!left.length) break;
      let go = pile === P.CLUB ? left.filter(it => !is(it, "isDuplicate")) : left;
      if (pile === P.TRANSFER) go = go.slice(0, await transferRoom());
      if (!go.length) continue;
      await sleep(gap(900, 1900));
      const r = await observe(svc().Item.move(go, pile));
      if (!(r && r.success)) { log(`Couldn't send won cards to ${name(pile)} (status ${errOf(r)}).`); continue; }
      // "Success" only means EA took the request: its answer lists the cards that really moved.
      const ids = r.data && Array.isArray(r.data.itemIds) ? new Set(r.data.itemIds.map(String)) : null;
      const moved = await offTargets(ids ? go.filter(it => ids.has(String(it.id))) : go, pile);
      if (moved.length) log(`Won ${moved.length} card${moved.length === 1 ? "" : "s"}: sent to ${name(pile)}.`);
      if (moved.length < go.length) log(`EA didn't move ${go.length - moved.length} won card${go.length - moved.length === 1 ? "" : "s"} to ${name(pile)}${pile === P.CLUB ? " (most likely players you already have)" : ""}.`);
      left = left.filter(it => !moved.includes(it));
    }
    if (left.length) left = await leaveInUnassigned(left, to === "unassigned" ? "" : "couldn't go elsewhere, so ");
    const given = left.filter(it => (run.tries.get(String(it.id)) || 0) >= 2);
    if (given.length) log(`${given.length} won card${given.length === 1 ? "" : "s"} can't be taken off your targets, so ${given.length === 1 ? "it's" : "they're"} left there. Move ${given.length === 1 ? "it" : "them"} by hand on the Transfer Targets screen to free the space.`);
    return left.concat(stuck);
  }
  // Which of the cards EA says it moved have really gone from the targets. One that moved but still holds a
  // target is taken off the list, once it's been seen where it was sent.
  async function offTargets(cards, pile) {
    if (!cards.length) return cards;
    const items = await readTargets();
    tally(items);
    const on = new Set(items.map(it => String(it.id))), held = cards.filter(it => on.has(String(it.id)));
    if (!held.length) return cards;
    let at = new Set();
    try {
      let list = [];
      if (pile === PILE().CLUB) {
        try { repositories.Item.club.reset(); } catch (_) {} // eslint-disable-line no-undef
        list = A().pageAll ? await A().pageAll(c => svc().Club.search(c), "club") : [];
      } else list = itemsOf(await observe(svc().Item.requestTransferItems()));
      at = new Set(list.map(it => String(it.id)));
    } catch (_) {}
    const there = held.filter(it => at.has(String(it.id)));
    let freed = false;
    if (there.length) {
      await sleep(gap(900, 1900));
      const r = await observe(svc().Item.untarget(there));
      freed = !!(r && r.success);
    }
    return cards.filter(it => !held.includes(it) || (freed && there.includes(it)));
  }
  // Free places on the transfer list, read fresh (all of them when EA's app can't say).
  async function transferRoom() {
    const P = PILE();
    try {
      const t = svc().Item.requestTransferItems ? await observe(svc().Item.requestTransferItems()) : null;
      if (repositories.Item.isPileFull(P.TRANSFER)) return 0; // eslint-disable-line no-undef
      if (t && t.success) return Math.max(0, repositories.Item.getPileSize(P.TRANSFER) - itemsOf(t).length); // eslint-disable-line no-undef
    } catch (_) {}
    return Infinity;
  }
  async function unassignedIds() {
    try { repositories.Item.setDirty(PILE().PURCHASED); } catch (_) {} // eslint-disable-line no-undef
    const r = await observe(svc().Item.requestUnassignedItems());
    return r && r.success ? new Set(itemsOf(r).map(i => String(i.id))) : null;
  }
  // Frees the targets of won cards by taking them off the target list; the cards stay in Unassigned. Only
  // cards EA shows in Unassigned are touched, and the first time it tries a single card and looks again.
  // Returns the cards still on targets.
  async function leaveInUnassigned(cards, why) {
    const keep = msg => { if (msg !== run.saidKeep) { run.saidKeep = msg; log(msg); } return true; };
    if (run.noUnassigned) return cards;
    try {
      const ids = await unassignedIds();
      const there = ids ? cards.filter(it => ids.has(String(it.id))) : [];
      if (!there.length) { keep(`${cards.length} won card${cards.length === 1 ? " stays" : "s stay"} on your targets: ${ids ? "EA doesn't show them in Unassigned yet" : "couldn't read Unassigned"}.`); return cards; }
      const done = new Set();
      for (const batch of run.unassignedOk ? [there] : [there.slice(0, 1), there.slice(1)]) {
        if (!batch.length) continue;
        await sleep(gap(900, 1900));
        const r = await observe(svc().Item.untarget(batch));
        if (!(r && r.success)) { keep(`EA wouldn't take won cards off your targets (status ${errOf(r)}).`); break; }
        batch.forEach(it => done.add(it));
        if (!run.unassignedOk) {
          const now = await unassignedIds();
          if (!now || !now.has(String(batch[0].id))) { run.noUnassigned = true; log(`Couldn't confirm ${cardName(batch[0])} is still in Unassigned after taking it off your targets, so the other won cards stay where they are. Check your Unassigned.`); break; }
          run.unassignedOk = true;
        }
      }
      if (done.size) log(`Won ${done.size} card${done.size === 1 ? "" : "s"}: ${why}left in Unassigned, target${done.size === 1 ? "" : "s"} freed.`);
      return cards.filter(it => !done.has(it));
    } catch (e) { if (e && e.stop) throw e; keep("Couldn't free the targets of won cards: " + (e.message || e)); return cards; }
  }

  // ---------- the run ----------
  let run = null;
  const stop = msg => Object.assign(new Error(msg), { stop: true });
  const log = m => { if (!run) return; run.log.unshift(new Date().toLocaleTimeString() + "  " + m); run.log.length = Math.min(run.log.length, 80); draw(); };
  const CAPTCHA = 458, NO_COINS = 470, FULL = 473, DENIED = 461, NO_TRADE = 478;
  const CAP_MSG = s => `Reached your limit of ${fmt(s.maxCoins)} coins (won plus held in bids).`;
  const capped = (s, amt) => s.maxCoins > 0 && run.spent + run.held + (amt || run.amount) > s.maxCoins;
  // Places one bid. Returns true if it went through; throws to stop the run on EA trouble.
  const cycling = () => run && run.s.mode === "cycle";
  // Cycle mode bids halfway between the current bid (or the starting price, with no bids) and your max,
  // rounded down to a price EA accepts, never below the least it accepts and never above your max.
  const cycleBid = a => {
    const least = nextBid(a), from = a.currentBid > 0 ? a.currentBid : a.startingBid;
    return Math.min(run.amount, Math.max(least, validBid((from + run.amount) / 2)));
  };
  // Reads a card's current state again (EA updates the card in place).
  async function refreshed(it) {
    try {
      const r = await observe(svc().Item.refreshAuctions([it]));
      const fresh = itemsOf(r).find(x => x && x.id === it.id) || it;
      return auction(fresh) || auction(it);
    } catch (_) { return null; }
  }
  // Places one bid (amt; your amount in Fixed mode). In Cycle mode, if EA turns it down because someone bid
  // meanwhile, it reads the current price and tries the next valid amount, up to your max.
  async function placeBid(it, a, amt, again) {
    amt = amt || run.amount;
    for (let attempt = 0; attempt < 6; attempt++) {
      await sleep(gap(900, 1900));
      if (run.stopped) return false;
      const b = await observe(svc().Item.bid(it, amt));
      const bc = errOf(b);
      if (b && b.success) {
        run.fullHits = 0;
        run.mine.add(tid(a)); run.held += amt;
        if (again) { run.rebids++; log(`Outbid on ${cardName(it)}: bid again, ${fmt(amt)}.`); }
        else { run.have++; run.bids++; run.liveMine++; log(`Bid ${fmt(amt)} on ${cardName(it)}, ${Math.max(0, Math.round(a.expires / 60))} min left. Targets ${run.have}/${run.limit}.`); }
        return true;
      }
      if (bc === CAPTCHA) throw stop("EA wants a captcha. Stopped: solve it in the Web App before using the market again, and give it a rest.");
      if (bc === NO_COINS) throw stop("Not enough coins for another bid. Stopped.");
      if (bc === FULL) { run.have = run.limit; run.fullHits++; return false; }
      if (bc === NO_TRADE) { log(`Missed ${cardName(it)}: it has ended.`); return false; }
      if (bc === DENIED) {
        if (!cycling()) { log(`Missed ${cardName(it)} (bid on meanwhile).`); return false; }
        const now = await refreshed(it);
        if (now && (is(now, "isClosedTrade") || is(now, "isExpired") || (now.expires != null && now.expires <= 0))) { log(`Missed ${cardName(it)}: it has ended.`); return false; }
        if (now && is(now, "isHighestBid")) { run.mine.add(tid(a)); return true; }
        let next = now ? cycleBid(now) : amt + incAt(amt);
        if (next <= amt) next = amt + incAt(amt); // the card is at least where we tried: go a step above
        if (now && nextBid(now) > run.amount) next = nextBid(now);
        if (next > run.amount) { log(`${cardName(it)} went past your ${fmt(run.amount)} max before the bid landed.`); return false; }
        if (now && now.buyNowPrice > 0 && now.buyNowPrice <= next) return false; // never a Buy Now
        log(`${cardName(it)} was bid on meanwhile${now ? ` (now ${fmt(now.currentBid)})` : ""}; trying ${fmt(next)}.`);
        amt = next;
        continue;
      }
      if (++run.errors >= 3) throw stop(`EA keeps refusing bids (status ${bc}). Stopped.`);
      log(`Bid refused (status ${bc}).`);
      return false;
    }
    return false;
  }
  // Cycle mode, about every 15 s: on cards it bid on and has been outbid on, bids the next step again (up to
  // your max); a card that went past your max comes out of your targets.
  async function recheck(s) {
    run.lastCheck = Date.now();
    const items = await readTargets();
    tally(items);
    const drop = [], keep = [];
    let outbid = 0, again = 0;
    for (const it of items) {
      const a = auction(it);
      if (!a || run.stopped || !run.mine.has(tid(a)) || !(is(a, "isActiveTrade") && is(a, "isOutbid"))) { keep.push(it); continue; }
      if (!cycling()) { outbid++; keep.push(it); continue; } // Fixed amount: no re-bids, just following
      outbid++;
      const next = nextBid(a) > run.amount ? nextBid(a) : cycleBid(a);
      if (a.expires > 0 && next <= run.amount && !(a.buyNowPrice > 0 && a.buyNowPrice <= next) && !capped(s, next)) {
        if (await placeBid(it, a, next, true)) again++;
        keep.push(it);
      } else if (next > run.amount) {
        log(`Outbid past your ${fmt(run.amount)} max on ${cardName(it)}; removing it from your targets.`);
        gaveUp(it);
        drop.push(it);
      } else keep.push(it);
    }
    if (drop.length) {
      await sleep(gap(900, 1900));
      const r = await observe(svc().Item.untarget(drop));
      if (!(r && r.success)) { keep.push(...drop); log(`Couldn't remove cards past your max (status ${errOf(r)}).`); }
    }
    count(keep);
    run.have = keep.length;
    run.checks = (run.checks || 0) + 1;
    log(`Checked targets: winning ${run.winning}${outbid ? `, outbid on ${outbid}${cycling() ? ` (bid again on ${again}${drop.length ? `, ${drop.length} past your max removed` : ""})` : ""}` : ", none outbid"}; won ${run.won} so far.`);
    return keep;
  }
  // Cycle mode: run the check if it's due (about every 15 s), wherever the bidder is.
  async function checkIfDue(s) { if (cycling() && Date.now() - run.lastCheck > 15000) await recheck(s); }

  // One pass over the cards ending soonest: bids on every fitting one until targets are full.
  // Returns true if it placed any bid.
  async function bidPass(s) {
    let bid = false;
    for (let k = 0; k < run.players.length && !run.stopped && run.have < run.limit; k++) {
      await checkIfDue(s); // keep up with outbids
      const p = run.players[run.pi];
      run.pi = (run.pi + 1) % run.players.length;
      if (await bidPlayer(s, p)) bid = true;
    }
    return bid;
  }
  async function bidPlayer(s, player) {
    let page = 1, bid = false;
    while (!run.stopped && page <= 5) {
      await checkIfDue(s);
      if (s.maxSearches > 0 && run.searches >= s.maxSearches) {
        if (!run.goOn) throw stop(`Stopped after ${s.maxSearches} searches. Start again later if you like.`);
        if (!run.endWhy) { run.endWhy = `Reached your limit of ${s.maxSearches} searches`; run.until = 0; } // finish the live bids and tidy, then stop
        return bid;
      }
      await sleep(gap(2500, 4500));
      if (run.stopped) break;
      try { svc().Item.clearTransferMarketCache(); } catch (_) {}
      const r = await observe(svc().Item.searchTransferMarket(criteria(player, run.amount), page));
      run.searches++;
      const code = errOf(r);
      if (!r || !r.success) {
        if (code === CAPTCHA) throw stop("EA wants a captcha. Stopped: solve it in the Web App before using the market again, and give it a rest.");
        if (++run.errors >= 3) throw stop(`EA keeps refusing searches (status ${code}). Stopped.`);
        log(`Search refused (status ${code}); waiting.`); await sleep(gap(8000, 12000)); continue;
      }
      run.errors = 0;
      const items = itemsOf(r);
      if (!items.length) break;
      // A player whose cards all turn out to be another rarity (a Hero or Icon in a Regular search, say: EA's
      // player list doesn't mark them, and without a Gallery Sync on this device nothing else does) is left
      // out for the rest of the run.
      if (player.id != null && s.rarity >= 0 && !(s.playerId && s.rarity === REGULAR) && items.every(i => i.definitionId === player.id && i.rareflag != null && i.rareflag !== s.rarity)) {
        run.players = run.players.filter(p => p !== player);
        run.pi = run.players.length ? run.pi % run.players.length : 0;
        log(`Leaving out ${player.name}: that card is ${rarityName(items[0].rareflag)}, not ${s.rarity === REGULAR ? "Regular" : rarityName(s.rarity)}.`);
        if (!run.players.length) throw stop("None of the cards left to search match those filters.");
        return bid;
      }
      let later = false;
      for (const it of items) {
        if (run.stopped) break;
        const a = auction(it);
        if (!a) continue;
        if (a.expires > s.maxMinutes * 60) { // results come soonest-ending first
          later = true;
          if (page === 1 && it === items[0] && !run.saidWindow) { run.saidWindow = true; log(`The soonest of these ends in ${Math.round(a.expires)} s, outside your ${s.maxMinutes}-minute window: cards with less time left have mostly gone past your max already. A longer "Ending within" (3\u20135 min) finds more.`); }
          break;
        }
        if (a.expires <= 0 || run.seen.has(tid(a)) || (a.tradeState && a.tradeState !== "active")) continue;
        if (a.bidState === "highest" || is(a, "isHighestBid")) continue; // already ours
        if (s.rating && it.rating !== s.rating) continue;
        if (s.rarity >= 0 && it.rareflag != null && it.rareflag !== s.rarity && !(s.playerId && s.rarity === REGULAR && it.definitionId === s.playerId)) continue; // a chosen player's own base card counts as "Regular" (Icons and Heroes too)
        if (s.quality !== "any" && it.rating && tierOf(it.rating) !== s.quality) continue;
        if (nextBid(a) > run.amount) continue; // your amount wouldn't be a valid bid any more
        if (a.buyNowPrice > 0 && a.buyNowPrice <= run.amount) continue; // that would be a Buy Now: never
        if (run.have >= run.limit) return bid;
        if (capped(s)) return bid;
        await checkIfDue(s);
        if (run.stopped || run.have >= run.limit) return bid;
        run.seen.add(tid(a));
        if (await placeBid(it, a, cycling() ? cycleBid(a) : run.amount, false)) bid = true;
        if (run.have >= run.limit) return bid;
      }
      if (later || items.length < 20) break;
      page++;
    }
    return bid;
  }

  async function start() {
    if (run && !run.done) return;
    const s = loadS();
    // timed: when targets fill, clear what has finished and carry on, until the time is up (or, with "Keep
    // going" and no time set, until you press Stop).
    const goOn = s.keepGoing && !(s.runMinutes > 0), timed = s.runMinutes > 0 || goOn;
    run = { done: false, stopped: false, log: [], bids: 0, held: 0, spent: 0, won: 0, winning: 0, searches: 0, errors: 0, s, timed: timed && !goOn, goOn: timed,
      amount: validBid(s.amount), seen: new Set(), limit: targetsLimit(), have: 0, until: goOn ? Infinity : timed ? Date.now() + s.runMinutes * 60e3 : 0,
      mine: new Set(), liveMine: 0, lastTidy: 0, lastCheck: 0, dead: 0, rebids: 0, tries: new Map(), fullHits: 0, wonIds: new Set(), lostIds: new Set(), lost: 0 };
    draw();
    try {
      const what = `${s.playerId ? s.playerName + " " : ""}${s.rating ? s.rating + "-rated " : ""}${s.quality !== "any" ? s.quality + " " : ""}${s.rarity === ANY ? "" : s.rarity === REGULAR ? "regular " : rarityName(s.rarity) + " "}cards`;
      if (s.playerId) {
        const list = await pickPlayer(s);
        if (!list.length) throw stop(`No ${what.replace(/ cards$/, "")} version of ${s.playerName} found${s.rarity > REGULAR ? " in the Gallery Sync's card list (sync the Gallery if it's new)" : ""}.`);
        run.players = list; run.pi = 0;
        log(`Searching ${s.playerName}: ${list.length} version${list.length === 1 ? "" : "s"} (${list.map(v => `${v.r || "?"} ${v.id === s.playerId ? "regular" : rarityName(v.rareflag)}`).join(", ")}), one per search.`);
      } else if (!s.rating && s.rarity <= REGULAR && s.quality === "any") throw stop("Choose a rating, a quality (bronze, silver or gold), a special rarity, or a mix: every card on the market is too broad.");
      if (s.rating && s.quality !== "any" && tierOf(s.rating) !== s.quality) throw stop(`A ${s.rating} is ${tierOf(s.rating)}, not ${s.quality}: set Quality to Any or ${tierOf(s.rating)}.`);
      let pk = null;
      if (s.playerId) pk = { players: run.players, priced: false, chosen: true };
      else if (s.rating) pk = s.rarity <= REGULAR ? await pickPlayers(s, run.amount) : await pickSpecials(s, run.amount);
      if (pk && pk.tooDear) throw stop(`The cheapest of the ${what} (${pk.tooDear.name}) goes for about ${fmt(pk.tooDear.price)}, well above your ${fmt(run.amount)} bid, so there'd be nothing to win. Raise the bid or change the filters.`);
      if (pk && pk.chosen) { /* already planned */ }
      else if (pk && pk.players.length) {
        run.players = pk.players; run.pi = 0;
        log(`Searching ${pk.players.length} card${pk.players.length === 1 ? "" : "s"} (${what}${pk.priced ? `, the cheapest up to ${PER_RATING}` : ""}), one per search: ${pk.players.slice(0, 12).map(p => `${p.name} ${p.r}${p.price ? " ~" + fmt(p.price) : ""}`).join(", ")}${pk.players.length > 12 ? ", \u2026" : ""}.`);
      } else if (!s.rating || s.rarity > REGULAR) {
        // No rating (or no saved list of that rating's special cards): EA's rarity and quality filters, one
        // search for all of them.
        run.players = [{ rarity: s.rarity, level: s.quality, name: what }]; run.pi = 0;
        log(`Searching every ${what.replace(/ cards$/, "")} card on the market${s.rating ? ` and bidding only on ${s.rating}s` : ""}.`);
      } else throw stop(`No ${what} found.`);
      { const items = await readTargets(); count(items); run.have = items.length; }
      log(`Transfer Targets: ${run.have} of ${run.limit}. ${s.mode === "cycle" ? `Bidding halfway between the current bid and your ${fmt(run.amount)} max (re-bidding when outbid, checked about every 15 s),` : `Bidding ${fmt(run.amount)}`} on ${what} ending within ${s.maxMinutes} min${goOn ? ", until you press Stop" : timed ? `, for ${s.runMinutes} min` : ""}.`);
      while (!run.stopped) {
        if (run.have >= run.limit) run.filledOnce = true;
        const bidding = timed ? Date.now() < run.until : !run.filledOnce; // without "Run for": no new cards once targets have filled
        if (bidding && !capped(s) && run.have < run.limit) {
          const placed = await bidPass(s);
          if (run.stopped) break;
          if (!placed && run.have < run.limit && !run.saidNothing) { run.saidNothing = true; log("Nothing new to bid on right now; still searching."); }
          if (placed) run.saidNothing = false;
          if (run.have < run.limit && !capped(s)) continue; // room for more: keep searching
        }
        if (!timed) {
          // Without "Run for": no new cards; follow its bids (re-bidding when outbid, in Cycle mode) until they've
          // all finished, keeping the won/lost tally.
          if (!run.liveMine && Date.now() - run.lastCheck < 2000) throw stop(`${capped(s) ? CAP_MSG(s) + " All bids have finished." : "Transfer Targets are full and all your bids have finished."} Won ${run.won} of ${run.bids}.`);
          if (!run.saidFollow) { run.saidFollow = true; log(`${capped(s) ? "Spend limit reached" : "Targets full"}: following your ${run.liveMine} live bid${run.liveMine === 1 ? "" : "s"}${cycling() ? ", re-bidding when outbid," : ""} until they finish, to count what's won.`); }
          if (run.lastCheck) await sleep(gap(13000, 17000));
          if (run.stopped) break;
          await recheck(s);
          continue;
        }
        // Timed: targets full, spend limit reached, or time's up. Deal with whatever has finished right away
        // (clear expired cards, send wins on) and carry on bidding into the space; if nothing has finished yet,
        // look again in 15-20 s.
        if (bidding && capped(s) && !run.saidCap) { run.saidCap = true; log(CAP_MSG(s) + " No new bids; still tidying."); }
        if (goOn && bidding && capped(s) && !run.liveMine && Date.now() - run.lastTidy < 2000) throw stop(`${CAP_MSG(s)} All bids have finished and your targets are tidied. Won ${run.won} of ${run.bids}.`);
        if (!bidding && !run.liveMine && Date.now() - run.lastTidy < 2000) throw stop(`${run.endWhy || "Time's up"}: all bids have finished and your targets are tidied. Won ${run.won} of ${run.bids}.`);
        if (cycling() && Date.now() - run.lastCheck > 13000) await recheck(s);
        if (run.nothingFreed) {
          if (!run.saidWait) { run.saidWait = true; log(!bidding ? `${run.endWhy || "Time's up"}: no new bids. Following your ${run.liveMine} live bid${run.liveMine === 1 ? "" : "s"} until they finish.` : `Targets full (${run.have}/${run.limit}) and nothing has finished yet; checking again shortly.`); }
          await sleep(gap(15000, 20000));
          if (run.stopped) break;
        }
        const before = run.have;
        run.have = (await tidy(s)).length;
        run.nothingFreed = run.have >= before;
        // Nothing left that could free a place: say so and stop, instead of going round in circles.
        if (bidding && !run.liveMine && !run.winning) {
          if (run.have >= run.limit && run.nothingFreed) { if (++run.dead >= 3) throw stop(`Your Transfer Targets are full (${run.have} of ${run.limit}) with cards that can't be cleared, and none of your bids are live. Clear them on the Transfer Targets screen, then start again.`); }
          else run.dead = 0;
        }
        if (run.fullHits) {
          if (run.fullHits >= 3 && !run.liveMine) { const un = await unassignedIds().catch(() => null); throw stop(`EA says there's no room for more cards (${run.have} of ${run.limit} targets used${un ? `, ${un.size} in Unassigned` : ""}). Clear some Unassigned cards and targets, then start again.`); }
          run.nothingFreed = true; // EA refused a bid for lack of room: wait before trying again
        }
        if (!run.nothingFreed) run.saidWait = false;
      }
      log("Stopped.");
    } catch (e) {
      log(e.stop ? e.message : "Stopped by an error: " + (e.message || e));
    }
    run.done = true;
    draw();
    if (!live.size) showFab(false);
  }

  // ---------- panel ----------
  let host = null, root = null, fab = null;
  const CSS = `
    :host{all:initial} [hidden]{display:none!important}
    .fab{position:fixed;right:18px;bottom:76px;z-index:2147483000;background:#f2a01d;color:#1b1200;border:0;border-radius:24px;padding:11px 18px;font:800 13px/1 system-ui,sans-serif;letter-spacing:.08em;box-shadow:0 6px 20px rgba(0,0,0,.45);cursor:pointer}
    .fab.on{background:#22e3c3;color:#04201b}
    .wrap{position:fixed;inset:0;z-index:2147483001;background:rgba(3,8,16,.72);display:flex;align-items:flex-start;justify-content:center;overflow:auto;font:14px/1.4 system-ui,sans-serif;color:#e8f0fb}
    .card{background:#0c1626;border:1px solid #23344f;border-radius:16px;margin:28px 12px;width:min(720px,100%);padding:18px 20px;box-shadow:0 20px 60px rgba(0,0,0,.6)}
    h2{margin:0 0 4px;font-size:20px}.mut{color:#8ea3bd}.small{font-size:12px}.row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.sp{flex:1}
    .btn{background:#152338;border:1px solid #2a3d5a;color:inherit;border-radius:9px;padding:8px 13px;font:600 13px system-ui,sans-serif;cursor:pointer}
    .btn.pri{background:#22e3c3;color:#04201b;border-color:#22e3c3}.btn.stop{background:#e2524f;border-color:#e2524f;color:#fff}.btn:disabled{opacity:.5;cursor:default}
    .f{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:10px;margin-top:12px}
    label{display:flex;gap:8px;align-items:center;background:#101d31;border:1px solid #1f3049;border-radius:8px;padding:8px 10px}
    input,select{background:#0a1322;color:inherit;border:1px solid #2a3d5a;border-radius:6px;padding:4px;font:inherit}input{width:76px}label{min-width:0}select{min-width:0;max-width:100%;flex:0 1 auto}
    .note{background:#2a2108;border:1px solid #5a4510;color:#ffe2a0;border-radius:10px;padding:9px 12px;margin-top:12px;font-size:13px}
    .stats{display:flex;gap:16px;margin-top:12px}.stats b{display:block;font-size:18px}
    .x{background:none;border:0;color:#ff9b9b;cursor:pointer;font-size:12px;padding:0 4px}
    pre{background:#08111d;border:1px solid #1c2b42;border-radius:10px;padding:10px;max-height:220px;overflow:auto;font:12px/1.5 ui-monospace,monospace;white-space:pre-wrap;margin-top:10px}
  `;
  function ensure() {
    if (host) return;
    host = document.createElement("div");
    host.id = "gx-bid-host";
    document.documentElement.appendChild(host);
    root = host.attachShadow({ mode: "open" });
    root.innerHTML = `<style>${CSS}</style><button class="fab" hidden>AUTO-BID</button><div class="wrap" hidden></div>`;
    fab = root.querySelector(".fab");
    fab.addEventListener("click", () => { root.querySelector(".wrap").hidden = false; draw(); loadRarities().then(() => draw()).catch(() => {}); });
    const wrap = root.querySelector(".wrap");
    wrap.addEventListener("click", e => {
      const t = e.target.closest("[data-a]");
      if (!t) { if (e.target === wrap) closePanel(); return; }
      if (t.dataset.a === "close") closePanel();
      else if (t.dataset.a === "resettally") { try { localStorage.removeItem(TALLY); } catch (_) {} draw(); }
      else if (t.dataset.a === "clearpl") { const s = loadS(); delete s.playerId; delete s.playerName; delete s.playerRating; saveS(s); draw(); }
      else if (t.dataset.a === "start") start();
      else if (t.dataset.a === "stop" && run) { run.stopped = true; log("Stopping\u2026"); }
    });
    // Player box: suggest as you type; a suggestion picked (or typed exactly) sets the player.
    wrap.addEventListener("input", async e => {
      const t = e.target;
      if (!t.classList || !t.classList.contains("pl")) return;
      const q = t.value.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
      const all = await playerIndex();
      const hit = all.find(p => labelOf(p) === t.value);
      if (hit) { const s = loadS(); Object.assign(s, { playerId: hit.id, playerName: hit.name, playerRating: hit.r }); saveS(s); return; }
      const dl = root.querySelector("#gx-bid-pl");
      if (!dl || q.length < 2) return;
      const m = all.filter(p => p.key.includes(q)).sort((a, b) => b.r - a.r).slice(0, 30);
      dl.innerHTML = m.map(p => `<option value="${esc(labelOf(p))}"></option>`).join("");
    });
    wrap.addEventListener("change", e => {
      const t = e.target, s = loadS();
      if (t.classList && t.classList.contains("pl")) {
        if (!t.value.trim()) { delete s.playerId; delete s.playerName; delete s.playerRating; saveS(s); draw(); }
        return;
      }
      if (!t.dataset.f) return;
      s[t.dataset.f] = t.type === "checkbox" ? t.checked : t.tagName === "SELECT" ? t.value : Number(t.value);
      if (t.dataset.f === "rating") { s.ratingSet = true; s.rating = Number(t.value) || 0; }
      saveS(s);
      if (t.dataset.f === "mode" || t.dataset.f === "runMinutes" || t.dataset.f === "keepGoing") draw();
    });
  }
  function showFab(on) { ensure(); fab.hidden = !on; }
  function closePanel() { if (root) root.querySelector(".wrap").hidden = true; }
  function draw() {
    if (!root) return;
    const going = run && !run.done;
    fab.classList.toggle("on", !!going);
    fab.textContent = going ? `BIDDING \u00b7 ${run.bids}` : "AUTO-BID";
    const wrap = root.querySelector(".wrap");
    if (wrap.hidden) return;
    const s = loadS(), sel = (k, v, label) => `<option value="${v}" ${s[k] === v ? "selected" : ""}>${label}</option>`;
    wrap.innerHTML = `<div class="card">
      <div class="row"><div><h2>Auto-bid</h2><div class="mut small">Fixed amount: bids your amount on cards ending soonest until your Transfer Targets are full. Cycle up to max: bids halfway between the current bid and your max, and about every 15 s does the same again on any it's been outbid on, up to your max (cards past it come out of your targets). With "Keep going" (always on with "Run for"), when targets are full it waits for auctions to finish, clears the expired cards, sends won cards on, and carries on bidding until the time is up or you press Stop. It never uses Buy Now. Bids hold your coins until you're outbid.</div></div><span class="sp"></span><button class="btn" data-a="close">Close</button></div>
      <div class="f">
        <label>Style <select data-f="mode" ${going ? "disabled" : ""}><option value="fixed" ${s.mode === "fixed" ? "selected" : ""}>Fixed amount</option><option value="cycle" ${s.mode === "cycle" ? "selected" : ""}>Cycle up to max</option></select></label>
        <label style="grid-column:span 2">Player <input type="text" class="pl" list="gx-bid-pl" value="${esc(s.playerId ? labelOf({ name: s.playerName, r: s.playerRating }) : "")}" placeholder="any (type a name)" style="width:220px" ${going ? "disabled" : ""}><datalist id="gx-bid-pl"></datalist>${s.playerId && !going ? `<button class="btn" data-a="clearpl" style="padding:3px 8px">\u2715</button>` : ""}</label>
        <label>Rating <input type="number" data-f="rating" value="${s.rating || ""}" min="45" max="99" placeholder="any" ${going ? "disabled" : ""}></label>
        <label>Quality <select data-f="quality" ${going ? "disabled" : ""}>${["any", "bronze", "silver", "gold"].map(q => `<option value="${q}" ${s.quality === q ? "selected" : ""}>${q[0].toUpperCase() + q.slice(1)}</option>`).join("")}</select></label>
        <label>Rarity <select data-f="rarity" ${going ? "disabled" : ""}><option value="-1" ${s.rarity === ANY ? "selected" : ""}>Any</option><option value="0" ${s.rarity === 0 ? "selected" : ""}>Regular</option>${(rarities || []).map(([k, n]) => `<option value="${k}" ${s.rarity === k ? "selected" : ""}>${esc(n)}</option>`).join("")}${rarities ? "" : (s.rarity ? `<option value="${s.rarity}" selected>${esc(rarityName(s.rarity))}</option>` : "")}</select></label>
        <label>${s.mode === "cycle" ? "Max bid" : "Bid"} <input type="number" data-f="amount" value="${s.amount}" min="150" step="50" ${going ? "disabled" : ""}> coins</label>
        <label>Ending within <input type="number" data-f="maxMinutes" value="${s.maxMinutes}" min="1" max="60" ${going ? "disabled" : ""}> min</label>
        <label>Spend limit <input type="number" data-f="maxCoins" value="${s.maxCoins}" min="0" step="1000" ${going ? "disabled" : ""}> coins (0 = none)</label>
        <label>Run for <input type="number" data-f="runMinutes" value="${s.runMinutes}" min="0" max="240" ${going ? "disabled" : ""}> min (0 = no time limit)</label>
        <label title="Clears finished auctions from your targets, sends won cards on, and bids into the space"><input type="checkbox" data-f="keepGoing" ${s.keepGoing || s.runMinutes > 0 ? "checked" : ""} ${going || s.runMinutes > 0 ? "disabled" : ""} style="width:auto"> Keep going when targets are full</label>
        <label>Stop after <input type="number" data-f="maxSearches" value="${s.maxSearches}" min="0" step="50" ${going ? "disabled" : ""}> searches (0 = no limit)</label>
        <label>Send won cards to <select data-f="sendTo" ${going ? "disabled" : ""}>${sel("sendTo", "club", "Club (duplicates: transfer list, then unassigned)")}${sel("sendTo", "transfer", "Transfer list (then unassigned)")}${sel("sendTo", "unassigned", "Unassigned")}</select></label>
      </div>
      <div class="note">EA doesn't allow automated trading and watches for it: expect a captcha or a temporary transfer-market ban if it's used a lot. It paces itself (2\u20134 s between searches, 1\u20132 s between bids), stops at the first captcha or error, and stops at your search limit.${s.keepGoing && !(s.runMinutes > 0) && !(s.maxCoins > 0) ? " No spend limit is set, so with Keep going it can use all your coins." : ""}</div>
      ${run ? `<div class="stats"><div><span class="mut small">Cards bid on</span><b>${run.bids}</b></div>${run.s.mode === "cycle" ? `<div><span class="mut small">Re-bids</span><b>${run.rebids || 0}</b></div>` : ""}<div><span class="mut small">Winning now</span><b>${run.winning || 0}</b></div><div><span class="mut small">Won</span><b>${run.won || 0}</b></div><div><span class="mut small">Lost</span><b>${run.lost || 0}</b></div><div><span class="mut small">Spent on wins</span><b>${fmt(run.spent || 0)}</b></div><div><span class="mut small">Held in bids</span><b>${fmt(run.held)}</b></div><div><span class="mut small">Searches</span><b>${run.searches}</b></div>${run.timed && !run.done ? `<div><span class="mut small">Time left</span><b>${Math.max(0, Math.ceil((run.until - Date.now()) / 60e3))} min</b></div>` : ""}</div>` : ""}
      ${(() => { const t = allTime(); return t.won || t.lost ? `<div class="mut small" style="margin-top:8px">All runs in this browser: won <b>${t.won}</b>, lost ${t.lost}, spent ${fmt(t.spent)} coins on wins (average ${fmt(t.won ? t.spent / t.won : 0)}). <button class="x" data-a="resettally">reset</button></div>` : ""; })()}
      <div class="row" style="margin-top:14px"><span class="mut small">${going ? "Running: you can leave this panel open or closed; press Stop any time." : ""}</span><span class="sp"></span>
        ${going ? `<button class="btn stop" data-a="stop">Stop</button>` : `<button class="btn pri" data-a="start">Start</button>`}</div>
      ${run && run.log.length ? `<pre>${esc(run.log.join("\n"))}</pre>` : ""}
    </div>`;
  }
  window.__gxBid = { start: () => start(), stop: () => { if (run) run.stopped = true; }, state: () => run };
})();
