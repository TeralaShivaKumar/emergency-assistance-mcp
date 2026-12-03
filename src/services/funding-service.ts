import type { FundRepository } from "../database/repositories/fund-repository.js";
import { type FundBalance, type NonprofitTotals, sumFundBalances } from "../domain/fund-balance.js";
import { assertPermitted } from "../domain/permissions.js";
import type { Caller } from "./caller.js";

export interface FundingSummary {
  readonly funds: FundBalance[];
  readonly totals: NonprofitTotals;
}

export class FundingService {
  constructor(private readonly funds: FundRepository) {}

  getSummary(caller: Caller): FundingSummary {
    assertPermitted(caller.role, "readRecords");
    // One query returns every fund balance, so the totals come from the same consistent snapshot.
    const funds = this.funds.listBalances(caller.nonprofitId);
    return { funds, totals: sumFundBalances(funds) };
  }
}
