import { AppError } from "../../domain/app-error.js";
import { assertSafeCents } from "../../domain/money.js";
import { type RequestStatus, isRequestStatus } from "../../domain/request-status.js";
import type { Connection } from "../open-database.js";

export interface PaymentRecord {
  readonly id: string;
  readonly amountCents: number;
  readonly paidBy: string;
  readonly paidAt: string;
}

export interface AssistanceRequestRecord {
  readonly id: string;
  readonly nonprofitId: string;
  readonly participantId: string;
  readonly fundId: string;
  readonly purpose: string;
  readonly amountCents: number;
  readonly status: RequestStatus;
  readonly createdBy: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly decidedBy: string | null;
  readonly decidedAt: string | null;
  readonly payment: PaymentRecord | null;
}

export interface NewAssistanceRequest {
  readonly id: string;
  readonly nonprofitId: string;
  readonly participantId: string;
  readonly fundId: string;
  readonly purpose: string;
  readonly amountCents: number;
  readonly createdBy: string;
  readonly createdAt: string;
}

export interface Decision {
  readonly nonprofitId: string;
  readonly requestId: string;
  readonly status: "APPROVED" | "REJECTED";
  readonly decidedBy: string;
  readonly decidedAt: string;
}

interface AssistanceRequestRow {
  id: string;
  nonprofitId: string;
  participantId: string;
  fundId: string;
  purpose: string;
  amountCents: number;
  status: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  paymentId: string | null;
  paymentAmountCents: number | null;
  paidBy: string | null;
  paidAt: string | null;
}

const REQUEST_SELECT = `
  SELECT r.id AS id,
         r.nonprofit_id AS nonprofitId,
         r.participant_id AS participantId,
         r.fund_id AS fundId,
         r.purpose AS purpose,
         r.amount_cents AS amountCents,
         r.status AS status,
         r.created_by AS createdBy,
         r.created_at AS createdAt,
         r.updated_at AS updatedAt,
         r.decided_by AS decidedBy,
         r.decided_at AS decidedAt,
         p.id AS paymentId,
         p.amount_cents AS paymentAmountCents,
         p.paid_by AS paidBy,
         p.paid_at AS paidAt
  FROM assistance_requests r
  LEFT JOIN payments p ON p.request_id = r.id AND p.nonprofit_id = r.nonprofit_id`;

const NEWEST_FIRST = "ORDER BY r.created_at DESC, r.id DESC";

export class AssistanceRequestRepository {
  private readonly insertStatement;
  private readonly findByIdStatement;
  private readonly listStatement;
  private readonly listByStatusStatement;
  private readonly recordDecisionStatement;
  private readonly markPaidStatement;

  constructor(connection: Connection) {
    this.insertStatement = connection.prepare<[string, string, string, string, string, number, string, string, string]>(
      `INSERT INTO assistance_requests
         (id, nonprofit_id, participant_id, fund_id, purpose, amount_cents, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    this.findByIdStatement = connection.prepare<[string, string], AssistanceRequestRow>(
      `${REQUEST_SELECT} WHERE r.nonprofit_id = ? AND r.id = ?`,
    );
    this.listStatement = connection.prepare<[string], AssistanceRequestRow>(
      `${REQUEST_SELECT} WHERE r.nonprofit_id = ? ${NEWEST_FIRST}`,
    );
    this.listByStatusStatement = connection.prepare<[string, string], AssistanceRequestRow>(
      `${REQUEST_SELECT} WHERE r.nonprofit_id = ? AND r.status = ? ${NEWEST_FIRST}`,
    );
    this.recordDecisionStatement = connection.prepare<[string, string, string, string, string, string]>(
      `UPDATE assistance_requests
       SET status = ?, decided_by = ?, decided_at = ?, updated_at = ?
       WHERE id = ? AND nonprofit_id = ? AND status = 'PENDING'`,
    );
    this.markPaidStatement = connection.prepare<[string, string, string]>(
      `UPDATE assistance_requests
       SET status = 'PAID', updated_at = ?
       WHERE id = ? AND nonprofit_id = ? AND status = 'APPROVED'`,
    );
  }

  insert(request: NewAssistanceRequest): void {
    this.insertStatement.run(
      request.id,
      request.nonprofitId,
      request.participantId,
      request.fundId,
      request.purpose,
      request.amountCents,
      request.createdBy,
      request.createdAt,
      request.createdAt,
    );
  }

  findById(nonprofitId: string, requestId: string): AssistanceRequestRecord | undefined {
    const row = this.findByIdStatement.get(nonprofitId, requestId);
    return row === undefined ? undefined : toRecord(row);
  }

  list(nonprofitId: string, status?: RequestStatus): AssistanceRequestRecord[] {
    const rows =
      status === undefined ? this.listStatement.all(nonprofitId) : this.listByStatusStatement.all(nonprofitId, status);
    return rows.map(toRecord);
  }

  recordDecision(decision: Decision): boolean {
    const result = this.recordDecisionStatement.run(
      decision.status,
      decision.decidedBy,
      decision.decidedAt,
      decision.decidedAt,
      decision.requestId,
      decision.nonprofitId,
    );
    return result.changes === 1;
  }

  markPaid(nonprofitId: string, requestId: string, paidAt: string): boolean {
    return this.markPaidStatement.run(paidAt, requestId, nonprofitId).changes === 1;
  }
}

function toRecord(row: AssistanceRequestRow): AssistanceRequestRecord {
  if (!isRequestStatus(row.status)) {
    throw new AppError("INTERNAL_ERROR", "A request has an unknown status.");
  }
  return {
    id: row.id,
    nonprofitId: row.nonprofitId,
    participantId: row.participantId,
    fundId: row.fundId,
    purpose: row.purpose,
    amountCents: assertSafeCents(row.amountCents),
    status: row.status,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    decidedBy: row.decidedBy,
    decidedAt: row.decidedAt,
    payment: toPayment(row),
  };
}

function toPayment(row: AssistanceRequestRow): PaymentRecord | null {
  if (row.paymentId === null || row.paymentAmountCents === null || row.paidBy === null || row.paidAt === null) {
    return null;
  }
  return {
    id: row.paymentId,
    amountCents: assertSafeCents(row.paymentAmountCents),
    paidBy: row.paidBy,
    paidAt: row.paidAt,
  };
}
