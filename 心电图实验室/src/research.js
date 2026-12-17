(function (root) {
  "use strict";

  const $ = id => document.getElementById(id);
  const methods = [["adaptive", "自适应斜率法", "#2a7964"], ["amplitude", "固定振幅法", "#ae593b"]];
  const metrics = {
    f1: ["F1", "%", "综合考虑多报与漏检。"], recall: ["召回率", "%", "参考心跳中被找回的比例。"],
    precision: ["精确率", "%", "算法检出中与参考心跳对上的比例。"], fp: ["多报次数", "次", "没有对应参考心跳的检出。"],
    fn: ["漏检次数", "次", "没有与检出配对的参考心跳。"], meanErrorMs: ["平均定位误差", "ms", "只统计对上的心跳，取绝对时间差的均值。"],
  };
  const headers = ["method", "sensitivity", "isPreset", "minutes", "tp", "fp", "fn", "recall", "precision", "f1", "meanErrorMs"];
  const integer = new Intl.NumberFormat("zh-CN");

  function node(tag, text = "", className = "") {
    const element = document.createElement(tag);
    element.textContent = text;
    if (className) element.className = className;
    return element;
  }

  function format(value, metric) {
    if (!Number.isFinite(value)) return "—";
    const unit = metrics[metric]?.[1];
    if (unit === "%") return (value * 100).toFixed(1) + "%";
    if (unit === "ms") return value.toFixed(1) + " ms";
    return integer.format(value);
  }

  function csv(rows) {
    const fields = ["scope", "record", "snr", ...headers];
    PulseAssets.download("PulseLab-" + rows[0].record + "-sensitivity.csv",
      [fields, ...rows.map(row => fields.map(key => row[key]))]);
  }

  function table(caption, headers) {
    const element = node("table");
    element.createCaption().textContent = caption;
    const header = element.createTHead().insertRow();
    headers.forEach(name => {
      const th = node("th", name);
      th.scope = "col";
      header.append(th);
    });
    return [element, element.createTBody()];
  }

  function bind(rows, protocol) {
    const chart = $("research-chart");
    const { grid, noise, test } = protocol;
    const heatColors = ["#440154", "#3b528b", "#21918c", "#5ec962", "#fde725"];
    const state = { scope: "noise", record: "118e06", value: 50, metric: "f1", plot: null };
    const recordLabel = (id, scope) => {
      if (scope === "heldout") return "记录 " + id;
      return id === "118" ? "原始 118" : noise.find(([code]) => code === id)[1] + " dB";
    };

    function choices() {
      return state.scope === "noise" ? ["118", ...noise.map(([id]) => id)] : test;
    }

    function selectOptions(element, values, label) {
      element.replaceChildren(...values.map(value => {
        const choice = node("option", label(value));
        choice.value = value;
        return choice;
      }));
    }

    function activeRows() {
      return rows.filter(row => row.scope === state.scope && row.record === state.record);
    }

    function selectRecord(record, value, restoreFocus) {
      state.record = record;
      state.value = value;
      draw();
      if (restoreFocus) $("research-heatmap").querySelector(`[data-record="${record}"][data-value="${value}"]`)?.focus({ preventScroll: true });
    }

    function cards(records) {
      const sample = records[0];
      $("research-series-note").textContent = recordLabel(state.record, state.scope) + " · " +
        sample.minutes.toFixed(1) + " 分钟 · " + integer.format(sample.tp + sample.fn) + " 个参考心跳。" + metrics[state.metric][2];
      $("research-summary").replaceChildren(...methods.map(([method, title]) => {
        const row = records.find(r => r.method === method && r.sensitivity === state.value);
        const card = node("article", "", "card research-result " + method);
        const heading = node("div", "", "research-result-head");
        const main = node("div");
        main.append(node("h2", title), node("p", "检出倾向 " + row.sensitivity + (row.isPreset ? " · 开发集选定" : " · 参数对照")));
        const score = node("div", "", "research-score");
        score.append(node("strong", format(row.f1, "f1")), node("small", "F1"));
        heading.append(main, score);
        const facts = node("div", "", "research-facts");
        [["对上", row.tp], ["多报", row.fp], ["漏检", row.fn], ["定位误差", format(row.meanErrorMs, "meanErrorMs")]].forEach(([name, value]) => {
          const item = node("div");
          item.append(node("b", typeof value === "number" ? integer.format(value) : value), node("span", name));
          facts.append(item);
        });
        card.append(heading, facts);
        if (state.scope === "noise" && row.snr !== null) {
          const waveLink = node("a", "用这组参数看波形 →", "research-wave-link");
          waveLink.href = "#noise?" + new URLSearchParams({ record: row.record, method, sensitivity: row.sensitivity });
          card.append(waveLink);
        }
        return card;
      }));
    }

    function heatmap() {
      const [element, body] = table("不同场景和检出倾向下的 F1", ["场景", ...grid.map(String)]);
      const ids=choices();
      for (const id of ids) {
        const tr = body.insertRow();
        const label = node("th", recordLabel(id, state.scope));
        label.scope = "row";
        tr.append(label);
        rows.filter(row => row.scope === state.scope && row.record === id && row.method === "adaptive")
          .sort((a, b) => a.sensitivity - b.sensitivity).forEach(row => {
            const active = id === state.record && row.sensitivity === state.value;
            const button = node("button", format(row.f1, "f1"), "heat-cell");
            const score = Math.max(0, (row.f1 ?? 0) - .48) / .52;
            const shade=Math.min(heatColors.length-1,Math.floor(score*heatColors.length));
            button.style.setProperty("background",heatColors[shade],"important");
            button.style.setProperty("color",shade<2?"white":"black","important");
            button.type = "button";
            button.dataset.record = id;
            button.dataset.value = row.sensitivity;
            button.setAttribute("aria-pressed", String(active));
            button.setAttribute("aria-label", recordLabel(id, state.scope) + " 检出倾向 " + row.sensitivity + " F1 " + button.textContent);
            button.addEventListener("click", () => selectRecord(id, row.sensitivity, true));
            button.addEventListener("keydown",event=>{
              const delta={ArrowUp:[-1,0],ArrowDown:[1,0],ArrowLeft:[0,-1],ArrowRight:[0,1]}[event.key];
              if(!delta)return;
              event.preventDefault();
              const next=ids[ids.indexOf(id)+delta[0]],setting=grid[grid.indexOf(row.sensitivity)+delta[1]];
              if(next&&setting!==undefined)element.querySelector('[data-record="'+next+'"][data-value="'+setting+'"]')?.focus();
            });
            tr.insertCell().append(button);
          });
      }
      $("research-heatmap").replaceChildren(element);
    }

    function detail(records) {
      const [element, body] = table("当前记录的逐参数检测结果", ["方法", "检出倾向", "对上", "多报", "漏检", "召回率", "精确率", "F1", "定位误差"]);
      records.forEach(row => {
        const tr = body.insertRow();
        tr.classList.toggle("active-parameter", row.sensitivity === state.value);
        const method = methods.find(([key]) => key === row.method)[1];
        const cells = [method, row.sensitivity + (row.isPreset ? " · 开发选定" : ""), integer.format(row.tp),
          format(row.fp, "fp"), format(row.fn, "fn"), format(row.recall, "recall"), format(row.precision, "precision"),
          format(row.f1, "f1"), format(row.meanErrorMs, "meanErrorMs")];
        cells.forEach(value => { tr.insertCell().textContent = value; });
      });
      $("research-table").replaceChildren(element);
    }

    function paintChart(records) {
      const { width, height } = chart.getBoundingClientRect();
      if (!(width && height)) return;
      const ratio = Math.min(root.devicePixelRatio || 1, 2);
      chart.width = Math.round(width * ratio);
      chart.height = Math.round(height * ratio);
      const ctx = chart.getContext("2d");
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      const left = 49, right = width - 19, top = 16, bottom = height - 31;
      const step = (right - left) / (grid.length - 1);
      const x = value => left + grid.indexOf(value) * step;
      const unit = metrics[state.metric][1];
      const values = records.map(row => row[state.metric]).filter(Number.isFinite);
      const peak = Math.max(1, ...values);
      const round = 10 ** Math.floor(Math.log10(peak));
      const upper = unit === "%" ? 1 : Math.ceil(peak / (round / 2)) * round / 2;
      const y = value => bottom - value * (bottom - top) / upper;
      state.plot = { left, step };
      ctx.fillStyle = "#eaf2e6";
      ctx.fillRect(x(state.value) - 8, top, 16, bottom - top);
      ctx.font = '11px system-ui, sans-serif';
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      for (let i = 0; i <= 4; i++) {
        const value = upper * i / 4;
        ctx.strokeStyle = "#e2eae0";
        ctx.beginPath();
        ctx.moveTo(left, y(value));
        ctx.lineTo(right, y(value));
        ctx.stroke();
        ctx.fillStyle = "#52675c";
        ctx.fillText(unit === "%" ? Math.round(value * 100) + "%" : +value.toFixed(1), left - 7, y(value));
      }
      ctx.textAlign = "center";
      for (const value of grid) {
        ctx.fillStyle = value === state.value ? "#185a46" : "#52675c";
        ctx.fillText(String(value), x(value), bottom + 16);
      }
      for (const [method, , color] of methods) {
        const points = records.filter(row => row.method === method).sort((a, b) => a.sensitivity - b.sensitivity);
        let connected = false;
        ctx.beginPath();
        for (const row of points) {
          const value = row[state.metric];
          if (!Number.isFinite(value)) { connected = false; continue; }
          if (connected) ctx.lineTo(x(row.sensitivity), y(value));
          else ctx.moveTo(x(row.sensitivity), y(value));
          connected = true;
        }
        ctx.lineWidth = 2.2;
        ctx.strokeStyle = color;
        ctx.setLineDash(method === "amplitude" ? [5, 4] : []);
        ctx.stroke();
        ctx.setLineDash([]);
        for (const row of points) {
          const value = row[state.metric];
          if (!Number.isFinite(value)) continue;
          ctx.beginPath();
          ctx.arc(x(row.sensitivity), y(value), row.sensitivity === state.value ? 5.6 : 3.6, 0, Math.PI * 2);
          ctx.fillStyle = row.isPreset ? "#fffefa" : color;
          ctx.fill();
          ctx.stroke();
        }
      }
      chart.setAttribute("aria-label", metrics[state.metric][0] + "随检出倾向变化趋势图。当前为 " + state.value +
        "。两种检测法的逐参数对应数据见下方表格。");
    }

    function draw() {
      if ($("view-research").hidden) return;
      const records = activeRows();
      const url = new URL(location.href);
      url.hash = "research?" + new URLSearchParams({scope:state.scope,record:state.record,tendency:state.value,metric:state.metric});
      $("research-share").value=(location.protocol === "file:" ? "index.html" : url.origin + url.pathname) + url.hash;
      $("research-record").value = state.record;
      $("research-sensitivity").value = state.value;
      cards(records);
      heatmap();
      detail(records);
      paintChart(records);
    }

    function resetChoices() {
      selectOptions($("research-record"), choices(), id => recordLabel(id, state.scope));
    }

    selectOptions($("research-sensitivity"), grid, String);
    resetChoices();
    $("research-scope").addEventListener("change", event => {
      state.scope = event.target.value;
      state.record = choices()[0];
      resetChoices();
      draw();
    });
    $("research-record").addEventListener("change", event => selectRecord(event.target.value, state.value, false));
    $("research-sensitivity").addEventListener("change", event => selectRecord(state.record, Number(event.target.value), false));
    $("research-metric").addEventListener("change", event => { state.metric = event.target.value; draw(); });
    $("research-share").addEventListener("focus",event=>event.target.select());
    $("research-json").addEventListener("click",()=>{
      const {scope,record,value,metric}=state;
      const result={version:"3.0.0",timestamp:new Date().toISOString(),license:"ODC-BY-1.0",
        source:"PhysioNet MIT-BIH 1.0.0 / MIT-BIH Noise Stress Test 1.0.0",disclaimer:"探索性比较，仅供教学与研究。",
        scope,record,tendency:value,metric,protocol,rows:activeRows()};
      const url=URL.createObjectURL(new Blob([JSON.stringify(result,null,2)],{type:"application/json"}));
      const link=node("a");
      link.href=url;link.download="PulseLab-research-"+record+".json";link.click();
      setTimeout(()=>URL.revokeObjectURL(url),3000);
    });
    $("research-export").addEventListener("click", () => csv(activeRows()));
    chart.addEventListener("click", event => {
      if (!state.plot) return;
      const x = event.clientX - chart.getBoundingClientRect().left;
      const index = Math.max(0, Math.min(grid.length - 1, Math.round((x - state.plot.left) / state.plot.step)));
      selectRecord(state.record, grid[index], false);
    });
    function loadQuery(query) {
      if (!query) return;
      const params = new URLSearchParams(query);
      const scope=params.get("scope"),record=params.get("record"),value=Number(params.get("tendency")),metric=params.get("metric");
      if(scope==="noise"||scope==="heldout")state.scope=scope;
      state.record=choices().includes(record)?record:choices()[0];
      if(grid.includes(value))state.value=value;
      if(Object.hasOwn(metrics,metric))state.metric=metric;
      resetChoices();
      $("research-scope").value=state.scope;
      $("research-metric").value=state.metric;
    }

    return { draw, loadQuery, resize: () => paintChart(activeRows()) };
  }

  root.PulseResearch = { bind };
})(globalThis);
