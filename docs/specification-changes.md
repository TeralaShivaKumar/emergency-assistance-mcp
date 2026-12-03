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

### Verification of Change 1

The first check ran on the macOS SQLite tool. Change 2 moves this verification into the automated tests.

- The proposed schema was run on SQLite 3.54.0 on 3 December 2026. All 21 invalid writes listed in the Database Design document were rejected, and the 3 valid sequences were accepted.
- After payment, the request still held the program manager's decision.
- The query plans are described in Database Design, Section 5.
- At that point none of this had run inside the application. Tasks T1 and T3 later repeated these checks on the SQLite 3.54.1 bundled with better-sqlite3, and the AC-16 tests now cover them.

## Change 2: Database design clarifications (3 December 2026)

A second review approved the database design and asked for a few corrections before implementation. The six tables, triggers and all earlier decisions stay the same.

| ID | Change | Reason | Affects |
|---|---|---|---|
| 2.1 | The documents state that UUID format is enforced by the application: IDs are generated with `crypto.randomUUID()` and validated on input. SQLite stores them as TEXT and does not check the format. | The schema alone would accept any text as an ID. | Database Design, Sections 2 and 8 |
| 2.2 | The normalization section no longer claims strict third normal form. It describes relational normalization with intentional redundancy for tenant isolation and financial integrity. | `payments.nonprofit_id` and `payments.amount_cents` can be derived from the request, so strict third normal form is not accurate. | Database Design, Section 10 |
| 2.3 | Startup treats a missing database, a schema version mismatch and an unreadable file as separate cases. It never deletes, resets or migrates data. A reset is suggested only when the file is missing. | A version mismatch must never lead to an accidental reset and data loss. | AC-23 |
| 2.4 | Query plans are used to choose indexes but are not checked by automated tests. | Query plans can change between SQLite versions and data sizes, which makes such tests brittle. | Implementation Plan, task T3 |
| 2.5 | Transaction, rollback and concurrency tests assert the financial invariants after every scenario. | Paid amounts are calculated from request status, so the link between requests and payments must be checked directly. | AC-15, AC-24, AC-25, AC-26 |
| 2.6 | Every SQL result reported in the Database Design document is reproduced by the AC-16 tests on the SQLite version bundled with better-sqlite3. | Results from a separate SQLite tool are not proof for the application. | AC-16 |

### Financial invariants

These hold after every transaction, rollback and concurrency test:

- every `PAID` request has exactly one payment;
- every `PENDING`, `APPROVED` and `REJECTED` request has no payment;
- each payment's amount and nonprofit equal its request's amount and nonprofit;
- for each fund, committed plus paid never exceeds the allocation, so available is never negative.

### Updated acceptance criteria

| ID | Scenario | Expected result | Requirements | Level |
|---|---|---|---|---|
| AC-15 (revised) | A failure is forced after the payment row is inserted and before the status update | The transaction rolls back. No payment row, still `APPROVED`, balances unchanged. The financial invariants hold | BR-09 | Service |
| AC-23 (revised) | Run the reset twice. Start with no database file. Start with a database whose schema version is not 1. Start with a file that is not a SQLite database | Same seed data after each reset. Each failed start exits with its own message, creates no file and leaves an existing file unchanged. Only the missing-file message suggests the reset command. Startup never writes data | FR-09 | Command |
| AC-24 to AC-26 (revised) | As in v1 | As in v1, and the financial invariants hold afterwards | BR-05, BR-08 | MCP |

## Change 3: Startup and plan corrections (3 December 2026)

| ID | Change | Reason | Affects |
|---|---|---|---|
| 3.1 | The reset command sets the WAL journal mode when it creates the database. Startup only reads and checks the journal mode, and stops with its own message if it is not WAL. | Setting the journal mode at startup could change the database file. Normal startup must not create, reset, migrate or seed the database, or modify business records. | AC-23, Database Design (Section 9) |
| 3.2 | The isolation rule now reads: every tenant-sensitive business query is scoped to the nonprofit resolved from the trusted caller identity. The identity lookup by `fixture_key` is the one query without this filter, because it is how the nonprofit is found. | The earlier wording said every query, which the identity lookup cannot follow. | SEC-03, Database Design (Section 8) |
| 3.3 | Each task in the Implementation Plan now includes its test folders in its file scope. Every gate runs `npm run typecheck && npm test`, and `npm test` builds the application. | The plan is test first, so tests must be in scope. Running the build twice was unnecessary. | Implementation Plan |

AC-23 also covers a database whose journal mode is not WAL. Startup reports the expected and actual mode, leaves the file unchanged and does not suggest a reset.

## Change 4: Findings during implementation (3 December 2026)

| ID | Change | Reason | Affects |
|---|---|---|---|
| 4.1 | The invalid input text returned by the SDK starts with `MCP error -32602: Input validation error: Invalid arguments for tool <tool name>:`. The tool contracts now show this exact text, and AC-18 checks it. | A raw stdio test against the pinned SDK 1.32.2 showed the `MCP error -32602:` prefix, which the earlier contract did not include. | Tool Contracts (Section 1), AC-18 |
| 4.2 | Repository files are grouped in `src/database/repositories/`. Business behavior is unchanged, and the full build and test suite passed after the move. | Keeps data access separate from connection setup, transactions, schema, seed data and reset logic. | Implementation Plan (Section 4) |

## Change 5: Fixes from an independent code review (3 December 2026)

An independent code review found no critical or high-severity defects. These findings were fixed. Business behavior is unchanged.

| ID | Change | Reason | Affects |
|---|---|---|---|
| 5.1 | The `INTERNAL_ERROR` message is now "An unexpected error occurred. Check the current state before retrying." | A write may already be committed when an error happens while the response is prepared, so "Nothing was changed" could be false and lead to a duplicate retry. | Tool Contracts (Section 1), AC-21 |
| 5.2 | Unexpected errors are logged with only their type, SQLite's own error code and message, and stack frames. Other error messages are not logged. | Any error message could contain business data, which the logging rule (NFR-04) forbids. | NFR-04, AC-21 |
| 5.3 | A purpose that contains a null character is rejected by input validation. | SQLite's `length()` stops at a null character, so such input passed validation and then failed the database check as an internal error. | Tool Contracts (Section 3), AC-18 |
| 5.4 | A new test holds the write lock longer than the 5000 ms timeout and checks that the call returns `BUSY`, changes nothing, and succeeds when retried. | The `BUSY` path had no test. | BR-09 |
| 5.5 | The request query joins payments on both the request ID and the nonprofit. | Makes the tenant boundary explicit in the query. The composite foreign key already prevents a cross-nonprofit payment. | SEC-03 |
| 5.6 | The demo client and the test helpers close every started server process when a later connection fails. The lock-holding test connection is always released. | Avoids leftover processes after a failed run. | Demo, tests |
| 5.7 | `.gitignore` also excludes environment files and local Claude Code settings. | Prevents accidental commits of secrets in the future. | Repository |

Two findings were not changed. Calculated balances may become slow with a very long request history, which is the accepted trade-off described in the Database Design document. The documentation is longer than the requested three pages.
