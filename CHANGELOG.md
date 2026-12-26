# Changelog

## [0.5.3]

### Changed

- Updated development dependencies.

## [0.5.2]

### Changed

- Unknown `cleanup` keys now invalidate the entire `session-temp` configuration. Pi warns and uses the defaults with cleanup off.

## [0.5.1]

### Changed

- Ask Pi to use absolute paths in tool calls and chat, shortening the home directory to `~` in chat so paths work outside the current session.

## [0.5.0]

### Changed

- **Breaking:** Replace `includeSessions` and shared `maxAge` and `maxSize` with separate `cleanup.temp` and `cleanup.sessions` settings. Old settings trigger a warning and disable cleanup until updated.
- Temp cleanup defaults to `7d` and `50GB` when enabled and never deletes history. History cleanup is opt-in (`sessions: {}` defaults to `30d` and `50GB`). It removes matching temp directories before applying temp limits.
- `/temp` shows separate limits and cleanup estimates for temp and history. Notifications identify which limits triggered cleanup.

## [0.4.5]

### Changed

- Shortened the README guidance on temporary files and cleanup and reduced both screenshot sizes.

## [0.4.4]

### Changed

- Updated the README menu, package link and screenshots so they work on GitHub, npm and pi.dev.

## [0.4.3]

### Changed

- Centralized storage checks before deleting session files. Cleanup rules and configuration are unchanged.

## [0.4.2]

### Changed

- Updated development dependencies.

## [0.4.1]

### Fixed

- When a cleanup limit is exceeded, `includeSessions: true` now removes empty project folders from `sessions/`, including those left by earlier cleanups.

## [0.4.0]

### Changed

- **Use a dedicated temp directory.** When a cleanup limit is exceeded, Pi now also deletes loose files and folders without a matching session, regardless of name. Cleanup remains off by default.
- Cleanup uses the session file’s last modification time for both `maxAge` and removal order.
- Cleanup notifications show which limit triggered removal (`maxAge`, `maxSize` or both) and count loose files separately.

## [0.3.1]

### Changed

- The README menu now links to npm packages on npm and repositories on GitHub.

## [0.3.0]

### Changed

- Cleanup now uses the session creation date, not the last activity. Resuming a session or adding messages no longer resets its age.
- Only the current session is exempt. Cleanup can remove sessions open in other Pi instances, including their history when `includeSessions` is enabled.
- Removed activity markers and lock directories. Cleanup only considers saved Pi sessions and their matching temporary directories.

## [0.2.2]

### Changed

- The README and Pi package gallery now share the same SVG screenshot.

## [0.2.1]

### Changed

- `/temp` hides limits and estimates when cleanup is off.

## [0.2.0]

### Added

- `/temp` shows temporary storage, session history and cleanup estimates.
- Optional cleanup by age and total size. Deleting session history requires a separate opt-in.

## [0.1.2]

### Changed

- Simplified settings handling and `~` expansion in temporary directory paths.

## [0.1.1]

### Changed

- Updated development dependencies.

## [0.1.0]

- Initial release.
