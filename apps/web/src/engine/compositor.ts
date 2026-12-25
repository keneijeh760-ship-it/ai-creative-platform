import type { ClipCaptions, ClipColorEffects, ClipEffects } from '@acp/contracts';
import { colorMatrix, isNeutralColor } from '../../../../packages/ui/src/editor/composition';

const VERTEX = `#version 300 es
in vec2 position;
out vec2 uv;
void main() {
  uv = position * 0.5 + 0.5;
  gl_Position = vec4(position, 0.0, 1.0);
}`;
const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D picture;
uniform mat3 look;
uniform vec3 offset;
in vec2 uv;
out vec4 color;
void main() {
  color = vec4(clamp(look * texture(picture, vec2(uv.x, 1.0 - uv.y)).rgb + offset, 0.0, 1.0), 1.0);
}`;

/** The same matrix the preview gives its SVG filter. Canvas filters are missing in Safari, so this runs on the GPU. */
class ColorPass {
  readonly canvas: OffscreenCanvas;
  private readonly gl: WebGL2RenderingContext;
  private readonly look: WebGLUniformLocation | null;
  private readonly offset: WebGLUniformLocation | null;

  constructor(width: number, height: number) {
    this.canvas = new OffscreenCanvas(width, height);
    const gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true });
    if (!gl) throw new Error('This browser has graphics acceleration turned off, which colour changes need. Turn it on, or reset the colour of your clips.');
    this.gl = gl;
    const program = gl.createProgram();
    for (const [type, source] of [
      [gl.VERTEX_SHADER, VERTEX],
      [gl.FRAGMENT_SHADER, FRAGMENT],
    ] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('The colour step could not start on this graphics driver.');
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, 'position');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.look = gl.getUniformLocation(program, 'look');
    this.offset = gl.getUniformLocation(program, 'offset');
    gl.viewport(0, 0, width, height);
  }

  apply(source: OffscreenCanvas, color: ClipColorEffects): void {
    const { gl } = this;
    if (gl.isContextLost()) throw new Error('The graphics driver reset during the export. Start it again.');
    const m = colorMatrix(color);
    gl.uniformMatrix3fv(this.look, true, [m[0]!, m[1]!, m[2]!, m[5]!, m[6]!, m[7]!, m[10]!, m[11]!, m[12]!]);
    gl.uniform3f(this.offset, m[4]!, m[9]!, m[14]!);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

export interface Picture {
  width: number;
  height: number;
  draw(context: OffscreenCanvasRenderingContext2D, x: number, y: number, width: number, height: number): void;
}

/** Matches the styles the desktop export burns in, at 1080p size. */
const CAPTION_STYLE: Record<ClipCaptions['preset'], { size: number; outline: number; bottom: number; side: number; font: string }> = {
  hormozi_pop: { size: 72, outline: 4, bottom: 120, side: 80, font: '900 {size}px "Arial Black", Arial, sans-serif' },
  clean_lower: { size: 42, outline: 2, bottom: 60, side: 40, font: '400 {size}px Arial, sans-serif' },
};

function wrap(context: OffscreenCanvasRenderingContext2D, text: string, width: number): string[] {
  return text.split('\n').flatMap((paragraph) => {
    const lines: string[] = [];
    let line = '';
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (line && context.measureText(next).width > width) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    return [...lines, line];
  });
}

/** Draws one finished frame: picture fitted on black, then zoom, colour and caption, in the order the preview uses. */
export class Compositor {
  readonly canvas: OffscreenCanvas;
  private readonly context: OffscreenCanvasRenderingContext2D;
  private colors: ColorPass | null = null;

  constructor(
    private readonly width: number,
    private readonly height: number,
  ) {
    this.canvas = new OffscreenCanvas(width, height);
    const context = this.canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('This browser could not open a drawing surface for the export.');
    this.context = context;
    context.imageSmoothingQuality = 'high';
  }

  draw(picture: Picture | null, effects: ClipEffects | null, seconds: number): void {
    const { context, width, height } = this;
    context.fillStyle = '#000';
    context.fillRect(0, 0, width, height);
    if (!picture) return;
    const fit = Math.min(width / picture.width, height / picture.height);
    const w = picture.width * fit;
    const h = picture.height * fit;
    const zoom = effects?.transform && effects.transform.scale > 1 ? effects.transform : { scale: 1, x: 0, y: 0 };
    picture.draw(
      context,
      zoom.x * width * (1 - zoom.scale) + ((width - w) / 2) * zoom.scale,
      zoom.y * height * (1 - zoom.scale) + ((height - h) / 2) * zoom.scale,
      w * zoom.scale,
      h * zoom.scale,
    );
    if (effects?.color && !isNeutralColor(effects.color)) {
      this.colors ??= new ColorPass(width, height);
      this.colors.apply(this.canvas, effects.color);
      context.drawImage(this.colors.canvas, 0, 0);
    }
    const captions = effects?.captions;
    const cue = captions?.cues.find((item) => seconds >= item.startSeconds && seconds < item.endSeconds);
    if (captions && cue) this.caption(captions.preset, cue.text);
  }

  private caption(preset: ClipCaptions['preset'], text: string): void {
    const { context, width, height } = this;
    const style = CAPTION_STYLE[preset];
    const scale = height / 1080;
    const size = style.size * scale;
    context.font = style.font.replace('{size}', String(size));
    context.textAlign = 'center';
    context.textBaseline = 'alphabetic';
    context.lineJoin = 'round';
    context.lineWidth = style.outline * 2 * scale;
    context.strokeStyle = '#000';
    context.fillStyle = '#fff';
    const lines = wrap(context, text, width - style.side * 2 * scale);
    lines.forEach((line, i) => {
      const y = height - style.bottom * scale - (lines.length - 1 - i) * size * 1.15 - size * 0.2;
      context.strokeText(line, width / 2, y);
      context.fillText(line, width / 2, y);
    });
  }
}
