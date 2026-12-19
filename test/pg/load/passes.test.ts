/**
 * The set-based load's pass count on PostgreSQL 19 (lane LOAD-PROOF): a load decides its documents in passes bounded
 * by the batch's chain of cross-document dependence, never by its document count, as refactor/lanes/LOAD-LAWS.md's
 * PASS COUNTS rules: k documents clashing on one key take one pass; a valid chain of d inclusion edges (document i's
 * parent written by document i - 1) takes d + 1; the same chain with document 0 refused takes d + 1 where a loop law
 * refuses it, and d where the domain prepass does (the count is where the first refusal falls: the lead's ruling); a cross-key
 * clash Z < A < B (Z and A differ on K2, A and B on K1) takes 2; independent documents take 1. Each batch's verdicts
 * are also the sequential application's (load.fixtures.ts sequential). The count is held while the staged rows grow: the
 * same chain or clash among 10 and 100 independent documents takes the same passes (each law one anti-join over the
 * stage, O(s log n) for s staged rows, so a load costs O(passes × laws × s log n) and passes never grow with s).
 *
 * Oracle: the specification, LOAD-LAWS.md's PASS COUNTS, and sequential application in document order.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database } from "@bjornpagen/testing/resources"
import { Effect, FileSystem } from "effect"
import {
	contentsOf,
	goldenDdl,
	installed,
	loaded,
	loadFunctionOf,
	passCases,
	type PassCase,
	seeded,
	sequential,
	superuser,
	writeFunctionOf
} from "#test/pg/load/load.fixtures.ts"

export const aLoadsPassesAreItsDependenceChainPlusOne = property.exhaust(
	finite((source) => source.draw(element(passCases))),
	{
		needs: { db: Database.fresh(installed) },
		situations: [],
		check:
			({ db }) =>
			(pc: PassCase) =>
				Effect.scoped(
					Effect.gen(function* () {
						const fs = yield* FileSystem.FileSystem
						const ddl = yield* Effect.orDie(fs.readFileString(goldenDdl))
						const clone = yield* db
						const client = yield* superuser(clone.member, clone.name)
						yield* seeded(client, writeFunctionOf(ddl), pc.batch.seed)
						const answered = yield* loaded(client, loadFunctionOf(ddl), pc.batch.docs)
						const contents = yield* contentsOf(client)
						const stated = sequential(pc.batch)
						assert.deepEqual(
							answered.verdicts,
							[...stated.verdicts],
							`${pc.name}: each document's verdict`
						)
						assert.deepEqual(contents, stated.contents, `${pc.name}: Node's and Edge's contents`)
						assert.equal(answered.passes, pc.passes, `${pc.name}: the passes the load took`)
					})
				),
		oracle: {
			kind: "specification",
			name: "refactor/lanes/LOAD-LAWS.md PASS COUNTS, and sequential application"
		},
		box: "independent documents, 2-4 same-key clashes, valid and refused inclusion chains of depth 1-4, a cross-key clash, a chain and a clash among 10 and 100 independent documents",
		show: (pc) => pc.name,
		kept: [],
		kills: [
			{
				file: "compiler/test/lower/golden/load/load.ddl.sql",
				original:
					'\\n\\tDELETE FROM "__grizzle__Load".st__kqfmfhtb2oecvplugecoxpj3rhzur3srdqzofstnnpkkhjduugpa AS l__0 WHERE l__0.__xact = pg_catalog.pg_current_xact_id() AND l__0.__o = ANY (ARRAY(',
				replacement:
					'\\n\\tDELETE FROM "__grizzle__Load".st__kqfmfhtb2oecvplugecoxpj3rhzur3srdqzofstnnpkkhjduugpa AS l__0 WHERE false AND l__0.__xact = pg_catalog.pg_current_xact_id() AND l__0.__o = ANY (ARRAY(',
				why: "A document the domain prepass refuses left in Node's stage holds its dependents a pass longer than its refusal decides them."
			}
		]
	}
)
