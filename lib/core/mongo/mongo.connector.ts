// lib/core/mongo/mongo.connector.ts

import type { Result } from '@rniverse/utils/result';
import { Connector } from '@shared/link';
import { appName } from '@shared/setting';
import { type Db, MongoClient, type MongoClientOptions } from 'mongodb';
import { options } from './mongo.helper';
import type { MongoConfig } from './mongo.type';

/** What `usable` reads of one server (a driver `ServerDescription`). */
type ServerView = {
	/** `RSPrimary`, `RSSecondary`, `Mongos`, `Unknown`, … */
	type?: string;
	address?: string;
	isWritable: boolean;
	isReadable: boolean;
	error?: unknown;
};

/** What `usable` reads of the cluster (a driver `TopologyDescription`). */
type ClusterView = { type: string; servers: Map<string, ServerView> };

/**
 * Whether the cluster can serve this connector the way it is configured —
 * the same servers `ping()` may select:
 *
 * - a direct connection (`Single`) — the one server is up, whatever its role
 *   (the driver reads from a secondary there, and so does `ping()`);
 * - `readPreference` primary (the default) — some server takes writes;
 * - `secondary` on a replica set — some secondary is up (a primary alone
 *   can't serve it);
 * - any other read preference — some server can serve reads, so a replica
 *   set without a primary does not flap between `failed` and `ready`.
 */
export function usable(
	description: ClusterView,
	options: { mode: string },
): boolean {
	const servers = [...description.servers.values()];
	if (description.type === 'Single') {
		return servers.some((server) => server.isReadable);
	}
	if (options.mode === 'primary') {
		return servers.some((server) => server.isWritable);
	}
	if (
		options.mode === 'secondary' &&
		description.type.startsWith('ReplicaSet')
	) {
		return servers.some((server) => server.type === 'RSSecondary');
	}
	return servers.some((server) => server.isReadable);
}

/**
 * Why the cluster isn't usable: every server error the driver kept — one
 * server's error as is, several as an `AggregateError`, each by address.
 */
export function reason(description: ClusterView): Error | undefined {
	const failures: { address: string; error: Error }[] = [];
	for (const [key, server] of description.servers) {
		if (server.error instanceof Error) {
			failures.push({ address: server.address ?? key, error: server.error });
		}
	}
	const [first] = failures;
	if (!first) return undefined;
	if (failures.length === 1) return first.error;
	return new AggregateError(
		failures.map(({ error }) => error),
		failures
			.map(({ address, error }) => `${address}: ${error.message}`)
			.join('; '),
	);
}

export class MongoConnector extends Connector<MongoClient> {
	private readonly url: string;
	private readonly database: string | undefined;
	private readonly settings: MongoClientOptions;

	constructor(config: MongoConfig) {
		super(config);
		this.url = config.url;
		this.database = config.database;
		this.settings = options({
			config,
			appName: appName({ value: config.appName, connector: config.name }),
		});
	}

	/** A database on the same pool. Default: `config.database`, else the URL's. */
	db(name?: string): Db {
		return this.getInstance().db(name ?? this.database);
	}

	protected async __open(): Promise<MongoClient> {
		const epoch = this.__epoch();
		const client = new MongoClient(this.url, this.settings);
		const mode = client.readPreference.mode;
		client.on('topologyDescriptionChanged', (event) => {
			const description = event.newDescription;
			if (usable(description, { mode })) {
				this.__mark({ state: 'ready', epoch });
				return;
			}
			const cause = reason(description);
			const what =
				mode === 'primary' && description.type !== 'Single'
					? 'no server can take writes'
					: `no server can serve readPreference ${mode}`;
			this.__mark({
				state: 'failed',
				epoch,
				error: new Error(
					`${this.label}: ${what}${cause ? ` — ${cause.message}` : ''}`,
					{ cause },
				),
			});
		});
		try {
			await client.connect();
			await this.__pingWith({ client });
		} catch (error) {
			await client.close().catch(() => {});
			throw error;
		}
		return client;
	}

	protected async __shut(options: { instance: MongoClient }): Promise<void> {
		await options.instance.close();
	}

	protected async __ping(options: {
		instance: MongoClient;
	}): Promise<Result<unknown>> {
		return {
			ok: true,
			data: await this.__pingWith({ client: options.instance }),
		};
	}

	/** `ping` under the client's read preference, so it agrees with `usable`. */
	private __pingWith(options: { client: MongoClient }) {
		const { client } = options;
		return client
			.db(this.database)
			.admin()
			.ping({ readPreference: client.readPreference });
	}
}
