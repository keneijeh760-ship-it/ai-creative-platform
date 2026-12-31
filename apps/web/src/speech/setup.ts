import type { SpeechSetupApi, SpeechStatus } from '../../../../packages/ui/src/setup/types';
import { isQuotaError, STORAGE_FULL } from '../platform/errors';
import { modelParts, openStore } from './files';

const TOTAL = modelParts.reduce((sum, part) => sum + part.bytes, 0);
const hex = (data: ArrayBuffer) => [...new Uint8Array(data)].map((byte) => byte.toString(16).padStart(2, '0')).join('');

/** Downloads the speech model into this browser, only when the user asks for it. */
export class SpeechSetup implements SpeechSetupApi {
  readonly licences = './speech-licences.txt';
  private readonly listeners = new Set<(status: SpeechStatus) => void>();
  private running: { controller: AbortController; received: number } | null = null;
  private problem: string | null = null;

  async status(): Promise<SpeechStatus> {
    const store = await openStore();
    const here = await Promise.all(modelParts.map(async ({ address }) => (await store.match(address)) !== undefined));
    const kept = modelParts.reduce((sum, part, i) => sum + (here[i] ? part.bytes : 0), 0);
    return {
      phase: this.running ? 'downloading' : kept === TOTAL ? 'ready' : kept > 0 ? 'paused' : 'missing',
      receivedBytes: Math.min(TOTAL, kept + (this.running?.received ?? 0)),
      totalBytes: TOTAL,
      sources: [{ name: 'Whisper base.en', purpose: 'Speech model, kept in this browser', host: location.host, license: 'MIT', sizeBytes: TOTAL }],
      error: this.problem,
    };
  }

  async start(): Promise<void> {
    if (this.running) return;
    this.problem = null;
    const run = (this.running = { controller: new AbortController(), received: 0 });
    // Asks the browser not to clear this site's data when the disk runs low.
    void navigator.storage.persist?.().catch(() => false);
    void this.download(run)
      .catch((error: unknown) => {
        if (run.controller.signal.aborted) return;
        this.problem = isQuotaError(error) ? STORAGE_FULL : 'The download stopped. Check the connection and try again. What has arrived is kept.';
      })
      .finally(() => {
        this.running = null;
        void this.tell();
      });
    await this.tell();
  }

  cancel(): Promise<void> {
    this.running?.controller.abort();
    return Promise.resolve();
  }

  async discard(): Promise<void> {
    const store = await openStore();
    for (const { address } of modelParts) await store.delete(address);
    await this.tell();
  }

  openRuntimePage(): Promise<void> {
    return Promise.resolve();
  }

  onChange(listener: (status: SpeechStatus) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private async tell(): Promise<void> {
    const status = await this.status();
    for (const listener of this.listeners) listener(status);
  }

  private async download(run: { controller: AbortController; received: number }): Promise<void> {
    const store = await openStore();
    const { signal } = run.controller;
    let told = 0;
    for (const { address, sha256, bytes } of modelParts) {
      if (await store.match(address)) continue;
      const response = await fetch(address, { signal, cache: 'no-store' });
      if (!response.ok || !response.body) throw new Error('Not found');
      const part = new Uint8Array(bytes);
      const reader = response.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (run.received + value.length > bytes) throw new Error('Too long');
        part.set(value, run.received);
        run.received += value.length;
        if (Date.now() - told > 250) {
          told = Date.now();
          void this.tell();
        }
      }
      if (hex(await crypto.subtle.digest('SHA-256', part)) !== sha256) throw new Error('Damaged');
      signal.throwIfAborted();
      await store.put(address, new Response(part));
      run.received = 0;
    }
  }
}
