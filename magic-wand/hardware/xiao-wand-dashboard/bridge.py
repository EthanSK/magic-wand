#!/usr/bin/env python3
"""Local Sense dashboard. --hardware reads the diagnostic sketch; --receiver observes Wand Receiver. Importing opens nothing."""
import hashlib, plistlib
import argparse, asyncio, calendar, collections, ctypes, json, math, re, threading, time, os, socket, stat, uuid, queue, logging, logging.handlers
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse, parse_qs
KEYS=('thumb','index','middle')
UART_SERVICE='6e400001-b5a3-f393-e0a9-e50e24dcca9e'
UART_TX='6e400003-b5a3-f393-e0a9-e50e24dcca9e'
UART_RX='6e400002-b5a3-f393-e0a9-e50e24dcca9e'

def valid_zero(value):
    return isinstance(value,list) and len(value)==3 and all(type(v) in (float,int) and math.isfinite(v) and abs(v)<=10 for v in value)

def validate(p):
    integer=lambda v:type(v) is int and 0<=v<=0xffffffff
    if not isinstance(p,dict) or (type(p.get('schema')) is not int or p['schema']!=1) or p.get('sensor')!='wand':raise ValueError('Different firmware')
    if not all(integer(p.get(k)) for k in ('seq','ms')):raise ValueError('Invalid clock')
    if not isinstance(p.get('buttons'),dict) or not all(type(p['buttons'].get(k)) is bool for k in KEYS):raise ValueError('Missing button states')
    imu=p.get('imu','missing')
    if imu is not None and (not isinstance(imu,dict) or not all(type(imu.get(k)) in (int,float) and math.isfinite(imu[k]) and abs(imu[k])<=10000 for k in ('ax','ay','az','gx','gy','gz'))):raise ValueError('Invalid IMU')
    result={k:p[k] for k in ('schema','sensor','seq','ms')}
    result['buttons']={k:p['buttons'][k] for k in KEYS}
    if valid_zero(p.get('gyroZero')):result['gyroZero']=p['gyroZero']
    if integer(p.get('micros')):result['micros']=p['micros']
    axes=p.get('poseAxes')
    if isinstance(axes,str) and re.fullmatch(r'(?:[np][xyz]){3}',axes) and len(set(axes[1::2]))==3:
        result['poseAxes']=axes
        up=p.get('priorUp')
        if valid_zero(up) and .999<math.hypot(*up)<1.001:result['priorUp']=up
    result['imu']=None if imu is None else {k:imu[k] for k in ('ax','ay','az','gx','gy','gz')}
    if 'presses' in p:
        if not isinstance(p['presses'],dict) or not all(integer(p['presses'].get(k)) for k in KEYS):raise ValueError('Invalid counters')
        result['presses']={k:p['presses'][k] for k in KEYS}
    for k in ('device','firmware'):
        if isinstance(p.get(k),str) and len(p[k])<=64 and p[k].isalnum():result[k]=p[k]
    for k,low,high in [('imuFlags',0,3),('sampleCount',1,255),('firstMicros',0,0xffffffff)]:
        if k in p:
            if type(p[k]) is not int or not low<=p[k]<=high:raise ValueError('Invalid sample metadata')
            result[k]=p[k]
    return result

def accepted_usage(value):
    # Actual posted pointer travel, not inferred use from a moving gyro.
    if not isinstance(value,dict):return None
    if type(value.get('pointerPosts')) is not int or value['pointerPosts']<0:return None
    travel=value.get('pointerTravel')
    if type(travel) not in (int,float) or not math.isfinite(travel) or travel<0:return None
    if not all(type(value.get(k)) is bool for k in ('follow','paused','recording','hud')):return None
    if value.get('pointerPath') not in ('direct','tuned'):return None
    result={k:value[k] for k in ('pointerPosts','pointerTravel','follow','paused','recording','hud','pointerPath')}
    # Earlier receivers omit gesture decisions. Keep a missing value unknown.
    # Let the Receiver apply its own trail mix. Only the active material
    # and selection state cross this boundary, never the cursor's location.
    if value.get('trailElement') in ('electricity','fire','nature','water','off'):
        result['trailElement']=value['trailElement']
    for key in ('drag','selection','verticalLock','braking','brakeReady'):
        if type(value.get(key)) is bool:result[key]=value[key]
    for key in ('scrollX','scrollY'):
        if type(value.get(key)) in (int,float) and math.isfinite(value[key]) and abs(value[key])<=100000:result[key]=value[key]
    if type(value.get('ignoredSideways')) is int and value['ignoredSideways']>=0:result['ignoredSideways']=value['ignoredSideways']
    # Late readings the receiver kept out of normal pointing (no catch-up replay).
    if type(value.get('lateDropped')) is int and value['lateDropped']>=0:result['lateDropped']=value['lateDropped']
    return result

class PrivateReadingsHandler(logging.handlers.RotatingFileHandler):
    failed=False
    def _open(self):
        fd=os.open(self.baseFilename,os.O_WRONLY|os.O_CREAT|os.O_APPEND|os.O_NOFOLLOW,0o600)
        info=os.fstat(fd)
        if not stat.S_ISREG(info.st_mode) or info.st_uid!=os.geteuid():
            os.close(fd);raise OSError('Private readings file required')
        os.fchmod(fd,0o600)
        return os.fdopen(fd,'a',encoding='utf-8')
    def handleError(self,record):self.failed=True

class RollingReadings:
    """Automatic recent sensor history; bounded, private, off the receive path.

    Ethan's 'real life footage' means readings from actual use. Keep the raw
    history and explicit pointer-post counters, so still/unused time is never
    mislabeled as a mouse test. No screen, audio, text or app titles are captured.
    """
    def __init__(self,path,max_bytes=8*1024*1024,backups=7,clock=time.time,capture_seconds=600,retention_seconds=7200):
        backups=max(0,min(31,backups))
        path=Path(path);path.mkdir(parents=True,exist_ok=True,mode=0o700)
        if path.is_symlink() or path.stat().st_uid!=os.geteuid() or path.stat().st_mode&0o077:
            raise ValueError('Private recording directory required')
        self.path=path;self.clock=clock;self.purged=False
        self.queue=queue.Queue(maxsize=1024);self.dropped=0;self.error=False
        self.capture_until=0;self.delete_after=0;self.capture_enabled=False;self.next_check=0
        # Persist wall-clock deadlines. Reopening the dashboard or reconnecting
        # the wand must never grant an expired capture another ten minutes.
        state=path/'capture-window.json';self.state=state
        try:
            if not state.exists():
                now=clock();data=json.dumps({'captureUntil':now+capture_seconds,'deleteAfter':now+capture_seconds+retention_seconds})
                fd=os.open(state,os.O_CREAT|os.O_EXCL|os.O_WRONLY|os.O_NOFOLLOW,0o600)
                with os.fdopen(fd,'w') as f:f.write(data)
            self.reload_window()
        except (OSError,ValueError,KeyError,TypeError):self.error=True
        self.handler=PrivateReadingsHandler(path/'readings.jsonl',maxBytes=max_bytes,backupCount=backups,encoding='utf-8',delay=True)
        self.maximum_bytes=max_bytes*(backups+1)
        self.thread=threading.Thread(target=self.run,daemon=True);self.thread.start()
    @property
    def enabled(self):return self.capture_enabled and not self.error and self.clock()<self.capture_until
    @property
    def status(self):return dict(enabled=self.enabled,dropped=self.dropped,error=self.error or self.handler.failed,captureUntil=self.capture_until,deleteAfter=self.delete_after,maximumBytes=self.maximum_bytes)
    def record(self,row):
        if not self.enabled:return
        value={k:v for k,v in row.items() if k!='received'}
        value.update(poll=row['received'],age_ms=0,wallTime=self.clock(),captureDrops=self.dropped)
        try:self.queue.put_nowait(value)
        except queue.Full:self.dropped+=1
    def reload_window(self):
        info=self.state.lstat()
        if not stat.S_ISREG(info.st_mode) or info.st_uid!=os.geteuid() or info.st_mode&0o077 or info.st_size>1024:raise ValueError('Untrusted recording deadline')
        value=json.loads(self.state.read_text());end=value['captureUntil'];delete=value['deleteAfter']
        if not all(type(x) in (int,float) and math.isfinite(x) for x in (end,delete)) or delete<end:raise ValueError('Invalid recording deadline')
        if (end,delete)!=(self.capture_until,self.delete_after):self.purged=False
        self.capture_until=end;self.delete_after=delete;self.capture_enabled=value.get('enabled',True) is True
    def maintain(self):
        if self.clock()>=self.next_check:
            self.next_check=self.clock()+1
            try:self.reload_window()
            except (OSError,ValueError,KeyError,TypeError):self.capture_enabled=False
        if self.purged or self.error or self.clock()<self.delete_after:return
        self.handler.close()
        # Only this recorder's fixed filenames are eligible. Never traverse or
        # remove saved reference folders, symlinks, or unrelated diagnostics.
        for index in range(32):
            p=self.path/('readings.jsonl' if index==0 else f'readings.jsonl.{index}')
            try:
                info=p.lstat()
                if stat.S_ISREG(info.st_mode) and info.st_uid==os.geteuid():p.unlink()
            except FileNotFoundError:pass
        self.purged=True
    def run(self):
        while True:
            try:self.maintain()
            except OSError:self.error=True
            try:value=self.queue.get(timeout=1)
            except queue.Empty:continue
            try:
                if value is None:return
                if not self.purged and value['wallTime']<self.capture_until and self.clock()<self.delete_after:
                    self.handler.emit(logging.LogRecord('wand-readings',logging.INFO,'',0,json.dumps(value,allow_nan=False,separators=(',',':')),(),None))
            except Exception:self.error=True
            finally:self.queue.task_done()
    def close(self):
        self.queue.join();self.queue.put(None);self.thread.join(timeout=2);self.handler.close()

