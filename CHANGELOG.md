# Changelog

Every published version of Yugioh Tournament Manager. The newest is at the top.
The version number is shown in the app's Rules tab.

## [1.3.1] - 2026-12-28

### Changed
- Live sync is built in: every device uses the organizer's database and signs in automatically, so phones see "Join a live tournament" with no setup. Shared tournaments are now member-only.

## [1.3.0] - 2026-12-28

### Changed
- Round time and break length are chosen in Settings before the tournament starts, and can't be changed during it.
- Test mode (choosing pairings by hand) is a developer-mode feature.
- Re-pairing or editing a round is only available in test mode.

## [1.2.1] - 2026-12-28

### Changed
- Text and numbers are sharp: the blur now only softens the hexagon background, and the white glow around letters is gone. The retro grain and scanlines stay (they can still be turned off in Display).

## [1.2.0] - 2026-12-28

### Added
- Arabic, with right-to-left layout and the Changa font for Arabic letters (works offline). Choose the language in Tournaments → Display; phones set to Arabic start in Arabic.
- Undo for removing players, drops, deleting tournaments, pairing the next round by mistake, and resets.
- Display setting to turn off the retro blur, grain, scanlines and blinking.
- Keyboard and screen-reader support.
- Error monitoring: errors are kept on the device (developer mode) and reported to the database when sync sign-in is set up.
- Live sync security: automatic anonymous sign-in, member-only tournaments, join codes as proof of invitation, validation, cleanup of old rooms.
- Event fixtures: finished events can be added as files and are checked against the app's standings on every push.

### Changed
- Live sync sends only the parts that changed, so two judges reporting different tables at once never overwrite each other.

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
