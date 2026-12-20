// Loads the optimizer into the Web App. It takes the latest build from GitHub, so updates arrive
// without reinstalling the extension; if GitHub can't be reached it uses the copy built into the
// extension. The code runs in the page, exactly like the extension's own scripts did before.
// (This script runs in the extension's sandbox, which may fetch but may not add scripts to the page.)
// With a GitHub token saved in the extension's popup (needed once the repo is private), it fetches
// through GitHub's API with that token, and fetches the solver engine and set catalog for the page
// too, so the token never enters the Web App's page.
(async function () {
  const REPO = "MMusa39/fc27-gallery-optimizer";
  const RAW = "https://raw.githubusercontent.com/" + REPO + "/main/";
  const API = "https://api.github.com/repos/" + REPO + "/contents/";
  let token = "";
  try { token = ((await chrome.storage.local.get("gxToken")) || {}).gxToken || ""; } catch (_) {}

  async function fetchRepo(path, binary) {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 15000);
    try {
      const res = token
        ? await fetch(API + path + "?ref=main", { cache: "no-store", signal: ctl.signal, headers: { Authorization: "Bearer " + token, Accept: "application/vnd.github.raw+json" } })
        : await fetch(RAW + path + "?t=" + Date.now(), { cache: "no-store", signal: ctl.signal });
      if (!res.ok) throw new Error("HTTP " + res.status + (token && (res.status === 401 || res.status === 404) ? " (check the token in the extension's popup)" : ""));
      return binary ? await res.arrayBuffer() : await res.text();
    } finally { clearTimeout(timer); }
  }
  const isBuild = t => typeof t === "string" && t.startsWith("// FC 27 Gallery Optimizer");

  if (token) {
    // The page asks for repo files (src/repo.js); fetch them here with the token and hand back the contents.
    const b64 = buf => { const u = new Uint8Array(buf); let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
    document.addEventListener("gx-repo-get", async e => {
      let m; try { m = JSON.parse(e.detail); } catch (_) { return; }
      if (!m || !m.id || typeof m.path !== "string" || !/^(vendor|catalog|dist)\/[\w.\/-]+$/.test(m.path) || m.path.includes("..")) return;
      let reply;
      try { const data = await fetchRepo(m.path, m.binary); reply = m.binary ? { id: m.id, ok: true, b64: b64(data) } : { id: m.id, ok: true, text: data }; }
      catch (err) { reply = { id: m.id, ok: false, err: String(err.message || err) }; }
      document.dispatchEvent(new CustomEvent("gx-repo-data", { detail: JSON.stringify(reply) }));
    });
  }

  let code = "";
  try { code = await fetchRepo("dist/gx.js"); if (!isBuild(code)) throw new Error("not the optimizer build"); }
  catch (e) {
    if (token) console.warn("[gx] Couldn't load the latest build with your token:", e.message || e);
    try { code = await (await fetch(chrome.runtime.getURL("dist/gx.js"))).text(); } catch (_) { return; }
  }
  if (token) document.dispatchEvent(new CustomEvent("gx-bridge", { detail: "token" })); // src/hook.js: fetch repo files through here
  document.dispatchEvent(new CustomEvent("gx-code", { detail: code })); // src/hook.js adds it to the page
})();
