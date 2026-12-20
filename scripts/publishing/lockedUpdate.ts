import { spawn } from 'node:child_process';
import { PublishingError } from './report';

// The installed plugin reads, patches, then modifies the note: its If-Match
// check is not an atomic file transaction. Windows FileShare.None supplies the
// required exclusion against other helpers AND editors, with a hash recheck.
const script = `
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [Text.UTF8Encoding]::new($false)
$file = $null
$original = $null
$writing = $false
try {
  $request = [Console]::In.ReadToEnd() | ConvertFrom-Json
  $file = [IO.FileStream]::new($request.path, [IO.FileMode]::Open, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None)
  if ($file.Length -gt 2097152) { throw 'size' }
  $original = [byte[]]::new([int]$file.Length)
  $count = 0
  while ($count -lt $original.Length) {
    $read = $file.Read($original, $count, $original.Length - $count)
    if ($read -eq 0) { throw 'read' }
    $count += $read
  }
  $hash = [Security.Cryptography.SHA256]::Create()
  try { $digest = ([BitConverter]::ToString($hash.ComputeHash($original))).Replace('-', '').ToLowerInvariant() } finally { $hash.Dispose() }
  if ($digest -ne $request.expected) { [Console]::Out.Write('stale'); exit 2 }
  $bytes = [Text.UTF8Encoding]::new($false).GetBytes($request.markdown)
  $file.Position = 0
  $writing = $true
  $file.Write($bytes, 0, $bytes.Length)
  $file.SetLength($bytes.Length)
  $file.Flush($true)
  [Console]::Out.Write('updated')
} catch {
  if ($writing -and $null -ne $file -and $null -ne $original) {
    try { $file.Position = 0; $file.Write($original, 0, $original.Length); $file.SetLength($original.Length); $file.Flush($true) } catch {}
  }
  [Console]::Out.Write('locked-update-failed')
  exit 1
} finally { if ($null -ne $file) { $file.Dispose() } }
`;
export async function lockedUpdate(path: string, expected: string, markdown: string): Promise<void> {
  if (process.platform !== 'win32') throw new PublishingError('windows-update-required-use-manual-copy');
  const env = { ...process.env }; delete env['OBSIDIAN_API_KEY'];
  await new Promise<void>((resolve, reject) => {
    const child = spawn('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, env, stdio: ['pipe', 'pipe', 'ignore'] });
    let output = '';
    const timer = setTimeout(() => { child.kill(); reject(new PublishingError('locked-update-timeout-check-backup')); }, 10000);
    child.stdout.on('data', chunk => { if (output.length < 200) output += chunk.toString(); });
    child.on('error', () => { clearTimeout(timer); reject(new PublishingError('locked-update-unavailable')); });
    child.stdin.on('error', () => { /* close/error below handles the failure without raw data */ });
    child.on('close', code => { clearTimeout(timer); if (code === 0 && output === 'updated') resolve(); else reject(new PublishingError(output === 'stale' ? 'preview-stale' : 'locked-update-failed-check-backup')); });
    child.stdin.end(JSON.stringify({ path, expected, markdown }));
  });
}
