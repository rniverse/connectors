# Changelog

## 0.1.0

Behaviour changes — read before upgrading from 0.0.1.

### Breaking

- **The package root exports the shared link model only** (`Connector`,
  `Link`, `Links`, `LinkError`, `HealthCheck` and the shared types — the same
  as `@rniverse/connectors/shared`). Drivers live on their subpaths only:
  `/postgres`, `/drizzle`, `/drizzle/pg-core`, `/redis`, `/mongo`, `/kafka`.
  An `import { PostgresConnector } from '@rniverse/connectors'` must move to
  `'@rniverse/connectors/postgres'` (and so on). The root no longer loads
  kafkajs, mongodb, valkey-glide and postgres.js.
- **Kafka producers are idempotent by default** (`idempotent: true`,
  `maxInFlightRequests: 1`, `retry: { retries: 5 }`). With it, kafkajs
  rejects `send({ acks: 0 | 1 })` with `KafkaJSNonRetriableError`: keep the
  default `acks: -1`, or pass `idempotent: false` on that producer. Retries
  are bounded on purpose (a send can't hang for as long as the cluster is
  down), so kafkajs logs "Limiting retries for the idempotent producer may
  invalidate EoS guarantees" once per producer: a send that runs out of
  retries rejects, and resending it can write the message twice. Pass
  `retry: { retries: Number.MAX_SAFE_INTEGER }` for kafkajs's unbounded
  retries. An idempotent producer with more than one request in flight is
  logged as a warning, and a producer setting given as `undefined` now keeps
  the default instead of overriding it.
- **`close()` refuses to come back while it runs.** `health()` fails
  `NOT_READY` without connecting, `connect()` rejects `NOT_READY`
  (`closing`), a health check already in flight can't reopen the link, and an
  extra can't open while its connector is closing. Previously a `/health`
  probe during shutdown opened a new pool that outlived `close()` (state
  `closed`, yet `getInstance()` returned a live client). `connect()` after
  `close()` has resolved still reopens. Concurrent `close()` calls share one.

### Changed

- **Postgres `statement_timeout` is opt-in**: `statementTimeout` / env
  `SQL_STATEMENT_TIMEOUT_MS`, default off. `0` means not sent — the role's or
  database's default applies. It is a startup parameter, which PgBouncer
  rejects; see the README before turning it on behind a pool. Values are
  capped at 2147483647 ms.
- **Every driver's shutdown is bounded**: `close: { timeout }` on a connector
  (env `CLOSE_TIMEOUT_MS`, default 10000 ms, `0` / `Infinity` = no limit),
  inherited by its extras. Past it the link is `closed`, the error is logged
  and the driver finishes in the background — a kafkajs consumer stuck in
  `eachMessage` no longer hangs shutdown forever. Extras now close together.
- **Mongo state follows the cluster, not single heartbeats**: with the
  default read preference, `failed` while no server takes writes; with a
  secondary-friendly read preference, while no server can serve reads; on a
  direct connection, while that server is down. The `fail` error names the
  driver's own server error (auth, TLS, DNS…) in its message and `cause`.
  `ping()` runs under the client's read preference.
- **`setting()` bounds** (every numeric option and env var): explicit numbers
  are used as given (no `parseInt` round trip — `1e21` stayed `1`, `2.9`
  became `2`, `Infinity` became the default); env values must be plain
  numbers (`30s` is ignored with a warning, not read as `30`); values above a
  setting's maximum are clamped with a warning (a `HEALTH_TIMEOUT_MS` past
  2^31 − 1 used to fail every health check). `Infinity` means "no limit" for
  `health.timeout` and `close.timeout` and "manual trial only" for
  `health.cooldown`.
- A manual `breaker.open()` logs "circuit open — opened manually" instead of
  "after 0 failed health checks".
- An extra's `health()` no longer opens its driver while its connector is
  not ready.

### Known

- kafkajs 2.2.4 logs a `TimeoutNegativeWarning` on connect. Harmless; it
  needs a kafkajs update.
