/**
 * Lightweight GPU-accelerated WebGL fragment-shader projection engine for all 11 cartographic &
 * astronomical projections (zero CPU pixel loops during drag/pan/zoom).
 *
 * Lives in `src/render/` to satisfy `.dependency-cruiser.cjs`.
 * Features:
 * - Power-of-two 2048x1024 built-in colored equirectangular map texture (or custom uploaded map)
 *   with LINEAR filtering & seamless antimeridian longitude wrapping.
 * - Exact inverse projection (x, y) -> (lat, lon) in GLSL at capped devicePixelRatio (<= 2).
 * - Analytical domain masking with smoothstep edge anti-aliasing (alpha = 0 outside domain,
 *   zero corner brush-leveling artifacts, zero monochrome edge bugs, zero land/sea inversions).
 * - Built-in GPU day/night terminator + civil/astro twilight shading.
 * - Built-in GPU spherical angular-distance satellite footprint shading (acos(p·s) <= halfAngle),
 *   making edge/antimeridian halo bleed mathematically impossible.
 */
import type { ProjectionId } from '../core/projections/catalog';

const PROJ_INDEX: Readonly<Record<ProjectionId, number>> = {
  equirectangular: 0,
  'lambert-cylindrical': 1,
  mercator: 2,
  stereographic: 3,
  gnomonic: 4,
  'lambert-azimuthal': 5,
  'azimuthal-equidistant': 6,
  orthographic: 7,
  mollweide: 8,
  'hammer-aitoff': 9,
  sinusoidal: 10,
};

export interface SatelliteFootprintUniform {
  readonly latRad: number;
  readonly lonRad: number;
  readonly halfAngleRad: number;
  readonly colorHex: string;
}

export interface ProjectionGLParams {
  readonly projectionId: ProjectionId;
  /** View box in mathematical plane units (xMin, yMin, width, height; +x East, +y North). */
  readonly mathXMin: number;
  readonly mathYMin: number;
  readonly mathWidth: number;
  readonly mathHeight: number;
  readonly centerLatRad: number;
  readonly centerLonRad: number;
  readonly planeOffsetD: number;
  readonly sunLatRad: number;
  readonly sunLonRad: number;
  readonly showTerminator: boolean;
  readonly showTwilight: boolean;
  readonly themeMode: 'light' | 'dark' | 'red';
  readonly footprints: readonly SatelliteFootprintUniform[];
}

const VERT_SRC = /* glsl */ `
  attribute vec2 aPos;
  varying vec2 vUv;
  void main() {
    vUv = aPos * 0.5 + 0.5;
    gl_Position = vec4(aPos, 0.0, 1.0);
  }
`;

