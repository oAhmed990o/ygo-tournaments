# Changelog

Every published version of Yugioh Tournament Manager. The newest is at the top.
The version number is shown in the app's Rules tab.

## [1.1.0] - 2026-12-28

### Added
- Tests in the repository: rules-engine tests and browser tests, run by GitHub on every push.
- A test version at `/next/` (from the `next` branch) with its own separate data, for trying changes before they go live.
- "A new version is available" message with a Reload button when an update is published.
- Version number in the Rules tab, and downloads (Ubuntu, Windows, web) built automatically for each release.

### Changed
- The code is split into modules (`src/`) with a build step and type checking. The app works the same.
- The offline cache is renamed automatically for every release, so updates always arrive.

## [1.0.0] - 2026-12-28

First version on GitHub: Konami-style Swiss pairings, points and tie-breakers, top cut, test mode,
drops and forfeits, saved players, save files, round clock with break and per-table judge pauses,
live sync between devices with a 6-digit code, and developer mode.
