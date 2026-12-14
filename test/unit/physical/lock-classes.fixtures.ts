/**
 * What the property of lock-classes.test.ts reads: its history of schemas, each step installed under the lock classes
 * the step before it left, and what each step's installation holds of its lock kinds and its captures.
 */

import { assert } from "@bjornpagen/testing/assert"
import { array, element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { lockName } from "#compiler/analysis/isolation/borrows.ts"
import type { LockClasses } from "#compiler/core/certificate.ts"
import { identifierOf } from "#compiler/core/identity.ts"
import { noHistory } from "#compiler/ir/codes.ts"
import { type Installation, installOptions } from "#compiler/physical/install/compile.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { derived, relation, schema, unit } from "#compiler/public/schema.ts"
import { printStatement } from "#compiler/sql/print.ts"
import { succeeded } from "#test/support/assert.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { testKey } from "#test/support/kernel/key.ts"
import { owning } from "#test/support/policy.ts"

/** The units a history's judges keep, each holding a table of its own, whose answers a stored tally counts. */
const judgedNames = ["B", "D", "F"] as const

/** The units and the plain relations a step may declare beside them, each named to sort among the judged ones. */
const looseNames = ["A", "C", "E", "G"] as const

type JudgedName = (typeof judgedNames)[number]
type LooseName = (typeof looseNames)[number]

/**
 * One step of a history: the units its judge keeps, `judged`, some of the history's, each `U<u>` over `c<u>` holding
 * `T<u>(c<u>, s, n)`, whose rows the stored relation `Tally<u>` counts by sitting, so the judge borrows `U<u>` at every key
 * a write of `T<u>` names and each capture of `T<u>` computes that lock's id; the units it declares beside them,
 * `loose`, each `U<l>` over `c<l>` holding `Q<l>`, which no stored relation reads; and the plain relations it
 * declares, `plain`, each `P<p>(x)`, in no unit, a derived unit's kind. A table's definition is one whatever step
 * declares it, the judge's marker is one in every step and a judged table's tag its own, so a capture or a netting
 * changes only where the lock it computes does.
 */
interface Step {
	readonly judged: Arr.NonEmptyReadonlyArray<JudgedName>
	readonly loose: ReadonlyArray<LooseName>
	readonly plain: ReadonlyArray<LooseName>
}

/** Some of `names`, each once. */
const someOf =
	<A>(names: Arr.NonEmptyReadonlyArray<A>): Gen<ReadonlyArray<A>> =>
	(s) =>
		Arr.dedupe(s.draw(array(element(names), { min: 0, max: names.length })))

/** Some of the judged units, at least one, each once. */
const judgedGen: Gen<Arr.NonEmptyReadonlyArray<JudgedName>> = (s) => {
	const [first, ...rest] = Arr.dedupe(s.draw(array(element(judgedNames), { min: 1, max: 3 })))
	return [first ?? "B", ...rest]
}

/** A history of two to five steps over one judge, each installed from the one before it. */
export const historyGen: Gen<ReadonlyArray<Step>> = (s) =>
	s.draw(
		array(
			(t): Step => ({
				judged: t.draw(judgedGen),
				loose: t.draw(someOf(looseNames)),
				plain: t.draw(someOf(looseNames))
			}),
			{
				min: 2,
				max: 5
			}
		)
	)

/** Each unit's table, by the unit's letter: `T<u>` the judged ones', `Q<u>` the loose ones', each keyed by `c<u>`. */
const TB = relation("TB", { cb: int4, s: int4, n: int4 }, ["cb", "s", "n"])
const TD = relation("TD", { cd: int4, s: int4, n: int4 }, ["cd", "s", "n"])
const TF = relation("TF", { cf: int4, s: int4, n: int4 }, ["cf", "s", "n"])
const judgedUnits = Object.freeze({
	B: { table: TB, unit: unit("UB", { cb: int4 }, "keyed") },
	D: { table: TD, unit: unit("UD", { cd: int4 }, "keyed") },
	F: { table: TF, unit: unit("UF", { cf: int4 }, "keyed") }
})
const looseUnits = Object.freeze({
	A: { table: relation("QA", { ca: int4 }, ["ca"]), unit: unit("UA", { ca: int4 }, "keyed") },
	C: { table: relation("QC", { cc: int4 }, ["cc"]), unit: unit("UC", { cc: int4 }, "keyed") },
	E: { table: relation("QE", { ce: int4 }, ["ce"]), unit: unit("UE", { ce: int4 }, "keyed") },
	G: { table: relation("QG", { cg: int4 }, ["cg"]), unit: unit("UG", { cg: int4 }, "keyed") }
})
const plainRelations = Object.freeze({
	A: relation("PA", { x: int4 }, ["x"]),
	C: relation("PC", { x: int4 }, ["x"]),
	E: relation("PE", { x: int4 }, ["x"]),
	G: relation("PG", { x: int4 }, ["x"])
})

const schemaOf = (step: Step) => {
	const judged = Arr.map(step.judged, (u) => judgedUnits[u])
	const loose = Arr.map(step.loose, (u) => looseUnits[u])
	const base = schema(
		"lock_classes",
		[
			...Arr.map([...judged, ...loose], (h) => h.table),
			...Arr.map(step.plain, (p) => plainRelations[p])
		],
		Arr.map([...judged, ...loose], (h) => h.unit)
	)
	/** Each judged unit's tally: its table's rows counted by sitting, stored, which the judge keeps. */
	const tallyOf = {
		B: () =>
			derived(
				"TallyB",
				query(base).rule((r) => {
					const { cb, s, n } = v(TB, "t")
					return r.match(TB, { cb, s, n }).find({ cb, s, answers: r.count() })
				})
			),
		D: () =>
			derived(
				"TallyD",
				query(base).rule((r) => {
					const { cd, s, n } = v(TD, "t")
					return r.match(TD, { cd, s, n }).find({ cd, s, answers: r.count() })
				})
			),
		F: () =>
			derived(
				"TallyF",
				query(base).rule((r) => {
					const { cf, s, n } = v(TF, "t")
					return r.match(TF, { cf, s, n }).find({ cf, s, answers: r.count() })
				})
			)
	}
	return schema.extend(
		[base],
		"lock_classes_1",
		Arr.map(step.judged, (u) => tallyOf[u]()),
		[]
	)
}

/** `step`'s installation under the lock classes `history` (ir/codes.ts History `locks`), the step before it left. */
const installedStep = (step: Step, history: LockClasses): Installation => {
	const owned = owning(schemaOf(step))
	const options = installOptions(owned, testKey, "pinned")
	return succeeded(
		fixtureInstallation(owned, { ...options, codes: { ...options.codes, locks: history } })
	)
}

/**
 * Each capture and netting function of `installation` (physical/ddl/rules.ts addCapture, nettings), printed, by its
 * name.
 */
const capturesOf = (installation: Installation): ReadonlyMap<string, string> => {
	const named = new Set<string>(
		Arr.flatMap(installation.identities, (i) =>
			i.kind === "ruleCapture" || i.kind === "ruleNetting" ? [identifierOf(i)] : []
		)
	)
	return new Map(
		Arr.flatMap(installation.statements, (s) =>
			s.kind === "createFunction" && named.has(s.name.name)
				? [[s.name.name, printStatement(s)] as const]
				: []
		)
	)
}

export type ClassReached =
	| "a kind added before a held one by name"
	| "a kind dropped before a held one by name"
	| "a held kind whose rank moved"
	| "a kind dropped and declared again"
	| "a judged table added before a held one by name"

/** Each live class's kind, by its name, at its class. */
const classesBy = (classes: LockClasses): ReadonlyMap<string, number> =>
	new Map(
		Arr.flatMap(classes, (slot, at) => (slot.kind === "live" ? [[slot.handle, at] as const] : []))
	)

/**
 * Installs each step of `history` under the classes the step before it left, the first under none, and holds each
 * step to the one before it: every kind both rank keeps its class, every kind new to it takes a class past every class
 * minted before, so none is reused, and every capture both install prints the same text, whatever the step added,
 * dropped or reordered.
 */
export const classesKept = (
	history: ReadonlyArray<Step>,
	note: (r: ClassReached) => void
): void => {
	let before: Installation | undefined
	let judgedBefore: ReadonlyArray<JudgedName> = []
	const everDeclared = new Set<string>()
	for (const step of history) {
		if (
			before !== undefined &&
			Arr.some(
				step.judged,
				(added) =>
					!judgedBefore.includes(added) &&
					Arr.some(step.judged, (held) => judgedBefore.includes(held) && added < held)
			)
		) {
			note("a judged table added before a held one by name")
		}
		const installed = installedStep(step, before?.borrows.order.classes ?? noHistory.locks)
		if (before !== undefined) {
			const was = classesBy(before.borrows.order.classes)
			const now = classesBy(installed.borrows.order.classes)
			const ranks = (i: Installation) =>
				new Map(Arr.map(i.borrows.order.ranked, (l, at) => [lockName(l), at] as const))
			const [rankWas, rankNow] = [ranks(before), ranks(installed)]
			for (const [name, at] of now) {
				const kept = was.get(name)
				if (kept === undefined) {
					assert.ok(
						at >= before.borrows.order.classes.length,
						`${name}, new to the installation, takes class ${at}, past the ${before.borrows.order.classes.length} minted before`
					)
					if (everDeclared.has(name)) {
						note("a kind dropped and declared again")
					}
					if (Arr.some([...was.keys()], (held) => now.has(held) && name < held)) {
						note("a kind added before a held one by name")
					}
				} else {
					assert.equal(at, kept, `${name} keeps its class`)
				}
			}
			if (
				Arr.some(
					[...was.keys()],
					(gone) =>
						!now.has(gone) && Arr.some([...now.keys()], (held) => was.has(held) && gone < held)
				)
			) {
				note("a kind dropped before a held one by name")
			}
			for (const [lock, at] of rankNow) {
				const ranked = rankWas.get(lock)
				if (ranked !== undefined && ranked !== at) {
					note("a held kind whose rank moved")
				}
			}
			const printed = capturesOf(before)
			for (const [name, text] of capturesOf(installed)) {
				const was = printed.get(name)
				if (was !== undefined) {
					assert.equal(
						text,
						was,
						`capture or netting ${name}, of a table whose reads and writes are as they were, prints as it did`
					)
				}
			}
		}
		for (const name of classesBy(installed.borrows.order.classes).keys()) {
			everDeclared.add(name)
		}
		before = installed
		judgedBefore = step.judged
	}
}
