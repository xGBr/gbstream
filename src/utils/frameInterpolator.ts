/**
 * Interpolação de quadros com compensação de movimento, 100% na GPU (WebGL2).
 *
 * 1. Para cada bloco de 16×16 px do quadro novo, procura o deslocamento que melhor o casa com o
 *    quadro anterior (busca grossa em resolução reduzida + refinamento em resolução cheia).
 * 2. Para cada pixel do quadro intermediário, amostra os dois quadros ao longo do vetor de
 *    movimento. Onde os dois lados discordam (oclusões, vetor errado), volta à mistura simples.
 */

export type MotionQuality = 'low' | 'medium' | 'high';

const BLOCK = 16;
/** Maior deslocamento codificável (px): busca grossa 4·8 + refino 3, com folga. */
const MAX_VECTOR_PX = 48;
const SEARCH_STEPS: Record<MotionQuality, number> = { low: 4, medium: 6, high: 8 };

const VERTEX = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const MOTION_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uPrev;
uniform sampler2D uCurr;
uniform vec2 uSize;
uniform int uSteps;
out vec4 outColor;
const float MAXR = ${MAX_VECTOR_PX}.0;

float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

float cost(vec2 center, vec2 d, float lod) {
  float s = 0.0;
  for (int j = 0; j < 4; j++) {
    for (int i = 0; i < 4; i++) {
      vec2 q = center + vec2(float(i) * 4.0 - 6.0, float(j) * 4.0 - 6.0);
      float a = luma(textureLod(uCurr, q / uSize, lod).rgb);
      float b = luma(textureLod(uPrev, (q - d) / uSize, lod).rgb);
      s += abs(a - b);
    }
  }
  return s / 16.0 + 0.0008 * length(d);
}

vec4 encodeVector(vec2 best) {
  vec2 v = best / (2.0 * MAXR) + 0.5;
  vec2 hi = floor(v * 255.0) / 255.0;
  vec2 lo = fract(v * 255.0);
  return vec4(hi.x, lo.x, hi.y, lo.y);
}

void main() {
  vec2 center = floor(gl_FragCoord.xy) * ${BLOCK}.0 + ${BLOCK / 2}.0;

  // Região parada (HUD, cenário sem movimento): o vetor zero já ganha da regra "estático" lá embaixo
  // (custo em zero <= 0.01), então a busca inteira seria jogada fora.
  float zeroCost = cost(center, vec2(0.0), 0.0);
  if (zeroCost <= 0.01) {
    outColor = encodeVector(vec2(0.0));
    return;
  }

  vec2 coarse = vec2(0.0);
  float coarseCost = cost(center, coarse, 2.0);
  for (int j = -8; j <= 8; j++) {
    if (abs(j) > uSteps) continue;
    for (int i = -8; i <= 8; i++) {
      if (abs(i) > uSteps || (i == 0 && j == 0)) continue;
      vec2 d = vec2(float(i), float(j)) * 4.0;
      float c = cost(center, d, 2.0);
      if (c < coarseCost) { coarseCost = c; coarse = d; }
    }
  }

  vec2 best = coarse;
  float bestCost = 1e9;
  for (int j = -3; j <= 3; j++) {
    for (int i = -3; i <= 3; i++) {
      vec2 d = coarse + vec2(float(i), float(j));
      float c = cost(center, d, 0.0);
      if (c < bestCost) { bestCost = c; best = d; }
    }
  }
  // Regiões estáticas (HUD, bordas) ficam exatamente no lugar
  if (zeroCost <= bestCost + 0.01) best = vec2(0.0);

  outColor = encodeVector(best);
}`;

const RENDER_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uPrev;
uniform sampler2D uCurr;
uniform sampler2D uMotion;
uniform vec2 uSize;
uniform ivec2 uBlocks;
uniform float uAlpha;
out vec4 outColor;
const float MAXR = ${MAX_VECTOR_PX}.0;

vec2 decode(vec4 t) {
  return (vec2(t.r + t.g / 255.0, t.b + t.a / 255.0) - 0.5) * 2.0 * MAXR;
}

vec2 motionAt(vec2 pos) {
  vec2 g = pos / ${BLOCK}.0 - 0.5;
  ivec2 i0 = ivec2(floor(g));
  vec2 f = fract(g);
  ivec2 hi = uBlocks - 1;
  vec2 a = decode(texelFetch(uMotion, clamp(i0, ivec2(0), hi), 0));
  vec2 b = decode(texelFetch(uMotion, clamp(i0 + ivec2(1, 0), ivec2(0), hi), 0));
  vec2 c = decode(texelFetch(uMotion, clamp(i0 + ivec2(0, 1), ivec2(0), hi), 0));
  vec2 d = decode(texelFetch(uMotion, clamp(i0 + ivec2(1, 1), ivec2(0), hi), 0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

void main() {
  vec2 pos = vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y);
  vec2 mv = motionAt(pos);
  vec3 p = textureLod(uPrev, (pos - uAlpha * mv) / uSize, 0.0).rgb;
  vec3 c = textureLod(uCurr, (pos + (1.0 - uAlpha) * mv) / uSize, 0.0).rgb;
  vec3 compensated = mix(p, c, uAlpha);
  // Imagens parecidas: a mistura simples seria descartada (peso 0), então nem é amostrada
  float diff = length(p - c);
  if (diff <= 0.12) {
    outColor = vec4(compensated, 1.0);
    return;
  }
  vec3 plain = mix(textureLod(uPrev, pos / uSize, 0.0).rgb, textureLod(uCurr, pos / uSize, 0.0).rgb, uAlpha);
  outColor = vec4(mix(compensated, plain, smoothstep(0.12, 0.4, diff)), 1.0);
}`;

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('createShader falhou');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(shader) ?? 'erro ao compilar shader');
  }
  return shader;
}

