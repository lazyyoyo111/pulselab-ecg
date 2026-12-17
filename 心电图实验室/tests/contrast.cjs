const { chromium } = require("playwright"),
  path = require("path");
const base = require("url").pathToFileURL(path.resolve("index.html")).href;
(async () => {
  const b = await chromium.launch({
    headless: true,
    executablePath: process.env.PULSE_BROWSER,
  });
  try {
    const p = await b.newPage({
      offline: true,
      colorScheme: "dark",
      reducedMotion: "reduce",
      viewport: { width: 1280, height: 800 },
    });
    let all = {};
    for (const r of [
      "learn",
      "lab",
      "atlas",
      "ai",
      "ai?study=folds",
      "review",
      "heart",
      "quiz",
      "deep",
      "noise",
      "research",
      "report",
      "import",
    ]) {
      await p.goto(base + "#" + r);
      await p.waitForTimeout(440);
      if (r === "import") await p.click("#runDemo");
      const result = await p.evaluate(() => {
        const rgb = (s) => s.match(/[\d.]+/g)?.map(Number) || [],
          lum = (a) =>
            a
              .slice(0, 3)
              .reduce(
                (v, x, i) =>
                  v +
                  [0.2126, 0.7152, 0.0722][i] *
                    (x <= 10 ? x / 3294.6 : ((x / 255 + 0.055) / 1.055) ** 2.4),
                0,
              );
        const text = [];
        for (const n of document.querySelectorAll(
          ".view:not([hidden]) *,.top *",
        )) {
          if (
            !n.getClientRects().length ||
            ![...n.childNodes].some(
              (v) => v.nodeType === 3 && v.textContent.trim(),
            ) ||
            n.closest("[disabled],option,.stage,.sr-only,.scope,.heart-model")
          )
            continue;
          let a = n,
            bg;
          while (a) {
            const s = getComputedStyle(a);
            bg = rgb(s.backgroundColor);
            if (bg.length === 3 || bg[3] > 0.95) break;
            a = a.parentElement;
          }
          if (!a) continue;
          const c = getComputedStyle(n),
            f = rgb(c.color);
          const ratio = (lum(f) + 0.05) / (lum(bg) + 0.05);
          if (
            Math.max(ratio, 1 / ratio) <
            (parseFloat(c.fontSize) >= 24 ? 3 : 4.5)
          )
            text.push([
              n.tagName + "." + n.className + "#" + n.id,
              n.parentElement.className,
              n.innerText?.slice(0, 10),
              c.color,
              bg,
            ]);
        }
        return text;
      });
      for (const a of result) all[a[0] + a[1]] = a;
    }
    if (Object.keys(all).length) process.exitCode = 1;
    else console.log("Dark contrast smoke check OK");
    console.log(
      Object.values(all)
        .map((v) => v.join(" "))
        .join("\n"),
    );
  } finally {
    await b.close();
  }
})();
