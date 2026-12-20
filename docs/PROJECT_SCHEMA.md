# Project files and reproducible exports — P11

P14 adds an **optional separate helper**, reusing this unmodified v1 schema and coherent semantic Markdown export. Stable project experiment identity determines the flat `04-Engineering/Astronomy__<UUID>.md` note; credentials/receipts are outside project files. [Manual-copy and deliberate verified publication](KNOWLEDGE_PUBLISHING.md). Original project/CSV/PNG remain local; publication is not proof of downstream indexing.

`sal.project` **version 1**, normally `*.sal.json`, is the first project-file format. It is distinct from `sal.preset` v1 and the older localStorage observer preference versions. No older project-file format exists or is migrated. Unknown versions (including 0 and future versions) receive `unsupported-version`; a future migration must name its source version, transform it explicitly and validate the resulting document before publication.

## Persisted inputs

The exact typed contract is `src/core/projects/model.ts`; the strict runtime parser is `schema.ts`. The root contains `format`, `version`, `experimentId`, `softwareVersion`, export/save `timestampUtc`, explicit `conventions`, `scene`, and optional first pre-preset `recovery` scene. Every field is allowlisted. A project contains:

- Construction definitions, stable p/a/t/g/s IDs, counters, creation order, point/normal/pole bindings, point links and inertial body-snapshot provenance; selection, radius and construction options. References must target existing points. Classified degeneracies remain definitions and recompute as invalid; no fabricated valid result is supplied.
- Observer geodetic location, entered height datum and geoid N, UTC milliseconds and IANA display zone. Map and numeric observer controls share this location. Named-location profile libraries are not copied into the project.
- Display frame/grid/correction preferences, origin/traces, selected stage, active panels, sphere yaw/pitch/zoom, first-person pointing/FOV/cone and captured viewport aspect. Aspect is remeasured when a viewport resizes; it does not imply identical physical monitor dimensions on another machine.
- Gnomon SI height/drawing radius, displayed units, analytic demo and selected civil trace date. Null date means no day was explicitly initialized; first entry to the view initializes its civil day.
- Playback controls/window; playback always opens paused. Performance anchors are never serialized.
- Owned preset definition, editable copies and symbolic lesson IDs. Deleted lesson objects may leave symbolic IDs, so a lesson can classify missing geometry without deleting provenance. The first pre-preset recovery scene survives saving/reopening; its undo stack and unsent worksheet drafts are not persisted.
- Submitted event/analemma request including its own site/zone/interval; observer UTC records any event/sample seek. Eclipse occurrence identity is **type + peak UTC**, alongside finder request and diagram zoom. Classification, contacts and local circumstances are recomputed, not accepted from disk.

Frames/body vectors/evaluation outputs/worker results/traces/history/GPU meshes/provider internals/OS paths/tokens are not authoritative file fields. Snapshot point vectors are intentional *inputs*, not cached live body values. Undo starts at the opened construction. Freeform unsent worksheet/editor drafts are not experiment inputs.

## Validation and publication

UTF-8 file and JSON payload limit: **2 MiB**. A bounded main-process read handles UTF-8 decoding and size; renderer schema checks syntax, required/unknown nested fields, finite numeric bounds, unit vectors, ID shape/counter safety, reference type, selection, IANA zone, real civil date, bounded event/analemma/eclipse requests and credential-like text. Objects/order/dictionaries are limited to 1,000 entries; saved editable presets to 100. Scheme/URLs remain inert strings; opening never executes expressions, navigates or downloads assets.

Derived observer, construction, submitted experiment and eclipse products are computed before any store is mutated. Bad/truncated/future/oversized files retain the current scene. Main process adopts an opened path only after successful validation/application, using a per-window opaque token. A rejected open cannot redirect a subsequent Save into the rejected file. Source data is never included in application log messages.

The frozen preload exposes the narrow `project(request)` operation and close notifications. Actions are individually allowlisted; payloads contain data and optional bounded *this-window* capture rectangle, never a renderer-selected filesystem path. Native dialogs grant paths. New/open/save/save-as and native close use Save/Discard/Cancel for dirty work. Cancel/failure retains work. Projects default to Documents, images to Pictures, recovery to the isolated application userData profile. Recovery is an explicit local checkpoint/open operation, not an automatic replacement or remote backup.

