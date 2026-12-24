// Walks the launcher the way a person would, then breaks it on purpose: a reloaded tab,
// a closed tab, a site that takes over, a blocked pop-up, no connection, a deleted link.
// Outside sites are faked, so it needs no network.
//
// Run from the repo root (needs Playwright with Chromium installed):
//   node tests/launch-and-recover.js
const http = require("http");
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const ROOT = path.join(__dirname, "..");
let failed = 0;
function check(name, ok, detail) {
  if (!ok) failed++;
  console.log((ok ? "ok   " : "FAIL ") + name + (ok || detail === undefined ? "" : "\n       got: " + JSON.stringify(detail)));
}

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
  const server = await serve();
  const url = "http://127.0.0.1:" + server.address().port + "/";
  const browser = await chromium.launch();

  async function open() {
    const context = await browser.newContext();
    await context.route("https://**", function (route) {
      const host = new URL(route.request().url()).hostname;
      const script = host === "escape.test" ? "<script>onclick = function () { if (top !== self) top.location.href = location.href; }</script>" : "";
      route.fulfill({ contentType: "text/html", body: "<title>" + host + "</title><h1>" + host + "</h1>" + script });
    });
    context.setDefaultTimeout(8000);
    const page = await context.newPage();
    page.on("pageerror", function (e) { check("no script errors", false, e.message); });
    await page.goto(url);
    return page;
  }
  const view = function (page) { return page.getAttribute("html", "data-view"); };
  const says = function (page, text) { return page.waitForFunction(function (t) { return document.getElementById("tabSays").textContent.indexOf(t) !== -1; }, text, { timeout: 5000 }).then(function () { return true; }, function () { return false; }); };
  async function launch(page, act) {
    const [tab] = await Promise.all([page.waitForEvent("popup"), act()]);
    return tab;
  }
  const typed = function (page, text) { return async function () { await page.fill("#url", text); await page.click("#launchForm button[type=submit]"); }; };

  // --- blank tab, then every way it can go wrong
  let page = await open();
  await page.click(".options summary");
  await page.fill("#tabTitle", "Notes <b>");
  let tab = await launch(page, function () { return page.click("text=lichess TV"); });
  await tab.waitForSelector("iframe");
  check("blank tab holds the site in a frame", await tab.getAttribute("iframe", "src") === "https://lichess.org/tv/frame");
  check("blank tab uses the typed title, escaped", await tab.title() === "Notes <b>", await tab.title());
  check("helper bar is there", await tab.locator("#abl-bar").count() === 1);
  check("launch shows the after-launch view", await view(page) === "launched");
  check("it says the tab is open", await says(page, "is open"));

  check("the page peel plays to the end", await page.waitForFunction(function () { return /scale\(1\)/.test(document.getElementById("flap").getAttribute("transform")); }).then(function () { return true; }, function () { return false; }));

  await tab.reload();
  check("a reloaded tab is noticed", await says(page, "reloaded"), await page.textContent("#tabSays"));
  await page.click("#tabMain");
  await tab.waitForSelector("iframe", { timeout: 5000 }).catch(function () {});
  check("'Fill it again' brings the site back", await tab.locator("iframe").count() === 1);
  check("and it says open again", await says(page, "is open"));

  await page.click("#tabClose");
  check("'Close it' closes the tab", await says(page, "closed") && tab.isClosed());
  tab = await launch(page, function () { return page.click("#tabMain"); });
  check("a closed tab can be launched again", await tab.waitForSelector("iframe").then(function () { return true; }));

  await page.goBack();
  check("Back returns to the launcher", await view(page) === "home");
  tab = await launch(page, typed(page, "escape.test"));
  // Chrome only lets a framed site replace the tab after you've clicked in it.
  await tab.frameLocator("iframe").locator("h1").click();
  check("a takeover is noticed", await says(page, "took over"), await page.textContent("#tabSays"));
  tab = await launch(page, function () { return page.click("#tabMain"); });
  await tab.waitForSelector("iframe[sandbox]");
  await tab.frameLocator("iframe").locator("h1").click();
  await tab.waitForTimeout(500);
  check("relaunching holds it in place", tab.url() === "about:blank" && await tab.locator("iframe").count() === 1, tab.url());

  // --- the other two modes
  page = await open();
  await page.check("input[value=blob]", { force: true });
  await page.fill("#url", "example.com");
  check("blob mode previews its address", (await page.textContent("#bar")).startsWith("blob:http"));
  tab = await launch(page, typed(page, "example.com"));
  await tab.reload();
  check("a blob tab survives a reload", tab.url().startsWith("blob:") && await tab.locator("iframe").count() === 1);
  await page.click("text=Launch another");
  await page.waitForSelector("#url:visible");
  await page.check("input[value=normal]", { force: true });
  check("normal mode previews the real address", await page.textContent("#bar") === "example.com");
  const [normal] = await Promise.all([page.context().waitForEvent("page"), page.click("#launchForm button[type=submit]")]);
  await normal.waitForLoadState();
  check("normal tab opens the real address", normal.url() === "https://example.com/", normal.url());

  // --- a site that refuses
  page = await open();
  await page.click(".no >> text=chess.com");
  check("a known refusal is explained before launching", await page.textContent("#stopped-h") === "Chess.com said no.");
  tab = await launch(page, function () { return page.click("#stopForce"); });
  check("'Try it anyway' still launches", await tab.getAttribute("iframe", "src") === "https://www.chess.com/play/computer");

  // --- pop-up blocked
  page = await open();
  await page.evaluate(function () { window.realOpen = window.open; window.open = function () { return null; }; });
  await typed(page, "example.com")();
  await page.waitForSelector("#stopRetry:visible");
  check("a blocked tab is explained", await view(page) === "stopped" && await page.textContent("#stopped-h") === "Your browser said no.");
  await page.evaluate(function () { window.open = window.realOpen; });
  tab = await launch(page, function () { return page.click("#stopRetry"); });
  check("'Try again' works once allowed", await tab.waitForSelector("iframe").then(function () { return true; }));

  // --- offline
  page = await open();
  await page.context().setOffline(true);
  await typed(page, "example.com")();
  check("being offline is explained", await page.textContent("#stopped-h") === "You're offline.");
  await page.context().setOffline(false);
  await page.waitForSelector("#stopRetry:visible");
  tab = await launch(page, function () { return page.click("#stopRetry"); });
  check("coming back online offers the launch", await view(page) === "launched");

  // --- typing mistakes and undo
  await page.click("text=Launch another");
  await page.waitForSelector("#url:visible");
  await typed(page, "wikipedia")();
  await page.click("#statusAct");
  check("a missing ending can be fixed in one press", await page.inputValue("#url") === "wikipedia.com");
  await page.click(".recent .x");
  check("a removed link is gone", await page.locator("#recentList li").count() === 0 && await page.isVisible("#recentNone"));
  await page.click("#statusAct");
  check("and Undo puts it back", await page.locator("#recentList li").count() === 1);

  // --- experiment
  await page.click("nav >> text=Look inside a tab");
  tab = await launch(page, function () { return page.click("#inspectBtn"); });
  check("the inspector reports the owner", /yes, this page/.test(await page.textContent("#inspectOut")) && /wrote this/.test(await tab.textContent("h1")));
  await page.goto(url + "#will-it-work");
  check("the old #will-it-work link still lands", await view(page) === "sites");

  await browser.close();
  server.close();
  console.log(failed ? failed + " failed" : "All passed");
  process.exit(failed ? 1 : 0);
})();
