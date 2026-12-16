#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/.."

agent=$(mktemp -d "${TMPDIR:-/tmp}/pi-demo.XXXXXXXX")
trap 'rm -rf -- "$agent"' EXIT
export PI_CODING_AGENT_DIR="$agent"
printf '%s\n' '{"theme":"dark","quietStartup":true,"tuiMode":"fullscreen"}' > "$agent/settings.json"

if [ "${1:-}" = --compare ]; then
  unset PI_DEMO_FIRST_TEMP
  set -- -e ./demo/preview.ts
else
  set --
fi

pi --offline --model openai/gpt-5 --no-session --no-extensions --no-mcp --no-approve \
  --no-skills --no-context-files --no-prompt-templates -e ./index.ts "$@"
