import type { AssistanceRequestRecord } from "../database/repositories/assistance-request-repository.js";
import type { FundBalance, NonprofitTotals } from "../domain/fund-balance.js";
import { toMoney } from "../domain/money.js";
import type { AssistanceRequestOutput, FundBalanceOutput, NonprofitTotalsOutput } from "./tool-schemas.js";

export function presentRequest(request: AssistanceRequestRecord): AssistanceRequestOutput {
  return {
    requestId: request.id,
    participantId: request.participantId,
    fundId: request.fundId,
    purpose: request.purpose,
    amount: toMoney(request.amountCents),
    status: request.status,
    createdBy: request.createdBy,
    createdAt: request.createdAt,
    updatedAt: request.updatedAt,
    decidedBy: request.decidedBy,
    decidedAt: request.decidedAt,
    payment:
      request.payment === null
        ? null
        : {
            paymentId: request.payment.id,
            amount: toMoney(request.payment.amountCents),
            paidBy: request.payment.paidBy,
            paidAt: request.payment.paidAt,
          },
  };
}

export function presentFundBalance(fund: FundBalance): FundBalanceOutput {
  return {
    fundId: fund.fundId,
    name: fund.name,
    allocation: toMoney(fund.allocationCents),
    committed: toMoney(fund.committedCents),
    paid: toMoney(fund.paidCents),
    available: toMoney(fund.availableCents),
  };
}

export function presentTotals(totals: NonprofitTotals): NonprofitTotalsOutput {
  return {
    allocation: toMoney(totals.allocationCents),
    committed: toMoney(totals.committedCents),
    paid: toMoney(totals.paidCents),
    available: toMoney(totals.availableCents),
  };
}
