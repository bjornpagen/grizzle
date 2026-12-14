/**
 * What the properties of crossing-sessions.test.ts read: the replayed re-check property's schema as grizzle 95f9bdfb
 * spells it, its plan and its custom migrations at the cutover; the seal placement property's fixture; and the session
 * a crossing's run observes its first refused lock on.
 */
import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import { assert } from "@bjornpagen/testing/assert"
import { Array as Arr, Deferred, Effect, FileSystem, Option, String as Str } from "effect"
import type { MigrationSession } from "#adapter/migrate/session.ts"
import { sqlstates } from "#compiler/core/sqlstate.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { jsonText } from "#compiler/core/trusted.ts"
import { int8 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { cutoverSchemaOf } from "#test/pg/migrate/crossing.fixtures.ts"
import { repoRoot } from "#test/support/files.ts"
import { generatedDrafting } from "#test/support/install-migrate.ts"
import { parsedKey } from "#test/support/kernel/key.ts"
import { fromEmpty, noDeclarations } from "#test/support/migrate/kit.ts"
import { recheckFamily } from "#test/support/pg/cli/fixture.ts"
import { binOf, configName, harnessCaVariable } from "#test/support/pg/cli/support.ts"
import { treeBin } from "#test/support/pg/migrate/previous.ts"
import { fixtureTemplate } from "#test/support/pg/reads/support.ts"

/**
 * The replayed re-check property's schema (test/support/pg/cli/fixture.ts recheckFamily) under the declared name `name`
 * as grizzle 95f9bdfb spells it (a unit of no kind, a check's comparison on its row, a role's reads alone and a login of
 * no connection limit): it exports `installations`, the schema and its login, as writeTreeConfig's configuration reads
 * it.
 */
export const recheckCutoverText = (
	name: string
): string => `import * as g from "@bjornpagen/grizzle"
const Parent = g.relation("Parent", { g: g.int4, p: g.int4 }, ["g", "p"])
const Child = g.relation("Child", { c: g.int4, g: g.int4, p: g.int4 }, ["c"])
const base = g.schema(${jsonText(name)}, [Parent, Child], [
	g.contained(g.on(Child, "g", "p"), g.on(Parent, "g", "p")),
	g.unit("Family", { g: g.int4 }),
	g.unit("Kin", { c: g.int4 })
])
export const Childless = g.derived(
	"Childless",
	g.query(base).rule((r) => {
		const { g: family, p } = g.v(Parent, "parent")
		return r.match(Parent, { g: family, p }).where(r.not(Child, { g: family, p })).find({ g: family, p })
	})
)
export const s = g.schema.extend([base], ${jsonText(`${name}_1`)}, [Childless], [
	g.check("Childless_none", Childless, (d) => d.lt(d.p, 0))
])
const reader = g.role(s, "reader", g.wholeEntriesOf(s))
const server = g.login(s, "server", [reader], { workload: [g.workload(s, { parent: Parent })] })
export const installations = { schemas: [s], logins: [server] }
`

/** This grizzle's plan of the replayed re-check property's schema under `name` (recheckFamily), drafted from nothing:
 * the tables and columns its custom migrations name, which the cutover installs under the same names. */
export const recheckPlanOf = (name: string) =>
	Effect.map(
		generatedDrafting(
			{
				schema: recheckFamily(name).schema,
				logins: [recheckFamily(name).server],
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

/** A plan of the replayed re-check property's schema (recheckPlanOf). */
type RecheckPlan = Effect.Success<ReturnType<typeof recheckPlanOf>>

/** The family's relations, by their declared names. */
type FamilyRelation = "Parent" | "Child"

/**
 * `relation`'s table in `plan`, the installation of `key`, printed as the cutover's folders name it, in its level's
 * schema as the cutover named it (crossing.fixtures.ts cutoverSchemaOf), and its column of each field, quoted.
 */
export const tableIn = (plan: RecheckPlan, key: string, relation: FamilyRelation) => {
	const table = defined(plan.tables[relation], `the plan's table of ${relation}`)
	return {
		name: `${quoteIdent(cutoverSchemaOf(key, table.name.schema))}.${quoteIdent(table.name.name)}`,
		column: (field: string) =>
			quoteIdent(
				defined(
					Arr.findFirst(table.columns, (c) => c.field === field).pipe(Option.getOrUndefined),
					`${relation}'s column of ${field}`
				).column
			)
	}
}

/**
 * A command line of the grizzle tree at `root` over the configuration in its workspace `ws`, which succeeds: its
 * output on a failure.
 */
export const ranOk = (root: string, ws: string, command: string, what: string, caFile: string) =>
	Effect.flatMap(treeBin(root, ws, [command], caFile), (r) =>
		Effect.sync(() =>
			assert.equal(r.status, 0, `${what}: grizzle ${command}: ${r.stderr}${r.stdout}`)
		)
	)

/**
 * A custom migration drafted by the cutover's tree at `root` in its workspace `ws` (`grizzle generate <config> --custom
 * --name <name>`), its schema's directory `directory`, holding the statements `statements` as its one transactional
 * file, `01-data.sql`, as a person writes it: the folder's name.
 */
export const customAtCutover = (
	root: string,
	ws: string,
	directory: string,
	name: string,
	statements: Arr.NonEmptyReadonlyArray<string>,
	caFile: string
) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const drafted = yield* binOf(
			root,
			repoRoot,
			["generate", `${ws}/${configName}`, "--custom", "--name", name],
			[],
			{ [harnessCaVariable]: caFile }
		)
		assert.equal(
			drafted.status,
			0,
			`the cutover's custom migration ${name}: ${drafted.stderr}${drafted.stdout}`
		)
		const entries = yield* fs.readDirectory(directory)
		const folder = defined(
			Arr.findFirst(entries, Str.endsWith(`_${name}`)).pipe(Option.getOrUndefined),
			`the cutover's custom folder ${name}`
		)
		yield* fs.writeFileString(
			`${directory}/${folder}/01-data.sql`,
			`${Arr.join(statements, "\n")}\n`
		)
		return folder
	})

/** `m`, which resolves `refused` the first time a transaction of it is refused 55P03: the run's first refused NOWAIT
 * lock, which a case observes by it, never by the clock. */
export const signalling = (
	m: MigrationSession,
	refused: Deferred.Deferred<void>
): MigrationSession => ({
	...m,
	transaction: (statements) =>
		Effect.tapError(m.transaction(statements), (failure) =>
			failure._tag === "BatchRefused" && failure.failure.sqlstate === sqlstates.lockNotAvailable
				? Deferred.succeed(refused, undefined)
				: Effect.void
		)
})

/** The seal placement property's fixture: one relation, read whole by its login's one program. */
const Item = relation("Item", { id: int8 }, ["id"])
export const SealPlaced = schema("SealPlaced", [Item], [])

const programs = Object.freeze({
	items: query(SealPlaced).rule((r) => {
		const { id } = v(Item, "item")
		return r.match(Item, { id }).find({ id })
	})
})

export const sealPlacedInstall = Object.freeze({ label: "seal_placed", programs })
export const sealPlacedTemplate = fixtureTemplate(import.meta, SealPlaced, sealPlacedInstall)
