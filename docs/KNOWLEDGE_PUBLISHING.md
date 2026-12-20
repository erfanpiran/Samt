# Optional experiment publication — P14

P14 is an explicit **separate local helper**, outside the offline Electron app. It prepares semantic Markdown and publishes one flat note into an explicitly configured local Obsidian vault, then verifies it through the authenticated HTTPS Local REST API. No renderer networking, extra bridge method, package dependency, Docker requirement or credential is added to the laboratory. The installed P12 executables are unchanged; their report export works with this helper.

## Actual integration contract

The verified Windows installation is Obsidian **1.13.7**, Local REST API with MCP **5.3.1**, listening on **127.0.0.1:27124**. The actual registered Personal-AI-Hub vault is `D:\New folder (8)\Unimech\ترم 2\DocumentsPersonal-AI-Hub\Personal-AI-Hub`. This differs from historical prompt paths; configure your actual vault rather than copying a stale path. The helper deliberately accepts this inspected API version only.

The inspected n8n `My workflow 3` lists `/vault/04-Engineering/`, splits `files`, reads each immediate filename and writes `obsidian__<filename>` to `/data/graphrag-input`. It does **not recurse**. Therefore the target is always **`04-Engineering/Astronomy__<experiment UUID>.md`**, with no subfolder. The source UUID is the existing project identity, never regenerated on retry. Existing notes require the exact P14 publisher/experiment/project/type frontmatter markers before any update is allowed.

Creation uses exclusive filesystem creation (`wx`). Updates use a Windows `FileStream` with **FileShare.None**, recheck the expected old SHA-256 *under the OS lock*, then write UTF-8 and flush; normal write errors attempt restoration under the same lock. Other writers/editors are excluded during this operation. Original content is first preserved in the local output folder as `<UUID>.<old SHA-256>.before.md`. A crash/power loss is not a transactional filesystem guarantee; review the retained backup if necessary. A short-lived per-note helper lock serializes helpers. A stale lock after a crash requires local review of that exact owned lock; no automatic stale-lock deletion.

This hybrid route is deliberate: the installed API PUT overwrites existing notes and does not enforce create-only preconditions. Its PATCH If-Match is a read/patch/modify sequence, not an atomic compare/write, and root content replacement preserves frontmatter. We do **not** use those write endpoints in the final helper. The HTTPS client has **GET only** for service identity, the known folder and flat Markdown notes. It binds the configured filesystem area to the serving vault with a read-only note-content witness; a missing witness or mismatch fails closed. This is a practical configuration check, not a cryptographic vault identity. Empty areas require a manual first copy. Junctions/symlinks that escape the configured area are refused.

## Local export and manual fallback (no service or secret required)

1. In the installed lab, choose Project → Report + CSV + scientific-view PNG. Select a writable output directory. The existing P11 export pauses playback, recomputes one coherent scientific snapshot and creates a new four-file group: `experiment.sal.json`, `report.md`, `measurements.csv`, `view.png`.
2. In Windows PowerShell, build the separate helper from this checkout (Node 24.21.0 verified; dependencies are already installed here):

```powershell
Set-Location -LiteralPath '.'
git status --short --branch
# Stay on claude/brave-davinci-y85apz and preserve unrelated edits.
# Fresh checkout only: npm.cmd ci
npm.cmd exec vite -- build --config vite.publish.config.ts
$export = 'C:\path\to\SAL-export-folder'
$output = 'C:\path\to\reviewed-publication-v1'
node .tmp/publish-report-tool/publish-report.mjs prepare $export $output
```

3. Review the generated `Astronomy__<UUID>.md`, including inputs, results, units, methods, limitations and source hashes. Copy **that file** directly into the existing vault's `04-Engineering` folder. For a first copy, .NET's create-only copy prevents overwriting an existing file:

```powershell
$prepared = Get-ChildItem -LiteralPath $output -Filter 'Astronomy__*.md' |
  Select-Object -First 1
$engineering = 'D:\your-existing-vault\04-Engineering'
[IO.File]::Copy($prepared.FullName, (Join-Path $engineering $prepared.Name), $false)
```

An existing destination must be reviewed as an update; do not rename to a new ID or blindly replace an unrelated note. Keep the previous report/backup when manually updating. The local original export remains the authoritative reopenable input/CSV/PNG group. Only semantic Markdown is published: local companion links are converted to explanatory text, with **no image/CSV upload or claim of semantic image ingestion**. [Checked example](examples/p14/README.md).

## Optional verified Publish action

