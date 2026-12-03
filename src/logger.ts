export type LogLevel = "info" | "warn" | "error";

export interface LogFields {
  readonly tool?: string;
  readonly outcome?: "success" | "error";
  readonly code?: string;
  readonly durationMs?: number;
  readonly errorName?: string;
  readonly errorMessage?: string;
  readonly errorStack?: string;
}

export interface Logger {
  log(level: LogLevel, event: string, fields?: LogFields): void;
}

export function createStderrLogger(write: (line: string) => void = (line) => process.stderr.write(line)): Logger {
  return {
    log(level, event, fields = {}) {
      write(`${JSON.stringify({ time: new Date().toISOString(), level, event, ...fields })}\n`);
    },
  };
}
