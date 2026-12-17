const { chromium } = require("playwright"),
  path = require("node:path"),
  assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({
    headless: true,
    executablePath: process.env.PULSE_BROWSER,
  });
  try {
    const p = await b.newPage({ offline: true });
    p.setDefaultTimeout(9000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("dialog", (d) => d.accept());
    p.on("console", (m) => {
      if (m.type() === "error") console.log(m.text().slice(0, 180));
    });
    await p.goto(
      require("node:url").pathToFileURL(path.resolve("index.html")).href +
        "#import",
    );
    await p.waitForSelector("#pickECG");
    await p.setInputFiles(
      "#uploadECG",
      path.resolve("../可上传心电图-MIT-BIH-100.png"),
    );
    await p.waitForSelector("#outcome");
    await p.click("#tune summary");
    await p.click("#runOCR");
    await p.waitForFunction(
      () => !document.getElementById("ocrResult").textContent.includes("正在"),
      null,
      { timeout: 20000 },
    );
    const result = await p.textContent("#ocrResult");
    console.log(result);
    assert.ok(result.includes("候选"));
    await p.click("#autoCorners");
    await p.click("#warp");
    await p.click("#deskew");
    await p.click("#degrid");
    await p.click("#erase");
    const img = await p.evaluate(() => {
      const c = document.createElement("canvas");
      c.width = 1200;
      c.height = 520;
      const g = c.getContext("2d");
      g.fillStyle = "white";
      g.fillRect(0, 0, 1200, 520);
      g.fillStyle = "black";
      g.font = "42px Arial";
      g.fillText("HR 72", 80, 110);
      g.fillText("PR 142", 80, 200);
      g.fillText("25 mm/s", 80, 300);
      g.fillText("10 mm/mV", 80, 400);
      return c.toDataURL().split(",")[1];
    });
    await p.setInputFiles("#uploadECG", {
      name: "ocr.png",
      mimeType: "image/png",
      buffer: Buffer.from(img, "base64"),
    });
    await p.waitForSelector("#picture");
    if (!(await p.isVisible("#runOCR"))) await p.click("#tune summary");
    await p.click("#runOCR");
    await p.waitForFunction(
      () => !document.getElementById("ocrResult").textContent.includes("正在"),
      null,
      { timeout: 20000 },
    );
    console.log(
      "OCR synthetic",
      await p.textContent("#ocrResult"),
      await p.locator("#values input").first().inputValue(),
    );
    assert.equal(await p.locator("#values input").first().inputValue(), "72");
    await p.click("#erase");
    const counts = await p.evaluate(async () => {
      const bytes = new Uint8Array(912);
      bytes.fill(32, 0, 512);
      for (const [k, v] of Object.entries({
        0: "0",
        184: "512",
        236: "1",
        244: "2",
        252: "1",
        256: "II",
        352: "mV",
        360: "-1",
        368: "1",
        376: "-1000",
        384: "1000",
        472: "200",
      }))
        bytes.set(new TextEncoder().encode(v), +k);
      new DataView(bytes.buffer).setInt16(512, 500, true);
      const xml =
        '<AnnotatedECG><increment value="10" unit="ms"/><sequence><code code="MDC_ECG_LEAD_II"/><scale value="1" unit="uV"/><digits>500 ' +
        Array(199).fill("0").join(" ") +
        "</digits></sequence></AnnotatedECG>";
      const s = new ArrayBuffer(462),
        v = new DataView(s);
      v.setUint16(8, 3, true);
      v.setUint32(10, 32, true);
      v.setUint8(22, 1);
      v.setUint32(24, 1, true);
      v.setUint32(28, 200, true);
      v.setUint8(32, 2);
      v.setUint16(40, 6, true);
      v.setUint32(42, 424, true);
      v.setUint16(54, 1000, true);
      v.setUint16(56, 10000, true);
      v.setUint16(60, 400, true);
      v.setInt16(62, 500, true);
      const results = [];
      for (const [key, b] of [
        ["edf", bytes],
        ["xml", xml],
        ["scp", s],
      ]) {
        const result = await Files.readMedical([
          new File([b], "fixture." + key),
        ]);
        results.push([result.fs, result.leads[0].length, result.leads[0][0]]);
      }
      return results;
    });
    assert.deepEqual(counts, Array(3).fill([100, 200, 0.5]));
    const prefix = path.resolve(
      "../心电数据备份/PTB-XL-1.0.3/records500/00000/00001_hr",
    );
    await p.setInputFiles("#medicalFiles", [prefix + ".dat", prefix + ".hea"]);
    await p.waitForSelector("#waveReport");
    console.log(await p.textContent("#sourceLabel"));
    assert.match(await p.textContent("#sourceLabel"), /500 Hz/);
    const downloads = await Promise.all([
      p.waitForEvent("download"),
      p.click("#savePDF"),
    ]);
    assert.equal(await downloads[0].failure(), null);
    await p.click("#erase");
    await p.click("#prefs");
    await p.selectOption("#language", "en");
    await p.click("#p-close");
    await p.click("#finder");
    await p.fill("#findkey", "203");
    await p.click("#findhits a");
    await p.waitForSelector("#atlas-wave");
    assert.match(await p.textContent("#atlas-detail"), /203/);
    assert.deepEqual(errors, []);
    console.log("Files and settings OK");
  } finally {
    await b.close();
  }
})();
