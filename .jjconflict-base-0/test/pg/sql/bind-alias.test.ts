/**
 * The binding reads every relation a hand-written sub-link names by the declaration PostgreSQL resolves its alias to
 * (parse_relation.c refnameNamespaceItem: the innermost query level whose FROM, in reach of the reference, declares
 * the name), whatever other place of the statement declares the same alias: an inner declaration shadowing an
 * enclosing one, or two sub-links of one WHERE each declaring it. So the bound statement, run on PostgreSQL 19, delivers
 * the rows the statement as written does.
 *
 * Property: over P(k, a) and Q(k, b), each keyed by k, and drawn rows of each, a statement that reads an outer
 * declaration's value column and holds an EXISTS whose inner declaration is read by its key through a driving row, the
 * two aliases drawn alike or apart, the EXISTS inside the outer declaration's read or beside it in a scalar sub-link of
 * its own: the bound statement's rows are the written statement's.
 *
 * Oracle: PostgreSQL itself, running the written statement, whose names it resolves level by level.
 *
 * Features: an inner alias shadowing an enclosing one; two sub-links naming one alias; the shared alias over two tables;
 * aliases apart.
 */

import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { bindStatement, fixedSeeks, keyedReads } from "#compiler/sql/bind.ts"
import { AdviceScope } from "#compiler/sql/naming.ts"
import { printStatement } from "#compiler/sql/print.ts"
import {
	type AliasCase,
	type AliasFeature,
	aliasCaseGen,
	aliasCatalog,
	aliasDdl,
	aliasSchema,
	aliasStatement,
	reachedOf
} from "#test/pg/sql/bind-alias.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

const situations: ReadonlyArray<AliasFeature> = [
	"an inner alias shadowing an enclosing one",
	"two sub-links naming one alias",
	"the shared alias over two tables",
	"aliases apart"
]

const inserts = (c: AliasCase): ReadonlyArray<string> =>
	Arr.flatMap(["p", "q"] as const, (t) =>
		c.rows[t].length === 0
			? []
			: [
					`INSERT INTO ${aliasSchema}.${t} VALUES ${Arr.join(
						Arr.map(c.rows[t], ([k, v]) => `(${k}, ${v})`),
						", "
					)}`
				]
	)

const texts = (rows: ReadonlyArray<ReadonlyArray<unknown>>): ReadonlyArray<string> =>
	Arr.map(rows, (row) =>
		Arr.join(
			Arr.map(row, (cell) => Formatter.format(cell)),
			","
		)
	)

/**
 * A statement whose hand-written sub-link declares an alias another place declares too is bound to the relation
 * PostgreSQL resolves each reference to: its bound rows are its written rows.
 */
export const aBoundStatementReadsEachAliasAtTheDeclarationPostgreSQLResolvesItTo = property.explore(
	aliasCaseGen,
	{
		needs: { tx: Substrate.rolledBack(baseSubstrate) },
		situations,
		budget: { floor: 1, steered: 40 },
		check:
			({ tx }, c: Case<AliasFeature>) =>
			(drawn: AliasCase) =>
				Effect.gen(function* () {
					const { connection: admin } = yield* tx
					for (const ddl of [...aliasDdl, ...inserts(drawn)]) {
						yield* admin.queryValues(ddl, [])
					}
					const written = aliasStatement(drawn)
					const writtenText = printStatement(written)
					const boundText = printStatement(
						bindStatement(written, new AdviceScope(), aliasCatalog, keyedReads, fixedSeeks)
							.statement
					)
					const expected = yield* admin.queryValues(writtenText, [])
					const got = yield* admin.queryValues(boundText, [])
					assertThat(
						texts(got),
						multisetOf<string>(texts(expected)),
						`${writtenText}\nbound: ${boundText}`
					)
					c.noteAll(reachedOf(drawn))
				}),
		oracle: {
			kind: "second-implementation",
			name: "PostgreSQL's own resolution of the written statement's aliases (parse_relation.c)"
		},
		kept: [
			{
				token: ReplayToken(
					"test/pg/sql/bind-alias.test.ts#aBoundStatementReadsEachAliasAtTheDeclarationPostgreSQLResolvesItTo:e.2:0.1.1.1.0.0.1.0.0.1.1.0"
				),
				reason:
					"Q as r2 around an EXISTS over P as d and P as r2 at r2.k = d.k: the binding read the inner r2.k as the outer Q's key, its EXISTS seeking P at Q's row, so a row of Q no key of P matched was left out, a wrong result with no error (red at main 9bd6d5a9)",
				since: "2026-12-11"
			}
		],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					"\tconst uncast = uncastStatement(apartStatement(foldedOnce(statement, catalog)), catalog)\n",
				replacement: "\tconst uncast = uncastStatement(foldedOnce(statement, catalog), catalog)\n",
				why: "A statement bound with its aliases as written: an inner declaration's references are read at the enclosing relation of its name, and a probe delivers every column any place reads of the name, so the bound statement drops rows or reads a column its table lacks (42703)."
			}
		]
	}
)