class Store:
    def __init__(self,clock=time.monotonic,recorder=None):
        self.recorder=recorder
        self.clock=clock;self.lock=threading.Lock();self.rows=collections.deque(maxlen=512);self.cursor=0;self.session=0
        self.status='starting';self.message='Starting local reader';self.usb_present=False;self.bluetooth='Standby';self.transport=None;self.observer=None
        # Firmware 14 pin reports (R58 key holder), kept apart from wand-v1 packets:
        # they come from a different source and have their own cursor.
        self.inputs=collections.deque(maxlen=1024);self.input_cursor=0;self.inputs_reader=None
        self.hardware=None;self.hardware_at=None;self.hardware_history=collections.deque(maxlen=24)
    def set(self,status,message,**values):
        with self.lock:
            self.status=status;self.message=message
            for k,v in values.items():setattr(self,k,v)
    def record_hardware(self,value):
        if not isinstance(value,dict):return
        if value.get('usb') not in ('absent','firmware','bootloader','multiple'):return
        if value.get('bluetooth') not in ('connected','connecting','disconnected','searching','off','updating'):return
        firmware=value.get('firmware');transport=value.get('transport')
        if not isinstance(firmware,str) or (firmware and not re.fullmatch(r'wand-sense-[0-9]{1,6}',firmware)):return
        if transport not in ('','USB','Bluetooth'):return
        clean={k:value[k] for k in ('usb','bluetooth','firmware','transport')}
        with self.lock:
            now=self.clock()
            if clean!=self.hardware:self.hardware_history.append({'state':clean,'received':now})
            self.hardware=clean;self.hardware_at=now
    def hardware_snapshot(self,now):
        return {'state':self.hardware,'age_ms':None if self.hardware_at is None else max(0,(now-self.hardware_at)*1000),
                'history':[{'state':r['state'],'age_ms':max(0,(now-r['received'])*1000)} for r in reversed(self.hardware_history)]}
    def begin(self,transport):
        with self.lock:self.session+=1;self.transport=transport;self.status='waiting';self.message=f'{transport} open; waiting for wand button packets';return self.session
    def record(self,p,transport,session,usage=None):
        p=validate(p)
        with self.lock:
            if session!=self.session or transport=='Bluetooth' and self.usb_present:return False
            self.cursor+=1;row={'id':self.cursor,'session':session,'transport':transport,'packet':p,'received':self.clock()}
            context=accepted_usage(usage)
            if context is not None:row['usage']=context
            self.rows.append(row)
            self.status='live';self.message=f'Real {transport} readings'
        if self.recorder:self.recorder.record(row)
        return True
    def record_inputs(self,levels,received=None):
        """Store one firmware 14 pin report. `received` is when the Mac saw it (monotonic)."""
        with self.lock:
            self.input_cursor+=1
            self.inputs.append({'id':self.input_cursor,'levels':levels,'received':self.clock() if received is None else received})
    def input_snapshot(self,now,after):
        # Called with the lock held. Only new reports after the page's cursor, bounded;
        # `age_ms` lets the page place each report on its own clock.
        # Drain retained changes in order. Taking only the newest 256 skipped
        # transitions when a background tab caught up. Found and fixed by GPT-6.3 Astra.
        rows=[r for r in self.inputs if r['id']>after][:256] if after>=0 else list(self.inputs)[-1:]
        latest=self.inputs[-1] if self.inputs else None
        return {'cursor':self.input_cursor,'age_ms':None if latest is None else max(0,(now-latest['received'])*1000),
                'rows':[{'id':r['id'],'levels':r['levels'],'age_ms':max(0,(now-r['received'])*1000)} for r in rows]}
    def snapshot(self,after=-1,inputs_after=-1):
        with self.lock:
            now=self.clock();rows=list(self.rows)
            selected=rows[-1:] if after<0 else [r for r in rows if r['id']>after]
            age=(now-rows[-1]['received'])*1000 if rows and rows[-1]['session']==self.session else None
            live=self.status=='live' and age is not None and age<1500
            return {'bridge':'wand-local-v1','status':'live' if live else 'stale' if self.status=='live' else self.status,'message':self.message if live or self.status!='live' else 'No recent wand readings','transport':self.transport,'usb_present':self.usb_present,'bluetooth':self.bluetooth,'session':self.session,'cursor':self.cursor,'age_ms':age,'capture':self.recorder.status if self.recorder else {'enabled':False,'dropped':0,'error':False},'packets':[{k:v for k,v in r.items() if k!='received'}|{'age_ms':max(0,(now-r['received'])*1000)} for r in selected],'inputs':self.input_snapshot(now,inputs_after),'hardware':self.hardware_snapshot(now)}

class Framer:
    def __init__(self,receive):self.buffer=bytearray();self.receive=receive;self.dropping=False
    def feed(self,data):
        for b in data:
            if b==10:
                if self.buffer and not self.dropping:
                    try:self.receive(validate(json.loads(self.buffer)))
                    except (ValueError,UnicodeError,TypeError):pass
                self.buffer.clear();self.dropping=False
            elif not self.dropping:
                self.buffer.append(b)
                if len(self.buffer)>2048:self.buffer.clear();self.dropping=True

def matching_port(p):return p.vid==0x2886 and p.pid in (0x8045,0x0045) and 'XIAO' in (p.product or '').upper()

def usb_reader(store,halt):
    import serial
    from serial.tools import list_ports
    while not halt.is_set():
        ports=[p for p in list_ports.comports() if matching_port(p)]
        with store.lock:store.usb_present=bool(ports)
        if len(ports)!=1:
            if ports:store.set('ambiguous','More than one XIAO is connected; no board selected')
            elif store.transport!='Bluetooth':store.set('searching','USB absent; looking for Magic Wand Sense on Bluetooth',transport=None)
            halt.wait(.3);continue
        if ports[0].pid==0x0045:
            store.set('bootloader','Sense is in upload mode; waiting for the running sketch',transport=None);halt.wait(.3);continue
        # Give an active BLE connection time to relinquish ownership first.
        end=time.monotonic()+2
        while store.bluetooth in ('Connecting','Connected') and time.monotonic()<end:halt.wait(.05)
        try:
            with serial.Serial(ports[0].device,115200,timeout=.15,exclusive=True) as port:
                session=store.begin('USB');frame=Framer(lambda p:store.record(p,'USB',session))
                while not halt.is_set():
                    data=port.read(max(1,min(port.in_waiting,4096)))
                    if data:frame.feed(data)
                    if not any(p.device==port.port for p in list_ports.comports()):break
        except (serial.SerialException,OSError):store.set('usb_error','USB port unavailable; close any other serial reader and reconnect',transport='USB')
        halt.wait(.3)

async def bluetooth_reader(store,halt):
    from bleak import BleakClient,BleakScanner
    while not halt.is_set():
        if store.usb_present:
            with store.lock:store.bluetooth='Standby while USB is connected'
            await asyncio.sleep(.2);continue
        try:
            with store.lock:store.bluetooth='Searching'
            found=await BleakScanner.discover(timeout=2,return_adv=True)
            if store.usb_present:continue
            matches=[d for d,a in found.values() if a.local_name=='Magic Wand Sense' and UART_SERVICE in [s.lower() for s in a.service_uuids]]
            if len(matches)!=1:
                if matches:store.set('ambiguous','More than one Magic Wand Sense advertiser; no board selected')
                await asyncio.sleep(.3);continue
            with store.lock:store.bluetooth='Connecting'
            async with BleakClient(matches[0],timeout=10) as client:
                if store.usb_present:continue
                session=store.begin('Bluetooth')
                with store.lock:store.bluetooth='Connected'
                frame=Framer(lambda p:store.record(p,'Bluetooth',session))
                await client.start_notify(UART_TX,lambda _,data:frame.feed(data))
                while client.is_connected and not store.usb_present and not halt.is_set():await asyncio.sleep(.1)
        except Exception:
            if not store.usb_present:store.set('bluetooth_error','Bluetooth unavailable or disconnected; USB remains preferred',transport=None)
            await asyncio.sleep(.5)
        finally:
            with store.lock:store.bluetooth='Standby while USB is connected' if store.usb_present else 'Searching'

RECEIVER_SOCKET=Path.home()/'Library/Application Support/WandReceiver/sense-dashboard.sock'

class ReceiverObserver:
    """Read-only view of Wand Receiver, the Sense board's one hardware owner.

    The receiver sends each accepted packet here as a same-user datagram and
    never waits for this dashboard. This observer opens no USB or Bluetooth
    connection and sends nothing back, so it cannot compete for the board or
    drive the pointer. Packets keep the wand-v1 shape the page already reads.
    """
    def __init__(self,path,store,halt):
        self.path=path;self.store=store;self.halt=halt;self.sessions={}
        if path.exists() or path.is_symlink():
            if not path.is_socket() or path.is_symlink():raise RuntimeError('Refusing to replace a file that is not a socket')
            # A browser dashboard may already own this observer socket. Probe
            # without sending a datagram; only reclaim a dead socket. — GPT-6.1 Sol
            probe=socket.socket(socket.AF_UNIX,socket.SOCK_DGRAM)
            try:probe.connect(str(path))
            except ConnectionRefusedError:pass
            else:raise RuntimeError('Wand Receiver dashboard is already running')
            finally:probe.close()
            path.unlink()
        self.sock=socket.socket(socket.AF_UNIX,socket.SOCK_DGRAM);old=os.umask(0o177)
        try:self.sock.bind(str(path))
        finally:os.umask(old)
        os.chmod(path,0o600);self.sock.settimeout(.2)
        store.set('waiting','Waiting for Wand Receiver Sense data')
        threading.Thread(target=self.run,daemon=True).start()
    def run(self):
        while not self.halt.is_set():
            try:data=self.sock.recv(4096)
            except socket.timeout:continue
            except OSError:return
            self.receive(data)
    def receive(self,data):
        try:value=json.loads(data)
        except (ValueError,UnicodeError):return
        if not isinstance(value,dict):return
        if value.get('type')=='hardware':self.store.record_hardware(value.get('hardware'));return
        session=value.get('session');transport=value.get('transport') if value.get('transport') in ('USB','Bluetooth') else None
        if value.get('type')=='status':
            if value.get('state')=='searching':
                self.sessions={};self.store.set('searching','Wand Receiver is looking for the Sense',transport=None,usb_present=False)
            elif value.get('state')=='live' and type(session) is int and transport:
                # Receiver session numbers restart with its process. A new live
                # boundary must reset browser sequence state even for number 1.
                self.sessions={session:self.store.begin(transport)}
                with self.store.lock:self.store.usb_present=transport=='USB'
            return
        if value.get('type')!='packet' or type(session) is not int or not transport:return
        local=self.sessions.get(session)
        if local is None:
            local=self.store.begin(transport);self.sessions={session:local}
            with self.store.lock:self.store.usb_present=transport=='USB'
        try:self.store.record(value.get('packet'),transport,local,value.get('usage'))
        except (ValueError,TypeError):pass
    def close(self):
        self.sock.close();self.path.unlink(missing_ok=True)


