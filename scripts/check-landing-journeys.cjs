// Run with Node, a local Playwright installation, and either a built dist or a preview URL.
const assert = require("node:assert/strict");
const { stat } = require("node:fs/promises");
const path = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

const target = process.argv[2];
if (!target) throw new Error("Pass the built dist directory or the preview URL.");
const fromDisk = !/^https?:\/\//.test(target);
const base = fromDisk ? "http://localhost/noa-energy-atlas/" : target.replace(/\/?$/, "/");
const failures = [];

async function openContext(browser, viewport, motion) {
  const context = await browser.newContext({ viewport, reducedMotion: motion, hasTouch: viewport.width < 600, serviceWorkers: "block" });
  if (fromDisk) {
    const root = path.resolve(target);
    await context.route("**/*", async (route) => {
      const requestUrl = new URL(route.request().url());
      if (!requestUrl.href.startsWith(base)) return route.abort();
      const relative = decodeURIComponent(requestUrl.pathname.slice(new URL(base).pathname.length));
      let file = path.resolve(root, relative);
      if (file !== root && !file.startsWith(root + path.sep)) return route.abort();
      if ((await stat(file).catch(() => null))?.isDirectory()) file = path.join(file, "index.html");
      if (!(await stat(file).catch(() => null))?.isFile()) return route.fulfill({ status: 404 });
      await route.fulfill({ path: file });
    });
  }
  return context;
}

async function check(label, run) {
  try {
    await run();
    console.log("PASS", label);
  } catch (error) {
    failures.push(label);
    console.error("FAIL", label, error.message);
  }
}

async function onScreen(locator) {
  const candidates = await locator.all();
  for (const candidate of candidates) {
    const reachable = await candidate.evaluate(el => {
      if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
      const rect = el.getBoundingClientRect();
      const x = rect.x + rect.width / 2;
      const y = rect.y + rect.height / 2;
      return rect.width > 0 && rect.height > 0 && x > 0 && y > 0 && x < innerWidth && y < innerHeight &&
        el.contains(document.elementFromPoint(x, y));
    });
    if (reachable) return candidate;
  }
  return null;
}

/** The initial graph exposes a named law and lets a reader follow a documented relationship. */
async function graphJourney(page, ledger) {
  const choose = page.locator("main a, main button, main [role=button], main [role=link]").filter({ hasText: /Law\s*(?:No\.?\s*)?\d/i });
  const law = await onScreen(choose);
  assert(law, "A named law must be selectable from the opening viewport.");
  const text = await law.textContent();
  const number = text.match(/Law\s*(?:No\.?\s*)?(\d+)/i)[1];
  const identifier = new RegExp(`\\bLaw\\s*(?:No\\.?\\s*)?${number}\\b`, "i");
  const connections = ledger.flatMap(([from, to]) => identifier.test(from.title) ? [to] : identifier.test(to.title) ? [from] : []);
  assert(connections.length, "The selected law must have a documented neighbor in the ledger.");
  await law.click();
  // Graph nodes are excluded here so clicking a second unrelated visible node cannot pass.
  const related = page.locator("main a[href*='/instruments/']:visible").filter({ hasNot: page.locator("svg text") });
  let destination;
  for (const link of await related.all()) {
    if (await link.evaluate(el => Boolean(el.closest("svg")))) continue;
    const href = await link.getAttribute("href");
    const neighbor = connections.find(item => new URL(href, base).pathname === item.pathname);
    if (neighbor) {
      await link.click();
      destination = neighbor;
      break;
    }
  }
  assert(destination, "Selecting a law must expose a link to a related legal record.");
  if (new URL(page.url()).pathname !== destination.pathname) {
    const fullRecord = page.getByRole("link", { name: /open full legal record/i });
    assert.equal(new URL(await fullRecord.getAttribute("href"), base).pathname, destination.pathname,
      "An in-map preview must identify the documented neighbor and link to that exact full record.");
    await fullRecord.click();
  }
  await page.waitForURL(url => url.pathname === destination.pathname);
  assert((await page.locator("main h1").textContent()).trim(), "The connected legal record must have a heading.");
}

