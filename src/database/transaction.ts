import Database from "better-sqlite3";
import { AppError } from "../domain/app-error.js";
import type { Connection } from "./open-database.js";

export function runInWriteTransaction<Result>(connection: Connection, work: () => Result): Result {
  try {
    // BEGIN IMMEDIATE takes the write lock before anything is read, so competing writers run one after another.
    return connection.transaction(work).immediate();
  } catch (error) {
    if (error instanceof Database.SqliteError && error.code.startsWith("SQLITE_BUSY")) {
      throw new AppError("BUSY", "The database is busy. Nothing was changed, so the call can be retried.", {
        retryable: true,
      });
    }
    throw error;
  }
}
