/**
 * Live PostgreSQL 19 end-to-end verification of compressed snapshots (`snapshot.json.gz`) alongside legacy plain
 * `snapshot.json` folders across the full Grizzle lifecycle (`migrate new`, `generate`, `check`, `plan`, `migrate`,
 * `ready`):
 *
 * 1. `mixed-legacy-plain-then-compressed`: converts folder `1_v1` to legacy plain `snapshot.json` (simulating
 *    already-committed git history), runs `grizzle migrate` on PG19, then drafts `2_v2` via `grizzle migrate new`,
 *    proving `1_v1/snapshot.json` stays untouched byte-for-byte while `2_v2/snapshot.json.gz` is written compressed
 *    and `generate` + `check` + `plan` + `migrate` + `ready` all pass cleanly.
 * 2. `recompress-produces-identical-contract-and-build`: proves converting a folder between plain `snapshot.json` and
 *    compressed `snapshot.json.gz` yields bit-for-bit identical `reports/<root>/build.json`, `admin/<root>.ts`,
 *    `grizzle.generated.json`, `.schema.g.js`, `.schema.g.d.ts`, and `contractId`, and passes `grizzle check`,
 *    `grizzle ready`, and a fresh `grizzle migrate` on PostgreSQL 19.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Result } from "effect"
import {
	decodeSnapshotText,
	encodeSnapshotBytes,
	snapshotCompressedName,
	snapshotPlainName
} from "#cli/snapshot.ts"
import { asSuperuser, dropRoles, grizzle, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the live PG19 compressed snapshots test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "compressed-snapshots",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "CompSnap"

const configText = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["shop.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

const schemaText = (v2: boolean): string => `import * as g from "@bjornpagen/grizzle/schema"

export const ItemKind = g.unorderedEnumeration("ItemKind", ${v2 ? `["book", "pen", "pad"]` : `["book", "pen"]`})

export const ItemPayload = g.sum(
	"ItemPayload",
	ItemKind,
	{
		book: { pages: g.natural },
		pen: { color: g.str.bytes(16) }${v2 ? ",\n\t\tpad: { sheets: g.natural }" : ""}
	},
	{
		book: g.noCheck,
		pen: g.noCheck${v2 ? ",\n\t\tpad: g.noCheck" : ""}
	}
)

export const Item = g.relation(
	"Item",
	{ id: g.int8, payload: ItemPayload, label: g.str.bytes(32) },
	(r) => [r.id]
)

export const ${root} = g.schema("${root}", [Item], [])

export const addItem = g.updateProgram(
	"addItem",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ items: g.tuplesOf(Item) })
		.changes((u, p) => [u.insert(Item, p.items)]),
	[],
	[],
	() => []
)

export const writer = g.principal(
	"writer",
	${root},
	[],
	[],
	[addItem],
	[],
	[],
	[g.policy(Item, g.allTuples)],
	[],
	[]
)

export const writers = g.loginRole("writers", ${root}, [writer], 4, 10_000)
`

const cases = [
	"mixed-legacy-plain-then-compressed",
	"recompress-produces-identical-contract-and-build"
] as const

type CaseKind = (typeof cases)[number]

export const livePgCompressedAndLegacyPlainSnapshots = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [...cases] satisfies ReadonlyArray<Reached<CaseKind>>,
		check:
			({ db, checkout }, c: Case<CaseKind>) =>
			(kind) =>
				Effect.scoped(
					Effect.gen(function* () {
						c.note(kind)
						const checkoutRoot = yield* checkout
						const { member, name: database } = yield* db
						const fs = yield* FileSystem.FileSystem

						const cleanup = Effect.gen(function* () {
							yield* Effect.ignore(
								rows(
									member,
									database,
									`DROP SCHEMA IF EXISTS "__grizzle__${root}", "${root}" CASCADE`
								)
							)
							yield* Effect.ignore(dropRoles(member, database, root))
						})
						yield* cleanup
						yield* Effect.addFinalizer(() => cleanup)

						const dir = yield* fs.makeTempDirectoryScoped({ prefix: `grizzle-compsnap-${kind}-` })
						yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
						yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText)
						yield* fs.writeFileString(`${dir}/shop.schema.ts`, schemaText(false))

						const run = (argv: ReadonlyArray<string>) =>
							grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
						const ok = Effect.fn("ok")(function* (argv: ReadonlyArray<string>) {
							const r = yield* run(argv)
							assert.equal(r.status, 0, `${Arr.join(argv, " ")}: ${Arr.join(r.lines, "\n")}`)
						})

						yield* ok(["migrate", "new", "grizzle.config.ts", "v1"])
						const v1Dir = `${dir}/migrations/${root}/1_v1`
						const v1GzPath = `${v1Dir}/${snapshotCompressedName}`
						const v1PlainPath = `${v1Dir}/${snapshotPlainName}`
						assert.equal(yield* fs.exists(v1GzPath), true, "1_v1 writes snapshot.json.gz")
						const v1GzBytes = yield* fs.readFile(v1GzPath)
						const v1Decoded = decodeSnapshotText(v1GzBytes)
						if (Result.isFailure(v1Decoded)) {
							return assert.fail(`unreadable 1_v1 snapshot.json.gz: ${v1Decoded.failure.detail}`)
						}
						const v1Canonical = v1Decoded.success
						assert.ok(
							v1GzBytes.byteLength < v1Canonical.length,
							`snapshot.json.gz must be smaller than plain JSON (${String(v1GzBytes.byteLength)} vs ${String(v1Canonical.length)})`
						)

						yield* fs.remove(v1GzPath)
						yield* fs.writeFileString(v1PlainPath, v1Canonical)

						yield* ok(["generate", "grizzle.config.ts"])
						yield* ok(["check", "grizzle.config.ts"])
						yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
						yield* ok(["ready", "grizzle.config.ts"])

						yield* fs.writeFileString(`${dir}/shop.schema.ts`, schemaText(true))
						yield* ok(["migrate", "new", "grizzle.config.ts", "v2"])

						const v2Dir = `${dir}/migrations/${root}/2_v2`
						assert.equal(
							yield* fs.exists(v1PlainPath),
							true,
							"1_v1 stays legacy plain snapshot.json"
						)
						assert.equal(yield* fs.exists(v1GzPath), false, "1_v1 is never rewritten to .gz")
						assert.equal(
							yield* fs.readFileString(v1PlainPath),
							v1Canonical,
							"1_v1 plain snapshot stays byte-identical"
						)
						assert.equal(
							yield* fs.exists(`${v2Dir}/${snapshotCompressedName}`),
							true,
							"2_v2 writes compressed snapshot.json.gz"
						)
						assert.equal(
							yield* fs.exists(`${v2Dir}/${snapshotPlainName}`),
							false,
							"2_v2 does not write plain snapshot.json"
						)

						yield* ok(["generate", "grizzle.config.ts"])
						yield* ok(["check", "grizzle.config.ts"])
						yield* ok(["plan", "grizzle.config.ts"])
						yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
						yield* ok(["ready", "grizzle.config.ts"])

						if (kind === "recompress-produces-identical-contract-and-build") {
							const buildMixed = yield* fs.readFileString(`${dir}/reports/${root}/build.json`)
							const adminMixed = yield* fs.readFileString(`${dir}/admin/${root}.ts`)
							const manifestMixed = yield* fs.readFileString(`${dir}/grizzle.generated.json`)
							const modJsMixed = yield* fs.readFileString(`${dir}/shop.schema.g.js`)
							const modDtsMixed = yield* fs.readFileString(`${dir}/shop.schema.g.d.ts`)

							yield* fs.remove(v1PlainPath)
							yield* fs.writeFile(v1GzPath, encodeSnapshotBytes(v1Canonical))

							yield* ok(["check", "grizzle.config.ts"])
							yield* ok(["ready", "grizzle.config.ts"])
							yield* ok(["generate", "grizzle.config.ts"])

							assert.equal(
								yield* fs.readFileString(`${dir}/reports/${root}/build.json`),
								buildMixed,
								"build.json (bundleDigest + all SHA-256 digests) must be byte-identical"
							)
							assert.equal(
								yield* fs.readFileString(`${dir}/admin/${root}.ts`),
								adminMixed,
								"admin module must be byte-identical"
							)
							assert.equal(
								yield* fs.readFileString(`${dir}/grizzle.generated.json`),
								manifestMixed,
								"grizzle.generated.json must be byte-identical"
							)
							assert.equal(
								yield* fs.readFileString(`${dir}/shop.schema.g.js`),
								modJsMixed,
								"generated JS bindings must be byte-identical"
							)
							assert.equal(
								yield* fs.readFileString(`${dir}/shop.schema.g.d.ts`),
								modDtsMixed,
								"generated DTS bindings must be byte-identical"
							)

							yield* cleanup
							yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
							yield* ok(["ready", "grizzle.config.ts"])
						}
					})
				),
		oracle: {
			kind: "specification",
			name: "live PG19 full lifecycle with mixed legacy plain snapshot.json and compressed snapshot.json.gz yields identical build digests, contracts, and migrations"
		},
		box: "mixed legacy plain 1_v1 + compressed 2_v2 lifecycle, and in-place recompression bit-equality + fresh PG19 apply",
		show: (k) => k,
		kept: [],
		kills: []
	}
)
