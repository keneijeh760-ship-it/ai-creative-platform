import type { CaptionApi, CaptionJobView, CaptionSpeechApi } from '@acp/ui';
import { CAPTION_IPC, parseCaptionId, parseCaptionJobInput, parseRecording, parseSrt } from '../shared/caption-ipc';
import { parseLocalProjectContentView } from '../shared/local-content-view';

/** Checked here and again in the main process. */
export function createCaptionBridge(invoke: (channel: string, ...args: unknown[]) => Promise<unknown>): CaptionApi & { speech: CaptionSpeechApi } {
  return {
    speech: {
      status: () => invoke(CAPTION_IPC.speechStatus) as Promise<{ ready: boolean }>,
      start: async (projectId, input) => (await invoke(CAPTION_IPC.start, parseCaptionId(projectId), parseCaptionJobInput(input))) as CaptionJobView,
      get: async (jobId) => (await invoke(CAPTION_IPC.get, parseCaptionId(jobId))) as CaptionJobView | null,
      cancel: async (jobId) => void (await invoke(CAPTION_IPC.cancel, parseCaptionId(jobId))),
      hear: (recording) => invoke(CAPTION_IPC.hear, parseRecording(recording)) as Promise<string>,
    },
    set: async (projectId, payload) =>
      parseLocalProjectContentView(await invoke(CAPTION_IPC.set, parseCaptionId(projectId), payload)) as Awaited<ReturnType<CaptionApi['set']>>,
    saveSrt: async (projectId, text) => (await invoke(CAPTION_IPC.saveSrt, parseCaptionId(projectId), parseSrt(text))) as { saved: boolean },
  };
}
