import { z } from "zod";
import { REQUEST_STATUSES } from "../domain/request-status.js";

const recordId = z.uuid({ version: "v4" });

const status = z.enum(REQUEST_STATUSES);

const money = z.object({
  cents: z.number().int().describe("Amount in whole US cents, used for calculations"),
  usd: z.string().describe("Amount in US dollars, formatted for display"),
});

const participant = z.object({ participantId: z.string(), fullName: z.string() });

const fund = z.object({ fundId: z.string(), name: z.string() });

const fundBalance = z.object({
  fundId: z.string(),
  name: z.string(),
  allocation: money,
  committed: money,
  paid: money,
  available: money,
});

const nonprofitTotals = z.object({ allocation: money, committed: money, paid: money, available: money });

const payment = z.object({ paymentId: z.string(), amount: money, paidBy: z.string(), paidAt: z.string() });

const assistanceRequest = z.object({
  requestId: z.string(),
  participantId: z.string(),
  fundId: z.string(),
  purpose: z.string(),
  amount: money,
  status,
  createdBy: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  decidedBy: z.string().nullable(),
  decidedAt: z.string().nullable(),
  payment: payment.nullable(),
});

export type MoneyOutput = z.infer<typeof money>;
export type FundBalanceOutput = z.infer<typeof fundBalance>;
export type NonprofitTotalsOutput = z.infer<typeof nonprofitTotals>;
export type AssistanceRequestOutput = z.infer<typeof assistanceRequest>;

export const inputShapes = {
  none: {},
  createRequest: {
    participantId: recordId.describe("ID of a participant in your nonprofit"),
    fundId: recordId.describe("ID of a fund in your nonprofit"),
    purpose: z
      .string()
      .min(1)
      .max(500)
      .regex(/\S/, "Purpose must contain at least one character that is not whitespace")
      .regex(/^[^\u0000]*$/, "Purpose must not contain null characters")
      .describe("What the money is for, 1 to 500 characters"),
    amountCents: z
      .number()
      .int()
      .min(1)
      .max(100_000_000)
      .describe("Amount in whole US cents, from 1 to 100000000. 30000 is $300.00"),
  },
  requestId: { requestId: recordId.describe("ID of an assistance request in your nonprofit") },
  listRequests: { status: status.optional().describe("Only return requests with this status") },
};

export const outputShapes = {
  participants: { participants: z.array(participant) },
  funds: { funds: z.array(fund) },
  fundingSummary: { funds: z.array(fundBalance), totals: nonprofitTotals },
  request: { request: assistanceRequest },
  requestWithFund: { request: assistanceRequest, fund: fundBalance },
  requests: { requests: z.array(assistanceRequest) },
};
