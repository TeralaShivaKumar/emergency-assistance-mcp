import { randomUUID } from "node:crypto";
import type { AssistanceRequestRecord, AssistanceRequestRepository } from "../database/repositories/assistance-request-repository.js";
import type { FundRepository } from "../database/repositories/fund-repository.js";
import type { Connection } from "../database/open-database.js";
import type { ParticipantRepository } from "../database/repositories/participant-repository.js";
import type { PaymentRepository } from "../database/repositories/payment-repository.js";
import { runInWriteTransaction } from "../database/transaction.js";
import { AppError } from "../domain/app-error.js";
import type { FundBalance } from "../domain/fund-balance.js";
import { toMoney } from "../domain/money.js";
import { assertPermitted } from "../domain/permissions.js";
import { type RequestStatus, nextStatus } from "../domain/request-status.js";
import type { Caller } from "./caller.js";

export interface NewRequestInput {
  readonly participantId: string;
  readonly fundId: string;
  readonly purpose: string;
  readonly amountCents: number;
}

export interface RequestWithFund {
  readonly request: AssistanceRequestRecord;
  readonly fund: FundBalance;
}

export interface AssistanceRequestServiceDependencies {
  readonly connection: Connection;
  readonly requests: AssistanceRequestRepository;
  readonly payments: PaymentRepository;
  readonly participants: ParticipantRepository;
  readonly funds: FundRepository;
  readonly now: () => string;
}

export class AssistanceRequestService {
  constructor(private readonly dependencies: AssistanceRequestServiceDependencies) {}

  create(caller: Caller, input: NewRequestInput): AssistanceRequestRecord {
    assertPermitted(caller.role, "createRequest");
    const { connection, requests, participants, funds, now } = this.dependencies;

    return runInWriteTransaction(connection, () => {
      if (!participants.exists(caller.nonprofitId, input.participantId)) {
        throw notFound("participant");
      }
      if (!funds.exists(caller.nonprofitId, input.fundId)) {
        throw notFound("fund");
      }
      const requestId = randomUUID();
      requests.insert({
        id: requestId,
        nonprofitId: caller.nonprofitId,
        participantId: input.participantId,
        fundId: input.fundId,
        purpose: input.purpose.trim(),
        amountCents: input.amountCents,
        createdBy: caller.staffId,
        createdAt: now(),
      });
      return this.loadRequest(caller, requestId);
    });
  }

  approve(caller: Caller, requestId: string): RequestWithFund {
    assertPermitted(caller.role, "decideRequest");
    const { connection, requests, now } = this.dependencies;

    return runInWriteTransaction(connection, () => {
      const request = this.loadRequest(caller, requestId);
      nextStatus("approve", request.status);

      const fund = this.loadFundBalance(caller, request.fundId);
      if (request.amountCents > fund.availableCents) {
        throw new AppError("INSUFFICIENT_FUNDS", "The fund does not have enough available money for this request.", {
          requested: toMoney(request.amountCents),
          available: toMoney(fund.availableCents),
        });
      }

      const decidedAt = now();
      requireOneChangedRow(
        requests.recordDecision({
          nonprofitId: caller.nonprofitId,
          requestId,
          status: "APPROVED",
          decidedBy: caller.staffId,
          decidedAt,
        }),
      );
      return { request: this.loadRequest(caller, requestId), fund: this.loadFundBalance(caller, request.fundId) };
    });
  }

  reject(caller: Caller, requestId: string): AssistanceRequestRecord {
    assertPermitted(caller.role, "decideRequest");
    const { connection, requests, now } = this.dependencies;

    return runInWriteTransaction(connection, () => {
      const request = this.loadRequest(caller, requestId);
      nextStatus("reject", request.status);

      requireOneChangedRow(
        requests.recordDecision({
          nonprofitId: caller.nonprofitId,
          requestId,
          status: "REJECTED",
          decidedBy: caller.staffId,
          decidedAt: now(),
        }),
      );
      return this.loadRequest(caller, requestId);
    });
  }

  recordPayment(caller: Caller, requestId: string): RequestWithFund {
    assertPermitted(caller.role, "recordPayment");
    const { connection, requests, payments, now } = this.dependencies;

    return runInWriteTransaction(connection, () => {
      const request = this.loadRequest(caller, requestId);
      nextStatus("recordPayment", request.status);

      const paidAt = now();
      payments.insert({
        id: randomUUID(),
        nonprofitId: caller.nonprofitId,
        requestId,
        amountCents: request.amountCents,
        paidBy: caller.staffId,
        paidAt,
      });
      // The payment update changes only the status and updated_at, so the approval history is kept.
      requireOneChangedRow(requests.markPaid(caller.nonprofitId, requestId, paidAt));
      return { request: this.loadRequest(caller, requestId), fund: this.loadFundBalance(caller, request.fundId) };
    });
  }

  get(caller: Caller, requestId: string): AssistanceRequestRecord {
    assertPermitted(caller.role, "readRecords");
    return this.loadRequest(caller, requestId);
  }

  list(caller: Caller, status?: RequestStatus): AssistanceRequestRecord[] {
    assertPermitted(caller.role, "readRecords");
    return this.dependencies.requests.list(caller.nonprofitId, status);
  }

  private loadRequest(caller: Caller, requestId: string): AssistanceRequestRecord {
    const request = this.dependencies.requests.findById(caller.nonprofitId, requestId);
    if (request === undefined) {
      throw notFound("request");
    }
    return request;
  }

  private loadFundBalance(caller: Caller, fundId: string): FundBalance {
    const fund = this.dependencies.funds.findBalance(caller.nonprofitId, fundId);
    if (fund === undefined) {
      throw new AppError("INTERNAL_ERROR", "A request refers to a fund that could not be found.");
    }
    return fund;
  }
}

function notFound(entity: "participant" | "fund" | "request"): AppError {
  return new AppError("NOT_FOUND", `No ${entity} with this ID was found in your nonprofit.`, { entity });
}

function requireOneChangedRow(changed: boolean): void {
  if (!changed) {
    throw new AppError("INTERNAL_ERROR", "A guarded update did not change exactly one row.");
  }
}
