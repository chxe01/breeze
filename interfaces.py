from pathlib import Path
from typing import Iterator, Protocol


class SpeechRecognizer(Protocol):
    def transcribe(self, audio: Path) -> str: ...


class LanguageModel(Protocol):
    def stream(self, question: str) -> Iterator[str]: ...


class SpeechSynthesizer(Protocol):
    def synthesize(self, text: str, output: Path) -> None: ...
