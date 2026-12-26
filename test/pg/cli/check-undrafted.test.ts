/**
 * Live PostgreSQL 19 + real `grizzle-compile` verification of Gap 15(a): `grizzle check` MUST refuse an installation
 * whose committed migration history does not cover the current schema and compiled objects:
 *
 * - `fresh-no-folder`: a config with zero migration folders after `grizzle generate` is refused `GZ0937` until
 *   `grizzle migrate new <config> init` drafts `1_init`.
 * - `undrafted-index-same-contract`: adding a unique key (`g.key`, lowering to `CREATE UNIQUE INDEX CONCURRENTLY`) on a
 *   read-only table leaves the login's `contractId` byte-identical to `1_init/snapshot.json`, yet `grizzle check`
 *   refuses `GZ0937` until `grizzle migrate new` drafts the folder creating the index.
 * - `undrafted-contract-move`: adding a table and write program moves the login's `contractId`; `grizzle generate`
 *   without `grizzle migrate new` is refused `GZ0937` naming both the compiled and committed contract digests, then
 *   passes once drafted.
 * - `undrafted-drop-refused`: removing a table and running `grizzle generate` without `grizzle migrate new --drop` is
 *   refused `GZ1001` (`DropNotAuthorized`) and writes zero folders into `migrations/`.
 * - `undrafted-advice-change`: changing `planAdvice` in `grizzle.config.ts` and running `grizzle generate` without
 *   `grizzle migrate new` is refused `GZ0937` (catching settings/repin drift where `description` is unchanged).
 *
 * Oracle: `Migrate.Draft`'s exact `Unchanged` vs `Folder` decision and `packages/cli/src/generate.ts` `check`.
 */

import { readCanonical } from "@bjornpagen/grizzle-engine/protocol"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Predicate, String as Str } from "effect"
import { asSuperuser, dropRoles, grizzle, node } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind measured
 * @owner the undrafted check suite (test/pg/cli/check-undrafted.test.ts)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @evidence the empty template of test/pg/cli/maintain-call-internals.test.ts, built under the same budget
 * @observed 2026-12-25
 * @environment metis-box, arm64 Linux, PostgreSQL 19.0
 * @decision matches the repository's empty-database template ceiling
 * @revalidate if cluster template creation time grows past half this budget
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "check-undrafted",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "ChkUndraft"

const configText = (
	planAdvice: "off" | "on"
): string => `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["shop.schema.ts"],
	planAdvice: "${planAdvice}",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

interface SchemaSpec {
	readonly withCatalogKey: boolean
	readonly withReview: boolean
	readonly withTempNote: boolean
}

const schemaText = (spec: SchemaSpec): string => {
	const relations = Arr.filter(
		["Catalog", "Event", spec.withReview ? "Review" : "", spec.withTempNote ? "TempNote" : ""],
		Str.isNonEmpty
	)
	const constraints = Arr.filter([spec.withCatalogKey ? "catalogCodeKey" : ""], Str.isNonEmpty)
	const reads = Arr.filter(["events", spec.withReview ? "reviews" : ""], Str.isNonEmpty)
	const writes = Arr.filter(["addEvents", spec.withReview ? "addReviews" : ""], Str.isNonEmpty)
	const policies = Arr.map(
		Arr.filter(relations, (rel) => rel !== "TempNote" && rel !== "Catalog"),
		(rel) => `g.policy(${rel}, g.allTuples)`
	)
	return `import * as g from "@bjornpagen/grizzle/schema"

export const Catalog = g.relation("Catalog", { id: g.int4, code: g.str.bytes(32) }, (c) => [c.id])
export const Event = g.relation("Event", { id: g.int4, note: g.str.bytes(64) }, (e) => [e.id])
${spec.withReview ? `export const Review = g.relation("Review", { id: g.int4, body: g.str.bytes(120) }, (r) => [r.id])` : ""}
${spec.withTempNote ? `export const TempNote = g.relation("TempNote", { id: g.int4, body: g.str.bytes(64) }, (n) => [n.id])` : ""}
${spec.withCatalogKey ? `const catalogCodeKey = g.key("catalogCodeKey", g.hidden, g.on(Catalog, (c) => [c.code]))` : ""}

export const ${root} = g.schema("${root}", [${Arr.join(relations, ", ")}], [${Arr.join(constraints, ", ")}])

export const events = g.query("events", ${root}).scans(Event).rule((r) => {
	const { e } = r.vars({ e: Event })
	return r.atom(Event, { id: e.id, note: e.note }).project({ id: e.id, note: e.note })
})
${
	spec.withReview
		? `export const reviews = g.query("reviews", ${root}).scans(Review).rule((r) => {
	const { v } = r.vars({ v: Review })
	return r.atom(Review, { id: v.id, body: v.body }).project({ id: v.id, body: v.body })
})`
		: ""
}

