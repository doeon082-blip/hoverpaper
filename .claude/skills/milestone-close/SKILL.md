---
name: milestone-close
description: 마일스톤 하나를 끝낼 때. 테스트, 린트, 타입 검사, 커밋, PROGRESS.md 갱신을 정해진 순서로 한다.
argument-hint: [M번호]
---
$ARGUMENTS 마일스톤을 닫는다.
1. docs/spec/27-milestones.md에서 이 M의 완료 기준 명령을 전부 실행한다.
2. npm run check (백엔드·프론트 테스트, tsc -b, ruff, mypy)를 실행한다.
3. 실패하면 고치고 1부터 다시. 이 M의 재시도 횟수를 PROGRESS.md에 올리고, 3번째 실패면 TODO에 원인·다음 할 일을 적고 멈춘다(다음 M으로).
4. 통과하면 git add -A && git commit (제목 끝에 [M번호]). --no-verify 금지.
5. PROGRESS.md에 끝난 M, 커밋 해시, 다음 할 일 한 줄을 적고 커밋에 포함한다.
