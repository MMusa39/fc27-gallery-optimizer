// Writes catalog/catalog.json (the hosted set list) from the built-in list in src/catalog.js.
// Run: node tools/export-catalog.js
const fs = require("fs");
const path = require("path");
const C = require("../src/catalog.js");
const out = {
  version: 1,
  updated: C.SNAPSHOT_DATE,
  source: "FC 27 Gallery set list",
  sets: C.SETS.map(s => ({ id: s.id, cat: s.cat, name: s.name, size: s.size, req: s.req, grades: s.grades, sTokens: s.sTokens, menOrWomen: s.menOrWomen })),
  tags: null,
};
const file = path.join(__dirname, "..", "catalog", "catalog.json");
fs.writeFileSync(file, JSON.stringify(out, null, 1) + "\n");
console.log(`wrote ${out.sets.length} sets to ${path.relative(process.cwd(), file)}`);
