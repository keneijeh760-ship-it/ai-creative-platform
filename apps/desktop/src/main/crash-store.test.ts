import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { CrashLog, redact } from './crash-store';

test('crash reports are off until the user turns them on, and go away on request', () => {
  const folder = mkdtempSync(join(tmpdir(), 'acp-crash-'));
  try {
    const log = new CrashLog(folder, 'C:\\Users\\Ada Obi', { app: '1.0.0' });
    log.append('test', 'nothing may be written');
    assert.equal(existsSync(log.file), false);
    assert.deepEqual(log.status(), { enabled: false, sizeBytes: 0 });

    assert.equal(log.setEnabled(true).enabled, true);
    log.append('test', 'Could not open C:\\Users\\Ada Obi\\My clips\\a b.mp4: denied', 'Error: x\n    at run (C:\\Users\\Ada Obi\\app\\main.js:10:5)');
    const entry = JSON.parse(readFileSync(log.file, 'utf8')) as Record<string, string>;
    assert.equal(entry.message, 'Could not open [REDACTED_PATH]: denied');
    assert.match(entry.stack!, /at run \(\[REDACTED_PATH\]:10:5\)/);
    assert.doesNotMatch(JSON.stringify(entry), /Ada|clips/);
    assert.ok(log.status().sizeBytes > 0);

    assert.equal(new CrashLog(folder, 'x', {}).status().enabled, true, 'the choice is kept');
    log.setEnabled(false);
    const size = log.status().sizeBytes;
    log.append('test', 'nothing more may be written');
    assert.equal(log.status().sizeBytes, size);
    assert.deepEqual(log.remove(), { enabled: false, sizeBytes: 0 });
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('names with spaces on other drives and secrets are hidden', () => {
  assert.equal(redact('at D:\\Client work\\Mrs Bello\\v2.mp4', 'C:\\Users\\x'), 'at [REDACTED_PATH]');
  assert.equal(redact('GATEWAY_API_KEY=abc123 used', 'C:\\Users\\x'), 'GATEWAY_API_KEY=[REDACTED] used');
  assert.equal(redact('see https://example.com/a', 'C:\\Users\\x'), 'see https://example.com/a');
});
