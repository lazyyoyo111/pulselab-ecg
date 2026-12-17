(function (root) {
  "use strict";

  const plots = new WeakMap();
  const waveLayers = new WeakMap();
  const green = "#307e69";
  const orange = "#bb6848";
  const lilac = "#8063a4";

  function surface(canvas) {
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return null;
    const r = Math.min(2, root.devicePixelRatio || 1);
    const w = Math.round(width * r);
    const h = Math.round(height * r);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(r, 0, 0, r, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.lineWidth = 1;
    return { ctx, width, height };
  }

  function line(ctx, x1, y1, x2, y2) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  function viewport(signal, fs, start, duration, left, right, top, bottom, fixed) {
    const first = Math.max(0, Math.round(start * fs));
    const last = Math.min(signal.length - 1, Math.round((start + duration) * fs));
    let min = Infinity;
    let max = -Infinity;
    for (let i = first; i <= last; i++) {
      min = Math.min(min, signal[i]);
      max = Math.max(max, signal[i]);
    }
    const room = Math.max((max - min) * 0.08, 0.015);
    [min, max] = fixed || [min - room, max + room];
    const x = sample => left + (sample - first) / Math.max(1, last - first) * (right - left);
    const y = value => bottom - (value - min) / (max - min) * (bottom - top);
    return { left, right, top, bottom, first, last, min, max, x, y };
  }

  function trace(ctx, v, signal, color, thickness) {
    const step = Math.max(1, Math.floor((v.last - v.first) / (v.right - v.left)));
    ctx.save();
    ctx.beginPath();
    ctx.rect(v.left, v.top - 1, v.right - v.left + 1, v.bottom - v.top + 2);
    ctx.clip();
    ctx.beginPath();
    ctx.moveTo(v.x(v.first), v.y(signal[v.first]));
    for (let i = v.first + 1; i <= v.last; i += step) {
      let low = i;
      let high = i;
      for (let j = i + 1; j < i + step && j <= v.last; j++) {
        if (signal[j] < signal[low]) low = j;
        if (signal[j] > signal[high]) high = j;
      }
      const a = Math.min(low, high);
      const b = Math.max(low, high);
      ctx.lineTo(v.x(a), v.y(signal[a]));
      if (b !== a) ctx.lineTo(v.x(b), v.y(signal[b]));
    }
    ctx.lineWidth = thickness;
    ctx.lineJoin = "round";
    ctx.strokeStyle = color;
    ctx.stroke();
    ctx.restore();
  }

  function axisStep(range) {
    const order = 10 ** Math.floor(Math.log10(range / 4));
    const ideal = range / 4 / order;
    return order * (ideal < 2 ? 1 : ideal < 5 ? 2 : 5);
  }

  function band(ctx, v, x, label, color, bottom) {
    if (x < v.left || x > v.right) return;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    line(ctx, x, v.top + 12, x, v.bottom - 3);
    ctx.fillStyle = color;
    ctx.beginPath();
    const y = bottom ? v.bottom - 3 : v.top + 12;
    ctx.arc(x, y, 3, 0, Math.PI * 2);
    ctx.fill();
    if (label) {
      ctx.font = '600 10.5px "Microsoft YaHei UI", system-ui, sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillText(label, x, v.top + 11);
    }
  }

  function wave(canvas, options) {
    const dimensions = surface(canvas);
    if (!dimensions) return;
    const { ctx, width, height } = dimensions;
    const { signal, fs, start, duration, fixed, ref = [], detections = [], manual = [], measure = [], cursor, energy = false, paper = false, sweep = 25, gain = 10, matches = [], threshold = null } = options;
    const key = [fs, start, duration, width, height, canvas.width, canvas.height, document.documentElement.dataset.theme, energy, paper, sweep, gain, threshold, ...(fixed || [])].join("/");
    let layer = waveLayers.get(canvas);
    if (!layer || layer.key !== key || layer.signal !== signal) {
      const background = layer?.background || document.createElement("canvas");
      if (background.width !== canvas.width) background.width = canvas.width;
      if (background.height !== canvas.height) background.height = canvas.height;
      const ctx = background.getContext("2d");
      ctx.setTransform(Math.min(root.devicePixelRatio || 1, 2), 0, 0, Math.min(root.devicePixelRatio || 1, 2), 0, 0);
      const v = viewport(signal, fs, start, duration, 42, width - 12, 12, height - 28, fixed);
      const theme = getComputedStyle(canvas);
      const color = property => theme.getPropertyValue("--wave-" + property).trim();
      ctx.fillStyle = color(energy ? "energy" : "background");
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = color("axis");
      ctx.font = '11px "Microsoft YaHei UI", system-ui, sans-serif';
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      const dy = axisStep(v.max - v.min)*Math.max(1,Math.ceil(115/(height-38)));
      for (let value = Math.ceil(v.min / dy) * dy; value <= v.max; value += dy) {
        ctx.strokeStyle = color("grid");
        line(ctx, v.left, v.y(value), v.right, v.y(value));
        const decimals = energy ? 3 : 2;
        ctx.fillText(value.toFixed(decimals), v.left - 5, v.y(value));
      }
      ctx.textAlign = "center";
      const dt = duration <= 3 ? 0.5 : duration <= 7 ? 1 : duration <= 13 ? 2 : duration <= 40 ? 6 : 15;
      const finish = v.last / fs;
      for (let value = Math.ceil(start / dt) * dt; value <= finish + 1e-6; value += dt) {
        const x = v.x(value * fs);
        ctx.strokeStyle = color("grid");
        line(ctx, x, v.top, x, v.bottom);
        if (x < v.right - 3) ctx.fillText(value.toFixed(dt === 0.5 ? 1 : 0) + "s", x, v.bottom + 13);
      }
      if (paper && !energy) {
        const secondsPerBox = 5 / sweep;
        const mvPerBox = 5 / gain;
        ctx.strokeStyle = "#d9858970";
        for (let t = Math.ceil(start / secondsPerBox) * secondsPerBox; t <= finish; t += secondsPerBox) {
          const x = v.x(t * fs);
          line(ctx, x, v.top, x, v.bottom);
        }
        for (let mv = Math.ceil(v.min / mvPerBox) * mvPerBox; mv <= v.max; mv += mvPerBox) {
          line(ctx, v.left, v.y(mv), v.right, v.y(mv));
        }
        if (v.max - v.min >= 1 && duration >= secondsPerBox * 3) {
          const x = v.left + 5, y = v.y(v.min + .08 * (v.max - v.min));
          const peak = y - Math.abs(v.y(1) - v.y(0));
          const pulseWidth = Math.min(v.right - x - 4, Math.max(3, v.x(v.first + .2 * fs) - v.left));
          if (peak >= v.top) {
            ctx.strokeStyle = "#6b3c4a";
            ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+4,y);ctx.lineTo(x+4,peak);
            ctx.lineTo(x+pulseWidth+4,peak);ctx.lineTo(x+pulseWidth+4,y);ctx.lineTo(x+pulseWidth+8,y);ctx.stroke();
          }
        }
      }
      trace(ctx, v, signal, color("trace"), 1.65);
      if (threshold !== null && threshold >= v.min && threshold <= v.max) {
        ctx.strokeStyle = "#c96e57";ctx.setLineDash([5,4]);
        line(ctx,v.left,v.y(threshold),v.right,v.y(threshold));ctx.setLineDash([]);
      }
      layer = { key, signal, background, v };
      waveLayers.set(canvas, layer);
    }
    const { v } = layer;
    plots.set(canvas, v);
    ctx.drawImage(layer.background, 0, 0, width, height);
    const visible = sample => sample >= v.first && sample <= v.last;
    const span = v.last - v.first;
    for (const item of ref.filter(item => visible(item.sample))) band(ctx, v, v.x(item.sample), span < fs * 9 ? item.symbol : "", "#549484", false);
    ctx.setLineDash([3, 4]);
    for (const sample of detections.filter(visible)) band(ctx, v, v.x(sample), "", "#c37b5e", true);
    ctx.setLineDash([]);
    for (const sample of manual.filter(visible)) band(ctx, v, v.x(sample), "", lilac, true);
    ctx.strokeStyle = "#695578";
    for (const row of matches) {
      if (!visible(row.sample) || !visible(row.detected)) continue;
      line(ctx, v.x(row.sample), v.top + 12, v.x(row.detected), v.bottom - 3);
    }
    if (measure.length === 2) {
      const [a, b] = measure.map(v.x).sort((a, b) => a - b);
      const from = Math.max(v.left, a), to = Math.min(v.right, b);
      if (to > from) {
        ctx.fillStyle = "#9774b32b";
        ctx.fillRect(from, v.top, to - from, v.bottom - v.top);
      }
    }
    measure.forEach((sample, i) => {
      if (visible(sample)) band(ctx, v, v.x(sample), i ? "B" : "A", "#705390", true);
    });
    if (Number.isFinite(cursor) && visible(cursor)) {
      ctx.strokeStyle = "#514768";
      ctx.setLineDash([3, 3]);
      line(ctx, v.x(cursor), v.top, v.x(cursor), v.bottom);
      ctx.setLineDash([]);
    }
  }

  function pointer(canvas, clientX) {
    const v = plots.get(canvas);
    if (!v) return null;
    const x = clientX - canvas.getBoundingClientRect().left;
    return Math.round(v.first + Math.max(0, Math.min(1, (x - v.left) / (v.right - v.left))) * (v.last - v.first));
  }

  function tutorial(canvas, record, beat, dark, selected) {
    const dimensions = surface(canvas);
    if (!dimensions) return;
    const { ctx, width, height } = dimensions;
    const signal = record.leads[0];
    const { fs } = record;
    const left = 14;
    const right = width - 14;
    const top = 16;
    const bottom = height - 24;
    const v = viewport(signal, fs, beat / fs - 0.31, 0.80, left, right, top, bottom, [-0.68, 1.06]);
    if (!dark) {
      ctx.fillStyle = "#f8f9ef";
      ctx.beginPath();
      ctx.roundRect(0, 0, width, height, 8);
      ctx.fill();
    }
    for (let i = left; i <= right; i += Math.max(17, (right - left) / 24)) {
      ctx.strokeStyle = dark ? "#c8eee322" : "#e4eddd";
      line(ctx, i, top, i, bottom);
    }
    for (let i = top; i <= bottom; i += (bottom - top) / 8) {
      ctx.strokeStyle = dark ? "#c8eee326" : "#e4eddd";
      line(ctx, left, i, right, i);
    }
    const anchors = dark ? ["P", "QRS", "T"] : ["A", "B", "C"];
    const deltas = [-0.16, 0, 0.355];
    const colors = dark ? ["#a8dacc", "#69dfff", "#efb394"] : ["#4c8272", "#548052", "#a36142"];
    for (const [i, label] of anchors.entries()) {
      const x = v.x(beat + deltas[i] * fs);
      const active = label === selected;
      ctx.fillStyle = dark ? active ? "#4cb3ff40" : "#e5f4dc10" : active ? "#d4e8cc" : "#eef2e7";
      const area = Math.max(24, (right - left) * (i === 1 ? 0.12 : 0.095));
      ctx.fillRect(x - area / 2, top, area, bottom - top);
      ctx.strokeStyle = active ? colors[i] : dark ? "#c7e8d960" : "#7b9f8780";
      ctx.setLineDash([3, 4]);
      line(ctx, x, top + 4, x, bottom);
      ctx.setLineDash([]);
      ctx.fillStyle = colors[i];
      ctx.textBaseline = "middle";
      ctx.textAlign = "center";
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.fillText(label, x, height - 11);
    }
    trace(ctx, v, signal, dark ? "#6aebff" : "#276552", dark ? 2.5 : 1.9);
  }

  function previewNoise(canvas, clean, noisy) {
    const dimensions = surface(canvas);
    if (!dimensions) return;
    const { ctx, width, height } = dimensions;
    ctx.fillStyle = "#f0f4eb";
    ctx.beginPath();
    ctx.roundRect(0, 0, width, height, 8);
    ctx.fill();
    const samples = [clean, noisy].flatMap(record => [...record.leads[0].subarray(0, 4 * record.fs + 1)]);
    const min = Math.min(...samples);
    const max = Math.max(...samples);
    const margin = (max - min) * 0.1 || 0.2;
    const slices = [[clean, 2, "#2f7c65", "原始"], [noisy, height / 2, "#be7251", "加噪"]];
    slices.forEach(([record, top, color, label]) => {
      const v = viewport(record.leads[0], record.fs, 0, 4, 36, width - 9, top + 3, top + height / 2 - 5, [min - margin, max + margin]);
    ctx.font = '11px "Microsoft YaHei UI", system-ui, sans-serif';
      ctx.fillStyle = color;
      ctx.textBaseline = "middle";
      ctx.fillText(label, 5, top + height / 4);
      ctx.strokeStyle = "#dfe8d9";
      line(ctx, v.left, v.y((max + min) / 2), v.right, v.y((max + min) / 2));
      trace(ctx, v, record.leads[0], color, 1.5);
    });
  }

  function rr(canvas, intervals, fs, duration, start) {
    const dimensions = surface(canvas);
    if (!dimensions) return;
    const { ctx, width, height } = dimensions;
    const left = 37;
    const right = width - 13;
    const top = 12;
    const bottom = height - 25;
    const min = Math.max(0, Math.floor(Math.min(60, ...intervals.map(item => item.bpm)) / 20) * 20);
    const max = Math.ceil(Math.max(100, ...intervals.map(item => item.bpm)) / 20) * 20;
    const x = time => left + time / duration * (right - left);
    const y = value => bottom - (value - min) / (max - min) * (bottom - top);
    ctx.font = '11px "Microsoft YaHei UI", system-ui, sans-serif';
    ctx.fillStyle = "#5a685d";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.strokeStyle = "#e8ede3";
    for (let i = 0; i <= 4; i++) {
      const tick = min + (max - min) * i / 4;
      line(ctx, left, y(tick), right, y(tick));
      ctx.fillText(Math.round(tick), left - 5, y(tick));
    }
    ctx.fillStyle = "#dcebe0";
    ctx.fillRect(x(start), top, Math.max(1, x(start + 0.06) - x(start)), bottom - top);
    ctx.fillStyle = "#5a685d";
    ctx.textAlign = "center";
    for (let i = 0; i <= 4; i++) ctx.fillText(Math.round(i * duration / 4) + "s", x(i * duration / 4), bottom + 12);
    if (intervals.length < 1) return;
    ctx.beginPath();
    intervals.forEach((item, i) => {
      if (i === 0) ctx.moveTo(x(item.sample / fs), y(item.bpm));
      else ctx.lineTo(x(item.sample / fs), y(item.bpm));
    });
    ctx.strokeStyle = green;
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.fillStyle = green;
    for (const item of intervals) {
      ctx.beginPath();
      ctx.arc(x(item.sample / fs), y(item.bpm), 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function report(canvas, rows) {
    const dimensions = surface(canvas);
    if (!dimensions) return;
    const { ctx, width, height } = dimensions;
    const left = 38;
    const right = width - 9;
    const top = 12;
    const bottom = height - 27;
    const step = (right - left) / 5;
    const x = i => left + (i + 0.5) * step;
    const y = value => bottom - value * (bottom - top);
    ctx.font = '11px "Microsoft YaHei UI", system-ui, sans-serif';
    ctx.fillStyle = "#5b6b5f";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.strokeStyle = "#e6ece2";
    [0, 0.25, 0.50, 0.75, 1].forEach(value => {
      line(ctx, left, y(value), right, y(value));
      ctx.fillText(Math.round(value * 100) + "%", left - 6, y(value));
    });
    for (const [method, color, direction] of [["adaptive", green, -1], ["amplitude", orange, 1]]) {
      rows.filter(row => row.method === method).forEach((row, i) => {
        const value = row.f1 ?? 0;
        const bar = Math.min(25, step * 0.27);
        ctx.fillStyle = color;
        ctx.beginPath();
        if (value > 0) {
          ctx.roundRect(x(i) + direction * (bar / 2 + 2) - bar / 2, y(value), bar, bottom - y(value), [3, 3, 0, 0]);
          ctx.fill();
        }
      });
    }
    ctx.fillStyle = "#5b6b5f";
    ctx.textAlign = "center";
    ["原始", "24 dB", "12 dB", "6 dB", "0 dB"].forEach((label, i) => ctx.fillText(label, x(i), bottom + 13));
  }

  function logo(canvas) {
    const ctx = canvas.getContext("2d");
    ctx.strokeStyle = "#247762";
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    const points = [[6, 34], [18, 34], [23, 27], [29, 44], [36, 16], [42, 34], [57, 34]];
    points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.stroke();
  }

  root.PulseCharts = { wave, pointer, tutorial, previewNoise, rr, report, logo };
})(globalThis);

