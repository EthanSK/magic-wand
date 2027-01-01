# Test the local observer and read-only state without connecting to hardware. — GPT-6.1 Sol
import unittest,json
from types import SimpleNamespace
from bridge import accepted_usage,Store,Framer,validate,matching_port,ReceiverObserver,ActionControl,parse_action_post,parse_feature_post,parse_trail_post,ACTION_REQUEST,parse_input_report,ReceiverInputs,r58_battery
import calendar,time
import os,tempfile,socket,threading,subprocess,sys
from pathlib import Path

def packet(seq=1):return {'schema':1,'sensor':'wand','seq':seq,'ms':seq*20,'buttons':dict(thumb=False,index=False,middle=False),'imu':dict(ax=0,ay=0,az=1,gx=0,gy=0,gz=0)}
class BridgeTests(unittest.TestCase):
 def test_observe_only_the_connected_mouse_and_preserve_each_wands_battery(self):
  def row(token,active,battery):
   return dict(name='Wand',link='Bluetooth',token=token*32,active=active,battery=battery)
  rows=[row('a',False,'Last ≈43% · 1m ago'),row('b',True,'Battery unknown')]
  status=dict(pid=42,updatedAt='2026-12-10T20:00:00Z',ready=True,connected=True,actionsPaused=False,wandSelection=dict(options=rows),
              wiring={'mouse':'D4','touch':'D0','bottom-left':'D9','bottom-right':'D7'},
              normallyOpenMouse='D4',restMouse='D2',senseFirmwareUpdate=dict(installed=33))
  with tempfile.TemporaryDirectory() as temp:
   support=Path(temp)
   a=ActionControl(support,alive=lambda pid:pid==42)
   def save(): (support/'status.json').write_text(json.dumps(status))
   save()
   self.assertEqual([x['battery'] for x in a.state()['wandSelection']['options']],['Last ≈43% · 1m ago','Battery unknown'])
   rows[1]['battery']='≈39% · charging'
   save()
   self.assertEqual(a.state()['wandSelection']['options'][1]['battery'],'≈39% · charging')
   self.assertEqual(a.watch_buttons('a'*32)[0],409)
   self.assertEqual(a.watch_buttons('b'*32)[0],202)
   target=support/'button-activity.request'
   self.assertEqual(target.read_text(),'b'*32)
   self.assertEqual(target.stat().st_mode&0o777,0o600)
   target.unlink()
   status['senseFirmwareUpdate']['installed']=32
   save()
   self.assertEqual(a.watch_buttons('b'*32)[0],409)
   status['senseFirmwareUpdate']['installed']=33
   status['restMouse']='D9'
   rows[1]['battery']='wrong'
   save()
   self.assertNotIn('battery',a.state()['wandSelection']['options'][1])
   self.assertEqual(a.watch_buttons('b'*32)[0],409)
   self.assertFalse(target.exists())

 def test_wand_picker_reports_state_and_symbol_without_private_identity(self):
  row=dict(name='Older',link='Bluetooth',token='a'*32,active=True,connected=True,
           state='Needs setup',id='private',port='private',address='private')
  for value in ('🌙',None,'a'*17,42):
   projection=ActionControl.wand_selection(dict(wandSelection=dict(options=[dict(row,emoji=value)])))['wandSelection']
   item=projection['options'][0]
   self.assertEqual(item['state'],'Needs setup')
   self.assertEqual(item.get('emoji'),'🌙' if value=='🌙' else None)
   self.assertTrue(item['connected'])
   self.assertTrue(projection['locked'])
   self.assertNotIn('private',str(projection))
  self.assertEqual(ActionControl.wand_selection(dict(wandSelection=dict(options=[dict(row,token='wrong')]))),{})

 def test_delay_only_for_fresh_matched_pointer_posts(self):
  delay=dict(queue=0.1,process=0.2,post=0.3,max=0.6,events=12)
  status=dict(updatedAt='2026-12-10T20:00:00Z',connected=True,ready=True,actionsPaused=False,pointerDelay={**delay,'other':3})
  stamp=calendar.timegm(time.strptime(status['updatedAt'],'%Y-%m-%dT%H:%M:%SZ'))
  a=ActionControl(wall=lambda:stamp+2)
  self.assertEqual(a.features(status)['pointerDelay'],delay)
  counts=dict(stillnessHeld=420,tapHeld=6,belowPixel=31,otherZero=2)
  mixed=dict(status,pointerDelay={**delay,**counts,'extra':9})
  self.assertEqual(a.features(mixed)['pointerDelay'],{**delay,**counts})
  held=dict(status,pointerDelay={'events':0,**counts})
  self.assertEqual(a.features(held)['pointerDelay'],held['pointerDelay'])
  onlyJolts=dict.fromkeys(['events',*counts],0)
  onlyJolts['joltDrops']=5
  self.assertEqual(a.features(dict(status,pointerDelay=onlyJolts))['pointerDelay'],onlyJolts)
  for bad in [dict(events=0,stillnessHeld=5),dict.fromkeys(['events',*counts],0),
              {**held['pointerDelay'],'max':0},{**held['pointerDelay'],'tapHeld':True},
              {**held['pointerDelay'],'belowPixel':-1},{**held['pointerDelay'],'otherZero':100001}]:
   self.assertNotIn('pointerDelay',a.features(dict(status,pointerDelay=bad)))
  mixed['pointerDelay']['tapHeld']=False
  self.assertEqual(a.features(mixed)['pointerDelay'],delay)
  for k,v in [('events',0),('post',True),('max',float('nan')),('max',0.4),('queue',-1)]:
   self.assertNotIn('pointerDelay',a.features(dict(status,pointerDelay={**delay,k:v})))
  for change in [dict(connected=False),dict(ready=False),dict(actionsPaused=True)]:self.assertNotIn('pointerDelay',a.features({**status,**change}))
  a.wall=lambda:stamp+8
  self.assertNotIn('pointerDelay',a.features(status))
  self.assertNotIn('pointerDelay',a.features(held))
 def test_physical_tap_needs_both_mac_stages_but_no_pointer_move(self):
  status=dict(updatedAt='2026-12-10T20:00:00Z',connected=True,ready=True,actionsPaused=False)
  stamp=calendar.timegm(time.strptime(status['updatedAt'],'%Y-%m-%dT%H:%M:%SZ'))
  a=ActionControl(wall=lambda:stamp+1)
  click=dict(events=0,clicks=4,press=143.7,recognise=0.5,dispatch=0.12)
  self.assertEqual(a.features(dict(status,pointerDelay={**click,'other':8}))['pointerDelay'],click)
  both=dict(click,events=2,queue=0.2,process=0.1,post=0.05,max=1.2)
  self.assertEqual(a.features(dict(status,pointerDelay=both))['pointerDelay'],both)
  for k,v in [('clicks',True),('clicks',0),('dispatch',-1),('press',0),('recognise',float('nan'))]:
   self.assertNotIn('pointerDelay',a.features(dict(status,pointerDelay={**click,k:v})))
   self.assertNotIn('clicks',a.features(dict(status,pointerDelay={**both,k:v}))['pointerDelay'])
  for change in [dict(connected=False),dict(ready=False),dict(actionsPaused=True)]:
   self.assertNotIn('pointerDelay',a.features({**status,'pointerDelay':click,**change}))
  a.wall=lambda:stamp+8
  self.assertNotIn('pointerDelay',a.features(dict(status,pointerDelay=click)))
 def test_pose_metadata_leaves_raw_signals_alone(self):
  raw=dict(packet(),micros=4294967295,poseAxes='nypxpz',priorUp=[0,0,-1])
  self.assertEqual(validate(raw),raw)
  for edits,key in [({'priorUp':[0,0,0]},'priorUp'),({'priorUp':[1,False,0]},'priorUp'),
                    ({'poseAxes':'nxpxpz'},'poseAxes'),({'micros':-1},'micros')]:
   self.assertNotIn(key,validate(dict(raw,**edits)))
 def test_debug_revision_tracks_display_code_and_wiring_only(self):
  from bridge import dashboard_snapshot
  def dashboard_revision(assets,files):return dashboard_snapshot(assets,files)[0]
  with tempfile.TemporaryDirectory() as folder:
   assets=Path(folder)
   files={name:(name,'') for name in ('app.mjs','replacement-keys.json','index.html','styles.css')}
   revisions=set()
   for name in files:
    (assets/name).write_text('a')
    revisions.add(dashboard_revision(assets,files))
   self.assertEqual(len(revisions),len(files))
   unchanged,snapshot=dashboard_snapshot(assets,files)
   (assets/'status.json').write_text('new calibration')
   self.assertEqual(unchanged,dashboard_revision(assets,dict(reversed(list(files.items())))))
   (assets/'replacement-keys.json').write_text('b')
   self.assertNotEqual(unchanged,dashboard_revision(assets,files))
   self.assertEqual(snapshot['replacement-keys.json'],b'a')

 def test_library_keys_only_read_the_named_icon_and_handle_missing_or_damaged_resources(self):
  import plistlib
  from bridge import key_icon,KEY_APPS
  self.assertEqual(set(KEY_APPS),{'codex','mouse','flow','screenshot','chrome'})
  with tempfile.TemporaryDirectory() as folder:
   app=Path(folder)
   self.assertIsNone(key_icon(app))
   resources=app/'Contents'/'Resources'
   resources.mkdir(parents=True)
   info=resources.parent/'Info.plist'
   def field(tag,payload):return tag+(8+len(payload)).to_bytes(4,'big')+payload
   png=bytes.fromhex('89504e470d0a1a0a')+b'test'
   icns=field(b'icns',field(b'info',b'_')+field(b'ic07',png))
   image=resources/'Logo.icns'
   image.write_bytes(icns)
   info.write_bytes(plistlib.dumps({'CFBundleIconFile':'Logo'}))
   self.assertEqual(key_icon(app),png)
   image.write_bytes(icns[:-2])
   self.assertIsNone(key_icon(app))
   (resources.parent/'Other.icns').write_bytes(icns)
   for plist in ([],{'CFBundleIconFile':'../Other'}, {'CFBundleIconFile':42}):
    info.write_bytes(plistlib.dumps(plist))
    self.assertIsNone(key_icon(app))

 def test_update_status_survives_offline_handoff_and_exposes_only_confirmed_progress(self):
  control=ActionControl(alive=lambda pid:pid==13)
  update=dict(state='transferring',acknowledgedBytes=4096,imageBytes=9000,detail='private',request='private')
  status=dict(pid=13,actionsPaused=False,ready=False,connected=False,senseFirmwareUpdate=update)
  self.assertEqual(control.state(status)['firmwareUpdate'],dict(state='transferring',acknowledgedBytes=4096,imageBytes=9000))
  for invalid in (False,-1,10001,4.5):
   update['acknowledgedBytes']=invalid
   self.assertEqual(control.state(status)['firmwareUpdate'],dict(state='transferring'))
  update['state']='restarting'
  self.assertEqual(control.state(status)['firmwareUpdate'],dict(state='restarting'))
  status['pid']=15
  self.assertNotIn('firmwareUpdate',control.state(status))

 def test_browser_module_imports_are_served_by_observer(self):
  # Follow the real browser import graph: a packaged file alone does not prove
  # the observer serves it. No receiver, hardware or recording is involved.
  import re,urllib.request
  from concurrent.futures import ThreadPoolExecutor
  from bridge import DashboardServer,make_handler
  assets=Path(__file__).parent
  server=DashboardServer(('127.0.0.1',0),make_handler(Store(),assets,0))
  port=server.server_port
  server.RequestHandlerClass=make_handler(Store(),assets,port)
  worker=threading.Thread(target=server.serve_forever,daemon=True);worker.start()
  try:
   def read(name):
    with urllib.request.urlopen(f'http://127.0.0.1:{port}/{name}',timeout=5) as response:
     return response.headers.get_content_type(),response.read().decode()
   mime,html=read('');self.assertIn('data-local-bridge="1"',html)
   revision=re.search(r'data-debug-revision="([0-9a-f]{24})"',html).group(1)
   def reader():
    with urllib.request.urlopen(f'http://127.0.0.1:{port}/api/wand',timeout=5) as response:
     self.assertEqual(response.headers['X-Wand-Debug'],revision)
     return response.headers['X-Wand-Reader']
   initial=reader()
   self.assertTrue(initial)
   self.assertEqual(reader(),initial)
   server.RequestHandlerClass=make_handler(Store(),assets,port)
   self.assertNotEqual(reader(),initial)
   # Debug must finish loading even if the optional WebGL scene is slow.
   self.assertNotIn('src="backdrop.mjs"',html)
   self.assertRegex(html,r"addEventListener\('load',\s*\(\)=>import\('\./backdrop\.mjs'\)")
   dynamic=r'''import\(\s*['"]\./([^'"]+\.mjs)['"]\s*\)'''
   pending=re.findall(r'''src=['"]([^'"]+\.mjs)['"]''',html)+re.findall(dynamic,html);seen=set()
   while pending:
    name=pending.pop()
    if name in seen:continue
    seen.add(name);mime,source=read(name)
    self.assertEqual(mime,'text/javascript',name)
    pending.extend(re.findall(r"from\s+['\"]\./([^'\"]+\.mjs)['\"]",source))
    pending.extend(re.findall(dynamic,source))
   self.assertTrue({'app.mjs','backdrop.mjs','lair.mjs','update-room.mjs'}<=seen)
   self.assertTrue({'films.mjs','film-hand.mjs','film-effects.mjs','film-stories.mjs','live-instruments.mjs','pointer-instruments.mjs','feature-visuals.mjs'} <= seen)
   self.assertIn('control-roles.mjs',seen)
   self.assertIn('battery-history.mjs',seen)
   self.assertIn('trail-preview.mjs',seen)
   self.assertIn('assembly.mjs',seen)
   for module in ['arrivals.mjs','flights.mjs','phenomena.mjs','visitors.mjs','lens.mjs','beam.mjs','orbit.mjs','cosmos.mjs','library.mjs','worlds.mjs','wreckage.mjs','flares.mjs','galaxy.mjs','finishes.mjs','vault.mjs','furnishings.mjs']:
    self.assertIn(module,seen)
   self.assertEqual(html.count('id="wand-debug-observatory-beam"'),1)
   scene=(assets/'observatory-assets.txt').read_text().splitlines()
   self.assertEqual(len(set(scene)),len(scene))
   self.assertEqual({n for n in scene if n.endswith('.mjs')},seen-{'trail-preview.mjs','battery-history.mjs','films.mjs','film-hand.mjs','film-effects.mjs','film-stories.mjs','live-instruments.mjs','pointer-instruments.mjs','feature-visuals.mjs','app.mjs','library.mjs','backdrop.mjs','control-roles.mjs','model.mjs','transports.mjs'})
   # Browser and app loading together must not strand the page on its still.
   with ThreadPoolExecutor(max_workers=12) as pool:
    for mime,source in pool.map(read,sorted(seen)*2):
     self.assertEqual(mime,'text/javascript')
     self.assertTrue(source.strip())
   maps={n for n in scene if n.endswith('.jpg')}
   self.assertEqual(maps,{'earth.jpg','night.jpg','clouds.jpg','roman.jpg','wood.jpg','tarnish.jpg','patina.jpg',
                          'rocket-earthrise.jpg','rocket-soyuz.jpg','rocket-laika.jpg'})
   for name,mime in [('visitors.bin','application/octet-stream'),('spiral.png','image/png'),('whorl.png','image/png'),('spirals.bin','application/octet-stream'),('assembly.bin','application/octet-stream'),('furnishings.bin','application/octet-stream'),('library.png','image/png'),('orientation.png','image/png'),*((m,'image/jpeg') for m in maps)]:
    with urllib.request.urlopen(f'http://127.0.0.1:{port}/{name}') as response:
     self.assertEqual(response.headers.get_content_type(),mime)
     self.assertEqual(response.read(),(assets/name).read_bytes())
   for name in ['three.module.min.js','three.core.min.js']:
    route='docs/lib/three-0.185.1/'+name
    mime,payload=read(route)
    self.assertEqual(mime,'text/javascript')
    self.assertEqual(payload,(assets.resolve().parents[2]/route).read_text())
   for name in ('docs/lib/three-0.185.1/../../../wand.json','observatory-assets.txt','bridge.py','extra.jpg'):
    with self.assertRaises(urllib.error.HTTPError) as denied:
     read(name)
    with denied.exception as response:
     self.assertEqual(response.code,404)
  finally:server.shutdown();server.server_close();worker.join()
 def test_second_dashboard_preserves_active_observer_socket(self):
  with tempfile.TemporaryDirectory(prefix='wand-',dir='/tmp') as d:
   path=Path(d)/'observer.sock';owner=socket.socket(socket.AF_UNIX,socket.SOCK_DGRAM);owner.bind(str(path));inode=path.stat().st_ino
   try:
    with self.assertRaisesRegex(RuntimeError,'already running'):ReceiverObserver(path,Store(),threading.Event())
    self.assertEqual(path.stat().st_ino,inode)
    sender=socket.socket(socket.AF_UNIX,socket.SOCK_DGRAM)
    try:sender.sendto(b'original owner',str(path));self.assertEqual(owner.recv(100),b'original owner')
    finally:sender.close()
   finally:owner.close()
 def test_dead_observer_socket_is_reclaimed(self):
  with tempfile.TemporaryDirectory(prefix='wand-',dir='/tmp') as d:
   path=Path(d)/'observer.sock';old=socket.socket(socket.AF_UNIX,socket.SOCK_DGRAM);old.bind(str(path));old.close()
   halt=threading.Event();observer=ReceiverObserver(path,Store(),halt)
   halt.set();observer.close();self.assertFalse(path.exists())
 def test_app_observer_exits_when_owning_receiver_has_gone(self):
  with tempfile.TemporaryDirectory(prefix='wand-',dir='/tmp') as d:
   root=Path(d);path=root/'observer.sock'
   result=subprocess.run([sys.executable,str(Path(__file__).with_name('bridge.py')),'--receiver','--no-record','--port','0','--parent-pid','-1','--receiver-socket',str(path),'--receiver-log',str(root/'receiver.log')],capture_output=True,text=True,timeout=5)
   self.assertEqual(result.returncode,0,result.stderr);self.assertIn('Magic Wand live dashboard:',result.stdout);self.assertFalse(path.exists())
 def test_fresh_and_stale_are_distinct(self):
  now=[0.0];s=Store(lambda:now[0]);n=s.begin('USB');s.record(packet(),'USB',n);self.assertEqual(s.snapshot()['status'],'live');now[0]=1.5;self.assertEqual(s.snapshot()['status'],'stale')
 def test_usb_blocks_wireless_and_old_session(self):
  s=Store();n=s.begin('Bluetooth');s.usb_present=True;self.assertFalse(s.record(packet(),'Bluetooth',n));m=s.begin('USB');self.assertFalse(s.record(packet(),'USB',n));self.assertTrue(s.record(packet(),'USB',m))
 def test_cursor_returns_only_new_frames_and_never_identifiers(self):
  s=Store();n=s.begin('USB');p=packet();p['device_identifier']='not public';s.record(p,'USB',n);self.assertNotIn('device_identifier',json.dumps(s.snapshot()));self.assertEqual(len(s.snapshot(1)['packets']),0);s.record(packet(2),'USB',n);self.assertEqual(len(s.snapshot(1)['packets']),1)
 def test_framing_recovers(self):
  out=[];f=Framer(out.append);v=(json.dumps(packet())+'\n').encode();f.feed(v[:25]);f.feed(v[25:]);f.feed(b'x'*3000+b'\n'+v);self.assertEqual(len(out),2)
 def test_button_packet_is_required(self):
  p=packet();p['sensor']='hand'
  with self.assertRaises(ValueError):validate(p)
  p=packet();p['buttons']['thumb']=0
  with self.assertRaises(ValueError):validate(p)
  p=packet();p['schema']=True
  with self.assertRaises(ValueError):validate(p)
 def test_match_original_sense_but_not_unrelated_board(self):
  for pid in [0x8045,0x0045]:self.assertTrue(matching_port(SimpleNamespace(vid=0x2886,pid=pid,product='XIAO nRF52840 Sense')))
  self.assertFalse(matching_port(SimpleNamespace(vid=0x2886,pid=0x9999,product='XIAO MG24')))
 def test_receiver_observer_reads_owner_packets_without_hardware(self):
  # No socket is bound here: only the datagram handling is exercised.
  s=Store();o=object.__new__(ReceiverObserver);o.store=s;o.sessions={}
  o.receive(json.dumps({'type':'packet','transport':'USB','session':3,'packet':packet(1)}).encode())
  o.receive(json.dumps({'type':'packet','transport':'USB','session':3,'packet':packet(2)}).encode())
  snap=s.snapshot(0);self.assertEqual(snap['status'],'live');self.assertEqual(snap['transport'],'USB');self.assertEqual(len(snap['packets']),2)
  o.receive(json.dumps({'type':'packet','transport':'Bluetooth','session':4,'packet':packet(1)}).encode())
  self.assertEqual(s.snapshot()['transport'],'Bluetooth');self.assertEqual(s.snapshot()['session'],2,'a receiver session change is a new dashboard session')
  o.receive(b'not json');o.receive(json.dumps({'type':'packet','transport':'Serial','session':5,'packet':packet(9)}).encode())
  bad=packet(10);bad['sensor']='hand';o.receive(json.dumps({'type':'packet','transport':'Bluetooth','session':4,'packet':bad}).encode())
  self.assertEqual(s.cursor,3)
  o.receive(json.dumps({'type':'status','state':'searching','session':4}).encode());self.assertEqual(s.status,'searching')
 def test_restarted_receiver_session_number_is_a_new_browser_sequence(self):
  s=Store();o=object.__new__(ReceiverObserver);o.store=s;o.sessions={}
  def receive(v):o.receive(json.dumps(v).encode())
  receive({'type':'packet','transport':'USB','session':1,'packet':packet(900)})
  old=s.session
  receive({'type':'status','state':'live','transport':'USB','session':1})
  receive({'type':'packet','transport':'USB','session':1,'packet':packet(1)})
  self.assertGreater(s.session,old);self.assertEqual(s.snapshot()['packets'][0]['packet']['seq'],1)
  self.assertTrue(s.usb_present)
 # Debug pause: the receiver owns the state; this page only requests and displays it.
 def actions(self,status=None,alive=lambda pid:pid==4242,receiver=None):
  d=tempfile.TemporaryDirectory();self.addCleanup(d.cleanup);root=Path(d.name)
  if status is not None:(root/'status.json').write_text(json.dumps(status))
  t=[0.0]
  def sleep(dt):
   t[0]+=dt
   if receiver:receiver(root)
  return root,ActionControl(root,alive=alive,clock=lambda:t[0],sleep=sleep)
 def test_actions_unavailable_without_a_live_current_receiver(self):
  for status,alive in [(None,lambda pid:True),({'pid':4242,'actionsPaused':True},lambda pid:False),({'pid':4242},lambda pid:True),({'pid':'4242','actionsPaused':False},lambda pid:True)]:
   _,a=self.actions(status,alive);self.assertEqual(a.state(),{'available':False,'paused':None},status)
  _,a=self.actions({'pid':4242,'actionsPaused':True,'actionsPausedAt':12.5,'ready':True,'pointerPath':'direct'});self.assertEqual(a.state(),{'available':True,'paused':True,'since':12.5,'ready':True,'pointerPath':'direct','connected':False,'battery':None,'versions':{},'features':None,'buttonCheck':None})
  _,a=self.actions({'pid':4242,'actionsPaused':False,'pointerPath':'smoothed'});self.assertIsNone(a.state()['pointerPath'],'unknown path is never shown as a real mode')
 def test_versions_are_read_from_live_receiver_not_desired_firmware(self):
  _,a=self.actions({'pid':4242,'actionsPaused':False,'versions':{'receiver':'1.2.202','build':'207','controlCode':'wand-abc','privatePath':'never'},'options':{'controlVersion':3},'senseFirmwareUpdate':{'installed':17,'firmware':99,'bootloader':'0.6.1','updater':1}})
  self.assertEqual(a.state()['versions'],{'receiver':'1.2.202','build':'207','controlCode':'wand-abc','controls':3,'firmware':17,'bootloader':'0.6.1','updater':1})
  _,gone=self.actions({'pid':4242,'actionsPaused':False,'versions':{'receiver':'1.2.202'}},alive=lambda pid:False)
  self.assertNotIn('versions',gone.state())
 def test_live_explanations_only_use_received_values(self):
  base=dict(pointerPosts=3,pointerTravel=3.5,follow=True,paused=False,recording=False,hud=False,pointerPath='direct')
  self.assertEqual(accepted_usage(base),base)
  for kind in ('electricity','fire','nature','water','off'):
   self.assertEqual(accepted_usage(dict(base,trailElement=kind,selection=True)),dict(base,trailElement=kind,selection=True))
  for invalid in ('other',[],1,None):
   self.assertEqual(accepted_usage(dict(base,trailElement=invalid,selection=1)),base)
  fields=dict(drag=False,verticalLock=True,ignoredSideways=4,scrollX=0,scrollY=-12.5)
  self.assertEqual(accepted_usage({**base,**fields,'position':[1,2]}),{**base,**fields})
  self.assertEqual(accepted_usage(dict(base,verticalLock=1,drag=0,ignoredSideways=-1,scrollX=True,scrollY=float("nan"))),base)
  status={'pid':4242,'updatedAt':'2026-12-10T20:00:00Z','device':'sense'}
  _,a=self.actions(status);a.wall=lambda:calendar.timegm(time.strptime(status['updatedAt'],'%Y-%m-%dT%H:%M:%SZ'))
  gaps=dict(total=500,over=2,limited=1,longestUs=49000,lastOverUs=34000,lastUs=4200,limitUs=25000)
  for key,valid,invalid in [('supportsCalmHUDScenes',True,[0,1,"true"]),('hudPicturesEnabled',False,[0,1,'yes']),
                            ('pointerIntervals',gaps,[dict(gaps,total=1),dict(gaps,limited=3),dict(gaps,lastUs=True),dict(gaps,longestUs=50001)]),('pointerCatchupCombined',7,[True,-1,2**53])]:
   self.assertNotIn(key,a.features(status))
   self.assertEqual(a.features({**status,key:valid})[key],valid)
   for bad in invalid:self.assertNotIn(key,a.features({**status,key:bad}))

 def test_feature_flags_are_current_applied_facts_without_private_values(self):
  status={'pid':4242,'actionsPaused':False,'updatedAt':'2026-12-10T20:00:00Z','device':'sense','directPointerSmoothing':True,'directPointerStillnessRejection':False,'nativeMouseDrag':True,'hasDoubleClickHoldScroll':True,'guideVisible':False,'devicePath':'private','experiment':{'sensorHz':416,'reportsPerSecond':225.5,'pointerEventsPerSecond':0,'label':'private'},'options':{'controlVersion':3,'quietMouseHold':False,'flickScroll':False,'private':'secret'},'touchFollow':{'required':True,'hasVerticalInversion':False},'settings':{'values':{'flickScroll':True}}}
  _,a=self.actions(status);a.wall=lambda:calendar.timegm(time.strptime('2026-12-10T20:00:02Z','%Y-%m-%dT%H:%M:%SZ'))
  result=a.state()['features'];self.assertTrue(result['directPointerSmoothing']);self.assertFalse(result['options']['flickScroll']);self.assertEqual(result['rates']['sensorHz'],416);self.assertEqual(result['ageSeconds'],2)
  status['op1Aim']={'samples':1,'separate':0,'legacy':False,'mean':2.5,'last':2.5,'x':100,'y':200}
  self.assertEqual(a.features(status)['op1Aim'],{'samples':1,'separate':0,'legacy':False,'mean':2.5,'last':2.5})
  status['op1Aim']['last']=float('nan')
  self.assertNotIn('op1Aim',a.features(status))
  del status['op1Aim']
  self.assertNotIn('private',json.dumps(result));self.assertNotIn('settings',result)
  a.wall=lambda:calendar.timegm(time.strptime('2026-12-10T20:00:06Z','%Y-%m-%dT%H:%M:%SZ'));self.assertTrue(a.state()['features']['directPointerSmoothing'],'unchanged state stays current while its exact receiver process lives')
  a.alive=lambda pid:False;self.assertNotIn('features',a.state());a.alive=lambda pid:True
  status['updatedAt']='bad';self.assertIsNone(a.features(status))
  status['updatedAt']='2026-12-10T20:00:06Z';status['directPointerSmoothing']=1;status['experiment']['reportsPerSecond']=float('inf')
  result=a.features(status);self.assertNotIn('directPointerSmoothing',result);self.assertNotIn('reportsPerSecond',result['rates'])
 def test_motion_notice_only_for_a_live_waiting_sense(self):
  detail={'phase':'waiting','known':False,'saved':False,'motionNotice':'Set the wand down.','private':'private'}
  status={'pid':4242,'actionsPaused':True,'updatedAt':'2026-12-10T20:00:00Z','device':'sense','ready':True,'connected':True,'deskCalibration':detail}
  _,a=self.actions(status);a.wall=lambda:calendar.timegm(time.strptime('2026-12-10T20:00:02Z','%Y-%m-%dT%H:%M:%SZ'))
  self.assertEqual(a.state()['features']['deskCalibration'],{k:v for k,v in detail.items() if k!='private'})
  for change in [{'ready':False},{'connected':False},{'device':'puck'},{'deskCalibration':dict(detail,known=True)},
                 *[{'deskCalibration':dict(detail,motionNotice=x)} for x in (None,False,'','a\nb','x'*161)]]:
   self.assertNotIn('motionNotice',a.features({**status,**change})['deskCalibration'])
 def test_history_returns_only_the_selected_wands_recent_readings(self):
  status=dict(pid=4242,device='sense',actionsPaused=False,settings=dict(values=dict(batteryHistory=True)),
              batteryHistory=dict(revision=12,storageProblem=False),updateWork=dict(active=True,expiresAt=302000))
  root,a=self.actions(status);a.wall=lambda:300000
  self.assertEqual(a.state()['batteryHistory'],dict(enabled=True,revision=12,storageProblem=False,awakeUntil=302000))
  self.assertEqual(a.history(),(200,{'entries':[]}))
  saved=root/'battery-history.json'
  one=dict(time=299999,kind='sample',mode='deskSleep',charging=False,transport='Bluetooth',millivolts=3920,percent=73,awakeUntil=302000)
  def archive(row):
   saved.write_text(json.dumps(dict(selected='one',boards={'one':[dict(one,time=1),row],'two':[dict(one,time=298000)]})))
   saved.chmod(0o600)
  archive(dict(one,private='private'))
  self.assertEqual(a.history(),(200,{'entries':[one]}))
  saved.chmod(0o644);self.assertEqual(a.history()[0],503)
  for row in [dict(one,percent=True),dict(one,transport='private'),dict(one,charging=1),dict(one,millivolts=9),dict(one,kind='unknown')]:
   archive(row);self.assertEqual(a.history()[0],503)
  saved.unlink();saved.symlink_to(root/'status.json')
  self.assertEqual(a.history()[0],503)
  status['batteryHistory']['otherBoard']=True
  (root/'status.json').write_text(json.dumps(status))
  self.assertEqual(a.history(),(200,{'entries':[]}))
 def test_pause_history_is_a_saved_native_receipt_and_never_an_action_pause(self):
  status=dict(pid=4242,device='sense',actionsPaused=False,settings=dict(values=dict(batteryHistory=True)),
              batteryHistory=dict(revision=12,storageProblem=False))
  def receiver(root):
   request=json.loads((root/'settings.request').read_text())
   self.assertEqual(request['scope'],'saved')
   self.assertEqual(request['settings'],{'batteryHistory':False})
   status['settings']['values'].update(request['settings'])
   status['settingsRequest']={'id':request['id'],'applied':['batteryHistory']}
   (root/'status.json').write_text(json.dumps(status))
  root,a=self.actions(status,receiver=receiver)
  self.assertEqual(a.trial('batteryHistory',False)[0],409)
  self.assertEqual(a.set_history(1)[0],409)
  code,result=a.set_history(False)
  self.assertEqual(code,200);self.assertTrue(result['confirmed'])
  self.assertFalse(result['state']['batteryHistory']['enabled'])
  self.assertFalse(result['state']['paused'])
  self.assertFalse((root/'settings.request').exists())
  self.assertFalse((root/ACTION_REQUEST).exists())
 def test_battery_is_the_receivers_voltage_estimate_with_its_age_only(self):
  root,a=self.actions({'pid':4242,'actionsPaused':False,'connected':True,'battery':{'percent':81,'volts':3.987,'measuredAt':1000}})
  a.wall=lambda:1090
  self.assertEqual(a.state()['battery'],{'percent':81,'volts':3.99,'ageSeconds':90,'charging':None},'no charger reading is never shown as charging');self.assertTrue(a.state()['connected'])
  for flag in (True,False):
   _,c=self.actions({'pid':4242,'actionsPaused':False,'battery':{'percent':94,'volts':4.099,'measuredAt':1},'senseFirmwareUpdate':{'charging':flag,'batteryMillivolts':4099}});self.assertIs(c.state()['battery']['charging'],flag)
  _,c=self.actions({'pid':4242,'actionsPaused':False,'battery':{'percent':94,'volts':4.099,'measuredAt':1},'senseFirmwareUpdate':{'charging':None}});self.assertIsNone(c.state()['battery']['charging'])
  for bad in [{'percent':81.5,'volts':3.9,'measuredAt':1},{'percent':120,'volts':3.9,'measuredAt':1},{'percent':50,'volts':9,'measuredAt':1},'81%',None]:
   _,b=self.actions({'pid':4242,'actionsPaused':False,'battery':bad});self.assertIsNone(b.state()['battery'],bad)
  self.assertNotIn('hours',json.dumps(a.state()),'no runtime is invented')
 def trial_status(self):
  return {'pid':4242,'actionsPaused':False,'ready':True,'connected':True,'recording':False,'updatedAt':'2026-12-10T20:00:00Z','settings':{'sessionSupported':['pointerSmoothing'],'values':{'pointerSmoothing':True,'private':'secret'},'unavailable':{},'sessionOnly':[]}}
 def trail_status(self):
  status=self.trial_status()
  status['recording']=True
  values=dict(mouseTrailLook=0,hudTrailLook=1,recordingTrailLook=2,natureTrail=False,agentFlowCircling=False,pointerTrail=True)
  status['settings'].update(values=values,sessionSupported=list(values),sessionSelectable=list(values),
    sessionOnly=['natureTrail','agentFlowCircling','pointerTrail'],resetValues=dict(natureTrail=True,agentFlowCircling=True,pointerTrail=False),
    trailTarget='recordingTrailLook',trailLooks=[dict(id='electricity',name='Electricity'),dict(id='fire',name='Recording fire'),dict(id='nature',name='Realivy')])
  return status
 def test_trail_projection_and_local_write_contract(self):
  status=self.trail_status()
  status['settings']['trailLooks'][0]['private']='not-for-debug'
  _,a=self.actions(status)
  controls=a.state()['features']['settings']
  self.assertNotIn('not-for-debug',json.dumps(controls))
  self.assertEqual(controls['trailTarget'],'recordingTrailLook')
  self.assertEqual(len(controls['trailLooks']),3)
  status['settings']['trailLooks'][1]['id']='electricity'
  self.assertNotIn('trailLooks',a.features(status)['settings'])
  headers={'Host':'127.0.0.1:8872','Origin':'http://127.0.0.1:8872','Content-Type':'application/json'}
  body=dict(setting='hudTrailLook',scope='saved',value=0)
  post=lambda values,origin=headers:parse_trail_post(origin,json.dumps(values).encode(),8872)[0]
  self.assertEqual(post(body),200)
  self.assertEqual(post(dict(setting='hudTrailLook',scope='restore')),200)
  for patch in [dict(value=v) for v in (None,True,-1,1.0,'2',33)]+[dict(setting='unknown'),dict(scope='restore'),dict(scope='other'),dict(resetSession=True)]:
   self.assertEqual(post({**body,**patch}),400)
  self.assertEqual(post(body,{**headers,'Origin':'http://example.com'}),403)
  self.assertEqual(parse_feature_post(headers,b'{"setting":"mouseTrailLook","enabled":true}',8872)[0],400)
 def test_trail_scoped_save_and_restore_preserve_other_trials(self):
  status=self.trail_status();settings=status['settings']
  previous=settings['sessionOnly'][:]
  def receiver(root):
   path=root/'settings.request'
   request=json.loads(path.read_text());path.unlink()
   self.assertEqual(set(request),{'id','settings','scope','version'})
   [(key,value)]=request['settings'].items()
   if request['scope']=='saved':
    settings['values'][key]=value
   elif value is not None:
    settings['resetValues'].setdefault(key,settings['values'][key])
    settings['values'][key]=value
    if key not in settings['sessionOnly']:settings['sessionOnly'].append(key)
   else:
    settings['values'][key]=settings['resetValues'].pop(key)
   if value is None or request['scope']=='saved':
    if key in settings['sessionOnly']:settings['sessionOnly'].remove(key)
    settings['resetValues'].pop(key,None)
   status['settingsRequest']={'id':request['id'],'applied':[key],'errors':{}}
   (root/'status.json').write_text(json.dumps(status))
  root,a=self.actions(status,receiver=receiver)
  for invalid in (True,-1,1.0,'1',4):
   self.assertEqual(a.set_trail_look('mouseTrailLook','session',invalid)[0],400)
  self.assertEqual(a.set_trail_look('mouseTrailLook','restore')[0],409)
  self.assertEqual(a.trial('mouseTrailLook',True)[0],409)
  self.assertFalse((root/'settings.request').exists())
  for key,scope,value in [('mouseTrailLook','session',3),('hudTrailLook','session',2),('mouseTrailLook','session',1)]:
   self.assertEqual(a.set_trail_look(key,scope,value)[0],200)
  settings['sessionSelectable'].remove('mouseTrailLook')
  (root/'status.json').write_text(json.dumps(status))
  self.assertEqual(a.set_trail_look('mouseTrailLook','saved',3)[0],409)
  self.assertEqual(a.set_trail_look('mouseTrailLook','restore')[0],200)
  self.assertEqual(settings['values']['mouseTrailLook'],0)
  self.assertEqual(settings['sessionOnly'],previous+['hudTrailLook'])
  self.assertEqual(a.set_trail_look('hudTrailLook','saved',2)[0],200)
  self.assertEqual(a.set_trail_look('hudTrailLook','saved',0)[0],200)
  self.assertEqual(settings['sessionOnly'],previous)
  self.assertEqual(settings['values']['recordingTrailLook'],2)
  self.assertTrue(status['recording'])
 def test_trail_receipt_must_confirm_value_and_scope(self):
  for mismatch in ('value','scope','reset','restore'):
   status=self.trail_status()
   key='hudTrailLook'
   s=status['settings']
   if mismatch=='restore':
    s['sessionOnly'].append(key)
    s['resetValues'][key]=2
   def receiver(root):
    path=root/'settings.request'
    request=json.loads(path.read_text());path.unlink()
    status['settingsRequest']={'id':request['id'],'applied':[key],'errors':{}}
    if mismatch=='restore':s['sessionOnly'].remove(key)
    else:
     if mismatch!='value':s['values'][key]=3
     if mismatch!='scope':s['sessionOnly'].append(key)
     s['resetValues'][key]=0 if mismatch=='reset' else 1
    (root/'status.json').write_text(json.dumps(status))
   root,a=self.actions(status,receiver=receiver)
   code,response=a.set_trail_look(key,'restore') if mismatch=='restore' else a.set_trail_look(key,'session',3)
   self.assertEqual((code,response['outcome']),(504,'unknown'))
   self.assertFalse((root/'settings.request').exists())
 def test_version_origins_preserve_native_slots_and_manual_choice(self):
  status=self.trial_status()
  menu=dict(key='upwardAimVersion',labels=['First','Keep right','Past vertical','Earlier aim','Later'])
  status['settings'].update(sessionSupported=['upwardAim','upwardAimVersion'],previews={'upwardAim':menu},
    values=dict(upwardAim=False,upwardAimVersion=2),sessionOnly=['upwardAimVersion'],resetValues=dict(upwardAimVersion=0))
  for origins in [None,[],{'4':2,'2':True,'3':3,'5':6,'1':0,'9':3,'03':1,'extra':'private'}]:
   if origins is not None:menu['restores']=origins
   _,a=self.actions(status)
   settings=a.state()['features']['settings']
   expected=dict(key=menu['key'],labels=menu['labels'])
   if isinstance(origins,dict):expected['restores']={'4':2}
   self.assertEqual(settings['previews'],{'upwardAim':expected})
   self.assertEqual(settings['values'],{'upwardAim':False,'upwardAimVersion':2})
   self.assertEqual(settings['resetValues'],{'upwardAimVersion':0})

 def test_preview_menu_from_running_controller_only(self):
  status=self.trial_status()
  keys=['pointerFiltering','filteringVersion']
  status['settings'].update(sessionSupported=keys,sessionSelectable=keys,previews={
    'pointerFiltering':dict(key='filteringVersion',labels=['First filter','Current filter']),
    'unknown':dict(key='filteringVersion',labels=['New','Unknown'])},
    values=dict(pointerFiltering=False,filteringVersion=0))
  def receiver(root):
   request=root/'settings.request'
   if not request.exists():return
   value=json.loads(request.read_text());request.unlink()
   self.assertEqual(value['scope'],'session')
   selected=value['settings']['filteringVersion']
   status['settings']['values']['filteringVersion']=selected
   status['settingsRequest']={'id':value['id'],'applied':['filteringVersion'],'errors':{}}
   (root/'status.json').write_text(json.dumps(status))
  root,a=self.actions(status,receiver=receiver)
  for bad in [2,-1,True,'1']:
   self.assertEqual(a.trial('filteringVersion',bad)[0],400)
  for i in [1,0]:
   code,result=a.trial('filteringVersion',i)
   self.assertEqual(code,200)
   flags=result['state']['features']['settings']
   self.assertEqual(flags['values'],dict(pointerFiltering=False,filteringVersion=i))
   self.assertEqual(list(flags['previews']),['pointerFiltering'])
 def test_sensor_rate_trial_only_from_native_list(self):
  status=self.trial_status()
  status['settings'].update(sessionSupported=['sensorRate'],sessionSelectable=['sensorRate'],sensorRates=[104,208,416],values={'sensorRate':416})
  status['experiment']={'sensorHz':416,'rateState':'confirmed','rateComparison':[dict(hz=104,activeSeconds=3500,comparedSeconds=2900,dropMV=31,private='secret'),dict(hz=208)]}
  def receiver(root):
   request=root/'settings.request'
   if not request.exists():return
   value=json.loads(request.read_text());self.assertEqual(value['scope'],'session');self.assertEqual(value['settings'],{'sensorRate':208});request.unlink()
   status['settings']['values']['sensorRate']=208
   status['settingsRequest']={'id':value['id'],'applied':['sensorRate'],'errors':{}}
   (root/'status.json').write_text(json.dumps(status))
  root,a=self.actions(status,receiver=receiver)
  self.assertEqual(a.trial('sensorRate',169)[0],400)
  self.assertEqual(a.trial('sensorRate',True)[0],400)
  code,result=a.trial('sensorRate',208)
  self.assertEqual(code,200);self.assertTrue(result['confirmed'])
  facts=result['state']['features']
  self.assertEqual(facts['settings']['values']['sensorRate'],208)
  self.assertEqual(facts['rates']['sensorHz'],416)
  self.assertEqual(len(facts['rateComparison']),1);self.assertNotIn('secret',json.dumps(facts))
  self.assertEqual(sorted(p.name for p in root.iterdir()),['status.json'])
 def test_power_mode_saves_one_named_setting_only(self):
  status=self.trial_status()
  status['settings'].update(sessionSupported=['wandAnimations','pointerSmoothing'],sessionSelectable=['wandAnimations','pointerSmoothing'],sessionOnly=['pointerSmoothing'],values={'wandAnimations':True,'pointerSmoothing':False})
  def receiver(root):
   request=root/'settings.request'
   if not request.exists():return
   value=json.loads(request.read_text())
   self.assertEqual(value['scope'],'saved')
   self.assertEqual(value['settings'],{'wandAnimations':False})
   request.unlink()
   status['settings']['values']['wandAnimations']=False
   status['settingsRequest']={'id':value['id'],'applied':['wandAnimations'],'errors':{}}
   (root/'status.json').write_text(json.dumps(status))
  root,a=self.actions(status,receiver=receiver)
  self.assertEqual(a.set_power_mode(1)[0],409)
  self.assertEqual(a._settings_request('pointerSmoothing',True,1,False,saved_visual=True)[0],409)
  code,value=a.set_power_mode(False)
  self.assertEqual(code,200)
  self.assertTrue(value['confirmed'])
  control=value['state']['features']['settings']
  self.assertIs(control['values']['wandAnimations'],False)
  self.assertEqual(control['sessionOnly'],['pointerSmoothing'])
  _,old=self.actions(self.trial_status())
  self.assertEqual(old.set_power_mode(True)[0],409)
 def test_current_app_gesture_status_and_trial_come_from_receiver(self):
  status=self.trial_status()
  keys=['appGestures','heldShortcuts']
  status['settings'].update(sessionSupported=keys,sessionSelectable=keys,
      values=dict(appGestures=True,heldShortcuts=True))
  def receiver(root):
   request=root/'settings.request'
   if not request.exists():return
   value=json.loads(request.read_text());request.unlink()
   self.assertEqual(value['scope'],'session')
   self.assertEqual(value['settings'],{'appGestures':False})
   status['settings']['values']['appGestures']=False
   status['settings']['sessionOnly']=['appGestures']
   status['settingsRequest']={'id':value['id'],'applied':['appGestures'],'errors':{}}
   (root/'status.json').write_text(json.dumps(status))
  _,a=self.actions(status,receiver=receiver)
  self.assertNotIn('supportsAppGestures',a.state(status)['features'])
  for support in (False,True):
   status['supportsAppGestures']=support
   self.assertIs(a.state(status)['features']['supportsAppGestures'],support)
  code,value=a.trial('appGestures',False)
  self.assertEqual(code,200)
  self.assertTrue(value['confirmed'])
  features=value['state']['features']
  self.assertTrue(features['supportsAppGestures'])
  self.assertEqual(features['settings']['values'],{'appGestures':False,'heldShortcuts':True})
  self.assertEqual(features['settings']['sessionOnly'],['appGestures'])
 def test_backgrounds_share_settings_and_cannot_write_ivy_or_clear_trials(self):
  status=self.trial_status()
  status['supportsEditorHistory']=True
  status['supportsHUDBackgrounds']=True;status['supportsHUDTaps']=True
  choices={'hudBackgrounds':True,'natureTrail':False,'pointerTrail':True,'wandAnimations':True,'calmHUDScenes':True}
  status['settings'].update(sessionSupported=list(choices),sessionSelectable=list(choices),
      sessionOnly=['natureTrail','pointerTrail'],values=choices)
  writes=[]
  def receiver(root):
   request=root/'settings.request'
   if not request.exists():return
   value=json.loads(request.read_text())
   self.assertEqual(value['scope'],'saved')
   self.assertEqual(set(value['settings']),{'hudBackgrounds'})
   request.unlink()
   writes.append(value['settings']['hudBackgrounds'])
   choices.update(value['settings'])
   status['settingsRequest']={'id':value['id'],'applied':['hudBackgrounds'],'errors':{}}
   (root/'status.json').write_text(json.dumps(status))
  _,a=self.actions(status,receiver=receiver)
  self.assertEqual(a.set_hud_backgrounds(1)[0],409)
  self.assertEqual(a._settings_request('natureTrail',True,1,False,saved_visual=True)[0],409)
  for enabled in (False,True):
   code,result=a.set_hud_backgrounds(enabled)
   self.assertEqual(code,200)
   self.assertTrue(result['confirmed'])
   features=result['state']['features']
   self.assertTrue(features['supportsHUDBackgrounds'])
   self.assertTrue(features['supportsHUDTaps'])
   self.assertTrue(features['supportsEditorHistory'])
   self.assertIs(features['settings']['values']['hudBackgrounds'],enabled)
   self.assertIs(features['settings']['values']['natureTrail'],False)
   self.assertEqual(features['settings']['sessionOnly'],['natureTrail','pointerTrail'])
  self.assertEqual(writes,[False,True])
  _,old=self.actions(self.trial_status())
  self.assertEqual(old.set_hud_backgrounds(True)[0],409)
 def test_session_trial_uses_native_receipt_and_never_saved_configuration(self):
  status=self.trial_status()
  def receiver(root):
   request=root/'settings.request'
   if not request.exists():return
   value=json.loads(request.read_text());self.assertEqual(value['scope'],'session');self.assertEqual(value['settings'],{'pointerSmoothing':False});self.assertEqual(request.stat().st_mode&0o777,0o600);request.unlink()
   status['settings']['values']['pointerSmoothing']=False;status['settings']['sessionOnly']=['pointerSmoothing'];status['settingsRequest']={'id':value['id'],'applied':['pointerSmoothing'],'errors':{}}
   (root/'status.json').write_text(json.dumps(status))
  root,a=self.actions(status,receiver=receiver)
  self.assertNotIn('private',json.dumps(a.state()['features']['settings']))
  code,value=a.trial('pointerSmoothing',False);self.assertEqual(code,200);self.assertTrue(value['confirmed']);self.assertIsNone(value['error']);self.assertEqual(value['state']['features']['settings']['sessionOnly'],['pointerSmoothing'])
  self.assertEqual(sorted(p.name for p in root.iterdir()),['status.json'])
 def test_session_trial_works_while_recording_without_controlling_recording(self):
  status=self.trial_status();status['recording']=True
  def receiver(root):
   request=root/'settings.request'
   if not request.exists():return
   value=json.loads(request.read_text());self.assertEqual(value['scope'],'session');self.assertEqual(value['settings'],{'pointerSmoothing':False});self.assertEqual(request.stat().st_mode&0o777,0o600);request.unlink()
   status['settings']['values']['pointerSmoothing']=False;status['settings']['sessionOnly']=['pointerSmoothing'];status['settingsRequest']={'id':value['id'],'applied':['pointerSmoothing'],'errors':{}}
   (root/'status.json').write_text(json.dumps(status))
  root,a=self.actions(status,receiver=receiver)
  self.assertNotIn('private',json.dumps(a.state()['features']['settings']))
  code,value=a.trial('pointerSmoothing',False);self.assertEqual(code,200);self.assertTrue(value['confirmed']);self.assertIsNone(value['error']);self.assertEqual(value['state']['features']['settings']['sessionOnly'],['pointerSmoothing'])
  self.assertEqual(sorted(p.name for p in root.iterdir()),['status.json'])
  self.assertIs(json.loads((root/'status.json').read_text())['recording'],True)
 def test_session_trial_rejects_old_receivers_and_pending_mcp_request(self):
  status=self.trial_status();root,a=self.actions(status)
  self.assertEqual(a.trial('controlVersion',False)[0],409)
  status['recording']=False;(root/'status.json').write_text(json.dumps(status));(root/'settings.mcp.lock').write_text('existing')
  self.assertEqual(a.trial('pointerSmoothing',False)[0],409);self.assertEqual((root/'settings.mcp.lock').read_text(),'existing')
  (root/'settings.mcp.lock').unlink();(root/'settings.request').write_text('existing')
  self.assertEqual(a.trial('pointerSmoothing',False)[0],503);self.assertEqual((root/'settings.request').read_text(),'existing')
 def test_session_trial_timeout_and_restart_stay_unknown_and_remove_only_own_request(self):
  root,a=self.actions(self.trial_status());code,value=a.trial('pointerSmoothing',False,.1)
  self.assertEqual((code,value['outcome'],value['confirmed']),(504,'unknown',False));self.assertFalse((root/'settings.request').exists());self.assertFalse((root/'settings.mcp.lock').exists())
  def restarted(root):
   status=self.trial_status();status['pid']=9999;(root/'status.json').write_text(json.dumps(status))
  root,a=self.actions(self.trial_status(),receiver=restarted);self.assertEqual(a.trial('pointerSmoothing',False,.1)[1]['outcome'],'unknown')
 def test_debug_includes_controls_after_the_original_64(self):
  status=self.trial_status()
  keys=[f'trial{n}' for n in range(127)]+['pauseHUDOnTouch','pauseReviewOnTouch','editorHistory','hudTransitions','clickAtPress','finePageScroll']
  status['settings'].update(sessionSupported=keys,sessionSelectable=keys,sessionOnly=keys,
      values={key:True for key in keys},defaults={key:False for key in keys})
  _,a=self.actions(status)
  settings=a.features(status)['settings']
  for field in ('sessionSupported','sessionSelectable','sessionOnly'):
   self.assertEqual(settings[field],keys)
  self.assertTrue(settings['values']['clickAtPress'])
  self.assertFalse(settings['defaults']['finePageScroll'])
 def test_op1_trial_and_readback_use_the_same_setting_name(self):
  status=self.trial_status()
  keys=['op1Aim','1op','op1.aim','op-1','A'*65]
  status['settings'].update(sessionSupported=keys,sessionSelectable=keys,sessionOnly=keys,
      values={key:True for key in keys},defaults={key:False for key in keys})
  _,a=self.actions(status)
  settings=a.features(status)['settings']
  for field in ('sessionSupported','sessionSelectable','sessionOnly'):
   self.assertEqual(settings[field],['op1Aim'])
  self.assertEqual(settings['defaults'],{'op1Aim':False})
  self.assertEqual(settings['values'],{'op1Aim':True})
  headers={'Host':'127.0.0.1:8872','Origin':'http://127.0.0.1:8872','Content-Type':'application/json'}
  for key in keys:
   body=json.dumps({'setting':key,'enabled':False}).encode()
   self.assertEqual(parse_feature_post(headers,body,8872)[0],200 if key=='op1Aim' else 400)
 def test_session_trial_post_refuses_cross_origin_persistence_and_arbitrary_shapes(self):
  ok={'Host':'127.0.0.1:8872','Origin':'http://127.0.0.1:8872','Content-Type':'application/json','Sec-Fetch-Site':'same-origin'}
  self.assertEqual(parse_feature_post(ok,b'{"setting":"pointerSmoothing","enabled":false}',8872),(200,{'setting':'pointerSmoothing','enabled':False}))
  self.assertEqual(parse_feature_post(ok,b'{"setting":"sensorRate","value":208}',8872),(200,{'setting':'sensorRate','enabled':208}))
  for value in ('true','0','1.4','"104"','6660'):
   self.assertEqual(parse_feature_post(ok,('{"setting":"sensorRate","value":'+value+'}').encode(),8872)[0],400)
  self.assertEqual(parse_feature_post({**ok,'Origin':'http://evil.example'},b'{}',8872)[0],403)
  for body in [b'{"setting":"pointerSmoothing","enabled":0}',b'{"setting":"pointerSmoothing","enabled":false,"scope":"saved"}',b'{"setting":"../../script","enabled":false}']:
   self.assertEqual(parse_feature_post(ok,body,8872)[0],400)
 def test_actions_request_waits_for_the_receivers_acknowledgement(self):
  def receiver(root):
   request=root/ACTION_REQUEST
   if not request.exists():return
   self.assertEqual(os.stat(request).st_mode&0o777,0o600)
   value=json.loads(request.read_text());request.unlink()
   self.assertEqual(set(value),{'version','paused','id'})
   (root/'status.json').write_text(json.dumps({'pid':4242,'actionsPaused':value['paused'],'actionsRequest':value['id'],'actionsPausedAt':99}))
  root,a=self.actions({'pid':4242,'actionsPaused':False},receiver=receiver)
  code,value=a.request(True);self.assertEqual((code,value['paused'],value['confirmed']),(200,True,True))
  code,value=a.request(False);self.assertEqual((code,value['paused'],value['confirmed'],value['since']),(200,False,True,None))
  self.assertEqual([p.name for p in root.iterdir()],['status.json'],'no request or temporary file left behind')
 def test_save_waits_for_the_same_receivers_readback_without_reposting(self):
  for restart,refused,expected in [(False,False,200),(False,True,409),(True,False,503)]:
   seen=[]
   def receiver(root):
    request=root/ACTION_REQUEST
    if request.exists():
     seen.append(json.loads(request.read_text())['id']);request.unlink()
    if a.clock()<2.25:return
    reply={'pid':4243 if restart else 4242,'actionsPaused':refused,'actionsRequest':seen[0]}
    if refused:reply['actionsRefusal']='Release all controls.'
    (root/'status.json').write_text(json.dumps(reply))
   root,a=self.actions({'pid':4242,'actionsPaused':True},alive=lambda pid:pid in (4242,4243),receiver=receiver)
   code,value=a.request({'setupButtons':'save'})
   self.assertEqual((code,value['confirmed'],len(seen)),(expected,expected==200,1))
   if refused:self.assertEqual(value['reason'],'Release all controls.')
 def test_actions_request_never_claims_success_or_leaves_a_late_request(self):
  root,a=self.actions({'pid':4242,'actionsPaused':False})
  code,value=a.request(True);self.assertEqual((code,value['paused'],value['confirmed']),(504,False,False))
  self.assertFalse((root/ACTION_REQUEST).exists())
  _,gone=self.actions({'pid':4242,'actionsPaused':False},alive=lambda pid:False)
  self.assertEqual(gone.request(True),(503,{'available':False,'paused':None,'confirmed':False}))
 def test_action_post_is_same_origin_json_with_one_boolean(self):
  ok={'Host':'127.0.0.1:8872','Origin':'http://127.0.0.1:8872','Content-Type':'application/json','Sec-Fetch-Site':'same-origin'}
  self.assertEqual(parse_action_post(ok,b'{"testNotification":true}',8872),(200,{'testNotification':True}))
  for body in [b'{"testNotification":1}',b'{"testNotification":false}',b'{"testNotification":true,"paused":true}',b'{"testNotification":true,"title":"x"}']:
   self.assertEqual(parse_action_post(ok,body,8872)[0],400)
  self.assertEqual(parse_action_post(ok,b'{"paused":true}',8872),(200,True))
  self.assertEqual(parse_action_post({**ok,'Host':'localhost:8872','Origin':'http://localhost:8872'},b'{"paused":false}',8872),(200,False))
  self.assertEqual(parse_action_post({**ok,'Origin':'http://localhost:8872'},b'{"paused":true}',8872),(403,'origin'))
  for headers,body,code in [({**ok,'Host':'evil:8872'},b'{"paused":true}',403),({k:v for k,v in ok.items() if k!='Origin'},b'{"paused":true}',403),
     ({**ok,'Origin':'http://evil.example'},b'{"paused":true}',403),({**ok,'Sec-Fetch-Site':'cross-site'},b'{"paused":true}',403),
     ({**ok,'Content-Type':'text/plain'},b'{"paused":true}',415),(ok,None,413),(ok,b'x'*65,413),(ok,b'nope',400),
     (ok,b'{"paused":1}',400),(ok,b'{"paused":true,"code":"x"}',400),(ok,b'[true]',400)]:
   self.assertEqual(parse_action_post(headers,body,8872)[0],code,(headers,body))
 def test_r58_battery_comes_from_the_published_record(self):
  b=r58_battery()
  self.assertEqual(b,{'label':'Micron 72217','pack':'Micron Radio Control 72217','capacityMah':100,'nominalVolts':3.7,'cells':1,'chemistry':'LiPo','protectionCircuit':True})
  with tempfile.TemporaryDirectory() as d:
   bad=Path(d)/'r.json'
   for text in ['nope','{}','{"r58":{"battery":[1]}}','{"r58":{"battery":{"capacityMah":{"x":1}}}}']:bad.write_text(text);self.assertIsNone(r58_battery(bad),text)
   self.assertIsNone(r58_battery(Path(d)/'missing.json'))
 # Firmware 14 pin reports, read from Wand Receiver's log (no hardware, no socket).
 def test_pin_report_lines_parse_only_when_complete(self):
  levels,at=parse_input_report('2026-11-23T03:00:44Z SENSE_EVENT in D0=1:0 D1=1:52 D4=0:80 D6=1:178 D8=0:178\n')
  self.assertEqual(levels,{'D0':{'level':1,'changes':0},'D1':{'level':1,'changes':52},'D4':{'level':0,'changes':80},'D6':{'level':1,'changes':178},'D8':{'level':0,'changes':178}})
  self.assertEqual(at,calendar.timegm((2026,11,23,3,0,44,0,0,0)),'log times are UTC')
  for bad in ['2026-11-23T03:00:44Z SENSE_EVENT in D6=2:1','2026-11-23T03:00:44Z SENSE_EVENT in D6=1:1 D6=0:2','x 2026-11-23T03:00:44Z SENSE_EVENT in D6=1:1',
              '2026-11-23T03:00:44Z SENSE_EVENT in D6=1:1 other','2026-11-23T03:00:44Z SENSE_EVENT in ','2026-11-23T03:00:44Z SENSE_UPDATE busy','2026-13-45T03:00:44Z SENSE_EVENT in D6=1:1']:
   self.assertIsNone(parse_input_report(bad),bad)
 def test_touch_timestamp_keeps_all_current_pin_roles_and_legacy_time(self):
  line='2026-12-12T16:00:00Z SENSE_EVENT in D0=1:2 D4=0:8 D6=1:4 D7=0:0 D8=1:0 D9=0:3 D2=1:2'
  legacy=parse_input_report(line)
  self.assertEqual(legacy[0]['D9'],{'level':0,'changes':3})
  for timestamp in (0,1234,4294967295):
   self.assertEqual(parse_input_report(f'{line} t4={timestamp}\n'),legacy)
  for suffix in ('','-1','2.5','4294967296','12345678901','1 t4=2','1 D3=0:0','2 other','1 '):
   self.assertIsNone(parse_input_report(line+' t4='+suffix))
  self.assertIsNone(parse_input_report(line.replace(' D4=0:8','')+' t4=1'))
  current='2026-12-19T00:00:00Z SENSE_EVENT in D2=0:0 D0=1:1 D8=1:0 D6=1:0 D7=1:0 D9=1:0'
  self.assertTrue(parse_input_report(current))
  self.assertEqual(parse_input_report(current+' t0=4294967295'),parse_input_report(current))
  self.assertIsNone(parse_input_report(current+' t4=1'))
  self.assertIsNone(parse_input_report(current+' t0=4294967296'))
 def test_pin_reports_have_their_own_bounded_cursor(self):
  now=[10.0];s=Store(lambda:now[0])
  self.assertEqual(s.snapshot()['inputs'],{'cursor':0,'age_ms':None,'rows':[]})
  for i in range(300):s.record_inputs({'D6':{'level':i%2,'changes':i}})
  now[0]=10.5;snap=s.snapshot(-1,-1)['inputs']
  self.assertEqual(snap['cursor'],300);self.assertEqual([r['id'] for r in snap['rows']],[300],'a new page gets only the latest report');self.assertEqual(snap['age_ms'],500)
  first=s.snapshot(-1,0)['inputs']['rows']
  self.assertEqual(len(first),256)
  second=s.snapshot(-1,first[-1]['id'])['inputs']['rows']
  self.assertEqual([r['id'] for r in first+second],list(range(1,301)))
  self.assertEqual([r['id'] for r in s.snapshot(-1,298)['inputs']['rows']],[299,300])
  self.assertEqual(s.snapshot(-1,-1)['cursor'],0,'pin reports never move the packet cursor')
 def test_receiver_log_reader_follows_appends_and_replacement(self):
  with tempfile.TemporaryDirectory() as d:
   log=Path(d)/'receiver.log';logged=calendar.timegm((2026,11,23,3,0,44,0,0,0))
   log.write_text('2026-11-23T03:00:43Z SENSE_EVENT in D6=0:0 D8=1:0\n2026-11-23T03:00:44Z SENSE_EVENT in D6=1:1 D8=0:1\nother line\n')
   s=Store();r=object.__new__(ReceiverInputs);r.path=log;r.store=s;r.clock=lambda:100.0;r.wall=lambda:logged+2;r.file=None;r.inode=None;r.partial=''
   r.step();self.assertEqual(s.input_cursor,1,'only the latest earlier report is shown');self.assertEqual(s.inputs[-1]['received'],98.0,'placed at its log time')
   with log.open('a') as f:f.write('2026-11-23T03:00:45Z SENSE_EVENT in D6=0:2 D8=1:2\n2026-11-23T03:00:45Z SENSE_EVENT in D6=1:3')
   r.step();self.assertEqual(s.input_cursor,2,'a line still being written waits')
   with log.open('a') as f:f.write(' D8=0:3\n')
   r.step();self.assertEqual(s.input_cursor,3);self.assertEqual(s.inputs[-1]['levels'],{'D6':{'level':1,'changes':3},'D8':{'level':0,'changes':3}})
   new=Path(d)/'new.log';new.write_text('2026-11-23T03:01:00Z SENSE_EVENT in D6=1:0\n');os.replace(new,log)
   r.step();r.step();self.assertEqual(s.input_cursor,4,'a replaced log is read from its start')
   log.write_text('');r.step();log.write_text('2026-11-23T03:01:01Z SENSE_EVENT in D6=0:1\n');r.step();r.step();self.assertEqual(s.input_cursor,5,'a truncated log is reopened')
   link=Path(d)/'link.log';link.symlink_to(log);q=object.__new__(ReceiverInputs);q.path=link;q.store=s;q.clock=lambda:0;q.wall=lambda:0;q.file=None;q.inode=None;q.partial=''
   self.assertRaises(OSError,q.step);r.file.close()
if __name__=='__main__':unittest.main()
