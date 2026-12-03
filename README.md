# Emergency Assistance Funding MCP Server

A headless MCP server for Community Bridge and similar nonprofits. Staff use it through AI assistants and other MCP clients to submit, approve, reject and pay emergency assistance requests against grant funds, and to see how much of each fund is committed, paid and available.

The server prevents fund overspending, duplicate approvals and duplicate payments through transaction handling and database constraints. Access is restricted to the caller's nonprofit and role. Payments are simulated. Submitting the same request twice is a known limitation (see [docs/submission-notes.md](docs/submission-notes.md)).

## Architecture

```mermaid
flowchart TD
    client["MCP client<br/>AI assistant or SDK client"] -->|"stdio, JSON-RPC"| mcp["MCP server<br/>9 tools, input validation, structured results"]
    mcp --> services["Services<br/>identity, permissions, workflows, transactions"]
    services --> domain["Domain rules<br/>money, fund balances, request status, permissions"]
    services --> repositories["Repositories<br/>parameterized SQL scoped to one nonprofit"]
    repositories --> sqlite[("SQLite<br/>STRICT tables, constraints, triggers")]
```

| Folder | Responsibility |
|---|---|
| `src/mcp` | Registers the nine tools with their input and output schemas, and turns results and errors into MCP responses |
| `src/services` | Business workflows: caller lookup, permission checks and transactions |
| `src/domain` | Business rules with no database or MCP code: money, fund balances, request status transitions, permissions and error types |
| `src/database` | SQLite connection, transactions, schema, seed data and reset. Data access lives in `repositories/` |
| `scripts` | MCP client demonstration |

Money is stored and calculated as integer cents. Every write runs in one `BEGIN IMMEDIATE` transaction, and the database adds constraints and two triggers as a backstop. Details are in [docs/database-design.md](docs/database-design.md).

## Funding lifecycle

Example: a $300 request against the $10,000 Emergency Rent Fund.

| Step | Status | Committed | Paid | Available |
|---|---|---|---|---|
| Before submission | | $0 | $0 | $10,000 |
| Case worker submits the request | `PENDING` | $0 | $0 | $10,000 |
| Program manager approves it | `APPROVED` | $300 | $0 | $9,700 |
| Finance records the payment | `PAID` | $0 | $300 | $9,700 |

Tests AC-01 to AC-03 check each of these rows.

## Prerequisites

- Node.js 24.22.2 (pinned in `.nvmrc`; with nvm, run `nvm use`)
- npm 11

During `npm ci`, npm runs `node-gyp rebuild` for `better-sqlite3`. The package files include prebuilt binaries for macOS, Linux and Windows on x64 and arm64. When one matches the machine nothing is compiled, but node-gyp still needs Python 3 and the platform build tools (on macOS, the Xcode Command Line Tools). On macOS arm64, `npm ci --ignore-scripts` was also tested and works without them, because the prebuilt binary is loaded directly.

Tested environment: macOS on arm64 only. Linux and Windows have not been tested.

## Setup

```bash
nvm use
npm ci
npm run build
npm run db:reset
```

`npm run db:reset` deletes all data in the database and creates it again with seed data for two nonprofits. It cannot be undone. Stop every running MCP server that uses the database before running it.

## Running the server

The server speaks MCP over stdio. The launcher chooses the staff identity with `EAF_STAFF_KEY`:

```bash
EAF_STAFF_KEY=cb-case-worker node dist/src/main.js
```

| Variable | Meaning | Default |
|---|---|---|
| `EAF_STAFF_KEY` | Fixture key of the staff member using this server | None. Every tool call returns `UNAUTHENTICATED` without it |
| `EAF_DATABASE_PATH` | Path of the SQLite database file | `data/emergency-assistance.db` |

Fixture identities (all synthetic). This is a development and testing mechanism, not production authentication.

| Nonprofit | Case worker | Program manager | Finance |
|---|---|---|---|
| Community Bridge | `cb-case-worker` | `cb-program-manager` | `cb-finance` |
| Harbor Lights Aid | `hl-case-worker` | `hl-program-manager` | `hl-finance` |

Startup never creates, resets, migrates or seeds the database. If the database is missing, has another schema version, uses another journal mode or cannot be read, the server exits with a message on stderr and leaves the file unchanged. Application logs are JSON lines on stderr. Stdout carries only MCP messages.

## MCP client configuration

`.mcp.json` defines three servers, one per Community Bridge role, with paths relative to the project folder. Clients that read `.mcp.json` and start servers from the project folder, such as Claude Code, can use it directly. For other clients, use absolute paths:

```json
{
  "mcpServers": {
    "emergency-assistance-case-worker": {
      "command": "node",
      "args": ["/absolute/path/to/emergency-assistance-mcp/dist/src/main.js"],
      "env": {
        "EAF_STAFF_KEY": "cb-case-worker",
        "EAF_DATABASE_PATH": "/absolute/path/to/emergency-assistance-mcp/data/emergency-assistance.db"
      }
    }
  }
}
```

[AGENTS.md](AGENTS.md) gives AI agents the working rules for these servers: one staff identity per session, confirmation before every write, and no automatic approvals or payments. Claude Code reads it through `CLAUDE.md`. These rules only guide the agent. The server's own checks remain the control.

To give a Claude Code session only one identity, start it with only that server:

```bash
claude --strict-mcp-config --mcp-config '{"mcpServers":{"emergency-assistance-case-worker":{"command":"node","args":["dist/src/main.js"],"env":{"EAF_STAFF_KEY":"cb-case-worker","EAF_DATABASE_PATH":"data/emergency-assistance.db"}}}}'
```

## Tests

```bash
npm run typecheck
npm test
```

`npm test` builds the server first and then runs all 109 tests:

| Folder | What it checks |
|---|---|
| `tests/domain` | Money formatting, every status transition, the full role matrix |
| `tests/database` | Every database constraint and trigger, reset, and each startup failure |
| `tests/services` | The business workflows, permissions, nonprofit isolation, rollback and approval history |
| `tests/mcp` | Real MCP clients over stdio: discovery, identity, validation, output schemas, persistence, commands, concurrency |

To run a single test or folder, build first, because the tests in `tests/mcp` start the compiled server from `dist/`:

```bash
npm run build
npx vitest run -t AC-24
```

Acceptance tests carry their acceptance criterion ID (such as AC-05) in the test name, and domain tests carry their requirement ID (such as BR-01). [docs/traceability.md](docs/traceability.md) maps every requirement to its code and tests.

## Demonstration

```bash
npm run demo
```

The demo creates a temporary database with seed data, so it never touches your data. It starts three server processes, one per role, and follows the funding lifecycle above. It prints the available balance after approval and the final funding summary.

## Documentation

| Document | Content |
|---|---|
| [Specification v1](docs/specification-v1.md) | Initial requirements, business rules, security and acceptance criteria |
| [Specification changes](docs/specification-changes.md) | Every later change and its reason |
| [Database design](docs/database-design.md) | Tables, constraints, triggers, indexes, transactions and seed data |
| [Tool contracts](docs/tool-contracts.md) | Tool descriptions, schemas, side effects and errors |
| [Implementation plan](docs/implementation-plan.md) | Tasks, gates and how AI-assisted work was scoped and reviewed |
| [Traceability](docs/traceability.md) | Requirement to code to test mapping |
| [Submission notes](docs/submission-notes.md) | Time spent, verification results, limitations and AI usage |
| [Screenshots](docs/screenshots/) | A manual run in Claude Code, with the key lines highlighted |
