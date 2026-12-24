#!/usr/bin/env bash
# 무엇: 로컬 모드 서버를 띄워 논문 1편을 올리고 해설을 받은 뒤 끈다. 끝까지 되면 0으로 끝난다.
# 왜: 단위 테스트가 못 잡는 "실제로 켜지고 한 바퀴 도는가"를 명령 하나로 확인하려고(M15).
#
# 임시 폴더만 쓰고 backend/.env와 backend/data는 읽지 않는다. 기본은 가짜 모델이라 네트워크를 쓰지 않는다.
# 실제 모델로 보려면: LLM_PROVIDER=ollama PDF_PARSER=mineru bash scripts/smoke.sh
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
PORT=${SMOKE_PORT:-8798}
BASE="http://127.0.0.1:$PORT"
WORK=$(mktemp -d)
SERVER=""

cleanup() {
  if [[ -n "$SERVER" ]]; then
    kill "$SERVER" 2>/dev/null || true
    wait "$SERVER" 2>/dev/null || true
  fi
  rm -r "$WORK"
}
trap cleanup EXIT

fail() {
  echo "실패: $1" >&2
  echo "--- 서버 로그" >&2
  tail -20 "$WORK/server.log" >&2 || true
  exit 1
}

cd "$ROOT/backend"
# --inexact: 그냥 sync하면 따로 설치해 둔 PDF·OCR 묶음이 지워진다.
uv sync --quiet --inexact
PYTHON="$ROOT/backend/.venv/bin/python"

# 이미 그 포트를 쓰는 서버가 있으면 그것을 점검한 것처럼 보일 수 있다.
if curl -fsS "$BASE/health" >/dev/null 2>&1; then
  echo "실패: $PORT 포트를 이미 쓰고 있어요. SMOKE_PORT로 다른 번호를 골라 주세요." >&2
  exit 1
fi

echo "1) 서버 켜기 ($BASE)"
HOVERPAPER_ENV_FILE=/dev/null APP_MODE=local \
  LLM_PROVIDER="${LLM_PROVIDER:-fake}" PDF_PARSER="${PDF_PARSER:-pypdfium2}" \
  SQLITE_PATH="$WORK/local.db" UPLOAD_DIR="$WORK/uploads" \
  "$PYTHON" -m uvicorn app.main:app --host 127.0.0.1 --port "$PORT" >"$WORK/server.log" 2>&1 &
SERVER=$!
for _ in $(seq 1 60); do
  kill -0 "$SERVER" 2>/dev/null || fail "서버가 꺼졌어요"
  curl -fsS "$BASE/health" >"$WORK/health.json" 2>/dev/null && break
  sleep 0.5
done
[[ -s "$WORK/health.json" ]] || fail "30초 안에 /health 답이 없어요"
cat "$WORK/health.json" && echo

echo "2) 논문 1편 올리기"
"$PYTHON" -c 'import sys; from tests.pdf_factory import paper_pdf; sys.stdout.buffer.write(paper_pdf())' \
  >"$WORK/paper.pdf"
curl -fsS -F "file=@$WORK/paper.pdf" "$BASE/papers/upload" >"$WORK/paper.json" || fail "업로드"
read -r ID SECTIONS < <("$PYTHON" -I -c '
import json, sys
paper = json.load(open(sys.argv[1]))
print(paper["id"], len(paper["sections"]))' "$WORK/paper.json")
echo "   섹션 $SECTIONS개"
[[ "$SECTIONS" -ge 2 ]] || fail "섹션을 나누지 못했어요"

echo "3) 해설 받기"
curl -fsS -X POST "$BASE/papers/$ID/sections/1/analyze" >"$WORK/analysis.json" || fail "해설"
"$PYTHON" -I -c '
import json, sys
result = json.load(open(sys.argv[1]))
print("   용어", len(result["terms"]), "개 · 모델", result["model"])
sys.exit(0 if result["terms"] else 1)' "$WORK/analysis.json" || fail "용어가 하나도 없어요"

echo "4) 다시 열면 저장된 해설"
curl -fsS "$BASE/papers/$ID/sections/1/analysis" >/dev/null || fail "저장된 해설을 못 찾아요"
curl -fsS "$BASE/papers/$ID/export" | grep -q "Widgets" || fail "내보내기"

if [[ -f "$ROOT/frontend/dist/index.html" ]]; then
  echo "5) 서버가 화면도 주는지"
  curl -fsS "$BASE/" | grep -q "HoverPaper" || fail "화면"
fi

echo "점검 통과"
