#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
echo "11fc473356566b22342ac7b93ac620fd68da0610ca62ef6e96b00ea6b8502847  tests/reference.ts" | sha256sum -c -
node tests/cli.mjs
node tests/oracle.mjs
