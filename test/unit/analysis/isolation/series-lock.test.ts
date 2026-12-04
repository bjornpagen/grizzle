/**
 * A member that writes a series' relation holds the series' one lock (analysis/isolation/borrows.ts memberBorrows,
 * docs/schema.md "Units", its series): it borrows the lock exclusively in flight, at no key, and every read it makes of
 * the relation, positive, negated or counted, at any key or none, is held, so none faults and none is an immutable
 * fact the gate judges. A member that only reads it holds no lock, and its reads are judged as any read outside every
 * unit is, exactly as where no series is declared.
 *
 * The box: S, keyed (number) alone, insert-only outside every unit, declared a series or not, and W, another
 * insert-only relation; one member of two statements, each setting a setting the next may read, so both decide. Its
 * reads of S: one read, positive, negated or counted, binding number to the parameter :n, to a column of the call's own
 * rows, or to nothing, in the first statement or the second; or metis's assign, its next number read as the greatest
 * of S, the absence of a greater one and their count, each binding nothing, in one statement (census L8: assign,
 * assignByGrade and their bypassing and proctoring forms, statement 1 or 2 of each, AssignmentNumber's `it reads rows of
 * no one group`, `absence negated` and `absence counted`, 39 faults over 13 members). Its write: an insert of S in the
 * first statement or the second, or none of S and one of W in the second. A count at :n is left out: whether a count
 * at a whole key is a presence the gate judges is another rule's. 2 × 9 × 2 × 3 = 108 cases.
 *
 * Oracle: the specification. Where S is a series and the member writes it, its borrows are exactly the series' lock,
 * exclusive, in flight, at no key, and it has no fault. Otherwise it borrows nothing; its proof is the same member's
 * where no series is declared; and a read of S binding number to no value the call holds once faults at its statement,
 * a fault of the read's own, no gate's of a write (how a read at :n is judged outside every unit is other rules').
 *
 * Features: the lock held over each mode of read, at a key and at none; a positive read at :n held, no gate judging
 * it; the assign shape held; a series read by a member that writes another relation; and a read where no series is
 * declared.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { boolean, element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case as PropertyCase, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	type BorrowInstallation,
	borrowInstallation,
	memberBorrows
} from "#compiler/analysis/isolation/borrows.ts"
import type {
	MemberFacts,
	ReadFact,
	RelationFacts,
	StatementFacts
} from "#compiler/analysis/isolation/facts.ts"
import type { Borrow, BorrowFault, ReadMode } from "#compiler/core/certificate.ts"

/** What a read binds S's number to: the parameter :n, a column of the call's own rows, or nothing. */
type By = ":n" | "row.c" | "nothing"

/** The member's reads of S: one read, by its mode and binding, or assign's three, each binding nothing. */
type Reads =
	| { readonly kind: "one"; readonly mode: Exclude<ReadMode, "probe" | "arbiter">; readonly by: By }
	| { readonly kind: "assign" }

interface Case {
	readonly series: boolean
	readonly reads: Reads
	/** The statement the reads stand in. */
	readonly readAt: 0 | 1
	/** The statement that inserts into S, or none, the second inserting into W. */
	readonly writeAt: 0 | 1 | "none"
}

type Feature =
	| "a positive read held under the series' lock"
	| "a negated read held under the series' lock"
	| "a counted read held under the series' lock"
	| "a read at no key held under the series' lock"
	| "a positive read at :n held, which no gate judges"
	| "assign's reads held under the series' lock"
	| "a series read by a member that writes another relation"
	| "a read where no series is declared"

const readsGen: Gen<Reads> = element([
	{ kind: "one", mode: "positive", by: ":n" },
	{ kind: "one", mode: "positive", by: "row.c" },
	{ kind: "one", mode: "positive", by: "nothing" },
	{ kind: "one", mode: "negated", by: ":n" },
	{ kind: "one", mode: "negated", by: "row.c" },
	{ kind: "one", mode: "negated", by: "nothing" },
	{ kind: "one", mode: "counted", by: "row.c" },
	{ kind: "one", mode: "counted", by: "nothing" },
	{ kind: "assign" }
] as const)

