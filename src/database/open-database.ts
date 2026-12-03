import { existsSync, readFileSync } from "node:fs";
import Database from "better-sqlite3";

export type Connection = Database.Database;

export const SCHEMA_VERSION = 1;

const BUSY_TIMEOUT_MS = 5_000;

const EXPECTED_JOURNAL_MODE = "wal";

export type StartupProblem = "missing" | "version-mismatch" | "journal-mode-mismatch" | "unreadable";

export class DatabaseStartupError extends Error {
  readonly problem: StartupProblem;

  constructor(problem: StartupProblem, message: string) {
    super(message);
    this.name = "DatabaseStartupError";
    this.problem = problem;
  }
}

export function openDatabase(path: string): Connection {
  if (!existsSync(path)) {
    throw new DatabaseStartupError(
      "missing",
      `No database was found at ${path}. Run "npm run db:reset" to create one with seed data.`,
    );
  }

  let connection: Connection;
  try {
    connection = new Database(path, { fileMustExist: true, timeout: BUSY_TIMEOUT_MS });
  } catch {
    throw unreadableDatabase(path);
  }

  try {
    // Startup only reads these settings. It never changes the file, so a database it cannot use is left as it was.
    const schemaVersion = readPragma(connection, "user_version");
    if (schemaVersion !== SCHEMA_VERSION) {
      throw new DatabaseStartupError(
        "version-mismatch",
        `The database at ${path} has schema version ${schemaVersion}, but this server expects version ${SCHEMA_VERSION}. The database was not changed.`,
      );
    }
    const journalMode = readPragma(connection, "journal_mode");
    if (journalMode !== EXPECTED_JOURNAL_MODE) {
      throw new DatabaseStartupError(
        "journal-mode-mismatch",
        `The database at ${path} uses journal mode ${String(journalMode)}, but this server expects ${EXPECTED_JOURNAL_MODE}. The database was not changed.`,
      );
    }
    enableForeignKeys(connection);
    return connection;
  } catch (error) {
    connection.close();
    throw error instanceof DatabaseStartupError ? error : unreadableDatabase(path);
  }
}

export function createDatabaseFile(path: string): Connection {
  const connection = new Database(path, { timeout: BUSY_TIMEOUT_MS });
  connection.pragma(`journal_mode = ${EXPECTED_JOURNAL_MODE}`);
  enableForeignKeys(connection);
  return connection;
}

export function readSchemaSql(): string {
  return readFileSync(new URL("./schema.sql", import.meta.url), "utf8");
}

function enableForeignKeys(connection: Connection): void {
  // SQLite enforces foreign keys only when enabled, and the setting applies to one connection at a time.
  connection.pragma("foreign_keys = ON");
}

function readPragma(connection: Connection, name: "user_version" | "journal_mode"): unknown {
  return connection.pragma(name, { simple: true });
}

function unreadableDatabase(path: string): DatabaseStartupError {
  return new DatabaseStartupError(
    "unreadable",
    `The file at ${path} could not be read as a SQLite database. The file was not changed.`,
  );
}
