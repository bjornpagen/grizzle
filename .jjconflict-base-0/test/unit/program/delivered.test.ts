import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { buildSchema } from "#test/support/oracle/public/build.ts"
import {
	caseGen,
	caseSketchGen,
	type MixedForm,
	mixedForms,
	resolveCase
} from "#test/support/oracle/public/generate.ts"
import {
	checkRebuilt,
	checkRemovedKeys,
	checkRestated,
	type LayoutFeature,
	mixedRead,
	plantGen,
	type RebuiltFeature,
	type RestatedFeature,
	unplanted
} from "#test/unit/program/delivered.fixtures.ts"

/** Typed rows at bind refuse a stated delivery the facts break, and bind one the program proves. Its budget is its suite's before it was a property (test/unit/program/delivered.test.ts at 4ca3036a): 100 runs and 100 steered cases. */
export const typedRowsAtBindRefuseAStatedDeliveryTheFactsBreakAndBindOneTheProgramProves =
	property.explore(
		(source) => {
			const sketch = source.draw(caseSketchGen)
			const plant = source.draw(plantGen)
			return [source.draw(resolveCase(sketch)), plant] as const
		},
		{
			needs: {},
			budget: { floor: 25, steered: 100 },
			situations: [
				"one the facts break: refused",
				"one the program proves: bound"
			] satisfies ReadonlyArray<Reached<RestatedFeature>>,
			check:
				(_, notes: Case<RestatedFeature>) =>
				([c, plant]) =>
					Effect.sync(() => checkRestated(c, notes.note, plant)),
			oracle: {
				kind: "second-implementation",
				name: "the reference's children per parent (oracle/public/meaning.ts) and the program language's own proof (delivery.ts)"
			},
			kept: [
				{
					token: ReplayToken(
						"test/unit/program/delivered.test.ts#typedRowsAtBindRefuseAStatedDeliveryTheFactsBreakAndBindOneTheProgramProves:3.0:0.0.0.0.0.0.0.0.1.0.0.0.0.0.1.0.1.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.1.0.0.1.0.1.0.1.1.1.1.0.3.1.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.1.0.0.0.0.0.0.1.0.0.0.0.0.1.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.1"
					),
					reason:
						"SWEEP-WRITE on 40e581f (census 5's constant texts likewise): a set operation every arm of which its own conditions prove empty died on the binder's refusal, and an empty arm pruned from the text took a placeholder only it read, a slot the text no longer used; the set operation is an empty read, its first arm read `WHERE false`, and an empty arm reading a placeholder stays in the text read `WHERE false` beside its conditions (sql/bind.ts pruned, Binder body)",
					since: "2026-11-30"
				},
				{
					token: ReplayToken(
						"test/unit/program/delivered.test.ts#typedRowsAtBindRefuseAStatedDeliveryTheFactsBreakAndBindOneTheProgramProves:-:2.0.0.0.0.0.0.0.0.1.2.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.uca.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0"
					),
					reason:
						"a reflexive aggregate child with an attachment of its own, stated one, which the program proves, was refused",
					since: "2026-10-29"
				},
				{
					token: ReplayToken(
						"test/unit/program/delivered.test.ts#typedRowsAtBindRefuseAStatedDeliveryTheFactsBreakAndBindOneTheProgramProves:-:4.1.0.1.0.1.0.1.0.0.1.0.1.0.0.1.2.1.0.1.0.1.0.1.2.1.0.1.2.1.2.1.0.0.1.2.1.2.1.0.1.0.1.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.3.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.2.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.1.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0"
					),
					reason:
						"R2-IR-EXPR-3's rotating-stream red: attachment0, a count of the parent's child rows stated one, at a parent with none, which grizzle binds as its total fold's one row, count 0, and the public meaning, which built every child fold as one row a group, read as no child, so the facts broke the stated one (red at main 6cd4df78; meaning.ts headFoldOf)",
					since: "2026-12-10"
				}
			],
			kills: [
				{
					file: "test/support/oracle/public/meaning.ts",
					original: '\t\t? { kind: "total", parent: outer.parent }\n',
					replacement: '\t\t? { kind: "groups" }\n',
					why: "The meaning's child fold one row a group wherever it stands (headFoldOf): a stated-one count at a parent with no child row has no child by the reference, so grizzle's bound count 0 reads as a one the facts break."
				},
				{
					file: "packages/engine/src/runtime/read/record.ts",
					original: "\t\t\tif (!licenses(at.proved, field.delivery)) {",
					replacement: "\t\t\tif (false) {",
					why: "A stated one child is bound over layouts that do not prove exactly one, whose children the facts break, never refused at bind (runtime/read/record.ts)."
				}
			]
		}
	)

