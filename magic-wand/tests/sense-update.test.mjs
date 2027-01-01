import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {createHmac,createHash} from 'node:crypto';

// Ethan (2026-10-30): "Is this firmware also gonna add wireless updates?" Pure checks of the
// Sense firmware's update authorization, compiled for the host. They do not exercise the
// bootloader, the radio or a real board.
const header=fileURLToPath(new URL('../device/sense/wand_sense/wand_update.h',import.meta.url));
const usb=fileURLToPath(new URL('../device/sense/wand_sense/wand_usb_output.h',import.meta.url));
const rateHeader=fileURLToPath(new URL('../device/sense/wand_sense/WandSampleRate.h',import.meta.url));
const light=fileURLToPath(new URL('../device/sense/wand_sense/wand_light.h',import.meta.url));
const firmware=readFileSync(new URL('../device/sense/wand_sense/wand_sense.ino',import.meta.url),'utf8');
function run(body){
 const dir=mkdtempSync(join(tmpdir(),'wand-update-'));
 try {
  const source=join(dir,'check.cpp'),binary=join(dir,'check');
  writeFileSync(source,`#include "${header}"\n#include "${join(header,"..","wand_wiring.h")}"\n#include "${light}"\n#include "${usb}"\n#include "${rateHeader}"\n#include <string>\n#include <algorithm>\n#include <cassert>\n#include <cstring>\n#include <initializer_list>\n${body}\n`);
  const built=spawnSync('c++',['-std=c++17','-Wall','-Werror','-Wno-unused-function','-Wno-unused-const-variable',source,'-o',binary],{encoding:'utf8'});
  assert.equal(built.status,0,built.stderr);
  const ran=spawnSync(binary,[],{encoding:'utf8'});assert.equal(ran.status,0,ran.stdout+ran.stderr);
  return ran.stdout;
 } finally {rmSync(dir,{recursive:true,force:true});}
}
const hex=(b)=>Buffer.from(b).toString('hex');

// Compile the actual firmware boundary under small inert I/O stubs, so a
// parser regression is not hidden by reproducing its logic in a fake parser.
const blockAt=(start)=>{
 const first=firmware.indexOf(start);assert(first>=0,start);
 let end=firmware.indexOf('{',first)+1,depth=1;
 while(depth){if(firmware[end]==='{')depth++;if(firmware[end]==='}')depth--;end++;}
 return firmware.slice(first,end);
};

test('reviewed0.11.0 delegates peer layout to its SDK service before the core reset',()=>{
 const crc=blockAt('static uint16_t peerCrc16(');
 // Only substitute the fixed NOINIT address with host-owned storage. Execute
 // the production handoff and all its real ordering, not a copied policy.
 const handoff=blockAt('static const char *enterUpdater(').replace('(0x20007F80UL)','(peerStorage)');
 run(`
 enum Transport:uint8_t{NONE,USB_LINK,BLE_LINK};Transport session=BLE_LINK;
 struct ble_gap_addr_t{uint8_t value[7];};struct ble_gap_irk_t{uint8_t irk[16];};
 struct alignas(2) ble_gap_enc_key_t{uint8_t value[28];};
 struct bond_keys_t{struct{ble_gap_addr_t id_addr_info;ble_gap_irk_t id_info;}peer_id;ble_gap_enc_key_t own_enc;};
 alignas(4) uint8_t peerStorage[128]={};uint8_t pending[4]={};
 bool stored=false,storageOK=true;uint32_t updateTarget=0,bootloaderVersion=0x000B00UL;
 int resets=0,jumps=0,disables=0,peerCalls=0,plainResets=0,peerOffset=2;bool routeOK=true;uint32_t peerReturn=0,control=6;std::string order;
 const char *UPDATE_PENDING_FILE="pending";
 bool writeFile(const char*,const uint8_t*d,size_t n){order+="write,";if(!storageOK)return false;memcpy(pending,d,n);stored=true;return true;}
 bool readFile(const char*,uint8_t*d,size_t n){order+="read,";if(!stored)return false;memcpy(d,pending,n);return true;}
 struct BLEConnection{bool secured(){return false;}bool loadBondKey(bond_keys_t*){return false;}ble_gap_addr_t getPeerAddr(){ble_gap_addr_t a={};a.value[0]=42;return a;}void disconnect(){order+="disconnect,";}}connection;
 struct Radio{struct{void restartOnDisconnect(bool){}}Advertising;uint16_t connHandle(){return 1;}BLEConnection* Connection(uint16_t){return &connection;}}Bluefruit;
 struct Feedback{void cancel(){}}buttonLightFeedback;
 void sendUpdate(Transport,const char*s){assert(std::string(s)=="GO"&&stored);order+="GO,";}void delay(unsigned){}void setLight(uint8_t,uint8_t,uint8_t){}
 struct UICR{uint32_t NRFFW[1]={0xF4000};}uicr;auto NRF_UICR=&uicr;
 struct NVICRegs{uint32_t ICER[2]={},ICPR[2]={};}nvic;auto NVIC=&nvic;
 constexpr uint32_t NRF_SUCCESS=0,BLE_GATTS_SYS_ATTR_FLAG_SYS_SRVCS=1;
 uint32_t sd_ble_gatts_sys_attr_get(uint16_t,uint8_t*d,uint16_t*n,uint32_t){memset(d,0,*n);return 0;}
 void sd_power_gpregret_clr(unsigned,unsigned){}uint32_t sd_power_gpregret_set(unsigned,unsigned){return 0;}
 uint32_t sd_softdevice_disable(){disables++;order+="disable,";return 0;}uint32_t sd_softdevice_vector_table_base_set(uint32_t){order+="route,";return routeOK?0:1;}
 #define __FPU_PRESENT 1
 #define CONTROL_FPCA_Msk 4u
 uint32_t __get_CONTROL(){return control;}void __set_CONTROL(uint32_t c){control=c;}void __ISB(){}
 void bootloader_util_app_start(uint32_t){jumps++;}
 struct Power{uint32_t GPREGRET=0xA8;}power;auto NRF_POWER=&power;
 struct Reset{};struct PlainReset{};
 void enterOTADfu(){resets++;order+="reset,";throw Reset{};}
 void NVIC_SystemReset(){plainResets++;order+="plain-reset,";throw PlainReset{};}
 static uint16_t peerCrc16(const uint8_t*,uint8_t);
 uint32_t wandSetBootloaderPeerData(const void*p){assert(disables>0 && control==2 && nvic.ICER[0]==0xFFFFFFFF && nvic.ICER[1]==0xFFFFFFFF);peerCalls++;order+="peer,";if(peerReturn)return peerReturn;memcpy(peerStorage+peerOffset,p,60);uint16_t c=peerCrc16(peerStorage+peerOffset,60);memcpy(peerStorage,&c,2);return 0;}
 ${crc}
 ${handoff}
 int main(){
 try{enterUpdater(24);assert(false);}catch(const Reset&){}
 assert(resets==1&&jumps==0&&disables==1&&peerCalls==1&&updateTarget==24);
 assert(order=="write,read,GO,disable,route,peer,reset,");assert(peerStorage[2]==42);
 uint16_t crc=0;memcpy(&crc,peerStorage,2);assert(crc==peerCrc16(peerStorage+2,60));
 peerOffset=8;control=6;order.clear();try{enterUpdater(25);assert(false);}catch(const Reset&){}
 assert(peerStorage[8]==42&&peerCalls==2&&resets==2);memcpy(&crc,peerStorage,2);assert(crc==peerCrc16(peerStorage+8,60));
 for(uint32_t old:{0x000601UL,0x000602UL}){bootloaderVersion=old;order.clear();assert(std::string(enterUpdater(25))=="handoff");assert(order=="write,read,GO,disconnect,disable,route,");assert(peerStorage[0]==42);memcpy(&crc,peerStorage+60,2);assert(crc==peerCrc16(peerStorage,60));}
 assert(resets==2&&jumps==2&&disables==4&&peerCalls==2);
 bootloaderVersion=0x000B00UL;routeOK=false;control=6;order.clear();try{enterUpdater(25);assert(false);}catch(const PlainReset&){}
 assert(plainResets==1&&peerCalls==2&&resets==2&&power.GPREGRET==0&&order=="write,read,GO,disable,route,plain-reset,");
 routeOK=true;peerReturn=14;control=6;power.GPREGRET=0xA8;order.clear();try{enterUpdater(25);assert(false);}catch(const PlainReset&){}
 assert(plainResets==2&&peerCalls==3&&resets==2&&power.GPREGRET==0);
 stored=false;storageOK=false;order.clear();assert(std::string(enterUpdater(25))=="storage");assert(order=="write,"&&resets==2&&jumps==2);
 }`);
});

