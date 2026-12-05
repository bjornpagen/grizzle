/**
 * A row the call holds is not a row it wrote (analysis/isolation/borrows.ts gateFaults, seals.ts ReadSeal `held`): a
 * unit's row at a key the call borrows, or a series' row it holds, is one no other call writes while the call holds the
 * lock, but it may have been committed before the call. A write after a statement that read an immutable fact, joined
 * with such a row alone, so lands where the earlier statement missed the fact and a later one sees it, and the gate
 * refuses it as `unowned`, whether its statement reads the fact again or not. Only a row the call wrote vouches that
 * every fact was found: a carrier a gated fill filled, joined with the fact (the module's doc, the gate).
 *
 * The box: F, keyed (k), an insert-only fact outside every unit; L, keyed (k, n), in the unit Learner at k; S, keyed
 * (number), a series; M, keyed (k, n), insert-only outside every unit; one role inserts each. One member of two
 * statements. The first reads F at :k, inserts M joined with it, and fills the carrier c joined with it; where the
 * second reads S, the first inserts S joined with F too, so the member holds the series' lock. The second inserts M
 * joined with its source, and with F where it reads F at :k again: L's row at (:k, :n), which the member borrows
 * Learner shared at :k for; S's row at :n; c's rows; or L's row beside c's. 4 × 2 = 8 cases.
 *
 * Oracle: the specification. Where the source is a held row alone, L's or S's, the second statement's write is the
 * gate's one fault, `unowned`; where c's rows come in, the member has no fault.
 *
 * Features: a write joined with a unit's held row alone refused, with and without the fact read again; one joined with
 * a series' row refused; and the gated carrier's write served, alone and beside a held row.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { boolean, element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case as PropertyCase, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { borrowInstallation, memberBorrows } from "#compiler/analysis/isolation/borrows.ts"
import type {
	MemberFacts,
	ReadAt,
	ReadFact,
	RelationFacts,
	StatementFacts,
	WriteFact
} from "#compiler/analysis/isolation/facts.ts"
import type { BorrowFault } from "#compiler/core/certificate.ts"

/** What the second statement's write is joined with: L's held row, S's, the carrier c's rows, or L's beside c's. */
type Source = "unit" | "series" | "carrier" | "unit and carrier"

interface Case {
	readonly source: Source
	/** Whether the second statement reads F at :k again, its write joined with that read too. */
	readonly again: boolean
}

type Feature =
	| "a write joined with a unit's held row alone, refused"
	| "a write joined with a unit's held row alone, the fact read again, refused"
	| "a write joined with a series' row, refused"
	| "a write through the gated carrier, served"
	| "a write through the gated carrier beside a held row, served"

const caseGen: Gen<Case> = (s) => ({
	source: s.draw(element(["unit", "series", "carrier", "unit and carrier"] as const)),
	again: s.draw(boolean)
})

const facts = (key: ReadonlyArray<string>): RelationFacts => ({
	triggerLaws: [],
	keys: [key],
	primary: key,
	exclusions: [],
	generated: [],
	countedGroups: [],
	families: [],
	references: [],
	containments: [],
	inserts: { kind: "repeatable" },
	upkept: []
})

const installation = borrowInstallation(
	new Map([
		["F", facts(["k"])],
		["L", facts(["k", "n"])],
		["S", facts(["number"])],
		["M", facts(["k", "n"])]
	]),
	[
		new Map([
			["F", new Set(["SELECT", "INSERT"] as const)],
			["L", new Set(["SELECT", "INSERT"] as const)],
			["S", new Set(["SELECT", "INSERT"] as const)],
			["M", new Set(["SELECT", "INSERT"] as const)]
		])
	],
	new Map([["L", { unit: "Learner", fields: [{ key: "child", field: "k" }] }]]),
	new Map(),
	new Set(),
	new Set(["S"]),
	new Map(),
	new Map()
)

/** A positive read of `relation` binding each field to the parameter of its name. */
const readOf = (
	relation: string,
	fields: Arr.NonEmptyReadonlyArray<readonly [string, string]>
): ReadFact => ({
	relation,
	mode: "positive",
	base: "positive",
	probes: [],
	columns: [],
	group: { bound: Arr.map(fields, ([field, name]) => ({ field, by: { kind: "param", name } })) }
})

const fact = readOf("F", [["k", "k"]])

