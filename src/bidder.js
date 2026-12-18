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
  const defaults = { rating: 86, rarity: 0, amount: 7000, maxMinutes: 5, maxCoins: 0, runMinutes: 0, sendTo: "club" };
  const REGULAR = 0; // FC 27 files every regular (non-special) card under rarity 0
  // One rating at a time (minRating/maxRating are kept equal to it for the code below).
  const loadS = () => {
    let s;
    try { s = Object.assign({}, defaults, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (_) { s = Object.assign({}, defaults); }
    if (s.minRating && !s.ratingSet) s.rating = s.minRating; // settings saved by the earlier version
    s.rating = Number(s.rating) || 0; s.rarity = Number(s.rarity) || 0;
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
    if (target.id != null) c.defId = [target.id]; else c.rarities = [target.rarity];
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
  // Clears lost and outbid cards, sends won cards on, and returns what's left.
  async function tidy(s) {
    const items = await readTargets();
    const won = [], lost = [], keep = [];
    for (const it of items) {
      const a = auction(it);
      if (!a) { keep.push(it); continue; }
      if (is(a, "isWon")) won.push(it);
      else if (is(a, "isExpired") || is(a, "isClosedTrade") || (is(a, "isActiveTrade") && is(a, "isOutbid"))) lost.push(it);
      else keep.push(it);
    }
    if (lost.length) {
      await sleep(gap(900, 1900));
      const r = await observe(svc().Item.untarget(lost));
      if (r && r.success) log(`Cleared ${lost.length} outbid or lost card${lost.length === 1 ? "" : "s"} from your targets.`);
      else { keep.push(...lost); log(`Couldn't clear outbid cards (status ${errOf(r)}).`); }
    }
    if (won.length) {
      for (const it of won) run.spent += (auction(it) || {}).currentBid || 0;
      run.won += won.length;
      keep.push(...await sendWon(won, s.sendTo));
    }
    run.held = keep.reduce((t, it) => { const a = auction(it); return t + (a && is(a, "isActiveTrade") && is(a, "isHighestBid") ? a.currentBid : 0); }, 0);
    run.winning = keep.filter(it => { const a = auction(it); return a && is(a, "isActiveTrade") && is(a, "isHighestBid"); }).length;
    return keep;
  }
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
  const capped = s => s.maxCoins > 0 && run.spent + run.held + run.amount > s.maxCoins;

  // One pass over the cards ending soonest: bids on every fitting one until targets are full.
  // Returns true if it placed any bid.
  async function bidPass(s) {
    let bid = false;
    for (let k = 0; k < run.players.length && !run.stopped && run.have < run.limit; k++) {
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
        if (a.expires > s.maxMinutes * 60) { later = true; break; } // results come soonest-ending first
        if (a.expires <= 0 || run.seen.has(a.tradeId) || (a.tradeState && a.tradeState !== "active")) continue;
        if (a.bidState === "highest" || is(a, "isHighestBid")) continue; // already ours
        if (s.rating && it.rating !== s.rating) continue;
        if (it.rareflag != null && it.rareflag !== s.rarity) continue;
        if (nextBid(a) > run.amount) continue; // already above your amount
        if (a.buyNowPrice > 0 && a.buyNowPrice <= run.amount) continue; // that would be a Buy Now: never
        if (run.have >= run.limit) return bid;
        if (capped(s)) throw stop(CAP_MSG(s));
        run.seen.add(a.tradeId);
        await sleep(gap(900, 1900));
        if (run.stopped) break;
        const b = await observe(svc().Item.bid(it, run.amount));
        const bc = errOf(b);
        if (b && b.success) {
          run.have++; run.bids++; run.held += run.amount; bid = true;
          log(`Bid ${fmt(run.amount)} on ${it.rating >= 80 && it.rating < 90 ? "an" : "a"} ${it.rating} (${Math.max(0, Math.round(a.expires / 60))} min left). Targets ${run.have}/${run.limit}.`);
        } else if (bc === CAPTCHA) throw stop("EA wants a captcha. Stopped: solve it in the Web App before using the market again, and give it a rest.");
        else if (bc === NO_COINS) throw stop("Not enough coins for another bid. Stopped.");
        else if (bc === FULL) { run.have = run.limit; return bid; }
        else if (bc === DENIED || bc === NO_TRADE) log("Missed one (outbid or ended). Moving on.");
        else if (++run.errors >= 3) throw stop(`EA keeps refusing bids (status ${bc}). Stopped.`);
        else log(`Bid refused (status ${bc}).`);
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
      amount: validBid(s.amount), seen: new Set(), limit: targetsLimit(), have: 0, until: timed ? Date.now() + s.runMinutes * 60e3 : 0 };
    draw();
    try {
      const what = `${s.rating ? s.rating + "-rated " : ""}${s.rarity === REGULAR ? "regular" : rarityName(s.rarity)} cards`;
      if (!s.rating && s.rarity === REGULAR) throw stop("Choose a rating, a special rarity, or both: every regular card on the market is too broad.");
      let pk = null;
      if (s.rating) pk = s.rarity === REGULAR ? await pickPlayers(s, run.amount) : await pickSpecials(s, run.amount);
      if (pk && pk.tooDear) throw stop(`The cheapest of the ${what} (${pk.tooDear.name}) goes for about ${fmt(pk.tooDear.price)}, well above your ${fmt(run.amount)} bid, so there'd be nothing to win. Raise the bid or change the filters.`);
      if (pk && pk.players.length) {
        run.players = pk.players; run.pi = 0;
        log(`Searching ${pk.players.length} card${pk.players.length === 1 ? "" : "s"} (${what}${pk.priced ? `, the cheapest up to ${PER_RATING}` : ""}), one per search: ${pk.players.slice(0, 12).map(p => `${p.name} ${p.r}${p.price ? " ~" + fmt(p.price) : ""}`).join(", ")}${pk.players.length > 12 ? ", \u2026" : ""}.`);
      } else if (s.rarity !== REGULAR) {
        // Rarity alone (or no saved list of that rating's cards): EA's rarity filter, one search for all of them.
        run.players = [{ rarity: s.rarity, name: rarityName(s.rarity) }]; run.pi = 0;
        log(`Searching every ${rarityName(s.rarity)} card on the market${s.rating ? ` and bidding only on ${s.rating}s` : ""}.`);
      } else throw stop(`No ${what} found.`);
      run.have = (timed ? await tidy(s) : await readTargets()).length;
      log(`Transfer Targets: ${run.have} of ${run.limit}. Bidding ${fmt(run.amount)} on ${s.rating}-rated cards ending within ${s.maxMinutes} min${timed ? `, for ${s.runMinutes} min` : ""}.`);
      while (!run.stopped) {
        const bidding = !timed || Date.now() < run.until;
        if (!timed && run.have >= run.limit) throw stop("Transfer Targets are full.");
        if (timed && !bidding) {
          // Time's up: no new bids; wait for the ones still live, then tidy up.
          if (!run.winning && !run.ended) { run.ended = true; }
          if (!run.winning) throw stop("Time's up: all bids have finished and your targets are tidied.");
          if (!run.saidEnd) { run.saidEnd = true; log(`Time's up: no new bids. Waiting for your ${run.winning} live bid${run.winning === 1 ? "" : "s"} to finish.`); }
          await sleep(gap(20000, 30000));
          if (!run.stopped) run.have = (await tidy(s)).length;
          continue;
        }
        if (capped(s)) {
          if (!timed) throw stop(CAP_MSG(s));
          if (!run.saidCap) { run.saidCap = true; log(CAP_MSG(s) + " No new bids; still tidying."); }
          run.until = Math.min(run.until, Date.now());
          continue;
        }
        let placed = false;
        if (run.have < run.limit) placed = await bidPass(s);
        if (run.stopped) break;
        if (!timed) {
          if (run.have >= run.limit) throw stop("Transfer Targets are full.");
          if (!placed) { log("Nothing new to bid on right now; checking again shortly."); await sleep(gap(15000, 25000)); }
          continue;
        }
        // Timed: let bids play out, then clear and send on, and go again.
        if (run.have >= run.limit) log(`Targets full (${run.limit}). Waiting for bids to finish.`);
        else if (!placed) log("Nothing new to bid on right now; checking again shortly.");
        await sleep(gap(20000, 30000));
        if (!run.stopped) run.have = (await tidy(s)).length;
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
      <div class="row"><div><h2>Auto-bid</h2><div class="mut small">Bids your amount on cards ending soonest, until your Transfer Targets are full. With "Run for", it keeps going: clears outbid and lost cards, sends won cards on, and bids again until the time is up. It never bids more than your amount and never uses Buy Now. Bids hold your coins until you're outbid.</div></div><span class="sp"></span><button class="btn" data-a="close">Close</button></div>
      <div class="f">
        <label>Rating <input type="number" data-f="rating" value="${s.rating || ""}" min="45" max="99" placeholder="any" ${going ? "disabled" : ""}></label>
        <label>Rarity <select data-f="rarity" ${going ? "disabled" : ""}><option value="0" ${s.rarity === 0 ? "selected" : ""}>Regular</option>${(rarities || []).map(([k, n]) => `<option value="${k}" ${s.rarity === k ? "selected" : ""}>${esc(n)}</option>`).join("")}${rarities ? "" : (s.rarity ? `<option value="${s.rarity}" selected>${esc(rarityName(s.rarity))}</option>` : "")}</select></label>
        <label>Bid <input type="number" data-f="amount" value="${s.amount}" min="150" step="50" ${going ? "disabled" : ""}> coins</label>
        <label>Ending within <input type="number" data-f="maxMinutes" value="${s.maxMinutes}" min="1" max="60" ${going ? "disabled" : ""}> min</label>
        <label>Spend limit <input type="number" data-f="maxCoins" value="${s.maxCoins}" min="0" step="1000" ${going ? "disabled" : ""}> coins (0 = none)</label>
        <label>Run for <input type="number" data-f="runMinutes" value="${s.runMinutes}" min="0" max="240" ${going ? "disabled" : ""}> min (0 = until targets are full)</label>
        <label>Send won cards to <select data-f="sendTo" ${going ? "disabled" : ""}>${sel("sendTo", "club", "Club (duplicates: transfer list)")}${sel("sendTo", "transfer", "Transfer list")}${sel("sendTo", "unassigned", "Unassigned")}</select></label>
      </div>
      <div class="note">EA doesn't allow automated trading and watches for it: expect a captcha or a temporary transfer-market ban if it's used a lot. It paces itself (2\u20134 s between searches, 1\u20132 s between bids), stops at the first captcha or error, and stops after ${MAX_SEARCHES} searches.</div>
      ${run ? `<div class="stats"><div><span class="mut small">Bids placed</span><b>${run.bids}</b></div>${run.timed ? `<div><span class="mut small">Won</span><b>${run.won}</b></div><div><span class="mut small">Spent on wins</span><b>${fmt(run.spent)}</b></div>` : ""}<div><span class="mut small">Held in bids</span><b>${fmt(run.held)}</b></div><div><span class="mut small">Searches</span><b>${run.searches}</b></div>${run.timed && !run.done ? `<div><span class="mut small">Time left</span><b>${Math.max(0, Math.ceil((run.until - Date.now()) / 60e3))} min</b></div>` : ""}</div>` : ""}
      <div class="row" style="margin-top:14px"><span class="mut small">${going ? "Running: you can leave this panel open or closed; press Stop any time." : ""}</span><span class="sp"></span>
        ${going ? `<button class="btn stop" data-a="stop">Stop</button>` : `<button class="btn pri" data-a="start">Start</button>`}</div>
      ${run && run.log.length ? `<pre>${esc(run.log.join("\n"))}</pre>` : ""}
    </div>`;
  }
  window.__gxBid = { start: () => start(), stop: () => { if (run) run.stopped = true; }, state: () => run };
})();
