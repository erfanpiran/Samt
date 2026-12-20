import type { SphereScene } from '../render/SphereScene';

/** UI capability for the always-mounted external sphere (including its inset views). */
export const sphereSceneRegistry: { scene: SphereScene | null } = { scene: null };
