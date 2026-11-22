// @rniverse/connectors/postgres — loads only drizzle-orm + postgres.
export { LinkError } from '@shared/errors';
export type * from '@shared/shared.type';
// The driver and drizzle's postgres-js adapter, for code that needs them
// outside a connector (e.g. a migration script). Services take them from here
// and don't depend on `postgres` / `drizzle-orm` themselves.
export { drizzle } from 'drizzle-orm/postgres-js';
export { migrate } from 'drizzle-orm/postgres-js/migrator';
export { default as postgres } from 'postgres';
export { PostgresConnector } from './postgres.connector';
export { PostgresListener } from './postgres.listener';
export type * from './postgres.type';
