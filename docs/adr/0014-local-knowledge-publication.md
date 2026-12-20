# ADR-0014 — Explicit local report publishing with verified readback

Accepted 2026-10-05 for explicitly requested optional P14.

Reuse the P11 semantic Markdown/project export and keep integration outside Electron. A separate Node helper provides offline prepare, target/action/hash preview, deliberate Publish and an honest receipt. No dependencies, renderer privileges or schema/science conventions change.

Use the existing flat Engineering ingestion area and `Astronomy__<stable experiment UUID>.md`. Preserve semantic text; retain CSV/image/project locally. Ownership markers, strict source metadata matching and body-bound preview tokens prevent arbitrary path/write and accidental unrelated-note updates.

The inspected Local REST API 5.3.1 has insecure write semantics for this requirement: PUT replaces existing content; PATCH's conditional check is followed by an independent modify and root content preserves YAML. Therefore final writes use the explicit local vault path: exclusive creation, or Windows FileShare.None with a SHA-256 recheck and recoverable backup under a short-lived helper lock. Trusted authenticated HTTPS GET establishes service/witness/content and verifies the final bytes. No global TLS bypass, arbitrary host, command dispatch or credential collection. No unconditional PUT/PATCH fallback. Crash recovery is explicit, not a claimed filesystem transaction.

Do not execute/activate the existing inactive n8n Engineering workflow: its initial cleanup conflicts with preserving old input. Record upload, sync and index independently, including pending downstream execution. Do not modify existing volumes, notes, workflows, tokens, GitHub SHA state or source-specific cleanup rules. A safe downstream migration requires a separately reviewed design.
