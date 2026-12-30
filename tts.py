from pathlib import Path

import soundfile as sf

QWEN_MODEL = "Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice"


class QwenVoice:
    def __init__(self):
        import torch

        try:
            from qwen_tts import Qwen3TTSModel
        except ModuleNotFoundError as exc:
            if exc.name != "qwen_tts":
                raise
            raise RuntimeError("python -m pip install -r requirements-qwen.txt 를 실행하세요.") from exc

        cuda = torch.cuda.is_available()
        self.engine = Qwen3TTSModel.from_pretrained(
            QWEN_MODEL, device_map="cuda:0" if cuda else "cpu",
            dtype=torch.float16 if cuda else torch.float32,
            attn_implementation="sdpa",
        )

    def synthesize(self, text: str, output: Path) -> None:
        waves, rate = self.engine.generate_custom_voice(
            text=text, language="Korean", speaker="Sohee",
            instruct="자연스럽고 다정한 말투로 또렷하게 말해 주세요.",
        )
        sf.write(output, waves[0], rate, format="WAV")


class Supertonic:
    def __init__(self, model: str):
        from supertonic import TTS

        self.engine = TTS(model=model)
        self.style = self.engine.get_voice_style("F1")

    def synthesize(self, text: str, output: Path) -> None:
        wave, _ = self.engine.synthesize(text, voice_style=self.style, lang="ko")
        sf.write(output, wave.reshape(-1), self.engine.sample_rate, format="WAV")
