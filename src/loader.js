// Loads the optimizer into the Web App. It takes the latest build from GitHub, so updates arrive
// without reinstalling the extension; if GitHub can't be reached it uses the copy built into the
// extension. The code runs in the page, exactly like the extension's own scripts did before.
// (This script runs in the extension's sandbox, which may fetch but may not add scripts to the page.)
// Relay for the SBC solver: the page asks, the background worker runs GLPK, the answer goes back.
window.addEventListener("message", e => {
  const d = e.data;
  if (e.source !== window || !d || d.gxGlpk !== "req" || !d.id) return;
  const answer = r => window.postMessage(Object.assign({ gxGlpk: "res", id: d.id }, r), "*");
  try {
    chrome.runtime.sendMessage({ type: "gx-glpk", op: d.op, lp: d.lp, options: d.options }, r => {
      if (chrome.runtime.lastError || !r) answer({ ok: false, error: (chrome.runtime.lastError && chrome.runtime.lastError.message) || "no answer" });
      else answer(r);
    });
  } catch (err) { answer({ ok: false, error: String(err && err.message || err) }); }
});

(async function () {
  const REMOTE = "https://raw.githubusercontent.com/MMusa39/fc27-gallery-optimizer/main/dist/gx.js";
  async function get(url) {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 8000);
    try {
      const res = await fetch(url, { cache: "no-store", signal: ctl.signal });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const text = await res.text();
      if (!text.startsWith("// FC 27 Gallery Optimizer")) throw new Error("not the optimizer build");
      return text;
    } finally { clearTimeout(timer); }
  }
  let code;
  try { code = await get(REMOTE + "?t=" + Date.now()); }
  catch (_) { code = await get(chrome.runtime.getURL("dist/gx.js")); }
  document.dispatchEvent(new CustomEvent("gx-code", { detail: code })); // src/hook.js adds it to the page
})();
