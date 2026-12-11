"""Disposable HTTP peer for the native dashboard lifecycle test; no hardware."""
import http.server
import os
import sys
import time

port, mode, receipt = int(sys.argv[1]), sys.argv[2], sys.argv[3]
with open(receipt, "a", encoding="utf-8") as stream:
    stream.write(str(os.getpid()) + "\n")

class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        body = b'<html data-local-bridge="1">fixture</html>' if mode in ("valid", "slow") else b"another service"
        self.send_response(200)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass

if mode == "slow":
    time.sleep(0.35)  # Several health ticks before binding must not kill startup.
server = http.server.ThreadingHTTPServer(("127.0.0.1", port), Handler)
print("Magic Wand live dashboard:", flush=True)
server.serve_forever()
