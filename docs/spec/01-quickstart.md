## 5분 시작 가이드

1. 맥에 Claude Code와 Ollama를 깔고 `ollama pull gemma4:26b`를 걸어 둠(받는 데 시간이 걸려서 먼저).
2. 파일 묶음의 `hoverpaper/` 폴더를 통째로 복사해(숨김 폴더 `.claude/` 포함). 묶음이 없으면 이 문서를 `SPEC.md`로, 아래 “CLAUDE.md와 설정 파일 전문”의 루트 CLAUDE.md, `.claude/settings.json`, 스킬 4개, 훅 스크립트 2개, `docs/folder-rules/`의 폴더별 CLAUDE.md를 같은 경로로 저장해.
3. 터미널에서 `cd hoverpaper && git init && git add -A && git commit -m "docs: 명세 추가"`.
4. `claude`를 실행하고 "시작 프롬프트"(문서 뒤쪽) 한 줄을 붙여 넣어.
5. Claude Code가 M0에서 `scripts/setup-mac.sh`를 만들면 그걸 네가 실행해: 설치할 목록을 먼저 보여 주고 y/n을 물어. 그 뒤 `npm run doctor`가 빠진 게 없다고 하면 끝.

멈췄을 때: 같은 폴더에서 `claude --continue`로 이전 대화를 이어 가거나, 새로 `claude`를 열고 시작 프롬프트를 다시 넣으면 PROGRESS.md를 보고 이어가.
