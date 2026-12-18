import type { ConnectorOptions, LinkEventMap, LinkOptions } from '../../shared/shared.type.js';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type { Sql } from 'postgres';
/** A drizzle schema: `{ users, posts, ... }` from your schema file. */
export type PostgresSchema = Record<string, unknown>;
/**
 * postgres.js takes a URL, fields, or both — `postgres(url, options)`, fields
 * overriding the URL's parts. Passed through as given, never parsed. `url` or
 * `host` is required.
 */
export type PostgresConfig<TSchema extends PostgresSchema = PostgresSchema> = ConnectorOptions & {
    url?: string;
    host?: string;
    port?: number;
    database?: string;
    user?: string;
    password?: string;
    /** Pool settings, in seconds (as postgres.js). */
    pool?: {
        /** Default 20. */
        max?: number;
        /** Default 30. */
        idleTimeout?: number;
        /** Default 30. */
        connectionTimeout?: number;
        /** Default 3600. */
        maxLifetime?: number;
    };
    /** Prepared statements. Default true. */
    prepare?: boolean;
    /** Drizzle schema — enables relational queries (`db.query.users.findMany`). */
    schema?: TSchema;
    /** `application_name`. Required: this, else the `INSTANCE_NAME` env var. */
    appName?: string;
    /**
     * Milliseconds one statement may run before the server cancels it
     * (`statement_timeout`, sent as a startup parameter on every pool
     * connection, listeners included). Env `SQL_STATEMENT_TIMEOUT_MS`.
     *
     * Default `0` = **not sent**: the server's default applies — the role's
     * or database's `statement_timeout` if one is set (`ALTER ROLE … SET`),
     * else none. `0` does not force "no limit" over such a default; for
     * that pass `connection: { statement_timeout: '0' }` (a string:
     * postgres.js drops falsy values). At most 2147483647; fractions round
     * down. A `statement_timeout` in `connection` wins over both.
     *
     * PgBouncer rejects startup parameters it doesn't know ("unsupported
     * startup parameter"), so with a PgBouncer pool (e.g. Aiven's) leave
     * this off and set the timeout on the role or database instead — or
     * list `statement_timeout` in PgBouncer's `ignore_startup_parameters`,
     * which accepts the connection but drops the setting.
     */
    statementTimeout?: number;
    /** Seconds `close()` waits for in-flight queries. Env `SQL_CLOSE_TIMEOUT_S`, default 5. */
    closeTimeout?: number;
    /** Raw server settings (GUCs); `application_name` comes from `appName`. */
    connection?: Record<string, string | number | boolean>;
    /** LISTENs, each on its own connection — connected once this is ready. */
    listeners?: PostgresListenerOptions[];
};
/** The drizzle database a Postgres connector hands out, with its postgres.js client. */
export type PostgresDatabase<TSchema extends PostgresSchema = PostgresSchema> = PostgresJsDatabase<TSchema> & {
    $client: Sql;
};
/** A LISTEN on one channel, over its own connection. Messages: its `message` event. */
export type PostgresListenerOptions = LinkOptions & {
    channel: string;
};
/** A NOTIFY payload — parsed JSON when it parses, else the raw string. */
export type PostgresListenerEvents = LinkEventMap & {
    message: unknown;
};
//# sourceMappingURL=postgres.type.d.ts.map