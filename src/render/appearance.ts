import { Color, ShaderMaterial, type Material, type Mesh, type Scene } from 'three';
import { sceneInk, type ResolvedTheme } from '../shared/appearance';

/** Update existing resources; new layers receive the current theme at their next dirty render. */
export function applySceneAppearance(scene: Scene, theme: ResolvedTheme): void {
  scene.background = new Color(theme.colors.viewport);
  scene.traverse(object => {
    if (object.userData['salSphereShell']) {
      object.receiveShadow = false;
      object.castShadow = false;
      object.visible = theme.sphereStyle !== 'wireframe' || theme.mode === 'dark';
    }
    const mesh=object as Mesh;
    if (!mesh.material) return;
    for (const material of (Array.isArray(mesh.material) ? mesh.material : [mesh.material])) {
      const key=`${theme.mode}:${theme.intensity}:${theme.sphereStyle}`;
      if(material.userData['salTheme']===key) continue;
      const colored=material as Material & {color?: Color; opacity?: number; transparent?: boolean; depthWrite?: boolean};
      if(colored.color) {
        const base=String(material.userData['salColor'] ?? '#'+colored.color.getHexString());
        material.userData['salColor']=base;
        colored.color.set(theme.mode!=='light' && base==='#dfe8d8' ? theme.colors['surface-strong'] : sceneInk(base, theme));
      }
      if(material.userData['salBackLine'] && typeof colored.opacity === 'number') {
        const baseOpacity = Number(material.userData['salBaseOpacity'] ?? colored.opacity);
        material.userData['salBaseOpacity'] = baseOpacity;
        colored.opacity = theme.mode === 'dark' && theme.sphereStyle === 'wireframe' ? 0.22 : baseOpacity;
        colored.transparent = colored.opacity < 1;
      }
      if(material instanceof ShaderMaterial && material.uniforms['exportCentre']) {
        material.uniforms['exportCentre'].value=new Color(theme.colors['sphere-centre']);
        material.uniforms['exportEdge']!.value=new Color(theme.colors['sphere-edge']);
        if (material.uniforms['shellOpacity']) {
          const op = theme.sphereStyle === 'wireframe' ? (theme.mode === 'dark' ? 0.04 : 0.0) : 1.0;
          material.uniforms['shellOpacity'].value = op;
          material.transparent = op < 1;
          material.depthWrite = op >= 1;
        }
      }
      material.userData['salTheme']=key;
    }
  });
}
