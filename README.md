# Breeze · 한국어 음성 AI

Breeze는 브라우저에서 한국어로 말하거나 글로 질문할 수 있는 음성 도우미다.
마이크가 없는 PC에서는 휴대폰을 QR 코드로 연결해 질문하고 PC에서 답변을 듣는다.

[Breeze 열기](https://breeze.voice-ai-ko.workers.dev/) · [음성 명령](#실시간-조회와-음성-명령) · [휴대폰 연결](#휴대폰을-breeze-마이크로-쓰기) · [설치 및 배포](#실행과-재배포)

## Cloudflare Workers

기존 주소 `voice-ai-ko.voice-ai-ko.workers.dev`는 새 주소로 연결된다.
기존 탭에서 보낸 API 요청은 서비스 바인딩으로 Breeze에 전달한다.
주소가 달라져 브라우저가 마이크 사용 권한을 다시 요청할 수 있다.

### 실시간 조회와 음성 명령

PC에서 입력하거나 마이크로 말한다. QR로 연결한 휴대폰에서도 같은 명령을 쓸 수 있다.

| 질문 예시 | 동작 |
| --- | --- |
| 서울 날씨 어때? / 내일은? / 그럼 부산은? | 현재 기온, 체감온도, 습도, 풍속과 일별 최저·최고 기온, 최대 강수 확률 |
| 이번 주말 부산 날씨 / 제주 주간 날씨 | 오늘부터 7일 안의 주말 또는 전체 예보 |
| 서울 미세먼지 | 현재 PM10·PM2.5 추정 농도(µg/m³) |
| 내일 강릉 해 몇 시에 떠? | 현지 일출과 일몰 |
| 뉴욕 지금 몇 시야? / 오늘 날짜 알려줘 | 현지 날짜, 요일, 시각 |
| 125 곱하기 8 / 35,000원의 20% | 두 수의 사칙연산과 백분율 |
| 3분 타이머 / 타이머 멈춰 / 타이머 재개 / 타이머 취소 | PC 탭에서 한 번에 하나씩 1초~24시간 타이머 실행 |

조회 지역을 처음 생략하면 서울을 사용한다. 이어서 짧게 질문하면 직전 조회 지역을 사용한다.
‘우리 동네’ 등은 위치 권한을 요청하지 않고 도시 이름을 다시 묻는다. 시각과 날짜는
해당 도시의 시간대 기준이다. 타이머는 탭을 새로 고치거나 닫으면 사라진다. 절전 모드나
백그라운드에서는 알림이 늦어질 수 있다. 읽기를 끄면 화면으로만 알려 준다.

Worker는 `live.js`와 `calculator.js`로 지원하는 표현을 판별한다. 날씨와 대기질은
[Open-Meteo 예보](https://open-meteo.com/en/docs)와
[대기질 API](https://open-meteo.com/en/docs/air-quality-api)를 사용한다.
도시 대표 좌표, 시간대, 조회 항목을 전송하며 질문 원문이나 기기 위치를 보내지 않는다.
공개 예보 결과만 최대 5분 캐시한다. 수치는 모델 추정치이며 지역과 예보 시점에 따라 달라진다.
현재 [무료 API의 비상업용 조건과 요청 한도](https://open-meteo.com/en/terms)가 적용된다.

예보와 농도는 Open-Meteo 및 [CAMS ENSEMBLE](https://atmosphere.copernicus.eu/) 자료를
한국어로 요약하고 날씨 코드를 기상 상태로 변환했다. `places.json`은
[GeoNames](https://www.geonames.org/export/)의 KR 및 cities15000 자료에서 국내 시·군·구와
해외 도시를 선별하고 이름을 정리해 좌표를 소수 네 자리로 반올림한 데이터다.
좌표 배열의 시간대가 생략되면 Asia/Seoul이다. 데이터 출처는
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)에 따라 결과에도 표기한다.

### 휴대폰을 Breeze 마이크로 쓰기

1. PC에서 [Breeze](https://breeze.voice-ai-ko.workers.dev/)를 열고 상단의 **휴대폰 마이크**를 누른다.
2. 휴대폰 카메라로 2분 안에 QR 코드를 스캔하고 표시된 링크를 Safari나 Chrome에서 연다.
   PC에서 **휴대폰 연결됨**을 확인한다. QR은 한 대가 한 번만 사용할 수 있으므로 공유하지 않는다.
3. 휴대폰에서 마이크를 누르고 처음에만 마이크 사용을 허용한다. 질문을 마치고 정지를
   누르면 전송된다. 30초가 지나면 자동 전송된다. PC에서 답변을 듣거나 **다시 듣기**를 누른다.
4. 휴대폰의 **연결 해제** 또는 PC의 **휴대폰 연결됨 → 연결 해제**로 끝낸다.
   창을 닫거나 새로 고치면 연결이 끊길 수 있다. 한 시간 후에는 새 QR이 필요하다.

양쪽 모두 인터넷 연결이 필요하다. PC의 시스템 마이크 설정은 변경하지 않는다.
휴대폰에서 녹음을 시작해야 하며, 휴대폰이 `/api/transcribe`에 WAV를 보내 얻은 글만
WebSocket을 통해 PC로 전달한다. PC는 기존 `/api/ask`와 브라우저 음성을 사용한다.
휴대폰으로는 전송 상태만 회신한다. 연결용 Durable Object는 만료 알람과 연결 상태만
관리하고 녹음과 대화 내용을 저장하지 않는다.

### 기본 음성 대화

웹 버전은 Mac이나 Ollama를 켜 두지 않아도 작동한다. `public/`에는 웹 화면이 있고
`worker.js`가 Workers AI 바인딩으로 한국어 질문을 처리한다.

- 마이크를 누르면 최대 30초 동안 녹음한다. 정지 버튼을 누르면 16 kHz 모노 WAV를
  `POST /api/transcribe`로 보내 [Whisper Large v3 Turbo](https://developers.cloudflare.com/workers-ai/models/whisper-large-v3-turbo/)로 인식한다.
- `POST /api/ask`는 조회와 계산을 먼저 처리하고 일반 질문(최대 500자)과 최근 세 번의 문답을
  [Qwen 3.8 27B](https://developers.cloudflare.com/workers-ai/models/qwen3.8-27b/)에 보낸다.
  마이크 권한 없이 글로도 질문할 수 있다.
- 답변은 브라우저의 한국어 음성으로 읽는다. 기기에 한국어 음성이 없거나 자동 재생이
  차단되면 음성 설정을 확인한 뒤 ‘다시 듣기’를 누른다. ‘새 대화’로 화면과 문맥을 지운다.
- 음성과 대화가 Cloudflare로 전송된다. 이 앱은 녹음 파일이나 대화를 따로 저장하지 않는다.
  소리 내어 읽기는 기기와 브라우저 설정에 따라 외부 음성 서비스를 사용할 수 있다.

### 실행과 재배포

프로젝트 폴더에서 Node.js 24와 npm을 사용한다. 로컬 테스트에는 Cloudflare 로그인이 필요 없다.

```sh
npm ci
npm test
npm run deploy -- --dry-run
```

처음 배포하는 환경에서는 `npx wrangler login`으로 Cloudflare 계정을 연결하고 이메일을 인증한다.
별도 계정에 배포할 때는 `public/_headers`의 WebSocket 주소를 해당 Worker의 주소로 변경한다.
Worker 이름을 바꾸면 `wrangler.jsonc`, `wrangler.redirect.jsonc`, `redirect.js`의 관련 설정도 맞춘다.

```sh
npm run deploy
```

기본 배포 대상은 `breeze`다. 이전 주소의 연결 설정을 수정할 때만
`npm run deploy:redirect`로 `voice-ai-ko`를 별도로 배포한다.

`npm run dev`로 화면을 확인할 수 있다. Workers AI 추론은 개발 중에도 실제 계정을 사용한다.
`npm test`는 모델 호출을 모의 실행한다. 배포에는 웹 파일과 Worker만 포함되며
Python 환경, 모델 파일, 녹음 예제는 제외된다.

공개 API에는 [Cloudflare 요청 제한](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)을
설정했다. IP당 1분에 8회이며 일반 음성 질문 한 건은 인식과 답변에 각각 한 번씩 사용한다.
이 제한은 Cloudflare 데이터센터별로 적용되며 계정 전체의 요금 상한은 아니다.
[Workers AI 사용량과 요금](https://developers.cloudflare.com/workers-ai/platform/pricing/)을 확인한다.

## 로컬 Python 모델 단독 실행

저장소 루트에서 시작한다. macOS arm64와 Python 3.11.17에서 확인했다.
모델 가중치는 사용자 캐시에 저장된다. 최초 설치와 모델 다운로드에는 네트워크가 필요하다.

```sh
python3.11 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python -m pip check
```

Ollama가 실행 중이 아니면 별도 터미널에서 `ollama serve`를 실행한다.
`ollama list`에 qwen3:4b가 없을 때만 `ollama pull qwen3:4b`를 실행한다.

### 개별 테스트

각 명령은 독립적으로 실행한다. macOS가 아니면 sample.aiff 대신 한국어 녹음 파일을 지정한다.

```sh
say -v Yuna -o sample.aiff '안녕하세요. 오늘은 한국어 음성 인식 기능을 테스트합니다.'
python check.py stt sample.aiff
python check.py tts '안녕하세요. 오늘은 한국어 음성 합성 기능을 테스트합니다.' --out reply.wav
afplay reply.wav
python check.py llm '대한민국의 수도는 어디인가요? 한국어 한 문장으로 답하세요.'
python check.py stt reply.wav
```

WAV는 덮어쓰지 않으므로 재실행 시 새 경로를 지정한다. 다운로드 후에는
`HF_HUB_OFFLINE=1 python check.py stt sample.aiff`로 캐시만 사용할 수 있다.
FFmpeg 9.0은 imageio-ffmpeg에 포함되어 있다. 실행 경로는
`python -c 'import imageio_ffmpeg as f; print(f.get_ffmpeg_exe())'`로 확인한다.
시스템 PATH에는 설치하지 않았다. Whisper는 PyAV로 오디오를 읽는다.

### 로컬 모델 단독 실행 결과

- [Whisper Small](https://huggingface.co/Systran/faster-whisper-small) · MIT. CPU INT8, 한국어 지정. Yuna 4.270초 음성을 3.460초에 처리했다. 결과는 “안녕하세요 오늘은 한국어 음성 인식 기능을 테스트 합니다.”였다. 공백과 문장부호를 제외한 글자가 일치했다.
- [Supertonic 2](https://huggingface.co/Supertone/supertonic-2) · [BigScience Open RAIL-M](https://huggingface.co/Supertone/supertonic-2/blob/main/LICENSE). 한국어 ko, F1, ONNX CPU. 44.1 kHz WAV 4.946초를 2.908초에 생성했다. Whisper로 재인식한 문장이 원문과 일치했다. 외부 서비스 제공 전 라이선스 4~5항과 Attachment A의 이용 제한 및 사용자 고지 조건을 검토한다.
- [Qwen3 4B](https://huggingface.co/Qwen/Qwen3-4B) · Apache-2.0. Ollama 0.31.1, Q4_K_M. “대한민국의 수도는 서울입니다.” 첫 답변 텍스트 15.825초, 완료 16.347초. 서버 생성 속도 19.53 tokens/s는 추론 토큰을 포함한다. 로컬 템플릿에서 think=false로도 추론이 출력돼 think=true로 분리하고 content만 표시한다.

각 측정은 단일 사례다. STT와 TTS 시간은 모델 초기화를 제외하며 TTS는 전체 파일 저장까지 측정한다. 실제 마이크 발화의 WER·CER, 청취 MOS, 스트리밍 첫 오디오 및 전체 대화 지연은 아직 측정하지 않았다.

### 로컬 모델 교체와 다음 단계

interfaces.py의 Protocol을 기준으로 stt.py, llm.py, tts.py를 교체한다.
같은 엔진은 --model 옵션으로 선택한다. 다른 엔진은 새 어댑터를 만들고 check.py에서 연결한다.
FastAPI와 Uvicorn은 설치만 했다. 다음 단계는 실제 녹음으로 지연을 비교한 뒤 단일 요청 API를 연결하는 것이다.

비교 후보는 실행 전이다. [Whisper Large-v3-Turbo](https://huggingface.co/openai/whisper-large-v3-turbo)는 다국어 MIT 모델이며 변환본의 라이선스와 호환성은 별도 확인한다.
[Qwen3 8B](https://huggingface.co/Qwen/Qwen3-8B)는 [한국어 지원 계열](https://qwenlm.github.io/blog/qwen3/)이고 Apache-2.0이다.
[Qwen3-TTS 0.6B CustomVoice](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-0.6B-CustomVoice)는 한국어 지원, Apache-2.0이며 별도 어댑터가 필요하다.
[Kokoro 82M](https://huggingface.co/hexgrad/Kokoro-82M/blob/main/VOICES.md)은 공식 음성 목록에서 한국어를 확인하지 못해 이번 실험에서 제외했다.
