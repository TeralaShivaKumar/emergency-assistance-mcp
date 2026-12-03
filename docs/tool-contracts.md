# Tool Contracts

Emergency Assistance Funding MCP Server
Related documents: [Specification](specification-v1.md), [Specification Changes](specification-changes.md), [Database Design](database-design.md)

The server speaks MCP over stdio using `@modelcontextprotocol/sdk` 1.32.2. Input and output schemas are defined with Zod 4.

## 1. Response format

**Success.** `structuredContent` holds the result and matches the tool's declared output schema. The same JSON is also returned as a text item.

**Business error.** The result has `isError: true` and one text item that contains this JSON:

```json
{ "error": { "code": "INSUFFICIENT_FUNDS", "message": "...", "details": { } } }
```

Business errors carry no `structuredContent`, because the MCP SDK client checks any `structuredContent` against the tool's success schema.

**Invalid input.** The MCP SDK checks the input before the tool runs. It returns `isError: true` with text that starts with `MCP error -32602: Input validation error: Invalid arguments for tool <tool name>:`, followed by one line per problem found. This text comes from the SDK itself, and AC-18 checks it.

**Unexpected arguments.** The input schema removes them before the tool runs, so they are never used. AC-19 checks this.

**Unexpected failure.** `INTERNAL_ERROR` with the message "An unexpected error occurred. Check the current state before retrying." A write may already have been saved when the error happened, so the client should check before retrying. The log on stderr records only the error type, SQLite's own error code and message, and stack frames, because other error messages could contain business data.

## 2. Error codes

| Code | Meaning | Details |
|---|---|---|
| `UNAUTHENTICATED` | The staff identity is missing, blank or unknown | None |
| `FORBIDDEN` | The caller's role cannot use this tool | `requiredRole` |
| `NOT_FOUND` | No such record in the caller's nonprofit | `entity`: participant, fund or request |
| `INVALID_TRANSITION` | The request's current status does not allow this action | `currentStatus` |
| `INSUFFICIENT_FUNDS` | The amount is more than the fund has available | `requested`, `available` (Money) |
| `BUSY` | The database stayed locked too long. Nothing was written, so the call is safe to retry | `retryable: true` |
| `INTERNAL_ERROR` | Unexpected failure | None |

Every tool can return `UNAUTHENTICATED` and `INTERNAL_ERROR`. Every write tool can also return `BUSY`.

## 3. Shared types

| Type | Fields |
|---|---|
| Money | `cents`: integer, used for all calculations. `usd`: formatted decimal string for display, for example `"9700.00"` |
| Participant | `participantId`, `fullName` |
| Fund | `fundId`, `name` |
| FundBalance | `fundId`, `name`, `allocation`, `committed`, `paid`, `available` (all Money). The balance of one fund |
| NonprofitTotals | `allocation`, `committed`, `paid`, `available` (all Money). The sums of all fund balances of the caller's nonprofit |
| Payment | `paymentId`, `amount` (Money), `paidBy`, `paidAt` |
| AssistanceRequest | `requestId`, `participantId`, `fundId`, `purpose`, `amount` (Money), `status`, `createdBy`, `createdAt`, `updatedAt`, `decidedBy` (string or null), `decidedAt` (string or null), `payment` (Payment or null) |

- All IDs are UUID version 4 strings. `createdBy`, `decidedBy` and `paidBy` are staff member IDs.
- `decidedBy` and `decidedAt` always describe the approval or rejection. Recording a payment does not change them. The payment's `paidBy` and `paidAt` show who recorded it and when.
- Status values are `PENDING`, `APPROVED`, `REJECTED` and `PAID`.
- Times are ISO 8601 strings in UTC, for example `2026-12-03T10:15:00.000Z`.

Input fields:

```ts
const recordId = z.uuid({ version: "v4" });
const purpose = z.string().min(1).max(500).regex(/\S/).regex(/^[^\u0000]*$/);
const amountCents = z.number().int().min(1).max(100_000_000);
const status = z.enum(["PENDING", "APPROVED", "REJECTED", "PAID"]);
```

`participantId`, `fundId` and `requestId` use `recordId`. A value that is not a valid UUID version 4 fails input validation. A valid UUID that does not exist in the caller's nonprofit returns `NOT_FOUND`. A valid UUID is never treated as permission to access a record.

## 4. Tools

Read tools are marked `readOnlyHint: true`.

### list_participants

- Description: "List the participants in your nonprofit. Use a participant ID when submitting a request."
- Roles: all
- Input: none
- Output: `{ participants: Participant[] }`
- Side effects: none

### list_funds

- Description: "List the grant funds in your nonprofit. Use a fund ID when submitting a request."
- Roles: all
- Input: none
- Output: `{ funds: Fund[] }`
- Side effects: none

