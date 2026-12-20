// Runs before the Web App. Watches the app's own responses for player items you own
// (club, packs/purchased, transfer list, storage) and queues them for the history store.
// Read-only: it never sends requests of its own.
(function () {
  if (window.__gxHooked) return; // the extension and the loaded bundle both carry this hook
  window.__gxHooked = true;
  // The extension's loader (src/loader.js) fetches the optimizer and hands it over here, because
  // only a script running in the page itself may add it to the page.
  // With a token saved in the extension, its loader fetches repo files for the page (src/repo.js).
  document.addEventListener("gx-bridge", e => { if (e.detail === "token") window.__gxRepoBridge = true; });
  document.addEventListener("gx-code", e => {
    if (window.__gxLoaded || typeof e.detail !== "string" || !e.detail.startsWith("// FC 27 Gallery Optimizer")) return;
    window.__gxNoAutoOpen = true;
    const s = document.createElement("script");
    s.textContent = e.detail;
    (document.head || document.documentElement).appendChild(s);
    s.remove();
  });
  const OWNED_PATH = /\/ut\/game\/fc\d+\/(club|purchased\/items|tradepile|storagepile|storage|unassigned|item(?:\/|\?|$))/i;
  window.__gxQueue = window.__gxQueue || [];

  function collect(node, out, depth) {
    if (!node || depth > 6) return;
    if (Array.isArray(node)) { for (const x of node) collect(x, out, depth + 1); return; }
    if (typeof node !== "object") return;
    if (node.itemType === "player" && node.id && node.resourceId) { out.push(node); return; }
    for (const k in node) {
      const v = node[k];
      if (v && typeof v === "object") collect(v, out, depth + 1);
    }
  }

  function handle(url, text) {
    try {
      if (!url || !/\/ut\/game\//i.test(url)) return;
      if (!text || (text[0] !== "{" && text[0] !== "[")) return;
      // Owned: your club, packs, transfer list. Elsewhere (market, concept search) a card is
      // only recorded when EA marks it isCollected, i.e. it is already in your Gallery history.
      const owned = OWNED_PATH.test(url) && !/transfermarket|watchlist/i.test(url);
      const items = [];
      collect(JSON.parse(text), items, 0);
      const keep = items.filter(t => owned || t.isCollected === true);
      if (!keep.length) return;
      window.__gxQueue.push(...keep.map(raw => ({ raw, owned })));
      window.dispatchEvent(new CustomEvent("gx-items"));
    } catch (_) { /* not JSON or not ours */ }
  }

  const origOpen = XMLHttpRequest.prototype.open;
  const origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (method, url) {
    this.__gxUrl = String(url);
    return origOpen.apply(this, arguments);
  };
  XMLHttpRequest.prototype.send = function () {
    this.addEventListener("load", function () {
      if (this.responseType === "" || this.responseType === "text") handle(this.__gxUrl, this.responseText);
      else if (this.responseType === "json" && this.response) handle(this.__gxUrl, JSON.stringify(this.response));
    });
    return origSend.apply(this, arguments);
  };

  const origFetch = window.fetch;
  window.fetch = function (input) {
    const url = typeof input === "string" ? input : input && input.url;
    return origFetch.apply(this, arguments).then(res => {
      try { if (/\/ut\/game\//i.test(url || "")) res.clone().text().then(t => handle(url, t)).catch(() => {}); } catch (_) {}
      return res;
    });
  };
})();
