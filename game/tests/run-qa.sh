#!/usr/bin/env bash
# Automated QA for Deahteyes.
# Starts Xvfb (if needed) + a local static server, then runs tests/qa.mjs.
# Usage: bash tests/run-qa.sh
set -u

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT" || exit 1
mkdir -p /tmp/opencode

export DISPLAY="${DISPLAY:-:99}"
PORT="${QA_PORT:-8765}"
BASE="http://127.0.0.1:${PORT}/index.html?debug=1"

if [ ! -f "/usr/share/vulkan/icd.d/lvp_icd.json" ] && [ -z "${VK_DRIVER_FILES:-}" ]; then
  echo "NOT: lavapipe ICD bulunamadı, Vulkan denemesi atlanacak (SwiftShader yedeği var)."
fi
if [ -z "${VK_DRIVER_FILES:-}" ] && [ -f /usr/share/vulkan/icd.d/lvp_icd.json ]; then
  export VK_DRIVER_FILES=/usr/share/vulkan/icd.d/lvp_icd.json
fi

# Xvfb for headful Chromium + software Vulkan.
if [ ! -S "/tmp/.X11-unix/X${DISPLAY#:}" ]; then
  if command -v Xvfb >/dev/null 2>&1; then
    echo "Xvfb başlatılıyor: $DISPLAY"
    Xvfb "$DISPLAY" -screen 0 1280x800x24 >/tmp/opencode/xvfb.log 2>&1 &
    XVFB_PID=$!
    sleep 1.5
  else
    echo "UYARI: Xvfb yok; headful Chromium başlatılamazsa testler duracak."
  fi
fi

# Fresh static server.
if command -v fuser >/dev/null 2>&1; then
  fuser -k "${PORT}/tcp" >/dev/null 2>&1 || true
fi
python3 -m http.server "$PORT" --bind 127.0.0.1 >/tmp/opencode/deahteyes-http.log 2>&1 &
SRV_PID=$!

cleanup() {
  kill "$SRV_PID" >/dev/null 2>&1 || true
  if [ -n "${XVFB_PID:-}" ] && [ "${KEEP_XVFB:-0}" != "1" ]; then
    kill "$XVFB_PID" >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT

READY=0
for _ in $(seq 1 60); do
  if command -v curl >/dev/null 2>&1; then
    if curl -fsS "http://127.0.0.1:${PORT}/index.html" >/dev/null 2>&1; then READY=1; break; fi
  else
    if python3 -c "import urllib.request;urllib.request.urlopen('http://127.0.0.1:${PORT}/index.html',timeout=1)" >/dev/null 2>&1; then READY=1; break; fi
  fi
  sleep 0.25
done
if [ "$READY" != "1" ]; then
  echo "HATA: statik sunucu ${PORT} portunda açılmadı. /tmp/opencode/deahteyes-http.log:"
  cat /tmp/opencode/deahteyes-http.log 2>/dev/null || true
  exit 1
fi

echo "QA başlıyor: $BASE"
echo "DISPLAY=$DISPLAY VK_DRIVER_FILES=${VK_DRIVER_FILES:-<yok>}"
if ! command -v node >/dev/null 2>&1; then
  echo "HATA: node bulunamadı (PATH). Test çalıştırılamadı."
  exit 1
fi
node -v
QA_BASE="$BASE" node "$ROOT/tests/qa.mjs"
CODE=$?

if [ -f "$ROOT/proof/qa/summary.json" ]; then
  echo "---- proof/qa/summary.json ----"
  cat "$ROOT/proof/qa/summary.json"
fi
exit "$CODE"
