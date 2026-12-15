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
import { type Case, property } from "@bjornpagen/testing/property"
import { Database } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem } from "effect"
import {
	batches,
	contentsOf,
	type Drawn,
	goldenDdl,
	installed,
	perCall,
	seeded,
	sequential,
	type Shape,
	superuser,
	writeFunctionOf
} from "#test/pg/load/load.fixtures.ts"

export const thePerCallWriteAnswersSequentialApplication = property.explore(batches, {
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
						if (Arr.every(p.at, (k, i) => verdicts[k]?.kind === p.expect[i])) {
							c.note(p.shape)
						}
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
			original: "CHECK (pg_catalog.octet_length(VALUE) <= 8)",
			replacement: "CHECK (pg_catalog.octet_length(VALUE) <= 80)",
			why: "A refinement's byte bound left loose admits a label past it, and a row failing two checks is named by the wrong one."
		},
		{
			file: "compiler/lower/test/golden/load/load.ddl.sql",
			original: ', CONSTRAINT "Node__nodeSlug__key" UNIQUE ("slug")',
			replacement: ", CHECK (true)",
			why: "A UNIQUE key the installation does not hold admits two Nodes of one slug."
		},
		{
			file: "compiler/lower/test/golden/load/load.ddl.sql",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
			original: `g__1."validity" <> g__0."validity")) AS __v;\\n\\tIF cardinality(__keys) > 0 THEN\\n\\t\\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''Node__pkey'', MESSAGE = E''Node__pkey'', DETAIL = __keys::text;\\n\\tEND IF;\\n\\to__0 := pg_current_xact_id();\\n\\tRETURN;\\nEND';\nREVOKE ALL ON FUNCTION "__grizzle__Load".w__x5cbfstcrxu5cg2euc2y3sn35gbw7xcrlffk4c5nnfgef43t6dfq(`,
			replacement: `g__1."validity" = g__0."validity")) AS __v;\\n\\tIF cardinality(__keys) > 0 THEN\\n\\t\\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''Node__pkey'', MESSAGE = E''Node__pkey'', DETAIL = __keys::text;\\n\\tEND IF;\\n\\to__0 := pg_current_xact_id();\\n\\tRETURN;\\nEND';\nREVOKE ALL ON FUNCTION "__grizzle__Load".w__x5cbfstcrxu5cg2euc2y3sn35gbw7xcrlffk4c5nnfgef43t6dfq(`,
=======
			original: `g__1."validity" <> g__0."validity") OFFSET 0) AS __v;\\n\\tSET LOCAL pg_plan_advice.advice = E'''';\\n\\tIF cardinality(__keys) > 0 THEN\\n\\t\\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''Node__pkey'', MESSAGE = E''Node__pkey'', DETAIL = __keys::text;\\n\\tEND IF;\\n\\to__0 := pg_current_xact_id();\\n\\tRETURN;\\nEND';\nREVOKE ALL ON FUNCTION "__grizzle__Load".w__pjd2nczjs22a4cuzvdw6okchdgzpwi7ptmqwgd57jf5llz4yl6la(`,
			replacement: `g__1."validity" = g__0."validity") OFFSET 0) AS __v;\\n\\tSET LOCAL pg_plan_advice.advice = E'''';\\n\\tIF cardinality(__keys) > 0 THEN\\n\\t\\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''Node__pkey'', MESSAGE = E''Node__pkey'', DETAIL = __keys::text;\\n\\tEND IF;\\n\\to__0 := pg_current_xact_id();\\n\\tRETURN;\\nEND';\nREVOKE ALL ON FUNCTION "__grizzle__Load".w__pjd2nczjs22a4cuzvdw6okchdgzpwi7ptmqwgd57jf5llz4yl6la(`,
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			original: `g__1."validity" <> g__0."validity") OFFSET 0) AS __v;\\n\\tSET LOCAL pg_plan_advice.advice = E'''';\\n\\tIF cardinality(__keys) > 0 THEN\\n\\t\\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''Node__pkey'', MESSAGE = E''Node__pkey'', DETAIL = __keys::text;\\n\\tEND IF;\\n\\to__0 := pg_current_xact_id();\\n\\tRETURN;\\nEND';\nREVOKE ALL ON FUNCTION "__grizzle__Load".w__pjd2nczjs22a4cuzvdw6okchdgzpwi7ptmqwgd57jf5llz4yl6la(`,
			replacement: `g__1."validity" = g__0."validity") OFFSET 0) AS __v;\\n\\tSET LOCAL pg_plan_advice.advice = E'''';\\n\\tIF cardinality(__keys) > 0 THEN\\n\\t\\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''Node__pkey'', MESSAGE = E''Node__pkey'', DETAIL = __keys::text;\\n\\tEND IF;\\n\\to__0 := pg_current_xact_id();\\n\\tRETURN;\\nEND';\nREVOKE ALL ON FUNCTION "__grizzle__Load".w__pjd2nczjs22a4cuzvdw6okchdgzpwi7ptmqwgd57jf5llz4yl6la(`,
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			original: `g__1."validity" <> g__0."validity") OFFSET 0) AS __v;\\n\\tSET LOCAL pg_plan_advice.advice = E'''';\\n\\tIF cardinality(__keys) > 0 THEN\\n\\t\\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''Node__pkey'', MESSAGE = E''Node__pkey'', DETAIL = __keys::text;\\n\\tEND IF;\\n\\to__0 := pg_current_xact_id();\\n\\tRETURN;\\nEND';\nREVOKE ALL ON FUNCTION "__grizzle__Load".w__pjd2nczjs22a4cuzvdw6okchdgzpwi7ptmqwgd57jf5llz4yl6la(`,
			replacement: `g__1."validity" = g__0."validity") OFFSET 0) AS __v;\\n\\tSET LOCAL pg_plan_advice.advice = E'''';\\n\\tIF cardinality(__keys) > 0 THEN\\n\\t\\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''Node__pkey'', MESSAGE = E''Node__pkey'', DETAIL = __keys::text;\\n\\tEND IF;\\n\\to__0 := pg_current_xact_id();\\n\\tRETURN;\\nEND';\nREVOKE ALL ON FUNCTION "__grizzle__Load".w__pjd2nczjs22a4cuzvdw6okchdgzpwi7ptmqwgd57jf5llz4yl6la(`,
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			why: "A key check of addGraph's own write function (the one the per-call oracle calls, beside the load's identical one) that compares the wrong way admits a differing row and refuses an equal replay."
		}
	]
})
