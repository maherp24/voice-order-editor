const packageUrl = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.6";
const model = "Xenova/whisper-tiny";
const revision = "886cdcc0ac3be42c545d24403ccb116ff9387d97";
let transcriber;

async function load() {
  const { env, pipeline } = await import(packageUrl);
  env.allowLocalModels = false;
  env.backends.onnx.wasm.numThreads = 1;
  return pipeline("automatic-speech-recognition", model, {
    revision,
    dtype: "q8",
    device: "wasm",
    progress_callback(event) {
      if (event.status === "progress" && Number.isFinite(event.progress)) {
        postMessage({ kind: "progress", message: `Downloading model files… ${Math.round(event.progress)}% of current file` });
      }
    },
  });
}

self.addEventListener("message", async ({ data: pcm }) => {
  try {
    transcriber ??= load();
    const recognize = await transcriber;
    postMessage({ kind: "progress", message: "Transcribing on this device…" });
    const { text } = await recognize(pcm, { task: "transcribe", chunk_length_s: 25, stride_length_s: 4 });
    postMessage({ kind: "result", text });
  } catch {
    postMessage({ kind: "failed" });
  }
});
