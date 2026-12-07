import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { MAX_AUDIO_SECONDS, SAMPLE_RATE } from "./public/transcription.mjs";

const maxPcmBytes = MAX_AUDIO_SECONDS * SAMPLE_RATE * Float32Array.BYTES_PER_ELEMENT;

const files = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/index.html", ["index.html", "text/html; charset=utf-8"]],
  ["/app.mjs", ["app.mjs", "text/javascript; charset=utf-8"]],
  ["/order.mjs", ["order.mjs", "text/javascript; charset=utf-8"]],
  ["/fixtures.mjs", ["fixtures.mjs", "text/javascript; charset=utf-8"]],
  ["/transcription.mjs", ["transcription.mjs", "text/javascript; charset=utf-8"]],
  ["/whisper-worker.mjs", ["whisper-worker.mjs", "text/javascript; charset=utf-8"]],
  ["/styles.css", ["styles.css", "text/css; charset=utf-8"]],
  ["/favicon.svg", ["favicon.svg", "image/svg+xml"]],
  ...Array.from({ length: 4 }, (_, index) => {
    const path = `audio/note-${index + 1}.wav`;
    return [`/${path}`, [path, "audio/wav"]];
  }),
]);

function json(response, status, payload) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  response.end(JSON.stringify(payload));
}

async function readPcm(request) {
  const length = Number(request.headers["content-length"]);
  if (!Number.isSafeInteger(length) || length <= 0 || length > maxPcmBytes || length % 4 !== 0) {
    throw new Error("Invalid audio length");
  }
  request.setTimeout(10_000, () => request.destroy());
  const parts = [];
  let received = 0;
  for await (const part of request) {
    received += part.length;
    if (received > length) throw new Error("Invalid audio length");
    parts.push(part);
  }
  if (received !== length) throw new Error("Incomplete audio");
  return Buffer.concat(parts, received);
}

function recognize({ python, modelDir }, pcm) {
  return new Promise((resolve, reject) => {
    const script = fileURLToPath(new URL("./scripts/transcribe_audio.py", import.meta.url));
    const child = spawn(python, ["-B", script, "--model-dir", modelDir, "--pcm-stdin"], {
      stdio: ["pipe", "pipe", "ignore"],
      windowsHide: true,
      env: { ...process.env, PYTHONUTF8: "1", HF_HUB_OFFLINE: "1", HF_HUB_DISABLE_TELEMETRY: "1" },
    });
    let stdout = "";
    const timer = setTimeout(() => child.kill(), 90_000);
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (part) => {
      stdout += part;
      if (stdout.length > 32_000) child.kill();
    });
    child.once("error", reject);
    child.stdin.on("error", () => {});
    child.once("close", (code) => {
      clearTimeout(timer);
      try {
        if (code !== 0) throw new Error("Recognizer failed");
        const { text } = JSON.parse(stdout);
        if (typeof text !== "string") throw new Error("Invalid transcript");
        resolve(text);
      } catch (error) {
        reject(error);
      }
    });
    child.stdin.end(pcm);
  });
}

export function createDemoServer({ modelDir = process.env.VOICE_MODEL_DIR, python = process.env.VOICE_PYTHON || "python" } = {}) {
  let recognizing = false;
  return createServer(async (request, response) => {
    response.setHeader("X-Content-Type-Options", "nosniff");
    let path;
    try {
      path = new URL(request.url, "http://127.0.0.1").pathname;
    } catch {
      response.writeHead(400).end("Invalid request URL");
      return;
    }
    if (path === "/api/transcription") {
      if (request.method === "GET") return json(response, 200, { enabled: Boolean(modelDir) });
      if (request.method !== "POST" || !modelDir) return json(response, 404, { error: "Local recognizer unavailable." });
      const { origin } = request.headers;
      const port = request.socket.localPort;
      if (origin !== `http://127.0.0.1:${port}` && origin !== `http://localhost:${port}`) {
        return json(response, 403, { error: "Transcription requests must come from the local app." });
      }
      if (request.headers["content-type"] !== "application/octet-stream") return json(response, 415, { error: "Expected decoded audio." });
      if (recognizing) return json(response, 429, { error: "The local recognizer is busy. Try again in a moment." });
      recognizing = true;
      try {
        let pcm;
        try {
          pcm = await readPcm(request);
        } catch {
          return json(response, 400, { error: "Invalid audio. Choose a clip of 60 seconds or less." });
        }
        json(response, 200, { text: await recognize({ modelDir, python }, pcm) });
      } catch {
        json(response, 503, { error: "Could not run the local recognizer. Check the Python environment and model path, or enter a transcript manually." });
      } finally {
        recognizing = false;
      }
      return;
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      response.writeHead(405, { Allow: "GET, HEAD" }).end();
      return;
    }
    const asset = files.get(path);
    if (!asset) {
      response.writeHead(404).end("Not found");
      return;
    }
    try {
      const body = await readFile(new URL(`./public/${asset[0]}`, import.meta.url));
      response.writeHead(200, { "Content-Type": asset[1], "Content-Length": body.length });
      response.end(request.method === "HEAD" ? undefined : body);
    } catch (error) {
      response.writeHead(error.code === "ENOENT" ? 404 : 500).end("Asset unavailable");
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT ?? 4174);
  createDemoServer().listen(port, "127.0.0.1", function ready() {
    console.log(`Voice-order editor available at http://127.0.0.1:${this.address().port}`);
  });
}
