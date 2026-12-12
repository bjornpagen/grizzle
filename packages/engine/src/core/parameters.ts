/**
 * A statement's parameters by name, in their order $1 to $n, which its text and its every caller read alike, and the
 * parameters of the one statement the runtime binds of the ledger's, a Db transaction's prologue entry, whose text the
 * served file carries alone (served/forms.ts ServedPrologue `enter`), and the setting each claim it enters for the Db's
 * own statements travels in (claimSetting). This module loads nothing of the compiler, so the runtime binds that text by
 * the names the ledger numbers it by (plan/runtime.ts).
 */
import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type { Advice, InstalledAdvice } from "#compiler/core/advice.ts"
import { sha256Base32 } from "#compiler/core/sha256.ts"
import { wellFormed } from "#compiler/core/text.ts"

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
 * (physical/ddl/clock.ts), which the installation's clock reads for a login that may move it alone, then the claims it
 * enters for its own statements, two text arrays read in lockstep: each field's setting (claimSetting) and its claims'
 * array's text.
 */
export const enterParameters = {
	pinned: parameters([
		"snapshot",
		"secret",
		"claims",
		"role",
		"advice",
		"clock",
		"claimSettings",
		"claimArrays"
	]),
	absent: parameters([
		"snapshot",
		"secret",
		"claims",
		"role",
		"clock",
		"claimSettings",
		"claimArrays"
	])
} as const

/** The names of a prologue entry's parameters but its advice, every one an entry under either PlanAdvice takes. */
export type EnterName = ParameterName<typeof enterParameters.absent>

/**
 * The values a Db transaction's prologue entry is sent, $1 to $n, from a record of them by name (enterParameters),
 * under the advice its transaction is installed under (core/advice.ts InstalledAdvice): its Advice, which the entry of
 * an installation under `pinned` sets, its value `adviceValue`'s of it; or none (Unadvised), which an entry under
 * `absent` sets nowhere. What the wire binds the served prologue's text by (adapter/wire/batch.ts enterOf); the
 * transaction's advice and the entry's text are both its installation's (served/forms.ts), so the variant the advice
 * takes is the entry's PlanAdvice.
 */
export const enterValues = <V>(
	advice: InstalledAdvice,
	values: { readonly [K in EnterName]: V },
	adviceValue: (advice: Advice) => V
): ReadonlyArray<V> =>
	typeof advice === "string"
		? enterParameters.pinned.bind({ ...values, advice: adviceValue(advice) })
		: enterParameters.absent.bind(values)

/**
 * What every entered claim's setting starts with, after grizzle's settings' namespace, `grizzle.` (`claimSetting`): no
 * carrier's (sql/carriers.ts settingCarrier), which starts `__carrier_`.
 */
const claimPrefix = "__claim_"

/**
 * The base32 characters of an entered claim's setting's digest: 130 bits of SHA-256, so no two fields of the contexts
 * of any number of roles share a setting.
 *
 * @formatConstant the base32 characters of an entered claim's setting's digest
 */
const claimDigestChars = 26

/**
 * The transaction-local setting a context field's claim travels in once a Db's prologue entered it (sql/print.ts
 * printEnteredContext, deploy/ledger/ledger.ts enterQuery), `grizzle.__claim_<digest>`: the digest of the context's and
 * the field's names, which may be any text, so the setting is a name PostgreSQL admits for any of them, one for each
 * field, whatever role reads it.
 */
export const claimSetting = (context: string, field: string): string =>
	`grizzle.${claimPrefix}${sha256Base32(wellFormed(JSON.stringify([context, field]))).slice(0, claimDigestChars)}`
