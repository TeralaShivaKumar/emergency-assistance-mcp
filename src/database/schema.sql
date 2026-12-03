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
