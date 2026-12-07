import assert from "node:assert/strict";
import { once } from "node:events";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { createDemoServer } from "../server.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PACKAGE || "playwright");
const hosted = process.argv.includes("--hosted");
if (!hosted && !process.env.VOICE_MODEL_DIR) throw new Error("Set VOICE_MODEL_DIR or pass --hosted to test browser inference.");
const server = createDemoServer({ modelDir: hosted ? "" : process.env.VOICE_MODEL_DIR });
const path = hosted ? "/sample-repository/public/" : "/";
if (hosted) {
  const handler = server.listeners("request")[0];
  server.removeListener("request", handler);
  server.on("request", (request, response) => {
    if (!request.url.startsWith(path) || request.url.startsWith(`${path}api/`)) {
      response.writeHead(404).end();
      return;
    }
    request.url = `/${request.url.slice(path.length)}`;
    handler(request, response);
  });
}
server.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = `http://127.0.0.1:${server.address().port}`;
let browser;

try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE || undefined });
  const page = await browser.newPage();
  const appPosts = [];
  const externalWrites = [];
  page.on("request", (request) => {
    if (request.method() !== "POST") return;
    (request.url().startsWith(`${origin}/`) ? appPosts : externalWrites).push(request.url());
  });

  await page.goto(`${origin}${path}`);
  await page.getByRole("button", { name: "Reset example" }).click();
  await page.getByText("Upload audio or enter text", { exact: true }).click();
  await page.locator("#attachment").setInputFiles({ name: "invalid.wav", mimeType: "audio/wav", buffer: Buffer.from("not audio") });
  await page.getByRole("button", { name: "Transcribe audio" }).click();
  await page.getByText("Try an audio format", { exact: false }).waitFor();
  assert.deepEqual(appPosts, []);

  await page.locator("#attachment").setInputFiles(fileURLToPath(new URL("../public/audio/note-1.wav", import.meta.url)));
  await page.getByRole("button", { name: "Transcribe audio" }).click();
  await page.getByText("Transcript ready.", { exact: false }).waitFor({ timeout: 185_000 });
  const transcript = await page.locator("#transcript").inputValue();
  assert.match(transcript, /mango juice/iu);
  assert.match(await page.locator("#order").innerText(), /Apply a note to add items/u);
  await page.locator("#transcript").fill("Send twenty cartons of mango juice and four cases of soda.");
  await page.getByRole("button", { name: "Apply transcript" }).click();
  assert.match(await page.locator("#order").innerText(), /20 cartons/u);
  await page.waitForFunction(() => document.querySelector("audio")?.duration > 0);
  assert.deepEqual(externalWrites, []);
  assert.deepEqual(appPosts, hosted ? [] : [`${origin}/api/transcription`]);
  console.log(`Real ${hosted ? "browser Whisper at static subpath" : "local faster-whisper"} upload passed: ${transcript}`);
} finally {
  if (browser) await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
