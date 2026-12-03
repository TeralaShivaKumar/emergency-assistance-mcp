import { SEED_STAFF } from "../../src/database/seed-data.js";
import { type Caller, resolveCaller } from "../../src/services/caller.js";
import { type Services, createServices } from "../../src/services/create-services.js";
import { type TestDatabase, createTestDatabase } from "./test-database.js";

export type StaffName = keyof typeof SEED_STAFF;

export interface ServiceFixture {
  readonly database: TestDatabase;
  readonly services: Services;
  caller(staff: StaffName): Caller;
  close(): void;
}

export function createServiceFixture(): ServiceFixture {
  const database = createTestDatabase();
  let secondsElapsed = 0;
  const now = () => new Date(Date.UTC(2026, 11, 3, 10, 0, secondsElapsed++)).toISOString();
  const services = createServices(database.connection, now);
  return {
    database,
    services,
    caller: (staff) => resolveCaller(services.staff, SEED_STAFF[staff].fixtureKey),
    close: () => database.close(),
  };
}

export function dumpBusinessTables(fixture: ServiceFixture): string {
  const { connection } = fixture.database;
  return JSON.stringify([
    connection.prepare("SELECT * FROM assistance_requests ORDER BY id").all(),
    connection.prepare("SELECT * FROM payments ORDER BY id").all(),
  ]);
}

export function captureError(action: () => unknown): unknown {
  try {
    action();
  } catch (error) {
    return error;
  }
  throw new Error("Expected the action to throw.");
}
