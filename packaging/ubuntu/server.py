#!/usr/bin/env python3
"""Tiny offline server for Yugioh Tournament Manager.
Serves the app on http://127.0.0.1:PORT and keeps every change in a JSON file on disk.
Only Python's standard library is used, and it only listens on this computer."""
import json, os, sys, time, shutil, threading
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler

APP_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "app")
DATA_DIR = os.environ.get("YTM_DATA") or os.path.join(os.path.expanduser("~"), "Documents", "Yugioh Tournament Manager")
DATA = os.path.join(DATA_DIR, "tournaments.json")
BACKUPS = os.path.join(DATA_DIR, "backups")
PORT = int(os.environ.get("YTM_PORT", "47821"))
lock = threading.Lock()

def backup_daily():
    """Keep one copy per day for the last 30 days, in case something goes wrong."""
    if not os.path.exists(DATA):
        return
    os.makedirs(BACKUPS, exist_ok=True)
    day = os.path.join(BACKUPS, "tournaments-" + time.strftime("%Y-%m-%d") + ".json")
    shutil.copy2(DATA, day)
    old = sorted(f for f in os.listdir(BACKUPS) if f.startswith("tournaments-"))
    for f in old[:-30]:
        os.remove(os.path.join(BACKUPS, f))

class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=APP_DIR, **k)

    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def _json(self, code, body):
        data = body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path.split("?")[0] == "/api/ping":
            return self._json(200, '{"app":"yugioh-tournament-manager"}')
        if self.path.split("?")[0] == "/api/data":
            with lock:
                try:
                    with open(DATA, encoding="utf-8") as f:
                        return self._json(200, f.read() or "{}")
                except FileNotFoundError:
                    return self._json(200, "{}")
        return super().do_GET()

    def do_PUT(self):
        if self.path.split("?")[0] != "/api/data":
            return self._json(404, "{}")
        n = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(n).decode("utf-8")
        try:
            o = json.loads(raw)
            assert isinstance(o, dict) and isinstance(o.get("tournaments"), dict)
        except Exception:
            return self._json(400, '{"error":"not a tournament save"}')
        with lock:
            os.makedirs(DATA_DIR, exist_ok=True)
            tmp = DATA + ".tmp"
            with open(tmp, "w", encoding="utf-8") as f:
                f.write(raw)
                f.flush()
                os.fsync(f.fileno())
            os.replace(tmp, DATA)          # never leaves a half-written file
            backup_daily()
        return self._json(200, '{"ok":true}')

    do_POST = do_PUT                       # the page uses POST (sendBeacon) when it is closing

if __name__ == "__main__":
    os.makedirs(DATA_DIR, exist_ok=True)
    try:
        srv = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    except OSError as e:
        print("Port", PORT, "is busy:", e, file=sys.stderr)
        sys.exit(1)
    print("Yugioh Tournament Manager on http://127.0.0.1:%d  (save file: %s)" % (PORT, DATA))
    srv.serve_forever()
