import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";

describe("bundled SQLite", () => {
  it("supports STRICT tables (version 3.37.0 or later)", () => {
    const database = new Database(":memory:");
    const row = database.prepare<[], { version: string }>("SELECT sqlite_version() AS version").get();
    database.close();

    const [major = 0, minor = 0] = (row?.version ?? "0.0").split(".").map(Number);
    expect(major > 3 || (major === 3 && minor >= 37)).toBe(true);
  });
});
