# HoverPaper 시작 파일 묶음

Claude Code에 그대로 넣는 파일들이야. SPEC.md는 목차와 마일스톤 색인이고, 본문은 docs/spec/에 절별 파일 42개로 나뉘어 있어. 시작 전 할 일은 PREFLIGHT.md.

사용법
1. 이 hoverpaper 폴더를 통째로 복사하고 PREFLIGHT.md의 굵은 항목 3개를 끝내.
2. 폴더에서 `git init && git add -A && git commit -m "docs: 명세 추가"` 후 `claude` 실행.
3. START_PROMPT.txt 한 줄을 붙여 넣으면 M0부터 M16까지 이어서 만들어.

들어 있는 것
- SPEC.md: 색인. Claude Code는 이것과 지금 마일스톤이 가리키는 docs/spec/ 파일만 읽어
- docs/spec/: 기획서 본문 (절별). 전체를 한 파일로 보려면 묶음 바깥의 SPEC-full.md나 Claude Doc
- CLAUDE.md: 루트 규칙
- docs/folder-rules/: 폴더별 CLAUDE.md 4개. 처음부터 backend/ 등에 두면 프로젝트 생성 명령이 "빈 폴더 아님"으로 멈출 수 있어서 여기 두고, Claude Code가 각 폴더를 만든 직후 복사해
- .claude/settings.json: 권한과 훅
- .claude/skills/: /resume, /milestone-close, /gate, /report
- .claude/hooks/: 파일 수정 후 린트(post-edit.mjs), 위험 명령 차단(guard-bash.mjs)
- .pre-commit-config.yaml, .gitignore
- START_PROMPT.txt, PREFLIGHT.md
