#!/usr/bin/env bash
# 別リポジトリ wataseryo/betsuhan3d の最新版を games/betsuhan3d/ に取り込む。
#
# 「別班 特務作戦 3D」だけは単体リポジトリでも開発しているため、
# あちらを直したらこのスクリプトを走らせてポータル側へ反映する。
#
#   ./tools/sync-betsuhan3d.sh
#
# 実行後に git status で差分を確認してコミットすること。

set -euo pipefail

REPO="https://github.com/wataseryo/betsuhan3d.git"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DEST="$ROOT/games/betsuhan3d"

# 消す対象を取り違えないための保険
case "$DEST" in
  */games/betsuhan3d) ;;
  *) echo "想定外の取り込み先です: $DEST" >&2; exit 1 ;;
esac

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

git clone --depth 1 "$REPO" "$TMP/src" >/dev/null 2>&1
COMMIT="$(git -C "$TMP/src" rev-parse --short HEAD)"

rm -rf "$DEST"
mkdir -p "$DEST"
cp "$TMP/src/index.html" "$TMP/src/soldier.json" "$DEST/"
cp -R "$TMP/src/lib" "$DEST/"

echo "取り込み元のコミット: $COMMIT"
echo "games/betsuhan3d/ を更新しました。git status で差分を確認してください。"
