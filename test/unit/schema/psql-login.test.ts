/**
 * A schema layer's psql logins (g.psqlLogin): each is written into its layer's description by name with the
 * principals it reads as, in name order, at least one (a login of none is no value of its type); no generated module
 * names it (the emit map holds no psql login).
 *
 * Oracle: the specification, g.psqlLogin's JSDoc and the description's PsqlLogin node.
 */

import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { SurfaceRefusal, parameterNames, surfaced } from "@bjornpagen/grizzle-schema/surface"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Order, Record as Rec, String as Str } from "effect"
import { repoRoot } from "#test/support/files.ts"

const validTimeouts = [1, 5_000, 30_000, 2_147_483_647] as const

/** A layer of one relation and two principals, and a psql login over both with an explicit statement timeout. */
const exportsOf = (statementTimeoutMillis: number): Record<string, unknown> => {
	const R = g.relation("R", { k: g.sha256 }, (r) => [r.k])
	const L = g.schema("L", [R], [])
	const writer = g.principal("writer", L, [], [R], [], [], [], [], [], [])
	const auditor = g.principal("auditor", L, [], [R], [], [], [], [], [], [])
	const desk = g.psqlLogin("desk", L, [writer, auditor], 4, statementTimeoutMillis)
	return { L, writer, auditor, desk }
}

