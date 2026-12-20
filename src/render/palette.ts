/** Fixed laboratory palette for the 3D scene (the background is always pure white). */
export const SCENE_BACKGROUND = 0xffffff;

export const PALETTE = {
  limb: 0x243447,
  gridFront: 0x8fa0b3,
  gridBack: 0xc2cdd9,
  equatorFront: 0xcc3d8a,
  equatorBack: 0xe3a7c8,
  axisX: 0xd55e00,
  axisY: 0x009e73,
  axisZ: 0x0072b2,
  axisXBack: 0xeab88a,
  axisYBack: 0x8ad4bd,
  axisZBack: 0x8cc0dc,
  center: 0x243447,
} as const;

/**
 * Reference frames (P04). Each fundamental circle has its own hue with ≥ 3:1 contrast on white (WCAG non-text
 * contrast); grids are lighter secondary lines of the same hue. Planes also carry text labels, so colour is never the
 * only cue. Equatorial = magenta (above), ecliptic = golden orange, galactic = blue, horizon = green, meridian = slate.
 */
export const REFERENCE_PALETTE = {
  ecliptic: { front: 0xc47f00, back: 0xe8c58a, width: 2.2 },
  eclipticGrid: { front: 0xe0b366, back: 0xf0dcb8, width: 1 },
  galactic: { front: 0x2f6fd1, back: 0xa9c3ec, width: 2.2 },
  galacticGrid: { front: 0x9fbbe8, back: 0xd2def3, width: 1 },
  horizon: { front: 0x2e7d32, back: 0xa5cfa7, width: 2.4 },
  horizonGrid: { front: 0x9cc89f, back: 0xd3e8d4, width: 1 },
  meridian: { front: 0x5b6b7d, back: 0xb7c0ca, width: 1.8 },
} as const;

/** Sun and Moon (P05): traces and true-disk rings (markers are styled in CSS). */
export const BODY_PALETTE = {
  sun: { ring: 0xb45309, trace: 0xd97706, traceBack: 0xf1c27d },
  moon: { ring: 0x475569, trace: 0x64748b, traceBack: 0xb8c2cf },
} as const;

/** Construction colours (distinct from the reference guides; back lines are lighter and dashed). */
export const CONSTRUCTION_PALETTE = {
  arc: { front: 0x0f766e, back: 0x8cc9c2, width: 2.6 },
  triangle: { front: 0x4338ca, back: 0xa9a5ec, width: 2.2 },
  'great-circle': { front: 0x7e22ce, back: 0xc8a2ea, width: 2.2 },
  'small-circle': { front: 0xb45309, back: 0xe3b48a, width: 2.2 },
  selectionHalo: 0xfbbf24,
} as const;

/** Field of view (P07): the rectangular frustum's sky trace and the optional circular cone (dashed), distinct hues. */
export const FOV_PALETTE = {
  frustum: 0x1f2937,
  frustumBack: 0xa3acb9,
  cone: 0x0891b2,
  coneBack: 0x9fd6e4,
} as const;
