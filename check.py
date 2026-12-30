import argparse
import logging
from pathlib import Path
from time import perf_counter

from interfaces import LanguageModel, SpeechRecognizer, SpeechSynthesizer


def check_stt(engine: SpeechRecognizer, path: Path):
    start = perf_counter()
    text = engine.transcribe(path)
    if not text:
        raise ValueError("인식된 음성이 없습니다.")
    print(text)
    logging.info("STT %.3f s", perf_counter() - start)


def check_llm(engine: LanguageModel, question: str):
    start = perf_counter()
    first = None
    for piece in engine.stream(question):
        if first is None:
            first = perf_counter() - start
        print(piece, end="", flush=True)
    print()
    if first is None:
        raise ValueError("빈 답변입니다.")
    logging.info("첫 텍스트 %.3f s, 전체 %.3f s", first, perf_counter() - start)


def check_tts(engine: SpeechSynthesizer, text: str, path: Path):
    import numpy as np
    import soundfile as sf

    start = perf_counter()
    engine.synthesize(text, path)
    elapsed = perf_counter() - start
    data, rate = sf.read(path)
    if not data.size or not np.isfinite(data).all() or not data.any():
        raise ValueError("유효한 음성이 없습니다.")
    logging.info("WAV 생성 %.3f s, 재생 길이 %.3f s, %s", elapsed, len(data) / rate, path)


def main():
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="task", required=True)
    stt = sub.add_parser("stt")
    stt.add_argument("audio", type=Path)
    stt.add_argument("--model", default="small")
    tts = sub.add_parser("tts")
    tts.add_argument("text")
    tts.add_argument("--out", type=Path, default=Path("reply.wav"))
    tts.add_argument("--model", default="supertonic-2")
    llm = sub.add_parser("llm")
    llm.add_argument("text")
    llm.add_argument("--model", default="qwen3:4b")
    args = parser.parse_args()
    logging.info("%s %s", args.task, args.model)
    if args.task == "stt":
        if not args.audio.is_file():
            parser.error("오디오 파일을 찾을 수 없습니다.")
        from stt import Whisper
        check_stt(Whisper(args.model), args.audio)
    elif args.task == "tts":
        if args.out.exists() or args.out.suffix.lower() != ".wav":
            parser.error("새 WAV 파일 경로를 지정하세요.")
        from tts import QWEN_MODEL, QwenVoice, Supertonic
        engine = QwenVoice() if args.model in ("qwen3-tts-1.7b", QWEN_MODEL) else Supertonic(args.model)
        check_tts(engine, args.text, args.out)
    else:
        from llm import Ollama
        client = Ollama(args.model)
        check_llm(client, args.text)
        if client.tokens_per_second is not None:
            logging.info("%.2f tokens/s", client.tokens_per_second)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    try:
        main()
    except Exception as exc:
        logging.error("%s 실패: %s", type(exc).__name__, exc)
        raise SystemExit(1)
