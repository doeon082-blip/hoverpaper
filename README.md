# HoverPaper

영어 논문을 읽다가 모르는 말에서 멈추지 않게 해 주는 공부 앱입니다. 섹션을 분석하면 어려운 말에
밑줄이 생기고, 누르면 **이 논문에서 무슨 뜻으로 쓰였는지**를 한국어로 보여 줍니다. "몰라"로 고른
말은 복습 카드로 다시 나옵니다. 설명은 내 컴퓨터의 로컬 모델(Ollama)이 만들어, 논문이 밖으로
나가지 않습니다.

설치 없이 눌러 보는 [체험판 안내](docs/demo.md)

**바로 써 보기: https://doeon082-blip.github.io/hoverpaper/**

<!-- 데모 GIF 자리: 녹화해서 docs/images/demo.gif로 넣고 아래 주석을 푼다.
![데모](docs/images/demo.gif)
-->
![리더 화면](docs/images/reader.png)

| 설명 카드 | 단어장 |
| --- | --- |
| ![설명 카드](docs/images/term-card.png) | ![단어장](docs/images/vocab.png) |

| 홈 | 복습 |
| --- | --- |
| ![홈](docs/images/home.png) | ![복습](docs/images/review.png) |
| ![낱말 놀이](docs/images/play.png) | ![서류 훑기](docs/images/scan.png) |

- **서류 훑기**: PDF·워드(docx)·한글(hwpx)·텍스트를 넣으면 할 일·날짜·금액·핵심 문장 먼저 보기. Rust로 만든 엔진이 브라우저 안에서 돌아 글이 밖으로 나가지 않아요
- **번역**: 섹션이나 서류를 한국어↔영어로. 브라우저에 번역기가 있으면 기기 안에서, 없으면 맥의 로컬 모델(qwen3.5)로 옮겨요
- **쉬운 말로 정리**(설치판): 한 줄 요지·핵심·할 일 체크리스트. 원문에 없는 숫자가 섞이면 경고해요
- **깔끔한 인쇄**: 어두운 테마에서도 흰 종이에 검은 글씨, 버튼과 메뉴는 빼고 내용만
- **낱말 놀이**: 낱말과 뜻 짝 맞추기, 단어장 전부 귀로 듣기
- **단어장 인쇄·PDF**: 뜻을 비워 시험지처럼 찍기
- **테마 8개**: 종이, 세피아, 어둡게, 흑백, 흑백 반전, 바다, 벚꽃, 고대비
- **읽기 설정**: 글자 크기, 글꼴, 줄 간격, 본문 폭, 읽어 주는 빠르기

화면의 글은 사진용으로 직접 쓴 예시이고, 설명은 로컬 모델 `qwen3.5:9b`가 만든 것입니다.

## 왜 만들었나

번역기에 문장을 옮겨 붙이면 흐름이 끊기고, 다음 논문에서 같은 말을 또 찾게 됩니다. 그래서
**읽는 자리에서 뜻을 보고 → 아는 정도를 고르고 → 잊을 때쯤 다시 떠올리는** 흐름을 한 앱에
담았습니다.

## 기능

- **읽기**: arXiv 주소, 글자 PDF, 스캔 PDF·캡처 이미지(OCR). 원본 PDF와 다시 짠 본문을 오갑니다.
- **설명**: 전문 용어·영어 단어 밑줄, 뜻·논문 속 쓰임·비유·근거 문장. 근거가 본문에 없으면 표시합니다.
- **필기**: 형광펜, 필압 펜, 메모, 지우개, 되돌리기. 다른 앱에서 필기한 PDF의 주석도 가져옵니다.
- **공부**: FSRS 간격 반복, 퀴즈, 학술 표현 모음, 설명 연습, 읽기 준비도.
- **듣기**: 낱말·예문·섹션·고른 글을 읽어 줍니다.
- **폰 안 모델(안드로이드, 선택)**: 맥에 연결이 안 될 때 고른 낱말의 뜻과 복습 카드의 쉬운 설명을
  폰 안에서 만듭니다(Gemma 4, 설정에서 켜면 2.6GB를 와이파이로 받음).
- **여러 기기**: 아이패드는 QR 한 번으로 연결([안내](docs/remote-access.md)). 끊겨 있어도 표시가
  저장되고 나중에 합쳐집니다.

## 구조

