/**
 * The crossing property's schema as grizzle 95f9bdfb spells it, and the facts a case writes into it (crossing.test.ts).
 * The same schema as this grizzle states it is test/support/pg/cli/fixture.ts crossing.
 *
 * The schema is qti-pie-shaped and metis-shaped at once where the record's crossings act: a closed roster keyed by a
 * text, a closed relation over it, a unit over its relation, mutable inside it, a CHECK reading the closed relation, a
 * unit-local stored derived relation kept by its rule capture triggers (core/crossing.ts capturesAlone), checks on the
 * derived relation, and a served query whose filters draft expression indexes over round and trunc. The cutover installs
 * a constant of each form a record before constants' bodies held by its header alone (core/crossing.ts
 * constantsByBody): the roster's SQL constants, the closed relation Heft's literal packs, and the CHECK Heavy's row
 * function, a PL/pgSQL constant. The draft holds each SQL constant and pack to its target's signature; it drops the row
 * function, as it drops every PL/pgSQL constant of the cutover: the cutover's only PL/pgSQL constants are row functions
 * (its physical/ddl/row-functions.ts), and since 3f5f30b4 a row function is named by definitionDigest, never by the
 * cutover's digest of its definition, so no row function of the cutover's is one of this grizzle's names.
 */
import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import { assert } from "@bjornpagen/testing/assert"
import {
	Array as Arr,
	Effect,
	FileSystem,
	Option,
	Predicate,
	Record as Rec,
	String as Str
} from "effect"
import { quoteIdent } from "#compiler/core/text.ts"
import { jsonText, trusted, trustedJson } from "#compiler/core/trusted.ts"
import { keylessPins, pinnedMigrate } from "#test/pg/migrate/v1-adoption.fixtures.ts"
import { repoRoot } from "#test/support/files.ts"
import { generatedDrafting } from "#test/support/install-migrate.ts"
import { parsedKey } from "#test/support/kernel/key.ts"
import { fromEmpty, noDeclarations } from "#test/support/migrate/kit.ts"
import { crossing } from "#test/support/pg/cli/fixture.ts"
import { treeBin } from "#test/support/pg/migrate/previous.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * The harness's configuration as the cutover's configuration states it (previous.ts Tree): its migrations directory
 * and role prefix bytes; its connection's driver, database and role; its transport but for the routing and credential
 * the cutover's has not, whose password the cutover's connection holds; and each login's sign-in, every secret wrapped
 * again as the cutover's.
 */
export const cutoverMembers: ReadonlyArray<string> = [
	"\tmigrations: base.migrations,",
	"\trolePrefixBytes: base.rolePrefixBytes,",
	"\tconnection: Effect.map(base.connection, (c) => {",
	"\t\tconst { routing, credential, ...transport } = c.transport",
	"\t\treturn {",
	"\t\t\tdriver: c.driver,",
	"\t\t\ttransport,",
	"\t\t\tdatabase: c.database,",
	"\t\t\trole: c.role,",
	"\t\t\tpassword: (role) => Effect.map(credential.password(role), own),",
	"\t\t\tsignIn: (role) => Effect.map(c.signIn(role), (s) => ({ ...s, password: own(s.password) }))",
	"\t\t}",
	"\t}),"
]

/** This grizzle's plan of the crossing property's schema under `name` at `stage` (test/support/pg/cli/fixture.ts
 * crossing), drafted from nothing. */
export const crossingPlanOf = (name: string, stage: "repinned" | "followed up") =>
	Effect.map(
		generatedDrafting(
			{
				schema: crossing(name, stage).schema,
				logins: [crossing(name, stage).server],
				declarations: noDeclarations
			},
			{
				key: parsedKey(name),
				previous: fromEmpty,
				step: 1
			}
		),
		(drafted) => drafted.plan
	)

/** A plan of the crossing property's schema (crossingPlanOf). */
type CrossingPlan = Effect.Success<ReturnType<typeof crossingPlanOf>>

/**
 * The schema the cutover gave a level this grizzle installs as `schema` under `key`: the level's own name, before keys
 * led every schema of an installation (`<key>_<level>`).
 */
