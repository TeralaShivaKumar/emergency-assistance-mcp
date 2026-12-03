# Database Design

Emergency Assistance Funding MCP Server
Related documents: [Specification](specification-v1.md), [Tool Contracts](tool-contracts.md)

This document describes the intended SQLite database. During implementation, `src/database/schema.sql` becomes the source of truth. Any difference from this design is recorded in `docs/specification-changes.md`.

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

### nonprofits

Organization and tenant information.

| Column | Type | Null | Default | Meaning |
|---|---|---|---|---|
| `id` | TEXT | No | | Primary key |
| `name` | TEXT | No | | Unique name |

### staff_members

Staff identity, role and nonprofit membership.

| Column | Type | Null | Default | Meaning |
|---|---|---|---|---|
| `id` | TEXT | No | | Primary key. Also the fixture identity used in `EAF_STAFF_ID` |
| `nonprofit_id` | TEXT | No | | The nonprofit the staff member works for |
| `display_name` | TEXT | No | | Name for display |
| `role` | TEXT | No | | `CASE_WORKER`, `PROGRAM_MANAGER` or `FINANCE` |

### participants

People receiving assistance.

| Column | Type | Null | Default | Meaning |
|---|---|---|---|---|
| `id` | TEXT | No | | Primary key |
| `nonprofit_id` | TEXT | No | | The nonprofit that serves the participant |
| `full_name` | TEXT | No | | Participant name |

### funds

Grant funding allocations.

| Column | Type | Null | Default | Meaning |
|---|---|---|---|---|
| `id` | TEXT | No | | Primary key |
| `nonprofit_id` | TEXT | No | | The nonprofit that holds the fund |
| `name` | TEXT | No | | Fund name, unique within the nonprofit |
| `allocation_cents` | INTEGER | No | | Fixed allocation in cents, 1 to 100,000,000,000 |

### assistance_requests

Requests, amounts, lifecycle and approval information.

| Column | Type | Null | Default | Meaning |
|---|---|---|---|---|
| `id` | TEXT | No | | Primary key, a random UUID |
| `nonprofit_id` | TEXT | No | | The nonprofit that owns the request |
| `participant_id` | TEXT | No | | The participant being helped |
| `fund_id` | TEXT | No | | The fund being charged |
| `purpose` | TEXT | No | | 1 to 500 characters, not only whitespace |
| `amount_cents` | INTEGER | No | | 1 to 100,000,000 |
| `status` | TEXT | No | `'PENDING'` | `PENDING`, `APPROVED`, `REJECTED` or `PAID` |
| `created_by` | TEXT | No | | The case worker who submitted the request |
| `created_at` | TEXT | No | | Submission time, ISO 8601 in UTC |
| `decided_by` | TEXT | Yes | NULL | The program manager who approved or rejected it |
| `decided_at` | TEXT | Yes | NULL | Decision time, ISO 8601 in UTC |

### payments

Simulated payment records.

| Column | Type | Null | Default | Meaning |
|---|---|---|---|---|
| `id` | TEXT | No | | Primary key, a random UUID |
| `nonprofit_id` | TEXT | No | | The nonprofit that owns the payment |
| `request_id` | TEXT | No | | The paid request. Unique |
| `amount_cents` | INTEGER | No | | Always equal to the request amount |
| `paid_by` | TEXT | No | | The finance staff member who recorded it |
| `paid_at` | TEXT | No | | Recording time, ISO 8601 in UTC |

## 3. Proposed SQL schema

This is a technical reference. It has not been executed yet. Task T3 turns it into `src/database/schema.sql` and tests it.

```sql
CREATE TABLE nonprofits (
    id   TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL UNIQUE
) STRICT;

CREATE TABLE staff_members (
    id           TEXT PRIMARY KEY NOT NULL,
    nonprofit_id TEXT NOT NULL REFERENCES nonprofits (id),
    display_name TEXT NOT NULL,
    role         TEXT NOT NULL
        CHECK (role IN ('CASE_WORKER', 'PROGRAM_MANAGER', 'FINANCE')),
    UNIQUE (nonprofit_id, id)
) STRICT;

CREATE TABLE participants (
    id           TEXT PRIMARY KEY NOT NULL,
    nonprofit_id TEXT NOT NULL REFERENCES nonprofits (id),
    full_name    TEXT NOT NULL,
    UNIQUE (nonprofit_id, id)
) STRICT;

CREATE TABLE funds (
    id               TEXT PRIMARY KEY NOT NULL,
    nonprofit_id     TEXT NOT NULL REFERENCES nonprofits (id),
    name             TEXT NOT NULL,
    allocation_cents INTEGER NOT NULL
        CHECK (allocation_cents BETWEEN 1 AND 100000000000),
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

PRAGMA user_version = 1;
```

### Fund balance query

