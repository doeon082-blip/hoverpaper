# backend 규칙
- Python 3.14, FastAPI, uv. 명령은 이 폴더에서: uv run pytest -q / uv run ruff check . / uv run mypy app
- 느린 테스트(Docling·MinerU)는 @pytest.mark.slow. 기본 실행에서 제외.
- 의존 방향: routes → services/sync → ingest/llm/repo. repo 함수 첫 인자는 user_id.
- 외부 호출(arXiv, Ollama, Gemini, Semantic Scholar)은 테스트에서 respx 목이나 fake provider.
- 마이그레이션을 바꾸면 sqlite·supabase 둘 다 + 컬럼 이름 일치 테스트.
- 금지: httpx 버전 고정, 사용자 URL 직접 요청, 토큰 원문 저장, print 디버깅(로깅 사용).
