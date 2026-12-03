import { expect } from "vitest";
import type { Connection } from "../../src/database/open-database.js";

export function assertFinancialInvariants(connection: Connection): void {
  const requestsWithWrongPaymentCount = connection
    .prepare(
      `SELECT r.id, r.status, COUNT(p.id) AS paymentCount
       FROM assistance_requests r
       LEFT JOIN payments p ON p.request_id = r.id
       GROUP BY r.id
       HAVING (r.status = 'PAID' AND COUNT(p.id) <> 1)
           OR (r.status <> 'PAID' AND COUNT(p.id) <> 0)`,
    )
    .all();
  expect(requestsWithWrongPaymentCount, "every PAID request has exactly one payment, other requests none").toEqual([]);

  const paymentsNotMatchingRequest = connection
    .prepare(
      `SELECT p.id
       FROM payments p
       JOIN assistance_requests r ON r.id = p.request_id
       WHERE p.amount_cents <> r.amount_cents OR p.nonprofit_id <> r.nonprofit_id`,
    )
    .all();
  expect(paymentsNotMatchingRequest, "each payment matches its request's amount and nonprofit").toEqual([]);

  const overspentFunds = connection
    .prepare(
      `SELECT f.id, f.allocation_cents,
              COALESCE(SUM(CASE WHEN r.status IN ('APPROVED', 'PAID') THEN r.amount_cents END), 0) AS usedCents
       FROM funds f
       LEFT JOIN assistance_requests r ON r.fund_id = f.id
       GROUP BY f.id
       HAVING usedCents > f.allocation_cents`,
    )
    .all();
  expect(overspentFunds, "committed plus paid never exceeds the allocation").toEqual([]);
}
