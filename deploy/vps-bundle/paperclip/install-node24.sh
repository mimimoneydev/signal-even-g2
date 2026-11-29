#!/usr/bin/env bash
set -euo pipefail

DEST="${1:-/opt/node24}"
ARCH="$(uname -m)"
case "$ARCH" in
  x86_64) PLATFORM=linux-x64 ;;
  arm64|aarch64) PLATFORM=linux-arm64 ;;
  *) echo "Unsupported architecture: $ARCH" >&2; exit 1 ;;
esac

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
BASE="https://nodejs.org/dist/latest-v24.x"

FILE="$(curl -fsSL "$BASE/SHASUMS256.txt" | awk -v p="$PLATFORM" '$2 ~ p {print $2; exit}')"
if [ -z "$FILE" ]; then
  echo "Could not find a Node 24 tarball for $PLATFORM" >&2
  exit 1
fi

curl -fsSLo "$TMP/$FILE" "$BASE/$FILE"
curl -fsSL "$BASE/SHASUMS256.txt" -o "$TMP/SHASUMS256.txt"
(cd "$TMP" && grep " $FILE$" SHASUMS256.txt | sha256sum -c -)

mkdir -p "$DEST"
tar -xJf "$TMP/$FILE" -C "$DEST" --strip-components=1
"$DEST/bin/node" -v
"$DEST/bin/npm" -v
echo "Node 24 installed at $DEST"
