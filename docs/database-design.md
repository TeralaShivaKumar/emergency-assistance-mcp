# Database Design

Emergency Assistance Funding MCP Server
Related documents: [Specification](specification-v1.md), [Specification Changes](specification-changes.md), [Tool Contracts](tool-contracts.md)

This document describes the SQLite database. During implementation, `src/database/schema.sql` becomes the source of truth. Any difference from this design is recorded in `docs/specification-changes.md`.

The SQL in Section 3 was first tried on SQLite 3.54.0 (the macOS command-line tool) on 3 December 2026. Every constraint result reported in Section 4 is reproduced by the automated tests (AC-16), which run on the SQLite version bundled with better-sqlite3.

## 1. Entity relationship diagram

```mermaid
erDiagram
    nonprofits ||--o{ staff_members : employs
    nonprofits ||--o{ participants : serves
    nonprofits ||--o{ funds : holds
    nonprofits ||--o{ assistance_requests : owns
    participants ||--o{ assistance_requests : "receives help through"
    funds ||--o{ assistance_requests : "is charged by"
    staff_members ||--o{ assistance_requests : "creates or decides"
    assistance_requests ||--o| payments : "is paid by"
    staff_members ||--o{ payments : records
```

- A nonprofit has many staff members, participants, funds and requests.
- A request belongs to one participant and one fund, and has zero or one payment.
- A staff member can create or decide many requests and record many payments.
- There is no table for balances. Committed, paid and available amounts are calculated from `assistance_requests`.

## 2. Tables

All primary keys are UUID version 4 values. SQLite stores them as TEXT and does not check their format. The format is enforced by the application: new IDs come from Node.js `crypto.randomUUID()`, seed records use fixed UUIDs (Section 9), and every ID received from a tool call is validated as a UUID version 4 before use. All timestamps are ISO 8601 strings in UTC with milliseconds, as produced by `new Date().toISOString()`, for example `2026-12-03T10:15:00.000Z`. Because they all use this one format, sorting them as text also sorts them by time.

### nonprofits

Organization and tenant information.

| Column | Type | Null | Default | Meaning |
|---|---|---|---|---|
| `id` | TEXT | No | | Primary key (UUID) |
| `name` | TEXT | No | | Unique name |
| `created_at` | TEXT | No | | Creation time |
| `updated_at` | TEXT | No | | Last change time |

### staff_members

Staff identity, role and nonprofit membership.

| Column | Type | Null | Default | Meaning |
|---|---|---|---|---|
| `id` | TEXT | No | | Primary key (UUID) |
| `nonprofit_id` | TEXT | No | | The nonprofit the staff member works for |
| `fixture_key` | TEXT | No | | Unique readable key, such as `cb-case-worker`, used only for local fixture identity (`EAF_STAFF_KEY`) |
| `display_name` | TEXT | No | | Name for display |
| `role` | TEXT | No | | `CASE_WORKER`, `PROGRAM_MANAGER` or `FINANCE` |
| `created_at` | TEXT | No | | Creation time |
| `updated_at` | TEXT | No | | Last change time |

### participants

People receiving assistance.

| Column | Type | Null | Default | Meaning |
|---|---|---|---|---|
| `id` | TEXT | No | | Primary key (UUID) |
| `nonprofit_id` | TEXT | No | | The nonprofit that serves the participant |
| `full_name` | TEXT | No | | Participant name |
| `created_at` | TEXT | No | | Creation time |
| `updated_at` | TEXT | No | | Last change time |

### funds

Grant funding allocations.

| Column | Type | Null | Default | Meaning |
|---|---|---|---|---|
| `id` | TEXT | No | | Primary key (UUID) |
| `nonprofit_id` | TEXT | No | | The nonprofit that holds the fund |
| `name` | TEXT | No | | Fund name, unique within the nonprofit |
| `allocation_cents` | INTEGER | No | | Fixed allocation in cents, 1 to 100,000,000,000 |
| `created_at` | TEXT | No | | Creation time |
| `updated_at` | TEXT | No | | Last change time |

