// lib/core/mongo/mongo.connector.ts

import type { Result } from '@rniverse/utils/result';
import { Connector } from '@shared/link';
import { appName } from '@shared/setting';
import { type Db, MongoClient, type MongoClientOptions } from 'mongodb';
import { options } from './mongo.helper';
import type { MongoConfig } from './mongo.type';

/** What `usable` reads of one server (a driver `ServerDescription`). */
type ServerView = {
	isWritable: boolean;
	isReadable: boolean;
	error?: unknown;
};

/** What `usable` reads of the cluster (a driver `TopologyDescription`). */
type ClusterView = { type: string; servers: Map<string, ServerView> };

/**
 * Whether the cluster can serve this connector the way it is configured:
 *
 * - a direct connection (`Single`) — the one server is up, whatever its role
 *   (the driver reads from a secondary there, and so does `ping()`);
 * - `readPreference` primary (the default) — some server takes writes;
 * - any other read preference — some server can serve reads, so a replica
 *   set without a primary does not flap between `failed` and `ready`.
 */
export function usable(
	description: ClusterView,
	options: { mode: string },
): boolean {
	const servers = [...description.servers.values()];
	if (description.type !== 'Single' && options.mode === 'primary') {
		return servers.some((server) => server.isWritable);
	}
	return servers.some((server) => server.isReadable);
}

/** Why the cluster isn't usable: the first server error the driver kept. */
function reason(description: ClusterView): Error | undefined {
	for (const server of description.servers.values()) {
		if (server.error instanceof Error) return server.error;
	}
	return undefined;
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
					: `no server can serve reads (readPreference ${mode})`;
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
