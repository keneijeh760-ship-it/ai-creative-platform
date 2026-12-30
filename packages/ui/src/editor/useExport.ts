import type { CompositionView } from '@acp/contracts';
import { DEFAULT_EXPORT, type ExportOptions } from '../../../media-local/src/export-options';
import { useCallback, useEffect, useState } from 'react';
import { describeError } from '../errors';
import type { LocalRenderJobView } from '../platform';
import { useSession } from '../session';

export interface ExportState {
  job: LocalRenderJobView | null;
  /** Timeline revision the job was started from. */
  revision: number | null;
  /** What the job was started with. */
  options: ExportOptions;
  phase: 'idle' | 'starting' | 'running' | 'ready' | 'saved' | 'failed' | 'cancelled';
  error: string | null;
}

const IDLE: ExportState = { job: null, revision: null, options: DEFAULT_EXPORT, phase: 'idle', error: null };

function phaseOf(job: LocalRenderJobView): ExportState['phase'] {
  return { RUNNING: 'running', SUCCEEDED: 'ready', FAILED: 'failed', CANCELLED: 'cancelled' }[
    job.status
  ] as ExportState['phase'];
}

/** The render runs in the main process, so it outlives the dialog. This state lives with the editor for the same reason. */
export function useExport(projectId: string) {
  const { platform } = useSession();
  const [state, setState] = useState<ExportState>(IDLE);
  const jobId = state.job?.id;

  const accept = useCallback((job: LocalRenderJobView) => {
    setState((current) => ({
      ...current,
      job,
      phase: phaseOf(job),
      error: job.status === 'FAILED' ? (job.error ?? 'The export failed.') : null,
    }));
  }, []);

  useEffect(() => {
    if (state.phase !== 'running' || !jobId) return;
    let active = true;
    const timer = window.setInterval(() => {
      platform.getLocalRenderJob!(jobId)
        .then((job) => active && job && accept(job))
        .catch(
          (err: unknown) =>
            active && setState((current) => ({ ...current, phase: 'failed', error: describeError(err) })),
        );
    }, 400);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [accept, jobId, platform, state.phase]);

  const start = useCallback(
    async (revision: number, composition: CompositionView, options: ExportOptions) => {
      setState({ job: null, revision, options, phase: 'starting', error: null });
      try {
        accept(await platform.renderLocalComposition!(projectId, revision, composition, options));
      } catch (err) {
        setState({ job: null, revision, options, phase: 'failed', error: describeError(err) });
      }
    },
    [accept, platform, projectId],
  );
  const cancel = useCallback(async () => {
    if (!jobId) return;
    try {
      await platform.cancelLocalRender!(jobId);
      setState((current) => ({ ...current, phase: 'cancelled' }));
    } catch (err) {
      setState((current) => ({ ...current, error: describeError(err) }));
    }
  }, [jobId, platform]);
  const save = useCallback(async () => {
    if (!jobId) return;
    try {
      const { saved } = await platform.exportLocalRender!(jobId);
      if (saved) setState((current) => ({ ...current, phase: 'saved', error: null }));
    } catch (err) {
      setState((current) => ({ ...current, error: describeError(err) }));
    }
  }, [jobId, platform]);
  const reset = useCallback(() => setState(IDLE), []);

  return { state, start, cancel, save, reset };
}
