// @rniverse/connectors/postgres — loads only drizzle-orm + postgres.
export { LinkError } from '../../shared/errors.js';
// The driver and drizzle's postgres-js adapter, for code that needs them
// outside a connector (e.g. a migration script). Services take them from here
// and don't depend on `postgres` / `drizzle-orm` themselves.
export { drizzle } from 'drizzle-orm/postgres-js';
export { migrate } from 'drizzle-orm/postgres-js/migrator';
export { default as postgres } from 'postgres';
export { PostgresConnector } from './postgres.connector.js';
export { PostgresListener } from './postgres.listener.js';
//# sourceMappingURL=index.js.map