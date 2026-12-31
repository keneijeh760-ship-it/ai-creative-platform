import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { fontById, setOwnFonts, TEXT_FONTS, type TextFont } from '../../../media-local/src/text-fonts';
import { setOwnFontFiles } from '../captionFonts';
import { useSession } from '../session';
import type { StyleChange, StyleKit } from './types';

const NOTHING: StyleKit = { looks: [], colors: [], fonts: [], ownFonts: [], logo: null };

/** The preview draws text with the fonts of the user from here on. */
function known(kit: StyleKit): StyleKit {
  setOwnFonts(kit.ownFonts.map(({ removed: _removed, ...font }) => ({ ...font, family: font.id, file: font.id, weight: 400, like: 'montserrat' })));
  return kit;
}
const KEY = ['style-kit'];

/** What the user keeps for all projects. Empty on a host that cannot keep it. */
export function useStyleKit(): StyleKit {
  const { projectTools } = useSession().platform;
  return useQuery({ queryKey: KEY, queryFn: async () => {
    setOwnFontFiles((id) => projectTools!.font(id));
    return known(await projectTools!.style());
  }, enabled: Boolean(projectTools) }).data ?? NOTHING;
}

export function useStyleChange() {
  const { projectTools } = useSession().platform;
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (change: StyleChange) => projectTools!.changeStyle(change),
    onSuccess: (kit) => queryClient.setQueryData(KEY, known(kit)),
  });
}

/** The colors of the brand, then the others. */
export function useBrandColors(others: readonly string[]): readonly string[] {
  const { colors } = useStyleKit();
  return useMemo(() => [...colors, ...others.filter((color) => !colors.includes(color))], [colors, others]);
}

/** The fonts of the brand, those of the user, and then those of the app. */
export function useBrandFonts(): readonly TextFont[] {
  const { fonts, ownFonts } = useStyleKit();
  return useMemo(() => {
    const ids = [...fonts, ...ownFonts.filter((font) => !font.removed).map((font) => font.id), ...TEXT_FONTS.map((font) => font.id)];
    return [...new Set(ids)].flatMap((id) => fontById(id) ?? []);
  }, [fonts, ownFonts]);
}