export const cutoverSchemaOf = (key: string, schema: string): string => {
	const lead = `${key}_`
	assert.ok(Str.startsWith(lead)(schema), `the schema ${schema} is led by its key ${key}`)
	return Str.slice(lead.length)(schema)
}

/**
 * The items `items` written into an installation the cutover installed under `key`, before the crossing, as the
 * substrate's superuser: each an INSERT of its values as parameters into the columns of `plan`'s Item, each value taking
 * the type the cutover gave its column, a domain of this grizzle's no part of that installation; the kind by its code in
 * the roster's order. The table stands where the cutover put it: in its level's schema as the cutover named it, the
 * level's own name, which this grizzle's plan names `<key>_<level>` (cutoverSchemaOf).
 */
export const writtenAtCutover = (plan: CrossingPlan, key: string, items: ReadonlyArray<ItemFact>) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const table = defined(plan.tables["Item"], "the plan's table of Item")
		const schema = cutoverSchemaOf(key, table.name.schema)
		const codes = defined(plan.rosters["Kind"], "the plan's roster Kind").codes.names
		const column = (field: keyof ItemFact) =>
			quoteIdent(
				defined(
					Arr.findFirst(table.columns, (c) => c.field === field).pipe(Option.getOrUndefined),
					`Item's column of ${field}`
				).column
			)
		for (const item of items) {
			yield* substrate.admin.query(
				`INSERT INTO ${quoteIdent(schema)}.${quoteIdent(table.name.name)} (${column("id")}, ${column("kind")}, ${column("weight")}, ${column("step")}) VALUES ($1, $2, $3, $4)`,
				[item.id, codes.indexOf(item.kind), item.weight, item.step]
			)
		}
	})

/**
 * The schema module's text under the declared name `name` as grizzle 95f9bdfb spells it (its `rem`, its rounding of
 * no scale, a role's writes alone and a login of no connection limit): it exports `installations`, the schema and its login, as writeTreeConfig's configuration reads it.
 */
export const cutoverText = (name: string): string => `import * as g from "@bjornpagen/grizzle"
const ItemId = g.str.regex("^it_[a-z0-9]{1,32}$")
export const Kind = g.closed.unordered("Kind", ["choice", "text"])
export const Item = g.relation(
	"Item",
	{ id: ItemId, kind: g.closedId(Kind), weight: g.numeric, step: g.numeric },
	["id"]
)
export const Heft = g.closed.relation("Heft", { kind: g.closedId(Kind), w: g.int4 }, ["kind"], [
	{ kind: "choice", w: 1 },
	{ kind: "text", w: 2 }
])
const base = g.schema(${jsonText(name)}, [Kind, Heft, Item], [
	g.unit("Item", { id: ItemId }),
	g.mutable(Item),
	g.check("Heavy", Item, (r) => g.Logic.ge(Heft.at("w", r.kind), 1))
])
const weights = g.query(base).rule((r) => {
	const { id, weight, step } = g.v(Item, "item")
	return r.match(Item, { id, weight, step }).find({ id, weight, step })
})
export const Weights = g.derived("Weights", weights)
export const Steep = g.derived(
	"Steep",
	g.query(base).rule((r) => {
		const { id, weight, step } = g.v(Item, "item")
		return r.match(Item, { id, weight, step }).where(g.Logic.ge(weight, step)).find({ id, weight })
	})
)
export const s = g.schema.extend([base], ${jsonText(`${name}_1`)}, [Weights, Steep], [
	g.check("Bounded", Weights, (w) => g.Logic.ge(g.Num.round(w.weight), g.Num.trunc(w.step)))
])
const reader = g.role(s, "reader", g.wholeEntriesOf(s))
const writer = g.role(s, "writer", g.wholeEntriesOf(s), { ...g.wholeWritesOf(s) })
const scaled = g.query(s).rule((r) => {
	const { id, weight, step } = g.v(Item, "item")
	return r
		.match(Item, { id, weight, step })
		.where(
			g.Logic.eq(g.Num.round(weight), g.param("rounded", g.numeric)),
			g.Logic.eq(g.Num.trunc(step), g.param("cut", g.numeric))
		)
		.find({ id, bucket: g.Logic.when(g.Num.nonzero(step), (k) => g.Num.rem(weight, k), weight) })
})
const weighed = g.query(s).rule((r) => {
	const { weight } = g.v(Steep, "steep")
	return r.match(Steep, { id: g.param("id", ItemId), weight }).find({ weight })
})
const server = g.login(s, "server", [reader, writer], {
	workload: [g.workload(s, { item: Item, scaled, weighed })]
})
export const installations = { schemas: [s], logins: [server] }
`

