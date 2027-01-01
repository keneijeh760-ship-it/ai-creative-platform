import type { ClipEffects } from '@acp/contracts';
import {
  BACKDROP_DETAIL,
  BACKDROP_SIZE,
  backdropBlur,
  barHeight,
  blendOf,
  blurRadius,
  effectAmount,
  fadeAt,
  flashesAt,
  layoutAt,
  lookMatrix,
  focusAt,
  FRAME_DETAIL,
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
  screenKey,
  SHARPEN,
  SPILL_LIMIT,
  splitShift,
  vignetteStops,
} from '../../../../packages/media-local/src/visual-effects';
import { shownKeys } from '../../../../packages/media-local/src/moves';
import { TONE_STEPS, toneTables, type ToneTables } from '../../../../packages/media-local/src/tone';
import { cutoutOf } from '../../../../packages/media-local/src/cutout';
import { colorMatrix, isNeutralColor } from '../../../../packages/ui/src/editor/composition';

const VERTEX = `#version 300 es
in vec2 position;
out vec2 uv;
void main() {
  uv = vec2(position.x * 0.5 + 0.5, 0.5 - position.y * 0.5);
  gl_Position = vec4(position, 0.0, 1.0);
}`;
/** The two colour steps of the preview's SVG filter, each kept between 0 and 1, then red and blue moved apart. */
const COLOUR = `#version 300 es
precision highp float;
uniform sampler2D picture;
uniform mat3 first;
uniform vec3 firstOffset;
uniform mat3 second;
uniform vec3 secondOffset;
uniform vec3 tone[%STEPS%];
uniform bool toned;
uniform float split;
uniform vec4 key;
uniform int spill;
in vec2 uv;
out vec4 color;
vec4 graded(float dx) {
  vec4 found = texture(picture, vec2(uv.x + dx, uv.y));
  if (spill > 0) {
    found.a *= clamp(dot(key.rgb, found.rgb) + key.a, 0.0, 1.0);
    float limit = %SPILL% * (found.r + found.g + found.b - found[spill]);
    found[spill] = min(found[spill], limit);
  }
  vec3 one = clamp(first * found.rgb + firstOffset, 0.0, 1.0);
  if (toned) {
    vec3 at = one * float(%STEPS% - 1);
    ivec3 low = min(ivec3(at), ivec3(%STEPS% - 2));
    vec3 part = at - vec3(low);
    for (int i = 0; i < 3; i++) one[i] = mix(tone[low[i]][i], tone[low[i] + 1][i], part[i]);
  }
  return vec4(clamp(second * one + secondOffset, 0.0, 1.0), found.a);
}
void main() {
  vec4 middle = graded(0.0);
  vec3 rgb = split > 0.0 ? vec3(graded(split).r, middle.g, graded(-split).b) : middle.rgb;
  color = vec4(rgb * middle.a, middle.a);
}`.replace('%SPILL%', SPILL_LIMIT.toFixed(4)).replaceAll('%STEPS%', String(TONE_STEPS));
/** The picture and what it has more than a soft copy of itself. */
const SHARP = `#version 300 es
precision highp float;
uniform sampler2D picture;
uniform vec2 pixel;
uniform float sigma;
uniform float amount;
in vec2 uv;
out vec4 color;
void main() {
  int reach = int(ceil(sigma * 3.0));
  vec3 sum = vec3(0.0);
  float weights = 0.0;
  for (int y = -reach; y <= reach; y++) for (int x = -reach; x <= reach; x++) {
    float weight = exp(-0.5 * float(x * x + y * y) / (sigma * sigma));
    sum += texture(picture, uv + pixel * vec2(x, y)).rgb * weight;
    weights += weight;
  }
  color = vec4(clamp((1.0 + amount) * texture(picture, uv).rgb - amount * sum / weights, 0.0, 1.0), 1.0);
}`;
const BLUR = `#version 300 es
precision highp float;
uniform sampler2D picture;
uniform vec2 direction;
uniform float sigma;
in vec2 uv;
out vec4 color;
void main() {
  int reach = int(ceil(sigma * 3.0));
  vec3 sum = vec3(0.0);
  float weights = 0.0;
  for (int i = -reach; i <= reach; i++) {
    float weight = exp(-0.5 * float(i * i) / (sigma * sigma));
    sum += texture(picture, uv + direction * float(i)).rgb * weight;
    weights += weight;
  }
  color = vec4(sum / weights, 1.0);
}`;

