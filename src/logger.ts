export type LogLevel = "info" | "warn" | "error";

export interface LogFields {
  readonly tool?: string;
  readonly outcome?: "success" | "error";
  readonly code?: string;
  readonly durationMs?: number;
  readonly errorName?: string;
  readonly errorCode?: string;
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

// Error messages can contain business data, so only the error type, SQLite's own messages and stack frames are logged.
export function describeError(error: unknown): LogFields {
  if (!(error instanceof Error)) {
    return {};
  }
  const frames = (error.stack ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("at "));
  const sqliteCode = "code" in error && typeof error.code === "string" && error.code.startsWith("SQLITE_") ? error.code : undefined;
  return {
    errorName: error.name,
    ...(sqliteCode === undefined ? {} : { errorCode: sqliteCode, errorMessage: error.message }),
    ...(frames.length === 0 ? {} : { errorStack: frames.join("\n") }),
  };
}