const FRAG_SRC = /* glsl */ `
  precision highp float;
  varying vec2 vUv;

  uniform sampler2D uTex;
  uniform int uTexIsPot;
  uniform int uProjId;
  uniform vec4 uViewBox; // xMin, yMin, width, height (math units, +y North)
  uniform vec2 uCenter;  // lat0, lon0 (rad)
  uniform float uPlaneOffsetD;
  uniform vec2 uSun;     // sunLat, sunLon (rad)
  uniform vec2 uShadeFlags; // x = terminator, y = twilight
  uniform int uThemeMode;   // 0=light, 1=dark, 2=red
  uniform float uPxSize;    // approximate math units per physical pixel
  uniform int uSatCount;
  uniform vec3 uSatUnit[4];
  uniform float uSatCosHalf[4];
  uniform vec3 uSatColor[4];

  const float PI = 3.14159265358979323846;
  const float HALF_PI = 1.57079632679489661923;
  const float TWO_PI = 6.28318530717958647692;
  const float SQRT2 = 1.41421356237309504880;
  const float DEG = 0.01745329251994329577;
  const float MERCATOR_MAX_Y = 3.14159265358979323846; // matches MERCATOR_MAX_LAT_RAD = 85.05112878°
  const float STEREO_MAX_ALPHA = 150.0 * 0.01745329251994329577;
  const float GNOMONIC_MAX_ALPHA = 72.0 * 0.01745329251994329577;

  float wrapRad(float a) {
    return mod(a + PI, TWO_PI) - PI;
  }

  vec3 fromOblique(float alpha, float x, float y, float r, float lat0, float lon0) {
    if (r < 1e-7 || alpha < 1e-7) {
      return vec3(lat0, wrapRad(lon0), 1.0);
    }
    float sinC = sin(alpha);
    float cosC = cos(alpha);
    float sinL0 = sin(lat0);
    float cosL0 = cos(lat0);
    float lat = asin(clamp(cosC * sinL0 + (y * sinC * cosL0) / r, -1.0, 1.0));
    float lon = wrapRad(lon0 + atan(x * sinC, r * cosL0 * cosC - y * sinL0 * sinC));
    return vec3(lat, lon, 1.0);
  }

  // Returns vec4(latRad, lonRad, alphaMask, edgeAA)
  vec4 inverseProj(float x, float y) {
    float lat0 = uCenter.x;
    float lon0 = uCenter.y;
    float aa = max(uPxSize * 1.15, 1e-4);

    if (uProjId == 0) {
      // Equirectangular
      float dx = PI - abs(x);
      float dy = HALF_PI - abs(y);
      float d = min(dx, dy);
      if (d < -aa) return vec4(0.0);
      float mask = smoothstep(-aa, aa * 0.4, d);
      return vec4(clamp(y, -HALF_PI, HALF_PI), wrapRad(lon0 + clamp(x, -PI, PI)), mask, d);
    }
    if (uProjId == 1) {
      // Lambert Cylindrical Equal-Area
      float dx = PI - abs(x);
      float dy = 1.0 - abs(y);
      float d = min(dx, dy);
      if (d < -aa) return vec4(0.0);
      float mask = smoothstep(-aa, aa * 0.4, d);
      return vec4(asin(clamp(y, -1.0, 1.0)), wrapRad(lon0 + clamp(x, -PI, PI)), mask, d);
    }
    if (uProjId == 2) {
      // Mercator
      float dx = PI - abs(x);
      float dy = MERCATOR_MAX_Y - abs(y);
      float d = min(dx, dy);
      if (d < -aa) return vec4(0.0);
      float mask = smoothstep(-aa, aa * 0.4, d);
      float lat = 2.0 * atan(exp(clamp(y, -MERCATOR_MAX_Y, MERCATOR_MAX_Y))) - HALF_PI;
      return vec4(lat, wrapRad(lon0 + clamp(x, -PI, PI)), mask, d);
    }
    if (uProjId == 3) {
      // Stereographic
      float scale = 2.0 + clamp(uPlaneOffsetD, -1.0, 2.0);
      float rMax = scale * tan(STEREO_MAX_ALPHA * 0.5);
      float r = length(vec2(x, y));
      float d = rMax - r;
      if (d < -aa) return vec4(0.0);
      float mask = smoothstep(-aa, aa * 0.4, d);
      float alpha = min(STEREO_MAX_ALPHA, 2.0 * atan(r / scale));
      vec3 g = fromOblique(alpha, x, y, r, lat0, lon0);
      return vec4(g.x, g.y, mask, d);
    }
    if (uProjId == 4) {
      // Gnomonic
      float rMax = tan(GNOMONIC_MAX_ALPHA);
      float r = length(vec2(x, y));
      float d = rMax - r;
      if (d < -aa) return vec4(0.0);
      float mask = smoothstep(-aa, aa * 0.4, d);
      float alpha = min(GNOMONIC_MAX_ALPHA, atan(r));
      vec3 g = fromOblique(alpha, x, y, r, lat0, lon0);
      return vec4(g.x, g.y, mask, d);
    }
    if (uProjId == 5) {
      // Lambert Azimuthal Equal-Area
      float r = length(vec2(x, y));
      float d = 2.0 - r;
      if (d < -aa) return vec4(0.0);
      float mask = smoothstep(-aa, aa * 0.4, d);
      float alpha = 2.0 * asin(clamp(r * 0.5, 0.0, 1.0));
      vec3 g = fromOblique(alpha, x, y, r, lat0, lon0);
      return vec4(g.x, g.y, mask, d);
    }
    if (uProjId == 6) {
      // Azimuthal Equidistant
      float r = length(vec2(x, y));
      float d = PI - r;
      if (d < -aa) return vec4(0.0);
      float mask = smoothstep(-aa, aa * 0.4, d);
      vec3 g = fromOblique(min(PI, r), x, y, r, lat0, lon0);
      return vec4(g.x, g.y, mask, d);
    }
    if (uProjId == 7) {
      // Orthographic
      float r = length(vec2(x, y));
      float d = 1.0 - r;
      if (d < -aa) return vec4(0.0);
      float mask = smoothstep(-aa, aa * 0.4, d);
      float alpha = asin(clamp(r, 0.0, 1.0));
      vec3 g = fromOblique(alpha, x, y, r, lat0, lon0);
      return vec4(g.x, g.y, mask, d);
    }
    if (uProjId == 8) {
      // Mollweide ellipse: (x / 2√2)^2 + (y / √2)^2 <= 1
      float nx = x / (2.0 * SQRT2);
      float ny = y / SQRT2;
      float rEll = length(vec2(nx, ny));
      float d = (1.0 - rEll) * SQRT2;
      if (d < -aa) return vec4(0.0);
      float mask = smoothstep(-aa, aa * 0.4, d);
      float s = clamp(ny, -1.0, 1.0);
      float psi = asin(s);
      float cosPsi = cos(psi);
      float lat = asin(clamp((2.0 * psi + sin(2.0 * psi)) / PI, -1.0, 1.0));
      float dLon = abs(cosPsi) < 1e-4 ? 0.0 : clamp((PI * x) / (2.0 * SQRT2 * cosPsi), -PI, PI);
      return vec4(lat, wrapRad(lon0 + dLon), mask, d);
    }
    if (uProjId == 9) {
      // Hammer-Aitoff ellipse
      float nx = x / (2.0 * SQRT2);
      float ny = y / SQRT2;
      float rEll = length(vec2(nx, ny));
      float d = (1.0 - rEll) * SQRT2;
      if (d < -aa) return vec4(0.0);
      float mask = smoothstep(-aa, aa * 0.4, d);
      float xx = x * 0.25;
      float yy = y * 0.5;
      float zSq = max(0.5, 1.0 - xx * xx - yy * yy);
      float z = sqrt(zSq);
      float lat = asin(clamp(2.0 * z * yy, -1.0, 1.0));
      float dLon = 2.0 * atan(2.0 * z * xx, 2.0 * z * z - 1.0);
      return vec4(lat, wrapRad(lon0 + clamp(dLon, -PI, PI)), mask, d);
    }
    // Sinusoidal (10)
    float dy = HALF_PI - abs(y);
    float cosLat = max(1e-4, cos(clamp(y, -HALF_PI, HALF_PI)));
    float dx = (PI * cosLat - abs(x));
    float d = min(dx * 0.85, dy);
    if (d < -aa) return vec4(0.0);
    float mask = smoothstep(-aa, aa * 0.4, d);
    float dLon = clamp(x / cosLat, -PI, PI);
    return vec4(clamp(y, -HALF_PI, HALF_PI), wrapRad(lon0 + dLon), mask, d);
  }

  void main() {
    float mathX = uViewBox.x + vUv.x * uViewBox.z;
    float mathY = uViewBox.y + vUv.y * uViewBox.w;
    vec4 res = inverseProj(mathX, mathY);
    if (res.z <= 0.001) {
      gl_FragColor = vec4(0.0);
      return;
    }

    float lat = res.x;
    float lon = res.y;
    float uRaw = (lon + PI) / TWO_PI;
    float u = uTexIsPot == 1 ? uRaw : fract(uRaw);
    float v = clamp(0.5 - lat / PI, 0.0005, 0.9995);
    vec3 color = texture2D(uTex, vec2(u, v)).rgb;

    // Exact spherical satellite coverage footprint shading (zero edge/antimeridian bleed!)
    vec3 pUnit = vec3(cos(lat) * cos(lon), cos(lat) * sin(lon), sin(lat));
    for (int i = 0; i < 4; i++) {
      if (i >= uSatCount) break;
      float cosDist = dot(pUnit, uSatUnit[i]);
      if (cosDist >= uSatCosHalf[i]) {
        float tint = uThemeMode == 2 ? 0.24 : 0.16;
        vec3 sCol = uThemeMode == 2 ? vec3(0.85, 0.12, 0.08) : uSatColor[i];
        color = mix(color, sCol, tint);
      }
    }

    // Smooth GPU Day/Night terminator & Civil (-6°) / Nautical (-12°) / Astronomical (-18°) twilight bands
    if (uShadeFlags.x > 0.5 || uShadeFlags.y > 0.5) {
      float cosZ = sin(uSun.x) * sin(lat) + cos(uSun.x) * cos(lat) * cos(lon - uSun.y);
      float altDeg = asin(clamp(cosZ, -1.0, 1.0)) * 57.295779513;
      float shade = 0.0;
      if (uShadeFlags.y > 0.5) {
        float civil = 1.0 - smoothstep(-0.8, 0.8, altDeg);
        float nautical = 1.0 - smoothstep(-6.8, -5.2, altDeg);
        float astro = 1.0 - smoothstep(-12.8, -11.2, altDeg);
        float night = 1.0 - smoothstep(-18.8, -17.2, altDeg);
        float nightMax = uShadeFlags.x > 0.5 ? 0.50 : 0.38;
        shade = civil * 0.12 + nautical * 0.11 + astro * 0.11 + night * (nightMax - 0.34);
      } else if (uShadeFlags.x > 0.5) {
        shade = (1.0 - smoothstep(-1.2, 0.6, altDeg)) * 0.34;
      }
      vec3 nightCol = uThemeMode == 2 ? vec3(0.08, 0.005, 0.005) : uThemeMode == 1 ? vec3(0.012, 0.025, 0.08) : vec3(0.06, 0.10, 0.19);
      color = mix(color, nightCol, shade);
    }

    // Subtle crisp outer rim line
    float rimWidth = max(uPxSize * 1.15, 1e-4);
    float rimMix = 1.0 - smoothstep(0.0, rimWidth, max(0.0, res.w));
    vec3 rimCol = uThemeMode == 2 ? vec3(0.55, 0.13, 0.09) : uThemeMode == 1 ? vec3(0.32, 0.45, 0.58) : vec3(0.24, 0.36, 0.48);
    color = mix(color, rimCol, rimMix * 0.42);

    // Strictly enforce Red Night-Vision ClearType invariant (R >= 2*G && R >= 2*B).
    if (uThemeMode == 2) {
      float maxGB = color.r * 0.45;
      color.g = min(color.g, maxGB);
      color.b = min(color.b, maxGB);
    }

    float a = res.z;
    gl_FragColor = vec4(color * a, a);
  }
`;

