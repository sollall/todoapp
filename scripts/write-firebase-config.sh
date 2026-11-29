#!/usr/bin/env bash
# 環境変数 FIREBASE_CONFIG（Firebase コンソールの firebaseConfig の { ... } 部分）から、
# 公開するページの firebase-config.js を作る。GitHub Pages と Firebase Hosting の両方のワークフローが使う。
#   bash scripts/write-firebase-config.sh <出力先のファイル>
# FIREBASE_CONFIG が空なら何もしない（Firebase を使わず、この端末にだけ保存する版になる）
set -euo pipefail
out="$1"
cfg="$(printf '%s' "${FIREBASE_CONFIG:-}" | sed -e 's/^[[:space:]]*const[[:space:]]*firebaseConfig[[:space:]]*=[[:space:]]*//' -e 's/;[[:space:]]*$//')"
if [ -z "$cfg" ]; then
  echo "FIREBASE_CONFIG が未設定なので、Firebase は使わない（この端末にだけ保存）"
  exit 0
fi
case "$cfg" in
  \{*\}) ;;
  *) echo "::error::FIREBASE_CONFIG は { で始まり } で終わる形で入れてください"; exit 1 ;;
esac
printf '// GitHub Actions が Variables の FIREBASE_CONFIG から作ったファイル\nwindow.FIREBASE_CONFIG = %s;\n' "$cfg" > "$out"
node -e "global.window={}; require(require('path').resolve(process.argv[1])); const c=window.FIREBASE_CONFIG; if(!c||!c.apiKey||!c.projectId){console.error('::error::FIREBASE_CONFIG に apiKey と projectId が必要です'); process.exit(1)} console.log('Firebase プロジェクト: '+c.projectId)" "$out"
