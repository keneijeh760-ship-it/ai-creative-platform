import type { CompositionView } from '@acp/contracts';
import { useQueries } from '@tanstack/react-query';
import { useMemo, useRef } from 'react';
import { filesToListenTo } from '../../../media-local/src/volume-shape';
import { useSession } from '../session';
import type { Pauses } from './composition';

/** The pauses of every file with speech, while a clip gets quieter for it. The same map comes back until one changes. */
export function usePauses(projectId: string, composition: CompositionView | undefined): Pauses | undefined {
  const { platform } = useSession();
  const files = useMemo(() => (composition ? filesToListenTo(composition.tracks) : []), [composition]);
  const results = useQueries({
    queries: files.map((assetId) => ({
      queryKey: ['local-media-pauses', projectId, assetId],
      queryFn: () => platform.findLocalPauses!(projectId, assetId),
      enabled: Boolean(platform.findLocalPauses),
      staleTime: Infinity,
      gcTime: Infinity,
      retry: false,
    })),
  });
  const found = files.flatMap((assetId, i) => (results[i]?.data ? [[assetId, results[i].data] as const] : []));
  const kept = useRef<typeof found>([]);
  if (found.length !== kept.current.length || found.some(([id, pauses], i) => id !== kept.current[i]![0] || pauses !== kept.current[i]![1])) kept.current = found;
  const list = kept.current;
  return useMemo(() => (list.length > 0 ? new Map(list) : undefined), [list]);
}
