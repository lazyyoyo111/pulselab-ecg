"use strict";
globalThis.Files = (() => {
  const $ = (id) => document.getElementById(id),
    { node } = Desk;
  let initialized = false,
    loadEpoch = 0,
    batchEpoch = 0;
  function init() {
    if (initialized) return;
    initialized = true;
    const area = node(
      "div",
      "pd stack",
      '<div class="steps"><span>01 导入</span><span>02 识别与校准</span><span>03 分析</span><span>04 人工复核</span><span>05 导出</span></div><div class="tools"><label><input id="includeImage" type="checkbox"> PDF 附原始影像</label><label>仪器或研究文件 <input id="medicalFiles" type="file" multiple accept=".hea,.dat,.edf,.scp,.xml"></label><label>拍摄 <input id="camera" type="file" accept="image/*" capture="environment"></label></div><small>WFDB 请同时选 .hea 与 .dat。EDF、SCP-ECG、HL7 aECG 支持部分格式，单文件 ≤25 MB、2–120 秒。只在本机处理。</small><p role="status" id="medStatus"></p>',
    );
    document.querySelector(".importGrid").before(area);
    const batch = node(
      "details",
      "pd",
      "<summary>批量预检照片 · 最多 12 张</summary><div class='tools'><input type='file' accept='image/png,image/jpeg,image/webp' multiple id='photoBatch'><button id='batchStop'>取消并清除</button></div><p>只查找连续波形行。点击结果会替换当前分析。预检不自动套用时标。</p><div class='stack' id='batchResult'></div>",
    );
    area.append(batch);
    $("batchStop").onclick = () => {
      batchEpoch++;
      $("photoBatch").value = "";
      $("batchResult").replaceChildren();
    };
    $("photoBatch").onchange = async (e) => {
      const token = ++batchEpoch,
        files = [...e.target.files].slice(0, 12);
      $("batchResult").replaceChildren();
      for (const [i, file] of files.entries()) {
        const item = node(
          "button",
          "",
          "检查 " + (i + 1) + " / " + files.length,
        );
        item.disabled = true;
        $("batchResult").append(item);
        try {
          if (file.size > 25 * 1024 * 1024) throw Error();
          const img = await createImageBitmap(file);
          if (token !== batchEpoch) {
            img.close();
            return;
          }
          const c = document.createElement("canvas"),
            scale = Math.min(1, 1600 / Math.max(img.width, img.height));
          c.width = img.width * scale;
          c.height = img.height * scale;
          c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
          img.close();
          const row = PaperScan.extract(c);
          item.textContent =
            "影像 " +
            (i + 1) +
            " · " +
            (row ? row.spikes.length + " 个候选尖峰" : "需手工识别") +
            " · 打开";
          item.disabled = false;
          item.onclick = () => {
            if (confirm("打开这张影像并清空当前分析及预检列表？"))
              Intake.open(file);
          };
        } catch {
          item.textContent = "影像 " + (i + 1) + " · 超限或无法读取";
        }
      }
    };
    $("outcome").prepend(node("div", "pd key", "<p id='sourceChip'></p>"));
    const panel = node(
      "details",
      "pd",
      "<summary>节律分布与相邻间期</summary><div id='rrImport'></div>",
    );
    panel.ontoggle = () => {
      if (panel.open) Intake.showRR();
    };
    $("waveReport").append(panel);
    $("waveReport").prepend(node("div", "pd", "<div id='moreLeads'></div>"));
    $("picture").prepend(
      node(
        "div",
        "pd",
        "<details id='tune'><summary>图像矫正、网格校准与文字识别</summary><div id='photoTools' class='stack'></div></details>",
      ),
    );
    $("camera").onchange = (e) => Intake.open(e.target.files[0]);
    $("medicalFiles").onchange = async (e) => {
      try {
        const list = [...e.target.files];
        if (!list.length) return;
        if (list.some((f) => f.size > 25 * 1024 * 1024))
          throw Error("文件过大");
        Intake.clear();
        const token = loadEpoch;
        const data = await readMedical(list);
        if (token === loadEpoch) Intake.load(data);
      } catch (e) {
        $("medStatus").textContent = "无法导入。" + e.message;
      }
    };
  }
  function reset() {
    loadEpoch++;
    if (!initialized) return;
    $("batchStop").click();
    stopOCR();
    $("includeImage").checked = false;
    $("rrImport").replaceChildren();
    $("rrImport").parentElement.open = false;
    $("photoTools").rebuild = null;
    for (const id of ["sourceChip", "medStatus", "photoTools", "moreLeads"])
      $(id).replaceChildren();
    $("tune").open = false;
    $("medicalFiles").value = $("camera").value = "";
    progress({});
  }
  function progress({ r, source, original, readingMode }) {
    if (!initialized) return;
    const steps = [
      true,
      !!(source || original || readingMode),
      !!(r || readingMode),
      !!(r?.history.length || $("confirmValues").checked),
      $("inStatus").textContent === "报告已生成。",
    ];
    document
      .querySelectorAll(".steps span")
      .forEach((n, i) => n.classList.toggle("done", steps[i]));
    $("sourceChip").textContent = [
      r
        ? source.image
          ? "图像估计 · 无电压标定"
          : "算法计算 · " +
            (source.leads[0].length / source.fs).toFixed(1) +
            " 秒"
        : "",
      r
        ? "有效性 · " +
          (r.bad ? "不足" : "待核对") +
          "　待复核 " +
          r.flags.length +
          " 处　人工修订 " +
          r.history.length +
          " 次"
        : "",
      readingMode || "",
    ]
      .filter(Boolean)
      .join("　");
  }
  function instruments(data) {
    const n = $("moreLeads");
    n.replaceChildren();
    if (!data.image) Instruments.multi(n, data);
  }
  function validated(fs, names, leads) {
    if (
      !Number.isFinite(fs) ||
      fs < 100 ||
      fs > 1000 ||
      !leads.length ||
      leads.length > 12 ||
      leads.some(
        (x) =>
          x.length !== leads[0].length ||
          x.length < fs * 2 ||
          x.length > fs * 120 ||
          x.some((v) => !Number.isFinite(v) || Math.abs(v) > 20),
      )
    )
      throw Error("要求 1–12 导联、100–1000 Hz、2–120 秒、幅度不超过 20 mV");
    return { fs, names, leads, title: "本地数字心电图" };
  }
  const unit = (u) => {
    if (/^(uv|μv|µv)$/i.test(u)) return 0.001;
    if (/^mv$/i.test(u)) return 1;
    throw Error("未知电压单位");
  };
  async function readMedical(files) {
    const f = files[0],
      ext = f.name.split(".").pop().toLowerCase();
    if (ext === "dat" || ext === "hea") {
      const h = files.find((f) => /\.hea$/i.test(f.name)),
        b = files.find((f) => /\.dat$/i.test(f.name));
      if (!h || !b) throw Error("请选择配对文件");
      const lines = (await h.text())
        .split(/\r?\n/)
        .filter((l) => l.trim() && !l.startsWith("#"))
        .map((l) => l.trim().split(/\s+/));
      const [, channels, rate, count] = lines.shift(),
        n = +channels,
        fs = +rate,
        len = +count,
        fmt = lines[0][1],
        d = new DataView(await b.arrayBuffer());
      if (
        !["16", "212"].includes(fmt) ||
        (fmt === "212" && n !== 2) ||
        d.byteLength !== (fmt === "212" ? 3 : 2 * n) * len ||
        lines.length !== n ||
        len > 120000 ||
        n > 12
      )
        throw Error("需普通交错 16 位或双导联 212 格式");
      return validated(
        fs,
        lines.map((l) => l.at(-1)),
        lines.map((l, c) => {
          if (l[0] !== b.name || l[1] !== fmt) throw Error("配对或编码不一致");
          const a = /^([.\d]+)(?:\((-?\d+)\))?(?:\/(.+))?$/.exec(l[2]);
          if (!a) throw Error("缺少增益");
          return Float32Array.from({ length: len }, (_, i) => {
            const pos = i * 3,
              z =
                fmt === "16"
                  ? d.getInt16((i * n + c) * 2, true)
                  : ((d.getUint8(pos + c * 2) |
                      (((d.getUint8(pos + 1) >> (4 * c)) & 15) << 8)) <<
                      20) >>
                    20;
            return (
              ((z - Number(a[2] ?? l[4])) * unit(a[3] || "mV")) / Number(a[1])
            );
          });
        }),
      );
    }
    if (ext === "xml") {
      const doc = new DOMParser().parseFromString(
          await f.text(),
          "application/xml",
        ),
        all = (d, k) => [...d.getElementsByTagNameNS("*", k)],
        seq = all(doc, "sequence"),
        inc = all(doc, "increment").find((n) =>
          ["s", "ms"].includes(n.getAttribute("unit")),
        ),
        rows = seq.filter(
          (s) =>
            all(s, "digits").length &&
            /MDC_ECG_LEAD/.test(all(s, "code")[0]?.getAttribute("code")),
        );
      if (!inc || !rows.length) throw Error("需 HL7 aECG 等间隔序列");
      return validated(
        (inc.getAttribute("unit") === "ms" ? 1000 : 1) /
          +inc.getAttribute("value"),
        rows.map((s) =>
          all(s, "code")[0].getAttribute("code").replace("MDC_ECG_LEAD_", ""),
        ),
        rows.map((s) => {
          const v = (n) =>
              n ? +n.getAttribute("value") * unit(n.getAttribute("unit")) : 0,
            scale = v(all(s, "scale")[0]),
            off = v(all(s, "origin")[0]);
          if (!scale) throw Error("无有效电压增益");
          return Float32Array.from(
            all(s, "digits")[0].textContent.trim().split(/\s+/),
            (x) => off + scale * Number(x),
          );
        }),
      );
    }
    const buf = await f.arrayBuffer(),
      d = new DataView(buf),
      u = (i) => d.getUint16(i, true),
      z = (i) => d.getInt16(i, true),
      lng = (i) => d.getUint32(i, true);
    if (ext === "edf") {
      const text = (i, n) =>
        new TextDecoder().decode(new Uint8Array(buf, i, n)).trim();
      const n = +text(252, 4),
        bytes = +text(184, 8),
        blocks = +text(236, 8),
        sec = +text(244, 8);
      if (
        n < 1 ||
        n > 128 ||
        bytes !== 256 + 256 * n ||
        blocks < 1 ||
        sec <= 0 ||
        blocks * sec > 120 ||
        /EDF\+D/.test(text(192, 44))
      )
        throw Error("要求连续 EDF 且时长已知");
      const labels = [],
        signals = [];
      let fs;
      const rates = Array.from(
          { length: n },
          (_, i) => +text(256 + 216 * n + i * 8, 8),
        ),
        stride = rates.reduce((a, b) => a + b, 0);
      if (bytes + 2 * stride * blocks !== buf.byteLength)
        throw Error("记录长度不符");
      for (let i = 0; i < n; i++) {
        const label = text(256 + 16 * i, 16);
        if (/annotations/i.test(label)) continue;
        const get = (k) => +text(256 + k * n + i * 8, 8),
          lo = get(104),
          hi = get(112),
          min = get(120),
          max = get(128),
          len = rates[i],
          scale = unit(text(256 + 96 * n + 8 * i, 8));
        if ((fs && len / sec !== fs) || len * blocks > 120000)
          throw Error("要求等采样率");
        fs = len / sec;
        labels.push(label);
        const start = rates.slice(0, i).reduce((a, b) => a + b, 0);
        signals.push(
          Float32Array.from(
            { length: len * blocks },
            (_, j) =>
              (lo +
                ((z(
                  bytes +
                    2 * (Math.floor(j / len) * stride + start + (j % len)),
                ) -
                  min) *
                  (hi - lo)) /
                  (max - min)) *
              scale,
          ),
        );
      }
      return validated(fs, labels, signals);
    }
    if (ext === "scp") {
      const sections = {};
      for (let i = 6; i + 16 <= buf.byteLength; ) {
        const len = lng(i + 4);
        if (len < 16 || i + len > buf.byteLength)
          throw Error("SCP 分段长度错误");
        sections[u(i + 2)] = i + 16;
        i += len;
      }
      const l = sections[3],
        s = sections[6];
      if (
        !l ||
        !s ||
        (sections[2] && u(sections[2]) !== 0) ||
        d.getUint8(s + 4) !== 0 ||
        d.getUint8(s + 5) !== 0 ||
        d.getUint8(l + 1) & 1
      )
        throw Error("仅支持未压缩、无差分及无模板的 SCP 节律段");
      const n = d.getUint8(l),
        scale = u(s) / 1e6,
        fs = 1e6 / u(s + 2),
        signals = [],
        names = [];
      let a = s + 6 + 2 * n;
      for (let i = 0; i < n; i++) {
        const len = u(s + 6 + 2 * i);
        if (
          len % 2 ||
          lng(l + 2 + 9 * i) !== 1 ||
          lng(l + 6 + 9 * i) !== len / 2
        )
          throw Error("需要同步完整 SCP 导联");
        names.push("SCP-" + d.getUint8(l + 10 + i * 9));
        signals.push(
          Float32Array.from(
            { length: len / 2 },
            (_, j) => z(a + 2 * j) * scale,
          ),
        );
        a += len;
      }
      return validated(fs, names, signals);
    }
    throw Error("不支持此格式");
  }
  let worker,
    epoch = 0;
  function stopOCR() {
    epoch++;
    worker?.terminate();
    worker = null;
  }
  function picture(img) {
    const host = $("photoTools");
    host.innerHTML =
      '<div class="tools"><button id="rotate">转 90°</button><button id="autoCorners">找纸张边界</button><button id="warp">四点透视矫正</button><button id="deskew">自动校直</button><button id="degrid">去红网格</button><button id="applyPhoto">应用并重新识别</button></div><small>拖动下图四角定位纸面。矫正以当前预览为准。应用会重置已提取的读数与标记，已遮盖区域先固化到影像中。</small><canvas class="photoEdit" id="editor"></canvas><p id="imgQuality"></p><div class="tools"><label>纸速<select id="gridSpeed"><option>25</option><option>50</option></select>mm/s</label><label>两线间距离<input type="number" value="25" id="gridMM" style="width:75px"> mm</label><button id="useScale">确认双线时标</button><button id="runOCR">本机 OCR</button><button id="stopOCR">取消识别</button></div><p id="ocrResult" role="status"></p><div id="regions" class="tools"></div>';
    let src = document.createElement("canvas"),
      pts = [],
      lines = [],
      drag = null,
      modified = false;
    const cv = $("editor"),
      ctx = cv.getContext("2d");
    function base() {
      modified = false;
      src = Intake.photo();
      const scale = Math.min(1, 1600 / src.width, 1600 / src.height);
      cv.width = Math.round(src.width * scale);
      cv.height = Math.round(src.height * scale);
      resetPoints();
    }
    function resetPoints() {
      const w = cv.width,
        h = cv.height;
      pts = [
        [0, 0],
        [w - 1, 0],
        [w - 1, h - 1],
        [0, h - 1],
      ];
      lines = [w * 0.2, w * 0.7];
      inspect();
      draw();
    }
    function clean() {
      ctx.drawImage(src, 0, 0, cv.width, cv.height);
    }
    function draw() {
      clean();
      const w = cv.width,
        h = cv.height;
      ctx.lineWidth = Math.max(2, w / 460);
      ctx.beginPath();
      pts.forEach(([x, y]) => ctx.lineTo(x, y));
      ctx.closePath();
      ctx.strokeStyle = "#008267";
      ctx.stroke();
      for (const [x, y] of pts) {
        ctx.beginPath();
        ctx.arc(x, y, w / 60, 0, 7);
        ctx.fillStyle = "#008267";
        ctx.fill();
      }
      for (const x of lines) {
        ctx.strokeStyle = "#2656f0";
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
    }
    function inspect() {
      clean();
      const w = cv.width,
        h = cv.height,
        a = ctx.getImageData(0, 0, w, h).data,
        red = new Uint32Array(w),
        ink = new Uint32Array(h);
      let dark = 0,
        white = 0;
      for (let i = 0; i < a.length; i += 4) {
        const x = (i / 4) % w,
          y = Math.floor(i / 4 / w);
        if (a[i] - a[i + 1] > 20) red[x]++;
        if (a[i] < 110 && a[i + 1] < 110 && a[i + 2] < 110) {
          ink[y]++;
          dark++;
        }
        if (a[i] > 251 && a[i + 1] > 251 && a[i + 2] > 251) white++;
      }
      const cols = [];
      red.forEach((v, i) => {
        if (v > h * 0.23 && i - (cols.at(-1) ?? -20) > 2) cols.push(i);
      });
      const gaps = cols
          .slice(1)
          .map((v, i) => v - cols[i])
          .sort((a, b) => a - b),
        gap = gaps[gaps.length >> 1];
      if (gaps.length > 8)
        lines = [cols[1], cols[Math.min(26, cols.length - 1)]];
      $("imgQuality").textContent =
        (gap
          ? "红色网格候选间距 " + gap + " px。请确认大格或小格。"
          : "网格不明确。") +
        " 深色占比 " +
        ((100 * dark) / w / h).toFixed(2) +
        "%。" +
        (white > w * h * 0.95
          ? "高亮区域过多，检查反光。"
          : dark > w * h * 0.3
            ? "暗部较多，检查阴影。"
            : "请检查对比度与曲线连续性。") +
        " 拖动蓝线对准已知距离。";
      // A calibration pulse has two steep edges joined by a flat top.
      const pulses = [];
      for (let i = 0; i < Math.floor(w * 0.32); i++) {
        let len = 0;
        for (let y = 0; y < h; y++) {
          len = a[(y * w + i) * 4] < 100 ? len + 1 : 0;
          if (len > Math.max(15, h * 0.08) && a[((y + 1) * w + i) * 4] >= 100)
            pulses.push([i, y - len + 1, len]);
        }
      }
      let candidate = false;
      for (const [x, y, len] of pulses.slice(0, 60)) {
        const other = pulses.find(
          ([xx, yy, ll]) =>
            xx - x > len * 0.25 &&
            xx - x < len * 1.5 &&
            Math.abs(y - yy) < 4 &&
            Math.abs(len - ll) < 5,
        );
        if (!other) continue;
        let hits = 0;
        for (let j = x; j <= other[0]; j++)
          if ([0, 1, -1, 2, -2].some((k) => a[((y + k) * w + j) * 4] < 115))
            hits++;
        if (hits > (other[0] - x) * 0.8) {
          candidate = len;
          break;
        }
      }
      $("imgQuality").textContent += candidate
        ? " 疑似校准脉冲高度 " + candidate + " px，需人工核对。"
        : " 未发现明确校准脉冲。";
      const ranges = [];
      ink.forEach((v, i) => {
        if (v > w * 0.02) {
          if (!ranges.length || i - ranges.at(-1)[1] > h * 0.025)
            ranges.push([i, i]);
          ranges.at(-1)[1] = i;
        }
      });
      $("regions").replaceChildren();
      for (const [y, b] of ranges.filter(([a, b]) => b - a > 10).slice(0, 12)) {
        const btn = node(
          "button",
          "",
          "候选行 " + ($("regions").childElementCount + 1),
        );
        btn.onclick = () => {
          if (modified) {
            $("imgQuality").textContent =
              "请先应用图像变换，再选择原图对应行。";
            return;
          }
          const ratio = src.height / h;
          Intake.region(
            Math.max(0, Math.round((y - 4) * ratio)),
            Math.floor(Math.min(h - y, b - y + 9) * ratio),
          );
        };
        $("regions").append(btn);
      }
    }
    const pt = (e) => [
      Math.max(
        0,
        Math.min(cv.width - 1, (e.offsetX * cv.width) / cv.clientWidth),
      ),
      Math.max(
        0,
        Math.min(cv.height - 1, (e.offsetY * cv.height) / cv.clientHeight),
      ),
    ];
    cv.onpointerdown = (e) => {
      const [x, y] = pt(e),
        ds = [
          ...pts.map(([a, b]) => Math.hypot(a - x, b - y)),
          ...lines.map((a) => Math.abs(x - a)),
        ];
      drag = ds.indexOf(Math.min(...ds));
      cv.setPointerCapture(e.pointerId);
    };
    cv.onpointermove = (e) => {
      if (drag == null) return;
      const p = pt(e);
      if (drag < 4) pts[drag] = p;
      else lines[drag - 4] = p[0];
      draw();
    };
    cv.onpointerup = cv.onpointercancel = () => (drag = null);
    function replace(copy) {
      modified = true;
      $("regions").replaceChildren();
      src = copy;
      cv.width = copy.width;
      cv.height = copy.height;
      resetPoints();
    }
    function rotate(theta, swap) {
      const work = document.createElement("canvas");
      work.width = swap ? cv.height : cv.width;
      work.height = swap ? cv.width : cv.height;
      const g = work.getContext("2d");
      g.fillStyle = "white";
      g.fillRect(0, 0, work.width, work.height);
      g.translate(work.width / 2, work.height / 2);
      g.rotate(theta);
      g.drawImage(src, -cv.width / 2, -cv.height / 2, cv.width, cv.height);
      replace(work);
    }
    $("rotate").onclick = () => rotate(Math.PI / 2, true);
    $("deskew").onclick = () => {
      clean();
      const w = cv.width,
        h = cv.height,
        a = ctx.getImageData(0, 0, w, h).data,
        p = [];
      for (let y = 0; y < h; y += 2)
        for (let x = 0; x < w; x += 3)
          if (a[4 * (x + w * y)] < 125) p.push([x, y]);
      let top = 0,
        best = 0;
      for (let i = -24; i <= 24; i++) {
        const bins = new Uint32Array(h + w),
          s = Math.tan((i * Math.PI) / 720);
        for (const [x, y] of p) bins[Math.floor(y + s * x + w / 2)]++;
        const score = bins.reduce((a, v) => a + v * v, 0);
        if (score > top) {
          best = i;
          top = score;
        }
      }
      rotate((best * Math.PI) / 720, false);
    };
    $("autoCorners").onclick = () => {
      clean();
      const w = cv.width,
        h = cv.height,
        a = ctx.getImageData(0, 0, w, h).data,
        ext = [Infinity, Infinity, Infinity, Infinity];
      for (let y = 0; y < h; y += 3)
        for (let x = 0; x < w; x += 3) {
          const t = (y * w + x) * 4;
          if (Math.min(...a.subarray(t, t + 3)) < 195) continue;
          [x + y, y - x, -x - y, x - y].forEach((s, i) => {
            if (s < ext[i]) {
              ext[i] = s;
              pts[i] = [x, y];
            }
          });
        }
      draw();
    };
    $("degrid").onclick = () => {
      clean();
      const a = ctx.getImageData(0, 0, cv.width, cv.height);
      for (let i = 0; i < a.data.length; i += 4)
        if (a.data[i] > a.data[i + 1] + 12)
          a.data[i] = a.data[i + 1] = a.data[i + 2] = 255;
      ctx.putImageData(a, 0, 0);
      commit();
    };
    function commit() {
      const c = document.createElement("canvas");
      c.width = cv.width;
      c.height = cv.height;
      c.getContext("2d").drawImage(cv, 0, 0);
      replace(c);
    }
    $("warp").onclick = () => {
      clean();
      const w = cv.width,
        h = cv.height,
        srcData = ctx.getImageData(0, 0, w, h).data,
        dst = ctx.createImageData(w, h);
      const [[a, b], [c, d], [e, f], [g, j]] = pts,
        dx = c - e,
        dy = d - f,
        ex = g - e,
        ey = j - f,
        sx = a - c + e - g,
        sy = b - d + f - j,
        det = dx * ey - ex * dy;
      if (Math.abs(det) < 100) {
        draw();
        $("imgQuality").textContent = "角点过近，请重新拖动。";
        return;
      }
      const u = (sx * ey - ex * sy) / det,
        v = (dx * sy - sx * dy) / det;
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const i = x / w,
            k = y / h,
            z = u * i + v * k + 1,
            X = Math.round(((c - a + u * c) * i + (g - a + v * g) * k + a) / z),
            Y = Math.round(((d - b + u * d) * i + (j - b + v * j) * k + b) / z);
          if (X >= 0 && Y >= 0 && X < w && Y < h)
            dst.data.set(
              srcData.subarray((Y * w + X) * 4, (Y * w + X) * 4 + 4),
              (y * w + x) * 4,
            );
        }
      ctx.putImageData(dst, 0, 0);
      commit();
    };
    $("applyPhoto").onclick = () => {
      if (confirm("使用预览替换当前分析影像，并清空原有测量及标记？"))
        Intake.scan(src);
    };
    $("useScale").onclick = () => {
      const pixels = Math.abs(lines[1] - lines[0]),
        mm = +$("gridMM").value,
        w = Intake.width();
      if (
        modified ||
        !w ||
        pixels < 15 ||
        mm <= 0 ||
        src.width !== img.width ||
        $("autoTiming").hidden
      ) {
        $("imgQuality").textContent =
          "需在原图识别出蓝框后使用双线校准。变换后请先应用，或手工框选并填写时长。";
        return;
      }
      const sec =
        ((mm / +$("gridSpeed").value) * w * cv.width) / img.width / pixels;
      $("timeValue").value = sec.toFixed(3);
      $("timeApply").click();
      $("imgQuality").textContent =
        "估算时长 " + sec.toFixed(3) + " s。" + $("timeHelp").textContent;
    };
    $("stopOCR").onclick = () => {
      stopOCR();
      $("ocrResult").textContent = "已停止";
    };
    $("runOCR").onclick = async () => {
      stopOCR();
      const token = epoch;
      const out = $("ocrResult");
      out.textContent = "正在本机识别英文与数字…";
      try {
        await PulseAssets.script("vendor/ocr.js");
        if (token !== epoch) return;
        const data = new Uint8Array(
          await (
            await new Promise((resolve) => src.toBlob(resolve, "image/png"))
          ).arrayBuffer(),
        );
        if (token !== epoch) return;
        const url = URL.createObjectURL(
          new Blob([OcrWorkerCode], { type: "text/javascript" }),
        );
        worker = new Worker(url);
        URL.revokeObjectURL(url);
        worker.onerror = () => {
          out.textContent = "文字识别不可用，请手动核对。";
          stopOCR();
        };
        worker.onmessage = (e) => {
          if (token !== epoch) return;
          stopOCR();
          const t = e.data.text || "",
            values = PaperScan.readings(t),
            speed = t.match(/\b(25|50)\s*mm\s*\/\s*s/i),
            gain = t.match(/\b(5|10|20)\s*mm\s*\/\s*mv/i),
            leads = t.match(/\b(?:I{1,3}|aV[RLF]|V[1-6])\b/gi);
          if (speed) $("gridSpeed").value = speed[1];
          Intake.fill(values);
          out.textContent =
            (e.data.error ? "识别失败。" : "OCR 候选 · ") +
            "纸速 " +
            (speed?.[1] || "未知") +
            "，增益 " +
            (gain?.[1] || "未知") +
            "，导联 " +
            ([...new Set(leads)].join(" ") || "未知") +
            "，读数 " +
            values.filter((v) => v != null).length +
            " 项。请逐项核对。";
        };
        worker.postMessage(data, [data.buffer]);
      } catch {
        out.textContent = "本机识别资源不可用。";
        stopOCR();
      }
    };
    base();
    host.rebuild = () => {
      stopOCR();
      base();
    };
  }
  return { init, reset, progress, picture, instruments, readMedical, stopOCR };
})();
