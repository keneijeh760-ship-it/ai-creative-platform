import { type QueryClient, useQuery } from '@tanstack/react-query';
import type { LocalMediaAsset, LocalMediaIndexView, PlatformAdapter } from '../platform';
import { useSession } from '../session';

export interface FilmFrame {
  time: number;
  url: string;
}

const framesKey = (assetId: string) => ['local-media-frames', assetId] as const;
export const waveformKey = (assetId: string) => ['local-media-waveform', assetId] as const;

/** Each sample pairs with the preview URL at its index. Hosts that list none serve frame keys from the local media scheme. */
export function filmFrames(
  index: Pick<LocalMediaIndexView, 'portableIndex' | 'framePreviewUrls' | 'durationSeconds'>,
): FilmFrame[] {
  const sampled = index.portableIndex?.frames ?? [];
  if (sampled.length > 0) {
    return sampled.map((frame, i) => ({
      time: frame.timeSeconds,
      url: index.framePreviewUrls[i] ?? `acplocal://${frame.frameKey}`,
    }));
  }
  return index.framePreviewUrls.map((url, i) => ({ time: i, url }));
}

/** The sampled frame closest to a source time. Frames are in ascending order. */
export function frameAt(frames: FilmFrame[], seconds: number): FilmFrame | null {
  let low = 0;
  let high = frames.length - 1;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (frames[middle]!.time < seconds) low = middle + 1;
    else high = middle;
  }
  const after = frames[low];
  const before = frames[low - 1];
  if (!after) return null;
  return before && seconds - before.time <= after.time - seconds ? before : after;
}

// Indexing decodes the whole source, so it runs for one file at a time.
let indexing: Promise<unknown> = Promise.resolve();

function indexInTurn(
  platform: PlatformAdapter,
  projectId: string,
  assetId: string,
): Promise<LocalMediaIndexView> {
  const run = indexing.then(() => platform.indexLocalMedia!(projectId, assetId));
  indexing = run.catch(() => undefined);
  return run;
}

export function useFilmFrames(asset: LocalMediaAsset | null): { frames: FilmFrame[]; loading: boolean } {
  const { platform } = useSession();
  const enabled =
    asset?.kind === 'VIDEO' && asset.bindingStatus === 'available' && Boolean(platform.indexLocalMedia);
  const query = useQuery({
    queryKey: framesKey(asset?.id ?? 'none'),
    enabled,
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
    queryFn: async () => {
      const existing = await platform.getLocalMediaIndex?.(asset!.id);
      return filmFrames(existing ?? (await indexInTurn(platform, asset!.projectId, asset!.id)));
    },
  });
  return { frames: query.data ?? [], loading: enabled && query.isPending };
}

export function useWaveform(
  asset: LocalMediaAsset | null,
): { peaks: number[]; durationSeconds: number } | null {
  const { platform } = useSession();
  const query = useQuery({
    queryKey: waveformKey(asset?.id ?? 'none'),
    enabled: Boolean(
      asset && asset.kind !== 'IMAGE' && asset.bindingStatus === 'available' && platform.getLocalWaveform,
    ),
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
    queryFn: () => platform.getLocalWaveform!(asset!.projectId, asset!.id),
  });
  return query.data ?? null;
}

/** Relinking can point an asset at a different file, so its pictures must be read again. */
export function clearArtwork(queryClient: QueryClient, assetId: string): void {
  void queryClient.resetQueries({ queryKey: framesKey(assetId) });
  void queryClient.resetQueries({ queryKey: waveformKey(assetId) });
  void queryClient.resetQueries({ queryKey: ['local-media-pauses'] });
}

// Decoded thumbnails shared by every timeline canvas. Bounded so long sessions do not grow without limit.
const pictures = new Map<string, HTMLImageElement>();
const MAX_PICTURES = 600;

export function loadPicture(url: string, onReady: () => void): HTMLImageElement | null {
  let picture = pictures.get(url);
  if (!picture) {
    picture = new Image();
    picture.src = url;
    pictures.set(url, picture);
    if (pictures.size > MAX_PICTURES) pictures.delete(pictures.keys().next().value!);
  }
  if (picture.complete && picture.naturalWidth > 0) return picture;
  picture.addEventListener('load', onReady, { once: true });
  return null;
}
