# Event fixtures: checking the rules against real results

Each `.json` file in `events/` is one finished Swiss event: who played whom, who won, and the final
standings that the official software (Konami's Neuron / KTS) or a careful hand calculation produced.
`tests/unit/fixtures.test.mjs` replays every file through the app's rules engine and fails if any
rank, point total, OMW%, OOMW% or standing code differs. GitHub runs it on every push.

## Adding a real event

Copy `events/hand-checked-6-players.json`, give it a new name, and fill in:

- **players**: every name, as written in the pairings.
- **rounds**: one list per round; each table is `[player1, player2, winner]`.
  - winner is a name, `"double loss"` for a double loss, or for a bye write `[name, null, name]`.
  - A player who dropped simply stops appearing in later rounds; add `"dropped": ["name", …]`.
- **expected**: the final standings in order. `points` is required; add `omw` and `oomw` (in percent,
  one decimal) and `code` (the 11-digit standing number) when the printout shows them.
- **settings**: `{ "floor": 0 }`, or `{ "floor": 0.33 }` if that event used a 33% minimum for OMW.

Names can be replaced by anything (Player 1, Player 2, …) to keep real names out of the repository,
as long as the same player always gets the same name.

If a real event disagrees with the app, that is useful: it shows which of the undocumented details
(pairing within a point group, byes, rounding) Konami's software does differently.
