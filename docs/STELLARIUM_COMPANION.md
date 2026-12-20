# Optional Stellarium companion — P13

Supported contract: separately installed Stellarium23.4, executable/RemoteControl23.4.0. Only that signature is accepted. Lab science works independently; no auto-connect, embedded GUI, second engine or new dependency. P15 rebuilt the app with this capability: code7857933, local `release/P15-7857933`. The 2026-10-06 source review improves guidance/error messages; those later text changes are not in the immutable P15 binaries. Run the current source to see them.

**Current live status (2026-10-06):** installed executable23.4.0; no running Stellarium or listener on8090/18090; owner's config has `plugins_load_at_startup/RemoteControl=false`. Enabled inbound allow rules cover Stellarium on Private/Public; this process is not elevated. No owner config/firewall change or new live success is claimed. Existing P13 live evidence remains historical. [Persian walkthrough, observed prerequisites and exact Windows checks](STELLARIUM_GUIDE_FA.md), [current review evidence](reports/stellarium-review-2026-10-06.md).

## Full implementation path

```mermaid
flowchart LR
  O["TimeObserverBar / observerStore: UTC + location"] --> P["InspectorPanel → StellariumPanel"]
  V["ObserverPanel / skyViewStore: Az, Alt, scalar FOV"] --> P
  P --> B["window.labBridge.stellarium(request)"]
  B --> I["preload → lab:stellarium IPC"]
  I --> M["Electron main: trusted sender + per-window client"]
  M --> H["HTTP on literal loopback → RemoteControl23.4.0"]
  H --> W["Separate Stellarium sky window"]
  H --> R["acknowledgement/error → Lab status"]
```

| Layer | Actual source / responsibility |
|---|---|
| Visibility | `src/ui/App.tsx`, `components/HeaderBar.tsx`, `InspectorPanel.tsx`: toolbar Inspector/پنل اطلاعات, scroll to optional details under Sun/Moon. Hiding inspector unmounts/disconnects. |
| UI/session | `src/ui/components/StellariumPanel.tsx`: local React state for host127.0.0.1, port8090, password/version confirmation, connected/follow and selected fields. Defaults send time+site only. No persistent companion store. |
| Scientific/display input | `src/state/observerStore.ts`: UTC and geodetic site/datum. `src/state/skyViewStore.ts` via `ObserverPanel.tsx`: first-person Az/Alt/FOV. External sphere orbit or selected construction point is **not** this pointing. |
| Contract | `src/shared/stellarium.ts`: closed request/result types, strict keys, loopback/port/date/angle ranges, JD/height/SEU conversions. |
| Bridge | `src/ui/bridge.ts` → `src/shared/bridge.ts` (`labBridge`, `lab:stellarium`) → `electron/preload/index.ts` frozen typed invoke. |
| Main | `electron/main/ipc.ts`: trusted renderer check, one client per BrowserWindow, dispose on navigation/close. `electron/main/stellarium.ts`: Node HTTP, session credentials, read-only handshake, ordered selected POSTs, bounds/cancellation/partial receipt. |
| Verification | `tests/unit/stellarium.test.ts`: real loopback HTTP mocks/conversions/errors. `tests/e2e/electron-stellarium.spec.ts`: actual Electron UI→IPC→HTTP with labelled mock. `scripts/stellarium-live.ts`: separate installed-app harness, only after protected-listener prerequisite. |

This is a one-way control link, not a file/export/import pipeline. Test/Connect read plugin/status metadata; they do not send Lab time/site/view. Send issues selected commands; Follow subscribes to selected stores. Responses only update this panel's receipt/error state. There is no continuous readback/reverse synchronization into Lab or embedded Stellarium preview.

## Setup and explicit actions

```powershell
Set-Location '.'
git branch --show-current # claude/brave-davinci-y85apz
git status --short --branch
npm.cmd run setup:electron
npm.cmd run build
npm.cmd start
```

New checkouts need npm.cmd ci first. Preserve unrelated changes/projects/profiles. In Stellarium: verify Help→About23.4; F2→Plugins→Remote Control→Load at startup, restart; configure password and server port8090(default, configurable). CORS is unnecessary. **23.4 binds all interfaces**: keep effective inbound firewall blocking/no matching Stellarium or generic port allow rule; never open a port/tunnel or approve network access. SAL only connects to literal127.0.0.1/::1; that does not change the separate plugin's listener.

In the Lab inspector's optional details, set loopback/port, confirm version and enter session password. Test checks and stays disconnected. Connect retains credentials only in main memory. Neither sends scientific state. Password input clears after either, so re-enter after Test for Connect. Select items then Send selected state now. Time/site default selected; pointing/FOV default off. Follow selected Lab changes explicitly sends/follows snapshots, including later project/preset loads. Uncheck/disconnect first if those inputs should not overwrite companion state. No feedback into Lab. Hiding/closing inspector disconnects; collapsing details retains session. Disconnect/window close clears secrets.

## Audited API and conventions

