// test/shared/root.test.ts

import { describe, expect, test } from 'bun:test';
import * as root from '../../index';

describe('package root', () => {
	test('exports the link model', () => {
		expect(root.Connector).toBeDefined();
		expect(root.LinkError).toBeDefined();
	});

	test('does not pull in any driver: those live on their subpaths', () => {
		const names = Object.keys(root);
		for (const driver of ['Postgres', 'Kafka', 'Mongo', 'Redis']) {
			expect(names.filter((name) => name.startsWith(driver))).toEqual([]);
		}
	});
});