# Firmware 14 sends `Ein D0=l:n ...` lines; Wand Receiver (build 197) writes each one
# to its log as `<UTC time> SENSE_EVENT in D0=l:n ...`. l is the debounced pin level
# (1 high, 0 low) and n counts that pin's level changes since the board started.
# The board appends its touch edge clock (D4 on 26/27, D0 on 28). It is not a pin or a
# replacement for the receiver wall time. Never forward the rest of a log line.
INPUT_LINE=re.compile(r'(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ) SENSE_EVENT in ((?:D(?:10|[0-9])=[01]:[0-9]{1,10})(?: D(?:10|[0-9])=[01]:[0-9]{1,10}){0,10})(?: t(10|[0-9])=([0-9]{1,10}))?')
def parse_input_report(line):
    """Return ({pin:{'level','changes'}}, log time) for one receiver log line, or None.

    Only a complete, well-formed pin report is accepted; anything else in the log
    (which can hold private details) is ignored and never forwarded.
    """
    m=INPUT_LINE.fullmatch(line.rstrip('\n'))
    if not m:return None
    if m.group(4) is not None and int(m.group(4))>0xffffffff:return None
    levels={}
    for item in m.group(2).split():
        pin,value=item.split('=');level,changes=value.split(':')
        if pin in levels or int(changes)>0xffffffff:return None
        levels[pin]={'level':int(level),'changes':int(changes)}
    if m.group(3) is not None and 'D'+m.group(3) not in levels:return None
    try:at=calendar.timegm(time.strptime(m.group(1),'%Y-%m-%dT%H:%M:%SZ'))
    except (ValueError,OverflowError):return None
    return levels,at

RECEIVER_LOG_TAIL=65536

class ReceiverInputs:
    """Stopgap reader for firmware 14 pin reports, from Wand Receiver's own log.

    Receiver 197 logs each report but does not forward it to this dashboard's
    socket. Reading only matching lines from the same-user log avoids a receiver
    rebuild and opens no hardware. Times are when this reader saw each line
    (polled every 20 ms), so they show order, not the switch's own timing.
    Replace this with a socket message the next time the receiver changes.
    """
    def __init__(self,path,store,halt,clock=time.monotonic,wall=time.time,poll=.02):
        self.path=path;self.store=store;self.halt=halt;self.clock=clock;self.wall=wall;self.poll=poll
        self.file=None;self.inode=None;self.partial=''
        threading.Thread(target=self.run,daemon=True).start()
    def open(self,start_at_tail):
        # Same-user regular file only; never follow a link the user didn't make.
        fd=os.open(self.path,os.O_RDONLY|os.O_NOFOLLOW);info=os.fstat(fd)
        if not stat.S_ISREG(info.st_mode) or info.st_uid!=os.geteuid():os.close(fd);raise OSError('Receiver log must be a private regular file')
        self.file=os.fdopen(fd,'r',encoding='utf-8',errors='replace');self.inode=info.st_ino;self.partial=''
        if start_at_tail:
            # Show the latest report right away, placed at its own log time; older
            # history isn't replayed.
            self.file.seek(max(0,info.st_size-RECEIVER_LOG_TAIL));latest=None
            for line in self.file:
                parsed=parse_input_report(line)
                if parsed:latest=parsed
            if latest:self.store.record_inputs(latest[0],self.clock()-max(0,self.wall()-latest[1]))
    def step(self):
        """Read newly appended lines once. Reopens after the log is replaced or truncated."""
        if self.file is None:self.open(True);return
        try:info=os.stat(self.path)
        except OSError:return
        if info.st_ino!=self.inode or info.st_size<self.file.tell():self.file.close();self.file=None;self.open(False);return
        while True:
            chunk=self.file.readline(4096)
            if not chunk:return
            self.partial+=chunk
            if not self.partial.endswith('\n'):
                if len(self.partial)>4096:self.partial=''
                continue
            line,self.partial=self.partial,''
            parsed=parse_input_report(line)
            if parsed:self.store.record_inputs(parsed[0])
    def run(self):
        # Any failure (missing log, permissions, an unexpected line) reopens after a
        # second instead of ending the thread; the page then shows the pins as stale.
        while not self.halt.is_set():
            try:self.step()
            except Exception:
                try:
                    if self.file:self.file.close()
                except Exception:pass
                self.file=None;time.sleep(1)
            time.sleep(self.poll)

RECEIVER_SUPPORT=RECEIVER_SOCKET.parent

# The R58 key holder's published record (prototypes/sense-r58.json) is the one
# source for the battery pack shown on the page. It is read on each request, so an
# edit to the record shows after a page reload; nothing is copied here.
R58_PROFILE=Path(__file__).resolve().parents[2]/'prototypes'/'sense-r58.json'
R58_BATTERY_FIELDS=('label','pack','capacityMah','nominalVolts','cells','chemistry','protectionCircuit')
def r58_battery(path=R58_PROFILE):
    """The pack's supplier ratings for display, or None. Only plain display fields are served."""
    try:value=json.loads(Path(path).read_text(encoding='utf-8'))['r58']['battery']
    except (OSError,ValueError,KeyError,TypeError):return None
    if not isinstance(value,dict):return None
    out={k:value[k] for k in R58_BATTERY_FIELDS if type(value.get(k)) in (str,int,float,bool)}
    return out or None
ACTION_REQUEST='actions-pause.request'

def receiver_running(pid):
    """True only for a live process whose executable is Wand Receiver; no signal is sent."""
    if type(pid) is not int or pid<=1:return False
    try:
        buffer=ctypes.create_string_buffer(4096)
        if ctypes.CDLL('/usr/lib/libproc.dylib').proc_pidpath(pid,buffer,4096)<=0:return False
    except OSError:return False
    return os.path.basename(buffer.value.decode(errors='replace'))=='WandReceiver'

def read_receiver_status(support):
    """The receiver's own status.json: same-user regular file only."""
    path=support/'status.json'
    try:
        info=os.lstat(path)
        if not stat.S_ISREG(info.st_mode) or info.st_uid!=os.geteuid() or info.st_size>65536:return None
        value=json.loads(path.read_bytes())
    except (OSError,ValueError,UnicodeError):return None
    return value if isinstance(value,dict) else None

# Settings such as op1Aim contain digits. Readback and trial requests must
# agree on spelling. The receiver still decides which settings are supported.
SESSION_KEY = re.compile(r'[A-Za-z][A-Za-z0-9]{0,63}')
TRAIL_KEYS=('mouseTrailLook','recordingTrailLook','hudTrailLook')

# Only the native catalogue defines which numbers correspond to previews.
# Do not infer a list from a build number or browser storage. — GPT-6.3 Astra
def trail_catalogue(rows):
    if not isinstance(rows,list) or not 1<=len(rows)<=32:return []
    safe=[]
    for row in rows:
        if not isinstance(row,dict):return []
        key,name=row.get('id'),row.get('name')
        if not isinstance(key,str) or not re.fullmatch(r'[a-z][a-z0-9-]{0,31}',key):return []
        if not isinstance(name,str) or not name.strip() or len(name)>64:return []
        safe.append({'id':key,'name':name})
    return safe if len({row['id'] for row in safe})==len(safe) else []

def preview_menu(menu):
    # Keep the original slot numbers. An older Receiver still has usable
    # labels, even if it has no history of which versions were restored.
    result={'key':menu['key'],'labels':menu['labels']}
    origins=menu.get('restores')
    if isinstance(origins,dict):
        valid={str(v):origins[str(v)] for v in range(2,len(menu['labels'])+1)
               if type(origins.get(str(v))) is int and 0<origins[str(v)]<v}
        if valid:result['restores']=valid
    return result

