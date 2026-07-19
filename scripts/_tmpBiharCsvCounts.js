const fs = require("fs");
const path = require("path");

const csvPath = path.join(__dirname, "..", "nigrani_19_07_15_49.csv");
const text = fs.readFileSync(csvPath, "utf8");
const lines = text.split(/\r?\n/).filter(Boolean);
const header = lines[0].replace(/^\uFEFF/, "").split(",");
const stateIdx = header.indexOf("State");
const geoIdx = header.indexOf("Geo Tagged Status");
const cgoIdx = header.indexOf("CGO Type");

const parseRow = (row) => {
  const cols = [];
  let cur = "";
  let inQ = false;
  for (let j = 0; j < row.length; j++) {
    const ch = row[j];
    if (ch === '"') {
      inQ = !inQ;
      continue;
    }
    if (ch === "," && !inQ) {
      cols.push(cur);
      cur = "";
      continue;
    }
    cur += ch;
  }
  cols.push(cur);
  return cols;
};

const norm = (s) => String(s || "").trim().toLowerCase();
const all = { total: 0, geo: 0, non: 0 };
const stateOnly = { total: 0, geo: 0, non: 0 };
const byCgo = {};

for (let i = 1; i < lines.length; i++) {
  const cols = parseRow(lines[i]);
  const state = norm(cols[stateIdx]);
  if (!state.includes("bihar")) continue;

  const geo = String(cols[geoIdx] || "").trim();
  const cgo = String(cols[cgoIdx] || "").trim() || "(blank)";
  const isGeo = /^yes$/i.test(geo);

  all.total++;
  if (isGeo) all.geo++;
  else all.non++;

  if (!byCgo[cgo]) byCgo[cgo] = { total: 0, geo: 0, non: 0 };
  byCgo[cgo].total++;
  if (isGeo) byCgo[cgo].geo++;
  else byCgo[cgo].non++;

  if (/^state$/i.test(cgo) || cgo === "(blank)") {
    stateOnly.total++;
    if (isGeo) stateOnly.geo++;
    else stateOnly.non++;
  }
}

console.log(JSON.stringify({ file: "nigrani_19_07_15_49.csv", all, stateOnly, byCgo }, null, 2));