test('malformed and disconnected command input cannot turn its suffix into sleep',()=>{
 const commands=firmware.slice(firmware.indexOf('static int hexValue('),firmware.indexOf('static void connectCallback('));
 run(`
 enum Transport:uint8_t{NONE,USB_LINK,BLE_LINK};Transport session=NONE;
 uint32_t hostAt=0,bleGeneration=0,commandBleGeneration=0,lastBatteryAt=0;
 bool manualSleepRequested=false,reportPower=false;
 int watches=0;void watchRest(uint32_t){watches++;}void stopRestProbe(){}
 bool stateDirty=false,sleepRequested=false,localDark=false,bootSweep=false,loadingBlink=false,verifyBlink=false;
 bool probesDirty=false; // Firmware 14: a new host session also owes an R58 input report.
 uint8_t chordPhase=0,usbLength=0,bleLength=0;char usbLine[112],bleLine[112];
 bool learning=false,mapDirty=false;char wiringNonce[33];void restoreWiring(){}void wiringCommand(const char*,uint8_t,Transport){}
 bool usbDiscardLine=false,bleDiscardLine=false;int identities=0;
 struct Port{bool online=true;std::string input;size_t offset=0;explicit operator bool()const{return online;}
 int available(){return int(input.size()-offset);}int read(){return input[offset++];}
 void flush(){input.clear();offset=0;}void feed(std::string s){input+=s;}} Serial,uart;
 struct Radio{bool online=true;bool connected(){return online;}} Bluefruit;
 uint32_t millis(){return 100;}void sendIdentity(Transport){identities++;}void sendBattery(){}
 void endSession(bool){session=NONE;}void updateCommand(const char*,uint8_t,Transport){}
 void clearMerged(){}void setLight(int,int,int){}void setIMUMode(int){}
 void sampleRateReport(Transport,bool){}bool configureSampleRate(const WandSampleRate&){return true;}
 ${commands}
 int main(){
 Serial.feed(std::string(112,'x')+"Z\\nH\\n");readCommands();assert(!sleepRequested&&session==USB_LINK);
 Serial.feed("Z?\\nHX\\nLffffffx\\nM20\\n");readCommands();assert(!sleepRequested);
 uart.feed("WD\\nZM\\n");readCommands();assert(session==USB_LINK&&!sleepRequested&&!watches);
 Serial.feed("WD1\\nWD\\n");readCommands();assert(watches==1);
 Serial.feed("ZM?\\nZMx\\n");readCommands();assert(!sleepRequested);
 Serial.feed("ZM\\n");readCommands();assert(sleepRequested&&manualSleepRequested);sleepRequested=false;
 Serial.feed("Z\\n");readCommands();assert(sleepRequested&&!manualSleepRequested);sleepRequested=false;
 uart.feed("Z");readCommands();assert(bleLength==1);
 Bluefruit.online=false;readCommands();assert(bleLength==0);
 Bluefruit.online=true;bleGeneration++;readCommands();uart.feed("?\\n");readCommands();assert(!sleepRequested&&identities==1);
 Serial.feed("Z");readCommands();Serial.online=false;readCommands();Serial.online=true;
 Serial.feed("?\\n");readCommands();assert(!sleepRequested&&identities==2);
 uart.feed(std::string(112,'x')+"Z\\r\\nH\\n");readCommands();assert(!sleepRequested&&session==BLE_LINK);
 }`);
});

test('key deletion is acknowledged only when persistent storage confirms absence',()=>{
 const keyBranch=blockAt("if (line[0] == 'K')");
 run(`
 enum Transport:uint8_t{NONE,USB_LINK,BLE_LINK};bool updateFsReady=true,updateKeyPresent=true,nonceValid=true;
 uint8_t updateKey[WAND_UPDATE_KEY_BYTES]={1};const char* UPDATE_KEY_FILE="key";std::string reply;
 struct FS{bool present=true,fail=false;bool exists(const char*){return present;}
 bool remove(const char*){if(fail)return false;present=false;return true;}}InternalFS;
 void sendUpdate(Transport,const char*s){reply=s;}
 bool writeFile(const char*,const uint8_t*,size_t){return false;}
 bool readFile(const char*,uint8_t*,size_t){return false;}
 void removeKey(const char*line,uint8_t length,Transport from){${keyBranch}}
 int main(){
 InternalFS.fail=true;removeKey("KX",2,USB_LINK);assert(reply=="NO storage"&&updateKeyPresent&&updateKey[0]==1);
 InternalFS.fail=false;removeKey("KX",2,USB_LINK);assert(reply=="KEY removed"&&!updateKeyPresent&&!InternalFS.present);
 reply="";removeKey("KX",2,USB_LINK);assert(reply=="KEY removed");
 updateFsReady=false;removeKey("KX",2,USB_LINK);assert(reply=="NO storage");
 }`);
});

test('USB recovery drive entry uses UF2 mode and refuses Bluetooth or an unprovisioned board',()=>{
 const branch=blockAt('if (length == 3 && memcmp(line, "UF2", 3) == 0)');
 run(`
 enum Transport:uint8_t{NONE,USB_LINK,BLE_LINK};bool updateKeyPresent=true;
 int entries=0;std::string reply;
 void enterUf2Dfu(){entries++;}void sendUpdate(Transport,const char* text){reply=text;}
 void command(const char* line,uint8_t length,Transport from){${branch}}
 int main(){
 command("UF2",3,BLE_LINK);assert(entries==0 && reply=="NO transport");
 updateKeyPresent=false;command("UF2",3,USB_LINK);assert(entries==0 && reply=="NO no-key");
 updateKeyPresent=true;command("UF2",3,USB_LINK);assert(entries==1);
 command("UF2x",4,USB_LINK);assert(entries==1);
 }`);
});