/** Typed rows at bind refuse a layout without one of the record's keys. Its budget is its suite's before it was a property (test/unit/program/delivered.test.ts at 4ca3036a): 60 runs and 60 steered cases. */
export const typedRowsAtBindRefuseALayoutWithoutOneOfTheRecordsKeys = property.explore(caseGen, {
	needs: {},
	budget: { floor: 15, steered: 60 },
	situations: ["column removed: refused", "attachment removed: refused"] satisfies ReadonlyArray<
		Reached<LayoutFeature>
	>,
	check: (_, notes: Case<LayoutFeature>) => (c) =>
		Effect.sync(() => checkRemovedKeys(c, notes.note, unplanted)),
	oracle: {
		kind: "specification",
		name: "a record binds only to layouts holding every one of its keys"
	},
	kept: [
		{
			token: ReplayToken(
				"test/unit/program/delivered.test.ts#typedRowsAtBindRefuseALayoutWithoutOneOfTheRecordsKeys:-:4.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.2.1.2.1.0.1.0.1.2.1.2.0.1.0.1.2.0.0.1.2.1.0.1.2.0.1.0.1.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.4.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.pa8.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.4.0"
			),
			reason:
				"SWEEP-WRITE on 40e581f (census 5's constant texts likewise): a set operation every arm of which its own conditions prove empty died on the binder's refusal, and an empty arm pruned from the text took a placeholder only it read, a slot the text no longer used; the set operation is an empty read, its first arm read `WHERE false`, and an empty arm reading a placeholder stays in the text read `WHERE false` beside its conditions (sql/bind.ts pruned, Binder body)",
			since: "2026-11-30"
		}
	],
	kills: [
		{
			file: "packages/engine/src/runtime/read/record.ts",
			original:
				'\tlayout.columns.get(key) ?? refuseLayout(key, "a column of the statement that delivers the record")',
			replacement: "\tlayout.columns.get(key) ?? -1",
			why: "A record key its layout lacks is read as absent, not refused at bind."
		}
	]
})

/** Typed rows at bind refuse to read a query rebuilt from its Description. Its budget is its suite's before it was a property (test/unit/program/delivered.test.ts at 4ca3036a): 40 runs and 40 steered cases. */
export const typedRowsAtBindRefuseToReadAQueryRebuiltFromItsDescription = property.explore(
	caseGen,
	{
		needs: {},
		budget: { floor: 10, steered: 40 },
		situations: [
			"rebuilt: refused",
			"rebuilt arm beside a typed arm: refused"
		] satisfies ReadonlyArray<Reached<RebuiltFeature>>,
		check: (_, notes: Case<RebuiltFeature>) => (c) =>
			Effect.sync(() => checkRebuilt(c, notes.note, unplanted)),
		oracle: {
			kind: "specification",
			name: "a query rebuilt from its Description has no decoder of its own"
		},
		kept: [
			{
				token: ReplayToken(
					"test/unit/program/delivered.test.ts#typedRowsAtBindRefuseToReadAQueryRebuiltFromItsDescription:3.0:4.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.0.1.0.1.0.1.2.1.0.1.0.1.0.1.2.1.0.0.1.0.1.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"SWEEP-WRITE on 40e581f (census 5's constant texts likewise): a set operation every arm of which its own conditions prove empty died on the binder's refusal, and an empty arm pruned from the text took a placeholder only it read, a slot the text no longer used; the set operation is an empty read, its first arm read `WHERE false`, and an empty arm reading a placeholder stays in the text read `WHERE false` beside its conditions (sql/bind.ts pruned, Binder body)",
				since: "2026-11-30"
			}
		],
		kills: [
			{
				file: "packages/engine/src/lower/conservative/group/index.ts",
				original:
					'\t\tcase "aggregateOnly":\n\t\t\treturn { rows: "oneRow", groupBy: [read.present] }\n',
				replacement:
					'\t\tcase "aggregateOnly":\n\t\t\treturn { rows: "grouped", groupBy: node.keys.map((k) => columnIn(read.bound, k)) }\n',
				why: "Arm mutant at packages/engine/src/lower/conservative/group/index.ts in groupingOf: an aggregate-only fold groups by its keys, of which it has none, so it is one row over no row of its input; the property fails (the census, lane TESTPOLICY2)."
			}
		]
	}
)

/** Typed rows at bind decode each heading group of a heterogeneous union as its own record. Its budget is its suite's before it was a property (test/unit/program/delivered.test.ts at 4ca3036a): 60 runs and 60 steered cases. */
export const typedRowsAtBindDecodeEachHeadingGroupOfAHeterogeneousUnionAsItsOwnRecord =
	property.explore(caseGen, {
		needs: {},
		budget: { floor: 15, steered: 60 },
		situations: mixedForms satisfies ReadonlyArray<Reached<MixedForm>>,
		check: (_, notes: Case<MixedForm>) => (c) =>
			Effect.sync(() => {
				const built = buildSchema(c.schema)
				for (const read of c.reads) {
					if (read.kind === "mixed") {
						mixedRead(c, read.root, built, notes.note)
					}
				}
			}),
		oracle: {
			kind: "second-implementation",
			name: "the reference's answer of each heading group (oracle/public/answer.ts)"
		},
		kept: [],
		kills: []
	})
