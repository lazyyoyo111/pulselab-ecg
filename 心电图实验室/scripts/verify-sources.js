"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const assert = require("node:assert/strict");
const dir = path.resolve(__dirname, "../../心电数据备份");
function verify(name, files) {
  const folder = path.join(dir, name);
  const sums = new Map(
    fs.readFileSync(path.join(folder, "SHA256SUMS.txt"), "utf8").trim().split(/\r?\n/).map((line) => {
      const [hash, file] = line.split(/\s+/);
      return [file, hash];
    }),
  );
  assert.equal(files.length, new Set(files).size);
  for (const file of files) {
    const hash = createHash("sha256").update(fs.readFileSync(path.join(folder, file))).digest("hex");
    assert.equal(hash, sums.get(file), name + "/" + file);
  }
  console.log(name + " SHA-256 OK", files.length);
}
const ptb = "PTB-XL-1.0.3";
const cases = JSON.parse(fs.readFileSync(path.join(dir, ptb, "subset.json"), "utf8"));
assert.equal(cases.length, 320);
verify(ptb, cases.flatMap(({ path: p }) =>
  [p, p.replace("records100/", "records500/").replace("_lr", "_hr")]
    .flatMap((base) => [base + ".hea", base + ".dat"]),
));
verify("svdb", Array.from({length:10}, (_, i) => ["hea","dat","atr"].map((ext) => (800+i)+"."+ext)).flat());

