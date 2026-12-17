const { chromium } = require("playwright"),
  path = require("path"),
  fs = require("fs"),
  assert = require("node:assert/strict");
const base = require("url").pathToFileURL(path.resolve("index.html")).href,
  out = path.resolve("../../qa-web/3.0");
fs.mkdirSync(out, { recursive: true });
(async () => {
  const b = await chromium.launch({
    executablePath: process.env.PULSE_BROWSER,
    headless: true,
  });
  let errors = [];
  try {
    const p = await b.newPage({
      offline: true,
      viewport: { width: 1440, height: 900 },
      reducedMotion: "reduce",
      acceptDownloads: true,
    });
    p.setDefaultTimeout(4800);
    p.on("pageerror", (e) => {
      errors.push(e.message);
      console.log("PAGE ERROR", e.stack.slice(0, 480));
    });
    p.on("console", (m) => {
      if (m.type() === "error") console.log(m.text().slice(0, 230));
    });
    p.on("dialog", (d) => d.accept());
    const click = (s) => p.click(s),
      shot = async (name) => {
        await p.waitForTimeout(260);
        await p.screenshot({ path: path.join(out, name + ".png") });
      };
    for (const w of [1440, 390, 320]) {
      await p.setViewportSize({ width: w, height: 880 });
      for (const r of [
        "learn",
        "lab",
        "atlas",
        "ai",
        "ai?study=folds",
        "review",
        "deep",
        "quiz",
        "heart?rhythm=pvc",
        "report",
        "noise",
        "research",
        "import",
      ]) {
        const id = r.split("?")[0],
          name = w + r.replace("?study=folds", "folds").split("?")[0];
        try {
          await p.goto(base + "#" + r);
          await p.waitForSelector("#view-" + id);
          await p.waitForTimeout(260);
          if (id === "learn") await p.waitForSelector("#freeze:enabled");
          const width = await p.evaluate(
            () => document.documentElement.scrollWidth,
          );
          if (width > w + 1) {
            console.log(
              "overflow",
              name,
              width,
              await p.evaluate(() =>
                [...document.querySelectorAll("body *")]
                  .filter(
                    (n) => n.getBoundingClientRect().right > innerWidth + 1,
                  )
                  .map((n) => n.id || n.className || n.tagName)
                  .slice(0, 6),
              ),
            );
            errors.push("overflow " + name);
          }
          if (w !== 320) await shot(name);
          if (errors.some((e) => e.includes("addEventListener")))
            throw new Error("init");
          if (w === 390 && id === "lab") {
            await click(".quickRecords summary");
            await click(".quickRecords button:nth-child(2)");
            await p.waitForFunction(() =>
              document.querySelector("#wave-info").textContent.includes("105"),
            );
            await click("#showParams");
            await click(".closeSide");
          }
          if (w === 1440) {
            if (r === "ai") {
              await click("#beatStudy details:has(#trainStart) summary");
              await click("#trainStart");
              await p.waitForSelector("#ablation p:nth-child(3)");
            }
            if (id === "review") {
              await click("#rvNext");
              await click("#rvNet");
              await p.waitForFunction(() =>
                document
                  .querySelector("#rvExplain")
                  .textContent.includes("CNN"),
              );
              assert.equal(await p.locator("#rvExplain tbody tr").count(), 8);
              await click("#rvStar");
              await click("#rvCharts");
              await shot("plots");
            }
            if (id === "heart") {
              await click("#rhPlay");
              await shot("rh");
              await click("#rhPlay");
            }
            if (id === "deep") {
              await p.selectOption("#projection", "UMAP");
              await click("#deepContent details summary");
              await p.selectOption("#netPick", "0");
            }
            if (id === "quiz") {
              for (let j = 0; j < 5; j++) {
                await click("#qAnswers button");
                if (j !== 4) await click("#qNext");
              }
              assert.equal(await p.isDisabled("#qNext"), true);
            }
            if (id === "lab") {
              await click(
                '.waveform-card details.pd > summary:has-text("专业测量")',
              );
              await p.waitForSelector(".waveform-card .leadsBox canvas");
              await p.keyboard.press("m");
            }
            if (id === "atlas") {
              await p.getByText("切换 500 Hz").click();
              await p.waitForFunction(() =>
                document
                  .querySelector("#atlas-detail")
                  .textContent.includes("500 Hz · mV"),
              );
              await click("#atlas-detail .leadsBox summary");
              await click("#atlas-detail [data-pair]");
              await p.selectOption("#atlas-detail [data-other] select", {
                index: 1,
              });
              await p.waitForSelector(
                "#atlas-detail [data-lanes] .spread>div:nth-child(2)",
              );
              await shot("compare");
              await p.selectOption("#atlas-source", "mit");
              await p.fill("#atlas-search", "114");
              await p.waitForSelector("#atlas-wave");
            }
            if (id === "import") {
              await click("#runDemo");
              await p.waitForSelector("#summaryText");
              await shot("results");
              await click("#erase");
            }
          }
        } catch (e) {
          if (e.message === "init") throw e;
          console.log("FAIL", name, e.message.slice(0, 240));
          errors.push(name);
          await shot("fail" + name);
        }
      }
    }
    await p.setViewportSize({ width: 1366, height: 860 });
    await p.goto(base + "#deep");
    await p.waitForSelector("#netPick");
    await p.click("#view-deep .saveStudy");
    assert.match(await p.inputValue("#shareURL"), /^index\.html#deep\?/);
    await p.click("#addLog");
    await p.click("#p-close");
    await p.emulateMedia({ media: "print" });
    const pdf = await p.pdf({ format: "A4" });
    assert.ok(pdf.length > 10000);
    await p.emulateMedia({ media: "screen" });
    await p.setViewportSize({ width: 1366, height: 860 });
    await p.emulateMedia({ colorScheme: "dark" });
    for (const r of [
      "learn",
      "lab",
      "atlas",
      "ai?study=folds",
      "review",
      "import",
    ]) {
      await p.goto(base + "#" + r);
      await shot("dark" + r.split("?")[0]);
    }
  } finally {
    await b.close();
  }
  console.log("Summary", errors);
  process.exitCode = Number(errors.length > 0);
})();
