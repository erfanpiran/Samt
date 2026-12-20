/** View-level types shared by state, render and UI (display settings only; no scientific data). */

export interface DisplayOptions {
  readonly showGrid: boolean;
  readonly showEquator: boolean;
  readonly showAxes: boolean;
  readonly showLabels: boolean;
  readonly showBackSide: boolean;
  /** P04 reference frames: fundamental planes, grids, local meridian. */
  readonly showEcliptic: boolean;
  readonly showEclipticGrid: boolean;
  readonly showGalactic: boolean;
  readonly showGalacticGrid: boolean;
  readonly showHorizon: boolean;
  readonly showHorizonGrid: boolean;
  readonly showMeridian: boolean;
  /** P05 bodies: markers, traces and true angular disks. */
  readonly showSun: boolean;
  readonly showMoon: boolean;
  readonly showBodyTraces: boolean;
  readonly showTrueDisks: boolean;
}

export const DEFAULT_DISPLAY_OPTIONS: DisplayOptions = {
  showGrid: true,
  showEquator: true,
  showAxes: true,
  showLabels: true,
  showBackSide: true,
  showEcliptic: false,
  showEclipticGrid: false,
  showGalactic: false,
  showGalacticGrid: false,
  showHorizon: true,
  showHorizonGrid: false,
  showMeridian: false,
  showSun: true,
  showMoon: true,
  showBodyTraces: true,
  showTrueDisks: true,
};

export interface CameraSnapshot {
  readonly yawDeg: number;
  readonly pitchDeg: number;
  readonly zoom: number;
  /** EQJ coordinates of the point of the sphere facing the camera (derived readout, not a measurement). */
  readonly centerRaDeg: number | undefined;
  readonly centerDecDeg: number;
}

export interface SphereLabelTexts {
  readonly northPole: string;
  readonly southPole: string;
}

/** Text of a reference marker label placed at an EQJ direction (zenith, cardinal points, poles of date, …). */
export interface ReferenceLabel {
  readonly text: string;
  readonly group: 'horizon' | 'meridian' | 'ecliptic' | 'galactic';
  readonly eqj: readonly [number, number, number];
  /** Draw the text just below its point (e.g. poles of date, which almost coincide with the J2000 pole labels). */
  readonly below?: boolean;
}

export type ViewCommandType = 'reset' | 'zoomIn' | 'zoomOut' | 'lookAt' | 'restore';
