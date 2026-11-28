# RELAY Runtime

`@relay-protocol/runtime` is the off-chain coordination service for RELAY. It relays agent-signed transactions, tracks them to a terminal state, indexes every RELAY Core transaction (including rejected ones), and sends signed webhooks.

## Trust model

**The runtime is never an authority for permissions. RELAY Core, the on-chain program, is.** (See `docs/architecture/ARCHITECTURE.md` §7–8.)

- The runtime holds **no keys**. It never signs, builds or modifies transactions. `POST /v1/executions` takes bytes that the agent has already signed, checks them, and forwards them.
- Every limit, allowlist, breaker and revocation is enforced on-chain. If the runtime is compromised, it can withhold, delay or reorder submissions, or serve wrong history. It **cannot move funds** or get around a policy.
- Studio and other clients must read security-relevant state (limits, status, balances) directly from chain. The runtime's index is a convenience view of history, and responses label it `source: "runtime-index"`.
- A rejected RELAY request reverts the whole transaction, so it leaves no account state, only a failed transaction with a custom error code. The indexer is what makes those attempts visible.

## Endpoints

OpenAPI is served at `GET /openapi.json`. Every route validates its input with JSON Schema. Errors look like `{ "error": "<code>", "message": "..." }`.

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/healthz` | none | Store ping, program id, cluster, indexer cursor and last error |
| POST | `/v1/executions` | none | Submit an agent-signed transaction (requires `Idempotency-Key` header) |
| GET | `/v1/executions/:id` | none | Execution status |
| GET | `/v1/accounts/:executionAccount/activity?limit&before` | none | Indexed RELAY txs for an Execution Account, newest first, **including on-chain rejections** |
| GET | `/v1/transactions/:signature` | none | One indexed transaction with decoded error, events and raw logs |
| POST | `/v1/webhooks` | bearer | Create a webhook. Body: `{url, events?: string[] = ["*"], execution_account?, secret?}`. The secret is returned only here. |
| GET | `/v1/webhooks` | bearer | List webhooks (without secrets) |
| GET | `/v1/webhooks/:id/deliveries` | bearer | Recent delivery attempts |
| DELETE | `/v1/webhooks/:id` | bearer | Delete a webhook and its pending deliveries |

Admin routes take `Authorization: Bearer $RELAY_RUNTIME_API_KEY`. If no key is configured, they are disabled and return `503`.

### `POST /v1/executions`

```http
POST /v1/executions
Idempotency-Key: 6f1c...            (1-255 visible ASCII chars)
Content-Type: application/json

{ "transaction": "<base64 signed tx>", "last_valid_block_height": 123456 }   // the second field is optional
```

The runtime validates the request before submitting it:

- **400** if the transaction doesn't deserialize (legacy and v0 are both accepted), or if a required signature is missing or fails ed25519 verification.
- **422** (`not_relay_transaction`) if it has no top-level instruction for the RELAY program.

**Idempotency** works per key:

- A new key returns **202** with the new execution.
- The same key with the same bytes returns the existing execution with **200** and doesn't resubmit.
- The same key with different bytes returns **409** (`idempotency_conflict`).

**Lifecycle:**

```
received ──send ok──▶ submitted ──confirmed/finalized, no err──▶ confirmed
   │                     │      ──landed with err──────────────▶ failed   (landed=true, decoded RELAY error)
   │                     └──blockhash expired & sig not found──▶ expired
   └──preflight simulation rejected─────────────────────────────▶ failed   (landed=false, decoded error)
