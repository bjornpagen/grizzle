/**
 * A breaking generation's declared retirement, run as the command line runs it (the checkout's bin over the engine the
 * Idris gate built, a fresh database of stock PostgreSQL 19, as the bootstrap superuser), over a genuinely incompatible
 * pair: the first generation serves `forward` (Left then Right, in two strata) and `backward` (Right then Left), which
 * its lock plan serializes by their lock group; the second keeps `backward` alone, which alone takes no lock, so beside
 * the first generation's `forward` the two would take Left's and Right's row locks in a cycle (Analysis.Robust
 * checkAcross: Conflicts). So:
 *
 * 1. the second generation drafted with no retirement declared is refused (GZ1016), naming the cycle and the fix;
 * 2. declared (`retirements: [{ root: "Pair", ordinal: 0 }]`), it drafts alone, why breaking, retiring generation 0;
 * 3. migrated, the installation accepts the second generation's contract alone: no binding of the first can call
 *    beside it;
 * 4. the declaration left in place once generation 1 is committed is stale (GZ1017), naming the committed ordinal.
 *
 * Oracle: the specification, Migrate.Draft's place and Analysis.Robust's checkAcross.
 */

import { readCanonical } from "@bjornpagen/grizzle-engine/protocol"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Option, Predicate, String as Str } from "effect"
import { asSuperuser, dropRoles, grizzle, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the breaking retirement test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "breaking-retirement",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "Pair"

/** The project's configuration, its retirements as given. */
const config = (retirements: string) => `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["pair.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: ${retirements}
} satisfies gConfig.Config
`

/** The pair's schema: `backward` always, `forward` in the first generation alone. */
const schema = (withForward: boolean) => `import * as g from "@bjornpagen/grizzle/schema"

export const Keys = g.lockGroup("Keys", { k: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
export const Left = g.mutable(Keys, "Left", { k: g.int8, x: g.int8 }, (t) => [t.k])
export const Right = g.mutable(Keys, "Right", { k: g.int8, x: g.int8 }, (t) => [t.k])

export const Pair = g.schema("Pair", [Left, Right], [Keys])

const left = g.transition(Pair).params({ left: g.tuplesOf(Left) }).changes((u, p) => [u.update(Left, p.left)])
const right = g.transition(Pair).params({ right: g.tuplesOf(Right) }).changes((u, p) => [u.update(Right, p.right)])

${withForward ? `export const forward = g.updateProgram("forward", Pair, g.call, g.sequential(left, right), [], [], () => [])` : ""}
export const backward = g.updateProgram("backward", Pair, g.call, g.sequential(right, left), [], [], () => [])

export const writer = g.principal("pair_writer", Pair, [], [Left, Right], [${withForward ? "forward, " : ""}backward], [], [], [g.policy(Left, g.allTuples), g.policy(Right, g.allTuples)], [], [])

export const pair_app = g.loginRole("pair_app", Pair, [writer], 4, 10_000)
`

/** A snapshot's member, read from its canonical text. */
const member = (text: string, key: string): unknown => {
	const r = readCanonical(Str.trimEnd(text))
	return r.kind === "read" && Predicate.isObject(r.value) && Predicate.hasProperty(r.value, key)
		? r.value[key]
		: assert.fail(`a snapshot's ${key}`)
}

/** A generation's contract id, as its snapshot states it. */
const contractOf = (text: string): string => {
	const g = member(text, "generation")
	return Predicate.isObject(g) &&
		Predicate.hasProperty(g, "contract") &&
		Predicate.isString(g.contract)
		? g.contract
		: assert.fail("a snapshot's generation serves a contract")
}

const sequence = (checkoutRoot: string, pg: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-breaking-" })
			yield* fs.writeFileString(`${dir}/grizzle.config.ts`, config("[]"))
			yield* fs.writeFileString(`${dir}/pair.schema.ts`, schema(true))
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, pg, database, asSuperuser)
			const ok = (argv: ReadonlyArray<string>) =>
				Effect.map(run(argv), (r) =>
					assert.equal(r.status, 0, `${Arr.join(argv, " ")}: ${Arr.join(r.lines, "; ")}`)
				)
			const refused = (argv: ReadonlyArray<string>, code: string, what: string) =>
				Effect.map(run(argv), (r) =>
					assert.ok(
						r.status === 1 && Arr.some(r.lines, Str.includes(code)),
						`${what}: ${String(r.status)} ${Arr.join(r.lines, "; ")}`
					)
				)
			const migrate = ["migrate", "grizzle.config.ts", "--lock-wait", "2"]
			yield* ok(["generate", "grizzle.config.ts"])
			yield* ok(["migrate", "new", "grizzle.config.ts", "init"])
			yield* ok(migrate)

			yield* fs.writeFileString(`${dir}/pair.schema.ts`, schema(false))
			yield* ok(["generate", "grizzle.config.ts"])
			yield* refused(
				["migrate", "new", "grizzle.config.ts", "backward"],
				"GZ1016",
				"a breaking generation undeclared"
			)

			yield* fs.writeFileString(
				`${dir}/grizzle.config.ts`,
				config(`[{ root: "${root}", ordinal: 0 }]`)
			)
			yield* ok(["migrate", "new", "grizzle.config.ts", "backward"])
			const folders = yield* fs.readDirectory(`${dir}/migrations/${root}`)
			const second = Option.getOrElse(Arr.findFirst(folders, Str.startsWith("2_")), () =>
				assert.fail("migrate new wrote the breaking folder")
			)
			const snapshot = yield* fs.readFileString(`${dir}/migrations/${root}/${second}/snapshot.json`)
			assert.deepEqual(
				member(snapshot, "window"),
				{ kind: "alone", retires: 0, why: "breaking" },
				"the breaking folder's window retires generation 0"
			)

			yield* ok(migrate)
			const accepted = yield* rows(
				pg,
				database,
				`SELECT encode(contract, 'hex') FROM "__grizzle__${root}".accepted_contract ORDER BY 1`
			)
			assert.deepEqual(
				accepted,
				[contractOf(snapshot)],
				"the second generation's contract alone is accepted"
			)

			yield* refused(
				["migrate", "new", "grizzle.config.ts", "again"],
				"GZ1017",
				"a retirement left past its commit"
			)
		})
	)

export const aBreakingGenerationRetiresItsPredecessorOnlyWhenDeclared = property.exhaust(
	finite(() => "breaking"),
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
						const drop = dropRoles(clone.member, clone.name, root)
						yield* drop
						yield* sequence(checkoutRoot, clone.member, clone.name).pipe(Effect.ensuring(drop))
					})
				),
		oracle: {
			kind: "specification",
			name: "Migrate.Draft's place and Analysis.Robust's checkAcross"
		},
		box: "forward and backward over Left and Right in opposite strata, backward kept alone in the next generation, on a fresh database",
		kept: [],
		kills: []
	}
)
