// @rniverse/connectors/kafka — loads only kafkajs. Redpanda speaks Kafka.
export { LinkError } from '@shared/errors';
export type * from '@shared/shared.type';
// kafkajs types a service needs for its handlers. Services take them from
// here and don't depend on `kafkajs` themselves. Add names as needed.
export type {
	EachBatchPayload,
	EachMessagePayload,
	KafkaMessage,
} from 'kafkajs';
export { KafkaConnector } from './kafka.connector';
export { KafkaConsumer } from './kafka.consumer';
export { KafkaProducer } from './kafka.producer';
export type * from './kafka.type';
