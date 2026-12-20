import type { ProjectDocument } from '../core/projects/model';
import { validateProject } from '../core/projects/schema';
import { allFrameAngles, applyMatrix } from '../core/coordinates/frames';
import { civilDate, civilDay, dailyTimes, shadowSamples } from '../core/gnomon/dailyTrace';
import { ANALYTIC_SUNLIGHT, shadowOf } from '../core/gnomon/shadow';
import { traceGrid } from '../core/time/playback';
import { formatDateTimeFields, zonedFields, formatOffset, zoneOffsetSeconds } from '../core/time/zonedTime';
import { skyCamera, classifyDirection } from '../core/view/skyCamera';
import { bodyState, eqjToEnuMatrix, solarNoons, refractionLiftDeg } from '../adapters/astronomyEngine';
import { prepareScene } from './projectScene';
import { TRACE_SPANS } from './ephemerisStore';
import { eclipseSnapshot } from './eclipseSnapshot';

export interface MeasurementRow { record: string; id: string; label: string; utcMs: number; frame: string; origin: string; quantity: string; value: number | string | null; unit: string }
/** Only text receives an apostrophe guard. Negative/exponent numeric cells remain numeric. */
export function csvCell(value: number | string | null): string {
  if (value === null) return '';
  if (typeof value === 'number') { if (!Number.isFinite(value)) throw new Error('nonfinite-export'); return String(value); }
  const safe = /^[\s]*[=+@-]|^[\t\r\n]/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}
