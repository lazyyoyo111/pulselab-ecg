"use strict";
globalThis.Neural = (() => {
  const $ = (id) => document.getElementById(id),
    sum = (a) => a.reduce((s, v) => s + v, 0),
    pct = (v) => (Number.isFinite(v) ? (100 * v).toFixed(2) + "%" : "—");
  const tags = "NSVFQ",
    colors = ["#386de3", "#ce6c2c", "#13977b", "#9757d4", "#cc557b"];
  function infer(x, net) {
    function conv(a, name, positive = true) {
      return net[name + ".weight"].map((w, i) =>
        a[0].map((_, t) => {
          let v = net[name + ".bias"][i];
          w.forEach((weights, c) => {
            for (let j = 0; j < weights.length; j++)
              v += weights[j] * (a[c][t + j - (weights.length >> 1)] || 0);
          });
          return positive ? Math.max(0, v) : v;
        }),
      );
    }
    const pool = (a) =>
      a.map((row) =>
        Array.from({ length: row.length / 2 }, (_, i) =>
          Math.max(row[2 * i], row[2 * i + 1]),
        ),
      );
    const a = pool(conv([x], "a"));
    let b = conv(a, "b");
    if (net["c.weight"])
      b = conv(b, "c", false).map((row, i) =>
        row.map((v, j) => Math.max(0, v + a[i][j])),
      );
    const features = pool(b).flat(),
      logits = net["out.weight"].map((row, i) =>
        row.reduce((z, v, j) => z + v * features[j], net["out.bias"][i]),
      );
    const m = Math.max(...logits),
      v = logits.map((z) => Math.exp(z - m));
    return v.map((a) => a / sum(v));
  }
  function occlusion(x, model) {
    const target = infer(x, model)[2];
    return Array.from({ length: 8 }, (_, j) => {
      const masked = x.slice();
      masked.fill(0, j * 8, j * 8 + 8);
      return target - infer(masked, model)[2];
    });
  }
  async function predict(x, s, fold) {
    if (s < 108 || s + 36 >= x.length) return { text: "窗口不完整" };
    await Promise.all(
      ["cnn3", "cnn5", "res5"].map((n) =>
        PulseAssets.script("data/" + n + ".js"),
      ),
    );
    const v = Array.from({ length: 64 }, (_, j) => {
      const p = s + (j - 48) * 2.25,
        i = Math.floor(p);
      return x[i] + (x[i + 1] - x[i]) * (p - i);
    });
    const mu = sum(v) / 64,
      sd = Math.max(0.05, Math.sqrt(sum(v.map((a) => (a - mu) ** 2)) / 64));
    const result = [cnn3, cnn5, res5].map((model, i) => {
      const y = infer(
          v.map((a) => (a - mu) / sd),
          model,
        ),
        max = Math.max(...y);
      return (
        ["CNN-3", "CNN-5", "ResNet-5"][i] +
        "　" +
        tags[y.indexOf(max)] +
        " " +
        pct(max)
      );
    });
    const split = fold === 4 ? "独立测试集" : fold === 5 ? "验证集" : "训练集，模型已见过此记录";
    return {
      text: result.join("　/　") + "。当前记录属于深度模型的" + split + "。分数非诊断概率。",
      deltas: occlusion(v.map((a) => (a - mu) / sd), cnn5),
    };
  }
  function metrics(m, i) {
    const tp = m[i][i],
      a = sum(m[i]),
      b = sum(m.map((row) => row[i]));
    return [a, tp / b, tp / a, (2 * tp) / (a + b)];
  }
  function canvas(host, name, series, scatter = false) {
    const wrap = Desk.node("div", "stack", "<h3>" + name + "</h3>"),
      cv = document.createElement("canvas");
    cv.setAttribute("aria-label", name);
    wrap.append(cv);
    host.append(wrap);
    function draw() {
      if (!cv.clientWidth) return;
      const w = cv.clientWidth,
        h = 228;
      cv.width = w * 2;
      cv.height = h * 2;
      const g = cv.getContext("2d");
      g.scale(2, 2);
      const all = series.flat(),
        lx = Math.min(0, ...all.map((p) => p[0])),
        hx = Math.max(1, ...all.map((p) => p[0])),
        ly = Math.min(0, ...all.map((p) => p[1])),
        hy = Math.max(1, ...all.map((p) => p[1]));
      g.font = "11px system-ui";
      g.fillStyle = getComputedStyle(cv).color;
      for (let i = 0; i <= 4; i++) {
        const y = 198 - i * 44;
        g.fillText(
          (ly + ((hy - ly) * i) / 4).toFixed(hy > 10 ? 0 : 2),
          3,
          y + 4,
        );
        g.fillText(
          (lx + ((hx - lx) * i) / 4).toFixed(hx > 10 ? 0 : 2),
          35 + (i * (w - 60)) / 4,
          218,
        );
        g.strokeStyle = getComputedStyle(cv).getPropertyValue("--line");
        g.beginPath();
        g.moveTo(39, y);
        g.lineTo(w - 18, y);
        g.stroke();
      }
      series.forEach((row, i) => {
        g.strokeStyle = g.fillStyle = colors[i];
        g.lineWidth = 2;
        g.setLineDash(i === 1 ? [6, 3] : i === 2 ? [2, 2] : []);
        g.beginPath();
        for (const [x, y] of row) {
          const px = 39 + ((x - lx) * (w - 59)) / (hx - lx),
            py = 198 - ((y - ly) * 176) / (hy - ly);
          if (scatter) g.fillRect(px - 2, py - 2, 4, 4);
          else g.lineTo(px, py);
        }
        if (!scatter) g.stroke();
      });
    }
    draw();
    new ResizeObserver((_, o) =>
      cv.isConnected ? draw() : o.disconnect(),
    ).observe(cv);
  }
  function plots(host, k, r, j) {
    host.replaceChildren();
    const all = PulseValidation.flatMap((v) => v.scores),
      roc = [],
      pr = [],
      dist = [],
      boxes = [],
      dis = [];
    for (let i = 0; i < 3; i++) {
      const pos = new Uint32Array(101),
        neg = new Uint32Array(101),
        hist = new Uint32Array(20);
      for (const row of all) {
        const score = row[i + 2];
        (row[1] ? pos : neg)[Math.floor(score / 10000)]++;
        hist[Math.min(19, Math.floor(score / 50000))]++;
      }
      const n = sum(pos),
        m = sum(neg),
        xs = [[0, 0]],
        ys = [[0, 1]];
      let tp = 0,
        fp = 0;
      for (let t = 100; t >= 0; t--) {
        tp += pos[t];
        fp += neg[t];
        xs.push([fp / m, tp / n]);
        if (tp + fp) ys.push([tp / n, tp / (tp + fp)]);
      }
      roc.push(xs);
      pr.push(ys);
      dist.push([...hist].map((n, i) => [(i + 0.5) / 20, n]));
      const f = PulseValidation.map(({ scores }) => {
        let a = 0,
          b = 0;
        for (const row of scores) {
          const y = +(row[i + 2] >= k);
          a += y * row[1];
          b += row[1] + y;
        }
        return (2 * a) / b;
      })
        .filter(Number.isFinite)
        .sort((a, b) => a - b);
      boxes.push([
        ["基础", "扩展", "提升树"][i],
        ...[0, 0.25, 0.5, 0.75, 1].map((q) =>
          pct(f[Math.round(q * (f.length - 1))]),
        ),
      ]);
      dis.push([
        ["基础", "扩展", "提升树"][i],
        ...[0, 1, 2].map(
          (h) => all.filter((a) => a[2 + i] >= k !== a[2 + h] >= k).length,
        ),
      ]);
    }
    const group = Desk.node(
      "div",
      "stack",
      "<h3>五折合并 · 蓝实线为基础，橙虚线为扩展，绿点线为树</h3><small>阈值步长 0.01。当前阈值 " +
        k / 1e6 +
        "，调整后点按钮重绘。</small>",
    );
    group.style.gridColumn = "1/-1";
    host.append(group);
    canvas(host, "ROC · 假阳性率 / 召回率", roc);
    canvas(host, "PR · 召回率 / 精确率", pr);
    canvas(host, "V 分数分布 · 区间中心 / 拍数", dist);
    canvas(
      host,
      "记录 " + r.id + " · 错误时刻 (s) / V 分数",
      [
        r.scores
          .filter((a) => a[j + 2] >= k !== !!a[1])
          .map((a) => [a[0] / 360, a[j + 2] / 1e6]),
      ],
      true,
    );
    const b = Desk.node(
      "div",
      "stack",
      "<h3>记录 F1 · 最小至最大</h3>" +
        Diagnostics.table(["模型", "最小", "Q1", "中位", "Q3", "最大"], boxes),
    );
    for (const row of boxes) {
      const [min, q1, med, q3, max] = row.slice(1).map(parseFloat);
      b.append(
        Desk.node(
          "div",
          "",
          "<small>" +
            row[0] +
            '</small><div style="height:22px;position:relative"><i style="position:absolute;top:10px;left:' +
            min +
            "%;width:" +
            (max - min) +
            '%;height:2px;background:var(--muted)"></i><i style="position:absolute;left:' +
            q1 +
            "%;width:" +
            (q3 - q1) +
            '%;height:20px;background:var(--tint);border:1px solid var(--curve)"></i><i style="position:absolute;left:' +
            med +
            '%;height:20px;width:3px;background:var(--curve)"></i></div>',
        ),
      );
    }
    host.append(
      b,
      Desk.node(
        "div",
        "stack",
        "<h3>分歧矩阵 · 判断不一致的拍数</h3>" +
          Diagnostics.table(["模型", "基础", "扩展", "提升树"], dis),
      ),
    );
  }
  function page() {
    const d = PulseDeep,
      table = Diagnostics.table;
    const host = $("deepContent");
    host.innerHTML =
      '<div class="card stack"><div class="bar"><h2>跨受试者分类</h2><select id="netPick" aria-label="神经网络">' +
      d.models
        .map((m, i) => '<option value="' + i + '">' + m.name + "</option>")
        .join("") +
      '</select></div><p id="deepSummary" class="key"></p><div class="spread" id="netResult"></div><p>原始心拍映射　N 常规与相关搏动 · S 室上性 · V 室性 · F 融合 · Q 其他。三分类排除 F、Q。训练只含 19 个 F 和 6 个 Q，少数类结果不稳定。</p><details><summary>数据划分、成本与学习曲线</summary><p>MIT-BIH · 训练 ' +
      d.train.join("、") +
      "；验证 " +
      d.validation.join("、") +
      "；测试 " +
      d.test.join("、") +
      '。固定训练 8 轮。参考峰前 300 ms 至后 100 ms，线性采样 64 点。测试时间为本机 CPU 批量前向耗时。</p><div id="lossCurve"></div></details></div><div class="card stack"><h2>自动找峰带来的影响</h2><p>五类 CNN · A、B、D 使用同一批留出记录，含边缘补齐。D 为过去斜率阈值检测并等待 100 ms。C 使用 118 与带噪版本全程，包含未加噪区间。允许 ±150 ms 一对一匹配。</p><div id="flows"></div><div class="tools"><label>漏报代价<input id="fnCost" type="number" value="3" min="0" max="100" style="width:82px"></label><label>误报代价<input id="fpCost" type="number" value="1" min="0" max="100" style="width:82px"></label><button id="deepExport">导出实验明细</button></div><p>V 类漏报包括未匹配的参考 V，误报包括多余候选中的 V。质量分组按 10 秒片段评分、使用参考峰，不参与训练。</p><div id="qualityFlow"></div></div><div class="card stack"><h2>外部验证 · SVDB</h2><p>PhysioNet 800–809，ECG1 · 128 Hz。无再训练，采用自动候选。导联、采样率和标注组成与 MIT-BIH 有差异。限于这 10 条公开记录。</p><div id="externalFlow"></div></div><div class="card stack"><div class="bar"><h2>卷积特征空间</h2><select id="projection" aria-label="降维"><option>PCA</option><option>UMAP</option></select></div><small>固定抽取 1,000 个测试拍。蓝 N，橙 S，绿 V，紫 F，粉 Q。坐标无医学单位。</small><div id="featureCloud"></div></div>';
    const downloads = Desk.node("div", "pills", "");
    for (const name of ["cnn3", "cnn5", "res5"]) {
      const a = document.createElement("a");
      a.href = "results/" + name + ".onnx";
      a.download = name + ".onnx";
      a.textContent = name + ".onnx ↓";
      downloads.append(a);
    }
    $("lossCurve").after(downloads);
    $("netPick").value = "2";
    function result() {
      const model = d.models[+$("netPick").value],
        m = model.matrix,
        classes = [...model.classes],
        n = sum(m.flat());
      $("deepSummary").textContent =
        model.name +
        "　测试 " +
        n +
        " 拍 · 准确率 " +
        pct(sum(m.map((r, i) => r[i])) / n) +
        " · 宏平均 F1 " +
        pct(sum(m.map((_, i) => metrics(m, i)[3])) / m.length) +
        " · " +
        model.params +
        " 参数 · FP32 " +
        ((model.params * 4) / 1024).toFixed(1) +
        " KiB · 训练 " +
        model.seconds +
        " s · 前向 " +
        model.ms +
        " ms";
      $("netResult").innerHTML =
        "<div><h3>参考 ↓　预测 →</h3>" +
        table(
          ["", ...classes],
          m.map((row, i) => [
            classes[i],
            ...row.map(
              (a) =>
                '<span style="display:block;padding:6px;background:color-mix(in srgb,var(--curve) ' +
                Math.round((26 * a) / (sum(row) || 1)) +
                '%,transparent)">' +
                a +
                "</span>",
            ),
          ]),
        ) +
        "</div><div><h3>各类别表现</h3>" +
        table(
          ["类别", "训练", "测试", "精确率", "召回率", "F1"],
          classes.map((c, i) => [
            c,
            model.trainCounts[i],
            ...metrics(m, i).map((v, j) => (j ? pct(v) : v)),
          ]),
        ) +
        "</div>";
      $("lossCurve").replaceChildren();
      canvas(
        $("lossCurve"),
        "加权交叉熵 · 蓝训练 / 橙验证 · 横轴为轮次",
        [0, 1].map((j) => model.history.map((a, i) => [i + 1, a[j]])),
      );
    }
    $("netPick").onchange = result;
    result();
    function flow() {
      const cost = ([a, b]) =>
        Math.round(
          a * Math.max(0, +$("fnCost").value) +
            b * Math.max(0, +$("fpCost").value),
        );
      function stats([key, m]) {
        const [n, pr, re, f] = metrics(m, 2),
          fn = n - m[2][2],
          fp = sum(m.map((r) => r[2])) - m[2][2];
        return [
          key,
          n,
          fn,
          fp,
          pct(f),
          sum(m.map((r) => r[5] || 0)),
          sum(m[5] || []),
          cost([fn, fp]),
        ];
      }
      const cols = [
        "条件",
        "参考 V",
        "漏 V",
        "误 V",
        "V F1",
        "漏峰",
        "多峰",
        "代价",
      ];
      $("flows").innerHTML = table(cols, d.flows.map(stats));
      const all = d.external.reduce(
        (a, [, m]) => a.map((r, i) => r.map((v, j) => v + m[i][j])),
        Array.from({ length: 6 }, () => Array(6).fill(0)),
      );
      $("externalFlow").innerHTML = table(cols, [
        stats(["合并", all]),
        ...d.external.map(stats),
      ]);
      $("qualityFlow").innerHTML = table(
        cols.slice(0, 5),
        d.quality.map((r) => stats(r).slice(0, 5)),
      );
    }
    $("fnCost").oninput = $("fpCost").oninput = flow;
    flow();
    $("deepExport").onclick = () =>
      PulseAssets.download("deep.csv", [
        ["group", "actual", "predicted", "count"],
        ...[
          ...d.flows,
          ...d.external,
          ...d.quality,
          ...d.models.map((m) => [m.name, m.matrix]),
        ].flatMap(([key, m]) =>
          m.flatMap((r, i) =>
            r.map((v, j) => [key, tags[i] || "extra", tags[j] || "miss", v]),
          ),
        ),
      ]);
    async function cloud() {
      const el = $("featureCloud"),
        umap = $("projection").selectedIndex;
      if (umap)
        try {
          await PulseAssets.script("data/projection.js");
        } catch {
          el.textContent = "未缓存 UMAP 投影。";
          return;
        }
      el.replaceChildren();
      canvas(
        el,
        "CNN-5 · " + (umap ? "UMAP" : "PCA"),
        [0, 1, 2, 3, 4].map((i) =>
          d.pca.flatMap((r, j) =>
            r[2] === i ? [umap ? Projection[j] : r] : [],
          ),
        ),
        true,
      );
    }
    $("projection").onchange = cloud;
    cloud();
  }
  return { page, infer, predict, plots, occlusion };
})();
