# Educational preset contract — P09/P10

`src/core/experiments/schema.ts` is the authoritative runtime validator/types; `catalog.json` bundles 21 local definitions (16 P09 + five P10 historical eclipses). There is no executable expression language or file-open operation. The worksheet's JSON editor accepts data only. Unknown fields are rejected at each object level. Full parsing/materialization/geometry evaluation completes before scene mutation; invalid data leaves scientific/scene state unchanged and reports an error.

| Field | v1 contract |
|---|---|
| `format`, `version`, `id` | `sal.preset`, integer 1, unique catalog ID with lowercase letters/digits/hyphens (1–80 chars) |
| `title`, `description`, `objective`, `change`, `observe`, `assumptions`, `expectation` | Required `{ en, fa }` nonempty strings, each ≤ 2000 chars |
| `references` | ≤ 8 `{title,url}` source links, HTTPS only |
| `observer` | Geodetic latitude −90…90°, east longitude −180…180°, ellipsoidal `heightM` −500…10000 m |
| `timeZone`, `time` | Valid IANA zone; `{kind:'utc',utcMs}` in 1900–2100, or `{kind:'season',year,event}` with year 1900…2100 and one of the four seasonal IDs; adapter resolves the event |
| `frames` | Nonempty list of equatorial/horizontal/ecliptic/galactic display frames; changing display never changes scientific vectors |
| `objects`, `select` | ≤ 100 ordered objects; unique object IDs (letters/digits/hyphens, 1–80 chars); selected declared ID or null |
| `camera` | Nonzero finite `focusEqj` vector, `azimuthDeg` 0…360, `altitudeDeg` −90…90, horizontal `fovDeg` 1…120 |
| `view`, `panels` | sphere/observer/gnomon/experiments/eclipses; explicit boolean tools/inspector/timeBar |
| `playback` | boolean `playing`, nonzero speed −86400…86400 simulated seconds per real second |
| `experiment`, `analemma` | geometry/triangle/daily-motion/season/parallax/gnomon/analemma/eclipse-solar/eclipse-lunar; only analemma requires `{year,hour,minute}` (1900…2100, 0…23, 0…59), otherwise null |

Objects:

- `point { id,label,source }`: vector source `{kind:'vector',frame:'EQJ'|'ENU',vector:[x,y,z]}` (finite components ≤ 1e6 magnitude and norm > 1e−12); `{kind:'of-date',hourAngleDeg,declinationDeg}` (H −180…180°, δ −90…90°); `{kind:'pole'}`; `{kind:'zenith'}`; `{kind:'body',body:'sun'|'moon',origin:'geocentric'|'topocentric'}`.
- `arc` / `great-circle` have `points:[id,id]`; `triangle` has three distinct IDs. Only earlier declared points may be referenced. `small-circle {id,pole,radiusDeg}` uses an earlier point and radius 1e−6…(180−1e−6)°.
- ENU vectors become horizon-bound; EQJ and initialized of-date directions inertial; pole becomes live `pole-of-date`; zenith is horizon-bound; body source is live body-linked. The existing construction commands and degeneracy policies are reused. Symbolic IDs are mapped to construction IDs and retained for linked readouts even after renaming.

## Loading, reset and recovery

The original P03 buttons now use `octant` and `great-vs-small` catalog definitions and the same recovery path. Loading owns a cloned definition, derives one observer/time context, creates a fresh construction without leftovers, initializes display/panels/view/sky camera/sphere focus/playback and P08/P05 settings, then publishes synchronously. Reset reloads the active definition, including edited session copies, and resets the local gnomon date via a revision remount.

The visible notice promises recovery of the **first pre-experiment scene**, retained across every later load/reset until Restore. It includes construction history, transient state/tool/selection, observer/site/UTC/zone, panels/display/view, sphere and sky cameras, playback speed/window and gnomon/ephemeris settings. Restore consumes this checkpoint and pauses playback. Language and named-location catalog are not replaced by presets. This recovery lives in memory; closing the app loses it. No file persistence/close prompt is implemented ahead of P11.

Loaded constructions are immediately editable; bundled definitions remain unchanged. Create an editable copy makes a separate session definition. Edit JSON, validate/load, then reset from that edited definition. Copies and edits are session-only. References are links and educational statements are assumptions/invariants, not authority for precision claims.

## Version/migration path

v1 is the first declarative contract. The former procedural P03 examples were explicitly migrated to catalog entries; no older persisted file format existed. `migratePreset` currently accepts/validates only v1. Future versions require named transformations from a known older format, followed by full validation/materialization. Unknown/future versions return `unsupported-version`; never relabel them v1, execute scripts, or silently discard unknown data.

P11 must define the wider project schema, persist active preset provenance/edited definitions and recovery checkpoints, and integrate unsaved-change handling. The JSON editor is a useful testable boundary, not an early project file importer. Numerical conventions and event/time products are in SCIENCE_CONVENTIONS §12.4; architecture decisions in ADR-0001 A9.

P10 adds recognized enum values to v1 without changing fields or invalidating any P09 definition. Eclipse UTC seeds identify a historical example and trigger a bounded ±1-day provider search; contact times/classification are not preset constants. Auto-selection retains the seed UTC; choosing an occurrence/contact explicitly seeks the shared UTC. Map/FOV round trips do not reseed a preset. Recovery now also retains eclipse selection, search request/result and common angular zoom; outstanding jobs/local metadata are cleared and local circumstances recomputed for the restored site. No durable P11 persistence is implied. `reports/p10-eclipse-report.md` separates source provenance, provider timing and qualitative regional visibility evidence.
