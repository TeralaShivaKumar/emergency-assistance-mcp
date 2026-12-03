# Traceability

Emergency Assistance Funding MCP Server

This table links each requirement to the code that implements it and to the tests that check it. Requirement IDs come from [Specification v1](specification-v1.md) and [Specification Changes](specification-changes.md).

Acceptance tests carry their acceptance criterion ID in the test name, and domain tests carry their requirement ID. To run one, build first, because the MCP tests start the compiled server: `npm run build`, then `npx vitest run -t AC-05`.

| Test file | Covers |
|---|---|
| [tests/domain/money.test.ts](../tests/domain/money.test.ts) | Money formatting and safe integers |
| [tests/domain/request-status.test.ts](../tests/domain/request-status.test.ts) | BR-01 transitions |
| [tests/domain/permissions.test.ts](../tests/domain/permissions.test.ts) | SEC-02 role matrix |
| [tests/database/constraints.test.ts](../tests/database/constraints.test.ts) | AC-16 |
| [tests/database/reset-and-startup.test.ts](../tests/database/reset-and-startup.test.ts) | AC-23 at module level |
| [tests/database/sqlite-version.test.ts](../tests/database/sqlite-version.test.ts) | Bundled SQLite supports STRICT tables |
| [tests/services/assistance-requests.test.ts](../tests/services/assistance-requests.test.ts) | AC-01 to AC-15, AC-28, caller resolution |
| [tests/mcp/mcp-server.test.ts](../tests/mcp/mcp-server.test.ts) | Tool discovery, AC-17 to AC-20, AC-22, AC-23 (startup reads), AC-27 |
| [tests/mcp/commands.test.ts](../tests/mcp/commands.test.ts) | AC-23 through the reset and server commands |
| [tests/mcp/concurrency.test.ts](../tests/mcp/concurrency.test.ts) | AC-24 to AC-26, and the `BUSY` lock timeout (BR-09) |
| [tests/mcp/tool-result.test.ts](../tests/mcp/tool-result.test.ts) | AC-21 and the error format |

