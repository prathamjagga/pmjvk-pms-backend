// Shrinks a GeoJSON map layer for the dashboard (LGD_Districts / LGD_Blocks in uploads/pms).
// The source files store coordinates to 7 decimals (~1 cm) with whitespace, so the web
// dashboard downloaded ~360 MB of boundaries. Snapping to a coarser grid (3 decimals ~ 110 m,
// far below a pixel at state/district zoom) and dropping the points that then repeat cuts
// the files ~3x raw and ~5x gzipped. Shared borders snap identically, so neighbouring
// polygons stay gap-free. Properties are untouched.
//
//   node --max-old-space-size=12000 scripts/shrinkGeojson.js <in.geojson> <out.geojson> [decimals=3]
//
// Write to a new file, check it on the dashboard, then replace the served file.

const fs = require("fs");

const [input, output, decimalsArg = "3"] = process.argv.slice(2);
if (!input || !output) {
  console.error("Usage: node scripts/shrinkGeojson.js <in.geojson> <out.geojson> [decimals=3]");
  process.exit(1);
}
const factor = 10 ** Number(decimalsArg);
const round = (n) => Math.round(n * factor) / factor;

const snapRing = (points) => {
  const out = [];
  for (const [x, y] of points) {
    const p = [round(x), round(y)];
    const last = out[out.length - 1];
    if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push(p);
  }
  return out;
};
// A ring needs 4 positions (first = last) to stay a polygon
const snapPolygon = (rings) => rings.map(snapRing).filter((r) => r.length >= 4);

const snapGeometry = (g) => {
  if (!g) return;
  if (g.type === "Polygon") g.coordinates = snapPolygon(g.coordinates);
  else if (g.type === "MultiPolygon") g.coordinates = g.coordinates.map(snapPolygon).filter((p) => p.length);
  else if (g.type === "GeometryCollection") g.geometries.forEach(snapGeometry);
};

const data = JSON.parse(fs.readFileSync(input, "utf8"));
let emptied = 0;
for (const feature of data.features) {
  snapGeometry(feature.geometry);
  if (feature.geometry?.coordinates && !feature.geometry.coordinates.length) emptied++;
}
const text = JSON.stringify(data);
fs.writeFileSync(output, text);

const mb = (n) => (n / 1e6).toFixed(1);
console.log(
  `${mb(fs.statSync(input).size)} MB -> ${mb(text.length)} MB; ` +
    `${data.features.length} features, ${emptied} lost their shape`
);
if (emptied) process.exitCode = 1;
