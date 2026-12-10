/**
 * A stored derived relation whose head marks an existence, `r.exists(source, bindings)` (ir/rel.ts MarkJoin), equals
 * its definition after every COMMIT, kept by the upkeep every stored relation's unit takes (analysis/theory/unit.ts
 * unitForm, founded where its unit is sealed): a head existence is read at both polarities, a row of its source gained
 * turning a fact's mark true and one lost turning it false, so its source's writes are captured beside its match's and
 * re-derive the units they touch, each a key of the stored relation, never its table.
 *
 * The box (marks-upkeep.fixtures.ts): metis's three flags, each one head term where metis stated two rules. Stretch
 * (SittingStretch, A2), a sitting's existence of Extended at its key; Marked (MemberMark, A9), a sitting's existence of
 * the query of its latest marking held on, which negates a later marking; FormReference (A5), a sealed package's form
 * and the existence of the query joining its members to the package's sheets. Two laws hold that a child of a sitting
 * not stretched holds a Plain row: child 2's over stored Stretch, child 3's over ChildStretch, each child and whether a
 * sitting of it is stretched, which is live, so its law reads its definition, the existence inlined under the law's
 * selection, a mark the law's filter reads. A drawn sequence of the owner's direct SQL
 * transactions inserts and deletes sittings, stretches and markings at three children's two sittings, flips a marking's
 * `on` in place, and founds packages, each transaction committed before the next.
 *
 * The oracle is PostgreSQL's: after each COMMIT, in one read-only snapshot, each flag's stored rows and its
 * definition's, the definition evaluated by the conservative lowering, which relies on no evidence and reads every
 * relation live (oracle/harness.ts).
 */
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type BudgetFeature,
	budgetGen,
	budgetRun,
	type MarksFeature,
	marksGen,
	marksRun,
	marksUpkeepTemplate
} from "#test/pg/derived/marks-upkeep.fixtures.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"

/** A flag stored beside its match keeps its mark after every COMMIT, whichever side the writes touch. */
export const aStoredRelationWhoseHeadMarksAnExistenceEqualsItsDefinitionAfterEveryCommit =
	property.explore(marksGen, {
		needs: { marks: Substrate.fresh(marksUpkeepTemplate) },
		situations: [
			"Stretch stored",
			"Marked stored",
			"FormReference stored",
			"a Stretch mark turned true",
			"a Stretch mark turned false",
			"a Marked mark turned true",
			"a Marked mark turned false",
			"a marking flipped in place",
			"a sitting inserted marked",
			"the law over a flag refused a write",
			"the law over the live flag refused a write"
		] satisfies ReadonlyArray<Reached<MarksFeature>>,
		check:
			({ marks }, c: Case<MarksFeature>) =>
			(writes) =>
				marks.pipe(
					Effect.flatMap((taken) =>
						Effect.provideService(marksRun(taken.value, writes, c), Substrate, taken.substrate)
					),
					Effect.scoped
				),
		oracle: {
			kind: "postgresql",
			name: "each flag's stored rows against its definition evaluated by the conservative lowering, in one snapshot after each COMMIT"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/theory/unit.ts",
				original: "\t\twalkedExprs(scalarHeads(r), unit, marking(at), imports, w)\n",
				replacement: "\t\tundefined\n",
				why: "A head existence is walked by no unit walk: no region reads its source's writes, so a stretch inserted under a stored sitting leaves Stretch's mark false."
			},
			{
				file: "packages/engine/src/analysis/theory/unit.ts",
				original: "\t\tfor (const e of [...r.where, ...scalarHeads(r)]) {\n",
				replacement: "\t\tfor (const e of r.where) {\n",
				why: "A head existence's source is no relation the stored relation reads: its writes are captured by no trigger, so a stretch's insert or delete leaves Stretch's mark as it was."
			},
			{
				file: "packages/engine/src/logical/props.ts",
				original: "\t\t\t\t\tmarkedBy(conditionColumns(reading.on, left.node.id), reading.mark)\n",
				replacement: "",
				why: "No column determines a mark: each flag's one key holds its mark beside its match's key."
			},
			{
				file: "packages/engine/src/check/params.ts",
				original: "\t[canonicalTag](): TaggedValue {\n",
				replacement: "\tunnamed(): TaggedValue {\n",
				why: "A parameter has no identity in a resolved Description's text: the unit step's existence, bound at its channels, is no text, and the upkeep's compile refuses it (MalformedDescription at bindings.child.cell)."
			}
		]
	})

/** A flag's upkeep and the law over a flag read live do the same few rows of work at a write however many children stand beside it. */
export const aFlagsUpkeepAtAWriteReadsTheRowsOfItsKeyAloneHoweverManyStandBesideIt =
	property.exhaust(budgetGen, {
		needs: { marks: Substrate.fresh(marksUpkeepTemplate) },
		situations: [
			"measured a stretch inserted",
			"measured a stretch deleted",
			"measured a sitting inserted",
			"measured a marking inserted",
			"measured a marking flipped",
			"measured a package founded"
		] satisfies ReadonlyArray<Reached<BudgetFeature>>,
		check:
			({ marks }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const { substrate, value } = yield* marks
					const session = yield* substrate.session({ ...ownerSession(), label: "marks budget" })
					yield* budgetRun(value, session, drawn, c)
				}).pipe(Effect.scoped),
		oracle: {
			kind: "universal",
			name: "a bound and invariance: each statement the judge runs at a write's COMMIT does the same work beside a few children and beside many, and at most eight rows of work for each row the write wrote"
		},
		box: "a stretch inserted or deleted, a sitting inserted, a marking inserted or flipped, or a package founded, beside 256 or 512 children and packages, then 1,024 or 2,048 more",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/theory/unit.ts",
				original: '\tmode === "region" && r.unit !== undefined\n',
				replacement: '\tmode === "region" && r.unit === undefined\n',
				why: "An upkeep reads its rule per unit of no region: each flag's statements read its definition whole at every write, every child's sittings and markings, the work growing with the children beside the write."
			}
		]
	})
