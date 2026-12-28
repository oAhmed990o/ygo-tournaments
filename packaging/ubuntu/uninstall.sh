#!/usr/bin/env bash
# Removes the app. Your saved tournaments in ~/Documents/Yugioh Tournament Manager are kept.
pkill -f "$HOME/Apps/yugioh-tournament-manager/server.py" 2>/dev/null
rm -f "$HOME/.local/share/applications/yugioh-tournament-manager.desktop"
rm -r "$HOME/Apps/yugioh-tournament-manager"
echo "Uninstalled. Your tournaments are still in ~/Documents/Yugioh Tournament Manager/"
