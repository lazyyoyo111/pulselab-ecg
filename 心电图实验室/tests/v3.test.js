const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");
const { summarize } = require("../scripts/cross-validation"),
  deep = require("../results/deep.json");
require("../src/neural");
require("../data/cnn5");
require("../data/cases");
require("../data/validation");
require("../data/weights");
test("F1 zero stays numeric while no V and no predictions remains undefined", () => {
  const row = (y) => summarize([{ scores: [[0, y, 0, 0, 0]] }])[0].f1;
  assert.equal(row(1), 0);
  assert.equal(row(0), null);
  assert.equal(
    require("../results/validation.json").records.find((r) => r.id === "111")
      .metrics[0].f1,
    0,
  );
});
test("CNN browser predictions agree with PyTorch", () => {
  const [x, y] = deep.example;
  Neural.infer(x, cnn5).forEach((v, i) => assert.ok(Math.abs(v - y[i]) < 1e-5));
  assert.equal(
    new Set([...deep.train, ...deep.validation, ...deep.test]).size,
    28,
  );
  assert.equal(deep.external.length, 10);
  for (const m of deep.models) assert.equal(m.history.length, 8);
});
test("all case resolutions available, validated lengths", () => {
  assert.equal(PulseCases.length, 320);
  for (const { id } of PulseCases) {
    require("../data/low/" + id);
    require("../data/hires/" + id);
    assert.equal(Buffer.from(PulseLow[id], "base64").length, 24000);
    assert.equal(Buffer.from(PulseHD[id], "base64").length, 120000);
  }
});
test("all fold replays reconstruct original signal and logistic contributions", async (t) => {
  const before = global.PulseAssets;
  t.after(() => {
    global.PulseAssets = before;
    delete global.addEventListener;
  });
  global.addEventListener = () => {};
  global.PulseAssets = { script: (p) => require("../" + p) };
  require("../src/diagnostics");
  for (const record of PulseValidation) {
    const raw = await Diagnostics.signal(record.id);
    const r = require("../scripts/wfdb").loadRecord(
      path.resolve(__dirname, "../../心电数据备份/原始记录/mitdb"),
      record.id,
    );
    assert.deepEqual(raw.x, r.lead(record.lead - 1));
    for (const row of record.scores.filter((_, i) => i % 37 === 0)) {
      const { values } = Diagnostics.features(raw, row[0]);
      FoldWeights[record.fold - 1].forEach(({ mu, sd, w }, j) => {
        const z = mu.reduce(
          (s, m, i) => s + ((values[i] - m) / sd[i]) * w[i + 1],
          w[0],
        );
        assert.ok(
          Math.abs(1 / (1 + Math.exp(-z)) - row[j + 2] / 1e6) < 0.000002,
        );
      });
    }
  }
});

test("CNN sensitivity uses eight independent 50 ms windows", () => {
  const [x, probs] = deep.example;
  const before = x.slice();
  const deltas = Neural.occlusion(x, cnn5);
  assert.equal(deltas.length, 8);
  assert.deepEqual(x, before);
  deltas.forEach((delta, i) => {
    const masked = x.slice().fill(0, i*8, i*8+8);
    assert.ok(Math.abs(probs[2] - Neural.infer(masked, cnn5)[2] - delta) < 1e-5);
  });
});
