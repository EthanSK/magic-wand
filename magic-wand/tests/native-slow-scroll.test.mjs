// node --test: compile the real controller with inert slow-scroll profiles;
// never open the hardware or post native events. — GPT-6.1 Sol
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,copyFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';

test('slow held scrolling qualifies by coherent distance, not minimum speed', {skip:process.platform!=='darwin'},()=>{
 const dir=mkdtempSync(join(tmpdir(),'wand-slow-scroll-'));
 try {
  copyFileSync(new URL('./fixtures/slow-scroll-main.swift',import.meta.url),join(dir,'main.swift'));
  const compile=spawnSync('swiftc',['-O',new URL('../receiver/Sources/WandPointerControl.swift',import.meta.url).pathname,join(dir,'main.swift'),'-o',join(dir,'check')],{encoding:'utf8'});
  assert.equal(compile.status,0,compile.stderr);
  const run=spawnSync(join(dir,'check'),[],{encoding:'utf8'});
  assert.equal(run.status,0,run.stdout+run.stderr);
 } finally {rmSync(dir,{recursive:true,force:true});}
});
