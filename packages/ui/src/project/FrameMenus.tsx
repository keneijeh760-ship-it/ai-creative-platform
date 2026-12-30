import type { CompositionView } from '@acp/contracts';
import { atSize, PROJECT_FRAME_RATES, PROJECT_SIZES, type ProjectFormat, sizeOf } from '../../../media-local/src/project-format';
import { Icon } from '../components/icons';
import { framesPerSecond } from '../editor/composition';
import { MenuButton } from '../editor/controls';
import type { FrameFormat } from './types';

/** Shows the size and frame rate of the project, and changes them. */
export function FormatMenu({ composition, onChange }: { composition: CompositionView; onChange: (change: ProjectFormat) => void }) {
  const rate = Number(framesPerSecond(composition).toFixed(2));
  const text = `${composition.width} x ${composition.height}, ${rate} fps`;
  const size = sizeOf(composition);
  return (
    <MenuButton
      label={`Size and frame rate: ${text}`}
      className="ed-select ed-viewer-name"
      align="end"
      items={[
        ...PROJECT_SIZES.map(({ id, label }) => {
          const { width, height } = atSize(composition, id);
          return { label, hint: `${width} x ${height}`, checked: id === size, onSelect: () => onChange({ size: id }) };
        }),
        ...PROJECT_FRAME_RATES.map((item, i) => ({
          label: `${item} frames a second`,
          checked: item === rate,
          separated: i === 0,
          onSelect: () => onChange({ frameRate: item }),
        })),
      ]}
    >
      {text}
      <Icon name="chevronDown" size={12} />
    </MenuButton>
  );
}

/** For covers: the frame that is on screen, as the exported video shows it. */
export function SaveFrameMenu({ busy, disabled, onSave }: { busy: boolean; disabled: boolean; onSave: (format: FrameFormat) => void }) {
  return (
    <MenuButton
      label={busy ? 'Making the picture' : 'Save this frame as a picture'}
      align="end"
      disabled={busy || disabled}
      items={[
        { label: 'PNG picture', hint: 'The best quality', onSelect: () => onSave('png') },
        { label: 'JPG picture', hint: 'A smaller file', onSelect: () => onSave('jpg') },
      ]}
    >
      <Icon name="image" />
    </MenuButton>
  );
}
