import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { createServer } from 'vite';
import { watchMain } from './build-main.mjs';

/** Runs the Vite renderer dev server and restarts Electron whenever the main/preload bundle changes. */
const require = createRequire(import.meta.url);
const electronPath = require('electron');

const server = await createServer({ configFile: 'vite.config.ts' });
await server.listen();
const rendererUrl = `http://localhost:${server.config.server.port}`;
console.log(`Renderer dev server on ${rendererUrl}`);

let child = null;
let restarting = false;

function startElectron() {
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  child = spawn(electronPath, ['.'], { stdio: 'inherit', env: { ...env, ACP_RENDERER_URL: rendererUrl } });
  child.on('exit', (code) => {
    if (restarting) return;
    void ctx.dispose();
    void server.close();
    process.exit(code ?? 0);
  });
}

const ctx = await watchMain(() => {
  if (!child) return startElectron();
  restarting = true;
  child.once('exit', () => {
    restarting = false;
    startElectron();
  });
  child.kill();
});
await ctx.watch();
