import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

test('Receiver replacement uses safe temporary staging and preserves recovery ownership', () => {
  execFileSync('python3', [fileURLToPath(new URL('./receiver_replacement_fixtures.py', import.meta.url))], {
    stdio: 'pipe',
  });
});
