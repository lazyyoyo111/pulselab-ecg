"use strict";

const fs = require("node:fs");
const path = require("node:path");
const E = require("../src/engine");
require("../data/atlas.js");

const atlas = globalThis.PULSE_ATLAS;
const root = path.join(__dirname, "..");

function decode(clip) {
  return clip.samples.map((source, index) => {
    const bytes = Buffer.from(source, "base64");
    const raw = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.length / 2);
    const { baseline, gain } = clip.meta[index];
    return Float32Array.from(raw, value => (value - baseline) / gain);
  });
}

function evaluate(method, sensitivity) {
  let tp = 0, fp = 0, fn = 0, error = 0, matched = 0;
  for (const record of atlas) {
    for (const clip of record.clips) {
      const signal = decode(clip)[0];
      const found = E.detect(E.prepare(signal, clip.fs), clip.fs, method, sensitivity);
      const result = E.metrics(E.compare(clip.refs, found, clip.fs));
      tp += result.tp;
      fp += result.fp;
      fn += result.fn;
      if (result.meanErrorMs !== null) {
        error += result.meanErrorMs * result.tp;
        matched += result.tp;
      }
    }
  }
  return {
    method, sensitivity, tp, fp, fn,
    reference: tp + fn,
    recall: tp + fn ? tp / (tp + fn) : null,
    precision: tp + fp ? tp / (tp + fp) : null,
    f1: 2 * tp / (2 * tp + fp + fn),
    meanErrorMs: matched ? error / matched : null,
  };
}

const atFifty = ["adaptive", "amplitude", "robust"].map(method => evaluate(method, 50));
const robustSweep = [20, 35, 50, 65, 80].map(sensitivity => evaluate("robust", sensitivity));
const report = {
  generatedAt: new Date().toISOString(),
  dataset: "MIT-BIH 88 locally stored 36-second two-lead excerpts",
  clipCount: atlas.reduce((sum, record) => sum + record.clips.length, 0),
  referenceBeats: atFifty[0].reference,
  toleranceMs: E.toleranceSeconds * 1000,
  atSensitivity50: atFifty,
  robustSweep,
};

fs.writeFileSync(path.join(root, "results", "robust-atlas-validation.json"), JSON.stringify(report, null, 2) + "\n");
for (const row of atFifty) {
  console.log(`${row.method.padEnd(9)} F1 ${(row.f1 * 100).toFixed(2)}%  TP ${row.tp}  FP ${row.fp}  FN ${row.fn}`);
}