const caseGen: Gen<Case> = (s) => ({
	series: s.draw(boolean),
	reads: s.draw(readsGen),
	readAt: s.draw(element([0, 1] as const)),
	writeAt: s.draw(element([0, 1, "none"] as const))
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

const installationOf = (series: boolean): BorrowInstallation =>
	borrowInstallation(
		new Map([
			["S", facts(["number"])],
			["W", facts(["id"])]
		]),
		[
			new Map([
				["S", new Set(["SELECT", "INSERT"] as const)],
				["W", new Set(["SELECT", "INSERT"] as const)]
			])
		],
		new Map(),
		new Map(),
		new Set(),
		new Set(series ? ["S"] : []),
		new Map(),
		new Map()
	)

const readOf = (mode: Exclude<ReadMode, "probe" | "arbiter">, by: By): ReadFact => ({
	relation: "S",
	mode,
	base: mode,
	probes: [],
	own: false,
	columns: [],
	group:
		by === "nothing"
			? undefined
			: {
					bound: [
						{
							field: "number",
							by:
								by === ":n"
									? { kind: "param", name: "n" }
									: { kind: "own", alias: "row", column: "c", rows: "many" }
						}
					]
				}
})

const readsOf = (r: Reads): ReadonlyArray<ReadFact> =>
	r.kind === "one"
		? [readOf(r.mode, r.by)]
		: [readOf("positive", "nothing"), readOf("negated", "nothing"), readOf("counted", "nothing")]

/** The statement that writes, S at `writeAt`, else W at the second. */
const writer = (c: Case): { readonly at: 0 | 1; readonly relation: "S" | "W" } =>
	c.writeAt === "none" ? { at: 1, relation: "W" } : { at: c.writeAt, relation: "S" }

const memberOf = (c: Case): MemberFacts => {
	const w = writer(c)
	const statement = (at: 0 | 1): StatementFacts => ({
		writes:
			w.at === at
				? [
						{
							relation: w.relation,
							op: "insert",
							keyedBy: "arbiter",
							sets: [],
							certain: true,
							from: [],
							carriers: []
						}
					]
				: [],
		reads: c.readAt === at ? readsOf(c.reads) : [],
		probes: [],
		cores: [],
		uses: [],
		ctes: [],
		stashes: true,
		fills: []
	})
	return { name: "m", statements: [statement(0), statement(1)] }
}

const borrowText = (b: Borrow): string =>
	`${b.lock.kind} ${b.lock.kind === "unit" ? b.lock.unit : b.lock.relation} ${b.mode} ${b.at} ${b.keys.length}`

const faultText = (f: BorrowFault): string => `${f.statement}|${f.relation}|${f.kind}`

const caseText = (c: Case): string =>
	`S ${c.series ? "a series" : "no series"}, reads ${c.reads.kind === "one" ? `${c.reads.mode} at ${c.reads.by}` : "assign's"} in statement ${c.readAt}, ${c.writeAt === "none" ? "W written" : `S written in statement ${c.writeAt}`}`

/** The member's features, as the case reaches them. */
const featuresOf = (c: Case, held: boolean): ReadonlyArray<Feature> => {
	if (!c.series) {
		return ["a read where no series is declared"]
	}
	if (!held) {
		return ["a series read by a member that writes another relation"]
	}
	if (c.reads.kind === "assign") {
		return ["assign's reads held under the series' lock"]
	}
	return [
		c.reads.mode === "positive"
			? "a positive read held under the series' lock"
			: c.reads.mode === "negated"
				? "a negated read held under the series' lock"
				: "a counted read held under the series' lock",
		...(c.reads.by === "nothing" ? ["a read at no key held under the series' lock" as const] : []),
		...(c.reads.mode === "positive" && c.reads.by === ":n"
			? ["a positive read at :n held, which no gate judges" as const]
			: [])
	]
}

/** A member that writes a series' relation holds its lock, and every read it makes of the relation is held. */
export const aMemberThatWritesASeriesHoldsItsLockAndEveryReadOfTheSeriesIsHeld = property.exhaust(
	finite(caseGen),
	{
		box: "S keyed (number), a series or not, read once positively, negated or counted at :n, an own column or nothing (no count at :n), or by assign's three reads, in the first or second of two deciding statements, S inserted in either or W in the second",
		needs: {},
		situations: [
			"a positive read held under the series' lock",
			"a negated read held under the series' lock",
			"a counted read held under the series' lock",
			"a read at no key held under the series' lock",
			"a positive read at :n held, which no gate judges",
			"assign's reads held under the series' lock",
			"a series read by a member that writes another relation",
			"a read where no series is declared"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, k: PropertyCase<Feature>) => (c: Case) =>
			Effect.sync(() => {
				const held = c.series && c.writeAt !== "none"
				for (const f of featuresOf(c, held)) {
					k.note(f)
				}
				const member = memberOf(c)
				const proof = memberBorrows(member, installationOf(c.series))
				if (held) {
					assert.deepEqual(
						Arr.map(proof.faults, faultText),
						[],
						`${caseText(c)}: no fault under the series' lock`
					)
					assert.deepEqual(
						Arr.map(proof.borrows, borrowText),
						["series S exclusive flight 0"],
						`${caseText(c)}: the series' lock, exclusive, in flight`
					)
					return
				}
				assert.deepEqual(Arr.map(proof.borrows, borrowText), [], `${caseText(c)}: no lock`)
				assert.deepEqual(
					proof,
					memberBorrows(member, installationOf(false)),
					`${caseText(c)}: the proof where no series is declared`
				)
				if (c.reads.kind === "assign" || c.reads.by !== ":n") {
					assert.ok(
						Arr.some(
							proof.faults,
							(f) => f.statement === c.readAt && f.relation === "S" && f.kind !== "gate"
						),
						`${caseText(c)}: a fault at the read of S, which binds no value the call holds once`
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "a member writing a series holds its lock and every read of it; one that does not is judged as where no series is declared"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					"\t\t\ts.writes.flatMap((w) => (at.series.has(w.relation) ? [w.relation] : []))\n",
				replacement: "\t\t\ts.writes.flatMap(() => [...at.series])\n",
				why: "Every declared series held by any member that writes, whether it writes the series' relation or not: a member that only reads the series, holding no lock, has its reads of it taken as exact while another call appends."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\treturn serieses.has(read.relation) ||\n",
				replacement: "\t\treturn false ||\n",
				why: "A read of a series under the call's own lock judged as a read outside every unit: metis's assign refused at AssignmentNumber's greatest number (`it reads rows of no one group`), the absence of a greater one (`absence negated`) and their count (`absence counted`), 39 faults over 13 members (census L8); and a positive read at a whole key placed as an immutable fact, the write beside it refused by the gate."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: '\t\tmode: "exclusive",\n',
				replacement: '\t\tmode: "shared",\n',
				why: "A series' lock borrowed shared: two appends read one greatest number at once and both take the next, which the series' key refuses one of, where the lock queues them."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\tconst borrows = [...gathered.values(), ...series]\n",
				replacement: "\tconst borrows = [...gathered.values()]\n",
				why: "A member that writes a series takes no lock while its reads of the series pass as held: two appends read one greatest number unordered."
			}
		]
	}
)
