import { Vector3, type Camera } from 'three';

export interface LabelDefinition {
  /** Direction in scene axes (unit vector). */
  readonly direction: readonly [number, number, number];
  readonly text: string;
  /** Marks an RTL/translated text label so the DOM element gets the right direction. */
  readonly kind: 'pole' | 'axis' | 'ref';
  /** Colour group of a reference label (matches the line colours). */
  readonly tone?: 'horizon' | 'meridian' | 'ecliptic' | 'galactic';
  /** Place the text below the point instead of centred on it (screen-space offset only). */
  readonly below?: boolean;
}

/** HTML labels positioned over the canvas from the projected 3D directions (crisp text, real fonts, RTL-safe). */
export class LabelLayer {
  private readonly root: HTMLDivElement;
  private nodes: { element: HTMLDivElement; direction: Vector3; below: boolean }[] = [];
  private readonly projected = new Vector3();
  private visible = true;
  private signature = '';
  private definitions: readonly LabelDefinition[] = [];

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'sphere-labels';
    this.root.setAttribute('aria-hidden', 'true');
    parent.appendChild(this.root);
  }

  setLabels(labels: readonly LabelDefinition[]): void {
    this.definitions = labels;
    // Same labels in the same order (e.g. every playback tick): only move them, keep the DOM nodes.
    const signature = labels.map((l) => `${l.kind}|${l.tone ?? ''}|${l.below ? 1 : 0}|${l.text}`).join('\n');
    if (signature === this.signature && labels.length === this.nodes.length) {
      labels.forEach((label, index) => this.nodes[index]!.direction.set(...label.direction));
      return;
    }
    this.signature = signature;
    this.root.replaceChildren();
    this.nodes = labels.map((label) => {
      const element = document.createElement('div');
      element.className = `sphere-label sphere-label--${label.kind}${label.tone ? ` sphere-label--${label.tone}` : ''}`;
      element.textContent = label.text;
      this.root.appendChild(element);
      return { element, direction: new Vector3(...label.direction), below: label.below === true };
    });
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    this.root.style.display = visible ? '' : 'none';
  }

  exportDefinitions(): readonly LabelDefinition[] { return this.visible ? this.definitions : []; }

  update(camera: Camera, cameraDirection: Vector3, width: number, height: number, labelRadius: number): void {
    if (!this.visible) return;
    for (const node of this.nodes) {
      this.projected.copy(node.direction).multiplyScalar(labelRadius).project(camera);
      const x = (this.projected.x * 0.5 + 0.5) * width;
      const y = (-this.projected.y * 0.5 + 0.5) * height;
      const facing = node.direction.dot(cameraDirection) > 0;
      node.element.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, ${node.below ? '45%' : '-50%'})`;
      node.element.style.opacity = facing ? '1' : '0.35';
    }
  }

  dispose(): void {
    this.root.remove();
    this.nodes = [];
  }
}
