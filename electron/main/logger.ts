import { appendFileSync, mkdirSync, renameSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { LogLevel } from '../../src/shared/bridge';
import { sanitizeLogMessage } from './security';

const MAX_LOG_BYTES = 1024 * 1024;

/** Small append-only file logger with one rotated backup. Never throws. */
export class FileLogger {
  private readonly file: string;
  private ready = false;

  constructor(private readonly directory: string) {
    this.file = join(directory, 'app.log');
  }

  get logFilePath(): string {
    return this.file;
  }

  log(level: LogLevel, source: 'main' | 'renderer', message: string): void {
    const line = `${new Date().toISOString()} [${level}] [${source}] ${sanitizeLogMessage(message, homedir())}\n`;
    try {
      this.prepare();
      appendFileSync(this.file, line, 'utf8');
    } catch (error) {
      console.error('log write failed', error instanceof Error ? error.message : error);
    }
    if (level === 'error') console.error(line.trimEnd());
  }

  private prepare(): void {
    if (!this.ready) {
      mkdirSync(this.directory, { recursive: true });
      this.ready = true;
    }
    try {
      if (statSync(this.file).size > MAX_LOG_BYTES) renameSync(this.file, `${this.file}.old`);
    } catch {
      // file does not exist yet
    }
  }
}
