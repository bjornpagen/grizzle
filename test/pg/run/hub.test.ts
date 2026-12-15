/**
 * The watch hub loop end to end on stock PostgreSQL 19 (packages/run/src/hub.ts), through the hub an installation's
 * engine generates: the e2e fixture with a watch of itemsByTag (Tag routed by its tag, Item whole), drafted, generated
 * and migrated by the built engine, its generated module imported as an application imports it (by a child Node
 * process, test/pg/run/hub.instance.ts) and run as it is (the login `site`, its role `visitor`, the read itemsByTag,
 * the write tagItems, and the hub `Web$Hub` with its login `Web__hub`, by NodeDb.layer, NodeDb.hub and serveHub).
 * Nothing of the hub is written by hand:
 *
 * - den's `signals` pattern: watches of itemsByTag merged into one stream of change signals, woken by the hub's rounds
 *   while a concurrent writer tags items through tagItems;
 * - a resume across a gap answers Resynced with the value after it;
 * - a round from below the floor, where a collection deleted the change row of a transaction the hub's last snapshot
 *   saw in progress, still reaches the watch;
 * - the fence's diagnosis: a hub statement that meets a catalog it was not prepared against (watch_poll dropped, 42883)
 *   on an installation that still serves the hub's member is the engine's own fault, an EngineFault naming 42883, and
 *   the hub serves on; once the installation is migrating, the same failure is Stale Migrating, and the hub's watches
 *   end Stale.
 *
 * Oracle: the read's own value after the writer (every watch's last event equals it, and each event's value holds the
 * one before it: the writer only tags); a resume's Resynced value is the read's value after the gap; the row the
 * collection deleted is gone, and the watch still shows its item; the fence's diagnosis, by the installation's state.
 *
 * Features: the watch hub (loop, rounds, collection, floor, the hub login's fenced diagnosis), the generated hub, the
 * runtime watch.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem } from "effect"
import { asSuperuser, dropRoles, installed, node, projectOf } from "#test/pg/cli/cli.fixtures.ts"
import { e2eCorpus, watchedInput } from "#test/pg/watch/watched.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind measured
 * @evidence the empty template of test/pg/cli/apply.test.ts, built under the same budget.
 * @scope one template build of an empty database on one member
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "run-hub",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

/** The child's program: the generated module `grizzle generate` wrote in its directory, imported, and the scenario run over it. */
const scenarioProgram = (checkoutRoot: string): string =>
	Arr.join(
		[
			`import * as m from "./test/fixtures/e2e-v1/web.schema.g.js"`,
			`import { runGeneratedHub } from "${checkoutRoot}/test/pg/run/hub.instance.ts"`,
			`await runGeneratedHub(m)`
		],
		"\n"
	)

const run = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const corpus = yield* fs.readFileString(e2eCorpus(checkoutRoot))
		const { dir, descs } = yield* projectOf(checkoutRoot, [["Web", watchedInput(corpus)]])
		yield* installed(checkoutRoot, dir, descs, member, database)
		const ran = yield* node(dir, scenarioProgram(checkoutRoot), [], member, database, asSuperuser)
		assert.equal(ran.status, 0, `the generated hub's scenario: ${Arr.join(ran.lines, "\n")}`)
	})

/** The generated hub's loop wakes den's signals watches through writes, gaps and the floor, and is Stale only when fenced. */
export const theGeneratedHubWakesEveryWatchAndIsStaleOnlyWhenFenced = property.exhaust(
	finite((source) =>
		source.draw(
			element([
				"den's signals over itemsByTag(a) and itemsByTag(b), a writer, a gap, a floor, a drift then a migration"
			] as const)
		)
	),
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
						yield* dropRoles(clone.member, clone.name, "Web")
						yield* Effect.scoped(run(checkoutRoot, clone.member, clone.name)).pipe(
							Effect.ensuring(dropRoles(clone.member, clone.name, "Web"))
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "the read's own value after each write; the resume's value after its gap; the collected row's absence; the fence's diagnosis"
		},
		box: "hub.ts's loop over the e2e fixture's generated hub (Web$Hub) and its itemsByTag read, on PostgreSQL 19",
		kept: [],
		kills: [
			{
				file: "packages/run/src/hub.ts",
				original: "if (wire.bool(exceeded)) {",
				replacement: "if (false) {",
				why: "A round from below the floor would wake only the matched subscriptions, and the collected transaction's item would never reach its watch."
			},
			{
				file: "packages/run/src/hub.ts",
				original:
					"yield* Effect.forEach(exit.value.woken, (s) => Queue.offer(s.wakeups, undefined), {",
				replacement:
					"yield* Effect.forEach([], (s: Subscriber) => Queue.offer(s.wakeups, undefined), {",
				why: "A round that matched a watch would not wake it, and no write after a watch's first read would reach it."
			},
			{
				file: "packages/run/src/hub.ts",
				original: "member: Uint8Array.fromHex(session.hub.login.contractId)",
				replacement: "member: new Uint8Array(32)",
				why: "The hub would diagnose a member no contract holds: a drift on a serving installation would read as NotInstalled, Stale, for what is grizzle's own fault."
			}
		]
	}
)
