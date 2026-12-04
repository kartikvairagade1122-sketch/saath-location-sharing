import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";

const ROOT = path.resolve(".");
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json",
  ".png": "image/png"
};

function startStaticServer() {
  const server = http.createServer((req, res) => {
    const reqPath = (req.url || "/").split("?")[0];
    let filePath = path.join(ROOT, reqPath === "/" ? "index.html" : reqPath);
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }
    const ext = path.extname(filePath);
    res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
    fs.createReadStream(filePath).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

const server = await startStaticServer();
const port = server.address().port;
const baseUrl = `http://127.0.0.1:${port}`;
fs.mkdirSync("tests/screenshots", { recursive: true });

const browser = await chromium.launch({
  executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: true
});

const pages = [
  { name: "landing", path: "/index.html" },
  { name: "dashboard", path: "/dashboard.html" },
  { name: "share", path: "/share.html?r=test_request_id_123456&t=test_invite_token_123456" },
  { name: "tracking", path: "/tracking.html?r=test123" },
  { name: "expired", path: "/expired.html?reason=expired" }
];

const viewports = [
  { name: "small-android", width: 320, height: 640 },
  { name: "android", width: 360, height: 800 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "desktop", width: 1280, height: 800 }
];

const results = [];
try {
  for (const vp of viewports) {
    const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    const page = await context.newPage();

    for (const p of pages) {
      await page.goto(`${baseUrl}${p.path}`, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(300);
      const metrics = await page.evaluate(() => {
        const doc = document.documentElement;
        const overflow = doc.scrollWidth > doc.clientWidth;
        const h1 = document.querySelector("h1");
        const shareBtn = document.getElementById("shareLocationBtn");
        return {
          title: document.title,
          overflow,
          scrollWidth: doc.scrollWidth,
          clientWidth: doc.clientWidth,
          h1Text: h1 ? h1.textContent.trim() : "",
          shareBtnHeight: shareBtn ? shareBtn.getBoundingClientRect().height : null
        };
      });

      if (vp.name === "android" || vp.name === "desktop") {
        await page.screenshot({ path: `tests/screenshots/${p.name}-${vp.name}.png`, fullPage: false });
      }

      results.push({ page: p.name, viewport: vp.name, ...metrics });
    }
    await context.close();
  }
} finally {
  await browser.close();
  server.close();
}

console.table(results);
const overflows = results.filter((r) => r.overflow);
if (overflows.length > 0) {
  console.error("Horizontal overflow detected:", overflows);
  process.exit(1);
}
console.log("UI layout & responsive check PASSED with 0 horizontal overflows.");
