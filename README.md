# Yugioh Tournament Manager

Run Yu-Gi-Oh! tournaments the way Konami does, for a group of friends or a local store: Swiss
pairings, points, the official tie-breakers, a top cut bracket, a round clock with per-table judge
pauses, and live sync between a judge's phone and a laptop on a projector. It looks like the
menus of *Yu-Gi-Oh! 5D's Tag Force 6*, works offline, and speaks English and Arabic.

**Open the app:** https://oahmed990o.github.io/ygo-tournaments/

## What it does

- **Swiss rounds the Konami way.** The number of rounds and the top cut follow Konami's table for the
  number of players. Round 1 is random; after that, players with the same points meet, without
  rematches, and a bye goes to the lowest-placed player who hasn't had one.
- **Points and tie-breakers.** A win is 3 points, a loss 0, and a match nobody wins in time is a double
  loss. Ties are broken by opponents' match-win % (OMW%), then opponents' opponents' (OOMW%), then the
  sum of the squares of the rounds you lost, exactly as in Konami's 11-digit standing number.
  The Rules tab lists which details Konami doesn't publish and how the app handles them.
- **Top cut.** Single elimination, seeded 1v8, 4v5, 2v7, 3v6.
- **Round clock.** 50-minute rounds by default, a break afterwards on the same clock, a full-screen view
  for a projector, and a pause button on every table: time stopped during a judge call is given back
  to that table after the round.
- **Running the event.** Drops (a drop mid-round forfeits that match), editing a round's pairings,
  restarting with the same players, a list of
  saved players you can add with one tap, undo for mistakes, and standings as a spreadsheet file.
- **Saving.** Everything is saved automatically on the device, even without internet. You can save a
  copy as a file, open it on another device, or (on a computer) have the app write to a file after
  every change.
- **Live sync.** A judge's phone and the laptop showing the standings stay in sync within a second.
  The other device joins by typing a 6-digit code or scanning a QR code.
- **Languages and accessibility.** English and Arabic (right-to-left). Works with a keyboard and screen
  readers, and the retro screen effects can be switched off.

## Using it

**On a phone (Android or iPhone):** open the link above once while online, then *Install app* (Chrome
menu) or *Share → Add to Home Screen* (Safari). After that it works offline like an app.

**On a computer:** open the link in Chrome or Edge and use the install icon in the address bar, or
download a version from the [Releases](https://github.com/oAhmed990o/ygo-tournaments/releases) page:

- *Ubuntu:* unzip, run `bash install.sh`, open it from the app menu. Every change is written to
  `~/Documents/Yugioh Tournament Manager/tournaments.json`, with a daily backup next to it.
- *Windows:* unzip and double-click `Start Yugioh Tournament Manager.bat`.

Each device keeps its own tournaments. To move them, use **Save a copy** on one device and **Open a
save file** on the other, or share one tournament live.

### Live sync for organizers

Live sync is set up once by the organizer in *developer mode* (tap the title five times). Developer mode also has
*test mode*, for replaying a real event by entering its pairings by hand, including re-pairing and editing rounds. It needs a
free Firebase project: the steps are shown in the app's Live sync card. In short:
create a Realtime Database, turn on Anonymous sign-in, publish the rules from
[`firebase/database.rules.json`](firebase/database.rules.json), and paste the database address and Web
API key into the app. Players and judges then only see **Join a live tournament** and a code box.

## Working on the code

You need Node.js 22 or newer.

```bash
npm ci                     # install the tools
npm run dev                # the app with live reload while you edit
npm run typecheck          # check the code for type mistakes
npm test                   # rules-engine tests, build, then browser tests
npm run package            # build the Ubuntu / Windows / web downloads into release/
```

The browser tests use Playwright. The first time, run `npx playwright install chromium`, or set
`CHROME_PATH` to an installed Chrome.

How the code is organised, and why, is explained in [ARCHITECTURE.md](ARCHITECTURE.md). How to make a
change, try it on the test version and release it is in [CONTRIBUTING.md](CONTRIBUTING.md). Every
version is listed in [CHANGELOG.md](CHANGELOG.md).

## Licence

The app is under the [MIT licence](LICENSE). It includes the Exo 2 and Changa fonts (SIL Open Font
License) and the qrcode-generator library (MIT); see [THIRD_PARTY.md](THIRD_PARTY.md).
Yu-Gi-Oh! is a trademark of Konami; this is an unofficial fan-made tool, not affiliated with Konami.
