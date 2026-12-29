from pathlib import Path

import soundfile as sf
from supertonic import TTS


class Supertonic:
    def __init__(self, model: str):
        self.engine = TTS(model=model)
        self.style = self.engine.get_voice_style("F1")

    def synthesize(self, text: str, output: Path) -> None:
        wave, _ = self.engine.synthesize(text, voice_style=self.style, lang="ko")
        sf.write(output, wave.reshape(-1), self.engine.sample_rate, format="WAV")
