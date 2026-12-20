import { createHash } from 'node:crypto';
import { parseProject } from '../../src/core/projects/schema';

export const LIMIT = 2 * 1024 * 1024;
export const OWNER = 'spherical-astronomy-lab/p14/v1';
export const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');
export interface Publication { experimentId: string; target: string; markdown: string; digest: string; sourceDigest: string }
export class PublishingError extends Error {
  constructor(public readonly code: string) { super(code); }
}
export function prepareReport(projectText: string, reportText: string): Publication {
  if (Buffer.byteLength(projectText) > LIMIT || Buffer.byteLength(reportText) > LIMIT || reportText.includes('\0')) throw new PublishingError('invalid-export');
  const parsed = parseProject(projectText);
  if (!parsed.ok) throw new PublishingError('invalid-project');
  const p = parsed.value;
  // Deliberately narrower than the project schema: no separators or platform names.
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(p.experimentId)) throw new PublishingError('invalid-experiment-id');
  const report = reportText.replace(/\r\n/g, '\n');
  const end = report.indexOf('\n---\n', 4);
  if (!report.startsWith('---\n') || end < 0) throw new PublishingError('invalid-report');
  const frontmatter = report.slice(4, end);
  const fields = new Map<string, string>();
  for (const line of frontmatter.split('\n')) {
    const match = /^([a-z_]+): (.*)$/.exec(line);
    if (!match || fields.has(match[1]!)) throw new PublishingError('invalid-report');
    fields.set(match[1]!, match[2]!);
  }
  const expected = { type: 'astronomy-experiment', project: 'spherical-astronomy-lab', experiment_id: p.experimentId,
    timestamp_utc: JSON.stringify(p.timestampUtc), snapshot_utc: JSON.stringify(new Date(p.scene.observer.utcMs).toISOString()),
    software_version: JSON.stringify(p.softwareVersion), domain: 'spherical-astronomy', status: 'educational-recomputed' };
  if (fields.size !== Object.keys(expected).length || Object.entries(expected).some(([k, v]) => fields.get(k) !== v)) throw new PublishingError('export-mismatch');
  const sourceDigest = sha256(projectText);
  const body = report.slice(end + 5).replace(/\[([^\]\n]+)\]\((experiment\.sal\.json|measurements\.csv|view\.png)\)/g, '$1 (local export companion: $2)');
  const markdown = `---\n${frontmatter}\npublisher: ${OWNER}\nsource_project_sha256: ${sourceDigest}\nsource_report_sha256: ${sha256(reportText)}\n---\n${body}\n## Publication scope\n\nPublished as semantic Markdown from a validated local P11 export. Project JSON, CSV and PNG remain in the original local export folder; they are not uploaded or semantically indexed here. Publication is separate from n8n synchronization and GraphRAG indexing. Current GraphRAG uses NLP without an LLM.\n`;
  if (Buffer.byteLength(markdown) > LIMIT) throw new PublishingError('invalid-export');
  return { experimentId: p.experimentId, target: `04-Engineering/Astronomy__${p.experimentId}.md`, markdown, digest: sha256(markdown), sourceDigest };
}
export function isOwned(text: string, id: string): boolean {
  const end = text.indexOf('\n---\n', 4);
  if (!text.startsWith('---\n') || end < 0) return false;
  const lines = text.slice(4, end).split('\n');
  return [`publisher: ${OWNER}`, `experiment_id: ${id}`, 'project: spherical-astronomy-lab', 'type: astronomy-experiment'].every(line => lines.filter(x => x === line).length === 1)
    && ['publisher', 'experiment_id', 'project', 'type'].every(key => lines.filter(line => line.startsWith(`${key}:`)).length === 1);
}
