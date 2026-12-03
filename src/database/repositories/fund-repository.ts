import { type FundBalance, createFundBalance } from "../../domain/fund-balance.js";
import type { Connection } from "../open-database.js";

export interface FundRecord {
  readonly id: string;
  readonly name: string;
}

interface FundBalanceRow {
  fundId: string;
  name: string;
  allocationCents: number;
  committedCents: number;
  paidCents: number;
}

const FUND_BALANCE_SELECT = `
  SELECT f.id AS fundId,
         f.name AS name,
         f.allocation_cents AS allocationCents,
         COALESCE(SUM(CASE WHEN r.status = 'APPROVED' THEN r.amount_cents END), 0) AS committedCents,
         COALESCE(SUM(CASE WHEN r.status = 'PAID' THEN r.amount_cents END), 0) AS paidCents
  FROM funds f
  LEFT JOIN assistance_requests r
         ON r.nonprofit_id = f.nonprofit_id
        AND r.fund_id = f.id
  WHERE f.nonprofit_id = ?`;

export class FundRepository {
  private readonly listStatement;
  private readonly existsStatement;
  private readonly listBalancesStatement;
  private readonly findBalanceStatement;

  constructor(connection: Connection) {
    this.listStatement = connection.prepare<[string], FundRecord>(
      "SELECT id, name FROM funds WHERE nonprofit_id = ? ORDER BY name, id",
    );
    this.existsStatement = connection.prepare<[string, string], { found: number }>(
      "SELECT 1 AS found FROM funds WHERE nonprofit_id = ? AND id = ?",
    );
    this.listBalancesStatement = connection.prepare<[string], FundBalanceRow>(
      `${FUND_BALANCE_SELECT} GROUP BY f.id ORDER BY f.name, f.id`,
    );
    this.findBalanceStatement = connection.prepare<[string, string], FundBalanceRow>(
      `${FUND_BALANCE_SELECT} AND f.id = ? GROUP BY f.id`,
    );
  }

  list(nonprofitId: string): FundRecord[] {
    return this.listStatement.all(nonprofitId);
  }

  exists(nonprofitId: string, fundId: string): boolean {
    return this.existsStatement.get(nonprofitId, fundId) !== undefined;
  }

  listBalances(nonprofitId: string): FundBalance[] {
    return this.listBalancesStatement.all(nonprofitId).map(createFundBalance);
  }

  findBalance(nonprofitId: string, fundId: string): FundBalance | undefined {
    const row = this.findBalanceStatement.get(nonprofitId, fundId);
    return row === undefined ? undefined : createFundBalance(row);
  }
}
