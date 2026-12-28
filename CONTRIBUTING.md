# Making a change

## The usual way

1. Start from the newest `main` and make a branch for the change: `git switch -c my-change`.
2. Run `npm run dev` and edit files in `src/`. The page reloads as you save.
3. Add or update a test for what you changed: rules go in `tests/unit`, anything you click in
   `tests/e2e`. A bug fix should come with a test that fails without the fix.
4. Run `npm run typecheck` and `npm test`. Both must pass.
5. Push the branch and open a pull request. GitHub runs every test; merge only when it shows a green tick.

## Trying it before it goes live

The `next` branch is published to the test version at
`https://oahmed990o.github.io/ygo-tournaments/next/`, which keeps its own separate data. To try a
change on real phones before everyone gets it, push it to `next`
(`git push origin my-change:next --force`), check it there, then merge it into `main`.

## Releasing a version

1. Raise `version` in `package.json` (1.2.0 → 1.2.1 for fixes, 1.3.0 for new features).
2. Add a section at the top of `CHANGELOG.md` saying, for people using the app, what changed.
3. Merge into `main`, then tag it: `git tag v1.2.1 && git push origin v1.2.1`.

GitHub then publishes the site and creates a release with the Ubuntu, Windows and web downloads, using
the changelog section as the release notes. Open apps show *A new version is available*.

## Translations

Every piece of English the app shows needs an Arabic entry in `src/locales/ar.js`: exact text in
`words`, or a pattern in `patterns` when it contains numbers or names. `npm run test:e2e` includes a
test that walks the screens in Arabic and lists any English left over.

## Checking the rules against real events

Finished events can be added to `tests/fixtures/events/` as described in
[`tests/fixtures/README.md`](tests/fixtures/README.md). They are replayed on every test run, so if a
change ever alters how standings are calculated, the test says exactly which player and which number
changed.

## Style

Code is plain modern JavaScript with JSDoc types where they help the type checker. Comments explain
*why* something is done; names should already say *what*. Keep the rules engine free of screen and
storage code.
