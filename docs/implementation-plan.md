# Implementation Plan

Emergency Assistance Funding MCP Server
Related documents: [Specification](specification-v1.md), [Specification Changes](specification-changes.md), [Database Design](database-design.md), [Tool Contracts](tool-contracts.md)

## 1. How the work proceeds

- Tasks run in the order below. A task starts only when the tasks it depends on have passed their gates.
- Each task starts from its requirement and acceptance criteria IDs and changes only the files in its scope.
- Tests are written first and named after the acceptance criterion they check, for example `AC-05 approval fails when the fund is short`.
- Each change is reviewed against the specification before its gate is run.
- Every gate runs `npm run typecheck && npm test` on Node.js 24.22.2, plus the extra checks listed for the task. `npm test` builds the application first, because the MCP tests start the compiled server.
- Any change to agreed behavior is first recorded in `docs/specification-changes.md` with the reason and the affected IDs.
- Failed or skipped checks are reported as they are.

## 2. Tasks

| Task | Depends on | Files in scope | Requirements and acceptance criteria | Done when |
|---|---|---|---|---|
| T1 Project setup | None | `package.json`, `package-lock.json`, `.nvmrc`, `tsconfig.json`, `tsconfig.build.json`, `vitest.config.ts`, `.gitignore`, `tests/database/sqlite-version.test.ts` | NFR-05 | Every pinned version installs with `npm ci`, and the build and one smoke test pass. Compatibility is confirmed by running them, not assumed. The bundled SQLite version is recorded and is 3.37.0 or later, as `STRICT` tables require |
| T2 Domain rules | T1 | `src/domain/`, `tests/domain/` | BR-01, BR-03, BR-07, SEC-02 | Unit tests pass for status transitions, money formatting and the permission matrix |
| T3 Database | T1 | `src/database/`, `src/config.ts`, `src/reset-database.ts`, `tests/database/`, `tests/support/` | FR-09, AC-16, AC-23 | Constraint tests reproduce every result listed in Database Design, Section 4, on the bundled SQLite. Reset and startup tests pass. `schema.sql` matches the Database Design document, or the difference is recorded |
| T4 Services | T2, T3 | `src/services/`, `tests/services/`, `tests/support/` | AC-01 to AC-15, AC-28 | Service tests pass |
| T5 MCP server | T4 | `src/mcp/`, `src/main.ts`, `src/logger.ts`, `tests/mcp/` (discovery and result mapping tests) | AC-21 | A test client lists exactly the nine tools with input and output schemas |
| T6 MCP tests | T5 | `tests/mcp/`, `tests/support/` | AC-17 to AC-20, AC-22, AC-27 | MCP tests pass |
| T7 Concurrency tests | T5 | `tests/mcp/concurrency.test.ts`, `tests/support/` | AC-24 to AC-26 | The tests pass three runs in a row |
| T8 Demonstration and documentation | T6, T7 | `scripts/demo-client.ts`, `.mcp.json` example, `README.md`, `docs/traceability.md`, `docs/specification-changes.md`, `docs/submission-notes.md` | AC-27 and the review items | `npm run demo` shows the expected summary. Every requirement maps to code and to a test or a review item |

## 3. Pinned versions

| Component | Version |
|---|---|
| Node.js | 24.22.2 |
| `@modelcontextprotocol/sdk` | 1.32.2 |
| `zod` | 4.6.7 |
| `better-sqlite3` | 13.2.0 |
| `typescript` | 7.0.2 |
| `vitest` | 5.1.2 |
| `@types/node` | 24.19.4 |
| `@types/better-sqlite3` | 9.6.0 |

These were the latest stable versions at the time of writing. Vitest 5.1.2 needs Node.js 22.12 or later, so Node.js 24 is used.

## 4. Planned layout

```
src/
  main.ts                    starts the stdio server
  reset-database.ts          command that deletes and recreates the database with seed data
  config.ts                  reads EAF_STAFF_KEY and EAF_DATABASE_PATH
  logger.ts                  writes JSON log lines to stderr
  database/                  open-database.ts, transaction.ts, reset.ts, schema.sql, seed-data.ts
    repositories/            one repository per table: parameterized, nonprofit-scoped SQL
  domain/                    money, fund balances, request status, permissions, error types
  services/                  caller lookup, assistance requests, funding summary, participants and funds
  mcp/                       server creation, tool registration, schemas, output mapping, results
tests/                       domain, database, services, mcp, plus shared helpers in support
scripts/demo-client.ts       MCP client demonstration
```

Each module has one responsibility. The MCP layer contains no business rules, services contain no MCP code, and SQL lives only in `src/database`. Repositories hold the data access, kept apart from connection setup, transactions, schema, seed data and reset. The domain folder has no SQLite, MCP or repository imports. Command entry points (`main.ts`, `reset-database.ts`) only read configuration and call reusable code. Interfaces and patterns are added only where they remove real duplication.

## 5. Test approach

- Each test file creates its own temporary database with the reset code, so tests do not share state.
- Tests refer to seed records through named constants for the fixed seed UUIDs and fixture keys, never through copied UUID strings.
- MCP tests start the compiled server over stdio, so `npm test` builds first.
- Concurrency tests start several real server processes on one database file. A test connection holds the write lock while every process receives its call, then releases it. The main assertions are business results: how many calls succeed, the request statuses, available funds never below zero, at most one payment per request, and final balances that match the stored records. Timings are recorded only as supporting evidence.
- The rollback test (AC-15) adds a test-only trigger to its own database that fails the change to `PAID`. Production code has no test hooks.
- One shared helper checks the financial invariants directly in the database:
  - every `PAID` request has exactly one payment;
  - every other request has none;
  - each payment matches its request's amount and nonprofit;
  - for each fund, committed plus paid never exceeds the allocation, so available is never negative.

  Transaction, rollback and concurrency tests call it after every scenario.
- `EXPLAIN QUERY PLAN` is used to choose indexes, not in automated tests, because query plans can change between SQLite versions.
- MCP tests list the tools before calling them. The SDK client then checks every structured result against the advertised output schema.

## 6. Working with an AI coding agent

- Scope: one task per brief. The brief lists the specification sections, the requirement and acceptance criteria IDs, the files the agent may change, what is out of scope, and the gate command.
- Tests first: the agent writes the tests for the task, and I confirm they fail before the code exists.
- Review: every change is checked against this list:
  - every query is limited to the caller's nonprofit, and a UUID is never treated as permission;
  - recording a payment never changes the decision fields;
  - money is integer cents only;
  - every write runs in a `BEGIN IMMEDIATE` transaction with guarded updates;
  - SQL is parameterized;
  - nothing is written to stdout except MCP messages, and logs hold no participant or business data;
  - no `any` and no unsafe casts;
  - no files outside the task scope;
  - no behavior that the specification does not describe.
- Verification: I run the gate myself. The agent's report that tests pass is not accepted as evidence.
- Changes: if the agent finds that the specification is wrong or incomplete, the specification is updated first, with the reason recorded, and then the code.
