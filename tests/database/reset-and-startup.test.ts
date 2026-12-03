import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DatabaseStartupError, openDatabase } from "../../src/database/open-database.js";
import { resetDatabase } from "../../src/database/reset.js";
import { createTemporaryDirectory } from "../support/test-database.js";

const TABLES = ["nonprofits", "staff_members", "participants", "funds", "assistance_requests", "payments"];

let directory: { path: string; remove(): void };

beforeEach(() => {
  directory = createTemporaryDirectory();
});

afterEach(() => {
  directory.remove();
});

function dumpTables(path: string): string {
  const connection = new Database(path, { readonly: true });
  try {
    return JSON.stringify(TABLES.map((table) => connection.prepare(`SELECT * FROM ${table} ORDER BY id`).all()));
  } finally {
    connection.close();
  }
}

function startupError(path: string): DatabaseStartupError {
  try {
    openDatabase(path).close();
  } catch (error) {
    if (error instanceof DatabaseStartupError) {
      return error;
    }
    throw error;
  }
  throw new Error("Expected the database to fail to open.");
}

describe("AC-23 reset and startup", () => {
  it("produces identical seed data every time it is reset", () => {
    const path = join(directory.path, "reset.db");
    resetDatabase(path);
    const first = dumpTables(path);
    resetDatabase(path);
    expect(dumpTables(path)).toBe(first);
  });

  it("reports a missing database, suggests the reset command and creates no file", () => {
    const path = join(directory.path, "missing.db");
    const error = startupError(path);
    expect(error.problem).toBe("missing");
    expect(error.message).toContain("npm run db:reset");
    expect(existsSync(path)).toBe(false);
  });

  it("reports a schema version mismatch without changing the file or suggesting a reset", () => {
    const path = join(directory.path, "old.db");
    const connection = new Database(path);
    connection.pragma("user_version = 7");
    connection.close();
    const before = readFileSync(path);

    const error = startupError(path);
    expect(error.problem).toBe("version-mismatch");
    expect(error.message).toContain("schema version 7");
    expect(error.message).toContain("expects version 1");
    expect(error.message).not.toContain("db:reset");
    expect(readFileSync(path).equals(before)).toBe(true);
  });

  it("reports a journal mode other than WAL without changing the file or suggesting a reset", () => {
    const path = join(directory.path, "rollback-journal.db");
    resetDatabase(path);
    const connection = new Database(path);
    connection.pragma("journal_mode = DELETE");
    connection.close();
    const before = readFileSync(path);

    const error = startupError(path);
    expect(error.problem).toBe("journal-mode-mismatch");
    expect(error.message).toContain("journal mode delete");
    expect(error.message).not.toContain("db:reset");
    expect(readFileSync(path).equals(before)).toBe(true);
  });

  it("reports an unreadable file without changing it or suggesting a reset", () => {
    const path = join(directory.path, "not-a-database.db");
    writeFileSync(path, "this is not a SQLite database file, just plain text that is long enough");
    const before = readFileSync(path);

    const error = startupError(path);
    expect(error.problem).toBe("unreadable");
    expect(error.message).not.toContain("db:reset");
    expect(readFileSync(path).equals(before)).toBe(true);
  });
});