/** One calculation for every pixel. Canvas filters are missing in Safari, so this runs on the GPU. */
class PixelPass {
  readonly canvas: OffscreenCanvas;
  private readonly gl: WebGL2RenderingContext;
  private readonly program: WebGLProgram;

  constructor(width: number, height: number, fragment: string) {
    this.canvas = new OffscreenCanvas(width, height);
    const gl = this.canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true });
    if (!gl) throw new Error('This browser has graphics acceleration turned off, which filters and effects need. Turn it on, or reset the colour of your clips.');
    this.gl = gl;
    const program = (this.program = gl.createProgram());
    for (const [type, source] of [
      [gl.VERTEX_SHADER, VERTEX],
      [gl.FRAGMENT_SHADER, fragment],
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
    gl.viewport(0, 0, width, height);
  }

  run(source: OffscreenCanvas, set: (gl: WebGL2RenderingContext, at: (name: string) => WebGLUniformLocation | null) => void): OffscreenCanvas {
    const { gl } = this;
    if (gl.isContextLost()) throw new Error('The graphics driver reset during the export. Start it again.');
    set(gl, (name) => gl.getUniformLocation(this.program, name));
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return this.canvas;
  }
}

const NEUTRAL = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];

export interface Picture {
  width: number;
  height: number;
  draw(context: OffscreenCanvasRenderingContext2D, x: number, y: number, width: number, height: number): void;
}

export interface DrawnLayer {
  /** The person in the picture, as a see-through picture of the same size. */
  cutout?: Picture | null;
  /** Text behind people is drawn before the first layer that has this. */
  overText?: boolean;
  picture: Picture | null;
  /** Around it, where it does not fill the frame. */
  behind?: Picture | null;
  effects: ClipEffects | null;
  /** Since the start of the clip. */
  seconds: number;
  length: number;
  shown: boolean;
  moves: Placement[];
  shade: { color: string; opacity: number } | null;
}

function surface(width: number, height: number, alpha: boolean): OffscreenCanvasRenderingContext2D {
  const context = new OffscreenCanvas(width, height).getContext('2d', { alpha });
  if (!context) throw new Error('This browser could not open a drawing surface for the export.');
  context.imageSmoothingQuality = 'high';
  return context;
}

