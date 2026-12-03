# Specification Changes

Emergency Assistance Funding MCP Server

This document records changes made after [Specification v1](specification-v1.md) was first committed (commit `6568d26`). Specification v1 is kept as it was written. Where a change below replaces text in it, the text here takes precedence. The [Database Design](database-design.md), [Tool Contracts](tool-contracts.md) and [Implementation Plan](implementation-plan.md) documents are already updated.

## Change 1: Database design review (3 December 2026)

A review of the database design against standard relational design practice found four problems:

- the identifier style was inconsistent;
- audit timestamps were missing;
- the documented status update would overwrite the approval history when a payment was recorded;
- the database did not protect the payment path.

These are targeted fixes. The six tables, composite tenant foreign keys, integer cents, calculated balances and `BEGIN IMMEDIATE` transactions are unchanged.

| ID | Change | Reason | Affects |
|---|---|---|---|
| 1.1 | All six tables use UUID version 4 primary keys stored as TEXT. New IDs come from Node.js `crypto.randomUUID()`. Seed records use fixed UUIDs and a fixed timestamp. | One identifier style for every table, with no extra dependency. Fixed seed values make every reset identical. | Data model, seed data |
| 1.2 | `staff_members` gets a unique `fixture_key`, such as `cb-case-worker`. The launcher variable `EAF_STAFF_ID` is renamed `EAF_STAFF_KEY`. The server resolves the key to the staff UUID, nonprofit UUID and role. | Keeps the database key separate from the readable local identity, and names the variable after what it holds. | SEC-01, Sections 6 and 10, AC-17 |
| 1.3 | `participantId`, `fundId` and `requestId` must be UUID version 4 values. Anything else fails input validation. A valid UUID from another nonprofit still returns `NOT_FOUND`. | Checks the ID format at the boundary. UUIDs never replace authorization or nonprofit isolation. | Section 5 (Validation), AC-18 |
| 1.4 | `nonprofits`, `staff_members`, `participants` and `funds` get `created_at` and `updated_at`. `assistance_requests` gets `updated_at`, set when the request is created and on every status change. Payments keep only `paid_at`. | Consistent audit timestamps. Payments are never changed after they are recorded. | Data model, `AssistanceRequest.updatedAt` in the tool contracts |
| 1.5 | Approval and rejection use one update that sets the decision fields. Payment uses a separate update that sets only the status and `updated_at`. | A single shared update would have replaced the approving program manager with the finance staff member. | BR-10 (new), AC-28 (new) |
| 1.6 | A `BEFORE INSERT` trigger on `payments` requires the request to be `APPROVED` and in the same nonprofit. | The database itself now refuses a payment for a pending or rejected request. | BR-05, AC-16 |
| 1.7 | A second index on `(nonprofit_id, status, created_at, id)` supports listing requests by status. Lists are ordered newest first by `created_at`, then by `id`. | `EXPLAIN QUERY PLAN` showed a sort step without the index and none with it. Ordering by `id` as well keeps the order stable. | FR-07 |

### Updated requirements

| ID | Requirement | Origin |
|---|---|---|
| SEC-01 (revised) | The caller's identity comes from trusted launcher configuration (`EAF_STAFF_KEY`, a staff fixture key). The server resolves it to the staff member's ID, role and nonprofit, and rejects a missing or unknown key. | Client |
| BR-10 (new) | Recording a payment does not change who approved the request or when. The payment record holds who recorded the payment and when. | Engineering |

### Updated acceptance criteria

| ID | Scenario | Expected result | Requirements | Level |
|---|---|---|---|---|
| AC-16 (revised) | Invalid rows are written directly with SQL, now including a payment for a `PENDING` or `REJECTED` request (full list in the Database Design document) | The database rejects each one. Foreign keys are on for every connection | BR-05, BR-07, BR-08, SEC-03 | Database |
| AC-17 (revised) | `EAF_STAFF_KEY` is unset, blank or unknown, and the input is valid | The tool list works. Every tool call returns `UNAUTHENTICATED`. Nothing changes | SEC-01 | MCP |
| AC-18 (revised) | As in v1, plus a `participantId`, `fundId` or `requestId` that is not a UUID version 4, such as `cb-participant-1` or the version 1 UUID `c232ab00-9414-11ec-b3c8-9f6bdeced846` | SDK input validation error. Nothing is written | BR-07, NFR-02 | MCP |
| AC-28 (new) | A program manager approves a request, then finance records its payment | `decidedBy` and `decidedAt` still show the program manager and the approval time. The payment shows the finance staff member and the payment time. `updatedAt` equals the payment time | BR-10 | Service |

### Verification so far

- The proposed schema was run on SQLite 3.54.0 on 3 December 2026. All 21 invalid writes listed in the Database Design document were rejected, and the 3 valid sequences were accepted.
- After payment, the request still held the program manager's decision.
- The query plans are described in Database Design, Section 5.
- None of this has been run inside the application yet. Tasks T1 and T3 repeat these checks with the SQLite version bundled with better-sqlite3.
