import assert from 'node:assert/strict';
import test from 'node:test';
import { contentSecurityPolicy, loadMainConfig } from './config';

test('an installed app has no development addresses and ignores a development window', () => {
  const config = loadMainConfig({ ACP_RENDERER_URL: 'http://localhost:5173' }, true);
  assert.equal(config.apiBaseUrl, '');
  assert.deepEqual(config.storageOrigins, []);
  assert.equal(config.rendererDevUrl, null);
  assert.doesNotMatch(contentSecurityPolicy(config), /localhost|unsafe-inline'[^;]*script/);
  assert.equal(loadMainConfig({ ACP_API_URL: 'https://api.example.test' }, true).apiBaseUrl, 'https://api.example.test');
  assert.equal(loadMainConfig({}).apiBaseUrl, 'http://localhost:4000');
});

test('scripts may run WebAssembly, but never code made from text', () => {
  const scripts = (env: Record<string, string>, packaged: boolean) => contentSecurityPolicy(loadMainConfig(env, packaged)).split('; ').find((rule) => rule.startsWith('script-src '))!.split(' ');
  assert.deepEqual(scripts({}, true), ['script-src', "'self'", "'wasm-unsafe-eval'"]);
  const developing = scripts({ ACP_RENDERER_URL: 'http://localhost:5173' }, false);
  assert.ok(developing.includes("'wasm-unsafe-eval'") && !developing.includes("'unsafe-eval'"));
});
