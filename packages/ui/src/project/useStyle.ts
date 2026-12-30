import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { TEXT_FONTS } from '../../../media-local/src/text-fonts';
import { useSession } from '../session';
import type { StyleChange, StyleKit } from './types';

const NOTHING: StyleKit = { looks: [], colors: [], fonts: [], logo: null };
const KEY = ['style-kit'];

/** What the user keeps for all projects. Empty on a host that cannot keep it. */
export function useStyleKit(): StyleKit {
  const { projectTools } = useSession().platform;
  return useQuery({ queryKey: KEY, queryFn: () => projectTools!.style(), enabled: Boolean(projectTools) }).data ?? NOTHING;
}

export function useStyleChange() {
  const { projectTools } = useSession().platform;
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (change: StyleChange) => projectTools!.changeStyle(change),
    onSuccess: (kit) => queryClient.setQueryData(KEY, kit),
  });
}

/** The colors of the brand, then the others. */
export function useBrandColors(others: readonly string[]): readonly string[] {
  const { colors } = useStyleKit();
  return useMemo(() => [...colors, ...others.filter((color) => !colors.includes(color))], [colors, others]);
}

/** The fonts of the app, those of the brand first. */
export function useBrandFonts(): readonly (typeof TEXT_FONTS)[number][] {
  const { fonts } = useStyleKit();
  return useMemo(() => {
    const own = fonts.flatMap((id) => TEXT_FONTS.filter((font) => font.id === id));
    return [...own, ...TEXT_FONTS.filter((font) => !own.includes(font))];
  }, [fonts]);
}
