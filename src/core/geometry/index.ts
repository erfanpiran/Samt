/**
 * Pure spherical geometry (stage P02). No imports from rendering, UI, Electron, state or astronomy providers —
 * enforced by dependency-cruiser (`geometry-is-standalone`). Radians internally; directions are unit vectors.
 * Conventions, tolerances and degeneracy policy: docs/SCIENCE_CONVENTIONS.md §9 and §11.
 */
export * from './result';
export * from './tolerances';
export * from './vector';
export * from './separation';
export * from './circles';
export * from './arcs';
export * from './triangle';
export * from './intersections';
