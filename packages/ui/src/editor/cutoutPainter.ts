import { CUTOUT_SIZE } from '../../../media-local/src/cutout';

type Draw = (pen: OffscreenCanvasRenderingContext2D, width: number, height: number) => void;

/** Turns a grey frame of a mask into a see-through picture that can be laid over the clip. The preview and the browser export both use it. */
export class MaskPicture {
  private readonly pen = new OffscreenCanvas(CUTOUT_SIZE, CUTOUT_SIZE).getContext('2d', { willReadFrequently: true })!;

  take(draw: Draw): OffscreenCanvas {
    const { pen } = this;
    pen.globalCompositeOperation = 'copy';
    draw(pen, CUTOUT_SIZE, CUTOUT_SIZE);
    const picture = pen.getImageData(0, 0, CUTOUT_SIZE, CUTOUT_SIZE);
    const { data } = picture;
    for (let i = 0; i < data.length; i += 4) data[i + 3] = data[i]!;
    pen.putImageData(picture, 0, 0);
    return pen.canvas;
  }
}
