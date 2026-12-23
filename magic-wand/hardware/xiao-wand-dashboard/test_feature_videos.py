"""Use an isolated observer on loopback and synthetic media headers only."""
from http.client import HTTPConnection
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch
import os
import threading

from bridge import ActionControl, DashboardServer, FILM_PREFIX, Store, make_handler


class FeatureVideos(TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp=TemporaryDirectory()
        cls.addClassCleanup(cls.temp.cleanup)
        cls.support=Path(cls.temp.name)
        cls.media=cls.support/'Feature Videos'
        cls.media.mkdir()
        cls.clip=b'\x00\x00\x00\x20ftypisom'+bytes(range(256))*1040
        cls.vtt=b'WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nTouch\n'
        (cls.media/'touch.mp4').write_bytes(cls.clip)
        (cls.media/'touch.vtt').write_bytes(cls.vtt)
        server=DashboardServer(('127.0.0.1',0),None)
        cls.addClassCleanup(server.server_close)
        cls.port=server.server_port
        cls.origin='http://127.0.0.1:'+str(cls.port)
        with patch('bridge.key_icon',return_value=None):
            server.RequestHandlerClass=make_handler(Store(),Path(__file__).parent,cls.port,ActionControl(cls.support))
        worker=threading.Thread(target=server.serve_forever,args=(.02,),daemon=True)
        worker.start()
        cls.addClassCleanup(worker.join,3)
        cls.addClassCleanup(server.shutdown)

    def request(self,filename='touch.mp4',*,headers=None,method='GET',status=200):
        client=HTTPConnection('127.0.0.1',self.port,timeout=3)
        try:
            client.request(method,FILM_PREFIX+filename,
                           headers={'Sec-Fetch-Site':'same-origin'} if headers is None else headers)
            response=client.getresponse()
            body=response.read()
            self.assertEqual(response.status,status,(filename,headers))
            return response.headers,body
        finally:
            client.close()

    def test_only_local_dashboard_can_read_films(self):
        for headers in ({},{'Host':'example.test','Sec-Fetch-Site':'same-origin'},
                        {'Sec-Fetch-Site':'cross-site','Origin':self.origin},
                        {'Sec-Fetch-Site':'none'},{'Sec-Fetch-Site':'same-site'},
                        {'Sec-Fetch-Site':'same-origin','Origin':'null'},
                        {'Origin':self.origin,'Referer':self.origin+'.example.test/'},
                        {'Origin':'https://example.test'}):
            self.request(headers=headers,status=403)
        self.request(method='HEAD',headers={},status=403)
        self.request(method='POST',status=405)
        headers,body=self.request(headers={'Referer':self.origin+'/'})
        self.assertEqual(headers['Content-Type'],'video/mp4')
        self.assertEqual(headers['Accept-Ranges'],'bytes')
        self.assertEqual(headers['Cache-Control'],'no-store')
        self.assertEqual(headers['Cross-Origin-Resource-Policy'],'same-origin')
        self.assertEqual(headers['X-Content-Type-Options'],'nosniff')
        self.assertNotIn('Access-Control-Allow-Origin',headers)
        self.assertEqual(body,self.clip)
        headers,body=self.request('touch.vtt',headers={'Origin':self.origin})
        self.assertEqual(headers['Content-Type'],'text/vtt; charset=utf-8')
        self.assertEqual(body,self.vtt)
        headers,body=self.request(method='HEAD')
        self.assertEqual(body,b'')
        self.assertEqual(int(headers['Content-Length']),len(self.clip))

    def test_scrubbing(self):
        n=len(self.clip)
        for spec,start,end in [('0-1',0,1),('131071-262156',131071,262156),
                               ('1024-',1024,n-1),('-7',n-7,n-1),('4-999999',4,n-1),
                               ('-999999',0,n-1)]:
            headers,body=self.request(headers={'Origin':self.origin,'Range':'bytes='+spec},status=206)
            self.assertEqual(headers['Content-Range'],f'bytes {start}-{end}/{n}')
            self.assertEqual(int(headers['Content-Length']),end-start+1)
            self.assertEqual(body,self.clip[start:end+1])
        for spec in ('bytes=-0','bytes=-','bytes=4-2',f'bytes={n}-','bytes=0-1,4-7','bytes='+'9'*500+'-','pixels=0-1'):
            headers,body=self.request(headers={'Origin':self.origin,'Range':spec},status=416)
            self.assertEqual(headers['Content-Range'],f'bytes */{n}')
            self.assertEqual(body,b'')

    def test_unknown_names_links_and_wrong_types(self):
        outside=self.support/'touch.mp4'
        outside.write_bytes(self.clip)
        (self.media/'unknown.mp4').write_bytes(self.clip)
        (self.media/'drag.mp4').symlink_to(outside)
        os.link(outside,self.media/'catchup.mp4')
        (self.media/'swap.mp4').write_bytes(self.vtt)
        (self.media/'swap.vtt').write_bytes(self.clip)
        (self.media/'smoothing.mp4').mkdir()
        os.mkfifo(self.media/'touch-light.mp4')
        for name in ('','unknown.mp4','drag.mp4','catchup.mp4','swap.mp4','swap.vtt',
                     'smoothing.mp4','touch-light.mp4','scroll.mp4','touch.exe','touch.mp4?key=x',
                     'touch.mp4/','../touch.mp4','..%2Ftouch.mp4','%74ouch.mp4','touch%00.mp4'):
            _,body=self.request(name,status=404)
            self.assertNotIn(str(self.support).encode(),body)
        original=self.support/'Original'
        self.media.rename(original)
        try:
            self.media.symlink_to(self.support)
            self.request(status=404)
        finally:
            self.media.unlink(missing_ok=True)
            original.rename(self.media)