class ActionControl:
    """Ethan's debug pause, owned by Wand Receiver, not this page.

    The page only displays the receiver's reported state. A request is a private
    same-user file in the receiver's directory; the receiver applies it and echoes
    its id in status.json. No code, hardware connection or new port is involved.
    """
    def __init__(self,support=RECEIVER_SUPPORT,alive=receiver_running,clock=time.monotonic,sleep=time.sleep,wall=time.time):
        self.support=support;self.alive=alive;self.clock=clock;self.sleep=sleep;self.wall=wall;self.lock=threading.Lock()
    def state(self,status=None):
        status=read_receiver_status(self.support) if status is None else status
        pid=status.get('pid') if status else None
        if type(pid) is not int or not self.alive(pid):return {'available':False,'paused':None}
        paused=status.get('actionsPaused')
        # A receiver without this feature is unavailable, never reported as paused or active.
        if type(paused) is not bool:return {'available':False,'paused':None}
        since=status.get('actionsPausedAt')
        path=status.get('pointerPath')
        return {'available':True,'paused':paused,'since':since if paused and type(since) in (int,float) else None,'ready':status.get('ready') is True,
                'pointerPath':path if path in ('direct','tuned') else None,'connected':status.get('connected') is True,'battery':self.battery(status),
                **({'testNotification':status['testNotification']} if status.get('testNotification') in ('pending','sent','failed','denied','busy') else {}),
                **self.history_state(status),
                **self.wand_selection(status),
                'versions':self.versions(status),'features':self.features(status),'buttonCheck':self.button_check(status),
                **self.firmware_update(status)}
    @staticmethod
    def wand_selection(status):
        # Project only the Receiver's public snapshot. Raw IDs, port paths
        # and saved calibration never become a browser command or response.
        picker=status.get('wandSelection')
        if not isinstance(picker,dict) or not isinstance(picker.get('options'),list):return {}
        rows=[]
        for row in picker['options']:
            if not isinstance(row,dict) or not isinstance(row.get('token'),str) or not re.fullmatch('[a-f0-9]{32}',row['token']):return {}
            if not all(isinstance(row.get(k),str) and len(row[k])<=64 for k in ('name','link')):return {}
            rows.append({**{k:row[k] for k in ('token','name','link')},
                         **{k:row.get(k) is True for k in ('active','selected','preferred','available','connected','known')}})
            # Older Receivers have no emoji, and one Wand doesn't need one.
            # Decoration must never cost the page its list of Wands.
            battery=row.get('battery')
            if isinstance(battery,str) and re.fullmatch(r'Battery unknown|(?:Last )?≈[0-9]{1,3}%(?: · charging)?(?: · [0-9]+[smhd] ago)?',battery):
                rows[-1]['battery']=battery
            state=row.get('state')
            if isinstance(state,str) and 0<len(state)<=32:rows[-1]['state']=state
            emoji=row.get('emoji')
            if isinstance(emoji,str) and 0<len(emoji)<=16:rows[-1]['emoji']=emoji
        note=picker.get('note')
        return {'wandSelection':{'options':rows,'note':note[:180] if isinstance(note,str) else '',
                                 'locked':picker.get('locked') is not False,'blocked':picker.get('blocked') is not False}}

    @staticmethod
    def firmware_update(status):
        # A handoff to the bootloader stops telemetry. Only the same live
        # receiver's updater can distinguish that gap from an offline wand.
        update=status.get('senseFirmwareUpdate')
        if not isinstance(update,dict):return {}
        phase=update.get('state')
        if phase not in ('preparing','challenging','authorizing','handingOver','transferring',
                         'restarting','verifying','reconciling','failed','done'):return {}
        result={'state':phase}
        done,total=update.get('acknowledgedBytes'),update.get('imageBytes')
        if phase=='transferring' and type(done) is int and type(total) is int and 0<=done<=total and total>0:
            result.update(acknowledgedBytes=done,imageBytes=total)
        return {'firmwareUpdate':result}
    def button_check(self,status):
        value=status.get('buttonCheck')
        if not isinstance(value,dict) or type(value.get('active')) is not bool:return None
        return {key:value[key] for key in ('active','phase','previouslyPaused','completed','total','inputs','setup','canSave','instruction','pauseReason','blocked','saving','recoverable') if key in value}
    def features(self,status):
        """Read-only runtime facts for Ethan's feature flags, never private configuration. — GPT-6.1 Sol"""
        try:age=self.wall()-calendar.timegm(time.strptime(status.get('updatedAt',''),'%Y-%m-%dT%H:%M:%SZ'))
        except (ValueError,TypeError,OverflowError):return None
        # Status is published only on change. Its age is not a heartbeat;
        # state() already verifies the exact receiver PID is still running.
        # Found and fixed by GPT-6.1 Sol.
        if age < -2:return None
        result={'ageSeconds':max(0,age),'device':status.get('device') if status.get('device') in ('sense','puck') else None}
        # The trail level is enough for the preview. Never expose sleep times.
        level=status.get('bedtimeTrailPercent')
        if type(level) is int and 0<=level<=100:result['bedtimeTrailPercent']=level
        wiring=status.get('wiring')
        required={'touch','mouse','bottom-left','bottom-right'}
        if (isinstance(wiring,dict) and required<=set(wiring)<=required|{'top-left','top-right'}
                and all(isinstance(pin,str) and re.fullmatch(r'D(?:10|[0-9])',pin) for pin in wiring.values())
                and len(set(wiring.values()))==len(wiring)):
            result['wiring']=wiring
            if status.get('normallyOpenMouse')==wiring['mouse']:
                result['normallyOpenMouse']=wiring['mouse']
                other=status.get('restMouse')
                if isinstance(other,str) and re.fullmatch(r'D(?:10|[0-9])',other) and other not in wiring.values():
                    result['restMouse']=other
        positions=status.get('keyPositions')
        if (isinstance(positions,dict) and (len(positions)==4 or set(positions)=={'bottom-left','bottom-right'}) and all(
                key in ('top-left','top-right','bottom-left','bottom-right') and
                isinstance(pin,str) and re.fullmatch(r'D[6789]',pin) for key,pin in positions.items()) and len(set(positions.values()))==len(positions)):
            result['keyPositions']=positions
        # Aggregates only. Never treat a missing counter on older builds as zero.
        delay=status.get('pointerDelay')
        parts=('queue','process','post','max')
        if (age<=7 and status.get('ready') is True and status.get('connected') is True
            and status.get('actionsPaused') is False and isinstance(delay,dict)
            and type(delay.get('events')) is int and 0<=delay['events']<=100000):
            # Drops and fractional steps are counts, never additional elapsed time.
            # They can be the only evidence in a window with no pointer posts.
            fields=('stillnessHeld','tapHeld','belowPixel','otherZero')
            counts=({k:delay[k] for k in fields} if all(type(delay.get(k)) is int
                    and 0<=delay[k]<=100000 for k in fields) else {})
            if counts and type(delay.get('joltDrops')) is int and 0<=delay['joltDrops']<=100000:
                counts['joltDrops']=delay['joltDrops']
            # A release can post a click even if the pointer never moved.
            # Keep the physical press interval separate from the two Mac stages.
            click={}
            if (type(delay.get('clicks')) is int and 0<delay['clicks']<=100000
                    and all(type(delay.get(k)) in (int,float) and 0<=delay[k]<=60000
                            for k in ('press','recognise','dispatch')) and delay['press']>0):
                click={k:delay[k] for k in ('clicks','press','recognise','dispatch')}
            if (delay['events']>0 and all(type(delay.get(k)) in (int,float)
                    and 0<=delay[k]<=60000 for k in parts)
                    and sum(delay[k] for k in parts[:3])<=delay['max']+1e-6):
                result['pointerDelay']={**{k:delay[k] for k in ('events',*parts)},**counts,**click}
            elif delay['events']==0 and (any(counts.values()) or click) and not any(k in delay for k in parts):
                result['pointerDelay']={'events':0,**counts,**click}
        combined=status.get('pointerCatchupCombined')
        if type(combined) is int and 0<=combined<=2**53-1:result['pointerCatchupCombined']=combined
        early=status.get('earlyStart')
        if isinstance(early,dict) and all(type(early.get(k)) is int and 0<=early[k]<=1000 for k in ('ms','beforeHold','vertical')) and early['vertical'] in (0,1):
            result['earlyStart']={k:early[k] for k in ('ms','beforeHold','vertical')}
        gaps=status.get('pointerIntervals')
        fields=('total','over','limited','longestUs','lastOverUs','lastUs','limitUs')
        if (isinstance(gaps,dict) and all(type(gaps.get(k)) is int and 0<=gaps[k]<=2**53-1 for k in fields)
            and 0<gaps['limitUs']<=50000 and gaps['limited']<=gaps['over']<=gaps['total']
            and max(gaps['lastOverUs'],gaps['lastUs'])<=gaps['longestUs']<=50000):
            result['pointerIntervals']={k:gaps[k] for k in fields}
        # OP1 shares relative point distances only. No screen coordinates.
        aim=status.get('op1Aim')
        if (isinstance(aim,dict) and type(aim.get('legacy')) is bool
            and all(type(aim.get(k)) is int for k in ('samples','separate'))
            and 0<=aim['separate']<=aim['samples']):
            distance={k:aim[k] for k in ('last','mean','early') if type(aim.get(k)) in (int,float) and 0<=aim[k]<=100000}
            if not aim['samples'] or {'last','mean'}<=distance.keys():
                result['op1Aim']={k:aim[k] for k in ('samples','separate','legacy')}
                if aim['samples']:result['op1Aim'].update(distance)
        calibration=status.get('deskCalibration')
        if isinstance(calibration,dict) and calibration.get('phase') in ('waiting','checking','checked','retry','mismatch') and all(type(calibration.get(key)) is bool for key in ('known','saved')):
            details={key:calibration[key] for key in ('known','saved','phase')}
            # The receiver owns the motion gate. An absent saved file alone
            # does not mean that this connection is waiting for calibration.
            notice=calibration.get('motionNotice')
            if (not calibration['known'] and status.get('ready') is True and status.get('connected') is True
                and result['device']=='sense' and isinstance(notice,str) and 0<len(notice)<=160 and notice.isprintable()):
                details['motionNotice']=notice
            if calibration['known'] and valid_zero(calibration.get('zeroDps')):
                details['zeroDps']=calibration['zeroDps']
                stamp=calibration.get('savedAt')
                if calibration['saved'] and type(stamp) in (int,float) and 0<stamp<=time.time()+5:details['savedAt']=stamp
            result['deskCalibration']=details
        for key in ('supportsAppGestures','supportsEditorHistory','supportsHUDTaps','supportsHUDBackgrounds','supportsCalmHUDScenes','hudPicturesEnabled','steadyReading','directPointerSmoothing','pointerCatchup','pointerOutputInterpolation','directPointerStillnessRejection','touchToAimHUD','nativeMouseDrag','hasDoubleClickHoldScroll','hasContextualMouseHold','guideVisible'):
            value=status.get(key)
            if type(value) is bool:result[key]=value
        for group,keys in [('options',('flickScroll','quietMouseHold','reviewAxisGestures','orientationCompensation')),('touchFollow',('required','hasVerticalInversion'))]:
            source=status.get(group)
            result[group]={key:source[key] for key in keys if isinstance(source,dict) and type(source.get(key)) is bool}
        options=status.get('options')
        if isinstance(options,dict) and type(options.get('controlVersion')) is int and options['controlVersion'] in (1,2,3):result['controlVersion']=options['controlVersion']
        experiment=status.get('experiment')
        if isinstance(experiment,dict):
            if type(experiment.get('manualClickApplied')) is bool:result['manualClickApplied']=experiment['manualClickApplied']
            result['rates']={key:experiment[key] for key in ('sensorHz','requestedHz','readingsPerSecond','reportsPerSecond','pointerEventsPerSecond') if type(experiment.get(key)) in (int,float) and math.isfinite(experiment[key]) and 0<=experiment[key]<=100000}
            state=experiment.get('rateState')
            if state in ('offline','pending','confirmed','rejected','timeout'):result['rates']['state']=state
            result['rates']['storageProblem']=experiment.get('rateStorageProblem') is True
            totals=experiment.get('rateComparison')
            if isinstance(totals,list):
                fields=('hz','activeSeconds','comparedSeconds','dropMV')
                result['rateComparison']=[{key:row[key] for key in fields} for row in totals[:8] if isinstance(row,dict)
                    and all(type(row.get(k)) in (int,float) and abs(row[k])<=1e10 for k in fields)
                    and 0<=row['comparedSeconds']<=row['activeSeconds']]
        settings=status.get('settings')
        if isinstance(settings,dict) and isinstance(settings.get('sessionSupported'),list):
            # This menu now reaches 128 native settings. Keep validation and a
            # bounded response without dropping the last version choices.
            keys=[key for key in settings['sessionSupported'][:192] if isinstance(key,str) and SESSION_KEY.fullmatch(key)]
            values=settings.get('values',{});unavailable=settings.get('unavailable',{});trials=settings.get('sessionOnly',[])
            result['settings']={'sessionSupported':keys,'values':{key:values[key] for key in keys if isinstance(values,dict) and type(values.get(key)) in (bool,int)},
                'defaults':{key:settings['defaults'][key] for key in keys if isinstance(settings.get('defaults'),dict) and type(settings['defaults'].get(key)) in (bool,int)},
                'unavailable':{key:unavailable[key][:160] for key in keys if isinstance(unavailable,dict) and isinstance(unavailable.get(key),str)},
                'resetValues':{key:settings['resetValues'][key] for key in keys if isinstance(trials,list) and key in trials and isinstance(settings.get('resetValues'),dict) and type(settings['resetValues'].get(key)) in (bool,int)},
                'sessionOnly':[key for key in keys if isinstance(trials,list) and key in trials],
                'sessionSelectable':[key for key in keys if key in settings.get('sessionSelectable',[key for key in keys if key not in unavailable])]}
            looks=trail_catalogue(settings.get('trailLooks'))
            if looks:
                result['settings']['trailLooks']=looks
                if settings.get('trailTarget') in TRAIL_KEYS:
                    result['settings']['trailTarget']=settings['trailTarget']
            # Only the running receiver can advertise a real preview.
            # Never reconstruct a list from a browser preference or build ID.
            menus=settings.get('previews')
            if isinstance(menus,dict):
                result['settings']['previews']={owner:preview_menu(menu)
                    for owner,menu in menus.items() if owner in keys and isinstance(menu,dict)
                    and menu.get('key') in keys and menu['key'].endswith('Version')
                    and isinstance(menu.get('labels'),list) and 2<=len(menu['labels'])<=32
                    and all(isinstance(label,str) and 0<len(label)<=100 for label in menu['labels'])}
            choices=settings.get('sensorRates')
            if 'sensorRate' in keys and isinstance(choices,list):
                result['sensorRates']=[hz for hz in choices[:8] if type(hz) is int and 1<=hz<=1000]
        return result
    def versions(self,status):
        # Running receiver status, never the repository's desired release.
        result={}
        source=status.get('versions')
        if isinstance(source,dict):
            for key in ('receiver','build','controlCode'):
                value=source.get(key)
                if isinstance(value,str) and re.fullmatch(r'[A-Za-z0-9.\-]{1,64}',value):result[key]=value
        update=status.get('senseFirmwareUpdate')
        if isinstance(update,dict):
            for key in ('installed','updater'):
                value=update.get(key)
                if type(value) is int and value>0:result['firmware' if key=='installed' else key]=value
            value=update.get('bootloader')
            if isinstance(value,str) and re.fullmatch(r'[0-9.]{1,32}',value):result['bootloader']=value
        options=status.get('options')
        if isinstance(options,dict) and type(options.get('controlVersion')) is int:result['controls']=options['controlVersion']
        return result
    def battery(self,status):
        # The receiver's voltage-derived estimate. Runtime is not measured, so none is offered.
        value=status.get('battery')
        if not isinstance(value,dict):return None
        percent,volts,measured=value.get('percent'),value.get('volts'),value.get('measuredAt')
        if type(percent) is not int or not 0<=percent<=100 or type(volts) not in (int,float) or not 1<=volts<=5 or type(measured) not in (int,float):return None
        # The Sense charger's status pin from the board's latest `V` line (every 10 s).
        # Current Receivers publish one sample with its charge state. Earlier
        # versions exposed only the updater's latest charger flag.
        # Seeed documents the pin as low only while charging, so a finished charge
        # should read False even on USB (not yet observed on this wand). None for a
        # Puck or before the first Sense reading; never guessed from the voltage.
        update=status.get('senseFirmwareUpdate')
        charging=value.get('charging',update.get('charging') if isinstance(update,dict) else None)
        return {'percent':percent,'volts':round(volts,2),'ageSeconds':max(0,round(self.wall()-measured)),'charging':charging if type(charging) is bool else None}
    @staticmethod
    def history_state(status: dict) -> dict:
        history=status.get('batteryHistory')
        settings=status.get('settings')
        values=settings.get('values') if isinstance(settings,dict) else None
        if (status.get('device')!='sense' or not isinstance(history,dict) or not isinstance(values,dict)
            or type(values.get('batteryHistory')) is not bool or type(history.get('revision')) is not int
            or type(history.get('storageProblem')) is not bool):return {}
        state={'enabled':values['batteryHistory'],'revision':history['revision'],'storageProblem':history['storageProblem']}
        if history.get('otherBoard') is True:state['otherBoard']=True
        work=status.get('updateWork')
        if isinstance(work,dict) and work.get('active') is True and type(work.get('expiresAt')) in (float,int) and math.isfinite(work['expiresAt']):
            state['awakeUntil']=work['expiresAt']
        return {'batteryHistory':state}

    def history(self) -> tuple:
        """Only the selected Wand's measurements can leave this private file. — GPT-6.3 Astra"""
        current=self.state().get('batteryHistory')
        if not current:return 503,{}
        if current.get('otherBoard'):return 200,{'entries':[]}
        try:
            fd=os.open(self.support/'battery-history.json',os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK)
        except FileNotFoundError:return 200,{'entries':[]}
        except OSError:return 503,{}
        try:
            with os.fdopen(fd,'rb') as file:
                info=os.fstat(file.fileno())
                if (not stat.S_ISREG(info.st_mode) or info.st_uid!=os.geteuid() or info.st_nlink!=1
                    or info.st_mode&0o077 or info.st_size>4194304):return 503,{}
                archive=json.loads(file.read(4194305))
            entries=archive['boards'][archive['selected']]
            if not isinstance(entries,list) or len(entries)>12000:return 503,{}
            current=self.wall()
            def clean(row: dict) -> dict:
                stamp,kind=row['time'],row['kind']
                if type(stamp) not in (int,float) or not current-3*86400<=stamp<=current:return {}
                out={'time':stamp,'kind':kind}
                if kind=='sample':
                    if (row.get('mode') not in ('active','resting','deskSleep') or row.get('transport') not in ('Bluetooth','USB')
                        or type(row.get('charging')) is not bool or type(row.get('millivolts')) is not int
                        or not 2500<=row['millivolts']<=4500 or type(row.get('percent')) is not int
                        or not 0<=row['percent']<=100):raise ValueError()
                    out.update({key:row[key] for key in ('mode','transport','charging','millivolts','percent')})
                    until=row.get('awakeUntil')
                    if type(until) in (float,int) and stamp<until<=stamp+3600:out['awakeUntil']=until
                elif kind=='connected':out['wake']=row.get('wake') is True
                elif kind not in ('standby','offline','gap','paused','resumed'):raise ValueError()
                return out
            return 200,{'entries':[point for row in entries if (point:=clean(row))]}
        except (KeyError,TypeError,ValueError,OverflowError,RecursionError,OSError):return 503,{}

    def trial(self,setting=None,enabled=None,timeout=3.0,reset=False):
        """Forward a session-only flag to the native owner, sharing the MCP lock.
        A matching native receipt is the only success evidence. — GPT-6.1 Sol"""
        return self._settings_request(setting,enabled,timeout,reset)

    def set_history(self,enabled: bool) -> tuple:
        return self._settings_request('batteryHistory',enabled,3.0,False,history=True)

    def set_power_mode(self,enabled: bool) -> tuple:
        # Ethan wants Power Mode and the Home pictures shared by Debug and Settings.
        # Neither the key nor the persistence scope comes from the browser.
        return self._settings_request('wandAnimations',enabled,3.0,False,saved_visual=True)

    def set_hud_backgrounds(self,enabled: bool) -> tuple:
        return self._settings_request('hudBackgrounds',enabled,3.0,False,saved_visual=True)

    def set_trail_look(self,setting,scope,value=None):
        return self._settings_request(setting,value,3.0,False,trail_scope=scope)

    def _settings_request(self,setting,enabled,timeout,reset,*,history=False,saved_visual=False,trail_scope=None):
        with self.lock:
            before=read_receiver_status(self.support);state=self.state(before)
            controls=(state.get('features') or {}).get('settings') or {}
            if not state.get('available'):
                return 503,{'confirmed':False,'reason':'Waiting for the receiver.'}
            # These native session flags do not restart either app or control
            # speech capture. They remain usable while dictating. — GPT-6.1 Sol
            if trail_scope is not None:
                looks=controls.get('trailLooks',[])
                previous=controls.get('values',{}).get(setting)
                restoring=trail_scope=='restore'
                held=setting in controls.get('sessionOnly',[])
                saved=controls.get('resetValues',{}).get(setting) if held else previous
                if (history or reset or saved_visual or setting not in TRAIL_KEYS or
                    trail_scope not in ('session','saved','restore') or not looks or
                    type(previous) is not int or not 0<=previous<=len(looks) or
                    type(saved) is not int or not 0<=saved<=len(looks)):
                    return 409,{'confirmed':False,'reason':'Waiting for Wand Receiver to confirm this trail.'}
                if restoring:
                    if enabled is not None or not held:
                        return 409,{'confirmed':False,'reason':'This mode has no temporary trail to restore.'}
                elif setting not in controls.get('sessionSelectable',[]):
                    return 409,{'confirmed':False,'reason':controls.get('unavailable',{}).get(setting,'This mode can’t change trails right now.')}
                elif type(enabled) is not int or not 0<=enabled<=len(looks):
                    return 400,{'confirmed':False,'reason':'Choose a listed trail.'}
            elif setting in TRAIL_KEYS:
                return 409,{'confirmed':False,'reason':'Use Try a trail to set a trail for this mode.'}
            elif saved_visual:
                if (history or reset or setting not in ('wandAnimations','hudBackgrounds') or type(enabled) is not bool or
                        setting not in controls.get('sessionSelectable',[]) or
                        type(controls.get('values',{}).get(setting)) is not bool):
                    return 409,{'confirmed':False,'reason':'This visual setting is unavailable.'}
            elif history:
                # Battery history has its own dedicated route too.
                # Session flags and Reset can never enter this branch.
                if setting!='batteryHistory' or type(enabled) is not bool or reset or not state.get('batteryHistory'):
                    return 409,{'confirmed':False,'reason':'Battery history unavailable.'}
            elif not reset and (setting not in controls.get('sessionSelectable',controls.get('sessionSupported',[]))):
                return 409,{'confirmed':False,'reason':controls.get('unavailable',{}).get(setting,'This flag has no session switch in the running receiver.')}
            if not reset and setting.endswith('Version'):
                rows=next((m['labels'] for m in controls.get('previews',{}).values() if m['key']==setting),[])
                if type(enabled) is not int or not 0<=enabled<len(rows):
                    return 400,{'confirmed':False,'reason':'Choose a listed version or Latest.'}
            if not reset and setting=='sensorRate' and (type(enabled) is not int or enabled not in (state.get('features') or {}).get('sensorRates',[])):
                return 400,{'confirmed':False,'reason':'Choose one of the listed sensor rates.'}
            info=self.support.stat()
            if info.st_uid!=os.geteuid() or info.st_mode&0o022:return 503,{'confirmed':False,'reason':'Receiver controls unavailable.'}
            request=uuid.uuid4().hex;lock=self.support/'settings.mcp.lock';temporary=self.support/f'.settings-{request}';target=self.support/'settings.request'
            try:fd=os.open(lock,os.O_WRONLY|os.O_CREAT|os.O_EXCL|getattr(os,'O_NOFOLLOW',0),0o600)
            except OSError:return 409,{'confirmed':False,'reason':'Another settings request is pending.'}
            key='resetSession' if reset else setting
            payload={'version':1,'id':request,'scope':'saved' if history or saved_visual or trail_scope=='saved' else 'session',**({'resetSession':True} if reset else {'settings':{setting:enabled}})}
            data=json.dumps(payload,separators=(',',':')).encode()
            try:
                os.write(fd,json.dumps({'id':request,'pid':os.getpid()}).encode())
                out=os.open(temporary,os.O_WRONLY|os.O_CREAT|os.O_EXCL|getattr(os,'O_NOFOLLOW',0),0o600)
                try:os.write(out,data)
                finally:os.close(out)
                os.link(temporary,target) # Never overwrite a pending native/MCP request.
                end=self.clock()+timeout
                while self.clock()<end:
                    status=read_receiver_status(self.support)
                    if not status or status.get('pid')!=before['pid'] or not self.alive(before['pid']):break
                    receipt=status.get('settingsRequest')
                    if isinstance(receipt,dict) and receipt.get('id')==request:
                        error=receipt.get('errors',{}).get(key)
                        if not error and key not in receipt.get('applied',[]):break
                        after=self.state(status)
                        if trail_scope and not error:
                            # A receipt alone cannot prove which mode or scope changed.
                            # A single restore must never clear unrelated trials. — GPT-6.3 Astra
                            fresh=(after.get('features') or {}).get('settings',{})
                            actual=fresh.get('values',{}).get(key)
                            trial=key in fresh.get('sessionOnly',[])
                            if (fresh.get('trailLooks')!=looks or type(actual) is not int or
                                actual!=(saved if restoring else enabled)):break
                            if trail_scope=='session':
                                if not trial and actual!=saved:break
                                if trial and fresh.get('resetValues',{}).get(key)!=saved:break
                            elif trial:break
                        return 200,{'confirmed':True,'error':str(error)[:200] if error else None,'state':after}
                    self.sleep(.05)
                return 504,{'confirmed':False,'outcome':'unknown','id':request,'reason':'No matching receiver receipt. Ask the agent to check this request before trying again.'}
            except OSError:return 503,{'confirmed':False,'reason':'Receiver settings request could not be published.'}
            finally:
                try:
                    if target.read_bytes()==data:target.unlink()
                except OSError:pass
                try:temporary.unlink()
                except OSError:pass
                os.close(fd);lock.unlink()

    def watch_buttons(self,token):
        # Only the active connection may lend its unused contact to Debug.
        # The opaque picker token expires when the connection changes.
        if not isinstance(token,str) or not re.fullmatch('[a-f0-9]{32}',token):return 400,{}
        state=self.state()
        version=state.get('versions',{}).get('firmware')
        if (not state.get('ready') or not state.get('connected') or type(version) is not int or version<33 or
            not (state.get('features') or {}).get('restMouse') or
            not any(row['token']==token and row['active'] for row in state.get('wandSelection',{}).get('options',[]))):
            return 409,{}
        now=self.clock()
        if now-getattr(self,'last_probe',-10)<0.65:return 202,{}
        self.last_probe=now
        temporary=self.support/('.button-activity.'+uuid.uuid4().hex)
        try:
            fd=os.open(temporary,os.O_WRONLY|os.O_CREAT|os.O_EXCL|getattr(os,'O_NOFOLLOW',0),0o600)
            try:os.write(fd,token.encode('ascii'))
            finally:os.close(fd)
            os.replace(temporary,self.support/'button-activity.request')
        except OSError:
            try:os.unlink(temporary)
            except OSError:pass
            return 503,{}
        return 202,{}

    def request(self,paused,timeout=2.0):
        with self.lock:
            before=read_receiver_status(self.support)
            if not before or not self.state(before)['available']:return 503,{'available':False,'paused':None,'confirmed':False}
            pid=before['pid']
            request=uuid.uuid4().hex
            choice=paused if isinstance(paused,dict) else {'paused':paused}
            data=json.dumps({'version':1,**choice,'id':request},separators=(',',':')).encode()
            target=self.support/ACTION_REQUEST;temporary=self.support/f'.{ACTION_REQUEST}.{request}'
            try:
                fd=os.open(temporary,os.O_WRONLY|os.O_CREAT|os.O_EXCL|getattr(os,'O_NOFOLLOW',0),0o600)
                try:os.write(fd,data)
                finally:os.close(fd)
                os.replace(temporary,target)
            except OSError:
                try:os.unlink(temporary)
                except OSError:pass
                return 503,{**self.state(),'confirmed':False}
            # A successful write can drop Bluetooth before the reply arrives.
            # Keep polling only the acknowledgement, never resubmit the write.
            wait=max(timeout,8.0) if choice.get('setupButtons')=='save' else timeout
            end=self.clock()+wait
            while True:
                status=read_receiver_status(self.support)
                if status and status.get('pid')!=pid:break
                if status and status.get('actionsRequest')==request:
                    current=self.state(status)
                    reason=status.get('actionsRefusal')
                    if isinstance(reason,str) and reason:
                        return 409,{**current,'confirmed':False,'reason':reason[:180]}
                    if not current['available']:return 503,{**current,'confirmed':False}
                    if choice.get('testNotification'):return 200,{'confirmed':True,'notification':status.get('testNotification','pending')}
                    return 200,{**current,'confirmed':True}
                if not self.alive(pid) or self.clock()>=end:break
                self.sleep(.05)
            # Never leave an unapplied request for a later receiver to act on.
            try:
                if target.read_bytes()==data:target.unlink()
            except OSError:pass
            current=self.state()
            restarted=status and status.get('pid')!=pid
            detail={}
            if choice.get('setupButtons')=='save':
                detail['reason']='No layout confirmation yet. Reconnect the same Wand and check the D numbers before saving again.'
            return (503 if restarted or not current['available'] else 504),{**current,**detail,'confirmed':False}