These four tables are filled only by the seed data in this release, so `updated_at` equals `created_at`. No update operations are added just for these columns.

### assistance_requests

Requests, amounts, lifecycle and approval information.

| Column | Type | Null | Default | Meaning |
|---|---|---|---|---|
| `id` | TEXT | No | | Primary key (UUID) |
| `nonprofit_id` | TEXT | No | | The nonprofit that owns the request |
| `participant_id` | TEXT | No | | The participant being helped |
| `fund_id` | TEXT | No | | The fund being charged |
| `purpose` | TEXT | No | | 1 to 500 characters, not only whitespace |
| `amount_cents` | INTEGER | No | | 1 to 100,000,000 |
| `status` | TEXT | No | `'PENDING'` | `PENDING`, `APPROVED`, `REJECTED` or `PAID` |
| `created_by` | TEXT | No | | The case worker who submitted the request |
| `created_at` | TEXT | No | | Submission time |
| `updated_at` | TEXT | No | | Time of the last status change, or the submission time |
| `decided_by` | TEXT | Yes | NULL | The program manager who approved or rejected the request |
| `decided_at` | TEXT | Yes | NULL | Decision time |

### payments

Simulated payment records. Payments are never changed after they are inserted, so there is no `updated_at`.

| Column | Type | Null | Default | Meaning |
|---|---|---|---|---|
| `id` | TEXT | No | | Primary key (UUID) |
| `nonprofit_id` | TEXT | No | | The nonprofit that owns the payment |
| `request_id` | TEXT | No | | The paid request. Unique |
| `amount_cents` | INTEGER | No | | Always equal to the request amount |
| `paid_by` | TEXT | No | | The finance staff member who recorded the payment |
| `paid_at` | TEXT | No | | Recording time |

## 3. Proposed SQL schema

