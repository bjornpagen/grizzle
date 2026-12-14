import type { RowDecoder } from "#compiler/plan/common.ts"
import type { ServableRows } from "#compiler/plan/read.ts"

/**
 * The read forms a login's workload compiles to, once per role, ahead of `grizzle generate` serving them
 * (served/project.ts): a query's rows as its served read is projected from them and its decoder, and a paged member's
 * page as its served page is projected from it beside them (engine program/served.ts ServableRows, ServablePage), the
 * compile's static outputs alone. Nothing of them runs: the served file they are projected into is loaded once, its
 * decoders bound to its programs' layouts there (served/load.ts), at compile to check the file and in a layer to run it.
 *
 * A query compiled once for a role for its rows: its query value, its decoder, read once the query compiled, since a
 * JavaScript caller's value may be no query, and its rows as its served read is projected from them. The compile makes one for each query, ordered query and
 * key of the login's workloads that does not page, for every role it runs on.
 */
export interface RowsForm<A> {
	readonly query: unknown
	readonly decoder: () => RowDecoder<A>
	readonly rows: ServableRows
}
