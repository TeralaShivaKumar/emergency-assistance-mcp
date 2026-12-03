import type { Connection } from "../open-database.js";

export interface NewPayment {
  readonly id: string;
  readonly nonprofitId: string;
  readonly requestId: string;
  readonly amountCents: number;
  readonly paidBy: string;
  readonly paidAt: string;
}

export class PaymentRepository {
  private readonly insertStatement;

  constructor(connection: Connection) {
    this.insertStatement = connection.prepare<[string, string, string, number, string, string]>(
      `INSERT INTO payments (id, nonprofit_id, request_id, amount_cents, paid_by, paid_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    );
  }

  insert(payment: NewPayment): void {
    this.insertStatement.run(
      payment.id,
      payment.nonprofitId,
      payment.requestId,
      payment.amountCents,
      payment.paidBy,
      payment.paidAt,
    );
  }
}
