import assert from "node:assert/strict";
import { once } from "node:events";
import { createRequire } from "node:module";
import { createDemoServer } from "../server.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PACKAGE || "playwright");
const server = createDemoServer().listen(0, "127.0.0.1");
await once(server, "listening");
const url = `http://127.0.0.1:${server.address().port}`;
let browser;

try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE || undefined });
  const page = await browser.newPage({ viewport: { width: 1336, height: 940 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto(url);
  await page.locator("#order table").waitFor();
  assert.match(await page.locator("#order").innerText(), /15 cartons/u);
  assert.doesNotMatch(await page.locator("#order").innerText(), /Soda/u);
  assert.match(await page.locator("#history").innerText(), /Cancelled/u);
  await page.getByRole("button", { name: "Apply next note" }).click();
  assert.match(await page.locator("#review-panel").innerText(), /make that five/u);
  assert.match(await page.locator("#order").innerText(), /15 cartons/u);
  await page.locator("#history").getByRole("link", { name: "Note 3" }).click();
  assert.match(page.url(), /#note-demo-3$/u);

  await page.waitForFunction(() => {
    const players = [...document.querySelectorAll("audio")];
    return players.length === 4 && players.every(({ duration }) => duration > 0);
  });
  const played = await page.locator("audio").first().evaluate(async (audio) => {
    audio.muted = true;
    await audio.play();
    const active = !audio.paused;
    audio.pause();
    return active;
  });
  assert.equal(played, true);

  await page.selectOption("#scenario", { label: "Add or replace" });
  for (let step = 0; step < 3; step++) await page.getByRole("button", { name: "Apply next note" }).click();
  assert.match(await page.locator("#order").innerText(), /12 cartons/u);
  await page.getByText("Upload audio or enter text", { exact: true }).click();
  await page.getByLabel("Transcript", { exact: true }).fill("Add two cartons of mango juice.");
  await page.getByRole("button", { name: "Apply transcript" }).click();
  assert.match(await page.locator("#order").innerText(), /14 cartons/u);

  const mobile = await browser.newPage({ viewport: { width: 360, height: 800 }, isMobile: true });
  await mobile.goto(url);
  await mobile.locator("#order table").waitFor();
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.deepEqual(errors, []);
  console.log("Browser smoke passed: order correction, cancellation, clarification, source links, four decoded notes, playback, custom transcript, and 360px layout.");
} finally {
  if (browser) await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
