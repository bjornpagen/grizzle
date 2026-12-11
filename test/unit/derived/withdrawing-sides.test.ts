/**
 * A stored relation's upkeep names the sides of its holders' writes that can withdraw a row of it, as its form's own
 * proof gives them (analysis/theory/unit.ts StoredUpkeep `withdrawing`): a delta form's loss's sides (analysis/theory/
 * upkeep.ts lossSides), a counted form's at each holder read's polarity (unit.ts withdrawingOf): the rows a holder read
 * positively loses, but a closed holder's, which no served write removes, and the rows a holder read negatively gains.
 * The borrow rules read them as the writes that make a row of it absent (analysis/isolation/borrows.ts
 * borrowInstallation), so a law needing a row of it absent is faulted only where some role makes it so
 * (stored-absent.test.ts).
 *
 * The box, after metis's SittingEnd (qti-pie ledger part-ends.ts: a part's end, beside its session, at the test's last
 * part): a learner's visits, Visit(child, n), and their blocks, Block(child, n), each closed or open (mutable), and the
 * stored relation Held in the learner's unit: each visit (`positive`); each visit of a learner whose first visit,
 * numbered 0, is there (`joined`); each visit no block is of, at the visit (`negated`) or anywhere of the learner
 * (`negated at the learner`); each learner's count of visits (`counted`); or each visit and each block, a query of two
 * rules kept as a stored relation of its own (`either`): 6 × 2 × 2 = 24 cases.
 *
 * Oracle: the specification. Held's upkeep withdraws by Visit's removed rows exactly where Visit is open, by its added
 * rows too where Held counts them, and by Block's added rows exactly where the shape negates it, whether Block is closed
 * or not; `either`'s Held by its stored rules' removed rows alone, and those rules by Visit's and Block's removed rows
 * where each is open; by no other side. Its lineage (StoredUpkeep `lineage`) pairs each of Held's fields with the field
 * of a holder that holds it at every occurrence of the holder: Visit's child and n, and Block's where the shape reads
 * Block at them; Visit's child alone where Held reads Visit again at its first visit or counts the visits; and the
 * stored rules' child and n in `either`, whose rules hold them at Visit's and Block's.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { type Case as PropertyCase, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option } from "effect"
import type { HolderSide, Lineage, StoredUpkeep } from "#compiler/analysis/theory/unit.ts"
import { Logic } from "#compiler/public/compute.ts"
import { domain, int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { derived, mutable, relation, schema, unit } from "#compiler/public/schema.ts"
import { succeeded } from "#test/support/assert.ts"
import { compiledOf } from "#test/support/unit/analysis/theory/rule-query.fixtures.ts"

type Holding = "closed" | "open"

interface Case {
	readonly shape:
		| "positive"
		| "joined"
		| "negated"
		| "negated at the learner"
		| "counted"
		| "either"
	readonly visit: Holding
	readonly block: Holding
}

type Feature =
	| Case["shape"]
	| `${StoredUpkeep["form"]["kind"]} form`
	| "Visit closed"
	| "Visit open"
	| "Block closed"
	| "Block open"

const caseGen: Gen<Case> = (s) => ({
	shape: s.draw(
		element([
			"positive",
			"joined",
			"negated",
			"negated at the learner",
			"counted",
			"either"
		] as const)
	),
	visit: s.draw(element<Holding>(["closed", "open"])),
	block: s.draw(element<Holding>(["closed", "open"]))
})

const childKey = Symbol("Child")
/** A learner, by a number of its own type. */
const Child = domain(childKey, "Child", int4)

/** A learner's visit, numbered. */
const Visit = relation("Visit", { child: Child, n: int4 }, ["child", "n"])
/** A block of a learner's visit. */
const Block = relation("Block", { child: Child, n: int4 }, ["child", "n"])

/** The base of a case: the learner's unit, Visit and Block each open where the case opens it. */
const baseOf = (c: Case) =>
	schema(
		"Withdrawing",
		[Visit, Block],
		[
			unit("Learner", { child: Child }, "keyed"),
			...(c.visit === "open" ? [mutable(Visit)] : []),
			...(c.block === "open" ? [mutable(Block)] : [])
		]
	)

/**
 * Held over `base`: each visit of a number not below 0, a condition, so Held is no copy of Visit's rows (analysis/
 * derived/storage.ts copiedRelation) and is stored; each such visit no block is of, at the visit or at any visit of the
 * learner; or each learner's count of visits.
 */
