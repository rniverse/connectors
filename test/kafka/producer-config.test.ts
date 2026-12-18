// test/kafka/producer-config.test.ts — no broker needed.

import { describe, expect, spyOn, test } from 'bun:test';
import { producerConfig } from '@core/kafka/kafka.producer';
import { log } from '@rniverse/utils/logger';

describe('producerConfig', () => {
	test('producers are idempotent with one request in flight by default', () => {
		const config = producerConfig({});
		expect(config.idempotent).toBe(true);
		expect(config.maxInFlightRequests).toBe(1);
	});

	test("retries are bounded by default — at kafkajs's plain-producer 5, not 8", () => {
		const retries = producerConfig({}).retry?.retries ?? Infinity;
		expect(Number.isFinite(retries)).toBe(true);
		expect(retries).toBeLessThanOrEqual(5);
	});

	test('the caller can still opt out', () => {
		const config = producerConfig({
			idempotent: false,
			maxInFlightRequests: 5,
		});
		expect(config.idempotent).toBe(false);
		expect(config.maxInFlightRequests).toBe(5);
	});

	test('a setting left undefined keeps the default instead of turning it off', () => {
		const config = producerConfig({
			idempotent: undefined,
			maxInFlightRequests: undefined,
		});
		expect(config.idempotent).toBe(true);
		expect(config.maxInFlightRequests).toBe(1);
	});

	test('idempotent with more than one request in flight is logged', () => {
		const warn = spyOn(log, 'warn').mockImplementation(() => {});
		try {
			producerConfig({ maxInFlightRequests: 5 });
			expect(warn).toHaveBeenCalledTimes(1);
			producerConfig({ idempotent: false, maxInFlightRequests: 5 });
			producerConfig({});
			expect(warn).toHaveBeenCalledTimes(1);
		} finally {
			warn.mockRestore();
		}
	});
});