function link(gl: WebGL2RenderingContext, fragment: string): WebGLProgram {
  const program = gl.createProgram();
  if (!program) throw new Error('createProgram falhou');
  const vs = compile(gl, gl.VERTEX_SHADER, VERTEX);
  const fs = compile(gl, gl.FRAGMENT_SHADER, fragment);
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  // Depois de ligado o programa, os shaders soltos não servem mais para nada
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) ?? 'erro ao ligar programa');
  }
  return program;
}

export class FrameInterpolator {
  readonly canvas: HTMLCanvasElement;
  readonly width: number;
  readonly height: number;
  quality: MotionQuality;

  private readonly gl: WebGL2RenderingContext;
  private readonly motionProgram: WebGLProgram;
  private readonly renderProgram: WebGLProgram;
  private readonly textures: [WebGLTexture, WebGLTexture];
  private readonly motionTexture: WebGLTexture;
  private readonly framebuffer: WebGLFramebuffer;
  private readonly blocksX: number;
  private readonly blocksY: number;
  private readonly uSteps: WebGLUniformLocation | null;
  private readonly uAlpha: WebGLUniformLocation | null;
  private lastSteps = -1;
  private current = 0;
  private frames = 0;
  private lost = false;

  /** Lança erro se o WebGL2 não estiver disponível. */
  constructor(width: number, height: number, quality: MotionQuality = 'medium') {
    this.width = width;
    this.height = height;
    this.quality = quality;
    this.canvas = document.createElement('canvas');
    this.canvas.width = width;
    this.canvas.height = height;
    const gl = this.canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
    });
    if (!gl) throw new Error('WebGL2 indisponível');
    this.gl = gl;
    this.canvas.addEventListener('webglcontextlost', () => {
      this.lost = true;
    });

    this.motionProgram = link(gl, MOTION_FRAGMENT);
    this.renderProgram = link(gl, RENDER_FRAGMENT);
    this.blocksX = Math.ceil(width / BLOCK);
    this.blocksY = Math.ceil(height / BLOCK);

    // Locais e valores fixos dos uniforms são definidos uma única vez (ficam guardados no programa)
    gl.useProgram(this.motionProgram);
    gl.uniform1i(gl.getUniformLocation(this.motionProgram, 'uPrev'), 0);
    gl.uniform1i(gl.getUniformLocation(this.motionProgram, 'uCurr'), 1);
    gl.uniform2f(gl.getUniformLocation(this.motionProgram, 'uSize'), width, height);
    this.uSteps = gl.getUniformLocation(this.motionProgram, 'uSteps');
    gl.useProgram(this.renderProgram);
    gl.uniform1i(gl.getUniformLocation(this.renderProgram, 'uPrev'), 0);
    gl.uniform1i(gl.getUniformLocation(this.renderProgram, 'uCurr'), 1);
    gl.uniform1i(gl.getUniformLocation(this.renderProgram, 'uMotion'), 2);
    gl.uniform2f(gl.getUniformLocation(this.renderProgram, 'uSize'), width, height);
    gl.uniform2i(gl.getUniformLocation(this.renderProgram, 'uBlocks'), this.blocksX, this.blocksY);
    this.uAlpha = gl.getUniformLocation(this.renderProgram, 'uAlpha');

    const frameTexture = () => {
      const t = gl.createTexture();
      if (!t) throw new Error('createTexture falhou');
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    };
    this.textures = [frameTexture(), frameTexture()];

    const motion = gl.createTexture();
    const fbo = gl.createFramebuffer();
    if (!motion || !fbo) throw new Error('recursos WebGL indisponíveis');
    this.motionTexture = motion;
    this.framebuffer = fbo;
    gl.bindTexture(gl.TEXTURE_2D, motion);
    gl.texImage2D(
      gl.TEXTURE_2D, 0, gl.RGBA, this.blocksX, this.blocksY, 0, gl.RGBA, gl.UNSIGNED_BYTE, null
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, motion, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      throw new Error('framebuffer de movimento incompleto');
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** Há dois quadros e o contexto está íntegro. */
  get ready(): boolean {
    return this.frames >= 2 && !this.lost;
  }

  /** Registra o quadro mais novo e estima o movimento em relação ao anterior. */
  push(source: TexImageSource): void {
    if (this.lost) return;
    const gl = this.gl;
    const previous = this.textures[this.current];
    this.current = 1 - this.current;
    const target = this.textures[this.current];
    gl.bindTexture(gl.TEXTURE_2D, target);
    // O armazenamento da textura já existe (mesmo tamanho): só troca o conteúdo, sem realocar na GPU
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.generateMipmap(gl.TEXTURE_2D);
    this.frames += 1;
    if (this.frames < 2) return;

    gl.useProgram(this.motionProgram);
    this.bindTextures(previous, target);
    const steps = SEARCH_STEPS[this.quality];
    if (steps !== this.lastSteps) {
      gl.uniform1i(this.uSteps, steps);
      this.lastSteps = steps;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffer);
    gl.viewport(0, 0, this.blocksX, this.blocksY);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** Desenha o quadro intermediário (alpha 0 = anterior, 1 = atual) em `this.canvas`. */
  render(alpha: number): void {
    if (!this.ready) return;
    const gl = this.gl;
    const previous = this.textures[1 - this.current];
    const current = this.textures[this.current];
    gl.useProgram(this.renderProgram);
    this.bindTextures(previous, current);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.motionTexture);
    gl.uniform1f(this.uAlpha, Math.min(1, Math.max(0, alpha)));
    gl.viewport(0, 0, this.width, this.height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  dispose(): void {
    const gl = this.gl;
    this.textures.forEach((t) => gl.deleteTexture(t));
    gl.deleteTexture(this.motionTexture);
    gl.deleteFramebuffer(this.framebuffer);
    gl.deleteProgram(this.motionProgram);
    gl.deleteProgram(this.renderProgram);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }

  private bindTextures(previous: WebGLTexture, current: WebGLTexture): void {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, previous);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, current);
  }
}
