import { resolveTheme, sceneInk, type ResolvedTheme } from '../shared/appearance';
import { applySceneAppearance } from './appearance';
import { CanvasTexture, Color, LinearFilter, OrthographicCamera, Scene, Sprite, SpriteMaterial, SRGBColorSpace, Vector3, WebGLRenderer, type BufferGeometry, type Material, type Mesh } from 'three';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { frustumHalfExtents } from './cameraMath';
import { SceneExportError, validateExportOptions, validateExportSize, type SceneExportOptions } from '../shared/sceneExport';

/** Model-derived overlays, never sampled from HTML, CSS, or a window screenshot. */
export interface ExportAnnotation {
  position: readonly [number, number, number];
  text?: string;
  color: string;
  opacity?: number;
  marker?: 'point' | 'selected' | 'picked' | 'sun' | 'moon' | 'view';
  hollow?: boolean;
  below?: boolean;
}

/** A frozen copy: changing time, construction, UI theme, or live camera cannot change an open preview. */
export class SceneExportSnapshot {
  private readonly scene: Scene;
  private readonly camera: OrthographicCamera;
  private readonly materials = new Set<Material>();
  private readonly geometries = new Set<BufferGeometry>();
  private disposed = false;
  readonly sourceZoom: number;

  constructor(source: Scene, camera: OrthographicCamera, private readonly annotations: readonly ExportAnnotation[], private readonly appearance: ResolvedTheme = resolveTheme()) {
    this.scene = source.clone(true);
    this.camera = camera.clone();
    this.sourceZoom = camera.zoom;
    this.scene.traverse(object => {
      const mesh = object as Mesh;
      if (mesh.geometry) {
        const total = mesh.geometry.userData['salTotalInstances'];
        mesh.geometry = mesh.geometry.clone();
        if (typeof total === 'number' && Number.isFinite(total) && total >= 0 && mesh.geometry instanceof LineGeometry) {
          mesh.geometry.instanceCount = total;
        }
        this.geometries.add(mesh.geometry);
      }
      const clone = (material: Material) => { const copy = material.clone(); this.materials.add(copy); return copy; };
      if (mesh.material) mesh.material = Array.isArray(mesh.material) ? mesh.material.map(clone) : clone(mesh.material);
    });
  }

