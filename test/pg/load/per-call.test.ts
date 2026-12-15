/**
 * The set-based load's oracle on PostgreSQL 19 (lane LOAD-PROOF): addGraph's per-call write (compiler/lower/test/
 * golden/load/load.ddl.sql), each document of a batch its own call in its own transaction in document order, answers
 * what applying the documents one by one states (load.fixtures.ts sequential): each document Applied or Refused with
 * the first law it violates (its SQLSTATE, CONSTRAINT and DETAIL), and Node's and Edge's final contents. The set-based
 * load (test/pg/load/load.test.ts) is held to this oracle, so the oracle is held to the specification first.
 *
 * Oracle: the specification, sequential application in document order (load.fixtures.ts sequential).
 *
 * Features: the shapes of cross-document dependence a batch holds (load.fixtures.ts shapes), each reached when its
 * documents answer the verdicts it states.
 */

import { assert } from "@bjornpagen/testing/assert"
import { aimed } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, Template, type TemplateDatabase } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem } from "effect"
import {
	batchOf,
	contentsOf,
	type Drawn,
	goldenDdl,
	installable,
	perCall,
	seeded,
	sequential,
	type Shape,
	shapes,
	superuser,
	writeFunctionOf
} from "#test/pg/load/load.fixtures.ts"

/**
 * The CPU a worker may spend building the template: root Load's installation, from its golden DDL.
 *
 * @limitKind provisional
 * @owner the set-based load's PostgreSQL tests (test/pg/load)
 * @unit milliseconds of CPU
 * @scope one template build of root Load's installation on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 10_000

const installed = Template.database({
	declaredIn: import.meta,
	name: "load-graph",
	content: "compiler/lower/test/golden/load/load.ddl.sql, root Load's installation, empty",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.scoped(
			Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem
				const ddl = yield* Effect.orDie(fs.readFileString(goldenDdl))
				const client = yield* superuser(target.member, target.name)
				yield* Effect.promise(() => client.query(installable(ddl)))
			})
		)
})

/** Every shape at least once: a batch aimed at one holds it among filler; any other holds a drawn few. */
const space = aimed<Drawn, Shape>(
	(s) => batchOf(Arr.filter(shapes, () => s.choose(0, 3) === 0))(s),
	{
		keyClash: batchOf(["keyClash"]),
		inclusionMiss: batchOf(["inclusionMiss"]),
		badCell: batchOf(["badCell"]),
		forwardReference: batchOf(["forwardReference"]),
		winnerRefused: batchOf(["winnerRefused"]),
		equalReplay: batchOf(["equalReplay"]),
		crossKey: batchOf(["crossKey"]),
		refusedChain: batchOf(["refusedChain"]),
		validChain: batchOf(["validChain"])
	}
)

export const thePerCallWriteAnswersSequentialApplication = property.explore(space, {
	needs: { db: Database.fresh(installed) },
	check:
		({ db }, c: Case<Shape>) =>
		(drawn: Drawn) =>
			Effect.scoped(
				Effect.gen(function* () {
					const clone = yield* db
					const fs = yield* FileSystem.FileSystem
					const ddl = yield* Effect.orDie(fs.readFileString(goldenDdl))
					const w = writeFunctionOf(ddl)
					const client = yield* superuser(clone.member, clone.name)
					yield* seeded(client, w, drawn.batch.seed)
					const verdicts = yield* perCall(client, w, drawn.batch.docs)
					const contents = yield* contentsOf(client)
					const stated = sequential(drawn.batch)
					assert.deepEqual(verdicts, [...stated.verdicts], "each document's verdict")
					assert.deepEqual(contents, stated.contents, "Node's and Edge's contents")
					for (const p of drawn.placed) {
						if (Arr.every(p.at, (k, i) => verdicts[k]?.kind === p.expect[i])) c.note(p.shape)
					}
				})
			),
	oracle: {
		kind: "specification",
		name: "sequential application in document order (load.fixtures.ts sequential)"
	},
	kept: [],
	kills: [
		{
			file: "compiler/lower/test/golden/load/load.ddl.sql",
			original: "(((VALUE).c__1)[1]).c__0 < 100::int8",
			replacement: "(((VALUE).c__1)[1]).c__0 < 1000::int8",
			why: "An arm's check left out of its sum's domain admits a cell outside its arm."
		},
		{
			file: "compiler/lower/test/golden/load/load.ddl.sql",
			original:
				'ALTER TABLE "Load"."Edge" ADD CONSTRAINT "edgeSrc" FOREIGN KEY ("src") REFERENCES "Load"."Node" ("id");',
			replacement: 'ALTER TABLE "Load"."Edge" VALIDATE CONSTRAINT "edgeDst";',
			why: "An inclusion the installation does not enforce admits an edge whose source no Node holds."
		},
		{
			file: "compiler/lower/test/golden/load/load.ddl.sql",
			original: 'g__1."validity" <> g__0."validity"',
			replacement: 'g__1."validity" = g__0."validity"',
			why: "A key check that compares the wrong way admits a differing row and refuses an equal replay."
		}
	]
})
