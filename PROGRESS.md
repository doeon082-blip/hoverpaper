# PROGRESS

## 지금
- G1·M1~M7 완료. M8(데스크톱 앱) 시작. G2는 마지막 모델(gemma4:31b)을 뒤에서 재는 중

## 끝난 마일스톤
| M | 커밋 | 메모 |
| --- | --- | --- |
| M0 | 926d1ca | gitleaks만 미실행(TODO-1) |
| G1 | c06ba87 | 기본 파서 mineru(basic). 수식 기준 미달(TODO-5) |
| M1 | [M4] 커밋 | 보안 테스트 7개, 사용자 격리, 마이그레이션 2회 |
| M2 | [M4] 커밋 | arXiv HTML→PDF 대체, 업로드 30MB, 원본 보관 |
| M3 | [M4] 커밋 | ollama·gemini·fake, 캐시·재시도·한도·신고 |
| M4 | [M4] 커밋 | 동기화 시나리오 6개, 내보내기·가져오기, 매일 백업 |
| M5 | 28f3fbb | 정답 45개(섹션 9개), run_eval. fake로 표 생성 확인, 실제 모델은 G2에서 |
| M6 | 1dc56ba | 라이브러리·리더·원본 PDF·단어장·설정, 필기, 오프라인 대기. 점검표 M6 항목 테스트 |
| M7 | 15f2cee | Playwright 8개(시나리오 5 + 접근성 3 테마), axe 위반 0, 번들 108/181/134KB |

M7 뒤에 실제 화면을 눈으로 보고 고친 것: 원본 PDF 글자 층이 5% 어긋남(a1338aa), 본문 반복 문장이 머리글로 지워짐(4a11644).

## G1 실측 (2026-12-23, 논문 20편 659쪽, HTML 비교 19편)
기준: 섹션 제목 90% · 블록 수식 90% · 인라인 수식 50% · 쪽당 5초. 원자료는 `backend/bench/results/g1.json`.

| 파서 | 섹션 제목 | 섹션 수 ±1 | 블록 수식 | 인라인 수식 | 쪽당 | 최대 메모리 | 통과 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| mineru (basic) | 95.5% | 89.5% | 76.7% | 43.7% | 0.83초 | 5.8GB | 아니오(수식) |
| pypdfium2 | 91.9% | 84.2% | 0% | 0% | 0.004초 | 0.03GB | 아니오(수식) |
| mineru-vlm (standard) | 95.5% | 89.5% | 76.7% | 45.4% | 1.39초 | 6.09GB | 아니오(수식) |

Docling은 재지 않음.

## TODO
- TODO-1 (M0): `pre-commit run --all-files`의 gitleaks-system이 `Executable gitleaks not found`로 실패. ruff 훅은 통과. 사람이 gitleaks를 설치해야 함. 그동안 git 훅은 설치하지 않고, 커밋 전에 비밀값 패턴을 직접 검색함.
- TODO-5 (G1): MinerU basic의 수식 보존이 기준에 못 미침(블록 76.7%/90%, 인라인 43.7%/50%). 섹션 분리가 가장 높아 기본값으로 둠. HTML 정답에는 표 안의 `±`·`×` 같은 기호와 행 단위로 나뉜 수식이 들어 있어 실제 손실보다 낮게 나올 수 있음(기준은 바꾸지 않음). `PDF_PARSER=mineru-vlm`(standard)도 재 봤지만 블록 76.7%로 같고 인라인 45.4%라 기준 미달이며 더 느림.
- 참고: 갱신됐다는 새 CLAUDE.md·docs/spec 파일은 이 폴더에서 확인되지 않음(파일은 처음 상태). 대화로 전달된 내용대로 진행했고 TODO-2~4(파서 기본값, G1 기준, 섹션 0개 HTML→PDF)는 G1·M2에서 반영함.
- 참고: M1~M4는 코드가 서로 물려 있어 마일스톤마다 커밋하지 못하고 한 번에 커밋함.

## 사람 확인 대기
- M0: `bash scripts/setup-mac.sh` → `cd backend && uv run pre-commit install && uv run pre-commit run --all-files` → `npm run doctor`
- M6: 실제 마우스·터치 화면·펜에서 설명 카드, 아래 시트, 필압과 손바닥 무시 확인

## 재시도 횟수

## 다음 할 일
- M8 Tauri 설정·PDF 연결·업데이트 파일, M9 Capacitor. G2가 끝나면 결과 커밋