export const addEvents = g.updateProgram(
	"addEvents",
	${root},
	g.call,
	g.transition(${root}).params({ rows: g.tuplesOf(Event) }).changes((u, p) => [u.insert(Event, p.rows)]),
	[],
	[],
	() => []
)
${
	spec.withReview
		? `export const addReviews = g.updateProgram(
	"addReviews",
	${root},
	g.call,
	g.transition(${root}).params({ rows: g.tuplesOf(Review) }).changes((u, p) => [u.insert(Review, p.rows)]),
	[],
	[],
	() => []
)`
		: ""
}

export const clerk = g.principal("clerk", ${root}, [], [${Arr.join(reads, ", ")}], [${Arr.join(writes, ", ")}], [], [], [${Arr.join(policies, ", ")}], [], [])
export const till = g.loginRole("till", ${root}, [clerk], 4, 10_000)
`
}

const snapshotContract = (text: string): string => {
	const read = readCanonical(text)
	if (read.kind !== "read" || !Predicate.isObject(read.value)) {
		return assert.fail("expected canonical snapshot JSON")
	}
	const generation = Reflect.get(read.value, "generation")
	const contract = Predicate.isObject(generation) ? Reflect.get(generation, "contract") : undefined
	return Predicate.isString(contract) ? contract : assert.fail("expected generation.contract")
}

const readLoginContractId = (dir: string, member: PgMember, database: string) =>
	Effect.map(
		node(
			dir,
			`import { till } from "./shop.schema.g.js"\nconsole.log(till.contractId)`,
			[],
			member,
			database,
			asSuperuser
		),
		(ran) => {
			assert.equal(ran.status, 0, `reading till.contractId: ${Arr.join(ran.lines, "; ")}`)
			const id = ran.lines[0]
			return id ?? assert.fail("missing till.contractId")
		}
	)

const scenarios = [
	"fresh-no-folder",
	"undrafted-index-same-contract",
	"undrafted-contract-move",
	"undrafted-drop-refused",
	"undrafted-advice-change"
] as const

type Scenario = (typeof scenarios)[number]
const scenarioBox = finite<Scenario>((source) => source.draw(element(scenarios)))

/**
 * `grizzle check` refuses every undrafted state (fresh config with zero folders, same-contract index addition,
 * contract-moving schema edit, unauthorized drop, and planAdvice change) and passes once `grizzle migrate new` and
 * `grizzle generate` cover the current state.
 */
export const checkRefusesUndraftedInstallationsOnRealEngine = property.exhaust(scenarioBox, {
	needs: { db: Database.fresh(empty), checkout: Checkout.dir },
	situations: [...scenarios] satisfies ReadonlyArray<Reached<Scenario>>,
	box: "(scenario: fresh-no-folder | undrafted-index-same-contract | undrafted-contract-move | undrafted-drop-refused | undrafted-advice-change)",
	check:
		({ db, checkout }, c: Case<Scenario>) =>
		(scenario) =>
			Effect.scoped(
				Effect.gen(function* () {
					c.note(scenario)
					const checkoutRoot = yield* checkout
					const { member, name: database } = yield* db
					const fs = yield* FileSystem.FileSystem
					const dir = yield* fs.makeTempDirectoryScoped({
						prefix: `grizzle-chk-undraft-${scenario}-`
					})
					yield* Effect.addFinalizer(() => Effect.ignore(dropRoles(member, database, root)))
					yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
					yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText("off"))

					const run = (argv: ReadonlyArray<string>) =>
						grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
					const ok = (argv: ReadonlyArray<string>) =>
						Effect.map(run(argv), (r) => {
							assert.equal(r.status, 0, `${Arr.join(argv, " ")}: ${Arr.join(r.lines, "; ")}`)
							return r
						})

					const v1: SchemaSpec = {
						withCatalogKey: false,
						withReview: false,
						withTempNote: scenario === "undrafted-drop-refused"
					}
					yield* fs.writeFileString(`${dir}/shop.schema.ts`, schemaText(v1))
					yield* ok(["generate", "grizzle.config.ts"])

					if (scenario === "fresh-no-folder") {
						const undrafted = yield* run(["check", "grizzle.config.ts"])
						assert.ok(
							undrafted.status === 1 &&
								Arr.some(
									undrafted.lines,
									(l) =>
										Str.startsWith(`migrations/${root} GZ0937 `)(l) &&
										Str.includes("grizzle migrate new grizzle.config.ts")(l)
								),
							`fresh config with zero folders must fail GZ0937: ${String(undrafted.status)} ${Arr.join(undrafted.lines, "; ")}`
						)
						yield* ok(["migrate", "new", "grizzle.config.ts", "init"])
						yield* ok(["generate", "grizzle.config.ts"])
						yield* ok(["check", "grizzle.config.ts"])
						return
					}

					yield* ok(["migrate", "new", "grizzle.config.ts", "init"])
					yield* ok(["generate", "grizzle.config.ts"])
					yield* ok(["check", "grizzle.config.ts"])

					const initSnapshot = yield* fs.readFileString(
						`${dir}/migrations/${root}/1_init/snapshot.json`
					)
					const initContract = snapshotContract(initSnapshot)

					if (scenario === "undrafted-index-same-contract") {
						const loginContractBefore = yield* readLoginContractId(dir, member, database)
						yield* fs.writeFileString(
							`${dir}/shop.schema.ts`,
							schemaText({ ...v1, withCatalogKey: true })
						)
						yield* ok(["generate", "grizzle.config.ts"])
						const loginContractAfter = yield* readLoginContractId(dir, member, database)
						assert.equal(
							loginContractAfter,
							loginContractBefore,
							"adding g.key on a read-only table keeps the login contractId identical (contract-only compare would miss it)"
						)
						const undrafted = yield* run(["check", "grizzle.config.ts"])
						assert.ok(
							undrafted.status === 1 &&
								Arr.some(
									undrafted.lines,
									(l) =>
										Str.startsWith(`migrations/${root}/1_init GZ0937 `)(l) &&
										Str.includes("grizzle migrate new grizzle.config.ts")(l)
								),
							`undrafted index with identical contract must fail GZ0937: ${String(undrafted.status)} ${Arr.join(undrafted.lines, "; ")}`
						)
						yield* ok(["migrate", "new", "grizzle.config.ts", "add_catalog_key"])
						yield* ok(["generate", "grizzle.config.ts"])
						yield* ok(["check", "grizzle.config.ts"])
						return
					}

					if (scenario === "undrafted-contract-move") {
						yield* fs.writeFileString(
							`${dir}/shop.schema.ts`,
							schemaText({ ...v1, withReview: true })
						)
						yield* ok(["generate", "grizzle.config.ts"])
						const undrafted = yield* run(["check", "grizzle.config.ts"])
						assert.ok(
							undrafted.status === 1 &&
								Arr.some(
									undrafted.lines,
									(l) =>
										Str.startsWith(`migrations/${root}/1_init GZ0937 `)(l) &&
										Str.includes(initContract)(l) &&
										Str.includes("grizzle migrate new grizzle.config.ts")(l)
								),
							`undrafted contract move must fail GZ0937 naming committed contract: ${String(undrafted.status)} ${Arr.join(undrafted.lines, "; ")}`
						)
						yield* ok(["migrate", "new", "grizzle.config.ts", "add_review"])
						yield* ok(["generate", "grizzle.config.ts"])
						yield* ok(["check", "grizzle.config.ts"])
						return
					}

					if (scenario === "undrafted-drop-refused") {
						yield* fs.writeFileString(
							`${dir}/shop.schema.ts`,
							schemaText({ ...v1, withTempNote: false })
						)
						yield* ok(["generate", "grizzle.config.ts"])
						const foldersBefore = yield* fs.readDirectory(`${dir}/migrations/${root}`)
						const refused = yield* run(["check", "grizzle.config.ts"])
						assert.ok(
							refused.status === 1 && Arr.some(refused.lines, Str.includes("GZ1001")),
							`undrafted table removal must fail GZ1001: ${String(refused.status)} ${Arr.join(refused.lines, "; ")}`
						)
						assert.deepEqual(
							yield* fs.readDirectory(`${dir}/migrations/${root}`),
							foldersBefore,
							"grizzle check writes zero folders into migrations/"
						)
						yield* ok([
							"migrate",
							"new",
							"grizzle.config.ts",
							"drop_temp_note",
							"--drop",
							`${root}.TempNote`
						])
						yield* ok(["generate", "grizzle.config.ts"])
						yield* ok(["check", "grizzle.config.ts"])
						return
					}

					yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText("on"))
					yield* ok(["generate", "grizzle.config.ts"])
					const adviceUndrafted = yield* run(["check", "grizzle.config.ts"])
					assert.ok(
						adviceUndrafted.status === 1 &&
							Arr.some(
								adviceUndrafted.lines,
								(l) =>
									Str.startsWith(`migrations/${root}/1_init GZ0937 `)(l) &&
									Str.includes("grizzle migrate new grizzle.config.ts")(l)
							),
						`undrafted planAdvice change must fail GZ0937: ${String(adviceUndrafted.status)} ${Arr.join(adviceUndrafted.lines, "; ")}`
					)
					yield* ok(["migrate", "new", "grizzle.config.ts", "advice_on"])
					yield* ok(["generate", "grizzle.config.ts"])
					yield* ok(["check", "grizzle.config.ts"])
				})
			),
	oracle: {
		kind: "specification",
		name: "packages/cli/src/generate.ts check and Migrate.Draft Unchanged vs Folder agreement"
	},
	kept: [],
	kills: []
})