/** Draws one finished frame without its text: every layer with its zoom, colour and effects, in the order the preview uses. */
export class Compositor {
  readonly canvas: OffscreenCanvas;
  readonly context: OffscreenCanvasRenderingContext2D;
  private own: OffscreenCanvasRenderingContext2D | null = null;
  private spare: OffscreenCanvasRenderingContext2D | null = null;
  private colours: PixelPass | null = null;
  private sharp: PixelPass | null = null;
  private blur: PixelPass | null = null;
  private small: OffscreenCanvasRenderingContext2D | null = null;
  private smallBlur: PixelPass | null = null;
  private readonly lights = new Map<string, OffscreenCanvas>();
  private grain: { amount: number; canvas: OffscreenCanvas } | null = null;
  /** By what they look like. Several pictures on top can show at once. */
  private readonly frames = new Map<string, { shape: OffscreenCanvas | null; rim: { canvas: OffscreenCanvas; margin: number } | null }>();

  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    this.context = surface(width, height, false);
    this.canvas = this.context.canvas;
  }

  draw(layers: DrawnLayer[], textBehind?: () => void): void {
    const { context, width, height } = this;
    context.fillStyle = '#000';
    context.fillRect(0, 0, width, height);
    let waiting = textBehind;
    for (const layer of layers) {
      if (layer.overText) {
        waiting?.();
        waiting = undefined;
      }
      if (layer.shown && layer.picture) this.layer(layer);
      if (layer.shade) {
        context.globalAlpha = layer.shade.opacity;
        context.fillStyle = layer.shade.color;
        context.fillRect(0, 0, width, height);
        context.globalAlpha = 1;
      }
    }
    waiting?.();
  }

  private layer({ cutout, picture, behind, effects, seconds, length, moves }: DrawnLayer): void {
    const { width, height } = this;
    let from = (this.own ??= surface(width, height, true));
    const layout = effects?.layout && layoutAt(effects.layout, shownKeys(effects, length), seconds);
    from.clearRect(0, 0, width, height);
    if (!layout) {
      const { background } = effects ?? {};
      from.fillStyle = background && 'color' in background ? background.color : '#000';
      from.fillRect(0, 0, width, height);
      if (behind) {
        const cover = Math.max(width / behind.width, height / behind.height);
        const [w, h] = [behind.width * cover, behind.height * cover];
        behind.draw(from, (width - w) / 2, (height - h) / 2, w, h);
      }
    }
    this.place(from, picture!, effects, layout, cutout);
    /** Puts the result of a calculation back on the canvas of this layer. */
    const back = (canvas: OffscreenCanvas) => {
      from.clearRect(0, 0, width, height);
      from.drawImage(canvas, 0, 0);
    };

    const look = lookMatrix(effects?.look);
    const split = splitShift(effectAmount(effects?.videoEffects, 'split'));
    const key = layout ? screenKey(effects?.videoEffects) : null;
    const tones = toneTables(effects?.look);
    if (look || tones || key || split > 0 || !isNeutralColor(effects?.color)) {
      const wide = isNeutralColor(effects?.color) ? null : colorMatrix(effects!.color!);
      // The stored matrix has a column for opacity that these do not need.
      const first = wide ? [0, 1, 2, 4, 5, 6, 7, 9, 10, 11, 12, 14].map((i) => wide[i]!) : NEUTRAL;
      back(this.shaded(from, first, look ?? NEUTRAL, split, key, tones));
    }
    if (layout) this.rim(from, picture!, effects!, layout);
    let dimmed = fadeAt(seconds, length, effects?.fadeInSeconds, effects?.fadeOutSeconds);
    if (!layout) {
      const sharpen = effectAmount(effects?.videoEffects, 'sharpen') * SHARPEN.most;
      if (sharpen > 0) {
        back(
          (this.sharp ??= new PixelPass(width, height, SHARP)).run(from.canvas, (gl, at) => {
            gl.uniform2f(at('pixel'), 1 / width, 1 / height);
            gl.uniform1f(at('sigma'), SHARPEN.spread * width);
            gl.uniform1f(at('amount'), sharpen);
          }),
        );
      }
      this.glow(from, effectAmount(effects?.videoEffects, 'glow'));
      const motion = motionOf(effects?.motion);
      if (motion) {
        const moved = (this.spare ??= surface(width, height, true));
        moved.fillStyle = '#000';
        moved.fillRect(0, 0, width, height);
        moved.save();
        this.transform(moved, motionAt(motion, seconds, length));
        moved.drawImage(from.canvas, 0, 0);
        moved.restore();
        [this.own, this.spare] = [moved, from];
        from = moved;
      }
      const sigma = blurRadius(effectAmount(effects?.videoEffects, 'blur')) * width;
      this.smear(from, sigma, sigma);
      this.grains(from, effectAmount(effects?.videoEffects, 'grain'), seconds);
      for (const light of LIGHTS) {
        const amount = effectAmount(effects?.videoEffects, light.id);
        if (amount <= 0) continue;
        const key = `${light.id} ${amount}`;
        let shown = this.lights.get(key);
        if (!shown) {
          const made = lightPicture(light, amount);
          const drawn = surface(made.width, made.height, true);
          drawn.putImageData(new ImageData(made.rgba, made.width, made.height), 0, 0);
          this.lights.set(key, (shown = drawn.canvas));
        }
        const at = light.at(seconds);
        from.globalCompositeOperation = 'screen';
        from.drawImage(shown, width * (1 - light.size) * at.x, height * (1 - light.size) * at.y, width * light.size, height * light.size);
        from.globalCompositeOperation = 'source-over';
      }
      this.edges(from, effects);
      for (const { color, opacity } of flashesAt(effects?.videoEffects, seconds)) {
        from.globalAlpha = opacity;
        from.fillStyle = color;
        from.fillRect(0, 0, width, height);
        from.globalAlpha = 1;
      }
      if (dimmed < 1) {
        from.fillStyle = `rgb(0 0 0 / ${1 - dimmed})`;
        from.fillRect(0, 0, width, height);
        dimmed = 1;
      }
      const glitch = glitchAt(effectAmount(effects?.videoEffects, 'glitch'), seconds);
      if (glitch) {
        const whole = (this.spare ??= surface(width, height, true));
        whole.drawImage(from.canvas, 0, 0);
        for (const strip of glitch.strips) {
          const [top, tall] = [Math.round(strip.y * height), Math.round(strip.height * height)];
          from.drawImage(whole.canvas, 0, top, width, tall, Math.round(strip.x * width), top, width, tall);
        }
        back(this.shaded(from, NEUTRAL, NEUTRAL, glitch.split));
      }
      const focus = focusAt(effects?.videoEffects, seconds, length);
      const smear = (axis: 'x' | 'y') => width * moves.reduce((sum, move) => sum + (move.smear?.[axis] ?? 0), focus);
      this.smear(from, smear('x'), smear('y'));
    }

    const { context } = this;
    context.save();
    if (layout) context.globalCompositeOperation = blendOf(effects?.blend)?.canvas ?? 'source-over';
    context.globalAlpha = moves.reduce((all, move) => all * move.opacity, dimmed * (layout?.opacity ?? 1));
    for (const move of [...moves].reverse()) this.transform(context, move);
    const hidden = moves.find((move) => move.hidden)?.hidden;
    if (hidden) {
      context.beginPath();
      context.rect(hidden.left * width, hidden.top * height, (1 - hidden.left - hidden.right) * width, (1 - hidden.top - hidden.bottom) * height);
      context.clip();
    }
    const circle = moves.find((move) => move.circle !== undefined)?.circle;
    if (circle !== undefined) {
      context.beginPath();
      context.arc(width / 2, height / 2, (circle * Math.hypot(width, height)) / 2, 0, 2 * Math.PI);
      context.clip();
    }
    const corners = moves.find((move) => move.corners)?.corners;
    if (corners) {
      context.beginPath();
      context.roundRect(0, 0, width, height, corners * width);
      context.clip();
    }
    context.drawImage(from.canvas, 0, 0);
    context.restore();
  }

  private shaded(from: OffscreenCanvasRenderingContext2D, first: readonly number[], second: readonly number[], split: number, key: ReturnType<typeof screenKey> = null, tones: ToneTables | null = null): OffscreenCanvas {
    return (this.colours ??= new PixelPass(this.width, this.height, COLOUR)).run(from.canvas, (gl, at) => {
      for (const [name, m] of [['first', first], ['second', second]] as const) {
        gl.uniformMatrix3fv(at(name), true, [m[0]!, m[1]!, m[2]!, m[4]!, m[5]!, m[6]!, m[8]!, m[9]!, m[10]!]);
        gl.uniform3f(at(`${name}Offset`), m[3]!, m[7]!, m[11]!);
      }
      gl.uniform1i(at('toned'), tones ? 1 : 0);
      if (tones) gl.uniform3fv(at('tone'), tones[0].flatMap((red, i) => [red, tones[1][i]!, tones[2][i]!]));
      gl.uniform1f(at('split'), split);
      gl.uniform4f(at('key'), ...(key?.alpha ?? ([0, 0, 0, 1] as const)));
      gl.uniform1i(at('spill'), key?.channel ?? 0);
    });
  }

  /** Blurs a full picture sideways and up and down. */
  private smear(context: OffscreenCanvasRenderingContext2D, across: number, down: number): void {
    const { width, height } = this;
    for (const [sigma, x, y] of [[across, 1 / width, 0], [down, 0, 1 / height]] as const) {
      if (sigma < 0.05) continue;
      const made = (this.blur ??= new PixelPass(width, height, BLUR)).run(context.canvas, (gl, at) => {
        gl.uniform2f(at('direction'), x, y);
        gl.uniform1f(at('sigma'), sigma);
      });
      context.clearRect(0, 0, width, height);
      context.drawImage(made, 0, 0);
    }
  }

  private glow(context: OffscreenCanvasRenderingContext2D, amount: number): void {
    if (amount <= 0) return;
    const { slope, offset } = glowLight(amount);
    const light = (this.spare ??= surface(this.width, this.height, true));
    light.drawImage(this.shaded(context, [slope, 0, 0, offset, 0, slope, 0, offset, 0, 0, slope, offset], NEUTRAL, 0), 0, 0);
    this.smear(light, GLOW.spread * this.width, GLOW.spread * this.width);
    context.globalCompositeOperation = 'screen';
    context.drawImage(light.canvas, 0, 0);
    context.globalCompositeOperation = 'source-over';
  }

  private grains(context: OffscreenCanvasRenderingContext2D, amount: number, seconds: number): void {
    if (amount <= 0) return;
    const { width, height } = this;
    if (this.grain?.amount !== amount) {
      const made = grainPicture(amount, { width, height });
      const drawn = surface(made.width, made.height, true);
      drawn.putImageData(new ImageData(made.rgba, made.width, made.height), 0, 0);
      this.grain = { amount, canvas: drawn.canvas };
    }
    const at = grainAt(seconds);
    context.drawImage(this.grain.canvas, width * (1 - GRAIN.size) * at.x, height * (1 - GRAIN.size) * at.y, width * GRAIN.size, height * GRAIN.size);
  }

  private place(context: OffscreenCanvasRenderingContext2D, picture: Picture, effects: ClipEffects | null, layout: ClipEffects['layout'], cutout: Picture | null = null): void {
    const { width, height } = this;
    const fit = Math.min(width / picture.width, height / picture.height);
    const w = picture.width * fit;
    const h = picture.height * fit;
    if (layout) {
      context.save();
      this.put(context, layout);
      picture.draw(context, -w / 2, -h / 2, w, h);
      if (cutout) {
        context.globalCompositeOperation = 'destination-in';
        cutout.draw(context, -w / 2, -h / 2, w, h);
      }
      const mask = this.frameOf(cutout ? { ...effects!, frame: undefined } : effects!, picture).shape;
      if (mask) {
        // Only this picture is on the canvas, so everything outside the shape goes.
        context.globalCompositeOperation = 'destination-in';
        context.drawImage(mask, -w / 2, -h / 2, w, h);
      }
      context.restore();
      return;
    }
    const backdrop = effectAmount(effects?.videoEffects, 'backdrop');
    if (backdrop > 0) this.backdrop(context, picture, backdropBlur(backdrop));
    const zoom = effects?.transform && effects.transform.scale > 1 ? effects.transform : { scale: 1, x: 0, y: 0 };
    picture.draw(
      context,
      zoom.x * width * (1 - zoom.scale) + ((width - w) / 2) * zoom.scale,
      zoom.y * height * (1 - zoom.scale) + ((height - h) / 2) * zoom.scale,
      w * zoom.scale,
      h * zoom.scale,
    );
  }

  /** Moves the middle of the canvas to where a picture on top goes, turned and sized like it. */
  private put(context: OffscreenCanvasRenderingContext2D, layout: NonNullable<ClipEffects['layout']>): void {
    context.translate(layout.x * this.width, layout.y * this.height);
    context.rotate(((layout.rotation ?? 0) * Math.PI) / 180);
    context.scale(layout.scale * (layout.flipX ? -1 : 1), layout.scale * (layout.flipY ? -1 : 1));
  }

  /** Border and shadow. Drawn after the colours of the picture, which are not theirs. */
  private rim(context: OffscreenCanvasRenderingContext2D, picture: Picture, effects: ClipEffects, layout: NonNullable<ClipEffects['layout']>): void {
    // A person who is cut out has no edge of the picture around them.
    if (cutoutOf(effects)) return;
    const { rim } = this.frameOf(effects, picture);
    if (!rim) return;
    const fit = Math.min(this.width / picture.width, this.height / picture.height);
    const [w, h] = [picture.width * fit, picture.height * fit];
    const edge = rim.margin * Math.min(w, h);
    context.save();
    this.put(context, layout);
    context.drawImage(rim.canvas, -w / 2 - edge, -h / 2 - edge, w + 2 * edge, h + 2 * edge);
    context.restore();
  }

  private frameOf({ mask, frame }: ClipEffects, { width, height }: Picture) {
    const key = JSON.stringify([mask, frame, width, height]);
    let found = this.frames.get(key);
    if (!found) {
      const paint = (size: { width: number; height: number }, data: (pixels: Uint8ClampedArray) => void) => {
        const context = surface(size.width, size.height, true);
        const pixels = context.createImageData(size.width, size.height);
        data(pixels.data);
        context.putImageData(pixels, 0, 0);
        return context.canvas;
      };
      const { shape, rim } = framePicture(mask, frame, { width, height }, {}, frame ? FRAME_DETAIL : undefined);
      found = {
        shape: shape && paint(shape, (pixels) => shape.alpha.forEach((value, i) => (pixels[i * 4 + 3] = value))),
        rim: rim && { margin: rim.margin, canvas: paint(rim, (pixels) => pixels.set(rim.rgba)) },
      };
      if (this.frames.size >= 8) this.frames.delete(this.frames.keys().next().value!);
      this.frames.set(key, found);
    }
    return found;
  }

  /** The picture itself, larger than the frame and blurred. */
  private backdrop(context: OffscreenCanvasRenderingContext2D, picture: Picture, spread: number): void {
    const width = Math.round((this.width * BACKDROP_SIZE) / BACKDROP_DETAIL);
    const height = Math.round((this.height * BACKDROP_SIZE) / BACKDROP_DETAIL);
    const small = (this.small ??= surface(width, height, true));
    const blur = (this.smallBlur ??= new PixelPass(width, height, BLUR));
    const cover = Math.max(width / picture.width, height / picture.height);
    const w = picture.width * cover;
    const h = picture.height * cover;
    small.fillStyle = '#000';
    small.fillRect(0, 0, width, height);
    picture.draw(small, (width - w) / 2, (height - h) / 2, w, h);
    for (const [x, y] of [[1 / width, 0], [0, 1 / height]] as const)
      small.drawImage(
        blur.run(small.canvas, (gl, at) => {
          gl.uniform2f(at('direction'), x, y);
          gl.uniform1f(at('sigma'), (spread * this.width) / BACKDROP_DETAIL);
        }),
        0,
        0,
      );
    const [left, top] = [(this.width * (1 - BACKDROP_SIZE)) / 2, (this.height * (1 - BACKDROP_SIZE)) / 2];
    context.drawImage(small.canvas, left, top, this.width * BACKDROP_SIZE, this.height * BACKDROP_SIZE);
  }

  /** Scales about the middle, then shifts by shares of the frame. */
  private transform(context: OffscreenCanvasRenderingContext2D, { x, y, scale, turn }: Pick<Placement, 'x' | 'y' | 'scale' | 'turn'>): void {
    const { width, height } = this;
    context.translate(width / 2 + x * width, height / 2 + y * height);
    context.scale(scale, scale);
    if (turn) context.rotate((turn * Math.PI) / 180);
    context.translate(-width / 2, -height / 2);
  }

  private edges(context: OffscreenCanvasRenderingContext2D, effects: ClipEffects | null): void {
    const { width, height } = this;
    const vignette = effectAmount(effects?.videoEffects, 'vignette');
    if (vignette > 0) {
      const gradient = context.createRadialGradient(0, 0, 0, 0, 0, 1);
      for (const { at, opacity } of vignetteStops(vignette)) gradient.addColorStop(at, `rgb(0 0 0 / ${opacity})`);
      context.save();
      context.translate(width / 2, height / 2);
      // The ellipse goes through the corners.
      context.scale(width / Math.SQRT2, height / Math.SQRT2);
      context.fillStyle = gradient;
      context.fillRect(-1, -1, 2, 2);
      context.restore();
    }
    const bar = Math.round(barHeight(effectAmount(effects?.videoEffects, 'bars')) * height);
    if (bar > 0) {
      context.fillStyle = '#000';
      context.fillRect(0, 0, width, bar);
      context.fillRect(0, height - bar, width, bar);
    }
  }
}
