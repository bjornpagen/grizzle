/**
 * A reference reads a parameter in a column's place only where every row holds that very value (the constant-column
 * pass, lower/optimize/propagate valuesOf): a union holds its column at a value only where every arm holds it there (the
 * meet), and an equality holds a column at its value only on a carrier whose equality is identity (ir/scalar.ts
 * equalityIsIdentity). The box: the marks of each key of a union of two arms, each projecting the key, an arm that holds
 * it at the parameter p and an arm that holds every session's key, in either order, or two arms that both hold it at p;
 * and a stored row read where its double precision column equals the parameter q, its stored -0 at q's 0, which a
 * float's equality holds equal and its identity tells apart, delivered with a projection that reads the column. The optimized lowering agrees with the conservative one, which reads every arm and every column as it stands
 * (lower/conservative): both deliver every mark of every session where one arm holds no value, the mark at p where both
 * hold p, which the pass reads by M's key at a = p and delivers as p (propagate.restrict and propagate.substitute), and
 * the stored -0, never q's 0. The optimizer's population (optimizer.test.ts) projects no parameter, so no
 * column of it is held at one; this box is the one that reaches the pass and the cases where a value is not held.
 *
 * Oracle: the conservative lowering on the same installation and facts, and the facts' own rows.
 *
 * The case `fenced` holds its column at p only through joins (a region binding a fenced read's a beside a read stated at
 * p, and an existence test against p projected): no reference there reads p, so the column keeps its lineage.
 *
 * Features: each case, and each of the pass's two rules, which the case both of whose arms hold p rests on.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { type Case as PropertyCase, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Order } from "effect"
import { canonicalTextOf } from "#compiler/core/canonical.ts"
import {
	casesSpace,
	type ConstantColumnsFeature,
	type ConstantColumnsCase,
	constantColumnsCase,
	constantColumnsCases,
	deliveredRows,
	passRules
} from "#test/pg/oracle/optimized/constant-columns.fixtures.ts"
import {
	agrees,
	differentialCase,
	plainDifferential,
	printDifferential
} from "#test/pg/oracle/optimized/support.ts"
import { namedPlacement, oracleProperty, PropertyFailed } from "#test/support/oracle/runner.ts"

const constantSituations = [...constantColumnsCases, ...passRules] as const satisfies ReadonlyArray<
	Reached<ConstantColumnsFeature>
>

/** A reference reads a parameter in a column's place only where every row holds that very value, both lowerings alike. */
export const aReferenceReadsAParameterInAColumnsPlaceOnlyWhereEveryRowHoldsThatVeryValue =
	oracleProperty(
		casesSpace,
		{
			situations: constantSituations,
			perturb: "planner",
			oracle: {
				kind: "second-implementation",
				name: "the conservative lowering on the same installation and facts, and the facts' own rows"
			},
			kept: [],
			/**
			 * Its budget:
			 *
			 * @limitKind derived
			 * @owner test/pg/oracle/optimized/constant-columns.test.ts
			 *   aReferenceReadsAParameterInAColumnsPlaceOnlyWhereEveryRowHoldsThatVeryValue
			 * @unit cases: the rotating stream's runs, and the steered phase's most
			 * @scope one search of this property in one run, on any run seed: its floor, its steered phase and its rotating
			 *   stream
			 * @derivation runs 3, the rotating stream's exploration as it stood, which no claim reads; steered, one case per
			 *   situation: its box is five cases, each a situation, and each situation is aimed at the case that reaches it
			 *   (constant-columns.fixtures.ts casesSpace), and the runner's turns aim a window's cases at distinct pending
			 *   situations (the toolchain's features.ts Turns), so none is pending after as many steered cases as there are
			 *   situations, where it was 12. Each kill's witness is a situation's case, the one its reason names: fenced's,
			 *   the first-arm union's, and zero's
			 */
			budget: { floor: 1, steered: constantSituations.length },
			kills: [
				{
					file: "packages/engine/src/lower/optimize/propagate/index.ts",
					original:
						'\t\t\t\t\t(holds === "joined" ||\n\t\t\t\t\t\tstatedAtEveryBinding(ed, node, classOf, classOf(v), value, of, valueOf))\n',
					replacement: "\t\t\t\t\ttrue\n",
					why: "A region variable holds its class's value wherever any binding holds it: the fenced read's a, held only through the join to the marks read at p, is read as p by the projection, and the join to p projected compares p with p, as edullm's take compared $98 with $98 over every package's nodes."
				},
				{
					file: "packages/engine/src/lower/optimize/propagate/index.ts",
					original: '\t\t\tif (holds === "joined") {\n\t\t\t\tconst right = of(node.right)\n',
					replacement: "\t\t\tif (true) {\n\t\t\t\tconst right = of(node.right)\n",
					why: "A semi-join's left column paired with a right column held at p holds p: the projection's a, held only through the existence test against p projected, is read as p above it, so the existence test compares p with p."
				},
				{
					file: "packages/engine/src/lower/optimize/propagate/index.ts",
					original: "\t\t\t\tfor (const [column, value] of rest.reduce(meet, first)) {\n",
					replacement: "\t\t\t\tfor (const [column, value] of first) {\n",
					why: "A union holds a column at the value its first arm holds it at, whatever its other arms hold: the marks of the keys of a union whose first arm projects p are read at M's a = p and delivered with k read as p, so every other session's marks are lost."
				},
				{
					file: "packages/engine/src/ir/scalar.ts",
					original:
						"const equalityIsIdentityOf = {\n\tint2: true,\n\tint4: true,\n\tint8: true,\n\tnumeric: true,\n\tfloat4: false,\n\tfloat8: false,\n",
					replacement:
						"const equalityIsIdentityOf = {\n\tint2: true,\n\tint4: true,\n\tint8: true,\n\tnumeric: true,\n\tfloat4: true,\n\tfloat8: true,\n",
					why: "A float's equality reads as identity: x = q holds x at q, so the projection delivers q's 0 for the stored -0."
				}
			],
			show: Formatter.format,
			check: (k: PropertyCase<ConstantColumnsFeature>) => (c: ConstantColumnsCase) =>
				Effect.gen(function* () {
					k.note(c)
					const placement = yield* namedPlacement("constcols")
					const o = yield* differentialCase(constantColumnsCase(c), {
						...plainDifferential,
						placement
					})
					for (const rule of passRules) {
						if (Arr.some(o.certificates, (c) => c.rule === rule)) {
							k.note(rule)
						}
					}
					/** Each row's key and mark, as text, in one order: the marks a lowering delivered, whatever its rows' order. */
					const marks = (rows: ReadonlyArray<ReadonlyArray<string | null>>) =>
						Arr.sort(
							Arr.map(rows, (r) => canonicalTextOf(r.slice(0, 2))),
							Order.String
						)
					if (
						c === "fenced" &&
						Arr.some(o.certificates, (x) => x.rule === "propagate.substitute")
					) {
						return yield* new PropertyFailed({
							report: `a reference read p where its column holds p only through a join\n${printDifferential(o)}`
						})
					}
					const delivered = marks(Arr.flatMap(o.conservative.statements, (s) => s.rows))
					if (
						!agrees(o) ||
						canonicalTextOf(delivered) !== canonicalTextOf(marks(deliveredRows(c)))
					) {
						return yield* new PropertyFailed({
							report: `a reference read a parameter where a row held another value\n${printDifferential(o)}`
						})
					}
				})
		},
		property.explore
	)
