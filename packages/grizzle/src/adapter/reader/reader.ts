import type { RowDecoder } from "#compiler/plan/common.ts"
import type { CompiledTemplate, PageTemplate } from "#compiler/plan/read.ts"

/**
 * The read forms a login's workload compiles to, once per role, ahead of `grizzle generate` serving them
 * (served/project.ts): a query's template and its decoder, and a paged member's page template beside them, the
 * compile's static outputs alone. Nothing of them runs: the served file they are projected into is loaded once, its
 * decoders bound to its programs' layouts there (served/load.ts), at compile to check the file and in a layer to run it.
 *
 * A query compiled once for a role for its rows: its query value, its decoder, read once the query compiled, since a
 * JavaScript caller's value may be no query, and its template. The compile makes one for each query, ordered query and
 * key of the login's workloads that does not page, for every role it runs on.
 */
export interface RowsForm<A> {
	readonly query: unknown
	readonly decoder: () => RowDecoder<A>
	readonly compiled: CompiledTemplate
}

/** An ordered query's page compiled once for a role: the query template compiled for a page, and its page template. */
export interface CompiledPage {
	readonly compiled: CompiledTemplate
	readonly template: PageTemplate
}

/** A paged member's ordered query compiled once for a role: its rows form and its page template. */
export interface ReadForm<A> extends RowsForm<A> {
	readonly page: CompiledPage
}
