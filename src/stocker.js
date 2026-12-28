// Club stocking: on the Transfers screens, buys one of each player on your list at or below the price you
// set (Buy Now), then puts it in your club: straight in if you have no copy; if you have an untradeable copy,
// swaps the bought card in and sends the untradeable one to SBC storage. Paced and guarded like FUTNEXT's
// trader (the settings from your FUTNEXT filters file): 3-4 s between searches, a short pause every 25-30
// searches, one buy per search, and it stops at the first error EA sends that signals trouble.
(function () {
  "use strict";
  if (window.__gxStockLoaded) return;
  window.__gxStockLoaded = true;
  const svc = () => (typeof services !== "undefined" ? services : window.services); // eslint-disable-line no-undef
  const A = () => window.__gxApi || {};
  const fmt = n => Math.round(n).toLocaleString("en-US");
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const rnd = (lo, hi) => lo + Math.random() * (hi - lo);
  const gap = (lo, hi) => (window.__gxStockGapMs != null ? window.__gxStockGapMs : rnd(lo, hi));

  // ---------- EA calls ----------
  const observe = o => (A().observe ? A().observe(o) : new Promise(res => o.observe(window, (x, r) => { x.unobserve(window); res(r); })));
  const itemsOf = r => (r && ((r.data && r.data.items) || (r.response && r.response.items))) || [];
  const errOf = r => (r && (r.error && (r.error.code || r.error) || r.status)) || 0;
  const auction = it => { try { return it._auction || it.getAuctionData(); } catch (_) { return null; } };
  const TIERS = [{ min: 100000, inc: 1000 }, { min: 50000, inc: 500 }, { min: 10000, inc: 250 }, { min: 1000, inc: 100 }, { min: 150, inc: 50 }, { min: 0, inc: 150 }];
  const tiers = () => (window.UTCurrencyInputControl && UTCurrencyInputControl.PRICE_TIERS) || TIERS; // eslint-disable-line no-undef
  const nextStep = v => (v < 150 ? 150 : v + tiers().find(t => v >= t.min).inc);
  const PILE = () => Object.assign({ CLUB: 7, TRANSFER: 5, PURCHASED: 6, STORAGE: 10 }, window.ItemPile || {});
  const full = p => { try { return repositories.Item.isPileFull(p); } catch (_) { return false; } }; // eslint-disable-line no-undef
  const is = (o, m) => { try { return !!o[m](); } catch (_) { return false; } };
  // EA errors that stop a run (from your FUTNEXT safety settings): signed out, too many requests, captcha,
  // not enough coins, and the server-side refusals.
  const STOP_ON = { 401: "EA signed you out", 429: "EA says too many requests", 458: "EA wants a captcha", 470: "not enough coins", 473: "EA has no room for more cards (unassigned or transfer list is full)", 494: "EA refused the request (494)", 512: "EA refused the request (512)", 521: "EA refused the request (521)" };
  const LOST = 461; // someone else bought it first

  // ---------- players by name ----------
  let index = null;
  async function playerIndex() {
    if (index) return index;
    if (Array.isArray(window.__gxPlayers)) return (index = window.__gxPlayers.map(p => Object.assign({ key: (p.name || "").toLowerCase() }, p)));
    const url = performance.getEntriesByType("resource").map(e => e.name).find(n => /\/items\/web\/players\.json/.test(n));
    if (!url) return [];
    const pj = await (await fetch(url)).json();
    const fold = t => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const row = legend => p => {
      const fullName = [p.f, p.l].filter(Boolean).join(" "), name = p.c || fullName;
      return { id: p.id, r: p.r, name, key: fold(name + " " + fullName), legend };
    };
    index = [...(pj.Players || []).map(row(false)), ...(pj.LegendsPlayers || []).map(row(true))];
    return index;
  }
  const labelOf = p => `${p.name} (${p.r})`;
  // Every regular gold card of one rating: EA's player list holds each player's base card. Icons are kept
  // apart there; Heroes are not, so they're left out using the Gallery Sync card list when this browser has it.
  async function fodderOf(rating) {
    const api = A(), special = new Set();
    let synced = 0;
    try { for (const c of (api.marketCards ? await api.marketCards() : [])) { synced++; if (c.rareflag === 12 || c.rareflag === 72 || c.icon || c.hero) special.add(Number(c.defId || c.id)); } } catch (_) {}
    const all = await playerIndex();
    return { players: all.filter(p => p.r === rating && !p.legend && !special.has(p.id)), synced };
  }

  // ---------- the list and settings ----------
  const KEY = "gx-stock-v1";
  // Each list entry is a filter, like a FUTNEXT one: an exact card (defId), or a player (any version, or one
  // rarity of them), or no player at all (a rarity and/or quality), with an optional rating and a max price.
  const REG = 0, ANYR = -1;
  const tierOf = r => (r >= 75 ? "gold" : r >= 65 ? "silver" : "bronze");
  const rarityName = rf => { if (rf === REG) return "Regular"; try { const t = svc().Localization.localize("item.raretype" + rf); return t && !/raretype/.test(t) ? t : "Rarity " + rf; } catch (_) { return "Rarity " + rf; } };
  const keyOf = p => (p.defId ? "d" + p.defId : `p${p.playerId || 0}r${p.rarity}q${p.level || "any"}o${p.rating || 0}`);
  function norm(p) {
    if (!p || p.key) return p;
    // entries saved before versions existed: { id, name, r, price } meant the player's regular card
    const e = { defId: p.id, playerId: p.id, name: p.name, r: p.r, ver: "Regular", rarity: REG, level: "any", rating: 0, price: p.price };
    e.key = keyOf(e);
    return e;
  }
  // The regular card a club copy would be matched on, for "skip what I own" (0 when it can't be known).
  const ownedDef = p => p.defId || (p.playerId && (p.rarity === REG || p.rarity === ANYR) ? p.playerId : 0);
  const load = () => { let s; try { s = Object.assign({ list: [], price: 7500, skipOwned: true, spend: 0, keep: false, keepMax: 0, gapMin: 3, gapMax: 4 }, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (_) { s = { list: [], price: 7500, skipOwned: true, spend: 0, keep: false, keepMax: 0, gapMin: 3, gapMax: 4 }; } s.list = s.list.map(norm).filter(Boolean); return s; };
  const save = s => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (_) {} };
  // A FUTNEXT filters file: { filters: { NAME: { playerData: { id, firstName, lastName, commonName, rating }, criteria: { maxBuy }, baseSetting: { buySetting: { buyPrice } } } } }
  // Same meaning as in FUTNEXT: the player (any version unless a rarity is set), rarity, quality, max Buy Now.
  function importFutnext(json) {
    const out = [];
    for (const [k, f] of Object.entries((json && json.filters) || {})) {
      if (!f || typeof f !== "object" || !f.criteria) continue;
      const c = f.criteria, pd = f.playerData || null;
      const price = Number(c.maxBuy || (f.baseSetting && f.baseSetting.buySetting && f.baseSetting.buySetting.buyPrice) || 0);
      const playerId = Number(c.maskedDefId || (pd && pd.id) || 0);
      const defId = Array.isArray(c.defId) && c.defId.length ? Number(c.defId[0]) : 0;
      const rarity = Array.isArray(c.rarities) && c.rarities.length === 1 ? Number(c.rarities[0]) : ANYR;
      const level = ["bronze", "silver", "gold"].includes(c.level) ? c.level : "any";
      if (!playerId && !defId && rarity === ANYR && level === "any") continue; // nothing to search on
      const name = pd ? (pd.commonName || [pd.firstName, pd.lastName].filter(Boolean).join(" ")) : k;
      const e = { defId, playerId, name: name || k, r: (pd && pd.rating) || 0, rarity, level, rating: 0, price };
      e.ver = defId ? "This card" : [rarity === ANYR ? (playerId ? "Any version" : "") : rarityName(rarity), level === "any" ? "" : level].filter(Boolean).join(" \u00b7 ");
      e.key = keyOf(e);
      out.push(e);
    }
    return out;
  }

  // ---------- your club ----------
  async function clubCopies() {
    const api = A(), map = new Map();
    const items = api.pageAll ? await api.pageAll(c => svc().Club.search(c), "club") : [];
    for (const it of items) {
      if (!it || (it.isPlayer && !it.isPlayer()) || is(it, "isLimitedUse")) continue;
      if (!map.has(it.definitionId)) map.set(it.definitionId, []);
      map.get(it.definitionId).push(it);
    }
    return map;
  }

  // ---------- the run ----------
  let run = null;
  const stop = msg => Object.assign(new Error(msg), { stop: true });
  // Redraws are batched to the next frame so they never sit in front of a purchase.
  let drawQueued = false;
  const redraw = () => { if (drawQueued) return; drawQueued = true; (window.requestAnimationFrame || (f => setTimeout(f, 16)))(() => { drawQueued = false; draw(); }); };
  const log = m => { if (!run) return; run.log.unshift(new Date().toLocaleTimeString() + "  " + m); run.log.length = Math.min(run.log.length, 120); redraw(); };

  // One market search for a player, Buy Now at or below the price. The minimum Buy Now steps up 0 -> 700 and
  // back on each search (as FUTNEXT's "random min buy" does) so EA doesn't hand back a cached result.
  // ---------- the hot path ----------
  // Every millisecond between EA's results arriving and the purchase request leaving counts, so the purchase
  // is sent from inside EA's own search callback: no promise hops, no screen redraw, no logging first. It
  // scans the results from the end (the last listed card), and if someone else gets that one (461), it
  // fires straight away at the next one up from the end, up to 3 tries, still one purchase per search.
  // The panel is redrawn only afterwards.
  // Does a card from the results match the entry? (EA's search already did most of this; this is the guard.)
  function fits(p, it) {
    if (p.defId) return it.definitionId === p.defId;
    if (p.playerId && it.databaseId !== p.playerId && it.definitionId !== p.playerId) return false;
    if (p.rarity === REG ? it.rareflag > 1 : p.rarity > 0 && it.rareflag !== p.rarity) return false;
    if (p.rating && it.rating !== p.rating) return false;
    if (p.level && p.level !== "any" && it.rating && tierOf(it.rating) !== p.level) return false;
    return true;
  }
  const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
  const MAX_TRIES = 3;
  function searchAndBuy(p, budget) {
    return new Promise(resolve => {
      const Item = svc().Item;
      let c = run.crit.get(p.key);
      if (!c) {
        c = new UTSearchCriteriaDTO(); c.type = "player"; // eslint-disable-line no-undef
        if (p.defId) c.defId = [p.defId];
        else {
          if (p.playerId) c.maskedDefId = p.playerId; // all of that player's versions
          if (p.rarity !== ANYR) c.rarities = [p.rarity];
          if (p.level && p.level !== "any") c.level = p.level;
        }
        c.maxBuy = p.price;
        run.crit.set(p.key, c);
      }
      c.minBuy = run.minBuy || 0;
      try { Item.clearTransferMarketCache(); } catch (_) {}
      let sreq;
      try { sreq = Item.searchTransferMarket(c, 1); } catch (e) { return resolve({ r: { success: false, status: "error: " + (e.message || e) } }); }
      sreq.observe(window, (obs, r) => {
        obs.unobserve(window);
        const tRes = now();
        if (!r || !r.success) return resolve({ r });
        const items = (r.data && r.data.items) || (r.response && r.response.items) || [];
        let tries = 0, firstSent = 0;
        const ok = it => { const a = it && (it._auction || (it.getAuctionData && it.getAuctionData())); return !!a && a.buyNowPrice > 0 && a.buyNowPrice <= p.price && (budget == null || a.buyNowPrice <= budget) && fits(p, it); };
        const next = from => { for (let i = from; i >= 0; i--) if (ok(items[i])) return i; return -1; };
        const count = () => { let n = 0; for (const it of items) { const a = it && (it._auction || (it.getAuctionData && it.getAuctionData())); if (a && a.buyNowPrice > 0 && a.buyNowPrice <= p.price && fits(p, it)) n++; } return n; };
        const fire = i => {
          const it = items[i], price = (it._auction || it.getAuctionData()).buyNowPrice;
          tries++;
          if (!firstSent) firstSent = now();
          let req;
          try { req = Item.bid(it, price); } catch (e) { return resolve({ r, code: "error: " + (e.message || e), price, found: count(), tries, react: firstSent - tRes }); }
          req.observe(window, (o2, b) => { // a bid at the Buy Now price buys it
            o2.unobserve(window);
            if (b && b.success) return resolve({ r, it, price, found: count(), tries, react: firstSent - tRes });
            const code = errOf(b);
            if (code === LOST && tries < MAX_TRIES) { const k = next(i - 1); if (k >= 0) return fire(k); }
            resolve({ r, lost: code === LOST, code, price, found: count(), tries, react: firstSent - tRes });
          });
        };
        const k = next(items.length - 1);
        if (k < 0) return resolve({ r, found: count() });
        fire(k);
      });
    });
  }

  // Seconds between searches: a random time in your range (3-4 s unless you change it, never under 1 s).
  const gapOf = s => { const lo = Math.max(1, Number(s.gapMin) || 3); return [lo, Math.max(lo, Number(s.gapMax) || 4)]; };
  const gapText = s => { const [a, b] = gapOf(s); return a === b ? `${a} s` : `${a}\u2013${b} s`; };
  // Waits for the next search slot, then searches one player and buys if there's a card.
  async function searchFor(p, budget) {
    if (Date.now() >= run.pauseAt) {
      log(`Pausing 15 seconds (every minute).`);
      await sleep(gap(15000, 15000));
      run.pauseAt = Date.now() + 60e3;
      if (run.stopped) return null;
    }
    const g = gapOf(run.s);
    await sleep(gap(g[0] * 1000, g[1] * 1000));
    if (run.stopped) return null;
    run.minBuy = nextStep(run.minBuy) > 700 || nextStep(run.minBuy) >= p.price ? 0 : nextStep(run.minBuy);
    const res = await searchAndBuy(p, budget);
    run.searches++; run.last = p.name;
    const r = res.r;
    if (!r || !r.success) {
      const code = errOf(r);
      if (STOP_ON[code]) throw stop(`Stopped: ${STOP_ON[code]}.`);
      if (++run.errors >= 3) throw stop(`EA keeps refusing searches (status ${code}). Stopped.`);
      log(`Search refused (status ${code}).`);
      return null;
    }
    run.lastFound = res.found || 0;
    if (res.react != null) { run.react.push(res.react); if (run.react.length > 50) run.react.shift(); }
    if (res.it) { run.errors = 0; return res; }
    if (res.code && !res.lost) {
      if (STOP_ON[res.code]) throw stop(`Stopped: ${STOP_ON[res.code]}.`);
      if (++run.errors >= 3) throw stop(`EA keeps refusing purchases (status ${res.code}). Stopped.`);
      log(`Purchase refused (status ${res.code}).`);
    } else run.errors = 0;
    redraw();
    return res;
  }

  // Puts a bought card in the club. With an untradeable copy there: swap, and send that copy to SBC storage.
  async function place(it, p) {
    const P = PILE(), copies = (run.club.get(it.definitionId) || []).filter(c => c.id !== it.id);
    const untradeable = copies.find(c => !is(c, "isTradeable"));
    await sleep(gap(800, 1500));
    if (!copies.length) {
      const r = await observe(svc().Item.move([it], P.CLUB));
      if (!(r && r.success)) throw stop(`Bought ${p.name}, but couldn't move them to your club (status ${errOf(r)}); they're in unassigned. Stopped so nothing piles up there.`);
      run.club.set(it.definitionId, [it]);
      return "sent to your club";
    }
    if (!untradeable) {
      const left = "you already had a tradeable copy and your transfer list is full, so it stayed in unassigned";
      if (full(P.TRANSFER)) return left;
      const r = await observe(svc().Item.move([it], P.TRANSFER));
      if (!(r && r.success) && errOf(r) === 473) return left;
      if (!(r && r.success)) throw stop(`Bought ${p.name}, but couldn't move them (status ${errOf(r)}); they're in unassigned. Stopped.`);
      return "you already had a tradeable copy, so it went to your transfer list";
    }
    if (full(P.STORAGE)) return "SBC storage is full, so it couldn't be swapped with your untradeable copy; it stayed in unassigned";
    const res = await replaceUntradeable(it, untradeable);
    if (!res.ok) throw stop(`Bought ${p.name}, but ${res.msg}; the new card is in unassigned. Stopped.`);
    run.club.set(it.definitionId, [it, ...copies.filter(c => c !== untradeable)]);
    return res.msg;
  }
  // Puts a tradeable card in the club in place of its untradeable copy. This is exactly what EA's own Swap
  // button does (services.Item.move(card, CLUB), no third argument), and EA then sends the untradeable copy
  // to SBC storage by itself. (Checked live: the untradeable showed up in SBC storage under a new card id.)
  async function replaceUntradeable(it, old) {
    const P = PILE();
    if (full(P.STORAGE)) return { ok: false, msg: "SBC storage is full, so EA has nowhere to put the untradeable copy" };
    const r = await observe(svc().Item.move([it], P.CLUB));
    if (r && r.success) return { ok: true, msg: "into your club; EA sent the untradeable copy to SBC storage" };
    return { ok: false, code: errOf(r), msg: `EA refused the swap (status ${errOf(r)})` };
  }

  // ---------- swap from the transfer list ----------
  // Tradeable players sitting on your transfer list (not listed right now, and not sold) whose club copy is
  // untradeable: swap each into the club and send the untradeable copy to SBC storage. Shows the list first.
  let sw = null;
  function nameOf(it) {
    let name = "";
    try { name = (A().playerName && A().playerName({ id: String(it.definitionId), defId: it.definitionId, assetId: it.databaseId })) || ""; } catch (_) {}
    if (!name) { try { name = it.getStaticData().name; } catch (_) { name = "Player " + it.definitionId; } }
    return name;
  }
  const swLog = m => { sw.log.unshift(new Date().toLocaleTimeString() + "  " + m); draw(); };
  async function findSwaps() {
    sw = { phase: "finding", list: [], log: [] }; draw();
    try {
      const t = await observe(svc().Item.requestTransferItems());
      if (!t || !t.success) throw new Error(`EA didn't return your transfer list (status ${errOf(t)})`);
      const club = await clubCopies(), seen = new Set();
      for (const it of itemsOf(t)) {
        const a = auction(it) || {};
        if (!is(it, "isPlayer") || !is(it, "isTradeable") || is(it, "isLimitedUse")) continue;
        if (a.tradeState === "active" || a.tradeState === "closed") continue; // listed right now, or sold
        const old = (club.get(it.definitionId) || []).find(c => !is(c, "isTradeable"));
        if (!old || seen.has(it.definitionId)) continue;
        seen.add(it.definitionId);
        sw.list.push({ it, old, name: nameOf(it), r: it.rating });
      }
      sw.room = storageRoom();
      sw.phase = "found";
    } catch (e) { sw.phase = "done"; swLog("Couldn't look: " + (e.message || e)); }
    draw();
  }
  // Free SBC storage slots, if EA's app knows them (every swap sends one untradeable copy there).
  function storageRoom() {
    try {
      const P = PILE(), size = repositories.Item.getPileSize(P.STORAGE); // eslint-disable-line no-undef
      if (repositories.Item.isPileFull(P.STORAGE)) return { used: size, size, free: 0 }; // eslint-disable-line no-undef
      const st = repositories.Item.storage; // eslint-disable-line no-undef
      const used = st && typeof st.length === "number" ? st.length : null;
      return used == null ? null : { used, size, free: Math.max(0, size - used) };
    } catch (_) { return null; }
  }
  async function doSwaps() {
    if (!sw || sw.phase !== "found" || !sw.list.length || (bl && bl.phase === "running")) return;
    sw.phase = "running"; sw.done = 0; draw();
    for (const x of sw.list) {
      if (sw.stop) { swLog("Stopped."); break; }
      await sleep(gap(800, 1500));
      const res = await replaceUntradeable(x.it, x.old);
      if (!res.ok) {
        swLog(`${x.name}: ${res.msg}.`);
        if (STOP_ON[res.code]) { swLog(`Stopped: ${STOP_ON[res.code]}.`); break; }
        if (/storage is full/.test(res.msg)) { swLog("Stopped: SBC storage is full. Use some storage cards in SBCs, then swap the rest."); break; }
        continue;
      }
      sw.done++; x.ok = true;
      swLog(`${x.name} (${x.r}): ${res.msg}.`);
    }
    sw.phase = "done";
    swLog(`Done: swapped ${sw.done} of ${sw.list.length}.`);
    try { refreshFabs(); } catch (_) {}
  }

  // ---------- SBC storage to the club ----------
  // Storage holds cards whose player was already in the club. Once that copy is gone (used, sold, swapped),
  // the place is open and EA lets the storage card move in. Finds every such card, shows them, moves them.
  // One of each card, since the club takes one copy. A card counts as open only when it isn't in the club
  // list and EA doesn't call it a duplicate, so nothing in the club is ever swapped out.
  let so = null;
  const soLog = m => { so.log.unshift(new Date().toLocaleTimeString() + "  " + m); draw(); };
  async function findStored() {
    const me = so = { phase: "finding", list: [], skip: new Set(), log: [], total: 0 }; draw();
    try {
      const api = A();
      if (!api.pageAll) throw new Error("the card reader isn't ready yet");
      try { repositories.Item.club.reset(); } catch (_) {} // eslint-disable-line no-undef
      const stored = (await api.pageAll(c => svc().Item.searchStorageItems(c), "SBC storage")).filter(it => is(it, "isPlayer"));
      const club = await clubCopies();
      if (stored.length && !club.size) throw new Error("EA didn't return your club, so it can't tell which places are open");
      const seen = new Set();
      me.total = stored.length;
      for (const it of stored) {
        if (is(it, "isDuplicate") || is(it, "isLimitedUse") || club.has(it.definitionId) || seen.has(it.definitionId)) continue;
        seen.add(it.definitionId);
        me.list.push({ it, name: nameOf(it), r: it.rating, special: it.rareflag > 1 });
      }
      me.list.sort((a, b) => b.r - a.r || a.name.localeCompare(b.name));
      me.phase = "found";
    } catch (e) { me.phase = "done"; me.todo = []; me.log.unshift("Couldn't look: " + (e.message || e) + "."); }
    if (so === me) draw();
  }
  async function moveStored() {
    if (!so || so.phase !== "found") return;
    const todo = so.list.filter(x => !so.skip.has(String(x.it.id)));
    if (!todo.length) return;
    Object.assign(so, { phase: "running", todo, done: 0, stop: false }); draw();
    try {
      for (let i = 0; i < todo.length; i += 20) {
        if (so.stop) { soLog("Stopped."); break; }
        const part = todo.slice(i, i + 20);
        await sleep(gap(900, 1600));
        const r = await observe(svc().Item.move(part.map(x => x.it), PILE().CLUB));
        if (!(r && r.success)) { const code = errOf(r); soLog(`EA refused the move (status ${code}).`); if (STOP_ON[code]) soLog(`Stopped: ${STOP_ON[code]}.`); break; }
        const ids = r.data && Array.isArray(r.data.itemIds) ? new Set(r.data.itemIds.map(String)) : null; // the cards that really moved
        for (const x of part) { x.st = !ids || ids.has(String(x.it.id)) ? "moved" : "not moved"; if (x.st === "moved") so.done++; }
        draw();
      }
    } catch (e) { soLog("Stopped by an error: " + (e.message || e)); }
    so.phase = "done";
    soLog(`Done: moved ${so.done} of ${todo.length} to your club.${so.done ? " Reopen the storage list to see it updated." : ""}`);
    notify(`Moved ${so.done} player${so.done === 1 ? "" : "s"} from SBC storage to your club.`, !so.done);
    try { refreshFabs(); } catch (_) {}
  }
  function storeHtml() {
    const head = b => `<div class="card"><div class="row"><div><h2>Storage to club</h2><div class="mut small">Moves SBC storage players into your club where you don't have that card. The rest stay in storage.</div></div><span class="sp"></span>${b}<button class="btn" data-a="close">Close</button></div>`;
    const logs = so && so.log.length ? `<pre>${esc(so.log.join("\n"))}</pre>` : "";
    if (!so || so.phase === "finding") return head("") + `<p class="mut">Reading your SBC storage and club\u2026</p></div>`;
    const found = so.phase === "found", list = found ? so.list.filter(x => !so.skip.has(String(x.it.id))) : so.todo;
    const table = list.length ? `<table><tr><th>Player</th><th>OVR</th><th></th></tr>${list.map(x => `<tr><td>${esc(x.name)}${x.special ? ' <span class="tag">special</span>' : ""}</td><td>${x.r || ""}</td><td>${found ? `<button class="x" data-soskip="${esc(x.it.id)}" title="Leave ${esc(x.name)} in storage">\u2715</button>` : x.st ? `<span class="tag ${x.st === "moved" ? "ok" : "own"}">${x.st}</span>` : ""}</td></tr>`).join("")}</table>` : "";
    if (found) return head('<button class="btn" data-a="sofind">Refresh</button>') + (list.length
      ? `<div class="note"><b>Move ${list.length} of your ${so.total} storage players to your club?</b> Untradeables can't go back to storage afterwards unless you get another copy.
          <div class="row" style="margin-top:8px"><button class="btn pri" data-a="sogo">Move ${list.length}</button></div></div>${table}`
      : `<p class="mut">${so.total ? `None of your ${so.total} storage players can move: your club already has each of those cards.` : "Your SBC storage has no players."}</p>`) + "</div>";
    return head(so.phase === "running" ? '<button class="btn stop" data-a="sostop">Stop</button>' : '<button class="btn" data-a="sofind">Look again</button>') + logs + table + "</div>";
  }

  // ---------- Unassigned to the transfer list ----------
  // Sends the first tradeable players in Unassigned to the transfer list, as many as it has room for: the
  // regular ones first, then duplicates, as the screen shows them. Untradeables can't go there.
  let unBusy = false;
  function notify(msg, bad) {
    try { const T = window.UINotificationType || {}; svc().Notification.queue([msg, bad ? T.NEGATIVE : T.NEUTRAL]); } catch (_) {}
  }
  async function sendUnassigned() {
    if (unBusy) return;
    unBusy = true;
    const say = t => { unFab.textContent = t; };
    unFab.disabled = true; say("SENDING\u2026");
    let msg = "", bad = false;
    try {
      const P = PILE();
      try { repositories.Item.setDirty(P.PURCHASED); } catch (_) {} // eslint-disable-line no-undef
      const u = await observe(svc().Item.requestUnassignedItems());
      if (!u || !u.success) throw new Error(`EA didn't return your unassigned items (status ${errOf(u)})`);
      const all = itemsOf(u).filter(it => is(it, "isPlayer")), can = all.filter(it => is(it, "isTradeable") && !is(it, "isLimitedUse"));
      const list = [...can.filter(it => !is(it, "isDuplicate")), ...can.filter(it => is(it, "isDuplicate"))];
      if (!list.length) { msg = all.length ? "None of your unassigned players are tradeable, so they can't go to the transfer list." : "No players in Unassigned."; bad = true; }
      else {
        const t = await observe(svc().Item.requestTransferItems());
        if (!t || !t.success) throw new Error(`EA didn't return your transfer list (status ${errOf(t)})`);
        const size = repositories.Item.getPileSize(P.TRANSFER), used = itemsOf(t).length, room = Math.max(0, size - used); // eslint-disable-line no-undef
        const go = list.slice(0, room);
        if (!go.length) { msg = `Your transfer list is full (${used} of ${size}).`; bad = true; }
        else {
          await sleep(gap(400, 800));
          const r = await observe(svc().Item.move(go, P.TRANSFER));
          if (!r || !r.success) throw new Error(errOf(r) === 473 ? "EA says your transfer list is full" : `EA refused the move (status ${errOf(r)})`);
          const ids = r.data && Array.isArray(r.data.itemIds) ? new Set(r.data.itemIds.map(String)) : null; // the cards that really moved
          const n = ids ? go.filter(it => ids.has(String(it.id))).length : go.length, left = list.length - n;
          bad = n < go.length;
          msg = `Sent ${n} player${n === 1 ? "" : "s"} to your transfer list (${used + n} of ${size}).` + (bad ? ` EA didn't move ${go.length - n}.` : "") + (left && !bad ? ` ${left} more didn't fit.` : "");
        }
      }
    } catch (e) { msg = "Couldn't send them: " + (e.message || e) + "."; bad = true; }
    notify(msg, bad);
    say(msg);
    for (const c of live.un) { try { if (typeof c.getUnassignedItems === "function") c.getUnassignedItems(); } catch (_) {} } // EA's own refresh of the screen
    unBusy = false;
    setTimeout(() => { if (unBusy) return; unFab.disabled = false; say("SEND TO TRANSFER LIST"); refreshFabs(); }, window.__gxStockGapMs != null ? 1500 : 5000);
  }

  // ---------- bulk list from the transfer list ----------
  // Pick ratings among the cards sitting on your transfer list (not listed now, not sold), set a Buy Now for
  // each, review the cards, and list them all. The start price is one step under the Buy Now, as FUTNEXT does.
  // Special cards are left out unless ticked, so one isn't sold at its rating's fodder price by accident.
  let bl = null;
  const BKEY = "gx-bulk-v1";
  const DUR = [[3600, "1 hour"], [10800, "3 hours"], [21600, "6 hours"], [43200, "12 hours"], [86400, "1 day"], [259200, "3 days"]];
  const loadB = () => { let o = {}; try { o = JSON.parse(localStorage.getItem(BKEY) || "{}") || {}; } catch (_) {} return Object.assign({ prices: {}, duration: 3600 }, o); };
  const saveB = o => { try { localStorage.setItem(BKEY, JSON.stringify(o)); } catch (_) {} };
  const blLog = m => { bl.log.unshift(new Date().toLocaleTimeString() + "  " + m); bl.log.length = Math.min(bl.log.length, 150); draw(); };
  const toStep = v => { v = Math.floor(Number(v) || 0); if (v < 150) return 0; const inc = tiers().find(t => v >= t.min).inc; return Math.min(15000000, Math.floor(v / inc) * inc); };
  const prevStep = v => { const u = v - 1, inc = u < 150 ? 150 : tiers().find(t => u >= t.min).inc; return Math.max(150, v - inc); };
  const listable = it => { const a = auction(it) || {}; return is(it, "isPlayer") && is(it, "isTradeable") && !is(it, "isLimitedUse") && a.tradeState !== "active" && a.tradeState !== "closed"; };

  async function findBulk() {
    const old = bl;
    bl = { phase: "finding", items: [], on: (old && old.on) || {}, specials: !!(old && old.specials), skip: new Set(), log: [] }; draw();
    try {
      const t = await observe(svc().Item.requestTransferItems());
      if (!t || !t.success) throw new Error(`EA didn't return your transfer list (status ${errOf(t)})`);
      bl.items = itemsOf(t).filter(listable).map(it => ({ it, name: nameOf(it), r: it.rating, special: it.rareflag > 1 }));
      bl.phase = "pick";
      loadFutnext(bl);
    } catch (e) { bl.phase = "pick"; blLog("Couldn't read the transfer list: " + (e.message || e)); }
    draw();
  }
  // FUTNEXT's market price for each card, fetched in the background (cached for an hour like everywhere else).
  // b.fn: null while loading, false when FUTNEXT isn't in this browser, else { definitionId: price }.
  async function loadFutnext(b) {
    b.fn = null;
    let fn = false;
    try {
      const api = A();
      if (b.items.length && api.futnextHere && await api.futnextHere()) fn = (await api.getPrices([...new Set(b.items.map(x => String(x.it.definitionId)))])).prices || {};
    } catch (_) {}
    b.fn = fn;
    if (bl === b && b.phase !== "pick" && b.phase !== "finding") draw(); // not while choosing: a redraw would take the focus from the price boxes
  }
  function fnCell(x) {
    if (bl.fn == null) return '<span class="mut">\u2026</span>';
    const v = bl.fn && bl.fn[String(x.it.definitionId)];
    if (!(v > 0)) return '<span class="mut">\u2013</span>';
    return x.price < v ? `<span class="under" title="Your Buy Now is ${fmt(v - x.price)} under FUTNEXT's price">${fmt(v)}</span>` : fmt(v);
  }
  // The cards the current choices would list, highest rating first.
  function bulkPlan() {
    const P = loadB().prices;
    return bl.items.filter(x => bl.on[x.r] && toStep(P[x.r]) >= 200 && (bl.specials || !x.special))
      .map(x => Object.assign(x, { price: toStep(P[x.r]) })).sort((a, b) => b.r - a.r || a.name.localeCompare(b.name));
  }
  async function doBulk() {
    if (!bl || bl.phase !== "review" || (sw && sw.phase === "running")) return;
    const todo = bl.plan.filter(x => !bl.skip.has(String(x.it.id))), duration = loadB().duration;
    if (!todo.length) return;
    Object.assign(bl, { phase: "running", todo, done: 0, sum: 0, stop: false }); draw();
    const limits = new Map(); // EA's price range, asked once per card
    let bad = 0;
    try {
      for (const x of todo) {
        if (bl.stop) { blLog("Stopped."); break; }
        if (!listable(x.it)) { x.st = "skipped"; blLog(`${x.name} (${x.r}): already listed or gone, skipped.`); continue; }
        await sleep(gap(1000, 2000));
        if (bl.stop) { blLog("Stopped."); break; }
        const def = x.it.definitionId;
        if (!limits.has(def)) {
          let L = null;
          try {
            if (!x.it._itemPriceLimits && svc().Item.requestMarketData) await observe(svc().Item.requestMarketData(x.it));
            L = x.it._itemPriceLimits || null;
          } catch (_) {}
          limits.set(def, L);
        }
        const L = limits.get(def);
        let from = prevStep(x.price);
        if (L && L.maximum > 0 && x.price > L.maximum) { x.st = "skipped"; blLog(`${x.name} (${x.r}): ${fmt(x.price)} is over EA's highest price for this card (${fmt(L.maximum)}), skipped.`); continue; }
        if (L && L.minimum > 0 && from < L.minimum) { x.st = "skipped"; blLog(`${x.name} (${x.r}): ${fmt(x.price)} is too low, EA's lowest price for this card is ${fmt(L.minimum)}, skipped.`); continue; }
        if (bl.stop) { blLog("Stopped."); break; }
        const r = await observe(svc().Item.list(x.it, from, x.price, duration));
        if (r && r.success) { bad = 0; bl.done++; bl.sum += x.price; x.st = "listed"; blLog(`Listed ${x.name} (${x.r}) for ${fmt(x.price)}.`); continue; }
        const code = errOf(r);
        x.st = "refused";
        blLog(`${x.name} (${x.r}): EA refused the listing (status ${code}).`);
        if (STOP_ON[code]) { blLog(`Stopped: ${STOP_ON[code]}.`); break; }
        if (++bad >= 3) { blLog("Stopped: EA refused 3 listings in a row."); break; }
      }
    } catch (e) { blLog("Stopped by an error: " + (e.message || e)); }
    bl.phase = "done";
    blLog(`Done: listed ${bl.done} of ${todo.length}, ${fmt(bl.sum)} coins if all sell (${fmt(bl.sum * 0.95)} after EA's 5% tax).`);
    try { refreshFabs(); } catch (_) {}
  }
  // The line under the ratings; updated on its own while typing, so the boxes keep their focus.
  function bulkSum() {
    const el = root && root.querySelector(".blsum"), btn = root && root.querySelector("[data-a=blreview]");
    if (!el || !bl) return;
    const plan = bulkPlan(), P = loadB().prices;
    const low = Object.keys(bl.on).filter(r => bl.on[r] && bl.items.some(x => String(x.r) === r) && toStep(P[r]) < 200);
    const rounded = Object.keys(bl.on).filter(r => bl.on[r] && toStep(P[r]) >= 200 && toStep(P[r]) !== Number(P[r]));
    el.textContent = `${plan.length} card${plan.length === 1 ? "" : "s"}, ${fmt(plan.reduce((t, x) => t + x.price, 0))} coins in total.` +
      (low.length ? ` Set a price of 200 or more for: ${low.join(", ")}.` : "") +
      (rounded.length ? ` Rounded down to a price EA allows: ${rounded.map(r => `${r} at ${fmt(toStep(P[r]))}`).join(", ")}.` : "");
    btn.disabled = !plan.length; btn.textContent = `Review ${plan.length} card${plan.length === 1 ? "" : "s"}\u2026`;
  }
  function bulkHtml() {
    const B = loadB(), dur = (DUR.find(d => d[0] === B.duration) || DUR[0])[1], head = right => `<div class="row"><div><h2>Bulk list</h2><div class="mut small">Lists the cards on your transfer list by rating. Cards already listed or sold are left alone.</div></div><span class="sp"></span>${right}<button class="btn" data-a="close">Close</button></div>`;
    const logs = bl && bl.log.length ? `<pre>${esc(bl.log.join("\n"))}</pre>` : "";
    if (!bl || bl.phase === "finding") return `<div class="card">${head("")}<p class="mut">Reading your transfer list\u2026</p></div>`;
    if (bl.phase === "pick") {
      const by = new Map();
      for (const x of bl.items) { const g = by.get(x.r) || { n: 0, sp: 0 }; if (x.special) g.sp++; else g.n++; by.set(x.r, g); }
      const rows = [...by].sort((a, b) => b[0] - a[0]).map(([r, g]) => `<tr><td><input type="checkbox" data-blon="${r}" ${bl.on[r] ? "checked" : ""} style="width:auto"></td><td><b>${r}</b></td><td>${g.n}</td><td>${g.sp || ""}</td><td><input type="number" inputmode="numeric" data-blprice="${r}" value="${B.prices[r] || ""}" step="50" min="200" placeholder="price"></td></tr>`).join("");
      return `<div class="card">${head('<button class="btn" data-a="blfind">Refresh</button>')}
        ${rows ? `<table><tr><th></th><th>Rating</th><th>Regular</th><th>Special</th><th>Buy Now each</th></tr>${rows}</table>
        <div class="row" style="margin-top:12px"><label>For <select data-bldur>${DUR.map(([v, l]) => `<option value="${v}" ${v === B.duration ? "selected" : ""}>${l}</option>`).join("")}</select></label>
          <label><input type="checkbox" data-blsp ${bl.specials ? "checked" : ""} style="width:auto"> Include special cards at the same price</label></div>
        <div class="row" style="margin-top:12px"><span class="mut small blsum" style="flex:1"></span><button class="btn pri" data-a="blreview" disabled>Review\u2026</button></div>` : `<p class="mut">No cards to list: nothing on your transfer list is waiting to be listed.</p>`}${logs}</div>`;
    }
    const review = bl.phase === "review", list = review ? bl.plan.filter(x => !bl.skip.has(String(x.it.id))) : bl.todo;
    const tag = x => (x.st === "listed" ? '<span class="tag ok">listed</span>' : x.st ? `<span class="tag own">${x.st}</span>` : "");
    const total = list.reduce((t, x) => t + x.price, 0);
    return `<div class="card">${head(bl.phase === "running" ? '<button class="btn stop" data-a="blstop">Stop</button>' : "")}
      ${review ? `<div class="note"><b>List ${list.length} card${list.length === 1 ? "" : "s"} for ${dur}?</b> ${fmt(total)} coins if all sell, ${fmt(total * 0.95)} after EA's 5% tax. A listing can't be cancelled once it's up. The start price is one step under the Buy Now.
        <div class="row" style="margin-top:8px"><button class="btn pri" data-a="bldo" ${list.length ? "" : "disabled"}>Yes, list ${list.length}</button><button class="btn" data-a="blback">Back</button></div></div>`
        : `<div class="row" style="margin-top:10px"><span>Listed <b>${bl.done}</b> of <b>${list.length}</b></span>${bl.phase === "done" ? '<button class="btn" data-a="blfind">List more</button>' : ""}</div>`}
      ${logs}
      ${bl.fn === false ? `<div class="mut small" style="margin-top:8px">No FUTNEXT prices: the FUTNEXT enhancer isn't answering in this browser.</div>` : bl.fn ? `<div class="mut small" style="margin-top:8px">FUTNEXT prices in <span class="under">orange</span> are higher than your Buy Now.</div>` : ""}
      <table><tr><th>Card</th><th>OVR</th><th>FUTNEXT</th><th>Start</th><th>Buy Now</th><th></th></tr>${list.map(x => `<tr><td>${esc(x.name)}${x.special ? ' <span class="tag">special</span>' : ""}</td><td>${x.r}</td><td>${fnCell(x)}</td><td>${fmt(prevStep(x.price))}</td><td>${fmt(x.price)}</td><td>${review ? `<button class="x" data-blskip="${esc(x.it.id)}" title="Leave ${esc(x.name)} out">\u2715</button>` : tag(x)}</td></tr>`).join("")}</table>
    </div>`;
  }

  async function start() {
    if (run && !run.done) return;
    const s = load();
    const list = s.list.filter(p => p.key && p.price > 0);
    run = { done: false, stopped: false, log: [], searches: 0, errors: 0, bought: 0, spent: 0, minBuy: 0, pauseAt: Date.now() + 60e3, crit: new Map(), react: [],
      until: Date.now() + rnd(60, 120) * 60e3, status: {}, s };
    draw();
    try {
      if (!list.length) throw stop("Add some players to the list first.");
      log("Reading your club\u2026");
      run.club = await clubCopies();
      let todo = [];
      for (const p of list) {
        const mine = run.club.get(ownedDef(p)) || [];
        if (s.skipOwned && !s.keep && mine.some(c => is(c, "isTradeable"))) { run.status[p.key] = "owned"; continue; }
        run.status[p.key] = "looking";
        todo.push(p);
      }
      log(`Stocking ${todo.length} player${todo.length === 1 ? "" : "s"}${list.length > todo.length ? ` (${list.length - todo.length} skipped: you already own a tradeable copy)` : ""}. ${s.keep ? `Keeps buying each one${s.keepMax > 0 ? `, up to ${s.keepMax} of each` : " until you stop it"}, for up to` : "Runs until all are bought, for up to"} ${Math.round((run.until - Date.now()) / 60e3)} min.`);
      // Keep mode: extra copies go to the transfer list, so its fill level has to be current.
      const got = new Map();
      if (s.keep) { try { await observe(svc().Item.requestTransferItems()); } catch (_) {} }
      let pass = 0;
      while (todo.length && !run.stopped) {
        pass++;
        const before = run.bought;
        if (Date.now() > run.until) throw stop("Stopped: reached the run-time limit (as in your FUTNEXT safety settings). Start again later for the rest.");
        for (const p of todo.slice()) {
          if (run.stopped) break;
          if (s.spend > 0 && run.spent >= s.spend) throw stop(`Reached your spend limit of ${fmt(s.spend)}.`);
          const res = await searchFor(p, s.spend > 0 ? s.spend - run.spent : null);
          if (run.stopped) break;
          if (!res || !res.found) continue;
          if (!res.it) {
            if (res.lost) log(`Missed ${p.name} at ${fmt(res.price)}: someone was quicker${res.tries > 1 ? ` on all ${res.tries} cards tried` : ""} (reacted in ${res.react.toFixed(1)} ms).`);
            else if (!res.tries) log(`${p.name} is listed, but buying would pass your spend limit; skipping for now.`);
            continue;
          }
          const it = res.it, price = res.price;
          run.bought++; run.spent += price; got.set(p.key, (got.get(p.key) || 0) + 1);
          run.status[p.key] = s.keep ? `bought ${got.get(p.key)}${s.keepMax > 0 ? ` of ${s.keepMax}` : ""}, last ${fmt(price)}` : "bought " + fmt(price);
          const where = await place(it, p);
          log(`Bought ${p.name} for ${fmt(price)} (reacted in ${res.react.toFixed(1)} ms${res.tries > 1 ? `, on try ${res.tries}` : ""}): ${where}.`);
          if (!s.keep || (s.keepMax > 0 && got.get(p.key) >= s.keepMax)) todo = todo.filter(x => x !== p);
          draw();
        }
        if (!run.stopped && todo.length && run.bought === before) log(`Pass ${pass}: nothing at or under the price for the ${todo.length} player${todo.length === 1 ? "" : "s"} left (${run.searches} searches so far).`);
      }
      if (!run.stopped) throw stop(`Done: bought ${run.bought} for ${fmt(run.spent)} coins.`);
      log("Stopped.");
    } catch (e) {
      log(e.stop ? e.message : "Stopped by an error: " + (e.message || e));
    }
    run.done = true;
    draw();
  }

  // ---------- screens ----------
  // The STOCK CLUB button on the Transfers hub, market search and watch list; SWAP UNTRADEABLES and BULK LIST on the transfer list.
  const live = { stock: new Set(), swap: new Set(), un: new Set(), store: new Set() };
  function refreshFabs() {
    ensure();
    const stockBusy = run && !run.done, swapBusy = sw && sw.phase === "running";
    fab.hidden = !(live.stock.size || stockBusy);
    const listBusy = bl && bl.phase === "running";
    swFab.hidden = !(live.swap.size || swapBusy);
    blFab.hidden = !(live.swap.size || listBusy);
    unFab.hidden = !(live.un.size || unBusy);
    const storeBusy = so && so.phase === "running";
    soFab.hidden = !(live.store.size || storeBusy);
    blFab.style.bottom = fab.hidden ? "124px" : "176px";
    if (!live.stock.size && !live.swap.size && !live.un.size && !live.store.size && !stockBusy && !swapBusy && !listBusy && !storeBusy) closePanel();
  }
  // EA shows SBC storage on the club results screen, told apart by its search type; the button is also on the
  // Club hub, where the storage tile is.
  const isStorageScreen = c => { try { return c.clubSearchType === ItemSearchFeature.STORAGE; } catch (_) { return false; } }; // eslint-disable-line no-undef
  function hook(name, kind, when) {
    const C = window[name];
    if (!C || !C.prototype || !C.prototype.viewDidAppear) return false;
    const flag = "__gxStock_" + kind;
    if (C.prototype[flag]) return true;
    if (!window.__gxWrap || !C.prototype.viewWillDisappear) return false;
    window.__gxWrap(C, "viewDidAppear", appear => function () { const r = appear.apply(this, arguments); try { if (!when || when(this)) { live[kind].add(this); refreshFabs(); } } catch (_) {} return r; });
    window.__gxWrap(C, "viewWillDisappear", leave => function () { try { live[kind].delete(this); refreshFabs(); } catch (_) {} return leave.apply(this, arguments); });
    C.prototype[flag] = true;
    return true;
  }
  const SCREENS = [["UTTransfersHubViewController", "stock"], ["UTMarketSearchFiltersViewController", "stock"], ["UTWatchListViewController", "stock"],
    ["UTTransferListViewController", "swap"], ["UTTransferListSplitViewController", "swap"],
    ["UTUnassignedItemsViewController", "un"], ["UTUnassignedItemsSplitViewController", "un"],
    ["UTClubSearchResultsViewController", "store", isStorageScreen], ["UTClubHubViewController", "store"]];
  let tries = 0;
  const timer = setInterval(() => { if (SCREENS.map(([n, k, w]) => hook(n, k, w)).every(Boolean) || ++tries > 300) clearInterval(timer); }, 1000);

  // ---------- panel ----------
  let host = null, root = null, fab = null, swFab = null, blFab = null, unFab = null, soFab = null, view = "stock";
  const CSS = `
    :host{all:initial} [hidden]{display:none!important}
    .fab,.swfab,.blfab,.unfab,.sofab{position:fixed;right:18px;bottom:124px;z-index:2147483000;background:#7c5cff;color:#fff;border:0;border-radius:24px;padding:11px 18px;font:800 13px/1 system-ui,sans-serif;letter-spacing:.08em;box-shadow:0 6px 20px rgba(0,0,0,.45);cursor:pointer}
    .fab.on{background:#22e3c3;color:#04201b}
    .swfab{background:#1d6ff2;bottom:72px}
    .blfab{background:#0f9d6b}
    .sofab{background:#1d6ff2;bottom:72px}
    .unfab{background:#1d6ff2;bottom:72px}.unfab:disabled{opacity:.75}
    .bump{display:inline-flex;gap:8px;align-items:center;background:#101d31;border:1px solid #1f3049;border-radius:10px;padding:5px 6px}
    .bump .btn{min-width:38px;font-size:16px;line-height:1;touch-action:manipulation}
    .under{color:#ffb454;font-weight:700}
    .wrap{position:fixed;inset:0;z-index:2147483001;background:rgba(3,8,16,.72);display:flex;align-items:flex-start;justify-content:center;overflow:auto;font:14px/1.4 system-ui,sans-serif;color:#e8f0fb}
    .card{background:#0c1626;border:1px solid #23344f;border-radius:16px;margin:28px 12px;width:min(760px,100%);padding:18px 20px;box-shadow:0 20px 60px rgba(0,0,0,.6)}
    h2{margin:0 0 4px;font-size:20px}.mut{color:#8ea3bd}.small{font-size:12px}.row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.sp{flex:1}
    .btn{background:#152338;border:1px solid #2a3d5a;color:inherit;border-radius:9px;padding:8px 13px;font:600 13px system-ui,sans-serif;cursor:pointer}
    .btn.pri{background:#22e3c3;color:#04201b;border-color:#22e3c3}.btn.stop{background:#e2524f;border-color:#e2524f;color:#fff}.btn:disabled{opacity:.5;cursor:default}
    .form{background:#0f1b2e;border:1px solid #1f3049;border-radius:12px;padding:10px;margin-top:12px}
    select{background:#0a1322;color:inherit;border:1px solid #2a3d5a;border-radius:6px;padding:4px;font:inherit}
    label{display:flex;gap:8px;align-items:center;background:#101d31;border:1px solid #1f3049;border-radius:8px;padding:8px 10px}
    input{background:#0a1322;color:inherit;border:1px solid #2a3d5a;border-radius:6px;padding:4px;font:inherit;width:90px}
    table{width:100%;border-collapse:collapse;margin-top:10px;font-size:13px}td,th{padding:5px 8px;border-bottom:1px solid #1c2b42;text-align:left}th{color:#8ea3bd;font-weight:600}
    .x{background:#2a1418;border:1px solid #5a2a30;border-radius:7px;color:#ff9b9b;cursor:pointer;font:600 12px system-ui,sans-serif;padding:4px 9px}
    .tag{display:inline-block;border-radius:10px;padding:1px 7px;font-size:11px;font-weight:700;background:#16263d}.tag.ok{background:#123c2f;color:#5ff0c4}.tag.own{background:#2a2a14;color:#e6d77a}
    .note{background:#2a2108;border:1px solid #5a4510;color:#ffe2a0;border-radius:10px;padding:9px 12px;margin-top:12px;font-size:13px}
    pre{background:#08111d;border:1px solid #1c2b42;border-radius:10px;padding:10px;max-height:220px;overflow:auto;font:12px/1.5 ui-monospace,monospace;white-space:pre-wrap;margin-top:10px}
  `;
  function ensure() {
    if (host) return;
    host = document.createElement("div");
    host.id = "gx-stock-host";
    document.documentElement.appendChild(host);
    root = host.attachShadow({ mode: "open" });
    root.innerHTML = `<style>${CSS}</style><button class="fab" hidden>STOCK CLUB</button><button class="swfab" hidden>SWAP UNTRADEABLES</button><button class="blfab" hidden>BULK LIST</button><button class="unfab" hidden>SEND TO TRANSFER LIST</button><button class="sofab" hidden>STORAGE TO CLUB</button><div class="wrap" hidden></div>`;
    fab = root.querySelector(".fab");
    swFab = root.querySelector(".swfab");
    soFab = root.querySelector(".sofab");
    soFab.addEventListener("click", () => { view = "store"; root.querySelector(".wrap").hidden = false; if (so && so.phase === "running") draw(); else findStored(); });
    unFab = root.querySelector(".unfab");
    unFab.addEventListener("click", () => sendUnassigned());
    blFab = root.querySelector(".blfab");
    blFab.addEventListener("click", () => { view = "bulk"; root.querySelector(".wrap").hidden = false; if (bl && (bl.phase === "running" || bl.phase === "finding")) draw(); else findBulk(); });
    fab.addEventListener("click", () => { view = "stock"; if (!run || run.done) { fnP = new Map(); fnAsked = new Set(); fnOff = false; } root.querySelector(".wrap").hidden = false; draw(); });
    swFab.addEventListener("click", () => { view = "swap"; root.querySelector(".wrap").hidden = false; draw(); if (!sw || sw.phase === "done" || (sw.phase === "found" && !sw.list.length)) findSwaps(); });
    const wrap = root.querySelector(".wrap");
    wrap.addEventListener("click", e => {
      const t = e.target.closest("[data-a],[data-del],[data-blskip],[data-bump],[data-soskip]");
      if (!t) { if (e.target === wrap) closePanel(); return; }
      const s = load();
      if (t.dataset.bump) { bumpPrices(t.dataset.bump, Number(t.dataset.dir)); return; }
      if (t.dataset.soskip) { so.skip.add(t.dataset.soskip); draw(); return; }
      if (t.dataset.blskip) { bl.skip.add(t.dataset.blskip); draw(); return; }
      if (t.dataset.del) { s.list = s.list.filter(p => p.key !== t.dataset.del); save(s); draw(); return; }
      const a = t.dataset.a;
      if (a === "close") closePanel();
      else if (a === "start") start();
      else if (a === "stop" && run) { run.stopped = true; log("Stopping\u2026"); }
      else if (a === "add") addCard();
      else if (a === "clearpl") { form.player = null; form.plText = ""; form.versions = []; form.ver = "any"; draw(); }
      else if (a === "addrating") addRating();
      else if (a === "dropowned") dropOwned();
      else if (a === "import") root.querySelector("input[type=file]").click();
      else if (a === "clear") { if (confirmClear()) { s.list = []; save(s); draw(); } }
      else if (a === "sofind") findStored();
      else if (a === "sogo") moveStored();
      else if (a === "sostop") { so.stop = true; }
      else if (a === "blfind") findBulk();
      else if (a === "blreview") { bl.plan = bulkPlan(); bl.skip = new Set(); bl.log = []; bl.phase = "review"; draw(); }
      else if (a === "blback") { bl.phase = "pick"; draw(); }
      else if (a === "bldo") doBulk();
      else if (a === "blstop") { bl.stop = true; blLog("Stopping\u2026"); }
      else if (a === "findswaps") findSwaps();
      else if (a === "doswaps") doSwaps();
      else if (a === "stopswaps" && sw) sw.stop = true;
      else if (a === "setall") { s.list.forEach(p => { p.price = form.price || s.price; }); save(s); draw(); }
    });
    wrap.addEventListener("input", async e => {
      const t = e.target;
      if (t.dataset.blprice) { // typing a price also ticks its rating
        const B = loadB(), r = t.dataset.blprice, box = root.querySelector(`[data-blon="${r}"]`);
        B.prices[r] = Number(t.value) || 0; saveB(B);
        bl.on[r] = B.prices[r] > 0; if (box) box.checked = bl.on[r];
        bulkSum(); return;
      }
      if (!t.classList.contains("pl")) return;
      form.plText = t.value;
      const q = t.value.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
      const all = await playerIndex();
      const dl = root.querySelector("#gx-stock-pl");
      if (!dl || q.length < 2) return;
      dl.innerHTML = all.filter(p => p.key.includes(q)).sort((a, b) => b.r - a.r).slice(0, 30).map(p => `<option value="${esc(labelOf(p))}"></option>`).join("");
    });
    wrap.addEventListener("change", async e => {
      const t = e.target, s = load();
      if (t.dataset.blprice) return;
      if (t.dataset.blon) { bl.on[t.dataset.blon] = t.checked; bulkSum(); return; }
      if (t.dataset.blsp != null) { bl.specials = t.checked; bulkSum(); return; }
      if (t.dataset.bldur != null) { const B = loadB(); B.duration = Number(t.value); saveB(B); return; }
      if (t.type === "file" && t.files && t.files[0]) {
        try {
          const added = importFutnext(JSON.parse(await t.files[0].text()));
          for (const p of added) { const i = s.list.findIndex(x => x.key === p.key); if (i >= 0) s.list[i] = p; else s.list.push(p); }
          save(s); draw();
          flash(`Imported ${added.length} filter${added.length === 1 ? "" : "s"}.`);
        } catch (err) { flash("Couldn't read that file: " + (err.message || err)); }
        t.value = "";
        return;
      }
      if (t.dataset.price) { const p = s.list.find(x => x.key === t.dataset.price); if (p) p.price = Number(t.value) || 0; save(s); return; }
      if (t.classList.contains("pl")) { pickPlayer(t.value); return; }
      if (t.dataset.form) {
        const k = t.dataset.form;
        form[k] = k === "rarity" ? Number(t.value) : k === "rating" || k === "price" ? Number(t.value) || 0 : t.value;
        if (k === "price") { s.price = form.price; save(s); }
        if (k === "ver") draw();
        return;
      }
      if (t.dataset.f === "skipOwned") s.skipOwned = t.checked;
      else if (t.dataset.f === "keep") { s.keep = t.checked; save(s); draw(); return; }
      else if (t.dataset.f) s[t.dataset.f] = Number(t.value) || 0;
      if (t.dataset.f === "gapMin" || t.dataset.f === "gapMax") { // keep the pair valid, and show what will be used
        if (t.dataset.f === "gapMin") { s.gapMin = Math.max(1, s.gapMin || 3); s.gapMax = Math.max(s.gapMin, s.gapMax); }
        else { s.gapMax = Math.max(1, s.gapMax || 4); s.gapMin = Math.min(s.gapMin, s.gapMax); }
        for (const k of ["gapMin", "gapMax"]) { const el = root.querySelector(`[data-f=${k}]`); if (el) el.value = s[k]; }
        const n = root.querySelector("[data-gapnote]"); if (n) n.textContent = gapText(s);
      }
      save(s);
    });
  }
  const confirmClear = () => true;
  let flashMsg = "";
  function flash(m) { flashMsg = m; draw(); setTimeout(() => { if (flashMsg === m) { flashMsg = ""; draw(); } }, 4000); }
  // The add form, like a FUTNEXT filter: player (optional), version, quality, rarity, rating, max Buy Now.
  const form = { player: null, plText: "", versions: [], ver: "any", level: "any", rarity: ANYR, rating: 0, price: 0 };
  let rarityOpts = null;
  async function cardList() { try { return (A().marketCards && (await A().marketCards())) || []; } catch (_) { return []; } }
  async function loadRarities() {
    if (rarityOpts) return rarityOpts;
    const seen = new Set();
    for (const c of await cardList()) if (c.rareflag > 1) seen.add(c.rareflag);
    rarityOpts = [...seen].map(rf => ({ rf, name: rarityName(rf) })).sort((a, b) => a.name.localeCompare(b.name));
    return rarityOpts;
  }
  async function pickPlayer(text) {
    form.plText = text;
    const hit = (await playerIndex()).find(p => labelOf(p) === text);
    if (!hit) return;
    form.player = hit; form.ver = "any";
    const vers = (await cardList()).filter(c => Number(c.playerId) === Number(hit.id) && (c.defId || c.id));
    const list = vers.map(c => ({ defId: Number(c.defId || c.id), r: c.rating, rf: c.rareflag || 0 }));
    // the regular card is always there (EA's player list has it), even when the synced card list lacks it
    if (!list.some(v => v.defId === Number(hit.id))) list.push({ defId: Number(hit.id), r: hit.r, rf: REG });
    // One choice per rarity: every card of that rarity is covered, still in a single search per pass
    // (one card: its exact id; several, e.g. two Thunderstruck: the player + that rarity).
    const groups = new Map();
    for (const v of list) { const rf = v.rf <= 1 ? REG : v.rf; if (!groups.has(rf)) groups.set(rf, []); groups.get(rf).push(v); }
    form.versions = [...groups].map(([rf, vs]) => {
      const r = Math.max(...vs.map(v => v.r || 0)), n = vs.length;
      return { value: "r" + rf, rf, r, n, defId: n === 1 ? vs[0].defId : 0, label: `${rf === REG ? "Regular" : rarityName(rf)} ${r}${n > 1 ? ` \u00b7 ${n} cards` : ""}` };
    }).sort((a, b) => b.r - a.r || a.rf - b.rf);
    form.synced = vers.length > 0;
    draw();
  }
  function addCard() {
    const s = load(), pl = form.player, price = form.price || s.price;
    const v = pl && form.ver !== "any" ? form.versions.find(x => x.value === form.ver) : null;
    if (!pl && form.plText.trim()) { flash("Pick the player from the suggestions (or clear the box for any player)."); return; }
    if (!pl && form.rarity === ANYR && form.level === "any") { flash("Too broad: choose a player, a rarity or a quality."); return; }
    if (!v && form.rating && form.level !== "any" && tierOf(form.rating) !== form.level) { flash(`A ${form.rating} is ${tierOf(form.rating)}, not ${form.level}.`); return; }
    if (!(price > 0)) { flash("Set a max Buy Now price."); return; }
    const e = v
      ? { defId: v.defId, playerId: pl.id, name: pl.name, r: v.r, ver: v.label, rarity: v.rf, level: "any", rating: 0, price }
      : { defId: 0, playerId: pl ? pl.id : 0, name: pl ? pl.name : "Any card", r: form.rating || 0, rarity: form.rarity, level: form.level, rating: form.rating || 0, price,
          ver: [form.rarity === ANYR ? (pl ? "Any version" : "") : rarityName(form.rarity), form.level === "any" ? "" : form.level, form.rating ? `rated ${form.rating}` : ""].filter(Boolean).join(" \u00b7 ") };
    e.key = keyOf(e);
    const i = s.list.findIndex(x => x.key === e.key);
    if (i >= 0) s.list[i] = e; else s.list.push(e);
    save(s);
    flash(`${i >= 0 ? "Updated" : "Added"}: ${e.name}${e.ver ? " \u00b7 " + e.ver : ""} up to ${fmt(price)}.`);
  }
  async function addRating() {
    const s = load(), rating = Number(root.querySelector("input.rt").value), price = Number(root.querySelector("input.rp").value) || s.price;
    if (!(rating >= 75 && rating <= 99)) { flash("Enter a gold rating (75 or higher)."); return; }
    const { players, synced } = await fodderOf(rating);
    if (!players.length) { flash(`Couldn't find any ${rating}-rated gold players (EA's player list may not have loaded yet; open the Transfer Market once).`); return; }
    let added = 0;
    for (const p of players) {
      const row = { defId: p.id, playerId: p.id, name: p.name, r: p.r, ver: "Regular", rarity: REG, level: "any", rating: 0, price };
      row.key = keyOf(row);
      const i = s.list.findIndex(x => x.key === row.key);
      if (i >= 0) s.list[i] = row; else { s.list.push(row); added++; }
    }
    s.list.sort((a, b) => (b.r - a.r) || a.name.localeCompare(b.name));
    s.lastRating = rating; s.ratingPrice = price;
    save(s); draw();
    flash(`Added ${added} ${rating}-rated gold player${added === 1 ? "" : "s"} at ${fmt(price)}${players.length > added ? ` (${players.length - added} already listed, price updated)` : ""}.${synced ? "" : " Heroes can't be told apart without Gallery Sync here; at a fodder price they won't be bought anyway."}`);
  }
  // Takes players off the list when your club already has a tradeable copy of that card.
  let checking = false;
  async function dropOwned() {
    if (checking) return;
    checking = true; flash("Checking your club\u2026");
    try {
      const club = await clubCopies(), s = load();
      const owned = s.list.filter(p => ownedDef(p) && (club.get(ownedDef(p)) || []).some(c => is(c, "isTradeable")));
      s.list = s.list.filter(p => !owned.includes(p));
      save(s);
      flash(owned.length ? `Removed ${owned.length} you already own tradeable: ${owned.map(p => p.name).join(", ")}.` : "None of these are in your club as tradeable cards.");
    } catch (e) { flash("Couldn't read your club: " + (e.message || e)); }
    checking = false;
  }
  function closePanel() { if (root) root.querySelector(".wrap").hidden = true; }
  // ---------- price steps by rating ----------
  // Moves each card one EA price step from its own price: 50 under 1,000, 100 under 10,000, 250 under 50,000, ...
  const stepUp = v => { const b = Math.max(150, toStep(v)); return Math.min(15000000, b + tiers().find(t => b >= t.min).inc); };
  const stepDown = v => { const b = toStep(v); return Math.max(200, b < v ? b : prevStep(b)); };
  // which: "all", or a rating (0 = entries without one). During a run the new prices apply from the next search.
  function bumpPrices(which, dir) {
    const s = load(), hit = p => which === "all" || String(p.r || 0) === which, now = new Map();
    for (const p of s.list) if (hit(p)) { p.price = dir > 0 ? stepUp(p.price) : stepDown(p.price); now.set(p.key, p.price); }
    save(s);
    if (run && !run.done) for (const p of run.s.list) if (now.has(p.key)) { p.price = now.get(p.key); run.crit.delete(p.key); }
    draw();
  }
  function bumpHtml(list) {
    const by = new Map();
    for (const p of list) { const r = p.r || 0; if (!by.has(r)) by.set(r, []); by.get(r).push(p.price); }
    const one = (k, name, ps) => { const lo = Math.min(...ps), hi = Math.max(...ps);
      return `<span class="bump"><button class="btn" data-bump="${k}" data-dir="-1" title="One step down" ${hi <= 200 ? "disabled" : ""}>\u2212</button><span><b>${name}</b> <span class="mut small">\u00d7${ps.length} \u00b7 ${lo === hi ? fmt(lo) : fmt(lo) + "\u2013" + fmt(hi)}</span></span><button class="btn" data-bump="${k}" data-dir="1" title="One step up">+</button></span>`; };
    const groups = [...by].sort((a, b) => b[0] - a[0]).map(([r, ps]) => one(r, r || "No rating", ps));
    return `<div class="mut small" style="margin-top:12px">Move prices one step, each card from its own price:</div>
      <div class="row" style="margin-top:6px">${by.size > 1 ? one("all", "All", list.map(p => p.price)) : ""}${groups.join("")}</div>`;
  }
  function swapHtml(going) {
    return `<div class="card">
        <div class="row" style="justify-content:flex-end"><button class="btn" data-a="close">Close</button></div>
        <div class="row"><div><h2>Swap untradeables</h2><div class="mut small">Tradeable players on your transfer list (not listed, not sold) whose club copy is untradeable go into your club; the untradeable copy goes to SBC storage.</div></div><span class="sp"></span>
          ${sw && sw.phase === "running" ? `<button class="btn stop" data-a="stopswaps">Stop</button>` : `<button class="btn" data-a="findswaps" ${going || (sw && sw.phase === "finding") ? "disabled" : ""}>${sw && sw.phase === "finding" ? "Looking\u2026" : "Find swaps"}</button>`}
          ${sw && sw.phase === "found" && sw.list.length ? `<button class="btn pri" data-a="doswaps" ${going ? "disabled" : ""}>Swap ${sw.list.length}</button>` : ""}</div>
        ${sw && sw.phase !== "finding" && sw.list.length ? `<table><tr><th>Player</th><th>OVR</th><th></th></tr>${sw.list.map(x => `<tr><td>${esc(x.name)}</td><td>${x.r || ""}</td><td>${x.ok ? '<span class="tag ok">swapped</span>' : ""}</td></tr>`).join("")}</table>` : ""}
        ${sw && sw.phase === "found" && sw.list.length && sw.room ? (sw.room.free === 0
          ? `<div class="note">Your SBC storage is full (${sw.room.used} of ${sw.room.size}). Each swap sends the untradeable copy there, so EA won't swap until you use some storage cards in SBCs.</div>`
          : `<div class="mut small" style="margin-top:8px">SBC storage: ${sw.room.used} of ${sw.room.size} used, room for ${sw.room.free} swap${sw.room.free === 1 ? "" : "s"}.${sw.room.free < sw.list.length ? ` It stops when storage is full.` : ""}</div>`) : ""}
        ${sw && sw.phase === "found" && !sw.list.length ? '<div class="mut small" style="margin-top:8px">Nothing to swap: no unlisted player on your transfer list has an untradeable copy in your club.</div>' : ""}
        ${sw && sw.log.length ? `<pre>${esc(sw.log.join("\n"))}</pre>` : ""}
    </div>`;
  }
  // ---------- FUTNEXT price beside each entry ----------
  // An exact card: its price. A player (any version, or one rarity with several cards): the cheapest of the
  // cards the entry covers, shown as "from". No player: too many cards to price, so a dash.
  let fnP = new Map(), fnAsked = new Set(), fnOff = false;
  async function fnCards(p) {
    if (p.defId) return [String(p.defId)];
    if (!p.playerId) return [];
    const cards = (await cardList()).filter(c => Number(c.playerId) === Number(p.playerId))
      .map(c => ({ definitionId: Number(c.defId || c.id), databaseId: p.playerId, rareflag: c.rareflag || 0, rating: c.rating }));
    const base = (await playerIndex()).find(x => Number(x.id) === Number(p.playerId));
    if (!cards.some(c => c.definitionId === Number(p.playerId))) cards.push({ definitionId: Number(p.playerId), databaseId: p.playerId, rareflag: 0, rating: (base && base.r) || p.r });
    return cards.filter(c => fits(p, c)).map(c => String(c.definitionId));
  }
  const fnText = k => {
    const v = fnP.get(k);
    if (v === undefined && !fnOff) return '<span class="mut">\u2026</span>';
    return v && v.price > 0 ? (v.n > 1 ? '<span class="mut">from</span> ' : "") + fmt(v.price) : '<span class="mut">\u2013</span>';
  };
  const FN_NOTE = "No FUTNEXT prices: the FUTNEXT enhancer isn't answering in this browser.";
  // Written straight into the cells, so an open price box keeps its focus.
  function fnPaint() {
    root.querySelectorAll("[data-fn]").forEach(el => { el.innerHTML = fnText(el.dataset.fn); });
    const n = root.querySelector("[data-fnnote]"); if (n) n.textContent = fnOff ? FN_NOTE : "";
  }
  async function fnLoad(list) {
    const todo = list.filter(p => !fnAsked.has(p.key)), map = fnP;
    if (fnOff || !todo.length) return;
    todo.forEach(p => fnAsked.add(p.key));
    let ok = false;
    const defs = new Map();
    try {
      const api = A();
      if (api.futnextHere && await api.futnextHere()) {
        for (const p of todo) defs.set(p.key, await fnCards(p));
        const ids = [...new Set([...defs.values()].flat())], prices = ids.length ? (await api.getPrices(ids)).prices || {} : {};
        for (const [k, ds] of defs) { const have = ds.map(d => prices[d]).filter(v => v > 0); map.set(k, { price: have.length ? Math.min(...have) : 0, n: ds.length }); }
        ok = true;
      }
    } catch (_) { ok = defs.size > 0; todo.forEach(p => { if (!map.has(p.key)) map.set(p.key, { price: 0, n: 0 }); }); }
    if (map !== fnP) return;
    if (!ok) fnOff = true;
    if (root) fnPaint();
  }
  function draw() {
    if (!root) return;
    const going = run && !run.done, s = load();
    fab.classList.toggle("on", !!going);
    fab.textContent = going ? `STOCKING \u00b7 ${run.bought} bought \u00b7 ${run.searches} searches` : "STOCK CLUB";
    if (swFab) swFab.textContent = sw && sw.phase === "running" ? `SWAPPING \u00b7 ${sw.done || 0} of ${sw.list.length}` : "SWAP UNTRADEABLES";
    if (soFab) soFab.textContent = so && so.phase === "running" ? `MOVING \u00b7 ${so.done} of ${so.todo.length}` : "STORAGE TO CLUB";
    if (blFab) blFab.textContent = bl && bl.phase === "running" ? `LISTING \u00b7 ${bl.done} of ${bl.todo.length}` : "BULK LIST";
    const wrap = root.querySelector(".wrap");
    if (wrap.hidden) return;
    if (view === "bulk") { wrap.innerHTML = bulkHtml(); bulkSum(); return; }
    if (view === "store") { wrap.innerHTML = storeHtml(); return; }
    if (view === "swap") { wrap.innerHTML = swapHtml(going); return; }
    const st = id => {
      const v = run && run.status[id];
      if (!v) return "";
      if (v === "owned") return '<span class="tag own">owned (tradeable)</span>';
      if (v.startsWith("bought")) return `<span class="tag ok">${esc(v)}</span>`;
      return `<span class="tag">${esc(v)}</span>`;
    };
    const rows = s.list.map(p => `<tr><td>${esc(p.name)}</td><td>${p.ver ? `<span class="tag">${esc(p.ver)}</span>` : ""}</td><td>${p.r || ""}</td><td data-fn="${esc(p.key)}">${fnText(p.key)}</td><td><input type="number" data-price="${esc(p.key)}" value="${p.price}" step="50" min="200" ${going ? "disabled" : ""}></td><td>${st(p.key)}</td><td>${going ? "" : `<button class="x" data-del="${esc(p.key)}" title="Remove ${esc(p.name)}">\u2715 remove</button>`}</td></tr>`).join("");
    if (!form.price) form.price = s.price;
    if (!rarityOpts) loadRarities().then(() => draw());
    const dis = going ? "disabled" : "", ver = form.player && form.ver !== "any";
    const opt = (v, cur, label) => `<option value="${esc(v)}" ${String(v) === String(cur) ? "selected" : ""}>${esc(label)}</option>`;
    wrap.innerHTML = `<div class="card">
      <div class="row"><div><h2>Stock club</h2><div class="mut small">Buys one card for each entry on the list at or below its max Buy Now, the moment one shows up; with several, it goes for the last one listed. An entry can be an exact version, any version of a player, one rarity of a player, or (with no player) a rarity and/or quality. Each goes into your club; if you have an untradeable copy, that copy goes to SBC storage and the new card takes its place.</div></div><span class="sp"></span><button class="btn" data-a="close">Close</button></div>
      <div class="form">
        <div class="row">
          <label style="flex:1">Player <input type="text" class="pl" list="gx-stock-pl" placeholder="any player (optional)" value="${esc(form.player ? labelOf(form.player) : form.plText)}" style="flex:1;width:auto" ${dis}><datalist id="gx-stock-pl"></datalist></label>
          ${form.player || form.plText ? `<button class="x" data-a="clearpl" title="Clear the player" ${dis}>\u2715</button>` : ""}
          ${form.player ? `<label>Version <select data-form="ver" ${dis}>${opt("any", form.ver, "Any version")}${form.versions.map(v => opt(v.value, form.ver, v.label)).join("")}</select></label>` : ""}
        </div>
        ${form.player && !form.synced ? '<div class="mut small">Only the regular card is listed: run Gallery Sync in this browser to see every version.</div>' : ""}
        <div class="row" style="margin-top:8px">
          <label>Quality <select data-form="level" ${dis || (ver ? "disabled" : "")}>${opt("any", form.level, "Any")}${opt("gold", form.level, "Gold")}${opt("silver", form.level, "Silver")}${opt("bronze", form.level, "Bronze")}</select></label>
          <label>Rarity <select data-form="rarity" ${dis || (ver ? "disabled" : "")}>${opt(ANYR, form.rarity, "Any")}${opt(REG, form.rarity, "Regular")}${(rarityOpts || []).map(r => opt(r.rf, form.rarity, r.name)).join("")}</select></label>
          <label>Rating <input type="number" data-form="rating" value="${form.rating || ""}" min="40" max="99" placeholder="any" style="width:60px" ${dis || (ver ? "disabled" : "")}></label>
          <label>Max Buy Now <input type="number" data-form="price" value="${form.price}" step="50" min="200" ${dis}></label>
          <button class="btn pri" data-a="add" ${dis}>Add card</button>
        </div>
        ${!form.player && form.rating ? '<div class="mut small">Without a player, EA can\'t search by rating: the rating only filters what comes back, so set a rarity or quality too.</div>' : ""}
      </div>
      <div class="row" style="margin-top:8px">
        <label>All gold fodder rated <input type="number" class="rt" min="75" max="99" value="${s.lastRating || 87}" style="width:60px" ${going ? "disabled" : ""}></label>
        <label>at <input type="number" class="rp" step="50" min="200" value="${s.ratingPrice || s.price}" ${going ? "disabled" : ""}></label>
        <button class="btn" data-a="addrating" ${going ? "disabled" : ""}>Add rating</button>
      </div>
      <div class="row" style="margin-top:8px">
        <button class="btn" data-a="import" ${going ? "disabled" : ""}>Import FUTNEXT filters\u2026</button><input type="file" accept=".json,application/json" hidden>
        <button class="btn" data-a="setall" ${going || !s.list.length ? "disabled" : ""}>Set all prices to ${fmt(form.price || s.price)}</button>
        <button class="btn" data-a="dropowned" ${going || !s.list.length ? "disabled" : ""}>Remove ones I own (tradeable)</button>
        <button class="btn" data-a="clear" ${going || !s.list.length ? "disabled" : ""}>Clear list</button>
        <span class="mut small">${esc(flashMsg)}</span>
      </div>
      ${s.list.length ? bumpHtml(s.list) : ""}
      ${s.list.length ? `<table><tr><th>Card</th><th>Version / filters</th><th>OVR</th><th>FUTNEXT</th><th>Max Buy Now</th><th>This run</th><th></th></tr>${rows}</table><div class="mut small" data-fnnote>${fnOff ? FN_NOTE : ""}</div>` : '<div class="mut small" style="margin-top:10px">Nothing on the list yet. Add a card, a whole rating, or import a FUTNEXT filters file.</div>'}
      <div class="row" style="margin-top:12px">
        <label><input type="checkbox" data-f="keep" ${s.keep ? "checked" : ""} ${dis} style="width:auto"> Keep buying a player after one is bought</label>
        ${s.keep ? `<label>Up to <input type="number" data-f="keepMax" value="${s.keepMax || 0}" min="0" max="100" style="width:60px" ${dis}> of each (0 = no limit)</label>` : ""}
        <label><input type="checkbox" data-f="skipOwned" ${s.skipOwned && !s.keep ? "checked" : ""} ${going || s.keep ? "disabled" : ""} style="width:auto"> Skip players I already own a tradeable copy of</label>
        <label>Seconds between searches <input type="number" data-f="gapMin" value="${gapOf(s)[0]}" min="1" max="120" step="0.5" style="width:56px" ${dis}> to <input type="number" data-f="gapMax" value="${gapOf(s)[1]}" min="1" max="120" step="0.5" style="width:56px" ${dis}></label>
        <label>Spend limit <input type="number" data-f="spend" value="${s.spend}" step="1000" min="0" ${going ? "disabled" : ""}> (0 = none)</label>
      </div>
      ${s.keep ? `<div class="note">Keep buying is on: extra copies go to your transfer list, or stay in unassigned when that's full.${s.spend > 0 ? "" : " No spend limit is set, so it can use all your coins."}</div>` : ""}
      <div class="note">This buys cards with your coins. <span data-gapnote>${gapText(s)}</span> between searches with a 15 s pause every minute, one buy per search, bought with no delay; it stops at the first 401, 429, 458 (captcha), 470 (coins), 494, 512 or 521 from EA, or after a run of 60\u2013120 min. EA doesn't allow automated trading and watches for it.</div>
      ${run ? `<div class="row" style="margin-top:10px"><span>Bought <b>${run.bought}</b></span><span>Spent <b>${fmt(run.spent)}</b></span><span>Searches <b>${run.searches}</b></span>${run.react.length ? `<span>Reaction <b>${(run.react.reduce((a, b) => a + b, 0) / run.react.length).toFixed(1)} ms</b></span>` : ""}${going && run.last ? `<span class="mut">Last searched: ${esc(run.last)}${run.lastFound ? ` (${run.lastFound} found)` : ""}</span>` : ""}</div>` : ""}
      <div class="row" style="margin-top:12px"><span class="sp"></span>${going ? `<button class="btn stop" data-a="stop">Stop</button>` : `<button class="btn pri" data-a="start" ${s.list.length ? "" : "disabled"}>Start</button>`}</div>
      ${run && run.log.length ? `<pre>${esc(run.log.join("\n"))}</pre>` : ""}
    </div>`;
    fnLoad(s.list);
  }
  window.__gxStockReset = () => { index = null; };
  window.__gxStock = { start: () => start(), stop: () => { if (run) run.stopped = true; }, state: () => run, importFutnext };
})();
