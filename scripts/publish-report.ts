import { readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import { resolve, join, basename } from 'node:path';
import { configuredClient } from './publishing/client';
import { preview, publish } from './publishing/publish';
import { prepareReport, PublishingError, LIMIT } from './publishing/report';

async function main() {
  const [command, source, destination, expected, ...extra] = process.argv.slice(2);
  if (!source || !destination || extra.length || !['prepare', 'preview', 'publish'].includes(command ?? '') || (command === 'publish' ? !expected : expected !== undefined)) throw new PublishingError('usage: prepare|preview|publish EXPORT_FOLDER OUTPUT_FOLDER [EXPECTED_FROM_PREVIEW]');
  const input = resolve(source), output = resolve(destination);
  const paths = [join(input, 'experiment.sal.json'), join(input, 'report.md')];
  for (const path of paths) if ((await stat(path)).size > LIMIT) throw new PublishingError('invalid-export');
  const [project, report] = await Promise.all(paths.map(path => readFile(path, 'utf8')));
  const p = prepareReport(project!, report!);
  await mkdir(output, { recursive: true });
  const file = join(output, basename(p.target));
  // Existing local preparation is reusable only when byte-identical.
  try { await writeFile(file, p.markdown, { flag: 'wx' }); }
  catch (e) { if (!(e instanceof Error && 'code' in e && e.code === 'EEXIST') || await readFile(file, 'utf8') !== p.markdown) throw new PublishingError('local-output-conflict-use-new-output-folder'); }
  if (command === 'prepare') {
    console.info(JSON.stringify({ action: 'prepared-for-manual-copy', target: p.target, localFile: file, reportSha256: p.digest, publication: 'not-written', n8n: 'not-verified', graphRag: 'not-verified' }, null, 2)); return;
  }
  const client = await configuredClient();
  const receipt = command === 'preview' ? await preview(client, p) : await publish(client, p, process.env['OBSIDIAN_VAULT_PATH'] ?? '', output, expected!);
  if (command === 'publish') {
    const receiptPath = join(output, `${p.experimentId}.${p.digest}.${receipt.action}.receipt.json`);
    const content = JSON.stringify({ ...receipt, verifiedAtUtc: new Date().toISOString() }, null, 2);
    try { await writeFile(receiptPath, content, { flag: 'wx' }); }
    catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) throw new PublishingError('publication-verified-receipt-not-written');
      let existing;
      try { existing = JSON.parse(await readFile(receiptPath, 'utf8')); } catch { throw new PublishingError('publication-verified-local-receipt-conflict'); }
      if (Object.keys(existing).length !== Object.keys(receipt).length + 1 || !Number.isFinite(Date.parse(existing.verifiedAtUtc))
        || Object.entries(receipt).some(([key, value]) => existing[key] !== value)) throw new PublishingError('publication-verified-local-receipt-conflict');
    }
  }
  console.info(JSON.stringify(receipt, null, 2));
}
main().catch(error => { console.error(JSON.stringify({ publication: 'not-confirmed', error: error instanceof PublishingError ? error.code : 'local-operation-failed', n8n: 'not-verified', graphRag: 'not-verified' })); process.exitCode = 1; });
