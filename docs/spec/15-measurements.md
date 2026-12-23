## 실측 결과

샌드박스(리눅스, CPU 4개, 메모리 15GB)에서 작게 돌린 숫자야. 네 맥은 더 빠를 거고, LLM은 여기서 못 돌렸어.

| 측정 | 결과 | 결론 |
| --- | --- | --- |
| 백엔드 뼈대 기동 | 1.0초, /health 응답 3ms | 문제 없음 |
| 텍스트 PDF 15쪽, 섹션 8개 (합성 논문) | pypdfium2 0.04초, pdfplumber 2.2초. 둘 다 섹션 8개 정확히 분리 | pypdfium2 기본 |
| Docling | 첫 실행에 Hugging Face에서 배치 분석 모델을 받아야 함. 여기선 그 주소가 막혀 시간 측정 못 함 | 네 맥에서 처음 한 번은 인터넷 연결 필요. 준비물에 추가 |
| LaTeXML 형식 HTML 500KB, 섹션 48개 (합성) | selectolax 2ms, bs4+lxml 56ms | selectolax로 변경 |
| 하이라이터 (수식·코드 보호) | 테스트 6개 모두 통과: `$..$`, `$$..$$`, `\(..\)`, 백틱 안은 표시 안 함, 긴 용어 우선, 단어 경계, 숨김 | 규칙 그대로 Step 6 테스트로 |
| 하이라이터 속도 | 5.3만 자, 용어 40개, 표시 3천여 개에 207ms | 겹침 검사를 매번 전체 목록과 비교해서 느림. 정렬된 구간으로 검사하게 바꾸고 기준을 50ms로 |
| 첫 화면 번들 | 284KB (gzip 89KB) | 괜찮음 |
| 리더 화면 (마크다운·수식·HoverCard·Drawer) | 551KB (gzip 167KB) + KaTeX 글꼴 | 지연 로드로 첫 화면과 분리 |
| 원본 PDF 화면 (pdf.js + 펜) | 443KB (gzip 133KB) + 워커 1.27MB | 앱 안에 들어가니 다운로드 문제 없음. 웹에선 지연 로드 |
| 로그인 (Supabase) | 219KB (gzip 57KB) | 로컬 모드에선 아예 안 불러옴 |
| 전체 빌드 폴더 | 3.9MB, 빌드 0.8초 | APK 크기에 큰 부담 없음 |
| Python 3.15 / 3.14 설치 | 둘 다 백엔드 전체(Docling·torch 포함) 설치와 import 성공 | OCR 휠 때문에 3.14 |
| Node 26 + Capacitor CLI | 9.2.1 설치·실행 확인 | Node 26 LTS로 변경 |

실제 arXiv 논문 20편 실측(G1)은 실측 대기야. 결과가 나오면 여기에 섹션 분리율, 수식 보존율, 쪽당 시간을 채워. LLM 시간은 공식 자료로만 추정했어. Ollama 블로그(2026-03-30)에 따르면 MLX 엔진에서 32GB 넘는 맥 기준 초당 1,851토큰 읽기, 134토큰 생성(모델 qwen3.5-35b-a3b). 섹션 하나에 입력 3천, 출력 1.2천 토큰이면 약 11초야. 네 맥에서 확인하는 명령: `ollama run gemma4:26b --verbose` 후 아무 문단이나 넣고 eval rate를 보면 돼.

최종본 기준 재실행 (2026-12-23)

| 측정 | 결과 |
| --- | --- |
| 백엔드 최종 의존성 (기본 + dev + pdf + ocr 그룹, Python 3.14) | 192개 패키지 해석 1.7초, 설치·import 성공. rapidocr·onnxruntime 포함 |
| py-fsrs 6.3.4 | 새 카드 Good → 10분 뒤 복습. 같은 기록이면 같은 날짜(결정적) 확인 |
| 프론트 최종 패키지 (Node 26.15.1) | Capacitor 플러그인 4개, Tauri api·dialog·fs·updater, dexie, ts-fsrs, Playwright 1.66, axe, Testing Library 설치 충돌 없음 |
| 타입 검사·빌드·테스트 | `tsc -b` 오류 0, `vite build` 1.2초, Vitest 8개 통과, 번들 크기 위 표와 동일 |
| Tauri CLI | 2.13.1 실행 확인 (앱 빌드는 Rust가 없어 안 함) |