const insertOf = (
	relation: string,
	from: ReadonlyArray<ReadAt>,
	carriers: ReadonlyArray<string>
): WriteFact => ({
	relation,
	op: "insert",
	keyedBy: "arbiter",
	sets: [],
	certain: false,
	joined: [
		...Arr.map(from, (at) => [{ kind: "read", at } as const] as const),
		...Arr.map(carriers, (carrier) => [{ kind: "carrier", carrier } as const] as const)
	]
})

const statementOf = (
	reads: ReadonlyArray<ReadFact>,
	writes: ReadonlyArray<WriteFact>,
	fills: StatementFacts["fills"]
): StatementFacts => ({
	writes,
	reads,
	probes: [],
	cores: [],
	uses: [],
	ctes: [],
	stashes: fills.length > 0,
	fills
})

const at = (read: number): ReadAt => ({ cte: undefined, read })

const memberOf = (c: Case): MemberFacts => {
	const source =
		c.source === "series"
			? [readOf("S", [["number", "n"]])]
			: c.source === "carrier"
				? []
				: [
						readOf("L", [
							["k", "k"],
							["n", "n"]
						])
					]
	const reads = [...source, ...(c.again ? [fact] : [])]
	const carried = c.source === "carrier" || c.source === "unit and carrier"
	return {
		name: "m",
		statements: [
			statementOf(
				[fact],
				[
					insertOf("M", [at(0)], []),
					...(c.source === "series" ? [insertOf("S", [at(0)], [])] : [])
				],
				[{ carrier: "c", joined: [[{ kind: "read", at: at(0) }]] }]
			),
			statementOf(
				reads,
				[
					insertOf(
						"M",
						Arr.map(reads, (_, i) => at(i)),
						carried ? ["c"] : []
					)
				],
				[]
			)
		]
	}
}

const faultText = (f: BorrowFault): string =>
	`${f.statement}|${f.relation}|${f.kind}${f.kind === "gate" ? `|${f.why}` : ""}`

const caseText = (c: Case): string =>
	`the second statement's write joined with ${c.source === "unit" ? "L's held row" : c.source === "series" ? "S's row" : c.source === "carrier" ? "c's rows" : "L's held row and c's rows"}${c.again ? ", F read again" : ""}`

const featureOf = (c: Case): Feature =>
	c.source === "unit"
		? c.again
			? "a write joined with a unit's held row alone, the fact read again, refused"
			: "a write joined with a unit's held row alone, refused"
		: c.source === "series"
			? "a write joined with a series' row, refused"
			: c.source === "carrier"
				? "a write through the gated carrier, served"
				: "a write through the gated carrier beside a held row, served"

/** A write after a fact joined with a row the call holds alone is refused; one through a gated carrier is served. */
export const aWriteAfterAFactJoinedWithAHeldRowAloneIsRefused = property.exhaust(finite(caseGen), {
	box: "F an insert-only fact, L in Learner at k, S a series, M insert-only; statement 0 reads F at :k, inserts M (and S where S is read) joined with it and fills c joined with it; statement 1 inserts M joined with L's row at (:k, :n), S's at :n, c's rows or L's beside c's, and with F at :k read again or not",
	needs: {},
	situations: [
		"a write joined with a unit's held row alone, refused",
		"a write joined with a unit's held row alone, the fact read again, refused",
		"a write joined with a series' row, refused",
		"a write through the gated carrier, served",
		"a write through the gated carrier beside a held row, served"
	] satisfies ReadonlyArray<Reached<Feature>>,
	check: (_, k: PropertyCase<Feature>) => (c: Case) =>
		Effect.sync(() => {
			k.note(featureOf(c))
			const proof = memberBorrows(memberOf(c), installation)
			assert.deepEqual(
				Arr.map(proof.faults, faultText),
				c.source === "unit" || c.source === "series" ? ["1|M|gate|unowned"] : [],
				`${caseText(c)}: ${c.source === "unit" || c.source === "series" ? "the gate's one fault, unowned" : "no fault"}`
			)
		}),
	oracle: {
		kind: "specification",
		name: "a write after a fact joined with a held row alone is the gate's unowned fault; one through a gated carrier is served"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/analysis/isolation/borrows.ts",
			original:
				"\t\t...(statement > firstFact && ![...(fed?.carriers ?? [])].some((c) => gated.get(c) === true)\n",
			replacement:
				"\t\t...(statement > firstFact &&\n\t\t![...(fed?.carriers ?? [])].some((c) => gated.get(c) === true) &&\n\t\tfed?.joined.size === 0\n",
			why: "Any row a write is joined with taken as one its call wrote: a write after a fact joined with a unit's row at a key it borrows, or a series' row, which may have been committed before the call, lands where an earlier statement missed the fact and a later one sees it."
		}
	]
})
