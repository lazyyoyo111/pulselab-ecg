"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const E = require("../src/engine");
const W = require("../scripts/wfdb");

const backup = path.join(__dirname, "../../心电数据备份/原始记录");
const labels = samples => samples.map(sample => ({ sample, symbol: "N" }));

test("real development and held-out annotation totals match the published record directory", () => {
  for (const [id, count] of Object.entries({ "100": 2273, "101": 1865, "105": 2572, "118": 2278, "119": 1987, "208": 2955 })) {
    const record = W.loadRecord(path.join(backup, "mitdb"), id);
    assert.equal(record.fs, 360);
    assert.equal(record.length, 650000);
    assert.equal(record.meta[0].name, "MLII");
    assert.equal(record.refs.length, count);
  }
});

test("format-16 and format-212 noise records decode and agree on beat times", () => {
  const expected = W.loadRecord(path.join(backup, "mitdb"), "118").refs;
  for (const id of ["118e24", "118e12", "118e06", "118e00"]) {
    const record = W.loadRecord(path.join(backup, "nstdb"), id);
    assert.deepEqual(record.refs, expected);
    assert.equal(record.lead(0).length, 650000);
    assert.equal(record.meta[0].baseline, 1024);
  }
});

test("annotation parser handles larger time differences and aux payload without emitting events", () => {
  const header = Buffer.alloc(2);
  header.writeUInt16LE(59 << 10);
  const delta = Buffer.from([0, 0, 0x86, 0x04]);
  const event = Buffer.alloc(2);
  event.writeUInt16LE(1 << 10);
  const aux = Buffer.from([3, 252, 65, 66, 67, 0]);
  assert.deepEqual(W.annotations(Buffer.concat([header, delta, event, aux, Buffer.alloc(2)]), 1500), labels([1158]));
  assert.throws(() => W.annotations(event, 500), /terminator/);
});

test("matching is one-to-one and includes the 150 ms boundary", () => {
  const report = E.compare(labels([100, 200, 300]), [90, 201, 204, 342], 100);
  assert.deepEqual(report.map(row => row.state), ["match", "match", "extra", "miss", "extra"]);
  assert.equal(report[0].deltaMs, -100);
  const metrics = E.metrics(report);
  assert.equal(metrics.recall, 2 / 3);
  assert.equal(metrics.precision, 0.5);
  assert.equal(metrics.f1, 4 / 7);
  assert.equal(E.compare(labels([100]), [115], 100)[0].state, "match");
  assert.equal(E.compare(labels([100]), [116], 100)[0].state, "miss");
  assert.equal(E.metrics([]).f1, null);
});

test("known spike timings are recovered despite a baseline trend", () => {
  const fs = 250;
  const expected = [250, 500, 750, 1000, 1250];
  const signal = Float32Array.from({ length: 1500 }, (_, i) => 0.22 * Math.sin(i / 240) +
    expected.reduce((sum, t) => sum + Math.exp(-0.5 * ((i - t) / 4) ** 2), 0));
  const stage = E.prepare(signal, fs);
  assert.equal(stage.filtered.length, signal.length);
  for (const method of ["adaptive", "amplitude", "robust"]) {
    const found = E.detect(stage, fs, method, 50);
    const result = E.metrics(E.compare(labels(expected), found, fs));
    assert.equal(result.f1, 1);
    assert.ok(result.meanErrorMs < 12);
  }
  const flat = E.prepare(new Float32Array(1500).fill(0.3), fs);
  assert.deepEqual(E.detect(flat, fs), []);
  assert.throws(() => E.detect(flat, fs, "wrong"));
});

test("signal quality separates clean ECG from noise, flat lines and clipped input", () => {
  const fs = 250;
  const clean = Float32Array.from({ length: fs * 12 }, (_, i) =>
    .04 * Math.sin(i / 11) + [250, 500, 750, 1000, 1250, 1500, 1750, 2000, 2250, 2500, 2750].reduce(
      (sum, at) => sum + 1.15 * Math.exp(-.5 * ((i - at) / 3.5) ** 2), 0));
  const noisy = Float32Array.from(clean, (value, i) => value + .23 * Math.sin(i * 2.31) + .11 * Math.sin(i * 1.13));
  const flat = new Float32Array(clean.length).fill(.2);
  const clipped = Float32Array.from(clean, value => Math.max(-.55, Math.min(.55, value)));
  const cleanQuality = E.quality(clean, fs);
  const noisyQuality = E.quality(noisy, fs);
  const flatQuality = E.quality(flat, fs);
  const clippedQuality = E.quality(clipped, fs);
  assert.ok(cleanQuality.score >= 85, "clean ECG receives a high quality score");
  assert.ok(noisyQuality.score < cleanQuality.score, "noise lowers quality");
  assert.ok(flatQuality.score < 35, "a flat line is rejected");
  assert.ok(clippedQuality.contact < cleanQuality.contact, "clipping lowers the contact score");
});

