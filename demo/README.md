# Demo

```bash
./demo/run.sh --compare
```

Press `Enter` to run `/new` and compare `$PI_SESSION_TEMP` across two sessions. Press `Ctrl+D` to exit.

To check manually, run `./demo/run.sh` and enter `!echo "$PI_SESSION_TEMP"` in Pi. Repeat after `/reload` (same path) and `/new` (different path).

Run `./demo/run.sh --stats` and press `Enter` to run `/temp` with sample data in an isolated profile. Cleanup is disabled. Press `Ctrl+D` to exit.

## Screenshots

```bash
./demo/screenshot.sh
```

Requires ImageMagick 7. Rebuilds `screenshot.png` and `cleanup.png` from the terminal frame in `demo/original.png` and the rendered `/temp` output in `demo/report.png`.
