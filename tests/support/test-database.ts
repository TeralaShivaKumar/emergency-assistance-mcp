import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Connection, openDatabase } from "../../src/database/open-database.js";
import { resetDatabase } from "../../src/database/reset.js";

export interface TestDatabase {
  readonly path: string;
  readonly connection: Connection;
  close(): void;
}

export function createTemporaryDirectory(): { path: string; remove(): void } {
  const path = mkdtempSync(join(tmpdir(), "emergency-assistance-"));
  return { path, remove: () => rmSync(path, { recursive: true, force: true }) };
}

export function createTestDatabase(): TestDatabase {
  const directory = createTemporaryDirectory();
  const path = join(directory.path, "test.db");
  resetDatabase(path);
  const connection = openDatabase(path);
  return {
    path,
    connection,
    close: () => {
      connection.close();
      directory.remove();
    },
  };
}
