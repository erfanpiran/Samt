import { useEffect, useMemo, useRef, useState } from 'react';
import { geocentricSubPoint } from '../../adapters/astronomyEngine';
import { formatDms } from '../../core/geodesy/geoInput';
import { solarDarkBandRects, solarTerminatorPaths } from '../../core/coordinates/olympiadOverlays';
import { computeGreatCirclePath, sampleGreatCirclePath } from '../../core/geodesy/greatCirclePath';
import {
  MECCA_LAT_LON,
  computeBearingToTarget,
  sampleSatelliteGroundTrack,
  standardTimeZoneForLon,
} from '../../core/geometry/satellites';
import { useAnalyticalSatelliteStore } from '../../state/analyticalSatelliteStore';
import { useOlympiadOverlayStore } from '../../state/olympiadOverlayStore';
import { MAP_VIEWBOX, fromMap, ringsToPath, seamDuplicates, toMap } from '../../core/geodesy/mapProjection';
import { OBSERVER_PRESETS, presetLocation, useObserverStore } from '../../state/observerStore';
import worldMap from '../assets/world-land-110m.json';
import type { MessageKey } from '../i18n/messages';
import { useI18n } from '../i18n/useI18n';
import { useLabStore } from '../../state/labStore';
import { isFieldLocked, useLearningStore } from '../../state/learningStore';
import { formatCoordinate } from '../format';
import { LocationCard } from './LocationCard';

const LAND_PATH = ringsToPath(worldMap.rings);
const OBLIQUITY_DEG = 23.4392794; // tropics / polar circles drawn for orientation only


/**
 * Offline world map (P06): Natural Earth 1:110m land (public domain, bundled) on a plate carrée of geodetic latitude
 * and longitude. A click sets the observer's latitude/longitude through the SAME observer store as the numeric fields
 * (elevation and datum are kept; the UTC instant and the time zone are never changed by a location change).
 */
