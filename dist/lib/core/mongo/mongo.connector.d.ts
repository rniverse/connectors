import type { Result } from '@rniverse/utils/result';
import { Connector } from '../../shared/link.js';
import { type Db, MongoClient } from 'mongodb';
import type { MongoConfig } from './mongo.type.js';
/** What `usable` reads of one server (a driver `ServerDescription`). */
type ServerView = {
    /** `RSPrimary`, `RSSecondary`, `Mongos`, `Unknown`, … */
    type?: string;
    address?: string;
    isWritable: boolean;
    isReadable: boolean;
    error?: unknown;
};
/** What `usable` reads of the cluster (a driver `TopologyDescription`). */
type ClusterView = {
    type: string;
    servers: Map<string, ServerView>;
};
/**
 * Whether the cluster can serve this connector the way it is configured —
 * the same servers `ping()` may select:
 *
 * - a direct connection (`Single`) — the one server is up, whatever its role
 *   (the driver reads from a secondary there, and so does `ping()`);
 * - `readPreference` primary (the default) — some server takes writes;
 * - `secondary` on a replica set — some secondary is up (a primary alone
 *   can't serve it);
 * - any other read preference — some server can serve reads, so a replica
 *   set without a primary does not flap between `failed` and `ready`.
 */
export declare function usable(description: ClusterView, options: {
    mode: string;
}): boolean;
/**
 * Why the cluster isn't usable: every server error the driver kept — one
 * server's error as is, several as an `AggregateError`, each by address.
 */
export declare function reason(description: ClusterView): Error | undefined;
export declare class MongoConnector extends Connector<MongoClient> {
    private readonly url;
    private readonly database;
    private readonly settings;
    constructor(config: MongoConfig);
    /** A database on the same pool. Default: `config.database`, else the URL's. */
    db(name?: string): Db;
    protected __open(): Promise<MongoClient>;
    protected __shut(options: {
        instance: MongoClient;
    }): Promise<void>;
    protected __ping(options: {
        instance: MongoClient;
    }): Promise<Result<unknown>>;
    /** `ping` under the client's read preference, so it agrees with `usable`. */
    private __pingWith;
}
export {};
//# sourceMappingURL=mongo.connector.d.ts.map