import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { getDefaultEnvironment } from "@modelcontextprotocol/sdk/client/stdio.js";
import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MAIN_PATH, RESET_PATH, readDatabase } from "../support/mcp-client.js";
import { createTemporaryDirectory } from "../support/test-database.js";

const TABLES = ["nonprofits", "staff_members", "participants", "funds", "assistance_requests", "payments"];

let directory: { path: string; remove(): void };

beforeEach(() => {
  directory = createTemporaryDirectory();
});

afterEach(() => {
  directory.remove();
});

function runCommand(scriptPath: string, databasePath: string) {
  return spawnSync(process.execPath, [scriptPath], {
    env: { ...getDefaultEnvironment(), EAF_DATABASE_PATH: databasePath, EAF_STAFF_KEY: "cb-finance" },
    input: "",
    encoding: "utf8",
    timeout: 10_000,
  });
}

function dumpAllTables(path: string): string {
  return readDatabase(path, (connection) =>
    JSON.stringify(TABLES.map((table) => connection.prepare(`SELECT * FROM ${table} ORDER BY id`).all())),
  );
}

describe("AC-23 reset and startup commands", () => {
  it("the reset command warns about data loss and gives identical seed data every time", () => {
    const path = join(directory.path, "commands.db");
    const first = runCommand(RESET_PATH, path);
    expect(first.status).toBe(0);
    expect(first.stdout).toContain("this deletes all data");
    expect(first.stdout).toContain("Stop every MCP server");
    const afterFirstReset = dumpAllTables(path);

    expect(runCommand(RESET_PATH, path).status).toBe(0);
    expect(dumpAllTables(path)).toBe(afterFirstReset);
  });

  it("the server exits with a clear message and creates no file when the database is missing", () => {
    const path = join(directory.path, "missing.db");
    const result = runCommand(MAIN_PATH, path);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("No database was found");
    expect(result.stdout).toBe("");
    expect(existsSync(path)).toBe(false);
  });

  it("the server exits without changing a database that has another schema version", () => {
    const path = join(directory.path, "other-version.db");
    const connection = new Database(path);
    connection.pragma("user_version = 2");
    connection.close();
    const before = readFileSync(path);

    const result = runCommand(MAIN_PATH, path);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("schema version 2, but this server expects version 1");
    expect(result.stderr).not.toContain("db:reset");
    expect(readFileSync(path).equals(before)).toBe(true);
  });
});
