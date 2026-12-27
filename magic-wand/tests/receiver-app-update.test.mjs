import {test} from 'node:test';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, copyFileSync, rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
const local = path => fileURLToPath(new URL(path, import.meta.url));

test('Receiver update waits for safe handoff, fresh Agent Flow reply and an idle Wand',
  {skip:process.platform !== 'darwin'}, () => {
    const dir=mkdtempSync(join(tmpdir(), 'wand-update-'));
    try {
      const main=join(dir,'main.swift'), binary=join(dir,'policy');
      copyFileSync(local('receiver-app-update-main.swift'),main);
      execFileSync('swiftc',['-D','WAND_UPDATE_TEST',local('../receiver/Sources/WandAppUpdatePolicy.swift'),main,'-o',binary]);
      execFileSync(binary,[],{timeout:15000});
    } finally { rmSync(dir,{recursive:true,force:true}); }
  });

test('Receiver packaging refuses stale, unsigned or mismatched release metadata', () => {
  execFileSync('python3',['-B',local('receiver_release_fixtures.py')]);
});