test('offline standby flashes twice, and a button cancels its pending sleep',()=>{
 const start=firmware.lastIndexOf('  observeUSBPower(now);');assert(start>=0);
 const end=firmware.indexOf('powerOff();',start)+'powerOff();'.length;
 const policy=firmware.slice(start,end);
 run(`
 enum Transport:uint8_t{NONE,USB_LINK,BLE_LINK};Transport session=NONE;
 uint32_t offlineSince=0,chordAt=0,loadingSince=0,verifySince=0,notReadySince=0;
 constexpr uint32_t OFFLINE_DARK_MS=60000,OFFLINE_SLEEP_MS=300000;
 bool stateDirty=false,localDark=false,bootSweep=false,loadingBlink=false,verifyBlink=false,sleepRequested=false;
 bool probesDirty=false; // Firmware 14: a new host session also owes an R58 input report.
 uint8_t chordPhase=0,mask=0;int sleeps=0;WandRgb shown={0,0,0};
 bool learning=false;uint8_t physicalButtonMask(){return mask;}bool anyPhysical(){return mask!=0;}
 void setLight(uint8_t r,uint8_t g,uint8_t b){shown={r,g,b};}void powerOff(){sleeps++;}
 uint32_t powerCheckedAt=0;
 constexpr uint32_t POWER_USBREGSTATUS_VBUSDETECT_Msk=1,NRF_SUCCESS=0;
 bool manualSleepRequested=false,usbPowered=false,reportPower=true,bleReady=true,allow=true;
 struct Power{uint32_t USBREGSTATUS=0;} fake;auto NRF_POWER=&fake;
 uint32_t sd_power_usbregstatus_get(uint32_t *value){*value=fake.USBREGSTATUS;return 0;}
 std::string received;
 bool writeTo(Transport from,const char *line,int count){
   assert(from==session&&from!=NONE);if(allow)received.assign(line,count);return allow;
 }
 ${blockAt('static bool hasUSBPower()')}
 ${blockAt('static void observeUSBPower(')}
 void tick(uint32_t now){${policy}}
 int main(){
 bootSweep=true;tick(0);assert(shown.r==255&&shown.g==0&&shown.b==0);
 tick(255);assert(shown.r==0&&shown.g==255&&shown.b==0);
 tick(480);assert(shown.r==0&&shown.g==0&&shown.b==255);
 tick(WAND_BOOT_SWEEP_MS);assert(!bootSweep&&shown.r&&shown.g&&shown.b);
 tick(WAND_BOOT_SWEEP_MS+275);assert(!shown.r&&!shown.g&&!shown.b);
 tick(60000);assert(localDark&&sleeps==0);
 tick(300000);assert(chordPhase==2&&shown.r==255&&sleeps==0);
 tick(300100);assert(shown.r==0);tick(300200);assert(shown.r==255);
 tick(300300);assert(shown.r==0);tick(300400);assert(sleeps==1);
 sleeps=0;chordPhase=0;offlineSince=0;tick(300000);mask=1;stateDirty=true;
 tick(300100);assert(chordPhase==0&&sleeps==0&&offlineSince==300100);
 mask=0;tick(300500);assert(sleeps==0);
 // A full cell and no serial monitor. No warning, light or radio loss.
 fake.USBREGSTATUS=1;tick(600100);tick(900000);assert(!sleeps&&!chordPhase&&localDark);
 fake.USBREGSTATUS=2;tick(901000);assert(offlineSince==901000);
 tick(1200999);assert(!chordPhase);tick(1201000);assert(chordPhase==2);
 fake.USBREGSTATUS=1;tick(1201399);tick(1201400);assert(!chordPhase&&!sleeps&&!shown.r);
 // The state must be sent over both links, even with a busy output queue.
 for(auto link:{USB_LINK,BLE_LINK}){
  session=link;reportPower=true;allow=false;tick(1300000);assert(reportPower);
  allow=true;tick(1300001);assert(!reportPower&&received=="\\nEvbus 1\\n");
  sleepRequested=true;tick(1300010);assert(!sleepRequested&&!sleeps);
  fake.USBREGSTATUS=0;tick(1300200);assert(received=="\\nEvbus 0\\n"&&!usbPowered&&!sleeps);
  sleepRequested=true;fake.USBREGSTATUS=1;tick(1300201);assert(!sleepRequested&&!sleeps);
  manualSleepRequested=sleepRequested=true;mask=1;tick(1300202);assert(sleeps==0);
  mask=0;tick(1300203);assert(sleeps==1);sleeps=0;manualSleepRequested=sleepRequested=false;
 }
 // Manual offline chord stays available on USB. Detached automatic standby still works.
 session=NONE;mask=13;tick(1400000);tick(1400450);assert(chordPhase==1&&!sleeps);
 mask=0;tick(1400451);assert(sleeps==1);sleeps=0;chordPhase=0;
 bleReady=false;fake.USBREGSTATUS=0;tick(1400600);assert(!usbPowered);
 session=BLE_LINK;sleepRequested=true;tick(1400601);assert(sleeps==1);
 }`);
});

test('SHA-256 and HMAC-SHA256 match the published vectors and Node crypto',()=>{
 const long='a'.repeat(1000),key131=Buffer.alloc(131,0xaa);
 const cases=[
  ['',createHash('sha256').update('').digest('hex')],
  ['abc','ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'],
  ['abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq','248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1'],
  [long,createHash('sha256').update(long).digest('hex')],
 ];
 const hmacs=[
  // RFC 4231 test cases 1, 2 and 6 (key longer than the block).
  [Buffer.alloc(20,0x0b),Buffer.from('Hi There'),'b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7'],
  [Buffer.from('Jefe'),Buffer.from('what do ya want for nothing?'),'5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843'],
  [key131,Buffer.from('Test Using Larger Than Block-Size Key - Hash Key First'),'60e431591ee0b67f0d8a26aacbf5b77f8e0bc6213728c5140546040f0ee37f54'],
 ];
 const out=run(`int main(){
  const char *inputs[]={${cases.map(([m])=>JSON.stringify(m)).join(',')}};
  for(const char *m:inputs){WandSha256 s;wandShaInit(s);wandShaUpdate(s,(const uint8_t*)m,strlen(m));uint8_t d[32];wandShaFinal(s,d);char h[65];wandHexEncode(d,32,h);printf("%s\\n",h);}
  ${hmacs.map(([k,m])=>`{const uint8_t k[]={${[...k].join(',')}};const uint8_t m[]={${[...m].join(',')}};uint8_t d[32];wandHmacSha256(k,sizeof(k),m,sizeof(m),d);char h[65];wandHexEncode(d,32,h);printf("%s\\n",h);}`).join('\n')}
 }`).trim().split('\n');
 assert.deepEqual(out,[...cases.map(([,d])=>d),...hmacs.map(([,,d])=>d)]);
});

