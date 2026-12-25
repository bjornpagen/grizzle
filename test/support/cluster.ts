/**
 * grizzle's PostgreSQL 19 test cluster for the toolchain's runner (test.config.ts): the checkout's family of
 * pg.config.ts, which the testing library settles and starts the first time a need reaches it, every database a case
 * clones under `gz_`, every owner session the owner's over verify-full TLS (or the member's socket), every superuser
 * session the bootstrap superuser's over the member's socket.
 */
import { pgOwnerSession, pgSuperuserSession } from "@bjornpagen/testing/pg-session"
import { DatabasePrefix, type PgCluster, pgClusterLayer } from "@bjornpagen/testing/resources"
import pgCluster from "#pg.config.ts"

declare module "@bjornpagen/testing/property" {
	interface RunnerServices {
		readonly cluster: PgCluster
	}
}

/** The runner layer every database need of a property clones through. */
export const grizzleCluster = pgClusterLayer({
	prefix: DatabasePrefix("gz_"),
	cluster: pgCluster,
	connect: pgOwnerSession("grizzle tests"),
	superuser: pgSuperuserSession("grizzle tests superuser")
})
