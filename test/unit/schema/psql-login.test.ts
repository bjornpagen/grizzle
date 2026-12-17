/**
 * A schema layer's psql logins (g.psqlLogin): each is written into its layer's description by name with the
 * principals it reads as, in name order, at least one (a login of none is no value of its type); no generated module
 * names it (the emit map holds no psql login).
 *
 * Oracle: the specification, g.psqlLogin's JSDoc and the description's PsqlLogin node.
 */

import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Order, Record as Rec } from "effect"
import { repoRoot } from "#test/support/files.ts"

const cases = ["default timeout", "explicit timeout"] as const
type Case = (typeof cases)[number]

/** A layer of one relation and two principals, and a psql login over both. */
const exportsOf = (which: Case): Record<string, unknown> => {
	const R = g.relation("R", { k: g.sha256 }, (r) => [r.k])
	const L = g.schema("L", [R], [])
	const writer = g.principal("writer", L, [], [R], [], [], [], [], [], [])
	const auditor = g.principal("auditor", L, [], [R], [], [], [], [], [], [])
	const desk =
		which === "default timeout"
			? g.psqlLogin("desk", L, [writer, auditor], 4)
			: g.psqlLogin("desk", L, [writer, auditor], 4, 5_000)
	return { L, writer, auditor, desk }
}

export const aPsqlLoginIsDescribedByItsPrincipals = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (which: Case) =>
			Effect.sync(() => {
				const described = descOf(
					repoRoot,
					Arr.map(Rec.toEntries(exportsOf(which)), ([name, value]) => ({
						module: "cases.schema.ts",
						export: name,
						value
					}))
				)
				assert.ok(described.kind !== "refused", "a psql login of two principals is described")
				const input = Option.getOrElse(Arr.head(described.inputs), () =>
					assert.fail("one installation")
				)
				const layer = Option.getOrElse(Arr.head(input.description.schemas), () =>
					assert.fail("the layer L")
				)
				assert.deepEqual(
					Arr.map(layer.psqlLogins, (p) => ({
						name: p.name,
						principals: Arr.sort(p.principals, Order.String),
						statementTimeoutMillis: p.statementTimeoutMillis
					})),
					[
						{
							name: "desk",
							principals: ["auditor", "writer"],
							statementTimeoutMillis: which === "default timeout" ? 30_000 : 5_000
						}
					],
					"the login, the principals it reads as, and its statementTimeoutMillis"
				)
				assert.ok(
					Arr.every(input.emit.exports, (e) => e.name !== "desk"),
					"no generated module names a psql login"
				)
			}),
		oracle: { kind: "specification", name: "g.psqlLogin's JSDoc and the PsqlLogin node" },
		box: "a psql login of two principals with default or explicit statementTimeoutMillis",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/desc-of.ts",
				original: "\t\t\t\tpsqlLogins.push(x.node)\n",
				replacement: "",
				why: "A psql login is dropped from its layer's description, so the installation grants no one its reads."
			},
			{
				file: "packages/schema/src/desc-of.ts",
				original: '\t"psqlLogin",\n',
				replacement: "",
				why: "A psql login is named in the emit map, a kind the engine's emit map has no slot for."
			}
		]
	}
)

const badTimeouts = [0, -1, 1.5, 2_147_483_648] as const

export const aPsqlLoginRefusesNonPositiveOrOverflowingStatementTimeout = property.exhaust(
	finite((source) => source.draw(element(badTimeouts))),
	{
		needs: {},
		situations: [],
		check: () => (bad: number) =>
			Effect.sync(() => {
				const R = g.relation("R", { k: g.sha256 }, (r) => [r.k])
				const L = g.schema("L", [R], [])
				const auditor = g.principal("auditor", L, [], [R], [], [], [], [], [], [])
				const desk = g.psqlLogin("desk", L, [auditor], 4, bad)
				const described = descOf(repoRoot, [
					{ module: "cases.schema.ts", export: "L", value: L },
					{ module: "cases.schema.ts", export: "auditor", value: auditor },
					{ module: "cases.schema.ts", export: "desk", value: desk }
				])
				assert.equal(described.kind, "refused", `statementTimeoutMillis ${String(bad)} is refused`)
				assert.ok(
					described.kind === "refused" && Arr.some(described.refusals, (r) => r.code === "GZ0102"),
					"invalid statementTimeoutMillis refuses with GZ0102"
				)
			}),
		oracle: { kind: "specification", name: "g.psqlLogin statementTimeoutMillis bounds (GZ0102)" },
		box: "zero, negative, fractional, and above-int4 statementTimeoutMillis",
		kept: [],
		kills: []
	}
)

export const aSqlOnlyMcpEndpointIsDescribedWithEmptyTools = property.exhaust(
	finite((source) => source.draw(element(["sql-only mcp door"]))),
	{
		needs: {},
		situations: [],
		check: () => () =>
			Effect.sync(() => {
				const Log = g.relation("Log", { statement: g.str.bytes(200) }, (l) => [l.statement])
				const L = g.schema("L", [Log], [])
				const audit = g.updateProgram(
					"audit",
					L,
					g.call,
					g
						.transition(L)
						.params({ rows: g.relationParam({ statement: g.str.bytes(200) }) })
						.changes((u, p) => [u.insert(Log, p.rows)]),
					[],
					[],
					() => []
				)
				const staff = g.principal(
					"staff",
					L,
					[],
					[],
					[audit],
					[],
					[],
					[g.policy(Log, g.allTuples)],
					[],
					[]
				)
				const reader = g.psqlLogin("reader", L, [staff], 4, 2_000)
				const door = g.mcp(
					"sqlDoor",
					L,
					"SQL",
					"SQL only.",
					g.appsRead,
					[],
					[g.sqlTool(reader, 1_000, audit)],
					[]
				)
				const described = descOf(repoRoot, [
					{ module: "cases.schema.ts", export: "L", value: L },
					{ module: "cases.schema.ts", export: "audit", value: audit },
					{ module: "cases.schema.ts", export: "staff", value: staff },
					{ module: "cases.schema.ts", export: "reader", value: reader },
					{ module: "cases.schema.ts", export: "door", value: door }
				])
				assert.ok(described.kind !== "refused", "SQL-only MCP door describes cleanly")
				const [input] = described.inputs
				if (input === undefined) {
					return assert.fail("one installation")
				}
				const [layer] = input.description.schemas
				const [ep] = layer.endpoints
				if (ep === undefined) {
					return assert.fail("one endpoint")
				}
				assert.equal(ep.kind, "mcp", "MCP endpoint")
				assert.deepEqual(
					ep.kind === "mcp" ? { tools: ep.tools, sqlTools: ep.sqlTools } : null,
					{ tools: [], sqlTools: [{ login: "reader", budget: 1_000, audit: "audit" }] },
					"SQL-only MCP door carries tools: [] and its sqlTool"
				)
			}),
		oracle: { kind: "specification", name: "g.mcp SQL-only door description" },
		box: "a SQL-only g.mcp door with tools: [] and one sqlTool",
		kept: [],
		kills: []
	}
)
