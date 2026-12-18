// Auto-bid: on the Transfers screens, bids one amount you choose on cards of a rating you choose that end
// within a time you choose, until your Transfer Targets are full. It only runs while you've pressed Start,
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
  const defaults = { minRating: 82, maxRating: 82, level: "gold", rarity: "any", amount: 400, maxMinutes: 5, maxCoins: 0 };
  const loadS = () => { try { return Object.assign({}, defaults, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (_) { return Object.assign({}, defaults); } };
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
  function criteria(s, maxBid) {
    const c = new UTSearchCriteriaDTO(); // eslint-disable-line no-undef
    c.type = "player";
    c.ovrMin = s.minRating; c.ovrMax = s.maxRating;
    if (s.level !== "any") c.level = s.level;
    if (s.rarity === "common") c.rarities = [0]; else if (s.rarity === "rare") c.rarities = [1];
    c.maxBid = maxBid;
    return c;
  }
  const auction = it => { try { return it._auction || it.getAuctionData(); } catch (_) { return null; } };

  // ---------- the run ----------
  let run = null; // { stopped, log, bids, reserved, searches }
  const stop = msg => Object.assign(new Error(msg), { stop: true });
  const log = m => { if (!run) return; run.log.unshift(new Date().toLocaleTimeString() + "  " + m); run.log.length = Math.min(run.log.length, 60); draw(); };
  const CAPTCHA = 458, NO_COINS = 470, FULL = 473, DENIED = 461, NO_TRADE = 478;
  const MAX_SEARCHES = 400;

  async function start() {
    if (run && !run.done) return;
    const s = loadS();
    const amount = validBid(s.amount);
    run = { done: false, stopped: false, log: [], bids: 0, reserved: 0, searches: 0, s, amount, seen: new Set() };
    draw();
    try {
      if (s.minRating > s.maxRating) throw stop("The rating range is back to front.");
      let have = await targetsCount();
      const limit = targetsLimit();
      log(`Transfer Targets: ${have} of ${limit}. Bidding ${fmt(amount)} on ${s.minRating === s.maxRating ? s.minRating : s.minRating + "\u2013" + s.maxRating} rated cards ending within ${s.maxMinutes} min.`);
      let errors = 0;
      while (!run.stopped) {
        if (have >= limit) throw stop("Transfer Targets are full.");
        if (s.maxCoins > 0 && run.reserved + amount > s.maxCoins) throw stop(`Reached your limit of ${fmt(s.maxCoins)} coins in bids.`);
        let page = 1, reachedLater = false, bidThisPass = false;
        while (!run.stopped && !reachedLater && page <= 10) {
          if (run.searches >= MAX_SEARCHES) throw stop(`Stopped after ${MAX_SEARCHES} searches to stay well under EA's limits. Start again later if you like.`);
          await sleep(gap(2500, 4500));
          if (run.stopped) break;
          try { svc().Item.clearTransferMarketCache(); } catch (_) {}
          const r = await observe(svc().Item.searchTransferMarket(criteria(s, stepBelow(amount)), page));
          run.searches++;
          const code = errOf(r);
          if (!r || !r.success) {
            if (code === CAPTCHA) throw stop("EA wants a captcha. Stopped: solve it in the Web App before using the market again, and give it a rest.");
            if (++errors >= 3) throw stop(`EA keeps refusing searches (status ${code}). Stopped.`);
            log(`Search refused (status ${code}); waiting.`); await sleep(gap(8000, 12000)); continue;
          }
          errors = 0;
          const items = itemsOf(r);
          if (!items.length) { reachedLater = true; break; }
          for (const it of items) {
            if (run.stopped) break;
            const a = auction(it);
            if (!a) continue;
            if (a.expires > s.maxMinutes * 60) { reachedLater = true; break; } // results come soonest-ending first
            if (a.expires <= 0 || run.seen.has(a.tradeId)) continue;
            if (a.bidState === "highest") continue; // already ours
            if (it.rating < s.minRating || it.rating > s.maxRating) continue;
            if (nextBid(a) > amount) continue; // already above your amount
            if (a.buyNowPrice > 0 && a.buyNowPrice <= amount) continue; // that would be a Buy Now: never
            if (have >= limit) throw stop("Transfer Targets are full.");
            if (s.maxCoins > 0 && run.reserved + amount > s.maxCoins) throw stop(`Reached your limit of ${fmt(s.maxCoins)} coins in bids.`);
            run.seen.add(a.tradeId);
            await sleep(gap(900, 1900));
            if (run.stopped) break;
            const b = await observe(svc().Item.bid(it, amount));
            const bc = errOf(b);
            if (b && b.success) {
              have++; run.bids++; run.reserved += amount; bidThisPass = true;
              log(`Bid ${fmt(amount)} on ${it.rating >= 80 && it.rating < 90 ? "an" : "a"} ${it.rating} (${Math.max(0, Math.round(a.expires / 60))} min left). Targets ${have}/${limit}.`);
            } else if (bc === CAPTCHA) throw stop("EA wants a captcha. Stopped: solve it in the Web App before using the market again, and give it a rest.");
            else if (bc === NO_COINS) throw stop("Not enough coins for another bid. Stopped.");
            else if (bc === FULL) throw stop("Transfer Targets are full.");
            else if (bc === DENIED || bc === NO_TRADE) log("Missed one (outbid or ended). Moving on.");
            else if (++errors >= 3) throw stop(`EA keeps refusing bids (status ${bc}). Stopped.`);
            else log(`Bid refused (status ${bc}).`);
          }
          page++;
        }
        if (run.stopped) break;
        // Everything ending soon has been looked at: wait a little for new cards to come into the window.
        if (!bidThisPass) { log("Nothing new to bid on right now; checking again shortly."); await sleep(gap(15000, 25000)); }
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
    fab.addEventListener("click", () => { root.querySelector(".wrap").hidden = false; draw(); });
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
      <div class="row"><div><h2>Auto-bid</h2><div class="mut small">Bids your amount on cards ending soonest, until your Transfer Targets are full. It never bids more than your amount and never uses Buy Now. Bids hold your coins until you're outbid.</div></div><span class="sp"></span><button class="btn" data-a="close">Close</button></div>
      <div class="f">
        <label>Rating <input type="number" data-f="minRating" value="${s.minRating}" min="40" max="99" ${going ? "disabled" : ""}> to <input type="number" data-f="maxRating" value="${s.maxRating}" min="40" max="99" ${going ? "disabled" : ""}></label>
        <label>Quality <select data-f="level" ${going ? "disabled" : ""}>${sel("level", "any", "Any")}${sel("level", "bronze", "Bronze")}${sel("level", "silver", "Silver")}${sel("level", "gold", "Gold")}</select></label>
        <label>Rarity <select data-f="rarity" ${going ? "disabled" : ""}>${sel("rarity", "any", "Any")}${sel("rarity", "common", "Common")}${sel("rarity", "rare", "Rare")}</select></label>
        <label>Bid <input type="number" data-f="amount" value="${s.amount}" min="150" step="50" ${going ? "disabled" : ""}> coins</label>
        <label>Ending within <input type="number" data-f="maxMinutes" value="${s.maxMinutes}" min="1" max="60" ${going ? "disabled" : ""}> min</label>
        <label>Stop at <input type="number" data-f="maxCoins" value="${s.maxCoins}" min="0" step="1000" ${going ? "disabled" : ""}> coins in bids (0 = no limit)</label>
      </div>
      <div class="note">EA doesn't allow automated trading and watches for it: expect a captcha or a temporary transfer-market ban if it's used a lot. It paces itself (2\u20134 s between searches, 1\u20132 s between bids), stops at the first captcha or error, and stops after ${MAX_SEARCHES} searches.</div>
      ${run ? `<div class="stats"><div><span class="mut small">Bids placed</span><b>${run.bids}</b></div><div><span class="mut small">Coins in bids</span><b>${fmt(run.reserved)}</b></div><div><span class="mut small">Searches</span><b>${run.searches}</b></div></div>` : ""}
      <div class="row" style="margin-top:14px"><span class="mut small">${going ? "Running: you can leave this panel open or closed; press Stop any time." : ""}</span><span class="sp"></span>
        ${going ? `<button class="btn stop" data-a="stop">Stop</button>` : `<button class="btn pri" data-a="start">Start</button>`}</div>
      ${run && run.log.length ? `<pre>${esc(run.log.join("\n"))}</pre>` : ""}
    </div>`;
  }
  window.__gxBid = { start: () => start(), stop: () => { if (run) run.stopped = true; }, state: () => run };
})();
