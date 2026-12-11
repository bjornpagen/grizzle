/**
 * The laws a refused write breaks, canonically (CANON-REFUSAL piece 2; research/agent-raw/f-put-2-canon, definition
 * (a)): every law the write's would-be final state breaks, the state its overlay leaves (write/refusal/overlay.ts), in
 * law identity order, whatever form stated the write and whatever object holds each law.
 *
 * A law breaks in the final state exactly where its violation query finds a row there: the query that is the law's
 * meaning over every row, each derived relation it reads read through its definition at any depth
 * (deploy/snapshot/violation.ts definedLawChecks, which its reader hands `refusalLaws`), the same query a migration checks a law by and the rule judge's
 * suites hold its verdicts to. So the pass states no law of its own: each law is its one violation query, read over the
 * overlay, every table the write writes read as the state it leaves (overlay.ts overPass). The state before the write
 * holds every law, so a law no relation of which the write changes, by its own statements or by the upkeep of a stored
 * relation over them (laws/model/model.ts changedBy), breaks nowhere and is asked nothing.
 */
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import { isNonEmpty, mapNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import type { LawId } from "#compiler/core/ids.ts"
import { compareStrings } from "#compiler/core/order.ts"
import { changedBy, type LawModel } from "#compiler/laws/model/model.ts"
import {
	nameKey,
	type NameKey,
	type ObjectName,
	type OperandSelect,
	type Select,
	selectColumns
} from "#compiler/sql/ast.ts"
import {
	asc,
	col,
	derived,
	lit,
	operandSelect,
	operandUnionAll,
	provedCore,
	rowCount,
	rowJson,
	select,
	simpleSelect,
	targetAs,
	types
} from "#compiler/sql/build.ts"
import { type OverlayPass, overPass } from "#compiler/write/refusal/overlay.ts"

/** A law with its violation query over every row as its definitions state it (deploy/snapshot/violation.ts
 * definedLawChecks, which the pass's reader hands it). */
export interface LawViolation {
	readonly law: LawId
	readonly query: Select
}

/** A law as the pass asks it: its identity, the relations whose change can break it, and its violation query. */
interface PassLaw {
	readonly law: LawId
	readonly reads: ReadonlySet<string>
	readonly violation: Select
}

/**
 * An installation's laws as the refusal pass asks them, compiled once per role (`refusalLaws`): each law in identity
 * order, its relations and its violation query, and each relation's table, by which the pass's states name it.
 */
export interface RefusalLaws {
	readonly laws: ReadonlyArray<PassLaw>
	readonly relations: ReadonlyMap<NameKey, string>
	readonly upkeeps: LawModel["theory"]["upkeeps"]
}

/**
 * The laws of the law model `laws`, its relations installed as `names` names them, as the pass asks them (RefusalLaws),
 * each with its violation query of `violations`, one per law of the model's theory.
 */
export const refusalLaws = (
	laws: LawModel,
	names: { readonly relation: (relation: string) => ObjectName },
	violations: ReadonlyArray<LawViolation>
): RefusalLaws => {
	const theory = laws.theory
	const reads = new Map<LawId, ReadonlySet<string>>(
		theory.laws.map((law) => [law.id, law.reads] as const)
	)
	return {
		laws: violations
			.map((v): PassLaw => ({
				law: v.law,
				reads: defined(reads.get(v.law), `the relations the law ${v.law} reads`),
				violation: v.query
			}))
			.toSorted((a, b) => compareStrings(a.law, b.law)),
		relations: new Map(
			Object.keys(theory.relations).map(
				(relation) => [nameKey(names.relation(relation)), relation] as const
			)
		),
		upkeeps: theory.upkeeps
	}
}

/**
 * The laws `pass` breaks, one query of the pass's placeholders: a row for each law the final state breaks, in law
 * identity order, its `law` its identity and its `witness` the least row of its violation, its columns as one JSON
 * array (sql/build.ts rowJson), each law one arm over the overlay, its violation's least row, among the laws a relation
 * the write changes reads, after an arm of no law, so a write asked none is one query of no row.
 */
export const brokenLaws = (pass: OverlayPass, laws: RefusalLaws): Select => {
	const written = new Set(
		[...pass.states.keys()].flatMap((key) => {
			const relation = laws.relations.get(key)
			return relation === undefined ? [] : [relation]
		})
	)
	const changed = changedBy(laws.upkeeps, written)
	const arms = laws.laws
		.filter((l) => [...l.reads].some((r) => changed.has(r)))
		.map((l, at): OperandSelect => {
			const violation = "__violation"
			const delivered = selectColumns(l.violation)
			const columns = isNonEmpty(delivered)
				? mapNonEmpty(delivered, (c) => col(violation, c))
				: defect(`the violation query of ${l.law} delivers its witness`)
			const least: OperandSelect = {
				...simpleSelect(
					[targetAs(rowJson(columns), "witness")],
					[derived(l.violation, violation, false)],
					[]
				),
				orderBy: columns.map(asc),
				limit: rowCount(lit.int(1, types.bigint))
			}
			return simpleSelect(
				[
					targetAs(lit.int(at, types.integer), "at"),
					targetAs(lit.text(l.law, types.text), "law"),
					targetAs(col("__least", "witness"), "witness")
				],
				[derived(least, "__least", false)],
				[]
			)
		})
	/** The arm of no law, which holds no row: the union's first, so a write asked no law is one query of no row. */
	const none = simpleSelect(
		[
			targetAs(lit.int(-1, types.integer), "at"),
			targetAs(lit.text("", types.text), "law"),
			targetAs({ kind: "cast", expr: lit.text("null", types.text), type: types.jsonb }, "witness")
		],
		[],
		[lit.bool(false)]
	)
	const broken = "__broken"
	return overPass(pass, {
		...select(
			provedCore(
				"keyed",
				[targetAs(col(broken, "law"), "law"), targetAs(col(broken, "witness"), "witness")],
				[derived(operandSelect(operandUnionAll([none, ...arms])), broken, false)],
				[]
			)
		),
		orderBy: [asc(col(broken, "at"))]
	})
}
