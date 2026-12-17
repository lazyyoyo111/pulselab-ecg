(function () {
  "use strict";

  const E = rootValue("PulseEngine");
  const C = rootValue("PulseCharts");
  const loadScript = PulseAssets.script;
  const landing = rootValue("PULSE_HOME");
  let data;
  const $ = id => document.getElementById(id);
  const names = { adaptive: "自适应斜率法", amplitude: "固定振幅法", robust: "稳健融合法" };
  const help = {
    adaptive: "先找变化最快的一段，再回到波峰附近定位。阈值会随局部信号变化。",
    amplitude: "把高过固定门槛的峰当作候选。噪声太高或真实波峰太低时，容易数错。",
    robust: "同时检查斜率与振幅：两路证据落在同一拍时互相加强，并抑制过近、过弱从而可能像 T 波的候选。",
  };
  const explanations = {
    P: "P 波是心房被电激动的表现。它通常低而短，出现在明显尖波之前。",
    QRS: "QRS 波群对应心室被电激动。它常比其他波更陡，算法会用这一特点定位一次心跳。",
    T: "T 波对应心室电活动的恢复。它一般比 QRS 波群更宽，单看波高容易混淆。",
  };
  const cases = {
    "100": ["规则的心跳", "心跳间隔较均匀，适合初次观察。"],
    "105": ["带波动的记录", "试试降低检出倾向，并到逐拍对照查看多出的事件。"],
    "119": ["有些波提前出现", "把形状较宽、出现较早的波与参考标注 V 对照。"],
    "208": ["形态与间距在变化", "宽波和不同间隔可能让同一个检测门槛失效。"],
  };
  const statuses = { match: "对上的", extra: "多出的", miss: "漏掉的", manual: "我的标记", detected: "算法检出" };
  const types = { N: "N · 常规搏动", V: "V · 室性期前搏动", A: "A · 房性期前搏动", R: "R · 右束支阻滞型", L: "L · 左束支阻滞型", F: "F · 融合搏动" };
  const noiseLabels = { "118e24": "24 dB", "118e12": "12 dB", "118e06": "6 dB", "118e00": "0 dB" };
  const integer = new Intl.NumberFormat("zh-CN");
  let heart;
  let research;
  let atlas;
  const atlasClips = new Map();
  const state = {
    view: "", example: "100", lead: 0, start: 0, span: 6, layer: "raw", cursor: null, method: "adaptive",
    sensitivity: 50, tolerance: 150, refractory: 240, play: false, lastFrame: 0, frame: 0, records: new Map(), annotations: new Map(),
    noise: "118e06", noiseStart: 0, noiseMethod: "adaptive", noiseSensitivity: null, noiseCursor: null, part: "QRS", answer: "", upload: 0,
    detected: [], verdicts: [], rr: [], measureActive: false, measure: [],
  };

  function rootValue(key) { return globalThis[key]; }
  function pct(value, digits = 1) { return value === null ? "—" : (value * 100).toFixed(digits) + "%"; }
  function clamp(value, min, max) { return Math.min(max, Math.max(min, value)); }
  function moveTo(seconds) {
    state.start = clamp(seconds, 0, maxStart());
    $("timeline").value = String(Math.round(state.start * 1000));
    paintLabWave();
  }
  function active() { return getRecord(state.example); }

  function getRecord(id) {
    if (!state.records.has(id) && atlasClips.has(id)) state.records.set(id, decode(atlasClips.get(id)));
    return state.records.get(id);
  }
  function clipSpan() { return Math.min(state.span === 36 ? active().duration : state.span, active().duration); }
  function maxStart() { return Math.max(0, active().duration - clipSpan()); }
  function annotations() {
    if (!state.annotations.has(state.example)) state.annotations.set(state.example, []);
    return state.annotations.get(state.example);
  }

  function text(tag, value, className) {
    const element = document.createElement(tag);
    element.textContent = value;
    if (className) element.className = className;
    return element;
  }

  function options(select, labels) {
    select.replaceChildren(...labels.map((value, i) => {
      const option = text("option", value);
      option.value = i;
      return option;
    }));
  }

  function decode(clip) {
    const leads = clip.samples.map((source, i) => {
      const bytes = atob(source);
      const { baseline, gain } = clip.meta[i];
      const signal = new Float32Array(bytes.length / 2);
      for (let j = 0; j < signal.length; j++) {
        const raw = (bytes.charCodeAt(j * 2) | bytes.charCodeAt(j * 2 + 1) << 8) << 16 >> 16;
        signal[j] = (raw - baseline) / gain;
      }
      return signal;
    });
    return { ...clip, leads, stages: new Map(), detections: new Map() };
  }

  function channel(record, index) {
    if (!record.stages.has(index)) record.stages.set(index, E.prepare(record.leads[index], record.fs));
    return record.stages.get(index);
  }

  function atSetting(record, lead, method, sensitivity, refractory = 240) {
    const key = [lead, method, sensitivity, refractory].join("/");
    if (!record.detections.has(key)) {
      if (record.detections.size >= 16) record.detections.delete(record.detections.keys().next().value);
      record.detections.set(key, E.detect(channel(record, lead), record.fs, method, sensitivity, refractory / 1000));
    }
    return record.detections.get(key);
  }

  function counters(stat) {
    return [["对上的", stat.tp], ["多出的", stat.fp], ["漏掉的", stat.fn]].map(([name, value]) => {
      const item = text("div", "", "counter");
      item.append(text("b", integer.format(value)), text("span", name));
      return item;
    });
  }

  function home() {
    const [source, clean, noisy] = homeRecords;
    const sampleBeats = source.refs.filter(x => x.sample > source.fs && x.symbol === "N");
    C.tutorial($("hero-wave"), source, sampleBeats[1].sample, true, state.part);
    C.tutorial($("quiz-wave"), source, sampleBeats[3].sample, false, state.answer);
    C.previewNoise($("home-noise-wave"), clean, noisy);
    $("part-detail").textContent = explanations[state.part];
  }

  function tiles() {
    const entries = Object.entries(cases).map(([id, [label]]) => [id, label, "MIT-BIH · 记录 " + id]);
    const clip = atlasClips.get(state.example);
    if (clip) entries.push([clip.id, "记录 " + clip.record, clip.title]);
    if (state.records.has("import")) entries.push(["import", "我的研究波形", "本地导入"]);
    $("record-grid").replaceChildren(...entries.map(([id, label, detail]) => {
      const button = text("button", "", "record-tile");
      button.type = "button";
      button.dataset.case = id;
      button.setAttribute("aria-pressed", String(id === state.example));
      button.append(text("strong", label), text("small", detail));
      return button;
    }));
  }

  const processCache = new WeakMap();
  function paintProcess(record, span) {
    if (!$("detector-process").open) return;
    const stage = channel(record, state.lead);
    let signals = processCache.get(stage);
    if (!signals) {
      const filtered = stage.filtered;
      const derivative = Float32Array.from(filtered, (value, i) => i ? value - filtered[i-1] : 0);
      const squared = Float32Array.from(derivative, value => value ** 2);
      const samples = Math.max(1, Math.round(.15 * record.fs));
      let sum = 0;
      const integrated = Float32Array.from(squared, (value, i) => {
        sum += value - (squared[i - samples] ?? 0);
        return sum / Math.min(i + 1, samples);
      });
      let high = 0;
      for (const value of integrated) high = Math.max(high, value);
      signals = { filtered, derivative, squared, integrated, high };
      processCache.set(stage, signals);
    }
    const selected = $("process-stage").value;
    const threshold = signals.high * (.6 - state.sensitivity * .005);
    C.wave($("process-wave"), { signal: signals[selected === "threshold" ? "integrated" : selected],
      fs: record.fs, start: state.start, duration: span, energy: selected !== "filtered",
      threshold: selected === "threshold" ? threshold : null, cursor: state.cursor });
    $("process-note").textContent = selected === "threshold" ?
      "虚线示意门槛 "+threshold.toFixed(5)+"，随检出倾向而变。超过门槛的积分信号可能包含候选 QRS。" :
      selected === "filtered" ? "近似带通纵轴为 mV。" : "纵轴为当前中间信号的相对数值。";
  }

  function paintLabWave() {
    if (state.view !== "lab" || $("view-lab").hidden) return;
    const record = active();
    const stage = channel(record, state.lead);
    const signal = state.layer === "raw" ? record.leads[state.lead] : stage[state.layer];
    const span = clipSpan();
    const stop = Math.min(state.start + span, record.duration);
    const unit = state.layer === "energy" ? "斜率能量" : "mV";
    C.wave($("main-wave"), {
      signal, fs: record.fs, start: state.start, duration: span,
      ref: $("show-ref").checked ? record.refs || [] : [],
      detections: $("show-auto").checked ? state.detected : [],
      paper: $("paper-grid").checked, sweep: Number($("paper-speed").value), gain: Number($("paper-gain").value),
      matches: $("match-links").checked ? state.verdicts.filter(row => row.state === "match") : [],
      manual: annotations(), measure: state.measure, cursor: state.cursor, energy: state.layer === "energy",
    });
    globalThis.PulseOverview?.();paintProcess(record, span);
    $("wave-control").setAttribute("aria-label", record.meta[state.lead].name + "，片段 " + state.start.toFixed(1) + " 到 " +
      stop.toFixed(1) + " 秒，纵轴 " + unit + "。左右方向键移动窗口，空格播放，M 测量，A 标记。");
    $("window-time").textContent = state.start.toFixed(1) + "–" + stop.toFixed(1) + " 秒";
    $("timeline").setAttribute("aria-valuetext", $("window-time").textContent);
    $("clip-duration").textContent = record.duration.toFixed(record.duration % 1 ? 1 : 0) + " 秒";
    $("wave-info").textContent = (record.id === "import" ? record.filename : "记录 " + (record.record ?? record.id) + " · 原记录第 " + record.start + " 秒起") +
      " · " + record.fs + " Hz · 纵轴 " + unit;
    $("cursor-label").textContent = state.cursor === null ? "点击波形选时间，空格播放，M 测量。" :
      "光标 " + (state.cursor / record.fs).toFixed(3) + " 秒 · " + signal[state.cursor].toFixed(3) + " " + unit;
    $("mark").disabled = state.cursor === null || annotations().includes(state.cursor);
    $("undo").disabled = !annotations().length;
    $("measure-clear").disabled = !state.measure.length;
    $("measure").setAttribute("aria-pressed", String(state.measureActive));
    const [a, b] = state.measure;
    $("measure-readout").textContent = state.measure.length === 2
      ? "时间差 " + (Math.abs(b - a) * 1000 / record.fs).toFixed(1) + " ms" +
        (state.layer === "energy" ? "" : " · 电压差 " + (signal[b] - signal[a]).toFixed(3) + " mV（B−A）")
      : state.measure.length ? "已选 A，再选 B。" : state.measureActive ? "在波形上选两点，也可用空格选择窗口中央。" : "";
    C.rr($("rr-chart"), state.rr, record.fs, record.duration, state.cursor === null ? state.start : state.cursor / record.fs);
  }

  function timeline() {
    const slider = $("timeline");
    slider.max = Math.round(maxStart() * 1000);
    slider.disabled = maxStart() === 0;
    slider.value = Math.round(state.start * 1000);
  }

  function paintEvents() {
    const record = active();
    const filter = $("event-filter").value;
    const personal = annotations().map(sample => ({ sample, state: "manual",symbol:record.comments?.get(sample) }));
    const rows = [...state.verdicts, ...personal].filter(row => filter === "all" || row.state === filter)
      .sort((a, b) => a.sample - b.sample);
    const pageSize = 40;
    const pages = Math.max(1, Math.ceil(rows.length / pageSize));
    state.eventPage = clamp(state.eventPage, 0, pages - 1);
    $("event-pages").hidden = pages === 1;
    $("event-prev").disabled = state.eventPage === 0;
    $("event-next").disabled = state.eventPage >= pages - 1;
    $("event-page").textContent = (state.eventPage + 1) + " / " + pages + " 页";
    const body = $("event-rows");
    body.replaceChildren(...rows.slice(state.eventPage * pageSize, (state.eventPage + 1) * pageSize).map(row => {
      const tr = text("tr", "");
      const time = text("td", "");
      const jump = text("button", (row.sample / record.fs).toFixed(3) + " s", "jump");
      jump.type = "button";
      jump.dataset.jump = row.sample;
      time.append(jump);
      const status = text("td", "");
      status.append(text("span", statuses[row.state], "event-state " + row.state));
      tr.append(time, status, text("td", row.symbol ? types[row.symbol] || row.symbol : "—"),
        text("td", row.deltaMs == null ? "—" : (row.deltaMs > 0 ? "+" : "") + Math.round(row.deltaMs) + " ms"));
      return tr;
    }));
    if (!rows.length) {
      const tr = text("tr", "");
      const td = text("td", "当前筛选下没有事件。");
      td.colSpan = 4;
      tr.append(td);
      body.append(tr);
    }
    $("event-count").textContent = rows.length + " 条";
  }

  function paintQuality(record, stage) {
    const report = E.quality(record.leads[state.lead], record.fs, stage);
    if (!report) return;
    state.quality = report;
    const grade = report.score >= 85 ? "信号清晰" : report.score >= 70 ? "可用于观察" : report.score >= 55 ? "存在干扰" : "信号较弱";
    $("quality-grade").textContent = grade;
    $("quality-score").textContent = report.score;
    $("quality-contact").textContent = report.contact;
    $("quality-baseline").textContent = report.baseline;
    $("quality-clarity").textContent = report.clarity;
    $("quality-meter").style.width = report.score + "%";
    $("quality-meter").dataset.grade = report.score >= 85 ? "good" : report.score >= 70 ? "fair" : report.score >= 55 ? "watch" : "poor";
    let note = "波形幅度与节律清楚，适合继续观察检测结果。";
    if (report.contact < 60) note = "出现较多平直片段或疑似削顶，请先检查电极接触和原始波形。";
    else if (report.baseline < 65) note = "基线漂移较明显，可切换到“去除基线漂移”层核对峰位。";
    else if (report.clarity < 65) note = "高频噪声偏多或有效振幅较小，建议把原始、滤波和能量层对照查看。";
    else if (report.score < 85) note = "整体仍可分析，但自动检测结果建议逐拍复核。";
    $("quality-note").textContent = note;

    const picker = $("quality-pick");
    if (record.leads.length < 2) {
      picker.hidden = true;
      return;
    }
    picker.hidden = false;
    const reports = record.leads.map((signal, index) =>
      index === state.lead ? report : E.quality(signal, record.fs));
    let best = 0;
    for (let i = 1; i < reports.length; i++) if (reports[i].score > reports[best].score) best = i;
    picker.disabled = best === state.lead;
    picker.textContent = best === state.lead ? "当前已是较清晰导联" : "切换到 " + record.meta[best].name + "（质量更高）";
    picker.dataset.bestLead = best;
  }

  function paintMethodComparison(record) {
    const methods = ["adaptive", "amplitude", "robust"];
    const rows = methods.map(method => {
      const detections = atSetting(record, state.lead, method, state.sensitivity, state.refractory);
      if (record.refs) {
        const m = E.metrics(E.compare(record.refs, detections, record.fs, state.tolerance / 1000));
        return { method, value: m.f1, text: fmtPct(m.f1, 2), detail: m.fp + " 多报 · " + m.fn + " 漏检", errors: m.fp + m.fn };
      }
      return { method, value: detections.length, text: detections.length + " 个", detail: "当前片段检出事件", errors: Infinity };
    });
    const best = record.refs ? rows.reduce((winner, row) => row.errors < winner.errors ? row : winner, rows[0]).method : null;
    $("compare-rows").replaceChildren(...rows.map(row => {
      const item = text("div", "", "compare-row" + (row.method === state.method ? " active" : ""));
      const label = text("span", names[row.method]);
      if (row.method === best) label.append(text("em", "本段较优"));
      item.append(label, text("b", row.text), text("small", row.detail));
      return item;
    }));
  }

  function fmtPct(value, digits = 1) {
    return value === null || value === undefined ? "—" : (value * 100).toFixed(digits) + "%";
  }

  function refreshDetection() {
    const record = active();
    const stage = channel(record, state.lead);
    state.detected = atSetting(record, state.lead, state.method, state.sensitivity, state.refractory);
    state.verdicts = record.refs ? E.compare(record.refs, state.detected, record.fs, state.tolerance / 1000) :
      state.detected.map(sample => ({ sample, detected: sample, state: "detected" }));
    if (record.refs) {
      const m = E.metrics(state.verdicts);
      $("lab-counts").replaceChildren(...counters(m));
      $("lab-plain").textContent = "整段片段有 " + (m.tp + m.fn) + " 个参考心跳。F1 "+pct(m.f1,2)+"，精确率 "+pct(m.precision,2)+"，召回率 "+pct(m.recall,2)+"。任一检测距参考不超过 " + state.tolerance + " 毫秒且一对一匹配，就算对上。";
    } else {
      $("lab-counts").replaceChildren(text("div", state.detected.length + " 个检出事件", "counter"));
      $("lab-plain").textContent = "导入波形没有参考标注。可检查检测位置和添加个人标记。";
    }
    $("sensitivity-value").textContent = state.sensitivity;
    $("sensitivity").setAttribute("aria-valuetext", state.sensitivity + "，" +
      (state.sensitivity > 65 ? "较高" : state.sensitivity < 35 ? "较低" : "中等"));
    for (const key of ["tolerance", "refractory"]) {
      const value = state[key] + " ms";
      $(key).setAttribute("aria-valuetext", value);
      $(key + "-value").textContent = value;
    }
    const errors = state.verdicts.filter(row => row.state === "match").map(row => row.deltaMs);
    const bins = [0, 20, 50, 100, Infinity];
    const labels = ["0–20 ms", "20–50 ms", "50–100 ms", "≥100 ms"];
    $("error-histogram").replaceChildren(...labels.map((label, i) => {
      const count = errors.filter(delta => Math.abs(delta) >= bins[i] && Math.abs(delta) < bins[i + 1]).length;
      const item = text("li", "");
      const bar = document.createElement("meter");
      bar.max = Math.max(1, errors.length);
      bar.value = count;
      bar.setAttribute("aria-label", label + "，" + count + " 拍");
      item.append(text("span", label), bar, text("b", count));
      return item;
    }));
    $("matching-experiment").hidden = !record.refs;
    $("method-description").textContent = help[state.method];
    paintQuality(record, stage);
    paintMethodComparison(record);
    const markTimes = record.refs ? record.refs.map(row => row.sample) : state.detected;
    state.rr = E.intervals(markTimes, record.fs);
    const median = E.median(state.rr.map(row => row.bpm));
    $("rr-median").textContent = median === null ? "事件不足" : "中位 " + Math.round(median) + " 次／分";
    $("rr-caption").textContent = record.refs ? "以参考心跳为准。" + (cases[record.id]?.[1] || "") :
      "曲线基于算法检出事件，噪声和漏检都可能改变计算结果。";
    state.eventPage = 0;
    $("event-filter").querySelectorAll("option").forEach(option => {
      option.disabled = !record.refs && ["match", "miss", "extra"].includes(option.value);
    });
    if ($("event-filter").selectedOptions[0].disabled) $("event-filter").value = "all";
    paintEvents();
    paintLabWave();
  }

  function loadExample(id) {
    stop();
    state.example = id;
    if($("noteText")){$("noteText").value=$("noteEnd").value="";$("noteKind").selectedIndex=0}
    state.lead = 0;
    state.start = 0;
    state.cursor = null;
    state.measure = [];
    state.measureActive = false;
    const record = active();
    $("wave-title").textContent = cases[id]?.[0] || (record.record ? "记录 " + record.record + " · " + record.title : "我的研究波形");
    options($("lead"), record.meta.map(item => item.name === "MLII" ? "MLII · 改良 II 导联" : item.name));
    $("show-ref").disabled = !record.refs;
    timeline();
    tiles();
    refreshDetection();
  }

  function stop() {
    state.play = false;
    state.lastFrame = 0;
    cancelAnimationFrame(state.frame);
    $("play").textContent = "▶ 播放";
    $("play").setAttribute("aria-pressed", "false");
  }

  function tick(timestamp) {
    if (!state.play) return;
    if (document.hidden || state.view !== "lab") { stop(); return; }
    if (!labVisible) { state.lastFrame = 0; return; }
    if (state.lastFrame) {
      const next = state.start + Math.min(0.1, (timestamp - state.lastFrame) / 1000) * Number($("play-speed").value);
      moveTo(next);
      if (next >= maxStart()) {
        if ($("play-loop").checked) { moveTo(0); state.lastFrame = timestamp; state.frame = requestAnimationFrame(tick); return; }
        stop();
        return;
      }
    }
    state.lastFrame = timestamp;
    state.frame = requestAnimationFrame(tick);
  }

  function playback() {
    if (state.play) { stop(); return; }
    if (!maxStart()) {
      $("window").value = "3";
      state.span = 3;
      if (!maxStart()) {
        $("cursor-label").textContent = "当前视窗已显示整个片段。";
        return;
      }
      timeline();
    }
    if (state.start >= maxStart()) moveTo(0);
    $("main-wave").scrollIntoView({ block: "nearest", behavior: "instant" });
    state.play = true;
    $("play").textContent = "Ⅱ 暂停";
    $("play").setAttribute("aria-pressed", "true");
    if (labVisible) state.frame = requestAnimationFrame(tick);
  }

  function addMark() {
    if (state.cursor === null || annotations().includes(state.cursor)) return;
    annotations().push(state.cursor);
    const row=active();row.comments??=new Map();
    row.comments.set(state.cursor,[$("noteKind")?.value||"", $("noteEnd")?.value||"", $("noteText")?.value||""].join(" ").trim());
    paintEvents();
    paintLabWave();
  }

  function selectWaveSample(sample) {
    if (sample === null) return;
    state.cursor = sample;
    if (state.measureActive) {
      if (state.measure.length === 2) state.measure = [];
      state.measure.push(sample);
    }
    paintLabWave();
  }

  function noiseBounds(a, b, start) {
    let min = 0;
    let max = 0;
    for (const record of [a, b]) {
      const from = Math.floor(start * record.fs);
      const end = Math.min(record.leads[0].length, from + 6 * record.fs + 1);
      for (let i = from; i < end; i++) {
        min = Math.min(min, record.leads[0][i]);
        max = Math.max(max, record.leads[0][i]);
      }
    }
    const margin = Math.max(0.08, (max - min) * 0.08);
    return [min - margin, max + margin];
  }

  function drawNoise() {
    if (state.view !== "noise") return;
    const clean = state.records.get("118");
    const noisy = state.records.get(state.noise);
    const total = Math.min(clean.duration, noisy.duration);
    const span = Math.min(6, total);
    $("noise-position").max = Math.round((total - span) * 1000);
    $("noise-duration").textContent = total + " 秒";
    state.noiseStart = clamp(state.noiseStart, 0, total - span);
    const fixed = noiseBounds(clean, noisy, state.noiseStart);
    const start = state.noiseStart;
    const method = state.noiseMethod;
    const selected = state.noiseSensitivity ?? data.summary.selected[method];
    $("noise-sensitivity").dataset.actual=selected;
    const reports = [clean, noisy].map((record, index) => {
      const found = atSetting(record, 0, method, selected);
      C.wave($(index ? "noise-shift" : "noise-clean"), {
        signal: record.leads[0], fs: record.fs, start, duration: span, fixed, ref: record.refs, detections: found, cursor: state.noiseCursor,
      });
      const results = E.compare(record.refs, found, record.fs).filter(row => row.sample >= start * record.fs && row.sample < (start + span) * record.fs);
      const card = text("article", "", "card result-card");
      card.append(text("h2", index ? "加噪后 · " + noiseLabels[state.noise] : "原始 · 同一窗口"));
      const metric = E.metrics(results);
      if (index) state.noiseF1 = metric.f1;
      const group = text("div", "", "counter-grid");
      group.append(...counters(metric));
      card.append(text("p", "窗口 F1 " + pct(metric.f1) + " · 召回率 " + pct(metric.recall) +
        " · 精确率 " + pct(metric.precision) + " · 平均定位误差 " +
        (metric.meanErrorMs === null ? "—" : metric.meanErrorMs.toFixed(1) + " ms")));
      card.append(group);
      return card;
    });
    $("noise-case-title").textContent = "叠加电极运动噪声 · " + noiseLabels[state.noise];
    $("noise-settings-note").textContent = "记录 118 · 第 300 秒起 · MLII 导联 · 检出倾向 " + selected;
    $("noise-method").value = method;
    $("noise-sensitivity").value = state.noiseSensitivity ?? "preset";
    $("noise-time").textContent = start.toFixed(1) + "–" + (start + span).toFixed(1) + " 秒";
    $("noise-position").setAttribute("aria-valuetext", $("noise-time").textContent);
    $("noise-results").replaceChildren(...reports);
    document.querySelectorAll("[data-noise]").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.noise === state.noise)));
  }

  function noiseError() {
    const record = state.records.get(state.noise);
    const method = state.noiseMethod;
    const found = atSetting(record, 0, method, state.noiseSensitivity ?? data.summary.selected[method]);
    const errors = E.compare(record.refs, found, record.fs).filter(row => row.state !== "match");
    const after = state.noiseCursor ?? state.noiseStart * record.fs - 1;
    const item = errors.find(row => row.sample > after) || errors[0];
    if (!item) {
      $("noise-event-message").textContent = "这段信号在当前设置下没有检测误差。";
      return;
    }
    state.noiseCursor = item.sample;
    const seconds = item.sample / record.fs;
    state.noiseStart = clamp(seconds - 3, 0, Number($("noise-position").max) / 1000);
    $("noise-position").value = Math.round(state.noiseStart * 1000);
    $("noise-event-message").textContent = seconds.toFixed(3) + " 秒 · " +
      (item.state === "miss" ? "这拍有参考标注，算法漏掉了。" : "算法在这里多报了一个事件。");
    drawNoise();
  }

  function resetNoiseError() {
    state.noiseCursor = null;
    $("noise-guess-note").textContent = "";
    $("noise-event-message").textContent = "";
    drawNoise();
  }

  let reportAnalysis;
  const galleryClips = [];
  function reportDetails(summary) {
    if (reportAnalysis) return;
    const methods = ["adaptive", "amplitude"];
    const byRecord = methods.map(method => summary.protocol.test.map(id =>
      summary.heldOut.find(row => row.method === method && row.record === id)));
    const E = PulseEvaluation;
    reportAnalysis = E.comparison($("report-aggregate"), methods.map(method => names[method]), byRecord, summary.protocol.test);
    const delta = reportAnalysis.summaries[0].macro.f1 - reportAnalysis.summaries[1].macro.f1;
    $("report-paired").textContent = "配对记录宏平均 F1 差（自适应 − 固定） " +
      (delta * 100).toFixed(2) + " 个百分点，95% 区间 " +
      (reportAnalysis.uncertainty.paired?.map(value => (100 * value).toFixed(2)).join(" 至 ") || "—") + " 个百分点。";
    const gallery = [];
    for (const record of [...state.records.values()].filter(item => cases[item.id])) {
      const found = atSetting(record, 0, "adaptive", summary.selected.adaptive);
      const rows = PulseEngine.compare(record.refs, found, record.fs);
      for (const kind of ["miss","extra","match"]) {
        const event = kind === "match" ? rows.filter(row => row.state === kind && Math.abs(row.deltaMs) >= 35)
          .sort((a,b) => Math.abs(b.deltaMs)-Math.abs(a.deltaMs))[0] : rows.find(row => row.state === kind);
        if (!event) continue;
        const time = (event.sample / record.fs).toFixed(3);
        const link = text("a","","gallery-case");
        link.href = "#lab?clip="+record.id+"&at="+time+"&method=adaptive&tendency="+summary.selected.adaptive+"&tolerance=150&refractory=240";
        const preview = document.createElement("canvas");
        preview.setAttribute("aria-hidden","true");
        link.append(text("strong","记录 "+record.id+" · "+(kind==="match"?"偏差 "+Math.round(event.deltaMs)+" ms":statuses[kind])+" · "+time+" s"),preview);
        gallery.push(link);
        galleryClips.push({ canvas: preview, signal: record.leads[0], fs: record.fs,
          start: clamp(Number(time)-.8,0,record.duration-1.6), duration: 1.6, cursor: event.sample,
          ref: record.refs, detections: found });
      }
    }
    $("failure-gallery").replaceChildren(...gallery);
  }

  function exportReport() {
    const body = { version: "3.0.0", timestamp: new Date().toISOString(),
      notice: "仅供教学与研究，不能替代临床诊断。", sources: [
        { name: "MIT-BIH Arrhythmia Database", version: "1.0.0", license: "ODC-BY-1.0" },
        { name: "MIT-BIH Noise Stress Test Database", version: "1.0.0", license: "ODC-BY-1.0" },
      ], bootstrap: { seed: 20261216, repeats: 2000 }, scope: $("report-scope").value,
      protocol: data.summary.protocol, parameters: data.summary.selected, refractoryMs: 240,
      reproducibility: "npm run benchmark; npm run verify:data",
      dataManifest: "../心电数据备份/校验清单.json", results: reportAnalysis,
      records: $("report-scope").value === "test" ? data.summary.heldOut : data.summary.stress };
    const link = text("a", "");
    const url = URL.createObjectURL(new Blob([JSON.stringify(body,null,2)], { type: "application/json" }));
    link.href = url;
    link.download = "PulseLab-validation.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }

  function paintReport() {
    if (state.view !== "report") return;
    const s = data.summary;
    reportDetails(s);
    for(const {canvas, ...options} of galleryClips) C.wave(canvas,options);
    const values = [
      ["自适应斜率法 · 留出 F1", pct(s.pooled.adaptive.f1, 2), "电脑与参考标注的综合对照"],
      ["固定振幅法 · 留出 F1", pct(s.pooled.amplitude.f1, 2), "相同四条留出记录"],
      ["留出参考心跳", integer.format(s.pooled.adaptive.tp + s.pooled.adaptive.fn), "统计不含每条记录头尾 5 秒"],
    ];
    $("report-cards").replaceChildren(...values.map(([label, value, detail]) => {
      const box = text("div", "", "card report-metric");
      box.append(text("span", label), text("b", value), text("small", detail));
      return box;
    }));
    const rows = $("report-scope").value === "test" ? s.heldOut : s.stress;
    $("report-table-help").textContent = ($("report-scope").value === "test" ? "四条留出记录，排除头尾各 5 秒。" :
      "原始与加噪记录使用相同的六个两分钟时段。") + "每个参考心跳最多匹配一个算法事件，允许 150 毫秒偏差。";
    $("report-rows").replaceChildren(...rows.map(row => {
      const item = text("tr", "");
      const record = row.record + (row.snr == null ? "" : " · " + row.snr + " dB");
      item.append(...[record, names[row.method], row.tp, row.fp, row.fn, pct(row.recall, 2), pct(row.precision, 2), pct(row.f1, 2)]
        .map(value => text("td", value)));
      return item;
    }));
    C.report($("report-chart"), s.stress);
  }

  function exportSignal() {
    const record = active();
    const head = ["time_s", ...record.leads.map((_, i) => "lead_" + (i + 1) + "_mV")];
    const rows = Array.from({ length: record.leads[0].length }, (_, i) => [
      (i / record.fs).toFixed(6), ...record.leads.map(signal => signal[i]),
    ]);
    PulseAssets.download("PulseLab-" + record.id + "-signal.csv", [head, ...rows]);
  }

  function exportEvents() {
    const record = active();
    const head = ["record_id", "lead", "method", "sensitivity", "clip_time_s", "record_time_s",
      "verdict", "reference_symbol", "detection_clip_time_s", "deviation_ms", "match_tolerance_ms", "refractory_ms"];
    const items = [...state.verdicts, ...annotations().map(sample => ({ sample, state: "manual",symbol:record.comments?.get(sample) }))]
      .sort((a, b) => a.sample - b.sample);
    PulseAssets.download("PulseLab-" + record.id + "-events.csv", [head, ...items.map(item => [
      record.id, record.meta[state.lead].name, state.method, state.sensitivity, (item.sample / record.fs).toFixed(6),
      record.id === "import" ? "" : (record.start + item.sample / record.fs).toFixed(6), item.state, item.symbol,
      item.detected == null ? "" : (item.detected / record.fs).toFixed(6), item.deltaMs, state.tolerance, state.refractory,
    ])]);
  }

  async function importSignal(file) {
    if (!file) return;
    const seq = ++state.upload;
    const status = $("import-status");
    status.hidden = false;
    status.classList.remove("error-text");
    status.textContent = "正在读取 CSV…";
    try {
      if (!file.name.toLowerCase().endsWith(".csv") || file.size > 4 * 1024 * 1024) throw new Error("请选择 4 MB 以内的 .csv 文件。");
      const buffer = await file.arrayBuffer();
      if (seq !== state.upload) return;
      const parsed = E.parseSignalCsv(new TextDecoder("utf-8", { fatal: true }).decode(buffer));
      state.records.set("import", {
        id: "import", filename: file.name, duration: parsed.leads[0].length / parsed.fs, refs: null, ...parsed,
        meta: parsed.leads.map((_, i) => ({ name: "导联 " + (i + 1) })), stages: new Map(), detections: new Map(),
      });
      state.annotations.delete("import");
      loadExample("import");
      status.textContent = "已载入 " + parsed.leads[0].length + " 个采样点（每导联）。";
    } catch (error) {
      if (seq !== state.upload) return;
      status.textContent = error instanceof TypeError ? "无法读取文件，请检查 CSV 是否为 UTF-8 编码。" : error.message;
      status.classList.add("error-text");
    }
  }

  function renderRoute() {
    if (state.view === "learn") home();
    if (state.view === "ai") PulseAI.draw();
    if (state.view === "import") Intake.paint();
    if (state.view === "lab") paintLabWave();
    if (state.view === "noise") { drawNoise(); drawNoiseSimulation?.(); }
    if (state.view === "report") paintReport();
    if (state.view === "heart") heart.draw();
    if (state.view === "research") research.draw();
    if (state.view === "atlas") atlas.draw();
  }

  const views = ["deep","review","quiz","learn", "import", "heart", "lab", "atlas", "ai", "noise", "research", "report"];
  let routeVersion = 0;
  let labVisible = true;
  let labInitialized = false;
  let studioReady = false;
  let drawNoiseSimulation;
  const homeRecords = landing.clips.map(decode);

  async function loadBundle() {
    await loadScript("data/bundle.js");
    if (data) return;
    data = rootValue("PULSE_DATA");
    for (const clip of data.clips) state.records.set(clip.id, decode(clip));
    $("noise-sensitivity").append(...data.summary.protocol.grid.map(value => new Option(value, value)));
  }

  async function loadAtlasClips() {
    await loadScript("data/atlas.js");
    if (atlasClips.size) return;
    for (const record of rootValue("PULSE_ATLAS")) {
      for (const clip of record.clips) atlasClips.set(clip.id, clip);
    }
  }

  async function loadAtlas() {
    await Promise.all([loadAtlasClips(), loadScript("data/cases.js"),loadScript("src/instruments.js"), loadScript("src/atlas.js")]);
    atlas ??= PulseAtlas.bind(rootValue("PULSE_ATLAS"), getRecord);
  }

  async function loadHeart() {
    await Promise.all([loadScript("src/heart-renderer.js"), loadScript("src/heart.js")]);
    heart ??= PulseHeart.create($("heart-model"), $("heart-ecg"), homeRecords[0]);globalThis.HeartDemo=heart;
  }

  async function loadView(view, query) {
    switch (view) {
      case "review": case "quiz": case "deep":
        // diagnostics.js reads PulseValidation as soon as the script executes.
        await Promise.all([
          loadScript("data/validation.js").then(() => loadScript("src/diagnostics.js")),
          loadScript("data/weights.js"),
          loadScript("src/statistics.js"),
          loadScript("src/neural.js"),
          ...(view === "deep" ? [loadScript("data/deep.js")] : []),
        ]);
        break;
      case "learn":
        if (!studioReady) {
          Promise.all([loadHeart(), loadScript("src/studio.js")]).then(() => {
            if (!studioReady) {
              PulseStudio.init(homeRecords[0], heart.renderCover);
              studioReady = true;
            }
            PulseStudio.show(state.view === "learn" && !$("view-learn").hidden);
          }).catch(error => console.warn("首页回放未加载", error));
        }
        break;
      case "heart":
        await loadHeart();
        break;
      case "lab":
        await Promise.all([loadBundle(),loadScript("src/instruments.js")]);
        const requestedClip = new URLSearchParams(query).get("clip");
        if (requestedClip && !state.records.has(requestedClip)) await loadAtlasClips();
        if (!labInitialized) {
          state.sensitivity = data.summary.selected.adaptive;
          $("sensitivity").value = state.sensitivity;
          loadExample("100");
          labInitialized = true;
        }
        break;
      case "noise":
        await Promise.all([loadBundle(), loadScript("src/noise-simulation.js")]);
        drawNoiseSimulation ??= PulseNoiseSimulation.setup(state.records.get("118"));
        break;
      case "report":
        await Promise.all([loadBundle(), loadScript("src/statistics.js"), loadScript("src/evaluation.js")]);
        break;
      case "research":
        await Promise.all([loadBundle(), loadScript("data/research.js"), loadScript("src/research.js")]);
        research ??= PulseResearch.bind(rootValue("PULSE_RESEARCH"), data.summary.protocol);
        break;
      case "atlas":
        await loadAtlas();
        break;
      case "ai":
        await loadScript("data/beats.js");
        if (new URLSearchParams(query).get("study") === "folds") {
          await Promise.all([loadScript("src/statistics.js"), loadScript("src/evaluation.js")]);
          await loadScript("data/validation.js");
          await loadScript("src/validation.js");
        }
        await loadScript("src/classify.js");
        break;
      case "import":
        await Promise.all([loadBundle(), loadScript("src/paper-scan.js"), loadScript("src/ecg-report.js")]);
        await Promise.all([loadScript("src/instruments.js"),loadScript("src/files.js")]);
        await loadScript("src/intake.js");
        if (new URLSearchParams(query).has("example")) {
          await loadAtlas();const id=new URLSearchParams(query).get("example");if(PulseCases.some(r=>r.id===id))await loadScript("data/"+(new URLSearchParams(query).get("hd")==="1"?"hires":"low")+"/"+id+".js")
        }
        break;
    }
  }

  async function route(scroll) {
    const [key, query] = location.hash.slice(1).split("?");
    if (key === "main") return;
    const next = views.includes(key) ? key : "learn";
    const version = ++routeVersion;
    const changed = state.view !== next;
    const current = $("view-" + next);
    if (changed) {
      stop();
      if (state.view === "heart") heart?.stop();
      if (state.view === "learn") rootValue("PulseStudio")?.show(false);
    }
    const loading = $("route-loading");
    const error = $("route-error");
    error.hidden = true;
    loading.hidden = true;
    let indicator = 0;
    if (current.hidden) indicator = setTimeout(() => { if (version === routeVersion) loading.hidden = false; }, 140);
    try {
      await loadView(next, query);
      if (version !== routeVersion) return;
      state.view = next;
      showRoute(next, key, query, scroll);
    } catch (reason) {
      if (version !== routeVersion) return;
      error.querySelector("span").textContent = reason?.message?.startsWith("无法读取 ")
        ? reason.message + "。请确认已完整解压，或恢复连接后重试。"
        : "实验初始化失败。请刷新页面后重试。";
      error.hidden = false;
      console.error(reason);
    } finally {
      clearTimeout(indicator);
      if (version === routeVersion) loading.hidden = true;
    }
  }

  function showRoute(next, key, query, scroll) {
    if (next === "lab" && query) {
      const clip = new URLSearchParams(query).get("clip");
      if ((atlasClips.has(clip) || state.records.has(clip)) && clip !== state.example) loadExample(clip);
      const parameters = new URLSearchParams(query);
      const method = parameters.get("method");
      if (Object.hasOwn(names, method)) {
        state.method = method;
        $("method").value = method;
        for (const [key, queryKey, control] of [["sensitivity","tendency","sensitivity"],
          ["tolerance","tolerance","tolerance"],["refractory","refractory","refractory"]]) {
          const value = parameters.get(queryKey);
          if (value === null || !Number.isFinite(Number(value))) continue;
          $(control).value = value;
          state[key] = Number($(control).value);
        }
        refreshDetection();
      }
      if (parameters.has("at") && Number.isFinite(Number(parameters.get("at")))) {
        const record = active();
        state.cursor = clamp(Math.round(Number(parameters.get("at")) * record.fs), 0, record.leads[state.lead].length - 1);
        moveTo(state.cursor / record.fs - clipSpan() / 2);
      }
    }
    if (next === "noise" && query) {
      const parameters = new URLSearchParams(query);
      const record = parameters.get("record");
      const method = parameters.get("method");
      const sensitivity = Number(parameters.get("sensitivity"));
      if (Object.hasOwn(noiseLabels, record) && Object.hasOwn(names, method) && data.summary.protocol.grid.includes(sensitivity)) {
        Object.assign(state, { noise: record, noiseMethod: method, noiseSensitivity: sensitivity, noiseStart: 0, noiseCursor: null });
        $("noise-position").value = 0;
        $("noise-event-message").textContent = "";
      }
    }
    views.forEach(id => {
      $("view-" + id).hidden = next !== id;
      const link = document.querySelector('[data-route="' + id + '"]');
      if(!link)return;
      if (id === next) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
    if (next === "research") research.loadQuery(query);
    if(next==="atlas"&&query){
      const p=new URLSearchParams(query);atlas.locate(p.get("id"));if(p.get("blind")==="1")$("aBlind").checked=true
    }
    renderRoute();
    Desk.route(next,query);
    if (next === "learn" && studioReady) PulseStudio.show(true);
    const heading = $("view-" + next).querySelector("h1");
    document.title = next === "learn" ? "PulseLab 心电图实验室" : heading.textContent + " · PulseLab";
    if(next==="import"&&query){
      const sample=new URLSearchParams(query).get("example");
      if(atlasClips.has(sample)) Intake.example(getRecord(sample));
      else if(sample){const d=atlas.lookup(sample,new URLSearchParams(query).get("hd")==="1");if(d)Intake.example(d)}
    }
    if (key === "parts") {
      $("parts").scrollIntoView();
      return;
    }
    if (!scroll) $("route-status").textContent = heading.textContent;
    if (scroll) {
      $("route-status").textContent = "";
      window.scrollTo(0, 0);
      heading.focus({ preventScroll: true });
    }
  }

  function on(id, event, fn) { $(id).addEventListener(event, fn); }
  function group(key, handler) {
    document.querySelectorAll("[data-" + key + "]").forEach(button => button.addEventListener("click", () => handler(button)));
  }

  function bindings() {
    on("worksheet-open", "click", () => {
      $("worksheet").showModal();
      const record = homeRecords[0];
      const beat = record.refs.find(row => row.sample > 2 * record.fs).sample;
      C.tutorial($("worksheet-wave"), record, beat, false, "");
    });
    on("worksheet-print", "click", () => window.print());
    on("noise-guess", "input", () => {
      const value = $("noise-guess").value + "%";
      $("noise-guess-label").textContent = value;
      $("noise-guess").setAttribute("aria-valuetext", value);
      $("noise-guess-note").textContent = "";
    });
    on("noise-compare-guess", "click", () => {
      const prediction = Number($("noise-guess").value);
      $("noise-guess-note").textContent = state.noiseF1 === null ? "此窗口没有定义 F1。" :
        "预测 "+prediction+"%，实际 "+pct(state.noiseF1)+"，相差 "+
        Math.abs(prediction-100*state.noiseF1).toFixed(1)+" 个百分点。可定位一处误差，观察噪声如何改变候选峰。";
    });
    group("part", button => {
      state.part = button.dataset.part;
      document.querySelectorAll("[data-part]").forEach(item => item.setAttribute("aria-pressed", String(item === button)));
      home();
    });
    group("answer", button => {
      state.answer = button.dataset.answer;
      document.querySelectorAll("[data-answer]").forEach(item => item.setAttribute("aria-pressed", String(item === button)));
      const response = {
        A: "这是尖波之前的小起伏，更接近 P 波。请再找一下最快最陡的变化。",
        B: "选对了。中间又窄又陡的变化是这一拍的 QRS 波群。",
        C: "这段更宽，出现在尖波之后，更接近 T 波。可以再试一次。",
      };
      $("quiz-feedback").textContent = response[state.answer];
      PulseLearning.record("learn", state.answer === "B");
      home();
    });
    on("record-grid", "click", event => {
      const button = event.target.closest("[data-case]");
      if (button) loadExample(button.dataset.case);
    });
    on("lead", "change", event => { state.lead = Number(event.target.value); refreshDetection(); });
    on("window", "change", event => {
      state.span = Number(event.target.value);
      stop();
      timeline();
      moveTo(state.cursor === null ? state.start : state.cursor / active().fs - clipSpan() / 2);
    });
    on("layer", "change", event => { state.layer = event.target.value; paintLabWave(); });
    on("play", "click", playback);
    on("back", "click", () => { stop(); moveTo(state.start - clipSpan() / 2); });
    on("forward", "click", () => { stop(); moveTo(state.start + clipSpan() / 2); });
    on("reset", "click", () => { stop(); state.cursor = null; moveTo(0); });
    on("timeline", "input", event => { stop(); moveTo(Number(event.target.value) / 1000); });
    on("show-ref", "change", paintLabWave);
    on("show-auto", "change", paintLabWave);
    for (const id of ["paper-grid", "paper-speed", "paper-gain", "match-links"]) on(id, "change", paintLabWave);
    on("select-time", "click", () => {
      const input = $("wave-time-input"), record = active();
      if (!input.value || Number(input.value) < 0 || Number(input.value) >= record.duration) {
        input.setAttribute("aria-invalid", "true");
        $("wave-input-error").textContent = "请输入 0 到 " + record.duration.toFixed(2) + " 秒之间的时间。";
        return;
      }
      input.removeAttribute("aria-invalid");
      $("wave-input-error").textContent = "";
      const sample=clamp(Math.round(Number(input.value)*record.fs),0,record.leads[state.lead].length-1);
      selectWaveSample(sample);
      moveTo(sample/record.fs-clipSpan()/2);
    });
    on("main-wave", "click", event => {
      stop();
      selectWaveSample(C.pointer($("main-wave"), event.clientX));
    });
    on("wave-control", "keydown", event => {
      if (["ArrowLeft", "ArrowRight", " ", "m", "M"].includes(event.key)) event.preventDefault();
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        stop();
        moveTo(state.start + (event.key === "ArrowLeft" ? -0.5 : 0.5));
      }
      if (event.key === " ") {
        stop();
        selectWaveSample(Math.min(active().leads[0].length - 1, Math.round((state.start + clipSpan() / 2) * active().fs)));
      }
      if (["M", "m"].includes(event.key)) addMark();
    });
    on("mark", "click", addMark);
    on("measure", "click", () => { stop(); state.measureActive = !state.measureActive; paintLabWave(); });
    on("measure-clear", "click", () => { state.measure = []; paintLabWave(); });
    on("undo", "click", () => { annotations().pop(); paintEvents(); paintLabWave(); });
    on("method", "change", event => {
      state.method = event.target.value;
      state.sensitivity = data.summary.selected[state.method] ?? 50;
      $("sensitivity").value = state.sensitivity;
      refreshDetection();
    });
    for (const key of ["tolerance", "refractory"]) on(key, "input", event => {
      state[key] = Number(event.target.value);
      refreshDetection();
    });
    on("sensitivity", "input", event => { state.sensitivity = Number(event.target.value); refreshDetection(); });
    on("preset", "click", () => {
      state.sensitivity = data.summary.selected[state.method] ?? 50;
      $("sensitivity").value = state.sensitivity;
      refreshDetection();
    });
    on("quality-pick", "click", () => {
      const best = Number($("quality-pick").dataset.bestLead);
      if (!Number.isFinite(best) || best === state.lead) return;
      state.lead = best;
      $("lead").value = best;
      refreshDetection();
    });
    on("event-filter", "change", () => { state.eventPage = 0; paintEvents(); });
    on("event-prev", "click", () => { state.eventPage--; paintEvents(); });
    on("event-next", "click", () => { state.eventPage++; paintEvents(); });
    on("event-rows", "click", event => {
      const button = event.target.closest("[data-jump]");
      if (!button) return;
      stop();
      state.cursor = Number(button.dataset.jump);
      moveTo(state.cursor / active().fs - clipSpan() / 2);
    });
    on("wave-download", "click", exportSignal);
    on("wave-png", "click", () => {
      const canvas = $("main-wave");
      const exportCanvas = document.createElement("canvas");
      exportCanvas.width = canvas.width;
      exportCanvas.height = canvas.height + 52;
      const ctx = exportCanvas.getContext("2d");
      ctx.fillStyle = "#fffefa";
      ctx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
      ctx.drawImage(canvas, 0, 0);
      ctx.font = "13px system-ui";
      ctx.fillStyle = "#172b26";
      ctx.fillText("PulseLab · " + $("wave-info").textContent, 8, canvas.height + 18, exportCanvas.width - 16);
      ctx.fillText("实线：参考 · 虚线：检出 · 仅供教学与研究", 8, canvas.height + 40, exportCanvas.width - 16);
      exportCanvas.toBlob(blob => {
        if (!blob) return;
        const url = URL.createObjectURL(blob), link = text("a", "");
        link.href = url; link.download = "PulseLab-waveform.png"; link.click();
        setTimeout(() => URL.revokeObjectURL(url), 3000);
      }, "image/png");
    });
    on("event-export", "click", exportEvents);
    on("import-file", "change", event => { importSignal(event.target.files[0]); event.target.value = ""; });
    group("noise", button => { state.noise = button.dataset.noise; resetNoiseError(); });
    on("noise-position", "input", event => { state.noiseStart = Number(event.target.value) / 1000; resetNoiseError(); });
    on("noise-method", "change", event => { state.noiseMethod = event.target.value; resetNoiseError(); });
    on("noise-sensitivity", "change", event => {
      state.noiseSensitivity = event.target.value === "preset" ? null : Number(event.target.value);
      resetNoiseError();
    });
    on("noise-next-error", "click", noiseError);
    on("detector-process", "toggle", paintLabWave);
    on("process-stage", "change", paintLabWave);
    on("pv-panel", "toggle", () => heart?.draw());
    on("report-export", "click", exportReport);
    on("report-scope", "change", paintReport);
    window.addEventListener("hashchange", () => route(true));
    on("retry-route", "click", () => route(true));
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) { stop(); heart?.stop(); }
      else renderRoute();
    });
    if ("IntersectionObserver" in window) new IntersectionObserver(([entry]) => {
      if (labVisible === entry.isIntersecting) return;
      labVisible = entry.isIntersecting;
      if (!labVisible) {
        cancelAnimationFrame(state.frame);
        state.lastFrame = 0;
      } else if (state.play && !document.hidden) state.frame = requestAnimationFrame(tick);
    }).observe($("main-wave"));
    let pending;
    const sizes = new WeakMap();
    function redraw() {
      cancelAnimationFrame(pending);
      pending = requestAnimationFrame(() => {
        if (document.hidden) return;
        if (state.view === "research") research.resize();
        else if (state.view === "atlas") atlas.resize();
        else renderRoute();
      });
    }
    window.addEventListener("resize", redraw);
    document.addEventListener("pulsethemechange", redraw);
    if ("ResizeObserver" in window) {
      const observer = new ResizeObserver(entries => {
        const changed = entries.some(({ target, contentRect }) => {
          const size = contentRect.width + "/" + contentRect.height;
          if (sizes.get(target) === size) return false;
          sizes.set(target, size);
          return !target.closest("[hidden]");
        });
        if (changed) redraw();
      });
      document.querySelectorAll(".view, #main-wave, #foldPlot, #heart-model, #atlas-detail, #research-chart")
        .forEach(element => observer.observe(element));
    }
  }

  globalThis.PulseIntakeDemo = getRecord;
  Desk.connect({state,active,annotations,moveTo,stop,clipSpan,paintEvents,paintLabWave,selectWaveSample,refreshDetection});
  bindings();
  route(false);
})();
