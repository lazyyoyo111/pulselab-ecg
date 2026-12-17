"use strict";
globalThis.Instruments = (() => {
  const $ = (id) => document.getElementById(id),
    E = PulseEngine,
    C = PulseCharts,
    { node } = Desk;
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  function multi(host, d, lookup) {
    const { leads, names, fs } = d;
    const box = node(
      "details",
      "pd leadsBox",
      '<summary>同步导联 · 对比病例 · 电子卡尺</summary><div class="stack"><div class="tools"><button data-all>全选</button><button data-pair>双导联</button><label>纸速<select data-speed><option>25</option><option>50</option></select> mm/s</label><label>增益<select data-gain><option>10</option><option>5</option><option>20</option></select> mm/mV</label><label><input type="checkbox" data-auto>独立缩放</label></div><div class="tools" data-choose></div><div class="tools"><label>视窗<select data-duration><option>5</option><option>2</option><option>1</option><option>10</option></select> 秒</label><input type="range" data-scroll aria-label="平移时间" min="0" step="0.01" value="0"><button data-reset>复位</button></div><div data-other></div><p data-tip>拖动波形框选时间，双击复位。点击导联名称置顶。网格按时间和电压模拟。</p><div data-lanes></div><div data-meter></div></div>',
    );
    const el = (k) => box.querySelector("[data-" + k + "]"),
      holder = el("lanes");
    let selected = names.map((_, i) => i),
      other,
      start = 0,
      span = Math.min(5, leads[0].length / fs),
      cursor,
      draws = [],
      ticket = 0;
    const total = leads[0].length / fs;
    const checks = names.map((name, i) => {
      const label = node("label", "", "<input type=checkbox checked>");
      label.append(name);
      el("choose").append(label);
      const c = label.firstChild;
      c.onchange = () => {
        selected = c.checked
          ? [...selected, i]
          : selected.filter((v) => v !== i);
        if (!selected.length) {
          c.checked = true;
          selected = [i];
        }
        build();
      };
      return c;
    });
    if (lookup) {
      const pick = node(
        "select",
        "",
        '<option value="">单病例</option>' +
          PulseCases.filter((r) => r.id !== d.record)
            .map((r) => "<option>" + r.id + "</option>")
            .join(""),
      );
      const label = node("label", "", "同步比较　");
      label.append(pick);
      el("other").append(label);
      pick.onchange = async () => {
        const k = ++ticket;
        other = null;
        build();
        if (!pick.value) return;
        try {
          const v = await lookup(pick.value);
          if (k === ticket) {
            other = v;
            build();
          }
        } catch {
          el("tip").textContent = "对照病例读取失败";
        }
      };
    }
    function draw() {
      if (!box.open || !box.isConnected) return;
      span = clamp(span, 0.35, total);
      start = clamp(start, 0, total - span);
      el("scroll").max = total - span;
      el("scroll").value = start;
      for (const [cv, x, f] of draws) {
        const lim = 20 / +el("gain").value;
        C.wave(cv, {
          signal: x,
          fs: f,
          start,
          duration: span,
          paper: true,
          sweep: +el("speed").value,
          gain: +el("gain").value,
          fixed: el("auto").checked ? undefined : [-lim, lim],
          cursor: cursor == null ? null : cursor * f,
        });
      }
    }
    function build() {
      holder.replaceChildren();
      draws = [];
      if (!box.open) return;
      checks.forEach((c, i) => (c.checked = selected.includes(i)));
      for (const i of selected) {
        const row = node("div", "spread", "");
        for (const src of other ? [d, other] : [d]) {
          const x = src.leads[i],
            f = src.fs,
            area = node("div", "", ""),
            b = node("button", "", ""),
            cv = node("canvas", "short", "");
          b.textContent =
            (src.record || "") +
            " " +
            names[i] +
            " ↑ · 质量 " +
            E.quality(x, f).score;
          b.onclick = () => {
            selected = [i, ...selected.filter((j) => j !== i)];
            build();
          };
          cv.setAttribute("aria-label", b.textContent);
          area.append(b, cv);
          row.append(area);
          if (lookup) {
            const a = node("a", "", "  观察方向 ↗");
            a.href = "#heart?lead=" + encodeURIComponent(names[i]);
            b.after(a);
          }
          draws.push([cv, x, f]);
          let begin;
          cv.onpointerdown = (e) => {
            cv.setPointerCapture(e.pointerId);
            begin = C.pointer(cv, e.clientX) / f;
          };
          cv.onpointermove = (e) => {
            cursor = C.pointer(cv, e.clientX) / f;
            el("tip").textContent =
              names[i] +
              "　" +
              cursor.toFixed(3) +
              " s　" +
              x[clamp(Math.round(cursor * f), 0, x.length - 1)].toFixed(3) +
              " mV　视窗 " +
              span.toFixed(2) +
              " s";
            draw();
          };
          cv.onpointerup = (e) => {
            const end = C.pointer(cv, e.clientX) / f;
            if (Math.abs(end - begin) > 0.15) {
              start = Math.min(begin, end);
              span = Math.abs(end - begin);
              draw();
            }
            begin = null;
          };
          cv.ondblclick = () => el("reset").click();
        }
        holder.append(row);
      }
      meter(el("meter"), d, selected[0]);
      draw();
    }
    el("all").onclick = () => {
      selected = names.map((_, i) => i);
      build();
    };
    el("pair").onclick = () => {
      selected = [0, 1].slice(0, names.length);
      build();
    };
    for (const k of ["speed", "gain", "auto"]) el(k).onchange = draw;
    el("scroll").oninput = (e) => {
      start = +e.target.value;
      draw();
    };
    el("duration").onchange = (e) => {
      span = +e.target.value;
      draw();
    };
    el("reset").onclick = () => {
      cursor = null;
      start = 0;
      span = 5;
      el("duration").value = 5;
      draw();
    };
    box.ontoggle = build;
    host.append(box);
    const obs = new ResizeObserver(() => {
      if (!box.isConnected) obs.disconnect();
      else draw();
    });
    obs.observe(box);
  }
  function meter(host, d, lead = 0) {
    const { fs, leads } = d,
      x = leads[lead],
      names = d.names || d.meta.map((m) => m.name);
    const beats = E.detect(E.prepare(x, fs), fs),
      rr = beats.slice(1).map((s, i) => ((s - beats[i]) * 1000) / fs);
    host.replaceChildren();
    if (!rr.length || E.quality(x, fs).score < 35) {
      host.textContent = "可用间期或信号质量不足，请换导联。";
      return;
    }
    const panel = node(
      "div",
      "pd stack",
      '<div class="bar"><h3>电子卡尺 · 候选边界</h3><select aria-label="目标心拍"></select></div><canvas aria-label="可拖动 P、QRS、T 的边界"></canvas><div class="tools"></div><div class="key"></div><small>形态启发式定位，可能受噪声、异位搏动和相邻波干扰。请逐点复核。ST 取 J 后 60 ms 相对 QRS 起点前 20 ms；QTc 使用 Bazett / Fridericia。电轴用 I、aVF 同窗净面积近似。</small><div class="bar"><button>重置自动位置</button><button>导出修订对照</button></div><details><summary>间期趋势、分布与 Poincaré 图</summary></details>',
    );
    host.append(panel);
    const select = panel.querySelector("select"),
      cv = panel.querySelector("canvas"),
      controls = panel.querySelector(".tools"),
      out = panel.querySelector(".key");
    const labels = ["P 起", "P 终", "QRS 起", "R 点", "QRS 终", "T 终"],
      idx = (i) => clamp(i, 0, x.length - 1),
      ms = (t) => Math.round((fs * t) / 1000);
    let s,
      auto,
      points,
      drag,
      start,
      end,
      active = 0;
    beats.forEach((t, i) => {
      if (i) select.add(new Option((t / fs).toFixed(3) + " s", i));
    });
    const inputs = labels.map((l, i) => {
      const el = node(
        "label",
        "",
        l +
          ' <input style="width:96px" type="number" step="1" aria-label="' +
          l +
          '采样点">',
      );
      const a = el.lastChild;
      a.onchange = () => {
        points[i] = idx(Math.round(+a.value));
        paint();
      };
      controls.append(el);
      return a;
    });
    function init() {
      const i = +select.value;
      s = beats[i];
      const prev = beats[i - 1];
      start = idx(s - ms(390));
      end = idx(s + ms(620));
      const base = x[idx(s - ms(110))];
      function edge(peak, dir, limit, ratio) {
        let t = peak;
        const threshold = Math.max(0.02, Math.abs(x[peak] - base) * ratio);
        while (t !== idx(limit) && Math.abs(x[t] - base) > threshold) t += dir;
        return t;
      }
      function max(a, b) {
        let k = idx(a);
        for (let t = k; t <= idx(b); t++)
          if (Math.abs(x[t] - base) > Math.abs(x[k] - base)) k = t;
        return k;
      }
      const p = max(s - ms(260), s - ms(90)),
        t = max(s + ms(100), s + ms(400));
      points = [
        edge(p, -1, s - ms(340), 0.2),
        edge(p, 1, s - ms(70), 0.2),
        edge(s, -1, s - ms(100), 0.11),
        s,
        edge(s, 1, s + ms(115), 0.12),
        edge(t, 1, s + ms(560), 0.15),
      ];
      auto = points.slice();
      paint();
    }
    function paint() {
      inputs.forEach((a, i) => (a.value = points[i]));
      C.wave(cv, {
        signal: x,
        fs,
        start: start / fs,
        duration: (end - start) / fs,
        ref: points.map((v, i) => ({
          sample: v,
          symbol: ["P₁", "P₂", "Q", "R", "J", "T"][i],
        })),
        paper: true,
      });
      const [a, b, q, r, j, t] = points,
        prev = beats[+select.value - 1];
      if (
        points.some(
          (v, i) => v < start || v > end || (i && v <= points[i - 1]),
        ) ||
        r <= prev ||
        j + ms(60) >= x.length ||
        q < ms(20)
      ) {
        out.textContent = "边界超出窗口或顺序冲突，拖动标线或修改采样点。";
        return;
      }
      const dt = (m, n) => Math.round((1000 * (m - n)) / fs),
        qt = dt(t, q),
        cycle = (r - prev) / fs,
        ref = x[q - ms(20)];
      const axis = names.map((n) => n.toUpperCase()),
        integral = (i) =>
          leads[i]
            .slice(q, j + 1)
            .reduce((sum, v) => sum + v - leads[i][q - ms(20)], 0);
      const angle =
        axis.includes("I") && axis.includes("AVF")
          ? Math.round(
              (Math.atan2(
                integral(axis.indexOf("AVF")),
                integral(axis.indexOf("I")),
              ) *
                180) /
                Math.PI,
            ) + "°"
          : "需 I 与 aVF";
      out.textContent =
        names[lead] +
        " · 分辨率 " +
        (1000 / fs).toFixed(2) +
        " ms · " +
        (points.some((v, i) => v !== auto[i]) ? "人工修订" : "候选，待核对") +
        "　RR " +
        dt(r, prev) +
        " ms　P " +
        dt(b, a) +
        " ms　PR " +
        dt(q, a) +
        " ms　QRS " +
        dt(j, q) +
        " ms　QT " +
        qt +
        " ms　QTc " +
        Math.round(qt / Math.sqrt(cycle)) +
        " / " +
        Math.round(qt / Math.cbrt(cycle)) +
        " ms　R 点振幅 " +
        (x[r] - ref).toFixed(2) +
        " mV　ST " +
        (x[j + ms(60)] - ref).toFixed(2) +
        " mV　电轴 " +
        angle;
    }
    cv.style.touchAction = "none";
    cv.onpointerdown = (e) => {
      const t = C.pointer(cv, e.clientX);
      drag = points.reduce(
        (a, v, i) => (Math.abs(v - t) < Math.abs(points[a] - t) ? i : a),
        0,
      );
      cv.setPointerCapture(e.pointerId);
    };
    cv.onpointermove = (e) => {
      if (drag != null) {
        points[drag] = clamp(C.pointer(cv, e.clientX), start, end);
        paint();
      }
    };
    cv.onpointerup = cv.onpointercancel = () => (drag = null);
    select.onchange = init;
    const [reset, download] = panel.querySelectorAll("button");
    reset.onclick = init;
    download.onclick = () =>
      PulseAssets.download("caliper.csv", [
        ["lead", "fs", "point", "initial", "revised", "milliseconds"],
        ...points.map((v, i) => [
          names[lead],
          fs,
          labels[i],
          auto[i],
          v,
          (1000 * v) / fs,
        ]),
      ]);
    const nn = node(
      "details",
      "pd",
      "<summary>人工筛选正常间期 · SDNN</summary><p>核对原图，只勾选两端均为正常窦性搏动且无伪差的间期。短片段仅演示公式。</p><div class='tools'></div><output></output>",
    );
    panel.append(nn);
    nn.ontoggle = () => {
      if (!nn.open || nn.querySelector("input")) return;
      rr.forEach((v, i) => {
        const a = node(
          "label",
          "",
          "<input type=checkbox>" +
            (beats[i] / fs).toFixed(2) +
            " s · " +
            Math.round(v) +
            " ms",
        );
        nn.querySelector(".tools").append(a);
      });
      nn.onchange = () => {
        const samples = rr.filter(
            (v, i) => nn.querySelectorAll("input")[i].checked,
          ),
          n = samples.length,
          m = samples.reduce((a, b) => a + b, 0) / n;
        nn.querySelector("output").textContent =
          n < 2
            ? "至少选择两个间期"
            : "已选 " +
              n +
              " 个 NN，SDNN " +
              Math.sqrt(
                samples.reduce((a, b) => a + (b - m) ** 2, 0) / (n - 1),
              ).toFixed(1) +
              " ms";
      };
    };
    const det = panel.querySelector("details");
    det.ontoggle = () => {
      if (det.open) variability(det, rr);
    };
    init();
    new ResizeObserver((_, o) =>
      panel.isConnected ? paint() : o.disconnect(),
    ).observe(cv);
  }
  function variability(host, rr) {
    host.querySelector("div")?.remove();
    const div = node("div", "stack", "");
    host.append(div);
    if (rr.length < 3) {
      div.textContent = "至少需要 3 个有效间期。";
      return;
    }
    const avg = rr.reduce((a, b) => a + b, 0) / rr.length,
      sd = Math.sqrt(
        rr.reduce((a, b) => a + (b - avg) ** 2, 0) / (rr.length - 1),
      ),
      rm = Math.sqrt(
        rr.slice(1).reduce((a, b, i) => a + (b - rr[i]) ** 2, 0) /
          (rr.length - 1),
      );
    div.append(
      node(
        "p",
        "",
        "RR 样本标准差 " +
          sd.toFixed(1) +
          " ms　RMSSD " +
          rm.toFixed(1) +
          " ms。含候选异位搏动，未经 NN 筛选，不代替临床 SDNN。",
      ),
    );
    const lo = Math.min(...rr),
      hi = Math.max(...rr),
      f = (v) => (v - lo) / (hi - lo || 1),
      bins = Array(12).fill(0);
    rr.forEach((v) => bins[Math.min(11, Math.floor(f(v) * 12))]++);
    [
      "瞬时心率趋势 · bpm",
      "间期分布 · ms",
      "Poincaré · RRᵢ / RRᵢ₊₁ · ms",
    ].forEach((name, j) => {
      const cv = node("canvas", "short", "");
      div.append(node("small", "", name), cv);
      const w = (cv.width = cv.clientWidth * 2),
        h = (cv.height = 320),
        g = cv.getContext("2d");
      g.scale(2, 2);
      g.strokeStyle = g.fillStyle =
        getComputedStyle(cv).getPropertyValue("--curve");
      g.lineWidth = 1.8;
      g.font = "12px system-ui";
      const width = w / 2 - 60;
      if (j === 0) {
        rr.forEach((v, i) =>
          g.lineTo(
            35 + (i / (rr.length - 1)) * width,
            130 -
              ((60000 / v - 60000 / hi) / (60000 / lo - 60000 / hi || 1)) * 110,
          ),
        );
        g.stroke();
        g.fillText(Math.round(60000 / lo), 4, 20);
        g.fillText(Math.round(60000 / hi), 4, 132);
      }
      if (j === 1)
        bins.forEach((b, i) =>
          g.fillRect(
            35 + (width * i) / 12,
            130,
            width / 14,
            (-110 * b) / Math.max(...bins),
          ),
        );
      if (j === 2)
        rr.slice(1).forEach((v, i) => {
          g.beginPath();
          g.arc(35 + width * f(rr[i]), 130 - 110 * f(v), 3, 0, 7);
          g.fill();
        });
      if (j) {
        g.fillText(Math.round(lo), 25, 151);
        g.fillText(Math.round(hi), width + 7, 151);
      }
    });
  }
  let bound = false;
  function bind(api, p) {
    const {
      state: s,
      active,
      moveTo,
      stop,
      clipSpan,
      paintEvents,
      paintLabWave,
      annotations,
    } = api;
    if ([3, 6, 12, 36].includes(+p.get("span"))) {
      $("window").value = p.get("span");
      $("window").dispatchEvent(new Event("change"));
    }
    if (p.has("lead") && active().leads[p.get("lead")]) {
      $("lead").value = p.get("lead");
      $("lead").dispatchEvent(new Event("change"));
    }
    if (bound) return;
    bound = true;
    const cv = $("main-wave"),
      panel = cv.closest(".waveform-card");
    const tools = node(
      "div",
      "pd tools wavebar",
      '<button id="fullscreen">全屏</button><button id="zIn">＋</button><button id="zOut">−</button><button id="redoMark">重做</button><button id="monitor">循环回放</button><button id="showParams">参数</button><span id="pointerLabel"></span>',
    );
    $("wave-control").before(tools);
    const notes = node(
      "details",
      "pd",
      "<summary>个人标注 · 类型、区间与备注</summary><div class='tools'><select id='noteKind' aria-label='类型'><option>标记</option><option>N</option><option>S</option><option>V</option><option>F</option><option>Q</option><option>伪差</option></select><label>终点 s<input type=number id='noteEnd' min=0 step=.001 style='width:115px'></label><input id='noteText' maxlength='120' aria-label='个人备注' placeholder='仅当前会话保留'><button id='rangeAdd'>保存到当前光标</button></div><small>先点击波形选择起点。导出事件 CSV 包含备注，勿填写身份信息。</small>",
    );
    $("cursor-label").parentNode.after(notes);
    $("rangeAdd").onclick = () => {
      if (s.cursor === null) {
        $("noteText").placeholder = "请先点击波形";
        return;
      }
      const end = $("noteEnd");
      if (
        end.value &&
        (+end.value <= s.cursor / active().fs || +end.value > active().duration)
      ) {
        end.setCustomValidity("终点应晚于光标且在本段以内");
        end.reportValidity();
        return;
      }
      if (annotations().includes(s.cursor)) {
        active().comments.set(
          s.cursor,
          [$("noteKind").value, end.value, $("noteText").value]
            .join(" ")
            .trim(),
        );
        paintEvents();
      } else $("mark").click();
    };
    $("noteEnd").oninput = (e) => e.target.setCustomValidity("");
    const mini = node("canvas", "overview", "");
    mini.style.height = "65px";
    $("wave-control").after(mini);
    const d = node(
      "details",
      "pd",
      "<summary>专业测量、间期趋势与双导联</summary><div></div>",
    );
    panel.append(d);
    let last;
    d.ontoggle = () => {
      if (d.open) {
        const r = active();
        last = r;
        const area = d.lastChild;
        area.replaceChildren();
        multi(area, { ...r, names: r.meta.map((m) => m.name) });
        area.firstChild.open = true;
      }
    };
    let down,
      moved,
      auto = false;
    const redo = new WeakMap();
    const zoom = (dir) => {
      const w = $("window");
      w.selectedIndex = clamp(w.selectedIndex + dir, 0, w.length - 1);
      w.dispatchEvent(new Event("change"));
    };
    $("zIn").onclick = () => zoom(-1);
    $("zOut").onclick = () => zoom(1);
    $("fullscreen").onclick = () =>
      document.fullscreenElement
        ? document.exitFullscreen()
        : panel
            .requestFullscreen()
            .catch(() => panel.classList.toggle("expanded"));
    const side = document.querySelector(".lab-sidebar");
    const close = node("button", "action secondary closeSide", "收起参数");
    side.prepend(close);
    function showSide() {
      if (matchMedia("(max-width:940px)").matches) {
        const open = side.classList.toggle("sheet");
        $("showParams").setAttribute("aria-expanded", open);
        if (open) close.focus();
        else $("showParams").focus();
      } else panel.parentNode.classList.toggle("noParams");
    }
    $("showParams").onclick = close.onclick = showSide;
    addEventListener("hashchange", () => side.classList.remove("sheet"));
    addEventListener("keydown", (e) => {
      if (e.key === "Escape" && side.classList.contains("sheet")) showSide();
    });
    const sections = Desk.node(
      "div",
      "pd tools worktabs",
      "<button>心率趋势</button><button>逐拍对照</button><button>算法对比</button><button>测量与双导联</button>",
    );
    panel.after(sections);
    const dest = [
      document.querySelector(".rr-card"),
      $("event-filter").closest(".card"),
      document.querySelector(".lab-compare"),
      d,
    ];
    [...sections.children].forEach(
      (b, i) =>
        (b.onclick = () => {
          if (i === 3) d.open = true;
          if (i === 2) panel.parentNode.classList.remove("noParams");
          dest[i]?.scrollIntoView({ block: "start" });
        }),
    );
    const drawer = node(
      "details",
      "card pd quickRecords",
      "<summary>切换教学记录</summary><div class='pills'></div>",
    );
    drawer.ontoggle = () => {
      if (!drawer.open) return;
      drawer.lastChild.replaceChildren();
      for (const item of document.querySelectorAll("[data-case]")) {
        const btn = node("button", "", "");
        btn.textContent =
          item.dataset.case +
          " · " +
          (item.querySelector("strong")?.textContent || item.dataset.case);
        btn.onclick = () => {
          item.click();
          drawer.open = false;
        };
        drawer.lastChild.append(btn);
      }
    };
    panel.parentNode.before(drawer);
    $("monitor").onclick = () => {
      auto = !auto;
      $("play-loop").checked = auto;
      $("monitor").setAttribute("aria-pressed", auto);
      if (auto && !s.play) $("play").click();
      else if (!auto) stop();
    };
    cv.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        zoom(Math.sign(e.deltaY));
      },
      { passive: false },
    );
    cv.ondblclick = () => {
      $("window").value = "6";
      zoom(0);
      $("reset").click();
    };
    cv.onpointerdown = (e) => {
      down = { x: e.clientX, start: s.start };
      moved = false;
      cv.setPointerCapture(e.pointerId);
    };
    cv.onpointermove = (e) => {
      const t = C.pointer(cv, e.clientX),
        r = active();
      $("pointerLabel").textContent =
        t +
        " · " +
        (t / r.fs).toFixed(3) +
        " s · " +
        r.leads[s.lead][Math.min(t, r.leads[0].length - 1)].toFixed(3) +
        " mV";
      if (down && Math.abs(e.clientX - down.x) > 5) {
        stop();
        moved = true;
        moveTo(
          down.start - ((e.clientX - down.x) * clipSpan()) / cv.clientWidth,
        );
      }
    };
    cv.onpointerup = cv.onpointercancel = () => (down = null);
    cv.addEventListener(
      "click",
      (e) => {
        if (moved) {
          e.stopImmediatePropagation();
          moved = false;
        }
      },
      true,
    );
    const seek = (e) => {
      stop();
      moveTo(C.pointer(mini, e.clientX) / active().fs - clipSpan() / 2);
    };
    mini.onpointerdown = (e) => {
      mini.setPointerCapture(e.pointerId);
      seek(e);
    };
    mini.onpointermove = (e) => {
      if (mini.hasPointerCapture(e.pointerId)) seek(e);
    };
    let cached;
    globalThis.PulseOverview = () => {
      const r = active();
      if (d.open && r !== last) {
        d.open = false;
        d.lastChild.replaceChildren();
      }
      if (cached !== r.leads[s.lead]) {
        cached = r.leads[s.lead];
      }
      C.wave(mini, {
        signal: cached,
        fs: r.fs,
        start: 0,
        duration: r.duration,
        measure: [
          Math.round(s.start * r.fs),
          Math.round((s.start + clipSpan()) * r.fs) - 1,
        ],
      });
      if (
        auto &&
        s.play &&
        s.start >= r.duration - clipSpan() - 0.02 &&
        clipSpan() < r.duration
      )
        requestAnimationFrame(() => {
          if (auto && s.view === "lab") {
            moveTo(0);
            if (!s.play) $("play").click();
          }
        });
    };
    PulseOverview();
    $("undo").addEventListener(
      "click",
      () => {
        const mark = annotations().at(-1);
        if (mark != null)
          redo.set(active(), [...(redo.get(active()) || []), mark]);
      },
      true,
    );
    $("mark").addEventListener("click", () => redo.delete(active()));
    $("redoMark").onclick = () => {
      const t = redo.get(active())?.pop();
      if (t != null && !annotations().includes(t)) {
        annotations().push(t);
        paintEvents();
        paintLabWave();
      }
    };
    document.addEventListener(
      "keydown",
      (e) => {
        if (
          s.view !== "lab" ||
          e.target.closest("input,select,textarea,dialog") ||
          document.querySelector("dialog[open]")
        )
          return;
        if (
          e.target.id === "wave-control" &&
          ["ArrowLeft", "ArrowRight", " "].includes(e.key)
        )
          return;
        const cmd = e.ctrlKey || e.metaKey,
          key = e.key.toLowerCase(),
          id = cmd
            ? { z: "undo", y: "redoMark" }[key]
            : {
                " ": "play",
                arrowleft: "back",
                arrowright: "forward",
                m: "measure",
                a: "mark",
                f: "fullscreen",
                r: "reset",
                "+": "zIn",
                "=": "zIn",
                "-": "zOut",
              }[key];
        if (id && !(e.target.closest("button") && key === " ")) {
          e.preventDefault();
          e.stopPropagation();
          $(id).click();
        }
      },
      true,
    );
  }
  return { bind, multi, variability, meter };
})();