```sql
CREATE TABLE nonprofits (
    id         TEXT PRIMARY KEY NOT NULL,
    name       TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
) STRICT;

CREATE TABLE staff_members (
    id           TEXT PRIMARY KEY NOT NULL,
    nonprofit_id TEXT NOT NULL REFERENCES nonprofits (id),
    fixture_key  TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    role         TEXT NOT NULL
        CHECK (role IN ('CASE_WORKER', 'PROGRAM_MANAGER', 'FINANCE')),
    created_at   TEXT NOT NULL,
    updated_at   TEXT NOT NULL,
    UNIQUE (nonprofit_id, id)
) STRICT;

CREATE TABLE participants (
    id           TEXT PRIMARY KEY NOT NULL,
    nonprofit_id TEXT NOT NULL REFERENCES nonprofits (id),
    full_name    TEXT NOT NULL,
    created_at   TEXT NOT NULL,
    updated_at   TEXT NOT NULL,
    UNIQUE (nonprofit_id, id)
) STRICT;

CREATE TABLE funds (
    id               TEXT PRIMARY KEY NOT NULL,
    nonprofit_id     TEXT NOT NULL REFERENCES nonprofits (id),
    name             TEXT NOT NULL,
    allocation_cents INTEGER NOT NULL
        CHECK (allocation_cents BETWEEN 1 AND 100000000000),
    created_at       TEXT NOT NULL,
    updated_at       TEXT NOT NULL,
    UNIQUE (nonprofit_id, id),
    UNIQUE (nonprofit_id, name)
) STRICT;

CREATE TABLE assistance_requests (
    id             TEXT PRIMARY KEY NOT NULL,
    nonprofit_id   TEXT NOT NULL REFERENCES nonprofits (id),
    participant_id TEXT NOT NULL,
    fund_id        TEXT NOT NULL,
    purpose        TEXT NOT NULL
        CHECK (
            length(purpose) BETWEEN 1 AND 500
            AND trim(purpose, ' ' || char(9) || char(10) || char(11) || char(12) || char(13)) <> ''
        ),
    amount_cents   INTEGER NOT NULL
        CHECK (amount_cents BETWEEN 1 AND 100000000),
    status         TEXT NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'PAID')),
    created_by     TEXT NOT NULL,
    created_at     TEXT NOT NULL,
    updated_at     TEXT NOT NULL,
    decided_by     TEXT,
    decided_at     TEXT,
    CHECK ((decided_by IS NULL) = (decided_at IS NULL)),
    CHECK ((status = 'PENDING') = (decided_by IS NULL)),
    UNIQUE (nonprofit_id, id, amount_cents),
    FOREIGN KEY (nonprofit_id, participant_id) REFERENCES participants (nonprofit_id, id),
    FOREIGN KEY (nonprofit_id, fund_id)        REFERENCES funds (nonprofit_id, id),
    FOREIGN KEY (nonprofit_id, created_by)     REFERENCES staff_members (nonprofit_id, id),
    FOREIGN KEY (nonprofit_id, decided_by)     REFERENCES staff_members (nonprofit_id, id)
) STRICT;

CREATE INDEX assistance_requests_nonprofit_fund_status
    ON assistance_requests (nonprofit_id, fund_id, status);

CREATE INDEX assistance_requests_nonprofit_status_created
    ON assistance_requests (nonprofit_id, status, created_at, id);

CREATE TABLE payments (
    id           TEXT PRIMARY KEY NOT NULL,
    nonprofit_id TEXT NOT NULL,
    request_id   TEXT NOT NULL UNIQUE,
    amount_cents INTEGER NOT NULL
        CHECK (amount_cents BETWEEN 1 AND 100000000),
    paid_by      TEXT NOT NULL,
    paid_at      TEXT NOT NULL,
    FOREIGN KEY (nonprofit_id, request_id, amount_cents)
        REFERENCES assistance_requests (nonprofit_id, id, amount_cents),
    FOREIGN KEY (nonprofit_id, paid_by)
        REFERENCES staff_members (nonprofit_id, id)
) STRICT;

CREATE TRIGGER assistance_requests_prevent_overspend
BEFORE UPDATE OF status ON assistance_requests
FOR EACH ROW
WHEN NEW.status = 'APPROVED' AND OLD.status <> 'APPROVED'
BEGIN
    SELECT RAISE(ABORT, 'fund allocation exceeded')
    WHERE (
        SELECT COALESCE(SUM(amount_cents), 0)
        FROM assistance_requests
        WHERE nonprofit_id = NEW.nonprofit_id
          AND fund_id = NEW.fund_id
          AND status IN ('APPROVED', 'PAID')
          AND id <> NEW.id
    ) + NEW.amount_cents > (
        SELECT allocation_cents FROM funds WHERE id = NEW.fund_id
    );
END;

CREATE TRIGGER payments_require_approved_request
BEFORE INSERT ON payments
FOR EACH ROW
WHEN NOT EXISTS (
    SELECT 1
    FROM assistance_requests
    WHERE id = NEW.request_id
      AND nonprofit_id = NEW.nonprofit_id
      AND status = 'APPROVED'
)
BEGIN
    SELECT RAISE(ABORT, 'request is not approved');
END;

PRAGMA user_version = 1;
```

### Fund balance query

Fund balances come from one query, so the rule is defined in one place. Each row is one fund's own balance:

```sql
SELECT f.id,
       f.name,
       f.allocation_cents,
       COALESCE(SUM(CASE WHEN r.status = 'APPROVED' THEN r.amount_cents END), 0) AS committed_cents,
       COALESCE(SUM(CASE WHEN r.status = 'PAID' THEN r.amount_cents END), 0) AS paid_cents
FROM funds f
LEFT JOIN assistance_requests r
       ON r.nonprofit_id = f.nonprofit_id
      AND r.fund_id = f.id
WHERE f.nonprofit_id = ?
GROUP BY f.id
ORDER BY f.name;
```

For a single fund, the query adds `AND f.id = ?`. The application calculates available as allocation minus committed minus paid, in integer cents. The nonprofit totals are the sums of the fund rows from the same result.

## 4. Constraints