/**
 * The grizzle commit whose format a row function first stands under this grizzle's name in: b929db05, after 3f5f30b4,
 * which names a row function by definitionDigest, and before 0f6d89a5, which records a constant's body. Its record holds
 * Heavy's row function by its header alone under the name this grizzle installs it by, so the crossing's draft holds
 * that crossed PL/pgSQL constant to its target's signature (deploy/diff/diff.ts constantObject), the arm a cutover at
 * 95f9bdfb, whose row functions this grizzle names otherwise, never reaches.
 */
export const rowFunctionPin = "b929db0557e8e3ba5966fd879536816f22188b9e"

/**
 * The schema module's text under `name` as grizzle b929db05 spells it (rowFunctionPin): the crossing property's schema
 * as this grizzle states it (test/support/pg/cli/fixture.ts crossing, repinned), in that commit's API: a unit of no kind,
 * no service level of a login, a role stating its writes, contexts and scope, round and trunc of a scale, mod.
 */
export const rowFunctionPinText = (
	name: string
): string => `import * as g from "@bjornpagen/grizzle"
const ItemId = g.str.regex("^it_[a-z0-9]{1,32}$")
export const Kind = g.closed.unordered("Kind", ["choice", "text"])
export const Item = g.relation(
	"Item",
	{ id: ItemId, kind: g.closedId(Kind), weight: g.numeric, step: g.numeric },
	["id"]
)
export const Heft = g.closed.relation("Heft", { kind: g.closedId(Kind), w: g.int4 }, ["kind"], [
	{ kind: "choice", w: 1 },
	{ kind: "text", w: 2 }
])
const base = g.schema(${jsonText(name)}, [Kind, Heft, Item], [
	g.unit("Item", { id: ItemId }),
	g.mutable(Item),
	g.check("Heavy", Item, (r) => g.Logic.ge(Heft.at("w", r.kind), 1))
])
const weights = g.query(base).rule((r) => {
	const { id, weight, step } = g.v(Item, "item")
	return r.match(Item, { id, weight, step }).find({ id, weight, step })
})
export const Weights = g.derived("Weights", weights)
export const Steep = g.derived(
	"Steep",
	g.query(base).rule((r) => {
		const { id, weight, step } = g.v(Item, "item")
		return r.match(Item, { id, weight, step }).where(g.Logic.ge(weight, step)).find({ id, weight })
	})
)
export const s = g.schema.extend([base], ${jsonText(`${name}_1`)}, [Weights, Steep], [
	g.check("Bounded", Weights, (w) => g.Logic.ge(g.Num.round(w.weight, 0), g.Num.trunc(w.step, 0)))
])
const reader = g.role(s, "reader", g.wholeEntriesOf(s), { writes: {}, contexts: [], scope: {} })
const writer = g.role(s, "writer", g.wholeEntriesOf(s), { writes: g.wholeWritesOf(s), contexts: [], scope: {} })
const scaled = g.query(s).rule((r) => {
	const { id, weight, step } = g.v(Item, "item")
	return r
		.match(Item, { id, weight, step })
		.where(
			g.Logic.eq(g.Num.round(weight, 0), g.param("rounded", g.numeric)),
			g.Logic.eq(g.Num.trunc(step, 0), g.param("cut", g.numeric))
		)
		.find({ id, bucket: g.Logic.when(g.Num.nonzero(step), (k) => g.Num.mod(weight, k), weight) })
})
const weighed = g.query(s).rule((r) => {
	const { weight } = g.v(Steep, "steep")
	return r.match(Steep, { id: g.param("id", ItemId), weight }).find({ weight })
})
const server = g.login(s, "server", [reader, writer], {
	connections: 1000,
	workload: [g.workload(s, { item: Item, scaled, weighed })]
})
export const installations = { schemas: [s], logins: [server] }
`

