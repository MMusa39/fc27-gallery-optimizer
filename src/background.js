// Background worker: runs GLPK (vendor/glpk) for the SBC solver. The Web App page builds the model
// (src/sbc-model.js) and sends it here through src/loader.js; only GLPK itself lives in the extension.
import GLPK from "../vendor/glpk/glpk.js";

let glpk = null;
// GLPK's loader reads glpk.wasm with a synchronous XMLHttpRequest, which service workers don't
// have, and its factory ignores options. So fetch the bytes first and answer that one read.
function serveWasm(bytes) {
  if (typeof XMLHttpRequest !== "undefined") return;
  globalThis.XMLHttpRequest = class {
    open(method, url) { this.url = String(url); }
    send() {
      if (!/glpk\.wasm$/.test(this.url)) throw new Error("GLPK asked for " + this.url);
      this.status = 200; this.response = bytes.buffer;
    }
  };
}
const load = () => (glpk = glpk || fetch(chrome.runtime.getURL("vendor/glpk/glpk.wasm"))
  .then(r => r.arrayBuffer()).then(b => { serveWasm(new Uint8Array(b)); return GLPK(); })
  .catch(e => { glpk = null; throw e; }));

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg || msg.type !== "gx-glpk") return;
  const from = (sender && (sender.url || (sender.tab && sender.tab.url))) || "";
  if (sender.id !== chrome.runtime.id || !/^https:\/\/www\.ea\.com\//.test(from)) return;
  if (msg.op === "ping") { reply({ ok: true }); return; }
  if (msg.op !== "solve") return;
  load().then(g => {
    try { reply({ ok: true, result: g.solve(msg.lp, msg.options || {}).result }); }
    catch (e) { reply({ ok: false, error: String((e && e.message) || e) }); }
  }, e => reply({ ok: false, error: "GLPK failed to load: " + ((e && e.message) || e) }));
  return true; // answer comes later
});
