import { describe, expect, it } from "vitest";
import { type Operation, STAFF_ROLES, type StaffRole, assertPermitted, isPermitted } from "../../src/domain/permissions.js";

const EXPECTED: Readonly<Record<Operation, readonly StaffRole[]>> = {
  readRecords: ["CASE_WORKER", "PROGRAM_MANAGER", "FINANCE"],
  createRequest: ["CASE_WORKER"],
  decideRequest: ["PROGRAM_MANAGER"],
  recordPayment: ["FINANCE"],
};

describe("role permissions (SEC-02)", () => {
  const operations: Operation[] = ["readRecords", "createRequest", "decideRequest", "recordPayment"];
  const cases = operations.flatMap((operation) =>
    STAFF_ROLES.map((role) => [operation, role, EXPECTED[operation].includes(role)] as const),
  );

  it.each(cases)("%s by %s is allowed: %s", (operation, role, allowed) => {
    expect(isPermitted(role, operation)).toBe(allowed);
    if (allowed) {
      expect(() => assertPermitted(role, operation)).not.toThrow();
    } else {
      expect(() => assertPermitted(role, operation)).toThrow(expect.objectContaining({ code: "FORBIDDEN" }));
    }
  });
});
