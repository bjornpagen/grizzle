/**
 * Every read a login serves carries exactly the footprint its program reads and the key its delivered rows prove:
 * what generate records so that no runtime, HTTP layer, client or OpenAPI document derives either again.
 *
 * Over generated public schemas (test/support/oracle/public), each extended by a drawn law level (laws.ts) holding a
 * derived relation, and live logins drawn over them (test/support/served-login.ts liveLoginGen), whose first role
 * reads that relation and, wherever a field may carry a claim, reads through its query entry at a key a parameter binds (a
 * world relation its plan inlines), each login compiled as generate compiles it (adapter/served/compile.ts
 * snapshotCompiled, then servedEntryOf) and its file read back from the JSON value its text parses to:
 *
 * - Footprint: each read member's served footprint is the one the program's base-level IR climbs to
 *   (test/support/served-routes.ts climbedFootprint), named as installed under its role's names. The program's IR is
 *   the one its plan reads (program/workload/compile.ts workloadQueryRead), and the oracle is a second implementation
 *   over the same logical analysis's fixed facts: from each Base up every path to a root, the column carrying each
 *   field climbs through the nodes that keep its value, and a field routes by a parameter that ties it on every path;
 *   logical/routes.ts footprintOf pushes what each node's consumers read down from the roots instead.
 * - Key: a read's served key is the fields of the completed orders its optimized root, an ordered result, delivers in,
 *   each once (program/served.ts templateKey; the oracle compiles the read's template again, since the served form
 *   holds no IR), total over its rows by the order completion (logical/order.ts, held by
 *   test/unit/analysis/logical/order.test.ts); a paged read's is the fields of its page's.
 */

import { type Reached } from "@bjornpagen/testing/features"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { caseSketchGen, resolveCase } from "#test/support/oracle/public/generate.ts"
import { lawLevelGen } from "#test/support/oracle/public/laws.ts"
import { drawnSchema, liveLoginGen } from "#test/support/served-login.ts"
import { type Feature, routesAndKeys } from "#test/unit/served/routes.fixtures.ts"

/**
 * A login's served reads carry the footprint their program reads, routed by the fields its parameters fix, and the key
 * their rows prove.
 *
 * Budget: its suite's count before the conversion (unit/served/routes: 60 independent cases and 0 steered, Vitest at
 * grizzle 4ca3036a).
 */
export const aLoginsServedReadsCarryTheFootprintTheirProgramReadsRoutedByTheFieldsItsParametersFixAndTheKeyTheirRowsProve =
	property.explore(
		(source) => {
			const sketch = source.draw(caseSketchGen)
			const level = source.draw(lawLevelGen)
			const schema = drawnSchema(source.draw(resolveCase(sketch)), level)
			return [schema, level, source.draw(liveLoginGen(schema))] as const
		},
		{
			needs: {},
			situations: [
				"a table a read routes by a parameter",
				"a table a read reads table-wide",
				"a read through a query entry",
				"an ordered read",
				"a paged read"
			] satisfies ReadonlyArray<Reached<Feature>>,
			check:
				(_, notes: Case<Feature>) =>
				([schema, level, roles]) =>
					Effect.suspend(() => routesAndKeys(schema, level, roles, notes.note)),
			oracle: {
				kind: "second-implementation",
				name: "the footprint climbed from each Base up the program's fixed facts (test/support/served-routes.ts), and the completed orders of the optimized root"
			},
			budget: { floor: 15, steered: 0 },
			kept: [
				{
					token: ReplayToken(
						"test/unit/served/routes.test.ts#aLoginsServedReadsCarryTheFootprintTheirProgramReadsRoutedByTheFieldsItsParametersFixAndTheKeyTheirRowsProve:-:4.1.0.1.0.1.0.0.1.0.1.0.1.0.1.0.1.0.1.2.1.0.0.1.2.1.0.1.0.1.0.1.0.1.2.0.1.0.1.2.0.1.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.4.0.0.0.0.0.pa8.0.0.pa8.0.0.pa8.0.0.0.4.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.2.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.xpn.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.11xc.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.1.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.2.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.cn4.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.guu.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.1.1.0.0.0.3.0.0.0.1.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.1.0.0.1.0.0.0"
					),
					reason:
						"a read matching Rel1x0 twice at one key, each match fixing range40 to a parameter of its own, whose region's occurrence holds both constants: range40 routes by the least name, p0_2, as the oracle climbs it (logical/routes.ts built the occurrence's constants into a Map, which kept the last, p0_3, red at main 5be7fcab)",
					since: "2026-12-08"
				}
			],
			kills: [
				{
					file: "packages/engine/src/logical/routes.ts",
					original:
						"\t\ttables.set(relation, new Map(routes.toSorted(([a], [b]) => compareStrings(a, b))))",
					replacement:
						"\t\ttables.set(relation, new Map(routes.toSorted(([a], [b]) => compareStrings(a, b)).slice(0, -1)))",
					why: "footprintOf drops each table's last routed field; the footprint property fails."
				},
				{
					file: "packages/engine/src/logical/routes.ts",
					original:
						"\t\ttables.set(relation, new Map(routes.toSorted(([a], [b]) => compareStrings(a, b))))",
					replacement:
						"\t\tconst [firstColumn] = (occurrences[0]?.heading ?? []).filter((c) => routable[c.type.carrier])\n\t\tconst [firstParam] = named.values()\n\t\tif (routes.length === 0 && firstColumn !== undefined && firstParam !== undefined) {\n\t\t\troutes.push([firstColumn.name, firstParam])\n\t\t}\n\t\ttables.set(relation, new Map(routes.toSorted(([a], [b]) => compareStrings(a, b))))",
					why: "footprintOf routes a table its program reads table-wide by its first column, under the program's first parameter; the footprint property fails (and routes-sound.test.ts's)."
				},
				{
					file: "packages/engine/src/logical/routes.ts",
					original:
						'\t\tgroupedSets(\n\t\t\toccurrence.constants.flatMap((c) =>\n\t\t\t\tc.expr.kind === "param" ? [[c.column, c.expr.param] as const] : []',
					replacement:
						'\t\tnew Map(\n\t\t\toccurrence.constants.flatMap((c) =>\n\t\t\t\tc.expr.kind === "param" ? [[c.column, new Set([c.expr.param]) as NonEmptyReadonlySet<ParamId>] as const] : []',
					why: "occurrenceReads builds an occurrence's constants into a Map again, which keeps a field's last parameter: the kept case's range40 routes by p0_3; the footprint property fails."
				},
				{
					file: "packages/engine/src/core/set.ts",
					original: "\t\tgroups.getOrInsertComputed(key, () => new Set()).add(member)",
					replacement: "\t\tgroups.set(key, new Set([member]))",
					why: "groupedSets keeps each key's last member alone, so every restriction logical/routes.ts builds keeps a column's last parameter: the kept case's range40 routes by p0_3; the footprint property fails."
				}
			]
		}
	)
