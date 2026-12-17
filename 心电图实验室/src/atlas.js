(function (root) {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const number = new Intl.NumberFormat("zh-CN");
  const labels = {
    N: "常规搏动",
    V: "室性期前搏动",
    F: "融合搏动",
    A: "房性期前搏动",
    a: "伴差异传导的房性期前搏动",
    J: "交界性期前搏动",
    S: "室上性期前搏动",
    L: "左束支传导阻滞型",
    R: "右束支传导阻滞型",
    Q: "无法分类",
    "/": "起搏心拍",
    E: "室性逸搏",
    j: "交界性逸搏",
    e: "房性逸搏",
  };
  const methods = { adaptive: "自适应斜率法", amplitude: "固定振幅法" };
  const f1 = (value) => (value === null ? "—" : (value * 100).toFixed(2) + "%");

  function element(tag, value, className) {
    const node = document.createElement(tag);
    if (value !== undefined) node.textContent = value;
    if (className) node.className = className;
    return node;
  }

  function bind(records, decoded) {
    let active = records[0];
    const symbols = [
      ...new Set(records.flatMap((row) => Object.keys(row.counts))),
    ].sort();
    $("atlas-symbol").append(
      ...symbols.map(
        (symbol) =>
          new Option(symbol + " · " + (labels[symbol] ?? symbol), symbol),
      ),
    );
    const clinical = root.PulseCases;
    let pageSize = 7,
      epoch = 0,
      hd = false;
    const panel = Desk.node(
      "details",
      "card pd",
      '<summary>高级筛选与练习</summary><div class="tools"><select id="aSex" aria-label="性别"><option value="">全部性别</option><option>男</option><option>女</option></select><label>年龄<input id="aMin" type="number" placeholder="下限" style="width:90px"><input id="aMax" type="number" placeholder="上限" style="width:90px"></label><label>心率<input id="aHR" type="number" placeholder="下限" style="width:90px"><input id="aHRMax" type="number" placeholder="上限" style="width:90px"></label><label>质量 ≥<input id="aQuality" type="number" style="width:80px"></label><label>MIT 误差 ≥<input id="aError" type="number" style="width:80px"></label><label><input type="checkbox" id="aStar">收藏</label><label><input id="aBlind" type="checkbox">隐藏标签</label><button id="aClear">清空筛选</button></div><small>年龄、性别、II 导联估测心率与质量适用 PTB-XL。年龄 90 岁及以上合并显示。误差为 MIT 自适应法全程漏检加多报。</small>',
    );
    $("atlas-counts").after(panel);
    const tools = Desk.node(
      "div",
      "pd tools",
      '<button id="aRandom">随机病例</button><button id="aLike">收藏</button><select id="aSize" aria-label="每页数量"><option>7</option><option>10</option><option>20</option><option>50</option></select><label>页码<input id="aPage" type="number" min="1" style="width:78px"></label><button id="aCompact">表格视图</button><select id="aRecent" aria-label="最近浏览"></select>',
    );
    document.querySelector(".atlas-body").before(tools);
    function allowed(r) {
      const value = (id) => $(id).value;
      if ($("aStar").checked && !Desk.read("stars").includes(r.id))
        return false;
      if (!r.groups) return score(r).fp + score(r).fn >= +value("aError");
      return (
        (!value("aSex") || value("aSex") === r.sex) &&
        (!value("aMin") || r.age >= +value("aMin")) &&
        (!value("aMax") || (r.age != null && r.age <= +value("aMax"))) &&
        (!value("aHR") || r.hr >= +value("aHR")) &&
        (!value("aHRMax") || (r.hr && r.hr <= +value("aHRMax"))) &&
        r.quality >= +value("aQuality")
      );
    }
    function clearFilter() {
      for (const e of panel.querySelectorAll("input,select")) {
        if (e.type === "checkbox") e.checked = false;
        else e.value = "";
      }
      $("atlas-search").value = $("atlas-symbol").value = "";
    }
    function locate(id) {
      if (!id) return;
      clearFilter();
      $("atlas-source").value = /^p/i.test(id) ? "ptb" : "mit";
      changeSource();
      $("atlas-search").value = id;
      reset();
    }
    panel.onchange = reset;
    $("aClear").onclick = () => {
      clearFilter();
      reset();
    };
    $("aSize").onchange = () => {
      pageSize = +$("aSize").value;
      reset();
    };
    $("aPage").onchange = () => {
      page = Math.floor(+$("aPage").value) - 1;
      draw(false);
    };
    $("aRandom").onclick = () => {
      const rows = filtered();
      const i = Math.floor(Math.random() * rows.length);
      page = Math.floor(i / pageSize);
      active = rows[i];
      draw(false);
    };
    $("aLike").onclick = () => {
      if (active) {
        Desk.toggle("stars", active.id);
        draw(false);
      }
    };
    $("aRecent").onchange = (e) => locate(e.target.value);
    $("aCompact").onclick = () => {
      $("aCompact").textContent = $("atlas-records").classList.toggle("compact")
        ? "卡片视图"
        : "表格视图";
    };
    const groups = {
      NORM: "正常心电图",
      MI: "心肌梗死",
      STTC: "ST-T 改变",
      CD: "传导异常",
      HYP: "心肌肥厚",
    };
    let page = 0,
      lead = 1,
      current,
      previewStandard;
    const isPTB = () => $("atlas-source").value === "ptb";
    const options = [...$("atlas-symbol").options];
    $("atlas-counts").append(
      ...[
        [number.format(records.length + clinical.length), "真实心电记录"],
        [number.format(clinical.length), "PTB-XL · 十二导联"],
        [number.format(records.length), "MIT-BIH · 双导联"],
        [
          number.format(records.reduce((sum, r) => sum + r.count, 0)),
          "MIT-BIH 参考心拍",
        ],
      ].map(([value, caption]) => {
        const box = element("div", "", "card atlas-stat");
        box.append(element("strong", value), element("span", caption));
        return box;
      }),
    );

    function score(record) {
      return record.scores.find((item) => item.method === "adaptive");
    }

    function filtered() {
      const value = $("atlas-search").value.trim();
      const symbol = $("atlas-symbol").value;
      if (isPTB())
        return clinical.filter(
          (r) =>
            allowed(r) &&
            r.id.includes(value.toUpperCase()) &&
            (!symbol || r.groups.includes(symbol)),
        );
      const rows = records.filter(
        (record) =>
          allowed(record) &&
          record.id.includes(value) &&
          (!symbol || record.counts[symbol]),
      );
      if ($("atlas-sort").value === "count")
        rows.sort((a, b) => b.count - a.count);
      if ($("atlas-sort").value === "errors")
        rows.sort(
          (a, b) => score(b).fp + score(b).fn - score(a).fp - score(a).fn,
        );
      return rows;
    }

    function drawPreview() {
      const canvas = $("atlas-wave");
      if (!canvas || $("view-atlas").hidden) return;
      if (isPTB()) {
        if (!current) return;
        PulseCharts.wave(canvas, {
          signal: current.leads[lead],
          fs: current.fs,
          start: 0,
          duration: 10,
        });
        return;
      }
      const clip = decoded(active.clips[1].id);
      const mark = $("atlas-symbol").value || active.dominant;
      const target =
        clip.refs.find((row) => row.symbol === mark) ||
        clip.refs.find((row) => row.symbol === active.dominant);
      const start = Math.max(
        0,
        Math.min(30, (target?.sample ?? 0) / clip.fs - 1.2),
      );
      root.PulseCharts.wave(canvas, {
        signal: clip.leads[0],
        fs: clip.fs,
        start,
        duration: 6,
        ref: $("aBlind").checked ? [] : clip.refs,
      });
    }

    function decodePTB(r, high = false) {
      const fs = high ? 500 : 100;
      const bytes = Uint8Array.from(
        atob(high ? PulseHD[r.id] : PulseLow[r.id]),
        (c) => c.charCodeAt(0),
      );
      const view = new DataView(bytes.buffer);
      const leads = r.names.map((_, i) =>
        Float32Array.from(
          { length: fs * 10 },
          (_, j) => view.getInt16((12 * j + i) * 2, true) / 1000,
        ),
      );
      return {
        leads,
        names: r.names,
        fs,
        title: "PTB-XL " + r.id,
        record: r.id,
        publicDataset: "PTB-XL 1.0.3 · PhysioNet · CC BY 4.0",
      };
    }

    async function showPTB(r) {
      const token = epoch;
      current = null;
      $("atlas-detail").textContent = "读取 " + r.id + "…";
      try {
        await PulseAssets.script(
          "data/" + (hd ? "hires" : "low") + "/" + r.id + ".js",
        );
      } catch {
        if (token === epoch) {
          $("atlas-detail").textContent = "未缓存该分辨率。";
          const retry = element("button", "切换分辨率重试");
          retry.onclick = () => {
            hd = !hd;
            draw(false);
          };
          $("atlas-detail").append(retry);
        }
        return;
      }
      if (token !== epoch) return;
      current = decodePTB(r, hd);
      const header = element("div", undefined, "card-head");
      header.append(
        element("h2", "记录 " + r.id),
        element("span", "PTB-XL · 1.0.3", "tag"),
      );
      const markers = element("div", undefined, "atlas-markers");
      for (const code of r.groups)
        markers.append(element("span", groups[code] + " · " + code));
      const buttons = element("div", undefined, "lead-tabs");
      const cv = element("canvas");
      cv.id = "atlas-wave";
      const caption = element("h3");
      function switchLead(i) {
        lead = i;
        caption.textContent =
          r.names[i] + " 导联 · 10 秒 · " + current.fs + " Hz · mV";
        cv.setAttribute("aria-label", r.id + " " + caption.textContent);
        [...buttons.children].forEach((b, j) =>
          b.setAttribute("aria-pressed", i === j),
        );
        drawPreview();
      }
      r.names.forEach((name, i) => {
        const b = element("button", name);
        b.onclick = () => switchLead(i);
        buttons.append(b);
      });
      const standard = element("details"),
        grid = element("div", undefined, "standard-leads");
      standard.append(
        element("summary", "查看十二导联 3×4 排列与 II 导联节律条"),
        grid,
      );
      const leadOrder = [
        ["I", "aVR", "V1", "V4"],
        ["II", "aVL", "V2", "V5"],
        ["III", "aVF", "V3", "V6"],
      ].flat();
      const leadPlots = leadOrder
        .map((name, index) => {
          const i = r.names.findIndex(
            (lead) => lead.toLowerCase() === name.toLowerCase(),
          );
          const item = element("button", undefined, "lead-preview");
          item.type = "button";
          item.setAttribute("aria-label", "放大 " + name + " 导联");
          const waveform = element("canvas");
          waveform.setAttribute("aria-hidden", "true");
          item.append(element("strong", name), waveform);
          item.addEventListener("click", () => {
            switchLead(i);
            buttons.children[i]?.focus();
          });
          grid.append(item);
          return { i, waveform, start: (index % 4) * 2.5 };
        })
        .filter((row) => row.i >= 0);
      const rhythm = element("canvas");
      rhythm.className = "atlas-rhythm";
      rhythm.setAttribute("role", "img");
      rhythm.setAttribute("aria-label", "II 导联 10 秒节律条");
      standard.append(
        element(
          "p",
          "各列为连续的 2.5 秒。纵轴固定为 ±2 mV，过量程部分可能截断。",
        ),
        rhythm,
      );
      const drawStandard = () => {
        if (!standard.open || !current) return;
        const common = { fs: current.fs, fixed: [-2, 2], paper: true };
        leadPlots.forEach(({ i, waveform, start }) =>
          PulseCharts.wave(waveform, {
            ...common,
            signal: current.leads[i],
            start,
            duration: 2.5,
          }),
        );
        const ii = r.names.findIndex((name) => name.toUpperCase() === "II");
        if (ii >= 0)
          PulseCharts.wave(rhythm, {
            ...common,
            signal: current.leads[ii],
            start: 0,
            duration: 10,
          });
      };
      standard.addEventListener("toggle", drawStandard);
      previewStandard = drawStandard;
      const actions = element("div", undefined, "atlas-actions");
      const enter = element("a", "分析十二导联 →", "action primary");
      enter.href = "#import?example=" + r.id + (hd ? "&hd=1" : "");
      const csv = element("button", "下载十二导联 CSV ↓", "action secondary");
      csv.onclick = () => {
        const rows = [["time_s", ...current.names.map((n) => n + "_mV")]];
        for (let i = 0; i < current.fs * 10; i++)
          rows.push([
            (i / current.fs).toFixed(3),
            ...current.leads.map((x) => Number(x[i].toFixed(3))),
          ]);
        PulseAssets.download(r.id + ".csv", rows);
      };
      actions.append(enter, csv);
      $("atlas-detail").replaceChildren(
        header,
        element("p", "数据集诊断标签 · 同一记录可有多个标签"),
        markers,
        caption,
        buttons,
        cv,
        standard,
        actions,
        element("h3", "原始标注代码"),
        element("p", r.tags.join("  /  ")),
        element(
          "p",
          "来自 PhysioNet 的公开去标识记录。标签按原库 SCP-ECG 诊断代码归类，未提供逐拍参考标注。",
          "description",
        ),
      );
      const resolution = element(
        "button",
        hd ? "返回 100 Hz" : "切换 500 Hz",
        "action secondary",
      );
      resolution.onclick = () => {
        hd = !hd;
        draw(false);
      };
      actions.prepend(resolution);
      header.append(
        element(
          "small",
          [
            r.sex,
            r.age == null ? "年龄未知" : r.age >= 90 ? "≥90 岁" : r.age + " 岁",
            "质量 " + r.quality,
            "约 " + (r.hr || "—") + " bpm",
          ].join(" · "),
        ),
      );
      if ($("aBlind").checked) {
        const reveal = element("button", "揭晓原始标签", "action secondary");
        header.after(reveal);
        const guess = element("select");
        guess.setAttribute("aria-label", "预测标签");
        guess.add(new Option("先选择一个标签", ""));
        Object.keys(groups).forEach((k) => guess.add(new Option(groups[k], k)));
        reveal.before(guess);
        const hide = [
          markers,
          markers.previousElementSibling,
          actions.nextElementSibling,
          actions.nextElementSibling.nextElementSibling,
        ];
        hide.forEach((el) => (el.hidden = true));
        reveal.onclick = () => {
          if (guess.value)
            guess.after(
              element(
                "b",
                r.groups.includes(guess.value)
                  ? "与公开标签一致"
                  : "所选标签未列入本组",
              ),
            );
          guess.disabled = true;
          hide.forEach((el) => (el.hidden = false));
          reveal.remove();
        };
      }
      switchLead(lead);
      Instruments.multi($("atlas-detail"), current, async (id) => {
        const row = clinical.find((x) => x.id === id);
        await PulseAssets.script(
          "data/" + (hd ? "hires" : "low") + "/" + id + ".js",
        );
        return decodePTB(row, hd);
      });
    }

    function details(record) {
      if (isPTB()) return showPTB(record);
      const heading = element("div", "", "card-head");
      const copy = element("div");
      copy.append(
        element("h2", "记录 " + record.id),
        element(
          "p",
          (record.duration / 60).toFixed(1) +
            " 分钟 · " +
            number.format(record.count) +
            " 个参考心拍 · MLII 位于原始第 " +
            record.origChannel +
            " 导联",
        ),
      );
      heading.append(copy, element("span", "MIT-BIH", "tag"));
      const markerList = element("div", "", "atlas-markers");
      Object.entries(record.counts)
        .sort((a, b) => b[1] - a[1])
        .forEach(([symbol, count]) => {
          const mark = element(
            "span",
            symbol +
              " · " +
              (labels[symbol] ?? symbol) +
              " " +
              number.format(count),
          );
          markerList.append(mark);
        });
      const title = element("h3", "标注集中片段预览");
      const canvas = element("canvas");
      canvas.id = "atlas-wave";
      canvas.setAttribute("role", "img");
      canvas.setAttribute(
        "aria-label",
        "记录 " + record.id + " 的心电波形与参考标注",
      );
      const actions = element("div", "", "atlas-actions");
      record.clips.forEach((clip) => {
        const link = element(
          "a",
          "打开" + clip.title + " →",
          "action secondary",
        );
        link.href = "#lab?clip=" + clip.id;
        actions.append(link);
      });
      const analyze = element("button", "分析集中片段 →", "action primary");
      analyze.onclick = () => {
        location.hash = "import?example=" + record.clips[1].id;
      };
      actions.append(analyze);
      const results = element("div", "", "atlas-score-grid");
      record.scores.forEach((item) => {
        const cell = element("div");
        cell.append(
          element("span", methods[item.method]),
          element("strong", "F1 " + f1(item.f1)),
          element(
            "small",
            "多报 " +
              number.format(item.fp) +
              " · 漏检 " +
              number.format(item.fn),
          ),
        );
        results.append(cell);
      });
      const note = element(
        "p",
        "扩展检测使用已有开发参数，按整条记录的 MLII 导联评估，排除首尾各 5 秒。标注来自数据集。",
        "description",
      );
      $("atlas-detail").replaceChildren(
        heading,
        markerList,
        title,
        canvas,
        actions,
        element("h3", "全程检测对照"),
        results,
        note,
      );
      if ($("aBlind").checked) {
        markerList.hidden = true;
        const b = element("button", "揭晓标注");
        markerList.after(b);
        b.onclick = () => {
          markerList.hidden = false;
          $("aBlind").checked = false;
          draw(false);
          b.remove();
        };
      }
      drawPreview();
    }

    function draw(restoreFocus) {
      epoch++;
      const records = filtered();
      const pages = Math.ceil(records.length / pageSize);
      page = Math.max(0, Math.min(page, pages - 1));
      $("aPage").value = page + 1;
      $("aPage").max = Math.max(1, pages);
      $("aLike").disabled = !records.length;
      $("atlas-results").textContent =
        records.length +
        " 条 · " +
        (pages ? page + 1 : 0) +
        " / " +
        pages +
        " 页";
      $("atlas-prev").disabled = page === 0;
      $("atlas-next").disabled = page + 1 >= pages;
      const rows = records.slice(page * pageSize, (page + 1) * pageSize);
      $("atlas-records").scrollTop = 0;
      if (!records.length) {
        $("atlas-records").replaceChildren();
        $("atlas-detail").replaceChildren(
          element("p", "没有符合条件的记录。可以换一个标注或清除编号。"),
        );
        return;
      }
      if (!rows.includes(active)) active = rows[0];
      const recent = [
        active.id,
        ...Desk.read("recent").filter((v) => v !== active.id),
      ].slice(0, 12);
      Desk.save("recent", recent);
      $("aRecent").replaceChildren(
        new Option("最近浏览", ""),
        ...recent.map((id) => new Option(id, id)),
      );
      $("aLike").textContent = Desk.read("stars").includes(active.id)
        ? "★ 取消收藏"
        : "☆ 收藏";
      $("atlas-records").replaceChildren(
        ...rows.map((record) => {
          const button = element("button", "", "atlas-record");
          button.type = "button";
          button.dataset.atlasRecord = record.id;
          button.setAttribute("aria-pressed", String(record === active));
          const descriptor = element("span");
          const mark = $("atlas-symbol").value || record.dominant;
          const desc = isPTB()
            ? record.groups.map((k) => groups[k]).join(" · ")
            : mark +
              " · " +
              (labels[mark] ?? mark) +
              " · " +
              number.format(record.counts[mark]) +
              " 拍";
          descriptor.append(
            element("strong", "记录 " + record.id),
            element("small", $("aBlind").checked ? "标注已隐藏" : desc),
          );
          button.append(
            descriptor,
            element(
              "span",
              isPTB() ? "12 导联" : number.format(record.count) + " 拍",
            ),
          );
          if (record.mini) {
            const cv = element("canvas", undefined, "sparkline");
            cv.width = 120;
            cv.height = 36;
            const g = cv.getContext("2d");
            g.strokeStyle = "#5484db";
            const lo = Math.min(...record.mini),
              range = Math.max(...record.mini) - lo || 1;
            record.mini.forEach((v, i) =>
              g.lineTo(i * 0.4, 34 - ((v - lo) * 32) / range),
            );
            g.stroke();
            button.append(cv);
          }
          button.addEventListener("click", () => {
            active = record;
            draw(true);
          });
          return button;
        }),
      );
      details(active);
      if (restoreFocus)
        $("atlas-records")
          .querySelector('[aria-pressed="true"]')
          .focus({ preventScroll: true });
    }

    function reset() {
      page = 0;
      active = null;
      draw(false);
    }
    function changeSource() {
      $("atlas-search").value = "";
      $("atlas-search").placeholder = isPTB() ? "例如 P00001" : "例如 114";
      $("atlas-symbol").replaceChildren(
        ...(isPTB()
          ? [
              new Option("全部分类", ""),
              ...Object.entries(groups).map(([k, v]) => new Option(v, k)),
            ]
          : options),
      );
      $("atlas-symbol").value = "";
      $("atlas-sort").parentElement.hidden = isPTB();
      reset();
    }
    $("atlas-source").onchange = changeSource;
    $("atlas-search").oninput =
      $("atlas-symbol").onchange =
      $("atlas-sort").onchange =
        reset;
    $("atlas-prev").onclick = () => {
      page--;
      draw(false);
    };
    $("atlas-next").onclick = () => {
      page++;
      draw(false);
    };
    changeSource();
    return {
      locate,
      draw: () => draw(false),
      resize() {
        drawPreview();
        if (isPTB()) previewStandard?.();
      },
      lookup(id, high = false) {
        const record = clinical.find((r) => r.id === id);
        return record ? decodePTB(record, high) : null;
      },
    };
  }
  root.PulseAtlas = { bind, labels };
})(globalThis);