export function MapView() {
  const precision = useLabStore((s) => s.coordinatePrecision);
  const { t, language } = useI18n();
  const fa = language === 'fa';
  const svgRef = useRef<SVGSVGElement>(null);
  const location = useObserverStore((s) => s.location);
  const namedLocations = useObserverStore((s) => s.namedLocations);
  const bodies = useObserverStore((s) => s.bodies);
  const utcMs = useObserverStore((s) => s.utcMs);
  const showTerminator = useOlympiadOverlayStore((s) => s.showMapTerminator);
  const showTwilight = useOlympiadOverlayStore((s) => s.showMapTwilight);
  const showGreatCirclePath = useOlympiadOverlayStore((s) => s.showGreatCirclePath);
  const gcFrom = useOlympiadOverlayStore((s) => s.gcFrom);
  const gcTo = useOlympiadOverlayStore((s) => s.gcTo);
  const siteLocked = useLearningStore((s) => isFieldLocked(s, 'observer.latDeg') || isFieldLocked(s, 'observer.lonDeg'));
  const [hover, setHover] = useState<{ latitudeDeg: number; longitudeDeg: number } | null>(null);
  const [scale, setScale] = useState(2);
  const [showTimeZones, setShowTimeZones] = useState(false);
  const [showSatellite, setShowSatellite] = useState(false);
  const [showQibla, setShowQibla] = useState(false);
  const frames = useObserverStore((s) => s.frames);
  const satA = useAnalyticalSatelliteStore((s) => s.aKm);
  const satE = useAnalyticalSatelliteStore((s) => s.e);
  const satI = useAnalyticalSatelliteStore((s) => s.iDeg);
  const satRaan = useAnalyticalSatelliteStore((s) => s.raanDeg);
  const satU = useAnalyticalSatelliteStore((s) => s.argLatDeg);

  // Pixels per degree, for constant-size markers and labels.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const update = (): void => {
      const rect = svg.getBoundingClientRect();
      setScale(Math.max(0.5, Math.min(rect.width / MAP_VIEWBOX.width, rect.height / MAP_VIEWBOX.height)));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(svg);
    return () => observer.disconnect();
  }, []);

  const toLocation = (event: { clientX: number; clientY: number }): { latitudeDeg: number; longitudeDeg: number } | null => {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return null;
    const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(ctm.inverse());
    if (p.x < MAP_VIEWBOX.x - 1 || p.x > MAP_VIEWBOX.x + MAP_VIEWBOX.width + 1 || p.y < MAP_VIEWBOX.y - 1 || p.y > MAP_VIEWBOX.y + MAP_VIEWBOX.height + 1) return null;
    const g = fromMap(p.x, p.y);
    // 4 decimals ≈ 11 m: the map's own resolution is far coarser (1:110m)
    return { latitudeDeg: Math.round(g.latitudeDeg * 1e4) / 1e4, longitudeDeg: Math.round(g.longitudeDeg * 1e4) / 1e4 };
  };

  const select = (event: React.MouseEvent<SVGSVGElement>): void => {
    if (siteLocked) return;
    const g = toLocation(event);
    if (!g) return;
    useObserverStore.getState().setSite({ latitudeDeg: g.latitudeDeg, longitudeDeg: g.longitudeDeg === -180 ? 180 : g.longitudeDeg, heightM: location.elevationM });
  };

  const px = (n: number): number => n / scale; // CSS pixels → map degrees
  const sun = useMemo(() => geocentricSubPoint(utcMs, bodies.sun.geocentric.direction), [utcMs, bodies]);
  const moon = useMemo(() => geocentricSubPoint(utcMs, bodies.moon.geocentric.direction), [utcMs, bodies]);
  const terminator = useMemo(() => (showTerminator ? solarTerminatorPaths(sun.latitudeDeg, sun.longitudeDeg, 0, 2) : null), [showTerminator, sun]);
  const nightBands = useMemo(() => (showTerminator ? solarDarkBandRects(sun.latitudeDeg, sun.longitudeDeg, 0, 4) : []), [showTerminator, sun]);
  const civilBands = useMemo(() => (showTwilight ? solarDarkBandRects(sun.latitudeDeg, sun.longitudeDeg, -6, 6) : []), [showTwilight, sun]);
  const astroBands = useMemo(() => (showTwilight ? solarDarkBandRects(sun.latitudeDeg, sun.longitudeDeg, -18, 6) : []), [showTwilight, sun]);
  const gcInfo = useMemo(() => (showGreatCirclePath ? computeGreatCirclePath(gcFrom, gcTo) : null), [showGreatCirclePath, gcFrom, gcTo]);
  const gcSegments = useMemo(() => (showGreatCirclePath ? sampleGreatCirclePath(gcFrom, gcTo, 96) : []), [showGreatCirclePath, gcFrom, gcTo]);
  const gcParallel = useMemo(() => {
    if (!showGreatCirclePath || gcInfo?.parallelKm === null || !gcInfo) return null;
    const meanLat = (gcFrom.latDeg + gcTo.latDeg) / 2;
    const delta = ((((gcTo.lonDeg - gcFrom.lonDeg) + 540) % 360) + 360) % 360 - 180;
    const pts: string[] = [];
    for (let i = 0; i <= 48; i += 1) {
      const m = toMap(meanLat, gcFrom.lonDeg + (delta * i) / 48);
      pts.push(`${m.x.toFixed(2)},${m.y.toFixed(2)}`);
    }
    return pts.join(' ');
  }, [showGreatCirclePath, gcInfo, gcFrom, gcTo]);
  const tzInfo = useMemo(() => standardTimeZoneForLon(location.longitudeDeg), [location.longitudeDeg]);
  const satTrack = useMemo(
    () =>
      showSatellite
        ? sampleSatelliteGroundTrack({
            aKm: satA,
            e: satE,
            iDeg: satI,
            raanDeg: satRaan,
            argLatDeg: satU,
            gmstDeg: frames.sidereal.gastHours * 15,
            orbits: 1,
            segments: 120,
          })
        : null,
    [showSatellite, satA, satE, satI, satRaan, satU, frames.sidereal.gastHours],
  );
  const qibla = useMemo(() => (showQibla ? computeBearingToTarget(location.latitudeDeg, location.longitudeDeg) : null), [showQibla, location.latitudeDeg, location.longitudeDeg]);
  const qiblaSegments = useMemo(
    () => (showQibla ? sampleGreatCirclePath({ latDeg: location.latitudeDeg, lonDeg: location.longitudeDeg }, MECCA_LAT_LON, 48) : []),
    [showQibla, location.latitudeDeg, location.longitudeDeg],
  );
  const observer = toMap(location.latitudeDeg, location.longitudeDeg);
  const named = [
    ...OBSERVER_PRESETS.map((p) => ({ key: p.id, name: t(`timebar.preset.${p.id}` as MessageKey), loc: presetLocation(p) })),
    ...namedLocations.map((n) => ({ key: n.id, name: n.name, loc: n.location })),
  ];

  const parallels = [-60, -30, 30, 60];
  const meridians = [-150, -120, -90, -60, -30, 30, 60, 90, 120, 150];
  return (
    <div className="earthmap" data-testid="earth-map">
      <div className="earthmap__map">
        <svg
          ref={svgRef}
          viewBox={`${MAP_VIEWBOX.x} ${MAP_VIEWBOX.y} ${MAP_VIEWBOX.width} ${MAP_VIEWBOX.height}`}
          preserveAspectRatio="xMidYMid meet"
          role="img"
          aria-label={t('map.ariaLabel')}
          data-testid="earth-map-svg"
          onClick={select}
          onPointerMove={(e) => setHover(toLocation(e))}
          onPointerLeave={() => setHover(null)}
        >
          <rect className="earthmap__ocean" x={-180} y={-90} width={360} height={180} />
          <path className="earthmap__land" d={LAND_PATH} />
          {showTerminator && (
            <g className="earthmap__terminator" data-testid="map-terminator" aria-hidden="true">
              {nightBands.map((d, i) => (
                <path key={`n${i}`} className="earthmap__night" d={d} />
              ))}
              {terminator?.linePaths.map((d, i) => (
                <path key={`tl${i}`} className="earthmap__terminator-line" d={d} />
              ))}
            </g>
          )}
          {showTwilight && (
            <g className="earthmap__twilight" data-testid="map-twilight" aria-hidden="true">
              {civilBands.map((d, i) => (
                <path key={`cw${i}`} className="earthmap__twilight-civil" d={d} />
              ))}
              {astroBands.map((d, i) => (
                <path key={`aw${i}`} className="earthmap__twilight-astro" d={d} />
              ))}
            </g>
          )}
          {parallels.map((lat) => (
            <line key={`p${lat}`} className="earthmap__grid" x1={-180} x2={180} y1={-lat} y2={-lat} />
          ))}
          {meridians.map((lon) => (
            <line key={`m${lon}`} className="earthmap__grid" x1={lon} x2={lon} y1={-90} y2={90} />
          ))}
          {[OBLIQUITY_DEG, -OBLIQUITY_DEG, 90 - OBLIQUITY_DEG, OBLIQUITY_DEG - 90].map((lat) => (
            <line key={`c${lat}`} className="earthmap__circle" x1={-180} x2={180} y1={-lat} y2={-lat} />
          ))}
          <line className="earthmap__axis" x1={-180} x2={180} y1={0} y2={0} />
          <line className="earthmap__axis" x1={0} x2={0} y1={-90} y2={90} />
          <rect className="earthmap__frame" x={-180} y={-90} width={360} height={180} />

          {named.map(({ key, name, loc }) => {
            const p = toMap(loc.latitudeDeg, loc.longitudeDeg);
            return (
              <g key={key} className="earthmap__named" data-named={key}>
                <circle cx={p.x} cy={p.y} r={px(3)} />
                <text x={p.x + px(5)} y={p.y - px(4)} fontSize={px(11)}>
                  {name}
                </text>
              </g>
            );
          })}

          {showTimeZones && (
            <g className="earthmap__tz" data-testid="map-tz-overlay" aria-hidden="true">
              {Array.from({ length: 25 }, (_, i) => i - 12).map((h) => {
                const lon = h * 15;
                const edge = Math.max(-180, lon - 7.5);
                return (
                  <g key={h}>
                    {h > -12 && <line className="earthmap__tz-line" x1={edge} y1={-90} x2={edge} y2={90} strokeWidth={px(0.6)} />}
                    <text className="earthmap__tz-label" x={lon} y={-82} fontSize={px(7)}>
                      {h === 0 ? '0' : `${h > 0 ? '+' : ''}${h}`}
                    </text>
                  </g>
                );
              })}
            </g>
          )}
          {showSatellite && satTrack && (
            <g data-testid="map-sat-overlay" aria-hidden="true">
              {satTrack.segments.map((seg, i) => (
                <polyline
                  key={`st${i}`}
                  className="earthmap__sat-track"
                  strokeWidth={px(1.5)}
                  points={seg.map((pt) => { const m = toMap(pt.latDeg, pt.lonDeg); return `${m.x.toFixed(2)},${m.y.toFixed(2)}`; }).join(' ')}
                />
              ))}
              {satTrack.footprintSegments.map((seg, i) => (
                <polyline
                  key={`fp${i}`}
                  className="earthmap__footprint"
                  strokeWidth={px(1.1)}
                  points={seg.map((pt) => { const m = toMap(pt.latDeg, pt.lonDeg); return `${m.x.toFixed(2)},${m.y.toFixed(2)}`; }).join(' ')}
                />
              ))}
              <circle
                cx={toMap(satTrack.subSatellite.latDeg, satTrack.subSatellite.lonDeg).x}
                cy={toMap(satTrack.subSatellite.latDeg, satTrack.subSatellite.lonDeg).y}
                r={px(4)}
                fill="var(--violet)"
                stroke="var(--bg)"
                strokeWidth={px(1)}
              />
            </g>
          )}
          {showQibla && qibla && (
            <g data-testid="map-qibla-overlay" aria-hidden="true">
              {qiblaSegments.map((seg, i) => (
                <polyline
                  key={`qb${i}`}
                  className="earthmap__qibla"
                  strokeWidth={px(1.6)}
                  points={seg.map((pt) => { const m = toMap(pt.latDeg, pt.lonDeg); return `${m.x.toFixed(2)},${m.y.toFixed(2)}`; }).join(' ')}
                />
              ))}
              <circle cx={toMap(MECCA_LAT_LON.latDeg, MECCA_LAT_LON.lonDeg).x} cy={toMap(MECCA_LAT_LON.latDeg, MECCA_LAT_LON.lonDeg).y} r={px(3.5)} fill="var(--amber)" />
            </g>
          )}
          {showGreatCirclePath && gcInfo && (
            <g className="earthmap__gc" data-testid="map-gc-overlay" aria-hidden="true">
              {gcParallel && (
                <polyline
                  className="earthmap__gc-parallel"
                  data-testid="map-gc-parallel"
                  points={gcParallel}
                  fill="none"
                />
              )}
              {gcSegments.map((seg, i) => (
                <polyline
                  key={`gc${i}`}
                  className="earthmap__gc-line"
                  data-testid={i === 0 ? 'map-gc-path' : undefined}
                  points={seg.map((pt) => { const m = toMap(pt.latDeg, pt.lonDeg); return `${m.x.toFixed(2)},${m.y.toFixed(2)}`; }).join(' ')}
                  fill="none"
                />
              ))}
              {[gcFrom, gcTo].map((pt, i) => {
                const m = toMap(pt.latDeg, pt.lonDeg);
                return <circle key={`ep${i}`} className="earthmap__gc-endpoint" cx={m.x} cy={m.y} r={px(3.5)} />;
              })}
              {(() => {
                const mv = toMap(gcInfo.vertex.latDeg, gcInfo.vertex.lonDeg);
                return (
                  <g data-testid="map-gc-vertex">
                    <circle className="earthmap__gc-vertex" cx={mv.x} cy={mv.y} r={px(4)} />
                    <text x={mv.x + px(5)} y={mv.y - px(4)} fontSize={px(10)}>
                      {`${Math.abs(gcInfo.vertexLatDeg).toFixed(1)}°${gcInfo.vertexLatDeg >= 0 ? 'N' : 'S'}`}
                    </text>
                  </g>
                );
              })()}
            </g>
          )}
          <g className="earthmap__subpoint earthmap__subpoint--sun" data-testid="subpoint-sun">
            <circle cx={toMap(sun.latitudeDeg, sun.longitudeDeg).x} cy={toMap(sun.latitudeDeg, sun.longitudeDeg).y} r={px(6)} />
          </g>
          <g className="earthmap__subpoint earthmap__subpoint--moon" data-testid="subpoint-moon">
            <circle cx={toMap(moon.latitudeDeg, moon.longitudeDeg).x} cy={toMap(moon.latitudeDeg, moon.longitudeDeg).y} r={px(5)} />
          </g>

          {!siteLocked && seamDuplicates(location.longitudeDeg).map((x) => (
            <g key={x} className="earthmap__observer" data-testid="map-observer" data-x={x} data-y={observer.y}>
              <line x1={x - px(10)} x2={x + px(10)} y1={observer.y} y2={observer.y} />
              <line x1={x} x2={x} y1={observer.y - px(10)} y2={observer.y + px(10)} />
              <circle cx={x} cy={observer.y} r={px(5)} />
            </g>
          ))}
        </svg>
        <p className="earthmap__hover" data-testid="map-hover" aria-live="polite">
          {hover ? (
            <bdi dir="ltr" className="num">
              {formatCoordinate(hover.latitudeDeg, precision, 4)}°, {formatCoordinate(hover.longitudeDeg, precision, 4)}° · {formatDms(hover.latitudeDeg, 'latitude', precision ?? 0)} {formatDms(hover.longitudeDeg, 'longitude', precision ?? 0)}
            </bdi>
          ) : (
            t('map.hint')
          )}
        </p>
        <p className="earthmap__legend">
          <span className="earthmap__key earthmap__key--observer" aria-hidden="true" /> {t('map.legendObserver')} ·{' '}
          <span className="earthmap__key earthmap__key--sun" aria-hidden="true" /> {t('map.legendSun')} ·{' '}
          <span className="earthmap__key earthmap__key--moon" aria-hidden="true" /> {t('map.legendMoon')} · {t('map.credit')}
        </p>
        <div className="earthmap__toggles">
          <label className="check-row">
            <input
              type="checkbox"
              data-testid="toggle-map-terminator"
              checked={showTerminator}
              onChange={(e) => useOlympiadOverlayStore.getState().setShowMapTerminator(e.target.checked)}
            />
            <span>{t('olympiad.mapTerminator')}</span>
          </label>
          <label className="check-row">
            <input
              type="checkbox"
              data-testid="toggle-map-twilight"
              checked={showTwilight}
              onChange={(e) => useOlympiadOverlayStore.getState().setShowMapTwilight(e.target.checked)}
            />
            <span>{t('olympiad.mapTwilight')}</span>
          </label>
          <label className="check-row">
            <input
              type="checkbox"
              data-testid="toggle-map-gc-path"
              checked={showGreatCirclePath}
              onChange={(e) => useOlympiadOverlayStore.getState().setShowGreatCirclePath(e.target.checked)}
            />
            <span>{fa ? 'کوتاه‌ترین مسیر (دایره عظیمه)' : 'Great-circle shortest path'}</span>
          </label>
          <label className="check-row">
            <input type="checkbox" data-testid="toggle-map-tz" checked={showTimeZones} onChange={(e) => setShowTimeZones(e.target.checked)} />
            <span>{fa ? 'مناطق زمانی ۱۵°' : '15° Time zones'}</span>
          </label>
          <label className="check-row">
            <input type="checkbox" data-testid="toggle-map-satellite" checked={showSatellite} onChange={(e) => setShowSatellite(e.target.checked)} />
            <span>{fa ? 'رد و پوشش ماهواره' : 'Satellite track & footprint'}</span>
          </label>
          <label className="check-row">
            <input type="checkbox" data-testid="toggle-map-qibla" checked={showQibla} onChange={(e) => setShowQibla(e.target.checked)} />
            <span>{fa ? 'جهت قبله (مکه)' : 'Qibla / Mecca bearing'}</span>
          </label>
        </div>
        {(showTimeZones || showQibla) && (
          <div className="earthmap__controls-bar" data-testid="map-extra-readout">
            {showTimeZones && (
              <span className="num" dir="ltr">{`${tzInfo.label} · Meridian ${tzInfo.centralMeridianDeg}° · LMT−UT: ${tzInfo.lmtMinusUtcHours >= 0 ? '+' : ''}${tzInfo.lmtMinusUtcHours.toFixed(2)}h`}</span>
            )}
            {showQibla && qibla && (
              <span className="num" dir="ltr" data-testid="map-qibla-readout">{`Qibla: ${qibla.bearingDeg.toFixed(2)}° (N→E) · ${qibla.distanceKm.toFixed(0)} km`}</span>
            )}
          </div>
        )}
        {showGreatCirclePath && gcInfo && (
          <div className="earthmap__gc-bar" data-testid="map-gc-readout">
            <span className="num" dir="ltr">
              {`GC: ${gcInfo.greatCircleKm.toFixed(0)} km`}
              {gcInfo.parallelKm !== null ? ` · Parallel: ${gcInfo.parallelKm.toFixed(0)} km · Saved: ${(gcInfo.savedKm ?? 0).toFixed(0)} km` : ''}
              {` · Vertex: ${Math.abs(gcInfo.vertexLatDeg).toFixed(2)}°${gcInfo.vertexLatDeg >= 0 ? 'N' : 'S'}`}
            </span>
            <div className="earthmap__gc-inputs">
              <label>
                <span>{fa ? 'مبدأ φ/λ' : 'From φ/λ'}</span>
                <input
                  type="number"
                  step="0.1"
                  aria-label="From latitude"
                  value={gcFrom.latDeg}
                  onChange={(e) => useOlympiadOverlayStore.getState().setGreatCircleRoute({ ...gcFrom, latDeg: Math.max(-90, Math.min(90, Number(e.target.value) || 0)) }, gcTo)}
                />
                <input
                  type="number"
                  step="0.1"
                  aria-label="From longitude"
                  value={gcFrom.lonDeg}
                  onChange={(e) => useOlympiadOverlayStore.getState().setGreatCircleRoute({ ...gcFrom, lonDeg: Math.max(-180, Math.min(180, Number(e.target.value) || 0)) }, gcTo)}
                />
              </label>
              <label>
                <span>{fa ? 'مقصد φ/λ' : 'To φ/λ'}</span>
                <input
                  type="number"
                  step="0.1"
                  aria-label="To latitude"
                  value={gcTo.latDeg}
                  onChange={(e) => useOlympiadOverlayStore.getState().setGreatCircleRoute(gcFrom, { ...gcTo, latDeg: Math.max(-90, Math.min(90, Number(e.target.value) || 0)) })}
                />
                <input
                  type="number"
                  step="0.1"
                  aria-label="To longitude"
                  value={gcTo.lonDeg}
                  onChange={(e) => useOlympiadOverlayStore.getState().setGreatCircleRoute(gcFrom, { ...gcTo, lonDeg: Math.max(-180, Math.min(180, Number(e.target.value) || 0)) })}
                />
              </label>
            </div>
          </div>
        )}
      </div>
      <LocationCard />
    </div>
  );
}
