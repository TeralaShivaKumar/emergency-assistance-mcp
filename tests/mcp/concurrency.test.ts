import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openDatabase } from "../../src/database/open-database.js";
import { resetDatabase } from "../../src/database/reset.js";
import { SEED_FUNDS, SEED_PARTICIPANTS, SEED_STAFF } from "../../src/database/seed-data.js";
import { resolveCaller } from "../../src/services/caller.js";
import { createServices } from "../../src/services/create-services.js";
import { assertFinancialInvariants } from "../support/financial-invariants.js";
import { type ConnectedClient, connectClient, countRows, readDatabase, structuredOf, toolErrorOf } from "../support/mcp-client.js";
import { createTemporaryDirectory } from "../support/test-database.js";

const LOCK_HOLD_MS = 500;

let directory: { path: string; remove(): void };
let databasePath: string;
const openClients: ConnectedClient[] = [];

beforeEach(() => {
  directory = createTemporaryDirectory();
  databasePath = join(directory.path, "concurrency.db");
  resetDatabase(databasePath);
});

afterEach(async () => {
  await Promise.all(openClients.splice(0).map((connected) => connected.close()));
  directory.remove();
});

function prepareRequests(amountsCents: number[], approve = false): string[] {
  const connection = openDatabase(databasePath);
  try {
    const services = createServices(connection);
    const caseWorker = resolveCaller(services.staff, SEED_STAFF.communityBridgeCaseWorker.fixtureKey);
    const manager = resolveCaller(services.staff, SEED_STAFF.communityBridgeProgramManager.fixtureKey);
    return amountsCents.map((amountCents) => {
      const request = services.requests.create(caseWorker, {
        participantId: SEED_PARTICIPANTS.morganEllis.id,
        fundId: SEED_FUNDS.emergencyRent.id,
        purpose: "Rent",
        amountCents,
      });
      if (approve) {
        services.requests.approve(manager, request.id);
      }
      return request.id;
    });
  } finally {
    connection.close();
  }
}

async function connectMany(staffKey: string, count: number): Promise<ConnectedClient[]> {
  const clients = await Promise.all(Array.from({ length: count }, () => connectClient({ databasePath, staffKey })));
  openClients.push(...clients);
  return clients;
}

async function callBehindLockGate(calls: Array<() => Promise<unknown>>): Promise<Array<{ result: unknown; elapsedMs: number }>> {
  // A separate connection holds the write lock while every server process receives its call, then releases it,
  // so all calls are waiting on the same lock and compete for it when it is released.
  const gate = new Database(databasePath);
  gate.exec("BEGIN IMMEDIATE");
  const startedAt = performance.now();
  const pending = calls.map((call) => call().then((result) => ({ result, elapsedMs: performance.now() - startedAt })));
  await sleep(LOCK_HOLD_MS);
  gate.exec("ROLLBACK");
  gate.close();
  return Promise.all(pending);
}

function statusCounts(): Record<string, number> {
  return readDatabase(databasePath, (connection) =>
    Object.fromEntries(
      connection
        .prepare<[], { status: string; total: number }>("SELECT status, COUNT(*) AS total FROM assistance_requests GROUP BY status")
        .all()
        .map((row) => [row.status, row.total]),
    ),
  );
}

function storedRentBalance(): { committedCents: number; paidCents: number; availableCents: number } {
  return readDatabase(databasePath, (connection) => {
    const row = connection
      .prepare<[string], { allocationCents: number; committedCents: number; paidCents: number }>(
        `SELECT f.allocation_cents AS allocationCents,
                COALESCE(SUM(CASE WHEN r.status = 'APPROVED' THEN r.amount_cents END), 0) AS committedCents,
                COALESCE(SUM(CASE WHEN r.status = 'PAID' THEN r.amount_cents END), 0) AS paidCents
         FROM funds f LEFT JOIN assistance_requests r ON r.fund_id = f.id
         WHERE f.id = ? GROUP BY f.id`,
      )
      .get(SEED_FUNDS.emergencyRent.id);
    if (row === undefined) {
      throw new Error("The Emergency Rent Fund is missing.");
    }
    return {
      committedCents: row.committedCents,
      paidCents: row.paidCents,
      availableCents: row.allocationCents - row.committedCents - row.paidCents,
    };
  });
}

