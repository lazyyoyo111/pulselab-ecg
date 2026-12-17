"use strict";
globalThis.Rhythms = (() => {
  const $ = (id) => document.getElementById(id);
  const modes = {
    normal: ["正常窦律", "窦房结先激动心房，再经房室结与传导束激动心室。"],
    fast: ["窦性心动过速", "起源相同，周期缩短至 480 ms。"],
    slow: ["窦性心动过缓", "起源相同，周期延长至 1200 ms。"],
    pac: ["房性早搏", "心房异位起源提前激动，随后沿房室传导系统下传。"],
    pvc: ["室性早搏", "室内异位激动绕过正常起始路径，波群可提前、增宽。"],
    av: ["一度房室传导阻滞", "房室传导延迟，示意 PR 延长。"],
    bbb: ["束支传导阻滞", "一侧心室激动延迟，表现为不同步与宽波群。"],
    af: ["心房颤动", "心房激动紊乱，室率不规则，缺少一致的 P 波。"],
  };
  const dirs = {
    I: [0, "左侧"],
    II: [60, "左下"],
    III: [120, "右下"],
    AVR: [-150, "右上"],
    AVL: [-30, "左上"],
    AVF: [90, "下方"],
    V1: [132, "右胸骨旁"],
    V2: [110, "左胸骨旁"],
    V3: [85, "前间隔过渡"],
    V4: [60, "心尖前方"],
    V5: [32, "左前外侧"],
    V6: [8, "左外侧"],
  };
  const box = Desk.node(
    "details",
    "pd card",
    "<summary>并排比较 · 异常激动与导联方向</summary><div class='stack'><div class='tools'><select id='rhMode' aria-label='激动模式'></select><select id='rhLead' aria-label='观察方向'></select><button id='rhPlay'>播放</button><label>时间 <input id='rhTime' type='range' min='0' max='2399' value='460'><output id='rhClock'></output></label></div><div class='spread' id='rhSplit'></div><p id='rhText' class='key'></p><small>理想化激动路径与合成波形，仅比较机制。箭头示意导联轴，胸导联为水平投影。上方原始记录 100 保持不变。</small></div>",
  );
  $("view-heart").querySelector(".page-head").after(box);
  for (const id in modes) $("rhMode").add(new Option(modes[id][0], id));
  for (const name in dirs) $("rhLead").add(new Option(name, name));
  for (let i = 0; i < 2; i++)
    $("rhSplit").append(
      Desk.node(
        "div",
        "",
        '<h3></h3><canvas aria-label="电传导教学模型"></canvas><canvas class="mini" aria-label="模拟节律"></canvas>',
      ),
    );
  let running = false,
    then = 0,
    t = 0,
    raf;
  function events(id) {
    const step = id === "fast" ? 480 : id === "slow" ? 1200 : 800;
    return id === "af"
      ? [90, 610, 1330, 1710, 2340]
      : Array.from(
          { length: 6 },
          (_, i) =>
            100 + i * step - (i === 1 && ["pac", "pvc"].includes(id) ? 260 : 0),
        );
  }
  function plot(el, id) {
    const [cv, ecg] = el.querySelectorAll("canvas"),
      w = cv.clientWidth,
      h = 230;
    if (!w) return;
    const times = events(id),
      i = times.findLastIndex((a) => a <= t),
      age = t - (times[i] ?? -800),
      pvc = id === "pvc" && i === 1,
      pac = id === "pac" && i === 1;
    const vent = pvc ? 0 : id === "av" ? 290 : 165,
      wide = pvc || id === "bbb",
      pulse = Math.exp(-(((age - vent - 125) / 97) ** 2));
    const g = cv.getContext("2d");
    cv.width = w * 2;
    cv.height = h * 2;
    g.scale(2, 2);
    g.fillStyle = "#0d203a";
    g.fillRect(0, 0, w, h);
    const size = Math.min(w / 4.2, 54);
    if (
      !HeartDemo.renderCover?.(
        g,
        w,
        h,
        size,
        { yaw: 0, pitch: 0 },
        {
          ventricular: pulse,
          atrial: pvc ? 0 : Math.exp(-(((age - 70) / 45) ** 2)),
          showVessels: true,
        },
      )
    ) {
      g.drawImage($("heart-model"), 0, 0, w, h);
      g.fillStyle = "white";
      g.fillText("静态底图", 12, 16);
    }
    const project = ([x, y, z = 0.5]) => [
      w * 0.49 + (x * size * 5.8) / (5.8 - z),
      h * 0.58 - (y * size * 5.8) / (5.8 - z),
    ];
    const path = (points, at, color) => {
      g.beginPath();
      points.forEach((p) => g.lineTo(...project(p)));
      g.strokeStyle = color;
      g.lineWidth = 2;
      g.stroke();
      if (at < 0 || at >= 1) return;
      const u = at * (points.length - 1),
        j = Math.floor(u),
        p = points[j].map((a, k) => a + (points[j + 1][k] - a) * (u - j));
      g.beginPath();
      g.arc(...project(p), 6, 0, 7);
      g.fillStyle = "#fff";
      g.shadowColor = color;
      g.shadowBlur = 12;
      g.fill();
      g.shadowBlur = 0;
    };
    if (id === "af")
      for (let i = 0; i < 9; i++)
        path(
          [
            [Math.sin(i) * 0.6, 0.6],
            [Math.cos(2 * i) * 0.45, 0.28],
          ],
          (t / 120 + i / 7) % 1,
          "#ffc570",
        );
    else if (!pvc)
      path(
        [
          [pac ? 0.65 : -0.68, 0.84],
          [-0.4, 0.5],
          [-0.1, 0.29],
        ],
        age / 130,
        "#79f3f9",
      );
    if (pvc)
      path(
        [
          [0.78, -0.28],
          [0.46, -0.91],
          [0.12, -0.42],
          [-0.65, -0.18],
        ],
        age / 180,
        "#ffaf66",
      );
    else
      for (const a of [-1, 1])
        path(
          [
            [-0.1, 0.29],
            [0.1, -0.15],
            [0.32, -0.91],
            [a * 0.66, -0.2],
          ],
          (age - vent - (a === 1 && wide ? 75 : 0)) / 95,
          a === 1 && wide ? "#ffc570" : "#8ffdc1",
        );
    const [deg, desc] = dirs[$("rhLead").value],
      angle = (deg * Math.PI) / 180;
    g.save();
    g.translate(w * 0.5, h * 0.54);
    g.rotate(angle);
    g.strokeStyle = "#d0e6ff";
    g.setLineDash([3, 4]);
    g.beginPath();
    g.moveTo(-74, 0);
    g.lineTo(75, 0);
    g.stroke();
    g.fillStyle = "#d0e6ff";
    g.beginPath();
    g.moveTo(82, 0);
    g.lineTo(70, 5);
    g.lineTo(70, -5);
    g.fill();
    g.restore();
    g.fillStyle = "white";
    g.font = "13px system-ui";
    g.fillText($("rhLead").value + " · " + desc, 10, 20);
    const x = Float32Array.from({ length: 600 }, (_, j) => {
      let v =
        id === "af"
          ? 0.035 * Math.sin(j * 0.72) + 0.025 * Math.cos(j * 0.33)
          : 0;
      for (const a of times) {
        const ect = id === "pvc" && a === 640,
          b = j * 4 - a,
          q = b - (ect ? 0 : id === "av" ? 290 : 165);
        if (!ect && id !== "af")
          v +=
            (id === "pac" && a === 640 ? -0.13 : 0.13) *
            Math.exp(-((b / 28) ** 2));
        v +=
          Math.exp(-((q / (ect ? 52 : id === "bbb" ? 36 : 14)) ** 2)) -
          0.32 * Math.exp(-(((q - 34) / 19) ** 2)) +
          (ect ? -0.3 : 0.32) * Math.exp(-(((q + -225) / 67) ** 2));
      }
      return v;
    });
    PulseCharts.wave(ecg, {
      signal: x,
      fs: 250,
      start: 0,
      duration: 2.4,
      cursor: t / 4,
      fixed: [-0.6, 1.3],
    });
    el.firstChild.textContent = modes[id][0];
  }
  function paint() {
    if (!box.open) return;
    const id = $("rhMode").value;
    $("rhClock").textContent = Math.round(t) + " ms";
    $("rhTime").value = t;
    $("rhText").textContent = modes[id][1];
    plot($("rhSplit").firstChild, "normal");
    plot($("rhSplit").lastChild, id);
  }
  function frame(now) {
    if (!running || !box.open || $("view-heart").hidden) {
      stop();
      return;
    }
    if (now - then > 40) {
      t = (t + Math.min(80, now - then) * 0.45) % 2400;
      paint();
      then = now;
    }
    raf = requestAnimationFrame(frame);
  }
  function stop() {
    running = false;
    cancelAnimationFrame(raf);
    $("rhPlay").textContent = "播放";
  }
  $("rhPlay").onclick = () => {
    if (running) stop();
    else {
      running = true;
      $("rhPlay").textContent = "暂停";
      then = performance.now();
      raf = requestAnimationFrame(frame);
    }
  };
  $("rhTime").oninput = (e) => {
    stop();
    t = +e.target.value;
    paint();
  };
  $("rhMode").onchange = $("rhLead").onchange = paint;
  box.ontoggle = paint;
  new ResizeObserver(paint).observe($("rhSplit"));
  return {
    show(p) {
      $("rhMode").value = Object.hasOwn(modes, p.get("rhythm"))
        ? p.get("rhythm")
        : "pvc";
      const key = p.get("lead")?.toUpperCase();
      $("rhLead").value = Object.hasOwn(dirs, key) ? key : "II";
      if (key || p.has("rhythm")) {
        box.open = true;
        t = 690;
        paint();
        box.scrollIntoView();
      }
    },
  };
})();