  /** Detached RGBA WebGL framebuffer with native MSAA. The final PNG is encoded directly from that canvas. */
  render(options: SceneExportOptions): string {
    if (this.disposed) throw new SceneExportError('unavailable');
    validateExportOptions(options);
    let renderer: WebGLRenderer | undefined;
    const overlay = new Scene();
    const textures: CanvasTexture[] = [];
    const spriteMaterials: SpriteMaterial[] = [];
    const originals = new Map<Material, Material>();
    try {
      renderer = new WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true, premultipliedAlpha: true });
      const gl = renderer.getContext();
      let shaderFailed = false;
      renderer.debug.onShaderError = () => { shaderFailed = true; };
      const viewport = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array;
      const limit = Math.min(renderer.capabilities.maxTextureSize, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) as number, viewport[0]!, viewport[1]!);
      if (!validateExportSize(options.width, options.height, limit)) throw new SceneExportError('size');
      const snapRing = this.scene.getObjectByName('sal-snap-ring');
      if (snapRing) snapRing.visible = false;
      renderer.setPixelRatio(1);
      renderer.setSize(options.width, options.height, false);
      renderer.setViewport(0, 0, options.width, options.height);
      renderer.setScissorTest(false);
      renderer.localClippingEnabled = true;
      const background = options.theme === 'current' ? this.appearance.colors.viewport : options.theme === 'dark' ? resolveTheme('dark').colors.viewport : options.theme === 'color' ? options.background : '#ffffff';
      const dark = options.theme === 'dark' || (options.theme === 'color' && new Color(background).getHSL({ h: 0, s: 0, l: 0 }).l < 0.25);
      const appearance=options.theme==='current'?this.appearance:resolveTheme(dark?'dark':'light',0.85,this.appearance.sphereStyle);
      for (const material of this.materials) originals.set(material, material.clone());
      applySceneAppearance(this.scene,appearance);
      this.scene.background = null;
      renderer.setClearColor(background, options.theme === 'transparent' ? 0 : 1);
      const camera = this.camera.clone();
      const { halfWidth, halfHeight } = frustumHalfExtents(options.width, options.height);
      camera.left = -halfWidth; camera.right = halfWidth; camera.top = halfHeight; camera.bottom = -halfHeight;
      camera.zoom = this.sourceZoom * options.scale;
      // Shift the orthographic window without rotating any scientific direction.
      const dx = 2 * halfWidth / camera.zoom * options.offsetX, dy = 2 * halfHeight / camera.zoom * options.offsetY;
      camera.left -= dx; camera.right -= dx; camera.top += dy; camera.bottom += dy;
      camera.updateProjectionMatrix(); camera.updateMatrixWorld();
      const scale = Math.min(options.width, options.height) / 720;
      for (const material of this.materials) {
        if (material instanceof LineMaterial) {
          material.resolution.set(options.width, options.height);
          material.linewidth *= scale;
        }
      }
      // Screen-space sprites rendered at 2x supersampling with linear filtering for razor-sharp text & zero halo artifacts.
      const overlayCamera = new OrthographicCamera(0, options.width, options.height, 0, -1, 1);
      const texScale = 2;
      for (const annotation of this.annotations) {
        const projected = new Vector3(...annotation.position).project(camera);
        const fontSize = Math.max(10.5, 13 * scale) * texScale;
        const canvas = document.createElement('canvas');
        const measure = canvas.getContext('2d');
        if (!measure) throw new SceneExportError('gpu');
        const text = annotation.text ?? '';
        const font = `600 ${fontSize}px "Vazirmatn Variable", "Inter Variable", sans-serif`;
        measure.font = font;
        const radius = (annotation.marker === 'sun' ? 9 : annotation.marker === 'moon' ? 8 : 5) * scale * texScale;
        const gap = annotation.marker ? (radius + 5 * scale * texScale) : 0;
        const pad = 5 * scale * texScale;
        canvas.width = Math.ceil(Math.max(2, measure.measureText(text).width + gap + radius + pad * 2));
        canvas.height = Math.ceil(Math.max(fontSize * 1.9, radius * 2 + pad * 2));
        const ctx = canvas.getContext('2d')!;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.font = font; ctx.textBaseline = 'middle';
        ctx.direction = /[\u0600-\u06ff]/.test(text) ? 'rtl' : 'ltr';
        const color = sceneInk(annotation.color, appearance);
        const anchorX = annotation.marker ? radius + pad : canvas.width / 2;
        if (annotation.marker) {
          ctx.beginPath(); ctx.arc(anchorX, canvas.height / 2, radius, 0, Math.PI * 2);
          ctx.fillStyle = sceneInk(annotation.marker === 'selected' ? '#f59e0b' : annotation.marker === 'sun' ? '#f6c343' : annotation.marker === 'moon' ? '#cbd5e1' : annotation.color, appearance);
          if (!annotation.hollow) ctx.fill();
          ctx.lineWidth = 2 * scale * texScale; ctx.strokeStyle = annotation.marker === 'picked' ? sceneInk('#3b82f6', appearance) : color;
          if (annotation.hollow) ctx.setLineDash([3 * scale * texScale, 2 * scale * texScale]);
          ctx.stroke(); ctx.setLineDash([]);
        }
        ctx.fillStyle = color;
        ctx.textAlign = annotation.marker ? 'left' : 'center';
        ctx.fillText(text, annotation.marker ? anchorX + gap : anchorX, canvas.height / 2);
        const texture = new CanvasTexture(canvas);
        texture.colorSpace = SRGBColorSpace;
        texture.generateMipmaps = false;
        texture.minFilter = LinearFilter;
        texture.magFilter = LinearFilter;
        textures.push(texture);
        const material = new SpriteMaterial({ map: texture, depthTest: false, depthWrite: false, transparent: true, opacity: annotation.opacity ?? 1 });
        spriteMaterials.push(material);
        const sprite = new Sprite(material);
        const displayW = canvas.width / texScale;
        const displayH = canvas.height / texScale;
        sprite.center.set(anchorX / canvas.width, annotation.below ? 1 : 0.5);
        sprite.scale.set(displayW, displayH, 1);
        sprite.position.set(
          Math.round((projected.x * 0.5 + 0.5) * options.width),
          Math.round((projected.y * 0.5 + 0.5) * options.height),
          0,
        );
        overlay.add(sprite);
      }
      // Subtle bottom-right archival credit stamped cleanly inside viewport bounds.
      {
        const wmCanvas = document.createElement('canvas');
        const wmMeasure = wmCanvas.getContext('2d');
        if (wmMeasure) {
          const wmFontSize = Math.max(10, Math.round(11 * scale)) * texScale;
          const wmFont = `500 ${wmFontSize}px "Inter Variable", sans-serif`;
          wmMeasure.font = wmFont;
          const wmText = 'SAMT · Erfan Piran';
          const wmPad = Math.round(Math.max(6, 8 * scale)) * texScale;
          wmCanvas.width = Math.ceil(wmMeasure.measureText(wmText).width + wmPad * 2);
          wmCanvas.height = Math.ceil(wmFontSize * 1.6 + wmPad);
          const wmCtx = wmCanvas.getContext('2d');
          if (wmCtx) {
            wmCtx.clearRect(0, 0, wmCanvas.width, wmCanvas.height);
            wmCtx.font = wmFont;
            wmCtx.textBaseline = 'middle';
            wmCtx.textAlign = 'right';
            wmCtx.fillStyle = sceneInk('#111111', appearance);
            wmCtx.fillText(wmText, wmCanvas.width - wmPad, wmCanvas.height / 2);
            const wmTex = new CanvasTexture(wmCanvas);
            wmTex.colorSpace = SRGBColorSpace;
            wmTex.generateMipmaps = false;
            wmTex.minFilter = LinearFilter;
            wmTex.magFilter = LinearFilter;
            textures.push(wmTex);
            const wmMat = new SpriteMaterial({ map: wmTex, depthTest: false, depthWrite: false, transparent: true, opacity: 0.52 });
            spriteMaterials.push(wmMat);
            const wmSprite = new Sprite(wmMat);
            wmSprite.center.set(1, 0);
            wmSprite.scale.set(wmCanvas.width / texScale, wmCanvas.height / texScale, 1);
            wmSprite.position.set(
              Math.max(wmCanvas.width / texScale, options.width - Math.round(Math.max(6, 10 * scale))),
              Math.round(Math.max(4, 6 * scale)),
              0,
            );
            overlay.add(wmSprite);
          }
        }
      }
      renderer.render(this.scene, camera);
      renderer.autoClear = false;
      renderer.clearDepth(); renderer.render(overlay, overlayCamera);
      if (shaderFailed || gl.isContextLost() || gl.getError() !== gl.NO_ERROR || gl.drawingBufferWidth !== options.width || gl.drawingBufferHeight !== options.height) throw new SceneExportError('gpu');
      const png = renderer.domElement.toDataURL('image/png');
      if (!png.startsWith('data:image/png;base64,')) throw new SceneExportError('gpu');
      return png;
    } catch (error) {
      throw error instanceof SceneExportError ? error : new SceneExportError('gpu');
    } finally {
      originals.forEach((original, material) => { material.copy(original); original.dispose(); });
      textures.forEach(texture => texture.dispose()); spriteMaterials.forEach(material => material.dispose());
      renderer?.dispose(); renderer?.forceContextLoss();
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.geometries.forEach(geometry => geometry.dispose());
    this.materials.forEach(material => material.dispose());
    this.scene.clear();
  }
}
