import { mkdirSync, rmSync } from "node:fs";
import { dirname } from "node:path";
import { createDatabaseFile, readSchemaSql } from "./open-database.js";
import { seedDatabase } from "./seed-data.js";

export function resetDatabase(path: string): void {
  mkdirSync(dirname(path), { recursive: true });
  for (const suffix of ["", "-wal", "-shm"]) {
    rmSync(`${path}${suffix}`, { force: true });
  }

  const connection = createDatabaseFile(path);
  try {
    connection.transaction(() => {
      connection.exec(readSchemaSql());
      seedDatabase(connection);
    })();
  } finally {
    connection.close();
  }
}
