/**
 * A union entry's world view read at its key reads each arm's table at the key: each arm of the view's body reads its
 * table at its own level, through its wrapper (sql/bind.ts armed, wrapper), a level PostgreSQL plans apart, and in a
 * world view's body that level is fenced apart (sql/ast.ts Fence), an unread WITH, which PostgreSQL pushes the
 * reader's qual of the key past (allpaths.c subquery_is_pushdown_safe checks no WITH), so each arm seeks Doc at the key
 * and grizzle binds it there as that read's restriction (sql/bind.ts restrictionsPast). Where each level stood apart by
 * an OFFSET 0, past which PostgreSQL pushes no qual (subquery_is_pushdown_safe, check point 1), every keyed read of the
 * view read every arm's Doc whole, a seq scan filtered by the key above the fence: the shape of every get and page of
 * the generated documents worlds' union entries (world-model's View0).
 *
 * The bound: the read fixes Doc's key in each of the two arms, so it reads Doc at most once per arm, at most one row
 * each, O(arms · log n).
 *
 * Box: world-union.fixtures.ts, a reader whose entry Docs is the documents the signed-in user owns and those of an
 * organization of the open plan, read at each of forty documents of four organizations, and at one past them, signed in
 * as the owner of every third.
 *
 * Oracle: specification, the document's organization where either rule holds it, else none (`orgsAnswered`); the plan
 * laws over the read (test/support/advice.ts servedRun, Laws 1 and 2 among them); and the bound, Doc's scans reading at
 * most one row per arm.
 *
 * Features: a document the signed-in user owns, of a closed plan and of the open one; one another user owns, of the
 * open plan; one neither rule holds; no document at the key.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { regex } from "arkregex"
import { Array as Arr, Effect, Formatter, Option } from "effect"
import { planNodes } from "#bench/harness/explain.ts"
import {
	builtOf,
	docs,
	featureOf,
	orgs,
	orgsAnswered,
	other,
	signedIn,
	type UnionFeature,
	unionGen,
	unionTemplate,
	uuidOf
} from "#test/pg/physical/world-union.fixtures.ts"
import { caseTransaction, servedRead, servedRun } from "#test/support/advice.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { sealedEntrySql } from "#test/support/session-seal.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** The arms of Docs, each reading Doc once at the key. */
const arms = 2

/** The uuid of the number SQL's `n` holds, as uuidOf spells it. */
const uuidSql = (n: string): string =>
	`('00000000-0000-0000-0000-' || lpad((${n})::text, 12, '0'))::uuid`

/** A union entry read at its key reads each arm's table at the key. */
export const aUnionEntryReadAtItsKeyReadsEachArmsTableAtTheKey = property.exhaust(
	finite(unionGen),
	{
		needs: { stored: Substrate.rolledBack(unionTemplate) },
		situations: [
			"a document the signed-in user owns, of a closed plan",
			"a document the signed-in user owns, of the open plan",
			"a document another user owns, of the open plan",
			"a document neither rule holds",
			"no document at the key"
		] satisfies ReadonlyArray<Reached<UnionFeature>>,
		check:
			({ stored }, k) =>
			(n) =>
				Effect.gen(function* () {
					const { connection, value } = yield* stored
					const installed = value.installed
					const built = builtOf(installed.declared)
					const orgTable = namesOf(installed).table(built.Org)
					const docTable = namesOf(installed).table(built.Doc)
					yield* connection.query(
						`INSERT INTO ${orgTable} (id, plan) SELECT ${uuidSql("1000000 + o")}, CASE WHEN o % 2 = 0 THEN 5 ELSE 1 END FROM generate_series(1, ${String(orgs)}) AS o(o)`,
						[]
					)
					yield* connection.query(
						`INSERT INTO ${docTable} (doc, org, owner) SELECT ${uuidSql("n")}, ${uuidSql(`1000001 + n % ${String(orgs)}`)}, CASE WHEN n % 3 = 0 THEN '${signedIn}' ELSE '${other}' END FROM generate_series(1, ${String(docs)}) AS n(n)`,
						[]
					)
					yield* connection.query(
						sealedEntrySql(
							installed.names.claimsReader.schema,
							`{"Session":{"sub":"${signedIn}"}}`
						),
						[]
					)
					const read = yield* servedRead(
						installed,
						built.login.roles.reader,
						built.programs.docAt,
						"docAt, a read of Docs at its key"
					)
					const plan = yield* servedRun(caseTransaction(connection), read, { doc: uuidOf(n) })
					const at = `${String(n)}: ${read.statement.sql}`
					assert.equal(
						plan.actualRows,
						orgsAnswered(n).length,
						`${at}\nthe read answers the document's organization where either rule holds it, else none`
					)
					const doc = regex('\\."([^"]+)"$').exec(docTable)?.[1]
					const scans = Arr.map(
						Arr.filter([...planNodes(plan)], (p) => Option.getOrUndefined(p.relation) === doc),
						(p) => ({
							node: p.nodeType,
							rows: (p.actualRows + p.rowsRemovedByFilter) * p.actualLoops
						})
					)
					assert.ok(
						scans.length === arms && Arr.every(scans, (s) => s.rows <= 1),
						`${at}\neach arm reads Doc at its key, at most one row: ${Formatter.format(scans)}`
					)
					k.note(featureOf(n))
				}),
		oracle: {
			kind: "specification",
			name: "the document's organization where either rule holds it, else none; the plan laws over the read (Laws 1 and 2 among them); and each arm's scan of Doc reading at most one row"
		},
		box: "a reader whose entry Docs, the documents the signed-in user owns and those of an organization of the open plan, a union of two rules each matching Doc and Org, read at each of forty documents of four organizations and one past them",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					'const fenceBy: { readonly [P in Prover]: Fence } = { binding: "barrier", postgres: "apart" }\n',
				replacement:
					'const fenceBy: { readonly [P in Prover]: Fence } = { binding: "barrier", postgres: "barrier" }\n',
				why: "A world view's body stands each level apart by a barrier, OFFSET 0, past which PostgreSQL pushes no qual: each arm reads Doc whole, a seq scan of forty rows under the key's filter above the fence, two arms' 80 rows where the key bounds them at one each."
			}
		]
	}
)
