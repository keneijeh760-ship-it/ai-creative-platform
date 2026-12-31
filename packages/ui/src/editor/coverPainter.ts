import type { ClipEffects } from '@acp/contracts';
import { coverGrid, coverPixels, coversAt } from '../../../media-local/src/hide';

type Pen = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type Draw = (pen: OffscreenCanvasRenderingContext2D, x: number, y: number, width: number, height: number) => void;

const pens: OffscreenCanvasRenderingContext2D[] = [];
function small(index: number, width: number, height: number): OffscreenCanvasRenderingContext2D {
  const pen = (pens[index] ??= new OffscreenCanvas(1, 1).getContext('2d')!);
  // Setting the size also clears it.
  Object.assign(pen.canvas, { width, height });
  pen.imageSmoothingQuality = 'high';
  pen.fillStyle = '#000';
  pen.fillRect(0, 0, width, height);
  return pen;
}

/**
 * Covers faces and areas of a picture that is drawn at this place. The preview and the browser export both use it. Only the
 * averages of a few parts of the picture are drawn, so nothing of a face is left under a cover.
 */
export function paintCovers(pen: Pen, draw: Draw, picture: { width: number; height: number }, hide: ClipEffects['hide'], assetId: string, second: number, [x, y, width, height]: readonly [number, number, number, number]): void {
  const boxes = coversAt(hide, assetId, second).map((box) => coverPixels(box, picture));
  if (!hide || boxes.length === 0) return;
  const { columns, rows } = coverGrid(hide, picture);
  let reduced: OffscreenCanvas | null = null;
  if (hide.style !== 'solid') {
    // In two steps, because one large step skips points in some browsers.
    const [halfWide, halfHigh] = [Math.min(columns * 8, Math.ceil(picture.width)), Math.min(rows * 8, Math.ceil(picture.height))];
    const half = small(0, halfWide, halfHigh);
    draw(half, 0, 0, halfWide, halfHigh);
    const last = small(1, columns, rows);
    last.drawImage(half.canvas, 0, 0, columns, rows);
    reduced = last.canvas;
  }
  const [across, down] = [width / picture.width, height / picture.height];
  for (const box of boxes) {
    pen.save();
    pen.beginPath();
    pen.rect(x + box.x * across, y + box.y * down, box.width * across, box.height * down);
    pen.clip();
    pen.fillStyle = '#000';
    pen.fillRect(x, y, width, height);
    if (reduced) {
      pen.imageSmoothingEnabled = hide.style === 'blur';
      pen.imageSmoothingQuality = 'low';
      pen.drawImage(reduced, x, y, width, height);
    }
    pen.restore();
  }
}

type Shown = HTMLVideoElement | HTMLImageElement | HTMLCanvasElement;

export function shownSize(node: HTMLElement): { width: number; height: number } {
  if (node instanceof HTMLVideoElement) return { width: node.videoWidth, height: node.videoHeight };
  if (node instanceof HTMLImageElement) return { width: node.naturalWidth, height: node.naturalHeight };
  return node instanceof HTMLCanvasElement ? { width: node.width, height: node.height } : { width: 0, height: 0 };
}

/** The longer side of the drawing over a clip in the preview. */
const DETAIL = 960;
const FOLLOWED = ['transform', 'transform-origin', 'clip-path', 'mask-image', 'mask-size', 'mask-position', 'mask-repeat'];

/**
 * Lays the covers over a clip in the preview, on a canvas that is placed and shaped like the clip. With `person`, the shape
 * of a cut-out, the canvas shows the whole clip in its place. Null then means that the shape is not known yet.
 */
export function paintHide(canvas: HTMLCanvasElement | null, node: HTMLElement, hide: ClipEffects['hide'], assetId: string, person?: OffscreenCanvas | null): void {
  if (!canvas) return;
  const size = shownSize(node);
  const cut = person !== undefined;
  const seen = cut ? '0' : '';
  if (node.style.opacity !== seen) node.style.opacity = seen;
  const on = (cut || Boolean(hide?.covers.length)) && size.width > 0 && size.height > 0;
  if (canvas.style.display !== (on ? 'block' : 'none')) canvas.style.display = on ? 'block' : 'none';
  if (!on) return;
  for (const name of FOLLOWED) {
    const value = node.style.getPropertyValue(name);
    if (canvas.style.getPropertyValue(name) !== value) canvas.style.setProperty(name, value);
  }
  const zoom = Math.min(1, DETAIL / Math.max(size.width, size.height));
  // Setting the size also clears it.
  Object.assign(canvas, { width: Math.round(size.width * zoom), height: Math.round(size.height * zoom) });
  if (person === null) return;
  const pen = canvas.getContext('2d')!;
  if (person) pen.drawImage(node as Shown, 0, 0, canvas.width, canvas.height);
  coverShown(pen, node, hide, assetId, [0, 0, canvas.width, canvas.height]);
  if (!person) return;
  pen.globalCompositeOperation = 'destination-in';
  pen.drawImage(person, 0, 0, canvas.width, canvas.height);
}

/** The same for a picture of the clip that is drawn somewhere else, such as the blurred one behind it. */
export function coverShown(pen: Pen, node: HTMLElement, hide: ClipEffects['hide'], assetId: string, place: readonly [number, number, number, number]): void {
  const second = node instanceof HTMLVideoElement ? node.currentTime : 0;
  paintCovers(pen, (to, x, y, width, height) => to.drawImage(node as Shown, x, y, width, height), shownSize(node), hide, assetId, second, place);
}
