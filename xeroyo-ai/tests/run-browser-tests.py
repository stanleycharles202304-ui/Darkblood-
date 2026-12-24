"""Run node Playwright device and clip tests against a loopback app server."""
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
import functools, subprocess, threading
http=ThreadingHTTPServer(('127.0.0.1',8755),functools.partial(SimpleHTTPRequestHandler,directory='app'))
threading.Thread(target=http.serve_forever,daemon=True).start()
try:
    for script in ['devices.cjs','clips.cjs']:
        subprocess.run(['node','tests/'+script],check=True)
finally:
    http.shutdown()
    http.server_close()
