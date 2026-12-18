// lib/core/kafka/kafka.producer.ts

import type { Result } from '@rniverse/utils/result';
import { Link, type LinkInit } from '@shared/link';
import { Partitioners, type Producer, type ProducerConfig } from 'kafkajs';
import type { KafkaConnector } from './kafka.connector';

// A broker retry must not write a message twice, so producers are idempotent
// unless the caller says otherwise. kafkajs keeps ordering safe for an
// idempotent producer only with one request in flight. Retries stay bounded
// (kafkajs would retry an idempotent send forever): a send that exhausts
// them fails and its caller decides what to do.
const PRODUCER_DEFAULTS: Partial<ProducerConfig> = {
	idempotent: true,
	maxInFlightRequests: 1,
	retry: { retries: 8 },
};

/** The kafkajs producer config: our defaults, then the caller's settings. */
export function producerConfig(
	settings: Partial<ProducerConfig>,
): ProducerConfig {
	return {
		createPartitioner: Partitioners.DefaultPartitioner,
		...PRODUCER_DEFAULTS,
		...settings,
	};
}

/**
 * A kafkajs producer on its own connections. `ready` on kafkajs `CONNECT`,
 * `failed` on `DISCONNECT`; `ping()` reports that state (kafkajs has no
 * producer-level ping, and reconnects to brokers lazily on the next send).
 */
export class KafkaProducer extends Link<Producer> {
	private readonly cluster: KafkaConnector;
	private readonly settings: Partial<ProducerConfig>;

	constructor(
		init: LinkInit & {
			cluster: KafkaConnector;
			settings: Partial<ProducerConfig>;
		},
	) {
		super(init);
		this.cluster = init.cluster;
		this.settings = init.settings;
	}

	protected async __open(): Promise<Producer> {
		const epoch = this.__epoch();
		const producer = this.cluster
			.getInstance()
			.producer(producerConfig(this.settings));
		producer.on(producer.events.CONNECT, () =>
			this.__mark({ state: 'ready', epoch }),
		);
		producer.on(producer.events.DISCONNECT, () =>
			this.__mark({
				state: 'failed',
				epoch,
				error: new Error(`${this.label}: disconnected`),
			}),
		);
		await producer.connect();
		return producer;
	}

	protected async __shut(options: { instance: Producer }): Promise<void> {
		await options.instance.disconnect();
	}

	protected async __ping(): Promise<Result<unknown>> {
		return this.state === 'ready'
			? { ok: true }
			: { ok: false, error: new Error(`${this.label}: ${this.state}`) };
	}
}