| Constraint | What it prevents |
|---|---|
| `STRICT` on every table | Values of the wrong type, for example 12.5 in an INTEGER money column. Needs SQLite 3.37.0 or later |
| Money range checks | Zero, negative or oversized amounts and allocations |
| `status` check | Unknown statuses |
| `(decided_by IS NULL) = (decided_at IS NULL)` | A decision without a time, or a time without a decision maker |
| `(status = 'PENDING') = (decided_by IS NULL)` | A pending request with a decision, or a decided request without one |
| Composite foreign keys that include `nonprofit_id` | A request or payment that refers to another nonprofit's participant, fund, staff member or request |
| Payment foreign key that includes `amount_cents` | A payment amount different from the request amount. It also blocks changing the amount of a paid request |
| `UNIQUE (request_id)` on payments | A second payment for the same request |
| `UNIQUE (fixture_key)` on staff | Two staff members with the same fixture key |
| `purpose` check | An empty purpose, a purpose of only spaces, tabs or line breaks, and a purpose over 500 characters |

Notes:

- SQLite's `trim(X)` removes only spaces, so the purpose check passes an explicit set of characters to `trim(X, Y)`: space, tab, line feed, vertical tab, form feed and carriage return. The application is stricter. It rejects any whitespace-only purpose, including Unicode spaces, and stores the purpose trimmed.
- In a `STRICT` table, SQLite still converts text that is an exact integer, such as `'300'`, into the integer 300. The test run confirmed this. Values that cannot convert exactly, such as 12.5, are rejected. Tool input never reaches the database as text, because the input schema requires a JSON integer.
- While a request is `PENDING`, `decided_by` is NULL, and SQLite does not check a foreign key that contains a NULL. This is the intended behavior.
- Foreign keys are enforced only when `foreign_keys = ON`, and SQLite applies this setting per connection. The application sets it on every connection.

### Safe integer limits

- The largest request is 100,000,000 cents and the largest allocation is 100,000,000,000 cents.
- For each fund, committed plus paid can never exceed the allocation.
- JavaScript represents integers exactly up to 9,007,199,254,740,991 (`Number.MAX_SAFE_INTEGER`). With the largest allocation, a nonprofit would need more than 90,000 funds before its totals could reach that limit.
- The application still checks every amount it reads, including fund balances and nonprofit totals, with `Number.isSafeInteger`. A failed check returns `INTERNAL_ERROR` and is logged.

### Constraint tests (AC-16)

Each of these writes must fail when it is run directly with SQL. The AC-16 tests run every one of them on the bundled SQLite version:

- a request amount of 0, -100, 12.5 or 100,000,001;
- a fund allocation of 0;
- a purpose made only of spaces, or only of tabs and line breaks, and a purpose of 501 characters;
- an unknown status;
- `decided_by` without `decided_at`;
- a `PENDING` request with a decision;
- a request that uses another nonprofit's participant, fund or staff member;
- a payment whose amount differs from the request amount, or whose nonprofit differs from the request's nonprofit;
- a second payment for the same request;
- a payment for a `PENDING` or `REJECTED` request;
- an approval that would exceed the fund allocation;
- a change to the amount of a paid request.

These writes must succeed: approving a request for exactly the available amount, and the full approve, pay and mark-paid sequence. After payment, `decided_by` and `decided_at` still hold the program manager's approval. The tests also check that `foreign_keys` is on for every connection the application opens.

## 5. Indexes

Indexes follow the actual queries. Primary keys and unique constraints already create indexes, and those are reused where they fit.

| Query | Index used |
|---|---|
| Resolve the caller from `EAF_STAFF_KEY` | Unique `fixture_key` |
| Get one request in the caller's nonprofit | Unique `(nonprofit_id, id, amount_cents)` |
| Find the payment of a request | Unique `request_id` |
| Fund balances and the overspending trigger | `assistance_requests_nonprofit_fund_status` |
| List requests filtered by status, newest first | `assistance_requests_nonprofit_status_created` |
| List all requests, newest first | Unique `(nonprofit_id, id, amount_cents)`, then an in-memory sort |
| List participants or funds of a nonprofit | Unique `(nonprofit_id, id)` |
| Payment trigger lookup | Primary key of `assistance_requests` |

The request list orders by `created_at DESC, id DESC`, so the order is stable when two requests share a timestamp.

