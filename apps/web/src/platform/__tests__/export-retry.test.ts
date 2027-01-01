import type { CompositionView } from '@acp/contracts';
import { beforeEach, expect, it, vi } from 'vitest';
import type { LocalMediaAsset } from '../../../../../packages/ui/src/platform';
import { STUCK } from '../../engine/stall';

const runTask = vi.hoisted(() => vi.fn<(task: { target: { name: string } }) => Promise<unknown>>());
vi.mock('../../engine/client', () => ({ CANCELLED: 'Cancelled', runTask }));
vi.mock('../../engine/render-plan', () => ({ planRender: () => ({ fonts: [], sounds: [], pictures: [] }) }));
vi.mock('../../engine/storage', () => ({
  openFolder: () => Promise.resolve({ entries: () => [] }),
  readStored: (_folder: string, name: string) => Promise.resolve(new File(['video'], name)),
  removeStored: () => Promise.resolve(),
}));

const composition = { width: 1920, height: 1080, frameRate: 30, tracks: [{ kind: 'VIDEO', clips: [{ id: 'c', assetId: 'a' }] }] } as unknown as CompositionView;
const assets = [{ id: 'a', kind: 'VIDEO', bindingStatus: 'available' }] as unknown as LocalMediaAsset[];
const media = { fileFor: () => Promise.resolve({ file: new File(['x'], 'a.mp4'), kind: 'VIDEO', hasAudio: true }) };
const stopped = new Error(`${STUCK} and could not be finished (at: sound).`);

async function finished() {
  const { Exporter } = await import('../exports');
  const exporter = new Exporter(media as never);
  const { id } = await exporter.start('Film', composition, assets, { kind: 'VIDEO', size: 'same', frameRate: 'same', quality: 'standard' } as never);
  await vi.waitFor(() => expect(exporter.get(id)!.status).not.toBe('RUNNING'));
  return exporter.get(id)!;
}
beforeEach(() => {
  runTask.mockReset();
  vi.stubGlobal('window', { addEventListener: () => undefined });
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

it('starts an export that stopped once more, in a new file', async () => {
  runTask.mockRejectedValueOnce(stopped).mockResolvedValueOnce({});
  expect((await finished()).status).toBe('SUCCEEDED');
  const names = runTask.mock.calls.map(([task]) => task.target.name);
  expect(names).toHaveLength(2);
  expect(names[1]).not.toBe(names[0]);
});

it('gives up after the second time, and says so', async () => {
  runTask.mockRejectedValue(stopped);
  expect(await finished()).toMatchObject({ status: 'FAILED', error: stopped.message });
  expect(runTask).toHaveBeenCalledTimes(2);
});

it('does not try again after another error', async () => {
  runTask.mockRejectedValue(new Error('No space'));
  expect(await finished()).toMatchObject({ status: 'FAILED', error: 'No space' });
  expect(runTask).toHaveBeenCalledTimes(1);
});
