// Exercise the receiver's real button state and PencilKit drawing without a
// live input owner, keyboard output or a window. — GPT-6.3 Astra
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

test('handwriting keeps dots, waits for both releases and rejects stale text', {skip:process.platform!=='darwin'},()=>{
  const dir=mkdtempSync(join(tmpdir(),'wand-ink-'));
  const local=path=>fileURLToPath(new URL(path,import.meta.url));
  try {
    // PencilKit assigns a document replica ID using the bundle identifier.
    // Use a disposable test identity, distinct from the installed receiver.
    const bundle=join(dir,'TestInk.app','Contents');
    mkdirSync(join(bundle,'MacOS'),{recursive:true});
    writeFileSync(join(bundle,'Info.plist'),'<plist version="1.0"><dict><key>CFBundleIdentifier</key><string>local.wand.ink-test</string><key>CFBundleExecutable</key><string>TestInk</string><key>CFBundlePackageType</key><string>APPL</string></dict></plist>');
    const binary=join(bundle,'MacOS','TestInk');
    const build=spawnSync('swiftc',['-parse-as-library',local('../receiver/Sources/WandWriting.swift'),
      local('fixtures/native-handwriting.swift'),'-o',binary],{encoding:'utf8'});
    assert.equal(build.status,0,build.stderr);
    const result=spawnSync(binary,[],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
    assert.match(result.stdout,/handwriting passed/);
  } finally {rmSync(dir,{recursive:true,force:true});}
});
