from pathlib import Path

from faster_whisper import WhisperModel


class Whisper:
    def __init__(self, model: str):
        self.engine = WhisperModel(model, device="cpu", compute_type="int8")

    def transcribe(self, audio: Path) -> str:
        segments, _ = self.engine.transcribe(str(audio), language="ko", beam_size=5)
        return "".join(segment.text for segment in segments).strip()
