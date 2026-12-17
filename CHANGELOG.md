# Changelog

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
