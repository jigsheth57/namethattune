#!/usr/bin/env python3
"""Run the game locally:  python3 serve.py [port]  ->  http://localhost:8000

Besides serving the game, this relays messages between the TV (game page) and a
host's phone (host.html) so the host can see the answer and award points.
Each game gets its own session with two random keys: one for the TV, one for the
host phone (the host key is what the QR code carries).
"""
import hmac, json, re, secrets, socket, sys, threading, time
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs
from songs_lib import ROOT, load_songs, available

SESSION_TTL = 6 * 3600          # drop sessions idle for 6 hours
HOST_ALIVE = 5                  # seconds without a phone poll before it counts as disconnected
MAX_BODY = 20_000
COMMANDS = {"start", "team1", "team2", "skip", "replay", "pause"}

SESSIONS = {}
LOCK = threading.Lock()


def lan_ip():
    """Best-guess address of this machine on the local network (what a phone can reach)."""
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("10.255.255.255", 1))      # no packets are sent for a UDP connect
        return s.getsockname()[0]
    except OSError:
        return "127.0.0.1"
    finally:
        s.close()


def new_session():
    now = time.time()
    with LOCK:
        for sid in [k for k, v in SESSIONS.items() if now - v["touched"] > SESSION_TTL]:
            del SESSIONS[sid]
        sid = secrets.token_urlsafe(6)
        SESSIONS[sid] = {
            "tvKey": secrets.token_urlsafe(16), "hostKey": secrets.token_urlsafe(16),
            "state": {"phase": "lobby"}, "cmds": [], "n": 0,
            "hostSeen": 0.0, "tvSeen": now, "touched": now,
        }
        s = SESSIONS[sid]
        return {"id": sid, "tvKey": s["tvKey"], "hostKey": s["hostKey"]}


def authed(sid, key, which):
    s = SESSIONS.get(sid)
    if s and key and hmac.compare_digest(key, s[which]):
        s["touched"] = time.time()
        return s
    return None


BLOCKED = re.compile(r"(^|/)\.|\.(py|log|txt|md|pyc)$|/__pycache__/", re.I)


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, fmt, *args):
        if "/api/session" not in str(args[0] if args else ""):     # polling is noisy
            super().log_message(fmt, *args)

    def end_headers(self):
        if not self.path.startswith("/audio/"):          # always revalidate code/assets; audio can be cached
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    # ---- helpers ----
    def send_json(self, obj, code=200):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def read_json(self):
        n = int(self.headers.get("Content-Length") or 0)
        if n > MAX_BODY:
            return None
        try:
            return json.loads(self.rfile.read(n) or b"{}")
        except ValueError:
            return None

    def route(self):
        u = urlparse(self.path)
        q = {k: v[0] for k, v in parse_qs(u.query).items()}
        m = re.fullmatch(r"/api/session/([\w-]+)/(state|cmd|poll)", u.path)
        return u.path, q, m

    # ---- GET ----
    def do_GET(self):
        path, q, m = self.route()
        if path == "/api/songs":
            songs = load_songs()
            return self.send_json({"songs": songs, "available": available(songs)})
        if path == "/api/info":
            return self.send_json({"lan": f"http://{lan_ip()}:{self.server.server_port}"})
        if m:
            sid, what = m.groups()
            with LOCK:
                if what == "state":                      # host phone reads the live state
                    s = authed(sid, q.get("key"), "hostKey")
                    if not s:
                        return self.send_json({"error": "bad session"}, 403)
                    s["hostSeen"] = time.time()
                    return self.send_json({"state": s["state"], "tvAlive": time.time() - s["tvSeen"] < 8})
                if what == "poll":                       # TV reads commands from the phone
                    s = authed(sid, q.get("key"), "tvKey")
                    if not s:
                        return self.send_json({"error": "bad session"}, 403)
                    s["tvSeen"] = time.time()
                    after = int(q.get("after", 0) or 0)
                    return self.send_json({
                        "cmds": [c for c in s["cmds"] if c["n"] > after],
                        "hostConnected": time.time() - s["hostSeen"] < HOST_ALIVE,
                    })
            return self.send_json({"error": "not found"}, 404)
        if BLOCKED.search(path):
            return self.send_error(404)
        super().do_GET()

    def do_HEAD(self):
        if BLOCKED.search(urlparse(self.path).path):
            return self.send_error(404)
        super().do_HEAD()

    # ---- POST ----
    def do_POST(self):
        path, q, m = self.route()
        if path == "/api/session":
            return self.send_json(new_session())
        if not m:
            return self.send_json({"error": "not found"}, 404)
        sid, what = m.groups()
        body = self.read_json()
        if not isinstance(body, dict):
            return self.send_json({"error": "bad body"}, 400)
        with LOCK:
            if what == "state":                          # TV publishes state
                s = authed(sid, q.get("key"), "tvKey")
                if not s:
                    return self.send_json({"error": "bad session"}, 403)
                s["state"] = body
                s["tvSeen"] = time.time()
                return self.send_json({"ok": True})
            if what == "cmd":                            # host phone sends a command
                s = authed(sid, q.get("key"), "hostKey")
                if not s:
                    return self.send_json({"error": "bad session"}, 403)
                if body.get("cmd") not in COMMANDS:
                    return self.send_json({"error": "bad command"}, 400)
                s["n"] += 1
                s["hostSeen"] = time.time()
                s["cmds"].append({"n": s["n"], "cmd": body["cmd"], "round": body.get("round")})
                s["cmds"] = s["cmds"][-50:]
                return self.send_json({"ok": True, "n": s["n"]})
        return self.send_json({"error": "not found"}, 404)


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    srv = ThreadingHTTPServer(("0.0.0.0", port), partial(Handler, directory=str(ROOT)))
    print(f"Name That Tune running at http://localhost:{port}   (Ctrl+C to stop)")
    print(f"Host phones on the same Wi-Fi connect via http://{lan_ip()}:{port}  (shown as a QR code in the game)")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
