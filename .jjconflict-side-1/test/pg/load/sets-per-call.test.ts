/**
 * The set-based load's oracle over commit-time laws on PostgreSQL 19 (lane LOAD-PROOF): addSets' per-call write
 * (compiler/lower/test/golden/load-sets/sets.ddl.sql), each document its own call in its own transaction in document
 * order, answers what applying the documents one by one states (sets.fixtures.ts setsSequential): each document Applied
 * or Refused with the first law its call meets (a partial key at Part's insert, the key payload checks, then the
 * commit-time probes: the mutual cycle's two inclusions, a set-wise inclusion onto a selected side, a derived parent, a
 * derived key), its SQLSTATE, CONSTRAINT and DETAIL, and the five relations' final contents.
 *
 * Oracle: the specification, sequential application in document order (sets.fixtures.ts setsSequential).
 *
 * Features: the commit-time shapes a batch holds (sets.fixtures.ts setsShapes), each reached when its documents answer
 * the verdicts it states.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem } from "effect"
import { superuser } from "#test/pg/load/load.fixtures.ts"
import {
	setsBatches,
	setsContentsOf,
	setsDdl,
	type SetsDrawn,
	setsInstalled,
	setsPerCall,
	setsSeeded,
	setsSequential,
	type SetsShape,
	setsWriteOf
} from "#test/pg/load/sets.fixtures.ts"

export const thePerCallWriteAnswersSequentialApplicationOfCommitTimeLaws = property.explore(
	setsBatches,
	{
		needs: { db: Database.fresh(setsInstalled) },
		check:
			({ db }, c: Case<SetsShape>) =>
			(drawn: SetsDrawn) =>
				Effect.scoped(
					Effect.gen(function* () {
						const clone = yield* db
						const fs = yield* FileSystem.FileSystem
						const ddl = yield* Effect.orDie(fs.readFileString(setsDdl))
						const w = setsWriteOf(ddl)
						const client = yield* superuser(clone.member, clone.name)
						yield* setsSeeded(client, drawn.batch.seed)
						const verdicts = yield* setsPerCall(client, w, drawn.batch.docs)
						const contents = yield* setsContentsOf(client)
						const stated = setsSequential(drawn.batch)
						assert.deepEqual(verdicts, [...stated.verdicts], "each document's verdict")
						assert.deepEqual(contents, stated.contents, "the five relations' contents")
						for (const p of drawn.placed) {
							if (Arr.every(p.at, (k, i) => verdicts[k]?.kind === p.expect[i])) {
								c.note(p.shape)
							}
						}
					})
				),
		oracle: {
			kind: "specification",
			name: "sequential application in document order (sets.fixtures.ts setsSequential)"
		},
		kept: [],
		kills: [
			{
				file: "compiler/lower/test/golden/load-sets/sets.ddl.sql",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
				original: 'WHERE g__1."id" = g__0."part" AND g__1."kind" = E\'\'x\'\'::text)) AS __v',
				replacement: 'WHERE g__1."id" = g__0."part")) AS __v',
=======
				original:
					'WHERE g__1."id" = g__0."part" AND g__1."kind" = E\'\'x\'\'::text) OFFSET 0) AS __v',
				replacement: 'WHERE g__1."id" = g__0."part") OFFSET 0) AS __v',
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
				original:
					'WHERE g__1."id" = g__0."part" AND g__1."kind" = E\'\'x\'\'::text) OFFSET 0) AS __v',
				replacement: 'WHERE g__1."id" = g__0."part") OFFSET 0) AS __v',
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
				original:
					'WHERE g__1."id" = g__0."part" AND g__1."kind" = E\'\'x\'\'::text) OFFSET 0) AS __v',
				replacement: 'WHERE g__1."id" = g__0."part") OFFSET 0) AS __v',
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				why: "A set-wise inclusion probe that drops its side's selection admits a tag of a y part."
			},
			{
				file: "compiler/lower/test/golden/load-sets/sets.ddl.sql",
				original: 'WHERE g__1."kind" = E\'\'x\'\'::text AND g__1."id" = g__0."part"',
				replacement: 'WHERE g__1."id" = g__0."part"',
				why: "A derived parent probed as its table, not its definition, admits a badge of a y part."
			},
			{
				file: "compiler/lower/test/golden/load-sets/sets.ddl.sql",
				original: 'AND NOT g__0."id" = g__1."id"',
				replacement: "AND false",
				why: "A derived key never probed admits two x parts of one name."
			},
			{
				file: "compiler/lower/test/golden/load-sets/sets.ddl.sql",
				original:
					'CREATE UNIQUE INDEX "Part__yName__key" ON "Sets"."Part" USING btree ("name") WHERE "kind" = E\'y\'::text;',
				replacement:
					'CREATE INDEX "Part__yName__key" ON "Sets"."Part" USING btree ("name") WHERE "kind" = E\'y\'::text;',
				why: "A partial key installed as a plain index admits two y parts of one name."
			},
			{
				file: "compiler/lower/test/golden/load-sets/sets.ddl.sql",
				original:
					'WHERE NOT EXISTS (SELECT 1 FROM "Sets"."Card" AS g__1 WHERE g__1."person" = g__0."id")',
				replacement: "WHERE false",
				why: "One side of the mutual cycle left unprobed at commit admits a person no card holds."
			}
		]
	}
)