test("RR intervals produce beat rates and a predictable median", () => {
  const rates = E.intervals([100, 200, 250, 325], 100);
  assert.deepEqual(rates.map(item => item.bpm), [60, 120, 80]);
  assert.equal(E.median(rates.map(item => item.bpm)), 80);
  assert.equal(E.median([]), null);
});

test("CSV validates timing, supports optional lead and rejects invalid or missing values", () => {
  const sample = "\uFEFFtime_s,lead_1_mV,lead_2_mV\r\n" + Array.from({ length: 720 },
    (_, i) => (i / 360).toFixed(6) + ",-0.250,0.010").join("\r\n");
  const parsed = E.parseSignalCsv(sample);
  assert.equal(parsed.fs, 360);
  assert.equal(parsed.leads.length, 2);
  assert.equal(parsed.leads[0][0], -0.25);
  assert.throws(() => E.parseSignalCsv(sample.replace("0.002778", "0.001")), /等间隔/);
  assert.throws(() => E.parseSignalCsv(sample.replace(",-0.250,", ",,")), /格式/);
  assert.throws(() => E.parseSignalCsv("seconds,a\n0,1"), /表头/);
});

test("test data and browser bundle are consistent and all noise comparisons use identical reference counts", () => {
  require("../data/bundle.js");
  const summary = require("../results/summary.json");
  const bundle = globalThis.PULSE_DATA;
  assert.deepEqual(bundle.summary, summary);
  assert.equal(bundle.clips.length, 9);
  const referenceCounts = summary.stress.map(row => row.tp + row.fn);
  assert.ok(referenceCounts[0] > 500);
  assert.equal(new Set(referenceCounts).size, 1);
  assert.equal(summary.heldOut.length, 8);
  assert.ok(summary.pooled.adaptive.f1 > 0.8);
});

test("the research sweep covers every setting and agrees with independently generated benchmark presets", () => {
  const { readFileSync } = require("node:fs");
  require("../data/research.js");
  const summary = require("../results/summary.json");
  const rows = globalThis.PULSE_RESEARCH;
  assert.equal(rows.length, 90);
  assert.equal(new Set(rows.map(row => [row.scope, row.record, row.method, row.sensitivity].join("/"))).size, 90);
  const expected = [
    ...summary.heldOut.map(row => ({ ...row, scope: "heldout" })),
    ...summary.stress.map(row => ({ ...row, scope: "noise" })),
  ];
  for (const row of expected) {
    const preset = rows.find(item => item.scope === row.scope && item.record === row.record && item.method === row.method && item.isPreset);
    assert.equal(preset.sensitivity, summary.selected[row.method]);
    for (const key of ["tp", "fn", "fp", "f1", "recall", "precision", "meanErrorMs"]) assert.equal(preset[key], row[key]);
  }
  assert.ok(rows.filter(row => row.scope === "noise").every(row => row.tp + row.fn === 895 && row.minutes === 12));
  const csv = readFileSync(path.join(__dirname, "../results/sensitivity-sweep.csv"), "utf8").trimEnd().split(/\r?\n/);
  const fields = csv.shift().split(",");
  assert.deepEqual(csv, rows.map(row => fields.map(key => row[key] ?? "").join(",")));
});

test("atlas gives complete-record counts, native lead order and locally playable audited excerpts", () => {
  require("../data/atlas.js");
  const atlas = globalThis.PULSE_ATLAS;
  assert.equal(atlas.length, 22);
  assert.equal(atlas.reduce((total, record) => total + record.count, 0), 48065);
  assert.equal(atlas.find(record => record.id === "114").origChannel, 2);
  for (const item of atlas) {
    const record = W.loadRecord(path.join(backup, "mitdb"), item.id);
    assert.equal(item.count, record.refs.length);
    assert.equal(item.scores.length, 2);
    assert.equal(item.clips.length, 4);
    for (const clip of item.clips) {
      assert.equal(clip.meta[0].name, "MLII");
      assert.equal(Buffer.from(clip.samples[0], "base64").length, 36 * 360 * 2);
      const first = clip.start * record.fs;
      const end = first + 36 * record.fs;
      assert.deepEqual(clip.refs.map(row => row.sample + first), record.refs.filter(row => row.sample >= first && row.sample < end).map(row => row.sample));
    }
  }
});
