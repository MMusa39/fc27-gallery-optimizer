// The extension's popup: saves the GitHub token the loader uses once the repo is private.
const REPO = "MMusa39/fc27-gallery-optimizer";
const $ = id => document.getElementById(id);
const say = (t, cls) => { $("msg").textContent = t; $("msg").className = cls || ""; };
async function test(token) {
  const res = await fetch(`https://api.github.com/repos/${REPO}/contents/manifest.json?ref=main`, { cache: "no-store", headers: { Authorization: "Bearer " + token, Accept: "application/vnd.github.raw+json" } });
  if (res.status === 401) throw new Error("GitHub doesn't accept this token (expired or mistyped).");
  if (res.status === 404 || res.status === 403) throw new Error("This token can't read the repo. Give it access to " + REPO + " with Contents: Read-only.");
  if (!res.ok) throw new Error("GitHub answered " + res.status + ".");
}
chrome.storage.local.get("gxToken").then(({ gxToken }) => { if (gxToken) { $("tok").placeholder = "saved (…" + gxToken.slice(-4) + ")"; say("A token is saved.", "ok"); } });
$("save").addEventListener("click", async () => {
  const t = $("tok").value.trim();
  if (!t) { say("Paste a token first.", "bad"); return; }
  say("Testing…");
  try { await test(t); await chrome.storage.local.set({ gxToken: t }); $("tok").value = ""; $("tok").placeholder = "saved (…" + t.slice(-4) + ")"; say("Saved. It can read the repo. Reload the Web App.", "ok"); }
  catch (e) { say(e.message || String(e), "bad"); }
});
$("clear").addEventListener("click", async () => { await chrome.storage.local.remove("gxToken"); $("tok").placeholder = "github_pat_…"; say("Removed. The extension uses the public link again."); });
