import { beforeEach, describe, expect, it } from 'vitest';
import { usePlaybackStore } from '../../src/state/playbackStore';
import { useConstructionStore } from '../../src/state/constructionStore';
import { useEphemerisStore } from '../../src/state/ephemerisStore';
import { DEFAULT_SITE, useObserverStore } from '../../src/state/observerStore';
import { DEFAULT_ASPECT, DEFAULT_FOV, DEFAULT_POINTING, currentSkyCamera, mergePersistedSkyView, useSkyViewStore } from '../../src/state/skyViewStore';

const T0 = Date.UTC(2026, 9, 3, 14, 16, 55);

beforeEach(() => {
  useObserverStore.getState().setSite(DEFAULT_SITE);
  useObserverStore.getState().setUtcMs(T0);
  useConstructionStore.setState(useConstructionStore.getInitialState());
  useSkyViewStore.setState({ ...useSkyViewStore.getInitialState() });
});

describe('sky view store (P07 first-person camera)', () => {
  it('starts looking south, 20° up, with a 90° horizontal FOV and no cone', () => {
    const s = useSkyViewStore.getState();
    expect(s.pointing).toEqual(DEFAULT_POINTING);
    expect(s.fovAxis).toBe(DEFAULT_FOV.axis);
    expect(s.fovDeg).toBe(DEFAULT_FOV.degrees);
    expect(s.aspect).toBe(DEFAULT_ASPECT);
    expect(s.coneEnabled).toBe(false);
  });

  it('camera changes never touch the observer, time, ephemeris settings, playback or construction', () => {
    const observer = useObserverStore.getState();
    const before = { utcMs: observer.utcMs, site: observer.site, frames: observer.frames, bodies: observer.bodies, location: observer.location };
    const construction = useConstructionStore.getState().history;
    const ephemeris = useEphemerisStore.getState();
    const playing = usePlaybackStore.getState().playing;
    const sky = useSkyViewStore.getState();
    sky.setPointing({ azimuthDeg: 12, altitudeDeg: 34 });
    sky.lookCardinal('west');
    sky.lookZenith();
    sky.lookAtEnu([0.3, -0.2, 0.9]);
    sky.setFov(33);
    sky.setFovAxis('vertical');
    sky.setAspect(0.6);
    sky.setConeEnabled(true);
    sky.setConeDeg(150);
    sky.setPrimary('sphere');
    sky.reset();
    const after = useObserverStore.getState();
    expect(after.utcMs).toBe(before.utcMs);
    expect(after.site).toBe(before.site);
    expect(after.frames).toBe(before.frames);
    expect(after.bodies).toBe(before.bodies);
    expect(after.location).toBe(before.location);
    expect(useConstructionStore.getState().history).toBe(construction);
    expect(useEphemerisStore.getState().origin).toBe(ephemeris.origin);
    expect(useEphemerisStore.getState().refraction).toBe(ephemeris.refraction);
    expect(usePlaybackStore.getState().playing).toBe(playing);
  });

  it('cardinal resets point at the horizon; zenith keeps the heading; look-at at the zenith keeps it too', () => {
    const sky = useSkyViewStore.getState;
    for (const [c, az] of [
      ['north', 0],
      ['east', 90],
      ['south', 180],
      ['west', 270],
    ] as const) {
      sky().lookCardinal(c);
      expect(sky().pointing).toEqual({ azimuthDeg: az, altitudeDeg: 0 });
    }
    sky().lookZenith();
    expect(sky().pointing).toEqual({ azimuthDeg: 270, altitudeDeg: 90 });
    sky().lookAtEnu([0, 0, 1]);
    expect(sky().pointing).toEqual({ azimuthDeg: 270, altitudeDeg: 90 });
    sky().lookAtEnu([1, 0, 0]);
    expect(sky().pointing.azimuthDeg).toBeCloseTo(90, 12);
    expect(sky().pointing.altitudeDeg).toBeCloseTo(0, 12);
  });

  it('a resize keeps the governing FOV and recomputes the other axis; invalid sizes are ignored', () => {
    const sky = useSkyViewStore.getState;
    sky().setFov(90);
    sky().setAspect(2);
    expect(currentSkyCamera(sky()).fov.horizontalDeg).toBe(90);
    expect(currentSkyCamera(sky()).fov.verticalDeg).toBeCloseTo((2 * Math.atan(0.5) * 180) / Math.PI, 12);
    sky().setAspect(0.5);
    expect(currentSkyCamera(sky()).fov.horizontalDeg).toBe(90);
    expect(currentSkyCamera(sky()).fov.verticalDeg).toBeCloseTo((2 * Math.atan(2) * 180) / Math.PI, 12);
    sky().setAspect(0);
    sky().setAspect(Number.NaN);
    sky().setAspect(-1);
    expect(sky().aspect).toBe(0.5);
  });

  it('switching the governing axis keeps the visible region; FOV and cone are bounded', () => {
    const sky = useSkyViewStore.getState;
    sky().setAspect(1.6);
    sky().setFov(90);
    const before = currentSkyCamera(sky()).fov;
    sky().setFovAxis('vertical');
    const after = currentSkyCamera(sky()).fov;
    expect(sky().fovDeg).toBeCloseTo(before.verticalDeg, 12);
    expect(after.horizontalDeg).toBeCloseTo(before.horizontalDeg, 10);
    sky().setFov(1000);
    expect(sky().fovDeg).toBe(120);
    sky().setFov(0.01);
    expect(sky().fovDeg).toBe(1);
    sky().setConeDeg(500);
    expect(sky().coneDeg).toBe(180);
    sky().setConeDeg(-3);
    expect(sky().coneDeg).toBe(1);
  });

  it('restores only valid persisted values', () => {
    const current = useSkyViewStore.getState();
    const merged = mergePersistedSkyView(
      { pointing: { azimuthDeg: -90, altitudeDeg: 120 }, fovAxis: 'vertical', fovDeg: 300, coneEnabled: true, coneDeg: 'x', showFrustumOnSphere: false },
      current,
    );
    expect(merged.pointing).toEqual({ azimuthDeg: 270, altitudeDeg: 90 });
    expect(merged.fovAxis).toBe('vertical');
    expect(merged.fovDeg).toBe(120);
    expect(merged.coneEnabled).toBe(true);
    expect(merged.coneDeg).toBe(current.coneDeg);
    expect(merged.showFrustumOnSphere).toBe(false);
    const junk = mergePersistedSkyView({ pointing: { azimuthDeg: 'a' }, fovAxis: 'diagonal' }, current);
    expect(junk.pointing).toBe(current.pointing);
    expect(junk.fovAxis).toBe(current.fovAxis);
    expect(mergePersistedSkyView(null, current).fovDeg).toBe(current.fovDeg);
  });
});
