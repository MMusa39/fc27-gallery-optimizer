"""End-to-end check: real extension scripts on a mock FC 27 Web App page."""
import json, random, sys, pathlib, re, os
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
src = lambda f: (ROOT / "src" / f).read_text()
random.seed(3)

TEAMS = {1: ("Arsenal", 13), 9: ("Liverpool", 13), 5: ("Chelsea", 13), 73: ("Paris SG", 16), 219: ("Marseille", 16),
         5001: ("Arsenal W", 2216), 5002: ("Chelsea W", 2216), 112658: ("Icons", 2118)}
LEAGUES = {13: "Premier League", 16: "Ligue 1", 2216: "Barclays WSL", 2118: "Icons"}
POS = ["GK", "CB", "LB", "RB", "CDM", "CM", "CAM", "LM", "RM", "ST", "LW", "RW"]
GOLD = {75: 90, 76: 100, 77: 120, 78: 140, 79: 160, 80: 180, 81: 280, 82: 340, 83: 410, 84: 830, 85: 2100, 86: 4100, 87: 5500, 88: 8300}

def score(r): return GOLD.get(r, 20 + r)

club_items = []
for i in range(260):
    team = random.choice([1, 9, 5, 73, 219, 5001, 5002, 1, 9])
    r = random.randint(58, 88)
    club_items.append(dict(id=1000 + i, definitionId=200000 + (i % 230), rating=r, teamId=team, leagueId=TEAMS[team][1],
                           nationId=random.choice([14, 18, 21, 27, 54]), rareflag=3 if random.random() < .05 else 1,
                           owners=1 if random.random() < .35 else 2, sbsScore=score(r), preferredPosition=POS.index(random.choice(POS)) if False else random.choice([0, 5, 7, 3, 10, 14, 18, 16, 12, 25, 27, 23]),
                           skillMoves=random.randint(2, 5), weakFoot=random.randint(2, 5), name=f"Club{i}"))
for i in range(3):
    club_items.append(dict(id=9000 + i, definitionId=190000 + i, rating=88, teamId=112658, leagueId=2118, nationId=54, rareflag=12,
                           owners=1, sbsScore=20000, preferredPosition=25, skillMoves=4, weakFoot=4, name=f"Icon{i}"))
for i in range(6):
    club_items.append(dict(id=9500 + i, definitionId=195000 + i, rating=86, teamId=9, leagueId=13, nationId=14, rareflag=200,
                           owners=1, sbsScore=6000, preferredPosition=14, skillMoves=3, weakFoot=3, name=f"Wildcard{i}"))
# Cards owned before (sold) that only show up once, e.g. when a pack was opened.
past_raw = [dict(id=7000 + i, resourceId=300000 + i, itemType="player", rating=86, teamid=1, leagueId=13, nation=14, rareflag=1,
                 owners=1, gradingScore=4100, preferredPosition="CB", skillmoves=1, weakfootabilitytypecode=3) for i in range(12)]
market_raw = [dict(id=8000 + i, resourceId=310000 + i, isCollected=(i == 0), itemType="player", rating=89, teamid=1, leagueId=13, nation=14, rareflag=1,
                   owners=3, gradingScore=11000, preferredPosition="ST", skillmoves=3, weakfootabilitytypecode=3) for i in range(5)]
loan_raw = [dict(id=8800, resourceId=320000, itemType="player", rating=90, teamid=1, leagueId=13, nation=14, rareflag=1, owners=1,
                 gradingScore=14000, preferredPosition="ST", skillmoves=3, weakfootabilitytypecode=3, loans=5)]

# Sold cards: only EA's Gallery history (concept search, isCollected) knows about them.
gallery_defs = [dict(definitionId=400000 + i, rating=87, teamId=1, leagueId=13, nationId=14, rareflag=1, sbsScore=5500,
                     preferredPosition=25, possiblePositions=[25, 27], skillMoves=4, weakFoot=4, isCollected=True, name=f"Sold{i}")
                for i in range(8)]
gallery_defs += [dict(definitionId=c["definitionId"], rating=c["rating"], teamId=c["teamId"], leagueId=c["leagueId"], nationId=c["nationId"],
                      rareflag=c["rareflag"], sbsScore=c["sbsScore"], preferredPosition=c["preferredPosition"], possiblePositions=[c["preferredPosition"]],
                      skillMoves=c["skillMoves"], weakFoot=c["weakFoot"], isCollected=True) for c in club_items]
gallery_defs = list({g["definitionId"]: g for g in gallery_defs}.values())
static_ids = sorted({g["definitionId"] for g in gallery_defs} | set(range(500000, 502100)))
MOCK = """
<script>
var PlayerPosition = {}; ["GK","SW","RWB","RB","RCB","CB","LCB","LB","LWB","RDM","CDM","LDM","RM","RCM","CM","LCM","LM","RAM","CAM","LAM","RF","CF","LF","RW","RS","ST","LS","LW"].forEach((p,i)=>{PlayerPosition[p]=i;PlayerPosition[i]=p;});
var SearchType = {PLAYER:"player"};
function UTSearchCriteriaDTO(){this.count=21;this.offset=0;this.defId=[];}
var SearchCategory = {ANY: "any"};
// Mock item factory: like the real one, it drops isCollected from the raw JSON.
function UTItemEntityFactory(){}
UTItemEntityFactory.prototype.createItem = function(t){ const e = Object.assign({}, t); delete e.isCollected; e.isPlayer=()=>true; e.isLimitedUse=()=>false;
  const sm = t.skillMoves, wf = t.weakFoot; delete e.skillMoves; delete e.weakFoot; e.getSkillMoves = () => sm; e.getWeakFoot = () => wf; return e; };
const TEAMS = %(teams)s, LEAGUES = %(leagues)s, CLUB = %(club)s;
const names = {};
CLUB.forEach(c => names[c.definitionId & 16777215] = c.name);
// Like the real Web App: skill moves and weak foot only through getSkillMoves() / getWeakFoot().
function ent(c){ const e = Object.assign({isPlayer:()=>true,isLimitedUse:()=>false}, c); const sm = c.skillMoves, wf = c.weakFoot;
  delete e.skillMoves; delete e.weakFoot; e.getSkillMoves = () => sm; e.getWeakFoot = () => wf; return e; }
// Cards the user has never owned (the rest of the player database), varied so some are worth buying.
function marketDef(id){ const r = 70 + id %% 19, team = [1, 9, 5, 73, 219][id %% 5], pos = [0,5,7,3,10,14,18,16,12,25,27,23][id %% 12];
  return {definitionId:id, rating:r, teamId:team, leagueId:TEAMS[team][1], nationId:[14,18,21,27,54][(id >> 3) %% 5], rareflag: id %% 7 === 0 ? 3 : 1,
    sbsScore: 100 + (id %% 19) * (id %% 19) * 120, preferredPosition:pos, possiblePositions:[pos], skillMoves:2 + id %% 4, weakFoot:2 + id %% 4, isCollected:false}; }
// Fake FUTNEXT extension: answers the page's relay messages like FUTNEXT's content script does.
window.__fnCalls = [];
if (!location.search.includes("nofutnext")) window.addEventListener("message", e => {
  const m = e.data; if (!m || !m.type || !m.payload) return;
  const reply = r => window.postMessage({ response: r }, "*");
  if (m.type === "fetchExtensionLogo") reply({ identifier: m.payload.identifier, response: "logo.png", status: 200 });
  if (m.type === "fetchFromExternal") {
    const o = m.payload.options, u = new URL(o.url);
    window.__fnCalls.push(o.url);
    const ids = u.searchParams.get("ids").split("_").map(Number);
    const list = ids.filter(id => id %% 11 !== 0).map(id => { const d = marketDef(id); return { definitionId: id, prices: [Math.round(Math.pow(d.sbsScore, 1.5) / 4) + 150], updatedAt: new Date().toISOString() }; });
    setTimeout(() => reply({ identifier: o.identifier, response: JSON.stringify(list), status: 200 }), 20);
  }
});
function obs(result){ return {observe(scope, cb){ setTimeout(()=>cb(this, result), 5); }, unobserve(){}}; }
const GALLERY = %(gallery)s;   // definitions EA has in this user's Gallery history
const STATIC = %(static)s;     // all player definitions in the game
const GDEF = new Map(GALLERY.map(g => [g.definitionId, g]));
GALLERY.forEach(g => { if (g.name) names[g.definitionId & 16777215] = g.name; });
var services = {
  Localization: {localize: k => ({"item.raretype3": "Team of the Week", "item.raretype12": "Base Icon", "item.raretype200": "Winter Wildcards"})[k] || "*" + k}, Item: {
    searchStorageItems: c => obs({success:true, response:{items:[], endOfList:true}}),
    searchConceptItems(c){ window.__conceptCalls=(window.__conceptCalls||0)+1;
      const f = new UTItemEntityFactory();
      const all = c.defId.map(id => GDEF.get(id) || marketDef(id))
        .map(r => f.createItem(Object.assign({}, r, {concept:true, owners:0})));
      const items = all.slice(c.offset, c.offset + c.count);
      return obs({success:true, status:200, response:{items, retrievedAll: c.offset + c.count >= all.length}}); }
  },
  User: {getUser: () => ({getSelectedPersona: () => location.search.includes("acct=2") ? {id: 200, name: "OtherGuy"} : {id: 100, name: "MMusa"}})},
  Club: {search(c){ window.__pages=(window.__pages||0)+1; const items = CLUB.slice(c.offset, c.offset+c.count).map(ent);
    return obs({success:true, response:{items, retrievedAll: c.offset + c.count >= CLUB.length}}); }}
};
// Fake FUTNEXT: an element whose React fiber exposes a query client holding the live set list.
const fnTimer = setInterval(() => {
  const C = window.GalleryCatalog;
  if (!C) return; // phone bookmark: wait until it has been tapped
  clearInterval(fnTimer);
  const byCat = {};
  C.SETS.forEach(x => { (byCat[x.cat] = byCat[x.cat] || []).push({ id: x.id, name: x.name, requiredCards: x.size,
    description: x.menOrWomen ? "Requires Men or Women players" : "",
    images: x.req.split(",").map(r => ({ type: {c: "club", l: "league", r: "rarity", f: "foil", t: "tier"}[r[0]], id: parseInt(r.slice(1)) || 0 })),
    grades: x.grades.map((t, i) => ({ threshold: t, rewards: i === 4 ? [{type: "event_token_1", value: x.sTokens}] : [] })) }); });
  byCat["Rarities"].push({ id: 999, name: "Winter Wildcards", requiredCards: 6, description: "Requires Winter Wildcards Player Items to complete.",
    images: [{ type: "rarity", id: 200 }], grades: [10, 1000, 20000, 40000, 60000].map(t => ({ threshold: t, rewards: [] })) });
  const cats = Object.entries(byCat).map(([name, sets]) => ({ name, sets }));
  const el = document.createElement("div"); el.className = "fn:flex"; el.textContent = "FUTNEXT";
  const fnPlayers = [{ id: 400000, isFirstOwner: true }, { id: 400001, isFirstOwner: true }, { id: 400002, isFirstOwner: false }];
  const client = { getQueryData: k => k[0] === "galleryCategories" ? cats : null,
    getQueryCache: () => ({ getAll: () => [{ queryKey: ["galleryPlayers", 1], state: { data: fnPlayers } }] }) };
  el["__reactFiber$test"] = { memoizedProps: {}, return: { memoizedProps: { client }, return: null } };
  document.body.appendChild(el);
}, 500);
const TEAM_LIST = Object.entries(TEAMS).map(([id, t]) => ({ id: +id, name: t[0], league: t[1] }));
var repositories = {Rarity: {get: rf => ({ levels: rf <= 1, getGuid: () => "" })}, TeamConfig: {getLinkedTeam: id => ({5001: "1", 5002: "5"})[id] || String(id), getTeams: () => TEAM_LIST, getLeagues: () => Object.keys(LEAGUES).map(id => ({ id: +id }))}, Item: {getStaticDataByDefId: id => names[id] ? {name: names[id]} : null, getStaticData: () => STATIC.map(id => ({id}))}};
if (location.search.includes("loggedout")) setTimeout(() => {}, 0);
// Stand-in EA image helpers (served by the test as small SVGs).
var AssetLocationUtils = {
  getPortraitImageUri: id => "/ea-sports-fc/ultimate-team/web-app/content/x/2027/fut/items/images/mobile/portraits/" + id + ".svg",
  getBadgeImageUri: id => "/ea-sports-fc/ultimate-team/web-app/content/x/2027/fut/items/images/mobile/clubs/light/" + id + ".svg",
  getFlagImageUri: id => "/ea-sports-fc/ultimate-team/web-app/content/x/2027/fut/items/images/mobile/flags/light/" + id + ".svg",
  getLeagueImageUri: id => "/ea-sports-fc/ultimate-team/web-app/content/x/2027/fut/items/images/mobile/leagues/light/" + id + ".svg",
  getShellUri: (size, lvl, rf, tier) => "/ea-sports-fc/ultimate-team/web-app/content/x/2027/fut/items/images/backgrounds/itemBGs/large/cards_bg_e_1_" + rf + "_" + tier + ".svg",
};
var UTLocalizationUtil = {
  leagueIdToName: id => LEAGUES[id] || "*global.league" + id,
  teamIdToAbbr15: id => (TEAMS[id] || ["*team" + id])[0],
  nationIdToName: id => "Nation " + id,
};
if (location.search.includes("loggedout")) { services = undefined; repositories = undefined; UTLocalizationUtil = undefined; }
</script>
""" % dict(gallery=json.dumps(gallery_defs), static=json.dumps(static_ids), teams=json.dumps({k: v for k, v in TEAMS.items()}), leagues=json.dumps(LEAGUES), club=json.dumps(club_items))

HTML = f"""<!doctype html><html><head><meta charset="utf-8"><script>{src('hook.js')}</script></head><body>
<h1>Mock Web App</h1>{MOCK}
<script>{src('tags.js')}</script><script>{src('catalog.js')}</script><script>{src('solver.js')}</script><script>{src('history.js')}</script><script>{src('viewer.js')}</script><script>{src('app.js')}</script>
</body></html>"""

# The Web App as a phone sees it with no extension: only the bookmark adds the optimizer.
BARE = f"""<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>
<h1>Mock Web App</h1>{MOCK}</body></html>"""
GX = (ROOT / "dist" / "gx.js").read_text()
BOOKMARK = (ROOT / "dist" / "bookmarklet.txt").read_text().strip()[len("javascript:"):]

SBC_MOCK = """() => {
  const NAMES = {0:"GK",3:"RB",5:"CB",7:"LB",10:"CDM",12:"RM",14:"CM",16:"LM",18:"CAM",23:"RW",25:"ST",27:"LW"};
  window.UTLocalizationUtil = Object.assign(window.UTLocalizationUtil || {}, { positionIdToName: id => NAMES[id] || String(id) });
  window.UTItemEntity = function () {};
  const obs = r => ({ observe(scope, cb) { setTimeout(() => cb({ unobserve() {} }, r), 5); } });
  const S = services;
  const search = S.Club.search.bind(S.Club);
  window.__clubIds = [];
  S.Club.search = c => { const o = search(c); return { observe(scope, cb) { o.observe(scope, (x, r) => {
      (r.response.items || []).forEach(it => { it.isTradeable = () => it.id % 3 !== 0; it.getTier = () => it.rating >= 75 ? 3 : it.rating >= 65 ? 2 : 1;
        it.databaseId = it.definitionId; it.possiblePositions = [it.preferredPosition]; window.__clubIds.push(String(it.id));
        (window.__clubItems = window.__clubItems || {})[it.id] = { rating: it.rating, tradeable: it.id % 3 !== 0, rareflag: it.rareflag }; });
      cb(x, r); }); } }; };
  S.Item.searchStorageItems = () => obs({ success: true, response: { items: [], retrievedAll: true } });
  // Transfer market: listings by card; prices above maxBuy are filtered out like EA does.
  window.__gxSearchGapMs = 20; window.__listings = {}; window.__searches = [];
  S.Item.clearTransferMarketCache = () => {};
  S.Item.searchTransferMarket = c => { const d = c.defId[0]; window.__searches.push([d, c.maxBuy]);
    const items = (window.__listings[d] || []).filter(p => p <= c.maxBuy).map(p => ({ definitionId: d, _auction: { buyNowPrice: p } }));
    return obs({ success: true, status: 200, data: { items } }); };
  S.Squad = { getActiveSquadId: () => 1, requestSquadById: () => obs({ success: true, data: { squad: { getPlayers: () => [] } } }) };
  // Slots as EA describes them: a specific id (e.g. 4 = RCB) and the general position typeId (5 = CB) players carry.
  function Squad(pos) { this.slots = pos.map((p, i) => ({ item: { isValid: () => false }, isBrick: () => false, getPosition: () => null,
    position: { id: 100 + i, name: 'S' + i, typeId: p, typeName: 'T' + p } })); }
  Squad.prototype.getFieldPlayers = function () { return this.slots; };
  Squad.prototype.getPlayers = function () { return this.slots; };
  Squad.prototype.removeAllItems = function () { this.slots.forEach(s => { s.item = { isValid: () => false }; }); };
  Squad.prototype.setPlayers = function (items) { items.forEach((it, i) => { if (this.slots[i]) this.slots[i].item = it ? Object.assign(it, { isValid: () => true }) : { isValid: () => false }; }); };
  const squad = new Squad([0, 7, 5, 5, 3, 14, 14, 18, 27, 25, 23]);
  const req = (scope, count, key, vals, text) => ({ scope, count, kvPairs: { _collection: { [key]: vals } }, buildString: () => text });
  window.__ch = { id: 77, name: "Test SBC", squad, isInProgress: () => true, onDataChange: { notify() {} },
    eligibilityRequirements: [req(0, -1, 19, [70], "Team Rating: Min. 70"), req(0, -1, 35, [10], "Total Chemistry: Min. 10"), req(0, 1, 11, [13], "Premier League: Min. 1 Player")],
    isRequirementMet: () => true };
  S.SBC = { saveChallenge: ch => { window.__saved = ch.squad.getPlayers().map(p => p.item && p.item.id); return obs({ success: true }); },
    sbcDAO: { loadChallenge: () => obs({ success: true, data: { squad } }) },
    submitChallenge: () => { window.__submitted = true; throw new Error("must not submit"); } };
  // The solver must never buy: any bid or buy call is recorded and fails the test.
  S.Item.bid = () => { window.__bought = true; throw new Error("must not buy"); };
  window.UTSBCSquadDetailPanelView = function () {};
  UTSBCSquadDetailPanelView.prototype.render = function () {};
  UTSBCSquadDetailPanelView.prototype.destroyGeneratedElements = function () {};
  // The squad view: the only SBC squad view on a phone (the requirements panel opens on tap).
  window.UTSBCSquadOverviewView = function () {};
  UTSBCSquadOverviewView.prototype.updateChallenge = function () {};
  UTSBCSquadOverviewView.prototype.destroyGeneratedElements = function () {};
}"""

BASE = "https://www.ea.com/ea-sports-fc/ultimate-team/web-app/"
errors = []
SVG = {
  "portraits": '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="34" r="22" fill="#c98f6a"/><path d="M12 100c4-30 22-40 38-40s34 10 38 40z" fill="#2c4a7a"/></svg>',
  "clubs": '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 46"><path d="M20 1 39 7v16c0 12-8 19-19 22C9 42 1 35 1 23V7z" fill="#d22" stroke="#fff" stroke-width="2"/></svg>',
  "flags": '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 40"><rect width="60" height="40" fill="#fff"/><rect width="60" height="13" fill="#003"/><rect y="27" width="60" height="13" fill="#c00"/></svg>',
  "leagues": '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 50 50"><circle cx="25" cy="25" r="23" fill="#3d195b"/><text x="25" y="31" font-size="16" text-anchor="middle" fill="#fff" font-family="sans-serif">LG</text></svg>',
}
def shell_svg(rf, tier):
    cols = {"0_3": ("#f8e7a6", "#b48a2c"), "0_2": ("#f2f4f6", "#9aa4ad"), "0_1": ("#e4b48b", "#8a5a35"), "1_3": ("#f8e7a6", "#b48a2c")}
    a, b = cols.get(f"{rf}_{tier}", ("#1d3d8f", "#0a1640") if rf != "3" else ("#2b2b2b", "#0c0c0c"))
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 100"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{a}"/><stop offset="1" stop-color="{b}"/></linearGradient></defs><path d="M36 1 70 6v80L36 99 2 86V6z" fill="url(#g)" stroke="#ffffff55"/></svg>'