export const aPsqlLoginIsDescribedByItsPrincipals = property.exhaust(
	finite((source) => source.draw(element(validTimeouts))),
	{
		needs: {},
		situations: [],
		check: () => (statementTimeoutMillis: number) =>
			Effect.sync(() => {
				const described = descOf(
					repoRoot,
					Arr.map(Rec.toEntries(exportsOf(statementTimeoutMillis)), ([name, value]) => ({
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
						connections: p.connections,
						statementTimeoutMillis: p.statementTimeoutMillis
					})),
					[
						{
							name: "desk",
							principals: ["auditor", "writer"],
							connections: 4,
							statementTimeoutMillis
						}
					],
					"the login, the principals it reads as, its connections, and its explicit statementTimeoutMillis"
				)
				assert.ok(
					Arr.every(input.emit.exports, (e) => e.name !== "desk"),
					"no generated module names a psql login"
				)
			}),
		oracle: { kind: "specification", name: "g.psqlLogin's JSDoc and the PsqlLogin node" },
		box: "a psql login of two principals with explicit statementTimeoutMillis across the valid PostgreSQL int4 range",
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

export const aPsqlLoginRequiresStatementTimeoutMillis = property.exhaust(
	finite((source) =>
		source.draw(element(["omitted 5th argument", "undefined 5th argument"] as const))
	),
	{
		needs: {},
		situations: [],
		check: () => (mode: "omitted 5th argument" | "undefined 5th argument") =>
			Effect.sync(() => {
				assert.equal(g.psqlLogin.length, 5, "g.psqlLogin declares 5 required parameters")
				assert.deepEqual(
					parameterNames(g.psqlLogin),
					["name", "layer", "principals", "connections", "statementTimeoutMillis"],
					"g.psqlLogin names statementTimeoutMillis as its required 5th parameter"
				)
				const R = g.relation("R", { k: g.sha256 }, (r) => [r.k])
				const L = g.schema("L", [R], [])
				const auditor = g.principal("auditor", L, [], [R], [], [], [], [], [], [])
				const guardedPsqlLogin: unknown = Reflect.get(surfaced(g), "psqlLogin")
				assert.ok(typeof guardedPsqlLogin === "function", "surfaced(g).psqlLogin is guarded")
				if (typeof guardedPsqlLogin !== "function") {
					return
				}
				let refused: unknown = undefined
				try {
					if (mode === "omitted 5th argument") {
						Reflect.apply(guardedPsqlLogin, undefined, ["desk", L, [auditor], 4])
					} else {
						Reflect.apply(guardedPsqlLogin, undefined, ["desk", L, [auditor], 4, undefined])
					}
				} catch (e) {
					refused = e
				}
				assert.ok(
					refused instanceof SurfaceRefusal &&
						Str.includes("g.psqlLogin takes 5 arguments")(refused.message) &&
						Str.includes("statementTimeoutMillis is missing")(refused.message),
					`g.psqlLogin without statementTimeoutMillis (${mode}) is refused with SurfaceRefusal GZ0103`
				)
			}),
		oracle: {
			kind: "specification",
			name: "g.psqlLogin requires statementTimeoutMillis as its 5th parameter (no library default)"
		},
		box: "omitting or passing undefined for g.psqlLogin's 5th argument",
		kept: [],
		kills: []
	}
)

const badTimeouts = [0, -1, 1.5, 2_147_483_648, Number.NaN, Number.POSITIVE_INFINITY] as const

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
		box: "zero, negative, fractional, above-int4, NaN, and Infinity statementTimeoutMillis",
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

export const separateInstallationsMayReuseRelationAndImportNames = property.exhaust(
	finite((source) =>
		source.draw(element(["cross-installation reuse", "same-installation duplicate"]))
	),
	{
		needs: {},
		situations: [],
		check: () => (mode) =>
			Effect.sync(() => {
				if (mode === "cross-installation reuse") {
					const Framework = g.relation("Framework", { id: g.str.bytes(64) }, (f) => [f.id])
					const pubFramework = g.publish("pubFramework", Framework, (f) => [f.id])
					const Pub = g.schema("Pub", [Framework], [pubFramework])
					const ImportedFramework = g.import(
						"Framework",
						{ publication: pubFramework, definition: g.sameBundle },
						(p) => [p.id],
						(f) => [f.id]
					)
					const Con = g.schema("Con", [ImportedFramework], [])
					const reader = g.principal("reader", Con, [], [], [], [], [], [], [], [])
					const grant = g.grant(pubFramework, [reader])
					const described = descOf(repoRoot, [
						{ module: "pub.schema.ts", export: "Pub", value: Pub },
						{ module: "con.schema.ts", export: "Con", value: Con },
						{ module: "con.schema.ts", export: "reader", value: reader },
						{ module: "con.schema.ts", export: "grant", value: grant }
					])
					assert.equal(
						described.kind,
						"described",
						"separate installations may share a relation name"
					)
					if (described.kind !== "described") {
						return
					}
					assert.equal(described.inputs.length, 2, "two installations described")
					return
				}
				const FrameworkA = g.relation("Framework", { id: g.str.bytes(64) }, (f) => [f.id])
				const FrameworkB = g.relation("Framework", { id: g.str.bytes(64) }, (f) => [f.id])
				const Base = g.schema("Base", [FrameworkA], [])
				const Above = g.layer("Above", [Base], [FrameworkB], [])
				const described = descOf(repoRoot, [
					{ module: "same.schema.ts", export: "Base", value: Base },
					{ module: "same.schema.ts", export: "Above", value: Above }
				])
				assert.equal(
					described.kind,
					"refused",
					"duplicate relation name in one installation is refused"
				)
				if (described.kind !== "refused") {
					return
				}
				assert.ok(
					Arr.some(described.refusals, (r) => r.code === "GZ0104"),
					"duplicate relation name in one installation refuses with GZ0104"
				)
			}),
		oracle: { kind: "specification", name: "per-installation duplicateNames scoping" },
		box: "cross-installation base relation + g.import sharing a bare name vs same-installation duplicate",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/desc-of.ts",
				original:
					"const installationListed = [...found.listing.entries()]\n\t\t.filter(([, s]) => inLayers.has(s.name))\n\t\t.map(([info]) => info)",
				replacement: "const installationListed = [...found.listing.keys()]",
				why: "Checking duplicateNames across all installations would reject a consumer installation importing a published relation under its bare name."
			}
		]
	}
)
