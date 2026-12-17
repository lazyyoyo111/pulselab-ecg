"use strict";
globalThis.PulseRaw = {};
globalThis.Diagnostics = (() => {
  const $ = (id) => document.getElementById(id),
    models = ["基础逻辑回归", "扩展逻辑回归", "梯度提升树"],
    db = PulseValidation;
  const pct = (v) => (Number.isFinite(v) ? (v * 100).toFixed(1) + "%" : "—"),
    tag = (y) => (y ? "V" : "N");
  const table = (cols, rows) =>
    '<div class="scroll"><table><thead><tr>' +
    cols.map((c) => "<th>" + c + "</th>").join("") +
    "</tr></thead><tbody>" +
    rows
      .map(
        (r) => "<tr>" + r.map((c) => "<td>" + c + "</td>").join("") + "</tr>",
      )
      .join("") +
    "</tbody></table></div>";
  const options = (arr) =>
    arr.map((v, i) => '<option value="' + i + '">' + v + "</option>").join("");
  let version = 0,
    current = "",
    last,
    resize;
  async function signal(id) {
    if (last?.id === id) return last;
    if (!db.some((r) => r.id === id)) throw Error();
    await PulseAssets.script("data/replay/" + id + ".js");
    const { gain, x, refs, q } = PulseRaw[id],
      bytes = atob(x),
      data = new Float32Array(bytes.length);
    let n = 0,
      value = 0,
      b = 0;
    while (b < bytes.length) {
      let a = 0,
        j = 0,
        v;
      do {
        v = bytes.charCodeAt(b++);
        a |= (v & 127) << j;
        j += 7;
      } while (v & 128);
      value += (a >>> 1) ^ -(a & 1);
      data[n++] = value / gain;
    }
    return (last = { id, x: data.subarray(0, n), refs, q });
  }
  function features(raw, s) {
    const { x, refs } = raw,
      i = refs.indexOf(s),
      pre = s - refs[i - 1],
      post = refs[i + 1] - s;
    const median = (a) => a.sort((a, b) => a - b)[a.length >> 1];
    function shape(t) {
      const w = x.slice(t - 36, t + 37),
        b = (w[0] + w.at(-1)) / 2,
        h = Math.max(...w) - Math.min(...w);
      const norm = Math.sqrt(w.reduce((sum, v) => sum + (v - b) ** 2, 0)) || 1;
      return {
        h,
        width: w.reduce((sum, v) => sum + Math.abs(v - b), 0) / (h || 1) / 0.36,
        vec: w.map((v) => (v - b) / norm),
      };
    }
    const a = shape(s),
      rr = [],
      sim = [],
      width = [];
    for (
      let j = Math.max(1, i - 8);
      j <= Math.min(refs.length - 1, i + 8);
      j++
    ) {
      if (j === i || refs[j] < 36 || refs[j] + 36 >= x.length) continue;
      const o = shape(refs[j]);
      rr.push(refs[j] - refs[j - 1]);
      width.push(o.width);
      sim.push(a.vec.reduce((sum, v, k) => sum + v * o.vec[k], 0));
    }
    const m = median(rr) || 1;
    return {
      pre,
      post,
      values: [
        pre / (pre + post),
        a.width,
        a.h,
        pre / m,
        post / m,
        a.width / Math.max(1, median(width)),
        median(sim),
      ].map((v) => +v.toFixed(5)),
    };
  }
  function trace(cv, raw, s, span = 3) {
    const start = Math.max(
      0,
      Math.min(raw.x.length / 360 - span, s / 360 - span / 2),
    );
    PulseCharts.wave(cv, {
      signal: raw.x,
      fs: 360,
      start,
      duration: span,
      cursor: s,
    });
  }
  function review(p) {
    const host = $("reviewContent");
    host.innerHTML =
      '<div class="card stack"><div class="tools"><label>记录<select id="rvId">' +
      db.map((r) => "<option>" + r.id + "</option>").join("") +
      '</select></label><select aria-label="模型" id="rvModel">' +
      options(models) +
      '</select><select id="rvType" aria-label="筛选">' +
      options([
        "所有错误",
        "仅误报",
        "仅漏报",
        "模型分歧",
        "已收藏",
        "全部心拍",
        "待复核区间",
      ]) +
      '</select><label>阈值 <output id="rvOut"></output><input id="rvCut" type="range" min="1" max="99"></label></div><div class="bar"><strong id="reviewSummary" role="status"></strong><div class="tools"><button id="rvPrev">上一拍</button><button id="rvNext">下一拍</button><button id="rvStar">收藏</button></div></div><div id="rvDetails" class="stack"><canvas id="rvWave" aria-label="心拍前后波形，竖线为参考时点"></canvas><div class="bar"><span id="rvTiming"></span><a id="rvHeart">看电传导 →</a></div><div class="spread"><div id="rvModels"></div><div id="rvTerms"></div></div><div class="tools"><label>人工复核<select id="rvAnswer"><option>待复核</option><option>N</option><option>V</option><option>无法判断</option></select></label><button id="rvCSV">导出复核</button><button id="rvNet">用 CNN 比较</button></div><p id="rvInference"></p><div id="rvExplain" class="stack" aria-live="polite"></div></div></div><div class="card stack"><h2>不确定时，能否交给人工？</h2><label>暂缓判断的阈值半宽 <output id="rvBandText"></output><input type="range" id="rvBand" min="0" max="49" value="10"></label><p id="rvRisk" class="key"></p><p>分数离阈值越近越优先复核。覆盖率按当前记录计算，错误率仅统计保留的样本。阈值仅用于探索。</p><div id="rvAll"></div><button id="rvCharts">查看五折 ROC、PR、分数与记录分布</button><div id="rvPlots" class="spread"></div></div>';
    const id = $("rvId"),
      mod = $("rvModel"),
      kind = $("rvType"),
      cut = $("rvCut"),
      band = $("rvBand");
    id.value = db.some((r) => r.id === p.get("id")) ? p.get("id") : "203";
    mod.selectedIndex = /^[012]$/.test(p.get("model"))
      ? +p.get("model")
      : id.value === "223"
        ? 1
        : 2;
    cut.value = p.get("cut") || 50;
    band.value = p.get("margin") || 10;
    kind.selectedIndex = Math.min(6, Math.max(0, +p.get("type") || 0));
    let pool = [],
      at = 0,
      raw,
      record;
    async function refresh(keep) {
      const epoch = ++version,
        target = keep === true ? pool[at]?.[0] : Number(keep);
      record = db.find((r) => r.id === id.value);
      const k = +cut.value * 10000,
        j = mod.selectedIndex + 2,
        rad = +band.value * 10000,
        stars = new Set(Desk.read("beats"));
      $("rvOut").value = (k / 1e6).toFixed(2);
      $("rvBandText").value = (rad / 1e6).toFixed(2);
      let n = 0,
        err = 0;
      pool = record.scores.filter((a) => {
        const v = a[j] >= k,
          wrong = v !== !!a[1],
          reject = Math.abs(a[j] - k) < rad;
        if (!reject) {
          n++;
          err += +wrong;
        }
        return [
          wrong,
          wrong && v,
          wrong && !v,
          a.slice(2).some((z) => z >= k !== v),
          stars.has(record.id + "." + a[0]),
          true,
          reject,
        ][kind.selectedIndex];
      });
      at = Math.max(
        0,
        pool.findIndex((a) => a[0] === target),
      );
      $("rvRisk").textContent =
        "自动覆盖 " +
        pct(n / record.scores.length) +
        "　保留 " +
        n +
        " 拍，错误率 " +
        pct(err / n) +
        "　转交人工 " +
        (record.scores.length - n) +
        " 拍";
      $("rvAll").innerHTML =
        "<h3>已收藏 · 公开记录</h3>" +
        Desk.read("beats")
          .map((key) => {
            const [rid, s] = key.split(".");
            return /^\d+$/.test(s) && /^\d+$/.test(rid)
              ? '<a href="#review?id=' +
                  rid +
                  "&s=" +
                  s +
                  '&type=5">' +
                  rid +
                  " / " +
                  (s / 360).toFixed(2) +
                  " s　</a>"
              : "";
          })
          .join("");
      resize = null;
      $("rvDetails").hidden = true;
      for (const key of ["rvPrev", "rvNext", "rvStar"]) $(key).disabled = true;
      current =
        "#review?id=" +
        record.id +
        "&model=" +
        mod.selectedIndex +
        "&cut=" +
        cut.value +
        "&type=" +
        kind.selectedIndex +
        "&margin=" +
        band.value;
      if (!pool.length) {
        $("reviewSummary").textContent =
          "没有符合条件的心拍。可切换到全部心拍。";
        return;
      }
      $("reviewSummary").textContent = "读取记录 " + record.id + "…";
      try {
        const result = await signal(record.id);
        if (version !== epoch) return;
        raw = result;
        draw();
      } catch (e) {
        $("reviewSummary").textContent = "波形加载失败，请重新选择记录。";
        console.error(e);
      }
    }
    function draw() {
      if (!pool.length || !raw || record.id !== raw.id) return;
      const [s, y, ...scores] = pool[at],
        key = raw.id + "." + s,
        k = +cut.value * 1e4;
      for (const id of ["rvPrev", "rvNext", "rvStar"]) $(id).disabled = false;
      $("rvDetails").hidden = false;
      current = current.split("&s=")[0] + "&s=" + s;
      $("reviewSummary").textContent =
        raw.id +
        " · " +
        (s / 360).toFixed(3) +
        " s　参考 " +
        tag(y) +
        "　" +
        (at + 1) +
        " / " +
        pool.length;
      $("rvStar").textContent = Desk.read("beats").includes(key)
        ? "取消收藏"
        : "☆ 收藏";
      $("rvAnswer").value = Desk.read("answers", {})[key] || "待复核";
      $("rvAnswer").onchange = () =>
        Desk.save("answers", {
          ...Desk.read("answers", {}),
          [key]: $("rvAnswer").value,
        });
      $("rvHeart").href = "#heart?rhythm=" + (y ? "pvc" : "normal");
      trace($("rvWave"), raw, s);
      resize = () => trace($("rvWave"), raw, s);
      const { values, pre, post } = features(raw, s),
        quality = raw.q[Math.floor(s / 3600)];
      $("rvTiming").textContent =
        "MLII · 第 " +
        record.fold +
        " 折　前 / 后 RR " +
        Math.round(pre / 0.36) +
        " / " +
        Math.round(post / 0.36) +
        " ms　局部质量 " +
        quality +
        "/100";
      $("rvModels").innerHTML =
        table(
          ["模型", "V 分数", "预测", "核对"],
          scores.map((v, i) => [
            models[i],
            (v / 1e6).toFixed(4),
            tag(v >= k),
            v >= k === !!y
              ? '<b class="ok">正确</b>'
              : '<b class="hot">' + (y ? "漏报" : "误报") + "</b>",
          ]),
        ) +
        "<p>V 分数仅表示当前模型的分类倾向。选用已标注的 N/V 心拍及前后邻拍。</p>";
      const wi = mod.selectedIndex === 0 ? 0 : 1,
        { w, mu, sd } = FoldWeights[record.fold - 1][wi],
        titles = [
          "前间期占比",
          "等效宽度 ms",
          "峰峰值 mV",
          "前 RR 比",
          "后 RR 比",
          "相对宽度",
          "邻拍相似度",
        ];
      const terms = mu
        .map((m, i) => [
          titles[i],
          values[i],
          (w[i + 1] * (values[i] - m)) / sd[i],
        ])
        .sort((a, b) => Math.abs(b[2]) - Math.abs(a[2]));
      $("rvTerms").innerHTML =
        "<h3>" +
        models[wi] +
        " · 对数几率贡献</h3>" +
        table(
          ["特征", "输入", "贡献"],
          terms.map(([a, b, c]) => [
            a,
            b.toFixed(3),
            (c >= 0 ? "+" : "") + c.toFixed(3),
          ]),
        ) +
        "<small>截距 " +
        w[0].toFixed(3) +
        "，正值推向 V。树模型请参考分数对比。</small>";
      const outlier = mu.some((m, i) => Math.abs(values[i] - m) > 4 * sd[i]);
      $("rvInference").textContent =
        quality < 55
          ? "信号质量不足 · 优先复核"
          : outlier
            ? "超出训练特征的常见范围（超过 4 个标准差），请人工复核。"
            : Math.abs(scores[mod.selectedIndex] - k) < +band.value * 10000
              ? "分数接近阈值 · 暂缓判断"
              : "当前模型倾向 " + tag(scores[mod.selectedIndex] >= k);
      $("rvInference").className = "key";
      const explain = $("rvExplain");
      explain.replaceChildren();
      $("rvNet").onclick = async () => {
        const el = document.createElement("p");
        explain.replaceChildren(el);
        const selectedFold = record.fold,
          x = raw.x;
        el.textContent = "计算中…";
        try {
          const result = await Neural.predict(x, s, selectedFold);
          if (!el.isConnected || pool[at]?.[0] !== s || x !== raw.x) return;
          el.textContent = result.text;
          if (result.deltas) {
            const rows = result.deltas.map((v, i) => [
              (i * 50 - 300) + " 至 " + (i * 50 - 250) + " ms",
              (v >= 0 ? "+" : "") + (100 * v).toFixed(2) + " 个百分点",
            ]);
            const top = result.deltas.reduce((k,v,i,a) => Math.abs(v)>Math.abs(a[k]) ? i : k,0);
            explain.append(Desk.node("details", "", "<summary>CNN-5 遮挡实验 · 分数变化最大区间 " +
              rows[top][0] + "</summary><p>以参考峰为 0，依次把每 50 ms 的标准化信号置零。正值表示遮挡后 V 分数下降。该实验衡量模型敏感度，无法据此确定病因。</p>" +
              table(["时间窗", "原始 V 分数 − 遮挡后分数"], rows)));
          }
        } catch {
          el.textContent = "模型文件暂不可用。";
        }
      };
    }
    $("rvStar").onclick = () => {
      Desk.toggle("beats", record.id + "." + pool[at][0]);
      refresh(true);
    };
    $("rvPrev").onclick = () => {
      at = (at + pool.length - 1) % pool.length;
      draw();
    };
    $("rvNext").onclick = () => {
      at = (at + 1) % pool.length;
      draw();
    };
    for (const el of [id, mod, kind, cut, band])
      el.oninput = () => refresh(true);
    $("rvCharts").onclick = () =>
      Neural.plots($("rvPlots"), +cut.value * 10000, record, mod.selectedIndex);
    $("rvCSV").onclick = () =>
      PulseAssets.download("review.csv", [
        ["record", "sample", "review"],
        ...Object.entries(Desk.read("answers", {})).map(([k, a]) => [
          ...k.split("."),
          a,
        ]),
      ]);
    refresh(p.get("s"));
  }
  function quiz(p) {
    const host = $("quizContent");
    host.innerHTML =
      '<div class="card stack"><div class="bar"><select id="quizLevel" aria-label="挑战类型"><option>人机对照 · N / V</option><option>入门 · RR 与心率</option><option>进阶 · 提前搏动</option><option>研究 · 阈值与决策</option></select><button id="qReset">重新出题</button></div><h2 id="qPrompt"></h2><canvas id="qPlot" aria-label="待判读的心拍"></canvas><div id="qAnswers" class="tools"></div><div id="qNote" class="key" aria-live="polite"></div><div class="bar"><span id="qScore"></span><button id="qNext" class="go">下一题</button></div><div id="qLog" class="stack"></div></div>';
    const level = $("quizLevel"),
      day = Math.floor(Date.now() / 86400000),
      daily = p.has("daily");
    let n = 0,
      log = [],
      seq = 0,
      seed = day;
    function random() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    async function next() {
      const ticket = ++seq,
        mode = level.selectedIndex;
      $("qNext").disabled = true;
      $("qAnswers").replaceChildren();
      $("qPrompt").textContent = "准备病例…";
      $("qNote").textContent = "本次 5 题，样本刻意抽取，分数仅代表本次练习。";
      const r = db.filter((r) =>
          ["203", "223", "119", "208", "201"].includes(r.id),
        )[Math.floor(random() * 5)],
        choices = r.scores.filter((a) => a[1] === Number((n + day) % 2)),
        row = choices[Math.floor(random() * choices.length)] || r.scores[0];
      const [s, y, , v] = row;
      let raw;
      try {
        raw = await signal(r.id);
      } catch {
        $("qPrompt").textContent = "记录未缓存，请重新连接本地资源后重试。";
        return;
      }
      if (ticket !== seq || $("view-quiz").hidden || !level.isConnected) return;
      const { pre, post } = features(raw, s),
        rate = Math.round(21600 / pre),
        k = [0.3, 0.5, 0.7][n % 3];
      const [prompt, answers, correct] = [
        ["竖线处更像哪一类？", ["常规搏动 N", "室性期前搏动 V"], y],
        [
          "前 RR 为 " + Math.round(pre / 0.36) + " ms，瞬时心率约多少？",
          [rate + " bpm", rate + 28 + " bpm"],
          0,
        ],
        ["这一拍的前 RR 比后 RR 短吗？", ["短", "不短"], +(pre >= post)],
        [
          "V 分数 " + (v / 1e6).toFixed(6) + "，阈值 " + k + "，模型如何分类？",
          ["N", "V"],
          +(v >= 1e6 * k),
        ],
      ][mode];
      $("qPrompt").textContent = n + 1 + " / 5　" + prompt;
      resize = () => trace($("qPlot"), raw, s);
      resize();
      for (const i of random() > 0.5 ? [0, 1] : [1, 0]) {
        const b = document.createElement("button");
        b.textContent = answers[i];
        b.onclick = () => {
          const ai = +(v >= 500000);
          n++;
          log.push({ id: r.id, s, y, ai, i, correct });
          $("qNote").textContent =
            (i === correct
              ? "回答正确。"
              : "正确答案为 " + answers[correct] + "。") +
            " 前后 RR " +
            Math.round(pre / 0.36) +
            " / " +
            Math.round(post / 0.36) +
            " ms，心率按 60000 ÷ 前 RR 估算。参考 " +
            tag(y) +
            "，扩展逻辑回归在 0.50 时判为 " +
            tag(ai) +
            "。提前或变宽不足以单独确定类别。";
          $("qAnswers").replaceChildren();
          $("qNext").disabled = n === 5;
          const scores = (a) =>
            pct(log.filter((z) => a(z) === z.correct).length / n) +
            "，漏报 " +
            log.filter((z) => z.y && !a(z)).length +
            "，误报 " +
            log.filter((z) => !z.y && a(z)).length;
          $("qScore").textContent = mode
            ? "答对 " + log.filter((z) => z.i === z.correct).length + " / " + n
            : "你 " + scores((z) => z.i) + "　AI " + scores((z) => z.ai);
          $("qLog").innerHTML = log
            .map(
              (z) =>
                '<a href="#review?id=' +
                z.id +
                "&s=" +
                z.s +
                '&type=5">复盘 ' +
                z.id +
                " · " +
                (z.s / 360).toFixed(3) +
                " s　" +
                (z.correct === z.i ? "✓" : "错题") +
                (mode === 0 && z.ai !== z.i ? " · 人机分歧" : "") +
                "</a>",
            )
            .join("");
          if (n === 5)
            Desk.save(
              "scores",
              [{ day, mode, log }, ...Desk.read("scores")].slice(0, 10),
            );
        };
        $("qAnswers").append(b);
      }
    }
    const previous = Desk.read("scores");
    const archive = Desk.node(
      "details",
      "card",
      "<summary>历史练习与错题</summary>",
    );
    for (const entry of previous) {
      const row = Desk.node("div", "pills", "");
      row.append(
        new Date(entry.day * 86400000).toLocaleDateString() +
          "　答对 " +
          entry.log.filter((x) => x.i === x.correct).length +
          " / " +
          entry.log.length,
      );
      for (const x of entry.log.filter((x) => x.correct !== x.i)) {
        const a = document.createElement("a");
        a.textContent = x.id + " · " + (x.s / 360).toFixed(2) + " s";
        a.href =
          "#review?" + new URLSearchParams({ id: x.id, s: x.s, type: 5 });
        row.append(a);
      }
      archive.append(row);
    }
    host.append(archive);
    function start() {
      log = [];
      n = 0;
      $("qScore").textContent = "";
      $("qLog").replaceChildren();
      next();
    }
    $("qNext").onclick = next;
    level.onchange = $("qReset").onclick = start;
    if (!daily) seed = Date.now();
    start();
  }
  addEventListener("resize", () => {
    if (!$("view-review").hidden || !$("view-quiz").hidden) resize?.();
  });
  function open(id, p) {
    version++;
    resize = null;
    if (id === "quiz") quiz(p);
    else if (id === "deep") Neural.page();
    else review(p);
  }
  return { open, signal, features, table, url: () => current };
})();
