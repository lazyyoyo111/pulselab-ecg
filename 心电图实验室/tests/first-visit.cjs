"use strict";
const assert = require("node:assert/strict");
const path = require("node:path");
const {pathToFileURL} = require("node:url");
const {chromium} = require(process.env.PULSE_PLAYWRIGHT || "playwright");
const base = pathToFileURL(path.resolve(__dirname, "../index.html")).href;

(async () => {
  const browser = await chromium.launch({executablePath: process.env.PULSE_BROWSER});
  const failures = [];
  try {
    for (const [view, target, slow] of [
      ["review", "#rvModels tbody tr", false],
      ["review", "#rvModels tbody tr", true],
      ["quiz", "#qAnswers button", true],
      ["deep", "#netResult table", true],
    ]) {
      const p = await browser.newPage({offline: true});
      const errors = [];
      p.on("pageerror", err => errors.push(err.message));
      p.on("console", msg => { if (msg.type() === "error") errors.push(msg.text().split("\n")[0]); });
      // Hold only the large validation data file. All scripts still execute from disk.
      if (slow) await p.addInitScript(() => {
        const append = Element.prototype.append;
        Element.prototype.append = function(...nodes) {
          if (nodes[0]?.src?.endsWith("/data/validation.js")) {
            setTimeout(() => append.apply(this, nodes), 350);
            return;
          }
          return append.apply(this, nodes);
        };
      });
      await p.goto(base + (slow ? "#" + view : ""));
      if (!slow) {
        await p.locator("nav details").filter({hasText:"错误分析"}).locator("summary").click();
        await p.locator('nav a[href="#review"]').click();
      }
      await p.locator("#route-error:visible, " + target).first().waitFor({timeout:8000});
      if (await p.isVisible("#route-error")) errors.push(await p.innerText("#route-error"));
      if (view === "review" && !errors.length) {
        assert.equal(await p.locator(target).count(), 3);
        await p.click("#rvNext");
        console.log(await p.innerText("#reviewSummary"));
      }
      console.log(view, slow ? "delayed" : "menu", errors);
      failures.push(...errors);
      await p.close();
    }
    assert.deepEqual(failures, []);
  } finally {
    await browser.close();
  }
})().catch(err => { console.error(err.message); process.exitCode = 1; });
