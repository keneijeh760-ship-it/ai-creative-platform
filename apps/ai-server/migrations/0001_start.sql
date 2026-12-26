-- Times are milliseconds since 1970, money is whole nano-dollars or the smallest unit of the currency.
CREATE TABLE licences (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  key_version INTEGER NOT NULL DEFAULT 1,
  disabled INTEGER NOT NULL DEFAULT 0,
  source TEXT NOT NULL,
  customer_code TEXT,
  period_start INTEGER NOT NULL,
  paid_until INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX licences_customer ON licences (customer_code);

CREATE TABLE checkouts (
  reference TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  claim_hash TEXT NOT NULL,
  amount INTEGER NOT NULL,
  currency TEXT NOT NULL,
  licence_id TEXT,
  created_at INTEGER NOT NULL
);

-- One row for each Paystack transaction, so one payment can never count twice.
CREATE TABLE payments (
  reference TEXT PRIMARY KEY,
  licence_id TEXT,
  amount INTEGER NOT NULL,
  currency TEXT NOT NULL,
  granted_ms INTEGER NOT NULL,
  paid_at INTEGER NOT NULL,
  refunded_at INTEGER
);
CREATE INDEX payments_licence ON payments (licence_id);

CREATE TABLE subscriptions (
  code TEXT PRIMARY KEY,
  customer_code TEXT,
  licence_id TEXT,
  status TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX subscriptions_licence ON subscriptions (licence_id);

-- The hash of each webhook body. The body itself is not kept.
CREATE TABLE webhook_events (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  reference TEXT,
  outcome TEXT NOT NULL,
  received_at INTEGER NOT NULL
);

CREATE TABLE calls (
  id TEXT PRIMARY KEY,
  nonce TEXT NOT NULL,
  licence_id TEXT NOT NULL,
  model TEXT NOT NULL,
  state TEXT NOT NULL,
  nano INTEGER NOT NULL,
  scopes TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  input_tokens INTEGER,
  output_tokens INTEGER,
  created_at INTEGER NOT NULL,
  -- The answer, encrypted with the user's own key, for a few minutes, so a dropped connection does not cost twice.
  reply TEXT
);
CREATE INDEX calls_created ON calls (created_at);

-- Running totals, so checking a limit reads a few rows and not every call.
CREATE TABLE spend (
  scope TEXT NOT NULL,
  period TEXT NOT NULL,
  nano INTEGER NOT NULL,
  calls INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (scope, period)
) WITHOUT ROWID;

CREATE TABLE settings (
  name TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE mails (
  id TEXT PRIMARY KEY,
  licence_id TEXT NOT NULL,
  state TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
