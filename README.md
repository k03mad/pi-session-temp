[cmd-btw](https://github.com/k03mad/pi-cmd-btw/blob/master/README.md) · [cmd-context](https://github.com/k03mad/pi-cmd-context/blob/master/README.md)\
[prompt-code-audit](https://github.com/k03mad/pi-prompt-code-audit/blob/master/README.md) · [prompt-codex-image](https://github.com/k03mad/pi-prompt-codex-image/blob/master/README.md) · [prompt-deps-rollout](https://github.com/k03mad/pi-prompt-deps-rollout/blob/master/README.md)\
[tool-background](https://github.com/k03mad/pi-tool-background/blob/master/README.md) · [tool-reload](https://github.com/k03mad/pi-tool-reload/blob/master/README.md) · [tool-todo](https://github.com/k03mad/pi-tool-todo/blob/master/README.md) · [tool-web](https://github.com/k03mad/pi-tool-web/blob/master/README.md)\
[ui-bell](https://github.com/k03mad/pi-ui-bell/blob/master/README.md) · [ui-clean-copy](https://github.com/k03mad/pi-ui-clean-copy/blob/master/README.md) · [ui-edit](https://github.com/k03mad/pi-ui-edit/blob/master/README.md) · [ui-editor](https://github.com/k03mad/pi-ui-editor/blob/master/README.md) · [ui-footer](https://github.com/k03mad/pi-ui-footer/blob/master/README.md) · [ui-rounded](https://github.com/k03mad/pi-ui-rounded/blob/master/README.md) · [ui-shell](https://github.com/k03mad/pi-ui-shell/blob/master/README.md) · [ui-sidebar](https://github.com/k03mad/pi-ui-sidebar/blob/master/README.md)\
[session-memory](https://github.com/k03mad/pi-session-memory/blob/master/README.md) · [session-name](https://github.com/k03mad/pi-session-name/blob/master/README.md) · **`session-temp`**\
[agents-md](https://github.com/k03mad/pi-agents-md/blob/master/README.md) · [config-backup](https://github.com/k03mad/pi-config-backup/blob/master/README.md) · [openai-fast](https://github.com/k03mad/pi-openai-fast/blob/master/README.md)

# [Pi Session Temp](https://pi.dev/packages/@k03mad/pi-session-temp)

Give each [Pi](https://pi.dev) session its own path for temporary files. Shell commands and extensions can use `$PI_SESSION_TEMP` without leaving scratch files in your project.

![Two Pi sessions showing different paths for the same echo "$PI_SESSION_TEMP" command](https://raw.githubusercontent.com/k03mad/pi-session-temp/master/screenshot.svg)

## Install

```bash
pi install npm:@k03mad/pi-session-temp
```

## Usage

Inside Pi, run `!echo "$PI_SESSION_TEMP"`. The variable is set in Pi and inherited by its child processes, not by the terminal that launched it.

- Saved sessions use `~/.pi/temp/<session-file-name>/` without the `.jsonl` extension. Resuming the same file reuses that path.
- Sessions without a file use the session ID instead.
- Pi sets the path without creating the temporary directory. Create it when needed.
- `/temp` shows storage usage.

For example, run this in Pi:

```bash
!mkdir -p "$PI_SESSION_TEMP/tasks/test_run"
```

## Configuration

To override the defaults, add this section to `~/.pi/agent/ext-config.json`:

```json
{
  "session-temp": {
    "directory": "~/.pi/temp",
    "prompt": true,
    "cleanup": {
      "enabled": false,
      "temp": {"maxAge": "7d", "maxSize": "50GB"},
      "sessions": null
    }
  }
}
```

- `directory` accepts an absolute path or a path starting with `~/`.
- `prompt` tells Pi to store temporary files in `$PI_SESSION_TEMP/tasks/<task>/`. Set it to `false` to keep the environment variable without adding instructions to the system prompt.

## Cleanup

![The /temp command showing storage usage and limits with cleanup enabled](https://raw.githubusercontent.com/k03mad/pi-session-temp/master/cleanup.svg)

Set `cleanup.enabled` to `true` to run cleanup on session start. Only the current session is exempt. Sessions open in other Pi instances can be removed.

- `temp` limits saved sessions’ temporary directories. **Temp cleanup never deletes history.**
- `sessions` is off by default. Set it to `{"maxAge": "30d", "maxSize": "50GB"}` to **permanently delete old history and its matching temp directories**. These are also the defaults for `sessions: {}`. This cleanup runs first, even if `temp` is `null`.

Each section has its own `maxAge` (time since the session file was last modified) and `maxSize` (total size of that section). Cleanup removes expired items first, then the oldest remaining items until the section fits. Set a limit or a whole section to `null` to disable it.

**Upgrading:** Remove `includeSessions` and move shared `maxAge` and `maxSize` into the appropriate sections. Cleanup stays off while any old keys remain.

**Use a dedicated `directory`.** When a temp limit is exceeded, cleanup also deletes loose files and folders without a matching session, regardless of name.
