(function (root) {
  "use strict";
  const $ = id => document.getElementById(id);
  const sine = (hz, t) => Math.sin(2 * Math.PI * hz * t);

  function notch(signal, fs, hz) {
    const rad = 2 * Math.PI * hz / fs;
    const alpha = Math.sin(rad) / 36;
    const cosine = -2 * Math.cos(rad);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    return Float32Array.from(signal, x => {
      const value = (x + cosine * x1 + x2 - cosine * y1 - (1 - alpha) * y2) / (1 + alpha);
      x2 = x1; x1 = x; y2 = y1; y1 = value;
      return value;
    });
  }

  function lowpass(signal, fs) {
    let last = signal[0];
    const a = 1 - Math.exp(-2 * Math.PI * 28 / fs);
    return Float32Array.from(signal, value => last += a * (value - last));
  }

  function setup(record) {
    const drawer = $("noise-simulation");
    const { fs, refs } = record;
    const clean = record.leads[0];
    const power = signal => signal.reduce((sum, value) => sum + value ** 2, 0) / signal.length;
    const cleanPower = power(clean);
    const metrics = signal => {
      const detections = PulseEngine.detect(PulseEngine.prepare(signal, fs), fs);
      return { detections, stats: PulseEngine.metrics(PulseEngine.compare(refs,detections,fs)) };
    };
    const cleanStats=metrics(clean).stats;
    const pct=value=>value===null?"—":(value*100).toFixed(1)+"%";

    function draw() {
      if (!drawer.open || $("view-noise").hidden) return;
      const modes = new Set([...$("noise-mixer").querySelectorAll(":checked")].map(input => input.value));
      const snr = Number($("sim-snr").value), hz = Number($("sim-hz").value);
      $("sim-snr-label").textContent = snr + " dB";
      $("sim-snr").setAttribute("aria-valuetext", snr + " dB");
      let seed = 20261216;
      const random = () => {
        seed = (Math.imul(1664525,seed)+1013904223)>>>0;
        return seed/4294967296-.5;
      };
      const noise = Float32Array.from(clean, (value, i) => {
        const t = i / fs;
        let sum = 0;
        if (modes.has("baseline")) sum += .75 * sine(.32,t);
        if (modes.has("muscle")) sum += 1.3 * random() + .2 * sine(41,t);
        if (modes.has("power")) sum += .8 * sine(hz,t);
        if (modes.has("motion")) {
          const local = t % 4.9 - 1.8;
          if (local >= 0) sum += 1.1 * Math.exp(-local * 7) * (1 + .45 * sine(8,local));
        }
        if (modes.has("quantization")) sum += Math.round(value/.12)*.12-value;
        return sum;
      });
      const noisePower = power(noise);
      const scale = noisePower ? Math.sqrt(cleanPower / noisePower / 10 ** (snr/10)) : 0;
      const mixed = Float32Array.from(clean,(value,i)=>value+noise[i]*scale);
      const filter = $("sim-filter").value;
      const detrended = () => PulseEngine.prepare(mixed,fs).filtered;
      const after = filter === "notch" ? notch(mixed,fs,hz) : filter === "lowpass" ? lowpass(mixed,fs) :
        filter === "bandpass" ? lowpass(detrended(),fs) : detrended();
      const raw = metrics(mixed), filtered = metrics(after);
      const format=({f1,precision,recall,fp,fn})=>"F1 "+pct(f1)+"、精确率 "+pct(precision)+"、召回率 "+pct(recall)+"、多报 "+fp+"、漏检 "+fn;
      $("sim-result").textContent = "全段统计。原始 F1 "+pct(cleanStats.f1)+"。加噪 "+format(raw.stats)+
        "。滤波 "+format(filtered.stats)+"。"+(noisePower?"实际 SNR "+snr+" dB。":"未选择噪声。");
      const low=Math.min(-.5,...mixed.subarray(0,6*fs),...after.subarray(0,6*fs));
      const high=Math.max(.5,...mixed.subarray(0,6*fs),...after.subarray(0,6*fs));
      const options = {fs,start:0,duration:6,fixed:[low-.1,high+.1],ref:refs};
      PulseCharts.wave($("sim-wave"),{...options,signal:mixed,detections:raw.detections});
      PulseCharts.wave($("sim-after"),{...options,signal:after,detections:filtered.detections});
    }

    $("noise-mixer").addEventListener("input",draw);
    drawer.addEventListener("toggle",draw);
    return draw;
  }
  root.PulseNoiseSimulation={setup};
})(globalThis);
