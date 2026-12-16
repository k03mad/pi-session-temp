<p align="center">
  <a href="https://github.com/k03mad/pi-cmd-btw">btw</a>
  <a href="https://github.com/k03mad/pi-cmd-context">context</a>&thinsp;│&thinsp;<a href="https://github.com/k03mad/pi-tool-background">background</a>
  <a href="https://github.com/k03mad/pi-tool-recall">recall</a>
  <a href="https://github.com/k03mad/pi-tool-todo">todo</a>
  <a href="https://github.com/k03mad/pi-tool-web">web</a>&thinsp;│&thinsp;<a href="https://github.com/k03mad/pi-ui-bell">bell</a>
  <a href="https://github.com/k03mad/pi-ui-clean-copy">copy</a>
  <a href="https://github.com/k03mad/pi-ui-edit">edit</a>
  <a href="https://github.com/k03mad/pi-ui-footer">footer</a>
  <a href="https://github.com/k03mad/pi-ui-timer">timer</a>&thinsp;│&thinsp;<a href="https://github.com/k03mad/pi-session-name">name</a>
  <strong><code>temp</code></strong>&thinsp;│&thinsp;<a href="https://github.com/k03mad/pi-openai-fast">fast</a>&thinsp;│&thinsp;<a href="https://github.com/k03mad/pi-config-backup">backup</a>&thinsp;│&thinsp;<a href="https://github.com/k03mad/pi-prompt-code-audit">audit</a>
  <a href="https://github.com/k03mad/pi-prompt-codex-image">image</a>
</p>

# Pi Session Temp

Give each [Pi](https://pi.dev) session its own path for temporary files. Shell commands and extensions can use `$PI_SESSION_TEMP` without leaving scratch files in your project.

![Two Pi sessions showing different paths for the same echo "$PI_SESSION_TEMP" command](./screenshot.png)

## Install

```bash
pi install npm:@k03mad/pi-session-temp
```

## Usage

Inside Pi, run `!echo "$PI_SESSION_TEMP"`. The variable is set in Pi and inherited by its child processes, not by the terminal that launched it.

- Saved sessions use `~/.pi/temp/<session-file-name>/` without the `.jsonl` extension. Resuming the same file reuses that path.
- Sessions without a file use the session ID instead. A new session gets a new path.
- The extension sets the variable without creating or deleting directories. Create a directory when you need it and remove it when you are done.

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
    "prompt": true
  }
}
```

- `directory` accepts an absolute path or a path starting with `~/`.
- `prompt` tells Pi to store temporary files in `$PI_SESSION_TEMP/tasks/<task>/`. Set it to `false` to keep the environment variable without adding instructions to the system prompt.
