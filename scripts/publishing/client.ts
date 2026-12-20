import https from 'node:https';
import { readFile } from 'node:fs/promises';
import { LIMIT, PublishingError } from './report';

export interface ApiResponse { status: number; text: string }
export interface ApiClient { request(path: string): Promise<ApiResponse> }
export async function configuredClient(env = process.env): Promise<ApiClient> {
  const key = env['OBSIDIAN_API_KEY'], caFile = env['OBSIDIAN_CA_FILE'];
  const port = env['OBSIDIAN_PORT'] ?? '27124';
  if (!key || /[\r\n]/.test(key) || !caFile || !/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535) throw new PublishingError('configuration-required');
  // Fail closed if the process was started with a global TLS bypass.
  if (env['NODE_TLS_REJECT_UNAUTHORIZED'] === '0') throw new PublishingError('global-tls-bypass-refused');
  let ca: Buffer;
  try { ca = await readFile(caFile); } catch { throw new PublishingError('ca-unavailable'); }
  return httpsClient(Number(port), key, ca);
}
export function httpsClient(port: number, key: string, ca: Buffer): ApiClient {
  return { request(path) {
    // Only service identity, the known folder, and flat Markdown notes are reachable.
    if (!(path === '/' || path === '/vault/04-Engineering/' || /^\/vault\/04-Engineering\/[^/]+\.md$/.test(path)) || /[\r\n?#]/.test(path)) throw new PublishingError('path-refused');
    return new Promise((resolve, reject) => {
      const req = https.request({ hostname: '127.0.0.1', port, path, method: 'GET', ca, rejectUnauthorized: true,
        headers: { Authorization: `Bearer ${key}`, Accept: 'text/markdown' } }, res => {
        const chunks: Buffer[] = []; let length = 0;
        res.on('data', (chunk: Buffer) => { length += chunk.length; if (length > LIMIT) req.destroy(new PublishingError('response-too-large')); else chunks.push(chunk); });
        res.on('end', () => {
          const status = res.statusCode ?? 0;
          if (status >= 300 && status < 400) reject(new PublishingError('redirect-refused'));
          else if (status === 401 || status === 403) reject(new PublishingError('authentication-failed'));
          else resolve({ status, text: Buffer.concat(chunks).toString('utf8') });
        });
        res.on('error', () => reject(new PublishingError('service-unavailable')));
      });
      const timer = setTimeout(() => req.destroy(new PublishingError('timeout')), 4000);
      req.on('close', () => clearTimeout(timer));
      req.on('error', error => reject(error instanceof PublishingError ? error : new PublishingError('connection-or-tls-failed')));
      req.end();
    });
  } };
}
