# Submission Notes

Author: Terala Shiva Kumar (GitHub: TeralaShivaKumar)

This document holds the information requested for the take-home submission. The product documents do not depend on it.

## Time spent

Approximately 3 hours of active work, covering requirements analysis, the specification, design reviews, AI-assisted implementation, testing and documentation.

After that, an independent code review found no critical or high-severity defects. I spent additional time fixing its findings (Specification Changes, Change 5). That time is not included in the 3-hour estimate.

## Verification results

Claude Code, the AI coding agent I worked with, ran the checks below on 3 December 2026 on macOS (arm64), with Node.js 24.22.2 and the SQLite 3.54.1 bundled with better-sqlite3 13.2.0. I then repeated the type check, the full test suite and the demo myself on the same day, on the final code, with the same results: no type errors, 109 of 109 tests passed, and the demo showed the expected balances.

| Check | Command | Result |
|---|---|---|
| Type check | `npm run typecheck` | No errors |
| Full test suite | `npm test` | 11 test files, 109 tests passed, 0 failed |
| Concurrency tests, repeated | `npx vitest run tests/mcp/concurrency.test.ts`, three times | 4 of 4 passed in each run, including the `BUSY` timeout test |
| Client demonstration | `npm run demo` | Committed $0.00, paid $300.00, available $9,700.00 for the Emergency Rent Fund, as expected |
| Clean install with install scripts (before the review fixes) | Fresh copy without `node_modules`, `dist` or database files, empty npm cache, then `npm ci`, type check, `npm test`, `npm run demo` | No type errors, 105 of 105 tests passed, demo as expected |
| Clean install without install scripts (before the review fixes) | Same, with `npm ci --ignore-scripts` | No type errors, 105 of 105 tests passed, demo as expected. better-sqlite3 loaded its prebuilt binary |
| Each implementation commit on its own (before the review fixes) | Checked out in a separate worktree, then `npm ci --ignore-scripts`, type check, `npm test` | No type errors. 58, 76 and 105 tests passed for the three commits |

About better-sqlite3: npm 11.19.1 printed a warning about the package's install script, but its log shows that it still ran `node-gyp rebuild`, which finished with code 0. With a prebuilt binary available for the machine, the package's build file compiles nothing. node-gyp still needs Python 3 and the platform build tools. `npm ci --ignore-scripts` worked on macOS arm64. It was not tried elsewhere.

I also tested the server by hand in Claude Code (VS Code extension), with the three Community Bridge servers from `.mcp.json` and the agent rules in `AGENTS.md`. The server was built from commit `0d6d55d`, before the review fixes, which do not change these workflows. The [screenshots](screenshots/), with the key lines highlighted, show:

- the identity question at the start of a session;
- a submitted request, and the case worker refusing to approve it;
- an approval and a payment, each confirmed first, with the updated balances;
- a choice between two pending requests instead of a guess;
- an approval refused with `INSUFFICIENT_FUNDS`, with nothing changed.

Not run or not verified:

- Linux and Windows were not tested.
- Installing on a machine without Python 3 or build tools was not tried.
- Claude Code was the only AI assistant tried. The automated MCP tests and the demo use the SDK client over stdio.
- The production OAuth design is documented only.
- There are no load tests or long-running tests.

## How competing approvals are handled and verified

Every write runs in a SQLite `BEGIN IMMEDIATE` transaction, which takes the write lock before reading anything. A second approval, even from another server process, waits for the first to commit and then sees the updated balance. Status changes are guarded updates that must change exactly one row. An approval trigger, one payment per request and a payment amount tied to the request amount act as database backstops.

The concurrency tests start real MCP server processes on one database file. A separate test connection holds the write lock while every process receives its call, then releases it, so the calls compete for the lock.

- **AC-24:** five approvals of $3,000 against a $10,000 fund. Exactly three succeed and two return `INSUFFICIENT_FUNDS`.
- **AC-25:** two approvals of the same request. One succeeds and one returns `INVALID_TRANSITION`.
- **AC-26:** two payments of the same request. Exactly one payment is stored.

After each test, the financial invariants are checked directly in the database:

- every `PAID` request has exactly one matching payment, and every other request has none;
- committed plus paid never exceeds a fund's allocation.

Call timings are only supporting evidence that the calls were waiting on the lock.

