const fs = require("node:fs");
process.chdir(__dirname + "/..");
const { UMAP } = require(require.resolve("umap-js", { paths: [__dirname, "../../output/ocr_build"] }));
const data = fs.readFileSync("../../output/cohort/embedding.npy");
const off = 10 + data.readUInt16LE(8);
const x = Array.from({ length: 1000 }, (_, i) =>
  Array.from({ length: 192 }, (_, j) =>
    data.readFloatLE(off + 4 * (i * 192 + j)),
  ),
);
let seed = 408;
const result = new UMAP({
  nNeighbors: 15,
  nEpochs: 150,
  random: () => (seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296,
}).fit(x);
fs.writeFileSync(
  "data/projection.js",
  "globalThis.Projection=" +
    JSON.stringify(result.map((r) => r.map((z) => +z.toFixed(3)))) +
    ";",
);
