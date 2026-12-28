CREATE TABLE IF NOT EXISTS transactions (
    id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    kind            text NOT NULL CHECK (kind IN ('expense', 'income')),
    amount          numeric(12, 2) NOT NULL CHECK (amount > 0),
    description     text NOT NULL CHECK (description <> ''),
    occurred_on     date NOT NULL,
    -- The Keycloak user id. The name is copied so the list needs no lookup.
    created_by      text NOT NULL,
    created_by_name text NOT NULL,
    created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS transactions_occurred_on_idx ON transactions (occurred_on);

-- The layout connect-pg-simple expects.
CREATE TABLE IF NOT EXISTS session (
    sid    varchar PRIMARY KEY,
    sess   json NOT NULL,
    expire timestamp(6) NOT NULL
);

CREATE INDEX IF NOT EXISTS session_expire_idx ON session (expire);
