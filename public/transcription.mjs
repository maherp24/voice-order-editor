export const SAMPLE_RATE = 16_000;
export const MAX_AUDIO_SECONDS = 60;
const MAX_FILE_BYTES = 20 * 1024 * 1024;

function readDuration(file) {
  return new Promise((resolve, reject) => {
    const media = document.createElement("audio");
    const url = URL.createObjectURL(file);
    let settled = false;
    function finish(result, value) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      media.removeAttribute("src");
      media.load();
      URL.revokeObjectURL(url);
      result(value);
    }
    const timer = setTimeout(() => finish(reject, new Error("This browser could not read the audio.")), 10_000);
    media.preload = "metadata";
    media.addEventListener("loadedmetadata", () => finish(resolve, media.duration), { once: true });
    media.addEventListener("error", () => finish(reject, new Error("Try an audio format your browser can play, such as WAV or MP3.")), { once: true });
    media.src = url;
  });
}

async function decode(file) {
  if (!file?.size) throw new Error("Choose a nonempty audio file.");
  if (file.size > MAX_FILE_BYTES) throw new Error("Choose a file under 20 MiB.");
  const duration = await readDuration(file);
  if (!Number.isFinite(duration) || duration > MAX_AUDIO_SECONDS) throw new Error("Choose an audio clip of 60 seconds or less.");
  const context = new OfflineAudioContext(1, 1, SAMPLE_RATE);
  const decoded = await context.decodeAudioData(await file.arrayBuffer());
  if (!decoded.length || decoded.length > MAX_AUDIO_SECONDS * SAMPLE_RATE) throw new Error("Choose an audio clip of 60 seconds or less.");
  const pcm = new Float32Array(decoded.length);
  for (let channel = 0; channel < decoded.numberOfChannels; channel++) {
    const samples = decoded.getChannelData(channel);
    for (let frame = 0; frame < samples.length; frame++) {
      pcm[frame] += samples[frame] / decoded.numberOfChannels;
    }
  }
  return pcm;
}

let browserWorker;

function transcribeInBrowser(pcm, progress) {
  return new Promise((resolve, reject) => {
    browserWorker ??= new Worker(new URL("./whisper-worker.mjs", import.meta.url), { type: "module" });
    const worker = browserWorker;
    function finish(error, text) {
      clearTimeout(timer);
      worker.removeEventListener("message", onMessage);
      worker.removeEventListener("error", onError);
      if (error) {
        worker.terminate();
        browserWorker = null;
        reject(error);
      } else {
        resolve(text);
      }
    }
    function onMessage({ data }) {
      if (data.kind === "progress") progress(data.message);
      if (data.kind === "result") finish(null, data.text);
      if (data.kind === "failed") finish(new Error("Browser transcription could not run. Check the model connection or enter a transcript manually."));
    }
    function onError() { finish(new Error("Browser transcription could not start. You can enter a transcript manually.")); }
    const timer = setTimeout(() => finish(new Error("Transcription took too long. Try a shorter recording or enter the transcript manually.")), 180_000);
    worker.addEventListener("message", onMessage);
    worker.addEventListener("error", onError);
    worker.postMessage(pcm, [pcm.buffer]);
  });
}

export async function transcribeAudio(file, progress) {
  progress("Decoding audio locally…");
  const pcm = await decode(file);
  let text;
  if (["127.0.0.1", "localhost"].includes(location.hostname)) {
    const capability = await fetch("./api/transcription", { cache: "no-store" }).catch(() => null);
    const local = capability?.ok && capability.headers.get("content-type")?.includes("application/json") && (await capability.json()).enabled;
    if (local) {
      progress("Transcribing with the local model…");
      const response = await fetch("./api/transcription", {
        method: "POST",
        headers: { "Content-Type": "application/octet-stream" },
        body: pcm,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      text = result.text;
    }
  }
  if (text === undefined) {
    progress("Loading the browser speech model. The first run downloads model files…");
    text = await transcribeInBrowser(pcm, progress);
  }
  if (typeof text !== "string" || !text.trim()) throw new Error("No clear speech was found. You can enter the transcript manually.");
  return text.trim();
}
