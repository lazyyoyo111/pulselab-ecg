(function (root, factory) {
  const engine = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = engine;
  else root.PulseEngine = engine;
})(globalThis, function () {
  "use strict";

  const defaultSensitivity = 50;
  const toleranceSeconds = 0.15;

  function smooth(signal, radius) {
    const out = new Float32Array(signal.length);
    let total = 0;
    for (let i = 0; i <= Math.min(radius, signal.length - 1); i++) total += signal[i];
    for (let i = 0; i < signal.length; i++) {
      const left = Math.max(0, i - radius);
      const right = Math.min(signal.length - 1, i + radius);
      out[i] = total / (right - left + 1);
      if (i + radius + 1 < signal.length) total += signal[i + radius + 1];
      if (i - radius >= 0) total -= signal[i - radius];
    }
    return out;
  }

  function prepare(signal, fs) {
    const baseline = smooth(signal, Math.round(fs * 0.3));
    const short = smooth(signal, Math.round(fs * 0.012));
    const filtered = Float32Array.from(short, (value, i) => value - baseline[i]);
    const amplitude = Float32Array.from(filtered, Math.abs);
    const slope = new Float32Array(signal.length);
    const step = Math.max(1, Math.round(0.01 * fs));
    for (let i = step; i + step < signal.length; i++) {
      slope[i] = (filtered[i + step] - filtered[i - step]) ** 2;
    }
    return { filtered, amplitude, energy: smooth(slope, Math.round(fs * 0.045)) };
  }

  function percentile(sorted, quantile) {
    return sorted[Math.floor((sorted.length - 1) * quantile)];
  }

  function adaptiveThresholds(values, fs, sensitivity) {
    const block = Math.round(fs * 3);
    const skip = Math.max(1, Math.round(fs / 120));
    const result = [];
    for (let offset = 0; offset < values.length; offset += block) {
      const local = [];
      for (let i = Math.max(0, offset - block); i < Math.min(values.length, offset + 2 * block); i += skip) {
        local.push(values[i]);
      }
      local.sort((a, b) => a - b);
      const floor = percentile(local, 0.5);
      const high = percentile(local, 0.98);
      result.push(Math.max(1e-7, floor * 2, floor + (high - floor) * (0.45 - 0.004 * sensitivity)));
    }
    return { block, result };
  }

  function peak(signal, center, radius) {
    let winner = Math.max(0, center - radius);
    for (let i = winner + 1; i <= Math.min(signal.length - 1, center + radius); i++) {
      if (signal[i] > signal[winner]) winner = i;
    }
    return winner;
  }

  function clamp(value, low, high) {
    return Math.max(low, Math.min(high, value));
  }

  function robustCandidates(stages, fs, sensitivity) {
    // 稳健法同时要求斜率与振幅证据，因此等效阈值可在更灵敏区间工作，再由双证据与 T 波抑制控制多报。
    const evidenceSensitivity = clamp(72 + .44 * sensitivity - .0016 * sensitivity * sensitivity, 0, 100);
    const energyThresholds = adaptiveThresholds(stages.energy, fs, evidenceSensitivity);
    const amplitudeThresholds = adaptiveThresholds(stages.amplitude, fs, evidenceSensitivity);
    const margin = Math.round(fs * 0.15);
    const local = Math.max(1, Math.round(fs * 0.055));
    const scan = Math.max(1, Math.round(fs * 0.02));
    const raw = [];

    for (let i = margin; i + margin < stages.energy.length; i++) {
      const block = Math.floor(i / energyThresholds.block);
      const energyCut = energyThresholds.result[block];
      const amplitudeCut = Math.max(.11, amplitudeThresholds.result[block]);
      const isEnergyPeak = stages.energy[i] >= energyCut &&
        stages.energy[i] > stages.energy[i - 1] && stages.energy[i] >= stages.energy[i + 1];
      const isAmplitudePeak = stages.amplitude[i] >= amplitudeCut &&
        stages.amplitude[i] > stages.amplitude[i - 1] && stages.amplitude[i] >= stages.amplitude[i + 1];
      if (!isEnergyPeak && !isAmplitudePeak) continue;

      const around = Math.min(
        stages.energy[Math.min(stages.energy.length - 1, i + local)],
        stages.energy[Math.max(0, i - local)]
      );
      if (isAmplitudePeak && around < energyCut * .34) continue;

      // 两路证据在同一个心拍附近会互相加分；单独的尖峰或孤立高波证据较弱。
      const energyEvidence = stages.energy[i] / energyCut;
      const amplitudeEvidence = stages.amplitude[i] / amplitudeCut;
      const dualEvidence = isEnergyPeak && isAmplitudePeak ? 1.25 : 1;
      const sample = isEnergyPeak ? peak(stages.amplitude, i, local) : i;
      raw.push({
        sample,
        strength: (.72 * energyEvidence + .28 * amplitudeEvidence) * dualEvidence,
      });
    }

    // 先合并 90 ms 内的重复候选，再以真实峰值而非平滑能量峰作为输出位置。
    raw.sort((a, b) => a.sample - b.sample);
    const clusters = [];
    const mergeSpan = Math.max(scan, Math.round(fs * .09));
    for (const candidate of raw) {
      const previous = clusters.at(-1);
      if (!previous || candidate.sample - previous.sample > mergeSpan) {
        clusters.push({ ...candidate });
      } else if (candidate.strength > previous.strength) {
        previous.sample = candidate.sample;
        previous.strength = candidate.strength;
      }
    }
    return clusters;
  }

  function detect(stages, fs, mode = "adaptive", sensitivity = defaultSensitivity, refractorySeconds = 0.24) {
    if (!["adaptive", "amplitude", "robust"].includes(mode) || !Number.isFinite(sensitivity) || sensitivity < 0 || sensitivity > 100) {
      throw new RangeError("Unsupported detection settings.");
    }
    const adaptive = mode === "adaptive";
    const robust = mode === "robust";
    const values = adaptive || robust ? stages.energy : stages.amplitude;
    if (values.length < fs) return [];
    const thresholds = adaptive || robust ? adaptiveThresholds(values, fs, sensitivity) : null;
    const amplitudeCutoff = 0.62 - 0.0072 * sensitivity;
    if (!Number.isFinite(refractorySeconds) || refractorySeconds <= 0) throw new RangeError("Invalid refractory period.");
    const refractory = Math.round(fs * refractorySeconds);
    const local = Math.max(1, Math.round(fs * 0.065));
    const margin = Math.round(fs * 0.15);
    let candidates = [];
    if (robust) {
      candidates = robustCandidates(stages, fs, sensitivity);
    } else {
      for (let i = margin; i + margin < values.length; i++) {
        const cut = adaptive ? thresholds.result[Math.floor(i / thresholds.block)] : Math.max(0.08, amplitudeCutoff);
        if (values[i] < cut || values[i] <= values[i - 1] || values[i] < values[i + 1]) continue;
        const t = adaptive ? peak(stages.amplitude, i, local) : i;
        candidates.push({ sample: t, strength: values[i] / cut });
      }
    }
    candidates.sort((a, b) => a.sample - b.sample);
    const accepted = [];
    for (const candidate of candidates) {
      const previous = accepted.at(-1);
      if (!previous || candidate.sample - previous.sample >= refractory) accepted.push(candidate);
      else if (candidate.strength > previous.strength) accepted[accepted.length - 1] = candidate;
    }
    if (robust) {
      const separated = [];
      for (const candidate of accepted) {
        const previous = separated.at(-1);
        // 与前一拍过近且能量显著更低的多为 T 波或噪声尾峰，保留形态更强的一拍。
        if (previous && candidate.sample - previous.sample < Math.round(fs * .40) &&
            candidate.strength < previous.strength * .58) continue;
        separated.push(candidate);
      }
      return separated.map(item => item.sample);
    }
    return accepted.map(item => item.sample);
  }

  function quality(signal, fs, stages) {
    if (!signal.length) return null;
    const prepared = stages || prepare(signal, fs);
    const slow = smooth(signal, Math.max(1, Math.round(fs * .4)));
    const slowSorted = Array.from(slow).sort((a, b) => a - b);
    const filteredSorted = Array.from(prepared.filtered, Math.abs).sort((a, b) => a - b);
    const baselineDrift = percentile(slowSorted, .95) - percentile(slowSorted, .05);
    const filteredP95 = percentile(filteredSorted, .95);
    const baselineRatio = baselineDrift / Math.max(.1, filteredP95 * 2.2);

    const fine = smooth(signal, Math.max(1, Math.round(fs * .02)));
    const residual = new Float32Array(signal.length);
    for (let i = 0; i < signal.length; i++) {
      residual[i] = Math.abs(signal[i] - fine[i]);
    }
    const residualSorted = Array.from(residual).sort((a, b) => a - b);
    const amplitudeScale = Math.max(.08, percentile(filteredSorted, .999));
    const highFrequencyBackground = percentile(residualSorted, .75);
    const noiseRatio = highFrequencyBackground / amplitudeScale;

    const flatWindow = Math.max(4, Math.round(fs * .06));
    const stride = Math.max(1, Math.round(fs * .02));
    let windows = 0, flatWindows = 0;
    for (let start = 0; start + flatWindow <= signal.length; start += stride) {
      let low = Infinity, high = -Infinity;
      for (let i = start; i < start + flatWindow; i++) {
        low = Math.min(low, signal[i]);
        high = Math.max(high, signal[i]);
      }
      if (high - low < .008) flatWindows++;
      windows++;
    }
    const flatRatio = windows ? flatWindows / windows : 1;
    let flatRows = 0, clippedRows = 0;
    const maxAbs = Math.max(.001, percentile(Array.from(signal, Math.abs).sort((a, b) => a - b), .99));
    for (let i = 2; i < signal.length; i++) {
      if (Math.abs(signal[i] - signal[i - 1]) < 1e-6 && Math.abs(signal[i - 1] - signal[i - 2]) < 1e-6) {
        flatRows++;
        if (Math.abs(signal[i]) > maxAbs * .94) clippedRows++;
      }
    }
    const clipRatio = clippedRows / signal.length;
    const contact = clamp(100 - Math.max(0, flatRatio - .06) * 360 - clipRatio * 1600, 0, 100);
    const baseline = clamp(100 - Math.max(0, baselineRatio - .16) * 94, 0, 100);
    const clarity = filteredP95 < .035
      ? clamp(filteredP95 / .035 * 42, 0, 42)
      : clamp(100 - Math.max(0, noiseRatio - .055) * 420, 0, 100);
    const score = Math.round(.36 * contact + .26 * baseline + .38 * clarity);
    return {
      score, contact: Math.round(contact), baseline: Math.round(baseline), clarity: Math.round(clarity),
      flatRatio, clipRatio, baselineRatio, noiseRatio, amplitudeP95: filteredP95,
    };
  }

  function compare(reference, candidates, fs, tolerance = toleranceSeconds) {
    const verdicts = [];
    const limit = Math.round(fs * tolerance);
    let i = 0;
    let j = 0;
    while (i < reference.length || j < candidates.length) {
      const ref = reference[i];
      const found = candidates[j];
      if (ref && found !== undefined && Math.abs(ref.sample - found) <= limit) {
        verdicts.push({ state: "match", sample: ref.sample, detected: found, symbol: ref.symbol, deltaMs: (found - ref.sample) * 1000 / fs });
        i++;
        j++;
      } else if (ref && (found === undefined || ref.sample < found)) {
        verdicts.push({ state: "miss", sample: ref.sample, detected: null, symbol: ref.symbol, deltaMs: null });
        i++;
      } else {
        verdicts.push({ state: "extra", sample: found, detected: found, symbol: null, deltaMs: null });
        j++;
      }
    }
    return verdicts;
  }

  function metrics(verdicts) {
    const count = { match: 0, extra: 0, miss: 0 };
    let error = 0;
    for (const row of verdicts) {
      count[row.state]++;
      if (row.state === "match") error += Math.abs(row.deltaMs);
    }
    return {
      tp: count.match, fp: count.extra, fn: count.miss,
      recall: count.match + count.miss ? count.match / (count.match + count.miss) : null,
      precision: count.match + count.extra ? count.match / (count.match + count.extra) : null,
      f1: 2 * count.match + count.miss + count.extra ? 2 * count.match / (2 * count.match + count.miss + count.extra) : null,
      meanErrorMs: count.match ? error / count.match : null,
    };
  }

  function intervals(marks, fs) {
    return marks.slice(1).map((sample, i) => ({ sample, bpm: 60 * fs / (sample - marks[i]) }));
  }

  function median(values) {
    if (!values.length) return null;
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  }

  function parseSignalCsv(text) {
    const lines = text.replace(/^\uFEFF/, "").trim().split(/\r?\n/);
    const headers = lines.shift()?.split(",").map(field => field.trim().toLowerCase());
    const layout = ["time_s", "lead_1_mv", "lead_2_mv"];
    if (!headers || headers.length < 2 || headers.length > 3 || headers.some((key, i) => key !== layout[i])) {
      throw new Error("表头应为 time_s,lead_1_mV，第三列 lead_2_mV 可选。");
    }
    if (lines.length < 200 || lines.length > 60000) throw new Error("样本行数应在 200 至 60,000 之间。");
    const data = lines.map((line, i) => {
      const cells = line.split(",").map(x => x.trim());
      if (cells.length !== headers.length ||
          cells.some((value, j) => !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value) ||
            !Number.isFinite(Number(value)) || (j > 0 && Math.abs(Number(value)) > 20))) {
        throw new Error("第 " + (i + 2) + " 行格式有误，电压绝对值须不超过 20 mV。");
      }
      return cells.map(Number);
    });
    const duration = data.at(-1)[0] - data[0][0];
    const fs = Math.round((data.length - 1) / duration);
    if (!Number.isFinite(fs) || fs < 100 || fs > 500 || data.length < 2 * fs || data.length > 120 * fs) {
      throw new Error("请使用每秒 100 至 500 个采样点、约 2 至 120 秒的信号。");
    }
    if (data.some((row, i) => Math.abs(row[0] - data[0][0] - i / fs) > 0.1 / fs)) {
      throw new Error("time_s 必须随行递增且接近等间隔，精度建议保留六位小数。");
    }
    return { fs, leads: headers.slice(1).map((_, i) => Float32Array.from(data, row => row[i + 1])) };
  }

  return { defaultSensitivity, toleranceSeconds, prepare, detect, quality, compare, metrics, intervals, median, parseSignalCsv };
});
