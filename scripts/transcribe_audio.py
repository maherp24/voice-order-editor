"""Transcribe local audio with an existing faster-whisper model snapshot."""

import argparse
import json
import os
from pathlib import Path
import sys

os.environ.setdefault("HF_HUB_OFFLINE", "1")
os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model-dir", type=Path, required=True)
    parser.add_argument("audio", type=Path, nargs="*")
    parser.add_argument("--pcm-stdin", action="store_true", help="read up to 60 seconds of mono 16 kHz float32 PCM")
    args = parser.parse_args()
    if args.pcm_stdin == bool(args.audio):
        parser.error("provide audio paths or --pcm-stdin")

    from faster_whisper import WhisperModel

    model_dir = args.model_dir.resolve(strict=True)
    model = WhisperModel(
        str(model_dir),
        device="cpu",
        compute_type="int8",
        cpu_threads=min(4, os.cpu_count() or 1),
        local_files_only=True,
    )
    if args.pcm_stdin:
        import numpy as np

        limit = 60 * 16000 * 4
        raw = sys.stdin.buffer.read(limit + 1)
        if not raw or len(raw) > limit or len(raw) % 4:
            parser.error("invalid PCM length")
        pcm = np.frombuffer(raw, dtype="<f4")
        if not np.isfinite(pcm).all():
            parser.error("invalid PCM samples")
        segments, _ = model.transcribe(pcm, task="transcribe", beam_size=3)
        print(json.dumps({"text": " ".join(segment.text.strip() for segment in segments)}, ensure_ascii=False))
        return
    results = []
    for path in args.audio:
        segments, info = model.transcribe(str(path.resolve(strict=True)), task="transcribe", beam_size=3)
        results.append({
            "file": path.name,
            "language": info.language,
            "segments": [
                {"start": round(item.start, 3), "end": round(item.end, 3), "text": item.text.strip()}
                for item in segments
            ],
        })
    print(json.dumps({"source": "local faster-whisper", "notes": results}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