function hexToRgb01(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = Number.parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
  if (!Number.isFinite(n)) return [0.49, 0.13, 0.81];
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader {
  const sh = gl.createShader(type);
  if (!sh) throw new Error('WebGL createShader failed');
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh) ?? 'shader compile error';
    gl.deleteShader(sh);
    throw new Error(log);
  }
  return sh;
}

export class ProjectionCanvasGL {
  private readonly gl: WebGLRenderingContext;
  private readonly program: WebGLProgram;
  private readonly quadBuf: WebGLBuffer;
  private texture: WebGLTexture | null = null;
  private texIsPot = 0;
  private readonly maxTextureSize: number;
  private readonly anisoExt: EXT_texture_filter_anisotropic | null;
  private readonly uniforms: {
    uTex: WebGLUniformLocation | null;
    uTexIsPot: WebGLUniformLocation | null;
    uProjId: WebGLUniformLocation | null;
    uViewBox: WebGLUniformLocation | null;
    uCenter: WebGLUniformLocation | null;
    uPlaneOffsetD: WebGLUniformLocation | null;
    uSun: WebGLUniformLocation | null;
    uShadeFlags: WebGLUniformLocation | null;
    uThemeMode: WebGLUniformLocation | null;
    uPxSize: WebGLUniformLocation | null;
    uSatCount: WebGLUniformLocation | null;
    uSatUnit: WebGLUniformLocation | null;
    uSatCosHalf: WebGLUniformLocation | null;
    uSatColor: WebGLUniformLocation | null;
  };
  private disposed = false;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl', {
      alpha: true,
      antialias: true,
      premultipliedAlpha: true,
      powerPreference: 'low-power',
      preserveDrawingBuffer: true,
    });
    if (!gl) throw new Error('WebGL unavailable');
    this.gl = gl;

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    const prog = gl.createProgram();
    if (!prog) throw new Error('WebGL createProgram failed');
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(prog) ?? 'link error';
      gl.deleteProgram(prog);
      throw new Error(log);
    }
    this.program = prog;
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    if (!buf) throw new Error('WebGL createBuffer failed');
    this.quadBuf = buf;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    this.uniforms = {
      uTex: gl.getUniformLocation(prog, 'uTex'),
      uTexIsPot: gl.getUniformLocation(prog, 'uTexIsPot'),
      uProjId: gl.getUniformLocation(prog, 'uProjId'),
      uViewBox: gl.getUniformLocation(prog, 'uViewBox'),
      uCenter: gl.getUniformLocation(prog, 'uCenter'),
      uPlaneOffsetD: gl.getUniformLocation(prog, 'uPlaneOffsetD'),
      uSun: gl.getUniformLocation(prog, 'uSun'),
      uShadeFlags: gl.getUniformLocation(prog, 'uShadeFlags'),
      uThemeMode: gl.getUniformLocation(prog, 'uThemeMode'),
      uPxSize: gl.getUniformLocation(prog, 'uPxSize'),
      uSatCount: gl.getUniformLocation(prog, 'uSatCount'),
      uSatUnit: gl.getUniformLocation(prog, 'uSatUnit[0]'),
      uSatCosHalf: gl.getUniformLocation(prog, 'uSatCosHalf[0]'),
      uSatColor: gl.getUniformLocation(prog, 'uSatColor[0]'),
    };
    this.maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 2048;
    this.anisoExt =
      gl.getExtension('EXT_texture_filter_anisotropic') ??
      gl.getExtension('MOZ_EXT_texture_filter_anisotropic') ??
      gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
  }

  /** Maximum texture dimension supported by the active WebGL context. */
  getMaxTextureSize(): number {
    return this.maxTextureSize;
  }

  /** Uploads an RGBA equirectangular source canvas to the GPU (enabling REPEAT + trilinear mipmaps + aniso on POT maps). */
  setSourceCanvas(source: HTMLCanvasElement): void {
    if (this.disposed) return;
    const gl = this.gl;
    if (!this.texture) {
      this.texture = gl.createTexture();
    }
    const isPot =
      source.width > 0 &&
      source.height > 0 &&
      (source.width & (source.width - 1)) === 0 &&
      (source.height & (source.height - 1)) === 0;
    this.texIsPot = isPot ? 1 : 0;

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (isPot) {
      // Hardware seamless longitude wrap across ±180° + trilinear mipmaps for sharp zoomed-out coastlines.
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.generateMipmap(gl.TEXTURE_2D);
      if (this.anisoExt) {
        const maxAniso = Number(gl.getParameter(this.anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT)) || 1;
        gl.texParameterf(gl.TEXTURE_2D, this.anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(4, maxAniso));
      }
    } else {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    }
  }

  render(cssWidth: number, cssHeight: number, dpr: number, params: ProjectionGLParams): void {
    if (this.disposed || !this.texture) return;
    const gl = this.gl;
    const clampedDpr = Math.max(1, Math.min(2, dpr));
    const pw = Math.max(1, Math.round(cssWidth * clampedDpr));
    const ph = Math.max(1, Math.round(cssHeight * clampedDpr));
    if (this.canvas.width !== pw || this.canvas.height !== ph) {
      this.canvas.width = pw;
      this.canvas.height = ph;
    }

    gl.viewport(0, 0, pw, ph);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.uniform1i(this.uniforms.uTex, 0);
    gl.uniform1i(this.uniforms.uTexIsPot, this.texIsPot);
    gl.uniform1i(this.uniforms.uProjId, PROJ_INDEX[params.projectionId]);
    gl.uniform4f(this.uniforms.uViewBox, params.mathXMin, params.mathYMin, params.mathWidth, params.mathHeight);
    gl.uniform2f(this.uniforms.uCenter, params.centerLatRad, params.centerLonRad);
    gl.uniform1f(this.uniforms.uPlaneOffsetD, params.planeOffsetD);
    gl.uniform2f(this.uniforms.uSun, params.sunLatRad, params.sunLonRad);
    gl.uniform2f(this.uniforms.uShadeFlags, params.showTerminator ? 1 : 0, params.showTwilight ? 1 : 0);
    gl.uniform1i(this.uniforms.uThemeMode, params.themeMode === 'red' ? 2 : params.themeMode === 'dark' ? 1 : 0);
    gl.uniform1f(this.uniforms.uPxSize, Math.max(params.mathWidth / pw, params.mathHeight / ph));

    const satUnits = new Float32Array(12);
    const satCos = new Float32Array(4);
    const satCols = new Float32Array(12);
    const count = Math.min(4, params.footprints.length);
    for (let i = 0; i < count; i += 1) {
      const f = params.footprints[i]!;
      const cl = Math.cos(f.latRad);
      satUnits[i * 3] = cl * Math.cos(f.lonRad);
      satUnits[i * 3 + 1] = cl * Math.sin(f.lonRad);
      satUnits[i * 3 + 2] = Math.sin(f.latRad);
      satCos[i] = Math.cos(Math.max(0.01, Math.min(Math.PI * 0.499, f.halfAngleRad)));
      const [r, g, b] = hexToRgb01(f.colorHex);
      satCols[i * 3] = r;
      satCols[i * 3 + 1] = g;
      satCols[i * 3 + 2] = b;
    }
    gl.uniform1i(this.uniforms.uSatCount, count);
    gl.uniform3fv(this.uniforms.uSatUnit, satUnits);
    gl.uniform1fv(this.uniforms.uSatCosHalf, satCos);
    gl.uniform3fv(this.uniforms.uSatColor, satCols);

    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const gl = this.gl;
    if (this.texture) {
      gl.deleteTexture(this.texture);
      this.texture = null;
    }
    gl.deleteBuffer(this.quadBuf);
    gl.deleteProgram(this.program);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
