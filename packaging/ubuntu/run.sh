#!/usr/bin/env bash
# Starts the small offline server (if it isn't running yet) and opens the app in its own window.
# Tournaments are saved to:  ~/Documents/Yugioh Tournament Manager/tournaments.json
DIR="$(cd "$(dirname "$(readlink -f "$0")")" && pwd)"
PORT=47821
URL="http://127.0.0.1:$PORT/"
ping(){ python3 -c "import urllib.request;urllib.request.urlopen('http://127.0.0.1:$PORT/api/ping',timeout=1)" >/dev/null 2>&1; }
if command -v python3 >/dev/null 2>&1; then
  if ! ping; then
    nohup python3 "$DIR/server.py" >/dev/null 2>&1 &
    for i in $(seq 1 30); do ping && break; sleep 0.1; done
  fi
fi
ping || URL="file://$DIR/app/index.html"   # no Python: run from the file, browser storage only
for b in google-chrome google-chrome-stable chromium chromium-browser brave-browser microsoft-edge; do
  if command -v "$b" >/dev/null 2>&1; then exec "$b" --app="$URL" --class=YugiohTournamentManager; fi
done
if command -v firefox >/dev/null 2>&1; then exec firefox --new-window "$URL"; fi
exec xdg-open "$URL"