/** The landing map fills the space below the tabs and includes every instrument in the directory. */
async function checkMapCoverage(page, directory, ledger) {
  const graph = page.locator("#knowledge-graph");
  assert(await graph.isVisible(), "The complete interactive map must be visible when the landing route opens.");
  const hrefs = await graph.locator("a[href]:visible").evaluateAll(links =>
    links.map(link => new URL(link.getAttribute("href"), document.baseURI).pathname).sort());
  assert.deepEqual(hrefs, directory, "Every directory record must be available as a map node on first load.");
  const links = await graph.evaluate(el => {
    const records = new Map(Array.from(el.querySelectorAll("a[data-node]"), node =>
      [node.dataset.node, new URL(node.getAttribute("href"), document.baseURI).pathname]));
    return Array.from(el.querySelectorAll("[data-from][data-to]"), edge =>
      records.get(edge.dataset.from) + " → " + records.get(edge.dataset.to)).sort();
  });
  const expectedLinks = ledger.map(([from,to]) => from.pathname + " → " + to.pathname).sort();
  assert.deepEqual(links, expectedLinks, "The graph must draw each directed relationship in the ledger.");
  const rect = await graph.boundingBox();
  const nav = await page.getByRole("link", { name: "Energy Briefing", exact: true }).filter({visible:true}).first().boundingBox();
  assert(nav && rect.y >= nav.y + nav.height - 2, "The primary tabs must appear above the graph.");
  const viewport = page.viewportSize();
  assert(rect.height >= (viewport.height - nav.y - nav.height) * 0.8, "The graph must occupy the available viewport height.");
  assert(rect.width >= viewport.width * 0.65, "The map must be the primary surface.");
  assert(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 2), "The landing map must fit without page scrolling.");
  assert.equal(await page.locator("main .map-directory:visible, main .atlas-next:visible, main .focus-record:visible").count(), 0,
    "Record lists and promotional cards must not take space on the landing map.");
}

/** Pan and zoom change the map camera, reset restores the overview, and touch supports pinch zoom. */
async function checkMapCamera(page, touch) {
  const graph = page.locator("#knowledge-graph");
  assert(await graph.isVisible(), "A visible graph must accept pan and zoom input.");
  const camera = () => graph.evaluate(el => Array.from(["x","y","width","height"], key => el.viewBox.baseVal[key]));
  const start = await camera();
  const backgroundPoint = () => graph.evaluate(el => {
    const box = el.getBoundingClientRect();
    for (const x of [0.35, 0.45, 0.55]) for (const y of [0.35, 0.5, 0.65]) {
      const p = { x: box.x + x * box.width, y: box.y + y * box.height };
      const hit = document.elementFromPoint(p.x, p.y);
      if (el.contains(hit) && !hit.closest("a, button")) return p;
    }
    return null;
  });
  const point = await backgroundPoint();
  assert(point, "The map must have an accessible area for pan gestures.");
  if (touch) {
    const session = await page.context().newCDPSession(page);
    const move = (type, points) => session.send("Input.dispatchTouchEvent", {type, touchPoints:points});
    const pair = spread => [-1,1].map((direction,id) => ({id, x:point.x+direction*spread, y:point.y}));
    await move("touchStart", pair(12));
    await move("touchMove", pair(28));
    await move("touchMove", pair(44));
    await move("touchEnd", []);
    await session.detach();
  } else {
    await page.mouse.move(point.x,point.y);
    await page.mouse.wheel(0,-120);
  }
  await page.waitForFunction(width => document.querySelector("#knowledge-graph").viewBox.baseVal.width < width * 0.97, start[2]);
  const beforePan = await camera();
  const pan = await backgroundPoint();
  assert(pan, "An empty part of the zoomed map must accept a pan gesture.");
  if (touch) {
    const session = await page.context().newCDPSession(page);
    await session.send("Input.dispatchTouchEvent", {type:"touchStart", touchPoints:[pan]});
    await session.send("Input.dispatchTouchEvent", {type:"touchMove", touchPoints:[{x:pan.x+25,y:pan.y+12}]});
    await session.send("Input.dispatchTouchEvent", {type:"touchMove", touchPoints:[{x:pan.x+50,y:pan.y+25}]});
    await session.send("Input.dispatchTouchEvent", {type:"touchEnd", touchPoints:[]});
    await session.detach();
  } else {
    await page.mouse.move(pan.x,pan.y);
    await page.mouse.down();
    await page.mouse.move(pan.x+55,pan.y+25,{steps:5});
    await page.mouse.up();
  }
  await page.waitForFunction(([x,y]) => {
    const view = document.querySelector("#knowledge-graph").viewBox.baseVal;
    return Math.hypot(view.x - x,view.y - y) > 5;
  }, beforePan);
  await page.getByRole("button", {name:/fit.*map|reset.*view/i}).first().click();
  await page.waitForFunction(view => {
    const current = document.querySelector("#knowledge-graph").viewBox.baseVal;
    return ["x","y","width","height"].every((key,index) => Math.abs(current[key]-view[index]) < 2);
  }, start);
}

