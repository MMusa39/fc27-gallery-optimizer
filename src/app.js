// Gallery tab inside the FC 27 Web App: lists Gallery sets, solves any set from your
// card history, and shows a checklist to add in-game. Never submits or changes anything.
(function () {
  if (window.__gxLoaded) return;
  window.__gxLoaded = true;

  const H = window.GxHistory, S = window.GallerySolver, TAGS = window.GalleryTags.TAGS;
  function safeParse(s) { try { return JSON.parse(s) || {}; } catch (_) { return {}; } }

  // ---------- FC account ----------
  // Everything personal (card history, locks, ticks) is kept per FC account (persona), so
  // different accounts in one browser never mix. With nobody signed in, the last account is shown.
  const LS = "gx-settings-v1", ACCTS_KEY = "gx-accounts-v1", LAST_KEY = "gx-account-last", LEGACY_KEY = "gx-legacy-adopted";
  const known = safeParse(localStorage.getItem(ACCTS_KEY));
  let account = null; // { id, name }
  const settings = {};
  const save = () => { if (account) try { localStorage.setItem(LS + ":" + account.id, JSON.stringify(settings)); } catch (_) {} };
  function persona() {
    try {
      const u = (typeof services !== "undefined" ? services : window.services).User.getUser();
      const p = u && u.getSelectedPersona && u.getSelectedPersona();
      if (p && p.id) return { id: String(p.id), name: String(p.name || "") };
    } catch (_) {}
    return null;
  }
  const signedIn = () => { const p = persona(); return !!(p && account && p.id === account.id); };
  async function useAccount(a, fromLogin) {
    if (account && account.id === a.id) { if (a.name && a.name !== account.name) { account.name = a.name; remember(); } return false; }
    account = { id: a.id, name: a.name || (known[a.id] && known[a.id].name) || "" };
    H.useAccount(account.id);
    if (fromLogin && !localStorage.getItem(LEGACY_KEY)) {
      // Cards and settings saved before accounts were separated belong to the first account that signs in.
      try { localStorage.setItem(LEGACY_KEY, account.id); await H.adoptLegacy(); } catch (_) {}
      for (const k of [LS, "gx-viewer-state-v1"]) {
        const v = localStorage.getItem(k);
        if (v && !localStorage.getItem(k + ":" + account.id)) try { localStorage.setItem(k + ":" + account.id, v); } catch (_) {}
      }
    }
    for (const k of Object.keys(settings)) delete settings[k];
    Object.assign(settings, { lastSyncId: null, lastSyncAt: null, sets: {}, custom: [] }, safeParse(localStorage.getItem(LS + ":" + account.id)));
    pendingFO = new Set(safeParse(localStorage.getItem(PENDING_KEY + ":" + account.id)).ids || []);
    remember();
    return true;
  }
  function remember() {
    known[account.id] = { name: account.name || (known[account.id] && known[account.id].name) || "", at: Date.now() };
    try { localStorage.setItem(ACCTS_KEY, JSON.stringify(known)); localStorage.setItem(LAST_KEY, account.id); } catch (_) {}
  }
  // First-owner marks shared from another device for cards this device hasn't seen yet.
  const PENDING_KEY = "gx-fo-pending-v1";
  let pendingFO = new Set();
  const savePending = () => { if (account) try { localStorage.setItem(PENDING_KEY + ":" + account.id, JSON.stringify({ ids: [...pendingFO] })); } catch (_) {} };
  async function checkLogin() {
    const p = persona();
    if (p && await useAccount(p, true)) { catalogCache = null; await reload(); statusText = ""; status(sourceLine()); scheduleRebuild(0); drain(); }
  }

  // ---------- names (from the Web App's own localization) ----------
  // Web App globals (declared by its own scripts; may be var or let at top level).
  const svc = () => (typeof services !== "undefined" ? services : window.services);
  const repos = () => (typeof repositories !== "undefined" ? repositories : window.repositories);
  const locUtil = () => (typeof UTLocalizationUtil !== "undefined" ? UTLocalizationUtil : window.UTLocalizationUtil);
  const loc = () => svc() && svc().Localization;
  // Names are cached so the panel and plans stay readable after the game logs you out of the Web App.
  const NAMES_KEY = "gx-names-v1";
  const nameCache = Object.assign({}, safeParse(localStorage.getItem(NAMES_KEY)));
  let nameSaveTimer = null;
  function rememberName(k, v) {
    if (nameCache[k] === v) return;
    nameCache[k] = v;
    clearTimeout(nameSaveTimer);
    nameSaveTimer = setTimeout(() => { try { localStorage.setItem(NAMES_KEY, JSON.stringify(nameCache)); } catch (_) {} }, 1000);
  }
  function locName(fn, id, fallback) {
    const k = fn + ":" + id;
    try {
      const s = locUtil()[fn](id, loc());
      if (s && s[0] !== "*") { rememberName(k, s); return s; }
    } catch (_) {}
    return nameCache[k] || fallback + " " + id;
  }
  const leagueName = id => locName("leagueIdToName", id, "League");
  const clubName = id => locName("teamIdToAbbr15", id, "Club");
  const nationName = id => locName("nationIdToName", id, "Nation");
  function lookupPlayerName(c) {
    try {
      const d = repos().Item.getStaticDataByDefId(c.defId & 16777215);
      if (d && d.name) return d.name;
    } catch (_) {}
    return null;
  }
  function playerName(c) {
    return c.name || lookupPlayerName(c) || "Player " + c.playerId;
  }
  // Card art from EA's own image helpers: card background for the rarity, player face,
  // club badge and nation flag. URLs are saved with each card so they work offline too.
  const ALU = () => (typeof AssetLocationUtils !== "undefined" ? AssetLocationUtils : window.AssetLocationUtils); // eslint-disable-line no-undef
  function computeArt(c) {
    const A = ALU();
    if (!A) return null;
    const art = {};
    try { if (c.playerId) art.p = A.getPortraitImageUri(c.playerId); } catch (_) {}
    try { if (c.club) art.b = A.getBadgeImageUri(c.club); } catch (_) {}
    try { if (c.nation) art.f = A.getFlagImageUri(c.nation); } catch (_) {}
    try {
      const R = repos().Rarity.get(c.rareflag);
      if (R) {
        const tierId = R.levels ? ({ gold: 3, silver: 2, bronze: 1 })[c.tier] || 0 : 0;
        art.s = A.getShellUri(1, 1, c.rareflag, tierId, R.getGuid ? R.getGuid() : "");
      }
    } catch (_) {}
    return Object.keys(art).length ? art : null;
  }
  function artFor(c) {
    if (c.art && c.art.s) return c.art;
    const a = computeArt(c);
    if (a) c.art = Object.assign({}, c.art || {}, a);
    return c.art || {};
  }

  // Attach names (player, club, league) and art before saving, so they're available offline later.
  function withNames(list) {
    return list.filter(Boolean).map(c => {
      const n = c.name || lookupPlayerName(c);
      if (n) c.name = n;
      const art = computeArt(c);
      if (art) c.art = art;
      if (c.club) clubName(c.club);
      if (c.league) leagueName(c.league);
      return c;
    });
  }

  // ---------- ingestion ----------
  let drainTimer = null;
  function drain() {
    clearTimeout(drainTimer);
    drainTimer = setTimeout(async () => {
      const p = persona();
      if (!p) return; // keep the items until we know whose they are
      if (!account || account.id !== p.id) { await checkLogin(); return; }
      const q = window.__gxQueue.splice(0);
      if (!q.length) return;
      const n = await H.upsert(withNames(q.map(x => H.fromRaw(x.raw, x.owned))));
      if (n) { await reload(); scheduleRebuild(); }
    }, 300);
  }
  window.addEventListener("gx-items", drain);
  drain();

  function observe(obs) {
    return new Promise(res => {
      const scope = {};
      obs.observe(scope, (o, r) => { o.unobserve(scope); res(r); });
    });
  }
  async function pageAll(searchFn, label) {
    const out = [];
    for (let offset = 0; offset < 20000;) {
      const crit = new UTSearchCriteriaDTO(); // eslint-disable-line no-undef
      crit.type = SearchType.PLAYER; // eslint-disable-line no-undef
      crit.count = 91;
      crit.offset = offset;
      const r = await observe(searchFn(crit));
      if (!r || !r.success || !r.response) break;
      const items = r.response.items || [];
      out.push(...items);
      status(`Syncing ${label}: ${out.length} cards\u2026`);
      if (!items.length || r.response.retrievedAll || r.response.endOfList) break;
      offset += items.length;
      await new Promise(z => setTimeout(z, 350));
    }
    return out;
  }
  async function syncClub() {
    if (!svc() || !svc().Club || typeof UTSearchCriteriaDTO === "undefined" || !persona()) { status("Open the Web App and log in first."); return; }
    await checkLogin();
    const syncId = Date.now();
    try {
      const club = await pageAll(c => svc().Club.search(c), "club");
      let storage = [];
      try { storage = await pageAll(c => svc().Item.searchStorageItems(c), "storage"); } catch (_) {}
      await H.upsert(withNames([...club, ...storage].map(e => H.fromEntity(e))), { syncId });
      settings.lastSyncId = syncId; settings.lastSyncAt = new Date().toISOString(); save();
      await reload();
      status(`Club synced: ${club.length + storage.length} cards. Gallery history holds ${cards.length}.`);
    } catch (e) {
      status("Sync failed: " + (e && e.message || e));
    }
    render();
  }

  // The Web App drops EA's per-item `isCollected` flag (true = the card is in your Gallery
  // history). Copy it onto the item, as the FUTNEXT enhancer does, plus any holo/foil field.
  (function patchFactory() {
    const F = typeof UTItemEntityFactory !== "undefined" ? UTItemEntityFactory : window.UTItemEntityFactory; // eslint-disable-line no-undef
    if (!F || !F.prototype || F.prototype.__gxPatched) return;
    const orig = F.prototype.createItem;
    if (typeof orig !== "function") return;
    F.prototype.createItem = function (t) {
      const n = orig.apply(this, arguments);
      try {
        if (n && t) {
          if (t.isCollected !== undefined) n.isCollected = t.isCollected;
          const hk = Object.keys(t).find(k => /foil|holo/i.test(k));
          if (hk) n.__gxHolo = Number(t[hk]) > 0 || t[hk] === true;
          if (t.assetId) n.__gxAsset = t.assetId;
        }
      } catch (_) {}
      return n;
    };
    F.prototype.__gxPatched = true;
  })();

  // Gallery history sync: search concept versions of every player definition (1,000 ids per
  // query, 250 per page, 1 s apart) and keep the ones EA marks isCollected. Same request
  // pattern the FUTNEXT enhancer uses; stops on rate limiting.
  let stopFlag = false, syncing = false;
  const RATE_LIMITED = s => s === 429 || s === 512 || s === 521;
  async function conceptPage(defIds, offset) {
    const crit = new UTSearchCriteriaDTO(); // eslint-disable-line no-undef
    crit.type = SearchType.PLAYER; // eslint-disable-line no-undef
    crit.defId = defIds;
    crit.count = 250;
    crit.offset = offset;
    try { crit.category = SearchCategory.ANY; } catch (_) {} // eslint-disable-line no-undef
    return observe(svc().Item.searchConceptItems(crit));
  }
  async function scanChunk(defIds, onItems) {
    for (let offset = 0; ;) {
      if (stopFlag) return "stopped";
      const r = await conceptPage(defIds, offset);
      const st = r && r.status;
      if (RATE_LIMITED(st)) return "limited";
      if (!r || !r.success) {
        if (st >= 500 && defIds.length > 1) { // split and retry, like FUTNEXT
          const h = Math.ceil(defIds.length / 2);
          const a = await scanChunk(defIds.slice(0, h), onItems);
          if (a !== "done") return a;
          return scanChunk(defIds.slice(h), onItems);
        }
        return "done";
      }
      const items = (r.response && r.response.items) || [];
      await onItems(items);
      await new Promise(z => setTimeout(z, 1000));
      if (items.length < 250 || r.response.retrievedAll || r.response.endOfList) return "done";
      offset += items.length;
    }
  }
  async function syncGallery() {
    if (syncing) return;
    if (!svc() || !svc().Item || !svc().Item.searchConceptItems || typeof UTSearchCriteriaDTO === "undefined" || !persona()) {
      status("Open the Web App and log in first."); return;
    }
    await checkLogin();
    let ids = [];
    try { ids = repos().Item.getStaticData().map(d => d.id); } catch (_) {}
    if (!ids.length) { status("Player database not loaded yet. Open the Club or SBC screen once, then try again."); return; }
    syncing = true; stopFlag = false;
    let found = 0, marketN = 0, outcome = "done";
    const chunks = [];
    for (let i = 0; i < ids.length; i += 1000) chunks.push(ids.slice(i, i + 1000));
    for (let i = 0; i < chunks.length; i++) {
      status(`Syncing Gallery history: batch ${i + 1} of ${chunks.length} · ${found} collected cards found`);
      outcome = await scanChunk(chunks[i], async items => {
        const got = withNames(items.map(e => H.fromEntity(e)));
        found += got.length;
        await H.upsert(got);
        // Everything else EA returned is a card you could buy: kept for "cheapest way to complete".
        marketN += await H.marketPut(withNames(items.filter(e => e && e.isCollected !== true).map(e => H.fromEntity(e, true))));
      });
      if (outcome !== "done") break;
    }
    syncing = false;
    marketList = null;
    if (outcome === "done") { settings.gallerySyncAt = new Date().toISOString(); save(); }
    await reload();
    status(outcome === "limited" ? `EA is rate-limiting requests; stopped after ${found} cards. Try again later.`
      : outcome === "stopped" ? `Stopped. ${found} collected cards recorded.`
      : `Gallery history synced: ${found} collected cards. History holds ${cards.length}.`);
    render();
  }

  // ---------- data + catalog ----------
  let cards = [];
  async function reload() {
    let list = await H.all();
    if (pendingFO.size) {
      const have = list.filter(c => pendingFO.has(c.id));
      if (have.length) {
        await H.setOverrides(have.map(c => ({ id: c.id, patch: { firstOwner: true } })));
        have.forEach(c => pendingFO.delete(c.id)); savePending();
        list = await H.all();
      }
    }
    cards = list.map(H.effective).filter(c => !c.removed);
  }

  function setConf(key) {
    if (!settings.sets[key]) settings.sets[key] = {};
    const s = settings.sets[key];
    s.locked = s.locked || []; s.excluded = s.excluded || [];
    return s;
  }

  // Context the catalog's set rules need from the Web App.
  const linkedCache = new Map();
  const catalogCtx = {
    linkedTeam(id) {
      if (!id) return 0;
      if (linkedCache.has(id)) return linkedCache.get(id);
      let v = id;
      try { const r = repos().TeamConfig.getLinkedTeam(id); if (r != null) v = Number(r); } catch (_) {}
      linkedCache.set(id, v);
      return v;
    },
    clubIdByName(name) { return idByName(name, "teams"); },
    leagueIdByName(name) { return idByName(name, "leagues"); },
    rarityName(rf) {
      try { const n = loc().localize("item.raretype" + rf); if (n && n[0] !== "*") return n; } catch (_) {}
      return "";
    },
  };
  const C = window.GalleryCatalog;
  // Look up an EA club or league id by its name, using the Web App's own team data (cached).
  const norm = t => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/\b(men|women|men's|women's|mens|womens)\b/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  const nameIndex = {};
  function idByName(name, kind) {
    const key = "byname:" + kind + ":" + norm(name);
    if (nameCache[key]) return nameCache[key];
    if (!nameIndex[kind]) {
      nameIndex[kind] = new Map();
      try {
        const TC = repos().TeamConfig;
        const raw = kind === "teams" ? TC.getTeams() : TC.getLeagues();
        const list = raw instanceof Map ? [...raw.values()] : Array.isArray(raw) ? raw : Object.values(raw || {});
        list.forEach(x => {
          if (!x || !x.id) return;
          const n = kind === "teams" ? (x.name || clubName(x.id)) : leagueName(x.id);
          if (!nameIndex[kind].has(norm(n))) nameIndex[kind].set(norm(n), x.id);
        });
      } catch (_) {}
    }
    const id = nameIndex[kind].get(norm(name)) || 0;
    if (id) rememberName(key, id);
    return id;
  }
  const solved = {}; // set key -> { total, grade, ms }

  function gradeIndex(grades, total) {
    let g = -1;
    (grades || []).forEach((t, i) => { if (total >= t) g = i; });
    return g;
  }

  // ---------- live set list + tag rules (from FUTNEXT, when it's installed) ----------
  // FUTNEXT loads the current Gallery sets and tag rules into this same page when its Gallery
  // screen opens. We copy them (read-only) and keep the last good copy, so new sets and rule
  // changes arrive without an extension update. Otherwise the built-in snapshot is used.
  const LIVE_KEY = "gx-live-v1";
  let live = safeParse(localStorage.getItem(LIVE_KEY));
  let liveTagsCache = null;
  function findQueryClient() {
    const els = document.querySelectorAll('[class*="fn:"]');
    for (let i = 0; i < els.length && i < 400; i++) {
      const el = els[i];
      const k = Object.keys(el).find(k => k.startsWith("__reactFiber$"));
      if (!k) continue;
      for (let f = el[k], n = 0; f && n < 400; f = f.return, n++) {
        const p = f.memoizedProps;
        if (p && p.client && typeof p.client.getQueryData === "function") return p.client;
      }
    }
    return null;
  }
  function pollLive() {
    try {
      const qc = findQueryClient();
      if (!qc) return;
      // First-owner flags FUTNEXT remembers for cards that have left your club.
      try {
        const lists = qc.getQueryCache().getAll().filter(q => q.queryKey[0] === "galleryPlayers" && Array.isArray(q.state.data)).map(q => q.state.data);
        const ids = [].concat(...lists).filter(p => p && p.isFirstOwner && p.id).map(p => p.id);
        const sig = ids.length + ":" + ids.slice(0, 50).join(",");
        if (ids.length && sig !== pollLive.foSig && signedIn()) {
          pollLive.foSig = sig;
          // Cards not in the history yet (the Gallery sync hasn't reached them) are tried again next time.
          const have = new Set(cards.map(c => c.id));
          if (ids.some(id => !have.has(String(id)))) pollLive.foSig = null;
          H.markFirstOwner(ids).then(n => { if (n) { status(`Imported ${n} first-owner card${n === 1 ? "" : "s"} from FUTNEXT.`); reload().then(() => scheduleRebuild()); } });
        }
      } catch (_) {}
      const cats = qc.getQueryData(["galleryCategories"]);
      const tags = qc.getQueryData(["galleryTags"]);
      const sets = Array.isArray(cats) ? C.fromFutnext(cats) : [];
      const goodSets = sets.length >= 50 && sets.every(x => x.id && x.size > 0 && x.grades.length === 5);
      const goodTags = Array.isArray(tags) && window.GalleryTags.fromFutnext(tags).length >= 15;
      if (!goodSets && !goodTags) return;
      const next = Object.assign({}, live || {});
      let changed = false;
      if (goodSets && JSON.stringify(sets) !== JSON.stringify(next.sets)) {
        const before = new Set((next.sets || C.SETS).map(x => x.id));
        const added = sets.filter(x => !before.has(x.id)).map(x => x.name);
        next.sets = sets; next.setsAt = Date.now(); changed = true;
        if (added.length) status(`New Gallery sets: ${added.slice(0, 5).join(", ")}${added.length > 5 ? ` and ${added.length - 5} more` : ""}.`);
      }
      if (goodTags && JSON.stringify(tags) !== JSON.stringify(next.tags)) { next.tags = tags; next.tagsAt = Date.now(); changed = true; }
      if (!changed) return;
      live = next; liveTagsCache = null; catalogCache = null;
      try { localStorage.setItem(LIVE_KEY, JSON.stringify(live)); } catch (_) {}
      scheduleRebuild();
    } catch (_) {}
  }
  setInterval(pollLive, 15000);
  setTimeout(pollLive, 3000);

  // Hosted set list (GitHub), refreshed by a weekly scheduled task. Checked on start and every 6 hours.
  const REMOTE_KEY = "gx-remote-v1";
  let remote = safeParse(localStorage.getItem(REMOTE_KEY));
  if (!remote || !Array.isArray(remote.sets)) remote = null;
  async function fetchRemote() {
    try {
      let json;
      if (window.__gxRepoFetch) json = await window.__gxRepoFetch("catalog/catalog.json", "json");
      else { const res = await fetch(C.REMOTE_URL + "?t=" + Math.floor(Date.now() / 36e5), { cache: "no-store" }); if (!res.ok) return; json = await res.json(); }
      const parsed = C.fromRemote(json);
      if (!parsed) return;
      const sig = JSON.stringify(parsed.sets);
      if (remote && JSON.stringify(remote.sets) === sig && JSON.stringify(remote.tags) === JSON.stringify(parsed.tags)) return;
      const before = new Set(activeSets().map(x => String(x.id)));
      remote = Object.assign(parsed, { at: Date.now() });
      try { localStorage.setItem(REMOTE_KEY, JSON.stringify(remote)); } catch (_) {}
      liveTagsCache = null; catalogCache = null;
      const added = activeSets().filter(x => !before.has(String(x.id))).map(x => x.name);
      if (added.length) status(`New Gallery sets: ${added.slice(0, 5).join(", ")}${added.length > 5 ? ` and ${added.length - 5} more` : ""}.`);
      scheduleRebuild();
    } catch (_) { /* offline or blocked: keep the saved or built-in list */ }
  }
  setTimeout(fetchRemote, 1500);
  setInterval(fetchRemote, 6 * 36e5);

  // Sets: hosted list (or the built-in one), with FUTNEXT's live list layered on top when available.
  function activeSets() {
    const base = remote && Array.isArray(remote.sets) && remote.sets.length >= 50 ? remote.sets : C.SETS;
    if (!(live && Array.isArray(live.sets) && live.sets.length >= 50)) return base;
    const byId = new Map(base.map(x => [String(x.id), x]));
    live.sets.forEach(x => byId.set(String(x.id), x));
    return [...byId.values()];
  }
  function activeTags() {
    if (liveTagsCache) return liveTagsCache;
    let conv = live && live.tags ? window.GalleryTags.fromFutnext(live.tags) : [];
    if (conv.length < 15 && remote && remote.tags) conv = window.GalleryTags.fromFutnext(remote.tags);
    liveTagsCache = conv.length >= 15 ? conv : window.GalleryTags.TAGS;
    return liveTagsCache;
  }
  const builtinIds = new Set(C.SETS.map(x => x.id));
  function sourceLine() {
    if (live && live.sets && live.sets.length >= 50) return `Set list: up to date (FUTNEXT, ${new Date(live.setsAt || live.tagsAt).toLocaleDateString()})`;
    if (remote) return `Set list: up to date (updated ${remote.updated || new Date(remote.at).toLocaleDateString()})`;
    return `Set list: built-in from ${C.SNAPSHOT_DATE}`;
  }

  let catalogCache = null, catalogFor = null;
  function catalog() {
    if (catalogCache && catalogFor === cards) return catalogCache;
    const sets = activeSets().map(cs => ({ key: "G" + cs.id, id: cs.id, cat: cs.cat, name: cs.name, size: cs.size, grades: cs.grades, req: cs.req,
      sTokens: cs.sTokens, menOrWomen: cs.menOrWomen, isNew: !builtinIds.has(cs.id), match: C.matcher(cs, catalogCtx) }));
    for (const s of sets) {
      s.conf = setConf(s.key);
      s.pool = cards.filter(c => c.score > 0 && s.match(c));
    }
    catalogCache = sets; catalogFor = cards;
    return sets;
  }

  // ---------- UI: the full-screen Gallery viewer ----------
  // The viewer (src/viewer.js) is one self-contained page: the same page runs here inside the
  // Web App and as a downloaded file that keeps working after your Web App login expires.
  const host = document.createElement("div");
  host.id = "gx-host";
  document.documentElement.appendChild(host);
  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML = `<style>
    :host{all:initial}
    .fab{position:fixed;right:18px;bottom:18px;z-index:2147483646;background:linear-gradient(180deg,#22e3c3,#14b59b);color:#04201b;border:0;border-radius:24px;
      padding:11px 18px;font:700 14px system-ui,-apple-system,Segoe UI,Roboto,sans-serif;letter-spacing:.08em;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,.45)}
    .ov{position:fixed;inset:0;z-index:2147483647;background:#070c14;display:none}
    .ov.open{display:block}
    iframe{border:0;width:100%;height:100%;display:block}
  </style><button class="fab" id="fab">GALLERY</button><div class="ov" id="ov"></div>`;
  const $ = sel => shadow.querySelector(sel);
  let statusText = "", frame = null, viewerOpen = false, rebuildTimer = null;

  function post(m) { try { if (frame && frame.contentWindow) frame.contentWindow.postMessage(m, "*"); } catch (_) {} }
  function status(t) { statusText = t; post({ gx: "status", text: t, busy: syncing }); }
  function render() { scheduleRebuild(0); }
  function scheduleRebuild(delay) {
    if (!viewerOpen) return;
    clearTimeout(rebuildTimer);
    rebuildTimer = setTimeout(rebuild, delay === undefined ? 400 : delay);
  }

  // Shorten the art URLs: they share one long prefix.
  function commonPrefix(list) {
    if (!list.length) return "";
    let p = list[0];
    for (const u of list) { let i = 0; while (i < p.length && i < u.length && p[i] === u[i]) i++; p = p.slice(0, i); if (!p) break; }
    return p.slice(0, p.lastIndexOf("/") + 1);
  }
  function setIcon(s) {
    const A = ALU();
    if (!A || !s.req) return "";
    try {
      if (s.req[0] === "c") return A.getBadgeImageUri(parseInt(s.req.slice(1), 10));
      if (s.req[0] === "l") return A.getLeagueImageUri(parseInt(s.req.slice(1), 10));
      const rf = s.req[0] === "r" ? parseInt(s.req.slice(1), 10) : s.req[0] === "f" ? 0 : 1;
      const R = repos().Rarity.get(rf);
      if (R) return A.getShellUri(1, 1, rf, R.levels ? 3 : 0, R.getGuid ? R.getGuid() : "");
    } catch (_) {}
    return "";
  }
  function viewerData() {
    const sets = catalog();
    const idx = new Map(cards.map((c, i) => [c.id, i]));
    const arts = cards.map(c => artFor(c));
    const icons = new Map(sets.map(s => [s.key, setIcon(s)]));
    const all = [];
    arts.forEach(a => ["p", "b", "f", "s"].forEach(k => a[k] && all.push(a[k])));
    icons.forEach(u => u && all.push(u));
    const prefix = commonPrefix(all.slice(0, 4000));
    lastPrefix = prefix;
    const cut = u => (u && prefix && u.startsWith(prefix) ? u.slice(prefix.length) : u || "");
    const inClubIds = new Set(cards.filter(c => c.syncId && c.syncId === settings.lastSyncId).map(c => c.id));
    const cats = [];
    for (const s of sets) {
      let cat = cats.find(c => c.name === s.cat);
      if (!cat) { cat = { name: s.cat, icons: [] }; cats.push(cat); }
      if (cat.icons.length < 3 && icons.get(s.key)) cat.icons.push(cut(icons.get(s.key)));
    }
    return {
      v: 1, generatedAt: new Date().toISOString(), prefix, statusText, busy: syncing,
      account: account ? { id: account.id, name: account.name } : null, signedIn: signedIn(),
      accounts: Object.keys(known).map(id => ({ id, name: known[id].name || "" })),
      cards: cards.map((c, i) => [c.id, playerName(c), c.rating, c.score, c.league, c.club, c.nation, c.rareflag, c.pos || "",
        (c.positions || []).join(","), c.sm, c.wf, (c.firstOwner ? 1 : 0) | (c.holo ? 2 : 0) | (inClubIds.has(c.id) ? 4 : 0) | (c.foKnown || c.firstOwner ? 8 : 0),
        c.assetId || c.playerId, (c.tier || "")[0] || "", cut(arts[i].p), cut(arts[i].b), cut(arts[i].f), cut(arts[i].s)]),
      sets: sets.map(s => ({ k: s.key, id: s.id, cat: s.cat, name: s.name, size: s.size, grades: s.grades, sTokens: s.sTokens || 0,
        req: s.req || "", mw: s.menOrWomen ? 1 : 0, icon: cut(icons.get(s.key)), el: s.pool.map(c => idx.get(c.id)) })),
      cats,
      tagDefs: live && live.tags ? live.tags : null,
      names: (() => {
        const n = {}, c = {};
        cards.forEach(x => { if (x.nation && !n[x.nation]) n[x.nation] = nationName(x.nation); if (x.club && !c[x.club]) c[x.club] = clubName(x.club); });
        return { n, c };
      })(),
      conf: settings.sets,
      source: sourceLine(),
      market: (() => {
        const out = {}, cache = priceCache[platform()] || {}, byId = new Map((marketList || []).map(c => [c.id, c]));
        for (const k in lastMarket) out[k] = lastMarket[k].map(id => byId.get(id)).filter(c => c && cache[c.id] && cache[c.id][0] > 0)
          .map(c => packCard(c, 8, [cache[c.id][0]]));
        return out;
      })(),
      priceInfo: { platform: platform() },
    };
  }
  // ---------- prices for "cheapest way to complete" (through FUTNEXT, when it's installed) ----------
  // FUTNEXT's extension fetches its own price service for scripts in this page (the same request its
  // own scripts make: up to 50 cards each, for your platform). Prices are kept for an hour.
  const PRICE_KEY = "gx-prices-v1", PRICE_TTL = 60 * 60e3;
  const priceCache = safeParse(localStorage.getItem(PRICE_KEY));
  function platform() {
    try { const p = svc().User.getUser().getSelectedPersona(); if (p) { const v = p.isPC ? "pc" : "ps"; localStorage.setItem("gx-platform", v); return v; } } catch (_) {}
    return localStorage.getItem("gx-platform") || "ps";
  }
  function relay(type, payload, id, ms) {
    return new Promise(res => {
      const done = v => { window.removeEventListener("message", on, true); clearTimeout(timer); res(v); };
      const on = e => {
        if (e.source !== window) return;
        let d = e.data;
        if (typeof d === "string") { try { d = JSON.parse(d); } catch (_) { return; } }
        if (d && d.response && d.response.identifier === id) done(d.response);
      };
      const timer = setTimeout(() => done(null), ms);
      window.addEventListener("message", on, true);
      window.postMessage({ type, payload }, "*");
    });
  }
  const newId = () => "gx_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  async function futnextHere() {
    const id = newId();
    return !!(await relay("fetchExtensionLogo", { identifier: id }, id, 2500));
  }
  function readPrice(item) {
    const p = item.prices !== undefined ? item.prices : item.price;
    const v = typeof p === "number" ? p : Array.isArray(p) ? (typeof p[0] === "number" ? p[0] : p[0] && (p[0].price ?? p[0].value ?? p[0].lowestBin)) : p && (p.price ?? p.value);
    return Number(v) > 0 ? Math.round(Number(v)) : 0;
  }
  async function getPrices(ids, onProgress) {
    const plat = platform();
    const cache = priceCache[plat] = priceCache[plat] || {};
    const t = Date.now();
    const need = ids.filter(id => !cache[id] || t - cache[id][1] > PRICE_TTL);
    const batches = [];
    for (let i = 0; i < need.length; i += 50) batches.push(need.slice(i, i + 50));
    let failed = 0, done = 0;
    async function run(batch) {
      const id = newId();
      const url = `https://enhancer-api.futnext.com/players/prices?ids=${batch.join("_")}&platform=${plat}`;
      const r = await relay("fetchFromExternal", { options: { identifier: id, url, method: "GET" } }, id, 20000);
      if (!r || r.status < 200 || r.status > 299) { failed++; return; }
      let list = [];
      try { const j = JSON.parse(r.response); list = Array.isArray(j) ? j : j.data || j.players || j.prices || []; } catch (_) { failed++; return; }
      const now = Date.now();
      batch.forEach(x => { cache[x] = [0, now]; }); // not in the answer: not on the market
      for (const it of list) { const k = String(it.definitionId ?? it.id ?? it.resourceId ?? ""); if (k) cache[k] = [readPrice(it), now]; }
      done++; if (onProgress) onProgress(done, batches.length);
    }
    for (let i = 0; i < batches.length; i += 4) await Promise.all(batches.slice(i, i + 4).map(run));
    // Keep the saved prices small: drop anything older than a day.
    for (const k in cache) if (t - cache[k][1] > 24 * 36e5) delete cache[k];
    try { localStorage.setItem(PRICE_KEY, JSON.stringify(priceCache)); } catch (_) {}
    const out = {};
    ids.forEach(x => { if (cache[x] && Date.now() - cache[x][1] <= PRICE_TTL) out[x] = cache[x][0]; });
    return { prices: out, failed, asked: batches.length };
  }
  let marketList = null;
  async function marketCards() {
    if (!marketList) marketList = (await H.marketAll()).filter(c => c.score > 0);
    return marketList;
  }
  const lastMarket = {}; // set key -> market card ids priced this session (go into downloaded files too)
  let lastPrefix = "";
  function packCard(c, flags, extra) {
    const a = artFor(c) || {};
    const cut = u => (u && lastPrefix && u.startsWith(lastPrefix) ? u.slice(lastPrefix.length) : u || "");
    return [c.id, playerName(c), c.rating, c.score, c.league, c.club, c.nation, c.rareflag, c.pos || "", (c.positions || []).join(","), c.sm, c.wf,
      flags, c.assetId || c.playerId, (c.tier || "")[0] || "", cut(a.p), cut(a.b), cut(a.f), cut(a.s)].concat(extra || []);
  }
  async function marketFor(k) {
    const s = catalog().find(x => x.key === k);
    if (!s) return { error: "Unknown set." };
    const all = await marketCards();
    if (!all.length) return { error: "Run Sync once (club + Gallery history) so the optimizer knows which cards you could buy." };
    if (!(await futnextHere())) return { error: "Prices come from the FUTNEXT enhancer. Install it (or turn it on) in this browser, reload the Web App, and try again." };
    const owned = new Set(cards.map(c => c.id));
    const cand = all.filter(c => !owned.has(c.id) && s.match(c)).sort((a, b) => b.score - a.score).slice(0, 2000);
    const r = await getPrices(cand.map(c => c.id), (d, n) => post({ gx: "status", text: `Getting prices from FUTNEXT: ${d} of ${n}\u2026`, busy: true }));
    if (r.asked && r.failed === r.asked) return { error: "FUTNEXT didn't return prices. Make sure you're signed in to FUTNEXT, then try again." };
    const priced = cand.filter(c => r.prices[c.id] > 0).map(c => Object.assign({}, c, { price: r.prices[c.id] }));
    lastMarket[k] = priced.map(c => c.id);
    return { cards: priced.map(c => packCard(c, 8, [c.price])), checked: cand.length, platform: platform(), at: Date.now() };
  }

  async function rebuild() {
    await reload();
    const html = window.GalleryViewer.build(viewerData());
    if (!frame) {
      frame = document.createElement("iframe");
      frame.title = "FC 27 Gallery";
      frame.setAttribute("allow", "clipboard-write; web-share");
      $("#ov").appendChild(frame);
    }
    frame.srcdoc = html;
  }
  async function openViewer() {
    viewerOpen = true;
    $("#ov").classList.add("open");
    $("#fab").style.display = "none";
    if (!statusText) statusText = !account ? "Log in to the Web App, then press Sync." : cards.length ? sourceLine() : "Welcome! Press Sync to read your club and your full Gallery history (takes a few minutes).";
    await rebuild();
  }
  function closeViewer() {
    viewerOpen = false;
    $("#ov").classList.remove("open");
    $("#fab").style.display = "";
  }
  $("#fab").addEventListener("click", openViewer);

  async function downloadViewer() {
    await reload();
    const data = viewerData();
    data.statusText = "";
    const html = window.GalleryViewer.build(data);
    const who = account && account.name ? " " + account.name.replace(/[^\p{L}\p{N} _.-]/gu, "") : "";
    const name = `FC27 Gallery${who} ${new Date().toISOString().slice(0, 10)}.html`;
    const href = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    const a = document.createElement("a");
    a.href = href; a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(href), 60000);
    status(`Saved "${name}" to your Downloads. Open it any time, on any device, even after your Web App login expires.`);
  }

  window.addEventListener("message", async e => {
    if (!frame || e.source !== frame.contentWindow) return;
    const m = e.data;
    if (!m || m.gx !== "cmd") return;
    if (m.cmd === "close") closeViewer();
    else if (m.cmd === "download") downloadViewer();
    else if (m.cmd === "syncClub") { if (!syncing) { syncing = true; status("Syncing club\u2026"); try { await syncClub(); } finally { syncing = false; } status(statusText); scheduleRebuild(0); } }
    else if (m.cmd === "syncGallery") {
      if (syncing) return;
      syncing = true; status("Syncing club\u2026");
      try { await syncClub(); } finally { syncing = false; }
      await syncGallery();
    }
    else if (m.cmd === "stop") { stopFlag = true; status("Stopping\u2026"); }
    else if (m.cmd === "override" && m.id) { await H.setOverride(m.id, m.patch || {}); await reload(); }
    else if (m.cmd === "overrides" && Array.isArray(m.list)) {
      await H.setOverrides(m.list);
      await reload();
      const fo = m.list.filter(o => o.patch && o.patch.firstOwner).length;
      statusText = `Saved first-owner status for ${m.list.length} card${m.list.length === 1 ? "" : "s"} (${fo} first-owner).`;
      post({ gx: "status", text: statusText, busy: syncing });
    }
    else if (m.cmd === "account" && m.id && known[m.id] && !persona()) {
      await useAccount({ id: m.id }); catalogCache = null; await reload(); statusText = ""; status(sourceLine()); scheduleRebuild(0);
    }
    else if (m.cmd === "importFO" && Array.isArray(m.ids) && account) {
      const ids = m.ids.map(String), have = new Set(cards.map(c => c.id));
      const here = ids.filter(id => have.has(id)), later = ids.filter(id => !have.has(id));
      if (here.length) await H.setOverrides(here.map(id => ({ id, patch: { firstOwner: true } })));
      later.forEach(id => pendingFO.add(id)); savePending();
      await reload();
      statusText = `Added ${here.length} first-owner mark${here.length === 1 ? "" : "s"} from your other device.` +
        (later.length ? ` ${later.length} more are for cards this device hasn't seen yet; they'll be applied after a sync.` : "");
      post({ gx: "status", text: statusText, busy: syncing });
    }
    else if (m.cmd === "prices" && m.k) {
      const r = await marketFor(m.k).catch(e => ({ error: "Couldn't get prices: " + (e && e.message || e) }));
      post(Object.assign({ gx: "market", k: m.k }, r));
      post({ gx: "status", text: r.error ? r.error : `Prices for ${r.cards.length} cards you could buy (${r.platform === "pc" ? "PC" : "console"}, from FUTNEXT).`, busy: syncing });
    }
    else if (m.cmd === "backup") exportBackup();
    else if (m.cmd === "restore") importBackup();
  });

  async function exportBackup() {
    if (!account) { status("Log in to the Web App first."); return; }
    const blob = new Blob([await H.exportJSON(account.name)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `fc27-gallery-history-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    status("Backup downloaded.");
  }
  function importBackup() {
    const inp = document.createElement("input");
    inp.type = "file"; inp.accept = ".json,application/json";
    if (!account) { status("Log in to the Web App first."); return; }
    inp.onchange = async () => {
      try { const n = await H.importJSON(await inp.files[0].text()); await reload(); status(`Restored ${n} cards.`); render(); }
      catch (e) { status("Couldn't read that file: " + e.message); }
    };
    inp.click();
  }

  // Start with the last account used (for offline viewing), then follow whoever signs in.
  const last = localStorage.getItem(LAST_KEY);
  (last && known[last] ? useAccount({ id: last }) : Promise.resolve()).then(reload).then(checkLogin);
  setInterval(checkLogin, 3000);
  window.__gxOpen = openViewer; // lets the phone bookmark open the Gallery if it's already loaded
  // Shared with the SBC solver (src/sbc.js).
  window.__gxApi = { svc, observe, pageAll, getPrices, futnextHere, playerName, artFor, persona, platform, marketCards };
})();