Read [official API headed23.4](https://stellarium.org/doc/23.0/remoteControlApi.html) (URL23.0), pinned [MainService](https://github.com/Stellarium/stellarium/blob/v23.4/plugins/RemoteControl/src/MainService.cpp), [LocationService](https://github.com/Stellarium/stellarium/blob/v23.4/plugins/RemoteControl/src/LocationService.cpp), [RequestHandler](https://github.com/Stellarium/stellarium/blob/v23.4/plugins/RemoteControl/src/RequestHandler.cpp), [RemoteControl](https://github.com/Stellarium/stellarium/blob/v23.4/plugins/RemoteControl/src/RemoteControl.cpp), installed CLI/default_cfg/webroot and actual live replies.

| Fixed operation | Meaning |
|---|---|
| GET /api/main/plugins, /api/main/status | Read-only handshake: loaded RemoteControl23.4.0, matching Server header, finite JD/FOV, Earth observer |
| POST /api/location/setlocationfields | Earth, north-positive geodetic latitude/east longitude degrees, integer MSL metres; fixed Lab location name |
| POST /api/main/time | JD=utcMs/86400000+2440587.5, timerate=0 JD/s(paused), dates1900–2100; no Lab playback-speed transfer |
| POST /api/main/focus then /api/main/view | Empty-target center clears tracking selection; altAz JSON3 South/East/Up = Lab ENU(E,N,U)→(−N,E,U), geometric setter/no refraction |
| POST /api/main/focus | Sun/Moon English target, center/track companion's own product |
| POST /api/main/fov | Explicitly selected Lab governing degree number copied as scalar aperture |

POSTs are form-urlencoded; Basic auth uses empty username. Actual focus(target) returns literal **true/false**, not ok; false fails even with200. Other selected setters must return ok. No arbitrary path/property/script/object name/DNS/external proxy. Renderer CSP stays connect-src none.

MSL inputs send H; ellipsoid inputs H=h−N using supplied geoid undulation; round to nearest metre. N=0 may mean unknown/approximate. [StelLocation](https://stellarium.org/doc/23.0/classStelLocation.html) documents MSL metres; angles are floats(live roundoff below0.0001°). No survey/stronger physical height-model agreement asserted.

Lab has a rectilinear rectangular frustum/chosen axis/measured aspect. Stellarium's [projection-dependent aperture](https://stellarium.org/doc/23.0/classStelProjector.html), viewport/roll/refraction/corrections differ. Same degree number does not preserve both edges/corners/cone/inclusion tests. No projection/aspect/refraction/roll/zenith heading/timezone/constructions/corrections/projects/eclipse synchronization or EQJ/ICRS/equinox equivalence. Sun/Moon selection is not copied Lab ephemerides.

Follow:200ms trailing debounce/max500ms during continuous playback; flush cancels older main batch. Per-frame cancellation would starve a slower planetarium. Order: location→time→release selection/pointing or target→FOV. Disconnect/uncheck cancels timers/network. No later operations from stale requests; already applied writes cannot be rolled back. API is non-atomic; lost acknowledgement can leave a write applied. Receipts show known acknowledged partial operations, not readback guarantees. Live tests separately read state.

2s absolute timeout/request,64KiB cap, no redirects;6s cross-supersession health budget exposes unresponsive service despite continuous replacement. Errors: invalid/range/empty, disconnected, unavailable(closed app/disabled plugin/refused), timeout, unauthorized, version-mismatch, protocol. Failures stop Follow/reconnect. Science/rendering never await service. No credentials/settings in project JSON/storage/reports/renderer logs.

## On-device test and checklist

First verify effective inbound firewall block and no matching Stellarium/unrestricted non-package allow rule. Run separately from GUI automation:

```powershell
$env:SAL_STELLARIUM_FIREWALL_CONFIRMED = '1' # only after checking protection
# Optional SAL_STELLARIUM_EXE / SAL_STELLARIUM_TEST_PORT(unused protected port)
npm.cmd exec vite -- build --config vite.stellarium.config.ts
# Optional: SAL_STELLARIUM_REPORT_PATH chooses a new evidence path.
node .tmp/stellarium-live-tool/stellarium-live.mjs
```

Script uses installed CLI version/default config **only in new owned .tmp/p13-live profile**, random password, port18090, atmosphere off for geometric readback, update plugins off; refuses occupied port. No owner profile/install/firewall changes. Only its own child is stopped; test credentials/backups cleared even on failure. Config template is never bundled/committed. New evidence defaults to `.tmp/stellarium-live-tool/live-report.json`, or explicit `SAL_STELLARIUM_REPORT_PATH`; archived P13 JSON is preserved. The manual8090 firewall example must be reviewed/adapted to18090 before claiming this separate harness port is protected.

[Final live JSON](reports/p13-stellarium-live.json):25actual checks, tested source/executable hashes, checkout commit(not a false exact uncommitted-source claim). JD/rate/site/FOV, Sun/Moon, N/E/S/W/zenith, wrong password, disconnect and stopped-app verified. GET altAz uses auto-refraction; test atmosphere off does not change owner's preference. **Transport/conversion validation, not independent astronomy/projection/eclipse/visual accuracy.** [Other results/failures](reports/p13-validation.md).

Manual acceptance: core works with companion closed; Test/Connect do not mutate it; Send only selected items; Follow/Disconnect during playback; wrong password/version, disabled plugin and slow service keep sphere usable. fa/en minimum-size inspector layout. Automated native dialogs stubbed; OS interactions remain manual.

## Separate-process notices

Installed GPL.txt is GPLv2; pinned plugin permits v2 or later. Attribution: Stellarium contributors; Remote Control Florian Schaukowitsch/Georg Zotti. [Tagged source/license](https://github.com/Stellarium/stellarium/tree/v23.4). No executable/library/GUI/source/sky assets ship in SAL. Review licensing/notice/source obligations before changing distribution; no exemption/commercial rights promise. SAL remains UNLICENSED. Starry Night manual commercial reference; Astrarium architectural reference, not another engine. P12 remaining checks retained; P14 separate.
