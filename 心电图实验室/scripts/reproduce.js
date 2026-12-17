"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const W = require("./wfdb");
const E = require("../src/engine");

const project = path.resolve(__dirname, "..");
const backup = path.resolve(project, "../心电数据备份");
const dev = ["100", "101"];
const test = ["105", "118", "119", "208"];
const noise = [["118e24", 24], ["118e12", 12], ["118e06", 6], ["118e00", 0]];
const methods = ["amplitude", "adaptive"];
const grid = [20, 35, 50, 65, 80];
const noisyStarts = [300, 540, 780, 1020, 1260, 1500];
const excerpts = [["100", 0], ["105", 325], ["118", 300], ["119", 0], ["208", 0], ...noise.map(([id]) => [id, 300])];
const records = new Map();
const rows = [];
const hashes = [];
const duration = 36;

function save(dir, filename, content) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, filename), content);
}

function json(dir, name, value) {
  save(dir, name, JSON.stringify(value, null, 2) + "\n");
}

function hash(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

function rawRecord(id) {
  if (records.has(id)) return records.get(id);
  const database = id.length === 3 ? "mitdb" : "nstdb";
  const directory = path.join(backup, "原始记录", database);
  const record = W.loadRecord(directory, id);
  const officialPath = path.join(directory, "SHA256SUMS.txt");
  const official = fs.existsSync(officialPath) ? fs.readFileSync(officialPath, "utf8").split(/\r?\n/) : [];
  for (const ext of ["hea", "dat", "atr"]) {
    const filename = id + "." + ext;
    const data = fs.readFileSync(path.join(directory, filename));
    const sha256 = hash(data);
    const expected = official.map(line => line.trim().split(/\s+/)).find(([, name]) => name?.replace(/^\*?(\.\/)?/, "") === filename)?.[0];
    if (expected && expected.toLowerCase() !== sha256) throw new Error("Official SHA-256 mismatch: " + filename);
    hashes.push({
      file: "原始记录/" + database + "/" + filename, bytes: data.length, sha256, comparedWithOfficialSha256: Boolean(expected),
      source: database === "mitdb" ? "https://physionet.org/files/mitdb/1.0.0/" + filename :
        "https://archive.physionet.org/physiobank/database/nstdb/" + filename,
    });
  }
  records.set(id, record);
  return record;
}

function assay(record, stage, method, sensitivity, scope) {
  const detections = E.detect(stage, record.fs, method, sensitivity);
  const full = E.compare(record.refs, detections, record.fs);
  const valid = scope === "paired_noise_windows"
    ? full.filter(row => noisyStarts.some(start => row.sample >= start * record.fs && row.sample < (start + 120) * record.fs))
    : full.filter(row => row.sample >= 5 * record.fs && row.sample < record.length - 5 * record.fs);
  return E.metrics(valid);
}

function aggregate(parts) {
  const tp = parts.reduce((sum, p) => sum + p.tp, 0);
  const fp = parts.reduce((sum, p) => sum + p.fp, 0);
  const fn = parts.reduce((sum, p) => sum + p.fn, 0);
  const recall = tp / (tp + fn);
  const precision = tp / (tp + fp);
  const f1 = 2 * tp / (2 * tp + fp + fn);
  const meanErrorMs = parts.reduce((sum, p) => sum + (p.meanErrorMs ?? 0) * p.tp, 0) / tp;
  return { tp, fp, fn, recall, precision, f1, meanErrorMs };
}

const tuning = {};
const selected = {};
const development = dev.map(id => {
  const r = rawRecord(id);
  return [r, E.prepare(r.lead(0), r.fs)];
});
for (const method of methods) {
  tuning[method] = grid.map(sensitivity => {
    const parts = development.map(([record, stage]) => {
      const stats = assay(record, stage, method, sensitivity, "full");
      rows.push({ split: "development", record: record.id, snr: null, scope: "full", method, sensitivity, ...stats });
      return stats;
    });
    return { sensitivity, ...aggregate(parts) };
  });
  selected[method] = [...tuning[method]].sort((a, b) => b.f1 - a.f1 || Math.abs(a.sensitivity - 50) - Math.abs(b.sensitivity - 50))[0].sensitivity;
}

const heldOut = [];
const stress = [];
const reference118 = rawRecord("118").refs;
for (const id of test) {
  const record = rawRecord(id);
  const stage = E.prepare(record.lead(0), record.fs);
  for (const method of methods) {
    const sensitivity = selected[method];
    const stat = assay(record, stage, method, sensitivity, "full");
    heldOut.push({ record: id, method, ...stat });
    rows.push({ split: "test", record: id, snr: null, scope: "full", method, sensitivity, ...stat });
    if (id === "118") {
      const paired = assay(record, stage, method, sensitivity, "paired_noise_windows");
      stress.push({ record: id, snr: null, method, ...paired });
      rows.push({ split: "stress", record: id, snr: null, scope: "paired_noise_windows", method, sensitivity, ...paired });
    }
  }
}
for (const [id, snr] of noise) {
  const record = rawRecord(id);
  if (JSON.stringify(record.refs) !== JSON.stringify(reference118)) throw new Error("NSTDB reference does not equal the source 118 beat set.");
  const stage = E.prepare(record.lead(0), record.fs);
  for (const method of methods) {
    const sensitivity = selected[method];
    const stats = assay(record, stage, method, sensitivity, "paired_noise_windows");
    stress.push({ record: id, snr, method, ...stats });
    rows.push({ split: "stress", record: id, snr, scope: "paired_noise_windows", method, sensitivity, ...stats });
  }
}

const stable = (record, start) => {
  const first = start * record.fs;
  const count = duration * record.fs;
  const raw = record.raw.map(channel => channel.subarray(first, first + count));
  const references = record.refs.filter(event => event.sample >= first && event.sample < first + count)
    .map(event => ({ ...event, sample: event.sample - first }));
  const head = ["time_s", "lead_1_mV", "lead_2_mV"];
  const csv = head.join(",") + "\n" + Array.from({ length: count }, (_, i) => [
    (i / record.fs).toFixed(6), ...raw.map((arr, j) => ((arr[i] - record.meta[j].baseline) / record.meta[j].gain).toFixed(5)),
  ].join(",")).join("\n") + "\n";
  save(path.join(backup, "浏览器片段"), record.id + "-波形.csv", csv);
  save(path.join(backup, "浏览器片段"), record.id + "-参考.csv",
    "sample_in_clip,time_in_clip_s,symbol\n" + references.map(e => [e.sample, (e.sample / record.fs).toFixed(6), e.symbol].join(",")).join("\n") + "\n");
  return {
    id: record.id, fs: record.fs, start, duration, meta: record.meta, refs: references,
    samples: raw.map(arr => {
      const data = Buffer.alloc(arr.length * 2);
      arr.forEach((value, i) => data.writeInt16LE(value, i * 2));
      return data.toString("base64");
    }),
  };
};

const summary = {
  protocol: { dev, test, noise, grid, noisyStarts, toleranceMs: 150, testChannel: "MLII", pairedWindowSeconds: 120 },
  selected, tuning, heldOut, stress,
  pooled: Object.fromEntries(methods.map(method => [method, aggregate(heldOut.filter(item => item.method === method))])),
};
const dashboard = { summary, clips: excerpts.map(([id, start]) => stable(rawRecord(id), start)) };
const fields = Object.keys(rows[0]);
save(path.join(project, "results"), "benchmark.csv", fields.join(",") + "\n" +
  rows.map(row => fields.map(field => row[field] ?? "").join(",")).join("\n") + "\n");
json(path.join(project, "results"), "summary.json", summary);
const home = ["100", "118", "118e06"].map((id, index) => {
  const clip = dashboard.clips.find(item => item.id === id);
  const bytes = Buffer.from(clip.samples[0], "base64");
  const sampleCount = Math.min(clip.fs * (index ? 4 : 10) + 1, bytes.length / 2);
  return { ...clip, duration: (sampleCount - 1) / clip.fs, meta: clip.meta.slice(0, 1),
    samples: [bytes.subarray(0, sampleCount * 2).toString("base64")],
    refs: clip.refs.filter(ref => ref.sample < sampleCount) };
});
save(path.join(project, "data"), "home.js", "/* Generated by scripts/reproduce.js. */\nglobalThis.PULSE_HOME = " + JSON.stringify({ clips: home }) + ";\n");
save(path.join(project, "data"), "bundle.js", "/* Generated by scripts/reproduce.js. */\nglobalThis.PULSE_DATA = " + JSON.stringify(dashboard) + ";\n");
const clipDirectory = path.join(backup, "浏览器片段");
for (const file of fs.readdirSync(clipDirectory).sort()) {
  if (!file.endsWith(".csv")) continue;
  const buffer = fs.readFileSync(path.join(clipDirectory, file));
  hashes.push({ file: "浏览器片段/" + file, bytes: buffer.length, sha256: hash(buffer), derived: true });
}
json(backup, "校验清单.json", { license: "ODC-BY-1.0", files: hashes });
console.log("Reproduced " + rows.length + " measurements from " + records.size + " records and exported " + excerpts.length + " waveform clips.");
