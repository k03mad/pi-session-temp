# Demo

## Compare two sessions

Run `./demo/run.sh --compare` and press `Enter` to submit the prefilled `/new` command. The demo runs `echo "$PI_SESSION_TEMP"` in each session and shows both results together, replacing the home directory with `~`. Press `Ctrl+D` to exit.

Only this preview adds a widget. The extension itself does not change the UI.

## Check the variable manually

Run `./demo/run.sh` from the repository root with [Pi](https://pi.dev) on your PATH. The demo uses a temporary Pi profile with the default settings.

1. In Pi, enter `!echo "$PI_SESSION_TEMP"` to see the session path.
2. Run `/reload` and repeat the command. The path stays the same.
3. Run `/new` and repeat the command. The new session gets a different path.

Press `Ctrl+D` in the empty editor to exit. No model request or directory creation is needed to inspect the variable.

## Screenshot

Run `./demo/screenshot.sh` with ImageMagick 7 to rebuild `screenshot.png` from `demo/original.png`. The script trims unused space, adds a blank line between sessions and highlights both paths. The blue outlines and dimming are not part of Pi. If you replace the original, remove private data and metadata first and adjust the pixel coordinates in the script.
