#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/.."

agent=$(mktemp -d "${TMPDIR:-/tmp}/pi-demo.XXXXXXXX")
trap 'rm -rf -- "$agent"' EXIT
export PI_CODING_AGENT_DIR="$(cd "$agent" && pwd -P)"
printf '%s\n' '{"theme":"dark","quietStartup":true,"tuiMode":"fullscreen"}' > "$agent/settings.json"

case "${1:-}" in
  --compare)
    unset PI_DEMO_FIRST_TEMP
    set -- --no-session -e ./demo/preview.ts
    ;;
  --stats)
    session=$(node ./demo/stats.ts "$agent")
    set -- --session "$session" -e ./demo/preview.ts
    ;;
  *) set -- --no-session ;;
esac

pi --offline --model openai/gpt-5 --no-extensions --no-mcp --no-approve \
  --no-skills --no-context-files --no-prompt-templates -e ./index.ts "$@"