const heldOf = (c: Case, base: ReturnType<typeof baseOf>) => {
	/** Each visit and each block, a query of two rules, which no delta form reads (analysis/theory/upkeep.ts). */
	const seen = query(base)
		.rule((r) => {
			const { child, n } = v(Visit, "seenVisit")
			return r.match(Visit, { child, n }).find({ child, n })
		})
		.rule((r) => {
			const { child, n } = v(Block, "seenBlock")
			return r.match(Block, { child, n }).find({ child, n })
		})
	switch (c.shape) {
		case "positive":
			return derived(
				"Held",
				query(base).rule((r) => {
					const { child, n } = v(Visit, "visit")
					return r.match(Visit, { child, n }).where(Logic.ge(n, 0)).find({ child, n })
				})
			)
		case "joined":
			return derived(
				"Held",
				query(base).rule((r) => {
					const { child, n } = v(Visit, "visit")
					return r
						.match(Visit, { child, n })
						.match(Visit, { child, n: 0 })
						.where(Logic.ge(n, 0))
						.find({ child, n })
				})
			)
		case "negated":
			return derived(
				"Held",
				query(base).rule((r) => {
					const { child, n } = v(Visit, "visit")
					return r
						.match(Visit, { child, n })
						.where(Logic.ge(n, 0), r.not(Block, { child, n }))
						.find({ child, n })
				})
			)
		case "negated at the learner":
			return derived(
				"Held",
				query(base).rule((r) => {
					const { child, n } = v(Visit, "visit")
					return r
						.match(Visit, { child, n })
						.where(Logic.ge(n, 0), r.not(Block, { child }))
						.find({ child, n })
				})
			)
		case "counted":
			return derived(
				"Held",
				query(base).rule((r) => {
					const { child, n } = v(Visit, "visit")
					return r.match(Visit, { child, n }).find({ child, visits: r.count() })
				})
			)
		case "either":
			return derived(
				"Held",
				query(base).rule((r) => {
					const { child, n } = v(seen, "seen")
					return r.match(seen, { child, n }).where(Logic.ge(n, 0)).find({ child, n })
				})
			)
	}
}

const schemaOf = (c: Case) => {
	const base = baseOf(c)
	return schema.extend([base], "WithdrawingHeld", [heldOf(c, base)], [])
}

/** The sides the oracle expects Held's upkeep to withdraw by, in Held's holders' order. */
const expected = (c: Case): ReadonlyArray<HolderSide> => [
	...(c.visit === "open" ? [{ relation: "Visit", side: "removed" as const }] : []),
	...(c.shape === "counted" ? [{ relation: "Visit", side: "added" as const }] : []),
	...(c.shape === "negated" || c.shape === "negated at the learner"
		? [{ relation: "Block", side: "added" as const }]
		: []),
	...(c.shape === "either" && c.block === "open"
		? [{ relation: "Block", side: "removed" as const }]
		: [])
]

const sidesOf = (sides: ReadonlyArray<HolderSide>): ReadonlyArray<string> =>
	Arr.map(sides, (s) => `${s.relation} ${s.side}`)

const lineageText = (lineage: Lineage): ReadonlyArray<string> =>
	Arr.flatMap([...lineage], ([holder, fields]) =>
		Arr.map([...fields], ([field, at]) => `${holder}.${at} holds ${field}`)
	)

/** The holders' fields the oracle expects to hold each of Held's in every derivation, `seen` the stored rules of either. */
const lineageExpected = (c: Case, seen: ReadonlyArray<string>): ReadonlyArray<string> => {
	switch (c.shape) {
		case "positive":
			return ["Visit.child holds child", "Visit.n holds n"]
		case "joined":
		case "counted":
			return ["Visit.child holds child"]
		case "negated":
			return [
				"Visit.child holds child",
				"Visit.n holds n",
				"Block.child holds child",
				"Block.n holds n"
			]
		case "negated at the learner":
			return ["Visit.child holds child", "Visit.n holds n", "Block.child holds child"]
		case "either":
			return Arr.flatMap(seen, (s) => [`${s}.child holds child`, `${s}.n holds n`])
	}
}

