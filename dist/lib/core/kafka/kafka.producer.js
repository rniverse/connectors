// lib/core/kafka/kafka.producer.ts
import { log } from '@rniverse/utils/logger';
import { Link } from '../../shared/link.js';
import { Partitioners } from 'kafkajs';
// A broker retry must not write a message twice, so producers are idempotent
// unless the caller says otherwise (`idempotent: false`). That has two
// constraints, both kafkajs's:
// - every send must use `acks: -1` (the default): `acks: 0` or `1` rejects
//   with KafkaJSNonRetriableError;
// - ordering is only safe with one request in flight, hence
//   `maxInFlightRequests: 1` (a bigger value is logged as a warning).
//
// Retries are bounded on purpose. kafkajs would retry an idempotent send
// forever (MAX_SAFE_INTEGER), which can hang a caller for as long as the
// cluster is down; 5 (kafkajs's own default for a plain producer) caps the
// backoff at about 10 s on top of each request's `requestTimeout`. The price:
// kafkajs warns at every producer creation that "limiting retries for the
// idempotent producer may invalidate EoS guarantees" — a send that runs out
// of retries rejects, and if the caller then sends again the message can be
// written twice. Pass `retry: { retries: Number.MAX_SAFE_INTEGER }` for
// kafkajs's unbounded behaviour (no warning), or `idempotent: false`.
const PRODUCER_DEFAULTS = {
    idempotent: true,
    maxInFlightRequests: 1,
    retry: { retries: 5 },
};
/**
 * The kafkajs producer config: our defaults, then the caller's settings. A
 * setting the caller left `undefined` keeps our default — it doesn't turn
 * idempotence (or anything else) off.
 */
export function producerConfig(settings) {
    const given = Object.fromEntries(Object.entries(settings).filter(([, value]) => value !== undefined));
    const config = {
        createPartitioner: Partitioners.DefaultPartitioner,
        ...PRODUCER_DEFAULTS,
        ...given,
    };
    const inFlight = config.maxInFlightRequests ?? Number.POSITIVE_INFINITY;
    if (config.idempotent && (inFlight === 0 || inFlight > 1)) {
        log.warn({ maxInFlightRequests: config.maxInFlightRequests }, 'kafka producer: idempotent with more than one request in flight — messages may be reordered on a retry');
    }
    return config;
}
/**
 * A kafkajs producer on its own connections. `ready` on kafkajs `CONNECT`,
 * `failed` on `DISCONNECT`; `ping()` reports that state (kafkajs has no
 * producer-level ping, and reconnects to brokers lazily on the next send).
 */
export class KafkaProducer extends Link {
    cluster;
    settings;
    constructor(init) {
        super(init);
        this.cluster = init.cluster;
        this.settings = init.settings;
    }
    async __open() {
        const epoch = this.__epoch();
        const producer = this.cluster
            .getInstance()
            .producer(producerConfig(this.settings));
        producer.on(producer.events.CONNECT, () => this.__mark({ state: 'ready', epoch }));
        producer.on(producer.events.DISCONNECT, () => this.__mark({
            state: 'failed',
            epoch,
            error: new Error(`${this.label}: disconnected`),
        }));
        await producer.connect();
        return producer;
    }
    async __shut(options) {
        await options.instance.disconnect();
    }
    async __ping() {
        return this.state === 'ready'
            ? { ok: true }
            : { ok: false, error: new Error(`${this.label}: ${this.state}`) };
    }
}
//# sourceMappingURL=kafka.producer.js.map