test('only a fresh, keyed authorization for the exact image hands over, and only forward',()=>{
 const key=Buffer.from('000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f','hex');
 const board='1a2b3c4d5e6f7081',nonce='00112233445566778899aabbccddeeff';
 const tag=(version,size,crc,k=key,n=nonce)=>createHmac('sha256',k).update(`wand-sense-update-1|${board}|${n}|${version}|${size}|${crc.toString(16).padStart(4,'0')}`).digest('hex');
 const good=tag(7,132472,0x3849),wrongKey=tag(7,132472,0x3849,Buffer.alloc(32,9)),oldNonce=tag(7,132472,0x3849,key,'ff'.repeat(16));
 const line=(v,s,c,t)=>`UA${v},${s},${c.toString(16).padStart(4,'0')},${t}`;
 run(`static WandUpdateRefusal check(const char *line,uint32_t now=5000,uint32_t mv=3900,bool charging=false,bool held=false,bool key=true,bool ble=true,bool nonce=true,uint32_t version=6,uint32_t limit=397312){
  WandUpdateRequest r; if(!wandParseUpdateRequest(line,strlen(line),r)) return WAND_UPDATE_BOOTLOADER; // marker: parse failure
  uint8_t k[32]; wandHexDecode("${key.toString('hex')}",64,k,32);
  WandUpdateContext c={key,k,ble,nonce,"${nonce}",1000,now,"${board}",version,limit,uint16_t(mv),charging,held};
  return wandAuthorizeUpdate(r,c);
 }
 int main(){
  const char *ok="${line(7,132472,0x3849,good)}";
  assert(check(ok)==WAND_UPDATE_OK);
  // Authentication: wrong key, another nonce, and any changed image field.
  assert(check("${line(7,132472,0x3849,wrongKey)}")==WAND_UPDATE_AUTH);
  assert(check("${line(7,132472,0x3849,oldNonce)}")==WAND_UPDATE_AUTH);
  assert(check("${line(8,132472,0x3849,good)}")==WAND_UPDATE_AUTH);
  assert(check("${line(7,132473,0x3849,good)}")==WAND_UPDATE_AUTH);
  assert(check("${line(7,132472,0x3848,good)}")==WAND_UPDATE_AUTH);
  // No key, Bluetooth only, single-use and 30 s nonces.
  assert(check(ok,5000,3900,false,false,false)==WAND_UPDATE_NO_KEY);
  assert(check(ok,5000,3900,false,false,true,false)==WAND_UPDATE_TRANSPORT);
  assert(check(ok,5000,3900,false,false,true,true,false)==WAND_UPDATE_NONCE);
  assert(check(ok,1000+WAND_UPDATE_NONCE_MS)==WAND_UPDATE_NONCE);
  assert(check(ok,999)==WAND_UPDATE_OK); // a timestamp one tick newer than the nonce is not "49 days"
  // Authenticated but unsafe: versions only move forward; size within the conservative application-size cap.
  assert(check(ok,5000,3900,false,false,true,true,true,7)==WAND_UPDATE_VERSION);
  assert(check(ok,5000,3900,false,false,true,true,true,6,0)==WAND_UPDATE_BOOTLOADER);
  assert(check(ok,5000,3900,false,false,true,true,true,6,132471)==WAND_UPDATE_SIZE);
  assert(check(ok,5000,3599)==WAND_UPDATE_BATTERY);
  assert(check(ok,5000,3599,true)==WAND_UPDATE_OK); // low but charging
  assert(check(ok,5000,3900,false,true)==WAND_UPDATE_BUSY);
  // Authentication precedes image checks: a stranger learns nothing about version or battery.
  assert(check("${line(5,999999,0,wrongKey)}",5000,100)==WAND_UPDATE_AUTH);
  // Malformed lines never parse.
  WandUpdateRequest r;
  for(const char *bad:{"UA","UA7","UA7,1,38499,${good}","UA7,1,3849,${good.slice(2)}","UA-7,1,3849,${good}","UA99999999999,1,3849,${good}","UB7,1,3849,${good}","UA7,1,38g9,${good}"}) assert(!wandParseUpdateRequest(bad,strlen(bad),r));
  // The bootloader layout: s140 7.3.0 code starts at 0x27000, bootloader at 0xF4000, 40 KB reserved.
  assert(wandBankedLimit(0x27000,0xF4000,10*4096)==397312);
  assert(wandBankedLimit(0x27000,0x27000,0)==0 && wandBankedLimit(0xF4000,0x27000,0)==0);
  char t[16]; wandBootloaderText(0x000602,t); assert(strcmp(t,"0.6.2")==0);
  // Post-update result.
  assert(wandUpdateResult(false,7,7)==WAND_UPDATE_RESULT_NONE);
  assert(wandUpdateResult(true,7,7)==WAND_UPDATE_RESULT_INSTALLED);
  assert(wandUpdateResult(true,7,6)==WAND_UPDATE_RESULT_NOT_INSTALLED);
 }`);
});

test('firmware lights stay in their own colour families and stop like every board-owned light',()=>{
 run(`static bool same(WandRgb a,WandRgb b){return a.r==b.r&&a.g==b.g&&a.b==b.b;}
 int main(){
  const WandRgb host[]={{0,255,0},{255,0,0},{0,0,255},{0,255,255}},orange={255,80,0},white={255,255,255};
  for(const WandRgb &c:host){assert(!same(c,WAND_FIRMWARE_MAGENTA));}
  assert(!same(WAND_FIRMWARE_MAGENTA,orange)&&!same(WAND_FIRMWARE_MAGENTA,white));
  // Handoff: three fast flashes, 600 ms in all.
  assert(WAND_HANDOFF_STEPS*WAND_HANDOFF_STEP_MS==600);
  for(uint8_t i=0;i<WAND_HANDOFF_STEPS;++i) assert(same(wandHandoffColour(i),i%2?WAND_LIGHT_DARK:WAND_FIRMWARE_MAGENTA));
  // Verification: slower than every other board-owned animation, and wraps with millis().
  assert(WAND_VERIFY_BLINK_MS>WAND_LOADING_BLINK_MS&&WAND_VERIFY_BLINK_MS>WAND_HANDOFF_STEP_MS);
  const uint32_t since=0xfffffe00U;
  for(uint32_t ms=0;ms<3000;ms+=50) assert(same(wandVerifyColour(since+ms,since),(ms/500)%2?WAND_LIGHT_DARK:WAND_FIRMWARE_MAGENTA));
  // A shorter gap between each successive colour, including across clock wrap.
  const WandRgb hue[]={{255,0,0},{0,255,0},{0,0,255}};
  const uint32_t edges[]={0,255,480,670,830,960,WAND_BOOT_SWEEP_MS};
  for(unsigned i=0;i<6;++i) {
    assert(same(wandBootColour(since+edges[i],since),hue[i%3]));
    if(i) assert(edges[i+1]-edges[i]<edges[i]-edges[i-1]);
  }
  WandRgb previous = hue[0];
  for(uint32_t ms=0;ms<=WAND_BOOT_SWEEP_MS;++ms) {
    WandRgb frame = wandBootColour(since+ms,since);
    assert(frame.r||frame.g||frame.b);
    assert(abs(int(frame.r)-previous.r)<=5 && abs(int(frame.g)-previous.g)<=5 && abs(int(frame.b)-previous.b)<=5);
    previous=frame;
  }
  assert(same(previous,white) && same(wandBootColour(since+12000,since),white));
  // White means not ready, distinct from the shorter two-flash sleep cue.
  assert(WAND_NOT_READY_PHASE_MS==275);
  for(uint32_t ms=0;ms<=60000;++ms) assert(same(wandNotReadyColour(since+ms,since),(ms/275)%2?WAND_LIGHT_DARK:WAND_NOT_READY_WHITE));
  assert(same(wandNotReadyColour(1000,1001),WAND_NOT_READY_WHITE));
 }`);
 const loop=firmware.slice(firmware.indexOf('void loop()'));
 assert.match(firmware,/session = from;[^\n]*loadingBlink = false; verifyBlink = false;/,'a host session ends the verification light');
 assert.match(loop,/chordPhase = 1; chordAt = now; loadingBlink = false; verifyBlink = false;/);
 assert.match(loop,/localDark = true; loadingBlink = false; verifyBlink = false; setLight\(0, 0, 0\);/);
 assert(loop.indexOf('OFFLINE_DARK_MS')<loop.indexOf('else if (verifyBlink)'),'the offline dark still wins');
 assert(loop.indexOf('else if (loadingBlink)')<loop.indexOf('else if (!localDark)'),'installation colours take priority over ordinary not-ready pulses');
 assert.match(firmware,/bootSweep = !wokeFromOff && !verifyBlink/);
 assert.match(firmware,/bootSweep = false;\s*if \(learning\) restoreWiring\(\);\s*mapDirty=true;\s*reportPower = true; sleepRequested = manualSleepRequested = false;\s*session = from;/);
 assert.match(firmware,/bootSweep = false;\s*loadingBlink = restarting;/);
 assert(loop.indexOf('else if (loadingBlink)')<loop.indexOf('else if (bootSweep && !localDark)'));
 assert.match(loop,/wandNotReadyColour\(now, notReadySince\)/);
});