def parse_local_post(headers,body,port,limit):
    """Same-origin, bounded JSON for the two native control request shapes. — GPT-6.1 Sol"""
    origins=(f'http://127.0.0.1:{port}',f'http://localhost:{port}')
    if headers.get('Host') not in (f'127.0.0.1:{port}',f'localhost:{port}'):return 403,'host'
    if headers.get('Origin') not in origins or headers.get('Origin') != f"http://{headers.get('Host')}":return 403,'origin'
    if headers.get('Sec-Fetch-Site') not in (None,'same-origin'):return 403,'site'
    if (headers.get('Content-Type') or '').split(';')[0].strip().lower()!='application/json':return 415,'type'
    if body is None or len(body)>limit:return 413,'size'
    try:value=json.loads(body)
    except (ValueError,UnicodeError):return 400,'json'
    return 200,value

def parse_action_post(headers,body,port):
    """Validate one same-origin pause, button check, setup or test banner request."""
    code,value=parse_local_post(headers,body,port,64)
    if code!=200:return code,value
    if isinstance(value,dict) and set(value)=={'wandChoice'} and isinstance(value['wandChoice'],str) and re.fullmatch(r'(?:use|prefer|clear)\.[0-9a-f]{32}',value['wandChoice']):return 200,value
    if isinstance(value,dict) and set(value)=={'testNotification'} and value['testNotification'] is True:return 200,value
    if isinstance(value,dict) and set(value)=={'setupButtons'} and value['setupButtons'] in ('three','five','left','right','save','recover'):return 200,value
    if isinstance(value,dict) and set(value)=={'checking'} and type(value['checking']) is bool:return 200,value
    if not isinstance(value,dict) or set(value)!={'paused'} or type(value['paused']) is not bool:return 400,'shape'
    return 200,value['paused']

