# Breeze · 한국어 음성 AI

Breeze는 브라우저에서 한국어로 말하거나 글로 질문할 수 있는 음성 AI 도우미입니다.

PC에 마이크가 없는 경우 휴대폰을 QR 코드로 연결하여 음성을 입력하고, PC에서 답변을 확인하거나 들을 수 있습니다.

[Breeze 실행하기](https://breeze.voice-ai-ko.workers.dev/) · [GitHub 저장소](https://github.com/chxe01/breeze)

![Breeze 첫 화면. 예시 질문과 웹 검색, 텍스트 입력, 마이크 버튼이 보입니다.](docs/screenshots/home.png)

마이크를 눌러 질문하거나 아래 입력창에 글을 써 보세요. **서울 날씨**나 **3분 타이머**처럼
첫 화면에 있는 예시를 누르면 해당 기능을 바로 실행할 수 있습니다.

### 화면으로 보는 사용 예시

| 휴대폰 마이크 | 실시간 날씨 | 웹 검색 |
| :--- | :--- | :--- |
| [![PC 연결을 마치고 음성 대화를 시작할 수 있는 휴대폰 화면](docs/screenshots/phone.png)](docs/screenshots/phone.png) | [![서울 날씨 카드와 그 아래에 표시된 한국어 답변](docs/screenshots/weather.png)](docs/screenshots/weather.png) | [![한글날이 10월 9일인 이유를 설명하는 답변과 원문 링크](docs/screenshots/search.png)](docs/screenshots/search.png) |
| PC에서 **휴대폰 마이크**를 누르고 QR 코드를 스캔하세요. 휴대폰에 **PC 연결됨**이 보이면 마이크를 눌러 말하고 PC에서 답변을 들을 수 있습니다. | “서울 날씨”라고 물으면 기온과 강수 확률을 카드로 보여 줍니다. **7일 예보**를 펼치거나 “내일은?”이라고 이어서 물어보세요. | **웹 검색**을 켜고 “한글날은 왜 10월 9일이야?”라고 물어보세요. 요약 위에 있는 자료 제목을 누르면 원문이 열립니다. |

---

## 1. 주요 기능

- 한국어 음성 인식 및 텍스트 질문
- 3초 무음 후 자동 전송과 연속 음성 대화
- 웹 검색, 원문 링크와 한국어 요약
- AI 기반 자연어 답변 생성
- 한국어 음성 합성 및 답변 재생
- 최근 대화 문맥 유지
- 실시간 날씨 및 대기질 조회
- 자연어 계산 및 타이머
- QR 코드를 이용한 휴대폰 마이크 연결
- Cloudflare Workers 기반 웹 배포
- 로컬 환경에서 STT, LLM, TTS 개별 실행

### 바로 사용하기

PC에서 마이크를 켜거나 **휴대폰 마이크**를 누르고 QR 코드를 스캔한 뒤 휴대폰에서
마이크를 켭니다. 말한 뒤 3초 동안 조용하면 질문을 보냅니다. 답변을 읽는 동안에는
입력을 중지하고, 재생이 끝나면 다시 듣습니다. 빨간 버튼을 누르거나 마이크 탭을 가리면
대화를 멈춥니다. 한 질문은 최대 30초이며, 처음 30초간 말소리가 없으면 전송 없이 종료합니다.

“뉴욕 지금 몇 시야?”처럼 질문하면 카드 아래에 읽어 주는 문장도 표시합니다.
“한글날의 유래를 검색해 줘”라고 말하거나 입력창의 지구본을 켜면 웹에서 검색합니다.
지구본은 다음 한 번의 질문에만 적용됩니다. 최신 정보는 결과의 원문 링크에서 확인할 수 있습니다.

## 2. AI 모델 및 기술 스택

### AI 모델

| 구분 | 웹 서비스 | 로컬 실행 환경 |
|---|---|---|
| STT | Whisper Large v3 Turbo | Whisper Small |
| LLM | Qwen 3.8 27B | Qwen3 4B |
| TTS | Qwen3-TTS 1.7B CustomVoice | Supertonic 2 기본, Qwen3-TTS 1.7B 선택 가능 |

### 모델 상세

**STT – Speech to Text**

- 모델: Whisper Large v3 Turbo (웹)
- 모델: Whisper Small (로컬)
- 라이브러리: Faster-Whisper
- 언어: 한국어
- 로컬 추론: CPU INT8

**LLM – Large Language Model**

- 모델: Qwen 3.8 27B (웹)
- 모델: Qwen3 4B (로컬)
- 웹 추론: Cloudflare Workers AI
- 로컬 추론: Ollama
- 로컬 양자화: Q4_K_M
- 대화 문맥: 최근 3회 문답 유지

**TTS – Text to Speech**

- 웹 기본 음성은 Qwen3-TTS 1.7B CustomVoice의 한국어 Sohee입니다.
- 로컬에서는 기존 Supertonic 2와 Qwen3-TTS를 선택해 비교할 수 있습니다.
- 모델 저장소: [Qwen3-TTS](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice)
- 라이선스: Apache-2.0
- 목표: 자연스러운 한국어 음성 및 억양 표현

웹은 [Qwen 공식 공개 데모](https://huggingface.co/spaces/Qwen/Qwen3-TTS)에 직접 연결합니다.
무료 사용량 제한, 합성 지연(45초 초과), 재생 오류가 발생하면 기기 음성으로 전환합니다.
한도에 도달하면 5분간 자동 요청을 쉬고, ‘다시 듣기’를 누르면 즉시 재시도합니다. 같은 탭에서 최근 합성한 답변 5개는 재사용합니다.

### 개발 기술

| 분야 | 기술 |
|---|---|
| Frontend | HTML, CSS, JavaScript |
| Backend | JavaScript |
| Runtime | Node.js |
| Cloud | Cloudflare Workers |
| AI Inference | Cloudflare Workers AI |
| Session | Durable Objects |
| Communication | WebSocket |
| STT | Whisper, Faster-Whisper |
| LLM | Qwen, Ollama |
| TTS | Qwen3-TTS, Web Speech API, Supertonic |
| Audio | SoundFile, SoundDevice, PyAV, FFmpeg |
| Data Processing | NumPy |
| Deployment | Wrangler |
| Testing | Node.js Test Runner |

## 3. 전체 처리 구조

### 음성 대화 파이프라인

1. 사용자가 마이크 또는 텍스트로 질문 입력
2. 음성 입력 시 WAV 변환 및 STT 처리
3. 질문 유형 판별
4. 일반 질문은 LLM으로 전달
5. 특수 질문은 규칙 기반 로직 또는 외부 API로 처리
6. 답변 생성
7. TTS를 통한 음성 출력

### 주요 처리 로직

| 기능 | 처리 방식 |
|---|---|
| 음성 인식 | AudioWorklet으로 발화와 무음 감지 → 16 kHz 모노 WAV → Whisper → 텍스트 변환 |
| 웹 검색 | 검색 명령 → Exa MCP → 최대 4개 자료의 제목·날짜·발췌문을 Workers AI로 요약 |
| 질문 처리 | 자연어 질문 → 명령어 판별 |
| AI 답변 | Qwen → 문맥 기반 답변 생성 |
| 날씨 조회 | 도시 좌표 → Open-Meteo API |
| 대기질 조회 | Open-Meteo Air Quality API |
| 계산 | 자연어 수식 추출 → 계산 |
| 타이머 | 시간 표현 판별 → 브라우저 타이머 |
| 음성 출력 | 텍스트 → 음성 합성 |

## 4. 웹 서비스 구성

### Cloudflare Workers

웹 서비스는 Cloudflare Workers 기반으로 실행됩니다.

| 구성 요소 | 역할 |
|---|---|
| worker.js | 메인 API 및 요청 처리 |
| live.js | 날씨, 시간, 대기질 등 실시간 조회 |
| calculator.js | 자연어 계산 |
| mic-room.js | 휴대폰 마이크 연결 및 세션 관리 |
| public/search.js | 검색어 처리, Exa MCP 호출과 출처 정리 |
| public/capture.js, public/voice-worklet.js, public/utterance.js | 마이크 제어, 발화 감지, 무음 구간 처리 |
| public/speech.js | Qwen 음성 생성과 재생, 기기 음성 전환 |
| public/ | 웹 인터페이스 |
| wrangler.jsonc | Cloudflare 배포 및 리소스 설정 |

### API

| Endpoint | Method | 기능 |
|---|---|---|
| `/api/transcribe` | POST | 음성 인식 |
| `/api/ask` | POST | 질문 및 답변 생성 |
| `/api/mic` | WebSocket | 마이크 연결 관리 |
| `/api/mic/phone` | WebSocket | 휴대폰 마이크 연결 |

### 외부 API

- [Open-Meteo Weather API](https://open-meteo.com/en/docs)
- [Open-Meteo Air Quality API](https://open-meteo.com/en/docs/air-quality-api)
- [GeoNames](https://www.geonames.org/export/)의 국내 행정구역과 해외 도시를 선별하고 이름을 정리해 좌표를 소수 네 자리로 반올림했습니다.
- [CAMS ENSEMBLE](https://atmosphere.copernicus.eu/) 대기질과 Open-Meteo 예보를 한국어로 요약했습니다. 데이터는 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)으로 제공됩니다.
- [Exa MCP](https://exa.ai/mcp) 무료 검색과 [Qwen3-TTS](https://huggingface.co/spaces/Qwen/Qwen3-TTS) 공개 데모에는 사용 한도가 있습니다.

## 5. 로컬 Python 실행 환경

로컬 환경에서는 STT, LLM, TTS 모델을 개별적으로 실행하고 테스트할 수 있습니다.

### 개발 환경

- Python 3.11
- Node.js 22.19 이상
- Ollama
- FFmpeg

기존 검증 환경은 macOS arm64, Python 3.11.17입니다.

### 설치

```bash
python3.11 -m venv .venv
```

Windows:

```powershell
.venv\Scripts\Activate.ps1
```

macOS:

```bash
source .venv/bin/activate
```

패키지 설치:

```bash
python -m pip install -r requirements.txt
python -m pip check
```

Ollama 실행:

```bash
ollama serve
ollama pull qwen3:4b
```

### 개별 모델 테스트

STT:

```bash
python check.py stt sample.wav
```

LLM:

```bash
python check.py llm "대한민국의 수도는 어디인가요?"
```

TTS:

```bash
python check.py tts "안녕하세요. Breeze 음성 테스트입니다." --out reply.wav
```

위 명령은 Supertonic 2를 사용합니다. 로컬에서 Qwen3-TTS 1.7B를 선택하려면 다음 명령을 실행합니다.
처음 실행할 때 모델 파일을 다운로드합니다. CUDA가 없을 때는 CPU로 실행합니다.

```bash
python -m pip install -r requirements-qwen.txt
python check.py tts "안녕하세요. 브리즈입니다." --model qwen3-tts-1.7b --out qwen.wav
```

## 6. 로컬 모델 성능 측정

기존 단일 테스트 결과입니다.

| 모델 | 처리 시간 |
|---|---:|
| Whisper Small | 3.460초 |
| Qwen3 4B | 16.347초 |
| Supertonic 2 | 2.908초 |

Qwen3 4B 생성 속도: 19.53 tokens/s

※ 단일 테스트 결과이며 실제 사용자 환경의 성능을 보장하지 않습니다. Qwen3-TTS는 아직 성능 측정 전입니다.

## 7. 프로젝트 디렉터리

```text
breeze/
├── public/
│   └── 웹 프론트엔드
├── worker.js
├── live.js
├── calculator.js
├── mic-room.js
├── stt.py
├── llm.py
├── tts.py
├── interfaces.py
├── check.py
├── places.json
├── requirements.txt
├── package.json
├── wrangler.jsonc
└── README.md
```

## 8. 테스트 및 배포

의존성 설치:

```bash
npm ci
```

테스트:

```bash
npm test
```

배포 전 검증:

```bash
npm run deploy -- --dry-run
```

Cloudflare 로그인:

```bash
npx wrangler login
```

배포:

```bash
npm run deploy
```

로컬 개발 서버:

```bash
npm run dev
```

이전 주소의 리다이렉트 설정을 별도로 배포하는 경우:

```bash
npm run deploy:redirect
```

## 9. 보안 및 운영

- API 요청은 IP 기준 1분당 8회로 제한합니다.
- Breeze 서버는 녹음과 대화를 별도 저장하지 않습니다. 음성 인식과 일반 답변에는 Cloudflare Workers AI를 사용합니다.
- 웹 검색 시 브라우저가 현재 검색어를 Exa로 보냅니다. 음성 합성 시 읽을 답변을 Qwen 공개 데모로 보냅니다. 기밀 내용은 입력하지 마세요. 외부 음성 합성을 사용하지 않으려면 답변 읽기를 끄고 ‘다시 듣기’를 누르지 않습니다.
- 휴대폰 연결 정보는 Durable Objects로 관리합니다.
- 날씨 및 대기질 공개 예보 결과는 최대 5분 캐싱합니다.
- Workers AI 사용량과 요금은 Cloudflare 정책을 따릅니다.

## 10. 향후 개발 계획

- [x] Qwen3-TTS 1.7B CustomVoice 웹 연결 및 로컬 어댑터 추가
- [ ] 기존 Supertonic 2와 음성 품질 비교
- [ ] 한국어 음성 자연스러움 및 억양 테스트
- [ ] 로컬 STT → LLM → TTS 통합 API 구현
- [ ] 음성 스트리밍 및 응답 지연 개선
- [ ] 음성 스타일 선택 기능
- [ ] 실제 발화 기반 STT 정확도 평가(WER/CER)
- [ ] TTS 청취 품질 평가(MOS)
- [ ] 로컬 및 웹 서비스 통합 테스트

## 11. 기술 구조 및 모델 선정 Q&A

### Q1. 웹과 로컬 환경을 분리한 이유는 무엇인가요?

웹과 로컬 환경의 실행 목적과 자원 활용 방식이 다르기 때문입니다.

- **웹 환경:** Cloudflare 인프라를 활용해 별도의 모델 설치 없이 서비스를 이용할 수 있도록 구성했습니다.
- **로컬 환경:** 개인 PC에서 모델을 직접 실행하고, 모델 교체 및 하드웨어별 추론 성능을 검증할 수 있도록 구성했습니다.

이를 통해 서비스 접근성과 모델 실험의 유연성을 확보하고자 했습니다.

### Q2. 웹에서 27B 규모의 모델을 어떻게 사용하나요?

27B 모델을 직접 서버에 설치한 것이 아니라 Cloudflare Workers AI에서 제공하는 사전 호스팅 모델을 API 방식으로 호출합니다.

- Cloudflare Workers: 백엔드 JavaScript 코드 실행
- Cloudflare Workers AI: AI 모델 추론 서비스
- Qwen 3.8 27B: 실제 언어 모델

모델 가중치와 GPU 메모리를 직접 관리하지 않고 Cloudflare 인프라를 활용해 추론 결과를 전달받습니다.

### Q3. Cloudflare Workers AI에도 GPU가 있나요?

Cloudflare Workers AI는 Cloudflare의 GPU 인프라를 활용하는 서버리스 AI 추론 플랫폼입니다.

개발자가 GPU 서버를 직접 구축하거나 관리하지 않아도 클라우드에서 모델 추론을 수행할 수 있습니다.

### Q4. 27B 모델은 너무 크지 않나요?

27B는 비교적 큰 모델이지만 웹 환경에서는 Cloudflare의 추론 인프라를 활용하므로 개인 PC의 메모리나 GPU 자원에 대한 부담이 없습니다.

웹에서는 상대적으로 큰 모델을 활용하고, 로컬에서는 Qwen3 4B를 사용해 실행 자원과 모델 규모 사이의 균형을 고려했습니다.

다만 모델 규모가 커질수록 추론 비용과 지연 시간이 증가할 수 있으므로 실제 사용량과 응답 속도를 고려해야 합니다.

### Q5. AI 모델을 선정한 기준은 무엇인가요?

모델별 역할과 실행 환경을 고려해 다음 기준으로 선정했습니다.

- 한국어 지원 여부
- 모델 크기 및 메모리 요구량
- 추론 속도와 처리 효율
- 음성 인식 및 합성 품질
- 로컬 실행 및 하드웨어 호환성
- 라이선스 및 배포 가능 여부

웹에서는 서비스 품질과 접근성을, 로컬에서는 자원 효율성과 모델 실험 가능성을 중점적으로 고려했습니다.

### Q6. 로컬 모델은 GPU 없이도 실행할 수 있나요?

가능합니다. 모델과 추론 엔진이 지원하는 경우 CPU를 이용한 실행이 가능합니다.

향후 CUDA 및 Apple Silicon MPS 지원을 추가하고, 실행 환경에 따라 GPU를 자동 선택하거나 CPU로 대체하는 구조를 목표로 하고 있습니다.

### Q7. 웹과 로컬에서 동일한 모델을 사용하나요?

현재는 실행 환경에 따라 서로 다른 모델을 사용합니다.

웹의 음성 인식과 대화 모델은 Cloudflare Workers AI에서 실행하고, 음성 합성은 Qwen 공개 데모를 사용합니다. 로컬은 PC에서 모델을 직접 실행합니다.

이를 통해 각 환경에 적합한 모델을 선택할 수 있도록 구성했습니다.

---

**참고 자료**

- [Cloudflare Workers 공식 문서](https://developers.cloudflare.com/workers/)
- [Cloudflare Workers AI 공식 문서](https://developers.cloudflare.com/workers-ai/)
- [Qwen 공식 GitHub](https://github.com/QwenLM)
- [Whisper 공식 GitHub](https://github.com/openai/whisper)
- [Supertonic 공식 GitHub](https://github.com/supertone-inc/supertonic)

---

**Breeze — 자연스러운 한국어 음성 AI 도우미**
