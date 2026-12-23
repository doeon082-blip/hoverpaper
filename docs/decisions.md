# 결정 기록

애매했던 것을 한 줄씩. 형식: 날짜 · M · 결정 — 이유.

- 2026-12-23 · M0 · uv 0.11.32를 그대로 씀(명세는 0.14) — 설치돼 있는 버전으로 잠금 파일이 정상 생성되고, 도구 설치는 사람이 하는 일.
- 2026-12-23 · M0 · Toast의 next-themes를 빼고 앱 설정의 테마를 속성으로 받음 — 테마 관리 위치를 하나로.
- 2026-12-23 · G1 · pypdf 7.4 → 7.2 — mineru 4.4.6의 의존 패키지 docvortex가 pypdf<7.3을 요구(위험 대응표의 '한 단계 낮춤').
- 2026-12-23 · G1 · 먼저 MinerU basic·pypdfium2를 재고, basic이 수식 기준에 못 미쳐 MinerU standard를 추가 실측. Docling은 재지 않음 — 수식 인식을 켜면 훨씬 느려 20편 실측 비용이 큼.
- 2026-12-23 · M1 · LOCAL_DEV_TOKEN은 인증에 쓰지 않음 — 루프백은 토큰 없이 허용하고 네트워크에서는 기기 토큰만 받음(19-apps-sync가 16-defaults보다 구체적).
- 2026-12-23 · M1 · 파일 구조에 없는 app/security.py(네트워크 규칙)와 app/serve.py(듣는 주소 전환) 추가 — 라우트·설정과 책임이 달라서.
- 2026-12-23 · G1 · 섹션 분리 성공률은 HTML 섹션 '제목'이 파서 결과에 있는 비율로 잼(±1개 비율도 같이 기록) — 명세 갱신의 '섹션 제목 90%'.
- 2026-12-23 · M2 · 업로드 상한은 30MB — API 표(15MB)와 확정 기본값(30MB)이 달라 확정 기본값을 따름.
- 2026-12-23 · M2 · '15쪽 PDF 1초 안'은 pypdfium2에 적용 — 기본 파서 MinerU는 모델을 올려 수십 초 걸림.
- 2026-12-23 · M3 · SectionAnalysis에 provider·level·cache_key·cached·phrases·question을 더함 — 신고와 화면 표시에 필요.
- 2026-12-23 · M4 · 파일 구조에 없는 routes/export.py·services/backup.py·routes/devices.py 추가 — 책임 분리.
- 2026-12-23 · M4 · 지워지지 않은 '버튼' 상태는 뒤의 펜 밑줄이 덮지 못함 — 19-apps-sync의 '버튼이 펜보다 우선'을 시각과 무관하게 적용.
- 2026-12-23 · M6 · 번들 기준은 화면마다 새로 받는 JS(gzip)로 잰다(명세의 실측과 같은 방식). 리더는 KaTeX 포함, 첫 화면을 그린 뒤 받는 동기화(Dexie)·알림은 따로 표시.
- 2026-12-23 · M6 · 명세 파일 구조에 없는 frontend 파일(lib/types·settings·messages 등, sync/status, hooks, pdf/words·path·textLayer)은 책임을 나누려고 더함. REPORT에 적는다.
- 2026-12-23 · G1 · MinerU standard(VLM)는 블록 수식 76.7%로 basic과 같고 인라인만 45.4%(+1.7%p), 쪽당 1.39초 — 기본값은 basic 유지.
- 2026-12-23 · G2 · 기본 모델 qwen3.5:9b — 순서상 처음 통과(gemma4:26b 미설치), 섹션당 32초로 31b(53초)보다 빠름
- 2026-12-23 · M8 · /updates/*는 토큰 없이 받음 — 업데이터·브라우저가 토큰을 못 붙임(설치 파일은 비밀 아님, 사설망 규칙은 적용)
