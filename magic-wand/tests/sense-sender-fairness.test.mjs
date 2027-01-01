// Runs the production sender turn with a full status queue, update replies and
// backpressure. No radio, board or timed sleeps are used. — GPT-6.1 Sol
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';

test('motion interleaves telemetry while queued touch, speech and update reports retain priority',()=>{
 const directory=mkdtempSync(join(tmpdir(),'wand-sender-fairness-'));
 try {
  const sketch=readFileSync(new URL('../device/sense/wand_sense/wand_sense.ino',import.meta.url),'utf8');
  const start=sketch.indexOf('static bool takeBluetoothStatus(Outbound &message) {');const turn=sketch.indexOf('static bool sendBluetoothTurn()');let end=sketch.indexOf('{',turn)+1,depth=1;
  while(depth){if(sketch[end]==='{')depth++;if(sketch[end]==='}')depth--;end++;}
  assert(start>=0 && turn>start);
  const priorityStart=sketch.indexOf('      message.beforeMotion =');
  const priority=sketch.slice(priorityStart,sketch.indexOf(';',priorityStart)+1);
  assert(priorityStart>=0);
  const periodicStart=sketch.indexOf('  if (wandElapsed(now, lastBatteryAt) >= 10000)');
  let periodicEnd=sketch.indexOf('{',periodicStart)+1,nesting=1;
  while(nesting){if(sketch[periodicEnd]==='{')nesting++;if(sketch[periodicEnd]==='}')nesting--;periodicEnd++;}
  assert(periodicStart>=0);
  writeFileSync(join(directory,'check.cpp'),String.raw`
#include <cassert>
#include <cstring>
#include <deque>
#include <string>
#include <vector>
#define taskENTER_CRITICAL() do {} while(0)
#define taskEXIT_CRITICAL() do {} while(0)
using Transport=int;
constexpr int NONE=0,BLE_LINK=1,pdTRUE=1;
Transport session=BLE_LINK;
struct {int count=1;} merged;
bool frameWanted=false,busy=false,keepMotion=false;
struct Outbound {unsigned length=0,connection=1,generation=7;bool beforeMotion=false;char text[32]={};};
unsigned controlsWaiting=0;
std::deque<Outbound> messages;
auto outbound=&messages;
std::vector<std::string> events;
int backoff=0;
unsigned uxQueueMessagesWaiting(std::deque<Outbound>* q){return q->size();}
int xQueueReceive(std::deque<Outbound>* q,Outbound* value,int){if(q->empty())return 0;*value=q->front();q->pop_front();return pdTRUE;}
int pdMS_TO_TICKS(int ms){return ms;}
void vTaskDelay(int ticks){backoff+=ticks;}
bool sendPending(Transport t){assert(t==BLE_LINK);if(busy)return false;events.push_back("motion");merged.count=0;frameWanted=false;return true;}
bool writeBle(const char* text,unsigned length,unsigned connection,unsigned generation){
 assert(connection==1&&generation==7);events.emplace_back(text,length);
 if(keepMotion)merged.count=1;
 return true;
}
void status(const char* text){Outbound message;const int n=std::strlen(text);message.length=n;std::memcpy(message.text,text,n);
`+priority+String.raw`
 messages.push_back(message);if(message.beforeMotion)++controlsWaiting;
}
`+sketch.slice(start,end)+String.raw`
unsigned lastBatteryAt=0;bool probesDirty=false,mapDirty=false,reportPower=false;
unsigned wandElapsed(unsigned now,unsigned before){return now-before;}
void readBattery(){}
void sendBattery(){status("\nVbattery");}
void sendLink(){status("\nElink interval=12");}
void sendProbes(unsigned){if(probesDirty){status("\nEin D4=1:0 D6=1:0\n");probesDirty=false;}}
void periodic(unsigned now){
`+sketch.slice(periodicStart,periodicEnd)+String.raw`
}
int main(){
 status("\nVbattery");status("\nElink interval=12");status("\nEradio init=1");keepMotion=true;
 for(int i=0;i<8&&sendBluetoothTurn();i++){}
 assert(messages.empty());
 assert(events.size()==7&&events[0]=="motion"&&events[1]=="\nVbattery"&&events[2]=="motion"&&events[3]=="\nElink interval=12"&&events[4]=="motion"&&events[5]=="\nEradio init=1"&&events[6]=="motion");
 // The real 10-second producer order: input heartbeat first, then telemetry.
 events.clear();merged.count=1;keepMotion=true;
 periodic(10000);assert(reportPower);
 assert(sendBluetoothTurn());assert(events.size()==1&&events[0].find("\nEin ")==0);
 assert(sendBluetoothTurn());assert(events[1]=="motion"&&events[2]=="\nVbattery");
 assert(sendBluetoothTurn());assert(events[3]=="motion"&&events[4]=="\nElink interval=12");
 assert(sendBluetoothTurn());assert(!sendBluetoothTurn());
 // Power changes are telemetry. They must yield to a pending motion report too.
 events.clear();keepMotion=false;merged.count=1;status("\nEvbus 1\n");
 assert(controlsWaiting==0);assert(sendBluetoothTurn());
 assert(events.size()==2&&events[0]=="motion"&&events[1]=="\nEvbus 1\n");
 // Control behind telemetry must not be overtaken by motion: D4 release
 // stops follow and D6 release stops speech on the host.
 events.clear();keepMotion=false;merged.count=1;
 status("\nVbattery");status("\nEin D4=0:2 D6=1:2\n");
 assert(sendBluetoothTurn());assert(events.size()==1&&events[0]=="\nVbattery");
 assert(sendBluetoothTurn());assert(events.size()==2&&events[1].find("\nEin ")==0);
 assert(controlsWaiting==0);assert(sendBluetoothTurn());assert(events[2]=="motion");
 events.clear();keepMotion=false;merged.count=1;status("\nU READY\n");status("\nVbattery");
 assert(sendBluetoothTurn());assert(events.size()==1&&events[0]=="\nU READY\n");
 assert(sendBluetoothTurn());assert(events[1]=="motion"&&events[2]=="\nVbattery");
 assert(!sendBluetoothTurn());
 events.clear();merged.count=1;busy=true;status("\nElink interval=12");
 assert(!sendBluetoothTurn());assert(events.empty()&&messages.size()==1&&merged.count==1&&backoff==2);
 busy=false;assert(sendBluetoothTurn());assert(events[0]=="motion"&&events[1]=="\nElink interval=12");
 merged.count=0;frameWanted=true;events.clear();assert(sendBluetoothTurn());assert(events.size()==1&&events[0]=="motion");
}
`);
  const binary=join(directory,'check');
  const build=spawnSync('c++',['-std=c++17',join(directory,'check.cpp'),'-o',binary],{encoding:'utf8'});
  assert.equal(build.status,0,build.stderr);
  const run=spawnSync(binary,[],{encoding:'utf8',timeout:10000});assert.equal(run.status,0,run.stdout+run.stderr);
 } finally {rmSync(directory,{recursive:true,force:true});}
});
