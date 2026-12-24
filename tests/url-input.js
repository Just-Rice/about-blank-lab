// Checks how the launcher turns typed text into a web address.
// window.open is stubbed, so no tabs open; the test reads the full address the launcher
// stores on the box (the box itself shows a shorter form), or the warning it shows.
//
// Run from the repo root (needs Playwright with Chromium installed):
//   node tests/url-input.js            # serves this folder on a local port
//   node tests/url-input.js <url>      # or check a deployed copy
const http = require("http");
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const ROOT = path.join(__dirname, "..");
const REJECT = null;
const CASES = [
  ["example.com", "https://example.com/"],
  ["  en.wikipedia.org/wiki/Test ", "https://en.wikipedia.org/wiki/Test"],
  ["http://example.com", "http://example.com/"],
  ["example.com:8080", "https://example.com:8080/"],
  ["example.com:8080/path?q=1", "https://example.com:8080/path?q=1"],
  ["localhost", "http://localhost/"],
  ["localhost:3000", "http://localhost:3000/"],
  ["127.0.0.1:5500/index.html", "http://127.0.0.1:5500/index.html"],
  ["[::1]:8000", "http://[::1]:8000/"],
  ["https://localhost:3000", "https://localhost:3000/"],
  ["not a url", REJECT],
  ["intranet", REJECT],
  ["mailto:a@b.co", REJECT],
  ["javascript:alert(1)", REJECT],
  ["javascript:1", REJECT],
  ["data:text/html,hi", REJECT],
  ["ftp://example.com", REJECT],
];

function serve() {
  return new Promise(function (resolve) {
    const server = http.createServer(function (req, res) {
      const file = path.join(ROOT, decodeURIComponent(req.url.split("?")[0]).replace(/\/$/, "/index.html"));
      if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { "Content-Type": file.endsWith(".html") ? "text/html" : "application/octet-stream" });
      fs.createReadStream(file).pipe(res);
    });
    server.listen(0, "127.0.0.1", function () { resolve(server); });
  });
}

(async function () {
  const server = process.argv[2] ? null : await serve();
  const url = process.argv[2] || "http://127.0.0.1:" + server.address().port + "/";
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const page = await browser.newPage();
  await page.addInitScript(function () { window.open = function () { return null; }; });
  await page.goto(url);
  let failed = 0;

  for (const [input, expected] of CASES) {
    await page.evaluate(function () { location.hash = "home"; });
    await page.fill("#url", input);
    await page.click("#launchForm button[type=submit]");
    const status = await page.textContent("#status");
    const rejected = status.indexOf("doesn't look like a web address") !== -1;
    const got = rejected ? REJECT : await page.getAttribute("#url", "data-url");
    const ok = got === expected;
    if (!ok) failed++;
    console.log((ok ? "ok   " : "FAIL ") + JSON.stringify(input) + " -> " + (got === REJECT ? "rejected" : got) +
      (ok ? "" : " (expected " + (expected === REJECT ? "rejected" : expected) + ")"));
  }

  await browser.close();
  if (server) server.close();
  console.log(failed ? failed + " failed" : "All " + CASES.length + " cases passed");
  process.exit(failed ? 1 : 0);
})();
