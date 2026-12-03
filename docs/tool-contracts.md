# Tool Contracts

Emergency Assistance Funding MCP Server
Related documents: [Specification](specification-v1.md), [Database Design](database-design.md)

The server speaks MCP over stdio using `@modelcontextprotocol/sdk` 1.32.2. Input and output schemas are defined with Zod 4.

## 1. Response format

**Success.** `structuredContent` holds the result and matches the tool's declared output schema. The same JSON is also returned as a text item.

**Business error.** The result has `isError: true` and one text item that contains this JSON:

```json
{ "error": { "code": "INSUFFICIENT_FUNDS", "message": "...", "details": { } } }
```

Business errors carry no `structuredContent`, because the MCP SDK client checks any `structuredContent` against the tool's success schema.

**Invalid input.** The MCP SDK checks the input before the tool runs. It returns `isError: true` with text that starts with `Input validation error: Invalid arguments for tool <tool name>:`, followed by the problems found. This text comes from the SDK itself, and AC-18 checks it.

**Unexpected arguments.** The input schema removes them before the tool runs, so they are never used. AC-19 checks this.

**Unexpected failure.** `INTERNAL_ERROR` with a generic message. The details are logged to stderr only, without participant names, purpose text or amounts.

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
| AssistanceRequest | `requestId`, `participantId`, `fundId`, `purpose`, `amount` (Money), `status`, `createdBy`, `createdAt`, `decidedBy` (string or null), `decidedAt` (string or null), `payment` (Payment or null) |

Status values are `PENDING`, `APPROVED`, `REJECTED` and `PAID`. Times are ISO 8601 strings in UTC.

Input fields:

```ts
const recordId = z.string().min(1).max(100);
const purpose = z.string().min(1).max(500).regex(/\S/);
const amountCents = z.number().int().min(1).max(100_000_000);
const status = z.enum(["PENDING", "APPROVED", "REJECTED", "PAID"]);
```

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
- Side effects: status becomes `APPROVED` and the decision is recorded. The fund's committed amount goes up by the request amount.
- Errors: `FORBIDDEN`, `NOT_FOUND`, `INVALID_TRANSITION`, `INSUFFICIENT_FUNDS`, `BUSY`

### reject_assistance_request

- Description: "Reject a PENDING request. Program managers only. Fund balances do not change."
- Roles: `PROGRAM_MANAGER`
- Input: `{ requestId }`
- Output: `{ request: AssistanceRequest }`
- Side effects: status becomes `REJECTED` and the decision is recorded.
- Errors: `FORBIDDEN`, `NOT_FOUND`, `INVALID_TRANSITION`, `BUSY`

### record_payment

- Description: "Record the simulated payment of an APPROVED request for its full amount. Finance only. Works once per request."
- Roles: `FINANCE`
- Input: `{ requestId }`
- Output: `{ request: AssistanceRequest, fund: FundBalance }`
- Side effects: inserts one payment and sets the status to `PAID`. The amount moves from committed to paid. Available does not change.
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
    "participantId": "cb-participant-1",
    "fundId": "cb-emergency-rent",
    "purpose": "December rent",
    "amount": { "cents": 30000, "usd": "300.00" },
    "status": "APPROVED",
    "createdBy": "cb-case-worker",
    "createdAt": "2026-12-03T10:15:00.000Z",
    "decidedBy": "cb-program-manager",
    "decidedAt": "2026-12-03T10:20:00.000Z",
    "payment": null
  },
  "fund": {
    "fundId": "cb-emergency-rent",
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
