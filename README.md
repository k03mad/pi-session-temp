[cmd-btw](https://github.com/k03mad/pi-cmd-btw/blob/master/README.md) · [cmd-context](https://github.com/k03mad/pi-cmd-context/blob/master/README.md)\
[prompt-code-audit](https://github.com/k03mad/pi-prompt-code-audit/blob/master/README.md) · [prompt-codex-image](https://github.com/k03mad/pi-prompt-codex-image/blob/master/README.md) · [prompt-deps-rollout](https://github.com/k03mad/pi-prompt-deps-rollout/blob/master/README.md)\
[tool-background](https://github.com/k03mad/pi-tool-background/blob/master/README.md) · [tool-recall](https://github.com/k03mad/pi-tool-recall/blob/master/README.md) · [tool-reload](https://github.com/k03mad/pi-tool-reload/blob/master/README.md) · [tool-todo](https://github.com/k03mad/pi-tool-todo/blob/master/README.md) · [tool-web](https://github.com/k03mad/pi-tool-web/blob/master/README.md)\
[ui-bell](https://github.com/k03mad/pi-ui-bell/blob/master/README.md) · [ui-clean-copy](https://github.com/k03mad/pi-ui-clean-copy/blob/master/README.md) · [ui-edit](https://github.com/k03mad/pi-ui-edit/blob/master/README.md) · [ui-footer](https://github.com/k03mad/pi-ui-footer/blob/master/README.md) · [ui-rounded](https://github.com/k03mad/pi-ui-rounded/blob/master/README.md) · [ui-shell](https://github.com/k03mad/pi-ui-shell/blob/master/README.md) · [ui-sidebar](https://github.com/k03mad/pi-ui-sidebar/blob/master/README.md) · [ui-timer](https://github.com/k03mad/pi-ui-timer/blob/master/README.md)\
[session-name](https://github.com/k03mad/pi-session-name/blob/master/README.md) · **`session-temp`**\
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
- Sessions without a file use the session ID instead. A new session gets a new path.
- Pi sets the path without creating the temporary directory. Create it when needed.
- `/temp` shows storage usage. Cleanup limits and estimates appear only when cleanup is enabled.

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
      "includeSessions": false,
      "maxAge": "21d",
      "maxSize": "16GB"
    }
  }
}
```

- `directory` accepts an absolute path or a path starting with `~/`.
- `prompt` tells Pi to store temporary files in `$PI_SESSION_TEMP/tasks/<task>/`. Set it to `false` to keep the environment variable without adding instructions to the system prompt.

## Cleanup

![The /temp command showing storage usage and limits with cleanup enabled](https://raw.githubusercontent.com/k03mad/pi-session-temp/master/cleanup.svg)

Cleanup is disabled by default. When enabled, it runs on session start and skips only the current session. Sessions open in other Pi instances can be removed. The extension creates no tracking files or directories.

- `maxAge` measures time since the session file was last modified (`12h`, `21d`).
- `maxSize` limits total storage (`500MB`, `16GB`). Cleanup removes the least recently modified sessions first.
- Set either limit to `null` to disable it.

Limits apply to saved sessions’ temp directories. **`includeSessions: true` also counts and permanently deletes their history.** When a limit is exceeded, this option also removes empty project folders from `sessions/`.

**Use a dedicated `directory`.** When a limit is exceeded, cleanup also deletes loose files and folders without a matching session, regardless of name.
