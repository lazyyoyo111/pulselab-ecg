"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const manifest = require("./校验清单.json");
const expanded = require("./扩展校验清单.json");

assert.equal(manifest.files.length, 48);
assert.equal(expanded.files.length, 242);
const files = [...manifest.files, ...expanded.files];
const seen = new Set();
for (const item of files) {
  assert.ok(!seen.has(item.file), "duplicate file " + item.file);
  seen.add(item.file);
  const content = fs.readFileSync(path.join(__dirname, item.file));
  assert.equal(content.length, item.bytes, item.file + " byte length");
  assert.equal(createHash("sha256").update(content).digest("hex"), item.sha256, item.file + " SHA-256");
}
const official = files.filter(item => item.comparedWithOfficialSha256).length;
console.log("Verified " + files.length + " archived files, including " + official + " files compared with provider hashes during reproduction.");
