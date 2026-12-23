"""Export the native and reduced-motion poster from the real WebGL scene.

Run this script and open its printed loopback URL in a WebGL 2 browser.
The one-shot build tool accepts only the scene's generated JPEG or PNG, writes the
preview to the requested output path, and has no access to a device.
"""
import argparse
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from pathlib import Path
from secrets import token_urlsafe
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
ART = ROOT / 'hardware/xiao-wand-dashboard'
LIB = 'docs/lib/three-0.185.1'
FILES = {'/'+name: ART/name for name in (ART/'observatory-assets.txt').read_text().splitlines()}
for module in ('three.module.min.js', 'three.core.min.js'):
    FILES[f'/{LIB}/{module}'] = ROOT.parent/LIB/module

class PreviewServer(ThreadingHTTPServer):
    # Accept a browser's entire parallel import burst while generating a still.
    request_queue_size = len(FILES) + 1

PAGE = b'''<!doctype html><meta charset="utf-8"><title>Observatory</title>
<style>body{background:#090f16;color:#eff4fa}canvas{width:100%}</style>
<canvas></canvas><output></output>
<script type="module">
import {observatory} from './lair.mjs';
import {poseScene} from './assembly.mjs';
const canvas=document.querySelector('canvas');
const pose=__POSE__;
const renderer=pose ? await poseScene(canvas)
    : await observatory(canvas,canvas.getContext('webgl2',{antialias:true,preserveDrawingBuffer:true}));
if(pose){
    renderer.draw([0,0,1,0],1600,1600); // Store the original mesh direction. CSS supplies the same half turn as WebGL.
}else{
    renderer.resize(8192,1024,1);
    renderer.draw(0);
}
const image=await new Promise(resolve=>canvas.toBlob(resolve,pose?'image/png':'image/jpeg',.955));
const result=await fetch(location.pathname,{method:'POST',body:image});
document.querySelector('output').textContent=result.status;
renderer.dispose();
</script>'''


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path)
    parser.add_argument('--pose', action='store_true', help='Export the Orientation fallback')
    args = parser.parse_args()
    output = args.output or ART/('orientation.png' if args.pose else 'observatory.jpg')
    mime_out = 'image/png' if args.pose else 'image/jpeg'
    page = PAGE.replace(b'__POSE__', b'true' if args.pose else b'false')
    path = '/' + token_urlsafe(24)
    finished = False

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            if self.headers.get('Host') != host:
                return self.send_error(403)
            name = urlsplit(self.path).path
            if name == path:
                mime, data = 'text/html', page
            elif name in FILES:
                mime = {'.bin':'application/octet-stream', '.jpg':'image/jpeg','.png':'image/png'}.get(FILES[name].suffix,'text/javascript')
                data = FILES[name].read_bytes()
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
            if self.headers.get('Content-Type') != mime_out or not length.isdecimal() or not 10000 < int(length) < 6000000:
                return self.send_error(400)
            data = self.rfile.read(int(length))
            valid = data.startswith(b'\x89PNG') if args.pose else (data.startswith(b'\xff\xd8') and data.endswith(b'\xff\xd9'))
            if not valid or len(data) != int(length):
                return self.send_error(400)
            output.write_bytes(data)
            finished = True
            self.send_response(201)
            self.end_headers()

    with PreviewServer(('127.0.0.1', 0), Handler) as server:
        host = f'127.0.0.1:{server.server_port}'
        server.timeout = .25
        print('http://' + host + path, flush=True)
        while not finished:
            server.handle_request()


if __name__ == '__main__':
    main()
