// Exercise the real service with disposable loopback peers. No app, sensor,
// recordings, native input or user settings are touched.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, copyFileSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {createServer} from 'node:net';

async function freePort() {
  const server = createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}
test('receiver owns an always-available dashboard independently of windows', {skip: process.platform !== 'darwin'}, async () => {
  const directory = mkdtempSync(join(tmpdir(), 'wand-dashboard-service-'));
  const script = fileURLToPath(new URL('fixtures/dashboard-service.py', import.meta.url));
  const receipts = join(directory, 'pids');
  try {
    copyFileSync(fileURLToPath(new URL('fixtures/dashboard-service-main.swift', import.meta.url)), join(directory, 'main.swift'));
    const source = fileURLToPath(new URL('../receiver/Sources/WandReceiverDashboard.swift', import.meta.url));
    const built = spawnSync('swiftc', [source, join(directory, 'main.swift'), '-o', join(directory, 'check')], {encoding:'utf8'});
    assert.equal(built.status, 0, built.stderr);
    const [port, otherPort] = await Promise.all([freePort(), freePort()]);
    assert.notEqual(port, otherPort);
    const run = spawnSync(join(directory, 'check'), ['/usr/bin/python3', script, String(port), String(otherPort), receipts], {encoding:'utf8', timeout:25000});
    assert.equal(run.status, 0, run.stdout + run.stderr);
    assert.match(run.stdout, /PASS: startup without UI/);
    const application = readFileSync(new URL('../receiver/Sources/WandReceiverApplication.swift', import.meta.url),'utf8');
    assert.match(application, /applicationDidFinishLaunching[\s\S]*?dashboardService\.start\(\)/);
    assert.match(application, /func showWindow\(\) \{ show\(pane: \.diagnostics\)/);
    assert.match(application, /window.contentAspectRatio = NSSize\(width: 16, height: 9\)/);
    assert.match(application, /\.titled, \.closable, \.miniaturizable, \.resizable, \.fullSizeContentView/);
    assert.match(application, /window.title = "Wand Receiver"/);
    assert.match(application, /window.titlebarAppearsTransparent = true/);
    assert.match(application, /window.titlebarSeparatorStyle = \.none/);
    assert.match(application, /window.titleVisibility = \.hidden/);
    assert.match(application, /\[\.flexibleSpace, Self.paneSwitcherIdentifier\]/);
    assert.match(application, /WKWebView/);
    assert.match(application, /service\.whenReady\(recheck: true\)[\s\S]*self\.browser\.load\(URLRequest\(url: self\.service\.url/);
    assert.doesNotMatch(application, /com\.google\.Chrome/);
    const close = application.slice(application.indexOf('func windowWillClose'), application.indexOf('@objc private func paneSwitched'));
    assert.doesNotMatch(close, /dashboardService\.stop|stopDashboard/);
  } finally {
    // Remove only test peers proved to be running this exact disposable script.
    let pids = [];
    try { pids = readFileSync(receipts,'utf8').trim().split('\n').map(Number); } catch {}
    for (const pid of pids) {
      const command = spawnSync('ps',['-p',String(pid),'-o','command='],{encoding:'utf8'}).stdout;
      if (pid > 1 && command?.includes(script)) {
        try { process.kill(pid, 'SIGTERM'); } catch {}
      }
    }
    rmSync(directory, {recursive:true,force:true});
  }
});
