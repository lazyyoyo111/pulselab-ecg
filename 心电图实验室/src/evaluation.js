(function (root) {
  "use strict";
  const $ = id => document.getElementById(id);
  const pct = value => Number.isFinite(value) ? (value * 100).toFixed(2) + "%" : "—";
  const interval = values => values ? values.map(pct).join(" 至 ") : "—";

  function table(target, caption, headers, rows) {
    const node = document.createElement("table");
    node.createCaption().textContent = caption;
    const head = node.createTHead().insertRow();
    for (const label of headers) {
      const th = document.createElement("th");
      th.scope = "col";
      th.textContent = label;
      head.append(th);
    }
    const body = node.createTBody();
    for (const row of rows) {
      const tr = body.insertRow();
      for (const value of row) tr.insertCell().textContent = value;
    }
    target.replaceChildren(node);
  }

  function comparison(target, names, series, ids, withCI = true) {
    const summaries = series.map(PulseStats.summarize);
    const uncertainty = withCI ? PulseStats.bootstrap(series, ids) : null;
    const rows = summaries.flatMap((summary, i) => [["pooled","按拍合并"],["macro","记录宏平均"]].map(([key,label]) => [
      names[i], label, ...["precision","recall","f1"].map(metric => {
        const value = pct(summary[key][metric]);
        const bounds = uncertainty?.models[i][key][metric];
        return bounds ? value + "（" + interval(bounds) + "）" : value;
      }),
    ]));
    table(target,"定义有效的记录参与相应指标的宏平均。括号内为 95% 区间。",
      ["算法","汇总口径","精确率","召回率","F1"], rows);
    return { summaries, uncertainty };
  }

  function plot(canvas, points, xLabel, yLabel, calibration) {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const r = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * r);
    canvas.height = Math.round(h * r);
    const c = canvas.getContext("2d");
    c.scale(r,r);
    const x = value => 44 + value * (w - 59), y = value => h - 41 - value * (h - 61);
    c.fillStyle = "#fffefa";
    c.fillRect(0,0,w,h);
    c.font = "11px system-ui";
    for (const tick of [0,.25,.5,.75,1]) {
      c.strokeStyle = "#dae2ed";
      c.beginPath();c.moveTo(x(0),y(tick));c.lineTo(x(1),y(tick));c.stroke();
      c.fillStyle = "#33445a";
      c.fillText(tick.toFixed(2),9,y(tick)+4);
      c.fillText(tick.toFixed(2),x(tick)-10,h-25);
    }
    c.fillText(xLabel,w/2-24,h-9);
    c.fillText(yLabel,44,13);
    if (calibration) {
      c.setLineDash([4,4]);c.strokeStyle="#64748b";c.beginPath();
      c.moveTo(x(0),y(0));c.lineTo(x(1),y(1));c.stroke();c.setLineDash([]);
    }
    c.strokeStyle="#1d60bf";c.lineWidth=2;c.beginPath();
    points.forEach(([a,b],i)=>i?c.lineTo(x(a),y(b)):c.moveTo(x(a),y(b)));
    c.stroke();
    if(calibration) for(const [a,b] of points){
      c.fillStyle="#1d60bf";c.beginPath();c.arc(x(a),y(b),4,0,Math.PI*2);c.fill();
    }
  }

  let scores, scoreKey;
  function calibration(records, model) {
    const key = records.map(row=>row.id).join(",") + "/" + model;
    if (key !== scoreKey) {
      scores = PulseStats.scoring(records.flatMap(row=>row.scores), model + 2);
      scoreKey = key;
      $("fold-score-summary").textContent = "PR-AUC（平均精确率） " + pct(scores.ap) +
        " · Brier " + scores.brier?.toFixed(4) + " · ECE " + pct(scores.ece) + "（10 个等宽箱）";
      table($("calibration-table"),"校准分箱数据",["分数区间","样本数","平均分数","实际 V 比例"],
        scores.calibration.map((bin,i)=>[(i/10).toFixed(1)+"–"+((i+1)/10).toFixed(1),bin.n,pct(bin.predicted),pct(bin.observed)]));
    }
    if ($("fold-score-detail").open) {
      plot($("pr-plot"),scores.precisionRecall.map(row=>[row.recall,row.precision]),"召回率","精确率",false);
      plot($("calibration-plot"),scores.calibration.filter(bin=>bin.n).map(bin=>[bin.predicted,bin.observed]),
        "模型均分","实际 V 比例",true);
    }
  }

  root.PulseEvaluation = { comparison, table, calibration, pct, interval };
})(globalThis);
