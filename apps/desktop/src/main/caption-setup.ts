import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { speechStatus, transcribeRequest } from '@acp/media-local';
import { BrowserWindow, dialog, ipcMain, type IpcMainInvokeEvent } from 'electron';
import { CAPTION_IPC, parseAssetIds, parseCaptionId, parseCaptionJobInput, parseRecording, parseShorts, parseSrt } from '../shared/caption-ipc';
import { parseLocalProjectContentView } from '../shared/local-content-view';
import { CaptionJobs } from './caption-jobs';
import { userFacingError } from './ipc-validation';
import { exportFileName, type LocalMediaStore, writeAtomic } from './local-media';
import type { LocalProjectContentStore } from './local-project-content';
import type { LocalProjectStore } from './local-projects';
import { makeShorts } from './local-shorts';
import { parseLocalProjectView } from '../shared/local-project-view';

/** Everything the caption panel asks of the main process. */
export function registerCaptionIpc(
  { media, content, projects }: { media: LocalMediaStore; content: LocalProjectContentStore; projects: LocalProjectStore },
  assertTrusted: (event: IpcMainInvokeEvent) => void,
): void {
  const jobs = new CaptionJobs({ media, content, isReady: () => speechStatus() });
  const handle = (channel: string, listener: (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown): void =>
    ipcMain.handle(channel, async (event, ...args: unknown[]) => {
      try {
        assertTrusted(event);
        return await listener(event, ...args);
      } catch (error) {
        throw userFacingError(error);
      }
    });

  handle(CAPTION_IPC.speechStatus, () => speechStatus());
  handle(CAPTION_IPC.start, (_event, projectId, input) => jobs.start(parseCaptionId(projectId), parseCaptionJobInput(input)));
  handle(CAPTION_IPC.get, (_event, jobId) => jobs.get(parseCaptionId(jobId)));
  handle(CAPTION_IPC.cancel, (_event, jobId) => jobs.cancel(parseCaptionId(jobId)));
  handle(CAPTION_IPC.words, (_event, projectId) => jobs.words(parseCaptionId(projectId)));
  handle(CAPTION_IPC.listen, (_event, projectId, assetIds) => jobs.listen(parseCaptionId(projectId), parseAssetIds(assetIds)));
  handle(CAPTION_IPC.makeShorts, async (_event, projectId, input) =>
    (await makeShorts(parseCaptionId(projectId), parseShorts(input), { projects, contents: content, media })).map((project) => parseLocalProjectView(project)),
  );
  let hearing = false;
  handle(CAPTION_IPC.hear, async (_event, recording) => {
    const sound = parseRecording(recording);
    if (hearing) throw new Error('The last thing you said is still being written down.');
    hearing = true;
    try {
      return await transcribeRequest(sound, join(tmpdir(), 'clipaide-voice'), { signal: AbortSignal.timeout(60_000) });
    } finally {
      hearing = false;
    }
  });
  handle(CAPTION_IPC.set, async (_event, projectId, payload) => parseLocalProjectContentView(await content.setCaptions(parseCaptionId(projectId), payload)));
  handle(CAPTION_IPC.saveSrt, async (event, projectId, value) => {
    const text = parseSrt(value);
    const { name } = await projects.get(parseCaptionId(projectId));
    const options = { defaultPath: exportFileName(name, 'srt'), filters: [{ name: 'SubRip captions', extensions: ['srt'] }] };
    const parent = BrowserWindow.fromWebContents(event.sender);
    const { canceled, filePath } = parent ? await dialog.showSaveDialog(parent, options) : await dialog.showSaveDialog(options);
    if (canceled || !filePath) return { saved: false };
    // Only ever a caption file, so a typed name can not replace a video.
    await writeAtomic(extname(filePath).toLowerCase() === '.srt' ? filePath : `${filePath}.srt`, text);
    return { saved: true };
  });
}