const unitFor = (path: string): string => /(?:utcMs|UtcMs|startMs|endMs)/.test(path) ? 'ms-UTC' : /(?:Km|Shadow\.transverse)/.test(path) ? 'km' : /(?:Au)/.test(path) ? 'AU' : /(?:Deg)/.test(path) ? 'deg' : /(?:Hours)/.test(path) ? 'h' : /(?:Seconds|seconds)/.test(path) ? 's' : /(?:solidAngle)/.test(path) ? 'sr' : /(?:tipM|lengthM|heightM|eastM|northM|radiusM|elevationM|geoidUndulationM)/.test(path) ? 'm' : /(?:Rad|angles|sides|angleSum|perimeter|excessFromAngles|sweep|angularRadius|arc\.length|Residual|excessDiscrepancy)/.test(path) ? 'rad' : '1';
const md = (text: string): string => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('|', '\\|').replaceAll('\n', '<br>').replaceAll('\r', '');
/** Recomputes from an owned snapshot, never reads stores after this entry point. */
export function exportExperiment(input: ProjectDocument, scope: 'application' | 'scientific-view') {
  const parsed = validateProject(input); if (!parsed.ok) throw new Error(parsed.error);
  const doc = parsed.value, s = doc.scene, utcMs = s.observer.utcMs, ready = prepareScene(s), rows: MeasurementRow[] = [];
  const push = (record: string, id: string, label: string, time: number, frame: string, origin: string, quantity: string, value: MeasurementRow['value'], unit = unitFor(quantity)) => rows.push({ record, id, label, utcMs: time, frame, origin, quantity, value, unit });
  const flatten = (value: unknown, base: Omit<MeasurementRow, 'quantity' | 'value' | 'unit'>, path = ''): void => {
    if (value === null || typeof value === 'number' || typeof value === 'string' || typeof value === 'boolean') {
      rows.push({ ...base, quantity: path, value: typeof value === 'boolean' ? String(value) : value, unit: typeof value === 'number' ? unitFor(path) : 'text' });
    } else if (Array.isArray(value)) value.forEach((v, i) => flatten(v, base, `${path}[${i}]`));
    else if (value && typeof value === 'object') {
      const time = (value as { utcMs?: unknown }).utcMs;
      const contextual = typeof time === 'number' && Number.isFinite(time) ? { ...base, utcMs: time } : base;
      Object.entries(value).forEach(([k, v]) => { if (v !== undefined) flatten(v, contextual, path ? `${path}.${k}` : k); });
    }
  };
  for (const id of s.construction.order) {
    const o = s.construction.objects[id]!, e = ready.evaluation[id]!, label = o.label ?? id;
    const origin = o.kind === 'point' ? o.link?.origin ?? o.snapshot?.origin ?? 'abstract-direction' : 'resolved-EQJ-directions';
    const base = { record: 'construction', id, label, utcMs, frame: 'EQJ', origin };
    flatten(e, base);
    if (e.status === 'ok' && e.kind === 'point') {
      const angles = allFrameAngles(ready.derived.frames, e.direction);
      for (const [frame, a] of Object.entries(angles)) {
        push('coordinate', id, label, utcMs, frame, origin, 'longitudeDeg', a.lonDeg ?? null, 'deg'); push('coordinate', id, label, utcMs, frame, origin, 'latitudeDeg', a.latDeg, 'deg');
        if (frame === 'equatorial') push('coordinate', id, label, utcMs, frame, origin, 'raHours', a.lonDeg === undefined ? null : a.lonDeg / 15, 'h');
      }
      flatten(classifyDirection(skyCamera(s.sky.pointing, { axis: s.sky.fovAxis, degrees: s.sky.fovDeg }, s.sky.aspect), applyMatrix(ready.derived.frames.eqjToHorizontal, e.direction), s.sky.coneEnabled ? s.sky.coneDeg : null), { ...base, record: 'FOV', frame: 'ENU' });
    }
    if (s.constructionSettings.radius.enabled && e.status === 'ok') {
      const radius = s.constructionSettings.radius.value, unit = s.constructionSettings.radius.unit;
      if (e.kind === 'arc') push('physical', id, label, utcMs, 'sphere', origin, 'surfaceLength', e.arc.length * radius, unit);
      if (e.kind === 'triangle') { push('physical', id, label, utcMs, 'sphere', origin, 'surfaceArea', e.triangle.solidAngle * radius ** 2, `${unit}^2`); push('physical', id, label, utcMs, 'sphere', origin, 'surfacePerimeter', e.triangle.perimeter * radius, unit); }
    }
  }
  for (const body of ['sun', 'moon'] as const) for (const origin of ['geocentric', 'topocentric'] as const) {
    const value = ready.derived.bodies[body][origin];
    const base = { record: 'body', id: body, label: body, utcMs, frame: 'EQJ/ENU', origin };
    flatten(value, base);
    const angles = allFrameAngles(ready.derived.frames, value.direction);
    for (const [frame, a] of Object.entries(angles)) {
      push('body-coordinate', body, body, utcMs, frame, origin, 'longitudeDeg', a.lonDeg ?? null, 'deg');
      push('body-coordinate', body, body, utcMs, frame, origin, 'latitudeDeg', a.latDeg, 'deg');
      if (frame === 'equatorial') push('body-coordinate', body, body, utcMs, frame, origin, 'raHours', a.lonDeg === undefined ? null : a.lonDeg / 15, 'h');
    }
    if (s.ephemeris.refraction) push('body-display', body, body, utcMs, 'ENU', origin, 'refractedAltitudeDeg', angles.horizontal.latDeg + refractionLiftDeg(angles.horizontal.latDeg), 'deg');
  }
  const g = s.gnomon;
  const sunlight = g.demo ? ANALYTIC_SUNLIGHT[g.demo] : applyMatrix(ready.derived.frames.eqjToHorizontal, ready.derived.bodies.sun.topocentric.direction);
  flatten(shadowOf(g.heightM, sunlight), { record: 'gnomon-current', id: 'rod', label: g.demo ? `analytic-${g.demo}` : 'Sun', utcMs, frame: 'ENU', origin: g.demo ? 'analytic-demo' : 'topocentric' });
  const day = civilDay(g.date ?? civilDate(utcMs, s.observer.timeZone), s.observer.timeZone), times = dailyTimes(day);
  const trace = shadowSamples(times, times.map(t => applyMatrix(eqjToEnuMatrix(t, ready.site), bodyState('sun', 'topocentric', t, ready.site).direction)), g.heightM);
  for (const sample of trace) flatten(sample, { record: 'gnomon-trace', id: 'rod', label: 'geometric-Sun (demo does not affect trace)', utcMs: sample.utcMs, frame: 'ENU', origin: 'topocentric' });
  for (const t of solarNoons(day.startUtcMs, day.endUtcMs, ready.site)) push('gnomon-noon', 'rod', 'geometric-transit', t, 'ENU', 'topocentric', 'utcMs', t, 'ms-UTC');
  if (s.lab.display.showBodyTraces && s.ephemeris.traceSpan !== 'off') {
    const { halfMs, stepMs } = TRACE_SPANS[s.ephemeris.traceSpan];
    for (const body of ['sun', 'moon'] as const) {
      if (!(body === 'sun' ? s.lab.display.showSun : s.lab.display.showMoon)) continue;
      for (const t of traceGrid(utcMs, halfMs, stepMs)) {
        const direction = bodyState(body, s.ephemeris.origin, t, ready.site).direction;
        flatten(s.ephemeris.traceMode === 'horizon' ? applyMatrix(eqjToEnuMatrix(t, ready.site), direction) : direction, { record: 'body-trace', id: body, label: body, utcMs: t, frame: s.ephemeris.traceMode === 'horizon' ? 'ENU' : 'EQJ', origin: s.ephemeris.origin }, 'direction');
      }
    }
  }
  if (ready.result) flatten(ready.result, { record: 'experiment', id: s.preset.active?.id ?? 'custom', label: s.experiment?.kind ?? '', utcMs, frame: 'see-definition: apparent-events or ENU/true-of-date-analemma', origin: 'see-request' });
  if (ready.selected) {
    flatten(ready.selected, { record: 'eclipse-global', id: ready.selected.type, label: ready.selected.kind, utcMs, frame: 'event-solver', origin: 'geocentric' });
    flatten(ready.local, { record: 'eclipse-local', id: ready.selected.type, label: ready.selected.kind, utcMs, frame: 'see-altitudeConvention', origin: 'topocentric' });
    flatten(eclipseSnapshot(ready.selected.type, utcMs, ready.site, ready.derived.bodies), { record: 'eclipse-geometry', id: ready.selected.type, label: 'educational', utcMs, frame: 'EQJ', origin: 'see-product' });
  }
  const snapshotUtc = new Date(utcMs).toISOString(), localFields = zonedFields(utcMs, s.observer.timeZone);
  const metadata = { experiment_id: doc.experimentId, snapshot_utc: snapshotUtc, exported_utc: doc.timestampUtc, software_version: doc.softwareVersion, engine: 'Astronomy Engine 2.1.19', frame: 'EQJ mean equator/equinox J2000 (not ICRS)', ra: 'decimal degrees and decimal hours (15 deg/h)', timeZone: s.observer.timeZone, local: `${formatDateTimeFields(localFields)} ${formatOffset(zoneOffsetSeconds(utcMs, s.observer.timeZone))}`, location: s.observer.location, providerSite: ready.site, displayCorrections: s.ephemeris, imageScope: scope, validation: 'educational; existing independent fixture bounds only; no new precision claim' };
  flatten(metadata, { record: 'metadata', id: doc.experimentId, label: '', utcMs, frame: 'explicit per row', origin: s.ephemeris.origin });
  const header = ['record', 'object_id', 'label', 'utc_ms', 'utc_iso', 'frame', 'origin', 'quantity', 'value', 'unit'];
  const csv = `${header.join(',')}\r\n${rows.map(r => [r.record, r.id, r.label, r.utcMs, new Date(r.utcMs).toISOString(), r.frame, r.origin, r.quantity, r.value, r.unit].map(csvCell).join(',')).join('\r\n')}\r\n`;
  const geometry = rows.filter(r => r.record === 'construction' && typeof r.value === 'number' && !/vertices|direction|normal/.test(r.quantity));
  const title = s.preset.active?.title.en ?? 'Custom spherical astronomy experiment';
  const markdown = `---\ntype: astronomy-experiment\nproject: spherical-astronomy-lab\nexperiment_id: ${doc.experimentId}\ndomain: spherical-astronomy\ntimestamp_utc: ${JSON.stringify(doc.timestampUtc)}\nsnapshot_utc: ${JSON.stringify(snapshotUtc)}\nsoftware_version: ${JSON.stringify(doc.softwareVersion)}\nstatus: educational-recomputed\n---\n\n# ${md(title)}\n\n## Objective\n\n${md(s.preset.active?.objective.en ?? 'Reproduce the saved construction, observer-dependent directions and geometric measurements.')}\n\n${md(s.preset.active?.objective.fa ?? '')}\n\n## Inputs\n\nScientific snapshot: **${snapshotUtc}**, local **${metadata.local}** (${s.observer.timeZone}). Export time: ${doc.timestampUtc}. Selected view: ${s.lab.stageView}. PNG scope: ${scope}. Playback is paused at capture and remains paused; imported projects open paused. ${s.construction.order.length} construction objects retain their IDs, references and binding types.\n\nObserver: latitude ${ready.site.latitudeDeg} deg, east longitude ${ready.site.longitudeDeg} deg; entered elevation ${s.observer.location.elevationM} m (${s.observer.location.heightDatum}), geoid N=${s.observer.location.geoidUndulationM} m; provider ellipsoidal height ${ready.site.heightM} m. MSL uses h=H+N. Zone rules are the installed ICU IANA rules.\n\nDisplayed origin: ${s.ephemeris.origin}; display refraction: ${s.ephemeris.refraction}; body/geometry calculations are geometric with no aberration. Camera and FOV inputs, presets, event request sites/intervals and snapshot provenance are in the linked reopenable JSON. Live body points recompute at snapshot UTC; inertial snapshots preserve their recorded vector, origin, creation UTC, site and distance. FOV uses stored aspect ${s.sky.aspect}; a resized viewport measures its own aspect after reopening. Gnomon: height ${g.heightM} m, drawing radius ${g.radiusM} m, analytic demo ${g.demo ?? 'off'}, civil trace ${day.date} (${(day.endUtcMs - day.startUtcMs) / 3600000} h).\n\n## Methods\n\nAstronomy Engine **2.1.19**, software **${doc.softwareVersion}**. Recompute pure geometry from definitions and resolve bindings with observer/time matrices, not GPU meshes or rounded labels. EQJ is mean equator/equinox J2000; ecliptic is mean J2000; Galactic uses IAU 1958 on FK5 J2000. ENU azimuth increases North toward East. Angles use radians internally, degrees in coordinate rows; RA also has decimal hours (15 degrees per hour). Null means undefined, not zero. CSV values retain JavaScript double precision; each row has its UTC, frame, origin and unit.\n\n## Assumptions\n\nGnomon uses a vertical rod, horizontal tangent plane and geometric topocentric Sun-centre parallel rays, no weather/terrain/refraction. Daily trace uses five-minute samples plus the last second of the actual civil day; analytic demos affect only the current shadow. Body traces use the saved origin and trace cadence. Rise/set events instead use apparent upper-limb standard refraction; phase/season events use apparent geocentric longitude. Analemma uses geometric topocentric Sun, true-of-date declination and west-positive hour angle, with DST gaps/folds retained. Eclipse classification/contacts come from the provider solver, separately from educational disk/cone geometry; global solar occurrence differs from local circumstances. Missing night-time local contacts stay absent.\n\n## Results\n\n${geometry.length ? '| Object | Quantity | Value | Unit |\n| --- | --- | ---: | --- |\n' + geometry.map(r => `| ${md(r.label)} (${r.id}) | ${r.quantity} | ${r.value} | ${r.unit} |`).join('\n') : 'No finite construction scalar measurements in this snapshot.'}\n\n${trace.length} raw gnomon trace samples; ${rows.filter(r => r.record === 'body-trace').length / 3} body trace directions. ${rows.length} typed measurement rows in the CSV. Current shadow: ${JSON.stringify(shadowOf(g.heightM, sunlight))}.\n\n${ready.result ? 'Event/analemma result (recomputed from its own recorded request):\n\n```json\n' + JSON.stringify(ready.result, null, 2) + '\n```' : 'No event/analemma request was selected.'}\n\n${ready.selected ? 'Eclipse circumstances (recomputed):\n\n```json\n' + JSON.stringify({ global: ready.selected, local: ready.local }, null, 2) + '\n```' : 'No eclipse occurrence was selected.'}\n\n## Limitations\n\nEducational model; this export creates no new independently measured uncertainty bound. Existing P04/P05 coordinate/body fixtures, P09 event references and P10 eclipse references have their own matched products and tolerances; provider consistency is not an independent reference. No exact totality path, terrain horizon or validated lunar brightness model. Screenshot verifies appearance only. A text knowledge pipeline can ingest this explanation and tables; images/raw CSV are companions and are not automatically understood by GraphRAG.\n\n## Sources\n\n- [Astronomy Engine source and product documentation](https://github.com/cosinekitty/astronomy) (2.1.19).\n- Repository SCIENCE_CONVENTIONS sections 2, 12, 13, 14 and P04–P10 validation reports document conventions and evidence.\n${(s.preset.active?.references ?? []).map(r => `- ${md(r.title)}: ${r.url}`).join('\n')}\n\n## Linked output files\n\n- [Reopenable scientific inputs](experiment.sal.json)\n- [Raw measurements and traces](measurements.csv)\n- [White-background companion PNG](view.png)\n\nCSV policy: UTF-8, decimal point, CRLF, quoted text with doubled quotes. User text beginning with whitespace/control or = + - @ receives an apostrophe guard; negative numeric scientific values remain numeric. No remote assets are fetched on load.\n`;
  return { csv, markdown, rows, project: doc };
}
