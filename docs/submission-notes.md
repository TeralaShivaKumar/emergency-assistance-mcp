# Submission Notes

This document holds the information requested for the take-home submission. The product documents do not depend on it.

Status: started during the specification phase. Time spent, verification results, known limitations and deferred work will be added when implementation is complete.

## AI-assisted development evidence

The examples below are from the specification phase. Each one lists the prompt or context, what the AI suggested, the correction if there was one, and the independent evidence used to check it.

### Example 1: Requirements analysis and specification

- Context: "Create a concise, implementation-ready specification ... Identify ambiguities and distinguish explicit assessment requirements from our proposed design decisions."
- AI suggestion: list the points the brief leaves open, including the response to a repeated approval or payment, the response for another nonprofit's record, and the money input format. It also proposed an idempotency key for request creation.
- Decisions and corrections:
  - I chose `INVALID_TRANSITION` with the current status for repeated approvals and payments.
  - The idempotency key was removed as outside the agreed scope.
  - An AI draft said duplicate submissions had no financial effect until approved. Review corrected this: duplicates can each be approved and paid, so the specification now states it as a known limitation and keeps duplicate detection as an open question.
  - Review also found that an AI draft overstated what the overspending trigger protects against. The database design now lists exactly what it covers and what it does not.
  - A later database review found that the AI's design used one generic status update that set `decided_by` and `decided_at`. Applied to a payment, it would have replaced the approving program manager with the finance staff member. The update was split into a decision update and a payment update, and AC-28 now tests that the approval history survives payment (Specification Changes, item 1.5).
- Independent evidence: the brief's text and a line-by-line coverage check of the brief against the specification.

### Example 2: Implementation planning

- Context: the proposed stack was TypeScript, Node.js, `@modelcontextprotocol/sdk`, SQLite with better-sqlite3, Zod and Vitest.
- AI suggestion: check the current package versions before pinning them. The check found:
  - a newer v2 line of the MCP TypeScript SDK, published as separate packages (`@modelcontextprotocol/server` 2.4.0);
  - local Node.js 22.3.0, which does not meet Vitest 5.1.2's engine requirement (`^22.12.0 || ^24.0.0 || >=26.0.0`).
- Decisions: stay on `@modelcontextprotocol/sdk` 1.32.2, which is widely documented, and pin Node.js 24.22.2, which was already installed.
- Independent evidence: `npm view vitest@5.1.2 engines`, `npm view @modelcontextprotocol/sdk dist-tags` and the list of installed Node.js versions.

### Example 3: Verification

- Context: the AI's first draft of the tool contracts assumed two things: that business errors could carry `structuredContent`, and that invalid input would reach the tool handler and return a custom `VALIDATION_ERROR`.
- Check: the published source of `@modelcontextprotocol/sdk` 1.32.2 was read (`server/mcp.js` and `client/index.js`). It shows that:
  - input validation runs before the handler, and failures come back as `isError: true` text that starts with "Input validation error";
  - the server skips output validation for error results;
  - the client validates any `structuredContent` it receives against the success schema.
- Correction: business errors now return JSON text without `structuredContent`, and invalid input is documented as the SDK's own validation result.
- Other checks:
  - The better-sqlite3 documentation confirmed `transaction().immediate()`, the 5000 ms default timeout and the `fileMustExist` option.
  - Review pointed out that SQLite's `trim()` removes only spaces. The SQLite documentation confirmed this, so the purpose constraint now trims tabs and line breaks as well.
- Schema check: after the database review, the revised schema was run on SQLite 3.54.0 instead of being judged by reading.
  - 21 invalid writes were tried. All were rejected, including cross-nonprofit references, payment amount mismatches, a second payment and payments for pending or rejected requests.
  - 3 valid sequences were accepted.
  - One result was not obvious: a `STRICT` INTEGER column accepts the text `'300'` and stores it as the integer 300. It rejects 12.5. This is now documented.
- Index check: `EXPLAIN QUERY PLAN` showed that listing requests by status needed a sort step.
  - An index on `(nonprofit_id, status, created_at)` still left the `id` tie-breaker to sort.
  - Adding `id` to the index removed the sort, so that version was chosen.
- Still to verify: AC-18 and AC-20 will confirm the SDK behavior with automated tests during implementation, and T1 and T3 will repeat the schema checks with the SQLite version bundled with better-sqlite3.