test('the flexible loom reports eleven real inputs with active-high click and touch',()=>{
 const inputs=firmware.slice(firmware.indexOf('// BEGIN GENERATED SENSE WIRING'),firmware.indexOf('static void wakeLoop()'));
 const report=blockAt('static void sendProbes(');
 run(`
 enum{D0=0,D1=1,D2=2,D3=3,D4=4,D5=5,D6=6,D7=7,D8=8,D9=9,D10=10,LOW=0,HIGH=1,INPUT_PULLUP=1,INPUT_PULLDOWN=2};
 int levels[11]={},modes[11]={};
 void pinMode(int pin,int mode){modes[pin]=mode;}
 int digitalRead(int pin){return levels[pin];}
 const uint32_t DEBOUNCE_MS=10;
 bool sleepRequested=false,stateDirty=false;uint8_t chordPhase=0;
 void disconnectContact(uint8_t p){modes[p]=0;}
 ${inputs}
 enum Transport{NONE,USB_LINK,BLE_LINK};Transport session=USB_LINK;
 void *outbound=nullptr;int uxQueueSpacesAvailable(void*){return 4;}
 std::string sent;
 bool writeTo(Transport,const char* text,int n){sent.assign(text,n);return true;}
 ${report}
 int main(){
  for(auto &level:levels)level=HIGH;
  levels[D2]=LOW;levels[D0]=LOW;
  assert(!savedWiring.configured());assert(wiring.parse("209768",6));beginProbes(0);mapDirty=stateDirty=false;
  assert(buttons[0].pin==D2&&buttons[1].pin==D6&&buttons[2].pin==D9);
  assert(!anyPhysical()&&buttonMask()==0);
  for(int pin:{D2,D6,D7,D8,D9})assert(modes[pin]==INPUT_PULLUP);
  assert(modes[D0]==INPUT_PULLDOWN);
  for(int i=1;i<=10;i++)assert(modes[i]==INPUT_PULLUP);
  assert(sizeof(probes)/sizeof(probes[0])==11);
  for(int pin:{D9,D7}) {
    levels[pin]=LOW;
    for(uint32_t now:{20,30}) {for(auto &b:buttons)b.update(now+(pin==D7?40:0));for(auto &p:probes)p.update(now+(pin==D7?40:0));}
    assert(buttonMask()==(pin==D9?4:0)&&anyPhysical());
    levels[pin]=HIGH;
    for(uint32_t now:{35,45}) {for(auto &b:buttons)b.update(now+(pin==D7?40:0));for(auto &p:probes)p.update(now+(pin==D7?40:0));}
    assert(!anyPhysical()&&buttonMask()==0);
  }
  levels[D2]=HIGH;
  for(uint32_t now:{100,110}){for(auto &button:buttons)button.update(now);for(auto &probe:probes)probe.update(now);}
  assert(buttonMask()==1&&anyPhysical()&&probes[2].level==HIGH&&buttons[0].presses==1);
  levels[D2]=LOW;
  for(uint32_t now:{200,210}){for(auto &button:buttons)button.update(now);for(auto &probe:probes)probe.update(now);}
  assert(buttonMask()==0&&!anyPhysical()&&probes[2].changes==2);
  levels[D0]=HIGH;
  for(uint32_t now:{211,221})for(auto &p:probes)p.update(now);
  levels[D0]=LOW;for(auto &p:probes)p.update(223);
  probesDirty=true;sendProbes(250);
  assert(sent.find(" D0=1:1 ")!=std::string::npos&&sent.find(" t0=211\\n")!=std::string::npos);
  for(auto &probe:probes)probe.changes=probe.edgeAt=UINT32_MAX;
  probesDirty=true;sendProbes(300);
  for(const char *pin:{"D0","D6","D7","D8","D9","D2"})assert(sent.find(std::string(" ")+pin+"=")!=std::string::npos);
  assert(sent.find(" D2=0:4294967295")!=std::string::npos&&sent.find(" D10=1:4294967295")!=std::string::npos);
  assert(sent.size()==196&&sent.back()=='\\n'&&!probesDirty);
  // Eno describes the inversion for raw diagnostics. The stable protocol
  // remains down=1 for both click and hold, with no fake D2 reports.
  wiring.pins[0]=matePin=D4;retiredPin=D2;levels[D4]=HIGH;
  beginProbes(400);mapDirty=false;sendProbes(450);
  assert(sent.find(" D2=")==std::string::npos&&sent.find(" D4=0:0 ")!=std::string::npos);
  levels[D4]=LOW;probes[D4].update(460);probesDirty=probes[D4].update(470);
  sendProbes(490);assert(sent.find(" D4=1:1 ")!=std::string::npos);
  levels[D4]=HIGH;probes[D4].update(500);probesDirty=probes[D4].update(510);
  sendProbes(540);assert(sent.find(" D4=0:2 ")!=std::string::npos);
  auto measure=[](uint32_t t){
    beginRestSample(t);
    if(watchingRest) assert(modes[D2]==INPUT_PULLUP);
    for(auto &b:buttons)b.update(t);
    for(auto &p:probes)if(p.pin!=retiredPin&&p.update(t))probesDirty=true;
    finishRestSample(t);
    assert(modes[D2]==0);sendProbes(t);
  };
  // Exercise all four combinations. A broken lead, two open contacts or
  // unequal edges cannot be manufactured by inverting the active one.
  levels[D2]=LOW;watchRest(600);measure(600);
  assert(sent.find(" D2=0:0 ")!=std::string::npos&&sent.find(" D4=0:2 ")!=std::string::npos);
  levels[D2]=HIGH;measure(620);measure(630);
  assert(sent.find(" D2=1:1 ")!=std::string::npos&&!buttonMask()&&!anyPhysical());
  levels[D4]=LOW;measure(669);measure(680);
  assert(sent.find(" D2=1:1 ")!=std::string::npos&&sent.find(" D4=1:3 ")!=std::string::npos&&buttonMask()==1);
  levels[D2]=LOW;measure(719);measure(730);
  assert(sent.find(" D2=0:2 ")!=std::string::npos&&buttonMask()==1&&buttons[0].presses==1);
  watchRest(800);measure(3799);assert(restSampled);
  measure(3800);assert(!watchingRest&&!restSampled&&sent.find(" D2=")==std::string::npos);
  watchRest(3900);measure(3900);stopRestProbe();measure(3950);
  assert(sent.find(" D2=")==std::string::npos&&!watchingRest);
  retiredPin=WandWiring::none;watchRest(4100);assert(!watchingRest);
 }`);
});