def parse_trail_post(headers,body,port):
    code,value=parse_local_post(headers,body,port,160)
    if code!=200:return code,value
    if not isinstance(value,dict) or value.get('setting') not in TRAIL_KEYS:return 400,'shape'
    if value.get('scope')=='restore' and set(value)=={'setting','scope'}:return 200,value
    if (value.get('scope') in ('session','saved') and set(value)=={'setting','scope','value'}
            and type(value['value']) is int and 0<=value['value']<=32):return 200,value
    return 400,'shape'

def parse_feature_post(headers,body,port):
    """One native-validated session trial, never a saved setting or executable text. — GPT-6.1 Sol"""
    code,value=parse_local_post(headers,body,port,160)
    if code!=200:return code,value
    if isinstance(value,dict) and value=={'resetSession':True} and type(value.get('resetSession')) is bool:return 200,value
    if not isinstance(value,dict) or not isinstance(value.get('setting'),str) or not SESSION_KEY.fullmatch(value['setting']):return 400,'shape'
    if value['setting'] in TRAIL_KEYS:return 400,'shape'
    if set(value)=={'setting','enabled'} and type(value['enabled']) is bool:return 200,value
    # The receiver owns the list of supported trials and validates membership.
    if set(value)=={'setting','value'} and value['setting'].endswith('Version') and type(value['value']) is int and 0<=value['value']<32:
        return 200,{'setting':value['setting'],'enabled':value['value']}
    if set(value)=={'setting','value'} and value['setting']=='sensorRate' and type(value['value']) is int and 1<=value['value']<=1000:return 200,{'setting':'sensorRate','enabled':value['value']}
    if set(value)=={'setting','value'} and value['setting']=='maximumPointerStepMilliseconds' and type(value['value']) is int and 1<=value['value']<=50:return 200,{'setting':value['setting'],'enabled':value['value']}
    return 400,'shape'
    return 200,value

