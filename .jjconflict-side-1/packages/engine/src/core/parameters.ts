/**
 * A statement's parameters by name, in their order $1 to $n, which its text and its every caller read alike, and the
 * parameters of the one statement the runtime binds of the ledger's, a Db transaction's prologue entry, whose text the
 * served file carries alone (served/forms.ts ServedPrologue `enter`). This module loads nothing of the compiler, so
 * the runtime binds that text by the names the ledger numbers it by (plan/runtime.ts).
 */
import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"

/**
 * A statement's parameters by name, in their order $1 to $n: the number each takes in the statement's text (`number`),
 * the values of a record of them by name in that order (`bind`), what a caller sends the statement, and, for a
 * statement whose parameters are arrays read in lockstep, the arrays of a list of such records, each the values of one
 * parameter in the list's order (`bindRows`). A statement's text and its every caller read the one order, so no caller
 * lines values up with the parameters by position.
 */
export interface StatementParameters<P extends string> {
	readonly number: (name: P) => number
	readonly bind: <V>(values: { readonly [K in P]: V }) => ReadonlyArray<V>
	readonly bindRows: <V>(
		rows: ReadonlyArray<{ readonly [K in P]: V }>
	) => ReadonlyArray<ReadonlyArray<V>>
}

/** The names of the parameters `T` (StatementParameters). */
export type ParameterName<T> = T extends StatementParameters<infer P extends string> ? P : never

/** The parameters `order`, $1 to $n in it (StatementParameters). */
export const parameters = <P extends string>(
	order: NonEmptyReadonlyArray<P>
): StatementParameters<P> => ({
	number: (name) => order.indexOf(name) + 1,
	bind: (values) => order.map((name) => values[name]),
	bindRows: (rows) => order.map((name) => rows.map((row) => row[name]))
})

/**
 * The parameters of a Db transaction's prologue entry (deploy/ledger/ledger.ts LedgerStatements `enter`): the Db's
 * snapshot fingerprint, the session's secret and the Db's claims, which the claims' entry enters under it, the role it
 * enters, and the plan advice of everything the transaction sends.
 */
export const enterParameters = parameters(["snapshot", "secret", "claims", "role", "advice"])

/**
 * The values a Db transaction's prologue entry is sent, $1 to $5, from a record of them by name (enterParameters):
 * what the wire binds the served prologue's text by (adapter/wire/batch.ts enterOf).
 */
export const enterValues: StatementParameters<ParameterName<typeof enterParameters>>["bind"] =
	enterParameters.bind
