import { useQuery } from '@tanstack/react-query';
import { useCallback, useMemo, useRef, useState } from 'react';
import type { LocalMediaAsset, SmoothCopies } from '../platform';
import { useSession } from '../session';
import { type PlaybackClock, useTransport } from './playback';

const STORE = 'clipaide.smooth-preview';
const NONE: SmoothCopies = { ready: {}, waiting: 0 };

/** The media with the address of its small copy where there is one. Only for what plays in the preview. */
export function withCopies(assets: LocalMediaAsset[], ready: Record<string, string>): LocalMediaAsset[] {
  if (!assets.some((asset) => ready[asset.id])) return assets;
  return assets.map((asset) => (ready[asset.id] && asset.bindingStatus === 'available' ? { ...asset, previewUrl: ready[asset.id]! } : asset));
}

export interface SmoothPreview {
  on: boolean;
  /** Copies that are still being made. */
  waiting: number;
  set: (on: boolean) => void;
}

/** Whether the preview plays small copies is a choice for this computer, so it is not part of the project. */
export function useSmoothCopies(projectId: string, assets: LocalMediaAsset[], clock: PlaybackClock): { played: LocalMediaAsset[]; smooth: SmoothPreview | null } {
  const { platform } = useSession();
  const [on, setOn] = useState(() => {
    try {
      return localStorage.getItem(STORE) === 'on';
    } catch {
      return false;
    }
  });
  const content = assets.map((asset) => `${asset.id}${asset.sha256}${asset.bindingStatus}`).join();
  const { data = NONE } = useQuery({
    queryKey: ['smooth-copies', projectId, on, content],
    enabled: Boolean(platform.smoothCopies) && assets.length > 0,
    queryFn: () => platform.smoothCopies!(projectId, on),
    refetchInterval: ({ state }) => (state.data?.waiting ? 2000 : false),
    gcTime: 0,
  });
  // Another file in the middle of playing would show as a stutter, so it waits for a pause.
  const { playing } = useTransport(clock);
  const shown = useRef(NONE.ready);
  if (!playing) shown.current = on ? data.ready : NONE.ready;
  const ready = shown.current;
  const played = useMemo(() => withCopies(assets, ready), [assets, ready]);
  const set = useCallback((next: boolean) => {
    setOn(next);
    try {
      localStorage.setItem(STORE, next ? 'on' : 'off');
    } catch {
      // Without storage it lasts until the window closes.
    }
  }, []);
  const { waiting } = data;
  const smooth = useMemo(() => (platform.smoothCopies ? { on, waiting: on ? waiting : 0, set } : null), [on, platform, set, waiting]);
  return { played, smooth };
}
