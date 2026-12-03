import { describe, expect, it } from "vitest";
import { AppError } from "../../src/domain/app-error.js";
import { REQUEST_STATUSES, type RequestAction, type RequestStatus, nextStatus } from "../../src/domain/request-status.js";

const ALLOWED: ReadonlyArray<[RequestAction, RequestStatus, RequestStatus]> = [
  ["approve", "PENDING", "APPROVED"],
  ["reject", "PENDING", "REJECTED"],
  ["recordPayment", "APPROVED", "PAID"],
];

describe("request status transitions (BR-01)", () => {
  it.each(ALLOWED)("%s moves %s to %s", (action, from, to) => {
    expect(nextStatus(action, from)).toBe(to);
  });

  const actions: RequestAction[] = ["approve", "reject", "recordPayment"];
  const disallowed = actions.flatMap((action) =>
    REQUEST_STATUSES.filter((status) => !ALLOWED.some(([a, from]) => a === action && from === status)).map(
      (status) => [action, status] as const,
    ),
  );

  it.each(disallowed)("%s is not allowed from %s", (action, status) => {
    try {
      nextStatus(action, status);
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect(error).toMatchObject({ code: "INVALID_TRANSITION", details: { currentStatus: status } });
    }
  });
});