| Requirement | Implementation | Tests |
|---|---|---|
| FR-01 List participants | [src/mcp/register-tools.ts](../src/mcp/register-tools.ts), [src/services/directory-service.ts](../src/services/directory-service.ts), [src/database/repositories/participant-repository.ts](../src/database/repositories/participant-repository.ts) | AC-10, AC-13, AC-20 |
| FR-02 List funds | [src/mcp/register-tools.ts](../src/mcp/register-tools.ts), [src/services/directory-service.ts](../src/services/directory-service.ts), [src/database/repositories/fund-repository.ts](../src/database/repositories/fund-repository.ts) | AC-10, AC-20 |
| FR-03 Submit a request | [src/services/assistance-request-service.ts](../src/services/assistance-request-service.ts) (`create`), [src/database/repositories/assistance-request-repository.ts](../src/database/repositories/assistance-request-repository.ts) | AC-01, AC-27 |
| FR-04 Approve | [src/services/assistance-request-service.ts](../src/services/assistance-request-service.ts) (`approve`) | AC-02, AC-24 |
| FR-05 Reject | [src/services/assistance-request-service.ts](../src/services/assistance-request-service.ts) (`reject`) | AC-04 |
| FR-06 Record payment | [src/services/assistance-request-service.ts](../src/services/assistance-request-service.ts) (`recordPayment`), [src/database/repositories/payment-repository.ts](../src/database/repositories/payment-repository.ts) | AC-03, AC-26 |
| FR-07 Get and list requests | [src/services/assistance-request-service.ts](../src/services/assistance-request-service.ts) (`get`, `list`) | AC-10, AC-13 |
| FR-08 Funding summary | [src/services/funding-service.ts](../src/services/funding-service.ts), [src/domain/fund-balance.ts](../src/domain/fund-balance.ts), [src/database/repositories/fund-repository.ts](../src/database/repositories/fund-repository.ts) | AC-13, AC-27 |
| FR-09 Reset with seed data | [src/reset-database.ts](../src/reset-database.ts), [src/database/reset.ts](../src/database/reset.ts), [src/database/seed-data.ts](../src/database/seed-data.ts) | AC-23 |
| BR-01 States and transitions | [src/domain/request-status.ts](../src/domain/request-status.ts) | Request status tests, AC-07, AC-09, AC-25 |
| BR-02 Submitting reserves nothing | Balances count only `APPROVED` and `PAID` requests: [src/database/repositories/fund-repository.ts](../src/database/repositories/fund-repository.ts) | AC-01 |
| BR-03 Funding calculation | [src/database/repositories/fund-repository.ts](../src/database/repositories/fund-repository.ts), [src/domain/fund-balance.ts](../src/domain/fund-balance.ts) | AC-02, AC-03, money tests |
| BR-04 Approval only if funds suffice | [src/services/assistance-request-service.ts](../src/services/assistance-request-service.ts) (`approve`), overspending trigger in [src/database/schema.sql](../src/database/schema.sql) | AC-05, AC-06, AC-16 |
| BR-05 Full payment, once | [src/services/assistance-request-service.ts](../src/services/assistance-request-service.ts) (`recordPayment`), payment constraints and trigger in [src/database/schema.sql](../src/database/schema.sql) | AC-03, AC-08, AC-16, AC-26 |
| BR-06 No edits after submission | No tool edits a request. The payment foreign key in [src/database/schema.sql](../src/database/schema.sql) blocks amount changes on paid requests | AC-27 (exact tool list), AC-16, review |
| BR-07 Positive whole cents | [src/mcp/tool-schemas.ts](../src/mcp/tool-schemas.ts) (`amountCents`), [src/database/schema.sql](../src/database/schema.sql), [src/domain/money.ts](../src/domain/money.ts) | AC-16, AC-18, money tests |
| BR-08 Atomic approval | [src/database/transaction.ts](../src/database/transaction.ts), guarded updates in [src/database/repositories/assistance-request-repository.ts](../src/database/repositories/assistance-request-repository.ts), overspending trigger | AC-16, AC-24, AC-25 |
| BR-09 Failures change nothing | Every write runs in one transaction that rolls back on any error: [src/database/transaction.ts](../src/database/transaction.ts) | AC-05, AC-07, AC-08, AC-15, `BUSY` timeout test |
| BR-10 Payment keeps the approval history | `markPaid` in [src/database/repositories/assistance-request-repository.ts](../src/database/repositories/assistance-request-repository.ts) changes only the status and `updated_at` | AC-16, AC-28 |
| SEC-01 Server-side identity | [src/config.ts](../src/config.ts), [src/services/caller.ts](../src/services/caller.ts), [src/database/repositories/staff-repository.ts](../src/database/repositories/staff-repository.ts) | AC-17, caller resolution test |
| SEC-02 Role permissions | [src/domain/permissions.ts](../src/domain/permissions.ts) | Permission tests, AC-10, AC-19 |
| SEC-03 Nonprofit isolation | Every tenant-sensitive query in [src/database/repositories/](../src/database/repositories/) is filtered by the caller's nonprofit. Composite foreign keys in [src/database/schema.sql](../src/database/schema.sql) | AC-11, AC-12, AC-13, AC-16 |
| SEC-04 Arguments and text grant nothing | [src/mcp/tool-schemas.ts](../src/mcp/tool-schemas.ts) has no identity fields. The caller comes only from configuration: [src/mcp/register-tools.ts](../src/mcp/register-tools.ts) | AC-14, AC-19 |
| SEC-05 Production OAuth design | [Specification v1](specification-v1.md), Section 10 | Review |
| NFR-01 MCP over stdio | [src/main.ts](../src/main.ts), [src/mcp/create-server.ts](../src/mcp/create-server.ts) | Tool discovery test, AC-27 |
| NFR-02 Schemas and structured results | [src/mcp/tool-schemas.ts](../src/mcp/tool-schemas.ts), [src/mcp/tool-result.ts](../src/mcp/tool-result.ts) | AC-18, AC-20 |
| NFR-03 Persistent storage | [src/database/open-database.ts](../src/database/open-database.ts) | AC-22 |
| NFR-04 Logs on stderr only, without business data | [src/logger.ts](../src/logger.ts) (`describeError`), [src/mcp/tool-result.ts](../src/mcp/tool-result.ts) | AC-21, AC-27 (stdout and log test) |
| NFR-05 Pinned dependencies | [package.json](../package.json), [package-lock.json](../package-lock.json), [.nvmrc](../.nvmrc) | Clean `npm ci` and the SQLite version test |
| NFR-06 Code quality | All source files | Review |
| NFR-07 No internal details in errors | [src/mcp/tool-result.ts](../src/mcp/tool-result.ts), `NOT_FOUND` for other nonprofits' records in [src/services/assistance-request-service.ts](../src/services/assistance-request-service.ts) | AC-11, AC-21 |
