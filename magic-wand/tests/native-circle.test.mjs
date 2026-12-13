import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';

test('top-left screenshot, clean cancellation, geometry and rolling timing',{skip:process.platform!=='darwin'},()=>{
 const dir=mkdtempSync(join(tmpdir(),'wand-circle-'));
 try {
  const root=new URL('../receiver/Sources/',import.meta.url).pathname;
  const src=readFileSync(root+'WandCircleOverlay.swift','utf8');
  const handler=src.slice(src.indexOf('    func circleKey'),src.indexOf('    func restoreCircleFollow'));
  const harness=readFileSync(new URL('fixtures/native-circle-main.swift',import.meta.url),'utf8').replace('/*HANDLER*/',handler);
  const writer=src.indexOf('enum WandScreenshotFile {');
  assert.ok(writer>=0);
  writeFileSync(join(dir,'main.swift'),'import AppKit\n'+src.slice(src.indexOf('struct WandStroke'),src.indexOf('private final class WandTraceView'))+src.slice(src.indexOf('final class WandCaptureQueue'),src.indexOf('final class WandCircleOverlay'))+harness+'\n'+src.slice(writer));
  const build=spawnSync('swiftc',['-Onone',...['WandPointerControl','WandPointerInputPolicy','WandActionPause','WandSenseSpeechButtons','WandSenseProtocol','WandSenseUpdate','WandCalibration','WandRunLoop'].map(n=>root+n+'.swift'),join(dir,'main.swift'),'-o',join(dir,'check')],{encoding:'utf8'});
  assert.equal(build.status,0,build.stderr);
  const run=spawnSync(join(dir,'check'),[],{encoding:'utf8',timeout:30000});
  assert.equal(run.status,0,run.stderr+run.stdout);
 } finally {rmSync(dir,{recursive:true,force:true});}
});
