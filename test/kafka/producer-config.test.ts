// test/kafka/producer-config.test.ts — no broker needed.

import { describe, expect, test } from 'bun:test';
import { producerConfig } from '@core/kafka/kafka.producer';

describe('producerConfig', () => {
	test('producers are idempotent with one request in flight by default', () => {
		const config = producerConfig({});
		expect(config.idempotent).toBe(true);
		expect(config.maxInFlightRequests).toBe(1);
	});

	test('retries are bounded by default', () => {
		const retries = producerConfig({}).retry?.retries ?? Infinity;
		expect(Number.isFinite(retries)).toBe(true);
	});

	test('the caller can still opt out', () => {
		const config = producerConfig({
			idempotent: false,
			maxInFlightRequests: 5,
		});
		expect(config.idempotent).toBe(false);
		expect(config.maxInFlightRequests).toBe(5);
	});
});
