/**
 * A containment into a derived relation that matches a variant's arm is judged by a probe of each table it reads at the
 * arm's field, through an index the installation holds on that field: metis's TakeOfAStandingScript in miniature
 * (arm-probe.fixtures.ts), every take's script a standing one, StandingScript the union of the scripts an agreed part
 * script speaks and those a resolution speaks, each read through the spoken arm of the part's Said, a variant cell. The
 * judge's probe states `(said)."tag" = <spoken's code> AND (said).<the script's attribute> = <the take's script>`
 * (lower/conservative/expr/variant.ts lowerVariant), a computed key of each table (sql/bind.ts withComputedKeys) that
 * the binding asks an index for and index planning creates, a B-tree over the attribute sized as the arm's field is
 * declared (ir/physical.ts variantAttributesOf), so a probe is one descent: O(log n) where a whole read of either
 * table is O(n) per take. At grizzle 79943d0c the attribute was no node of a function of the row (sql/requests.ts
 * rowNode), so the equality was neither a key nor a missed index: the probe read each table whole under its advice
 * (`SEQ_SCAN`), at every take.
 *
 * Each case: the tables empty (never vacuumed) or loaded with 20,000 parts and ANALYZEd; three takes inserted by one
 * statement; the judged statements over Take's side of news explained as the judge runs them (test/support/judge.ts
 * judgeRun), under their routine's advice, or under none, PostgreSQL 19.0 planning them by its estimates alone, so the
 * index is one its planner matches (indxpath.c match_clause_to_indexcol: the probe's FieldSelect equal to the index's
 * expression). Oracle: the bound: every scan of either table is an index scan, of at most one descent per take, reading
 * at most one row per take.
 */
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Order } from "effect"
import {
	armCases,
	armProbeTemplate,
	armScans,
	type ArmFeature,
	featureOf,
	RELATIONS
} from "#test/pg/laws/arm-probe.fixtures.ts"
import { seatIn } from "#test/support/pg/fin/installed.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** The node kinds a probe through an index is. */
const probes: ReadonlySet<string> = new Set(["Index Scan", "Index Only Scan"])

/**
 * A take is judged by one descent of an index on the arm's field of each table its standing scripts are read from,
 * advised or not, empty or analyzed.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aContainmentIntoAVariantArmsFieldIsJudgedByOneIndexDescentPerTakeOfEachTableItReads =
	property.exhaust(
		finite((s) => s.draw(element(armCases))),
		{
			needs: { fresh: Substrate.fresh(armProbeTemplate) },
			situations: Arr.map(armCases, featureOf) satisfies ReadonlyArray<Reached<ArmFeature>>,
			check:
				({ fresh }, c) =>
				(drawn) =>
					fresh.pipe(
						Effect.flatMap((taken) =>
							Effect.provideService(
								Effect.gen(function* () {
									const seat = yield* seatIn(taken, RELATIONS, "arm_probe")
									const { scans, takes } = yield* armScans(seat, drawn)
									const where = `${featureOf(drawn)}: ${Formatter.format(scans)}`
									assert.deepEqual(
										Arr.sort([...new Set(Arr.map(scans, (s) => s.relation))], Order.String),
										["PartResolution", "PartScript"],
										`${where}: the judge probes both tables`
									)
									for (const s of scans) {
										assert.ok(
											Arr.every(s.nodes, (n) => probes.has(n)),
											`${where}: ${s.relation} is probed through an index`
										)
										assert.ok(
											s.descents <= takes,
											`${where}: ${s.relation} descended at most once per take`
										)
										assert.ok(
											s.rows <= takes,
											`${where}: ${s.relation} read at most a row per take`
										)
									}
									c.note(featureOf(drawn))
								}),
								Substrate,
								taken.substrate
							)
						),
						Effect.scoped
					),
			oracle: {
				kind: "universal",
				name: "bound: each table a take's containment probes is read by an index scan of at most one descent and one row per take"
			},
			box: "the four cases: the tables empty or 20,000 parts analyzed, the judged statements under their advice or none",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/sql/requests.ts",
					original: '\t\tcase "attribute":\n\t\t\treturn true\n',
					replacement: '\t\t\treturn true\n\t\tcase "attribute":\n\t\t\treturn false\n',
					why: "A composite's attribute is no node of a function of the row, as at 79943d0c: the probe's equality of the arm's field is neither a computed key nor a missed index, a filter of each table read whole at every take."
				},
				{
					file: "packages/engine/src/ir/physical.ts",
					original: '\t\t\t? { attribute, base: at, kind: "sized", datum }\n',
					replacement: '\t\t\t? { attribute, base: at, kind: "unsized" }\n',
					why: "No bound sizes a variant's attribute: the script's attribute is a key no B-tree entry holds, a filter beside the B-tree on agreed, so each probe of PartScript reads every agreed part."
				},
				{
					file: "packages/engine/src/physical/indexes/coverage.ts",
					original:
						"\t\t\tconst held = read === undefined ? undefined : entryOf(relation.attributes, keyTermText(read))\n",
					replacement: "\t\t\tconst held: undefined = undefined\n",
					why: "Coverage sizes no attribute where the binding does: the request the binding asks over the script's attribute is refused as UnrepresentableKey, and the schema does not install."
				}
			]
		}
	)
