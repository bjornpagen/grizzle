import { assert } from "@bjornpagen/testing/assert"
import { type Case as CaseOf, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Result } from "effect"
import { decodePlan } from "#adapter/explain/plan.ts"
import type { Plan } from "#adapter/types/db.ts"
import { jsonText, trustedJson } from "#compiler/core/trusted.ts"
import type { ServedTables } from "#compiler/plan/serve.ts"
import { outputRows } from "#test/support/wire.ts"
import {
	all,
	caseGen,
	depthOf,
	installedJson,
	type PlanFeature,
	printed,
	projected
} from "#test/unit/adapter/explain.fixtures.ts"

/**
 * EXPLAIN (GENERIC_PLAN, SUMMARY, MEMORY, FORMAT JSON, VERBOSE) decoding keeps each node's type, estimates and children,
 * names what it reads by the served file, refuses what the file does not name, and keeps the planning's time and memory.
 *
 * Budget: its rotating stream runs its suite's 300 independent cases from before the conversion
 * (unit/adapter/explain-plan, Vitest at grizzle 4ca3036a); its space is aimed at each of its situations (caseGen), so
 * its steered phase is one case per situation, derived.
 */
export const eXPLAINFORMATJSONVERBOSEDecodingKeepsEachNodesTypeEstimatesAndChildrenNamesWhatItReadsByTheServedFileAndRefusesWhatTheFileDoesNotName =
	property.explore(caseGen, {
		needs: {},
		check: (_, k: CaseOf<PlanFeature>) => (c) =>
			Effect.sync(() => {
				const nodes = all(c.root)
				const installed = trustedJson<ServedTables>(jsonText(installedJson(c.tables)))
				const decoded = decodePlan(
					outputRows([
						[
							jsonText([
								{
									Plan: printed(c.root, c.bitmap),
									Planning: { "Memory Used": 18, "Memory Allocated": 24 },
									"Planning Time": 1.5
								}
							])
						]
					]),
					installed
				)
				const expected = projected(c, c.root)
				if (expected === undefined) {
					assert.ok(Result.isFailure(decoded), "a plan the file does not name is refused")
					k.note("a plan refused")
					if (Arr.some(nodes, (n) => n.read.kind === "temporary")) {
						k.note("a temporary table refused")
					}
				} else {
					assert.deepEqual(
						decoded,
						Result.succeed({
							planning: { ms: 1.5, memory: { usedKb: 18, allocatedKb: 24 } },
							plan: expected
						})
					)
					const plans = (plan: Plan): ReadonlyArray<Plan> => [
						plan,
						...Arr.flatMap(plan.children, plans)
					]
					const targets = Arr.map(plans(expected), (p) => p.on)
					if (Arr.some(targets, (t) => t.kind === "relation")) {
						k.note("a table read whole")
					}
					if (
						Arr.some(
							plans(expected),
							(p) => p.node !== "Bitmap Index Scan" && p.on.kind === "index"
						)
					) {
						k.note("an index scan")
					}
					if (Arr.some(plans(expected), (p) => p.node === "Bitmap Index Scan")) {
						k.note("a bitmap index scan under its heap")
					}
					if (Arr.some(targets, (t) => t.kind === "function")) {
						k.note("a scan of one function")
					}
					if (
						Arr.some(plans(expected), (p) => p.node === "Function Scan" && p.on.kind === "none")
					) {
						k.note("a scan of several functions")
					}
				}
				if (c.root.children.length === 0) {
					k.note("a leaf")
				}
				if (Arr.some(nodes, (n) => n.children.length > 1)) {
					k.note("a node with several children")
				}
				if (depthOf(c.root) >= 3) {
					k.note("nested three deep")
				}
				if (Arr.some(nodes, (n) => n.dropped.length > 0)) {
					k.note("members dropped")
				}
			}),
		oracle: {
			kind: "specification",
			name: "the plan tree's projection onto the Plan's documented fields, its targets named by the drawn installed tables"
		},
		budget: { floor: 75 },
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/explain/plan.ts",
				original: "\tfor (const node of nodes) {",
				replacement: "\tfor (const node of nodes.toReversed()) {",
				why: "A node's children are kept in reverse order."
			},
			{
				file: "packages/grizzle/src/adapter/explain/plan.ts",
				original:
					'\treturn Result.flatMap(namedOf(node["Relation Name"], node.Schema, installed), (named) =>',
				replacement:
					'\tconst first = Object.keys(own(installed, node.Schema) ?? {})[0] ?? node["Relation Name"]\n\treturn Result.flatMap(namedOf("Index Name" in node ? first : node["Relation Name"], node.Schema, installed), (named) =>',
				why: "An index node is read against the first table of its schema rather than the table it names, so it names the relation of another table of its schema, or is refused."
			},
			{
				file: "packages/grizzle/src/adapter/explain/plan.ts",
				original: '\tif (!("Relation Name" in node)) {\n\t\treturn Result.map(',
				replacement:
					'\tif (!("Relation Name" in node) || node.Schema === "pg_temp") {\n\t\treturn Result.map(',
				why: "A node of the session's temporary schema is read as reading nothing, as a format 8 carrier's was, rather than refused as a table the served file does not name."
			},
			{
				file: "packages/grizzle/src/adapter/explain/plan.ts",
				original:
					'\t\t\ton: { kind: "function", function: { schema: node.Schema, name: node["Function Name"] } },',
				replacement:
					'\t\t\ton: { kind: "function", function: { schema: "pg_catalog", name: node["Function Name"] } },',
				why: "A Function Scan's function is read in PostgreSQL's own schema whatever schema the plan names, so a declared function's call reads as one of PostgreSQL's of its name, and no test can tell machine's evaluation from another."
			},
			{
				file: "packages/grizzle/src/adapter/explain/plan.ts",
				original: '\tif ("Function Name" in node) {',
				replacement: '\tif ("Function Name" in node && node["Function Name"] === node.Schema) {',
				why: "A Function Scan names no function, read as reading nothing, as before the function target: a function's evaluation is no node a test can count."
			}
		]
	})
