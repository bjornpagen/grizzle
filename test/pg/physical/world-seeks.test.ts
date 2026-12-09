/**
 * A world view whose body its installation split into seeks keeps those seeks under every reader, and a reader's quals
 * restrict none of them: each seek is read through its wrapper, fenced by OFFSET 0, which PostgreSQL pushes no qual past
 * (allpaths.c subquery_is_pushdown_safe), so a qual the reader fixes stands above the seeks, a filter of their derived
 * table, and each seek reads its range as the installed text states it (sql/bind.ts tableEntry `shaping`, each seek a
 * source of its own no restriction keys). Where the seeks read the reader's restriction as their own, grizzle bound the
 * document in each seek's index condition while PostgreSQL applied it above the fence.
 *
 * Box: world-seeks.fixtures.ts, a reader whose entry Open is every item but number 0 of the numbers from 0, a range its
 * point splits, read at a document and at a document past each anchor.
 *
 * Oracle: specification, the numbers of the document past the anchor but 0 (`numbersAnswered`), and the plan laws over each
 * read (test/support/advice.ts servedRun).
 *
 * Features: a read at the document; a read past an anchor.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect, Formatter } from "effect"
import {
	numbersAnswered,
	builtOf,
	doc,
	featureOf,
	numbers,
	type SeeksFeature,
	seeksGen,
	seeksTemplate
} from "#test/pg/physical/world-seeks.fixtures.ts"
import { caseTransaction, servedRead, servedRun } from "#test/support/advice.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** A world view split into seeks at install is read through those seeks, no reader's qual restricting them. */
export const aWorldViewSplitIntoSeeksAtInstallIsReadThroughThemNoReadersQualRestrictingThem =
	property.exhaust(finite(seeksGen), {
		needs: { stored: Substrate.rolledBack(seeksTemplate) },
		situations: ["a read at the document", "a read past an anchor"] satisfies ReadonlyArray<
			Reached<SeeksFeature>
		>,
		check:
			({ stored }, k) =>
			(c) =>
				Effect.gen(function* () {
					const { connection, value } = yield* stored
					const installed = value.installed
					const built = builtOf(installed.declared)
					yield* connection.query(
						`INSERT INTO ${namesOf(installed).table(built.Item)} (doc, no, v) SELECT d, n, d * 100 + n FROM generate_series(1, 2) AS d(d), generate_series(0, ${String(numbers - 1)}) AS n(n)`,
						[]
					)
					const read = yield* servedRead(
						installed,
						built.login.roles.reader,
						built.programs[c.program],
						`${c.program}, a read of a world view split into seeks`
					)
					const plan = yield* servedRun(caseTransaction(connection), read, {
						doc,
						after: c.after
					})
					assert.equal(
						plan.actualRows,
						numbersAnswered(c).length,
						`${Formatter.format(c)}: the read answers every number of the document past its anchor but 0\n${read.statement.sql}`
					)
					k.note(featureOf(c))
				}),
		oracle: {
			kind: "specification",
			name: "the numbers of the document past the anchor but 0, and the plan laws over each read"
		},
		box: "a reader whose entry excludes number 0 of the numbers from 0 of Item, a range its point splits at install, read at a document and past each anchor",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					"\t\t\t\tconst read = core(targets, [{ ...source }], conjunction([...conditions, ...rest]))\n",
				replacement:
					"\t\t\t\tconst read = core(targets, [source], conjunction([...conditions, ...rest]))\n",
				why: "Each seek reads the reader's restriction as its own: grizzle binds the document in each seek's index condition, where PostgreSQL, stopped by the seek's OFFSET 0 fence, applies it above the seeks (Law 2: the document is bound, read outside its index condition)."
			}
		]
	})
