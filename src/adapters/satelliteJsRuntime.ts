/**
 * JS-only entry for pinned satellite.js 7.1.0. Its public barrel re-exports optional
 * pthread WASM with top-level await, incompatible with electron-vite's IIFE chunks.
 * These are the SAME distributed functions exported by that barrel; no fork/patch,
 * algorithm copy, WASM, workers, dynamic fetch or CSP relaxation. Internal paths are
 * deliberately tied to the exact version and covered by build + reference tests.
 */
export { twoline2satrec, json2satrec } from '../../node_modules/satellite.js/dist/io.js';
export { propagate } from '../../node_modules/satellite.js/dist/propagation/propagate.js';
export { sgp4 } from '../../node_modules/satellite.js/dist/propagation/sgp4.js';
export { gstime } from '../../node_modules/satellite.js/dist/propagation/gstime.js';
export { eciToEcf } from '../../node_modules/satellite.js/dist/transforms.js';
export type { OMMJsonObject, SatRec } from 'satellite.js';
