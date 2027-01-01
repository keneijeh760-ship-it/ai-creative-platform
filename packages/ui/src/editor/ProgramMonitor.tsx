import type { ClipEffects, ClipLayout, CompositionView, TextStyle, TextTitle } from '@acp/contracts';
import {
  type CSSProperties,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { loadCaptionFonts } from '../captionFonts';
import { useStyleKit } from '../project/useStyle';
import { Icon } from '../components/icons';
import { GifPicture } from './GifPicture';
import { captionAt, captionLayout, titleLayout, titlePart } from '../../../media-local/src/frame-layout';
import {
  backdropBlur,
  screenKey,
  SHARPEN,
  SPILL_LIMIT,
  barHeight,
  blendOf,
  blurRadius,
  effectAmount,
  fadeAt,
  flashesAt,
  layoutAt,
  lookMatrix,
  focusAt,
  framePicture,
  glitchAt,
  GLOW,
  glowLight,
  GRAIN,
  grainAt,
  grainPicture,
  lightPicture,
  LIGHTS,
  motionAt,
  motionOf,
  type Placement,
  splitShift,
  svgMatrix,
  vignetteStops,
} from '../../../media-local/src/visual-effects';
import { shownKeys } from '../../../media-local/src/moves';
import { svgTone, toneTables } from '../../../media-local/src/tone';
import { connectGain, disconnectGain, setElementGain, wakeAudio } from './audioOutput';
import {
  colorMatrix,
  covers,
  entryGain,
  framesPerSecond,
  isNeutralColor,
  pictureEnd,
  sourceTime,
  type PlaybackPlan,
  type PlanEntry,
  textFamilies,
  textLayer,
  timecode,
  transformStyle,
  visibleLayers,
} from './composition';
import { IconButton, LiveText, MenuButton } from './controls';
import { cropPart } from '../../../media-local/src/crop';
import { cropStyle, zoomStyle } from './cropStyle';
import { cutoutOf } from '../../../media-local/src/cutout';
import { coverShown, paintHide } from './coverPainter';
import { PreviewMasks } from './previewMasks';
import { hasGraphic } from '../../../media-local/src/graphics';
import { paintGraphic } from './graphicPainter';
import { paintText } from './textPainter';
import { correctDrift, type LiveValue, type PlaybackClock, useTransport } from './playback';

/** A change that is still being made: the effects of one clip, or the text on the video. */
export type LiveEffects =
  | { clipId: string; effects: ClipEffects | null; titles?: undefined; captionStyle?: undefined }
  | { clipId?: undefined; titles?: TextTitle[]; captionStyle?: TextStyle }
  | null;

/** Clips this close to the playhead are loaded and parked on their first frame, so cuts do not flash black. */
const PREROLL_SECONDS = 2.5;
const STALL_LIMIT_MS = 4000;

type Problem = { kind: 'offline' | 'failed'; assetId: string; fileName: string } | null;

function near(entry: PlanEntry, seconds: number): boolean {
  return seconds >= entry.start - PREROLL_SECONDS && seconds < pictureEnd(entry) + 0.1;
}

/** A video that has not decoded its first frame would show its backdrop, which a colour change turns grey. */
function hasPicture(node: HTMLElement): boolean {
  if (node instanceof HTMLVideoElement && node.readyState >= 2) node.dataset.shown = 'true';
  return !(node instanceof HTMLVideoElement) || node.dataset.shown === 'true';
}

const moveStyle = ({ x, y, scale, turn }: Pick<Placement, 'x' | 'y' | 'scale' | 'turn'>) =>
  x === 0 && y === 0 && scale === 1 && !turn ? '' : `translate(${x * 100}%, ${y * 100}%) scale(${scale})${turn ? ` rotate(${turn}deg)` : ''}`;

function setStyle(node: HTMLElement | SVGElement | null, values: Record<string, string>): void {
  if (!node) return;
  for (const [name, value] of Object.entries(values)) if (node.style.getPropertyValue(name) !== value) node.style.setProperty(name, value);
}

/** Every colour on its own, moved apart, and added together again. */
function splitSteps(shift: number): string[] {
  const only = (row: number) => Array.from({ length: 20 }, (_, i) => ((i < 15 ? i === row * 6 : i === 18) ? 1 : 0)).join(' ');
  return [
    '<feOffset dx="0" result="whole"/>',
    ...[-shift, 0, shift].flatMap((dx, i) => [`<feOffset in="whole" dx="${dx}"/>`, `<feColorMatrix type="matrix" values="${only(i)}" result="c${i}"/>`]),
    '<feComposite in="c0" in2="c1" operator="arithmetic" k2="1" k3="1" result="two"/>',
    '<feComposite in="two" in2="c2" operator="arithmetic" k2="1" k3="1"/>',
  ];
}

/** A blur of a full picture. At the edges less of it is there, which shows as opacity, and making that full again evens it out. */
const blurSteps = (across: number, down: number) => [`<feGaussianBlur stdDeviation="${across.toFixed(3)} ${down.toFixed(3)}"/>`, '<feComponentTransfer><feFuncA type="linear" slope="1000"/></feComponentTransfer>'];

/** What changes with the time: torn strips and the blur of a transition or of a changing focus. For full pictures only. */
function movingSteps(effects: ClipEffects | null, moves: readonly Placement[], seconds: number, length: number, width: number, height: number): string {
  const steps: string[] = [];
  const glitch = glitchAt(effectAmount(effects?.videoEffects, 'glitch'), seconds);
  if (glitch) {
    steps.push(
      ...glitch.strips.map((strip, i) => `<feOffset in="SourceGraphic" dx="${strip.x * width}" x="0" y="${strip.y * height}" width="${width}" height="${strip.height * height}" result="s${i}"/>`),
      `<feMerge><feMergeNode in="SourceGraphic"/>${glitch.strips.map((_, i) => `<feMergeNode in="s${i}"/>`).join('')}</feMerge>`,
      ...splitSteps(glitch.split * width),
    );
  }
  const focus = focusAt(effects?.videoEffects, seconds, length);
  const [across, down] = (['x', 'y'] as const).map((axis) => width * moves.reduce((sum, move) => sum + (move.smear?.[axis] ?? 0), focus));
  if (across! > 0.05 || down! > 0.05) steps.push(...blurSteps(across!, down!));
  return steps.join('');
}

/** Pictures of grain and light. The last ones are kept, because every change of the look asks for them again. */
const pictureUrls = new Map<string, string>();
function pictureUrl(key: string, make: () => { width: number; height: number; rgba: Uint8ClampedArray<ArrayBuffer> }): string {
  let url = pictureUrls.get(key);
  if (!url) {
    const { width, height, rgba } = make();
    const canvas = document.createElement('canvas');
    Object.assign(canvas, { width, height });
    canvas.getContext('2d')!.putImageData(new ImageData(rgba, width, height), 0, 0);
    url = `url("${canvas.toDataURL()}")`;
    if (pictureUrls.size > 6) pictureUrls.delete(pictureUrls.keys().next().value!);
    pictureUrls.set(key, url);
  }
  return url;
}

/** The colour steps of a clip as an SVG filter, in the order the exports use. Empty when it changes no colour. */
function colourSteps(effects: ClipEffects | null, width: number): string {
  const steps: string[] = [];
  const key = effects?.layout ? screenKey(effects.videoEffects) : null;
  if (key) {
    const row = (at: number, limited: boolean) => [0, 1, 2].map((i) => (limited ? (i === at ? 0 : SPILL_LIMIT) : i === at ? 1 : 0)).join(' ');
    steps.push(
      `<feColorMatrix in="SourceGraphic" type="matrix" values="${[0, 1, 2].map((at) => `${row(at, at === key.channel)} 0 0`).join(' ')} 0 0 0 1 0" result="limit"/>`,
      '<feBlend in="SourceGraphic" in2="limit" mode="darken" result="clean"/>',
      `<feColorMatrix in="SourceGraphic" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 ${key.alpha.slice(0, 3).join(' ')} 0 ${key.alpha[3]}" result="key"/>`,
      '<feComposite in="clean" in2="key" operator="in"/>',
    );
  }
  if (!isNeutralColor(effects?.color)) steps.push(`<feColorMatrix type="matrix" values="${colorMatrix(effects!.color!).join(' ')}"/>`);
  const tones = toneTables(effects?.look);
  if (tones) steps.push(svgTone(tones));
  const look = lookMatrix(effects?.look);
  if (look) steps.push(`<feColorMatrix type="matrix" values="${svgMatrix(look)}"/>`);
  const shift = splitShift(effectAmount(effects?.videoEffects, 'split')) * width;
  if (shift > 0) steps.push(...splitSteps(shift));
  const sharpen = effects?.layout ? 0 : effectAmount(effects?.videoEffects, 'sharpen') * SHARPEN.most;
  if (sharpen > 0) steps.push('<feOffset dx="0" result="plain"/>', ...blurSteps(SHARPEN.spread * width, SHARPEN.spread * width), `<feComposite in2="plain" operator="arithmetic" k2="${-sharpen}" k3="${1 + sharpen}"/>`);
  const glow = effects?.layout ? 0 : effectAmount(effects?.videoEffects, 'glow');
  if (glow > 0) {
    const { slope, offset } = glowLight(glow);
    const line = (channel: string) => `<feFunc${channel} type="linear" slope="${slope}" intercept="${offset}"/>`;
    steps.push('<feOffset dx="0" result="lit"/>', `<feComponentTransfer>${['R', 'G', 'B'].map(line).join('')}</feComponentTransfer>`, ...blurSteps(GLOW.spread * width, GLOW.spread * width), '<feBlend mode="screen" in2="lit"/>');
  }
  return steps.join('');
}

const layoutStyle = ({ x, y, scale, rotation = 0, flipX, flipY }: ClipLayout) =>
  `translate(${(x - 0.5) * 100}%, ${(y - 0.5) * 100}%) rotate(${rotation}deg) scale(${scale * (flipX ? -1 : 1)}, ${scale * (flipY ? -1 : 1)})`;

/** Shape, border and shadow as pictures for CSS. The same ones are needed on every frame, so the last ones are kept. */
const frameUrls = new Map<string, { shape: string; rim: { url: string; width: number; height: number; margin: number } | null }>();
function framedOf({ mask, frame: around, cutout }: Pick<ClipEffects, 'mask' | 'frame' | 'cutout'>, width: number, height: number) {
  // It would show where the frame was, and not go round the person.
  const frame = cutout ? undefined : around;
  if ((!mask && !frame) || !width || !height) return null;
  const key = JSON.stringify([mask, frame, width, height]);
  let found = frameUrls.get(key);
  if (!found) {
    const paint = (size: { width: number; height: number }, data: (pixels: Uint8ClampedArray) => void) => {
      const canvas = document.createElement('canvas');
      Object.assign(canvas, { width: size.width, height: size.height });
      const context = canvas.getContext('2d')!;
      const pixels = context.createImageData(size.width, size.height);
      data(pixels.data);
      context.putImageData(pixels, 0, 0);
      return `url("${canvas.toDataURL()}")`;
    };
    const { shape, rim } = framePicture(mask, frame, { width, height });
    found = {
      shape: shape ? paint(shape, (pixels) => shape.alpha.forEach((value, i) => (pixels[i * 4 + 3] = value))) : '',
      rim: rim && { width: rim.width, height: rim.height, margin: rim.margin, url: paint(rim, (pixels) => pixels.set(rim.rgba)) },
    };
    if (frameUrls.size > 40) frameUrls.delete(frameUrls.keys().next().value!);
    frameUrls.set(key, found);
  }
  return found;
}
const maskStyle = (url: string | undefined): Record<string, string> =>
  url ? { 'mask-image': url, 'mask-size': 'contain', 'mask-position': 'center', 'mask-repeat': 'no-repeat' } : { 'mask-image': '', 'mask-size': '', 'mask-position': '', 'mask-repeat': '' };

/** Of the source itself, once it is known. */
function sizeOf(node: HTMLElement, entry: PlanEntry): [number, number] {
  const [wide, high] = node instanceof HTMLVideoElement ? [node.videoWidth, node.videoHeight] : node instanceof HTMLImageElement ? [node.naturalWidth, node.naturalHeight] : node instanceof HTMLCanvasElement ? [node.width, node.height] : [0, 0];
  return [wide || (entry.asset?.width ?? 0), high || (entry.asset?.height ?? 0)];
}

/** The part that is left of it after cropping. */
function keptSize(node: HTMLElement, entry: PlanEntry, effects: ClipEffects | null): [number, number] {
  const [width, height] = sizeOf(node, entry);
  const part = cropPart({ width, height }, effects?.crop);
  return [width * part.width, height * part.height];
}
const cropOf = (node: HTMLElement, entry: PlanEntry, effects: ClipEffects | null, frame: { width: number; height: number }) => {
  if (!effects?.crop) return null;
  const [width, height] = sizeOf(node, entry);
  return cropStyle({ width, height }, frame, effects.crop);
};

/** What shows around a clip that does not fill the frame. */
const aroundStyle = (effects: ClipEffects | null, behind: PlanEntry['behind']): string => {
  const { background } = effects ?? {};
  return background && 'color' in background ? background.color : behind?.previewUrl ? `#000 center / cover no-repeat url("${CSS.escape(behind.previewUrl)}")` : '#000';
};

/** The picture of this moment, small, to be shown large and blurred behind the clip. */
function paintBackdrop(canvas: HTMLCanvasElement | null, node: HTMLElement, amount: number, { hide, crop }: ClipEffects, assetId: string): void {
  const [width, height] = node instanceof HTMLVideoElement ? [node.videoWidth, node.videoHeight] : node instanceof HTMLImageElement ? [node.naturalWidth, node.naturalHeight] : node instanceof HTMLCanvasElement ? [node.width, node.height] : [0, 0];
  if (!canvas || amount <= 0 || !width || !height) return;
  const wide = Math.round((240 * canvas.clientWidth) / Math.max(canvas.clientWidth, canvas.clientHeight)) || 1;
  const high = Math.round((240 * canvas.clientHeight) / Math.max(canvas.clientWidth, canvas.clientHeight)) || 1;
  if (canvas.width !== wide || canvas.height !== high) Object.assign(canvas, { width: wide, height: high });
  const part = cropPart({ width, height }, crop);
  const cover = Math.max(wide / (width * part.width), high / (height * part.height));
  const place = [wide / 2 - (part.x + part.width / 2) * width * cover, high / 2 - (part.y + part.height / 2) * height * cover, width * cover, height * cover] as const;
  const context = canvas.getContext('2d');
  context?.drawImage(node as HTMLVideoElement | HTMLImageElement | HTMLCanvasElement, ...place);
  if (context) coverShown(context, node, hide, assetId, place);
}

const moving = (style: TextStyle | undefined) => Boolean(style?.highlight || style?.highlightBox || style?.animation);

function mountedAt(plan: PlaybackPlan, seconds: number): PlanEntry[] {
  return plan.entries.filter(
    (entry) => entry.media !== 'offline' && (entry.hasPicture || entry.hasSound) && near(entry, seconds),
  );
}

export function ProgramMonitor({
  composition,
  plan,
  clock,
  live,
  volume,
  muted,
  zoom,
  onRelink,
}: {
  composition: CompositionView;
  plan: PlaybackPlan;
  clock: PlaybackClock;
  live: LiveValue<LiveEffects>;
  volume: number;
  muted: boolean;
  zoom: number | null;
  onRelink: (assetId: string) => void;
}) {
  const [mounted, setMounted] = useState<PlanEntry[]>(() => mountedAt(plan, clock.getTime()));
  const [problem, setProblem] = useState<Problem>(null);
  const layers = useRef(new Map<string, HTMLElement>());
  const filters = useRef(new Map<string, SVGFilterElement>());
  const stage = useRef<HTMLDivElement>(null);
  const failed = useRef(new Set<string>());
  const caption = useRef<HTMLCanvasElement>(null);
  const shownCaption = useRef('');
  /** Text behind people, which lies under the cut-out clips. */
  const captionBehind = useRef<HTMLCanvasElement>(null);
  const shownBehind = useRef('');
  const masks = useRef<PreviewMasks | null>(null);
  const stalledSince = useRef<number | null>(null);
  const latest = useRef({ composition, plan, volume, muted, mounted });
  latest.current = { composition, plan, volume, muted, mounted };

  const effectsOf = useCallback(
    (entry: PlanEntry) => {
      const draft = live.get();
      return draft?.clipId === (entry.soundOf ?? entry.clip.id) ? draft.effects : entry.clip.effects;
    },
    [live],
  );

  const sync = useCallback(() => {
    const { plan: current, volume: level, muted: silent, mounted: shown } = latest.current;
    const seconds = clock.getTime();
    const { playing, rate } = clock.getState();
    const layersNow = visibleLayers(current, seconds, effectsOf);
    const visible = layersNow[layersNow.length - 1]?.entry ?? null;

    const wanted = mountedAt(current, seconds);
    if (wanted.length !== shown.length || wanted.some((entry, i) => entry !== shown[i])) setMounted(wanted);

    let nextProblem: Problem = null;
    if (visible && (visible.media === 'offline' || failed.current.has(visible.clip.assetId))) {
      nextProblem = {
        kind: visible.media === 'offline' ? 'offline' : 'failed',
        assetId: visible.clip.assetId,
        fileName: visible.asset?.fileName ?? visible.clip.label ?? 'This file',
      };
    }
    setProblem((before) =>
      before?.kind === nextProblem?.kind && before?.assetId === nextProblem?.assetId ? before : nextProblem,
    );

    for (const entry of shown) {
      const node = layers.current.get(entry.clip.id);
      if (!node) continue;
      const active = seconds >= entry.start && seconds < pictureEnd(entry);
      if (entry.hasPicture) {
        const at = layersNow.findIndex((layer) => layer.entry === entry);
        const layer = layersNow[at];
        const frame = node.parentElement!.parentElement!;
        const effects = effectsOf(entry);
        setStyle(frame, { visibility: layer ? 'visible' : 'hidden' });
        if (layer) {
          const local = seconds - entry.start;
          const length = entry.end - entry.start;
          const dimmed = fadeAt(local, length, effects?.fadeInSeconds, effects?.fadeOutSeconds);
          const layout = effects?.layout && layoutAt(effects.layout, shownKeys(effects, length), local);
          if (layout) setStyle(node, { transform: `${layoutStyle(layout)} ${cropOf(node, entry, effects, latest.current.composition)?.transform ?? ''}`, 'transform-origin': '' });
          const [wide, high] = keptSize(node, entry, effects);
          const rim = layout && framedOf(effects!, wide, high)?.rim;
          const { width: across, height: down } = latest.current.composition;
          // The picture and its rim are both fitted into the frame, and the rim is the larger of the two.
          const grow = rim ? (Math.min(across / wide, down / high) * (Math.min(wide, high) * 2 * rim.margin + wide)) / (Math.min(across / rim.width, down / rim.height) * rim.width) : 1;
          setStyle(frame.querySelector<HTMLElement>('.ed-rim'), { 'background-image': rim ? rim.url : '', transform: rim ? layoutStyle({ ...layout!, scale: layout!.scale * grow }) : '' });
          setStyle(frame, { 'mix-blend-mode': (layout && blendOf(effects?.blend)?.css) ?? '' });
          const { clientWidth, clientHeight } = stage.current!;
          const moving = layout ? '' : movingSteps(effects, layer.moves, local, length, clientWidth, clientHeight);
          const filter = filters.current.get(`move-${entry.clip.id}`);
          if (filter && filter.dataset.steps !== moving) {
            filter.dataset.steps = moving;
            filter.innerHTML = moving;
          }
          const corners = layer.moves.find((move) => move.corners)?.corners;
          setStyle(frame, { filter: moving ? `url("#move-${entry.clip.id}")` : '', 'border-radius': corners ? `${corners * clientWidth}px` : '' });
          const place = grainAt(local);
          setStyle(frame.querySelector<HTMLElement>('.ed-grain'), { 'background-position': `${place.x * 100}% ${place.y * 100}%` });
          const lit = LIGHTS.filter((light) => effectAmount(effects?.videoEffects, light.id) > 0).map((light) => light.at(local));
          setStyle(frame.querySelector<HTMLElement>('.ed-light'), { 'background-position': lit.map(({ x, y }) => `${x * 100}% ${y * 100}%`).join(', ') });
          const circle = layer.moves.find((move) => move.circle !== undefined)?.circle;
          const motion = layout ? undefined : motionOf(effects?.motion);
          const hidden = layer.moves.find((move) => move.hidden)?.hidden;
          setStyle(frame, {
            'z-index': String(at + 1),
            transform: layer.moves.map(moveStyle).reverse().filter(Boolean).join(' '),
            opacity: String(layer.moves.reduce((all, move) => all * move.opacity, layout ? dimmed * (layout.opacity ?? 1) : 1)),
            'clip-path': hidden ? `inset(${[hidden.top, hidden.right, hidden.bottom, hidden.left].map((share) => `${share * 100}%`).join(' ')})` : circle !== undefined ? `circle(${((circle * 100) / Math.SQRT2).toFixed(3)}% at 50% 50%)` : '',
          });
          setStyle(frame.querySelector<HTMLElement>('.ed-layer'), {
            visibility: layer.shown && hasPicture(node) ? 'inherit' : 'hidden',
            transform: motion ? moveStyle(motionAt(motion, local, length)) : '',
          });
          if (!layout) paintBackdrop(frame.querySelector<HTMLCanvasElement>('.ed-backdrop'), node, effectAmount(effects?.videoEffects, 'backdrop'), effects ?? {}, entry.clip.assetId);
          const cutout = entry.person && node instanceof HTMLVideoElement ? cutoutOf(effects) : null;
          const person = cutout ? masks.current?.at(entry.clip.id, entry.person!.previewUrl, cutout, node as HTMLVideoElement) ?? null : undefined;
          paintHide(frame.querySelector<HTMLCanvasElement>('.ed-hide'), node, effects?.hide, entry.clip.assetId, person);
          for (const cover of frame.querySelectorAll<HTMLElement>('.ed-cover')) setStyle(cover, { visibility: layer.shown ? 'inherit' : 'hidden' });
          const lights = layout ? [] : flashesAt(effects?.videoEffects, local).filter(({ opacity }) => opacity > 0);
          const light = ({ color, opacity }: { color: string; opacity: number }) => `color-mix(in srgb, ${color} ${(opacity * 100).toFixed(2)}%, transparent)`;
          // The first in a list of pictures is on top.
          setStyle(frame.querySelector<HTMLElement>('.ed-flash'), { 'background-image': lights.map((item) => `linear-gradient(${light(item)}, ${light(item)})`).reverse().join(', ') });
          const dark = layout ? 0 : 1 - dimmed;
          setStyle(frame.querySelector<HTMLElement>('.ed-shade'), {
            background: layer.shade?.color ?? '#000',
            opacity: String(layer.shade?.opacity ?? dark),
          });
        }
      }
      if (!(node instanceof HTMLMediaElement)) continue;

      const target = sourceTime(entry, seconds);
      const length = Number.isFinite(node.duration) ? node.duration : Number.POSITIVE_INFINITY;
      const holding = target >= length - 0.02;
      setElementGain(node, silent ? 0 : level * entryGain(entry, effectsOf(entry), current, seconds));

      if (active && playing && !holding && entry.speed > 0) {
        const fix = correctDrift(node.currentTime, target, rate * entry.speed);
        if (fix.seekTo !== null && !node.seeking) node.currentTime = fix.seekTo;
        if (node.playbackRate !== fix.rate) node.playbackRate = fix.rate;
        if (node.paused) void node.play().catch(() => undefined);
      } else {
        if (!node.paused) node.pause();
        const rest = Math.min(holding ? Math.max(0, length - 0.02) : target, length);
        // A hair past the frame boundary, so rounding never lands on the frame before.
        if (!node.seeking && node.readyState > 0 && Math.abs(node.currentTime - (rest + 0.001)) > 0.004)
          node.currentTime = rest + 0.001;
      }
    }

    const { composition: frame } = latest.current;
    const draft = live.get();
    masks.current?.keep(new Set(shown.filter((entry) => entry.person).map((entry) => entry.clip.id)));
    type Text = { key: string; paint: (context: CanvasRenderingContext2D, width: number) => void; text: string };
    const texts: Text[] = [];
    const behind: Text[] = [];
    for (const { entry } of layersNow) {
      const captions = seconds < entry.end ? effectsOf(entry)?.captions : undefined;
      const style = draft?.captionStyle ?? captions?.style;
      const cue = captions && captionAt(captions.cues, style, seconds - entry.start);
      if (!captions || !cue) continue;
      const local = seconds - entry.start - cue.startSeconds;
      texts.push({
        key: JSON.stringify([captions.preset, style, cue, moving(style) ? local : 0]),
        text: cue.text,
        paint: (context, width) =>
          paintText(context, captionLayout(captions.preset, frame, style), cue, style, width, local),
      });
    }
    for (const title of draft?.titles ?? frame.titles ?? []) {
      const local = seconds - title.startSeconds;
      if (local < 0 || local >= title.durationSeconds) continue;
      (title.behind ? behind : texts).push({
        key: JSON.stringify([title, title.graphic || moving(title.style) ? local : 0]),
        text: title.text,
        paint: (context, width) =>
          hasGraphic(title) ? paintGraphic(context, title, frame, width, local) : paintText(context, titleLayout(frame, title.style), titlePart(title), title.style, width, local),
      });
    }
    const cutLayer = textLayer(current);
    const over = layersNow.findIndex(({ entry }) => entry.layer >= cutLayer);
    // The canvas comes before the clips on the page, so at the same height it lies under the clip.
    setStyle(captionBehind.current, { 'z-index': String((over < 0 ? layersNow.length : over) + 1) });
    for (const [canvas, list, last] of [[captionBehind.current, behind, shownBehind], [caption.current, texts, shownCaption]] as const) {
      if (!canvas) continue;
      const width = Math.round(canvas.clientWidth * window.devicePixelRatio);
      const height = Math.round((width * frame.height) / frame.width);
      const wanted = list.length > 0 ? `${width}x${height} ${list.map((item) => item.key).join(' ')}` : '';
      if (last.current !== wanted) {
        last.current = wanted;
        // Setting the size also clears it.
        canvas.width = Math.max(1, width);
        canvas.height = Math.max(1, height);
        // For screen readers, which cannot read what is drawn.
        canvas.textContent = list.map((item) => item.text).join('\n');
        const context = list.length > 0 ? canvas.getContext('2d') : null;
        if (context) for (const item of list) item.paint(context, width);
      }
    }
  }, [clock, effectsOf, live]);

  // Fonts of the user are known once this is read.
  useStyleKit();
  // A caption drawn before its font arrived has the wrong width and line breaks.
  const families = textFamilies(composition).join('|');
  useEffect(() => {
    if (!families) return;
    let open = true;
    loadCaptionFonts(document.fonts, families.split('|'))
      .then(() => {
        if (!open) return;
        shownCaption.current = '';
        shownBehind.current = '';
        sync();
      })
      .catch(() => undefined);
    return () => {
      open = false;
    };
  }, [families, sync]);

  useEffect(() => {
    const own = (masks.current = new PreviewMasks(sync));
    sync();
    return () => own.keep(new Set());
  }, [sync]);

  const paintLooks = useCallback(() => {
    for (const entry of latest.current.mounted) {
      const node = layers.current.get(entry.clip.id);
      if (!node || !entry.hasPicture) continue;
      const effects = effectsOf(entry);
      const layer = node.parentElement!;
      const frame = layer.parentElement!;
      const { layout } = effects ?? {};
      const crop = cropOf(node, entry, effects, latest.current.composition);
      const style = layout ? null : crop ? { transform: `${zoomStyle(effects?.transform)} ${crop.transform}`, transformOrigin: '' } : transformStyle(effects?.transform);
      // A picture on top can move, so it is placed with the time.
      if (!layout) setStyle(node, { transform: style?.transform ?? '', 'transform-origin': style?.transformOrigin ?? '' });
      const shape = layout ? framedOf(effects!, ...keptSize(node, entry, effects))?.shape : '';
      // The shape also hides what was cut off. Both together leave a thin line at the edge.
      setStyle(node, { ...maskStyle(shape), ...(shape ? crop?.mask : {}), 'clip-path': shape ? '' : (crop?.clip ?? '') });
      const steps = colourSteps(effects, stage.current?.clientWidth ?? 0);
      const filter = filters.current.get(`look-${entry.clip.id}`);
      if (filter && filter.dataset.steps !== steps) {
        filter.dataset.steps = steps;
        filter.innerHTML = steps;
      }
      const backdrop = layout ? 0 : effectAmount(effects?.videoEffects, 'backdrop');
      setStyle(layer.querySelector<HTMLElement>('.ed-backdrop'), { display: backdrop > 0 ? 'block' : 'none', filter: `blur(${backdropBlur(backdrop) * 100}cqw)` });
      setStyle(layer, { filter: steps ? `url("#look-${entry.clip.id}")` : '', background: layout ? 'none' : aroundStyle(effects, entry.behind) });
      const amount = (id: 'blur' | 'vignette' | 'bars') => (layout ? 0 : effectAmount(effects?.videoEffects, id));
      const blur = amount('blur');
      setStyle(frame.querySelector<HTMLElement>('.ed-blur'), { 'backdrop-filter': blur > 0 ? `blur(${blurRadius(blur) * 100}cqw)` : '' });
      const grain = layout ? 0 : effectAmount(effects?.videoEffects, 'grain');
      setStyle(frame.querySelector<HTMLElement>('.ed-grain'), { 'background-image': grain > 0 ? pictureUrl(`grain ${grain} ${latest.current.composition.width}x${latest.current.composition.height}`, () => grainPicture(grain, latest.current.composition)) : '', 'background-size': `${GRAIN.size * 100}% ${GRAIN.size * 100}%` });
      const lights = layout ? [] : LIGHTS.map((light) => ({ light, amount: effectAmount(effects?.videoEffects, light.id) })).filter(({ amount: strong }) => strong > 0);
      setStyle(frame.querySelector<HTMLElement>('.ed-light'), {
        'background-image': lights.map(({ light, amount: strong }) => pictureUrl(`${light.id} ${strong}`, () => lightPicture(light, strong))).join(', '),
        'background-size': lights.map(({ light }) => `${light.size * 100}% ${light.size * 100}%`).join(', '),
      });
      const edges = vignetteStops(amount('vignette')).map(({ at, opacity }) => `rgb(0 0 0 / ${opacity.toFixed(4)}) ${(at * 100).toFixed(2)}%`);
      const bar = barHeight(amount('bars')) * 100;
      const bars = `linear-gradient(#000 ${bar}%, transparent ${bar}%, transparent ${100 - bar}%, #000 ${100 - bar}%)`;
      setStyle(frame.querySelector<HTMLElement>('.ed-edges'), {
        'background-image': [...(bar > 0 ? [bars] : []), ...(amount('vignette') > 0 ? [`radial-gradient(ellipse farthest-corner, ${edges.join(', ')})`] : [])].join(', '),
      });
    }
  }, [effectsOf]);

  useLayoutEffect(() => {
    paintLooks();
    sync();
  }, [composition, mounted, plan, volume, muted, paintLooks, sync]);

  // Text and colour split are drawn in pixels, so a new size of the stage draws them again.
  useEffect(() => {
    const observer = new ResizeObserver(() => {
      paintLooks();
      sync();
    });
    observer.observe(stage.current!);
    return () => observer.disconnect();
  }, [paintLooks, sync]);
  useEffect(() => clock.subscribeTime(sync), [clock, sync]);
  useEffect(
    () =>
      clock.subscribeState(() => {
        if (clock.getState().playing) wakeAudio();
        sync();
      }),
    [clock, sync],
  );
  useEffect(
    () =>
      live.subscribe(() => {
        paintLooks();
        sync();
      }),
    [live, paintLooks, sync],
  );

  useEffect(() => {
    clock.isBuffering = () => {
      const seconds = clock.getTime();
      const waiting = latest.current.mounted.some((entry) => {
        const node = layers.current.get(entry.clip.id);
        return (
          node instanceof HTMLMediaElement &&
          covers(entry, seconds) &&
          !failed.current.has(entry.clip.assetId) &&
          !node.ended &&
          (node.seeking || node.readyState < 3)
        );
      });
      if (!waiting) {
        stalledSince.current = null;
        return false;
      }
      stalledSince.current ??= performance.now();
      return performance.now() - stalledSince.current < STALL_LIMIT_MS;
    };
    return () => {
      clock.isBuffering = () => false;
    };
  }, [clock]);

  const attach = (entry: PlanEntry) => (node: HTMLElement | null) => {
    if (!node) return;
    layers.current.set(entry.clip.id, node);
    if (node instanceof HTMLMediaElement) {
      if (!node.getAttribute('src')) node.src = entry.asset!.previewUrl;
      connectGain(node);
    }
    return () => {
      layers.current.delete(entry.clip.id);
      if (node instanceof HTMLMediaElement) {
        node.pause();
        disconnectGain(node);
        // Releases the decoder now instead of at the next garbage collection.
        node.removeAttribute('src');
        node.load();
      }
    };
  };
  const onError = (entry: PlanEntry) => () => {
    failed.current.add(entry.clip.assetId);
    sync();
  };

  const ratio = composition.width / composition.height;
  const stageStyle = {
    '--ratio': ratio,
    ...(zoom ? { width: composition.width * zoom, height: composition.height * zoom } : {}),
  } as CSSProperties;
  const empty = plan.entries.length === 0 && plan.duration === 0;

  return (
    <div className={`ed-monitor${zoom ? ' is-zoomed' : ''}`}>
      <div className="ed-stage" ref={stage} style={stageStyle} data-testid="program-stage">
        <svg width="0" height="0" aria-hidden="true" className="ed-looks">
          {mounted.flatMap((entry) =>
            (entry.hasPicture ? ['look', 'move'] : []).map((kind) => (
              <filter
                key={`${kind}-${entry.clip.id}`}
                id={`${kind}-${entry.clip.id}`}
                colorInterpolationFilters="sRGB"
                x="0"
                y="0"
                width="100%"
                height="100%"
                ref={(node) => {
                  if (node) filters.current.set(`${kind}-${entry.clip.id}`, node);
                  else filters.current.delete(`${kind}-${entry.clip.id}`);
                }}
              />
            )),
          )}
        </svg>
        <canvas ref={captionBehind} className="ed-text-behind" />
        {mounted.map((entry) => (
          <ClipMedia
            key={entry.clip.id}
            entry={entry}
            attach={attach}
            clock={clock}
            fps={framesPerSecond(composition)}
            onReady={sync}
            onError={onError(entry)}
          />
        ))}
        <canvas ref={caption} className="ed-caption" />
        {problem ? (
          <div className="ed-stage-message">
            <Icon name="warning" size={20} />
            <strong>{problem.kind === 'offline' ? 'Media offline' : 'Cannot preview this file'}</strong>
            <p>
              {problem.kind === 'offline'
                ? `${problem.fileName} has moved or been deleted.`
                : `The preview player cannot decode ${problem.fileName}. Convert it to H.264 MP4 to see it here.`}
            </p>
            {problem.kind === 'offline' ? (
              <button type="button" className="btn btn-secondary" onClick={() => onRelink(problem.assetId)}>
                Locate file
              </button>
            ) : null}
          </div>
        ) : empty ? (
          <div className="ed-stage-message is-quiet">
            <p>Add media to the timeline to see it here.</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function ClipMedia({
  entry,
  attach,
  clock,
  fps,
  onReady,
  onError,
}: {
  entry: PlanEntry;
  attach: (entry: PlanEntry) => (node: HTMLElement | null) => (() => void) | undefined;
  clock: PlaybackClock;
  fps: number;
  onReady: () => void;
  onError: () => void;
}) {
  const initial = useRef(entry);
  initial.current = entry;
  const src = entry.asset!.previewUrl;
  // The desktop app does not let the page read files, so a GIF there plays by itself.
  const gif = entry.media === 'image' && /\.gif$/i.test(entry.asset!.fileName) && src?.startsWith('blob:');
  // The ref callback must stay stable, or React would reload the element on every render.
  const ref = useMemo(() => attach(initial.current), [entry.clip.id, src]); // eslint-disable-line react-hooks/exhaustive-deps
  if (entry.media === 'audio') {
    return (
      <audio
        ref={ref}
        crossOrigin="anonymous"
        src={src}
        preload="auto"
        onLoadedMetadata={onReady}
        onSeeked={onReady}
        onError={onError}
      />
    );
  }
  return (
    <div className="ed-picture" style={{ visibility: 'hidden' }}>
      <div className="ed-layer">
        <canvas className="ed-backdrop" />
        {gif ? (
          <GifPicture src={src!} start={entry.start} fps={fps} clock={clock} attach={ref} onReady={onReady} onError={onError} />
        ) : entry.media === 'image' ? (
          <img ref={ref} src={src} alt="" onError={onError} />
        ) : (
          <video
            ref={ref}
            crossOrigin="anonymous"
            src={src}
            preload="auto"
            playsInline
            disablePictureInPicture
            onLoadedData={onReady}
            onLoadedMetadata={onReady}
            onSeeked={onReady}
            onError={onError}
          />
        )}
        <canvas className="ed-hide" />
      </div>
      <div className="ed-cover ed-rim" />
      <div className="ed-cover ed-blur" />
      <div className="ed-cover ed-grain" />
      <div className="ed-cover ed-light" />
      <div className="ed-cover ed-edges" />
      <div className="ed-cover ed-flash" />
      <div className="ed-shade" />
    </div>
  );
}

const ZOOMS: { label: string; value: number | null }[] = [
  { label: 'Fit', value: null },
  { label: '25%', value: 0.25 },
  { label: '50%', value: 0.5 },
  { label: '100%', value: 1 },
];

export function ProgramTransport({
  composition,
  clock,
  volume,
  muted,
  zoom,
  less,
  onVolume,
  onMuted,
  onZoom,
}: {
  composition: CompositionView;
  clock: PlaybackClock;
  volume: number;
  muted: boolean;
  zoom: number | null;
  /** Only what everybody needs. */
  less: boolean;
  onVolume: (value: number) => void;
  onMuted: (value: boolean) => void;
  onZoom: (value: number | null) => void;
}) {
  const { playing, rate } = useTransport(clock);
  const fps = framesPerSecond(composition);
  const scrub = useRef<HTMLInputElement>(null);
  const duration = clock.getDuration();
  const disabled = duration <= 0;

  useLayoutEffect(() => {
    const write = () => {
      const node = scrub.current;
      if (!node) return;
      node.value = String(clock.getTime());
      node.style.setProperty(
        '--fill',
        `${duration > 0 ? Math.min(100, (clock.getTime() / duration) * 100) : 0}%`,
      );
    };
    write();
    return clock.subscribeTime(write);
  });

  return (
    <div className="ed-transport">
      <input
        ref={scrub}
        type="range"
        className="ed-scrub"
        aria-label="Playhead position"
        min={0}
        max={Math.max(duration, 0.001)}
        step={1 / fps}
        defaultValue={0}
        disabled={disabled}
        onInput={(e) => {
          clock.pause();
          clock.seek(Number(e.currentTarget.value));
        }}
        aria-valuetext={timecode(clock.getTime(), fps)}
      />
      <div className="ed-transport-row">
        <div className="ed-transport-time">
          <LiveText
            className="ed-timecode"
            label="Playhead"
            subscribe={clock.subscribeTime}
            read={() => timecode(clock.getTime(), fps)}
          />
          <span className="ed-timecode is-dim">{timecode(duration, fps)}</span>
        </div>
        <div className="ed-transport-buttons">
          {less ? null : <IconButton
            icon="toStart"
            label="Go to start"
            shortcut="Home"
            disabled={disabled}
            onClick={() => (clock.pause(), clock.seek(0))}
          />}
          {less ? null : <IconButton
            icon="stepBack"
            label="Previous frame"
            shortcut="Left"
            disabled={disabled}
            onClick={() => clock.step(-1)}
          />}
          <IconButton
            className="ed-play"
            icon={playing ? 'pause' : 'play'}
            size={18}
            label={playing ? 'Pause' : 'Play'}
            shortcut="Space"
            disabled={disabled}
            onClick={clock.toggle}
          />
          {less ? null : <IconButton
            icon="stepForward"
            label="Next frame"
            shortcut="Right"
            disabled={disabled}
            onClick={() => clock.step(1)}
          />}
          {less ? null : <IconButton
            icon="toEnd"
            label="Go to end"
            shortcut="End"
            disabled={disabled}
            onClick={() => (clock.pause(), clock.seek(duration))}
          />}
        </div>
        <div className="ed-transport-side">
          {rate !== 1 ? <span className="ed-rate">{rate}x</span> : null}
          <IconButton
            icon={muted || volume === 0 ? 'mute' : 'volume'}
            label={muted ? 'Unmute preview' : 'Mute preview'}
            onClick={() => onMuted(!muted)}
          />
          <input
            type="range"
            className="ed-range ed-volume"
            aria-label="Preview volume"
            min={0}
            max={1}
            step={0.02}
            value={muted ? 0 : volume}
            style={{ '--fill': `${(muted ? 0 : volume) * 100}%` } as CSSProperties}
            onChange={(e) => {
              onVolume(Number(e.target.value));
              onMuted(false);
            }}
          />
          {less && zoom === null ? null : <MenuButton
            label="Preview size"
            className="ed-select"
            align="end"
            items={ZOOMS.map((item) => ({
              label: item.label,
              checked: item.value === zoom,
              onSelect: () => onZoom(item.value),
            }))}
          >
            {ZOOMS.find((item) => item.value === zoom)?.label ?? 'Fit'}
            <Icon name="chevronDown" size={12} />
          </MenuButton>}
        </div>
      </div>
    </div>
  );
}