# Only the five local marks used by the four keys. Read the existing PNG
# representation once, never expose an application path or launch it. — GPT-6.3 Astra
KEY_APPS={'mouse':'AgenticMouse','flow':'AgentFlow','codex':'Codex','chrome':'Google Chrome',
          'screenshot':'/System/Applications/Utilities/Screenshot'}

def key_icon(bundle):
    try:
        contents=bundle/'Contents'
        info=plistlib.loads((contents/'Info.plist').read_bytes())
        if not isinstance(info,dict):return None
        icon=Path(info.get('CFBundleIconFile') or 'AppIcon').with_suffix('.icns')
        if icon.name!=str(icon):return None
        with (contents/'Resources'/icon).open('rb') as source:
            if source.read(4)!=b'icns':return None
            remaining=int.from_bytes(source.read(4),'big')-8
            while remaining>=8:
                header=source.read(8)
                size=int.from_bytes(header[4:],'big')
                if not 8<=size<=remaining:break
                if header[:4]==b'ic07' and size<=250000:
                    png=source.read(size-8)
                    if len(png)==size-8 and png.startswith(b'\x89PNG\r\n\x1a\n'):return png
                else:source.seek(size-8,1)
                remaining-=size
    except (OSError,ValueError,TypeError,plistlib.InvalidFileException):pass
    return None

# The signed storyboard owns the list of demonstrations, even when no local
# films are installed. Only these exact names can point into the private folder.
# A test checks this small parser against the actual imported story keys.
FILM_PREFIX='/api/feature-videos/'
FILM_TYPES={'mp4':'video/mp4','vtt':'text/vtt; charset=utf-8'}

def feature_video_routes(snapshot):
    stories=snapshot.get('film-stories.mjs',b'')
    ids=re.findall(rb'''^  (['"]?)([a-z][a-z0-9-]{0,63})\1:\s*\[\s*$''',stories,re.M)
    return {FILM_PREFIX+name:(name,mime)
            for _,key in ids for ext,mime in FILM_TYPES.items()
            for name in (key.decode('ascii')+'.'+ext,)}

def same_dashboard(headers,port):
    host=headers.get('Host')
    if host not in (f'127.0.0.1:{port}',f'localhost:{port}'):return False
    if any(len(headers.get_all(name,[]))>1 for name in ('Host','Origin','Referer','Sec-Fetch-Site')):return False
    site,origin,referrer=headers.get('Sec-Fetch-Site'),headers.get('Origin'),headers.get('Referer')
    # Native players may omit Origin on same-origin byte-range requests.
    # Require positive evidence, and reject any conflicting browser headers.
    expected='http://'+host
    return (site in (None,'same-origin') and origin in (None,expected) and
            (referrer is None or referrer.startswith(expected+'/')) and
            any(value is not None for value in (site,origin,referrer)))

def open_feature_video(support,name):
    # Pin directories and file by descriptor. Reject links, devices and pipes
    # even if a file changes between a request and a seek. Stream this open
    # version to completion if a freshly rendered film replaces it on disk.
    flags=os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW
    root=os.open(support,flags)
    try:directory=os.open('Feature Videos',flags,dir_fd=root)
    finally:os.close(root)
    try:fd=os.open(name,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK,dir_fd=directory)
    finally:os.close(directory)
    try:
        info=os.fstat(fd)
        if not stat.S_ISREG(info.st_mode) or info.st_nlink!=1 or info.st_uid!=os.getuid():raise FileNotFoundError()
        prefix=os.pread(fd,12,0)
        if name.endswith('.mp4'):
            if prefix[4:8]!=b'ftyp':raise FileNotFoundError()
        elif not re.match(rb'^(?:\xef\xbb\xbf)?WEBVTT(?:[ \r\n\t]|$)',prefix):raise FileNotFoundError()
        return os.fdopen(fd,'rb'),info.st_size
    except Exception:
        os.close(fd)
        raise

def film_range(header,size):
    # One inclusive range for the native scrubber, including suffix seeks.
    match=re.fullmatch(r'bytes=([0-9]{0,19})-([0-9]{0,19})',header,re.I)
    if not match:return None
    first,last=match.groups()
    if not first and not last:return None
    if not first:start,end=max(0,size-int(last)),size-1
    else:start,end=int(first),min(size-1,int(last)) if last else size-1
    return (start,end) if start<=end else None

def serve_feature_video(request,port,routes,support):
    if not same_dashboard(request.headers,port):request.send_error(403);return
    route=routes.get(request.path)
    if not route or support is None:request.send_error(404);return
    name,mime=route
    try:source,size=open_feature_video(support,name)
    except OSError:request.send_error(404);return
    with source:
        ranges=request.headers.get_all('Range',[]) if request.command=='GET' and 'If-Range' not in request.headers else []
        span=film_range(','.join(ranges),size) if ranges else (0,size-1)
        request.send_response(416 if span is None else 206 if ranges else 200)
        request.send_header('Content-Type',mime)
        request.send_header('Accept-Ranges','bytes')
        request.send_header('Cache-Control','no-store')
        request.send_header('Cross-Origin-Resource-Policy','same-origin')
        request.send_header('X-Content-Type-Options','nosniff')
        if span is None:
            request.send_header('Content-Range',f'bytes */{size}')
            request.send_header('Content-Length','0')
            request.end_headers()
            return
        start,end=span
        if ranges:request.send_header('Content-Range',f'bytes {start}-{end}/{size}')
        remaining=end-start+1
        request.send_header('Content-Length',str(remaining))
        request.end_headers()
        if request.command=='HEAD':return
        try:
            source.seek(start)
            while remaining:
                chunk=source.read(min(remaining,128*1024))
                if not chunk:break
                request.wfile.write(chunk)
                remaining-=len(chunk)
        except (BrokenPipeError,ConnectionResetError,TimeoutError):pass

def dashboard_snapshot(assets,files):
    # The signed bundle is immutable for this observer's lifetime. Fingerprint
    # display code and wiring once, never on the high-frequency readings path.
    snapshot={}
    digest=hashlib.sha256()
    for name in sorted({name for name,_ in files.values() if name.endswith(('.html','.mjs','.js','.json','.css'))}):
        try:body=(assets/name).read_bytes()
        except OSError:continue
        snapshot[name]=body
        digest.update(name.encode()+b'\0'+hashlib.sha256(body).digest())
    return digest.hexdigest()[:24],snapshot

# The browser plays frames rendered when the app was built. Only the
# packaged trail names get routes. No user input reaches the renderer. — GPT-6.3 Astra
TRAIL_MANIFEST='trail-samples.noindex/manifest.json'

def trail_sample_routes(snapshot):
    try:manifest=json.loads(snapshot.get(TRAIL_MANIFEST,b'{}'))
    except (UnicodeDecodeError,ValueError):return {}
    choices=manifest.get('choices') if isinstance(manifest,dict) else None
    if not isinstance(choices,list) or not 1<=len(choices)<=32:return {}
    files={}
    for choice in choices:
        key=choice.get('id') if isinstance(choice,dict) else None
        if not isinstance(key,str) or not re.fullmatch(r'[a-z][a-z0-9-]{0,31}',key):return {}
        name=f'trail-samples.noindex/{key}.jpg'
        files['/'+name]=(name,'image/jpeg')
    return files if len(files)==len(choices) else {}

class DashboardServer(ThreadingHTTPServer):
    # A browser and the embedded window can open together. The default
    # five pending connections dropped module imports on the Mac, leaving
    # just the poster. This bounds pending accepts, not sensor samples.
    request_queue_size=64

