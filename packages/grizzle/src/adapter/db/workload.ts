import type { RowsForm } from "#adapter/reader/reader.ts"
import type { ReadCalled, ServableVariants } from "#compiler/plan/change.ts"
import type { InstalledSource } from "#compiler/plan/common.ts"
import type { ServablePage } from "#compiler/plan/read.ts"
import type { MemberForm } from "#compiler/plan/serve.ts"

/**
 * A read of a role's workload compiled once for the role: its rows form, read called as its Description says (engine
 * program/workload/value.ts readCalled), one statement READ COMMITTED READ ONLY: live, or answered at its call's instant
 * alone, as an answered(...) or a clocked member is.
 */
export interface CalledRead {
	readonly called: ReadCalled
	readonly form: RowsForm<unknown>
}

/**
 * One program of a login's workloads as the login's workload plan compiled it for one role (served/forms.ts MemberForm):
 * a query or ordered query, read for its rows, its parameters a clocked member binds bound to the database's clock; an
 * ordered query that pages (paged), with its page; a key, whose lookup query reads by the key's values; or a ChangeSet,
 * compiled for each set of its fill contexts that may hold a fact, since a write into a query entry compiles for the
 * contexts the Db's claims hold (write/frontend/entry.ts).
 */
export type WorkloadForm = MemberForm<{
	readonly read: CalledRead
	readonly page: ServablePage
	readonly variants: ServableVariants<InstalledSource>
}>
