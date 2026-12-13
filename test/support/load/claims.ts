/**
 * What a fixture claims its installation stores, held at its template's construction, so no test over the fixture is
 * green over a case its installation never exercises: each derived relation a fixture claims stored is stored by the
 * installation (analysis/derived/storage.ts infers it, never its author), its table, its upkeep and its deleter
 * (physical/ddl/tid-delete.ts) installed, and every load file the installation compiles refills it. A relation storage
 * inference left live is refused by name, before any case runs: "Shelf claims Head stored; the installation keeps it
 * live". A relation the fixture claims live is held to the exact reason storage keeps it live (`liveBreaksOf`).
 *
 * @module
 */
import { exact } from "@bjornpagen/testing/oracle"
import { Array as Arr, Option, String as Str } from "effect"
import type { LiveReason } from "#compiler/core/causes.ts"
import { conversionOf } from "#compiler/core/identity.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
import type { Variants } from "#compiler/served/variants.ts"
import type { ObjectName } from "#compiler/sql/ast.ts"
import { printObjectName, printStatement } from "#compiler/sql/print.ts"
import { deletersOf } from "#test/support/load/explain.ts"

/** A derived relation a fixture claims its installation keeps live, and exactly why (core/causes.ts LiveReason). */
export interface LiveClaim {
	readonly relation: string
	readonly why: LiveReason
}

/**
 * A fixture's claims: its name, each derived relation it claims its installation stores, by name, and each it claims
 * the installation keeps live, with the reason storage inference gives.
 */
export interface StoredClaims {
	readonly fixture: string
	readonly stored: ReadonlyArray<string>
	readonly live: ReadonlyArray<LiveClaim>
}

/** Every form a variant tree holds, its leaves. */
const formsOf = <C>(variants: Variants<C>): ReadonlyArray<C> =>
	variants.kind === "change"
		? [variants.change]
		: [...formsOf(variants.holding), ...formsOf(variants.lacking)]

/** Whether two object names name one object. */
const same = (a: ObjectName, b: ObjectName): boolean => a.schema === b.schema && a.name === b.name

/**
 * How `installation` breaks `claims`, each naming the fixture, the relation and what is missing: a claimed relation
 * kept live; or stored without its table, its upkeep or its deleter; or not refilled by a load file the installation
 * compiles.
 */
export const claimBreaksOf = (
	installation: Installation,
	claims: StoredClaims
): ReadonlyArray<string> =>
	Arr.flatMap(claims.stored, (relation) => {
		const claimed = `${claims.fixture} claims ${relation} stored`
		if (installation.checked.holding(relation)?.kind !== "stored") {
			return [`${claimed}; the installation keeps it live`]
		}
		const table: ObjectName = installation.names.relation(relation)
		const printed = printObjectName(table)
		const refilled = (load: Installation["loads"][number]): boolean =>
			Arr.every(formsOf(load.variants), (form) =>
				Arr.some(form.apply.refills, (refill) =>
					Arr.some(refill.statements, (statement) => Str.includes(printed)(printStatement(statement)))
				)
			)
		return [
			...(Arr.some(
				installation.statements,
				(s) => s.kind === "createStoredTable" && same(s.name, table)
			)
				? []
				: [`${claimed}; the installation creates no table of it`]),
			...(Arr.some(
				installation.identities,
				(i) => i.kind === "storedUpkeep" && i.parts[0] === conversionOf(relation)
			)
				? []
				: [`${claimed}; the installation installs no upkeep of it`]),
			...(Arr.some(deletersOf(installation), ({ each }) => same(each.table, table))
				? []
				: [`${claimed}; the installation installs no deleter of it`]),
			...Arr.flatMap(installation.loads, (load) =>
				refilled(load)
					? []
					: [`${claimed}; the load file ${load.login}.${load.member} does not refill it`]
			)
		]
	})

/**
 * How `installation` breaks `claims`' live relations, each naming the fixture, the relation, the reason claimed and
 * what the installation holds instead: a relation it stores, or keeps live for another reason.
 */
export const liveBreaksOf = (
	installation: Installation,
	claims: StoredClaims
): ReadonlyArray<string> =>
	Arr.flatMap(claims.live, ({ relation, why }) => {
		const held = installation.checked.holding(relation)
		const claimed = `${claims.fixture} claims ${relation} live (${exact.describe(why)})`
		if (held?.kind !== "live") {
			return [`${claimed}; the installation holds it ${held === undefined ? "nowhere" : held.kind}`]
		}
		return Option.match(exact.diff(why, held.why), {
			onNone: () => [],
			onSome: (difference) => [
				`${claimed}; the installation keeps it live for another reason: ${difference}`
			]
		})
	})

/** `claims` held of `installation`: every break of them (claimBreaksOf) refused at once, by name. */
export const assertExercises = (installation: Installation, claims: StoredClaims): void => {
	const breaks = [...claimBreaksOf(installation, claims), ...liveBreaksOf(installation, claims)]
	if (breaks.length > 0) {
		throw new Error(Arr.join(breaks, "\n"))
	}
}
