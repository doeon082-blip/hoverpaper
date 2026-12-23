# PROGRESS

## 지금
- M0 완료(gitleaks만 미실행), 다음 G1

## 끝난 마일스톤
| M | 커밋 | 메모 |
| --- | --- | --- |

## TODO
- TODO-1 (M0): `pre-commit run --all-files`의 gitleaks-system이 `Executable gitleaks not found`로 실패. ruff 훅은 통과. 사람이 gitleaks를 설치해야 함. 그동안 git 훅은 설치하지 않음.

## 사람 확인 대기
- M0: `bash scripts/setup-mac.sh` → `cd backend && uv run pre-commit install && uv run pre-commit run --all-files` → `npm run doctor`

## 재시도 횟수

## 다음 할 일
- G1: docs/spec/26-fixed-decisions.md대로 파서 실측
