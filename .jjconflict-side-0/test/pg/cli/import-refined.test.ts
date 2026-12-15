/**
 * A publication whose heading holds a refinement type is imported across installations, on stock PostgreSQL 19: Pub
 * declares the checked refinement DocumentTime (an int8 between 0 and 99) and publishes `slots`, the derived relation
 * Slot's projection of Change's id and createdAt (a DocumentTime), and `changes`, Change's own; Con imports both
 * `g.sameBundle`, naming no type of its own. A declared domain's identity is its definition (Check.Schema.Publication's
 * domainPin), never the layer that lists it, so the publisher's DocumentTime and the one the importer's heading reaches
 * are one type:
 *
 * - both imports generate (no GZ1103 at the refined column, through a derived relation's projection or a base
 *   relation's), and `grizzle migrate new` and `grizzle migrate` install the two installations;
 * - the published rows, the refined column's values included, read through both barrier views.
 *
 * Oracle: the specification, Check.Schema.Publication's domainPin and Check.Published's contractWith.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem } from "effect"
import { asSuperuser, dropRoles, grizzle, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the refined import test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "import-refined",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const config = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["consumer.schema.ts", "grants.schema.ts", "publisher.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

const publisher = `import * as g from "@bjornpagen/grizzle/schema"

export const DocumentTime = g.checkedRefinement("DocumentTime", g.int8, (t) => g.between(t, 0n, 99n))
export const Change = g.relation("Change", { id: g.int4, createdAt: DocumentTime }, (c) => [c.id])
export const Slot = g.derivedRelationKeyed(
	"Slot",
	(r) => {
		const { c } = r.vars({ c: Change })
		return r.atom(Change, { id: c.id, createdAt: c.createdAt }).project({ id: c.id, createdAt: c.createdAt })
	},
	(s) => [s.id]
)
export const slots = g.publish("slots", Slot, (s) => [s.id, s.createdAt])
export const changes = g.publish("changes", Change, (c) => [c.id, c.createdAt])
export const Prf = g.schema("Prf", [Change, Slot], [slots, changes])
export const editor = g.principal("editor", Prf, [], [], [], [], [], [], [], [])
export const editor_app = g.loginRole("editor_app", Prf, [editor], 4, 10_000)
`

const consumer = `import * as g from "@bjornpagen/grizzle/schema"
import { changes, slots } from "./publisher.schema.ts"

export const Slots = g.import("Slots", { publication: slots, definition: g.sameBundle }, (p) => [p.id, p.createdAt], (s) => [s.id])
export const Changes = g.import("Changes", { publication: changes, definition: g.sameBundle }, (p) => [p.id, p.createdAt], (c) => [c.id])
export const Crf = g.schema("Crf", [Slots, Changes], [])
export const visitor = g.principal("visitor", Crf, [], [], [], [], [], [], [], [])
export const visitor_app = g.loginRole("visitor_app", Crf, [visitor], 4, 10_000)
`

const grants = `import * as g from "@bjornpagen/grizzle/schema"
import { visitor } from "./consumer.schema.ts"
import { changes, slots } from "./publisher.schema.ts"

export const slotsGrant = g.grant(slots, [visitor])
export const changesGrant = g.grant(changes, [visitor])
`

/** A refined column crosses installations, through a derived relation's projection and a base relation's. */
export const aRefinedColumnCrossesInstallations = property.exhaust(
	finite((source) => source.draw(element(["Prf publishing DocumentTime columns to Crf"]))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const clone = yield* db
						const drop = Effect.all([
							dropRoles(clone.member, clone.name, "Crf"),
							dropRoles(clone.member, clone.name, "Prf")
						])
						yield* drop
						yield* Effect.gen(function* () {
							const fs = yield* FileSystem.FileSystem
							const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-refined-" })
							yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
							yield* fs.writeFileString(`${dir}/grizzle.config.ts`, config)
							yield* fs.writeFileString(`${dir}/publisher.schema.ts`, publisher)
							yield* fs.writeFileString(`${dir}/consumer.schema.ts`, consumer)
							yield* fs.writeFileString(`${dir}/grants.schema.ts`, grants)
							const run = (argv: ReadonlyArray<string>) =>
								grizzle(checkoutRoot, dir, argv, clone.member, clone.name, asSuperuser)
							const lines = (r: { readonly lines: ReadonlyArray<string> }) =>
								Arr.join(r.lines, "; ")
							const generated = yield* run(["generate", "grizzle.config.ts"])
							assert.equal(
								generated.status,
								0,
								`imports of refined columns generate: ${lines(generated)}`
							)
							const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
							assert.equal(drafted.status, 0, `migrate new: ${lines(drafted)}`)
							const migrated = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
							assert.equal(migrated.status, 0, `migrate: ${lines(migrated)}`)
							const q = (sql: string) => rows(clone.member, clone.name, sql)
							yield* q(`INSERT INTO "Prf"."Change" (id, "createdAt") VALUES (1, 42)`)
							const barriers = yield* q(
								`SELECT quote_ident(n.nspname) || '.' || quote_ident(c.relname) FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace WHERE c.relkind = 'v' AND n.nspname = '__grizzle__Crf__imports' ORDER BY 1`
							)
							assert.equal(barriers.length, 2, `two barrier views: ${Arr.join(barriers, ", ")}`)
							const read = yield* Effect.forEach(barriers, (v) =>
								q(`SELECT id, "createdAt" FROM ${v}`)
							)
							assert.deepEqual(
								read,
								[["1|42"], ["1|42"]],
								"the refined values cross through both imports' barrier views"
							)
						}).pipe(Effect.ensuring(drop))
					})
				),
		oracle: {
			kind: "specification",
			name: "Check.Schema.Publication's domainPin and Check.Published's contractWith"
		},
		box: "a publisher's checked refinement column, published from a derived relation and a base relation, imported sameBundle, generated, migrated and read",
		kept: [],
		kills: []
	}
)
