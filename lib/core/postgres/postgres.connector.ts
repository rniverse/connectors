// lib/core/postgres/postgres.connector.ts

import type { Result } from '@rniverse/utils/result';
import { Connector, type Links } from '@shared/link';
import { appName, setting } from '@shared/setting';
import { drizzle } from 'drizzle-orm/postgres-js';
import { client } from './postgres.helper';
import { PostgresListener } from './postgres.listener';
import type {
	PostgresConfig,
	PostgresDatabase,
	PostgresSchema,
} from './postgres.type';

// statement_timeout is a Postgres int: ms up to 2^31 − 1 (~24.8 days).
const MAX_STATEMENT_TIMEOUT_MS = 2_147_483_647;
// postgres.js waits up to `timeout` seconds on a setTimeout: keep it valid.
const MAX_CLOSE_TIMEOUT_S = Math.floor(MAX_STATEMENT_TIMEOUT_MS / 1000);

/**
 * One Postgres database: a postgres.js pool behind a drizzle db. Another
 * database = another connector. Extra connections: `listeners` (config).
 */
export class PostgresConnector<
	TSchema extends PostgresSchema = PostgresSchema,
> extends Connector<PostgresDatabase<TSchema>> {
	private readonly config: PostgresConfig<TSchema>;
	private readonly appName: string;
	private readonly closeTimeout: number;
	private readonly statementTimeout: number;

	constructor(config: PostgresConfig<TSchema>) {
		super(config);
		this.config = config;
		this.appName = appName({ value: config.appName, connector: config.name });
		this.closeTimeout = setting({
			value: config.closeTimeout,
			env: 'SQL_CLOSE_TIMEOUT_S',
			min: 0,
			max: MAX_CLOSE_TIMEOUT_S,
			fallback: 5,
		});
		this.statementTimeout = setting({
			value: config.statementTimeout,
			env: 'SQL_STATEMENT_TIMEOUT_MS',
			min: 0,
			max: MAX_STATEMENT_TIMEOUT_MS,
			integer: true,
			// Off unless asked for: a startup parameter breaks PgBouncer pools.
			fallback: 0,
		});
		for (const { channel, ...link } of config.listeners ?? []) {
			this.__adopt(
				new PostgresListener({
					...this.__child(link),
					database: this as PostgresConnector,
					channel,
				}),
			);
		}
	}

	get listeners(): Links<PostgresListener> {
		return this.__of({ kind: PostgresListener });
	}

	protected async __open(): Promise<PostgresDatabase<TSchema>> {
		const sql = client({
			config: this.config,
			appName: this.appName,
			statementTimeout: this.statementTimeout,
		});
		try {
			await sql`SELECT 1`;
		} catch (error) {
			await sql.end({ timeout: 0 }).catch(() => {});
			throw error;
		}
		const { schema } = this.config;
		return (
			schema ? drizzle(sql, { schema }) : drizzle(sql)
		) as PostgresDatabase<TSchema>;
	}

	protected async __shut(options: {
		instance: PostgresDatabase<TSchema>;
	}): Promise<void> {
		await options.instance.$client.end({ timeout: this.closeTimeout });
	}

	protected async __ping(options: {
		instance: PostgresDatabase<TSchema>;
	}): Promise<Result<unknown>> {
		await options.instance.$client`SELECT 1`;
		return { ok: true };
	}
}
