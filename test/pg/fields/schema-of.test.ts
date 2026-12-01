/**
 * A stored type's Effect Schema (adapter/public/domain.ts schemaOf) against PostgreSQL 19: a domain's schema decodes a
 * value exactly where PostgreSQL's input of the installed DOMAIN admits its text, its base type's input function and
 * every CHECK of the domain (pg_input_is_valid), so a value a boundary decodes is one a column of the domain stores, and
 * one it refuses is one PostgreSQL refuses.
 *
 * The box: three domains, qti-pie's SittingKey (an int8 under a predicate of its range), metis's GradeRank (an int4
 * from -1 to 12) and a handle (a pattern of one to eight lowercase letters under a predicate of at most four
 * characters), installed through their first migration; each case one to twelve values, each of one domain, drawn at
 * every edge: int8's and int4's ranges and past them, the predicates' bounds, a half, which no integer is, the
 * pattern's and the empty text. Every value of a case is asked of PostgreSQL in one statement.
 *
 * Oracle: PostgreSQL itself, its input of each domain.
 *
 * Features: each domain's value decoded and refused.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Result, Schema } from "effect"
import { quoteIdent } from "#compiler/core/text.ts"
import { jsonText } from "#compiler/core/trusted.ts"
import { type Drawn, domainsTemplate, schemas, space } from "#test/pg/fields/schema-of.fixtures.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

type Feature = `${Drawn["domain"]} ${"decoded" | "refused"}`

/** Whether a domain's schema decodes a drawn value. */
const decodes = (d: Drawn): boolean => {
	switch (d.domain) {
		case "SittingKey":
			return Result.isSuccess(Schema.decodeUnknownResult(schemas.SittingKey)(d.value))
		case "GradeRank":
			return Result.isSuccess(Schema.decodeUnknownResult(schemas.GradeRank)(d.value))
		case "Handle":
			return Result.isSuccess(Schema.decodeUnknownResult(schemas.Handle)(d.value))
	}
}

/** Each value's text and its domain's name, read by pg_input_is_valid in the order given. */
const validity =
	"SELECT pg_catalog.pg_input_is_valid(e.v ->> 'v', e.v ->> 't')::text FROM pg_catalog.jsonb_array_elements($1::pg_catalog.jsonb) WITH ORDINALITY AS e(v, n) ORDER BY e.n"

/** A domain's schema decodes exactly the values PostgreSQL's input of the installed domain admits. */
export const aDomainsSchemaDecodesExactlyWhatPostgreSQLsInputOfTheDomainAdmits = property.explore(
	space,
	{
		needs: { stored: Substrate.rolledBack(domainsTemplate) },
		situations: [
			"SittingKey decoded",
			"SittingKey refused",
			"GradeRank decoded",
			"GradeRank refused",
			"Handle decoded",
			"Handle refused"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check:
			({ stored }, c: Case<Feature>) =>
			(drawn: Arr.NonEmptyReadonlyArray<Drawn>) =>
				Effect.gen(function* () {
					const clone = yield* stored
					const names = namesOf(clone.value.installed)
					const typeOf = (d: Drawn): string =>
						`${quoteIdent(names.schema)}.${quoteIdent(names.domain(d.domain).domain)}`
					const rows = yield* clone.connection.queryValues(validity, [
						jsonText(Arr.map(drawn, (d) => ({ v: String(d.value), t: typeOf(d) })))
					])
					assert.equal(rows.length, drawn.length, "a verdict per value")
					for (const [i, d] of drawn.entries()) {
						const admitted = defined(rows[i], "the value's verdict")[0] === "true"
						assert.equal(
							decodes(d),
							admitted,
							`${d.domain}'s schema decodes ${Formatter.format(d.value)} exactly where PostgreSQL's input of the domain admits it`
						)
						c.note(`${d.domain} ${admitted ? "decoded" : "refused"}`)
					}
				}),
		oracle: {
			kind: "postgresql",
			name: "pg_input_is_valid of each value's text as its installed domain"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/domain/parser.ts",
				original: "\t\t\treturn outsideDomain(judge, judged, () => read.value) === undefined\n",
				replacement: "\t\t\treturn true\n",
				why: "The schema drops the domain's predicate and pattern and decodes every value of its base: a negative sitting key, a grade of 13, a handle of five letters, which the domain's CHECK refuses, is decoded."
			},
			{
				file: "packages/engine/src/domain/parser.ts",
				original: "\t\t\tconst read = admitValue(spec, value)\n",
				replacement: "\t\t\tconst read = Result.ok(value)\n",
				why: "The schema reads no value as its base's type: a grade of 3.5, which int4's input refuses, meets the predicate alone, which admits it."
			}
		]
	}
)
