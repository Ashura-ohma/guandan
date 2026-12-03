#!/usr/bin/env bash
# GitHub runner assets are transient and downloads may fail. Bounded retries;
# only skip the optional extra dependency install after a real Chromium launch.
set -euo pipefail
retry() {
  local attempts="$1" i; shift
  for ((i=1;i<=attempts;i++)); do
    if timeout 180 "$@"; then return 0; fi
    echo "Setup attempt $i/$attempts failed: $1" >&2
    if (( i < attempts )); then sleep "$((i*4))"; fi
  done
  return 1
}
retry 3 npx playwright install chromium
retry 3 sudo apt-get -o Acquire::Retries=2 -o Acquire::http::Timeout=20 -o Acquire::https::Timeout=20 install -y --no-install-recommends fonts-noto-cjk
probe(){
  node -e 'const {chromium}=require("playwright");(async()=>{const b=await chromium.launch();try{const p=await b.newPage();await p.setContent("<main>掼蛋</main>");if(await p.locator("main").textContent()!=="掼蛋")throw Error("browser probe mismatch")}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1})'
}
if ! probe; then
  # Some runner images do require extra shared libraries. Retain official
  # Playwright dependency installation and insist on another real launch.
  retry 2 npx playwright install-deps chromium
  probe
fi
fc-match 'sans-serif:lang=zh-cn' > /tmp/guandan-cjk-font.txt
grep -Eq 'Noto (Sans|Serif) CJK' /tmp/guandan-cjk-font.txt
cat /tmp/guandan-cjk-font.txt
