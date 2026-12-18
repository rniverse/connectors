// test/mongo/topology.test.ts — the cluster state rule, then the connector's
// live state through a TCP proxy the test can kill.

import { afterEach, describe, expect, test } from 'bun:test';
import { MongoConnector } from '@core/mongo';
import { reason, usable } from '@core/mongo/mongo.connector';
import { sleep } from '@rniverse/utils/generic';
import type { Socket, TCPSocketListener } from 'bun';

type Role = 'primary' | 'secondary' | 'unknown';

const SERVER_TYPE: Record<Role, string> = {
	primary: 'RSPrimary',
	secondary: 'RSSecondary',
	unknown: 'Unknown',
};

const cluster = (type: string, ...roles: Role[]) => ({
	type,
	servers: new Map(
		roles.map((role, i) => [
			`s${i}`,
			{
				type:
					type === 'Single' && role !== 'unknown'
						? 'Standalone'
						: SERVER_TYPE[role],
				isWritable: role === 'primary',
				isReadable: role !== 'unknown',
			},
		]),
	),
});

describe('mongo cluster state (usable)', () => {
	const primary = { mode: 'primary' };

	test('a primary with a secondary that missed a heartbeat is still usable', () => {
		expect(
			usable(
				cluster('ReplicaSetWithPrimary', 'primary', 'secondary', 'unknown'),
				primary,
			),
		).toBe(true);
	});

	test('readPreference primary: no primary means unusable', () => {
		expect(
			usable(cluster('ReplicaSetNoPrimary', 'secondary', 'unknown'), primary),
		).toBe(false);
	});

	test('a secondary read preference is served by a secondary alone — no flapping', () => {
		for (const mode of ['secondary', 'secondaryPreferred', 'nearest']) {
			expect(
				usable(cluster('ReplicaSetNoPrimary', 'secondary', 'unknown'), {
					mode,
				}),
			).toBe(true);
		}
		expect(
			usable(cluster('ReplicaSetNoPrimary', 'unknown', 'unknown'), {
				mode: 'secondary',
			}),
		).toBe(false);
	});

	test('readPreference secondary: a primary alone cannot serve it', () => {
		// ping() under `secondary` would fail here: usable must not say ready.
		expect(
			usable(cluster('ReplicaSetWithPrimary', 'primary', 'unknown'), {
				mode: 'secondary',
			}),
		).toBe(false);
		expect(
			usable(cluster('ReplicaSetWithPrimary', 'primary', 'secondary'), {
				mode: 'secondary',
			}),
		).toBe(true);
		// secondaryPreferred falls back to the primary: usable.
		expect(
			usable(cluster('ReplicaSetWithPrimary', 'primary', 'unknown'), {
				mode: 'secondaryPreferred',
			}),
		).toBe(true);
		// Through mongos the router picks the secondary: any readable mongos.
		expect(
			usable(
				{
					type: 'Sharded',
					servers: new Map([
						['m0', { type: 'Mongos', isWritable: true, isReadable: true }],
					]),
				},
				{ mode: 'secondary' },
			),
		).toBe(true);
	});

	test('the failure reason names every server that failed, not just the first', () => {
		type Server =
			Parameters<typeof reason>[0]['servers'] extends Map<string, infer S>
				? S
				: never;
		const down = (address: string, message: string): Server => ({
			type: 'Unknown',
			address,
			isWritable: false,
			isReadable: false,
			error: new Error(message),
		});
		const one = reason({
			type: 'ReplicaSetNoPrimary',
			servers: new Map<string, Server>([
				['a:1', down('a:1', 'connection refused')],
				['b:1', { type: 'RSSecondary', isWritable: false, isReadable: true }],
			]),
		});
		expect(one?.message).toBe('connection refused');
		const both = reason({
			type: 'ReplicaSetNoPrimary',
			servers: new Map<string, Server>([
				['a:1', down('a:1', 'connection refused')],
				['b:1', down('b:1', 'timed out')],
			]),
		});
		expect(both).toBeInstanceOf(AggregateError);
		expect(both?.message).toBe('a:1: connection refused; b:1: timed out');
		expect((both as AggregateError).errors).toHaveLength(2);
		expect(
			reason({
				type: 'Single',
				servers: new Map([['a:1', { isWritable: true, isReadable: true }]]),
			}),
		).toBeUndefined();
	});

	test('a direct connection to a secondary is usable; to a down server it is not', () => {
		expect(usable(cluster('Single', 'secondary'), primary)).toBe(true);
		expect(usable(cluster('Single', 'unknown'), primary)).toBe(false);
	});
});

