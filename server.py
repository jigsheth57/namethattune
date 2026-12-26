#!/usr/bin/env python3
"""Run the game locally:  python3 server.py [port]  ->  http://localhost:8080

Besides serving the game, this relays messages between the TV (game page) and a
host's phone (host.html) so the host can see the answer and award points.
Each game gets its own session with two random keys: one for the TV, one for the
host phone (the host key is what the QR code carries).

Transport: both screens hold a Server-Sent Events stream (/stream) open and get
pushed updates; phone taps are POSTs carrying a client id (cid) so they can be
retried safely. The old /state + /poll endpoints remain as a polling fallback.
"""
import hmac, json, re, secrets, socket, sys, threading, time
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs
from songs_lib import ROOT, load_songs, available

SESSION_TTL = 6 * 3600          # drop sessions idle for 6 hours
HOST_ALIVE = 15                 # seconds without any phone sign of life before it counts as disconnected
TV_ALIVE = 10                   # seconds without a TV heartbeat before the phone warns
BEAT = 3                        # SSE heartbeat / resync interval (seconds)
MAX_BODY = 20_000
COMMANDS = {"start", "team1", "team2", "skip", "replay", "pause"}
MAX_CIDS = 200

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
            "state": {"phase": "lobby"}, "cmds": [], "n": 0, "ver": 0, "cids": {},
            "hostSeen": 0.0, "tvSeen": now, "touched": now, "cond": threading.Condition(LOCK),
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
    protocol_version = "HTTP/1.1"     # keep-alive: one TCP connection serves many requests
    timeout = 70                      # drop idle keep-alive connections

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
            self.close_connection = True      # body left unread; don't reuse the connection
            return None
        try:
            return json.loads(self.rfile.read(n) or b"{}")
        except ValueError:
            return None

    def route(self):
        u = urlparse(self.path)
        q = {k: v[0] for k, v in parse_qs(u.query).items()}
        m = re.fullmatch(r"/api/session/([\w-]+)/(state|cmd|poll|stream)", u.path)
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
                    return self.send_json({"state": s["state"], "tvAlive": time.time() - s["tvSeen"] < TV_ALIVE})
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
            if what == "stream":
                return self.stream(sid, q, self.headers.get("Last-Event-ID"))
            return self.send_json({"error": "not found"}, 404)
        if BLOCKED.search(path):
            return self.send_error(404)
        super().do_GET()

    def stream(self, sid, q, last_id):
        """Server-Sent Events. Phone ("host" key): full state on connect, on change, and every BEAT s.
        TV ("tv" key): new phone commands (event id = command number) plus host-connected heartbeats."""
        key = q.get("key")
        with LOCK:
            s, kind = authed(sid, key, "hostKey"), "host"
            if not s:
                s, kind = authed(sid, key, "tvKey"), "tv"
            if s and kind == "host":
                s["hostSeen"] = time.time(); s["ver"] += 1; s["cond"].notify_all()   # TV learns the phone joined
        if not s:
            return self.send_json({"error": "bad session"}, 403)
        try:
            after = max(int(last_id or 0), int(q.get("after") or 0))
        except ValueError:
            after = 0
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("X-Accel-Buffering", "no")
        self.end_headers()
        self.close_connection = True          # streamed until either side hangs up
        self.connection.settimeout(10)        # a stalled client must not pin this thread
        cond, seen_ver, last_sent, last_hc = s["cond"], -1, 0.0, None
        try:
            self.wfile.write(b"retry: 2000\n\n"); self.wfile.flush()
            while True:
                out, now = [], time.time()
                with cond:
                    if s["ver"] == seen_ver and now - last_sent < BEAT:
                        cond.wait(1.0)
                        now = time.time()
                    if SESSIONS.get(sid) is not s:
                        return                                   # session expired
                    s["touched"] = now
                    due = now - last_sent >= BEAT
                    if kind == "host":
                        s["hostSeen"] = now
                        if s["ver"] != seen_ver or due:
                            out.append(("state", None, {"state": s["state"], "tvAlive": now - s["tvSeen"] < TV_ALIVE}))
                    else:
                        for c in s["cmds"]:
                            if c["n"] > after:
                                out.append(("cmd", c["n"], c)); after = c["n"]
                        hc = now - s["hostSeen"] < HOST_ALIVE
                        if hc != last_hc or due:
                            out.append(("hb", None, {"hostConnected": hc})); last_hc = hc
                    seen_ver = s["ver"]
                if out:                                          # never write while holding the lock
                    buf = "".join((f"id: {i}\n" if i else "") + f"event: {ev}\ndata: {json.dumps(d)}\n\n" for ev, i, d in out)
                    self.wfile.write(buf.encode()); self.wfile.flush()
                    last_sent = now
        except OSError:
            pass                                                 # client went away

    def do_HEAD(self):
        if BLOCKED.search(urlparse(self.path).path):
            return self.send_error(404)
        super().do_HEAD()

    # ---- POST ----
    def do_POST(self):
        path, q, m = self.route()
        body = self.read_json()                          # always consume the body (keep-alive)
        if path == "/api/session":
            return self.send_json(new_session())
        if not m:
            return self.send_json({"error": "not found"}, 404)
        sid, what = m.groups()
        if not isinstance(body, dict):
            return self.send_json({"error": "bad body"}, 400)
        with LOCK:
            if what == "state":                          # TV publishes state
                s = authed(sid, q.get("key"), "tvKey")
                if not s:
                    return self.send_json({"error": "bad session"}, 403)
                s["state"] = body
                s["tvSeen"] = time.time()
                s["ver"] += 1; s["cond"].notify_all()
                return self.send_json({"ok": True})
            if what == "cmd":                            # host phone sends a command
                s = authed(sid, q.get("key"), "hostKey")
                if not s:
                    return self.send_json({"error": "bad session"}, 403)
                s["hostSeen"] = time.time()
                if body.get("cmd") == "ping":            # keep-alive from the phone; nothing to queue
                    return self.send_json({"ok": True})
                if body.get("cmd") not in COMMANDS:
                    return self.send_json({"error": "bad command"}, 400)
                cid = str(body.get("cid") or "")[:40]
                if cid and cid in s["cids"]:             # a retry of a tap we already queued
                    return self.send_json({"ok": True, "n": s["cids"][cid], "dup": True})
                s["n"] += 1
                s["cmds"].append({"n": s["n"], "cmd": body["cmd"], "round": body.get("round")})
                s["cmds"] = s["cmds"][-50:]
                if cid:
                    s["cids"][cid] = s["n"]
                    while len(s["cids"]) > MAX_CIDS:
                        del s["cids"][next(iter(s["cids"]))]
                s["ver"] += 1; s["cond"].notify_all()
                return self.send_json({"ok": True, "n": s["n"]})
        return self.send_json({"error": "not found"}, 404)


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
    srv = ThreadingHTTPServer(("0.0.0.0", port), partial(Handler, directory=str(ROOT)))
    print(f"Name That Tune running at http://localhost:{port}   (Ctrl+C to stop)")
    print(f"Host phones on the same Wi-Fi connect via http://{lan_ip()}:{port}  (shown as a QR code in the game)")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
