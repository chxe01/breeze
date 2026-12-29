import json
from typing import Iterator

import httpx


class Ollama:
    def __init__(self, model: str):
        self.model = model
        self.tokens_per_second = None

    def stream(self, question: str) -> Iterator[str]:
        request = {
            "model": self.model,
            "messages": [{"role": "user", "content": question}],
            "think": True,
            "stream": True,
            "options": {"num_predict": 1024, "temperature": 0},
        }
        with httpx.stream("POST", "http://127.0.0.1:11434/api/chat",
                          json=request, timeout=120, trust_env=False) as response:
            for line in response.iter_lines():
                event = json.loads(line)
                if "error" in event:
                    raise RuntimeError(event["error"])
                response.raise_for_status()
                if token := event["message"]["content"]:
                    yield token
                if event["done"]:
                    if event.get("done_reason") == "length":
                        raise RuntimeError("답변이 토큰 제한으로 중단되었습니다.")
                    if event.get("eval_duration"):
                        self.tokens_per_second = event["eval_count"] * 1e9 / event["eval_duration"]
                    return
        raise RuntimeError("Ollama 응답이 완료되기 전에 연결이 끊겼습니다.")