The application uses one query for fund balances, so the rule is defined in one place. Each row is one fund's own balance:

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
| `purpose` check | An empty purpose, a purpose of only spaces, tabs or line breaks, and a purpose over 500 characters |

Notes:

- SQLite's `trim(X)` removes only spaces, so the purpose check passes an explicit set of characters to `trim(X, Y)`: space, tab, line feed, vertical tab, form feed and carriage return. The application is stricter. It rejects any whitespace-only purpose, including Unicode spaces, and stores the purpose trimmed.
- `UNIQUE (nonprofit_id, id, amount_cents)` on requests exists only so that payments can refer to it. `id` alone is already unique.
- While a request is `PENDING`, `decided_by` is NULL, and SQLite does not check a foreign key that contains a NULL. This is the intended behavior.
- Foreign keys are enforced only when `foreign_keys = ON`, and SQLite applies this setting per connection. The application sets it on every connection.

### Safe integer limits

- The largest request is 100,000,000 cents and the largest allocation is 100,000,000,000 cents.
- For each fund, committed plus paid can never exceed the allocation.
- JavaScript represents integers exactly up to 9,007,199,254,740,991 (`Number.MAX_SAFE_INTEGER`). With the largest allocation, a nonprofit would need more than 90,000 funds before its totals could reach that limit.
- The application still checks every amount it reads, including fund balances and nonprofit totals, with `Number.isSafeInteger`. A failed check returns `INTERNAL_ERROR` and is logged.

### Constraint tests (AC-16)

Each of these writes must fail when it is run directly with SQL:

- a request amount of 0, a negative amount, 12.5, or more than 100,000,000;
- a fund allocation of 0;
- a purpose made only of spaces, tabs or line breaks;
- an unknown status;
- `decided_by` without `decided_at`, or the reverse;
- a `PENDING` request with a decision;
- a request that uses another nonprofit's participant, fund or staff member;
- a payment whose amount differs from the request amount, or whose nonprofit differs from the request's nonprofit;
- a second payment for the same request;
- an approval that would exceed the fund allocation (the trigger);
- a change to the amount of a paid request.

The tests also check that `foreign_keys` is on for every connection the application opens.

## 5. Index

`assistance_requests_nonprofit_fund_status` on `(nonprofit_id, fund_id, status)` serves:

- the fund balance query, which filters by nonprofit and fund and groups by status;
- the sum inside the overspending trigger;
- listing a nonprofit's requests, through its first column.

The unique constraints already create indexes for `payments.request_id` and for the composite keys that foreign keys refer to. No other index is needed for the expected data size.

## 6. Overspending trigger

The trigger is a database backstop. The main control is the service's own funds check inside the same `BEGIN IMMEDIATE` transaction.

What it guarantees: any `UPDATE` that changes a request's status to `APPROVED` from another status fails if the fund's `APPROVED` and `PAID` amounts, plus this request, would exceed the fund's allocation.

What it does not cover:

- inserting a request that is already `APPROVED` or `PAID`;
- changing a status straight to `PAID`;
- changing `amount_cents` or `fund_id` on an `APPROVED` request;
- lowering a fund's `allocation_cents`;
- deleting rows.

Only one of these is covered elsewhere: the payment foreign key blocks changing the amount of a `PAID` request.

These gaps are acceptable because the application never makes these writes. The table below lists every write the application does make and how the database protects it.

| Application write | Database protection |
|---|---|
| Insert a request as `PENDING` | Range and type checks, composite foreign keys, decision checks |
| Change `PENDING` to `APPROVED` | Guarded update, decision checks, overspending trigger |
| Change `PENDING` to `REJECTED` | Guarded update, decision checks |
| Insert a payment and change `APPROVED` to `PAID` | Payment foreign keys, unique `request_id`, guarded update |

If the trigger ever fires during normal use, the service returns `INTERNAL_ERROR` and logs it, because it means the service check has a defect.

## 7. Transactions

Every write uses better-sqlite3's `db.transaction(fn).immediate()`, which runs `BEGIN IMMEDIATE`. An error inside the function rolls the whole transaction back.

Every status change is a guarded update of this form:

```sql
UPDATE assistance_requests
SET status = ?, decided_by = ?, decided_at = ?
WHERE id = ? AND nonprofit_id = ? AND status = ?;
```

It must change exactly one row. Otherwise the transaction throws and rolls back.

| Operation | Steps inside one transaction |
|---|---|
| Create | Check that the participant and the fund belong to the caller's nonprofit. Insert the request as `PENDING`. |
| Approve | Load the request within the caller's nonprofit. Check that it is `PENDING`. Calculate the fund's balance. Check that the amount fits. Change it to `APPROVED` with a guarded update. Read the fund balance for the response. |
| Reject | Load the request within the caller's nonprofit. Check that it is `PENDING`. Change it to `REJECTED` with a guarded update. |
| Record payment | Load the request within the caller's nonprofit. Check that it is `APPROVED`. Insert the payment. Change it to `PAID` with a guarded update. Read the fund balance for the response. |

