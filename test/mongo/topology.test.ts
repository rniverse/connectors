// test/mongo/topology.test.ts — no server needed.

import { describe, expect, test } from 'bun:test';
import { writable } from '@core/mongo/mongo.connector';

const cluster = (...flags: boolean[]) => ({
	servers: new Map(flags.map((isWritable, i) => [`s${i}`, { isWritable }])),
});

describe('mongo cluster state', () => {
	test('a primary with a secondary that missed a heartbeat is still usable', () => {
		expect(writable(cluster(true, false, false))).toBe(true);
	});

	test('no primary means the cluster cannot take writes', () => {
		expect(writable(cluster(false, false))).toBe(false);
	});
});
