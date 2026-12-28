# How the app is built

This explains how the pieces fit together and why they are the way they are, so a change can be made
in the right place without breaking something elsewhere.

## The big picture

The app is a single web page with no server of its own. Everything it needs, including the fonts and
the background, is bundled into one `index.html` file. That one decision explains most of the others:
the same file can be hosted on GitHub Pages, opened from a USB stick, installed on a phone, or shipped
inside the Ubuntu and Windows downloads, and it keeps working offline in all of them.

The source lives in `src/` as ordinary JavaScript modules. [Vite](https://vitejs.dev) bundles them
(`npm run build`) into `dist/index.html`, and `vite-plugin-singlefile` inlines all the code, styles,
fonts and images into that file. `public/` holds the few files that must stay separate: the offline
worker (`sw.js`), the install manifest and the icons.

## The modules

The modules are split by responsibility, and the arrows go one way: rules know nothing about screens,
screens know nothing about how data is stored.

- `engine.js` is the Konami rules: how many rounds, Swiss pairing, points, OMW%/OOMW%, the standing
  number, the top cut bracket. It is made of pure functions (data in, data out), which is why it can be
  tested on its own and why the tests in `tests/unit` can check it against finished events.
- `state.js` holds the data the app works on. `app.DB` is everything saved on the device (all
  tournaments, saved players), `app.S` is the open tournament, and `ui` is what the screen is showing
  (tab, open dialog, messages). Values that get replaced while the app runs live on the `app` object,
  because a JavaScript module cannot reassign another module's variables.
- `storage.js` saves `app.DB`: always in the browser (`localStorage`), and additionally to a real file
  when that is possible. On Ubuntu the launcher runs `packaging/ubuntu/server.py`, a small local server
  the app writes to; in Chrome and Edge the app can write to a file the user picked.
- `views.js` turns the data into HTML for each screen. `render()` redraws the whole page after every
  action. That is simple and fast enough here (a few hundred elements), and it means the screen can
  never show something different from the data.
- `actions.js` is what every button does. Buttons carry `data-a="actionName"`, and one click listener in
  `main.js` runs the action, saves, and redraws. This is why adding a button is one line of HTML plus
  one function, and why every action is automatically saved, synced and undoable.
- `timer.js` is the round clock, break and per-table pauses. It stores moments in time (`end`,
  `since`), not counters, so the clock keeps going correctly when the page is closed, reloaded, or
  open on two devices at once.
- `picker.js` is the in-page list used instead of the browser's dropdowns (those closed by themselves
  on some phones when the screen redrew).
- `sync.js`, `sync-diff.js` and `fb.js` are live sync (see below).
- `i18n.js` and `locales/ar.js` are the languages (see below).
- `a11y.js` adds keyboard and screen-reader support after each redraw, the "reduce effects" setting,
  and undo. `monitor.js` records errors.
- `main.js` starts everything in the right order.

## Data

A tournament is one JSON object (its shape is written down in `src/types.d.ts`, which the type checker
uses): players, settings, rounds (each a list of tables with `p1`, `p2` and a result), the top cut,
and the round clock. Everything shown on screen, including standings and tie-breakers, is calculated
from that object when it is needed rather than stored. That way there is only one source of truth, and
editing an old result can never leave standings out of date.

## Live sync

Sync uses the [Firebase Realtime Database](https://firebase.google.com/docs/database) through its
plain web (REST) interface, so no Firebase library is needed. Each shared tournament is a *room*.
Devices keep an open "streaming" connection to their room, and Firebase pushes every change to them.

Two ideas keep it reliable. First, a device only sends the fields that changed: `sync-diff.js` compares
the server's copy with the local one and sends a list of paths, such as `rounds/2/5/res`. Two judges
editing different tables therefore never overwrite each other. Second, changes made offline are kept
and merged onto the server's copy when the device reconnects.

Security is in [`firebase/database.rules.json`](firebase/database.rules.json), which Firebase enforces
on its side. Every device signs in anonymously (`fb.js`); a room can only be read or changed by its
members; a device becomes a member only by presenting a valid, unexpired 6-digit join code for that
room; and names and results are validated. The join code is the invitation, and the long room id is
never guessable.

The sync clock uses the server's time (`app.skew`), so every device shows the same round clock.

## Languages

Screens are written in English. After each redraw, `translate()` in `i18n.js` walks the visible text and
replaces each English string with its Arabic version from `locales/ar.js`: first by exact text, then by
patterns for text with numbers or names inside (for example `Round 3 of 5`). Untranslated text simply
stays English, and `tests/e2e/i18n.spec.mjs` walks every screen in Arabic and fails if any is left.
Arabic switches the page to right-to-left; CSS under `[dir=rtl]` handles the few places that do not
mirror by themselves.

## Offline and updates

`public/sw.js` is a service worker: it keeps a copy of the app so it opens without internet, and it
always tries the network first so users get new versions. Each build gives its cache a unique name
(`scripts/stamp-sw.mjs`), so old copies are replaced automatically. When a new version is waiting, the
app shows *A new version is available* with a Reload button instead of switching in the middle of a
round.

## Testing

`tests/unit` checks the rules engine and the sync diffing with Node's built-in test runner, including
event fixtures (`tests/fixtures`) replayed and compared with expected standings. `tests/e2e` drives
the built app in a real browser with Playwright, through whole events, the clock, saving, offline use,
updates, sync between two simulated devices, security, accessibility and Arabic.
`tests/support/mock-firebase.mjs` stands in for Firebase (including sign-in and the rules), so sync and
its security are tested without the internet. GitHub runs all of this on every push.

## Deployment

`.github/workflows/deploy.yml` builds and tests every push. Only if everything passes, `main` is
published as the live site and `next` as the test version at `/next/` (which keeps its own separate
data). `release.yml` turns a version tag into a GitHub release with the downloads attached.
