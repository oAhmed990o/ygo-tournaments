#!/usr/bin/env bash
# Copies the app to ~/Apps and adds it to the Ubuntu app menu. Running it again updates the app.
set -e
SRC="$(cd "$(dirname "$0")" && pwd)"
DEST="$HOME/Apps/yugioh-tournament-manager"
mkdir -p "$DEST" "$HOME/.local/share/applications"
if [ "$SRC" != "$DEST" ]; then cp -r "$SRC"/. "$DEST"/; fi
chmod +x "$DEST/run.sh" "$DEST/uninstall.sh"
pkill -f "$DEST/server.py" 2>/dev/null || true      # restart the server so an update takes effect
cat > "$HOME/.local/share/applications/yugioh-tournament-manager.desktop" <<DESK
[Desktop Entry]
Type=Application
Name=Yugioh Tournament Manager
Comment=Konami-style Swiss tournaments, offline
Exec=$DEST/run.sh
Icon=$DEST/app/icon.svg
Terminal=false
Categories=Game;Utility;
StartupWMClass=YugiohTournamentManager
DESK
update-desktop-database "$HOME/.local/share/applications" 2>/dev/null || true
echo "Installed. Open 'Yugioh Tournament Manager' from your app menu."
echo "Your tournaments are saved in: $HOME/Documents/Yugioh Tournament Manager/"