How the second index was chosen, using `EXPLAIN QUERY PLAN` on SQLite 3.54.0:

- Without it, listing by status searched by nonprofit only and sorted the result in a temporary B-tree.
- With `(nonprofit_id, status, created_at)`, SQLite still sorted the `id` tie-breaker separately.
- With `(nonprofit_id, status, created_at, id)`, both the filter and the order come from the index, with no sort step.

The list without a status filter still sorts in memory. No extra index was added for it, because one nonprofit's request list is small and the filtered list, which is the program manager's review queue, is the common case.

Query plans can change between SQLite versions and with different amounts of data. They are used here to choose the indexes, not as automated tests. The tests check correct results instead.

## 6. Triggers

There are two triggers. Both are backstops behind the service checks, which run inside the same `BEGIN IMMEDIATE` transaction. Neither one protects against every possible direct change to the database.

### assistance_requests_prevent_overspend

- Guarantees: any `UPDATE` that changes a request's status to `APPROVED` from another status fails if the fund's `APPROVED` and `PAID` amounts, plus this request, would exceed the fund's allocation.
- Does not cover:
  - inserting a request that is already `APPROVED` or `PAID`;
  - changing a status straight to `PAID`;
  - changing `amount_cents` or `fund_id` on an `APPROVED` request;
  - lowering a fund's `allocation_cents`;
  - deleting rows.

### payments_require_approved_request

- Guarantees: an `INSERT` into `payments` fails unless the referenced request belongs to the same nonprofit and is `APPROVED` at that moment.
- Does not cover:
  - changing or deleting a payment after it is inserted;
  - changing a request to `PAID` without inserting a payment;
  - changing a request's status after its payment is inserted.

### Writes the application makes

The gaps above are acceptable because the application never makes those writes. These are the only writes it makes, and how the database protects each one:

| Application write | Database protection |
|---|---|
| Insert a request as `PENDING` | Type and range checks, composite foreign keys, decision checks |
| Change `PENDING` to `APPROVED` | Guarded update, decision checks, overspending trigger |
| Change `PENDING` to `REJECTED` | Guarded update, decision checks |
| Insert a payment, then change `APPROVED` to `PAID` | Payment foreign keys, unique `request_id`, payment trigger, guarded update |

If a trigger fires during normal use, the service returns `INTERNAL_ERROR` and logs it, because it means a service check has a defect.

## 7. Transactions

Every write uses better-sqlite3's `db.transaction(fn).immediate()`, which runs `BEGIN IMMEDIATE`. An error inside the function rolls the whole transaction back.

Status changes use two different guarded updates, so a payment never overwrites the decision.

Approval or rejection:

```sql
UPDATE assistance_requests
SET status = ?, decided_by = ?, decided_at = ?, updated_at = ?
WHERE id = ? AND nonprofit_id = ? AND status = 'PENDING';
```

Payment:

```sql
UPDATE assistance_requests
SET status = 'PAID', updated_at = ?
WHERE id = ? AND nonprofit_id = ? AND status = 'APPROVED';
```

Each guarded update must change exactly one row. Otherwise the transaction throws and rolls back. The finance staff member and the payment time are kept in the payment record, so the request keeps the full history of who submitted, decided and paid it.

| Operation | Steps inside one transaction |
|---|---|
| Create | Check that the participant and the fund belong to the caller's nonprofit. Insert the request as `PENDING` with `created_at` and `updated_at` set to the same time. |
| Approve | Load the request within the caller's nonprofit. Check that it is `PENDING`. Calculate the fund's balance. Check that the amount fits. Run the decision update with `APPROVED`. Read the fund balance for the response. |
| Reject | Load the request within the caller's nonprofit. Check that it is `PENDING`. Run the decision update with `REJECTED`. |
| Record payment | Load the request within the caller's nonprofit. Check that it is `APPROVED`. Insert the payment. Run the payment update. Read the fund balance for the response. |

Reads (lists, single requests and the funding summary) are single SQL statements, so each one sees one consistent snapshot. The funding summary reads all fund balances in one query and adds up the nonprofit totals from that same result.