```

- The first send runs preflight. A transport error leaves the execution `received`, and the background tracker retries the send.
- While the transaction is `submitted` and its blockhash is still valid, the tracker rebroadcasts the same bytes. It skips preflight on rebroadcasts. Rebroadcasting is idempotent because the signature doesn't change.
- **Expiry check.** If the client sends `last_valid_block_height`, the transaction is expired once `getBlockHeight("confirmed")` passes that value. Otherwise the tracker uses `isBlockhashValid`. In both cases the tracker checks the signature again before marking the execution `expired`, to close the race where it landed in between.
- When an execution reaches a terminal state, the runtime emits a webhook event: `execution.confirmed`, `execution.failed` or `execution.expired`.

**There is no exactly-once settlement.** The idempotency key only guarantees that the runtime *accepts* a given transaction once. `submitted` doesn't mean settled. Settlement means `confirmed` together with a decoded result. After `expired`, the client should rebuild the transaction with a fresh blockhash, re-sign it, and submit it under a **new** key. This is safe because RELAY Core consumes the agent's `nonce` on-chain: if the "expired" original somehow landed anyway, the retry fails with `InvalidNonce` and doesn't pay twice.

### Activity

```http
GET /v1/accounts/HkQ1uGitESghUvVePpWxcKwqLpEsr4WXoQpEcCXTiH7/activity?limit=25
```

```json
{
  "execution_account": "HkQ1…",
  "source": "runtime-index",
  "items": [
    {
      "signature": "3kpw…", "slot": 527229897, "block_time": 1795869466,
      "explorer_url": "https://explorer.solana.com/tx/3kpw…?cluster=devnet",
      "instruction": "execute_transfer", "agent": "9coW…",
      "success": false, "status": "rejected",
      "error": { "code": 6012, "name": "ExceedsPerTransactionLimit", "message": "Amount exceeds the per-transaction limit" },
      "events": []
    }
  ],
  "next_before": "3kpw…"
}
```

To get the next page, pass `next_before` as `before`. Rows are ordered by `(slot desc, signature desc)`.

## Indexer

1. Each poll (`INDEXER_POLL_MS`) calls `getSignaturesForAddress(programId, { until: cursor })` at `confirmed` and pages backwards. On a fresh store it backfills at most `INDEXER_BACKFILL_LIMIT` signatures.
2. It processes transactions oldest first. For each one it calls `getTransaction(sig, { maxSupportedTransactionVersion: 0 })` and decodes every top-level RELAY instruction with the IDL `BorshCoder`. Lookup-table accounts are resolved through `meta.loadedAddresses`. From the instruction it works out:
   - the instruction name;
   - the `execution_account`, taken from the instruction accounts, or from the events if the instruction doesn't list it;
   - the `agent`, taken from the events, then the `agent` account, then the `agent` argument.
3. **Success or failure.** A failed transaction gets `decodeRelayError` from the SDK, which gives RELAY codes 6000+ and Anchor constraint codes. A successful transaction gets its events parsed with Anchor's `EventParser`. Failed transactions are always stored with `events: []`: their `Program data:` lines describe effects that were reverted.
4. **Storage.** The transaction row and its webhook events go into the store in one write that is **idempotent on signature**. The cursor moves forward after each transaction. If the RPC can't return a transaction yet, the indexer stops that pass without moving the cursor and retries on the next poll.

These are the webhook event types:

| Source | Event types |
|---|---|
| Program events | `transfer.executed`, `breaker.tripped`, `breaker.configured`, `request.created`, `request.resolved`, `agent.revoked`, `agent.authorized`, `agent.updated`, `policy.configured`, `allowlist.changed`, `asset.registered`, `vault.deposited`, `vault.withdrawn`, `account.created`, `account.suspended`, `account.reactivated`, `account.guardian_updated`, `account.ownership_proposed`, `account.ownership_transferred`, `record.closed` |
| Rejected transactions | `transfer.rejected` (`execute_transfer`), `request.rejected` (`request_transfer`), `transaction.failed` (any other instruction) |
| Execution tracker | `execution.confirmed`, `execution.failed`, `execution.expired` |

## Webhooks

Each delivery is a `POST` with this JSON body:

```json
{ "id": "<event id>", "type": "transfer.rejected", "created_at": "…", "data": { "signature": "…", "slot": 1, "execution_account": "…", "agent": "…", "instruction": "execute_transfer", "explorer_url": "…", "success": false, "error": { "code": 6012, "name": "…", "message": "…" } } }
```

It carries these headers:

- `X-Relay-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256(secret, "<t>.<raw body>")>`
- `X-Relay-Event-Id`, `X-Relay-Event-Type`, `X-Relay-Delivery-Id`, `X-Relay-Delivery-Attempt`

To verify a delivery, recompute the HMAC over the **raw** body, compare it in constant time, and reject timestamps older than a few minutes. `verifyWebhookSignature()` in `src/webhooks.ts` is a reference implementation.

**Delivery is at least once.** Any non-2xx response, network error or timeout (`WEBHOOK_TIMEOUT_MS`) is retried with exponential backoff: `WEBHOOK_BACKOFF_BASE_MS × 2^(attempt-1)`, capped at `WEBHOOK_BACKOFF_MAX_MS`. After `WEBHOOK_MAX_ATTEMPTS` attempts the delivery is marked `failed`. Event ids are deterministic (`<signature>:<n>`, `<signature>:rejected`, `execution:<id>:<status>`), so receivers **must de-duplicate on `X-Relay-Event-Id`**. Delivery order is not guaranteed.

Deliveries are claimed with a lease (`FOR UPDATE SKIP LOCKED` on Postgres), so several replicas can share the queue. Webhook secrets are stored in plaintext because they are needed to compute the HMAC. Protect the database accordingly.

## Storage

The `Store` interface (`src/store/store.ts`) has two implementations:

- **`PostgresStore`.** Production store. SQL migrations live in `migrations/*.sql`. They are applied by `pnpm migrate` and also on startup, each once, under an advisory lock. Tables:
  - `executions`
  - `chain_transactions`
  - `indexer_cursor`
  - `webhooks`
  - `webhook_events`
  - `webhook_deliveries`
  - `schema_migrations`
- **`MemoryStore`.** For tests and quick local runs. Nothing is persisted.

## Running locally

```bash
pnpm install
pnpm --filter @relay-protocol/sdk build
pnpm --filter @relay-protocol/runtime build

# Memory store, Devnet, read-only indexing of RELAY Core:
cd runtime
STORE=memory PORT=8787 node dist/src/server.js
curl localhost:8787/healthz
curl "localhost:8787/v1/accounts/HkQ1uGitESghUvVePpWxcKwqLpEsr4WXoQpEcCXTiH7/activity"

# Postgres (docker compose brings up postgres:16 + the runtime):
docker compose up --build
```

All settings are listed in `.env.example`. The public Devnet RPC rate-limits heavily (`429`), so use a dedicated RPC URL for anything beyond a demo.

## Tests

```bash
pnpm --filter @relay-protocol/runtime test                        # MemoryStore, Fastify inject, mocked RPC
RELAY_NETWORK_TESTS=1 node --test runtime/dist/test/network.test.js # read-only: indexes real Devnet signatures
DATABASE_URL=postgres://… node --test runtime/dist/test/postgres.test.js   # PostgresStore (CI uses postgres:16)
```

## Known limitations

- Only **top-level** RELAY instructions are indexed. A RELAY call made through CPI from another program is skipped.
- A failed `renounce_agent` has no `execution_account` in its accounts or events, so it is stored with `execution_account = null` and doesn't appear in account activity.
- The indexer reads at `confirmed`. A transaction that is later rolled back would stay in the index.
- There is no rate limiting or auth on public routes. Put the runtime behind a gateway.
- Webhook URLs are not checked for SSRF. Only admins can register them.
