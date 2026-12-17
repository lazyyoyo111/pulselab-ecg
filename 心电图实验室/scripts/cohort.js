"use strict";
// Exports verified waveforms for offline replay and fixed-split training.
const fs = require("node:fs"),
  { loadRecord } = require("./wfdb"),
  E = require("../src/engine");
const { folds, features } = require("./cross-validation");
process.chdir(__dirname + "/..");
const dir = "../../output/cohort",
  review = "data/replay";
for (const d of [dir, review]) fs.mkdirSync(d, { recursive: true });
const rdir = "../心电数据备份/",
  inventory = [];
function pack(group, id, fold) {
  const r = loadRecord(rdir + group, id),
    ch = Math.max(
      0,
      r.meta.findIndex((c) => c.name === "MLII"),
    ),
    x = r.lead(ch);
  const { refs } = r;
  const peaks = E.detect(E.prepare(x, r.fs), r.fs);
  const q = [];
  for (let a = 0; a < x.length; a += 10 * r.fs)
    q.push(E.quality(x.subarray(a, a + 10 * r.fs), r.fs).score);
  inventory.push({
    id,
    fold,
    fs: r.fs,
    refs: refs.map((v) => [v.sample, v.symbol]),
    peaks,
    q,
  });
  fs.writeFileSync(dir + "/" + id + ".bin", x);
  if (fold > 0) {
    const delta = Int16Array.from(r.raw[ch], (a, i) =>
      i ? a - r.raw[ch][i - 1] : a - r.meta[ch].baseline,
    );
    const bytes = [];
    for (let v of delta) {
      v = (v << 1) ^ (v >> 31);
      while (v >= 128) {
        bytes.push(128 | (v & 127));
        v >>= 7;
      }
      bytes.push(v);
    }
    const data = {
      gain: r.meta[ch].gain,
      refs: refs.map((v) => v.sample),
      x: Buffer.from(bytes).toString("base64"),
      q,
    };
    fs.writeFileSync(
      review + "/" + id + ".js",
      "PulseRaw['" + id + "']=" + JSON.stringify(data) + ";",
    );
  }
}
folds.forEach((ids, i) =>
  ids.forEach((id) => pack("原始记录/mitdb", id, i + 1)),
);
for (const n of ["00", "06", "12", "24"]) pack("原始记录/nstdb", "118e" + n, 0);
for (let i = 800; i < 810; i++)
  if (fs.existsSync(rdir + "svdb/" + i + ".dat")) pack("svdb", String(i), -1);
fs.writeFileSync(dir + "/index.json", JSON.stringify(inventory));
console.log(inventory.map((r) => r.id).join(" "));
