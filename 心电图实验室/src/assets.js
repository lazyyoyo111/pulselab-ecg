(function (root) {
  "use strict";
  const requests = new Map();

  function script(path) {
    if (!requests.has(path)) {
      requests.set(path, new Promise((resolve, reject) => {
        const element = document.createElement("script");
        element.src = path;
        element.onload = resolve;
        element.onerror = () => {
          element.remove();
          requests.delete(path);
          reject(new Error("无法读取 " + path));
        };
        document.head.append(element);
      }));
    }
    return requests.get(path);
  }

  function csvCell(value) {
    let field = String(value ?? "");
    if (typeof value === "string" && /^(?:[\t\r\n]|\s*[=+\-@＝＋－＠])/.test(field)) {
      field = "'" + field;
    }
    return /[",\r\n]/.test(field) ? '"' + field.replaceAll('"', '""') + '"' : field;
  }

  function download(filename, rows) {
    const url = URL.createObjectURL(new Blob(["\uFEFF", rows.map(row => row.map(csvCell).join(",")).join("\r\n"), "\r\n"],
      { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }

  if (typeof navigator !== "undefined" && "serviceWorker" in navigator && ["http:", "https:"].includes(location.protocol)) {
    const manifest = document.createElement("link");
    manifest.rel = "manifest";
    manifest.href = "manifest.webmanifest";
    document.head.append(manifest);
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("sw.js").then(registration => {
        const status = document.getElementById("offline-state");
        function update() {
          status.hidden = false;
          status.textContent = registration.waiting ? "新版本已下载，关闭本应用的所有标签页后生效。" :
            "应用壳可离线使用，已打开的实验资源按需缓存。";
        }
        registration.addEventListener("updatefound", () => {
          registration.installing?.addEventListener("statechange", () => {
            if (registration.waiting) update();
          });
        });
        return navigator.serviceWorker.ready.then(update);
      }).catch(error => console.warn("离线缓存不可用", error));
    });
  }

  if (typeof document !== "undefined") {
    const theme = document.getElementById("theme-choice");
    const themePreference = matchMedia("(prefers-color-scheme: dark)");
    const themeKey = "pulselab.theme.v1";
    function applyTheme() {
      document.documentElement.dataset.theme = theme.value === "auto" ?
        (themePreference.matches ? "dark" : "light") : theme.value;
      document.dispatchEvent(new Event("pulsethemechange"));
    }
    try {
      const saved = localStorage.getItem(themeKey);
      if ([...theme.options].some(option => option.value === saved)) theme.value = saved;
    } catch {}
    theme.addEventListener("change", () => {
      try { localStorage.setItem(themeKey, theme.value); } catch {}
      applyTheme();
    });
    themePreference.addEventListener("change", applyTheme);
    applyTheme();
  }

  root.PulseAssets = { script, download, csvCell };
})(globalThis);
