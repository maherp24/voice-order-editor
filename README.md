# Voice Order Editor

A local-first browser demo for transcribing voice notes and reviewing changes to an order. Each applied edit carries the source recording and previous value. A note that needs clarification leaves the current draft intact. The bundled example uses four synthetic English and Hinglish recordings and a fictional catalog.

[Try the browser demo](https://maherp24.github.io/voice-order-editor/public/)

## Try your own audio

1. Open **Upload audio or enter text** and select a recording. Use a browser-decodable file such as WAV or MP3, no larger than 20 MiB or longer than 60 seconds.
2. Select **Transcribe audio**. A Web Worker runs multilingual Whisper locally using WebAssembly. The first run fetches the pinned Transformers.js runtime and ONNX model files from jsDelivr and Hugging Face. Those hosts receive asset requests only. The recording, transcript, and order stay on your device.
3. Review the generated transcript. Edit any misheard words or enter your own text, then select **Apply transcript**. Try `Add two cartons of mango juice.` or `Set soda to four cases.` The demo recognizes a limited catalog and English, romanized Hindi, and selected Devanagari phrases. Unknown product names and ambiguous revisions remain in review. Refreshing clears your draft and recording references.

## Run locally

Requires Node.js 24 or newer. Run from this folder.

```sh
npm start
```

Open `http://127.0.0.1:4174`. The default view applies the first three notes. Play the source recordings, follow the links in the change history, then apply the fourth note. The order still contains 15 cartons of mango juice. The unclear fourth note stays in review. Reset the example to step through each note from the start, or choose **Add or replace** to see two different ways a quantity can change.

### Optional loopback recognizer

Install `faster-whisper==1.2.1` in a Python environment and obtain a local CTranslate2 Whisper model snapshot, such as `Systran/faster-whisper-small`. Set `VOICE_MODEL_DIR` to the local directory containing `model.bin` and optionally `VOICE_PYTHON` to that environment's Python executable. Then start the server again. For example, in PowerShell:

```powershell
$env:VOICE_MODEL_DIR = 'C:\path\to\faster-whisper-small'
$env:VOICE_PYTHON = 'C:\path\to\venv\Scripts\python.exe'
npm start
```

The browser decodes the file and sends PCM only to this server on the same device. The server passes it to the recognizer in memory. The recognizer uses local snapshot files and runs without a remote transcription service.

## Verification

```sh
npm run verify
```

The benchmark uses seven invented transcript scenarios and the same conservative grammar in both approaches. Reading only the last note produced one exact order out of seven and missed two cancellations. Replaying every note produced seven exact orders with zero missed cancellations and zero unsafe acceptances. The fixture count is small, with no claim about model accuracy or general Hinglish coverage.

For real browser checks, run `npm ci` and `npx playwright install chromium`. `PLAYWRIGHT_PACKAGE` can point to an existing Playwright installation, and `CHROMIUM_EXECUTABLE` can point to a local Chrome executable.

- `npm run browser:smoke` exercises the example, source audio, custom text, and mobile layout.
- `npm run browser:upload -- --hosted` serves the app at a repository-style subpath and runs real browser Whisper on a bundled WAV. It needs access to the runtime and model hosts. The test verifies the recording is decoded, the order stays unchanged until the transcript is applied, and the browser sends no POST requests.
- `npm run browser:upload` runs the same test with the configured loopback model and confirms the only upload is to that local endpoint.

Both upload modes passed in Chrome on the bundled example and recognized “Send 20 cartons of mango juice and 4 cases of soda.” This is a smoke test, separate from the order benchmark. In a separate small-model test, faster-whisper misheard the soda cancellation. The order rules hold unknown product words for review. Check transcribed quantities and products before applying.

## Structure

- `public/order.mjs` parses a limited catalog, applies a whole note or holds it together for review, and retains previous values and source links.
- `public/fixtures.mjs` defines the fictional order threads and expected outcomes.
- `public/app.mjs` renders the review UI and keeps the draft in browser memory.
- `public/transcription.mjs` decodes and resamples files. `public/whisper-worker.mjs` runs the browser recognizer.
- `public/audio/` contains local Kokoro synthetic recordings of the four supplied notes. `scripts/generate_audio.py` can regenerate them with an existing local Kokoro model.
