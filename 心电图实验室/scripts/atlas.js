"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const W = require("./wfdb");
const E = require("../src/engine");

const project = path.resolve(__dirname, "..");
const archive = path.join(project, "../心电数据备份");
const raw = path.join(archive, "原始记录/mitdb");
const { selected } = require("../results/summary.json");
const ids = ["103", "106", "108", "109", "111", "112", "113", "114", "115", "116", "117", "121", "122", "123", "124", "200", "201", "202", "203", "205", "209", "223"];
const official = new Map(fs.readFileSync(path.join(raw, "SHA256SUMS.txt"), "utf8").trim().split(/\r?\n/)
  .map(line => line.trim().split(/\s+/)).map(([hash, name]) => [name, hash]));
const hashes = [];

function archiveFile(relative, contents, additional = {}) {
  const destination = path.join(archive, relative);
  if (contents) {
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.writeFileSync(destination, contents);
  }
  const value = contents ? Buffer.from(contents) : fs.readFileSync(destination);
  const sha256 = createHash("sha256").update(value).digest("hex");
  hashes.push({ file: relative, bytes: value.length, sha256, ...additional });
  return sha256;
}

function makeClip(record, title, start, key, channel) {
  const first = start * record.fs;
  const duration = 36;
  const refs = record.refs.filter(e => e.sample >= first && e.sample < first + record.fs * duration)
    .map(e => ({ ...e, sample: e.sample - first }));
  const meta = [record.meta[channel], record.meta[1 - channel]];
  const raw = [record.raw[channel], record.raw[1 - channel]].map(lead => lead.subarray(first, first + duration * record.fs));
  const id = record.id + "-" + key;
  archiveFile("扩展片段/" + id + "-波形.csv", "time_s,lead_1_mV,lead_2_mV\n" +
    Array.from({ length: raw[0].length }, (_, i) => [(i / record.fs).toFixed(6),
      ...raw.map((arr, j) => ((arr[i] - meta[j].baseline) / meta[j].gain).toFixed(5))].join(",")).join("\n") + "\n", { derived: true });
  archiveFile("扩展片段/" + id + "-参考.csv", "sample_in_clip,time_in_clip_s,symbol\n" +
    refs.map(e => [e.sample, (e.sample / record.fs).toFixed(6), e.symbol].join(",")).join("\n") + "\n", { derived: true });
  const samples = raw.map(signal => {
    const bytes = Buffer.alloc(signal.length * 2);
    signal.forEach((sample, i) => bytes.writeInt16LE(sample, i * 2));
    return bytes.toString("base64");
  });
  return { id, record: record.id, title, start, duration, fs: record.fs, refs, meta, samples };
}

const records = ids.map(id => {
  for (const format of ["hea", "atr", "dat"]) {
    const filename = id + "." + format;
    const sha256 = archiveFile("原始记录/mitdb/" + filename, null, {
      comparedWithOfficialSha256: true, source: "https://physionet.org/files/mitdb/1.0.0/" + filename,
    });
    if (official.get(filename) !== sha256) throw new Error("Official SHA-256 mismatch for " + filename);
  }
  const record = W.loadRecord(raw, id);
  const channel = record.meta.findIndex(lead => lead.name === "MLII");
  if (channel === -1) throw new Error("Missing MLII channel for " + id);
  const stage = E.prepare(record.lead(channel), record.fs);
  const counts = {};
  record.refs.forEach(e => { counts[e.symbol] = (counts[e.symbol] ?? 0) + 1; });
  const priority = ["V", "F", "A", "a", "J", "S", "L", "R", "N"];
  const symbol = priority.find(mark => counts[mark]) ?? record.refs[0].symbol;
  // For the second clip, choose a dense 36-second window of the selected reference label.
  const starts = Array.from({ length: Math.floor((record.length / record.fs - 96) / 12) }, (_, i) => 60 + i * 12);
  const ranked = starts.map(start => ({
    start, count: record.refs.filter(e => e.symbol === symbol && e.sample >= start * record.fs && e.sample < (start + 36) * record.fs).length,
  }));
  ranked.sort((a, b) => b.count - a.count || a.start - b.start);
  const scores = Object.entries(selected).map(([method, sensitivity]) => {
    const events = E.compare(record.refs, E.detect(stage, record.fs, method, sensitivity), record.fs)
      .filter(e => e.sample >= 5 * record.fs && e.sample < record.length - 5 * record.fs);
    return { id, channel: channel + 1, method, sensitivity, ...E.metrics(events) };
  });
  return {
    id, dominant: symbol, duration: record.length / record.fs, lead: record.meta[channel].name, origChannel: channel + 1,
    count: record.refs.length, counts, scores, clips: [
      makeClip(record, "开头片段", 0, "start", channel),
      makeClip(record, "标注集中片段", ranked[0].start, "focus", channel),
      makeClip(record, "中段片段", Math.abs(ranked[0].start-900)<36?780:900, "middle", channel),
      makeClip(record, "后段片段", Math.abs(ranked[0].start-1680)<36?1560:1680, "late", channel),
    ],
  };
});

const lines = records.flatMap(record => record.scores);
const fields = Object.keys(lines[0]);
fs.writeFileSync(path.join(project, "results/atlas-validation.csv"),
  fields.join(",") + "\n" + lines.map(row => fields.map(key => row[key] ?? "").join(",")).join("\n") + "\n");
fs.writeFileSync(path.join(project, "data/atlas.js"),
  "/* Generated by scripts/atlas.js from the original PhysioNet records. */\nglobalThis.PULSE_ATLAS = " + JSON.stringify(records) + ";\n");
fs.writeFileSync(path.join(archive, "扩展校验清单.json"), JSON.stringify({ files: hashes }, null, 2) + "\n");
console.log("Generated " + records.length + " verified records, " + records.reduce((sum, r) => sum + r.count, 0) +
  " reference beats and " + records.reduce((sum, r) => sum + r.clips.length, 0) + " waveforms.");
