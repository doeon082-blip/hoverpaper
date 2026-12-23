---
name: resume
description: 작업을 시작하거나 끊긴 뒤 다시 시작할 때. PROGRESS.md를 읽고 다음 마일스톤을 이어서 진행한다.
---
1. PROGRESS.md를 읽는다. 없으면 틀을 만들고 M0부터.
2. git log --oneline -20으로 마지막 [M번호] 커밋을 확인하고 PROGRESS.md와 다르면 git 기록을 따른다.
3. git status가 깨끗하지 않으면 바뀐 파일이 어느 M 것인지 확인하고 그 M을 이어서 끝낸다.
4. SPEC.md 색인에서 다음 M의 행과 "매번" 행을 찾아 그 docs/spec/ 파일만 읽고 시작한다. SPEC 전체를 읽지 않는다. 순서: M0 → G1 → M1~M5 → G2 → M6~M16.