with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True)
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and errors.append(m.text))
    def route(r):
        u = r.request.url
        if "/purchased/items" in u: return r.fulfill(json={"itemData": past_raw + loan_raw})
        if "/transfermarket" in u: return r.fulfill(json={"auctionInfo": [{"itemData": x} for x in market_raw]})
        if "/fut/items/images/" in u:
            if "itemBGs" in u:
                m = re.search(r"cards_bg_e_1_(\d+)_(\d+)", u)
                return r.fulfill(body=shell_svg(m.group(1), m.group(2)), content_type="image/svg+xml")
            for k, v in SVG.items():
                if f"/{k}/" in u: return r.fulfill(body=v, content_type="image/svg+xml")
        return r.fulfill(body=HTML, content_type="text/html")
    pg.route("https://www.ea.com/**", route)
    # Hosted set list on GitHub: the full list plus one new set defined only by club name.
    hosted = json.loads((ROOT / "catalog" / "catalog.json").read_text())
    hosted["updated"] = "2026-12-12"
    hosted["sets"].append({"id": "new-liverpool-legends", "cat": "Premier League / Barclays WSL", "name": "Liverpool Legends", "size": 5,
                           "req": "club:Liverpool", "grades": [10, 1000, 2000, 3000, 4000], "sTokens": 10, "menOrWomen": False})
    ctx.route("https://raw.githubusercontent.com/**", lambda r: r.fulfill(json=hosted, headers={"Access-Control-Allow-Origin": "*"}))
    # A browser that used an older version (one shared store, no accounts) has a saved card.
    pg.goto(BASE + "?loggedout=1")
    pg.evaluate("""() => new Promise(res => { const r = indexedDB.open('fc27-gallery-optimizer', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('cards', { keyPath: 'id' });
      r.onsuccess = () => { const t = r.result.transaction('cards', 'readwrite'); t.objectStore('cards').put({ id: '999999', name: 'Legacy Card', score: 0 }); t.oncomplete = () => { r.result.close(); res(); }; }; })""")
    pg.goto(BASE)
    pg.wait_for_timeout(500)
    assert pg.evaluate("GxHistory.account()") == "100"
    assert pg.evaluate("GxHistory.all().then(a => a.some(c => c.id === '999999'))"), "old cards should move to the first account"
    pg.evaluate("GxHistory.removeCard('999999')")
    print("ok  account: signed-in persona detected; cards saved by an older version moved to it")

    pg.evaluate("""async () => {
      await new Promise(res => { const x = new XMLHttpRequest(); x.open('GET', '/ut/game/fc27/purchased/items'); x.onload = res; x.send(); });
      await fetch('/ut/game/fc27/transfermarket?type=player');
    }""")
    pg.wait_for_timeout(800)
    n = pg.evaluate("GxHistory.all().then(a => a.length)")
    assert n == 13, n
    print("ok  network capture: 12 owned + 1 collected market card; loans and other market cards ignored")

    # Open the Gallery viewer and sync everything from inside it.
    pg.locator("#gx-host #fab").click()
    v = pg.frame_locator("#gx-host iframe")
    v.locator("text=Cards in Gallery history").wait_for()
    v.locator("button[data-cmd=syncGallery]").first.click()
    pg.wait_for_function("GxHistory.all().then(a => a.length).then(n => window.__n = n) && true", timeout=5000)
    v.locator(".status:has-text('Gallery history synced')").wait_for(timeout=90000)
    unique_club = len({c["definitionId"] for c in club_items})
    total = pg.evaluate("GxHistory.all().then(a => a.length)")
    assert total == 13 + unique_club + 8, total
    smwf = pg.evaluate("GxHistory.all().then(a => ({ n: a.length, zero: a.filter(c => !c.sm || !c.wf).length, sold: a.filter(c => /^Sold/.test(c.name || '')).map(c => [c.sm, c.wf]) }))")
    assert smwf["zero"] == 0 and all(x == [4, 4] for x in smwf["sold"]), smwf  # Skilled / Ambidextrous need these
    print(f"ok  Sync (club + Gallery history) from the viewer: {total} cards in history")

    v.locator(".tile.cat").first.wait_for()
    pg.wait_for_function("localStorage.getItem('gx-live-v1') !== null", timeout=30000)
    pg.wait_for_function("GxHistory.all().then(a => window.__fo = a.filter(c => ['400000','400001'].includes(c.id) && c.firstOwner && c.foKnown).length) && window.__fo === 2", timeout=30000)
    fo2 = pg.evaluate("GxHistory.all().then(a => a.find(c => c.id === '400002'))")
    assert not fo2["firstOwner"] and not fo2.get("foKnown"), fo2
    print("ok  first-owner flags imported from FUTNEXT for 2 sold cards (a 'false' from FUTNEXT is not trusted)")
    pg.wait_for_timeout(1500)
    n_cats = v.locator(".tile.cat").count()
    pg.wait_for_timeout(4000)  # background solving
    pg.screenshot(path=str(ROOT / "test" / "shot_v_home.png"))
    print(f"ok  home: {n_cats} categories; summary:", v.locator(".summary").inner_text().replace("\n", " "))

    v.locator(".tile.cat:has-text('Rarities')").click()
    v.locator(".tile.set:has-text('Winter Wildcards')").wait_for()
    pg.wait_for_timeout(1500)
    pg.screenshot(path=str(ROOT / "test" / "shot_v_cat.png"))
    v.locator(".tile.set:has-text('Winter Wildcards')").click()
    v.locator(".hero:has-text('Winter Wildcards')").wait_for()
    assert v.locator(".fut").count() == 6
    v.locator("button[data-act=resolve]").click()  # 6 cards for a 6-card set: re-solve still works, and says why nothing moves
    v.locator(".flash:has-text('all of them go in')").wait_for()
    print("ok  new set from FUTNEXT opens with 6 cards; grade:", v.locator(".hero").inner_text().replace("\n", " ")[-40:])

    v.locator("a[data-go=home]").first.click()
    v.locator(".tile.cat:has-text('Premier League / Barclays WSL')").click()
    assert v.locator(".tile.set").count() == 25, v.locator(".tile.set").count()
    ll = v.locator(".tile.set:has-text('Liverpool Legends')").inner_text()
    n_liv = pg.evaluate("GxHistory.all().then(a => a.filter(c => c.club === 9 && c.score > 0).length)")
    assert "Ready to grade" in ll or f"{min(n_liv, 5)}/5" in ll, ll
    assert pg.evaluate("JSON.parse(localStorage.getItem('gx-remote-v1')).updated") == "2026-12-12"
    print(f"ok  hosted set list from GitHub: new set 'Liverpool Legends' (club:Liverpool) resolved by name, {n_liv} eligible cards")
    v.locator(".tile.set:has-text('Arsenal')").first.click()
    v.locator(".hero:has-text('Arsenal')").wait_for()
    hero = v.locator(".hero").inner_text()
    assert "men's or women's team" in hero, hero
    n_cards = v.locator(".fut").count()
    assert n_cards == 20, n_cards
    pg.screenshot(path=str(ROOT / "test" / "shot_v_set.png"))
    # tick, lock, exclude
    v.locator(".fut input.chk").first.check()
    assert "1 / 20" in v.locator(".summary").inner_text()
    first = v.locator(".fut .nm").nth(1).inner_text()
    v.locator(".fut").nth(1).locator("button[data-excl]").click()
    names = v.locator(".fut .nm").all_inner_texts()
    assert first not in names and len(names) == 20
    print(f"ok  set page: 20 cards, tick counted, '{first}' excluded and replaced")

    # Unknown first-owner status on a completable set -> user marks which are first-owner.
    banner = v.locator(".note.scan")
    assert banner.count() == 1 and "unknown first-owner status" in banner.inner_text(), "expected banner"
    before_pts = int(re.search(r"([\d,]+) pts", v.locator(".hero").inner_text()).group(1).replace(",", ""))
    v.locator("button[data-act=confirm]").click()
    tiles = v.locator("#gx-modal .pk")
    tiles.first.wait_for()
    n_unknown = int(re.search(r"(\d+) eligible card", banner.inner_text()).group(1))  # list shows up to 60 at first
    first_ids = [tiles.nth(i).get_attribute("data-pick") for i in range(2)]
    tiles.nth(0).click(); v.locator("#gx-modal .pk").nth(1).click()
    assert v.locator("#gx-modal .pk.on").count() == 2
    pg.screenshot(path=str(ROOT / "test" / "shot_v_confirm.png"))
    v.locator("main").evaluate("m => { window.__sawCalc = false; new MutationObserver(() => { if (m.querySelector('.calcmsg')) window.__sawCalc = true; }).observe(m, { childList: true, subtree: true }); }")
    v.locator("button[data-act=confirmsave]").click()
    v.locator(".flash:has-text('Saved')").wait_for()
    assert v.locator("main").evaluate("() => window.__sawCalc"), "'Calculating...' shows while it re-solves"
    for _ in range(40):
        st_ = pg.evaluate("ids => GxHistory.all().then(a => ({ fo: a.filter(c => ids.includes(c.id) && c.override && c.override.firstOwner === true).length, other: a.filter(c => c.override && 'firstOwner' in c.override && !ids.includes(c.id)).length }))", first_ids)
        if st_["fo"] == 2: break
        pg.wait_for_timeout(250)
    assert st_["fo"] == 2 and st_["other"] == 0, st_
    after_pts = int(re.search(r"([\d,]+) pts", v.locator(".hero").inner_text()).group(1).replace(",", ""))
    fl = v.locator(".flash").inner_text()
    assert "Saved 2 first owners" in fl and f"{after_pts:,}" in fl, fl
    v.locator("main").evaluate("m => { window.__sawCalc = false; new MutationObserver(() => { if (m.querySelector('.calcmsg')) window.__sawCalc = true; }).observe(m, { childList: true, subtree: true }); }")
    v.locator("button[data-act=resolve]").click()
    v.locator(".flash:has-text('Re-solved')").wait_for()
    assert v.locator("main").evaluate("() => window.__sawCalc")
    # Bonuses: tap one to highlight the cards that count toward it.
    tag = v.locator(".tag[data-hl]").first
    tag_label = tag.inner_text().split("+")[0].strip()
    tag.click()
    n_lit = v.locator(".hlon .fut.lit").count()
    assert n_lit >= 1 and v.locator(".hlbar").count() == 1 and str(n_lit) in v.locator(".hlbar").inner_text()
    pg.screenshot(path=str(ROOT / "test" / "shot_highlight.png"))
    v.locator(".hlbar button").click()
    assert v.locator(".hlon").count() == 0
    cols = v.locator(".grid.cards").first.evaluate("g => getComputedStyle(g).gridTemplateColumns.split(' ').length")
    print(f"ok  bonus highlight: '{tag_label}' lights {n_lit} cards, clears again; {cols} cards per row at 1280px")
    print(f"ok  'Mark first owners': {n_unknown} unknown cards, 2 marked first-owner and saved for good; {before_pts:,} -> {after_pts:,} pts")
    print(f"ok  feedback: '{fl.strip()}' / '{v.locator('.flash').inner_text().strip()}'")
    # Order: "Game order" mirrors Autocomplete's slots; drag a card to reorder; the order is saved.
    v.locator("button[data-order=game]").click()
    names = lambda: [t.split("\n") for t in v.locator("[data-grid] .fut").all_inner_texts()]
    game = v.locator("[data-grid] .fut")
    n = game.count(); n_rep = v.locator("[data-grid] .repl").count()
    info = v.locator("[data-grid]").evaluate("""g => [...g.querySelectorAll('.fut')].map(f => ({ id: f.dataset.id, score: +f.querySelector('.gs').textContent.replace(/[^0-9]/g, ''), repl: (f.querySelector('.repl') || {}).textContent || '' }))""")
    # Cards kept from Autocomplete stay in score order; swapped-in cards sit where the card they replace was.
    kept = [x["score"] for x in info if not x["repl"]]
    assert n == 20 and kept == sorted(kept, reverse=True), info
    kept_ids = [(x["score"], int(x["id"])) for x in info if not x["repl"]]
    assert kept_ids == sorted(kept_ids, key=lambda k: (-k[0], k[1])), "ties: lower player id first, like the game"
    assert n_rep == sum(1 for x in info if x["repl"]) and "Start from the game's Autocomplete" in v.locator(".ordbar").inner_text()
    pg.screenshot(path=str(ROOT / "test" / "shot_game_order.png"))
    first, fourth = info[0]["id"], info[3]["id"]
    v.locator(f"[data-grid] .fut[data-id='{first}']").scroll_into_view_if_needed()
    h = v.locator(f"[data-grid] .fut[data-id='{first}'] .drag").bounding_box()
    t = v.locator(f"[data-grid] .fut[data-id='{fourth}']").bounding_box()
    pg.mouse.move(h["x"] + h["width"] / 2, h["y"] + h["height"] / 2); pg.mouse.down()
    pg.mouse.move(t["x"] + t["width"] * 0.8, t["y"] + t["height"] / 2, steps=12); pg.mouse.up()
    after = v.locator("[data-grid]").evaluate("g => [...g.querySelectorAll('.fut')].map(f => f.dataset.id)")
    assert after.index(first) == 3 and after[0] == info[1]["id"], (after[:5], [x["id"] for x in info[:5]])
    assert v.locator(".ordseg button.on").inner_text() == "Custom"
    v.locator("button[data-cmd=close]").click(); pg.locator("#gx-host #fab").click()
    v = pg.frame_locator("#gx-host iframe"); v.locator(".hero:has-text('Arsenal')").wait_for()
    assert v.locator("[data-grid]").evaluate("g => [...g.querySelectorAll('.fut')].map(f => f.dataset.id)") == after
    v.locator("button[data-order=score]").click()
    print(f"ok  order: game order puts {n_rep} swapped-in cards in the replaced cards' slots; drag moved a card; custom order kept after reopening")
    assert v.locator(".note.scan").count() == 0, "the rest count as not first-owner this session"
    v.locator("button[data-cmd=close]").click(); pg.locator("#gx-host #fab").click()
    v = pg.frame_locator("#gx-host iframe")
    v.locator(".hero:has-text('Arsenal')").wait_for()
    assert v.locator(".note.scan").count() == 0
    print(f"ok  same session: the {n_unknown - 2} unticked cards stay 'not first-owner' (no banner, even after reopening)")
    # New session (new tab): unticked cards are unknown again, first-owner marks are kept.
    p2 = ctx.new_page(); p2.route("https://www.ea.com/**", route); p2.goto(BASE); p2.wait_for_timeout(600)
    p2.locator("#gx-host #fab").click()
    v2 = p2.frame_locator("#gx-host iframe")
    v2.locator(".hero:has-text('Arsenal')").wait_for()
    rb = v2.locator(".note.scan")
    assert rb.count() == 1 and f"{n_unknown - 2} eligible card" in rb.inner_text(), rb.all_inner_texts()
    v2.locator("button[data-act=confirm]").click()
    listed = [e.get_attribute("data-pick") for e in v2.locator("#gx-modal .pk").element_handles()]
    assert len(listed) == min(60, n_unknown - 2) and not set(first_ids) & set(listed)
    p2.close()
    print(f"ok  next session: the {n_unknown - 2} unticked cards are unknown again; the 2 first-owner cards are never asked again")

    # A first-owner copy seen in the Web App (owners = 1) resolves an unknown card on its own.
    flip = listed[0]
    pg.evaluate("""async id => { window.__gxQueue.push({ owned: true, raw: { id: 99001, resourceId: +id, itemType: 'player', rating: 87, teamid: 1,
      leagueId: 13, nation: 14, rareflag: 1, owners: 1, gradingScore: 5500, preferredPosition: 'ST', skillmoves: 3, weakfootabilitytypecode: 3 } });
      window.dispatchEvent(new CustomEvent('gx-items')); }""", flip)
    for _ in range(40):
        c = pg.evaluate("id => GxHistory.all().then(a => a.find(c => c.id === id))", flip)
        if c["firstOwner"] and c.get("foKnown"): break
        pg.wait_for_timeout(250)
    assert c["firstOwner"] and c.get("foKnown"), c
    print("ok  a first-owner copy seen in the Web App resolves an unknown card automatically")
    pg.wait_for_timeout(1000)  # let the viewer refresh with that card before clicking on

    # Cards tab: an unknown card can be marked first-owner by hand, and unmarked again (back to unknown).
    v.locator("[data-go=cards]").first.click()
    btn = v.locator("button[data-fo]:has-text('this session')").first
    cid = btn.get_attribute("data-fo")
    btn.click()
    assert v.locator(f"button[data-fo='{cid}']").inner_text() == "1st owner"
    v.locator(f"button[data-fo='{cid}']").click()
    t2 = v.locator(f"button[data-fo='{cid}']").inner_text(); assert t2 == "1st owner?", t2
    pg.wait_for_timeout(400)
    ov = pg.evaluate("id => GxHistory.all().then(a => (a.find(c => c.id === id).override || {}))", cid)
    assert "firstOwner" not in ov, ov
    print("ok  Cards tab: 'Not 1st owner (this session)' -> '1st owner' -> back to '1st owner?' (nothing saved)")
    v.locator("[data-go=home]").first.click()
    v.locator(".tile.cat:has-text('Premier League / Barclays WSL')").click()
    v.locator(".tile.set:has-text('Arsenal')").first.click()
    v.locator(".hero:has-text('Arsenal')").wait_for()

    # Cheapest way to a grade: prices through the (fake) FUTNEXT relay, then two plans.
    assert v.locator(".buy").count() == 1, "set page offers the cheapest-way panel"
    want = v.locator(".gsel button.on").inner_text()
    v.locator("button[data-act=cheap]").click()
    v.locator(".plan").first.wait_for(timeout=30000)
    calls = pg.evaluate("window.__fnCalls")
    assert calls and all(len(re.search(r"ids=([^&]+)", c).group(1).split("_")) <= 50 for c in calls), calls[:2]
    assert all("platform=ps" in c for c in calls)
    plan = v.locator(".plan").first.inner_text()
    assert "Most coins at once" in plan and "coins" in plan, plan
    nbuy = v.locator(".plan").first.locator(":scope > .grid .pill.price").count()
    assert nbuy >= 1
    grade_line = v.locator(".plan").first.locator(".stat").nth(3).inner_text()
    assert want in grade_line or "S" in grade_line, (want, grade_line)
    v.locator(".buy").screenshot(path=str(ROOT / "test" / "shot_cheapest.png"))
    n_calls = len(calls)
    v.locator("button[data-act=cheap]").click()
    v.locator(".plan").first.wait_for(timeout=30000)
    assert len(pg.evaluate("window.__fnCalls")) == n_calls, "prices are cached for an hour"
    print(f"ok  cheapest to grade {want}: {n_calls} FUTNEXT price requests (<= 50 cards each), {nbuy} cards to buy; second run uses cached prices")

    # Download the viewer and open it as a plain file (no Web App, no EA).
    v.locator("button[data-menu]").click()
    with pg.expect_download() as d:
        v.locator("button[data-cmd=download]").click()
    assert d.value.suggested_filename.startswith("FC27 Gallery") and d.value.suggested_filename.endswith(".html"), d.value.suggested_filename
    path = "/tmp/" + d.value.suggested_filename
    d.value.save_as(path)
    off = ctx.new_page()
    off.on("pageerror", lambda e: errors.append("offline: " + str(e)))
    off.set_viewport_size({"width": 390, "height": 844})
    off.goto(pathlib.Path(path).as_uri())
    off.locator(".tile.cat").first.wait_for()
    assert "Saved" in off.locator("header").inner_text()
    off.locator(".tile.cat:has-text('Premier League / Barclays WSL')").click()
    off.locator(".tile.set:has-text('Arsenal')").first.click()
    off.locator(".hero:has-text('Arsenal')").wait_for()
    assert off.locator(".fut").count() == 20
    off.screenshot(path=str(ROOT / "test" / "shot_v_offline_phone.png"))
    off.locator("button[data-act=cheap]").click()
    off.locator(".plan").first.wait_for(timeout=30000)
    print("ok  downloaded file: cheapest plan works offline from the prices saved with it")
    print(f"ok  downloaded file ({os.path.getsize(path)//1024} KB) works on its own: browse + solve, phone-sized")
    off.close()

    # Logged out of the Web App: the viewer still opens from saved history.
    v.locator("button[data-cmd=close]").click()
    pg.goto(BASE + "?loggedout=1")
    pg.wait_for_timeout(600)
    pg.locator("#gx-host #fab").click()
    v = pg.frame_locator("#gx-host iframe")
    v.locator(".hero:has-text('Arsenal')").wait_for()  # reopens where you left off
    assert v.locator(".fut").count() == 20 and "Club" in v.locator(".cards").inner_text()
    v.locator("a[data-go=home]").first.click()
    v.locator(".tile.cat").first.wait_for()
    assert "MMusa" in v.locator("header").inner_text()
    print("ok  logged out: viewer reopens where you left off, from saved history with names")

    # Share code: copy first-owner marks from this computer.
    pg.goto(BASE); pg.wait_for_timeout(800)
    marked = pg.evaluate("GxHistory.all().then(a => a.filter(c => c.override && c.override.firstOwner === true).map(c => c.id))")
    assert marked, "earlier steps marked some first owners by hand"
    pg.locator("#gx-host #fab").click()
    v = pg.frame_locator("#gx-host iframe")
    v.locator("button[data-go=cards]").click()
    v.locator("button[data-act=sharecode]").click()
    code = v.locator("#gx-code").input_value()
    assert code.startswith("GX1:100:"), code
    v.locator("button[data-act=sharecopy]").click()
    v.locator("button[data-act=sharecopy]:has-text('Copied')").wait_for()
    v.locator("button[data-act=mclose]").first.click()
    print(f"ok  share code for account 100 holds {len(code.split(':')[2].split(','))} first-owner cards")

    def api_route_phone(r):
        cors = {"Access-Control-Allow-Origin": "*"}
        if r.request.method == "OPTIONS":
            return r.fulfill(status=204, headers={**cors, "Access-Control-Allow-Headers": "Authorization, Accept", "Access-Control-Allow-Methods": "GET"})
        if (r.request.headers.get("authorization") or "") != "Bearer test-token": return r.fulfill(status=404, json={"message": "Not Found"}, headers=cors)
        u = r.request.url.split("?")[0]
        if u.endswith("dist/gx.js"): return r.fulfill(body=GX.replace("\n", "\nwindow.__gxFrom = 'api';\n", 1), content_type="text/plain", headers=cors)
        if u.endswith("glpk.wasm"): return r.fulfill(body=(ROOT / "vendor/glpk/glpk.wasm").read_bytes(), content_type="application/octet-stream", headers=cors)
        return r.fulfill(json=hosted, headers=cors)
    # A phone: no extension, just the bookmark tapped on the Web App (with a strict script policy).
    def bare_route(r):
        u = r.request.url
        if "/fut/items/images/" in u: return route(r)
        if "/ut/game/" in u: return route(r)
        return r.fulfill(body=BARE, content_type="text/html", headers={"Content-Security-Policy": "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'"})
    def raw_route(r):
        if "dist/gx.js" in r.request.url: return r.fulfill(body=GX, content_type="text/plain", headers={"Access-Control-Allow-Origin": "*"})
        return r.fulfill(json=hosted, headers={"Access-Control-Allow-Origin": "*"})
    phone = b.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, accept_downloads=True)
    phone.route("https://raw.githubusercontent.com/**", raw_route)
    ph = phone.new_page()
    ph.on("pageerror", lambda e: errors.append("phone: " + str(e)))
    ph.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and errors.append("phone: " + m.text))
    ph.route("https://www.ea.com/**", bare_route)
    ph.goto(BASE + "?nofutnext=1"); ph.wait_for_timeout(300)
    assert ph.evaluate("typeof window.GalleryViewer") == "undefined"
    ph.evaluate(BOOKMARK)
    pv = ph.frame_locator("#gx-host iframe")
    pv.locator("button[data-cmd=syncGallery]").first.wait_for()  # opens straight away
    assert "MMusa" in pv.locator("header").inner_text()
    pv.locator("button[data-cmd=syncGallery]").first.click()
    pv.locator(".status:has-text('Gallery history synced')").wait_for(timeout=60000)
    ph.screenshot(path=str(ROOT / "test" / "shot_phone_bookmark.png"))
    ph.evaluate(BOOKMARK)  # tapping again just reopens it
    assert ph.evaluate("document.querySelectorAll('#gx-host').length") == 1
    print("ok  phone bookmark: loads the optimizer into the Web App, opens the Gallery, syncs; second tap reopens")

    # Phone userscript (Userscripts in Safari / Tampermonkey): runs as the page starts and loads the build itself.
    us = phone.new_page()
    us.on("pageerror", lambda e: errors.append("userscript: " + str(e)))
    us.route("https://www.ea.com/**", bare_route)
    us.add_init_script(script=(ROOT / "dist" / "fc27-optimizer.user.js").read_text())
    us.goto(BASE + "?nofutnext=1")
    us.locator("#gx-host").wait_for(state="attached", timeout=15000)
    us.wait_for_timeout(1200)
    assert us.evaluate("!!window.GallerySBC && !!window.GalleryViewer") and us.evaluate("document.querySelectorAll('#gx-host').length") == 1
    assert not us.evaluate("document.querySelector('#gx-host').shadowRoot.querySelector('.ov').classList.contains('open')")  # waits for a tap
    us.close()
    print("ok  phone userscript: loads the optimizer from GitHub when the Web App opens (Gallery and SBC solver), without popping the Gallery open")

    pv.locator("button[data-go=cards]").click()
    pv.locator("button[data-act=addcode]").click()
    pv.locator("#gx-paste").fill("hello")
    pv.locator("button[data-act=addsave]").click()
    pv.locator(".err:has-text('share code')").wait_for()
    pv.locator("#gx-paste").fill(code)
    pv.locator("button[data-act=addsave]").click()
    pv.locator(".status:has-text('from your other device')").wait_for()
    got = ph.evaluate("GxHistory.all().then(a => a.filter(c => c.override && c.override.firstOwner === true).map(c => c.id))")
    pending = ph.evaluate("JSON.parse(localStorage.getItem('gx-fo-pending-v1:100') || '{}').ids || []")
    assert set(marked) <= set(got) | set(pending), (marked, pending)
    later = [x for x in marked if x not in got]
    assert later, "test expects one marked card the phone hasn't seen"
    ph.screenshot(path=str(ROOT / "test" / "shot_phone_cards.png"))
    # The phone sees that card later (e.g. a pack): the shared mark is applied then.
    ph.evaluate("""async () => { await new Promise(res => { const x = new XMLHttpRequest(); x.open('GET', '/ut/game/fc27/purchased/items'); x.onload = res; x.send(); }); await fetch('/ut/game/fc27/transfermarket?type=player'); }""")
    ph.wait_for_timeout(1200)
    got2 = ph.evaluate("GxHistory.all().then(a => a.filter(c => (c.override && c.override.firstOwner === true) || c.firstOwner).map(c => c.id))")
    assert set(later) <= set(got2), (later, got2)
    print(f"ok  phone: share code added; {len(marked) - len(later)} marks applied now, {len(later)} applied once the phone saw that card")

    # No FUTNEXT on the phone: the panel says where prices come from.
    pv.locator("button[data-go=home]").click()
    pv.locator(".tile.cat:has-text('Premier League / Barclays WSL')").click()
    pv.locator(".tile.set:has-text('Liverpool')").first.click()
    pv.locator(".hero").wait_for()
    if pv.locator("button[data-act=cheap]").count():
        pv.locator("button[data-act=cheap]").click()
        pv.locator(".buy .err:has-text('FUTNEXT')").wait_for(timeout=15000)
        print("ok  phone without FUTNEXT: the panel explains that prices come from FUTNEXT")
    pv.locator("button[data-go=cards]").click()

    # Back button: always one level up, back to where you'd scrolled.
    assert pv.locator("button.back").count() == 1
    pv.locator("button.back").click()
    pv.locator(".tile.cat").first.wait_for()
    assert pv.locator("button.back").count() == 0
    pv.locator(".tile.cat:has-text('Premier League / Barclays WSL')").click()
    pv.locator(".tile.set").first.wait_for()
    last = pv.locator(".tile.set").last
    last.scroll_into_view_if_needed()
    y0 = pv.locator("main").evaluate("m => m.scrollTop")
    name = last.locator(".nm, h3, b").first.inner_text() if last.locator(".nm, h3, b").count() else ""
    last.click()
    pv.locator(".hero").wait_for()
    pv.locator("button.back").click()
    pv.locator(".tile.set").last.wait_for()
    assert "Premier League" in pv.locator("header").inner_text()
    y1 = pv.locator("main").evaluate("m => m.scrollTop")
    assert y0 > 1000 and abs(y1 - y0) < 5, (y0, y1)
    pv.locator("button.back").click()
    pv.locator(".tile.cat").first.wait_for()
    ph.screenshot(path=str(ROOT / "test" / "shot_phone_back.png"))
    print("ok  back button: set -> its category (scroll kept) -> home; cards -> home")

    # A different FC account on the phone: separate cards, and the code is refused.
    ph.goto(BASE + "?acct=2"); ph.wait_for_timeout(300)
    ph.evaluate(BOOKMARK)
    pv = ph.frame_locator("#gx-host iframe")
    pv.locator(".chip.acct:has-text('OtherGuy')").wait_for()
    assert ph.evaluate("GxHistory.all().then(a => a.length)") == 0
    pv.locator("button[data-go=cards]").click()
    pv.locator("button[data-act=addcode]").click()
    pv.locator("#gx-paste").fill(code)
    pv.locator("button[data-act=addsave]").click()
    pv.locator(".err:has-text('different FC account')").wait_for()
    print("ok  second account: its own empty history; the first account's code is refused")

    # Logged out after using both: shows the last account, and can switch to the other.
    ph.goto(BASE + "?loggedout=1"); ph.wait_for_timeout(300)
    ph.evaluate(BOOKMARK)
    pv = ph.frame_locator("#gx-host iframe")
    pv.locator(".chip.acct:has-text('OtherGuy')").wait_for()
    pv.locator("button[data-menu]").click()
    pv.locator("button[data-cmd=account]:has-text('Show MMusa')").click()
    pv.locator(".chip.acct:has-text('MMusa')").wait_for()
    pv.locator("button[data-go=cards]").click()
    pv.locator("text=cards in your Gallery history").wait_for()
    assert pv.locator(".fut, .pk, button[data-fo]").count() > 50
    print("ok  logged out: last account shown; menu switches to the other account's saved cards")
    # The userscript with a token pasted in, against a private repo (public links 404)
    pr = phone.new_page()
    pr.on("pageerror", lambda e: errors.append("userscript+token: " + str(e)))
    pr.route("https://www.ea.com/**", bare_route)
    pr.route("https://raw.githubusercontent.com/**", lambda r: r.fulfill(status=404, body="404: Not Found", headers={"Access-Control-Allow-Origin": "*"}))
    pr.route("https://api.github.com/**", api_route_phone)
    pr.add_init_script(script=(ROOT / "dist" / "fc27-optimizer.user.js").read_text().replace('var GX_TOKEN = "";', 'var GX_TOKEN = "test-token";'))
    pr.goto(BASE + "?nofutnext=1")
    pr.locator("#gx-host").wait_for(state="attached", timeout=15000)
    assert pr.evaluate("window.__gxFrom") == "api"
    assert pr.evaluate("window.__gxRepoFetch('catalog/catalog.json', 'json').then(j => !!j)")
    assert pr.evaluate("window.__gxRepoFetch('vendor/glpk/glpk.wasm', 'buffer').then(b => b.byteLength)") > 100000
    print("ok  phone userscript with a token: loads from the private repo, and fetches the solver engine and catalog with it")
    phone.close()
    b.close()

    # The packaged extension: its loader takes the latest build from GitHub, else its own copy.
    import tempfile, hashlib
    ext_id = "".join("abcdefghijklmnop"[int(c, 16)] for c in hashlib.sha256(str(ROOT.resolve()).encode()).hexdigest()[:32])
    def api_route(r):  # GitHub's API for the private repo: answers only with the right token
        if r.request.method == "OPTIONS":
            return r.fulfill(status=204, headers={"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Authorization, Accept", "Access-Control-Allow-Methods": "GET"})
        cors = {"Access-Control-Allow-Origin": "*"}
        if (r.request.headers.get("authorization") or "") != "Bearer test-token": return r.fulfill(status=404, json={"message": "Not Found"}, headers=cors)
        u = r.request.url.split("?")[0]
        api_hits.append(u.split("/contents/")[-1])
        if u.endswith("dist/gx.js"): return r.fulfill(body=GX.replace("\n", "\nwindow.__gxFrom = 'api';\n", 1), content_type="text/plain", headers=cors)
        if u.endswith("glpk.wasm"): return r.fulfill(body=(ROOT / "vendor/glpk/glpk.wasm").read_bytes(), content_type="application/octet-stream", headers=cors)
        if u.endswith("manifest.json"): return r.fulfill(body=(ROOT / "manifest.json").read_text(), content_type="text/plain", headers=cors)
        return r.fulfill(json=hosted, headers=cors)
    api_hits = []
    for mode in ("token", "public", "offline"):
        online = mode != "offline"
        ext = p.chromium.launch_persistent_context(tempfile.mkdtemp(), executable_path="/usr/bin/google-chrome", headless=False,
            args=["--headless=new", "--no-sandbox", f"--disable-extensions-except={ROOT}", f"--load-extension={ROOT}"], viewport={"width": 1280, "height": 800})
        def ext_raw(r, *_, online=online, mode=mode):
            if mode == "token": return r.fulfill(status=404, body="404: Not Found", headers={"Access-Control-Allow-Origin": "*"})  # the repo is private
            if "glpk.wasm" in r.request.url:
                return r.fulfill(body=(ROOT / "vendor/glpk/glpk.wasm").read_bytes(), content_type="application/octet-stream", headers={"Access-Control-Allow-Origin": "*"})
            if "dist/gx.js" in r.request.url:
                if not online: return r.abort()
                return r.fulfill(body=GX.replace("\n", "\nwindow.__gxFrom = 'github';\n", 1), content_type="text/plain", headers={"Access-Control-Allow-Origin": "*"})
            return r.fulfill(json=hosted, headers={"Access-Control-Allow-Origin": "*"})
        ext.route("https://raw.githubusercontent.com/**", ext_raw)
        ext.route("https://api.github.com/**", api_route)
        if mode == "token":
            pop = ext.new_page(); pop.goto(f"chrome-extension://{ext_id}/src/popup.html")
            pop.fill("#tok", "wrong-token"); pop.click("#save"); pop.locator("#msg.bad").wait_for(timeout=10000)
            pop.fill("#tok", "test-token"); pop.click("#save"); pop.locator("#msg.ok", has_text="Saved").wait_for(timeout=10000)
            assert pop.evaluate("chrome.storage.local.get('gxToken').then(x => x.gxToken)") == "test-token"
            pop.close()
        xp = ext.new_page()
        xp.on("pageerror", lambda e: errors.append("extension: " + str(e)))
        xp.route("https://www.ea.com/**", bare_route)
        xp.goto(BASE)
        xp.locator("#gx-host").wait_for(state="attached", timeout=15000)
        got_from = xp.evaluate("window.__gxFrom || 'built-in'"); assert got_from == {"token": "api", "public": "github", "offline": "built-in"}[mode], (mode, got_from)
        assert xp.evaluate("typeof window.__gxToken") == "undefined"  # the token never enters the page
        assert xp.locator("#gx-host iframe").count() == 0  # doesn't open by itself on a normal visit
        xp.evaluate("""async () => { await new Promise(res => { const x = new XMLHttpRequest(); x.open('GET', '/ut/game/fc27/purchased/items'); x.onload = res; x.send(); }); }""")
        xp.wait_for_timeout(1200)
        assert xp.evaluate("GxHistory.all().then(a => a.length)") == 12, "hook captures once (not twice)"
        xp.locator("#gx-host #fab").click()
        xp.frame_locator("#gx-host iframe").locator("button[data-cmd=syncGallery]").first.wait_for()
        print(f"ok  extension: loads the {({'token': 'latest build from the private repo with the token saved in its popup (a wrong token is refused there)', 'public': 'latest build from GitHub', 'offline': 'built-in copy (GitHub unreachable)'})[mode]}; captures packs; Gallery opens on click")
        if mode == "token":
            # SBC solver on a stand-in challenge (shapes as the FUTNEXT enhancer uses them).
            xp.evaluate("document.querySelector('#gx-host').shadowRoot.querySelector('.ov').style.display='none'")  # close the Gallery
            xp.evaluate(SBC_MOCK)
            xp.wait_for_timeout(1600)  # the solver hooks the SBC panel within a second
            xp.evaluate("window.__p1 = new UTSBCSquadDetailPanelView(); window.__p1.render(window.__ch)")
            sb = xp.locator("#gx-sbc-host")
            sb.locator(".fab:not([hidden])").wait_for()
            sb.locator(".fab").click()
            sb.locator(".req").first.wait_for()
            assert sb.locator(".req").count() == 3 and sb.locator(".req.skip").count() == 0
            sb.locator("[data-f=seconds]").fill("4"); sb.locator("[data-f=seconds]").dispatch_event("change")
            sb.locator("button[data-a=solve]").click()
            try: sb.locator("text=Solution").wait_for(timeout=60000)
            except Exception:
                xp.screenshot(path=str(ROOT / "test" / "shot_sbc_fail.png")); print("debug", sb.locator(".card").inner_text()); raise
            rows = sb.locator("table tr").count() - 1
            msg = sb.locator(".row .mut.small").first.inner_text()
            stats = sb.locator(".stats").inner_text()
            assert rows == 11 and "no optimiser" not in msg and xp.evaluate("window.__gxGlpkOk === true"), (rows, msg)
            xp.screenshot(path=str(ROOT / "test" / "shot_sbc.png"))
            sb.locator("button[data-a=fill]").click()
            sb.locator("text=Placed").wait_for(timeout=20000)
            saved = xp.evaluate("window.__saved")
            assert len([x for x in saved if x]) == 11 and not xp.evaluate("window.__submitted"), saved
            club_ids = set(xp.evaluate("window.__clubIds"))
            assert all(str(x) in club_ids for x in saved if x)
            print(f"ok  SBC solver: requirements read, GLPK ran in the page (wasm from GitHub), {rows} players placed (all from the club), nothing submitted; " + stats.replace(chr(10), " "))
            # Buy fallback: nobody in the club is from nation 999, so the solver must suggest a card to buy.
            xp.evaluate("""() => {
              const api = window.__gxApi;
              const base = { rating: 60, club: 1, league: 13, rareflag: 1, positions: ['ST', 'CB', 'GK'] };
              api.marketCards = async () => [Object.assign({}, base, { id: '880001', defId: 880001, playerId: 1, name: 'Buy Me', nation: 999 }),
                                             Object.assign({}, base, { id: '880002', defId: 880002, playerId: 2, name: 'Pricey', nation: 999, rating: 61 })];
              api.futnextHere = async () => true;
              api.getPrices = async ids => ({ prices: { 880001: 400, 880002: 2500 }, asked: ids.length, failed: 0 });
              window.__listings = { 880001: [600, 350, 450, 400], 880002: [2500, 2500, 2600] }; window.__searches = [];
              const r = window.__ch.eligibilityRequirements[2];
              r.kvPairs = { _collection: { 10: [999] } }; r.buildString = () => 'Nation 999: Min. 1 Player';
            }""")
            sb.locator("button[data-a=close]").click(); sb.locator(".fab").click()
            sb.locator("button[data-a=solve]").click()
            sb.locator("text=Solution").wait_for(timeout=60000)
            body = sb.locator(".card").inner_text()
            # FUTNEXT says 400, but only 2 are listed at 400 or less: the price that counts is 450 (3 listed).
            assert "Buy Me" in body and "to buy \u00b7 450" in body and "market \u2713" in body and "Pricey" not in body, body[-700:]
            srch = xp.evaluate("window.__searches")
            assert [880001, 400] in srch and all(d != 880002 for d, _ in srch), srch
            sb.locator("button[data-a=fill]").click()
            sb.locator("text=Placed").wait_for(timeout=20000)
            assert 880001 in xp.evaluate("window.__saved")
            assert not xp.evaluate("window.__bought") and not xp.evaluate("window.__submitted")
            print(f"ok  SBC solver: when the club can't meet a rule, it suggests the cheapest card to buy and checks it on the market (FUTNEXT 400, but 3 listed only up to 450, in {len(srch)} searches); placed as a placeholder; nothing bought or submitted")
            # Work Area SBC: cards (OVR 70+) whose points reach 5,000, with 1,000 already submitted.
            xp.evaluate("""() => {
              window.__ch2 = { id: 88, name: "Points SBC", scoreRequirement: 5000, submittedScore: 1000,
                eligibilityRequirements: [{ scope: 0, count: -1, kvPairs: { _collection: { 40: [70], 41: [1] } }, buildString: () => 'OVR Min: 70' }] };
              const sel = new Set();
              const vm = { _itemEntityMap: new Map(), _itemScoreMap: new Map(), _itemTabMap: new Map(), _tabStates: new Map([['club', {}], ['storage', {}]]),
                getChallenge: () => window.__ch2, getSelectionLimit: () => 30, clearSelection: () => sel.clear(),
                selectItem: it => { if (sel.size >= 30) return false; sel.add(it.id); return true; },
                getSelectedScore: () => [...sel].reduce((t, id) => t + (vm._itemScoreMap.get(id) || 0), 0), _recalculateSelectedScore() {} };
              window.__vm = vm; window.__sel = sel;
              window.UTOneClickSBCWorkAreaViewController = function () {};
              const P = UTOneClickSBCWorkAreaViewController.prototype;
              P.viewDidAppear = function () {}; P.viewWillDisappear = function () {}; P.getViewModel = () => vm;
            }""")
            xp.wait_for_timeout(1600)
            sb.locator("button[data-a=close]").click()
            xp.evaluate("window.__wa = new UTOneClickSBCWorkAreaViewController(); window.__wa.viewDidAppear()")
            sb.locator(".fab").click()
            assert "4,000" not in sb.locator(".card").inner_text() and "5,000 points (1,000 already submitted)" in sb.locator(".card").inner_text()
            sb.locator("button[data-a=solve]").click()
            sb.locator("text=Solution").wait_for(timeout=60000)
            wtxt = sb.locator(".card").inner_text()
            sb.locator("button[data-a=fill]").click()
            sb.locator("text=/^Selected \\d+ cards/").wait_for(timeout=10000)
            got = xp.evaluate("""() => { const vm = window.__vm, ids = [...window.__sel];
              return { n: ids.length, pts: vm.getSelectedScore(), minOvr: Math.min(...ids.map(id => vm._itemEntityMap.get(id).rating)) }; }""")
            assert got["pts"] >= 4000 and got["minOvr"] >= 70 and 0 < got["n"] <= 30, got
            assert not xp.evaluate("window.__submitted") and not xp.evaluate("window.__bought")
            print(f"ok  SBC solver, Work Area: {got['n']} cards (all OVR 70+) selected for {got['pts']:,} of the 4,000 points still needed; nothing submitted")
            # Rating combinations: mixes of ratings that reach the points, cheapest first; picking one fills in the cards.
            xp.evaluate("""() => {
              const api = window.__gxApi, mk = (id, r, score) => ({ id: String(id), defId: id, playerId: id, name: 'Fodder' + r + '_' + id, rating: r, rareflag: 1, score, club: 1, league: 13, nation: 14, positions: ['ST'] });
              api.marketCards = async () => [mk(770001, 86, 2500), mk(770002, 86, 2500), mk(770003, 84, 900), mk(770004, 84, 900), mk(770005, 85, 1500)];
              api.futnextHere = async () => true;
              api.getPrices = async ids => ({ prices: { 770001: 9000, 770002: 7000, 770003: 1000, 770004: 1200, 770005: 3000 }, asked: ids.length, failed: 0 });
              window.__listings = { 770002: [6900, 7000, 7000, 7100], 770003: [950, 1000, 1000] };
              window.__ch2.submittedScore = 0; window.__ch2.scoreRequirement = 4000;
              const f = JSON.parse(localStorage.getItem('gx-sbc-filters-v1') || '{}'); f.untradeableOnly = true; f.minRating = 84; f.maxRating = 86; localStorage.setItem('gx-sbc-filters-v1', JSON.stringify(f));
            }""")
            sb.locator("button[data-a=close]").click(); sb.locator(".fab").click()
            sb.locator("button[data-a=combos]").click()
            sb.locator("text=Rating combinations").nth(1).wait_for(timeout=30000)
            ctext = sb.locator(".card").inner_text()
            first = sb.locator("table tr").nth(1).inner_text()
            xp.evaluate("() => { const f = JSON.parse(localStorage.getItem('gx-sbc-filters-v1')); f.untradeableOnly = false; localStorage.setItem('gx-sbc-filters-v1', JSON.stringify(f)); }")
            sb.locator("button[data-a=combos]").click()
            xp.wait_for_timeout(300); sb.locator("button[data-a=combos]:not([disabled])").wait_for(timeout=30000)
            rows = [sb.locator("table tr").nth(i).inner_text().replace(chr(9), " | ") for i in range(1, sb.locator("table tr").count())]
            # Fodder: 84 = 1,000 (900 pts), 85 = 3,000 (1,500 pts), 86 = 7,000 (2,500 pts); 4,000 pts needed.
            # Cheapest by fodder value: 5x84 (5,000), then 85 + 3x84 (6,000), then 2x85 + 2x84 (8,000) ...
            assert rows[0].startswith("5\u00d784 |") and "| 5,000 |" in rows[0] and rows[1].startswith("85 + 3\u00d784 |"), rows[:3]
            # 2x85 + 2x84 is beaten outright by 85 + 3x84 (same card count, each card no more valuable): not listed.
            assert not any(r.startswith("2\u00d785 + 2\u00d784 |") for r in rows), rows
            sb.locator("button[data-combo]").first.click()
            sb.locator("text=Your mix").wait_for(timeout=30000)
            mix = sb.locator(".card").inner_text()
            print(f"ok  SBC solver, rating combinations: {len(rows)} mixes ranked by fodder value even when the cards are untradeable, beaten mixes dropped ({rows[0].split(' |')[0]} first, then {rows[1].split(' |')[0]}); picking one fills in the cards")
            # Phone layout: only the squad view shows the challenge; the button must follow it, and survive
            # the requirements panel opening and closing on top.
            xp.evaluate("window.__wa.viewWillDisappear(); window.__p1.destroyGeneratedElements()")
            fab = sb.locator(".fab")
            assert fab.is_hidden()
            xp.evaluate("window.__ov = new UTSBCSquadOverviewView(); window.__ov.updateChallenge(window.__ch)")
            fab.wait_for(state="visible", timeout=3000)
            xp.evaluate("const p = new UTSBCSquadDetailPanelView(); p.render(window.__ch); p.destroyGeneratedElements()")
            assert fab.is_visible()
            fab.click()
            assert "Paris" in sb.locator(".card").inner_text() or "Nation 999" in sb.locator(".card").inner_text()
            sb.locator("button[data-a=close]").click()
            xp.evaluate("window.__ov.destroyGeneratedElements()")
            fab.wait_for(state="hidden", timeout=3000)
            print("ok  SBC solver on a phone layout: the button follows the squad view alone, stays while the requirements panel opens and closes, and goes when you leave")
            # Daily Gold Upgrade-style brick challenge: 5 silvers + 5 bronzes, one slot blocked. With free
            # untradeables everywhere, it must use the lowest-rated ones (cheapest fodder), keeping better cards.
            xp.evaluate("""() => {
              window.__ch.squad.slots[0].isBrick = () => true;
              const q = (count, tier, text) => ({ scope: 0, count, kvPairs: { _collection: { 17: [tier] } }, buildString: () => text });
              window.__ch.eligibilityRequirements = [q(5, 2, 'Silver: Min. 5 Players'), q(5, 1, 'Bronze: Min. 5 Players')];
              const f = JSON.parse(localStorage.getItem('gx-sbc-filters-v1') || '{}');
              Object.assign(f, { untradeableOnly: true, minRating: 40, maxRating: 99, specials: false, buyIfNeeded: false, excluded: [] });
              localStorage.setItem('gx-sbc-filters-v1', JSON.stringify(f));
              window.__ov.updateChallenge(window.__ch);
            }""")
            fab.wait_for(state="visible", timeout=3000)
            fab.click()
            sb.locator("button[data-a=solve]").click()
            sb.locator("text=Solution").wait_for(timeout=60000)
            got = [int(sb.locator("table tr").nth(i).locator("td").nth(2).inner_text()) for i in range(1, sb.locator("table tr").count())]
            pool = xp.evaluate("Object.values(window.__clubItems).filter(c => !c.tradeable && c.rareflag <= 1).map(c => c.rating)")
            tier = lambda r: 3 if r >= 75 else 2 if r >= 65 else 1
            want = sorted(r for r in pool if tier(r) == 2)[:5] + sorted(r for r in pool if tier(r) == 1)[:5]
            assert len(got) == 10 and sorted(got) == sorted(want), (sorted(got), sorted(want))
            sb.locator("button[data-a=close]").click()
            print(f"ok  SBC solver, brick challenge (5 silver + 5 bronze): uses the lowest-rated free cards {sorted(got)}, keeping better ones")
            # Repeat with squad builder: gold up to 83, ignore position, low to high, storage first; 10 open slots.
            xp.evaluate("""() => {
              const it = (id, rating, storage, tradeable, pid) => ({ id, definitionId: 300000 + (pid || id), databaseId: pid || id, rating, rareflag: 1, preferredPosition: 25, possiblePositions: [25],
                isTradeable: () => tradeable, getTier: () => 3, isPlayer: () => true, __storage: storage });
              const club = [], storage = [];
              let n = 1;
              for (let k = 0; k < 4; k++) storage.push(it(n++, 80, true, false));
              for (const [r, c] of [[75, 10], [76, 5], [79, 5], [82, 5], [84, 5]]) for (let k = 0; k < c; k++) club.push(it(n++, r, false, k % 2 === 0));
              club.push(it(n++, 75, false, false, 5));  // same player as card 5: never twice in one squad
              window.__rbItems = { club, storage };
              window.__gxApi.pageAll = async (fn, label) => (label === 'club' ? club : label === 'SBC storage' ? storage : []);
              const q = (count, key, v, text) => ({ scope: 0, count, kvPairs: { _collection: { [key]: [v] } }, buildString: () => text });
              window.__ch.eligibilityRequirements = [q(10, 17, 3, 'Gold: Min. 10 Players'), q(-1, 19, 77, 'Team Rating: Min. 77')];
              window.__ch.setId = 6;
              services.SBC.repository = { sets: { get: k => (String(k) === '6' ? { key: '6', value: window.__rbSet } : null) } };
              window.__rbSet = { repeatabilityMode: 'UNLIMITED', challengesCount: 1, getRepeatsRemaining: () => 0 };
              const f = JSON.parse(localStorage.getItem('gx-sbc-filters-v1') || '{}');
              Object.assign(f, { mode: 'repeat', untradeableOnly: false, minRating: 40, maxRating: 83, quality: [3], specials: false, storage: true, rbStorageFirst: true, rbIgnorePos: true, rbSort: 'asc', rbMaxRounds: 20, excluded: [] });
              localStorage.setItem('gx-sbc-filters-v1', JSON.stringify(f));
              window.__saved = null;
            }""")
            xp.evaluate("() => { const f = JSON.parse(localStorage.getItem('gx-sbc-filters-v1')); f.mode = 'cheap'; localStorage.setItem('gx-sbc-filters-v1', JSON.stringify(f)); }")
            fab.click()
            sb.locator("button[data-mode=repeat]").click()       # the tab at the top of the panel
            # Never use in SBCs: browse the club, search, tick storage card 1 (definitionId 300001)
            sb.locator("button[data-a=protect]").click()
            sb.locator("tr[data-pick='300001']").wait_for(timeout=10000)
            sb.locator("input[data-pf=min]").fill("84")
            assert sb.locator("tr[data-pick]").count() == 5 and sb.locator("input[data-pf=min]").evaluate("e => e === e.getRootNode().activeElement")  # only the 84s; the box keeps focus
            sb.locator("input[data-pf=min]").fill("")
            sb.locator("tr[data-pick='300001']").click()
            assert "1 ticked" in sb.locator(".plist").inner_text()
            sb.locator("input[data-pf=only]").check()
            assert sb.locator("tr[data-pick]").count() == 1
            sb.locator("button[data-a=pdone]").click()
            assert "Never used: 1" in sb.locator(".card").inner_text()
            sb.locator("button[data-a=solve]", has_text="Solve repeats").click()
            sb.locator("text=Repeat plan").wait_for(timeout=30000)
            def rplan():
                return xp.evaluate("""() => { const R = window.__gxSbcState().rep; return { rounds: R.rounds.map(r => ({ failed: r.failed || null, rating: window.GallerySBC.squadRating(r.squad.map(q => q.card)),
                  cards: r.squad.map(q => ({ id: q.card.id, r: q.card.rating, st: !!q.card.storage, pid: q.card.playerId })) })), stop: R.stop, left: R.left.text }; }""")
            R = rplan()
            good = [r for r in R["rounds"] if not r["failed"]]
            ids = [c["id"] for r in good for c in r["cards"]]
            assert len(good) >= 2 and len(ids) == len(set(ids)), R
            assert all(len(r["cards"]) == 10 and r["rating"] >= 77 for r in good), R          # every round reaches the squad rating
            assert all(c["r"] <= 83 for r in R["rounds"] for c in r["cards"]), R               # nothing above 83
            assert all(len({c["pid"] for c in r["cards"]}) == 10 for r in R["rounds"]), R      # never the same player twice
            assert [c["st"] for c in good[0]["cards"]].count(True) == 3, good[0]               # SBC storage used first (one storage card is never-use)
            assert "1" not in ids, ids                                                          # the never-use card is in no round
            assert R["left"] == "unlimited" and "Times you can complete it" in sb.locator(".card").inner_text()
            n_good = len(good)
            # Exclude a card: it is planned again without it
            # "never use" straight from a solution: that card is out of every round too
            nu = good[0]["cards"][0]
            nudef = xp.evaluate(f"window.__gxSbcState().rep.rounds[0].squad[0].card.definitionId")
            sb.locator(f"button[data-protect='{nudef}']").first.click()
            sb.locator("text=Repeat plan").wait_for(timeout=30000)
            xp.wait_for_timeout(300)
            assert nu["id"] not in [c["id"] for r in rplan()["rounds"] for c in r["cards"]]
            pk = xp.evaluate("'gx-sbc-protected-v1:' + services.User.getUser().getSelectedPersona().id")
            assert len(xp.evaluate(f"Object.keys(JSON.parse(localStorage.getItem('{pk}')))")) == 2
            # per account: another FC account sees its own (empty) list; back on this one, both are still there
            xp.evaluate("() => { window.__realUser = services.User.getUser; services.User.getUser = () => ({ getSelectedPersona: () => ({ id: 999, name: 'Other' }) }); }")
            sb.locator("button[data-a=protect]").click(); sb.locator(".plist").wait_for()
            assert "0 ticked" in sb.locator(".plist").inner_text()
            sb.locator("button[data-a=pdone]").click()
            xp.evaluate("() => { services.User.getUser = window.__realUser; }")
            sb.locator("button[data-a=protect]").click(); sb.locator(".plist").wait_for()
            assert "2 ticked" in sb.locator(".plist").inner_text()
            sb.locator("button[data-a=pdone]").click()
            first = rplan()["rounds"][0]["cards"][0]["id"]
            sb.locator(f"button[data-x='{first}']").first.click()
            sb.locator("text=Repeat plan").wait_for(timeout=30000)
            xp.wait_for_timeout(300)
            R2 = rplan()
            assert first not in [c["id"] for r in R2["rounds"] for c in r["cards"]], R2
            # EA allows only 1 more: one round
            xp.evaluate("window.__rbSet = { repeatabilityMode: 'REFRESH', challengesCount: 1, getRepeatsRemaining: () => 1 }")
            sb.locator("button[data-a=solve]").click()
            xp.wait_for_timeout(1500)
            R3 = rplan()
            assert len(R3["rounds"]) == 1 and R3["left"].startswith("1 more"), R3
            # Place round 1: fills the squad (slot 0 is blocked), never submits
            sb.locator("button[data-a=placeround]").click()
            sb.locator("text=Placed round 1").wait_for(timeout=10000)
            placed = [x for x in xp.evaluate("window.__saved") if x is not None]
            assert sorted(str(x) for x in placed) == sorted(c["id"] for c in R3["rounds"][0]["cards"]), (placed, R3)
            assert not xp.evaluate("window.__submitted")
            xp.evaluate(f"localStorage.removeItem('{pk}')")
            # Auto-submit, only after approval: 2 rounds allowed; each is placed, checked, then submitted
            xp.evaluate("""() => { window.__rbSet = { id: 6, repeatabilityMode: 'REFRESH', challengesCount: 1, getRepeatsRemaining: () => 2 };
              window.__gxSbcGapMs = 5; window.__subs = [];
              services.SBC.submitChallenge = (ch, set, x, chem) => { window.__subs.push({ ids: window.__saved.filter(v => v != null).map(String).sort(), set: set.id });
                return { observe(scope, cb) { setTimeout(() => cb({ unobserve() {} }, { success: true, status: 200 }), 5); } }; }; }""")
            sb.locator("button[data-a=solve]").click()
            sb.locator("button[data-a=asksubmit]").wait_for(timeout=30000)
            planned = [sorted(c["id"] for c in r["cards"]) for r in rplan()["rounds"] if not r["failed"]]
            assert len(planned) == 2, planned
            assert xp.evaluate("window.__subs.length") == 0
            sb.locator("button[data-a=asksubmit]").click()
            assert "Submit 2 rounds?" in sb.locator(".card").inner_text() and xp.evaluate("window.__subs.length") == 0   # nothing until approved
            sb.locator("button[data-a=nosubmit]").click()
            sb.locator("button[data-a=asksubmit]").click(); sb.locator("button[data-a=dosubmit]").click()
            sb.locator("text=Submitted 2 rounds").wait_for(timeout=20000)
            subs = xp.evaluate("window.__subs")
            assert [s["ids"] for s in subs] == planned and all(s["set"] == 6 for s in subs), (subs, planned)
            # A round EA's own check rejects is not submitted
            xp.evaluate("() => { window.__subs = []; window.__ch.isRequirementMet = () => false; }")
            sb.locator("button[data-a=solve]").click()
            sb.locator("button[data-a=asksubmit]").wait_for(timeout=30000)
            sb.locator("button[data-a=asksubmit]").click(); sb.locator("button[data-a=dosubmit]").click()
            sb.locator("text=Submitted 0 rounds").wait_for(timeout=20000)
            assert xp.evaluate("window.__subs.length") == 0
            xp.evaluate("() => { window.__ch.isRequirementMet = () => true; services.SBC.submitChallenge = () => { window.__submitted = true; throw new Error('must not submit'); }; }")
            xp.evaluate("() => { const f = JSON.parse(localStorage.getItem('gx-sbc-filters-v1')); f.mode = 'cheap'; f.excluded = []; localStorage.setItem('gx-sbc-filters-v1', JSON.stringify(f)); }")
            sb.locator("button[data-a=close]").click()
            # A rule that needs a special card (min. 1 TOTW), with special cards off
            xp.evaluate("""() => {
              const it = (id, rating, rf, tradeable = false) => ({ id, definitionId: 500000 + id, databaseId: id, rating, rareflag: rf, preferredPosition: 25, possiblePositions: [25], isTradeable: () => tradeable, getTier: () => 3, isPlayer: () => true });
              const club = []; for (let k = 0; k < 40; k++) club.push(it(k + 1, 75 + (k % 8), 1));
              club.push(it(101, 81, 3), it(102, 82, 3), it(103, 90, 3), it(104, 80, 19), it(105, 91, 19));
              window.__gxApi.pageAll = async (fn, label) => (label === 'club' ? club : []);
              const q = (count, key, v, text) => ({ scope: 0, count, kvPairs: { _collection: { [key]: [v] } }, buildString: () => text });
              window.__ch.eligibilityRequirements = [q(10, 17, 3, 'Gold: Min. 10 Players'), q(1, 18, 3, 'Team of the Week: Min. 1 Player'), q(-1, 19, 80, 'Team Rating: Min. 80')];
              window.__rbSet = { id: 6, repeatabilityMode: 'UNLIMITED', challengesCount: 1, getRepeatsRemaining: () => 0 };
              const f = JSON.parse(localStorage.getItem('gx-sbc-filters-v1')); Object.assign(f, { mode: 'repeat', specials: false, maxRating: 83, excluded: [], buyIfNeeded: false }); localStorage.setItem('gx-sbc-filters-v1', JSON.stringify(f));
              window.__setF = o => localStorage.setItem('gx-sbc-filters-v1', JSON.stringify(Object.assign(JSON.parse(localStorage.getItem('gx-sbc-filters-v1')), o)));
            }""")
            def solved():
                sb.locator("button[data-a=solve]").click(); [xp.wait_for_timeout(200) for _ in range(300) if xp.evaluate("window.__gxSbcState().busy")]; xp.wait_for_timeout(200)
            fab.click()
            solved()
            tr = xp.evaluate("window.__gxSbcState().rep.rounds.map(r => ({ failed: r.failed || null, rating: r.rating, sp: r.squad.filter(q => q.card.rareflag > 1).map(q => q.card.id) }))")
            assert [(r["failed"], r["sp"]) for r in tr] == [(None, ["101"]), (None, ["102"])] and all(r["rating"] >= 80 for r in tr), tr   # one TOTW a round, no other special, none above 83
            assert "needs 1 and you have 0 left" in xp.evaluate("window.__gxSbcState().rep.stop")
            # each card's FUTNEXT price in its row, untradeables included; loaded after the plan shows, in both tabs
            xp.evaluate("""() => { const api = window.__gxApi; window.__fnOld = [api.futnextHere, api.getPrices]; window.__fnAsk = [];
              api.futnextHere = async () => true;
              api.getPrices = ids => new Promise(res => { window.__fnAsk.push(ids); window.__fnGive = () => res({ prices: Object.fromEntries(ids.map(i => [i, i === '500101' ? 12500 : i === '500001' ? 0 : 700])), asked: 1, failed: 0 }); }); }""")
            solved()
            cell = sb.locator("td[data-fn='500101']").first
            assert cell.inner_text() == "\u2026" and len(xp.evaluate("window.__fnAsk")) == 1
            xp.evaluate("window.__fnGive()"); xp.wait_for_timeout(200)
            assert cell.inner_text() == "12,500", cell.inner_text()
            n_fn = xp.evaluate("window.__gxSbcState().rep.rounds.reduce((t, r) => t + r.squad.length, 0)")
            assert sb.locator("td[data-fn]").count() == n_fn and "\u2026" not in sb.locator("[data-fnsum]").first.inner_text()
            xp.evaluate("""() => { const p = window.__gxApi.getPrices; window.__gxApi.getPrices = async ids => ({ prices: Object.fromEntries(ids.map(i => [i, 700])), asked: 1, failed: 0 }); }""")
            xp.evaluate("window.__setF({ mode: 'cheap' })"); solved(); xp.wait_for_timeout(300)
            assert sb.locator("td[data-fn]").count() == 10 and sb.locator("td[data-fn]").first.inner_text() == "700" and sb.locator("[data-fnsum]").inner_text() == "7,000"
            # without FUTNEXT: dashes and a note, and the solve still works
            xp.evaluate("() => { window.__gxApi.futnextHere = async () => false; window.__setF({ mode: 'repeat' }); }"); solved(); xp.wait_for_timeout(300)
            assert sb.locator("td[data-fn]").first.inner_text() == "\u2013" and "isn't answering" in sb.locator(".card").inner_text()
            xp.evaluate("() => { [window.__gxApi.futnextHere, window.__gxApi.getPrices] = window.__fnOld; }")
            xp.evaluate("window.__setF({ maxRating: 80 })"); solved()
            stop_msg = xp.evaluate("window.__gxSbcState().rep.stop")
            assert "Team of the Week" in stop_msg and "3 rated above your maximum of 80" in stop_msg, stop_msg
            xp.evaluate("window.__setF({ mode: 'cheap' })"); solved()
            assert "3 rated above your maximum of 80" in xp.evaluate("window.__gxSbcState().result.reason"), xp.evaluate("window.__gxSbcState().result")
            xp.evaluate("window.__setF({ maxRating: 83 })"); solved()
            ch = xp.evaluate("(() => { const r = window.__gxSbcState().result; return r.ok ? r.squad.filter(q => q.card.rareflag > 1).map(q => q.card.rareflag) : r.reason; })()")
            assert ch == [3], ch
            # Two caps: the other cards stay at or under 80, the required TOTW may go up to 82 (lowest rated first, only one)
            capf = lambda js: xp.evaluate("window.__setF(" + js + ")")
            capf("{ mode: 'repeat', maxRating: 80, specials: false }")
            xp.evaluate("() => { window.__ch.eligibilityRequirements[2].kvPairs._collection[19] = [79]; }")
            sb.locator("button[data-a=close]").click(); fab.click()
            sb.locator("input[data-f=reqMax]").fill("82"); sb.locator("input[data-f=reqMax]").dispatch_event("change")
            two = "((sq) => [sq.filter(q => q.card.rareflag > 1).map(q => q.card.id), Math.max(...sq.filter(q => q.card.rareflag <= 1).map(q => q.card.rating))])"
            for sp_on in ("false", "true"):                       # with special cards off or on
                capf("{ mode: 'repeat', specials: " + sp_on + " }"); solved()
                rr = xp.evaluate("window.__gxSbcState().rep.rounds.filter(r => !r.failed).map(r => " + two + "(r.squad))")
                tot = [[i for i in ids if i in ("101", "102", "103")] for ids, _ in rr]
                assert tot == [["101"], ["102"]] and all(hi <= 80 for _, hi in rr), rr
            assert "needs 1 and you have 0 left" in xp.evaluate("window.__gxSbcState().rep.stop")
            capf("{ mode: 'cheap', specials: false }"); solved()
            r1 = xp.evaluate("(() => { const r = window.__gxSbcState().result; return r.ok ? " + two + "(r.squad) : r.reason; })()")
            assert r1[0] == ["101"] and r1[1] <= 80, r1
            capf("{ reqMax: 0 }"); solved()                       # blank: same maximum, and the message says what to do
            assert "Required special cards up to" in xp.evaluate("window.__gxSbcState().result.reason")
            capf("{ maxRating: 83 }"); xp.evaluate("() => { window.__ch.eligibilityRequirements[2].kvPairs._collection[19] = [80]; }")
            # Allow TOTWs and no other special: more than the one required may be used, the FUT Champions card never
            sb.locator("select[data-spadd]").select_option("3")
            assert xp.evaluate("JSON.parse(localStorage.getItem('gx-sbc-filters-v1')).spTypes") == [3]
            xp.evaluate("""() => { window.__ch.eligibilityRequirements = [{ scope: 0, count: -1, kvPairs: { _collection: { 19: [82] } }, buildString: () => 'Team Rating: Min. 82' }]; window.__setF({ mode: 'repeat', rbSort: 'desc', maxRating: 99 }); }"""); solved()
            sp = xp.evaluate("window.__gxSbcState().rep.rounds[0].squad.map(q => q.card.rareflag).filter(x => x > 1)")
            assert sp == [3, 3], sp   # the 90 and the 82; not the 91 FUT Champions card
            sb.locator("button[data-spdel='3']").click()
            assert xp.evaluate("JSON.parse(localStorage.getItem('gx-sbc-filters-v1')).spTypes") == []
            xp.evaluate("window.__setF({ mode: 'cheap', rbSort: 'asc', specials: true, buyIfNeeded: true })")
            sb.locator("button[data-a=close]").click()
            print("ok  SBC rule for a special card (min. 1 TOTW): Repeat puts one in each round and stops when they run out; with special cards off, both modes still use just the one required; when a filter hides them it says which; one type (TOTW) can be allowed without the others; a separate cap lets just the required one go above the maximum; every card shows its FUTNEXT price")
            print(f"ok  SBC repeat (squad builder): gold up to 83, low to high, storage first: {n_good} rounds, each at squad rating 77+, no card or player twice; never-use cards (ticked in the club browser, or from a solution) are left out of every round, and each FC account has its own list; excluding a card plans again without it; EA's repeat limit caps the rounds; placing round 1 fills the squad without submitting; Submit rounds asks first, then places, checks and submits each round (the planned cards, to the right set) and refuses a round EA's check fails")
            # Auto-bid on a simulated market: bids exactly the amount, only on fitting cards, stops when targets are full.
            assert not xp.evaluate("window.__bought")  # nothing above ever bid
            xp.evaluate("""() => {
              window.__gxBidGapMs = 5;
              const S = services, obs = r => ({ observe(scope, cb) { setTimeout(() => cb({ unobserve() {} }, r), 5); } });
              let n = 0; const L = [];
              const add = (rating, expires, currentBid, startingBid, buyNowPrice, bidState) => L.push({ id: 9000 + n, definitionId: 500 + n, rating,
                _auction: { tradeId: 70000 + (n++), expires, currentBid, startingBid, buyNowPrice, bidState: bidState || 'none' } });
              add(82, 30, 0, 250, 1000);          // yes
              add(82, 60, 0, 600, 1000);          // starts above 400: no
              add(82, 70, 400, 250, 1000);        // already bid 400: your 400 can't beat it: no
              add(82, 75, 0, 400, 1000);          // no bids, starts at exactly 400: yes
              add(82, 90, 350, 150, 1000);        // next bid 400: yes
              add(82, 100, 0, 250, 400);          // Buy Now 400 = amount: never
              add(83, 120, 0, 250, 1000);         // wrong rating (EA returns it anyway): no
              add(82, 130, 0, 250, 1000, 'highest'); // already ours: no
              for (let k = 0; k < 12; k++) add(82, 150 + k * 10, 0, 250, 1100); // yes, until targets are full
              add(82, 900, 0, 250, 1100);         // ends in 15 min: beyond 5 min
              window.__market = L; window.__bids = []; window.__targets = 1;
              window.__gxApi.marketCards = async () => L.map(x => ({ id: String(x.definitionId), defId: x.definitionId, rating: x.rating, rareflag: 1, score: 830 }));
              window.__gxPlayers = L.map(x => ({ id: x.definitionId, r: x.rating, name: 'P' + x.definitionId }));  // stands in for EA's players.json
              window.__gxApi.futnextHere = async () => true;
              window.__gxApi.getPrices = async ids => ({ prices: Object.fromEntries(ids.map(i => [i, 300])), asked: ids.length, failed: 0 });
              S.Item.searchTransferMarket = (c, page) => {
                // Like EA: only the first card of defId is searched; price limits are honoured (current bid, or
                // the starting price with no bids); ratings are ignored.
                const price = x => x._auction.currentBid || x._auction.startingBid;
                const ok = (window.__market2 || L).filter(x => (!c.defId || !c.defId.length || x.definitionId === c.defId[0]) && (!c.rarities || !c.rarities.length || c.rarities.includes(x.rareflag)) && (!c.level || c.level === 'any' || c.level === (x.rating >= 75 ? 'gold' : x.rating >= 65 ? 'silver' : 'bronze')) && price(x) >= (c.minBid || 0) && price(x) <= c.maxBid && x._auction.buyNowPrice >= (c.minBuy || 0))
                  .sort((a, b) => a._auction.expires - b._auction.expires);
                return obs({ success: true, status: 200, data: { items: ok.slice((page - 1) * 20, page * 20) } });
              };
              S.Item.requestWatchedItems = () => obs({ success: true, status: 200, response: { items: Array(window.__targets).fill({}) } });
              S.Item.bid = (it, amount) => { window.__bids.push([it._auction.tradeId, amount]); window.__targets++; return obs({ success: true, status: 200 }); };
              window.repositories = window.repositories || {}; repositories.Item = { getPileSize: () => 5 };
              localStorage.setItem('gx-bid-v1', JSON.stringify({ minRating: 82, maxRating: 82, amount: 400, maxMinutes: 5, maxCoins: 0 }));
              window.UTTransfersHubViewController = function () {};
              UTTransfersHubViewController.prototype.viewDidAppear = function () {};
              UTTransfersHubViewController.prototype.viewWillDisappear = function () {};
            }""")
            xp.wait_for_timeout(1600)
            xp.evaluate("window.__hub = new UTTransfersHubViewController(); window.__hub.viewDidAppear()")
            bh = xp.locator("#gx-bid-host")
            bh.locator(".fab").wait_for(state="visible", timeout=3000)
            bh.locator(".fab").click()
            bh.locator("button[data-a=start]").click()
            for _ in range(600):
                if xp.evaluate("!!(window.__gxBid.state() && window.__gxBid.state().done)"): break
                xp.wait_for_timeout(100)
            assert "Transfer Targets are full" in xp.evaluate("window.__gxBid.state().log[0]"), xp.evaluate("window.__gxBid.state().log")
            bids = xp.evaluate("window.__bids")
            ids = [b[0] for b in bids]
            assert [b[1] for b in bids] == [400, 400, 400, 400], bids                          # exactly the amount; 1 already there + 4 = 5
            # unbid (30 s), unbid starting at exactly 400, bid 350 (next 400); not: starts 600, already 400, Buy Now 400, an 83, already ours
            assert ids[:3] == [70000, 70003, 70004] and not ({70001, 70002, 70005, 70006, 70007} & set(ids)), ids
            assert 70020 not in ids  # the 15-minute card
            bh.locator("button[data-a=close]").click()
            print(f"ok  auto-bid: bid exactly 400 on {len(bids)} fitting cards ending soonest, bid on or not, one player per search like FUTNEXT (skipped cards already at 400 or starting above it, Buy Now at the amount, other ratings, ones already ours, ones ending later), stopped when targets were full")
            # Timed auto-bid: clears outbid/lost cards, sends won cards on (duplicates to the transfer list), bids
            # again, and when time's up waits for its last bids, tidies, and stops.
            xp.evaluate("""() => {
              const S = services, obs = r => ({ observe(scope, cb) { setTimeout(() => cb({ unobserve() {} }, r), 5); } });
              // Like EA: Transfer Targets give the auction id as text (search results give a number).
              const mk = (id, state, dup) => ({ id, rating: 82, isDuplicate: () => !!dup, _auction: { tradeId: String(id), currentBid: 400, state,
                isWon() { return this.state === 'won'; }, isOutbid() { return this.state === 'outbid'; }, isActiveTrade() { return this.state === 'active' || this.state === 'outbid'; },
                isHighestBid() { return this.state === 'active'; }, isExpired() { return this.state === 'lost'; }, isClosedTrade() { return this.state === 'won' || this.state === 'lost'; } } });
              window.__watch = [mk(1, 'won'), mk(2, 'outbid')];
              window.__untargeted = []; window.__moved = []; window.__bids = []; let k = 0;
              S.Item.requestWatchedItems = () => {
                // Bids placed before this check have finished: alternate won (every third a duplicate) and lost.
                for (const it of window.__watch) if (it._auction.state === 'outbid' && it.old) it._auction.state = 'lost';   // outbid ones run until they expire
                for (const it of window.__watch) if (it._auction.state === 'active' && it.old) it._auction.state = (k++ % 2 === 0) ? 'won' : 'lost';
                for (const it of window.__watch) it.old = true;
                return obs({ success: true, status: 200, response: { items: window.__watch.slice() } });
              };
              S.Item.untarget = items => { window.__untargeted.push(...items.map(i => i.id)); window.__watch = window.__watch.filter(i => !items.includes(i)); return obs({ success: true }); };
              S.Item.move = (items, pile) => { window.__moved.push(...items.map(i => [i.id, pile])); window.__watch = window.__watch.filter(i => !items.includes(i)); return obs({ success: true }); };
              S.Item.bid = (it, amount) => { window.__bids.push([it._auction.tradeId, amount]); const w = mk(it._auction.tradeId, 'active', window.__bids.length % 3 === 0); window.__watch.push(w); return obs({ success: true, status: 200 }); };
              window.ItemPile = window.ItemPile || { CLUB: 7, TRANSFER: 5, PURCHASED: 6, INBOX: 8 };
              repositories.Item = { getPileSize: () => 4, isPileFull: () => false };
              localStorage.setItem('gx-bid-v1', JSON.stringify({ minRating: 82, maxRating: 82, amount: 400, maxMinutes: 5, maxCoins: 0, runMinutes: 0.02, sendTo: 'club' }));
            }""")
            bh.locator(".fab").click()
            bh.locator("button[data-a=start]").click()
            for _ in range(600):
                if xp.evaluate("!!(window.__gxBid.state() && window.__gxBid.state().done)"): break
                xp.wait_for_timeout(100)
            blog = xp.evaluate("window.__gxBid.state().log")
            moved, untargeted, bids2 = xp.evaluate("window.__moved"), xp.evaluate("window.__untargeted"), xp.evaluate("window.__bids")
            assert "Time's up: all bids have finished" in blog[0], blog[:6]
            assert [1, 7] in moved and 2 in untargeted, (moved, untargeted)                  # the won card to the club, the outbid one cleared once expired
            assert bids2 and all(b[1] == 400 for b in bids2), bids2
            dup_ids = [bids2[i][0] for i in range(2, len(bids2), 3)]
            assert all(p == 5 for (i, p) in moved if i in dup_ids) and all(p == 7 for (i, p) in moved if i not in dup_ids), (moved, dup_ids)
            assert xp.evaluate("window.__watch.length") == 0                                  # everything tidied at the end
            st = xp.evaluate("(() => { const r = window.__gxBid.state(); return { won: r.won, lost: r.lost, bids: r.bids }; })()")
            assert st["won"] == len(moved) - 1 and st["won"] + st["lost"] == st["bids"], (st, moved)  # its own bids: every one won or lost (card 1 wasn't its bid)
            assert f"Won {st['won']} of {st['bids']}" in blog[0], blog[0]
            bh.locator("button[data-a=close]").click()
            print(f"ok  auto-bid, timed: {len(bids2)} bids of 400, tally won {st['won']} / lost {st['lost']}; when targets filled, cleared {len(untargeted)} expired cards, sent {len(moved)} won cards on (duplicates to the transfer list); stopped after its last bids finished")
            # Keep going with no time limit: targets fill, the transfer list is full, so won duplicates are left in Unassigned
            # (only once EA shows them there; the first one is checked) and their targets freed; ends at the search limit, tidied.
            xp.evaluate("""() => {
              const S = services, obs = r => ({ observe(scope, cb) { setTimeout(() => cb({ unobserve() {} }, r), 5); } });
              window.__watch = []; window.__untargeted = []; window.__moved = []; window.__bids = []; window.__un = new Set(); window.__maxHeld = 0;
              const bid0 = S.Item.bid; let n = 0;
              const base = S.Item.searchTransferMarket;
              window.__oldSearch = base; window.__oldBid2 = bid0;
              S.Item.searchTransferMarket = () => { n++; const it = { id: 9000 + n, definitionId: 1, rating: 82, rareflag: 0, _auction: { tradeId: 9000 + n, currentBid: 0, startingBid: 150, buyNowPrice: 5000, expires: 60, tradeState: 'active', bidState: 'none' } };
                return obs({ success: true, status: 200, data: { items: [it] } }); };
              S.Item.bid = (it, amount) => { const o = bid0(it, amount); const w = window.__watch[window.__watch.length - 1]; w.isDuplicate = () => true; window.__maxHeld = Math.max(window.__maxHeld, window.__watch.length); return o; };
              S.Item.requestUnassignedItems = () => { window.__watch.filter(i => i._auction.state === 'won').forEach(i => window.__un.add(i.id)); return obs({ success: true, status: 200, response: { items: [...window.__un].map(id => ({ id })) } }); };
              S.Item.requestTransferItems = () => obs({ success: true, status: 200, response: { items: [] } });
              repositories.Item = { getPileSize: () => 4, isPileFull: p => p === 5, setDirty() {} };
              localStorage.setItem('gx-bid-v1', JSON.stringify({ rating: 0, rarity: 0, quality: 'gold', amount: 400, maxMinutes: 5, maxCoins: 0, runMinutes: 0, sendTo: 'club', keepGoing: true, maxSearches: 14 }));
            }""")
            def bid_run():
                bh.locator("button[data-a=start]").click()
                for _ in range(600):
                    if xp.evaluate("!!(window.__gxBid.state() && window.__gxBid.state().done)"): break
                    xp.wait_for_timeout(100)
                return xp.evaluate("window.__gxBid.state().log")
            bh.locator(".fab").click()
            assert bh.locator("input[data-f=keepGoing]").is_checked() and "No spend limit is set" in bh.locator(".card").inner_text()
            klog = bid_run()
            kb, ku, km = xp.evaluate("window.__bids.length"), xp.evaluate("window.__untargeted.length"), xp.evaluate("window.__moved")
            assert kb > 4 and xp.evaluate("window.__maxHeld") <= 4 and km == [] and ku == kb, (kb, ku, km, klog)     # bid on past a full list; nothing "moved" to unassigned
            assert "Reached your limit of 14 searches: all bids have finished" in klog[0] and any("left in Unassigned" in l for l in klog), klog
            assert xp.evaluate("window.__watch.length") == 0
            # A won card EA doesn't show in Unassigned is never taken off the targets
            xp.evaluate("""() => { window.__watch = []; window.__untargeted = []; window.__bids = []; const obs = r => ({ observe(scope, cb) { setTimeout(() => cb({ unobserve() {} }, r), 5); } });
              services.Item.requestUnassignedItems = () => obs({ success: true, status: 200, response: { items: [] } });
              const s = JSON.parse(localStorage.getItem('gx-bid-v1')); s.maxSearches = 4; s.sendTo = 'unassigned'; localStorage.setItem('gx-bid-v1', JSON.stringify(s)); }""")
            klog = bid_run()
            left = xp.evaluate("window.__watch.map(i => i._auction.state)")
            assert left and set(left) == {"won"} and any("doesn't show them in Unassigned" in l for l in klog), (left, klog)
            # The loop seen live: EA answers "success" but moves nothing (its itemIds list is empty) and doesn't show the cards in
            # Unassigned. It must not claim they were sent, must not repeat the request forever, and must stop with a reason.
            xp.evaluate("""() => { const obs = r => ({ observe(scope, cb) { setTimeout(() => cb({ unobserve() {} }, r), 5); } });
              const mk = id => ({ id, rating: 87, isDuplicate: () => false, _auction: { tradeId: 'x' + id, currentBid: 3000, isWon: () => true, isOutbid: () => false, isActiveTrade: () => false, isHighestBid: () => false, isExpired: () => false, isClosedTrade: () => true } });
              window.__watch = [1, 2, 3, 4].map(mk); window.__untargeted = []; window.__mv = [];
              window.__oldMove = services.Item.move;
              services.Item.move = (items, pile) => { window.__mv.push([items.map(i => i.id), pile]); return obs({ success: true, status: 200, data: { itemIds: [] } }); };
              repositories.Item = { getPileSize: () => 4, isPileFull: () => false, setDirty() {} };
              const s = JSON.parse(localStorage.getItem('gx-bid-v1')); s.maxSearches = 0; s.sendTo = 'club'; localStorage.setItem('gx-bid-v1', JSON.stringify(s)); }""")
            llog = bid_run()
            mv = xp.evaluate("window.__mv")
            assert "can't be cleared" in llog[0] and not any("sent to" in l for l in llog), llog
            assert len(mv) == 4 and xp.evaluate("window.__untargeted.length") == 0, mv             # two rounds of club + transfer list, then never again
            # Moved for real, but still holding a target: freed once seen in the club; the one EA didn't move goes to the transfer list
            xp.evaluate("""() => { const obs = r => ({ observe(scope, cb) { setTimeout(() => cb({ unobserve() {} }, r), 5); } });
              const mk = window.__watch.slice(0, 3); mk.forEach((w, i) => { w.id = 20 + i; }); window.__watch = mk; window.__mv = []; window.__oldPage = window.__gxApi.pageAll;
              window.__gxApi.pageAll = async () => [{ id: 20 }, { id: 21 }];
              services.Item.move = (items, pile) => { window.__mv.push([items.map(i => i.id), pile]); if (pile === 5) window.__watch = window.__watch.filter(i => !items.includes(i)); return obs({ success: true, status: 200, data: { itemIds: items.filter(i => pile === 5 || i.id !== 22).map(i => i.id) } }); };
              repositories.Item = { getPileSize: p => (p === 8 ? 3 : 4), isPileFull: () => false, setDirty() {} };
              const s = JSON.parse(localStorage.getItem('gx-bid-v1')); s.maxSearches = 2; localStorage.setItem('gx-bid-v1', JSON.stringify(s)); }""")
            llog = bid_run()
            assert xp.evaluate("window.__mv.slice(0, 2)") == [[[20, 21, 22], 7], [[22], 5]] and {20, 21} <= set(xp.evaluate("window.__untargeted")), (xp.evaluate("[window.__mv, window.__untargeted]"), llog)
            assert any("Won 2 cards: sent to your club" in l for l in llog) and any("Won 1 card: sent to your transfer list" in l for l in llog), llog
            # EA refusing every bid for lack of room (473): waits, then stops with the reason
            xp.evaluate("""() => { const obs = r => ({ observe(scope, cb) { setTimeout(() => cb({ unobserve() {} }, r), 5); } });
              window.__watch = []; window.__n = 0; window.__gxApi.pageAll = window.__oldPage; services.Item.bid = () => { window.__n++; return obs({ success: false, status: 473, error: { code: 473 } }); };
              const s = JSON.parse(localStorage.getItem('gx-bid-v1')); s.maxSearches = 0; localStorage.setItem('gx-bid-v1', JSON.stringify(s)); }""")
            llog = bid_run()
            assert xp.evaluate("window.__n") == 3 and "no room for more cards" in llog[0], (xp.evaluate("window.__n"), llog)
            xp.evaluate("() => { services.Item.move = window.__oldMove; }")
            xp.evaluate("() => { services.Item.searchTransferMarket = window.__oldSearch; services.Item.bid = window.__oldBid2; repositories.Item = { getPileSize: () => 4, isPileFull: () => false }; window.__watch = []; }")
            bh.locator("button[data-a=close]").click()
            print(f"ok  auto-bid, keep going: {kb} bids with 4 targets and a full transfer list; won cards left in Unassigned (only once EA shows them there) and their targets freed; ends tidied at the search limit; believes only the cards EA lists as moved, never repeats a move that does nothing, and stops with a reason when nothing can be cleared or EA has no room")
            # Cycle mode, halfway bids: starts 200, max 400, so it bids 300; refused (someone bid 250 meanwhile), halfway
            # from 250 rounds to 300 again, so it goes a step above, 350; outbid at 350, halfway is 375 -> 400 (the least
            # EA accepts); outbid at 400 (past the max), it removes the card; targets having filled, it then stops.
            xp.evaluate("""() => {
              const S = services, obs = r => ({ observe(scope, cb) { setTimeout(() => cb({ unobserve() {} }, r), 5); } });
              const card = { id: 8801, definitionId: 880, rating: 82, rareflag: 0, _auction: { tradeId: 99001, expires: 200, currentBid: 0, startingBid: 200, buyNowPrice: 2000, bidState: 'none' } };
              window.__market2 = [card];
              window.__gxPlayers = [{ id: 880, r: 82, name: 'Cycle Test' }];
              window.__keepMC2 = window.__gxApi.marketCards; window.__gxApi.marketCards = async () => [{ id: '880', defId: 880, rating: 82, rareflag: 0 }];
              const A = x => ({ tradeId: String(x.tradeId), expires: x.expires, currentBid: x.currentBid, startingBid: 200, buyNowPrice: 2000, st: x.st,
                isWon() { return this.st === 'won'; }, isOutbid() { return this.st === 'outbid'; }, isActiveTrade() { return this.st === 'active' || this.st === 'outbid'; },
                isHighestBid() { return this.st === 'active'; }, isExpired() { return this.st === 'lost'; }, isClosedTrade() { return this.st === 'won' || this.st === 'lost'; } });
              let w = null, step = 0, raced = false; window.__bids = []; window.__untargeted = [];
              S.Item.bid = (it, amount) => {
                window.__bids.push([99001, amount]);
                if (!raced) { raced = true; return obs({ success: false, status: 461, error: { code: 461 } }); }
                w = { tradeId: 99001, expires: 150, currentBid: amount, st: 'active' }; return obs({ success: true });
              };
              window.__refreshes = 0;
              S.Item.refreshAuctions = items => {
                window.__refreshes++;
                if (items[0] === card) items[0]._auction = A({ tradeId: 99001, expires: 190, currentBid: 250, st: 'outbid' });   // the market card, after the race
                return obs({ success: true, data: { items: [] } });
              };
              S.Item.requestWatchedItems = () => {
                if (w && w.st === 'active') { step++; w.st = 'outbid'; w.currentBid = step === 1 ? 350 : 400; }
                return obs({ success: true, response: { items: w ? [{ id: 8801, definitionId: 880, rating: 82, isDuplicate: () => false, _auction: A(w) }] : [] } });
              };
              S.Item.untarget = items => { window.__untargeted.push(...items.map(i => Number(i._auction.tradeId))); w = null; return obs({ success: true }); };
              repositories.Item = { getPileSize: () => 1, isPileFull: () => false };
              localStorage.setItem('gx-bid-v1', JSON.stringify({ mode: 'cycle', rating: 82, rarity: 0, ratingSet: true, amount: 400, maxMinutes: 5, maxCoins: 0, runMinutes: 0, sendTo: 'club' }));
            }""")
            bh.locator(".fab").click()
            bh.locator("button[data-a=start]").click()
            for _ in range(900):
                if xp.evaluate("!!(window.__gxBid.state() && window.__gxBid.state().done)"): break
                xp.wait_for_timeout(100)
            bh.locator("button[data-a=close]").click()
            xp.evaluate("() => { window.__gxApi.marketCards = window.__keepMC2; repositories.Item = { getPileSize: () => 50, isPileFull: () => false }; }")
            cb, clog = xp.evaluate("window.__bids"), xp.evaluate("window.__gxBid.state().log")
            assert [b[1] for b in cb] == [300, 350, 400], (cb, clog[:10])
            assert any("trying 350" in l for l in clog) and any("removing it from your targets" in l for l in clog) and 99001 in xp.evaluate("window.__untargeted"), clog[:10]
            assert "all your bids have finished" in clog[0], clog[:3]
            assert xp.evaluate("window.__gxBid.state().lost") == 1 and xp.evaluate("window.__gxBid.state().won") == 0
            assert xp.evaluate("window.__refreshes") >= 3  # targets refreshed on each check, like the Web App does
            assert sum("Checked targets:" in l for l in clog) >= 2 and any("outbid on 1 (bid again on 1)" in l for l in clog), clog[:12]
            print("ok  auto-bid, cycle mode: bid halfway (300), refused in a race so tried 350, outbid at 350 so bid 400, past the 400 max so removed it, then stopped")

            # Filters: a rarity alone (every TOTW), and a rating + rarity (87 TOTW only).
            def bid_run(settings):
                xp.evaluate("(st) => { window.__watch = []; window.__bids = []; localStorage.setItem('gx-bid-v1', JSON.stringify(st)); }", settings)
                bh.locator(".fab").click()
                bh.locator("button[data-a=start]").click()
                for _ in range(600):
                    if xp.evaluate("!!(window.__gxBid.state() && window.__gxBid.state().done)"): break
                    xp.wait_for_timeout(100)
                bh.locator("button[data-a=close]").click()
                return xp.evaluate("window.__bids.map(b => window.__market2.find(x => x._auction.tradeId === b[0]))").copy(), xp.evaluate("window.__gxBid.state().log")
            xp.evaluate("""() => {
              let n = 0; const M = [];
              const add = (rating, rareflag, expires) => M.push({ id: 8000 + n, definitionId: 600 + n, rating, rareflag,
                _auction: { tradeId: 90000 + (n++), expires, currentBid: 0, startingBid: 250, buyNowPrice: 1000, bidState: 'none' } });
              add(87, 3, 30); add(87, 0, 35); add(85, 3, 40); add(87, 3, 45); add(86, 3, 50); add(87, 0, 55); add(87, 3, 60); add(84, 3, 65);
              add(66, 0, 70); add(70, 0, 75); add(60, 0, 80);   // two silvers and a bronze
              add(87, 72, 32);                                   // a Hero 87
              window.__market2 = M;
              window.__gxApi.marketCards = async () => M.map(x => ({ id: String(x.definitionId), defId: x.definitionId, rating: x.rating, rareflag: x.rareflag, name: 'C' + x.definitionId }));
              window.__gxPlayers = M.filter(x => x.rareflag === 0).map(x => ({ id: x.definitionId, r: x.rating, name: 'P' + x.definitionId }));
              repositories.Item = { getPileSize: () => 50, isPileFull: () => false };
              const S = services, obs = r => ({ observe(scope, cb) { setTimeout(() => cb({ unobserve() {} }, r), 5); } });
              S.Item.bid = (it, amount) => { window.__bids.push([it._auction.tradeId, amount]); return obs({ success: true }); };
              S.Item.requestWatchedItems = () => obs({ success: true, response: { items: [] } });
            }""")
            totw, log1 = bid_run({"rating": 0, "rarity": 3, "amount": 400, "maxMinutes": 5, "maxCoins": 0, "runMinutes": 0, "ratingSet": True})
            assert len(totw) == 6 and all(x["rareflag"] == 3 for x in totw), (totw, log1[:4])
            totw87, log2 = bid_run({"rating": 87, "rarity": 3, "amount": 400, "maxMinutes": 5, "maxCoins": 0, "runMinutes": 0, "ratingSet": True})
            assert len(totw87) == 3 and all(x["rareflag"] == 3 and x["rating"] == 87 for x in totw87), (totw87, log2[:4])
            _, log3 = bid_run({"rating": 0, "rarity": 0, "quality": "any", "amount": 400, "maxMinutes": 5, "maxCoins": 0, "runMinutes": 0, "ratingSet": True})
            assert "too broad" in log3[0], log3[:2]
            silver, log4 = bid_run({"rating": 0, "rarity": -1, "quality": "silver", "amount": 400, "maxMinutes": 5, "maxCoins": 0, "runMinutes": 0, "ratingSet": True})
            assert sorted(x["rating"] for x in silver) == [66, 70], (silver, log4[:4])
            _, log5 = bid_run({"rating": 87, "rarity": 0, "quality": "silver", "amount": 400, "maxMinutes": 5, "maxCoins": 0, "runMinutes": 0, "ratingSet": True})
            assert "is gold, not silver" in log5[0], log5[:2]
            # Regular 87s with no Gallery Sync on this device: EA's player list includes the Hero; after one
            # search it's dropped, and only the regular 87s get bids.
            xp.evaluate("""() => { window.__keepMC = window.__gxApi.marketCards; window.__gxApi.marketCards = async () => [];
              window.__gxPlayers = window.__market2.filter(x => x.rareflag === 0 || x.rareflag === 72).map(x => ({ id: x.definitionId, r: x.rating, name: x.rareflag === 72 ? 'Hero Guy' : 'P' + x.definitionId })); }""")
            reg87, log6 = bid_run({"rating": 87, "rarity": 0, "quality": "any", "amount": 400, "maxMinutes": 5, "maxCoins": 0, "runMinutes": 0, "ratingSet": True})
            xp.evaluate("() => { window.__gxApi.marketCards = window.__keepMC; }")
            assert len(reg87) == 2 and all(x["rareflag"] == 0 and x["rating"] == 87 for x in reg87), (reg87, log6[:6])
            assert any("Leaving out Hero Guy" in l for l in log6), log6[:8]
            # By player name: the Player box suggests names; picking one bids on that player's cards only.
            xp.evaluate("""() => { window.__gxPlayers = window.__market2.map(x => ({ id: x.definitionId, r: x.rating, name: x.definitionId === 601 ? 'Target Player' : 'Other ' + x.definitionId })); }""")
            xp.evaluate("""() => localStorage.setItem('gx-bid-v1', JSON.stringify({ rating: 0, rarity: 0, quality: 'any', amount: 400, maxMinutes: 5, maxCoins: 0, runMinutes: 0, ratingSet: true }))""")
            bh.locator(".fab").click()
            pl = bh.locator("input.pl")
            pl.fill("targ")
            xp.wait_for_timeout(300)
            opts = bh.locator("#gx-bid-pl option").evaluate_all("os => os.map(o => o.value)")
            assert "Target Player (87)" in opts, opts
            pl.fill("Target Player (87)")
            xp.wait_for_timeout(300)
            assert xp.evaluate("JSON.parse(localStorage.getItem('gx-bid-v1')).playerId") == 601
            bh.locator("button[data-a=close]").click()
            xp.evaluate("() => { window.__watch = []; window.__bids = []; }")
            bh.locator(".fab").click(); bh.locator("button[data-a=start]").click()
            for _ in range(600):
                if xp.evaluate("!!(window.__gxBid.state() && window.__gxBid.state().done)"): break
                xp.wait_for_timeout(100)
            bh.locator("button[data-a=close]").click()
            byname = xp.evaluate("window.__bids.map(b => window.__market2.find(x => x._auction.tradeId === b[0]).definitionId)")
            assert byname == [601], (byname, xp.evaluate("window.__gxBid.state().log.slice(0, 5)"))
            # Club stocking: round-robin over the list, one buy each at or under the price, then club / swap + storage.
            xp.evaluate("""() => {
              window.__gxStockGapMs = 5;
              const S = services, obs = r => ({ observe(scope, cb) { setTimeout(() => cb({ unobserve() {} }, r), 5); } });
              const card = (id, def, bin, tradeable) => ({ id, definitionId: def, isTradeable: () => tradeable, isPlayer: () => true,
                _auction: { tradeId: 'T' + id, buyNowPrice: bin, currentBid: 0, startingBid: 150, expires: 3000 } });
              window.__sk = { searches: [], buys: [], moves: [] };
              // 801 has no club copy; 802 has an untradeable one; 803 has a tradeable one (skipped); 804 shows up only on its 2nd search
              const club = [card(1, 802, 0, false), card(2, 803, 0, true)];
              const market = [card(11, 801, 7600, true), card(13, 801, 7300, true), card(12, 801, 7400, true), card(14, 802, 7500, true)];
              window.__gxApi.pageAll = async (fn, label) => (label === 'club' ? club : []);
              S.Item.clearTransferMarketCache = () => {};
              S.Item.searchTransferMarket = c => {
                const d = c.defId[0]; window.__sk.searches.push(d);
                if (d === 804 && window.__sk.searches.filter(x => x === 804).length === 2) market.push(card(15, 804, 7000, true), card(16, 804, 7100, true));
                return obs({ success: true, status: 200, data: { items: market.filter(x => x.definitionId === d && x._auction.buyNowPrice <= c.maxBuy && x._auction.buyNowPrice >= (c.minBuy || 0)) } });
              };
              S.Item.bid = (it, amt) => { window.__sk.buys.push([it.id, amt]); market.splice(market.indexOf(it), 1); return obs(it.id === 16 ? { success: false, status: 461, error: { code: 461 } } : { success: true, status: 200 }); };  // someone beats us to card 16
              S.Item.move = (items, pile, swap) => { window.__sk.moves.push([items.map(i => i.id), pile, !!swap]); return obs({ success: true, status: 200 }); };
              S.Item.requestUnassignedItems = () => obs({ success: true, status: 200, response: { items: [club[0]] } });
              repositories.Item.isPileFull = () => false;
              localStorage.setItem('gx-stock-v1', JSON.stringify({ price: 7500, skipOwned: true, spend: 0, list: [
                { id: 801, name: 'A', r: 87, price: 7500 }, { id: 802, name: 'B', r: 87, price: 7500 }, { id: 803, name: 'C', r: 87, price: 7500 }, { id: 804, name: 'D', r: 87, price: 7500 }] }));
            }""")
            sh = xp.locator("#gx-stock-host")
            sh.locator(".fab").wait_for(state="visible", timeout=3000)
            sh.locator(".fab").click()
            sh.locator("button[data-a=start]").click()
            for _ in range(600):
                if xp.evaluate("!!(window.__gxStock.state() && window.__gxStock.state().done)"): break
                xp.wait_for_timeout(100)
            sk, slog = xp.evaluate("window.__sk"), xp.evaluate("window.__gxStock.state().log")
            assert sk["searches"] == [801, 802, 804, 804], (sk["searches"], slog)        # round robin; 803 skipped; 804 retried next pass
            assert sk["buys"] == [[12, 7400], [14, 7500], [16, 7100], [15, 7000]], sk["buys"]  # the last listed at/under the price, never 7600; lost 16, so straight on to 15 from the same results
            assert sk["moves"] == [[[12], 7, False], [[14], 7, False], [[15], 7, False]], sk["moves"]  # each into the club the way EA's Swap does it (EA stores the untradeable copy itself)
            assert slog[0].endswith("Done: bought 3 for 21,900 coins."), slog
            assert any("reacted in" in l and "on try 2" in l for l in slog), slog
            assert xp.evaluate("window.__gxStock.state().searches") == 4 and "Searches 4" in sh.locator(".card").inner_text().replace("\n", " ")
            # FUTNEXT filters import
            imp = xp.evaluate("""window.__gxStock.importFutnext({ filters: { x: { playerData: { id: 224232, commonName: 'Barella', rating: 87 }, criteria: { maxBuy: 7500 } } } })""")
            assert len(imp) == 1 and {k: imp[0][k] for k in ("playerId", "defId", "name", "r", "rarity", "level", "price", "ver")} == {"playerId": 224232, "defId": 0, "name": "Barella", "r": 87, "rarity": -1, "level": "any", "price": 7500, "ver": "Any version"}, imp
            # Add a whole rating: every regular gold of that rating (not Icons, not Heroes known from Gallery Sync)
            xp.evaluate("""() => {
              window.__gxStockReset && window.__gxStockReset();
              localStorage.setItem('gx-stock-v1', JSON.stringify({ price: 7500, skipOwned: true, spend: 0, list: [{ id: 901, name: 'Z', r: 86, price: 9000 }] }));
              window.__gxPlayers = [{ id: 901, r: 86, name: 'Zed' }, { id: 902, r: 86, name: 'Yan' }, { id: 903, r: 86, name: 'Hero' }, { id: 904, r: 87, name: 'Other' }, { id: 905, r: 86, name: 'Icon', legend: true }];
              window.__gxApi.marketCards = async () => [{ id: '903', defId: 903, rareflag: 72 }, { id: '901', defId: 901, rareflag: 1 }];
            }""")
            sh.locator("button[data-a=close]").click(); sh.locator(".fab").click()
            sh.locator("input.rt").fill("86"); sh.locator("input.rp").fill("3000")
            sh.locator("button[data-a=addrating]").click()
            xp.wait_for_timeout(400)
            lst = xp.evaluate("JSON.parse(localStorage.getItem('gx-stock-v1')).list.map(p => [p.defId, p.price])")
            assert sorted(lst) == [[901, 3000], [902, 3000]], lst
            sh.locator("button[data-del='d902']").click()
            assert xp.evaluate("JSON.parse(localStorage.getItem('gx-stock-v1')).list.map(p => p.defId)") == [901]
            sh.locator("button[data-a=addrating]").click()
            xp.wait_for_timeout(400)
            assert sorted(xp.evaluate("JSON.parse(localStorage.getItem('gx-stock-v1')).list.map(p => p.defId)")) == [901, 902]  # adding the rating again brings it back
            # Remove ones I own: 901 tradeable in the club goes; 902 untradeable stays
            xp.evaluate("""() => { const c = (id, def, tr) => ({ id, definitionId: def, isTradeable: () => tr, isPlayer: () => true });
              window.__gxApi.pageAll = async (fn, label) => (label === 'club' ? [c(51, 901, true), c(52, 902, false)] : []); }""")
            sh.locator("button[data-a=dropowned]").click()
            xp.wait_for_timeout(500)
            assert xp.evaluate("JSON.parse(localStorage.getItem('gx-stock-v1')).list.map(p => p.defId)") == [902]
            assert "Removed 1 you already own tradeable" in sh.locator(".card").inner_text()
            # Versions and FUTNEXT-style filters: an exact version, a rarity + quality with no player, any version of a player
            xp.evaluate("""() => {
              window.__gxStockReset();
              localStorage.setItem('gx-stock-v1', JSON.stringify({ price: 7500, skipOwned: false, spend: 0, list: [] }));
              window.__gxPlayers = [{ id: 70017, r: 73, name: 'Yassine' }];
              window.__gxApi.marketCards = async () => [{ id: '50401665', defId: 50401665, playerId: 70017, rating: 80, rareflag: 3 }, { id: '67178881', defId: 67178881, playerId: 70017, rating: 80, rareflag: 3 }, { id: '100733313', defId: 100733313, playerId: 70017, rating: 80, rareflag: 19 }];
            }""")
            sh.locator("button[data-a=close]").click(); sh.locator(".fab").click()
            sh.locator("input.pl").fill("Yassine (73)"); sh.locator("input.pl").dispatch_event("change")
            sh.locator("select[data-form=ver]").wait_for(timeout=5000)
            assert sh.locator("select[data-form=ver] option").count() == 4   # any + regular + TOTW (2 cards, one choice) + FUT Champions
            assert "2 cards" in sh.locator("select[data-form=ver]").inner_text()
            sh.locator("select[data-form=ver]").select_option("r3")
            sh.locator("input[data-form=price]").fill("12000"); sh.locator("input[data-form=price]").dispatch_event("change")
            sh.locator("button[data-a=add]").click()
            sh.locator("button[data-a=clearpl]").click()
            sh.locator("select[data-form=rarity]").select_option("3"); sh.locator("select[data-form=level]").select_option("gold")
            sh.locator("input[data-form=price]").fill("9000"); sh.locator("input[data-form=price]").dispatch_event("change")
            sh.locator("button[data-a=add]").click()
            sh.locator("select[data-form=rarity]").select_option("-1"); sh.locator("select[data-form=level]").select_option("any")
            sh.locator("button[data-a=add]").click()
            assert "Too broad" in sh.locator(".card").inner_text()
            sh.locator("input.pl").fill("Yassine (73)"); sh.locator("input.pl").dispatch_event("change")
            sh.locator("select[data-form=ver]").wait_for(timeout=5000)
            sh.locator("input[data-form=price]").fill("5000"); sh.locator("input[data-form=price]").dispatch_event("change")
            sh.locator("button[data-a=add]").click()
            keys = xp.evaluate("JSON.parse(localStorage.getItem('gx-stock-v1')).list.map(p => p.key + ':' + p.price)")
            assert keys == ["p70017r3qanyo0:12000", "p0r3qgoldo0:9000", "p70017r-1qanyo0:5000"], keys
            xp.evaluate("""() => {
              const S = services, obs = r => ({ observe(scope, cb) { setTimeout(() => cb({ unobserve() {} }, r), 5); } });
              const card = (id, def, db, rf, r, bin) => ({ id, definitionId: def, databaseId: db, rareflag: rf, rating: r, isTradeable: () => true, isPlayer: () => true,
                _auction: { tradeId: 'T' + id, buyNowPrice: bin, currentBid: 0, startingBid: 150, expires: 3000 } });
              const market = [card(81, 67178881, 70017, 3, 80, 11000), card(82, 77777, 123, 3, 85, 8000), card(83, 70017, 70017, 0, 73, 4000)];  // 81 is the second TOTW card
              window.__vk = { crit: [], buys: [] };
              window.__gxApi.pageAll = async () => [];
              S.Item.searchTransferMarket = c => {
                window.__vk.crit.push({ defId: (c.defId || [])[0] || 0, masked: c.maskedDefId || 0, rarities: c.rarities || [], level: c.level || 'any', maxBuy: c.maxBuy });
                return obs({ success: true, status: 200, data: { items: market.filter(x => (!(c.defId || []).length || x.definitionId === c.defId[0]) && (!c.maskedDefId || x.databaseId === c.maskedDefId)
                  && (!(c.rarities || []).length || c.rarities.includes(x.rareflag)) && x._auction.buyNowPrice <= c.maxBuy) } });
              };
              S.Item.bid = (it, amt) => { window.__vk.buys.push([it.id, amt]); market.splice(market.indexOf(it), 1); return obs({ success: true, status: 200 }); };
              S.Item.move = () => obs({ success: true, status: 200 });
            }""")
            sh.locator("button[data-a=start]").click()
            for _ in range(300):
                if xp.evaluate("!!(window.__gxStock.state() && window.__gxStock.state().done)"): break
                xp.wait_for_timeout(100)
            vk = xp.evaluate("window.__vk")
            assert vk["crit"][:3] == [{"defId": 0, "masked": 70017, "rarities": [3], "level": "any", "maxBuy": 12000},
                                      {"defId": 0, "masked": 0, "rarities": [3], "level": "gold", "maxBuy": 9000},
                                      {"defId": 0, "masked": 70017, "rarities": [], "level": "any", "maxBuy": 5000}], vk["crit"]
            assert vk["buys"] == [[81, 11000], [82, 8000], [83, 4000]], vk["buys"]
            # Keep buying after a card is bought (up to 2 of each), leave them in unassigned when the transfer list is full; FUTNEXT prices per entry
            xp.evaluate("""() => {
              const S = services, obs = r => ({ observe(scope, cb) { setTimeout(() => cb({ unobserve() {} }, r), 5); } });
              let id = 200;
              window.__kp = { searches: [], buys: [], moves: [], full: false };
              window.__gxApi.pageAll = async () => [];
              S.Item.requestTransferItems = () => obs({ success: true, status: 200, response: { items: [] } });
              S.Item.searchTransferMarket = c => { const d = c.maskedDefId || c.defId[0]; window.__kp.searches.push(d); id++;
                return obs({ success: true, status: 200, data: { items: [{ id, definitionId: d, databaseId: d, rareflag: 0, rating: 73, isTradeable: () => true, isPlayer: () => true, _auction: { tradeId: 'T' + id, buyNowPrice: 3000, expires: 3000 } }] } }); };
              S.Item.bid = it => { window.__kp.buys.push(it.definitionId); return obs({ success: true, status: 200 }); };
              S.Item.move = (items, pile) => { window.__kp.moves.push(pile); return obs({ success: true, status: 200 }); };
              repositories.Item.isPileFull = p => p === 5 && window.__kp.full;
              window.__gxApi.futnextHere = async () => true;
              window.__gxApi.getPrices = async ids => { window.__kp.asked = ids; return { prices: { 70017: 900, 50401665: 21000, 67178881: 18000, 801: 0 }, asked: 1, failed: 0 }; };
              const e = (o) => Object.assign({ defId: 0, playerId: 0, name: 'x', r: 73, rarity: -1, level: 'any', rating: 0, price: 5000 }, o);
              localStorage.setItem('gx-stock-v1', JSON.stringify({ price: 5000, skipOwned: true, spend: 0, list: [e({ defId: 801, playerId: 801, rarity: 0, key: 'd801' }), e({ playerId: 70017, key: 'p70017r-1qanyo0' })] }));
            }""")
            sh.locator("button[data-a=close]").click(); sh.locator(".fab").click(); xp.wait_for_timeout(500)
            fnc = lambda k: sh.locator(f"td[data-fn='{k}']").inner_text()
            assert fnc("d801") == "\u2013" and fnc("p70017r-1qanyo0") == "from 900", (fnc("d801"), fnc("p70017r-1qanyo0"))
            assert sorted(xp.evaluate("window.__kp.asked")) == ["100733313", "50401665", "67178881", "70017", "801"], xp.evaluate("window.__kp.asked")
            xp.evaluate("() => { const s = JSON.parse(localStorage.getItem('gx-stock-v1')); s.list.push(Object.assign({}, s.list[1], { rarity: 3, key: 'p70017r3qanyo0' })); localStorage.setItem('gx-stock-v1', JSON.stringify(s)); }")
            sh.locator("button[data-a=close]").click(); sh.locator(".fab").click(); xp.wait_for_timeout(500)
            assert fnc("p70017r3qanyo0") == "from 18,000", fnc("p70017r3qanyo0")
            sh.locator("button[data-del='p70017r3qanyo0']").click()
            sh.locator("input[data-f=keep]").check()
            assert sh.locator("input[data-f=skipOwned]").is_disabled() and "No spend limit is set" in sh.locator(".card").inner_text()
            sh.locator("input[data-f=keepMax]").fill("2"); sh.locator("input[data-f=keepMax]").dispatch_event("change")
            def stock_run():
                sh.locator("button[data-a=start]").click()
                for _ in range(300):
                    if xp.evaluate("!!(window.__gxStock.state() && window.__gxStock.state().done)"): break
                    xp.wait_for_timeout(100)
                xp.wait_for_timeout(100)
            stock_run()
            kp = xp.evaluate("window.__kp")
            assert kp["searches"] == [801, 70017, 801, 70017] and kp["buys"] == [801, 70017, 801, 70017], kp      # still in turns, 2 of each
            assert kp["moves"] == [7, 7, 5, 5], kp["moves"]                                                          # first to the club, extra to the transfer list
            assert "bought 2 of 2, last 3,000" in sh.locator(".card").inner_text()
            assert len(xp.evaluate("JSON.parse(localStorage.getItem('gx-stock-v1')).list")) == 2                      # and still on the list
            xp.evaluate("() => { window.__kp.buys = []; window.__kp.moves = []; window.__kp.full = true; const s = JSON.parse(localStorage.getItem('gx-stock-v1')); s.keepMax = 2; localStorage.setItem('gx-stock-v1', JSON.stringify(s)); }")
            stock_run()
            kp, klog = xp.evaluate("window.__kp"), xp.evaluate("window.__gxStock.state().log")
            assert kp["buys"] == [801, 70017, 801, 70017] and kp["moves"] == [7, 7], (kp, klog)                       # full: still buys, the extras aren't moved
            assert sum("stayed in unassigned" in l for l in klog) == 2 and "Done: bought 4" in klog[0], klog
            # EA itself out of room (473) stops the run at once
            xp.evaluate("() => { window.__oldBid = services.Item.bid; window.__n473 = 0; services.Item.bid = () => { window.__n473++; return { observe(s, cb) { setTimeout(() => cb({ unobserve() {} }, { success: false, status: 473, error: { code: 473 } }), 5); } }; }; }")
            stock_run()
            assert xp.evaluate("window.__n473") == 1 and "no room for more cards" in xp.evaluate("window.__gxStock.state().log[0]")
            xp.evaluate("() => { services.Item.bid = window.__oldBid; }")
            xp.evaluate("() => { repositories.Item.isPileFull = () => false; const s = JSON.parse(localStorage.getItem('gx-stock-v1')); s.keep = false; localStorage.setItem('gx-stock-v1', JSON.stringify(s)); }")
            # Seconds between searches: 3-4 by default, editable, kept valid, and actually used
            sh.locator("button[data-a=close]").click(); sh.locator(".fab").click()
            gv = lambda: [sh.locator(f"input[data-f={k}]").input_value() for k in ("gapMin", "gapMax")]
            assert gv() == ["3", "4"] and "3\u20134 s between searches" in sh.locator(".card").inner_text(), gv()
            def setg(k, v): sh.locator(f"input[data-f={k}]").fill(v); sh.locator(f"input[data-f={k}]").dispatch_event("change")
            setg("gapMin", "6"); assert gv() == ["6", "6"], gv()
            setg("gapMin", "0"); setg("gapMax", "1.5"); assert gv() == ["1.5", "1.5"] or gv() == ["1", "1.5"], gv()
            setg("gapMax", "1"); assert gv() == ["1", "1"], gv()
            xp.evaluate("""() => { window.__oldGap = window.__gxStockGapMs; window.__gxStockGapMs = null; window.__ts = [];
              services.Item.searchTransferMarket = () => { window.__ts.push(performance.now()); return { observe(s, cb) { setTimeout(() => cb({ unobserve() {} }, { success: true, status: 200, data: { items: [] } }), 5); } }; }; }""")
            sh.locator("button[data-a=start]").click(); xp.wait_for_timeout(3800); sh.locator("button[data-a=stop]").click(); xp.wait_for_timeout(1500)
            ts = xp.evaluate("window.__ts"); gaps = [b - a for a, b in zip(ts, ts[1:])]
            assert len(gaps) >= 1 and all(950 <= g <= 1500 for g in gaps), gaps
            xp.evaluate("window.__gxStockGapMs = window.__oldGap")
            # Price steps by rating: each card one EA step from its own price; all at once; and during a run
            xp.evaluate("""() => { const e = (d, r, price) => ({ defId: d, playerId: d, name: 'c' + d, r, rarity: 0, level: 'any', rating: 0, price, key: 'd' + d });
              localStorage.setItem('gx-stock-v1', JSON.stringify({ price: 5000, skipOwned: false, spend: 0, list: [e(1, 86, 2900), e(2, 86, 9900), e(3, 86, 10000), e(4, 87, 7500), e(5, 88, 950), e(6, 88, 200)] })); }""")
            sh.locator("button[data-a=close]").click(); sh.locator(".fab").click()
            prices = lambda: xp.evaluate("JSON.parse(localStorage.getItem('gx-stock-v1')).list.map(p => p.price)")
            bump = lambda k, d: sh.locator(f"button[data-bump='{k}'][data-dir='{d}']").click()
            bump(86, 1); assert prices() == [3000, 10000, 10250, 7500, 950, 200], prices()
            assert "3,000\u201310,250" in sh.locator(".card").inner_text() and sh.locator("input[data-price='d1']").input_value() == "3000"
            bump(86, -1); assert prices() == [2900, 9900, 10000, 7500, 950, 200], prices()
            bump("all", 1); assert prices() == [3000, 10000, 10250, 7600, 1000, 250], prices()
            bump(88, -1); bump(88, -1); assert prices()[4:] == [900, 200], prices()                # never under 200
            xp.evaluate("""() => { window.__max = []; services.Item.searchTransferMarket = c => { window.__max.push([c.defId[0], c.maxBuy]); return { observe(s, cb) { setTimeout(() => cb({ unobserve() {} }, { success: true, status: 200, data: { items: [] } }), 40); } }; }; }""")
            sh.locator("button[data-a=start]").click(); xp.wait_for_timeout(700)
            bump(87, 1); n0 = xp.evaluate("window.__max.length"); xp.wait_for_timeout(1200)
            sh.locator("button[data-a=stop]").click(); xp.wait_for_timeout(300)
            mx = xp.evaluate("window.__max")
            assert [4, 7600] in mx[:n0] and [4, 7700] in mx[n0 + 1:] and [4, 7600] not in mx[n0 + 1:], (n0, mx)   # the running search picks it up
            print("ok  stock club, keep buying: a bought player stays in turn (up to N of each), extra copies go to the transfer list, or stay in unassigned when that's full; each entry shows its FUTNEXT price (the cheapest card it covers); seconds between searches default to 3-4 and can be set; prices step up or down by rating, also during a run")
            print("ok  stock club versions: picks a player's version (one choice per rarity, covering every card of it in one search), a rarity + quality with no player, or any version of a player, each searched the way FUTNEXT does (defId / rarities + level / maskedDefId); too-broad entries refused")
            # Swap from the transfer list
            xp.evaluate("""() => {
              const S = services, obs = r => ({ observe(scope, cb) { setTimeout(() => cb({ unobserve() {} }, r), 5); } });
              const card = (id, def, tradeable, state) => ({ id, definitionId: def, rating: 87, isTradeable: () => tradeable, isPlayer: () => true, _auction: { tradeId: state ? 'T' + id : '0', tradeState: state } });
              const club = [card(61, 701, false), card(62, 703, true), card(64, 704, false)];
              const tl = [card(71, 701, true, 'expired'), card(72, 702, true, 'active'), card(73, 703, true, null), card(74, 704, true, 'closed'), card(75, 705, true, null)];
              window.__sw = { moves: [] };
              window.__gxApi.pageAll = async (fn, label) => (label === 'club' ? club : []);
              S.Item.requestTransferItems = () => obs({ success: true, status: 200, response: { items: tl } });
              S.Item.move = (items, pile, swap) => { window.__sw.moves.push([items.map(i => i.id), pile, !!swap]); return obs({ success: true, status: 200 }); };
              S.Item.requestUnassignedItems = () => obs({ success: true, status: 200, response: { items: [club[0]] } });
            }""")
            sh.locator("button[data-a=close]").click()
            # open the transfer list: its own SWAP UNTRADEABLES button appears and looks straight away
            # Stand-ins built like EA's: this.superclass() finds the parent method from the calling function
            xp.evaluate("""() => {
              function Base() {}
              Object.defineProperty(Base.prototype, "superclass", { get: function get() {
                var caller = get.caller, name = caller.name, found = this[name] === caller, p = this;
                while (p) { p = Object.getPrototypeOf(p); if (!p || !p[name]) break; if (p[name] === caller) found = true; else if (found) return p[name]; }
                return null; } });
              Base.prototype.viewDidAppear = function viewDidAppear() { window.__base = (window.__base || 0) + 1; };
              Base.prototype.viewWillDisappear = function viewWillDisappear() { window.__baseLeft = (window.__baseLeft || 0) + 1; };
              function TL() {} TL.prototype = Object.create(Base.prototype); TL.prototype.constructor = TL;
              TL.prototype.viewDidAppear = function viewDidAppear() { this.superclass(); window.__tl = 1; };
              TL.prototype.viewWillDisappear = function viewWillDisappear() { this.superclass(); };
              function SV() {} SV.prototype = Object.create(Base.prototype); SV.prototype.constructor = SV;
              SV.prototype.viewDidAppear = function viewDidAppear() { this.superclass(); window.__sv = 1; };
              window.UTTransferListViewController = TL; window.UTTransferListSplitViewController = SV;
            }""")
            xp.wait_for_timeout(1500)
            assert xp.evaluate("UTTransferListViewController.prototype.hasOwnProperty('__gxStock_swap') && UTTransferListSplitViewController.prototype.hasOwnProperty('__gxStock_swap')")
            xp.evaluate("() => { window.__svv = new UTTransferListSplitViewController(); window.__svv.viewDidAppear(); window.__tlv = new UTTransferListViewController(); window.__tlv.viewDidAppear(); }")
            assert xp.evaluate("[window.__base, window.__tl, window.__sv]") == [2, 1, 1]   # EA's own code ran, superclass() included
            sh.locator(".swfab").wait_for(state="visible", timeout=5000)
            sh.locator(".swfab").click()
            sh.locator("button[data-a=doswaps]", has_text="Swap 1").wait_for(timeout=10000)
            sh.locator("button[data-a=doswaps]").click()
            sh.locator("text=Done: swapped 1 of 1").wait_for(timeout=10000)
            assert xp.evaluate("window.__sw.moves") == [[[71], 7, False]], xp.evaluate("window.__sw.moves")  # EA's own Swap call: move(card, CLUB), no third argument
            sh.locator("button[data-a=close]").click()
            # Unassigned: send the first players that fit to the transfer list
            xp.evaluate("""() => {
              const S = services, obs = r => ({ observe(scope, cb) { setTimeout(() => cb({ unobserve() {} }, r), 5); } });
              function U() {} U.prototype = Object.create(Object.getPrototypeOf(UTTransferListSplitViewController.prototype)); U.prototype.constructor = U;
              U.prototype.viewDidAppear = function viewDidAppear() { this.superclass(); window.__uv = 1; };
              U.prototype.getUnassignedItems = () => { window.__uref = (window.__uref || 0) + 1; };
              window.UTUnassignedItemsViewController = U;
              function U2() {} U2.prototype = Object.create(U.prototype); U2.prototype.constructor = U2; window.UTUnassignedItemsSplitViewController = U2;
              const c = (id, tr, dup, player = true) => ({ id, isPlayer: () => player, isTradeable: () => tr, isDuplicate: () => dup });
              window.__un = [c(1, true, true), c(2, true, false), c(3, false, false), c(4, true, false), c(5, true, false, false), c(6, true, true), c(7, true, false)];
              window.__tl = 96; window.__umv = []; window.__skip = 0; window.__keepU = [S.Item.requestUnassignedItems, S.Item.requestTransferItems, S.Item.move, repositories.Item];
              S.Item.requestUnassignedItems = () => obs({ success: true, status: 200, response: { items: window.__un } });
              S.Item.requestTransferItems = () => obs({ success: true, status: 200, response: { items: Array.from({ length: window.__tl }, (_, i) => ({ id: 1000 + i })) } });
              S.Item.move = (items, pile) => { window.__umv.push([items.map(i => i.id), pile]); const ok = items.slice(window.__skip); window.__tl += ok.length; window.__un = window.__un.filter(i => !ok.includes(i)); return obs({ success: true, status: 200, data: { itemIds: ok.map(i => i.id) } }); };
              repositories.Item = { getPileSize: () => 100, isPileFull: () => false, setDirty() {} };
            }""")
            xp.wait_for_timeout(1500)
            assert not sh.locator(".unfab").is_visible()
            xp.evaluate("() => { window.__uc = new UTUnassignedItemsViewController(); window.__uc.viewDidAppear(); }")
            un = sh.locator(".unfab"); un.wait_for(state="visible", timeout=5000)
            assert xp.evaluate("window.__uv") == 1                                               # EA's own code (superclass included) still runs
            un.click(); sh.locator(".unfab", has_text="Sent 4 players").wait_for(timeout=5000)
            assert xp.evaluate("window.__umv") == [[[2, 4, 7, 1], 5]] and "100 of 100" in un.inner_text() and "1 more didn't fit" in un.inner_text(), (xp.evaluate("window.__umv"), un.inner_text())
            assert xp.evaluate("window.__uref") == 1                                             # EA's screen is refreshed
            sh.locator(".unfab", has_text="SEND TO TRANSFER LIST").wait_for(timeout=5000)
            un.click(); sh.locator(".unfab", has_text="full (100 of 100)").wait_for(timeout=5000)
            xp.evaluate("() => { window.__tl = 50; window.__skip = 1; }"); sh.locator(".unfab", has_text="SEND TO TRANSFER LIST").wait_for(timeout=5000)
            un.click(); sh.locator(".unfab", has_text="EA didn't move 1").wait_for(timeout=5000)  # never claims cards EA didn't move
            assert "Sent 0 players" in un.inner_text()
            xp.evaluate("() => { window.__uc.viewWillDisappear(); const [a, b, c, d] = window.__keepU; services.Item.requestUnassignedItems = a; services.Item.requestTransferItems = b; services.Item.move = c; repositories.Item = d; window.__baseLeft = 0; }")
            un.wait_for(state="hidden", timeout=5000)
            print("ok  unassigned: the button shows on that screen only and sends the first tradeable players that fit to the transfer list (duplicates last), counting only the ones EA moved")
            # SBC storage to the club: every storage player whose card isn't in the club, after a look at the list
            xp.evaluate("""() => {
              const S = services, obs = r => ({ observe(scope, cb) { setTimeout(() => cb({ unobserve() {} }, r), 5); } });
              const Base = Object.getPrototypeOf(UTTransferListSplitViewController.prototype);
              const cls = () => { function V(t) { this.clubSearchType = t; } V.prototype = Object.create(Base); V.prototype.constructor = V; V.prototype.viewDidAppear = function viewDidAppear() { this.superclass(); window.__sv2 = 1; }; return V; };
              window.ItemSearchFeature = Object.assign({ STORAGE: 'storage', CLUB: 'club' }, window.ItemSearchFeature || {});
              window.UTClubSearchResultsViewController = cls(); window.UTClubHubViewController = cls();
              const c = (id, def, dup, player = true) => ({ id, definitionId: def, rating: 80 + (id % 9), rareflag: 1, isPlayer: () => player, isTradeable: () => false, isDuplicate: () => dup, isLimitedUse: () => false, getStaticData: () => ({ name: 'S' + id }) });
              window.__club = [c(900, 1, false)];
              // 11: in the club; 12, 13: the same open card twice; 14: open; 15: EA calls it a duplicate; 16: not a player; 17: open
              window.__st = [c(11, 1, true), c(12, 2, false), c(13, 2, false), c(14, 4, false), c(15, 5, true), c(16, 6, false, false), c(17, 7, false)];
              window.__smv = []; window.__keepS = [window.__gxApi.pageAll, S.Item.move];
              window.__gxApi.pageAll = async (fn, label) => (label === 'club' ? window.__club : label === 'SBC storage' ? window.__st : []);
              S.Item.move = (items, pile, flag) => { window.__smv.push([items.map(i => i.id), pile, flag === undefined]); return obs({ success: true, status: 200, data: { itemIds: items.map(i => i.id).filter(i => i !== 14) } }); };
            }""")
            xp.wait_for_timeout(1500)
            xp.evaluate("() => { window.__cv = new UTClubSearchResultsViewController(ItemSearchFeature.CLUB); window.__cv.viewDidAppear(); }")
            assert not sh.locator(".sofab").is_visible()                                          # the ordinary club list: no button
            xp.evaluate("() => { window.__cv.viewWillDisappear(); window.__cv = new UTClubSearchResultsViewController(ItemSearchFeature.STORAGE); window.__cv.viewDidAppear(); }")
            sh.locator(".sofab").wait_for(state="visible", timeout=5000)
            sh.locator(".sofab").click()
            sh.locator("button[data-a=sogo]", has_text="Move 3").wait_for(timeout=5000)
            assert xp.evaluate("window.__smv") == []
            sh.locator("button[data-soskip='17']").click()
            sh.locator("button[data-a=sogo]", has_text="Move 2").click()
            sh.locator("text=Done: moved 1 of 2").wait_for(timeout=5000)
            assert xp.evaluate("window.__smv.map(m => [m[0].slice().sort(), m[1], m[2]])") == [[[12, 14], 7, True]], xp.evaluate("window.__smv")
            assert "not moved" in sh.locator(".card").inner_text()
            xp.evaluate("() => { window.__club = []; }"); sh.locator("button[data-a=sofind]").click()    # club couldn't be read: nothing offered
            sh.locator("text=didn't return your club").wait_for(timeout=5000)
            assert sh.locator("button[data-a=sogo]").count() == 0
            sh.locator("button[data-a=close]").click()
            xp.evaluate("() => { window.__cv.viewWillDisappear(); [window.__gxApi.pageAll, services.Item.move] = window.__keepS; window.__baseLeft = 0; }")
            sh.locator(".sofab").wait_for(state="hidden", timeout=5000)
            print("ok  storage to club: on the storage screen only, lists each storage player whose card isn't in the club (one of each, never a duplicate), moves them after a confirm, and counts only the ones EA moved")
            # Bulk list: pick ratings, a price for each, review, list
            xp.evaluate("""() => {
              const S = services, obs = r => ({ observe(scope, cb) { setTimeout(() => cb({ unobserve() {} }, r), 5); } });
              const card = (id, rating, rf, state, tradeable = true, lim = [150, 50000]) => ({ id, definitionId: 9000 + id, rating, rareflag: rf, isTradeable: () => tradeable, isPlayer: () => true,
                getStaticData: () => ({ name: 'Card' + id }), _lim: { minimum: lim[0], maximum: lim[1] }, _auction: { tradeId: '0', tradeState: state } });
              const tl = [card(1, 86, 1, 'expired'), card(2, 86, 0, null), card(3, 86, 3, null), card(4, 86, 1, 'active'), card(5, 86, 1, 'closed'), card(6, 86, 1, null, false),
                card(7, 87, 1, null), card(8, 87, 1, null, true, [10000, 90000]), card(9, 87, 1, null), card(10, 88, 1, null)];
              window.__bl = { lists: [], market: [] };
              window.__gxApi.futnextHere = async () => true;
              window.__gxApi.getPrices = ids => new Promise(res => { window.__bl.asked = ids; window.__bl.give = () => res({ prices: { 9001: 4000, 9002: 2500, 9007: 0 }, asked: 1, failed: 0 }); });
              S.Item.requestTransferItems = () => obs({ success: true, status: 200, response: { items: tl } });
              S.Item.requestMarketData = it => { window.__bl.market.push(it.id); it._itemPriceLimits = it._lim; return obs({ success: true, status: 200 }); };
              S.Item.list = (it, from, bin, dur) => { window.__bl.lists.push([it.id, from, bin, dur]); it._auction.tradeState = 'active'; return obs({ success: true, status: 200 }); };
            }""")
            assert sh.locator(".blfab").is_visible()
            sh.locator(".blfab").click()
            sh.locator("input[data-blprice='86']").wait_for(timeout=5000)
            assert sh.locator("input[data-blon]").count() == 3                      # 88, 87, 86
            assert sh.locator("button[data-a=blreview]").is_disabled()
            sh.locator("input[data-blprice='86']").press_sequentially("3050")      # typing ticks the rating and keeps the focus
            sh.locator("input[data-blprice='87']").press_sequentially("10000")
            assert sh.locator("input[data-blon='86']").is_checked() and not sh.locator("input[data-blon='88']").is_checked()
            assert "86 at 3,000" in sh.locator(".blsum").inner_text()
            sh.locator("select[data-bldur]").select_option("10800")
            sh.locator("button[data-a=blreview]", has_text="Review 5 cards").click()  # the special 86 is left out
            assert xp.evaluate("window.__bl.lists.length") == 0
            fcell = lambda n: sh.locator(f"tr:has(button[data-blskip='{n[4:]}'])").locator("td").nth(2)
            assert fcell("Card1").inner_text() == "\u2026"                              # still loading: the review doesn't wait
            assert len(xp.evaluate("window.__bl.asked")) == 7
            xp.evaluate("window.__bl.give()")
            sh.locator(".under", has_text="4,000").wait_for(timeout=5000)             # above my 3,000: highlighted
            assert fcell("Card2").inner_text() == "2,500" and fcell("Card2").locator(".under").count() == 0
            assert fcell("Card7").inner_text() == "\u2013"                              # no price known
            sh.locator("button[data-blskip='9']").click()
            sh.locator("button[data-a=bldo]", has_text="Yes, list 4").click()
            sh.locator("text=Done: listed 3 of 4").wait_for(timeout=10000)
            blr = xp.evaluate("window.__bl.lists")
            assert sorted(blr) == [[1, 2900, 3000, 10800], [2, 2900, 3000, 10800], [7, 9900, 10000, 10800]], blr  # 8 is under EA's lowest start price
            assert "EA's lowest price" in sh.locator("pre").inner_text()
            # specials only when ticked
            sh.locator("button[data-a=blfind]").click()
            sh.locator("input[data-blsp]").check()
            sh.locator("input[data-blon='87']").uncheck()
            sh.locator("button[data-a=blreview]", has_text="Review 1 card").click()
            sh.locator("button[data-a=bldo]").click()
            sh.locator("text=Done: listed 1 of 1").wait_for(timeout=10000)
            assert xp.evaluate("window.__bl.lists.slice(-1)[0]") == [3, 2900, 3000, 10800]
            # EA refusing stops the run
            xp.evaluate("""() => { window.__bl.lists = []; services.Item.list = (it, f, b, d) => { window.__bl.lists.push(it.id); return { observe(s, cb) { setTimeout(() => cb({ unobserve() {} }, { success: false, status: 458, error: { code: 458 } }), 5); } }; }; }""")
            sh.locator("button[data-a=blfind]").click()
            sh.locator("input[data-blon='87']").check()
            sh.locator("button[data-a=blreview]", has_text="Review 2 cards").click()
            sh.locator("button[data-a=bldo]").click()
            sh.locator("text=Done: listed 0 of 2").wait_for(timeout=10000)
            blr = xp.evaluate("window.__bl.lists")
            assert len(blr) == 1 and "EA wants a captcha" in sh.locator("pre").inner_text(), blr
            sh.locator("button[data-a=close]").click()
            print("ok  bulk list: ratings on the transfer list with a price each, review first (with each card's FUTNEXT price, highlighted when it's above yours), then lists each card (start one step under); leaves out listed, sold, untradeable and (unless ticked) special cards, prices outside EA's range, and stops on a captcha")
            xp.evaluate("() => { window.__tlv.viewWillDisappear(); window.__svv.viewWillDisappear(); }")
            assert xp.evaluate("window.__baseLeft") == 2
            sh.locator(".swfab").wait_for(state="hidden", timeout=5000)
            sh.locator(".fab").click()
            print("ok  swap from transfer list: only an unlisted, unsold tradeable with an untradeable club copy is swapped in; the untradeable goes to SBC storage (listed, sold, tradeable-copy and no-copy cards left alone); its button shows on the transfer list only, and hooking that screen keeps EA's superclass() calls working")
            sh.locator("button[data-a=start]").wait_for()
            sh.locator("button[data-a=close]").click()
            print("ok  club stocking: searches the list round-robin (a player with no listing waits for the next pass), skips players you own tradeable, buys the last listed card at or under the price from inside EA's search callback (and, if someone beats it, the next one up from the same results), sends new players to the club, swaps an untradeable club copy and moves it to SBC storage; imports FUTNEXT filters; Add rating adds a rating's regular golds, a player can be removed, and adding the rating again brings them back; Remove ones I own drops players with a tradeable club copy")
            print(f"ok  auto-bid filters: TOTW only bid on all {len(totw)} TOTW cards (none regular); 87 + TOTW bid on just the {len(totw87)} TOTW 87s; Silver alone bid on just the {len(silver)} silvers; no filter is refused as too broad, and 87 + Silver as a mismatch; a Hero in a Regular search is dropped after one look; by player name, it suggests the name and bids only on that player")
            assert {"dist/gx.js", "vendor/glpk/glpk.wasm"} <= set(api_hits), api_hits
            print("ok  private repo: the SBC solver's engine came through the extension with the token (public links all 404)")
        ext.close()

if errors:
    print("PAGE ERRORS:", errors); sys.exit(1)
print("ok  no page errors")