### get_funding_summary

- Description: "Show the balance of each fund in your nonprofit, and the nonprofit totals. Amounts are in USD."
- Roles: all
- Input: none
- Output: `{ funds: FundBalance[], totals: NonprofitTotals }`
- Side effects: none

### create_assistance_request

- Description: "Submit an assistance request for a participant. Case workers only. The request starts as PENDING and reserves no money. amountCents is in cents, so 30000 is $300.00."
- Roles: `CASE_WORKER`
- Input: `{ participantId, fundId, purpose, amountCents }`
- Output: `{ request: AssistanceRequest }`
- Side effects: inserts one `PENDING` request. Fund balances do not change.
- Errors: `FORBIDDEN`, `NOT_FOUND` (participant or fund), `BUSY`

### approve_assistance_request

- Description: "Approve a PENDING request and reserve its full amount from its fund. Program managers only. Fails without any change if the fund does not have enough available."
- Roles: `PROGRAM_MANAGER`
- Input: `{ requestId }`
- Output: `{ request: AssistanceRequest, fund: FundBalance }`
- Side effects: status becomes `APPROVED`, and `decidedBy`, `decidedAt` and `updatedAt` are set. The fund's committed amount goes up by the request amount.
- Errors: `FORBIDDEN`, `NOT_FOUND`, `INVALID_TRANSITION`, `INSUFFICIENT_FUNDS`, `BUSY`

### reject_assistance_request

- Description: "Reject a PENDING request. Program managers only. Fund balances do not change."
- Roles: `PROGRAM_MANAGER`
- Input: `{ requestId }`
- Output: `{ request: AssistanceRequest }`
- Side effects: status becomes `REJECTED`, and `decidedBy`, `decidedAt` and `updatedAt` are set.
- Errors: `FORBIDDEN`, `NOT_FOUND`, `INVALID_TRANSITION`, `BUSY`

### record_payment

- Description: "Record the simulated payment of an APPROVED request for its full amount. Finance only. Works once per request."
- Roles: `FINANCE`
- Input: `{ requestId }`
- Output: `{ request: AssistanceRequest, fund: FundBalance }`
- Side effects: inserts one payment, sets the status to `PAID` and sets `updatedAt`. `decidedBy` and `decidedAt` keep the approval. The amount moves from committed to paid. Available does not change.
- Errors: `FORBIDDEN`, `NOT_FOUND`, `INVALID_TRANSITION`, `BUSY`

### get_assistance_request

- Description: "Get one request with its status, decision and payment."
- Roles: all
- Input: `{ requestId }`
- Output: `{ request: AssistanceRequest }`
- Side effects: none
- Errors: `NOT_FOUND`

### list_assistance_requests

- Description: "List your nonprofit's requests, newest first. Optionally filter by status."
- Roles: all
- Input: `{ status? }`
- Output: `{ requests: AssistanceRequest[] }`
- Side effects: none

## 5. Examples

Successful `approve_assistance_request` (structured content):

```json
{
  "request": {
    "requestId": "3f8e2c1a-5b7d-4e9f-8a2b-6c4d1e0f9a7b",
    "participantId": "82f43fc9-0855-4131-994e-7a972411e37c",
    "fundId": "715213a9-7dbe-4421-8cd3-41fd2c778e87",
    "purpose": "December rent",
    "amount": { "cents": 30000, "usd": "300.00" },
    "status": "APPROVED",
    "createdBy": "15673701-df43-457b-a7ac-5661b9284f07",
    "createdAt": "2026-12-03T10:15:00.000Z",
    "updatedAt": "2026-12-03T10:20:00.000Z",
    "decidedBy": "31e0ff8a-69f0-4cea-915a-0bf40668cc29",
    "decidedAt": "2026-12-03T10:20:00.000Z",
    "payment": null
  },
  "fund": {
    "fundId": "715213a9-7dbe-4421-8cd3-41fd2c778e87",
    "name": "Emergency Rent Fund",
    "allocation": { "cents": 1000000, "usd": "10000.00" },
    "committed": { "cents": 30000, "usd": "300.00" },
    "paid": { "cents": 0, "usd": "0.00" },
    "available": { "cents": 970000, "usd": "9700.00" }
  }
}
```

`approve_assistance_request` when the fund is short (text content of an `isError: true` result):

```json
{
  "error": {
    "code": "INSUFFICIENT_FUNDS",
    "message": "The fund does not have enough available money for this request.",
    "details": {
      "requested": { "cents": 50001, "usd": "500.01" },
      "available": { "cents": 50000, "usd": "500.00" }
    }
  }
}
```
