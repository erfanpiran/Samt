import { refractionLiftDeg, type BodyId, type BodyOrigin, type BodyState, type BodyStates } from '../adapters/astronomyEngine';
import { allFrameAngles, type FrameAngles, type FrameContext, type FrameId } from '../core/coordinates/frames';
import { angularSeparation } from '../core/geometry/separation';

/**
 * Readouts of the Sun and Moon for the inspector and the scene (P05). Both origins are always reported with their
 * label; visibility above the horizon is an OBSERVER quantity and therefore always uses the topocentric direction.
 * Refraction (when enabled) only adds an apparent altitude; geometric altitude is always kept.
 */

export type SunState = 'day' | 'civil' | 'nautical' | 'astronomical' | 'night';

export interface OriginReadout {
  readonly origin: BodyOrigin;
  readonly angles: Readonly<Record<FrameId, FrameAngles>>;
  readonly distanceKm: number;
  readonly angularDiameterDeg: number;
}

export interface BodySummary {
  readonly body: BodyId;
  readonly geocentric: OriginReadout;
  readonly topocentric: OriginReadout;
  /** Topocentric geometric altitude, degrees. */
  readonly geometricAltitudeDeg: number;
  /** Topocentric apparent altitude with the provider's "normal" refraction; null when refraction is off. */
  readonly apparentAltitudeDeg: number | null;
  /** Above the horizon by apparent altitude when refraction is on, otherwise by geometric altitude (centre). */
  readonly aboveHorizon: boolean;
  /** Angle between the geocentric and topocentric directions (parallax), degrees. */
  readonly parallaxDeg: number;
}

function originReadout(frames: FrameContext, state: BodyState): OriginReadout {
  return {
    origin: state.origin,
    angles: allFrameAngles(frames, state.direction),
    distanceKm: state.distanceKm,
    angularDiameterDeg: (2 * state.angularRadiusRad * 180) / Math.PI,
  };
}

export function summarizeBody(body: BodyId, states: BodyStates, frames: FrameContext, refraction: boolean): BodySummary {
  const geocentric = originReadout(frames, states[body].geocentric);
  const topocentric = originReadout(frames, states[body].topocentric);
  const geometricAltitudeDeg = topocentric.angles.horizontal.latDeg;
  const apparentAltitudeDeg = refraction ? geometricAltitudeDeg + refractionLiftDeg(geometricAltitudeDeg) : null;
  return {
    body,
    geocentric,
    topocentric,
    geometricAltitudeDeg,
    apparentAltitudeDeg,
    aboveHorizon: (apparentAltitudeDeg ?? geometricAltitudeDeg) > 0,
    parallaxDeg: (angularSeparation(states[body].geocentric.direction, states[body].topocentric.direction) * 180) / Math.PI,
  };
}

/**
 * Day / twilight / night from the Sun's GEOMETRIC topocentric centre altitude (civil −6°, nautical −12°,
 * astronomical −18°). Conventional sunrise/sunset (−0.833°: refraction + semidiameter) is a different definition.
 */
export function sunState(geometricAltitudeDeg: number): SunState {
  if (geometricAltitudeDeg >= 0) return 'day';
  if (geometricAltitudeDeg >= -6) return 'civil';
  if (geometricAltitudeDeg >= -12) return 'nautical';
  if (geometricAltitudeDeg >= -18) return 'astronomical';
  return 'night';
}

/** Sun–Moon angular separation for ONE origin (never mixing origins), degrees. */
export function sunMoonSeparationDeg(states: BodyStates, origin: BodyOrigin): number {
  return (angularSeparation(states.sun[origin].direction, states.moon[origin].direction) * 180) / Math.PI;
}
