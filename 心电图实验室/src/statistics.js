(function (root) {
  "use strict";

  function ratios({ tp, fp, fn }) {
    return {
      precision: tp + fp ? tp / (tp + fp) : null,
      recall: tp + fn ? tp / (tp + fn) : null,
      f1: 2 * tp + fp + fn ? 2 * tp / (2 * tp + fp + fn) : null,
    };
  }

  function summarize(rows) {
    const sum = { tp: 0, fp: 0, fn: 0 };
    rows.forEach(row => Object.keys(sum).forEach(key => { sum[key] += row[key]; }));
    const metrics = rows.map(ratios);
    const macro = Object.fromEntries(Object.keys(ratios(sum)).map(key => {
      const defined = metrics.map(row => row[key]).filter(Number.isFinite);
      return [key, defined.length ? defined.reduce((a, b) => a + b, 0) / defined.length : null];
    }));
    return { pooled: ratios(sum), macro };
  }

  function bootstrap(series, groupIds, { seed = 20261216, repeats = 2000 } = {}) {
    const groups = new Map();
    groupIds.forEach((id, index) => {
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id).push(index);
    });
    const clusters = [...groups.values()];
    const metrics = ["precision", "recall", "f1"];
    const results = series.map(() => ({ pooled: {}, macro: {} }));
    for (const result of results) for (const mean of Object.values(result)) {
      for (const metric of metrics) mean[metric] = [];
    }
    const paired = [];
    let random = seed >>> 0;
    for (let i = 0; i < repeats; i++) {
      const indices = [];
      for (let j = 0; j < clusters.length; j++) {
        random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
        indices.push(...clusters[Math.floor(random / 4294967296 * clusters.length)]);
      }
      const observed = series.map(rows => summarize(indices.map(index => rows[index])));
      observed.forEach((summary, index) => {
        for (const mean of ["pooled", "macro"]) for (const metric of metrics) {
          const value = summary[mean][metric];
          if (value !== null) results[index][mean][metric].push(value);
        }
      });
      if (observed.length === 2 && observed.every(row => row.macro.f1 !== null)) {
        paired.push(observed[0].macro.f1 - observed[1].macro.f1);
      }
    }
    const interval = values => {
      if (clusters.length < 2 || !values.length) return null;
      values.sort((a, b) => a - b);
      return [.025, .975].map(q => values[Math.round(q * (values.length - 1))]);
    };
    for (const result of results) for (const mean of Object.values(result)) {
      for (const metric of metrics) mean[metric] = interval(mean[metric]);
    }
    return { models: results, paired: interval(paired) };
  }

  function scoring(rows, col) {
    const counts = new Map();
    const bins = Array.from({ length: 10 }, () => ({ score: 0, positives: 0, n: 0 }));
    let positives = 0, brier = 0;
    for (const row of rows) {
      const target = row[1], score = row[col];
      if (!counts.has(score)) counts.set(score, [0, 0]);
      counts.get(score)[target]++;
      const p = score / 1e6;
      const bin = bins[Math.min(9, Math.floor(p * 10))];
      bin.score += p;
      bin.positives += target;
      bin.n++;
      positives += target;
      brier += (p - target) ** 2;
    }
    let precisionRecall = [{ recall: 0, precision: 1 }], tp = 0, fp = 0, ap = 0;
    for (const score of [...counts.keys()].sort((a, b) => b - a)) {
      const [neg, pos] = counts.get(score);
      tp += pos;
      fp += neg;
      if (positives) {
        const precision = tp / (tp + fp);
        ap += pos / positives * precision;
        precisionRecall.push({ recall: tp / positives, precision });
      }
    }
    const calibration = bins.map(({ n, score, positives }) => ({
      n, predicted: n ? score / n : null, observed: n ? positives / n : null,
    }));
    const ece = calibration.reduce((sum, bin) => sum + bin.n * Math.abs(bin.predicted - bin.observed), 0);
    return { ap: positives ? ap : null, brier: rows.length ? brier / rows.length : null,
      ece: rows.length ? ece / rows.length : null, calibration, precisionRecall, positives };
  }

  const api = { ratios, summarize, bootstrap, scoring };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PulseStats = api;
})(globalThis);
