#!/usr/bin/env bash
# 무엇: 맥에서 빠진 개발 도구를 보여 주고, y를 누른 것만 설치한다.
# 왜: 내 컴퓨터 설정을 바꾸는 일이라 항목마다 사람이 고른다. sudo는 쓰지 않는다.
# 사용: bash scripts/setup-mac.sh [--dry-run]
set -euo pipefail

DRY_RUN=0
if [[ "${1:-}" == "--dry-run" ]]; then
  DRY_RUN=1
fi

missing=0

node_ok() {
  command -v node >/dev/null 2>&1 && [[ "$(node -v)" == v26* ]]
}

# 인자: 이름, 대략 용량, 설치 명령
offer() {
  local name="$1" size="$2" cmd="$3" answer=""
  missing=$((missing + 1))
  echo "- 없음: ${name} (약 ${size}) → ${cmd}"
  if [[ "$DRY_RUN" -eq 1 ]]; then
    return 0
  fi
  if ! command -v brew >/dev/null 2>&1; then
    echo "  Homebrew가 없어요. https://brew.sh 에서 먼저 설치하세요."
    return 0
  fi
  read -r -p "  지금 설치할까요? [y/N] " answer
  if [[ "$answer" == "y" || "$answer" == "Y" ]]; then
    $cmd
  else
    echo "  건너뜀"
  fi
}

echo "HoverPaper 도구 점검"
command -v uv >/dev/null 2>&1 || offer "uv (Python 관리)" "40MB" "brew install uv"
node_ok || offer "Node.js 26" "200MB" "brew install node@26"
command -v gitleaks >/dev/null 2>&1 || offer "gitleaks (키 유출 검사)" "20MB" "brew install gitleaks"
command -v cargo >/dev/null 2>&1 || offer "rustup (데스크톱 앱용)" "1.5GB" "brew install rustup"

echo
echo "직접 내려받아야 하는 것 (없어도 되는 기능만 건너뜀)"
command -v ollama >/dev/null 2>&1 || echo "- Ollama: https://ollama.com/download"
[[ -d "/Applications/Android Studio.app" ]] || echo "- Android Studio (안드로이드 앱용): https://developer.android.com/studio"

if [[ "$missing" -eq 0 ]]; then
  echo "빠진 명령줄 도구가 없어요."
fi
if [[ "$DRY_RUN" -eq 1 ]]; then
  echo "(--dry-run: 아무것도 설치하지 않았어요)"
fi