test('a short click on any fitted switch wakes without inventing a wire action',()=>{
 const inputs=firmware.slice(firmware.indexOf('// BEGIN GENERATED SENSE WIRING'),firmware.indexOf('static void wakeLoop()'));
 const sample=firmware.slice(firmware.indexOf('  bool buttonChanged = false;'),firmware.indexOf('  usbOutput.drain(Serial); // Also'));
 const off=blockAt('static void powerOff()');
 assert(off.indexOf('armWakePins();')>0 && off.indexOf('armWakePins();')<off.indexOf('delay(20)'));
 assert.match(off,/delay\(20\)[\s\S]*if \(pressedDuringShutdown\(\) \|\| \(!manual && hasUSBPower\(\)\)\) NVIC_SystemReset\(\);\s*sd_power_system_off\(\)/);
 const map=JSON.parse(readFileSync(new URL('../hardware/xiao-wand-dashboard/replacement-keys.json',import.meta.url)));
 const keys=[map.directWired.mouse,...Object.values(map.twoKeyGrip.positions)];
 run(`
 enum{D0=0,D1=1,D2=2,D3=3,D4=4,D5=5,D6=6,D7=7,D8=8,D9=9,D10=10,LOW=0,HIGH=1,INPUT_PULLUP=1,INPUT_PULLDOWN=2};
 int levels[11]={},modes[11]={};
 void pinMode(int pin,int mode){modes[pin]=mode;}
 int digitalRead(int pin){return levels[pin];}
 const uint32_t DEBOUNCE_MS=10;
 bool sleepRequested=false,stateDirty=false;uint8_t chordPhase=0;
 void disconnectContact(uint8_t p){modes[p]=0;}
 ${inputs}
 const uint32_t g_ADigitalPinMap[]={24,3,11,5,6,7,39,40,41,42,43};
 bool armed[64]={},latch[64]={};
 enum{NRF_GPIO_PIN_PULLUP=1,NRF_GPIO_PIN_SENSE_LOW=2,NRF_GPIO_PIN_SENSE_HIGH=3};
 void nrf_gpio_cfg_default(unsigned p){armed[p]=false;}
 void nrf_gpio_pin_latch_clear(unsigned p){latch[p]=false;}
 bool nrf_gpio_pin_latch_get(unsigned p){return latch[p];}
 void nrf_gpio_cfg_sense_input(unsigned p,int pull,int sense){
   assert(pull==NRF_GPIO_PIN_PULLUP&&sense==(p==g_ADigitalPinMap[D2]?NRF_GPIO_PIN_SENSE_HIGH:NRF_GPIO_PIN_SENSE_LOW));armed[p]=true;
 }
 ${blockAt('static void armWakePins()')}
 ${blockAt('static bool pressedDuringShutdown()')}
 enum Transport{NONE,BLE_LINK};Transport session=NONE;
 int cleared=0;
 void clearMerged(){cleared++;}
 void refreshLight(uint32_t){}
 WandButtonLightFeedback buttonLightFeedback;
 void tick(uint32_t now){${sample}}
 int main(){
  for(auto &v:levels)v=HIGH;
  levels[D2]=LOW;levels[D0]=LOW;
  assert(!savedWiring.configured());assert(wiring.parse("209768",6));beginProbes(0);
  assert(lastProbeReportAt==0);
  for(int pin:{${keys.join(',')}}){
   session=NONE;stateDirty=false;cleared=0;
   latch[g_ADigitalPinMap[pin]]=true;armWakePins();
   assert(!pressedDuringShutdown()&&armed[g_ADigitalPinMap[pin]]);
   assert(!armed[g_ADigitalPinMap[D4]]&&!armed[g_ADigitalPinMap[D0]]);
   latch[g_ADigitalPinMap[pin]]=true;
   assert(pressedDuringShutdown()); // Key already up during final radio shutdown.
   levels[pin]=pin==D2?HIGH:LOW;tick(100);assert(anyPhysical()&&!stateDirty);
   tick(110);assert(stateDirty&&physicalButtonMask()!=0);
   levels[pin]=pin==D2?LOW:HIGH;tick(120);tick(130);
   assert(!anyPhysical()&&!physicalButtonMask()&&!buttonMask());
   // Awake: the two right keys never enter the wire channels, discard
   // motion, or change the three-key shutdown chord.
   session=BLE_LINK;stateDirty=false;cleared=0;
   levels[pin]=pin==D2?HIGH:LOW;tick(200);tick(210);
   if(pin==D7||pin==D8)assert(!buttonMask()&&!stateDirty&&!cleared);
   else assert(buttonMask()&&stateDirty&&cleared==1);
   // Boot held, then release: never produces a wire tap or press count.
   for(auto &b:buttons)b.begin(220);beginProbes(220);
   assert(!buttonMask());levels[pin]=pin==D2?LOW:HIGH;tick(225);tick(235);
   for(auto &b:buttons)assert(!b.down()&&!b.presses);
  }
  session=NONE;stateDirty=false;
  levels[D4]=LOW;levels[D0]=HIGH;tick(300);tick(320);
  assert(!anyPhysical()&&!stateDirty&&!physicalButtonMask());
  levels[D6]=LOW;tick(330);levels[D6]=HIGH;tick(335);tick(345);
  assert(!anyPhysical()&&!stateDirty&&!physicalButtonMask());
  // The original grip's second centre contact closes to ground. No changes
  // on the disconnected input can affect wake, drag or the sleep interlock.
  for(auto &v:levels)v=HIGH;
  levels[D0]=levels[D2]=LOW;
  wiring.pins[0]=matePin=D4;retiredPin=D2;beginProbes(400);
  assert(modes[D2]==0&&!anyPhysical());
  for(int pin:{D4,D6,D7,D8,D9}) {
    armWakePins();assert(armed[g_ADigitalPinMap[pin]]&&!armed[g_ADigitalPinMap[D2]]);
    latch[g_ADigitalPinMap[pin]]=true;assert(pressedDuringShutdown());
  }
  armWakePins();latch[g_ADigitalPinMap[D2]]=true;assert(!pressedDuringShutdown());
  levels[D2]=HIGH;tick(402);tick(417);assert(!buttonMask()&&!anyPhysical());
  levels[D4]=LOW;tick(420);tick(429);assert(!buttonMask()&&anyPhysical());
  tick(430);tick(1300);assert(buttonMask()==1&&buttons[0].presses==1);
  levels[D4]=HIGH;tick(1301);tick(1311);assert(!buttonMask()&&!anyPhysical());
  for(int i=0;i<12;i++){
    auto t=1400+i*50;levels[D4]=LOW;tick(t);tick(t+11);assert(buttonMask()==1);
    levels[D4]=HIGH;tick(t+20);tick(t+31);assert(!buttonMask());
  }
  assert(buttons[0].presses==13);
  levels[D4]=LOW;beginProbes(2200);tick(2250);assert(!buttonMask()&&anyPhysical());
  levels[D4]=HIGH;tick(2260);tick(2280);assert(!buttonMask()&&!anyPhysical()&&!buttons[0].presses);
 }`);
});


test('update replies never send a truncated line length to the transport',()=>{
 run(`
 enum Transport {BLE_LINK};
 std::string sent;
 void writeTo(Transport,const char *text,int n){sent.assign(text,n);}
 ${blockAt('static void sendUpdate(')}
 int main(){
   sendUpdate(BLE_LINK,"V ok");assert(sent=="\\nU V ok\\n");
   sent.clear();sendUpdate(BLE_LINK,std::string(92,'x').c_str());assert(sent.empty());
   sendUpdate(BLE_LINK,std::string(91,'x').c_str());assert(sent.size()==95);
 }`);
});

