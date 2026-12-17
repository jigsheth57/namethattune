#!/usr/bin/env python3
"""Run the game locally:  python3 serve.py  ->  http://localhost:8000"""
import json, sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from songs_lib import ROOT, load_songs, available


class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path.split("?")[0] == "/api/songs":
            songs = load_songs()
            body = json.dumps({"songs": songs, "available": available(songs)}).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)
        else:
            super().do_GET()


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    srv = ThreadingHTTPServer(("127.0.0.1", port), partial(Handler, directory=str(ROOT)))
    print(f"Name That Tune running at http://localhost:{port}  (Ctrl+C to stop)")
    srv.serve_forever()
