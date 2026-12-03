import { assertSafeCents, sumCents } from "./money.js";

export interface FundBalance {
  readonly fundId: string;
  readonly name: string;
  readonly allocationCents: number;
  readonly committedCents: number;
  readonly paidCents: number;
  readonly availableCents: number;
}

export interface NonprofitTotals {
  readonly allocationCents: number;
  readonly committedCents: number;
  readonly paidCents: number;
  readonly availableCents: number;
}

export function createFundBalance(fund: {
  fundId: string;
  name: string;
  allocationCents: number;
  committedCents: number;
  paidCents: number;
}): FundBalance {
  const allocationCents = assertSafeCents(fund.allocationCents);
  const committedCents = assertSafeCents(fund.committedCents);
  const paidCents = assertSafeCents(fund.paidCents);
  return {
    fundId: fund.fundId,
    name: fund.name,
    allocationCents,
    committedCents,
    paidCents,
    availableCents: assertSafeCents(allocationCents - committedCents - paidCents),
  };
}

export function sumFundBalances(balances: readonly FundBalance[]): NonprofitTotals {
  return {
    allocationCents: sumCents(balances.map((balance) => balance.allocationCents)),
    committedCents: sumCents(balances.map((balance) => balance.committedCents)),
    paidCents: sumCents(balances.map((balance) => balance.paidCents)),
    availableCents: sumCents(balances.map((balance) => balance.availableCents)),
  };
}