// ── live: MongoConnector through a proxy that can drop every connection ──

const MONGO = new URL(
	process.env.MONGODB_TEST_URL || 'mongodb://localhost:57017',
);
const UPSTREAM = {
	hostname: MONGO.hostname,
	port: Number(MONGO.port || 27017),
};

type Pipe = { up: Socket<Pipe> | null; queued: Uint8Array[] };

/** A TCP proxy to the test Mongo. `stop()` drops every connection. */
class TcpProxy {
	private server: TCPSocketListener<Pipe> | null = null;
	private readonly sockets = new Set<Socket<Pipe>>();
	port = 0;

	start(): void {
		this.server = Bun.listen<Pipe>({
			hostname: '127.0.0.1',
			port: this.port,
			socket: {
				open: (client) => {
					client.data = { up: null, queued: [] };
					this.sockets.add(client);
					Bun.connect<Pipe>({
						...UPSTREAM,
						socket: {
							open: (up) => {
								up.data = { up: client, queued: [] };
								this.sockets.add(up);
								client.data.up = up;
								for (const chunk of client.data.queued) up.write(chunk);
								client.data.queued = [];
							},
							data: (_up, chunk) => {
								client.write(chunk);
							},
							close: () => {
								client.end();
							},
							error: () => {
								client.end();
							},
						},
					}).catch(() => {
						client.end();
					});
				},
				data: (client, chunk) => {
					if (client.data.up) client.data.up.write(chunk);
					else client.data.queued.push(new Uint8Array(chunk));
				},
				close: (client) => {
					client.data.up?.end();
				},
				error: (client) => {
					client.data.up?.end();
				},
			},
		});
		this.port = this.server.port;
	}

	stop(): void {
		this.server?.stop(true);
		this.server = null;
		for (const socket of this.sockets) socket.terminate();
		this.sockets.clear();
	}
}

async function until(check: () => boolean, ms = 10_000) {
	const started = Date.now();
	while (!check()) {
		if (Date.now() - started > ms) throw new Error('until: timed out');
		await sleep(25);
	}
}

describe('MongoConnector — live cluster state', () => {
	let proxy: TcpProxy | undefined;
	let connector: MongoConnector | undefined;

	afterEach(async () => {
		await connector?.close();
		proxy?.stop();
		connector = undefined;
		proxy = undefined;
	});

	test('the server going away → failed with its reason; back → recover, same client', async () => {
		proxy = new TcpProxy();
		proxy.start();
		connector = new MongoConnector({
			name: 'mongo-proxy',
			url: `mongodb://127.0.0.1:${proxy.port}/testdb?directConnection=true&heartbeatFrequencyMS=500`,
			appName: 'topology-test',
			options: { serverSelectionTimeoutMS: 1_000, connectTimeoutMS: 1_000 },
		});
		const events: string[] = [];
		let failure: unknown;
		connector.on('fail', {
			name: 'test',
			handler: ({ error }) => {
				events.push('fail');
				failure = error;
			},
		});
		connector.on('recover', {
			name: 'test',
			handler: () => {
				events.push('recover');
			},
		});
		await connector.connect();
		const client = connector.getInstance();
		expect(connector.state).toBe('ready');

		proxy.stop();
		await until(() => connector?.state === 'failed');
		expect(events).toEqual(['fail']);
		// The driver's own error (a network error here) — not just "no server".
		expect((failure as Error).cause).toBeInstanceOf(Error);

		proxy.start();
		await until(() => connector?.state === 'ready');
		expect(events).toEqual(['fail', 'recover']);
		expect(connector.getInstance()).toBe(client);
		expect((await connector.health()).ok).toBe(true);
	}, 30_000);
});
