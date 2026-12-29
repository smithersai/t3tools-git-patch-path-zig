#!/usr/bin/env bash
# The reference is needed only for the comparison. Never run it before verification.
set -euo pipefail
cd "$(dirname "$0")"
rev=7434e4a745eb8b909aee6764d48bc51d79f9451e
hash=11fc473356566b22342ac7b93ac620fd68da0610ca62ef6e96b00ea6b8502847
tmp=$(mktemp ./source.XXXXXXXX)
trap 'rm -f "$tmp"' EXIT
curl -fsSL --retry 3 --max-time 60 "https://raw.githubusercontent.com/smithersai/t3code/$rev/packages/shared/src/gitPatchPath.ts" -o "$tmp"
echo "$hash  $tmp" | sha256sum -c -
mv "$tmp" reference.ts
