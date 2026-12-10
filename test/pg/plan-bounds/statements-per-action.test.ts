/**
 * C6, statements per action bounded by its shape: a call sends its Db's prologue (the ledger's fence and the snapshot's
 * guard), a write's borrow statement, one statement per stratum its program orders and one fill per binding it carries past its stratum, a read one
 * statement in all, and nothing else (wire-laws.ts statementsPerAction): no stand-up past a session's first call of a
 * write, no carrier emptying, no delta bookkeeping (edullm's start, 130 top-level statements against a shape of 18),
 * and no fill of a member's facts for its borrow alone, whose statement binds its keys' arrays and nothing more
 * (wire-laws.ts borrowArrays). The bound is the shape's, computed from the program (wire-laws.ts borrowCount,
 * strataCount, carriedCount), never measured.
 *
 * Oracle: the wire (test/support/wire-tap.ts), every statement a write's second call on its session executes.
 *
 * Space: drawn shapes (shapes.ts), aimed, where no witness has yet, at a two-strata write (`strataShapeGen`), which a
 * drawn shape reaches only where one of its members draws a parent.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { boolean, element, type Gen, steeredAt } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect, Formatter, Option } from "effect"
import { type BoundFeature, boundCase } from "#test/pg/plan-bounds/observed.ts"
import { type ShapeSketch, shapeGen } from "#test/pg/plan-bounds/shapes.ts"
import { borrowArrays, statementsPerAction } from "#test/pg/plan-bounds/wire-laws.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/**
 * A shape whose write runs in two strata: a member keyed by (doc, k0) and a child of it, which the write's second
 * stratum inserts after its parent's (shapes.ts strataOf), each read by its document.
 */
const strataShapeGen: Gen<ShapeSketch> = (source) => ({
	members: [
		{
			keys: 1,
			values: source.draw(element([1, 2] as const)),
			mutable: source.draw(boolean),
			parent: Option.none()
		},
		{
			keys: source.draw(element([1, 2] as const)),
			values: source.draw(element([1, 2] as const)),
			mutable: source.draw(boolean),
			parent: Option.some(0)
		}
	],
	derived: [],
	reads: [
		{
			relation: { kind: "member", at: 0 },
			byKey: source.draw(boolean),
			via: "param",
			stated: "match"
		},
		{
			relation: { kind: "member", at: 1 },
			byKey: source.draw(boolean),
			via: "param",
			stated: "match"
		}
	],
	content: false,
	globalKey: false
})

/** A call sends its prologue, a statement per stratum and a fill per carried binding, and nothing else. */
export const aCallSendsItsPrologueAStatementPerStratumAndAFillPerCarriedBinding = property.explore(
	steeredAt(shapeGen, {
		"a two-strata write": strataShapeGen
	}),
	{
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: ["a carried binding", "a two-strata write"] satisfies ReadonlyArray<
			Reached<BoundFeature>
		>,
		check:
			({ substrate }, c: Case<BoundFeature>) =>
			(s) =>
				boundCase(
					s,
					c.note,
					(shape, o) => [...statementsPerAction(o), ...borrowArrays(shape, o)],
					"each call sends what its shape needs"
				).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: { kind: "postgresql", name: "the wire: every statement a call executes" },
		budget: { floor: 2, steered: 8 },
		show: Formatter.format,
		kept: [
			{
				token: ReplayToken(
					"test/pg/plan-bounds/statements-per-action.test.ts#aCallSendsItsPrologueAStatementPerStratumAndAFillPerCarriedBinding:-:0.0.0.1.0.0.0.0.1"
				),
				reason:
					"one member of one key and one value under a global key of its own, its key `k0` alone holding no field of Doc: its borrow site is learned, a lookup of the stored row at the written `k0`, whose placeholder the borrow statement binds beside the member's and the rank's, which wire-laws.ts borrowArrays bounded at the member's and the rank's alone; and the lookup is held under Doc's borrow, so its flight sends a guard after its borrow statement, a statement past the bound before wire-laws.ts guardCount counted it, and the guard, planned in observed.ts's frame where no borrow statement ran, read the locks it records unset, `''::text[]`, refused as malformed (SQLSTATE 22P02) before observed.ts's frame set them (runtime/explain.ts nothingRecorded)",
				since: "2026-12-02"
			},
			{
				token: ReplayToken(
					"test/pg/plan-bounds/statements-per-action.test.ts#aCallSendsItsPrologueAStatementPerStratumAndAFillPerCarriedBinding:3.0:0.0.0.0.0.0.0.0.0"
				),
				reason:
					"one mutable member of one key and one value: its borrow statement binds the member's key array and Doc's two lock facts, its class field and its rank (core/certificate.ts lockFactRoster), which wire-laws.ts borrowArrays bounded at the rank alone after f180b7432a gave each kind its class field's placeholder",
				since: "2026-12-10"
			}
		],
		kills: [
			{
				file: "packages/engine/src/core/certificate.ts",
				original: 'export const lockFactRoster = ["prefix", "rank"] as const\n',
				replacement: 'export const lockFactRoster = (["prefix", "rank"] as const).slice(1)\n',
				why: "The roster counts a lock kind's rank alone: the bound of a borrow statement's placeholders falls below the class field's and the rank's every kind binds, so every write's borrow statement is past it."
			},
			{
				file: "packages/engine/src/write/program/served.ts",
				original:
					'\t\t\tcompiled.readBacks.filter((read) => read.carried.kind === "sent").length,\n',
				replacement:
					'\t\t\tcompiled.readBacks.filter((read) => read.carried.kind === "sent").length +\n\t\t\t1,\n',
				why: "The compiler states one statement more than a call sends: every write's stated count is off its wire."
			},
			{
				file: "packages/engine/src/write/borrow/plan.ts",
				original: "\t\t\t\t\t\t\t\theading.filter((c) => fields.has(c.name)),\n",
				replacement: "\t\t\t\t\t\t\t\theading,\n",
				why: "A borrow statement binds a member's whole heading, as its writes read it: every value column of the facts it borrows at travels twice, in the borrow and in the write, past its keys' placeholders."
			},
			{
				file: "test/pg/plan-bounds/observed.ts",
				original:
					"\t\t\t\t\t\t\tconst emptied = Arr.isReadonlyArrayNonEmpty(j.settings)\n\t\t\t\t\t\t\t\t? [oneShotStatement(nothingRecorded(j.settings), [])]\n\t\t\t\t\t\t\t\t: []\n",
				replacement: "\t\t\t\t\t\t\tconst emptied = Arr.empty()\n",
				why: "The plans' frame sets nothing a flight's statements record for later ones (runtime/explain.ts nothingRecorded): a statement reading one back, planned where none of its flight ran, reads it unset (SQLSTATE 42704), or as the empty text an earlier frame's transaction left it at on the session, which no array's text is (22P02)."
			},
			{
				file: "packages/engine/src/write/program/slot-carriers.ts",
				original: '\t\tif (p.kind === "readBack" || p.step.kind === "borrow") {\n\t\t\tcontinue\n',
				replacement: '\t\tif (p.kind === "readBack") {\n\t\t\tcontinue\n',
				why: "A borrow statement is a reader of the slots whose keys it borrows at: the one-stratum write's one member's facts, read by its borrow and its write, are staged into a carrier its flight fills first, a statement past its shape's."
			}
		]
	}
)