Open the existing Obsidian vault and enable its already installed Local REST API. Supply the API key **only in the local helper process environment** as `OBSIDIAN_API_KEY` through your existing local secret mechanism. Never put it in chat, Git, project JSON, report text, command-line arguments, logs or a renderer. The helper does not automatically scrape plugin configuration for credentials.

Set `OBSIDIAN_CA_FILE` to a locally saved **public CA certificate** from the plugin's certificate settings, or its `crypto.caCert` public field. Do not export private keys. This machine's certificate SAN is IP `127.0.0.1`, issued by the plugin's local CA and valid until 2027-10-01. Node receives that CA on this one HTTPS client and retains certificate/hostname validation. `NODE_TLS_REJECT_UNAUTHORIZED=0` is refused; no global trust change or `curl -k` workaround. `OBSIDIAN_PORT` optionally selects a verified loopback port; default 27124. No arbitrary host or remote URL is accepted.

```powershell
# OBSIDIAN_API_KEY is already supplied locally; do not echo it.
$env:OBSIDIAN_CA_FILE = 'C:\private-local-config\obsidian-ca.pem'
$env:OBSIDIAN_VAULT_PATH = 'D:\your-existing-vault'
$previewText = node .tmp/publish-report-tool/publish-report.mjs preview $export $output
if ($LASTEXITCODE -ne 0) { throw 'Publication preview failed; local Markdown remains available.' }
$preview = $previewText | ConvertFrom-Json
$previewText
# Inspect target, action, local Markdown and hashes before the deliberate publish.
node .tmp/publish-report-tool/publish-report.mjs publish $export $output $preview.expected
```

The `expected` value binds **both** the reviewed remote version (or `absent`) and the new report digest. Changes to either require a fresh preview. Preview is read-only in the vault but creates/reuses the reviewed local Markdown. A changed export requires a new local output folder; existing differing prepared files are preserved. `create`, `update`, `unchanged` are distinct. Repeating the same completed publication verifies the same note and returns `unchanged`, without duplicate notes or images. Receipt JSON files are create-only and reusable only when their publication fields match; no unrelated local receipt is overwritten. Receipts are `<UUID>.<report digest>.<action>.receipt.json`; `verifiedAtUtc` records their first verification. Console output reflects the current readback.

The optional helper requires Windows PowerShell for locked updates; manual preparation works without it. A failed service/auth/TLS check prevents publication and leaves the offline lab usable. Requests have an absolute 4 s timeout, 2 MiB response/input bounds and no redirects. A lost acknowledgement can leave the new note written: run preview, then retry with the same reviewed content; do not create a second UUID. On a locked-update error inspect the backup before retrying. Locks are removed only by the invocation that acquired them. Error output contains stable codes rather than response bodies, keys or filesystem exception text. A malformed/mismatched export, unknown project schema, unrelated note, stale preview, mismatched vault or concurrent lock is refused.

## Publication, sync and indexing are separate

Every publication receipt records `publication: verified-by-https-readback`, **`n8n: not-verified`**, **`graphRag: not-verified`**. It never claims a rebuild from an upload.

On 2026-10-05 n8n health returned 200 and the existing rebuild server answered GET with 501 (POST-only handler). However all four stored workflows are inactive; the Engineering workflow begins with **`/clean-input`**, which deletes all `obsidian__*.md/.txt` input files. We did not activate/execute it, delete existing input, repurpose `/clean-github-skyroom`, alter workflows/volumes/tokens/permissions or change `github_sync_state`. A new safe downstream execution policy is required before that existing cleanup-driven workflow can be used under the owner's preserve-old-data constraint. Direct multi-repository GitHub sync remains a separate migration.

The existing GraphRAG configuration selects `extract_graph_nlp` with English regex extraction and no LLM stage in its active workflow list. Text/numeric tables carry the science; this does not make formulas, uncertainty bounds, Persian text, CSV or images independently understood. Model provider templates in the file are not proof that they were invoked. The current index has 16 documents and does **not** contain this experiment ID. No sync or rebuild was attempted. The legacy rebuild PowerShell script also lacks explicit native-command exit-code checks; a future test must inspect indexed document identity/content and graph outputs, not merely trust HTTP 200 or "DONE". We preserved that service rather than silently migrating it.

P14 historical validation: [actual checks/failures](reports/p14-validation.md). P15 subsequently rebuilt the local Windows candidate and retested the delivered helper unchanged; see [current acceptance](FINAL_ACCEPTANCE.md). No push/main/public release.
