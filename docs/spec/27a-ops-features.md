### 운영 기능 7개: 어느 M에 들어가나

아래는 위 표의 해당 M에 할 일과 완료 기준으로 더해져. 1·4·5번은 필수라 앞쪽 M에 둬.

| # | 기능 | 어떻게 | M | 완료 기준 |
| --- | --- | --- | --- | --- |
| 1 | 앱 스스로 업데이트 | 데스크톱: Tauri updater 플러그인. 맥 백엔드가 `/updates/latest.json`과 설치 파일을 서빙해서 GitHub 없이 동작. Tauri는 업데이트 서명을 끌 수 없어서 서명 키가 필요해(네가 만듦). 안드로이드: 앱이 `/updates/android.json`의 버전을 보고 새 APK 링크를 띄움, 설치는 시스템 설치 화면에서 네가 누름. 아이패드: 항상 맥에서 최신을 받음 | M8, M9 | 버전 비교·latest.json 형식 테스트. 서명 키가 없으면 업데이트 파일 없이 빌드하고 PROGRESS.md에 기록 |
| 4 | "이 설명 틀렸어" 신고 | 설명 카드에 버튼. 누르면 그 캐시 항목을 제외 표시하고 다음에 다시 분석, 신고 내용은 `eval/reported.jsonl`에 쌓여서 평가 세트 후보가 됨 | M3, M6 | 신고 후 같은 요청이 캐시를 못 씀 · reported.jsonl 줄 추가 |
| 5 | 백업·내보내기 | 단어장·밑줄·메모를 CSV, Anki가 가져오는 탭 구분 텍스트, 마크다운, 전체 JSON으로. 전체 JSON은 다시 가져오기 가능. 맥은 매일 SQLite 백업을 `data/backups/`에 14개까지 | M4, M6 | 내보낸 JSON을 빈 DB에 가져오면 원래와 같음 · 백업 15번째에 가장 오래된 것 삭제 |
| 3 | 맥 꺼짐 때 분석 대기 | 분석 요청도 보낼 목록에 쌓고 "맥 연결 안 됨, 분석 대기 2개" 표시. 연결되면 자동 전송, 이미 분석된 캐시는 바로 보임 | M6, M7 | E2E: 서버 끄고 분석 요청 → 대기 표시 → 서버 켜면 완료 |
| 6 | 참고문헌 미리보기 | 본문의 \[12\]를 누르면 논문 안 참고문헌 항목을 바로 보여 줌(네트워크 없음). "요약 보기"를 누르면 Semantic Scholar API로 초록을 찾아 캐시. 키 없이 쓰면 모든 사용자가 초당 1000건을 나눠 쓰는 제한이라 실패할 수 있고, 그때는 참고문헌 글만 보여 줌 | M10 | fixture HTML에서 \[n\] → 항목 연결 테스트 · API는 목으로 성공·429·타임아웃 |
| 7 | 내 기록 전체 검색 | SQLite FTS5로 모든 논문의 밑줄 글자·메모·용어·표현 검색. 결과를 누르면 그 논문 그 자리로 | M10 | 3편에 나눠 넣은 단어가 한 번에 검색됨 · 지운 항목은 안 나옴 |
| 2 | 모델 다운로드 관리 | 폰 안 LLM을 넣을 때의 규칙만 정해 둠: 와이파이에서만 받기, 받기 전에 남은 공간이 모델의 2배 이상인지 확인, 배터리 20% 아래거나 충전 중이 아니면 맥으로 보냄. 실제 구현은 M16(아래 M16의 다운로드·배터리 규칙이 우선) | M16 | M16 완료 기준 표 그대로 |

추가 테이블: `explanation_reports(id, user_id, cache_key, term, reason, created_at)`, FTS5 가상 테이블 `search_index(kind, ref_id, paper_id, text)`, `reference_cache(key, title, abstract, fetched_at)`. 추가 API: `POST /reports`, `GET /search?q=`, `GET /papers/{id}/references/{n}`, `GET /export?format=csv|anki|md|json`, `POST /import`, `GET /updates/latest.json`, `GET /updates/android.json`.
