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
  const defaults = { rating: 86, rarity: 0, quality: "any", amount: 7000, maxMinutes: 5, maxCoins: 0, runMinutes: 0, sendTo: "club" };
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
    try { for (const c of (api.marketCards ? await api.marketCards() : [])) if (c.rareflag === 12 || c.rareflag === 72 || c.icon || c.hero) special.add(Number(c.defId || c.id)); } catch (_) {}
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
  const auction = it => { try { return it._auction || it.getAuctionData(); } catch (_) { return null; } };

  // ---------- your targets ----------
  const PILE = () => window.ItemPile || { CLUB: 7, TRANSFER: 5, PURCHASED: 6 }; // eslint-disable-line no-undef
  async function readTargets() {
    const r = await observe(svc().Item.requestWatchedItems());
    if (!r || !r.success) {
      if (errOf(r) === CAPTCHA) throw stop("EA wants a captcha. Stopped: solve it in the Web App before using the market again, and give it a rest.");
      throw stop("Couldn't read your Transfer Targets" + (r && r.status ? ` (status ${r.status})` : ""));
    }
    return itemsOf(r);
  }
  const is = (a, m) => { try { return !!a[m](); } catch (_) { return false; } };
  // About every 15 s: on cards it bid on and has been outbid on, bids the next step again (up to your maximum).
  // Cards that went past your maximum come out of your targets; in timed mode it also clears lost cards and
  // sends won cards on.
  // Returns what's left in your targets.
  async function manage(s) {
    run.lastManage = Date.now();
    const items = await readTargets();
    const won = [], drop = [], keep = [];
    for (const it of items) {
      if (run.stopped) { keep.push(it); continue; }
      const a = auction(it);
      if (!a) { keep.push(it); continue; }
      const mine = run.mine.has(a.tradeId);
      if (is(a, "isWon")) { (run.timed ? won : keep).push(it); continue; }
      if (is(a, "isExpired") || is(a, "isClosedTrade")) { (run.timed ? drop : keep).push(it); continue; }
      if (is(a, "isActiveTrade") && is(a, "isOutbid")) {
        const next = nextBid(a);
        if (mine && a.expires > 0 && next <= run.amount && !(a.buyNowPrice > 0 && a.buyNowPrice <= next) && !capped(s, next)) {
          await placeBid(it, a, next, true);
          keep.push(it);
          continue;
        }
        if (mine && next > run.amount) { // past your maximum: let it go and take it out of your targets
          if (!run.beyond.has(a.tradeId)) { run.beyond.add(a.tradeId); log(`Outbid past your ${fmt(run.amount)} maximum on ${cardName(it)}; removing it from your targets.`); }
          drop.push(it);
          continue;
        }
        (run.timed ? drop : keep).push(it);
        continue;
      }
      keep.push(it);
    }
    if (drop.length) {
      await sleep(gap(900, 1900));
      const r = await observe(svc().Item.untarget(drop));
      if (r && r.success) log(`Cleared ${drop.length} lost or outbid card${drop.length === 1 ? "" : "s"} from your targets.`);
      else { keep.push(...drop); log(`Couldn't clear lost cards (status ${errOf(r)}).`); }
    }
    if (won.length) {
      for (const it of won) run.spent += (auction(it) || {}).currentBid || 0;
      run.won += won.length;
      keep.push(...await sendWon(won, s.sendTo));
    }
    const liveHigh = it => { const a = auction(it); return a && is(a, "isActiveTrade") && is(a, "isHighestBid"); };
    run.held = keep.reduce((t, it) => t + (liveHigh(it) ? auction(it).currentBid : 0), 0);
    run.winning = keep.filter(liveHigh).length;
    // Bids of this run still in play: winning, or outbid but still worth another bid.
    run.liveMine = keep.filter(it => { const a = auction(it); return a && run.mine.has(a.tradeId) && is(a, "isActiveTrade") && (is(a, "isHighestBid") || nextBid(a) <= run.amount); }).length;
    draw();
    return keep;
  }
  const cardName = it => { try { return `${A().playerName ? A().playerName({ id: String(it.definitionId), defId: it.definitionId, assetId: it.databaseId }) || "a card" : "a card"} (${it.rating})`; } catch (_) { return "a card"; } };
  // Won cards: to your club (duplicates to the transfer list), the transfer list, or unassigned; if a pile is
  // full, the next one. Returns any that couldn't be moved (they stay in your targets).
  async function sendWon(won, to) {
    const P = PILE(), full = p => { try { return repositories.Item.isPileFull(p); } catch (_) { return false; } }; // eslint-disable-line no-undef
    const order = { club: [P.CLUB, P.TRANSFER, P.PURCHASED], transfer: [P.TRANSFER, P.PURCHASED], unassigned: [P.PURCHASED] }[to] || [P.CLUB, P.TRANSFER, P.PURCHASED];
    const name = p => (p === P.CLUB ? "your club" : p === P.TRANSFER ? "your transfer list" : "unassigned");
    let left = won.slice();
    for (const pile of order) {
      if (!left.length) break;
      const go = pile === P.CLUB ? left.filter(it => !is(it, "isDuplicate")) : left;
      if (!go.length || (pile !== P.CLUB && full(pile))) continue;
      await sleep(gap(900, 1900));
      const r = await observe(svc().Item.move(go, pile));
      if (r && r.success) { log(`Won ${go.length} card${go.length === 1 ? "" : "s"}: sent to ${name(pile)}.`); left = left.filter(it => !go.includes(it)); }
      else log(`Couldn't send won cards to ${name(pile)} (status ${errOf(r)}).`);
    }
    if (left.length) log(`${left.length} won card${left.length === 1 ? "" : "s"} left in your targets (destinations full).`);
    return left;
  }

  // ---------- the run ----------
  let run = null;
  const stop = msg => Object.assign(new Error(msg), { stop: true });
  const log = m => { if (!run) return; run.log.unshift(new Date().toLocaleTimeString() + "  " + m); run.log.length = Math.min(run.log.length, 80); draw(); };
  const CAPTCHA = 458, NO_COINS = 470, FULL = 473, DENIED = 461, NO_TRADE = 478;
  const MAX_SEARCHES = 400;
  const CAP_MSG = s => `Reached your limit of ${fmt(s.maxCoins)} coins (won plus held in bids).`;
  const capped = (s, amt) => s.maxCoins > 0 && run.spent + run.held + (amt || run.amount) > s.maxCoins;
  // Places one bid. Returns true if it went through; throws to stop the run on EA trouble.
  // If EA turns a bid down because the card has moved on since we looked (someone else bid), it reads the
  // card's current price and tries the next valid amount, up to your maximum, until a bid goes through.
  async function refreshed(it) {
    try {
      const r = await observe(svc().Item.refreshAuctions([it]));
      const fresh = itemsOf(r).find(x => x && x.id === it.id) || it;
      return auction(fresh) || auction(it);
    } catch (_) { return null; }
  }
  async function placeBid(it, a, amt, again) {
    for (let attempt = 0; attempt < 6; attempt++) {
      await sleep(gap(900, 1900));
      if (run.stopped) return false;
      const b = await observe(svc().Item.bid(it, amt));
      const bc = errOf(b);
      if (b && b.success) {
        run.mine.add(a.tradeId); run.held += amt; run.liveMine++; run.lastBidAt = Date.now();
        if (again) { run.rebids++; log(`Outbid on ${cardName(it)}: bid again, ${fmt(amt)}.`); }
        else { run.have++; run.bids++; log(`Bid ${fmt(amt)} on ${cardName(it)}, ${Math.max(0, Math.round(a.expires / 60))} min left. Targets ${run.have}/${run.limit}.`); }
        return true;
      }
      if (bc === CAPTCHA) throw stop("EA wants a captcha. Stopped: solve it in the Web App before using the market again, and give it a rest.");
      if (bc === NO_COINS) throw stop("Not enough coins for another bid. Stopped.");
      if (bc === FULL) { run.have = run.limit; return false; }
      if (bc === NO_TRADE) { log(`Missed ${cardName(it)}: it has ended.`); return false; }
      if (bc === DENIED) {
        // Usually a bid placed since we looked: read the current price and go one step over it.
        const now = await refreshed(it);
        if (now && (is(now, "isClosedTrade") || is(now, "isExpired") || (now.expires != null && now.expires <= 0))) { log(`Missed ${cardName(it)}: it has ended.`); return false; }
        if (now && is(now, "isHighestBid")) { run.mine.add(a.tradeId); return true; } // it's ours after all
        const next = now ? nextBid(now) : amt + incAt(amt);
        if (next <= amt) { log(`Bid on ${cardName(it)} refused (status ${bc}).`); return false; }
        if (next > run.amount) { log(`${cardName(it)} went past your ${fmt(run.amount)} maximum before the bid landed.`); return false; }
        if (now && now.buyNowPrice > 0 && now.buyNowPrice <= next) return false; // never a Buy Now
        log(`${cardName(it)} was bid on meanwhile${now ? ` (now ${fmt(now.currentBid)})` : ""}; trying ${fmt(next)}.`);
        if (now) a = Object.assign({}, a, { currentBid: now.currentBid });
        amt = next;
        continue;
      }
      if (++run.errors >= 3) throw stop(`EA keeps refusing bids (status ${bc}). Stopped.`);
      log(`Bid refused (status ${bc}).`);
      return false;
    }
    return false;
  }
  // One pass over the cards ending soonest: bids on every fitting one until targets are full.
  // Returns true if it placed any bid.
  async function bidPass(s) {
    let bid = false;
    for (let k = 0; k < run.players.length && !run.stopped && run.have < run.limit; k++) {
      if (Date.now() - run.lastManage > 15000) run.have = (await manage(s)).length; // keep up with outbids
      const p = run.players[run.pi];
      run.pi = (run.pi + 1) % run.players.length;
      if (await bidPlayer(s, p)) bid = true;
    }
    return bid;
  }
  async function bidPlayer(s, player) {
    let page = 1, bid = false;
    while (!run.stopped && page <= 5) {
      if (run.searches >= MAX_SEARCHES) throw stop(`Stopped after ${MAX_SEARCHES} searches to stay well under EA's limits. Start again later if you like.`);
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
        if (a.expires <= 0 || run.seen.has(a.tradeId) || (a.tradeState && a.tradeState !== "active")) continue;
        if (a.bidState === "highest" || is(a, "isHighestBid")) continue; // already ours
        if (s.rating && it.rating !== s.rating) continue;
        if (s.rarity >= 0 && it.rareflag != null && it.rareflag !== s.rarity) continue;
        if (s.quality !== "any" && it.rating && tierOf(it.rating) !== s.quality) continue;
        const amt = nextBid(a); // the least EA accepts: starting price, or one step over the current bid
        if (amt > run.amount) continue; // already beyond your maximum
        if (a.buyNowPrice > 0 && a.buyNowPrice <= run.amount) continue; // could end as a Buy Now: never
        if (run.have >= run.limit) return bid;
        if (capped(s, amt)) return bid;
        run.seen.add(a.tradeId);
        if (await placeBid(it, a, amt, false)) bid = true;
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
    const timed = s.runMinutes > 0;
    run = { done: false, stopped: false, log: [], bids: 0, held: 0, spent: 0, won: 0, winning: 0, searches: 0, errors: 0, s, timed,
      amount: validBid(s.amount), seen: new Set(), limit: targetsLimit(), have: 0, until: timed ? Date.now() + s.runMinutes * 60e3 : 0,
      mine: new Set(), beyond: new Set(), rebids: 0, liveMine: 0, lastManage: 0 };
    draw();
    try {
      const what = `${s.rating ? s.rating + "-rated " : ""}${s.quality !== "any" ? s.quality + " " : ""}${s.rarity === ANY ? "" : s.rarity === REGULAR ? "regular " : rarityName(s.rarity) + " "}cards`;
      if (!s.rating && s.rarity <= REGULAR && s.quality === "any") throw stop("Choose a rating, a quality (bronze, silver or gold), a special rarity, or a mix: every card on the market is too broad.");
      if (s.rating && s.quality !== "any" && tierOf(s.rating) !== s.quality) throw stop(`A ${s.rating} is ${tierOf(s.rating)}, not ${s.quality}: set Quality to Any or ${tierOf(s.rating)}.`);
      let pk = null;
      if (s.rating) pk = s.rarity <= REGULAR ? await pickPlayers(s, run.amount) : await pickSpecials(s, run.amount);
      if (pk && pk.tooDear) throw stop(`The cheapest of the ${what} (${pk.tooDear.name}) goes for about ${fmt(pk.tooDear.price)}, well above your ${fmt(run.amount)} bid, so there'd be nothing to win. Raise the bid or change the filters.`);
      if (pk && pk.players.length) {
        run.players = pk.players; run.pi = 0;
        log(`Searching ${pk.players.length} card${pk.players.length === 1 ? "" : "s"} (${what}${pk.priced ? `, the cheapest up to ${PER_RATING}` : ""}), one per search: ${pk.players.slice(0, 12).map(p => `${p.name} ${p.r}${p.price ? " ~" + fmt(p.price) : ""}`).join(", ")}${pk.players.length > 12 ? ", \u2026" : ""}.`);
      } else if (!s.rating || s.rarity > REGULAR) {
        // No rating (or no saved list of that rating's special cards): EA's rarity and quality filters, one
        // search for all of them.
        run.players = [{ rarity: s.rarity, level: s.quality, name: what }]; run.pi = 0;
        log(`Searching every ${what.replace(/ cards$/, "")} card on the market${s.rating ? ` and bidding only on ${s.rating}s` : ""}.`);
      } else throw stop(`No ${what} found.`);
      run.have = (await manage(s)).length;
      log(`Transfer Targets: ${run.have} of ${run.limit}. Bidding the least EA accepts, up to ${fmt(run.amount)}, on ${what} ending within ${s.maxMinutes} min${timed ? `, for ${s.runMinutes} min` : ""}; checking for outbids about every 15 s.`);
      while (!run.stopped) {
        const bidding = timed ? Date.now() < run.until : true;
        if (bidding && capped(s)) {
          if (!run.saidCap) { run.saidCap = true; log(CAP_MSG(s) + " No new bids; still following the live ones."); }
        } else if (bidding && run.have < run.limit) {
          const placed = await bidPass(s);
          if (run.stopped) break;
          if (!placed && run.have < run.limit && !run.saidNothing) { run.saidNothing = true; log("Nothing new to bid on right now; still searching."); }
          if (placed) run.saidNothing = false;
        }
        // Done? Untimed: targets full (or spend limit) and every bid of this run has finished. Timed: time's up and the same.
        const noMore = !bidding || capped(s) || (!timed && run.have >= run.limit);
        if (noMore && run.lastManage < (run.lastBidAt || 0)) run.have = (await manage(s)).length; // see the latest bids before deciding
        if (noMore && !run.liveMine) {
          throw stop(timed ? "Time's up: all bids have finished and your targets are tidied." : (capped(s) ? CAP_MSG(s) + " All bids have finished." : "Transfer Targets are full and all your bids have finished."));
        }
        if (bidding && !capped(s) && run.have < run.limit) continue; // room for more: search again straight away (outbids are checked every ~15 s as it goes)
        if (noMore && !run.saidWait) { run.saidWait = true; log(`${timed && !bidding ? "Time's up: no new cards." : "No room for new cards."} Following your ${run.liveMine} live bid${run.liveMine === 1 ? "" : "s"} until they finish.`); }
        await sleep(gap(12000, 18000));
        if (!run.stopped) run.have = (await manage(s)).length;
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
    input,select{background:#0a1322;color:inherit;border:1px solid #2a3d5a;border-radius:6px;padding:4px;font:inherit}input{width:76px}
    .note{background:#2a2108;border:1px solid #5a4510;color:#ffe2a0;border-radius:10px;padding:9px 12px;margin-top:12px;font-size:13px}
    .stats{display:flex;gap:16px;margin-top:12px}.stats b{display:block;font-size:18px}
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
      else if (t.dataset.a === "start") start();
      else if (t.dataset.a === "stop" && run) { run.stopped = true; log("Stopping\u2026"); }
    });
    wrap.addEventListener("change", e => {
      const t = e.target, s = loadS();
      if (!t.dataset.f) return;
      s[t.dataset.f] = t.tagName === "SELECT" ? t.value : Number(t.value);
      if (t.dataset.f === "rating") { s.ratingSet = true; s.rating = Number(t.value) || 0; }
      saveS(s);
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
      <div class="row"><div><h2>Auto-bid</h2><div class="mut small">Bids the least EA accepts on cards ending soonest, and about every 15 s bids the next step on any it's been outbid on, never above your max bid, until your Transfer Targets are full and its bids have finished. With "Run for", it keeps going: clears lost cards, sends won cards on, and fills your targets again until the time is up. It never uses Buy Now. Bids hold your coins until you're outbid.</div></div><span class="sp"></span><button class="btn" data-a="close">Close</button></div>
      <div class="f">
        <label>Rating <input type="number" data-f="rating" value="${s.rating || ""}" min="45" max="99" placeholder="any" ${going ? "disabled" : ""}></label>
        <label>Quality <select data-f="quality" ${going ? "disabled" : ""}>${["any", "bronze", "silver", "gold"].map(q => `<option value="${q}" ${s.quality === q ? "selected" : ""}>${q[0].toUpperCase() + q.slice(1)}</option>`).join("")}</select></label>
        <label>Rarity <select data-f="rarity" ${going ? "disabled" : ""}><option value="-1" ${s.rarity === ANY ? "selected" : ""}>Any</option><option value="0" ${s.rarity === 0 ? "selected" : ""}>Regular</option>${(rarities || []).map(([k, n]) => `<option value="${k}" ${s.rarity === k ? "selected" : ""}>${esc(n)}</option>`).join("")}${rarities ? "" : (s.rarity ? `<option value="${s.rarity}" selected>${esc(rarityName(s.rarity))}</option>` : "")}</select></label>
        <label>Max bid <input type="number" data-f="amount" value="${s.amount}" min="150" step="50" ${going ? "disabled" : ""}> coins</label>
        <label>Ending within <input type="number" data-f="maxMinutes" value="${s.maxMinutes}" min="1" max="60" ${going ? "disabled" : ""}> min</label>
        <label>Spend limit <input type="number" data-f="maxCoins" value="${s.maxCoins}" min="0" step="1000" ${going ? "disabled" : ""}> coins (0 = none)</label>
        <label>Run for <input type="number" data-f="runMinutes" value="${s.runMinutes}" min="0" max="240" ${going ? "disabled" : ""}> min (0 = until targets are full)</label>
        <label>Send won cards to <select data-f="sendTo" ${going ? "disabled" : ""}>${sel("sendTo", "club", "Club (duplicates: transfer list)")}${sel("sendTo", "transfer", "Transfer list")}${sel("sendTo", "unassigned", "Unassigned")}</select></label>
      </div>
      <div class="note">EA doesn't allow automated trading and watches for it: expect a captcha or a temporary transfer-market ban if it's used a lot. It paces itself (2\u20134 s between searches, 1\u20132 s between bids), stops at the first captcha or error, and stops after ${MAX_SEARCHES} searches.</div>
      ${run ? `<div class="stats"><div><span class="mut small">Cards bid on</span><b>${run.bids}</b></div><div><span class="mut small">Re-bids</span><b>${run.rebids || 0}</b></div><div><span class="mut small">Winning now</span><b>${run.winning || 0}</b></div>${run.timed ? `<div><span class="mut small">Won</span><b>${run.won}</b></div><div><span class="mut small">Spent on wins</span><b>${fmt(run.spent)}</b></div>` : ""}<div><span class="mut small">Held in bids</span><b>${fmt(run.held)}</b></div><div><span class="mut small">Searches</span><b>${run.searches}</b></div>${run.timed && !run.done ? `<div><span class="mut small">Time left</span><b>${Math.max(0, Math.ceil((run.until - Date.now()) / 60e3))} min</b></div>` : ""}</div>` : ""}
      <div class="row" style="margin-top:14px"><span class="mut small">${going ? "Running: you can leave this panel open or closed; press Stop any time." : ""}</span><span class="sp"></span>
        ${going ? `<button class="btn stop" data-a="stop">Stop</button>` : `<button class="btn pri" data-a="start">Start</button>`}</div>
      ${run && run.log.length ? `<pre>${esc(run.log.join("\n"))}</pre>` : ""}
    </div>`;
  }
  window.__gxBid = { start: () => start(), stop: () => { if (run) run.stopped = true; }, state: () => run };
})();
