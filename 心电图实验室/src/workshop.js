"use strict";
(() => {
  const $ = (id) => document.getElementById(id),
    { node } = Desk;
  const graph = node(
    "details",
    "card pd",
    "<summary>医学知识图谱 · 结构、波形与机制</summary><div class='stack'><div class='tools'></div><div class='chain'></div><p></p><div class='pills'></div></div>",
  );
  $("parts").after(graph);
  const nodes = [
    [
      "P 波",
      "心房",
      "心房去极化",
      "P wave",
      "心房异位激动可能产生提前且形态不同的 P 波。",
      "pac",
    ],
    [
      "PR 间期",
      "房室结",
      "房室传导",
      "PR interval",
      "房室结传导延缓可使 PR 间期延长。",
      "av",
    ],
    [
      "QRS 波群",
      "心室与传导束",
      "心室去极化",
      "QRS complex",
      "异常起源或左右心室激动不同步都可能导致宽波群。",
      "bbb",
    ],
    [
      "T 波",
      "心室肌",
      "心室复极化",
      "T wave",
      "观察 T 波终点可以练习 QT 间期测量，低幅或融合时应谨慎。",
      "normal",
    ],
    [
      "RR 间期",
      "窦房结及传导系统",
      "相邻心室激动",
      "RR interval",
      "RR 不齐可见于多种节律；错漏检也能造成类似的表象。",
      "af",
    ],
  ];
  for (const [name, part, action, en, note, mode] of nodes) {
    const b = node("button", "", name);
    graph.querySelector(".tools").append(b);
    b.onclick = () => {
      graph
        .querySelectorAll("button")
        .forEach((el) => el.setAttribute("aria-pressed", b === el));
      graph.querySelector(".chain").innerHTML = [
        part,
        action,
        name + " · " + en,
      ]
        .map((t) => "<b>" + t + "</b>")
        .join(" → ");
      graph.querySelector("p").textContent = note;
      graph.querySelector(".pills").innerHTML =
        '<a href="#heart?rhythm=' +
        mode +
        '">观察激动</a><a href="#lab">练习测量</a><a href="#quiz">开始挑战</a>';
    };
  }
  graph.querySelector("button").click();
  const training = node(
    "details",
    "pd card",
    "<summary>特征消融与训练过程 · 仅单拍实验</summary><div class='stack'><p>固定演示数据，训练 9,501 拍，测试 119 与 208。阈值 0.50。对比去掉一组特征后的变化。</p><div class='tools'><button id='trainStart'>重新训练三组</button><button id='trainStop' disabled>取消</button><output id='epochLog'></output></div><canvas aria-label='每轮训练集交叉熵'></canvas><div id='ablation'></div></div>",
  );
  $("beatStudy").append(training);
  let worker;
  function fit() {
    self.onmessage = (e) => {
      const data = e.data,
        train = data.filter((v) => v.fit),
        test = data.filter((v) => !v.fit);
      for (const [mode, cols] of [
        [0, [0, 1, 2]],
        [1, [0]],
        [2, [1, 2]],
      ]) {
        const mean = (fn) =>
          train.reduce((s, r) => s + fn(r), 0) / train.length;
        const mu = cols.map((i) => mean((r) => r.x[i])),
          sd = cols.map(
            (i, j) => Math.sqrt(mean((r) => (r.x[i] - mu[j]) ** 2)) || 1,
          );
        const vec = (r) => [1, ...cols.map((i, j) => (r.x[i] - mu[j]) / sd[j])],
          X = train.map(vec),
          w = X[0].map(() => 0);
        function pred(x) {
          let a = 0;
          for (let k = 0; k < w.length; k++) a += x[k] * w[k];
          return 1 / (1 + Math.exp(-a));
        }
        for (let epoch = 0; epoch < 180; epoch++) {
          const grad = w.map(() => 0);
          let loss = 0;
          for (let i = 0; i < X.length; i++) {
            const p = pred(X[i]),
              y = train[i].y;
            loss -= Math.log(Math.max(1e-15, y ? p : 1 - p));
            for (let k = 0; k < w.length; k++) grad[k] += (p - y) * X[i][k];
          }
          for (let k = 0; k < w.length; k++) w[k] -= (0.6 * grad[k]) / X.length;
          if (epoch % 4 === 0 || epoch === 179)
            postMessage({ mode, epoch, loss: loss / X.length, weights: w });
        }
        let tp = 0,
          fn = 0,
          fp = 0;
        for (const r of test) {
          const v = pred(vec(r)) >= 0.5;
          if (v && r.y) tp++;
          else if (v) fp++;
          else if (r.y) fn++;
        }
        postMessage({ mode, tp, fn, fp });
      }
    };
  }
  function stop() {
    worker?.terminate();
    worker = null;
    $("trainStop").disabled = true;
    $("trainStart").disabled = false;
  }
  $("trainStop").onclick = () => {
    stop();
    $("epochLog").textContent = "已终止";
  };
  $("trainStart").onclick = () => {
    stop();
    const cv = training.querySelector("canvas"),
      g = cv.getContext("2d"),
      log = $("epochLog"),
      w = (cv.width = cv.clientWidth * 2),
      h = (cv.height = 420),
      lines = [[], [], []],
      names = ["节律与波形", "仅节律", "仅波形"],
      color = ["#356bec", "#dc7e29", "#078e72"];
    const url = URL.createObjectURL(
      new Blob(["(" + fit.toString() + ")()"], { type: "text/javascript" }),
    );
    worker = new Worker(url);
    URL.revokeObjectURL(url);
    $("trainStart").disabled = true;
    $("trainStop").disabled = false;
    $("ablation").replaceChildren();
    worker.onerror = () => {
      log.textContent = "训练未完成";
      stop();
    };
    worker.onmessage = (e) => {
      const { mode, epoch, loss, tp, fp, fn, weights } = e.data;
      if (loss != null) {
        lines[mode].push([epoch, loss]);
        g.clearRect(0, 0, w, h);
        g.font = "24px system-ui";
        g.fillStyle = getComputedStyle(cv).color;
        g.fillText("交叉熵 0.7", 10, 28);
        g.fillText("0", 15, h - 24);
        g.fillText("180 轮", w - 100, h - 12);
        lines.forEach((line, i) => {
          g.strokeStyle = color[i];
          g.lineWidth = 4;
          g.beginPath();
          line.forEach(([t, v]) =>
            g.lineTo(35 + (t / 180) * (w - 58), h - 45 - (v / 0.7) * (h - 90)),
          );
          g.stroke();
        });
        log.textContent =
          names[mode] +
          " · " +
          (epoch + 1) +
          " / 180 · 损失 " +
          loss.toFixed(4) +
          " · 权重 " +
          weights.map((a) => a.toFixed(2)).join(" / ");
      } else {
        const item = node(
          "p",
          "",
          "● " +
            names[mode] +
            "　V F1 " +
            ((200 * tp) / (2 * tp + fp + fn)).toFixed(2) +
            "%　漏报 " +
            fn +
            "　误报 " +
            fp,
        );
        item.style.borderLeft = "6px solid " + color[mode];
        item.style.paddingLeft = "10px";
        $("ablation").append(item);
        if (mode === 2) stop();
      }
    };
    worker.postMessage(
      PulseBeats.map((r) => ({ x: r.x, y: r.y, fit: !r.wave })),
    );
  };
  $("view-ai")
    .querySelector(".study-switch")
    .after(
      node(
        "div",
        "pd studyInfo",
        '<details><summary>为什么两次实验的 F1 不同？</summary><div class="spread"><p>单拍解释 · 四条训练记录，119、208 测试。三特征逻辑回归在默认设置约 99.7%。</p><p>跨记录验证 · 28 条记录，52,306 拍，按受试者分组。扩展逻辑回归在 0.50 下为 83.77%。不同样本与特征配置，不能直接相减评价算法提升。</p></div></details>',
      ),
    );
  const arrow = node(
    "div",
    "pd pills",
    "<a href='#quiz'>病例练习 →</a><a href='#ai?study=folds'>模型对比 →</a><a href='#review?id=203'>核对分歧 →</a><a href='#deep'>外部验证 →</a>",
  );
  $("view-report").append(arrow);
  const badge = node(
    "div",
    "pd card stack",
    "<h2>阅图练习 · 不看答案</h2><p>选择十二导联病例，先观察总体形态与各导联差异，再尝试匹配数据集标签。标签可能重叠。</p><div class='tools'><button id='challengeCase'>抽取十二导联病例</button><a href='#atlas'>查看全部病例</a></div>",
  );
  $("view-quiz").append(badge);
  $("challengeCase").onclick = async () => {
    await PulseAssets.script("data/cases.js");
    const r = PulseCases[Math.floor(Math.random() * PulseCases.length)];
    location.hash = "atlas?id=" + r.id + "&blind=1";
  };
  const crumb = node("div", "pd breadcrumb", "");
  document.querySelector("#main").prepend(crumb);
  function refresh() {
    const key = location.hash.slice(1).split("?")[0],
      path = [
        ["AI 实验室", ["ai", "review", "deep", "noise", "research", "report"]],
        ["病例中心", ["atlas"]],
        ["心电学习", ["heart", "quiz"]],
        ["分析工具", ["lab", "import"]],
      ].find(([, a]) => a.includes(key));
    crumb.hidden = !path;
    if (!path) return;
    crumb.replaceChildren(node("a", "", "首页"));
    crumb.firstChild.href = "#learn";
    crumb.append(
      "　/　" +
        path[0] +
        "　/　" +
        (document.querySelector('[data-name="' + key + '"]')?.textContent ||
          key),
    );
    if (key !== "ai") stop();
  }
  window.addEventListener("hashchange", refresh);
  refresh();
})();
