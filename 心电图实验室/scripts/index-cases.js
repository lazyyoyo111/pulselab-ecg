const fs = require("node:fs"),
  E = require("../src/engine");
process.chdir(__dirname + "/..");
require("../data/cases.js");
require("../data/ptb.js");
fs.mkdirSync("data/low", { recursive: true });
for (const r of PulseCases) {
  const { raw } = PTBRecords.find((x) => x.id === r.id);
  const bytes = Buffer.from(raw, "base64"),
    x = Float32Array.from(
      { length: 1000 },
      (_, i) => bytes.readInt16LE(i * 24 + 2) / 1000,
    );
  const peaks = E.detect(E.prepare(x, 100), 100);
  r.hr =
    peaks.length >= 3
      ? Math.round((6000 * (peaks.length - 1)) / (peaks.at(-1) - peaks[0]))
      : null;
  r.quality = E.quality(x, 100).score;
  fs.writeFileSync(
    "data/low/" + r.id + ".js",
    "PulseLow['" + r.id + "']='" + raw + "';",
  );
}
fs.writeFileSync(
  "data/cases.js",
  "globalThis.PulseHD={};globalThis.PulseLow={};globalThis.PulseCases=" +
    JSON.stringify(PulseCases) +
    ";",
);
