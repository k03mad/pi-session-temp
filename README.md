<p align="center">
  <a href="https://github.com/k03mad/pi-cmd-btw">cmd-btw</a> · <a href="https://github.com/k03mad/pi-cmd-context">cmd-context</a><br>
  <a href="https://github.com/k03mad/pi-prompt-code-audit">prompt-code-audit</a> · <a href="https://github.com/k03mad/pi-prompt-codex-image">prompt-codex-image</a> · <a href="https://github.com/k03mad/pi-prompt-deps-rollout">prompt-deps-rollout</a><br>
  <a href="https://github.com/k03mad/pi-tool-background">tool-background</a> · <a href="https://github.com/k03mad/pi-tool-recall">tool-recall</a> · <a href="https://github.com/k03mad/pi-tool-reload">tool-reload</a> · <a href="https://github.com/k03mad/pi-tool-todo">tool-todo</a> · <a href="https://github.com/k03mad/pi-tool-web">tool-web</a><br>
  <a href="https://github.com/k03mad/pi-ui-bell">ui-bell</a> · <a href="https://github.com/k03mad/pi-ui-clean-copy">ui-clean-copy</a> · <a href="https://github.com/k03mad/pi-ui-edit">ui-edit</a> · <a href="https://github.com/k03mad/pi-ui-footer">ui-footer</a> · <a href="https://github.com/k03mad/pi-ui-rounded">ui-rounded</a> · <a href="https://github.com/k03mad/pi-ui-shell">ui-shell</a> · <a href="https://github.com/k03mad/pi-ui-sidebar">ui-sidebar</a> · <a href="https://github.com/k03mad/pi-ui-timer">ui-timer</a><br>
  <a href="https://github.com/k03mad/pi-session-name">session-name</a> · <strong><code>session-temp</code></strong><br>
  <a href="https://github.com/k03mad/pi-agents-md">agents-md</a> · <a href="https://github.com/k03mad/pi-config-backup">config-backup</a> · <a href="https://github.com/k03mad/pi-openai-fast">openai-fast</a>
</p>

# Pi Session Temp

Give each [Pi](https://pi.dev) session its own path for temporary files. Shell commands and extensions can use `$PI_SESSION_TEMP` without leaving scratch files in your project.

![Two Pi sessions showing different paths for the same echo "$PI_SESSION_TEMP" command](./screenshot.svg)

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

![The /temp command showing storage usage and limits with cleanup enabled](./cleanup.svg)

Cleanup is disabled by default. When enabled, it runs on session start and skips only the current session. Sessions open in other Pi instances can be removed. The extension creates no tracking files or directories.

- `maxAge` measures time since the session file was last modified (`12h`, `21d`).
- `maxSize` limits total storage (`500MB`, `16GB`). Cleanup removes the least recently modified sessions first.
- Set either limit to `null` to disable it.

Limits apply to saved sessions’ temp directories. **`includeSessions: true` also counts and permanently deletes their history.** When a limit is exceeded, this option also removes empty project folders from `sessions/`.

**Use a dedicated `directory`.** When a limit is exceeded, cleanup also deletes loose files and folders without a matching session, regardless of name.
