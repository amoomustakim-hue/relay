-- RELAY Runtime schema. Everything here is an index/cache of chain state plus delivery
-- bookkeeping. The on-chain program is the only authority for permissions.

CREATE TABLE IF NOT EXISTS executions (
  id                      uuid PRIMARY KEY,
  idempotency_key         text NOT NULL UNIQUE,
  payload_hash            text NOT NULL,
  transaction             text NOT NULL,
  signature               text NOT NULL,
  recent_blockhash        text NOT NULL,
  last_valid_block_height bigint,
  status                  text NOT NULL CHECK (status IN ('received', 'submitted', 'confirmed', 'failed', 'expired')),
  landed                  boolean NOT NULL DEFAULT false,
  slot                    bigint,
  error_code              integer,
  error_name              text,
  error_message           text,
  execution_account       text,
  submit_attempts         integer NOT NULL DEFAULT 0,
  last_error              text,
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS executions_active_idx ON executions (created_at) WHERE status IN ('received', 'submitted');
CREATE INDEX IF NOT EXISTS executions_signature_idx ON executions (signature);

CREATE TABLE IF NOT EXISTS chain_transactions (
  signature         text PRIMARY KEY,
  slot              bigint NOT NULL,
  block_time        bigint,
  execution_account text,
  agent             text,
  instruction       text,
  success           boolean NOT NULL,
  error_code        integer,
  error_name        text,
  error_message     text,
  events            jsonb NOT NULL DEFAULT '[]'::jsonb,
  logs              jsonb NOT NULL DEFAULT '[]'::jsonb,
  indexed_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS chain_transactions_account_idx
  ON chain_transactions (execution_account, slot DESC, signature DESC);
CREATE INDEX IF NOT EXISTS chain_transactions_agent_idx ON chain_transactions (agent, slot DESC);

CREATE TABLE IF NOT EXISTS indexer_cursor (
  name       text PRIMARY KEY,
  value      text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS webhooks (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  url               text NOT NULL,
  secret            text NOT NULL,
  events            text[] NOT NULL DEFAULT ARRAY['*'],
  execution_account text,
  active            boolean NOT NULL DEFAULT true,
  created_at        timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS webhook_events (
  id                text PRIMARY KEY,
  type              text NOT NULL,
  execution_account text,
  payload           jsonb NOT NULL,
  created_at        timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  webhook_id       uuid NOT NULL REFERENCES webhooks(id) ON DELETE CASCADE,
  event_id         text NOT NULL REFERENCES webhook_events(id) ON DELETE CASCADE,
  attempt          integer NOT NULL DEFAULT 0,
  status           text NOT NULL CHECK (status IN ('pending', 'delivered', 'failed')),
  next_attempt_at  timestamptz NOT NULL DEFAULT now(),
  last_error       text,
  last_status_code integer,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (webhook_id, event_id)
);
CREATE INDEX IF NOT EXISTS webhook_deliveries_due_idx ON webhook_deliveries (next_attempt_at) WHERE status = 'pending';
