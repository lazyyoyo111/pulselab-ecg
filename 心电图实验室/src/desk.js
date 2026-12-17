"use strict";
globalThis.Desk = (() => {
  const $ = (id) => document.getElementById(id),
    one = (s) => document.querySelector(s);
  const names = {
    learn: "首页",
    heart: "3D 心脏",
    quiz: "阅图挑战",
    atlas: "病例图谱",
    ai: "单拍解释",
    "ai?study=folds": "跨记录验证",
    review: "错误分析",
    deep: "深度学习",
    lab: "波形工作台",
    import: "导入分析",
    noise: "噪声实验",
    research: "研究分析",
    report: "验证报告",
  };
  const eng = [
    "Home",
    "3D Heart",
    "Quiz",
    "Cases",
    "Beat classification",
    "Validation",
    "Error review",
    "Deep learning",
    "Workbench",
    "Import",
    "Noise",
    "Sensitivity",
    "Report",
  ];
  const en = Object.fromEntries(
    Object.keys(names).map((key, i) => [key, eng[i]]),
  );
  const node = (tag, cls, html) => {
    const n = document.createElement(tag);
    n.className = cls;
    n.innerHTML = html;
    return n;
  };
  const read = (key, fallback = []) => {
    try {
      return JSON.parse(localStorage.getItem("pulse3." + key)) ?? fallback;
    } catch {
      return fallback;
    }
  };
  function save(key, value) {
    try {
      localStorage.setItem("pulse3." + key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  }
  function toggle(key, value) {
    const a = read(key);
    save(
      key,
      a.includes(value)
        ? a.filter((x) => x !== value)
        : [value, ...a].slice(0, 300),
    );
  }
  const links = (ids) =>
    ids
      .map(
        (id) =>
          '<a href="#' + id + '" data-name="' + id + '">' + names[id] + "</a>",
      )
      .join("");
  const groups = [
    ["心电学习", "Learn", "heart", "quiz"],
    ["病例中心", "Cases", "atlas"],
    [
      "AI 实验室",
      "AI Lab",
      "ai",
      "ai?study=folds",
      "review",
      "deep",
      "noise",
      "research",
      "report",
    ],
    ["分析工具", "Tools", "lab", "import"],
  ];
  const nav = one(".top nav");
  nav.replaceChildren();
  nav.insertAdjacentHTML(
    "beforeend",
    '<a href="#learn" data-route="learn" data-name="learn">首页</a>',
  );
  for (const [zh, english, ...ids] of groups) {
    const d = node(
      "details",
      "menu",
      "<summary>" + zh + "</summary><div>" + links(ids) + "</div>",
    );
    d.firstChild.dataset.en = english;
    d.firstChild.dataset.zh = zh;
    for (const a of d.querySelectorAll("a"))
      if (!a.dataset.name.includes("?") && a.dataset.name !== "import")
        a.dataset.route = a.dataset.name;
    nav.append(d);
  }
  function closeMenus(except) {
    for (const el of nav.querySelectorAll("details[open]"))
      if (el !== except) el.open = false;
  }
  document.addEventListener("click", (e) =>
    closeMenus(e.target.closest("summary")?.parentNode),
  );
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeMenus();
  });
  const extras = node(
    "div",
    "toptools",
    '<button id="finder" aria-label="搜索、学习助手与实验记录">搜索</button><button id="prefs" aria-label="外观、投影与语言">设置</button>',
  );
  one(".top-inner").append(extras);
  extras.append(one(".top-link"));
  const dock = node(
    "div",
    "dock",
    links(["learn", "heart", "import", "atlas"]) +
      '<button id="more">更多</button>',
  );
  document.body.append(dock);
  const dlg = node(
    "dialog",
    "pd panel",
    '<div class="bar"><h2 id="p-title"></h2><button id="p-close">关闭 ×</button></div><div id="p-body"></div>',
  );
  document.body.append(dlg);
  $("p-close").onclick = () => dlg.close();
  const body = $("p-body"),
    open = (title) => {
      $("p-title").textContent = title;
      body.replaceChildren();
      if (!dlg.open) dlg.showModal();
      return body;
    };
  dlg.addEventListener("click", (e) => {
    if (e.target.closest("a")) dlg.close();
  });
  const theme = $("theme-choice").parentElement;
  const settings = node(
    "div",
    "stack",
    '<label>导航与学习提示 <select id="language"><option value="zh">中文</option><option value="en">English</option></select></label><label><input type="checkbox" id="projector"> 大字投影</label><label><input type="checkbox" id="teacher"> 教师演示 · 收起次要说明</label><p>工作台快捷键　空格播放，← → 平移，＋ − 缩放，M 测量，A 标记，F 全屏，R 复位，Ctrl + Z 撤销，Ctrl + Y 重做。</p><button id="purge">清除本机实验历史、收藏与复核</button>',
  );
  settings.prepend(theme);
  settings.hidden = true;
  document.body.append(settings);
  const lang = settings.querySelector("select#language");
  lang.value = read("lang", "zh");
  const english = () => lang.value === "en";
  function translate() {
    const titleMap = {
      "lab-title": "Waveform workbench",
      "atlas-title": "Case atlas",
      "report-title": "How well does the detector perform?",
      "heart-title": "Cardiac conduction",
      "intake-title": "Review an ECG",
      "noise-title": "How noise affects detection",
      "research-title": "Detection trade-offs",
      "worksheet-open": "Worksheet",
      "learning-reset": "Reset progress",
      "wave-download": "Export ECG",
      measure: "Calipers",
      undo: "Undo",
      redoMark: "Redo",
      fullscreen: "Full screen",
      showParams: "Settings",
      aRandom: "Random",
      pickECG: "Choose a file",
      runDemo: "Try a sample",
      manualRead: "Enter values",
      savePDF: "Export PDF",
      erase: "Clear",
      aiSave: "Export scores",
      resetFolds: "Reset",
      defaultAI: "Reset",
      "p-close": "Close ×",
    };
    for (const [id, text] of Object.entries(titleMap)) {
      const n = $(id);
      if (!n || n.children.length) continue;
      n.dataset.cn ??= n.textContent;
      n.textContent = english() ? text : n.dataset.cn;
    }
    document
      .querySelectorAll("[data-name]")
      .forEach(
        (n) => (n.textContent = (english() ? en : names)[n.dataset.name]),
      );
    nav
      .querySelectorAll("summary")
      .forEach(
        (s) => (s.textContent = english() ? s.dataset.en : s.dataset.zh),
      );
    $("finder").textContent = english() ? "Search" : "搜索";
    $("prefs").textContent = english() ? "Settings" : "设置";
    $("more").textContent = english() ? "More" : "更多";
    one(".top-link").lastChild.textContent = english()
      ? "Import"
      : "导入心电图";
    document
      .querySelectorAll(".view>p.lesson-intro")
      .forEach(
        (el) => (el.textContent = english() ? el.dataset.en : el.dataset.zh),
      );
  }
  lang.onchange = () => {
    save("lang", lang.value);
    translate();
  };
  $("prefs").onclick = () => {
    open("显示与操作 / Settings").append(settings);
    settings.hidden = false;
  };
  dlg.addEventListener("close", () => {
    if (body.contains(settings)) {
      settings.hidden = true;
      document.body.append(settings);
    }
  });
  for (const id of ["projector", "teacher"])
    settings.querySelector("#" + id).onchange = (e) =>
      document.body.classList.toggle(id, e.target.checked);
  settings.querySelector("#purge").onclick = () => {
    if (confirm("清除历史、收藏、答题与复核结果？")) {
      for (const k of ["log", "stars", "answers", "beats", "recent", "scores"])
        save(k, k === "answers" ? {} : []);
      location.reload();
    }
  };
  const hints = {
    heart: "Compare electrical activation and chamber volume.",
    lab: "Compare detected and reference beats.",
    atlas: "Inspect the same beat in different leads.",
    import: "Verify the signal, timing and units before export.",
    ai: "Study false positives and missed beats.",
    noise: "Compare the same signal under noise.",
    report: "Compare pooled and record-level results.",
    research: "Inspect the trade-off between false positives and misses.",
  };
  function finder() {
    open(english() ? "Find a tool" : "搜索与学习助手").innerHTML =
      '<input type="search" id="findkey" placeholder="输入功能、病例编号、术语或问题"><div id="findhits" class="pills"></div><p id="guide"></p><hr><div class="bar"><h3>最近实验</h3><button id="keep">记录当前条件</button></div><div id="history" class="stack"></div>';
    const kb = [
      [
        "心率|RR",
        "相邻 R 峰间隔为 t 秒时，瞬时心率约为 60/t。先在工作台量两点。",
        "lab",
      ],
      [
        "漏|误报|阈值",
        "先比较同一拍在三个模型下的分数，再调整阈值。降低阈值通常减少漏报，也可能增加误报。",
        "review",
      ],
      [
        "早搏|PVC|心室|QRS",
        "室性期前搏动可出现提前、宽大的波群。形态还受导联和噪声影响。",
        "heart",
      ],
      [
        "P 波|心房",
        "心房去极化形成 P 波。PR 间期还包括传导至心室的时间。",
        "heart",
      ],
      [
        "质量|干扰|噪声",
        "先检查导联接触和基线，再用配对噪声查看哪些心拍被遮盖。",
        "noise",
      ],
      [
        "图片|照片|导入|标尺",
        "选择一行清晰曲线，补充可靠时标并核对峰位置。",
        "import",
      ],
    ];
    function search() {
      const q = $("findkey").value.trim().toLowerCase(),
        hit = q && kb.find(([word]) => new RegExp(word, "i").test(q));
      const ids = Object.keys(names).filter((id) =>
        (id + names[id] + en[id]).toLowerCase().includes(q),
      );
      if (hit && !ids.includes(hit[2])) ids.push(hit[2]);
      $("findhits").innerHTML = links(ids);
      if (/^p?\d{1,5}$/i.test(q))
        $("findhits").innerHTML +=
          '<a href="#atlas?id=' +
          q.toUpperCase() +
          '">查找 ' +
          q.toUpperCase() +
          "</a>";
      const term = [...document.querySelectorAll("#glossary-terms dt")].find(
        (n) => q && n.textContent.toLowerCase().includes(q),
      );
      $("guide").textContent = hit
        ? hit[1]
        : term?.nextElementSibling?.textContent ||
          "本机知识库 · 可搜索心率、早搏、噪声、漏报或标尺。仅用于教学。";
      translate();
    }
    $("findkey").oninput = search;
    search();
    $("findkey").focus();
    history();
    $("keep").onclick = () => {
      const url = snapshot();
      if (!url) {
        $("guide").textContent = "仅可记录公开实验。导入内容不会写入历史。";
        return;
      }
      save(
        "log",
        [
          { url, date: new Date().toLocaleString(), desc: summary() },
          ...read("log"),
        ].slice(0, 30),
      );
      history();
    };
  }
  function history() {
    const list = $("history");
    list.replaceChildren();
    for (const item of read("log")) {
      if (!/^#[a-z]+[?a-z0-9_&=.%+-]*$/i.test(item.url)) continue;
      const a = document.createElement("a");
      a.href = item.url;
      a.textContent = item.date + "　" + item.desc;
      list.append(a);
    }
    if (!list.childElementCount) list.textContent = "还没有保存的实验。";
    const logs = read("log");
    if (logs.length >= 2) {
      const compare = node(
        "details",
        "",
        "<summary>比较两次实验</summary><div class='spread'></div>",
      );
      list.prepend(compare);
      for (let i = 0; i < 2; i++) {
        const col = node(
            "div",
            "stack",
            "<select aria-label='实验记录'></select><p></p><small></small>",
          ),
          sel = col.firstChild;
        logs.forEach((row, j) => sel.add(new Option(row.date, j)));
        sel.selectedIndex = i;
        sel.onchange = () => {
          const log = logs[sel.selectedIndex];
          col.children[1].textContent = log.desc;
          col.children[2].textContent = log.url;
        };
        sel.onchange();
        compare.lastChild.append(col);
      }
    }
  }
  $("more").onclick = $("finder").onclick = finder;
  let ctx;
  const title = {
    review: "模型为什么会认错？",
    quiz: "你能认出这一拍吗？",
    deep: "模型换到新数据上，还准吗？",
  };
  for (const id in title) {
    const v = node(
      "section",
      "view",
      '<div class="page-head"><div><p class="eyebrow">PulseLab　/　' +
        names[id] +
        '</p><h1 tabindex="-1">' +
        title[id] +
        '</h1></div></div><div class="stack pd" id="' +
        id +
        'Content"></div>',
    );
    v.id = "view-" + id;
    v.hidden = true;
    $("view-report").after(v);
  }
  const path = $("learning-path");
  path.before(
    node(
      "div",
      "quick",
      '<a href="#parts"><small>01　/　认识心脏</small><b>从一拍学起　↗</b><span>电传导与波形</span></a><a href="#atlas"><small>02　/　观察病例</small><b>对比十二导联　↗</b><span>342 条公开记录</span></a><a href="#review?id=203"><small>03　/　验证模型</small><b>追踪 AI 误报　↗</b><span>3 个模型 · 5 折验证</span></a>',
    ),
  );
  path
    .querySelector(":scope > .row:last-child")
    .replaceChildren(
      $("learning-next"),
      node("span", "pills", links(["quiz", "deep"])),
    );
  path.after(
    node(
      "div",
      "bar pd today",
      '<a href="#quiz?daily=1">今日病例挑战 ↗</a><a href="#review?id=223">推荐实验 · 223 的漏报</a><button id="recent">实验历史</button>',
    ),
  );
  $("recent").onclick = finder;
  const ai = one(".study-switch");
  ai.after(node("div", "pills pd subnav", links(["review", "deep", "quiz"])));
  function snapshot() {
    const s = ctx.state;
    if (s.view === "import" || (s.view === "lab" && s.example === "import"))
      return "";
    if (s.view === "lab")
      return (
        "#lab?" +
        new URLSearchParams({
          clip: s.example,
          method: s.method,
          tendency: s.sensitivity,
          tolerance: s.tolerance,
          refractory: s.refractory,
          at: (s.cursor ?? s.start * ctx.active().fs) / ctx.active().fs,
          lead: s.lead,
          span: s.span,
        })
      );
    if (s.view === "research")
      return $("research-share").value.split("#")[1]
        ? "#" + $("research-share").value.split("#")[1]
        : "#research";
    if (s.view === "deep")
      return (
        "#deep?model=" +
        $("netPick").value +
        "&fn=" +
        $("fnCost").value +
        "&fp=" +
        $("fpCost").value
      );
    if (s.view === "noise")
      return (
        "#noise?record=" +
        s.noise +
        "&method=" +
        s.noiseMethod +
        "&sensitivity=" +
        ($("noise-sensitivity").value === "preset"
          ? $("noise-sensitivity").dataset.actual || "50"
          : $("noise-sensitivity").value)
      );
    if (s.view === "ai")
      return $("foldStudy").hidden
        ? "#ai?cut=" +
            $("cut").value +
            "&mode=" +
            $("feature").selectedIndex +
            "&cohort=" +
            $("cohort").selectedIndex
        : "#ai?study=folds&id=" +
            $("foldRecord").value +
            "&cut=" +
            $("foldCut").value +
            "&model=" +
            $("errorModel").selectedIndex;
    if (s.view === "review") return Diagnostics.url();
    if (s.view === "atlas")
      return (
        "#atlas?id=" +
        (one(".atlas-record[aria-pressed=true]")?.dataset.atlasRecord || "")
      );
    return "#" + s.view;
  }
  function summary() {
    const v = ctx.state.view;
    const sel = {
      review: "#reviewSummary",
      lab: "#lab-plain",
      ai: $("foldStudy").hidden ? "#comparison" : "#foldCaption",
      deep: "#deepSummary",
      noise: "#noise-case-title",
      report: "#report-rows",
      research: "#research-table",
    };
    return (
      names[v] +
      "　" +
      (one(sel[v] || "#learning-progress")?.innerText || "").slice(0, 180)
    );
  }
  function tools() {
    open("公开实验记录").innerHTML =
      '<p id="resultBrief"></p><input id="shareURL" readonly aria-label="实验链接"><div class="bar"><button id="copyLink">复制链接</button><button id="addLog">保存条件</button><button id="studyPrint">打印 / 保存 PDF</button></div><p>离线分享时，请把 # 及其后的内容附到接收方的 index.html 地址后。打印前请检查内容。</p>';
    const url = snapshot();
    if (!url) {
      body.textContent = "本地数据仅在当前会话中使用。";
      return;
    }
    $("shareURL").value = (location.protocol === "file:" ? "index.html" : location.origin + location.pathname) + url;
    $("resultBrief").textContent = summary();
    $("copyLink").onclick = async () => {
      try {
        await navigator.clipboard.writeText($("shareURL").value);
        $("copyLink").textContent = "已复制";
      } catch {
        $("shareURL").select();
      }
    };
    $("addLog").onclick = () => {
      const ok = save(
        "log",
        [
          { url, date: new Date().toLocaleString(), desc: summary() },
          ...read("log"),
        ].slice(0, 30),
      );
      $("addLog").textContent = ok ? "已保存" : "存储不可用";
    };
    $("studyPrint").onclick = () => {
      dlg.close();
      const page = $("view-" + ctx.state.view);
      const note = node("div", "printnote", "");
      note.textContent =
        "PulseLab 3.0　" +
        new Date().toLocaleString() +
        "　" +
        url +
        "　" +
        summary() +
        "。公开样本教学实验，不作临床判断。";
      page.prepend(note);
      document.body.classList.add("experimentPrint");
      window.print();
      note.remove();
      document.body.classList.remove("experimentPrint");
    };
  }
  function connect(api) {
    ctx = api;
    for (const id of Object.keys(names).filter(
      (i) => !i.includes("?") && i !== "learn",
    )) {
      const view = $("view-" + id),
        intro = view.querySelector(":scope>p");
      if (hints[id] && intro) {
        intro.classList.add("lesson-intro");
        intro.dataset.zh = intro.textContent;
        intro.dataset.en = hints[id];
      }
      if (!["quiz", "heart", "import"].includes(id)) {
        const b = node(
          "button",
          "action secondary small saveStudy",
          "记录与分享",
        );
        b.onclick = tools;
        view.querySelector(".page-head")?.append(b);
      }
    }
    translate();
  }
  function route(id, query) {
    const p = new URLSearchParams(query);
    for (const a of dock.querySelectorAll("a"))
      a.classList.toggle("active", a.dataset.name === id);
    if (title[id]) Diagnostics.open(id, p);
    if (id === "deep" && p.has("model")) {
      $("netPick").selectedIndex =
        Number(p.get("model")) >= 0 && Number(p.get("model")) < 3
          ? Math.floor(+p.get("model"))
          : 2;
      $("netPick").onchange();
      for (const [key, el] of [
        ["fn", "fnCost"],
        ["fp", "fpCost"],
      ])
        if (p.has(key) && +p.get(key) >= 0 && +p.get(key) <= 100)
          $(el).value = p.get(key);
      $("fnCost").oninput();
    }
    if (id === "lab") Instruments.bind(ctx, p);
    if (id === "ai" && p.has("cut")) {
      const folds = p.get("study") === "folds";
      if (folds) {
        $("foldRecord").value = p.get("id") || "";
        $("errorModel").selectedIndex = Math.min(
          2,
          Math.max(0, Number(p.get("model")) || 0),
        );
      } else
        for (const [key, el] of [
          ["mode", "feature"],
          ["cohort", "cohort"],
        ])
          $(el).selectedIndex = Math.min(
            $(el).length - 1,
            Math.max(0, Number(p.get(key)) || 0),
          );
      const range = $(folds ? "foldCut" : "cut");
      range.value = p.get("cut");
      range.dispatchEvent(new Event("input"));
    }
    if (id === "heart")
      PulseAssets.script("src/rhythms.js").then(() => Rhythms.show(p));
    if (id === "import") Files.init();
    translate();
  }
  return { route, connect, read, save, toggle, open, node, links };
})();
