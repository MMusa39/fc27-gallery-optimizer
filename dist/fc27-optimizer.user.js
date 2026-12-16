// ==UserScript==
// @name         FC 27 Gallery Optimizer
// @namespace    https://github.com/MMusa39/fc27-gallery-optimizer
// @version      3.0.0
// @description  Gallery optimizer and SBC solver for the FC 27 Web App. Loads the latest build from GitHub.
// @match        https://www.ea.com/*ea-sports-fc/ultimate-team/web-app/*
// @run-at       document-start
// @inject-into  page
// @grant        none
// @downloadURL  https://raw.githubusercontent.com/MMusa39/fc27-gallery-optimizer/main/dist/fc27-optimizer.user.js
// @updateURL    https://raw.githubusercontent.com/MMusa39/fc27-gallery-optimizer/main/dist/fc27-optimizer.user.js
// ==/UserScript==
(function () {
  if (window.__gxLoaded || window.__gxUserscript) return;
  window.__gxUserscript = true;
  window.__gxNoAutoOpen = true; // show the Gallery button; don't open the Gallery on every load
  fetch("https://raw.githubusercontent.com/MMusa39/fc27-gallery-optimizer/main/dist/gx.js?t=" + Date.now(), { cache: "no-store" })
    .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.text(); })
    .then(function (t) {
      var add = function () { var s = document.createElement("script"); s.textContent = t; (document.head || document.documentElement).appendChild(s); };
      if (document.documentElement) add(); else document.addEventListener("DOMContentLoaded", add);
    })
    .catch(function (e) { console.warn("[gx] Gallery Optimizer could not load:", e); });
})();
