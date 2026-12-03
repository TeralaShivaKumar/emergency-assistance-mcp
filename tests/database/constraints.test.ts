import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SEED_FUNDS, SEED_NONPROFITS, SEED_PARTICIPANTS, SEED_STAFF } from "../../src/database/seed-data.js";
import { type TestDatabase, createTestDatabase } from "../support/test-database.js";

const NOW = "2026-12-03T10:00:00.000Z";
const COMMUNITY_BRIDGE = SEED_NONPROFITS.communityBridge.id;
const HARBOR_LIGHTS = SEED_NONPROFITS.harborLightsAid.id;
const CASE_WORKER = SEED_STAFF.communityBridgeCaseWorker.id;
const PROGRAM_MANAGER = SEED_STAFF.communityBridgeProgramManager.id;
const FINANCE = SEED_STAFF.communityBridgeFinance.id;

interface RequestValues {
  nonprofitId: string;
  participantId: string;
  fundId: string;
  purpose: string;
  amountCents: number;
  status: string;
  createdBy: string;
}

let database: TestDatabase;

beforeEach(() => {
  database = createTestDatabase();
});

afterEach(() => {
  database.close();
});

function insertRequest(overrides: Partial<RequestValues> = {}): string {
  const values: RequestValues = {
    nonprofitId: COMMUNITY_BRIDGE,
    participantId: SEED_PARTICIPANTS.morganEllis.id,
    fundId: SEED_FUNDS.emergencyRent.id,
    purpose: "Rent",
    amountCents: 30_000,
    status: "PENDING",
    createdBy: CASE_WORKER,
    ...overrides,
  };
  const id = randomUUID();
  database.connection
    .prepare(
      `INSERT INTO assistance_requests
         (id, nonprofit_id, participant_id, fund_id, purpose, amount_cents, status, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(id, values.nonprofitId, values.participantId, values.fundId, values.purpose, values.amountCents, values.status, values.createdBy, NOW, NOW);
  return id;
}

function decide(requestId: string, status: "APPROVED" | "REJECTED"): void {
  database.connection
    .prepare(
      `UPDATE assistance_requests SET status = ?, decided_by = ?, decided_at = ?, updated_at = ?
       WHERE id = ? AND status = 'PENDING'`,
    )
    .run(status, PROGRAM_MANAGER, NOW, NOW, requestId);
}

function insertPayment(requestId: string, amountCents = 30_000, nonprofitId: string = COMMUNITY_BRIDGE): void {
  database.connection
    .prepare("INSERT INTO payments (id, nonprofit_id, request_id, amount_cents, paid_by, paid_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(randomUUID(), nonprofitId, requestId, amountCents, FINANCE, NOW);
}

function markPaid(requestId: string): void {
  database.connection
    .prepare("UPDATE assistance_requests SET status = 'PAID', updated_at = ? WHERE id = ? AND status = 'APPROVED'")
    .run(NOW, requestId);
}

describe("AC-16 database constraints reject invalid writes", () => {
  it.each([0, -100, 100_000_001])("rejects a request amount of %d", (amountCents) => {
    expect(() => insertRequest({ amountCents })).toThrow(/CHECK constraint failed: amount_cents/);
  });

  it("rejects a non-integer amount because the table is STRICT", () => {
    expect(() => insertRequest({ amountCents: 12.5 })).toThrow(/cannot store REAL value in INTEGER column/);
  });

  it("rejects a fund allocation of 0", () => {
    expect(() =>
      database.connection
        .prepare("INSERT INTO funds (id, nonprofit_id, name, allocation_cents, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
        .run(randomUUID(), COMMUNITY_BRIDGE, "Empty Fund", 0, NOW, NOW),
    ).toThrow(/CHECK constraint failed: allocation_cents/);
  });

  it.each([
    ["only spaces", "   "],
    ["only tabs and line breaks", "\t\n\r"],
    ["501 characters long", "x".repeat(501)],
  ])("rejects a purpose that is %s", (_description, purpose) => {
    expect(() => insertRequest({ purpose })).toThrow(/CHECK constraint failed: length\(purpose\)/);
  });

  it("rejects an unknown status", () => {
    expect(() => insertRequest({ status: "DONE" })).toThrow(/CHECK constraint failed: status IN/);
  });

  it("rejects a decision maker without a decision time", () => {
    const requestId = insertRequest();
    expect(() =>
      database.connection
        .prepare("UPDATE assistance_requests SET status = 'APPROVED', decided_by = ? WHERE id = ?")
        .run(PROGRAM_MANAGER, requestId),
    ).toThrow(/CHECK constraint failed: \(decided_by IS NULL\) = \(decided_at IS NULL\)/);
  });

  it("rejects a PENDING request that carries a decision", () => {
    const requestId = insertRequest();
    expect(() =>
      database.connection
        .prepare("UPDATE assistance_requests SET decided_by = ?, decided_at = ? WHERE id = ?")
        .run(PROGRAM_MANAGER, NOW, requestId),
    ).toThrow(/CHECK constraint failed: \(status = 'PENDING'\) = \(decided_by IS NULL\)/);
  });

  it.each([
    ["participant", { participantId: SEED_PARTICIPANTS.lenaOrtiz.id }],
    ["fund", { fundId: SEED_FUNDS.transportation.id }],
    ["staff member", { createdBy: SEED_STAFF.harborLightsCaseWorker.id }],
  ])("rejects a request that uses another nonprofit's %s", (_entity, overrides) => {
    expect(() => insertRequest(overrides)).toThrow(/FOREIGN KEY constraint failed/);
  });

  it("rejects a payment whose amount differs from the request amount", () => {
    const requestId = insertRequest();
    decide(requestId, "APPROVED");
    expect(() => insertPayment(requestId, 29_999)).toThrow(/FOREIGN KEY constraint failed/);
  });

  it("rejects a payment recorded under another nonprofit", () => {
    const requestId = insertRequest();
    decide(requestId, "APPROVED");
    expect(() => insertPayment(requestId, 30_000, HARBOR_LIGHTS)).toThrow();
  });

  it("rejects a second payment for the same request", () => {
    const requestId = insertRequest();
    decide(requestId, "APPROVED");
    insertPayment(requestId);
    expect(() => insertPayment(requestId)).toThrow(/UNIQUE constraint failed: payments.request_id/);
  });

  it("rejects a payment for a PENDING request", () => {
    const requestId = insertRequest();
    expect(() => insertPayment(requestId)).toThrow(/request is not approved/);
  });

  it("rejects a payment for a REJECTED request", () => {
    const requestId = insertRequest();
    decide(requestId, "REJECTED");
    expect(() => insertPayment(requestId)).toThrow(/request is not approved/);
  });

  it("rejects an approval that would exceed the fund allocation", () => {
    const first = insertRequest({ fundId: SEED_FUNDS.utilityRelief.id, amountCents: 30_000 });
    const second = insertRequest({ fundId: SEED_FUNDS.utilityRelief.id, amountCents: 30_000 });
    decide(first, "APPROVED");
    expect(() => decide(second, "APPROVED")).toThrow(/fund allocation exceeded/);
  });

  it("rejects a change to the amount of a paid request", () => {
    const requestId = insertRequest();
    decide(requestId, "APPROVED");
    insertPayment(requestId);
    markPaid(requestId);
    expect(() =>
      database.connection.prepare("UPDATE assistance_requests SET amount_cents = 1 WHERE id = ?").run(requestId),
    ).toThrow(/FOREIGN KEY constraint failed/);
  });
});

describe("AC-16 database constraints accept valid writes", () => {
  it("accepts an approval for exactly the available amount", () => {
    const requestId = insertRequest({ fundId: SEED_FUNDS.utilityRelief.id, amountCents: 50_000 });
    expect(() => decide(requestId, "APPROVED")).not.toThrow();
  });

  it("accepts approve, pay and mark paid, and keeps the approval history", () => {
    const requestId = insertRequest();
    decide(requestId, "APPROVED");
    insertPayment(requestId);
    markPaid(requestId);

    const row = database.connection
      .prepare<[string], { status: string; decidedBy: string; paidBy: string }>(
        `SELECT r.status, r.decided_by AS decidedBy, p.paid_by AS paidBy
         FROM assistance_requests r JOIN payments p ON p.request_id = r.id WHERE r.id = ?`,
      )
      .get(requestId);
    expect(row).toEqual({ status: "PAID", decidedBy: PROGRAM_MANAGER, paidBy: FINANCE });
  });

  it("enables foreign keys and WAL on every connection the application opens", () => {
    expect(database.connection.pragma("foreign_keys", { simple: true })).toBe(1);
    expect(database.connection.pragma("journal_mode", { simple: true })).toBe("wal");
  });
});
