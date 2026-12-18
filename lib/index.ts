// @rniverse/connectors — the shared link model only (Connector, Link,
// LinkError, health and settings). Each driver lives on its own subpath, so a
// service loads only the drivers it uses:
//   @rniverse/connectors/postgres, /drizzle, /redis, /mongo, /kafka
// The root used to re-export every driver, which loaded kafkajs, mongodb,
// ioredis and postgres.js for any import from the root.
export * from './shared';