/**
 * The last grizzle commit whose record holds a stored table by its CREATE TABLE AS: e40af629, after 78ed34da, by which a
 * role reads a relation it holds whole from its table, so the record grants the login's roles their columns of Steep's
 * table, and before 6f012b62, whose record holds a stored table by its typed columns. Its record's Steep is a
 * crossedStoredTable (core/crossing.ts storedByColumns), which the crossing drops and creates again, so every privilege
 * the record holds on it is granted again (deploy/diff/diff.ts droppedNames, resetObjects), never left out as one the
 * record already holds.
 */
export const storedGrantPin = "e40af6298383fb1cb22424fb706e0d61267a453c"

/**
 * The schema module's text under `name` as grizzle e40af629 spells it (storedGrantPin): rowFunctionPinText's, with a
 * unit of its kind and a login of its service level.
 */
export const storedGrantPinText = (
	name: string
): string => `import * as g from "@bjornpagen/grizzle"
const ItemId = g.str.regex("^it_[a-z0-9]{1,32}$")
export const Kind = g.closed.unordered("Kind", ["choice", "text"])
export const Item = g.relation(
	"Item",
	{ id: ItemId, kind: g.closedId(Kind), weight: g.numeric, step: g.numeric },
	["id"]
)
export const Heft = g.closed.relation("Heft", { kind: g.closedId(Kind), w: g.int4 }, ["kind"], [
	{ kind: "choice", w: 1 },
	{ kind: "text", w: 2 }
])
const base = g.schema(${jsonText(name)}, [Kind, Heft, Item], [
	g.unit("Item", { id: ItemId }, "keyed"),
	g.mutable(Item),
	g.check("Heavy", Item, (r) => g.Logic.ge(Heft.at("w", r.kind), 1))
])
const weights = g.query(base).rule((r) => {
	const { id, weight, step } = g.v(Item, "item")
	return r.match(Item, { id, weight, step }).find({ id, weight, step })
})
export const Weights = g.derived("Weights", weights)
export const Steep = g.derived(
	"Steep",
	g.query(base).rule((r) => {
		const { id, weight, step } = g.v(Item, "item")
		return r.match(Item, { id, weight, step }).where(g.Logic.ge(weight, step)).find({ id, weight })
	})
)
export const s = g.schema.extend([base], ${jsonText(`${name}_1`)}, [Weights, Steep], [
	g.check("Bounded", Weights, (w) => g.Logic.ge(g.Num.round(w.weight, 0), g.Num.trunc(w.step, 0)))
])
const reader = g.role(s, "reader", g.wholeEntriesOf(s), { writes: {}, contexts: [], scope: {} })
const writer = g.role(s, "writer", g.wholeEntriesOf(s), { writes: g.wholeWritesOf(s), contexts: [], scope: {} })
const scaled = g.query(s).rule((r) => {
	const { id, weight, step } = g.v(Item, "item")
	return r
		.match(Item, { id, weight, step })
		.where(
			g.Logic.eq(g.Num.round(weight, 0), g.param("rounded", g.numeric)),
			g.Logic.eq(g.Num.trunc(step, 0), g.param("cut", g.numeric))
		)
		.find({ id, bucket: g.Logic.when(g.Num.nonzero(step), (k) => g.Num.mod(weight, k), weight) })
})
const weighed = g.query(s).rule((r) => {
	const { weight } = g.v(Steep, "steep")
	return r.match(Steep, { id: g.param("id", ItemId), weight }).find({ weight })
})
const server = g.login(s, "server", [reader, writer], {
	connections: 1000,
	sla: { millis: 600_000 },
	workload: [g.workload(s, { item: Item, scaled, weighed })]
})
export const installations = { schemas: [s], logins: [server] }
`

/** An item's facts, each lawful under Bounded: its weight rounds to no less than its step truncates to. */
export interface ItemFact {
	readonly id: string
	readonly kind: "choice" | "text"
	readonly weight: string
	readonly step: string
}

/** The cases the crossing property runs, each once: an installation holding no item, and one holding items of both
 * kinds of the roster. */
export const crossingCases = ["no item", "items of both kinds"] as const

/** A case of the crossing property (crossingCases). */
export type CrossingCase = (typeof crossingCases)[number]