function isError(result: unknown): boolean {
  return typeof result === "object" && result !== null && "isError" in result && result.isError === true;
}

describe("competing operations across real server processes", () => {
  it("AC-24 five managers approving different requests at once cannot overspend the fund", async () => {
    const requestIds = prepareRequests([300_000, 300_000, 300_000, 300_000, 300_000]);
    const managers = await connectMany(SEED_STAFF.communityBridgeProgramManager.fixtureKey, 5);

    const outcomes = await callBehindLockGate(
      managers.map((manager, index) => () =>
        manager.client.callTool({ name: "approve_assistance_request", arguments: { requestId: requestIds[index] } }),
      ),
    );

    const succeeded = outcomes.filter((outcome) => !isError(outcome.result));
    const failed = outcomes.filter((outcome) => isError(outcome.result));
    expect(succeeded).toHaveLength(3);
    expect(failed.map((outcome) => toolErrorOf(outcome.result).code)).toEqual(["INSUFFICIENT_FUNDS", "INSUFFICIENT_FUNDS"]);
    expect(statusCounts()).toEqual({ APPROVED: 3, PENDING: 2 });
    expect(storedRentBalance()).toEqual({ committedCents: 900_000, paidCents: 0, availableCents: 100_000 });

    const [firstManager] = managers;
    if (firstManager === undefined) {
      throw new Error("No manager client was connected.");
    }
    const summary = structuredOf(await firstManager.client.callTool({ name: "get_funding_summary", arguments: {} }));
    expect(summary["funds"]).toContainEqual(
      expect.objectContaining({
        fundId: SEED_FUNDS.emergencyRent.id,
        committed: { cents: 900_000, usd: "9000.00" },
        available: { cents: 100_000, usd: "1000.00" },
      }),
    );
    readDatabase(databasePath, assertFinancialInvariants);

    // Supporting evidence only: every call was still waiting when the lock was released.
    expect(Math.min(...outcomes.map((outcome) => outcome.elapsedMs))).toBeGreaterThanOrEqual(LOCK_HOLD_MS - 50);
  });

  it("AC-25 two managers approving the same request at once reserve the money only once", async () => {
    const [requestId] = prepareRequests([300_000]);
    const managers = await connectMany(SEED_STAFF.communityBridgeProgramManager.fixtureKey, 2);

    const outcomes = await callBehindLockGate(
      managers.map((manager) => () => manager.client.callTool({ name: "approve_assistance_request", arguments: { requestId } })),
    );

    expect(outcomes.filter((outcome) => !isError(outcome.result))).toHaveLength(1);
    const [failure] = outcomes.filter((outcome) => isError(outcome.result));
    expect(toolErrorOf(failure?.result)).toMatchObject({ code: "INVALID_TRANSITION", details: { currentStatus: "APPROVED" } });
    expect(storedRentBalance()).toEqual({ committedCents: 300_000, paidCents: 0, availableCents: 700_000 });
    readDatabase(databasePath, assertFinancialInvariants);
  });

  it("AC-26 two finance staff paying the same request at once create exactly one payment", async () => {
    const [requestId] = prepareRequests([300_000], true);
    const financeStaff = await connectMany(SEED_STAFF.communityBridgeFinance.fixtureKey, 2);

    const outcomes = await callBehindLockGate(
      financeStaff.map((finance) => () => finance.client.callTool({ name: "record_payment", arguments: { requestId } })),
    );

    expect(outcomes.filter((outcome) => !isError(outcome.result))).toHaveLength(1);
    const [failure] = outcomes.filter((outcome) => isError(outcome.result));
    expect(toolErrorOf(failure?.result)).toMatchObject({ code: "INVALID_TRANSITION", details: { currentStatus: "PAID" } });
    expect(countRows(databasePath, "payments")).toBe(1);
    expect(storedRentBalance()).toEqual({ committedCents: 0, paidCents: 300_000, availableCents: 700_000 });
    readDatabase(databasePath, assertFinancialInvariants);
  });
});
