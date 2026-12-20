// ==UserScript==
// @name         FC 27 Gallery Optimizer
// @namespace    https://github.com/MMusa39/fc27-gallery-optimizer
// @version      3.1.0
// @description  Gallery optimizer and SBC solver for the FC 27 Web App. Loads the latest build from GitHub.
// @match        https://www.ea.com/*ea-sports-fc/ultimate-team/web-app/*
// @run-at       document-start
// @inject-into  page
// @grant        none
// ==/UserScript==
// Once the repo is private: paste your read-only GitHub token between the quotes below.
// (This script doesn't update itself, so the token stays; the optimizer itself still updates on every load.)
var GX_TOKEN = "";
(function () {
  if (window.__gxLoaded || window.__gxUserscript) return;
  window.__gxUserscript = true;
  window.__gxNoAutoOpen = true; // show the Gallery button; don't open the Gallery on every load
  if (GX_TOKEN) window.__gxToken = GX_TOKEN; // src/repo.js uses it for the solver engine and the set catalog
  var get = GX_TOKEN
    ? fetch("https://api.github.com/repos/MMusa39/fc27-gallery-optimizer/contents/dist/gx.js?ref=main", { cache: "no-store", headers: { Authorization: "Bearer " + GX_TOKEN, Accept: "application/vnd.github.raw+json" } })
    : fetch("https://raw.githubusercontent.com/MMusa39/fc27-gallery-optimizer/main/dist/gx.js?t=" + Date.now(), { cache: "no-store" });
  get.then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status + (GX_TOKEN && (r.status === 401 || r.status === 404) ? " (check GX_TOKEN)" : "")); return r.text(); })
    .then(function (t) {
      var add = function () { var s = document.createElement("script"); s.textContent = t; (document.head || document.documentElement).appendChild(s); };
      if (document.documentElement) add(); else document.addEventListener("DOMContentLoaded", add);
    })
    .catch(function (e) { console.warn("[gx] Gallery Optimizer could not load:", e); });
})();