/** The items each case writes. */
export const itemsOf: { readonly [C in CrossingCase]: ReadonlyArray<ItemFact> } = {
	"no item": [],
	"items of both kinds": [
		{ id: "it_0", kind: "text", step: "8.26", weight: "55.76" },
		{ id: "it_1", kind: "choice", step: "53.51", weight: "139.15" }
	]
}

/** The forms of constant a record of the cutover's format holds by its header alone, each crossed to a crossed constant
 * (core/crossing.ts constantsByBody): an SQL constant, a literal pack and a PL/pgSQL constant. */
export const constantForms = [
	"a crossed SQL constant",
	"a crossed literal pack",
	"a crossed PL/pgSQL constant",
	"a crossed PL/pgSQL constant held under its name"
] as const

/** What the crossing property reaches: each case, and each form of constant the cutover's record crossed. */
/**
 * How a case's installation meets the crossing: installed at the cutover and holding its items there, then migrated by
 * this grizzle; or installed fresh by this grizzle from the same history, the cutover's folder then the crossing, on an
 * empty database, its items written once it stands; or installed at the cutover and crossed with one of its logins
 * dropped, so the crossing is refused at the publish that grants it, after the files that move the ledger.
 */
export const crossingPaths = [
	"an installation at the cutover crossed",
	"a fresh installation through the crossing",
	"a crossing refused at its grant, nothing of it committed"
] as const

/** A path of the crossing property (crossingPaths). */
export type CrossingPath = (typeof crossingPaths)[number]

export type CrossingFeature = CrossingCase | CrossingPath | (typeof constantForms)[number]

/** Every node of a committed manifest (`manifest`, its text), depth first: the JSON grizzle wrote, which it trusts. */
const nodesOf = (manifest: string): ReadonlyArray<{ readonly [x: PropertyKey]: unknown }> => {
	const walk = (node: unknown): ReadonlyArray<{ readonly [x: PropertyKey]: unknown }> =>
		Arr.isArray(node)
			? Arr.flatMap(node, walk)
			: Predicate.isReadonlyObject(node)
				? [node, ...Arr.flatMap(Rec.values(node), walk)]
				: []
	return walk(trustedJson<unknown>(manifest))
}

/**
 * The form of each constant a manifest of the cutover's format (`manifest`, its text) records, by its header alone,
 * read apart from the crossing: a PL/pgSQL constant by its header's language; a literal pack by its CREATE in the
 * cutover's drafted setup file (`setup`, its text) standing under the comment of a closed relation's cells or payloads;
 * every other an SQL constant.
 */
export const recordedConstantForms = (
	manifest: string,
	setup: string
): ReadonlyArray<(typeof constantForms)[number]> => {
	const lines = Str.split(setup, "\n")
	return Arr.flatMap(nodesOf(manifest), (node) => {
		if (node["kind"] !== "recordedConstant") {
			return []
		}
		const header = trusted<{
			readonly language: "sql" | "plpgsql"
			readonly name: { readonly name: string }
		}>(node["header"])
		if (header.language === "plpgsql") {
			return ["a crossed PL/pgSQL constant"] as const
		}
		const above = Option.flatMap(
			Arr.findFirstIndex(lines, Str.includes(`"${header.name.name}"()`)),
			(at) => Arr.get(lines, at - 1)
		)
		return Option.exists(above, Str.startsWith("-- closed "))
			? (["a crossed literal pack"] as const)
			: (["a crossed SQL constant"] as const)
	})
}

/** The names of the PL/pgSQL constants a committed manifest (`manifest`, its text) records, by their headers: a row
 * function's name is its definition's digest, so one both a cutover's record and this grizzle's hold is one constant. */
export const plConstantNames = (manifest: string): ReadonlySet<string> =>
	new Set(
		Arr.flatMap(nodesOf(manifest), (node) => {
			if (node["kind"] !== "recordedConstant") {
				return []
			}
			const header = trusted<{
				readonly language: "sql" | "plpgsql"
				readonly name: { readonly name: string }
			}>(node["header"])
			return header.language === "plpgsql" ? [header.name.name] : []
		})
	)

/** Whether a committed manifest (`manifest`, its text) holds a crossed constant. */
export const holdsCrossedConstant = (manifest: string): boolean =>
	Arr.some(nodesOf(manifest), (node) => node["kind"] === "crossedConstant")