/** Both destinations have directly reachable navigation, and the briefing exposes its dated, sourced reporting. */
async function briefingJourney(page) {
  const toBriefing = await onScreen(page.getByRole("link", { name: /briefing/i }).and(page.locator("a[href*='/updates']")));
  assert(toBriefing, "The briefing must be directly reachable without opening a menu or scrolling.");
  await toBriefing.click();
  await page.waitForURL(url => url.pathname.endsWith("/updates/"));
  const article = page.locator("main details, main article").filter({ has: page.locator("time[datetime]") }).first();
  await article.waitFor({ state: "visible" });
  if (await article.evaluate(el => el.tagName === "DETAILS" && !el.open)) await article.locator("summary").click();
  const source = article.locator("a[href^='https://']:visible").first();
  await source.waitFor({ state: "visible" });
  assert((await source.textContent()).trim().length, "The article must link to a named source.");
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  const toMap = await onScreen(page.getByRole("link", { name: /law|network|map/i }).and(page.locator(`a[href='${new URL(base).pathname}']`)));
  assert(toMap, "The briefing must expose a direct return to the law map.");
  await toMap.click();
  await page.waitForURL(url => url.pathname === new URL(base).pathname);
}

async function run() {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BINARY, headless: true });
  try {
    for (const [label, viewport, motion] of [
      ["desktop", { width: 1440, height: 900 }, "no-preference"],
      ["mobile reduced motion", { width: 390, height: 844 }, "reduce"],
    ]) {
      const context = await openContext(browser, viewport, motion);
      const page = await context.newPage();
      page.setDefaultTimeout(5000);
      await page.goto(new URL("relationships/", base).href);
      const ledger = await page.locator("main table tbody tr").evaluateAll(rows => rows.map(row =>
        [row.cells[0], row.cells[2]].map(cell => {
          const link = cell.querySelector("a");
          return { title: link.textContent, pathname: new URL(link.href).pathname };
        })
      ));
      assert(ledger.length, "The relationship ledger must load before testing the map.");
      await page.goto(new URL("instruments/", base).href);
      const directory = await page.locator("main article h2 a").evaluateAll(links => links.map(link => new URL(link.href).pathname).sort());
      assert(directory.length, "The instrument directory must load before testing graph coverage.");
      await page.goto(base);
      await check(`${label}: direct full-screen map`, () => checkMapCoverage(page, directory, ledger));
      await check(`${label}: pan, zoom and reset`, () => checkMapCamera(page, viewport.width < 600));
      await page.goto(base);
      await check(`${label}: follow a legal relationship`, () => graphJourney(page, ledger));
      await page.goto(base);
      await check(`${label}: briefing navigation and evidence`, () => briefingJourney(page));
      for (const route of ["", "updates/"]) {
        await page.goto(new URL(route, base).href);
        await check(`${label}: ${route || "/"} layout and motion`, async () => {
          assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "Page overflows horizontally.");
          if (motion === "reduce") {
            const loops = await page.evaluate(() => document.getAnimations().filter(a =>
              a.playState === "running" && a.effect.getTiming().iterations === Infinity
            ).map(a => a.animationName));
            assert.deepEqual(loops, [], "Reduced motion must suppress continuous decorative animation.");
          }
        });
      }
      await context.close();
    }
  } finally { await browser.close(); }
  if (failures.length) process.exitCode = 1;
}

run().catch(error => { console.error(error); process.exitCode = 1; });