def make_handler(store,assets,port,actions=None,build=None):
    files={'/':('index.html','text/html; charset=utf-8'),'/index.html':('index.html','text/html; charset=utf-8'),'/styles.css':('styles.css','text/css'),'/app.mjs':('app.mjs','text/javascript'),'/model.mjs':('model.mjs','text/javascript'),'/control-roles.mjs':('control-roles.mjs','text/javascript'),'/transports.mjs':('transports.mjs','text/javascript'),'/replacement-keys.json':('replacement-keys.json','application/json')}
    for module in ['battery-history.mjs', 'films.mjs', 'film-hand.mjs', 'film-effects.mjs', 'film-stories.mjs', 'live-instruments.mjs', 'pointer-instruments.mjs', 'feature-visuals.mjs', 'trail-preview.mjs']:files['/'+module]=(module,'text/javascript')
    files['/'+TRAIL_MANIFEST]=(TRAIL_MANIFEST,'application/json')
    files.update({'/mark.png':('mark.png','image/png'),'/observatory.jpg':('observatory.jpg','image/jpeg')})
    # The renderer, native bundle and HTTP allowlist share one manifest.
    # Only its literal basenames can be addressed via the local service.
    files['/orientation.png']=('orientation.png','image/png')
    types={'.bin':'application/octet-stream','.mjs':'text/javascript','.jpg':'image/jpeg','.png':'image/png'}
    for name in Path(__file__).with_name('observatory-assets.txt').read_text().splitlines():
        if not re.fullmatch(r'[a-z0-9-]+\.(?:bin|mjs|jpg|png)',name):raise ValueError('Invalid observatory asset')
        files['/'+name]=(name,types[Path(name).suffix])
    files['/library.png']=('library.png','image/png')
    icons={'/icons/'+key+'.png':key_icon(Path('/Applications')/(app+'.app')) for key,app in KEY_APPS.items()}
    for module in ('library.mjs','backdrop.mjs'):
        files['/'+module]=(module,'text/javascript')
    # Match the relative imports under the repo root and in the signed app.
    # Only these two pinned modules are public. Never map an arbitrary path.
    for module in ('three.module.min.js','three.core.min.js'):
        name='docs/lib/three-0.185.1/'+module
        files['/'+name]=('../../../'+name,'text/javascript')
    revision,snapshot=dashboard_snapshot(assets,files)
    files.update(trail_sample_routes(snapshot))
    # The visible Debug build must also advance on a Receiver-only update.
    # Relaunches and calibration changes have the same fingerprint.
    if build:revision=hashlib.sha256(f'{revision}:{build}'.encode()).hexdigest()[:24]
    films=feature_video_routes(snapshot)
    support=getattr(actions,'support',None)
    reader=uuid.uuid4().hex
    class Handler(BaseHTTPRequestHandler):
        # A cancelled Chrome navigation must not keep a local socket or
        # a handler thread indefinitely. Sensor communication is separate.
        timeout=10
        def do_HEAD(self):
            if not self.path.startswith(FILM_PREFIX):self.send_error(405);return
            serve_feature_video(self,port,films,support)
        def do_GET(self):
            if self.path.startswith(FILM_PREFIX):
                serve_feature_video(self,port,films,support)
                return
            if self.headers.get('Host') not in (f'127.0.0.1:{port}',f'localhost:{port}'):self.send_error(403);return
            uri=urlparse(self.path)
            if uri.path in icons:
                if self.headers.get('Sec-Fetch-Site','same-origin')!='same-origin':self.send_error(403);return
                data=icons[uri.path];mime='image/png'
                if not data:self.send_error(404);return
            elif uri.path=='/api/actions':
                data=json.dumps(actions.state() if actions else {'available':False,'paused':None},allow_nan=False).encode();mime='application/json'
            elif uri.path=='/api/battery-history':
                if self.headers.get('Sec-Fetch-Site','same-origin')!='same-origin':self.send_error(403);return
                code,value=actions.history() if actions else (503,{})
                if code!=200:self.send_error(code);return
                data=json.dumps(value,allow_nan=False).encode();mime='application/json'
            elif uri.path=='/api/r58':
                data=json.dumps({'battery':r58_battery()},allow_nan=False).encode();mime='application/json'
            elif uri.path=='/api/wand':
                try:query=parse_qs(uri.query);after=int(query.get('after',['-1'])[0]);inputs_after=int(query.get('inputs_after',['-1'])[0])
                except ValueError:self.send_error(400);return
                data=json.dumps(store.snapshot(after,inputs_after),allow_nan=False).encode();mime='application/json'
            elif uri.path in files:
                filename,mime=files[uri.path]
                # Serve precisely the version announced on the readings endpoint.
                try:data=snapshot[filename] if filename in snapshot else (assets/filename).read_bytes()
                except OSError:self.send_error(404);return
                if filename=='index.html':data=data.replace(b'<html lang="en">',f'<html lang="en" data-local-bridge="1" data-debug-revision="{revision}" data-debug-build="{build or 0}">'.encode())
            else:self.send_error(404);return
            self.send_response(200)
            if uri.path=='/api/wand':
                self.send_header('X-Wand-Reader',reader)
                self.send_header('X-Wand-Debug',revision)
            self.send_header('Content-Type',mime);self.send_header('Content-Length',str(len(data)));self.send_header('Cache-Control','no-store');self.send_header('X-Content-Type-Options','nosniff');self.send_header('Cross-Origin-Resource-Policy','same-origin');self.end_headers()
            try:self.wfile.write(data)
            except (BrokenPipeError,ConnectionResetError):pass
        def reply(self,code,value):
            data=json.dumps(value,allow_nan=False).encode()
            self.send_response(code);self.send_header('Content-Type','application/json');self.send_header('Content-Length',str(len(data)));self.send_header('Cache-Control','no-store');self.send_header('X-Content-Type-Options','nosniff');self.send_header('Cross-Origin-Resource-Policy','same-origin');self.end_headers()
            try:self.wfile.write(data)
            except (BrokenPipeError,ConnectionResetError):pass
        def do_POST(self):
            path=urlparse(self.path).path
            if path not in ('/api/button-activity','/api/actions','/api/features','/api/battery-history','/api/power-mode','/api/hud-backgrounds','/api/trail-look'):self.send_error(405);return
            if actions is None:self.send_error(409);return
            try:length=int(self.headers.get('Content-Length',''))
            except ValueError:self.send_error(411);return
            body=self.rfile.read(length) if 0<=length<=(64 if path=='/api/actions' else 160) else None
            if path=='/api/button-activity':
                code,value=parse_local_post(self.headers,body,port,64)
                if code!=200:self.send_error(code);return
                if not isinstance(value,dict) or set(value)!={'token'}:self.send_error(400);return
                self.reply(*actions.watch_buttons(value['token']));return
            if path=='/api/trail-look':
                code,value=parse_trail_post(self.headers,body,port)
                if code!=200:self.send_error(code);return
                self.reply(*actions.set_trail_look(**value));return
            if path in ('/api/battery-history','/api/power-mode','/api/hud-backgrounds'):
                code,value=parse_local_post(self.headers,body,port,32)
                if code!=200:self.send_error(code);return
                if not isinstance(value,dict) or set(value)!={'enabled'} or type(value['enabled']) is not bool:
                    self.send_error(400);return
                if path=='/api/power-mode':setter=actions.set_power_mode
                elif path=='/api/hud-backgrounds':setter=actions.set_hud_backgrounds
                else:setter=actions.set_history
                self.reply(*setter(value['enabled']));return
            code,value=(parse_action_post if path=='/api/actions' else parse_feature_post)(self.headers,body,port)
            if code!=200:self.send_error(code);return
            self.reply(*(actions.request(value) if path=='/api/actions' else actions.trial(reset=True) if value.get('resetSession') is True else actions.trial(value['setting'],value['enabled'])))
        def do_PUT(self):self.send_error(405)
        do_PATCH=do_DELETE=do_PUT
        def log_message(self,*_):pass
    return Handler

def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--port',type=int,default=8872);parser.add_argument('--assets',type=Path,default=Path(__file__).parent);parser.add_argument('--hardware',action='store_true',help='Explicitly own the Sense USB/Bluetooth connections in a private installation')
    parser.add_argument('--receiver',action='store_true',help='Observe Wand Receiver, the control firmware board owner; opens no hardware')
    parser.add_argument('--receiver-socket',type=Path,default=RECEIVER_SOCKET,help=argparse.SUPPRESS)
    parser.add_argument('--receiver-log',type=Path,default=RECEIVER_SUPPORT/'receiver.log',help=argparse.SUPPRESS)
    parser.add_argument('--record-dir',type=Path,default=RECEIVER_SUPPORT/'DebugReadings',help='Private rolling sensor recordings in receiver mode')
    parser.add_argument('--no-record',action='store_true',help='Disable automatic receiver-mode readings history')
    # The normal Mac window owns this read-only observer. A receiver crash must
    # release its socket/port too, rather than leaving a detached child behind.
    # — GPT-6.1 Sol
    parser.add_argument('--debug-build',type=int,help=argparse.SUPPRESS)
    parser.add_argument('--parent-pid',type=int,default=None,help=argparse.SUPPRESS)
    args=parser.parse_args()
    if args.hardware and args.receiver:parser.error('choose --hardware (diagnostic sketch) or --receiver (control firmware), not both')
    recorder=RollingReadings(args.record_dir) if args.receiver and not args.no_record else None
    store=Store(recorder=recorder);halt=threading.Event()
    server=DashboardServer(('127.0.0.1',args.port),make_handler(store,args.assets,args.port,ActionControl(args.receiver_socket.parent) if args.receiver else None,build=args.debug_build))
    if args.receiver:store.observer=ReceiverObserver(args.receiver_socket,store,halt);store.inputs_reader=ReceiverInputs(args.receiver_log,store,halt)
    threading.Thread(target=server.serve_forever,daemon=True).start();print(f'Magic Wand live dashboard: http://127.0.0.1:{args.port}/',flush=True)
    try:
        if args.receiver:
            while args.parent_pid is None or os.getppid()==args.parent_pid:time.sleep(1)
        elif args.hardware:
            threading.Thread(target=usb_reader,args=(store,halt),daemon=True).start();asyncio.run(bluetooth_reader(store,halt))
        else:
            store.set('disabled','Hardware readers are disabled; use the private installation workflow')
            while True:time.sleep(1)
    except KeyboardInterrupt:pass
    finally:
        halt.set();server.shutdown();server.server_close()
        if store.observer:store.observer.close()
        if recorder:recorder.close()
if __name__=='__main__':main()
