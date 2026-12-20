// Fetches a file from the GitHub repo (the solver engine, the set catalog), which may be private.
// With the extension, its loader holds your read-only token and fetches for the page (src/loader.js).
// With the phone userscript, the token is in the script (window.__gxToken). With neither, or if the
// private fetch fails, it tries the public link, which works while the repo is public.
(function () {
  "use strict";
  if (window.__gxRepoFetch) return;
  const REPO = "MMusa39/fc27-gallery-optimizer";
  const RAW = "https://raw.githubusercontent.com/" + REPO + "/main/";
  const API = "https://api.github.com/repos/" + REPO + "/contents/";
  const fromB64 = b => { const s = atob(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer; };
  const as = (res, kind) => (kind === "buffer" ? res.arrayBuffer() : kind === "json" ? res.json() : res.text());
  let n = 0;
  function viaExtension(path, kind) {
    return new Promise((resolve, reject) => {
      const id = "r" + (++n) + "-" + Date.now();
      const done = e => {
        let m; try { m = JSON.parse(e.detail); } catch (_) { return; }
        if (!m || m.id !== id) return;
        document.removeEventListener("gx-repo-data", done);
        clearTimeout(timer);
        if (!m.ok) return reject(new Error(m.err || "fetch failed"));
        try { resolve(kind === "buffer" ? fromB64(m.b64) : kind === "json" ? JSON.parse(m.text) : m.text); } catch (err) { reject(err); }
      };
      const timer = setTimeout(() => { document.removeEventListener("gx-repo-data", done); reject(new Error("timed out")); }, 20000);
      document.addEventListener("gx-repo-data", done);
      document.dispatchEvent(new CustomEvent("gx-repo-get", { detail: JSON.stringify({ id, path, binary: kind === "buffer" }) }));
    });
  }
  async function viaToken(path, kind) {
    const res = await fetch(API + path + "?ref=main", { cache: "no-store", headers: { Authorization: "Bearer " + window.__gxToken, Accept: "application/vnd.github.raw+json" } });
    if (!res.ok) throw new Error("HTTP " + res.status);
    return as(res, kind);
  }
  async function viaPublic(path, kind) {
    const res = await fetch(RAW + path + "?t=" + Math.floor(Date.now() / 36e5), { cache: "no-store" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    return as(res, kind);
  }
  // kind: "text" (default), "json" or "buffer"
  window.__gxRepoFetch = async function (path, kind) {
    try {
      if (window.__gxRepoBridge) return await viaExtension(path, kind);
      if (window.__gxToken) return await viaToken(path, kind);
    } catch (e) { console.warn("[gx] private fetch of " + path + " failed, trying the public link:", e.message || e); }
    return viaPublic(path, kind);
  };
})();
