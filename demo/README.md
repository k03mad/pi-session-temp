# Demo

```bash
./demo/run.sh --compare
```

Press `Enter` to run `/new` and compare `$PI_SESSION_TEMP` across two sessions. Press `Ctrl+D` to exit.

To check manually, run `./demo/run.sh` and enter `!echo "$PI_SESSION_TEMP"` in Pi. Repeat after `/reload` (same path) and `/new` (different path).

## Screenshot

```bash
./demo/screenshot.sh
```

Requires ImageMagick 7. Rebuilds `screenshot.png` from `demo/original.png`.
