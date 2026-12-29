import {fileURLToPath} from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';

test('top-left screenshot, clean cancellation, geometry and rolling timing',{skip:process.platform!=='darwin'},()=>{
 const dir=mkdtempSync(join(tmpdir(),'wand-circle-'));
 try {
  const root=fileURLToPath(new URL('../receiver/Sources/',import.meta.url));
  const src=readFileSync(root+'WandCircleOverlay.swift','utf8');
  const handler=src.slice(src.indexOf('    func circleKey'),src.indexOf('    func restoreCircleFollow'));
  const harness=readFileSync(new URL('fixtures/native-circle-main.swift',import.meta.url),'utf8').replace('/*HANDLER*/',handler);
  const writer=src.indexOf('enum WandScreenshotFile {');
  assert.ok(writer>=0);
  // Keep the real screenshot writer, ending at its top-level closing brace.
  // The pointer trail below it has its own settings and native rendering test.
  const writerEnd=src.indexOf('\n}\n',writer);
  assert.ok(writerEnd>writer);
  const overlay=src.slice(src.indexOf('struct WandStroke'),src.indexOf('final class WandCircleOverlay'));
  const region=src.slice(src.indexOf('@available(macOS 15.2,*)\nenum WandScreenRegion'),writer);
  assert.match(region,/excludingWindows:overlays/);
  assert.doesNotMatch(src,/transform\.rotation|captureImage\(in:|queue\.hide/);
  writeFileSync(join(dir,'main.swift'),'import AppKit\nimport ScreenCaptureKit\n'+overlay+region+harness+'\n'+src.slice(writer,writerEnd+3));
  const build=spawnSync('swiftc',['-Onone',...['WandPointerControl','WandPointerInputPolicy','WandActionPause','WandSenseSpeechButtons','WandSenseProtocol','WandSenseUpdate','WandCalibration','WandCircling','WandRunLoop'].map(n=>root+n+'.swift'),join(dir,'main.swift'),'-o',join(dir,'check')],{encoding:'utf8'});
  assert.equal(build.status,0,build.stderr);
  const run=spawnSync(join(dir,'check'),[],{encoding:'utf8',timeout:30000});
  assert.equal(run.status,0,run.stderr+run.stdout);
 } finally {rmSync(dir,{recursive:true,force:true});}
});