/** The lead of a judge log's table, which a cutover's record holds in its root's schema and this grizzle no longer installs. */
const judgeLogLead = "__judge_log_"

/**
 * The judge logs a cutover's committed manifest (`manifest`, its text) records: each `__judge_log_<digest>` table, its
 * digest ten letters and digits, the form every name the cutover derived takes.
 */
export const judgeLogsOf = (manifest: string): ReadonlyArray<string> =>
	Arr.dedupe(
		Arr.map(
			Arr.drop(Str.split(manifest, judgeLogLead), 1),
			(rest) => `${judgeLogLead}${Str.slice(0, 10)(rest)}`
		)
	)

/** Whether the cutover's installation stands in the database (migrated there) or was drafted only. */
export type CutoverStands = "migrated" | "drafted only"

/**
 * `grizzle generate` of this tree over the workspace `ws` holding the cutover's committed history of the installation
 * `key`, retiring each judge log the cutover's record holds, none where it holds none, as the crossing's refusal says (CrossingRecreates,
 * `retired`): emptied at the old pin where the installation stands (`stands`), then its drop declared, `--drop
 * !<key>_<root>.<table>` (the root's schema under the key), so the crossing drops a table it holds no rows of. It
 * succeeds; its output on a failure.
 */
export const generatedRetiringJudgeLogs = (
	ws: string,
	key: string,
	stands: CutoverStands,
	caFile: string
) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const fs = yield* FileSystem.FileSystem
		const manifest = yield* fs.readFileString(`${ws}/migrations/${key}/manifest.json`)
		const logs = judgeLogsOf(manifest)
		if (stands === "migrated") {
			for (const log of logs) {
				yield* substrate.admin.query(`DELETE FROM ${quoteIdent(key)}.${quoteIdent(log)}`, [])
			}
		}
		const drops = Arr.flatMap(logs, (log) => ["--drop", `!${key}_${key}.${log}`])
		const r = yield* treeBin(repoRoot, ws, ["generate", ...drops], caFile)
		assert.equal(
			r.status,
			0,
			`repinned: grizzle generate ${Arr.join(drops, " ")}: ${r.stderr}${r.stdout}`
		)
	})

/**
 * The harness's configuration as a cutover after b929db05 states it (previous.ts Tree): the cutover's members with its
 * plan-advice setting, and its connection's transport whole, its routing and its credential among it, the credential's
 * password and each login's sign-in wrapped again as that commit's.
 */
export const laterMembers: ReadonlyArray<string> = [
	"\tmigrations: base.migrations,",
	"\trolePrefixBytes: base.rolePrefixBytes,",
	"\tplanAdvice: base.planAdvice,",
	"\tconnection: Effect.map(base.connection, (c) => {",
	"\t\tconst { credential, ...transport } = c.transport",
	"\t\treturn {",
	"\t\t\tdriver: c.driver,",
	"\t\t\ttransport: {",
	"\t\t\t\t...transport,",
	'\t\t\t\tcredential: credential.kind === "password" ? { kind: "password", password: (role) => Effect.map(credential.password(role), own) } : credential',
	"\t\t\t},",
	"\t\t\tdatabase: c.database,",
	"\t\t\troleSpace: c.roleSpace,",
	"\t\t\trole: c.role,",
	'\t\t\tsignIn: (role) => Effect.map(c.signIn(role), (s) => (s.kind === "password" ? { ...s, password: own(s.password) } : s))',
	"\t\t}",
	"\t}),"
]

/**
 * The cutovers an installation holding data crosses from: each keyless pin after e40af629 (v1-adoption.fixtures.ts
 * keylessPins), whose record holds a stored derived relation by its typed columns, which the crossing carries in place.
 * A record at e40af629 or before holds one by CREATE TABLE AS under a view over its domain-typed columns, which
 * PostgreSQL alters under no view, so the crossing refuses it (crossing.test.ts, the kept case), naming the pin to migrate
 * at first. Each states its configuration by laterMembers and its schema in storedGrantPinText's spelling, which every
 * one of them reads.
 */
export const crossedCutovers = Arr.map(keylessPins, (pin) => ({
	pin,
	members: laterMembers,
	text: storedGrantPinText,
	migrate: pinnedMigrate[pin]
}))
