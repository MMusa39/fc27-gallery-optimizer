// Game-style Gallery viewer. Builds one self-contained HTML page (data + solver + UI) that runs
// full-screen inside the Web App, or as a downloaded file after your Web App login expires.
(function (root) {
  const CSS = `
:root{--bg:#070c14;--bg2:#0d1522;--panel:#111c2b;--panel2:#16243a;--line:#22324a;--fg:#eef3f8;--mut:#8b9bb0;--acc:#22e3c3;--acc2:#7c5cff;
--S:#ffd25a;--A:#5ee38f;--B:#4fb4ff;--C:#b58cff;--D:#9aa7b6}
*{box-sizing:border-box}html,body{margin:0;height:100%}
body{background:radial-gradient(1200px 600px at 80% -10%,#15305a55,transparent),radial-gradient(900px 500px at -10% 110%,#2a175a44,transparent),var(--bg);
color:var(--fg);font:14px/1.4 "Segoe UI",system-ui,-apple-system,Roboto,sans-serif;overflow:hidden}
button{font:inherit;color:inherit;cursor:pointer}
.app{display:flex;flex-direction:column;height:100%}
header{display:flex;align-items:center;gap:14px;padding:12px 22px;background:linear-gradient(180deg,#0b1424,#08101b);border-bottom:1px solid var(--line);flex-wrap:wrap}
.back{background:#0f1a2b;border:1px solid var(--line);color:inherit;border-radius:50%;width:34px;height:34px;flex:none;font:400 26px/1 system-ui,sans-serif;padding:0 0 3px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center}
.back:hover{border-color:var(--acc);color:var(--acc)}
.logo{font-weight:900;letter-spacing:.18em;font-size:18px;background:linear-gradient(90deg,var(--acc),#8af7ff);-webkit-background-clip:text;background-clip:text;color:transparent;cursor:pointer}
.crumbs{display:flex;gap:6px;align-items:center;color:var(--mut);font-size:13px;flex-wrap:wrap}.crumbs a{color:var(--fg);cursor:pointer;text-decoration:none}.crumbs a:hover{color:var(--acc)}
.spacer{flex:1}
.search{background:var(--panel);border:1px solid var(--line);color:var(--fg);border-radius:20px;padding:7px 14px;width:220px;font:inherit}
.search:focus{outline:none;border-color:var(--acc)}
.btn{background:var(--panel2);border:1px solid var(--line);border-radius:8px;padding:7px 12px;font-size:13px;font-weight:600;white-space:nowrap}
.btn:hover{border-color:var(--acc)}.btn.pri{background:linear-gradient(180deg,#22e3c3,#14b59b);color:#04201b;border-color:transparent}
.btn:disabled{opacity:.45;cursor:default}
.tabs{display:flex;gap:4px;background:var(--panel);border-radius:9px;padding:3px}
.tabs button{background:none;border:0;padding:6px 12px;border-radius:7px;font-size:13px;font-weight:600;color:var(--mut)}
.tabs button.on{background:var(--panel2);color:var(--fg)}
.status{padding:6px 22px;font-size:12px;color:var(--mut);border-bottom:1px solid var(--line);background:#09111c;min-height:28px;display:flex;gap:10px;align-items:center}
.status .dot{width:8px;height:8px;border-radius:50%;background:var(--acc);box-shadow:0 0 8px var(--acc);animation:p 1s infinite alternate}@keyframes p{to{opacity:.3}}
main{flex:1;overflow:auto;padding:22px}
.wrap{max-width:1280px;margin:0 auto}
h1{font-size:24px;margin:0 0 4px;font-weight:800}h2{font-size:17px;margin:22px 0 10px}
.mut{color:var(--mut)}.small{font-size:12px}
.summary{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin:14px 0 22px}
.stat{background:linear-gradient(160deg,var(--panel2),var(--panel));border:1px solid var(--line);border-radius:12px;padding:12px 14px}
.stat b{display:block;font-size:22px;margin-top:2px}
.grid{display:grid;gap:14px}
.cats{grid-template-columns:repeat(auto-fill,minmax(260px,1fr))}
.tile{position:relative;background:linear-gradient(165deg,var(--panel2),var(--panel));border:1px solid var(--line);border-radius:14px;padding:14px;cursor:pointer;transition:transform .12s,border-color .12s;overflow:hidden}
.tile:hover{transform:translateY(-2px);border-color:var(--acc)}
.tile .icons{display:flex;gap:6px;height:46px;align-items:center;margin-bottom:10px}.tile .icons img{height:42px;max-width:56px;object-fit:contain}
.tile .name{font-weight:800;font-size:15px}
.bar{height:6px;background:#0a1220;border-radius:4px;overflow:hidden;margin:8px 0 6px}.bar i{display:block;height:100%;background:linear-gradient(90deg,var(--acc),#8af7ff);border-radius:4px}
.dist{display:flex;gap:5px;flex-wrap:wrap}.dist span{font-size:11px;font-weight:800;border-radius:5px;padding:1px 6px;background:#0a1220}
.gS{color:var(--S)}.gA{color:var(--A)}.gB{color:var(--B)}.gC{color:var(--C)}.gD{color:var(--D)}
.sets{grid-template-columns:repeat(auto-fill,minmax(210px,1fr))}
.set .icons img{height:52px}
.gbadge{position:absolute;top:12px;right:12px;min-width:34px;height:34px;padding:0 8px;border-radius:9px;display:grid;place-items:center;font-weight:900;font-size:17px;background:#0a1220;border:1px solid var(--line)}
.gbadge.S{background:linear-gradient(160deg,#ffe08a,#e0a91f);color:#3b2700;border:0}.gbadge.A{color:var(--A)}.gbadge.B{color:var(--B)}.gbadge.C{color:var(--C)}.gbadge.D{color:var(--D)}
.gbadge.wait{font-size:12px;color:var(--mut)}
.chip{display:inline-flex;align-items:center;gap:4px;font-size:11px;font-weight:700;border-radius:20px;padding:2px 8px;background:#0a1220;border:1px solid var(--line);white-space:nowrap}
.chip.ok{color:var(--acc);border-color:#1b5f57}.chip.tok{color:var(--S);border-color:#5e4a12}
.hero{display:flex;gap:18px;align-items:center;flex-wrap:wrap;background:linear-gradient(160deg,var(--panel2),var(--panel));border:1px solid var(--line);border-radius:16px;padding:18px 20px}
.hero .icons img{height:76px;max-width:96px;object-fit:contain}
.ladder{margin:18px 0 6px}
.ladder .track{position:relative;display:grid;grid-template-columns:repeat(5,1fr);gap:4px}
.ladder .seg{height:12px;background:#0a1220;border-radius:6px;overflow:hidden;position:relative}.ladder .seg i{position:absolute;inset:0;width:0;background:linear-gradient(90deg,var(--acc),#8af7ff)}
.ladder .labels{display:grid;grid-template-columns:repeat(5,1fr);gap:4px;margin-top:6px;font-size:12px}
.ladder .labels div{display:flex;gap:6px;align-items:baseline}.ladder .labels b{font-size:14px}
.tags{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}
.tag{font-size:12px;border-radius:8px;padding:5px 9px;background:var(--panel);border:1px solid var(--line)}
.tag b{color:var(--acc)}.tag.off{opacity:.5}.tag .nx{color:var(--mut);font-size:11px;margin-left:4px}
.cards{grid-template-columns:repeat(10,minmax(0,1fr));gap:16px 10px;margin-top:10px}
.cards .shell{width:100%;max-width:132px}
@media(max-width:1250px){.cards{grid-template-columns:repeat(8,minmax(0,1fr))}}
@media(max-width:1000px){.cards{grid-template-columns:repeat(6,minmax(0,1fr))}}
@media(max-width:760px){.cards{grid-template-columns:repeat(4,minmax(0,1fr))}}
@media(max-width:520px){.cards{grid-template-columns:repeat(3,minmax(0,1fr))}}
.tag[data-hl]{cursor:pointer;transition:border-color .12s}.tag[data-hl]:hover{border-color:var(--acc)}.tag.on{border-color:var(--acc);box-shadow:0 0 0 1px var(--acc) inset;opacity:1}
.hlbar{margin-top:10px;display:flex;align-items:center;gap:10px;flex-wrap:wrap;background:rgba(34,227,195,.08);border:1px solid rgba(34,227,195,.35);border-radius:10px;padding:8px 12px}
.hlon .fut:not(.lit){opacity:.28;filter:grayscale(.8)}.hlon .fut.lit .shell{filter:drop-shadow(0 0 10px rgba(34,227,195,.75)) drop-shadow(0 6px 10px rgba(0,0,0,.45))}
.lineup{position:relative}
.chip.allin{border-color:var(--acc);color:var(--acc)}
.ordbar{margin-top:10px;gap:10px;flex-wrap:wrap;align-items:center}
.ordseg{display:flex;gap:3px;background:var(--panel);border:1px solid var(--line);border-radius:9px;padding:3px}.ordseg button{background:none;border:0;color:var(--mut);border-radius:7px;padding:5px 10px;font-weight:600;font-size:12px;cursor:pointer}.ordseg button.on{background:var(--panel2);color:var(--fg)}
.fut .drag{position:absolute;top:0;left:4px;z-index:3;width:26px;height:30px;display:flex;align-items:center;justify-content:center;font-size:20px;color:#cfe3f7;background:rgba(10,18,30,.7);border-radius:7px;cursor:grab;touch-action:none;user-select:none}
.fut.dragging{opacity:.25}.fut.ghost{position:fixed;z-index:50;pointer-events:none;transform:rotate(-2deg) scale(1.04);opacity:.95}
.repl{font-size:10.5px;font-weight:700;color:#ffd36b;background:#3a2d12;border-radius:8px;padding:2px 7px;text-align:center;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.lineup.calc .grid{opacity:.3;pointer-events:none;filter:blur(1px)}
.calcmsg{position:sticky;top:40%;z-index:5;margin:10px auto 0;width:max-content;background:var(--panel2);border:1px solid var(--acc);border-radius:10px;padding:10px 16px;font-weight:700}
.lineup.fresh .grid{animation:fresh .45s ease-out}@keyframes fresh{from{opacity:.2;transform:translateY(6px)}to{opacity:1;transform:none}}
.flash{animation:fresh .45s ease-out}
.fut{display:flex;flex-direction:column;align-items:center;gap:5px;position:relative}
.fut .chk{position:absolute;top:2px;right:8px;z-index:3;width:24px;height:24px;accent-color:var(--acc);cursor:pointer}
.shell{position:relative;width:132px;aspect-ratio:.72;background:center/contain no-repeat;color:#fff;text-shadow:0 1px 2px rgba(0,0,0,.7);container-type:inline-size;filter:drop-shadow(0 6px 10px rgba(0,0,0,.45))}
.shell.noart{background:linear-gradient(160deg,#3a4c66,#162131);border-radius:14px;clip-path:polygon(50% 0,100% 7%,100% 88%,50% 100%,0 88%,0 7%)}
.shell.noart.gold{background:linear-gradient(160deg,#f6e3a0,#b38b33)}.shell.noart.silver{background:linear-gradient(160deg,#eef1f4,#97a2ac)}.shell.noart.bronze{background:linear-gradient(160deg,#e0b088,#8a5a35)}
.shell.dark{color:#2a2112;text-shadow:none}
.shell .ovr{position:absolute;left:17%;top:15%;font-weight:900;font-size:22cqi;line-height:1}
.shell .pos{position:absolute;left:18%;top:33%;font-size:9cqi;font-weight:800}
.shell .face{position:absolute;right:8%;top:11%;width:64%}
.shell .nm{position:absolute;left:6%;right:6%;top:60%;text-align:center;font-weight:900;font-size:10.5cqi;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.shell .gs{position:absolute;left:0;right:0;top:71%;text-align:center;font-size:8.5cqi;font-weight:700;opacity:.95}
.shell .ic{position:absolute;left:0;right:0;top:82%;display:flex;justify-content:center;gap:7%}.shell .ic img{height:10cqi}
.shell.holo::after{content:"";position:absolute;inset:3% 6%;border-radius:12px;mix-blend-mode:color-dodge;opacity:.6;pointer-events:none;
background:linear-gradient(115deg,transparent 20%,rgba(255,0,180,.55) 35%,rgba(0,220,255,.55) 50%,rgba(255,240,0,.55) 65%,transparent 80%);background-size:250% 250%;animation:h 3.5s linear infinite}
@keyframes h{from{background-position:100% 0}to{background-position:-150% 0}}
.fut .pills{display:flex;gap:4px;flex-wrap:wrap;justify-content:center;min-height:18px}
.pill{font-size:10px;font-weight:700;border-radius:9px;padding:1px 7px;white-space:nowrap}
.pill.fo{background:#2b1d3d;color:#c9a6ff}.pill.unk{background:#24303f;color:#9fb0c4}button.pill{border:0;cursor:pointer}.pill.club{background:#103528;color:#7fe0b0}.pill.past{background:#3a2d12;color:#f2c46d}.pill.holo{background:#0f2a3a;color:#8fd3ff}
.fut .acts{display:flex;gap:4px}.fut .acts button{background:var(--panel);border:1px solid var(--line);border-radius:6px;padding:2px 8px;font-size:11px}
.fut .acts button.on{background:var(--acc);color:#04201b;border-color:transparent}
.fut.done .shell{opacity:.35;filter:grayscale(1)}.fut.locked .shell{outline:2px solid var(--acc);outline-offset:3px;border-radius:14px}
.row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
textarea.code{width:100%;box-sizing:border-box;min-height:110px;margin-top:12px;background:#0b1320;color:#d7e6f7;border:1px solid var(--line);border-radius:10px;padding:10px;font:12px ui-monospace,Menlo,Consolas,monospace;word-break:break-all;resize:vertical}
.err{color:#ff9b9b;margin-top:8px}
.buy{margin-top:18px;background:linear-gradient(160deg,var(--panel2),var(--panel));border:1px solid var(--line);border-radius:16px;padding:16px 18px}
.gsel{display:flex;gap:4px}.gsel button{width:34px;height:30px;border-radius:8px;background:var(--panel);border:1px solid var(--line);font-weight:900;cursor:pointer;color:inherit}
.gsel button.on{border-color:var(--acc);box-shadow:0 0 0 1px var(--acc) inset}.gsel button:disabled{opacity:.3;cursor:default}
.plans{display:grid;gap:14px;margin-top:12px}.plan{border-top:1px solid var(--line);padding-top:12px}.plan h3{margin:0 0 8px}
.pill.price{background:#3a2d12;color:#ffd36b}details summary{cursor:pointer;color:var(--mut);margin-top:10px}
.spin{display:inline-block;width:10px;height:10px;border-radius:50%;background:var(--acc);margin-right:8px;animation:p 1s infinite alternate}
.note{background:#2a2108;border:1px solid #5e4a12;color:#f2d38a;border-radius:10px;padding:10px 12px;margin:12px 0}
.empty{color:var(--mut);padding:30px 0;text-align:center}
.note.good{background:#0f2c24;border-color:#1b6b58;color:#9ff0d6}.note.scan{background:#14243a;border-color:#2b4a72;color:#d7e6f7}
#gx-modal{position:fixed;inset:0;z-index:50;display:grid;place-items:center}
#gx-modal .mback{position:absolute;inset:0;background:rgba(2,6,12,.72)}
#gx-modal .mbox{position:relative;width:min(860px,94vw);max-height:88vh;overflow:auto;background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:20px 22px}
.fld{display:flex;flex-direction:column;gap:5px;margin-top:12px;font-size:12px;color:var(--mut)}
.fld input{background:var(--bg2);border:1px solid var(--line);border-radius:8px;color:var(--fg);padding:9px 11px;font:inherit}
.pick{grid-template-columns:repeat(auto-fill,minmax(128px,1fr));gap:14px 10px}
.pk{display:flex;flex-direction:column;align-items:center;gap:5px;cursor:pointer;border-radius:14px;padding:6px 2px;border:2px solid transparent}
.pk .shell{width:116px}.pk.on{border-color:#a57cff;background:#1d1530}.pk:not(.on) .shell{opacity:.8}
.bar i.indet{width:40%;animation:ind 1.1s ease-in-out infinite alternate}@keyframes ind{from{margin-left:0}to{margin-left:60%}}
.menu{position:relative}.menu .pop{position:absolute;right:0;top:110%;background:var(--panel2);border:1px solid var(--line);border-radius:10px;padding:6px;display:none;z-index:10;min-width:200px}
.menu.open .pop{display:block}.menu .pop button{display:block;width:100%;text-align:left;background:none;border:0;padding:8px 10px;border-radius:6px}.menu .pop button:hover{background:var(--panel)}
@media(max-width:700px){header{padding:10px 12px}main{padding:14px}.search{width:100%;order:9}.shell{width:118px}}
`;

  // The viewer app. Runs inside the generated page; `D` is the embedded data.
  function app() {
    const D = JSON.parse(document.getElementById("gx-data").textContent);
    const G = ["D", "C", "B", "A", "S"];
    const embedded = window.parent !== window;
    const acctId = D.account ? String(D.account.id) : "";
    const STATE_KEY = "gx-viewer-state-v1" + (acctId ? ":" + acctId : ""); // kept per FC account
    let st = {};
    try { st = JSON.parse(localStorage.getItem(STATE_KEY) || "{}"); } catch (_) {}
    st.locks = st.locks || {}; st.excl = st.excl || {}; st.ticks = st.ticks || {}; st.over = st.over || {};
    st.order = st.order || {}; // set key -> { mode: "game" } or { mode: "manual", ids: [...] }
    for (const k in D.conf || {}) {
      if (!st.locks[k] && D.conf[k].locked && D.conf[k].locked.length) st.locks[k] = D.conf[k].locked.slice();
      if (!st.excl[k] && D.conf[k].excluded && D.conf[k].excluded.length) st.excl[k] = D.conf[k].excluded.slice();
    }
    const save = () => { try { localStorage.setItem(STATE_KEY, JSON.stringify(st)); } catch (_) {} };

    // ---- data ----
    const P = D.prefix || "";
    const url = s => (s ? (/^(https?:|data:)/.test(s) ? s : P + s) : "");
    const unpack = a => {
      const c = { id: a[0], name: a[1], rating: a[2], score: a[3], league: a[4], club: a[5], nation: a[6], rareflag: a[7], pos: a[8],
        positions: a[9] ? a[9].split(",") : [], sm: a[10], wf: a[11], firstOwner: !!(a[12] & 1), holo: !!(a[12] & 2), inClub: !!(a[12] & 4), foKnown: !!(a[12] & 8),
        assetId: a[13], tier: { g: "gold", s: "silver", b: "bronze" }[a[14]], art: { p: url(a[15]), b: url(a[16]), f: url(a[17]), s: url(a[18]) } };
      c.playerId = c.assetId;
      c.foRaw = c.firstOwner; c.foKnownRaw = c.foKnown;
      if (a.length > 19) { c.price = a[19]; c.market = true; }
      return c;
    };
    const cards = D.cards.map(unpack);
    // Cards whose first-owner status EA doesn't report (they left your club before a sync).
    // Inside the Web App the extension's saved marks are the source of truth; a saved copy keeps its own.
    if (embedded) for (const id in st.over) { delete st.over[id].firstOwner; delete st.over[id].foAt; }
    // "Not first-owner" answers last only for this session (this browser tab); next time they're unknown again.
    const SESSION_KEY = "gx-notfo-session" + (acctId ? ":" + acctId : "");
    const sessionNo = new Set((() => { try { return JSON.parse(sessionStorage.getItem(SESSION_KEY) || "[]"); } catch (_) { return []; } })());
    const saveSession = () => { try { sessionStorage.setItem(SESSION_KEY, JSON.stringify([...sessionNo])); } catch (_) {} };
    function applyOverrides() {
      cards.forEach(c => {
        const o = st.over[c.id];
        c.sessionNo = false;
        if (o && o.firstOwner === true) { c.firstOwner = true; c.foKnown = true; }
        else {
          c.firstOwner = c.foRaw; c.foKnown = c.foKnownRaw;
          if (!c.foKnown && sessionNo.has(c.id)) { c.foKnown = true; c.sessionNo = true; }
        }
      });
    }
    applyOverrides();
    const unknownFO = cards.filter(c => !c.foKnown).length;
    const byId = new Map(cards.map(c => [c.id, c]));
    const sets = D.sets.map(s => Object.assign({}, s, { pool: s.el.map(i => cards[i]).filter(c => c.score > 0) }));
    const cats = D.cats;
    const tags = (D.tagDefs && GalleryTags.fromFutnext(D.tagDefs).length >= 15) ? GalleryTags.fromFutnext(D.tagDefs) : GalleryTags.TAGS;
    const fmt = n => Math.round(n).toLocaleString();
    const esc = t => String(t == null ? "" : t).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
    const gradeIdx = (grades, total) => { let g = -1; grades.forEach((t, i) => { if (total >= t) g = i; }); return g; };

    // ---- solving (lazy, cached) ----
    const res = {}; // set key -> { r, full }
    function solve(s, full) {
      const have = res[s.k];
      if (have && (have.full || !full)) return have.r;
      const size = Math.min(s.size, s.pool.length);
      const r = size > 0 ? GallerySolver.solve(s.pool, size, { tags, timeMs: full ? 900 : 60, lockedIds: st.locks[s.k] || [], excludedIds: st.excl[s.k] || [] }) : null;
      res[s.k] = { r: r && r.ok ? r : null, full };
      return res[s.k].r;
    }
    const queue = sets.filter(s => s.pool.length > 0).map(s => s.k);
    let bgTimer = null;
    function background() {
      clearTimeout(bgTimer);
      const t0 = performance.now();
      while (queue.length && performance.now() - t0 < 120) {
        const k = queue.shift(); const s = sets.find(x => x.k === k);
        if (s && !res[s.k]) solve(s, false);
      }
      refreshLive();
      if (queue.length) bgTimer = setTimeout(background, 30);
    }
    function prioritize(list) { list.forEach(s => { const i = queue.indexOf(s.k); if (i > 0) { queue.splice(i, 1); queue.unshift(s.k); } }); }

    function setInfo(s) {
      const r = res[s.k] && res[s.k].r;
      const complete = s.pool.length >= s.size;
      const gi = r && complete ? gradeIdx(s.grades, r.total) : -1;
      return { r, complete, gi, solved: !!res[s.k] || s.pool.length === 0 };
    }

    // ---- routing ----
    let route = (() => { try { return JSON.parse(localStorage.getItem("gx-viewer-route") || "null"); } catch (_) { return null; } })() || { v: "home" };
    let q = "";
    // Back always goes one level up (set -> its category -> home; cards -> home), back to where you'd scrolled.
    let flash = null; // one-line result shown on a set page after Save or Re-solve
    let hl = null;     // { k, id }: the bonus whose cards are highlighted
    let busySet = null, freshK = null;
    // Show "Calculating..." with the old lineup faded, solve, then redraw with a short refresh effect.
    function recalc(s, message, keepGoing) {
      busySet = s.k; flash = null; render();
      setTimeout(() => {
        delete res[s.k];
        const after = solve(s, true);
        busySet = null; freshK = s.k;
        const msg = message(after);
        if (msg) flash = { k: s.k, html: msg };
        if (route.v === "set" && route.k === s.k) render();
        freshK = null;
        if (keepGoing) background();
      }, 60);
    }
    const scrollAt = {};
    function go(r, y) {
      const m = document.querySelector("main");
      scrollAt[JSON.stringify(route)] = m.scrollTop;
      if (JSON.stringify(r) !== JSON.stringify(route)) { flash = null; hl = null; }
      route = r; try { localStorage.setItem("gx-viewer-route", JSON.stringify(r)); } catch (_) {}
      render(); m.scrollTop = y || 0;
    }
    function goBack() {
      q = "";
      const s = route.v === "set" && sets.find(x => x.k === route.k);
      const up = s ? { v: "cat", cat: s.cat } : { v: "home" };
      go(up, scrollAt[JSON.stringify(up)]);
    }

    // ---- rendering helpers ----
    const icons = list => list.filter(Boolean).slice(0, 3).map(u => `<img src="${esc(url(u))}" alt="" loading="lazy" onerror="this.remove()">`).join("");
    // ---- lineup order ----
    // The game's Autocomplete fills the set with your highest-scoring cards, highest first, and a swap
    // puts the new card in the old card's slot. "Game order" mirrors that: cards Autocomplete already
    // picked keep their slot; each card to add goes into the slot of a card it replaces.
    const gameRank = (a, b) => b.score - a.score || Number(a.id) - Number(b.id);
    function gameSlots(s, cardsIn) {
      // Ties: the game puts the lower player id (definition id) first.
      const byScore = gameRank;
      const auto = [...s.pool].sort(byScore).slice(0, s.size);
      const inLineup = new Set(cardsIn.map(c => c.id)), inAuto = new Set(auto.map(c => c.id));
      const adds = cardsIn.filter(c => !inAuto.has(c.id)).sort(byScore);
      const out = [], replaces = {};
      for (const a of auto) {
        if (inLineup.has(a.id)) out.push(a);
        else { const n = adds.shift(); if (n) { out.push(n); replaces[n.id] = a; } }
      }
      return { cards: out.concat(adds), replaces };
    }
    function arranged(s, r) {
      const o = st.order[s.k];
      if (o && o.mode === "game") return gameSlots(s, r.cards);
      if (o && o.mode === "manual" && Array.isArray(o.ids)) {
        const pos = new Map(o.ids.map((id, i) => [id, i]));
        return { cards: [...r.cards].sort((a, b) => (pos.has(a.id) ? pos.get(a.id) : 1e9) - (pos.has(b.id) ? pos.get(b.id) : 1e9) || b.score - a.score), replaces: o.replaces || {} };
      }
      return { cards: [...r.cards].sort(gameRank), replaces: {} };
    }

    function cardHTML(c, s, lit, replaced) {
      const a = c.art, dark = c.rareflag <= 1;
      const lk = s && (st.locks[s.k] || []).includes(c.id), done = s && st.ticks[s.k + ":" + c.id];
      return `<div class="fut${lk ? " locked" : ""}${done ? " done" : ""}${lit ? " lit" : ""}" data-id="${esc(c.id)}">
        ${s ? `<input type="checkbox" class="chk" title="Added in-game" data-tick="${esc(c.id)}" ${done ? "checked" : ""}><span class="drag" data-drag="${esc(c.id)}" title="Drag to move">\u2807</span>` : ""}
        <div class="shell${a.s ? "" : " noart " + (c.tier || "")}${dark ? " dark" : ""}${c.holo ? " holo" : ""}"${a.s ? ` style="background-image:url('${esc(a.s)}')"` : ""} title="${esc(c.name)}">
          <div class="ovr">${c.rating}</div><div class="pos">${esc(c.pos || "")}</div>
          ${a.p ? `<img class="face" src="${esc(a.p)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">` : ""}
          <div class="nm">${esc(c.name)}</div><div class="gs">${fmt(c.score)} pts</div>
          <div class="ic">${a.f ? `<img src="${esc(a.f)}" alt="" onerror="this.remove()">` : ""}${a.b ? `<img src="${esc(a.b)}" alt="" onerror="this.remove()">` : ""}</div>
        </div>
        <div class="pills">${!s ? `<button class="pill ${c.firstOwner ? "fo" : "unk"}" data-fo="${esc(c.id)}" title="${c.firstOwner && !(st.over[c.id] && st.over[c.id].firstOwner) ? "First-owner according to the game" : "Click to change"}">${c.firstOwner ? "1st owner" : c.sessionNo ? "Not 1st owner (this session)" : c.foKnown ? "Not 1st owner" : "1st owner?"}</button>` : c.firstOwner ? `<span class="pill fo">1st owner${c.foKnown ? "" : "?"}</span>` : !c.foKnown ? '<span class="pill unk">1st owner?</span>' : ""}${c.holo ? '<span class="pill holo">Holo</span>' : ""}${c.inClub ? '<span class="pill club">In club</span>' : '<span class="pill past">Gallery only</span>'}</div>
        ${replaced ? `<div class="repl" title="In the game, swap this card in for ${esc(replaced.name)}">\u21c4 replaces ${esc(replaced.name)} (${replaced.rating})</div>` : ""}
        ${s ? `<div class="acts"><button data-lock="${esc(c.id)}" class="${lk ? "on" : ""}">${lk ? "Locked" : "Lock"}</button><button data-excl="${esc(c.id)}">Exclude</button></div>` : ""}
      </div>`;
    }
    function gbadge(s) {
      const i = setInfo(s);
      if (s.pool.length === 0) return "";
      if (!i.solved) return `<div class="gbadge wait">\u2026</div>`;
      if (!i.complete) return `<div class="gbadge wait">${s.pool.length}/${s.size}</div>`;
      return `<div class="gbadge ${i.gi >= 0 ? G[i.gi] : ""}">${i.gi >= 0 ? G[i.gi] : "\u2013"}</div>`;
    }
    function setTile(s) {
      const i = setInfo(s), have = Math.min(s.pool.length, s.size);
      return `<div class="tile set" data-set="${esc(s.k)}" data-solved="${i.solved ? 1 : 0}">${gbadge(s)}
        <div class="icons">${icons([s.icon])}</div>
        <div class="name">${esc(s.name)}</div>
        <div class="bar"><i style="width:${(100 * have / s.size).toFixed(1)}%"></i></div>
        <div class="row small"><span class="mut">${i.complete ? "Ready to grade" : `${have}/${s.size} cards`}</span><span class="spacer"></span>
        ${i.r && i.complete ? `<span>${fmt(i.r.total)}</span>` : ""}${s.sTokens ? `<span class="chip tok">S \u00b7 ${s.sTokens}</span>` : ""}</div></div>`;
    }
    function totals(list) {
      let ready = 0, Sn = 0, tok = 0; const dist = [0, 0, 0, 0, 0];
      list.forEach(s => { const i = setInfo(s); if (i.complete && s.size) { ready++; if (i.gi >= 0) dist[i.gi]++; if (i.gi === 4) { Sn++; tok += s.sTokens || 0; } } });
      return { ready, Sn, tok, dist };
    }

    // ---- pages ----
    function pageHome() {
      const t = totals(sets);
      const matches = q ? sets.filter(s => s.name.toLowerCase().includes(q)) : null;
      return `<div class="wrap"><h1>Gallery</h1><div class="mut">Your best possible grade for every set, from every card you've owned.</div>
      <div class="summary">
        <div class="stat"><span class="mut small">Cards in Gallery history</span><b>${fmt(cards.length)}</b></div>
        <div class="stat"><span class="mut small">Sets ready to grade</span><b data-live="ready">${t.ready} / ${sets.length}</b></div>
        <div class="stat"><span class="mut small">Sets at S</span><b class="gS" data-live="S">${t.Sn}</b></div>
        <div class="stat"><span class="mut small">Tokens from S grades</span><b data-live="tok">${fmt(t.tok)}</b></div>
      </div>
      ${matches ? `<h2>Sets matching \u201c${esc(q)}\u201d</h2>${matches.length ? `<div class="grid sets">${matches.map(setTile).join("")}</div>` : `<div class="empty">No sets match.</div>`}` :
      `<div class="grid cats">${cats.map(c => {
        const list = sets.filter(s => s.cat === c.name), ct = totals(list);
        return `<div class="tile cat" data-cat="${esc(c.name)}"><div class="icons">${icons(c.icons)}</div>
          <div class="name">${esc(c.name)}</div>
          <div class="bar"><i style="width:${(100 * ct.ready / Math.max(1, list.length)).toFixed(1)}%"></i></div>
          <div class="row small"><span class="mut">${ct.ready}/${list.length} ready</span><span class="spacer"></span>
          <span class="dist">${[4, 3, 2, 1, 0].filter(g => ct.dist[g]).map(g => `<span class="g${G[g]}">${ct.dist[g]} ${G[g]}</span>`).join("")}</span></div></div>`;
      }).join("")}</div>`}</div>`;
    }
    function pageCat(name) {
      const list = sets.filter(s => s.cat === name);
      prioritize(list);
      const ct = totals(list);
      return `<div class="wrap"><h1>${esc(name)}</h1><div class="mut">${ct.ready} of ${list.length} sets ready to grade \u00b7 ${ct.Sn} at S</div>
        <div class="grid sets" style="margin-top:16px">${list.map(setTile).join("")}</div></div>`;
    }
    function requirement(s) {
      if (s.req[0] === "c") return `${s.size} ${s.name} players${s.mw ? " (men's or women's team)" : ""}`;
      if (s.req[0] === "l") return `${s.size} ${s.name} players`;
      const R = { 127: "Ones to Watch, Destined for Glory or Future Stars", 128: "POTM", 99: "Team of the Week", 102: "Heroes", 113: "Holographic", 114: "Squad Foundations", 116: "Bronze, Silver or Gold", 181: "Ultimate Scream", 198: "Hall of FUT", 197: "Icon", 256: "Barclaysmen" };
      return `${s.size} ${R[s.id] || s.name} players`;
    }
    function pageSet(k) {
      const s = sets.find(x => x.k === k);
      if (!s) return `<div class="empty">Set not found.</div>`;
      const r = solve(s, true);
      const complete = s.pool.length >= s.size;
      const gi = r && complete ? gradeIdx(s.grades, r.total) : -1;
      const next = gi < 4 ? s.grades[gi + 1] : null;
      const fill = i => { if (!r) return 0; const lo = i === 0 ? 0 : s.grades[i - 1], hi = s.grades[i]; return Math.max(0, Math.min(1, (r.total - lo) / Math.max(1, hi - lo))); };
      const ticks = r ? r.cards.filter(c => st.ticks[s.k + ":" + c.id]).length : 0;
      const hlTag = hl && hl.k === s.k && r ? r.tags.find(t => t.id === hl.id) : null;
      const hlSet = hlTag ? new Set(hlTag.members || []) : null;
      const calc = busySet === s.k;
      const tagsHtml = r ? r.tags.filter(t => t.pct > 0 || t.nextAt).sort((a, b) => b.bonus - a.bonus).map(t =>
        `<span class="tag${t.counted ? "" : " off"}${hlTag && hlTag.id === t.id ? " on" : ""}" data-hl="${esc(t.id)}" title="Show the cards that count toward ${esc(t.label)}">${esc(t.label)} ${t.pct ? `<b>+${t.pct}%</b> ${t.counted ? "+" + fmt(t.bonus) : "(not counted)"}` : ""}<span class="nx">${t.count} card${t.count === 1 ? "" : "s"}${t.nextAt ? ` \u00b7 ${t.nextAt} \u2192 ${t.nextPct}%` : ""}</span></span>`).join("") : "";
      return `<div class="wrap">
        <div class="hero"><div class="icons">${icons([s.icon])}</div>
          <div style="flex:1;min-width:220px"><h1>${esc(s.name)}</h1><div class="mut">${esc(s.cat)} \u00b7 Requires ${esc(requirement(s))}</div>
          <div class="row" style="margin-top:8px">${complete ? '<span class="chip ok">Ready to grade</span>' : `<span class="chip">${s.pool.length}/${s.size} cards \u00b7 ${s.size - s.pool.length} more needed</span>`}
          ${s.sTokens ? `<span class="chip tok">S grade pays ${s.sTokens} tokens</span>` : ""}</div></div>
          ${r ? `<div style="text-align:right"><div class="mut small">${complete ? "Best grade" : "Score so far"}</div><div style="font-size:40px;font-weight:900" class="${gi >= 0 ? "g" + G[gi] : ""}">${complete ? (gi >= 0 ? G[gi] : "\u2013") : ""}</div><div style="font-weight:800">${fmt(r.total)} pts</div></div>` : ""}
        </div>
        ${flash && flash.k === s.k ? `<div class="note good flash">${flash.html}</div>` : ""}
        ${confirmBanner(s, r, complete)}
        ${!complete ? `<div class="note">You need ${s.size - s.pool.length} more eligible card${s.size - s.pool.length === 1 ? "" : "s"} before this set can be graded. These are the best cards you have for it so far.</div>` : ""}
        ${r ? `<div class="ladder"><div class="track">${s.grades.map((t, i) => `<div class="seg"><i style="width:${(fill(i) * 100).toFixed(1)}%"></i></div>`).join("")}</div>
          <div class="labels">${s.grades.map((t, i) => `<div><b class="g${G[i]}">${G[i]}</b><span class="mut">${fmt(t)}</span></div>`).join("")}</div></div>
          <div class="mut small">${complete && next ? `${G[gi + 1]} needs ${fmt(next)} \u00b7 ${fmt(next - r.total)} to go` : complete ? "Top grade reached" : ""}</div>
        <div class="summary">
          <div class="stat"><span class="mut small">Base score</span><b>${fmt(r.base)}</b></div>
          <div class="stat"><span class="mut small">Tag bonus (top 10)</span><b>${fmt(r.bonus)}</b></div>
          <div class="stat"><span class="mut small">vs. highest-score pick</span><b style="color:var(--acc)">${r.total - r.autocompleteTotal >= 0 ? "+" : ""}${fmt(r.total - r.autocompleteTotal)}</b></div>
          <div class="stat"><span class="mut small">Added in-game</span><b>${ticks} / ${r.cards.length}</b></div>
        </div>
        ${buyPanel(s, r, gi, complete)}
        <h2>Bonuses</h2><div class="mut small" style="margin:-4px 0 8px">Tap a bonus to highlight its cards.</div><div class="tags">${tagsHtml || '<span class="mut">None</span>'}</div>
        ${hlTag ? `<div class="hlbar"><span><b>${esc(hlTag.label)}</b>: ${(hlTag.members || []).length} card${(hlTag.members || []).length === 1 ? "" : "s"} highlighted below.</span><button class="btn" data-hl="${esc(hlTag.id)}">Clear</button></div>` : ""}
        <div class="row" style="margin-top:18px"><h2 style="margin:0">Cards to add</h2><span class="spacer"></span>
          <button class="btn" data-act="resolve" ${calc ? "disabled" : ""}>${calc ? '<span class="spin"></span>Calculating\u2026' : "Re-solve"}</button>
          ${(st.excl[s.k] || []).length ? `<button class="btn" data-act="clearexcl">Clear ${st.excl[s.k].length} excluded</button>` : ""}
          ${ticks ? `<button class="btn" data-act="clearticks">Clear ticks</button>` : ""}</div>
        <div class="mut small" style="margin-top:4px">${s.pool.length <= s.size ? `You have exactly ${s.pool.length} eligible card${s.pool.length === 1 ? "" : "s"} for this ${s.size}-card set, so all of them go in. ` : ""}Tick a card once you've added it in-game. Lock keeps a card in, Exclude keeps it out.</div>
        <div class="lineup${calc ? " calc" : ""}${freshK === s.k ? " fresh" : ""}">${calc ? '<div class="calcmsg"><span class="spin"></span>Calculating the best lineup\u2026</div>' : ""}
          ${(() => { const o = st.order[s.k] || {}, ar = arranged(s, r), nrep = Object.keys(ar.replaces).filter(id => ar.cards.some(c => c.id === id)).length;
            return `<div class="row ordbar"><span class="mut small">Order:</span>
              <div class="ordseg"><button data-order="score" class="${!o.mode ? "on" : ""}">By score</button><button data-order="game" class="${o.mode === "game" ? "on" : ""}">Game order</button>${o.mode === "manual" ? '<button class="on" disabled>Custom</button>' : ""}</div>
              <span class="mut small">${o.mode === "game" ? (nrep ? `Start from the game's Autocomplete, then swap in the ${nrep} card${nrep === 1 ? "" : "s"} marked \u21c4 in the same spot.` : "Same cards as the game's Autocomplete.") : "Drag a card by its \u2807 handle to move it."}</span></div>
            <div class="grid cards${hlSet ? " hlon" : ""}" data-grid="${esc(s.k)}">${ar.cards.map(c => cardHTML(c, s, hlSet && hlSet.has(c.id), ar.replaces[c.id])).join("")}</div>`; })()}</div>` : `<div class="empty">You don't have any eligible cards for this set yet.</div>${buyPanel(s, null, -1, false)}`}
      </div>`;
    }
    function pageCards() {
      const list = cards.filter(c => !q || c.name.toLowerCase().includes(q)).sort((a, b) => b.score - a.score);
      return `<div class="wrap"><h1>Your cards</h1><div class="mut">${fmt(cards.length)} cards in your Gallery history${q ? ` \u00b7 ${list.length} match` : ""}. Showing the top ${Math.min(list.length, 240)} by Gallery score. Click a card's first-owner label to change it.</div>
        ${unknownFO ? `<div class="note">${unknownFO} card${unknownFO === 1 ? "" : "s"} have an unknown first-owner status (\u201c1st owner?\u201d): the extension hasn't seen a first-owner copy of them. The Gallery counts a card as first-owner if you ever packed it, even if the copy you have now was bought. In-game, first-owner cards show a small triangle badge.
          Mark the first-owner ones from a set's page (\u201cMark first owners\u201d), or click a card's label here.</div>` : ""}
        <div class="note scan"><b>Using a phone and a computer?</b> Each device keeps its own first-owner marks. Copy a share code here and add it on your other device (signed in to the same FC account) to bring them across.
          <div class="row" style="margin-top:10px"><button class="btn" data-act="sharecode">Copy share code</button><button class="btn" data-act="addcode">Add code from another device</button></div></div>
        <div class="grid cards">${list.slice(0, 240).map(c => cardHTML(c, null)).join("")}</div></div>`;
    }

    // ---- confirming first owners: the user marks which unknown cards are first-owner ----
    const names = D.names || { n: {}, c: {} };
    let confirm = null; // { setKey, picked:Set, showAll }
    function unknownFor(s) {
      const lineup = new Set(res[s.k] && res[s.k].r ? res[s.k].r.cards.map(c => c.id) : []);
      return s.pool.filter(c => !c.foKnown)
        .map(c => ({ c, inLineup: lineup.has(c.id) }))
        .sort((a, b) => (b.inLineup ? 1 : 0) - (a.inLineup ? 1 : 0) || b.c.score - a.c.score);
    }
    function confirmBanner(s, r, complete) {
      if (!complete) return "";
      const unknown = unknownFor(s);
      if (!unknown.length) return "";
      const inLineup = unknown.filter(u => u.inLineup).length;
      return `<div class="note scan"><b>${unknown.length} eligible card${unknown.length === 1 ? "" : "s"} for this set ${unknown.length === 1 ? "has" : "have"} an unknown first-owner status</b>${inLineup ? ` (${inLineup} in the lineup below)` : ""}. The extension hasn't seen a first-owner copy of them (the Gallery counts a card you ever packed, even if the copy you have now was bought), so they're counted without the First Owner bonus.
        <div style="margin-top:6px">Check them in the game's Gallery (first-owner cards show a small triangle with a 1) and mark the ones that are. The rest count as not first-owner for this session.</div>
        <div class="row" style="margin-top:10px"><button class="btn pri" data-act="confirm">Mark first owners</button></div></div>`;
    }
    function modal(html) {
      let m = document.getElementById("gx-modal");
      if (!html) { if (m) m.remove(); return; }
      if (!m) { m = document.createElement("div"); m.id = "gx-modal"; document.body.appendChild(m); }
      const keep = m.querySelector(".mbox") ? m.querySelector(".mbox").scrollTop : 0;
      m.innerHTML = `<div class="mback" data-act="mclose"></div><div class="mbox">${html}</div>`;
      m.querySelector(".mbox").scrollTop = keep;
    }
    function showConfirm(s) {
      const list = unknownFor(s);
      const LIMIT = 60;
      const shown = confirm.showAll ? list : list.slice(0, LIMIT);
      const n = confirm.picked.size;
      modal(`<h2 style="margin-top:0">${esc(s.name)}: which of these are first-owner?</h2>
        <div class="mut small">Tap every card that shows the first-owner badge in-game (a small triangle with a 1). First-owner cards are saved for good. Cards you leave unticked count as not first-owner for this session only; next time they're unknown again. ${list.some(u => u.inLineup) ? "Cards in the suggested lineup are listed first." : "Highest-scoring cards are listed first."}</div>
        <div class="grid cards pick">${shown.map(({ c, inLineup }) => `<div class="pk${confirm.picked.has(c.id) ? " on" : ""}" data-pick="${esc(c.id)}">
            ${pickTile(c)}<div class="pills">${inLineup ? '<span class="pill club">In lineup</span>' : ""}<span class="pill ${confirm.picked.has(c.id) ? "fo" : "unk"}">${confirm.picked.has(c.id) ? "1st owner" : "Not 1st owner"}</span></div></div>`).join("")}</div>
        ${list.length > shown.length ? `<div class="row" style="justify-content:center;margin-top:10px"><button class="btn" data-act="showall">Show all ${list.length} cards</button></div>` : ""}
        <div class="row" style="margin-top:14px;position:sticky;bottom:-20px;background:var(--panel);padding:10px 0">
          <span class="mut small">${n} first-owner \u00b7 ${list.length - n} not (for this session${list.length > shown.length ? `, including the ${list.length - shown.length} not shown` : ""})</span><span class="spacer"></span>
          <button class="btn" data-act="mclose">Cancel</button><button class="btn pri" data-act="confirmsave">Save</button></div>`);
    }
    function pickTile(c) {
      const a = c.art, dark = c.rareflag <= 1;
      return `<div class="shell${a.s ? "" : " noart " + (c.tier || "")}${dark ? " dark" : ""}${c.holo ? " holo" : ""}"${a.s ? ` style="background-image:url('${esc(a.s)}')"` : ""}>
        <div class="ovr">${c.rating}</div><div class="pos">${esc(c.pos || "")}</div>
        ${a.p ? `<img class="face" src="${esc(a.p)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">` : ""}
        <div class="nm">${esc(c.name)}</div><div class="gs">${fmt(c.score)} pts</div>
        <div class="ic">${a.f ? `<img src="${esc(a.f)}" alt="" onerror="this.remove()">` : ""}${a.b ? `<img src="${esc(a.b)}" alt="" onerror="this.remove()">` : ""}</div></div>`;
    }
    function saveConfirm(s) {
      const shown = unknownFor(s); // unmarked cards, shown or not, count as not first-owner this session
      const patches = shown.filter(({ c }) => confirm.picked.has(c.id)).map(({ c }) => ({ id: c.id, patch: { firstOwner: true } }));
      const before = res[s.k] && res[s.k].r ? res[s.k].r.total : null;
      shown.filter(({ c }) => !confirm.picked.has(c.id)).forEach(({ c }) => sessionNo.add(c.id));
      saveSession();
      patches.forEach(p => { st.over[p.id] = Object.assign({}, st.over[p.id], p.patch); });
      save(); applyOverrides();
      if (embedded) window.parent.postMessage({ gx: "cmd", cmd: "overrides", list: patches }, "*");
      for (const k in res) if (k !== s.k) delete res[k];
      queue.length = 0; sets.forEach(x => x.pool.length && queue.push(x.k));
      confirm = null; modal(null);
      const n = patches.length, rest = shown.length - n;
      recalc(s, after => `Saved ${n} first owner${n === 1 ? "" : "s"}${rest ? `; ${rest} other${rest === 1 ? "" : "s"} count${rest === 1 ? "s" : ""} as not first-owner this session` : ""}.` +
        (before != null && after ? ` Score ${fmt(before)} \u2192 <b>${fmt(after.total)}</b> pts.` : ""), true);
    }

    // ---- cheapest way to reach a grade (your cards + cards to buy) ----
    const mkt = {};   // set key -> { cards, at } or { error }
    for (const k in D.market || {}) if (D.market[k].length) mkt[k] = { cards: D.market[k].map(unpack), at: Date.parse(D.generatedAt) };
    const cheap = {}; // set key -> { g, busy, out }
    const plat = D.priceInfo && D.priceInfo.platform === "pc" ? "PC" : "console";
    function buyPanel(s, r, gi, complete) {
      if (complete && gi >= 4) return "";
      const cs = cheap[s.k] || {};
      const g = cs.g ?? Math.min(4, Math.max(complete ? gi + 1 : 0, 0));
      const m = mkt[s.k];
      let body = "";
      if (cs.busy) body = `<div class="mut" style="margin-top:10px"><span class="spin"></span>${esc(cs.busy)}</div>`;
      else if (cs.error) body = `<div class="err">${esc(cs.error)}</div>`;
      else if (cs.out && cs.out.g === g) body = cheapResult(s, cs.out, g);
      return `<div class="buy"><div class="row"><h2 style="margin:0">Cheapest way to grade</h2>
          <div class="gsel">${G.map((x, i) => `<button class="g${x}${i === g ? " on" : ""}" data-tgt="${i}" ${complete && gi >= i ? "disabled" : ""}>${x}</button>`).join("")}</div>
          <span class="spacer"></span><button class="btn pri" data-act="cheap" ${cs.busy ? "disabled" : ""}>Find cheapest</button></div>
        <div class="mut small" style="margin-top:6px">Your cards plus cards on the transfer market (${plat} prices from FUTNEXT${m && m.at ? `, ${ago(m.at)}` : ""}). Bought cards are never first-owner. A bought card can be sold again once it's in your Gallery history, so the dearest card is the most coins you need at once.</div>
        ${body}</div>`;
    }
    const ago = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`; };
    function cheapResult(s, out, g) {
      if (!out.ok) return `<div class="note">Even buying from the ${fmt(mkt[s.k] ? mkt[s.k].cards.length : 0)} priced cards, the best possible is ${fmt(out.best)} pts, short of ${G[g]} (${fmt(s.grades[g])}).</div>`;
      if (out.already) return `<div class="note good">Your own cards already reach ${G[g]}. No buying needed.</div>`;
      const same = out.lowPeak.buy.map(c => c.id).join() === out.lowTotal.buy.map(c => c.id).join();
      const plans = same ? [["Cheapest plan", out.lowPeak]] : [["Fewest coins at once", out.lowPeak], ["Fewest coins in total", out.lowTotal]];
      return `<div class="plans">${plans.map(([title, p]) => {
        const pg = gradeIdx(s.grades, p.total);
        return `<div class="plan"><h3>${title}</h3>
          <div class="summary">
            <div class="stat"><span class="mut small">Most coins at once</span><b>${fmt(p.peakPrice)}</b></div>
            <div class="stat"><span class="mut small">All buys added up</span><b>${fmt(p.totalPrice)}</b></div>
            <div class="stat"><span class="mut small">Lost to EA's 5% tax if you resell</span><b>\u2248${fmt(p.resaleLoss)}</b></div>
            <div class="stat"><span class="mut small">Score</span><b><span class="g${G[pg] || ""}">${G[pg] || ""}</span> ${fmt(p.total)}</b></div>
          </div>
          <div class="mut small" style="margin:8px 0">Buy ${p.buy.length} card${p.buy.length === 1 ? "" : "s"}, most expensive first; the other ${p.cards.length - p.buy.length} are yours.</div>
          <div class="grid cards">${p.buy.map(c => `<div class="pk">${pickTile(c)}<div class="pills"><span class="pill price">${fmt(c.price)} coins</span></div></div>`).join("")}</div>
          <details><summary>Full lineup</summary><div class="grid cards">${p.cards.map(c => `<div class="pk">${pickTile(c)}<div class="pills">${c.price > 0 ? `<span class="pill price">${fmt(c.price)} coins</span>` : '<span class="pill club">Yours</span>'}</div></div>`).join("")}</div></details>
        </div>`;
      }).join("")}</div>`;
    }
    function startCheap(s) {
      const cs = cheap[s.k] = Object.assign(cheap[s.k] || {}, { error: null, out: null });
      if (cs.g === undefined) { const r = res[s.k] && res[s.k].r; const gi = r && s.pool.length >= s.size ? gradeIdx(s.grades, r.total) : -1; cs.g = Math.min(4, gi + 1); }
      const m = mkt[s.k];
      if (embedded && !(m && m.cards && Date.now() - m.at < 60 * 60e3)) {
        cs.busy = "Getting prices from FUTNEXT\u2026"; render();
        window.parent.postMessage({ gx: "cmd", cmd: "prices", k: s.k }, "*");
        return;
      }
      if (!m || !m.cards) { cs.error = "This saved copy has no prices for this set. Open it in the Web App (with FUTNEXT) to get prices."; render(); return; }
      computeCheap(s);
    }
    function computeCheap(s) {
      const cs = cheap[s.k];
      cs.busy = "Working out the cheapest lineups\u2026"; cs.error = null; render();
      setTimeout(() => {
        const excl = new Set(st.excl[s.k] || []);
        const out = GallerySolver.cheapest(s.pool.filter(c => !excl.has(c.id)), mkt[s.k].cards, s.size, s.grades[cs.g], { tags });
        out.g = cs.g; cs.out = out; cs.busy = null;
        if (route.v === "set" && route.k === s.k) render();
      }, 40);
    }
    window.addEventListener("message", e => {
      const m = e.data;
      if (!m || m.gx !== "market") return;
      const cs = cheap[m.k];
      if (m.error) { if (cs) { cs.busy = null; cs.error = m.error; } }
      else mkt[m.k] = { cards: m.cards.map(unpack), at: m.at };
      const s = sets.find(x => x.k === m.k);
      if (cs && cs.busy && !m.error && s) computeCheap(s); else render();
    });

    // ---- drag to reorder the lineup ----
    let drag = null;
    document.addEventListener("pointerdown", e => {
      const h = e.target.closest("[data-drag]");
      if (!h || route.v !== "set") return;
      const tile = h.closest(".fut"), grid = h.closest("[data-grid]");
      if (!tile || !grid) return;
      e.preventDefault();
      const rect = tile.getBoundingClientRect();
      const ghost = tile.cloneNode(true);
      ghost.classList.add("ghost");
      Object.assign(ghost.style, { width: rect.width + "px", left: rect.left + "px", top: rect.top + "px" });
      document.body.appendChild(ghost);
      tile.classList.add("dragging");
      drag = { id: tile.dataset.id, tile, grid, ghost, dx: e.clientX - rect.left, dy: e.clientY - rect.top, pid: e.pointerId };
      try { h.setPointerCapture(e.pointerId); } catch (_) {}
    });
    document.addEventListener("pointermove", e => {
      if (!drag || e.pointerId !== drag.pid) return;
      e.preventDefault();
      drag.ghost.style.left = e.clientX - drag.dx + "px"; drag.ghost.style.top = e.clientY - drag.dy + "px";
      // Move the placeholder in front of (or after) the card under the pointer.
      drag.ghost.style.display = "none";
      const over = document.elementFromPoint(e.clientX, e.clientY);
      drag.ghost.style.display = "";
      const t = over && over.closest(".fut");
      if (t && t !== drag.tile && t.parentElement === drag.grid) {
        const r = t.getBoundingClientRect();
        drag.grid.insertBefore(drag.tile, e.clientX > r.left + r.width / 2 ? t.nextSibling : t);
      }
      // Scroll when dragging near the top or bottom.
      const m = document.querySelector("main"), mr = m.getBoundingClientRect();
      if (e.clientY < mr.top + 50) m.scrollTop -= 12; else if (e.clientY > mr.bottom - 50) m.scrollTop += 12;
    }, { passive: false });
    function endDrag(e) {
      if (!drag || (e && e.pointerId !== drag.pid)) return;
      const { grid, ghost, tile } = drag; drag = null;
      ghost.remove(); tile.classList.remove("dragging");
      const s = sets.find(x => x.k === grid.dataset.grid);
      if (!s) return;
      const ids = [...grid.querySelectorAll(".fut")].map(el => el.dataset.id);
      // Keep the "replaces" labels from game order when switching to a custom order.
      const was = res[s.k] && res[s.k].r ? arranged(s, res[s.k].r).replaces : {};
      const replaces = {}; for (const id in was) replaces[id] = was[id];
      st.order[s.k] = { mode: "manual", ids, replaces };
      save(); render();
    }
    document.addEventListener("pointerup", endDrag);
    document.addEventListener("pointercancel", endDrag);

    // ---- moving first-owner marks between devices (same FC account) ----
    function shareCode() {
      const ids = cards.filter(c => c.firstOwner && /^\d+$/.test(c.id)).map(c => Number(c.id).toString(36));
      return { code: "GX1:" + acctId + ":" + ids.join(","), n: ids.length };
    }
    function showShare() {
      const { code, n } = shareCode();
      modal(`<h2 style="margin-top:0">Share first-owner marks</h2>
        <div class="mut small">This code lists the ${fmt(n)} first-owner card${n === 1 ? "" : "s"} known on this device${D.account && D.account.name ? ` for ${esc(D.account.name)}` : ""}. Send it to your other device (for example in a note or a message to yourself), then paste it under \u201cAdd code from another device\u201d on the Cards page there.</div>
        <textarea class="code" id="gx-code" readonly>${esc(code)}</textarea>
        <div class="row" style="margin-top:10px"><span class="spacer"></span>${navigator.share ? '<button class="btn" data-act="sharesend">Share\u2026</button>' : ""}
          <button class="btn" data-act="mclose">Close</button><button class="btn pri" data-act="sharecopy">Copy</button></div>`);
    }
    function copyCode(btn) {
      const ta = document.getElementById("gx-code");
      const done = () => { btn.textContent = "Copied"; };
      const fallback = () => { ta.focus(); ta.select(); ta.setSelectionRange(0, ta.value.length); try { if (document.execCommand("copy")) done(); else btn.textContent = "Select the code and copy it"; } catch (_) { btn.textContent = "Select the code and copy it"; } };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(ta.value).then(done, fallback); else fallback();
    }
    function showAdd(err) {
      modal(`<h2 style="margin-top:0">Add first-owner marks from another device</h2>
        <div class="mut small">On your other device, open Cards \u203a Copy share code, then paste the code here. It must come from the same FC account${D.account && D.account.name ? ` (${esc(D.account.name)})` : ""}.</div>
        <textarea class="code" id="gx-paste" placeholder="GX1:\u2026"></textarea>${err ? `<div class="err">${esc(err)}</div>` : ""}
        <div class="row" style="margin-top:10px"><span class="spacer"></span><button class="btn" data-act="mclose">Cancel</button><button class="btn pri" data-act="addsave">Add</button></div>`);
    }
    function addCode() {
      const text = (document.getElementById("gx-paste") || {}).value || "";
      const m = text.replace(/\s+/g, "").match(/GX1:([^:]*):([0-9a-z,]*)/i);
      if (!m) { showAdd("That doesn't look like a share code. It starts with GX1:"); return; }
      if (m[1] !== acctId) { showAdd("This code is from a different FC account, so it can't be added here."); return; }
      const ids = m[2].split(",").filter(Boolean).map(x => String(parseInt(x, 36))).filter(x => x !== "NaN");
      const here = ids.filter(id => byId.has(id) && !byId.get(id).firstOwner);
      here.forEach(id => { st.over[id] = Object.assign({}, st.over[id], { firstOwner: true }); sessionNo.delete(id); });
      saveSession(); save(); applyOverrides();
      if (embedded) window.parent.postMessage({ gx: "cmd", cmd: "importFO", ids }, "*");
      else {
        const missing = ids.filter(id => !byId.has(id)).length;
        document.querySelector(".status").textContent = `Added ${here.length} first-owner mark${here.length === 1 ? "" : "s"}.` + (missing ? ` ${missing} card${missing === 1 ? " isn't" : "s aren't"} in this saved copy.` : "");
      }
      for (const k in res) delete res[k]; queue.length = 0; sets.forEach(x => x.pool.length && queue.push(x.k));
      modal(null); render();
    }

    // ---- shell ----
    function header() {
      const crumbs = [`<a data-go="home">Gallery</a>`];
      if (route.v === "cat") crumbs.push(`\u203a <a>${esc(route.cat)}</a>`);
      if (route.v === "set") { const s = sets.find(x => x.k === route.k); if (s) crumbs.push(`\u203a <a data-cat="${esc(s.cat)}">${esc(s.cat)}</a> \u203a <a>${esc(s.name)}</a>`); }
      return `${route.v !== "home" ? '<button class="back" data-act="back" title="Back" aria-label="Back">\u2039</button>' : ""}<span class="logo" data-go="home">GALLERY</span>
        <div class="tabs"><button data-go="home" class="${route.v !== "cards" ? "on" : ""}">Sets</button><button data-go="cards" class="${route.v === "cards" ? "on" : ""}">Cards</button></div>
        <div class="crumbs">${route.v === "cards" ? "" : crumbs.join(" ")}</div><span class="spacer"></span>
        <input class="search" placeholder="${route.v === "cards" ? "Search cards" : "Search sets"}" value="${esc(q)}">
        ${D.account && D.account.name ? `<span class="chip acct" title="FC account${D.signedIn || !embedded ? "" : " (not signed in: showing saved cards)"}">${esc(D.account.name)}</span>` : ""}
        ${embedded ? `<button class="btn pri" data-cmd="syncGallery" ${D.busy ? "disabled" : ""}>Sync</button>
          <div class="menu"><button class="btn" data-menu>\u22ef</button><div class="pop">
            <button data-cmd="syncClub">Sync club only</button><button data-cmd="syncGallery">Sync club + Gallery history</button><button data-cmd="stop">Stop sync</button>
            <button data-cmd="download">Download for offline use</button><button data-cmd="backup">Back up card history</button><button data-cmd="restore">Restore backup</button>${!D.signedIn && (D.accounts || []).length > 1 ? (D.accounts || []).filter(a => a.id !== acctId).map(a => `<button data-cmd="account" data-acct="${esc(a.id)}">Show ${esc(a.name || "account " + a.id)}</button>`).join("") : ""}</div></div>
          <button class="btn" data-cmd="close" title="Close">\u2715</button>`
        : `<span class="chip" title="This is a saved copy. Open the Web App to sync new cards.">Saved ${esc(new Date(D.generatedAt).toLocaleString())}</span>
`}`;
    }
    function render() {
      document.querySelector("header").innerHTML = header();
      const m = document.querySelector("main"), y = m.scrollTop;
      m.innerHTML = route.v === "cat" ? pageCat(route.cat) : route.v === "set" ? pageSet(route.k) : route.v === "cards" ? pageCards() : pageHome();
      m.scrollTop = y; // redraws (ticks, solving finishing) keep your place
      const sInput = document.querySelector(".search");
      sInput.oninput = e => { q = e.target.value.toLowerCase(); const pos = e.target.selectionStart; if (route.v !== "cards" && route.v !== "home") route = { v: "home" }; render(); const i = document.querySelector(".search"); i.focus(); i.setSelectionRange(pos, pos); };
      if (!queue.length) return; background();
    }
    function refreshLive() {
      // update grade badges / totals in place while background solving runs
      document.querySelectorAll("[data-set]").forEach(el => { const s = sets.find(x => x.k === el.dataset.set); if (s && res[s.k] && el.dataset.solved !== "1") { el.outerHTML = setTile(s); } });
      if (route.v === "home" && !q) {
        const t = totals(sets);
        const set = (k, v) => { const e = document.querySelector(`[data-live="${k}"]`); if (e) e.textContent = v; };
        set("ready", `${t.ready} / ${sets.length}`); set("S", t.Sn); set("tok", fmt(t.tok));
        if (!queue.length) render();
      }
    }

    document.addEventListener("click", e => {
      const t = e.target.closest("[data-go],[data-cat],[data-set],[data-cmd],[data-menu],[data-act],[data-lock],[data-excl],[data-tick],[data-fo],[data-pick],[data-tgt],[data-hl],[data-order]");
      document.querySelectorAll(".menu.open").forEach(m => { if (!t || !m.contains(t)) m.classList.remove("open"); });
      if (!t) return;
      if (t.dataset.menu !== undefined) { t.parentElement.classList.toggle("open"); return; }
      if (t.dataset.tick !== undefined) { const key = route.k + ":" + t.dataset.tick; st.ticks[key] = t.checked; if (!t.checked) delete st.ticks[key]; save(); render(); return; }
      if (t.dataset.cmd) { if (t.dataset.cmd === "download" && !embedded) return; window.parent.postMessage({ gx: "cmd", cmd: t.dataset.cmd, id: t.dataset.acct }, "*"); return; }
      if (t.dataset.fo) {
        const c = byId.get(t.dataset.fo); if (!c) return;
        const marked = st.over[c.id] && st.over[c.id].firstOwner === true;
        if (!marked && c.firstOwner) return; // already first-owner from the game data
        if (!marked) { sessionNo.delete(c.id); saveSession(); }
        st.over[c.id] = Object.assign({}, st.over[c.id], { firstOwner: marked ? null : true });
        if (marked) delete st.over[c.id].firstOwner;
        save(); applyOverrides();
        if (embedded) window.parent.postMessage({ gx: "cmd", cmd: "override", id: c.id, patch: { firstOwner: marked ? null : true } }, "*");
        for (const k in res) delete res[k]; queue.length = 0; sets.forEach(x => x.pool.length && queue.push(x.k));
        render(); return;
      }
      if (t.dataset.act === "mclose") { confirm = null; modal(null); return; }
      if (t.dataset.act === "back") { goBack(); return; }
      if (t.dataset.act === "sharecode") { showShare(); return; }
      if (t.dataset.act === "sharecopy") { copyCode(t); return; }
      if (t.dataset.act === "sharesend") { navigator.share({ title: "FC 27 Gallery first-owner marks", text: document.getElementById("gx-code").value }).catch(() => {}); return; }
      if (t.dataset.act === "addcode") { showAdd(); return; }
      if (t.dataset.act === "addsave") { addCode(); return; }
      if (t.dataset.act === "confirm") { const s0 = sets.find(x => x.k === route.k); if (s0) { confirm = { setKey: s0.k, picked: new Set(), showAll: false }; showConfirm(s0); } return; }
      if (t.dataset.pick !== undefined && confirm) { const id = t.dataset.pick; confirm.picked.has(id) ? confirm.picked.delete(id) : confirm.picked.add(id); showConfirm(sets.find(x => x.k === confirm.setKey)); return; }
      if (t.dataset.act === "showall" && confirm) { confirm.showAll = true; showConfirm(sets.find(x => x.k === confirm.setKey)); return; }
      if (t.dataset.act === "confirmsave" && confirm) { saveConfirm(sets.find(x => x.k === confirm.setKey)); return; }
      if (t.dataset.go) { q = ""; go({ v: t.dataset.go }); return; }
      if (t.dataset.set) { go({ v: "set", k: t.dataset.set }); return; }
      if (t.dataset.cat) { q = ""; go({ v: "cat", cat: t.dataset.cat }); return; }
      const s = sets.find(x => x.k === route.k);
      if (!s) return;
      const toggle = (map, id) => { const a = map[s.k] = map[s.k] || []; const i = a.indexOf(id); if (i >= 0) a.splice(i, 1); else a.push(id); };
      if (t.dataset.lock) { toggle(st.locks, t.dataset.lock); save(); delete res[s.k]; render(); return; }
      if (t.dataset.excl) { toggle(st.excl, t.dataset.excl); st.locks[s.k] = (st.locks[s.k] || []).filter(x => x !== t.dataset.excl); save(); delete res[s.k]; render(); return; }
      if (t.dataset.act === "resolve") {
        const before = res[s.k] && res[s.k].r;
        recalc(s, after => {
          if (!before || !after) return null;
          const same = before.cards.map(c => c.id).sort().join() === after.cards.map(c => c.id).sort().join();
          if (s.pool.length <= s.size) return `Re-solved: ${fmt(after.total)} pts. You have exactly ${s.pool.length} eligible card${s.pool.length === 1 ? "" : "s"} for this ${s.size}-card set, so all of them go in and the lineup can't change.`;
          return same && after.total === before.total ? "Re-solved: this is already the best lineup." : `Re-solved: ${fmt(before.total)} \u2192 <b>${fmt(after.total)}</b> pts.`;
        });
        return;
      }
      if (t.dataset.hl !== undefined) { hl = hl && hl.k === s.k && hl.id === t.dataset.hl ? null : { k: s.k, id: t.dataset.hl }; render(); return; }
      if (t.dataset.tgt !== undefined) { cheap[s.k] = Object.assign(cheap[s.k] || {}, { g: +t.dataset.tgt, error: null }); render(); return; }
      if (t.dataset.act === "cheap") { startCheap(s); return; }
      if (t.dataset.order) { if (t.dataset.order === "score") delete st.order[s.k]; else st.order[s.k] = { mode: "game" }; save(); render(); return; }
      if (t.dataset.act === "clearexcl") { st.excl[s.k] = []; save(); delete res[s.k]; render(); return; }
      if (t.dataset.act === "clearticks") { Object.keys(st.ticks).filter(x => x.startsWith(s.k + ":")).forEach(x => delete st.ticks[x]); save(); render(); return; }
    });
    window.addEventListener("message", e => {
      const m = e.data;
      if (!m || m.gx !== "status") return;
      const bar = document.querySelector(".status");
      bar.innerHTML = (m.busy ? '<span class="dot"></span>' : "") + esc(m.text || "");
      D.busy = !!m.busy;
      const b = document.querySelector('[data-cmd="syncGallery"].btn');
      if (b) b.disabled = D.busy;
    });
    document.querySelector(".status").textContent = D.statusText || (embedded ? "" : "Saved copy: browse and solve offline. Open the Web App to sync new cards.");
    render();
  }

  function build(data) {
    const tagsSrc = root.__gxTagsFactory.toString();
    const solverSrc = root.__gxSolverFactory.toString();
    const json = JSON.stringify(data).replace(/</g, "\\u003c");
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>FC 27 Gallery</title><style>${CSS}</style></head><body>
<div class="app"><header></header><div class="status"></div><main></main></div>
<script type="application/json" id="gx-data">${json}<\/script>
<script>
window.GalleryTags = (${tagsSrc})(window);
window.GallerySolver = (${solverSrc})(window);
(${app.toString()})();
<\/script></body></html>`;
  }

  root.GalleryViewer = { build };
})(window);
