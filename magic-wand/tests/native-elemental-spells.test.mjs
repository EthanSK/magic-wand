import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';

// Isolate the drawings from recognition, clocks and randomness. Native
// pointer trail tests exercise the actual dispatch and lifetime. — GPT-6.3 Astra
test('storm and nature replay the same cast and evolve across seeds, loops and endings',
  {skip: process.platform !== 'darwin'}, () => {
    const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
    const overlay = read('../receiver/Sources/WandCircleOverlay.swift');
    const canvas = overlay.match(/^struct WandSpellCanvas \{[\s\S]*?^\}/m);
    assert.ok(canvas);
    const source = read('../receiver/Sources/WandElementalSpells.swift');
    const replay = read('fixtures/elemental-spells.swift');
    const dir = mkdtempSync(join(tmpdir(), 'wand-worlds-'));
    try {
      const file = join(dir, 'main.swift');
      writeFileSync(file, [source, canvas[0], replay].join('\n'));
      const result = spawnSync('swift', [file], {encoding: 'utf8', timeout: 60000});
      assert.equal(result.status, 0, result.error?.message || result.stderr);
      assert.match(result.stdout, /replayed both spell journeys/);
    } finally {
      rmSync(dir, {recursive: true, force: true});
    }
  });
