"use strict";

const assert = require("node:assert/strict");
const { createServer } = require("node:http");
const { readFile } = require("node:fs/promises");
const path = require("node:path");
const { chromium } = require(process.env.PULSE_PLAYWRIGHT || "playwright");

async function testOffline() {
  const root = path.resolve(__dirname, "..");
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
    ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json" };
  const server = createServer(async (request, response) => {
    const name = new URL(request.url, "http://localhost").pathname;
    const file = path.resolve(root, "." + name);
    if (!file.startsWith(root + path.sep) || !types[path.extname(file)]) {
      response.writeHead(404).end();
      return;
    }
    try {
      response.writeHead(200, { "Content-Type": types[path.extname(file)] }).end(await readFile(file));
    } catch {
      response.destroy();
    }
  });
  await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.PULSE_BROWSER,
      chromiumSandbox: Boolean(process.env.PULSE_BROWSER) });
    const context = await browser.newContext();
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    const requests = [];
    page.on("request", request => requests.push(new URL(request.url()).pathname));
    await page.goto("http://127.0.0.1:" + server.address().port + "/index.html");
    await page.locator("#offline-state").waitFor();
    for (const asset of ["atlas", "bundle", "beats", "validation", "ptb"]) {
      assert.ok(!requests.includes("/data/" + asset + ".js"));
    }
    await page.locator("nav details").filter({hasText:"噪声实验"}).locator("summary").click();
    await page.locator('[data-route="noise"]').click();
    await page.locator("#noise-results article").first().waitFor();
    await page.waitForFunction(async () => Boolean(await caches.match("./src/noise-simulation.js")));
    await context.setOffline(true);
    await page.reload();
    await page.locator("#noise-results article").first().waitFor();
    await page.locator("#noise-simulation summary").click();
    await page.locator("#sim-result").getByText(/实际 SNR/).waitFor();
    assert.deepEqual(errors, []);
    console.log("Passed hosted app shell and on-demand offline cache.");
  } finally {
    await browser?.close();
    server.close();
  }
}
testOffline().catch(error => { console.error(error); process.exitCode = 1; });