## Deviations from the implementation plan

- **Tests first:** the plan asks for tests first. In practice, each task's tests were written in the same step as, or just after, the code they check, and were not run against missing code first.
- **Who ran the gates:** the plan says I run each gate myself. Claude Code ran every gate and reported the output. I reviewed those reports but did not rerun the per-task gates. I did repeat the final checks myself (see Verification results).
- **Commit history:** the first two commits hold the initial specification and the first database design review. The implementation was committed after it was complete, in three commits grouped by layer (domain and database, services, MCP server), not one per task, so they do not show the order in which the work was done. The final documentation is in a separate commit, `0d6d55d`, tagged `assessment-submission`. It is followed by one commit with the code review fixes.

Changes to the specification and design during the work are recorded with their reasons in [specification-changes.md](specification-changes.md).

## Known limitations

- Submitting the same request twice creates two requests, which could each be approved and paid. Duplicate detection needs a business rule for what counts as a duplicate (open question Q1).
- Identity comes from a fixture key chosen by the launcher. There is no authentication.
- `.mcp.json` gives one AI assistant all three Community Bridge identities. `AGENTS.md` tells the agent to keep one identity per session, but that is guidance, not enforcement: text stored in a request could still persuade the assistant to call another role's tool, and the server would accept it as that role. Starting each session with only one server (see the README) removes the other identities. Production needs one session bound to one authenticated user, as described in the specification, Section 10.
- SQLite has no row-level security, so read isolation between nonprofits is enforced by the application, not the database.
- The triggers protect the writes the application makes, not every possible direct change to the database.
- Request lists are not paginated.
- There are no migrations. A database with another schema version must be handled manually.
- Balances are calculated from all of a fund's requests on every approval, which may become slow with a very long history.
- The written documentation is longer than the requested three pages.

## Deferred work and next priorities

1. Detect duplicate submissions, if the business confirms it is needed (Q1).
2. Add an HTTP transport with the OAuth design from the specification, Section 10.
3. Add pagination to request lists.
4. Publish a consolidated specification v2 that merges the recorded changes.
5. Run the test suite on Linux and Windows in continuous integration.

## AI-assisted development evidence

I used AI tools for requirements analysis, implementation and technical reviews. I evaluated their suggestions, made the design decisions and reviewed the resulting implementation.

### 1. Requirements and specification

- **Prompt:** "Identify ambiguities and distinguish explicit assessment requirements from our proposed design decisions."
- **AI suggestion:** the AI listed the open points, such as how to answer a repeated approval or payment, and proposed an idempotency key for request creation.
- **Corrections:**
  - I chose `INVALID_TRANSITION` with the current status, and dropped the idempotency key as out of scope.
  - During the design review, I identified two issues: duplicate submissions could result in separate payments, and the generic status update would overwrite the original approval history when a payment was recorded. The payment update was changed to keep the approval history (specification changes, item 1.5). Duplicate submissions were not blocked, because the business has not defined what makes two requests duplicates, for example the same participant, fund and amount within some period. A genuine repeat, such as next month's rent, would look the same, so a guessed rule could block valid requests. They are documented as open question Q1 and a known limitation.
- **Evidence:** the brief's text, and test AC-28, which checks that the approval history survives payment.

### 2. Implementation planning

- **AI suggestion:** the AI agent checked the package versions before pinning them. It found that the local Node.js 22.3.0 does not meet Vitest 5.1.2's engine requirement, so Node.js 24.22.2 was pinned.
- **Correction:** the agent first said better-sqlite3's install script did not run. I asked for proof from a clean environment. The npm log then showed that `node-gyp rebuild` does run, and the README now states its prerequisites.
- **Evidence:** `npm view` output, the npm install log, and clean installs with and without install scripts.

### 3. Debugging and verification

- **AI assumption:** the first tool contracts assumed that error results could carry `structuredContent`, and that invalid input would reach the tool handler.
- **Check:** the agent read the SDK 1.32.2 source, which disproved both. A raw stdio test then showed that the SDK's validation text starts with `MCP error -32602:`, which the contract had left out.
- **Correction:** the contracts were fixed (Specification Changes, item 4.1).
- **Evidence:** AC-18 checks the exact text, and AC-16 reproduces every database constraint result on the bundled SQLite.
