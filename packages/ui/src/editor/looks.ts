import type { ClipColorEffects } from '@acp/contracts';

export interface Look {
  id: string;
  label: string;
  color: ClipColorEffects;
}

/** One-tap settings of the three colour sliders, so a look can still be adjusted afterwards. */
export const LOOKS: Look[] = [
  { id: 'none', label: 'Original', color: { brightness: 0, contrast: 1, saturation: 1 } },
  { id: 'vivid', label: 'Vivid', color: { brightness: 0.02, contrast: 1.08, saturation: 1.45 } },
  { id: 'punch', label: 'Punch', color: { brightness: 0, contrast: 1.28, saturation: 1.2 } },
  { id: 'bright', label: 'Bright', color: { brightness: 0.1, contrast: 1.02, saturation: 1.1 } },
  { id: 'soft', label: 'Soft', color: { brightness: 0.05, contrast: 0.84, saturation: 0.9 } },
  { id: 'faded', label: 'Faded', color: { brightness: 0.06, contrast: 0.76, saturation: 0.55 } },
  { id: 'moody', label: 'Moody', color: { brightness: -0.09, contrast: 1.2, saturation: 0.72 } },
  { id: 'mono', label: 'Black and white', color: { brightness: 0, contrast: 1.06, saturation: 0 } },
  { id: 'noir', label: 'Noir', color: { brightness: -0.05, contrast: 1.5, saturation: 0 } },
];

const same = (a: number, b: number) => Math.abs(a - b) < 0.005;

/** The look a clip has now, or undefined once a slider was moved. */
export function lookOf(color: ClipColorEffects): Look | undefined {
  return LOOKS.find(
    (look) =>
      same(look.color.brightness, color.brightness) &&
      same(look.color.contrast, color.contrast) &&
      same(look.color.saturation, color.saturation),
  );
}
