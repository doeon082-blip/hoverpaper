#!/usr/bin/env bash
# 무엇: 맥에 로그인하면 HoverPaper 백엔드가 자동으로 켜지게 등록한다(launchd).
# 왜: 앱은 화면이고 분석·저장은 이 서버가 해서, 켜 두는 것을 잊지 않게.
# 사용: bash scripts/install-mac-service.sh          (등록)
#       bash scripts/install-mac-service.sh remove   (해제)
set -euo pipefail

LABEL=dev.hoverpaper.backend
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
LOG="$HOME/Library/Logs/hoverpaper.log"

if [[ "${1:-}" == "remove" ]]; then
  launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
  rm -f "$PLIST"
  echo "자동 시작을 해제했어요."
  exit 0
fi

UV="$(command -v uv)" || { echo "uv가 없어요. bash scripts/setup-mac.sh 를 먼저 실행해 주세요."; exit 1; }
mkdir -p "$(dirname "$PLIST")" "$(dirname "$LOG")"
cat > "$PLIST" <<PLIST_END
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array><string>$UV</string><string>run</string><string>python</string><string>-m</string><string>app.serve</string></array>
  <key>WorkingDirectory</key><string>$ROOT/backend</string>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict></plist>
PLIST_END
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "등록했어요. 로그: $LOG"