```mermaid
flowchart LR
  subgraph 기기
    UI[React 화면] --> DB[(IndexedDB<br/>보낼 것 모음)]
  end
  DB <-- 동기화 --> API
  UI --> API[FastAPI]
  API --> S[services]
  S --> I[ingest<br/>arXiv·PDF·OCR]
  S --> L[llm<br/>Ollama]
  S --> R[(SQLite)]
```

- 의존 방향은 `routes → services → ingest/llm/repo` 한쪽으로만 흐릅니다.
- 동기화는 기기에 먼저 저장하고(UUIDv7, 논리 시계), 충돌은 표마다 정한 규칙으로 풉니다.
- 사용자가 준 URL은 직접 요청하지 않습니다. arXiv ID만 뽑아 서버가 주소를 만듭니다.

| 부분 | 기술 |
| --- | --- |
| 화면 | React 19, TypeScript(strict), Vite 8, Tailwind 4, shadcn/ui, pdf.js, Dexie |
| 서버 | Python 3.14, FastAPI, SQLite(FTS5), MinerU, RapidOCR, FSRS |
| 앱 | Tauri 2(맥·윈도우), Capacitor 9(안드로이드), 아이패드 브라우저 |

## 실행

[uv](https://docs.astral.sh/uv/), Node 26, [Ollama](https://ollama.com)가 필요합니다.

```bash
ollama pull qwen3.5:9b
(cd backend && uv sync --group pdf --group ocr)   # PDF·스캔 파서(몇 GB). 빼면 pypdfium2로만 읽어요
(cd frontend && npm ci && VITE_API_BASE_URL= npm run build)
(cd backend && uv run python -m app.serve)
```

<http://localhost:8000> 을 엽니다. 개발 중에는 `npm run dev`로 화면과 서버를 함께 켭니다.
켜지고 한 바퀴 도는지는 `bash scripts/smoke.sh`로 확인합니다(가짜 모델과 임시 폴더를 써서 내 자료는
건드리지 않아요).

다른 사람과 쓰는 클라우드 모드(Supabase 로그인)는 코드와 테스트까지만 있고 실제로 배포해 보지
않았습니다. 켜는 순서는 [PROGRESS.md](PROGRESS.md)의 "사람 확인 대기"에 있습니다.

## 검증

| 항목 | 결과 |
| --- | --- |
| 백엔드 테스트 | 507개 통과(+실제 OCR 1개는 `-m slow`), 커버리지 93% |
| 화면 테스트 | 176개 통과, 서류 훑기 엔진(Rust) 6개 통과 |
| 브라우저 테스트(Playwright) | 13개 + 다른 기기 접속 2개 + 체험판 8개, 접근성(axe) 위반 0 |
| 첫 화면 JS | gzip 117KB (기준 120KB) |

모델과 파서는 재 보고 골랐습니다.

- **설명 모델**(정답 45개): `qwen3.5:9b` 용어 재현율 71%, 정밀도 33%, 근거 확인 96%, 섹션당 32초.
  정밀도가 낮은 것은 정답보다 많은 말에 밑줄을 긋기 때문이며, "알아"를 고르면 줄어듭니다.
- **PDF 파서**(arXiv 20편 659쪽): MinerU basic 섹션 제목 96%, 쪽당 0.8초. 수식은 블록 77%, 인라인
  44%로 목표(90%, 50%)에 못 미칩니다. 수식은 원본 PDF 보기로 확인하세요.

## 한계

- 맥이 켜져 있어야 분석합니다. 섹션 하나에 30초 안팎이 걸립니다.
- 맥 앱과 안드로이드 APK는 빌드해서 실행을 확인했습니다. 안드로이드는 에뮬레이터에서만 봤고,
  실제 폰·태블릿과 윈도우는 아직입니다.
- 아이패드 펜슬, 실제 기기의 소리, 실제 사용자 테스트는 아직입니다.
- 폰 안 모델은 에뮬레이터에서만 확인했습니다. 실제 폰의 속도와 발열은 아직입니다(메모리 8GB 이상 필요).
- 로컬 모드는 혼자 쓰는 용도입니다. 인터넷에 그대로 올리면 안 됩니다.

## 개발 방식

명세([SPEC.md](SPEC.md), `docs/spec/`)를 먼저 정하고 마일스톤 순서로 AI 코딩 도구(Claude Code)를
써서 구현했습니다. 진행 기록은 [PROGRESS.md](PROGRESS.md), 결정한 이유는
[docs/decisions.md](docs/decisions.md)에 있습니다.

## 저작권

라이브러리와 글꼴의 저작권 고지는 빌드 결과의 `licenses.txt`, `licenses-extra.txt`에 있습니다.
