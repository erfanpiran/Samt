export function electronPlatformPath(platform: string): string;
export function installPlatform(env: Record<string, string | undefined>, processPlatform: string): string;
export interface InspectInstallOptions {
  packageDir: string;
  version: string;
  platform: string;
  readText: (path: string) => string | null;
  exists: (path: string) => boolean;
}
export interface InstallInspection {
  healthy: boolean;
  problems: string[];
  binaryPath: string;
  expectedPathTxt: string;
}
export function inspectInstall(options: InspectInstallOptions): InstallInspection;
export type InstallFailureCategory = 'network' | 'proxy-or-tls' | 'not-found' | 'checksum' | 'permission' | 'unknown';
export function explainInstallFailure(
  output: string,
  context?: { cacheDir?: string; env?: Record<string, string | undefined> },
): { category: InstallFailureCategory; message: string };
