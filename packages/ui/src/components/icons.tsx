import type { ReactNode } from 'react';

/**
 * The app's own icon set: 24 unit grid, 1.75 unit stroke, round joins. Solid shapes are reserved for transport
 * controls, where a filled glyph reads faster than an outline.
 */
const glyphs = {
  play: (
    <path
      d="M8 5.2v13.6a.6.6 0 0 0 .92.5l10.5-6.8a.6.6 0 0 0 0-1L8.92 4.7a.6.6 0 0 0-.92.5Z"
      fill="currentColor"
      stroke="none"
    />
  ),
  pause: (
    <g fill="currentColor" stroke="none">
      <rect x="6.5" y="5" width="4" height="14" rx="0.8" />
      <rect x="13.5" y="5" width="4" height="14" rx="0.8" />
    </g>
  ),
  stop: <rect x="6" y="6" width="12" height="12" rx="1.5" fill="currentColor" stroke="none" />,
  toStart: (
    <>
      <path d="M6 5.5v13" />
      <path
        d="M18.5 6.4v11.2a.5.5 0 0 1-.78.42L9.6 12.42a.5.5 0 0 1 0-.84l8.12-5.6a.5.5 0 0 1 .78.42Z"
        fill="currentColor"
        stroke="none"
      />
    </>
  ),
  toEnd: (
    <>
      <path d="M18 5.5v13" />
      <path
        d="M5.5 6.4v11.2a.5.5 0 0 0 .78.42l8.12-5.6a.5.5 0 0 0 0-.84l-8.12-5.6a.5.5 0 0 0-.78.42Z"
        fill="currentColor"
        stroke="none"
      />
    </>
  ),
  stepBack: <path d="m13.5 6-6 6 6 6M17.5 9v6" />,
  stepForward: <path d="m10.5 6 6 6-6 6M6.5 9v6" />,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  undo: <path d="M8.5 5 4 9.5 8.5 14M4.5 9.5H14a5 5 0 0 1 0 10h-3.5" />,
  redo: <path d="M15.5 5 20 9.5 15.5 14M19.5 9.5H10a5 5 0 0 0 0 10h3.5" />,
  cursor: <path d="M6 4.5 18.5 11.4l-5.6 1.7-2.6 5.4L6 4.5Z" />,
  split: (
    <>
      <path d="M12 3.5v17" />
      <path d="M8 7H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h3M16 7h3a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1h-3" />
    </>
  ),
  blade: <path d="M4.5 10 14 4.5l5.5 5.5L10 19.5 4.5 14v-4ZM9.5 11.5l3 3" />,
  link: (
    <path d="M10 14a4 4 0 0 0 5.7 0l3.1-3.1a4 4 0 0 0-5.7-5.7l-1.2 1.2M14 10a4 4 0 0 0-5.7 0l-3.1 3.1a4 4 0 0 0 5.7 5.7l1.2-1.2" />
  ),
  unlink: (
    <path d="m16.8 13 2-2.1a4 4 0 0 0-5.7-5.7l-2 2M7.2 11l-2 2.1a4 4 0 0 0 5.7 5.7l2-2M4.5 4.5l15 15" />
  ),
  magnet: <path d="M5 4.5h4V12a3 3 0 0 0 6 0V4.5h4V12a7 7 0 0 1-14 0V4.5ZM5 8.5h4M15 8.5h4" />,
  trash: (
    <path d="M4 7h16M9 7V4.8a.8.8 0 0 1 .8-.8h4.4a.8.8 0 0 1 .8.8V7M6 7l.8 12.1a1 1 0 0 0 1 .9h8.4a1 1 0 0 0 1-.9L18 7M10 11v5M14 11v5" />
  ),
  fit: <path d="M4 5v14M20 5v14M7.5 12h9M10 9l-3 3 3 3M14 9l3 3-3 3" />,
  zoomIn: <path d="M11 4.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM20 20l-4.4-4.4M11 8.5v5M8.5 11h5" />,
  zoomOut: <path d="M11 4.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM20 20l-4.4-4.4M8.5 11h5" />,
  search: <path d="M11 4.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM20 20l-4.4-4.4" />,
  film: (
    <path d="M5 4.5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-13a1 1 0 0 1 1-1ZM8 4.5v15M16 4.5v15M4 9.5h4M4 14.5h4M16 9.5h4M16 14.5h4" />
  ),
  music: (
    <>
      <circle cx="7" cy="17.5" r="2.5" />
      <circle cx="17" cy="15.5" r="2.5" />
      <path d="M9.5 17.5V6.5l10-2v11" />
    </>
  ),
  audio: <path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 10.5v3" />,
  image: (
    <>
      <path d="M5 4.5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-13a1 1 0 0 1 1-1ZM4.5 17l5.4-5.4 7.6 7.6M14 15.7l2.5-2.5 3.3 3.3" />
      <circle cx="15" cy="9" r="1.4" />
    </>
  ),
  grid: <path d="M4.5 4.5h6v6h-6zM13.5 4.5h6v6h-6zM4.5 13.5h6v6h-6zM13.5 13.5h6v6h-6z" />,
  list: <path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" />,
  sort: <path d="M8 5v14M4.5 15.5 8 19l3.5-3.5M16 19V5M12.5 8.5 16 5l3.5 3.5" />,
  import: <path d="M12 4v10.5M7.5 10.5 12 15l4.5-4.5M4.5 16v2.5a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1V16" />,
  export: <path d="M12 15V4.5M7.5 8.5 12 4l4.5 4.5M4.5 14v4.5a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1V14" />,
  volume: (
    <path d="M4.5 9.5v5h3.2l4.3 3.8V5.7L7.7 9.5H4.5ZM15.5 9.2a4 4 0 0 1 0 5.6M18 6.8a7.4 7.4 0 0 1 0 10.4" />
  ),
  mute: <path d="M4.5 9.5v5h3.2l4.3 3.8V5.7L7.7 9.5H4.5ZM16 9.8l4.4 4.4M20.4 9.8 16 14.2" />,
  eye: (
    <>
      <path d="M3 12s3.2-6 9-6 9 6 9 6-3.2 6-9 6-9-6-9-6Z" />
      <circle cx="12" cy="12" r="2.6" />
    </>
  ),
  eyeOff: (
    <path d="M9.6 6.3A9 9 0 0 1 12 6c5.8 0 9 6 9 6a15 15 0 0 1-2.7 3.4M6.2 7.8A15 15 0 0 0 3 12s3.2 6 9 6a8.7 8.7 0 0 0 4-1M10.2 10.2a2.6 2.6 0 0 0 3.6 3.6M4.5 4.5l15 15" />
  ),
  lock: (
    <path d="M6.5 11h11a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1ZM8 11V8a4 4 0 0 1 8 0v3" />
  ),
  unlock: (
    <path d="M6.5 11h11a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1ZM8 11V7.5a4 4 0 0 1 7.7-1.5" />
  ),
  more: (
    <g fill="currentColor" stroke="none">
      <circle cx="6" cy="12" r="1.5" />
      <circle cx="12" cy="12" r="1.5" />
      <circle cx="18" cy="12" r="1.5" />
    </g>
  ),
  chevronLeft: <path d="m14.5 6-6 6 6 6" />,
  chevronDown: <path d="m6 9.5 6 6 6-6" />,
  chevronRight: <path d="m9.5 6 6 6-6 6" />,
  arrowUp: <path d="M12 19V5M6 11l6-6 6 6" />,
  camera: <path d="M4.5 6.5h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1ZM14.5 10.5l6-3v9l-6-3" />,
  screen: <path d="M4.5 5h15a1 1 0 0 1 1 1v9.5a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1ZM12 16.5v3M8.5 19.5h7" />,
  mic: (
    <path d="M12 4a2.8 2.8 0 0 0-2.8 2.8v4.7a2.8 2.8 0 0 0 5.6 0V6.8A2.8 2.8 0 0 0 12 4ZM6 11.5a6 6 0 0 0 12 0M12 17.5v3" />
  ),
  captions: <path d="M5 5.5h14a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1ZM7.5 12H11M14 12h2.5M7.5 15.2h2.2M12.7 15.2h3.8" />,
  transcript: <path d="M5 4.5h14v15H5zM8 8.5h3.5M14 8.5h2M8 12h2M12.5 12H16M8 15.5h5" />,
  assistant: (
    <path d="M4 6.5h10M4 12h5.5M4 17.5h7M17 9.5l1.2 3.3 3.3 1.2-3.3 1.2L17 18.5l-1.2-3.3-3.3-1.2 3.3-1.2L17 9.5Z" />
  ),
  sliders: (
    <path d="M4 7.5h8.8M17.2 7.5H20M4 16.5h2.8M11.2 16.5H20M15 5.3a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4ZM9 14.3a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4Z" />
  ),
  bin: <path d="M4 18.5v-12a1 1 0 0 1 1-1h4.2l2 2.3H19a1 1 0 0 1 1 1v9.7a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1Z" />,
  keyboard: (
    <path d="M4 6.5h16a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1ZM7 10.3h.01M10.3 10.3h.01M13.7 10.3h.01M17 10.3h.01M8.5 14h7" />
  ),
  reset: <path d="M5 5v4.5h4.5M5.4 9.5A7.5 7.5 0 1 1 4.5 13" />,
  warning: <path d="M12 4.5 3.6 18.6a.6.6 0 0 0 .5.9h15.8a.6.6 0 0 0 .5-.9L12 4.5ZM12 10v4M12 16.8h.01" />,
  info: <path d="M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16ZM12 11v5M12 8.2h.01" />,
  edit: (
    <path d="M4.5 19.5 5.6 15 15.7 4.9a1.5 1.5 0 0 1 2.1 0l1.3 1.3a1.5 1.5 0 0 1 0 2.1L9 18.4l-4.5 1.1ZM14 6.6l3.4 3.4" />
  ),
  clock: <path d="M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16ZM12 7.5V12l3 2" />,
  markIn: <path d="M14 5H9.5v14H14M13 12h6" />,
  markOut: <path d="M10 5h4.5v14H10M11 12H5" />,
  text: <path d="M5 7.5V5h14v2.5M12 5v14M9 19h6" />,
  filter: (
    <>
      <circle cx="9" cy="9.5" r="5" />
      <circle cx="15" cy="9.5" r="5" />
      <circle cx="12" cy="14.8" r="5" />
    </>
  ),
  transition: <path d="M4 5.5h7v13H4zM13 5.5h7v13h-7M8 12h8M13.5 9.5 16 12l-2.5 2.5" />,
  effects: <path d="M11 4.5 12.8 10l5.5 1.8-5.5 1.8L11 19l-1.8-5.4L3.7 11.8 9.2 10 11 4.5ZM18.5 4v4M16.5 6h4M19 16.5v3M17.5 18h3" />,
  sticker: <path d="M12.5 4H7a3 3 0 0 0-3 3v10a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-5.5M12.5 4 20 11.5M12.5 4v4.5a3 3 0 0 0 3 3H20" />,
  card: <path d="M4 6h16v12H4zM7.5 10l1.5 1.5 2.5-3M14 10.5h3.5M7.5 15h10" />,
  template: <path d="M4.5 5h15v5h-15zM4.5 13h6.5v6H4.5zM14 13h5.5v6H14z" />,
  deleteGap: <path d="M5 6h14M9.5 6V4h5v2M7 6l.6 7.5h8.8L17 6M3 19h7M7.5 16.5 10 19l-2.5 2.5M21 19h-7M16.5 16.5 14 19l2.5 2.5" />,
  marker: <path d="M7 4.5h10v9.5l-5 5.5-5-5.5V4.5Z" />,
  copy: <path d="M9 8.5h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1ZM5 15.5v-10a1 1 0 0 1 1-1h9" />,
  closeGaps: <path d="M3.5 6v12M20.5 6v12M6 12h4.5M8.5 9.5 11 12l-2.5 2.5M18 12h-4.5M15.5 9.5 13 12l2.5 2.5" />,
  menu: <path d="M4.5 7h15M4.5 12h15M4.5 17h15" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof glyphs;

export function Icon({ name, size = 16, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      {glyphs[name]}
    </svg>
  );
}
