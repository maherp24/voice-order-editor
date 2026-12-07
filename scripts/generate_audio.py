"""Generate the original synthetic order clips from an existing Kokoro model."""

import argparse
import os
from pathlib import Path

os.environ.setdefault("HF_HUB_OFFLINE", "1")
os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")

OUTPUT = Path(__file__).resolve().parents[1] / "public" / "audio"
NOTES = (
    ("a", "af_heart", "Send twenty cartons of mango juice and four cases of soda."),
    ("h", "hf_alpha", "जूस पंद्रह कर दो। सोडा सेम।"),
    ("h", "hf_alpha", "ऐक्चुअली सोडा कैंसल कर दो।"),
    ("a", "af_heart", "Make that five."),
)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model-dir", type=Path, required=True)
    args = parser.parse_args()

    import numpy as np
    import soundfile as sf
    import torch
    from kokoro import KModel, KPipeline

    torch.set_num_threads(min(4, os.cpu_count() or 1))
    model_dir = args.model_dir.resolve()
    model = KModel(
        repo_id="hexgrad/Kokoro-82M",
        config=str(model_dir / "config.json"),
        model=str(model_dir / "kokoro-v1_0.pth"),
    ).to("cpu").eval()
    pipelines = {
        lang: KPipeline(lang_code=lang, repo_id="hexgrad/Kokoro-82M", model=model)
        for lang in ("a", "h")
    }
    OUTPUT.mkdir(parents=True, exist_ok=True)

    for index, (lang, voice, text) in enumerate(NOTES, 1):
        voice_path = str(model_dir / "voices" / f"{voice}.pt")
        chunks = [audio.detach().cpu().numpy() for _, _, audio in pipelines[lang](text, voice=voice_path)]
        if not chunks:
            raise RuntimeError(f"Kokoro returned no audio for note {index}")
        audio = np.concatenate(chunks)
        path = OUTPUT / f"note-{index}.wav"
        sf.write(path, audio, 24_000, subtype="PCM_16")
        print(f"{path.name}: {len(audio) / 24_000:.2f}s ({voice})", flush=True)


if __name__ == "__main__":
    main()
