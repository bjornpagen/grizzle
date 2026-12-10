/**
 * A statement's parameters by name, in their order $1 to $n, which its text and its every caller read alike, and the
 * parameters of the one statement the runtime binds of the ledger's, a Db transaction's prologue entry, whose text the
 * served file carries alone (served/forms.ts ServedPrologue `enter`). This module loads nothing of the compiler, so
 * the runtime binds that text by the names the ledger numbers it by (plan/runtime.ts).
 */
import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type { PlanAdvice } from "#compiler/core/advice.ts"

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
 * The parameters of a Db transaction's prologue entry (deploy/ledger/ledger.ts enterQuery) under each PlanAdvice of its
 * installation: the Db's snapshot fingerprint, the session's secret and the Db's claims, which the claims' entry enters
 * under it, the role it enters, under `pinned` alone the plan advice of everything the transaction sends, which an
 * entry under `absent` sets nowhere, and the instant a moved Db's call states, empty for every other's
 * (physical/ddl/clock.ts), which the installation's clock reads for a login that may move it alone.
 */
export const enterParameters = {
	pinned: parameters(["snapshot", "secret", "claims", "role", "advice", "clock"]),
	absent: parameters(["snapshot", "secret", "claims", "role", "clock"])
} as const

/** The names of a prologue entry's parameters, every one a `pinned` entry takes (enterParameters). */
export type EnterName = ParameterName<typeof enterParameters.pinned>

/** Each PlanAdvice's binder of a prologue entry's values (enterParameters), from a record of every one by name. */
const enterBinders: {
	readonly [M in PlanAdvice]: <V>(values: { readonly [K in EnterName]: V }) => ReadonlyArray<V>
} = {
	pinned: (values) => enterParameters.pinned.bind(values),
	absent: (values) => enterParameters.absent.bind(values)
}

/**
 * The values a Db transaction's prologue entry of an installation under `planAdvice` is sent, $1 to $n, from a record
 * of them by name (enterParameters): what the wire binds the served prologue's text by (adapter/wire/batch.ts enterOf).
 */
export const enterValues = <V>(
	planAdvice: PlanAdvice,
	values: { readonly [K in EnterName]: V }
): ReadonlyArray<V> => enterBinders[planAdvice](values)