`BEGIN IMMEDIATE` waits for the write lock for up to better-sqlite3's default timeout of 5000 ms. If the wait runs out, SQLite reports `SQLITE_BUSY`, the server returns `BUSY`, and nothing is written.

## 8. Nonprofit isolation

Application level:

- The server resolves `EAF_STAFF_KEY` to the staff member's UUID, nonprofit UUID and role. Tool arguments never provide these.
- Every tenant-sensitive business query is scoped with `nonprofit_id = ?` to the nonprofit resolved from the trusted caller identity. The only query without this filter is the identity lookup itself, which finds the staff member by `fixture_key` in order to learn that nonprofit.
- A record from another nonprofit returns `NOT_FOUND`, exactly like a record that does not exist.
- UUIDs are identifiers, not access control. Knowing another nonprofit's UUID gives no access. Their format is checked by the application, not by SQLite.

Database level:

- Composite foreign keys stop a request from using another nonprofit's participant, fund or staff member, and stop a payment from using another nonprofit's request or staff member.
- SQLite has no row-level security. The database cannot stop a query from reading another nonprofit's rows, so read isolation depends on the application level. AC-11 and AC-13 test it.

## 9. Seed data, initialization and reset

### Seed data

All seed data is synthetic. Every seed row uses the fixed UUIDs below and the fixed timestamp `2026-12-01T00:00:00.000Z` for both `created_at` and `updated_at`, so every reset produces identical data. No requests or payments are seeded.

| Nonprofit | ID |
|---|---|
| Community Bridge | `2ba5a50c-4c51-42a9-80db-f20b0df0a11b` |
| Harbor Lights Aid | `fa736d65-24ad-443a-93ef-872dc6493215` |

| Fixture key | Nonprofit | Role | Display name | ID |
|---|---|---|---|---|
| `cb-case-worker` | Community Bridge | `CASE_WORKER` | Casey Morgan | `15673701-df43-457b-a7ac-5661b9284f07` |
| `cb-program-manager` | Community Bridge | `PROGRAM_MANAGER` | Riley Chen | `31e0ff8a-69f0-4cea-915a-0bf40668cc29` |
| `cb-finance` | Community Bridge | `FINANCE` | Dana Brooks | `b0723bf1-5a44-4e18-8437-a1693fdf0a42` |
| `hl-case-worker` | Harbor Lights Aid | `CASE_WORKER` | Avery Patel | `f659f64d-8ccc-4a87-9f46-d44f57c9a42a` |
| `hl-program-manager` | Harbor Lights Aid | `PROGRAM_MANAGER` | Jordan Lee | `4e349bca-5ca9-4459-a347-7790d7ee62c2` |
| `hl-finance` | Harbor Lights Aid | `FINANCE` | Taylor Reed | `61c4b2e9-ae01-49b1-9b86-f50b6ce5751e` |

| Fund | Nonprofit | Allocation | ID |
|---|---|---|---|
| Emergency Rent Fund | Community Bridge | 1,000,000 cents ($10,000.00) | `715213a9-7dbe-4421-8cd3-41fd2c778e87` |
| Utility Relief Fund | Community Bridge | 50,000 cents ($500.00) | `e77330a8-4b69-482f-ab02-3109c090e0f5` |
| Transportation Fund | Harbor Lights Aid | 500,000 cents ($5,000.00) | `c143fcd1-8a7d-4241-a769-9a708350b10f` |

| Participant | Nonprofit | ID |
|---|---|---|
| Morgan Ellis | Community Bridge | `82f43fc9-0855-4131-994e-7a972411e37c` |
| Priya Raman | Community Bridge | `f395f37c-7420-4054-93e3-239377c4cac6` |
| Marcus Hale | Community Bridge | `e040e03e-07a0-481b-919d-380afad921d0` |
| Lena Ortiz | Harbor Lights Aid | `55daaa1b-a371-4d9b-9c4d-5a9aa6f5ed2f` |
| Sam Whitaker | Harbor Lights Aid | `dfe5f8bb-3e5e-43a5-8ad9-e12f3a8c8a3a` |

