"""Export the native and reduced-motion poster from the real WebGL scene.

Run this script and open its printed loopback URL in a WebGL 2 browser.
The one-shot build tool accepts only the scene's generated JPEG, writes the
preview to the requested output path, and has no access to a device.
"""
import argparse
from http.server import HTTPServer, BaseHTTPRequestHandler
from pathlib import Path
from secrets import token_urlsafe
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
ART = ROOT / 'hardware/xiao-wand-dashboard'
LIB = 'docs/lib/three-0.185.1'
FILES = {'/lair.mjs': ART/'lair.mjs'}
for module in ('three.module.min.js', 'three.core.min.js'):
    FILES[f'/{LIB}/{module}'] = ROOT.parent/LIB/module

PAGE = b'''<!doctype html><meta charset="utf-8"><title>Observatory</title>
<style>body{background:#090f16;color:#eff4fa}canvas{width:100%}</style>
<canvas></canvas><output></output>
<script type="module">
import {observatory} from './lair.mjs';
const canvas=document.querySelector('canvas');
const renderer=observatory(canvas,canvas.getContext('webgl2',{antialias:true,preserveDrawingBuffer:true}));
renderer.resize(2560,640,1);
renderer.draw(2.8);
const jpeg=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.955));
const result=await fetch(location.pathname,{method:'POST',body:jpeg});
document.querySelector('output').textContent=result.status;
renderer.dispose();
</script>'''


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, default=ART/'observatory.jpg')
    output = parser.parse_args().output
    path = '/' + token_urlsafe(24)
    finished = False

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            if self.headers.get('Host') != host:
                return self.send_error(403)
            name = urlsplit(self.path).path
            if name == path:
                mime, data = 'text/html', PAGE
            elif name in FILES:
                mime, data = 'text/javascript', FILES[name].read_bytes()
            else:
                return self.send_error(404)
            self.send_response(200)
            self.send_header('Content-Type', mime)
            self.send_header('Cache-Control', 'no-store')
            self.send_header('Content-Length', str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_POST(self):
            nonlocal finished
            if self.path != path or self.headers.get('Host') != host or self.headers.get('Origin') != 'http://' + host:
                return self.send_error(403)
            length = self.headers.get('Content-Length', '')
            if self.headers.get('Content-Type') != 'image/jpeg' or not length.isdecimal() or not 10000 < int(length) < 3000000:
                return self.send_error(400)
            data = self.rfile.read(int(length))
            if not data.startswith(b'\xff\xd8') or not data.endswith(b'\xff\xd9') or len(data) != int(length):
                return self.send_error(400)
            output.write_bytes(data)
            finished = True
            self.send_response(201)
            self.end_headers()

    with HTTPServer(('127.0.0.1', 0), Handler) as server:
        host = f'127.0.0.1:{server.server_port}'
        print('http://' + host + path, flush=True)
        while not finished:
            server.handle_request()


if __name__ == '__main__':
    main()
