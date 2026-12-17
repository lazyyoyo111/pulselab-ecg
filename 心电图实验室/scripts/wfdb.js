"use strict";

// Decoder for the two-channel WFDB 212 and 16 files shipped with this project.
const { readFileSync } = require("node:fs");
const path = require("node:path");

const beats = new Map([
  [1, "N"], [2, "L"], [3, "R"], [4, "a"], [5, "V"], [6, "F"], [7, "J"], [8, "A"],
  [9, "S"], [10, "E"], [11, "j"], [12, "/"], [13, "Q"], [25, "B"], [34, "e"],
  [35, "n"], [38, "f"], [41, "r"],
]);

function annotations(buffer, length) {
  const events = [];
  let at = 0;
  let time = 0;
  while (at + 1 < buffer.length) {
    const word = buffer.readUInt16LE(at);
    at += 2;
    if (word === 0) return events;
    const type = word >> 10;
    const offset = word & 1023;
    if (type === 59) {
      time += buffer.readInt16LE(at) * 65536 + buffer.readUInt16LE(at + 2);
      at += 4;
    } else if (type === 63) {
      at += offset + (offset & 1);
    } else if (type < 59) {
      time += offset;
      if (beats.has(type)) {
        if (time < 0 || time >= length || time < (events.at(-1)?.sample ?? 0)) throw new Error("Invalid beat sample");
        events.push({ sample: time, symbol: beats.get(type) });
      }
    }
  }
  throw new Error("Missing annotation terminator");
}

function loadRecord(directory, id) {
  const content = readFileSync(path.join(directory, id + ".hea"), "utf8").trim().split(/\r?\n/);
  const [record, leads, sampling, n] = content[0].trim().split(/\s+/);
  const fs = Number(sampling);
  const length = Number(n);
  if (record !== id || Number(leads) !== 2 || !(fs > 0) || !Number.isInteger(length)) throw new Error("Unexpected signal header: " + id);
  const signalFormat = content[1].trim().split(/\s+/)[1];
  const meta = content.slice(1, 3).map(line => {
    const [file, format, scale, , zero, initial, checksum, , ...description] = line.trim().split(/\s+/);
    const gain = /^([\d.]+)(?:\((-?\d+)\))?(?:\/mV)?$/.exec(scale);
    if (file !== id + ".dat" || format !== signalFormat || !["212", "16"].includes(format) || !gain) {
      throw new Error("Unsupported signal specification: " + id);
    }
    return { name: description.join(" "), gain: Number(gain[1]), baseline: Number(gain[2] ?? zero), initial: Number(initial), checksum: Number(checksum) };
  });
  const data = readFileSync(path.join(directory, id + ".dat"));
  const width = signalFormat === "212" ? 3 : 4;
  if (data.length !== length * width) throw new Error("Incomplete format-" + signalFormat + " signal: " + id);
  const raw = [new Int16Array(length), new Int16Array(length)];
  const checksum = [0, 0];
  for (let i = 0; i < length; i++) {
    const pos = i * width;
    if (signalFormat === "212") {
      const low = data[pos] | (data[pos + 1] & 15) << 8;
      const high = data[pos + 2] | (data[pos + 1] & 240) << 4;
      raw[0][i] = (low << 20) >> 20;
      raw[1][i] = (high << 20) >> 20;
    } else {
      raw[0][i] = data.readInt16LE(pos);
      raw[1][i] = data.readInt16LE(pos + 2);
    }
    checksum[0] += raw[0][i];
    checksum[1] += raw[1][i];
  }
  meta.forEach((lead, i) => {
    if ((checksum[i] & 65535) !== (lead.checksum & 65535) || raw[i][0] !== lead.initial) {
      throw new Error("WFDB checksum or initial sample mismatch: " + id + " " + lead.name);
    }
  });
  const refs = annotations(readFileSync(path.join(directory, id + ".atr")), length);
  return {
    id, fs, length, meta, raw, refs,
    lead: channel => Float32Array.from(raw[channel], x => (x - meta[channel].baseline) / meta[channel].gain),
  };
}

module.exports = { annotations, loadRecord };
