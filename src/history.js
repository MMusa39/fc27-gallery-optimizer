// Permanent history of every player item the extension has seen in your club.
// The Gallery counts any card that ever passed through your club, and the Web App
// only shows current items, so nothing here is ever deleted automatically.
(function (root) {
  const DB = "fc27-gallery-optimizer", STORE = "cards";
  const ICON_LEAGUE = 2118, HERO_CLUB = 114605, HOF_CLUB = 132794, TOTW_RAREFLAG = 3;
  const DBMASK = 16777215;

  // One store per FC account (persona), so several accounts can share a browser without mixing cards.
  let dbp = null, acct = null;
  function useAccount(id) {
    id = id ? String(id) : null;
    if (id === acct) return;
    if (dbp) dbp.then(d => d.close(), () => {});
    dbp = null; acct = id;
  }
  function openDB(name) {
    return new Promise((res, rej) => {
      const r = indexedDB.open(name, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: "id" });
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  function db() {
    if (!acct) return Promise.reject(new Error("No FC account signed in yet"));
    if (!dbp) dbp = openDB(DB + ":" + acct);
    return dbp;
  }
  // Cards you don't own (from the Gallery sync's search of every player): what you could buy.
  // Not personal, so one store for all accounts.
  let mdb = null;
  const marketDB = () => (mdb = mdb || openDB(DB + ":market"));
  async function mtx(mode, fn) {
    const d = await marketDB();
    return new Promise((res, rej) => {
      const t = d.transaction(STORE, mode);
      const out = fn(t.objectStore(STORE));
      t.oncomplete = () => res(out && out.result !== undefined ? out.result : out);
      t.onerror = () => rej(t.error);
    });
  }
  async function marketPut(list) {
    list = list.filter(Boolean);
    if (list.length) await mtx("readwrite", s => list.forEach(c => s.put(c)));
    return list.length;
  }
  const marketAll = () => mtx("readonly", s => s.getAll());

  // Earlier versions kept one store for the whole browser. Its cards are copied once, into the
  // first account that signs in afterwards (the store itself is left in place).
  async function adoptLegacy() {
    const old = await openDB(DB);
    const list = await new Promise((res, rej) => {
      const t = old.transaction(STORE, "readonly"), r = t.objectStore(STORE).getAll();
      r.onsuccess = () => res(r.result || []); r.onerror = () => rej(r.error);
    });
    old.close();
    if (list.length) await tx("readwrite", s => list.forEach(c => s.put(c)));
    return list.length;
  }
  async function tx(mode, fn) {
    const d = await db();
    return new Promise((res, rej) => {
      const t = d.transaction(STORE, mode);
      const out = fn(t.objectStore(STORE));
      t.oncomplete = () => res(out && out.result !== undefined ? out.result : out);
      t.onerror = () => rej(t.error);
    });
  }

  const posEnum = () => (typeof PlayerPosition !== "undefined" ? PlayerPosition : root.PlayerPosition); // eslint-disable-line no-undef
  const posName = p => (typeof p === "string" ? p : (posEnum() && posEnum()[p]) || "");
  const tierOf = r => (r >= 75 ? "gold" : r >= 65 ? "silver" : "bronze"); // matches tag rules: <=64 / 65-74 / >=75

  function classify(c) {
    c.tier = tierOf(c.rating);
    c.icon = c.league === ICON_LEAGUE;
    c.hero = c.club === HERO_CLUB;
    c.hof = c.club === HOF_CLUB;
    c.totw = c.rareflag === TOTW_RAREFLAG;
    return c;
  }

  const holoFrom = t => { const k = Object.keys(t || {}).find(k => /foil|holo/i.test(k)); return k ? Number(t[k]) > 0 || t[k] === true : false; };
  const posList = (pref, poss) => {
    const out = [posName(pref), ...(poss || []).map(posName)].filter(Boolean);
    return [...new Set(out)];
  };

  // One Gallery entry per card version (definition id), like the game's own Gallery history.
  // owned: the item came from your club/packs/transfer list, so `owners` is meaningful.
  function fromRaw(t, owned) {
    if (!t || t.dream || t.itemType !== "player") return null;
    if ((t.loans > 0) || (t.loansInfo && t.loansInfo.loanType)) return null;
    const collected = t.isCollected === true || !!owned;
    if (!collected) return null;
    return classify({
      id: String(t.resourceId),
      defId: t.resourceId,
      assetId: t.assetId || (t.resourceId & DBMASK),
      playerId: t.resourceId & DBMASK,
      rating: Number(t.rating) || 0,
      score: Number(t.gradingScore) || 0,
      league: t.leagueId || 0,
      club: t.teamId || t.teamid || 0,
      nation: t.nation || 0,
      rareflag: t.rareflag ?? t.rareFlag ?? 0,
      pos: posName(t.preferredPosition),
      positions: posList(t.preferredPosition, t.possiblePositions),
      sm: (Number(t.skillmoves) || 0) + 1,
      wf: Number(t.weakfootabilitytypecode) || 0,
      firstOwner: !!owned && t.owners === 1,
      foKnown: !!owned,
      holo: holoFrom(t),
      collected: true,
    });
  }

  // UTItemEntity objects from the app's own searches (club, storage, concept/Gallery sync).
  function fromEntity(e, market) {
    if (!e || (e.isPlayer && !e.isPlayer())) return null;
    if ((e.loans > 0) || e.loansInfo || (e.isLimitedUse && e.isLimitedUse())) return null;
    const concept = !!e.concept;
    if (concept && e.isCollected !== true && !market) return null; // concept results: only cards in your Gallery history
    // Same first-owner test FUTNEXT uses: a real (non-concept) item you hold with owners === 1.
    let firstOwner = false;
    if (!concept) {
      let listedByOther = false;
      try { const a = e.getAuctionData && e.getAuctionData(); listedByOther = !!(a && a.isValid() && !a.tradeOwner); } catch (_) {}
      firstOwner = !listedByOther && e.owners === 1;
    }
    let assetId = 0;
    try { assetId = e.getAssetId ? e.getAssetId() : 0; } catch (_) {}
    return classify({
      id: String(e.definitionId),
      defId: e.definitionId,
      assetId: e.__gxAsset || assetId || (e.definitionId & DBMASK),
      playerId: e.definitionId & DBMASK,
      rating: e.rating || 0,
      score: e.sbsScore || 0,
      league: e.leagueId || 0,
      club: e.teamId || 0,
      nation: e.nationId || 0,
      rareflag: e.rareflag || 0,
      pos: posName(e.preferredPosition),
      positions: posList(e.preferredPosition, e.possiblePositions),
      // The Web App only exposes these through methods (1-5 stars), as FUTNEXT reads them too.
      sm: (typeof e.getSkillMoves === "function" ? Number(e.getSkillMoves()) : Number(e.skillMoves)) || 0,
      wf: (typeof e.getWeakFoot === "function" ? Number(e.getWeakFoot()) : Number(e.weakFoot)) || 0,
      firstOwner,
      foKnown: !concept || !!market, // EA's Gallery-history search doesn't say who packed a card; bought cards never are
      // EA calls holographic cards "foil": getFoilSubtype() is -1 for normal cards, >= 0 for holo.
      holo: (() => { try { return e.getFoilSubtype ? e.getFoilSubtype() >= 0 : !!e.__gxHolo; } catch (_) { return !!e.__gxHolo; } })(),
      collected: !market,
      itemId: concept ? undefined : String(e.id),
    });
  }

  async function upsert(cards, extra) {
    cards = cards.filter(Boolean);
    if (!cards.length) return 0;
    const now = Date.now();
    const existing = new Map((await all()).map(c => [c.id, c]));
    await tx("readwrite", s => {
      for (const c of cards) {
        for (const k of Object.keys(c)) if (c[k] === undefined) delete c[k];
        const old = existing.get(c.id);
        const merged = Object.assign({}, old || { firstSeen: now }, c, extra || {}, { lastSeen: now });
        // History only moves one way: once first-owner / holo / collected, keep it.
        if (old && old.firstOwner) merged.firstOwner = true;
        if (old && old.foKnown) merged.foKnown = true;
        if (old && old.holo) merged.holo = true;
        if (old && !c.itemId && old.itemId) merged.itemId = old.itemId;
        if (old && extra && extra.syncId === undefined && old.syncId) merged.syncId = old.syncId;
        // Gallery uses the original card; keep the first score we saw if an Evolution changed it later.
        if (old && old.score && !old.manual) merged.score = old.score;
        if (old && old.override) merged.override = old.override;
        // Seeing the card as first-owner (e.g. you packed a new copy) beats an earlier "not first-owner" mark.
        if (c.firstOwner && merged.override && merged.override.firstOwner === false) {
          merged.override = Object.assign({}, merged.override); delete merged.override.firstOwner; delete merged.override.foAt;
        }
        if (old && old.manual) merged.manual = true;
        s.put(merged);
      }
    });
    return cards.length;
  }

  function all() { return acct ? tx("readonly", s => s.getAll()) : Promise.resolve([]); }

  async function setOverride(id, patch) {
    const card = (await all()).find(c => c.id === String(id));
    if (!card) return;
    card.override = Object.assign({}, card.override, patch);
    for (const k of Object.keys(card.override)) if (card.override[k] === null) delete card.override[k];
    await tx("readwrite", s => s.put(card));
  }

  // Mark cards as first-owner (e.g. flags FUTNEXT remembers from earlier syncs). Only ever sets true.
  async function markFirstOwner(ids) {
    const want = new Set(ids.map(String));
    const changed = [];
    for (const c of await all()) {
      const markedNo = c.override && c.override.firstOwner === false;
      if (want.has(c.id) && (!c.firstOwner || !c.foKnown || markedNo)) {
        c.firstOwner = true; c.foKnown = true;
        if (markedNo) { c.override = Object.assign({}, c.override); delete c.override.firstOwner; delete c.override.foAt; }
        changed.push(c);
      }
    }
    if (changed.length) await tx("readwrite", s => changed.forEach(c => s.put(c)));
    return changed.length;
  }

  // Several overrides in one transaction (e.g. first-owner status read from a photo).
  async function setOverrides(list) {
    const byId = new Map(list.map(o => [String(o.id), o.patch || {}]));
    const changed = [];
    for (const c of await all()) {
      if (!byId.has(c.id)) continue;
      c.override = Object.assign({}, c.override, byId.get(c.id));
      for (const k of Object.keys(c.override)) if (c.override[k] === null) delete c.override[k];
      changed.push(c);
    }
    if (changed.length) await tx("readwrite", s => changed.forEach(c => s.put(c)));
    return changed.length;
  }

  async function removeCard(id) { await tx("readwrite", s => s.delete(String(id))); }

  async function exportJSON(name) { return JSON.stringify({ version: 2, account: acct, accountName: name || null, exported: new Date().toISOString(), cards: await all() }); }
  async function importJSON(text) {
    const data = JSON.parse(text);
    if (data && data.account && String(data.account) !== acct)
      throw new Error(`that backup belongs to another FC account${data.accountName ? ` (${data.accountName})` : ""}`);
    const cards = (data.cards || data).filter(c => c && c.id);
    await tx("readwrite", s => cards.forEach(c => s.put(classify(Object.assign({}, c)))));
    return cards.length;
  }

  // Card as the solver should see it (user overrides applied).
  function effective(c) {
    const o = Object.assign({}, c.override || {});
    if (o.firstOwner !== true) { delete o.firstOwner; delete o.foAt; } // only "first-owner" is ever saved by hand
    const e = Object.assign({}, c, o);
    // Only a first-owner copy settles it. The Gallery remembers a definition you once packed even if the
    // copy you hold now (or saw) was bought, so "not first-owner" is never taken as known from game data.
    e.foKnown = !!e.firstOwner;
    return e;
  }

  root.GxHistory = { marketPut, marketAll, useAccount, account: () => acct, adoptLegacy, fromRaw, fromEntity, upsert, all, setOverride, setOverrides, markFirstOwner, removeCard, exportJSON, importJSON, effective, classify };
})(window);