/** A stored relation's upkeep withdraws by exactly the sides that can remove a row of it. */
export const aStoredRelationsUpkeepWithdrawsByExactlyTheSidesThatCanRemoveARowOfIt =
	property.exhaust(finite(caseGen), {
		box: "metis's SittingEnd: Held(child, n) stored in the learner's unit over Visit(child, n), each visit or each visit no Block(child, n) is of, Visit and Block each closed or open",
		needs: {},
		situations: [
			"positive",
			"joined",
			"negated",
			"negated at the learner",
			"counted",
			"either",
			"delta form",
			"counted form",
			"Visit closed",
			"Visit open",
			"Block closed",
			"Block open"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, k: PropertyCase<Feature>) => (c: Case) =>
			Effect.sync(() => {
				k.note(c.shape)
				k.note(c.visit === "closed" ? "Visit closed" : "Visit open")
				k.note(c.block === "closed" ? "Block closed" : "Block open")
				const artifacts = succeeded(compiledOf(schemaOf(c)), "every schema of the box compiles")
				const upkeep = defined(
					Option.getOrUndefined(
						Arr.findFirst(artifacts.laws.theory.upkeeps, (u) => u.relation === "Held")
					),
					`${Formatter.format(c)}: Held is stored`
				)
				k.note(`${upkeep.form.kind} form`)
				/** The stored relation the "either" shape's two rules are kept as, its canonical name's. */
				const seen = Arr.flatMap(artifacts.laws.theory.upkeeps, (u) =>
					u.relation === "Held" ? [] : [u]
				)
				assertThat(
					sidesOf(upkeep.withdrawing),
					multisetOf(
						sidesOf(
							c.shape === "either"
								? Arr.map(seen, (u) => ({ relation: u.relation, side: "removed" as const }))
								: expected(c)
						)
					),
					`${Formatter.format(c)}: the sides Held's upkeep withdraws by`
				)
				assert.equal(
					seen.length,
					c.shape === "either" ? 1 : 0,
					`${Formatter.format(c)}: the stored rules of either`
				)
				for (const u of seen) {
					assertThat(
						sidesOf(u.withdrawing),
						multisetOf(sidesOf(expected(c))),
						`${Formatter.format(c)}: the sides the stored rules of either withdraw by`
					)
					assertThat(
						lineageText(u.lineage),
						multisetOf([
							"Visit.child holds child",
							"Visit.n holds n",
							"Block.child holds child",
							"Block.n holds n"
						]),
						`${Formatter.format(c)}: the lineage of the stored rules of either`
					)
				}
				assertThat(
					lineageText(upkeep.lineage),
					multisetOf(
						lineageExpected(
							c,
							Arr.map(seen, (u) => u.relation)
						)
					),
					`${Formatter.format(c)}: the lineage of Held's upkeep`
				)
			}),
		oracle: {
			kind: "specification",
			name: "a stored relation withdraws by an open holder's removed rows where it reads the holder positively, and by a holder's added rows where it reads it under a negation, by no other side"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/theory/unit.ts",
				original:
					'\t\t\t\t(side === "removed" && isClosedRelation((name) => relations.get(name), r.relation)) ||\n',
				replacement: "\t\t\t\tfalse ||\n",
				why: "A closed holder's removed rows read as some write's: a count of closed visits read as losing rows no served write removes, so a law over it stays refused, as metis's award key over SittingEnd was."
			},
			{
				file: "packages/engine/src/analysis/theory/upkeep.ts",
				original: "\t\twithdrawing: lossSides(lostSides),\n",
				replacement: "\t\twithdrawing: [],\n",
				why: "A delta form read as withdrawing by no side: a visit an open Visit loses, or a block Block gains, leaves its stored row unwithdrawn in the borrow rules' eyes, so a law needing it absent goes unfaulted."
			},
			{
				file: "packages/engine/src/analysis/theory/unit.ts",
				original: '\t\t\t\t\t\t\tif (e.kind === "var" && e.var === v) {\n',
				replacement: '\t\t\t\t\t\t\tif (e.kind === "var") {\n',
				why: "Any field of a holder read as holding any of the stored relation's: Visit's child read as holding Held's n, so a law over Held at n borrowed at a visit's child would read every visit's withdrawal as its own row's."
			},
			{
				file: "packages/engine/src/analysis/theory/unit.ts",
				original:
					"\t\t\t\t\tconst root = rooted === undefined ? undefined : found.roots[rooted.root]\n",
				replacement: "\t\t\t\t\tconst root = rooted === undefined ? undefined : found.roots[0]\n",
				why: "Each occurrence read against the first rule's head: either's Block rule read against its Visit rule, whose head holds none of Block's variables, so Block's lineage in the stored rules is lost and a law over them at a block borrows none of its rows."
			},
			{
				file: "packages/engine/src/analysis/theory/unit.ts",
				original: "\t\t\t\t.filter((pair) => rest.every((p) => p.has(pair)))\n",
				replacement: "\t\t\t\t.filter(() => true)\n",
				why: "One occurrence of a holder read for all: joined's Held, which reads Visit again at the learner's first visit, read as holding n at Visit's n, though a write of the first visit withdraws Held's every n of the learner."
			}
		]
	})