Reads (lists, single requests and the funding summary) are single SQL statements, so each one sees one consistent snapshot. The funding summary reads all fund balances in one query and adds up the nonprofit totals from that same result.

`BEGIN IMMEDIATE` waits for the write lock for up to better-sqlite3's default timeout of 5000 ms. If the wait runs out, SQLite reports `SQLITE_BUSY`, the server returns `BUSY`, and nothing is written.

## 8. Nonprofit isolation

Application level:

- Every query includes `nonprofit_id = ?`, set to the caller's nonprofit from the server-side staff lookup. Tool arguments never provide it.
- A record from another nonprofit returns `NOT_FOUND`, exactly like a record that does not exist.

Database level:

- Composite foreign keys stop a request from using another nonprofit's participant, fund or staff member, and stop a payment from using another nonprofit's request or staff member.
- SQLite has no row-level security. The database cannot stop a query from reading another nonprofit's rows, so read isolation depends on the application level above. AC-11 and AC-13 test it.

## 9. Seed data, initialization and reset

### Seed data

All seed data is synthetic. No requests or payments are seeded.

| Nonprofit | Staff ID | Role | Display name |
|---|---|---|---|
| Community Bridge (`community-bridge`) | `cb-case-worker` | `CASE_WORKER` | Casey Morgan |
| | `cb-program-manager` | `PROGRAM_MANAGER` | Riley Chen |
| | `cb-finance` | `FINANCE` | Dana Brooks |
| Harbor Lights Aid (`harbor-lights-aid`) | `hl-case-worker` | `CASE_WORKER` | Avery Patel |
| | `hl-program-manager` | `PROGRAM_MANAGER` | Jordan Lee |
| | `hl-finance` | `FINANCE` | Taylor Reed |

| Nonprofit | Fund ID | Name | Allocation |
|---|---|---|---|
| Community Bridge | `cb-emergency-rent` | Emergency Rent Fund | 1,000,000 cents ($10,000.00) |
| Community Bridge | `cb-utility-relief` | Utility Relief Fund | 50,000 cents ($500.00) |
| Harbor Lights Aid | `hl-transportation` | Transportation Fund | 500,000 cents ($5,000.00) |

| Nonprofit | Participant ID | Full name |
|---|---|---|
| Community Bridge | `cb-participant-1` | Morgan Ellis |
| Community Bridge | `cb-participant-2` | Priya Raman |
| Community Bridge | `cb-participant-3` | Marcus Hale |
| Harbor Lights Aid | `hl-participant-1` | Lena Ortiz |
| Harbor Lights Aid | `hl-participant-2` | Sam Whitaker |

### Reset

`npm run db:reset` deletes the database and all of its data. It cannot be undone.

1. Stop every MCP server process that uses the database first. Deleting the files under a running server would leave that server on a removed file.
2. The command deletes the database file and its `-wal` and `-shm` files.
3. It applies `schema.sql` and loads the seed data in one transaction.

Running it again always gives the same seed data. The command prints the data-loss warning and the reminder to stop servers.

### Startup

`npm start` never creates, changes or seeds the database.

- It opens the file with better-sqlite3's `fileMustExist: true` option, which throws an error instead of creating a new empty file.
- It then checks `PRAGMA user_version = 1`. If the file is missing or the version is wrong, the server exits with a non-zero code and a message on stderr that points to `npm run db:reset`.

### Every connection

- `foreign_keys = ON`
- `journal_mode = WAL`, so reads can continue while a write is in progress
- better-sqlite3's default busy timeout of 5000 ms

The database path comes from `EAF_DATABASE_PATH`. The default is `data/emergency-assistance.db`.

## 10. Design decisions and trade-offs

| Decision | Benefit | Cost |
|---|---|---|
| Calculate balances from requests | One source of truth. Balances cannot drift | A CHECK constraint cannot enforce the allocation, so a trigger is used as a backstop |
| One trigger only | Database-level overspending protection for approvals | Does not cover direct writes the application never makes (Section 6) |
| `STRICT` tables | Money columns accept integers only | Needs SQLite 3.37.0 or later. Task T1 records the bundled version |
| Composite tenant foreign keys | The database blocks references across nonprofits | Parent tables need an extra unique key |
| Payment foreign key that includes the amount | The payment always equals the request amount, without a trigger | The requests table needs an extra unique key |
| Random UUIDs as TEXT IDs | Hard to guess, and safe to create in several processes | Larger than integer IDs |
| ISO 8601 UTC timestamps as TEXT | Readable and sortable | SQLite has no date type |
| No deletes and no cascades | Financial records are kept | Corrections need a future feature |
