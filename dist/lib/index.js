// @rniverse/connectors — the shared link model only: Connector, Link, Links,
// LinkError, HealthCheck and the shared types (the same as /shared). Each
// driver lives on its own subpath, so a service loads only the drivers it uses:
//   @rniverse/connectors/postgres, /drizzle, /redis, /mongo, /kafka
// The root used to re-export every driver, which loaded kafkajs, mongodb,
// valkey-glide and postgres.js for any import from the root.
export * from './shared/index.js';
//# sourceMappingURL=index.js.map