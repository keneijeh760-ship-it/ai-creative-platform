import { type KeyboardEvent, type PointerEvent, useCallback, useEffect, useState } from 'react';

export interface PanelLayout {
  mediaWidth: number;
  inspectorWidth: number;
  assistantWidth: number;
  timelineHeight: number;
  media: boolean;
  inspector: boolean;
  assistant: boolean;
}

export type PanelSize = 'mediaWidth' | 'inspectorWidth' | 'assistantWidth' | 'timelineHeight';

export const PANEL_LIMITS: Record<PanelSize, { min: number; max: number }> = {
  mediaWidth: { min: 200, max: 620 },
  inspectorWidth: { min: 232, max: 480 },
  assistantWidth: { min: 272, max: 560 },
  timelineHeight: { min: 200, max: 900 },
};

const VIEWER_MIN_WIDTH = 300;
const UPPER_MIN_HEIGHT = 240;
const TOP_BAR = 44;
const STORAGE_KEY = 'acp.editor.layout.v1';

export function defaultLayout(width: number, height: number): PanelLayout {
  return {
    mediaWidth: Math.round(Math.min(360, Math.max(220, width * 0.19))),
    inspectorWidth: width >= 1600 ? 304 : 264,
    assistantWidth: width >= 1600 ? 360 : 304,
    timelineHeight: Math.round((height - TOP_BAR) * 0.44),
    media: true,
    inspector: true,
    assistant: width >= 1240,
  };
}

/**
 * Keeps the viewer usable at any window size. Stored sizes are preferences; what is drawn is always clamped,
 * so a layout saved on a large display still opens correctly in a small window.
 */
export function fitLayout(layout: PanelLayout, width: number, height: number): PanelLayout {
  const clamp = (key: PanelSize, value: number) =>
    Math.min(PANEL_LIMITS[key].max, Math.max(PANEL_LIMITS[key].min, value));
  const next = { ...layout };
  next.mediaWidth = clamp('mediaWidth', layout.mediaWidth);
  next.inspectorWidth = clamp('inspectorWidth', layout.inspectorWidth);
  next.assistantWidth = clamp('assistantWidth', layout.assistantWidth);
  let over =
    (next.media ? next.mediaWidth : 0) +
    (next.inspector ? next.inspectorWidth : 0) +
    (next.assistant ? next.assistantWidth : 0) +
    VIEWER_MIN_WIDTH -
    width;
  for (const [key, visible] of [
    ['assistantWidth', next.assistant],
    ['mediaWidth', next.media],
    ['inspectorWidth', next.inspector],
  ] as const) {
    if (over <= 0 || !visible) continue;
    const give = Math.min(over, next[key] - PANEL_LIMITS[key].min);
    next[key] -= give;
    over -= give;
  }
  next.timelineHeight = Math.min(
    clamp('timelineHeight', layout.timelineHeight),
    Math.max(PANEL_LIMITS.timelineHeight.min, height - TOP_BAR - UPPER_MIN_HEIGHT),
  );
  return next;
}

/** Null until the person changes something, so the defaults keep following the real window size. */
function readLayout(): PanelLayout | null {
  const base = defaultLayout(window.innerWidth, window.innerHeight);
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<PanelLayout> | null;
    if (!stored) return null;
    const next = { ...base };
    for (const key of Object.keys(PANEL_LIMITS) as PanelSize[]) {
      if (typeof stored[key] === 'number' && Number.isFinite(stored[key])) next[key] = stored[key];
    }
    for (const key of ['media', 'inspector', 'assistant'] as const) {
      if (typeof stored[key] === 'boolean') next[key] = stored[key];
    }
    return next;
  } catch {
    return null;
  }
}

const currentDefault = () => defaultLayout(window.innerWidth, window.innerHeight);

export function usePanelLayout() {
  const [preferred, setPreferred] = useState(readLayout);
  const [size, setSize] = useState(() => ({ width: window.innerWidth, height: window.innerHeight }));

  useEffect(() => {
    const onResize = () => setSize({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    try {
      if (preferred) localStorage.setItem(STORAGE_KEY, JSON.stringify(preferred));
      else localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Storage can be unavailable; the layout then lasts for this session only.
    }
  }, [preferred]);

  const layout = fitLayout(preferred ?? defaultLayout(size.width, size.height), size.width, size.height);
  const resize = useCallback(
    (key: PanelSize, value: number) =>
      setPreferred((current) => ({ ...(current ?? currentDefault()), [key]: value })),
    [],
  );
  const toggle = useCallback(
    (panel: 'media' | 'inspector' | 'assistant') =>
      setPreferred((stored) => {
        const current = stored ?? currentDefault();
        const next = { ...current, [panel]: !current[panel] };
        // Three side panels do not fit a small window, so the inspector and assistant take turns.
        if (next[panel] && window.innerWidth < 1180) {
          if (panel === 'assistant') next.inspector = false;
          if (panel === 'inspector') next.assistant = false;
        }
        return next;
      }),
    [],
  );
  const reset = useCallback(() => setPreferred(null), []);
  return { layout, resize, toggle, reset };
}

/** Draggable divider. Also a focusable separator: arrow keys resize, Home and End jump to the limits. */
export function Resizer({
  label,
  size,
  value,
  edge,
  onResize,
}: {
  label: string;
  size: PanelSize;
  value: number;
  /** Which side of the resized panel the divider sits on. */
  edge: 'start' | 'end';
  onResize: (size: PanelSize, value: number) => void;
}) {
  const vertical = size !== 'timelineHeight';
  const { min, max } = PANEL_LIMITS[size];
  const sign = edge === 'end' ? 1 : -1;
  const set = (next: number) => onResize(size, Math.round(Math.min(max, Math.max(min, next))));

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const handle = e.currentTarget;
    const origin = vertical ? e.clientX : e.clientY;
    handle.setPointerCapture(e.pointerId);
    handle.dataset.dragging = 'true';
    const move = (ev: globalThis.PointerEvent) =>
      set(value + sign * ((vertical ? ev.clientX : ev.clientY) - origin));
    const end = () => {
      delete handle.dataset.dragging;
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', end);
      handle.removeEventListener('pointercancel', end);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 48 : 12;
    const grow = vertical ? 'ArrowRight' : 'ArrowDown';
    const shrink = vertical ? 'ArrowLeft' : 'ArrowUp';
    if (e.key === grow) set(value + sign * step);
    else if (e.key === shrink) set(value - sign * step);
    else if (e.key === 'Home') set(min);
    else if (e.key === 'End') set(max);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <div
      className={`ed-resizer ${vertical ? 'is-vertical' : 'is-horizontal'}`}
      role="separator"
      tabIndex={0}
      aria-label={label}
      aria-orientation={vertical ? 'vertical' : 'horizontal'}
      aria-valuenow={Math.round(value)}
      aria-valuemin={min}
      aria-valuemax={max}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
    />
  );
}