test('the firmware exposes no open updater and keeps the key off Bluetooth',()=>{
 assert.doesNotMatch(firmware,/^\s*BLEDfu\s+\w+\s*;|\.begin\(\);?\s*\/\/\s*dfu|bledfu\.begin|addService\(bledfu\)/m,'no open DFU control point is declared or started');
 assert.match(firmware,/static const char FIRMWARE\[\] = "wand-sense-33";\nstatic const uint32_t FIRMWARE_NUMBER = 33;/);
 const number=firmware.match(/static const uint32_t FIRMWARE_NUMBER = (\d+);/)[1];
 assert.equal(firmware.match(/static const char FIRMWARE\[\] = "wand-sense-(\d+)";/)[1],number,'the name and number agree');
 assert.match(firmware,new RegExp(`static const char WAND_IMAGE_MARKER\\[\\] = "WANDIMG1;xiao-nrf52840-sense;${number}";`),'the image marker carries the same number');
 assert.match(firmware,/\(void\)\*\(volatile const char \*\)WAND_IMAGE_MARKER;/,'the marker stays in the linked image');
 assert.match(firmware,/if \(c == 'U' \|\| c == 'K'\) \{ if \(session == from\) updateCommand\(line, length, from\); return; \}/,'only the current host session');
 const update=firmware.slice(firmware.indexOf('static void updateCommand('),firmware.indexOf('static int hexValue('));
 assert.match(update,/if \(line\[0\] == 'K'\) \{\n    if \(from != USB_LINK\) \{ sendUpdate\(from, "NO transport"\); return; \}/);
 assert.match(update,/nonceValid = false; \/\/ Single use, success or not\.\n  if \(result != WAND_UPDATE_OK\)/);
 assert(update.indexOf('wandAuthorizeUpdate(')<update.indexOf('enterUpdater('),'authorize before any handoff');
 assert.match(firmware,/static void endSession\(bool restarting\) \{\n  if \(session == NONE\) return;\n  stopRestProbe\(\);\n  if \(learning\) restoreWiring\(\);\n  nonceValid = false;/);
 assert.match(firmware,/char usbLine\[112\], bleLine\[112\];/);
 // The extracted handoff keeps the library's exact peer-data layout and magic.
 const handoff=firmware.slice(firmware.indexOf('static const char *enterUpdater('),firmware.indexOf('static void updateCommand('));
 for(const part of ['(peer_data_t *)(0x20007F80UL)','offsetof(peer_data_t, crc16) == 60','sd_power_gpregret_set(0, 0xB1)','sd_softdevice_disable()','bootloader_util_app_start(NRF_UICR->NRFFW[0])','writeFile(UPDATE_PENDING_FILE'])
  assert(handoff.includes(part),part);
 // Identity reports what the receiver needs for a fail-closed preflight.
 for(const field of ['firmwareNumber','bootloader','softDevice','codeStart','bootloaderStart','updater','updateKey','update'])
  assert.match(firmware,new RegExp(`\\\\"${field}\\\\":`),field);
});


test('USB identity finishes across a 256-byte FIFO without interleaved or replayed sensor frames',()=>{
 const identity='\nI'+JSON.stringify({protocol:'wand-sense-1',firmware:'wand-sense-6',id:'1a2b3c4d5e6f7081',imu:true,gyroDpsPerLsb:0.0175,accelGPerLsb:0.000122,odr:104,merge:true,wake:false,firmwareNumber:6,bootloader:'0.6.2',softDevice:291,codeStart:159744,bootloaderStart:999424,updater:1,updateKey:false,update:'not-installed',updateTarget:7})+'\n';
 assert(identity.length>256&&identity.length<=512);
 run(`struct FakeUSB {
  bool connected=true; size_t room=0; std::string wire;
  explicit operator bool() const { return connected; }
  int availableForWrite() const { return int(room); }
  size_t write(const uint8_t *p,size_t n) { assert(n<=room && n<=256); room-=n; wire.append((const char*)p,n); return n; }
 };
 int main(){
  FakeUSB port; WandUsbOutput output;
  const std::string identity=${JSON.stringify(identity)};
  const char *sensor="\\nS1,2,0,0,0,0,0,0,0,0,0,0,0\\n";
  assert(output.write(port,identity.data(),identity.size()));
  assert(!output.write(port,sensor,strlen(sensor))); // not queued behind identity
  port.room=256; output.drain(port); assert(port.wire.size()==256);
  assert(!output.write(port,sensor,strlen(sensor)));
  port.room=1; output.drain(port);
  port.room=256; output.drain(port); assert(port.wire==identity);
  port.room=0; assert(!output.write(port,sensor,strlen(sensor))); // sensor stays with the existing merge caller
  port.room=256; assert(output.write(port,sensor,strlen(sensor)));
  assert(port.wire==identity+sensor);
  // A USB disconnect drops the unfinished old control frame. Re-identifying
  // starts with the protocol newline and does not replay its old remainder.
  port.room=80; assert(output.write(port,identity.data(),identity.size()));
  port.connected=false; output.drain(port); assert(output.length==0);
  port.wire.clear(); port.connected=true; port.room=256;
  assert(output.write(port,identity.data(),identity.size()));
  while(output.length){port.room=64;output.drain(port);}
  assert(port.wire==identity);
  assert(!output.write(port,identity.data(),513));
 }`);
 assert.match(firmware,/usbOutput\.drain\(Serial\);/,'the main loop drains even without a session');
});

test('pending version is read back before GO and failed results clear only after a matching acknowledged erase',()=>{
 run(`int main(){
  uint8_t record[4]={}; bool writeOK=true,readOK=true,corrupt=false; int reads=0,go=0;
  auto write=[&](const uint8_t *p,size_t n){if(!writeOK)return false;memcpy(record,p,n);return true;};
  auto read=[&](uint8_t *p,size_t n){++reads;if(!readOK)return false;memcpy(p,record,n);if(corrupt)p[3]^=1;return true;};
  auto handoff=[&]{if(wandSaveUpdateRecord(7,write,read))++go;};
  writeOK=false;handoff();assert(go==0&&reads==0);
  writeOK=true;readOK=false;handoff();assert(go==0);
  readOK=true;corrupt=true;handoff();assert(go==0);
  corrupt=false;handoff();assert(go==1&&record[3]==7);
  assert(wandReviewedBootloader(0x000601) && wandReviewedBootloader(0x000602) && wandReviewedBootloader(0x000B00));
  for(uint32_t v:{0x000600U,0x000603U,0x000700U})assert(!wandReviewedBootloader(v));
  assert(wandAcknowledgeFailedResult("UR6,7",5,6,7,WAND_UPDATE_RESULT_NOT_INSTALLED));
  for(const char *line:{"UR6,8","UR7,7","UR6,7x","UR6","UV","UR6,4294967296"})assert(!wandAcknowledgeFailedResult(line,strlen(line),6,7,WAND_UPDATE_RESULT_NOT_INSTALLED));
  assert(!wandAcknowledgeFailedResult("UR6,7",5,6,7,WAND_UPDATE_RESULT_INSTALLED));
  bool exists=true;assert(!wandClearUpdateRecord([]{},[&]{return exists;}));
  assert(wandClearUpdateRecord([&]{exists=false;},[&]{return exists;}));
 }`);
 const handoff=firmware.slice(firmware.indexOf('static const char *enterUpdater('),firmware.indexOf('static void updateCommand('));
 assert(handoff.indexOf('wandSaveUpdateRecord(')<handoff.indexOf('"GO"'));
 assert(handoff.indexOf('"GO"')<handoff.indexOf('bootloader_util_app_start('));
 assert.match(handoff,/return "storage";/);
 assert.match(firmware,/uint8_t pending\[4\] = \{\};/);
 assert.match(firmware,/wandAcknowledgeFailedResult\(line, length, FIRMWARE_NUMBER, updateTarget, updateResult\)/);
 assert.match(firmware,/wandClearUpdateRecord\(/);
});

test('local button acknowledgement works without a host and preserves dark idle, colours and standby',()=>{
 run(`int main(){
  WandButtonLightFeedback f;
  const WandRgb dark={0,0,0},red={255,0,0},blue={0,0,89};
  assert(f.apply(dark,0).r==0);
  // Physical, debounced wake press counts even when its action is masked.
  assert(f.observe(1,100));
  assert(f.apply(dark,100).r>0);
  assert(f.apply(red,101).r==255 && f.apply(red,101).g==0);
  assert(f.apply(blue,101).b==89 && f.apply(blue,101).r==0);
  assert(!f.observe(1,200)); // held input never extends the acknowledgement
  assert(f.observe(0,260));
  assert(f.apply(dark,260).r==0); // normal dark idle restored
  assert(f.observe(2,300));assert(f.apply(dark,300).r>0);
  f.observe(0,310);assert(f.observe(4,320));
  assert(f.apply(dark,470).r>0); // later genuine press gets a fresh pulse
  f.observe(7,475);assert(f.apply(dark,475).r==0); // sleep-chord gaps stay dark
  f.observe(0,476);f.observe(1,480);f.cancel();assert(f.apply(dark,481).r==0);
  WandButtonLightFeedback wrapped;
  wrapped.observe(1,0xfffffff0U);
  assert(wrapped.apply(dark,30).r>0);
  assert(wrapped.observe(0,150));assert(wrapped.apply(dark,150).r==0);
 }`);
 const loop=firmware.slice(firmware.indexOf('void loop()'));
 assert(loop.indexOf('buttonLightFeedback.observe(physicalButtonMask(), now)')<loop.indexOf('readCommands();'), 'local feedback precedes host commands');
 assert.match(blockAt('static uint8_t physicalButtonMask()'),/buttons\[i\]\.pressed/);
 assert.match(firmware,/static void powerOff\(\)[\s\S]*?buttonLightFeedback.cancel\(\);\s*setLight\(0, 0, 0\)/);
});

test('every D0–D10 assignment round trips with an independent wake and release mask',()=>{
 run(`
 unsigned checked=0;
 void check(char *s,int i,unsigned used){
  if(i<6) {
   if(i>=4){s[i]='-';check(s,i+1,used);}
   for(int p=0;p<=10;p++)if(!(used&(1<<p))){s[i]=WandWiring::digit(p);check(s,i+1,used|(1<<p));}
   return;
  }
  WandWiring w;char encoded[7];
  assert(w.parse(s,6));w.encode(encoded);assert(!strcmp(s,encoded));
  unsigned idle=used&~(1<<w.pins[0])&~(1<<w.pins[1]);
  assert(w.released(idle));
  for(int p=0;p<=10;p++){
   bool assigned=used&(1<<p);
   assert(w.released(idle^(1<<p))!=assigned);
   assert(w.wakes(p)==(assigned&&p!=w.pins[1]));
  }
  ++checked;
 }
 int main(){
  char s[7]={};check(s,0,0);assert(checked==11*10*9*8*(1+2*7+7*6));
  WandWiring w;assert(!w.released(0)&&!w.configured());
  assert(w.parse("4a23--",6));
  for(auto bad:{"-12345","4a234-","4a23a-","4a23bb","4a23-","4a23---","------"}){
   assert(!w.parse(bad,strlen(bad)));w.encode(s);assert(!strcmp(s,"4a23--"));
  }
 }`);
});

test('the board learns only on weak inputs and confirms a saved layout across USB and Bluetooth',()=>{
 const inputs=firmware.slice(firmware.indexOf('// BEGIN GENERATED SENSE WIRING'),firmware.indexOf('static void wakeLoop()'));
 const setup=firmware.slice(firmware.indexOf('static const char wiringPath'),firmware.indexOf('// What macOS actually negotiated'));
 const nonce='00'.repeat(16),board='1234567890abcdef';
 const tag=createHmac('sha256',Buffer.alloc(32,1)).update('wand-map-1|'+board+'|'+nonce+'|24a7-1').digest('hex');
 run(`
 enum{D0=0,D1,D2,D3,D4,D5,D6,D7,D8,D9,D10,LOW=0,HIGH=1,INPUT_PULLUP=1,INPUT_PULLDOWN=2};
 enum Transport{NONE,USB_LINK,BLE_LINK};Transport session=USB_LINK;
 int levels[11]={},modes[11]={};
 void pinMode(int pin,int mode){assert(mode==1||mode==2);modes[pin]=mode;}
 int digitalRead(int pin){return levels[pin];}
 const uint32_t DEBOUNCE_MS=10;
 bool stateDirty=false,sleepRequested=false;uint8_t chordPhase=0;
 void disconnectContact(uint8_t p){modes[p]=0;}
 ${inputs}
 std::string stored,contact,temp,sent;bool fail=false;
 bool readFile(const char *path,uint8_t *data,size_t n){
  auto &src=strstr(path,".tmp")?temp:strstr(path,"click")?contact:stored;
  if(src.size()!=n)return false;memcpy(data,src.data(),n);return true;
 }
 bool writeFile(const char*,const uint8_t *data,size_t n){temp.assign((const char*)data,n);return true;}
 struct Files{bool rename(const char*,const char*path){if(fail)return false;(strstr(path,"click")?contact:stored)=temp;return true;}} InternalFS;
 bool writeTo(Transport,const char* text,int n){sent.assign(text,n);return true;}
 uint32_t clockMs=0;uint32_t millis(){return clockMs;}
 void clearMerged(){}void boardIdText(char *b){strcpy(b,"${board}");}
 bool updateKeyPresent=true;uint8_t updateKey[32];
 int sd_rand_application_vector_get(uint8_t *v,int n){memset(v,0,n);return 0;}
 const int NRF_SUCCESS=0;
 ${setup}
 void cmd(const char*s){wiringCommand(s,strlen(s),session);sendWiring();}
 void start(){
  cmd("WL");for(auto m:modes)assert(m==INPUT_PULLDOWN);
  assert(!wiring.configured()&&sent=="\\nEmap learn-\\n");
  cmd("WT4");for(unsigned i=0;i<11;i++)assert(modes[i]==(i==4?INPUT_PULLDOWN:INPUT_PULLUP));
 }
 int main(){
  assert(lastProbeReportAt==0);memset(updateKey,1,32);stored="invalid";loadWiring();assert(!wiring.configured());
  for(auto &l:levels)l=1;levels[2]=levels[4]=0;
  start();levels[10]=0;cmd("WS24a7--");assert(stored=="invalid");
  levels[10]=1;cmd("WS24a7--");assert(stored=="24a7--"&&!learning);
  cmd("WL");cmd("WR");assert(sent=="\\nEmap 24a7--\\n");
  start();fail=true;cmd("WS24a7-1");assert(stored=="24a7--"&&learning);
  fail=false;session=BLE_LINK;cmd("WS24a7-1");assert(learning);
  cmd("WC");clockMs=10001;cmd("WS24a7-1${tag}");assert(learning);
  cmd("WC");cmd("WS24a7-1${'00'.repeat(32)}");cmd("WS24a7-1${tag}");assert(learning);
  cmd("WC");cmd("WS24a7-1${tag}");assert(!learning&&stored=="24a7-1");
  savedWiring=WandWiring{};loadWiring();sendWiring();assert(sent=="\\nEmap 24a7-1\\n");
  assert(buttons[1].pin==255&&buttons[2].pin==10&&extraWakeBit(1)==16);
  levels[0]=0;for(auto &p:probes){p.update(2);p.update(20);}assert(!anyPhysical());
  // A spare contact is never inferred from an idle high signal, even
  // after a firmware update. Only this board and exact layout can opt in.
  stored="209768";levels[D4]=HIGH;loadWiring();
  cmd("WN2097684");assert(contact.empty()&&buttons[0].pin==D2);
  session=USB_LINK;
  for(auto bad:{"WN2097682","WN2097680","WN2097687","WN209768b","WN20976-4","WN20976844"}){
    cmd(bad);assert(contact.empty()&&buttons[0].pin==D2);
  }
  levels[D4]=0;cmd("WN2097684");assert(contact.empty());
  levels[D4]=1;levels[D2]=1;cmd("WN2097684");assert(contact.empty());levels[D2]=0;
  fail=true;cmd("WN2097684");assert(contact.empty());fail=false;
  cmd("WN2097684");assert(stored=="209768"&&contact.size()==8);
  assert(sent=="\\nEmap 409768\\nEno 4 2\\n"&&modes[D2]==0&&modes[D4]==INPUT_PULLUP);
  cmd("WL");assert(learning);cmd("WR");assert(buttons[0].pin==D4&&modes[D2]==0);
  matePin=retiredPin=WandWiring::none;loadWiring();
  assert(buttons[0].pin==D4&&modes[D2]==0&&!activeHigh(D4)&&!wakePin(D2));
  stored="2794--";loadWiring();assert(buttons[0].pin==D2&&activeHigh(D2)&&wakePin(D4));
  stored="209768";contact[7]^=1;loadWiring();assert(buttons[0].pin==D2);
  contact[7]^=1;loadWiring();assert(buttons[0].pin==D4);
  session=BLE_LINK;cmd("WN-");assert(buttons[0].pin==D4);
  session=USB_LINK;cmd("WN-");loadWiring();
  assert(activeHigh(D2)&&buttons[0].pin==D2&&modes[D2]==INPUT_PULLUP);

 }`);
});