The fixed UUIDs were generated once with `crypto.randomUUID()`.

### Reset

`npm run db:reset` deletes the database and all of its data. It cannot be undone.

1. Stop every MCP server process that uses the database first. Deleting the files under a running server would leave that server on a removed file.
2. The command deletes the database file and its `-wal` and `-shm` files.
3. It applies `schema.sql` and loads the seed data in one transaction.

The command prints the data-loss warning and the reminder to stop servers.

### Startup

Normal startup does not create, reset, migrate or seed the database, and does not modify business records.

- It opens the file with better-sqlite3's `fileMustExist: true` option, which throws an error instead of creating a new empty file.
- It reads `PRAGMA user_version` and `PRAGMA journal_mode` and continues only if the version is 1 and the journal mode is WAL. Reading them changes nothing. WAL is set once, when the reset command creates the database, and is stored in the database file.
- Startup never deletes, resets or migrates a database. Each problem gets its own message on stderr and a non-zero exit code:

| Situation | Message |
|---|---|
| The database file does not exist | Says no database was found at the path, and that `npm run db:reset` creates one with seed data |
| The schema version is not 1 | Reports the expected and the actual version. The file is not changed, and no reset is suggested |
| The journal mode is not WAL | Reports the expected and the actual journal mode. The file is not changed, and no reset is suggested |
| The file cannot be read as a SQLite database | Reports that it could not be read. The file is not changed |

A reset is only ever suggested for a missing file, where no data can be lost. The reset command itself always warns that it deletes all data.

### Connection settings

- `foreign_keys = ON` on every connection. This is a per-connection setting and does not change the file.
- `journal_mode = WAL`, set by the reset command when it creates the database and checked at startup. WAL lets reads continue while a write is in progress.
- A busy timeout of 5000 ms, which is better-sqlite3's default, set explicitly.

The database path comes from `EAF_DATABASE_PATH`. The default is `data/emergency-assistance.db`.

## 10. Normalization and intentional redundancy

The schema follows relational normalization principles, with intentional redundancy to enforce tenant isolation and financial integrity through composite foreign keys. Each fact about a nonprofit, staff member, participant or fund is stored once, in its own table, and requests and payments refer to them by ID.

Because of the repeated columns below, the schema is not strictly in third normal form. They are kept on purpose, so the database itself can enforce rules:

| Repeated data | Could be derived from | Kept because |
|---|---|---|
| `assistance_requests.nonprofit_id` | The participant or the fund | Every query can filter by nonprofit directly, and the composite foreign keys can require the participant, fund and staff to share it |
| `payments.nonprofit_id` | The request | The composite foreign key can require the request and the staff member to share it |
| `payments.amount_cents` | The request | The foreign key can require the payment amount to equal the request amount |
| `UNIQUE (nonprofit_id, id)` and `UNIQUE (nonprofit_id, id, amount_cents)` | The primary key alone | Composite foreign keys must refer to a unique key with exactly those columns |

## 11. Design decisions and trade-offs

| Decision | Benefit | Cost |
|---|---|---|
| UUID version 4 for every primary key | One identifier style. Hard to guess. Safe to create in several processes without coordination | Larger than integer IDs, and random order spreads inserts across the index |
| Fixed seed UUIDs and a separate `fixture_key` | Resets give identical data. Local identity stays readable | One extra column used only for local identity |
| Calculate balances from requests | One source of truth. Balances cannot drift | A CHECK constraint cannot enforce the allocation, so a trigger is used as a backstop |
| Two small triggers | Database-level protection for approvals and payments | They do not cover direct writes the application never makes (Section 6) |
| `STRICT` tables | Money columns accept integers only | Needs SQLite 3.37.0 or later |
| Composite tenant foreign keys | The database blocks references across nonprofits | Parent tables need extra unique keys |
| Separate decision and payment updates | Payment never overwrites who approved the request and when | Two update statements instead of one |
| ISO 8601 UTC timestamps as TEXT | Readable and sortable as text | SQLite has no date type |
| No deletes and no cascades | Financial records are kept | Corrections need a future feature |