Save writes an exclusive same-directory temporary file, then renames it over the authorized destination; failures clean temporary data and retain prior destination bytes. This provides atomic replacement, not a power-loss durability guarantee. An export chooses a native parent directory and creates a **new** unique SAL directory. Its four companions are written in an exclusively created temporary directory and published by one directory rename. Prior export folders are never overwritten; failed temporary groups are cleaned. No partial published report group is returned as success.

## Export contract

The existing Save app image button remains; its adjacent scope menu chooses **Full app** or **Scientific view**. Both use the original Electron `capturePage` dependency/capture serializer. The latter captures the centre workspace (including the sphere/inset and stage controls), not the OS frame or other applications. These image-only files are separate from reopenable project files.

Project → **Report + CSV + scientific-view PNG** pauses playback, waits for pending shared computations, disables editing during capture/dialog and owns one validated snapshot. It keeps playback paused. All numerical outputs recompute exclusively from that snapshot. The native capture precedes the folder dialog. The companions have fixed relative links:

| File | Meaning |
| --- | --- |
| `experiment.sal.json` | Reopenable scientific inputs and provenance |
| `measurements.csv` | Raw construction/coordinates/FOV/body/gnomon/body traces, submitted events/analemma, selected eclipse products, explicit metadata |
| `report.md` | Frontmatter, objective, inputs, methods, assumptions, raw construction results, shadow and submitted event/eclipse explanation, limitations, sources and links |
| `view.png` | White-background centre workspace companion |

Snapshot UTC differs from export/save timestamp UTC. Event/analemma request sites may differ from the current observer: the request is retained and stated separately. Geometry and gnomon are geometric/no-aberration/no-refraction. Display-only refraction is separately named; rise/set/phase/season/eclipse solver products carry their distinct definitions. EQJ is mean equator/equinox J2000, **not ICRS**; ecliptic is mean J2000; ENU uses North→East azimuth. RA has decimal degrees and hours (15 deg/h). Heights use h=H+N for MSL. Limits and independent fixture evidence remain the P04–P10 measured bounds, not a new uncertainty claim.

CSV is long-form: record, object_id, label, utc_ms, utc_iso, frame, origin, quantity, value, unit. Double precision values are serialized directly, never from rounded UI labels. Null is an empty numeric cell, never zero. UTF-8, decimal point, CRLF; all text is quoted with doubled quotes. Text beginning with formula-like `= + - @` after whitespace or an initial tab/newline receives a leading apostrophe. Numeric negative values remain numbers. This may display an apostrophe when a reader treats all fields as literal text; the scientific numeric columns are unaffected.

Common pasted credential patterns (API key assignments, bearer strings, known secret-token prefixes and URL credentials) are rejected. No environment/secrets/settings or filesystem paths are serialized. This is not an assertion that arbitrary prose can reliably be classified as a secret; users should not type credentials into experiment labels.

Markdown is independently useful as semantic text. The current GraphRAG workflow is not invoked and cannot be assumed to interpret images or raw CSV automatically. No Obsidian/n8n ingestion, publication or packaging is performed in P11.

## Reproduction and evidence

`docs/examples/p11/` contains an actual Windows Electron export of the analytic octant plus an extra point. Triangle angle sum is 270 degrees and solid angle π/2 sr. The project is reopened/recomputed in unit tests and its CSV metadata/text structure matches exactly. Numeric Node vs Electron comparison has a predeclared **1e-12 scaled roundoff bound** (`abs(a-b)/max(1,abs(a))`), below physical reference tolerances; different V8 transcendental implementations can differ in last digits. Raw outputs are not rounded to obtain byte equality. Same-runtime immutable-snapshot exports are byte-identical. Report text, inputs, construction table and links are compared; the current-shadow numeric literal is checked through the corresponding CSV/model rows.

Regenerate the example deliberately, after `npm.cmd run build`, in PowerShell:

```powershell
$env:SAL_GENERATE_P11_EXAMPLE = '1'
npm.cmd run test:e2e:electron -- tests/e2e/electron-project.spec.ts
Remove-Item Env:SAL_GENERATE_P11_EXAMPLE
```

Tests stub native dialog *answers*, exercise actual isolated Electron filesystem/IPC/capture, and do not operate the owner's profile. Actual manual dialog selection/protected-folder OS UI, physical display scaling, packaged Windows artifacts and ingestion remain separate unrun acceptance items. Precise commands and final results are in PROGRESS/HANDOFF.
