/**
 * The text audit (test/support/oracle/verify/sql.ts) reads a column constraint NOT NULL of a session table a PL/pgSQL
 * body creates, CREATE TEMP TABLE or CREATE TEMPORARY TABLE "pg_temp".<name> (...), as its grammar, never a NULL value:
 * a load's open makes its stages and added tables so (physical/ddl/load-apply.ts). Over one function, a session table's
 * column NOT NULL under either spelling is admitted; a NULL test in the body, or a NOT NULL of a table outside pg_temp,
 * is refused as a NULL.
 *
 * Oracle: the specification: PostgreSQL 19's CREATE TABLE grammar (TEMP and TEMPORARY one keyword; NOT NULL a column
 * constraint).
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { auditTextViolations } from "#test/support/oracle/verify/sql.ts"

const situations = [
	"a TEMP session table's column",
	"a TEMPORARY session table's column",
	"a NULL test",
	"a temporary table outside pg_temp"
] as const
type Situation = (typeof situations)[number]

/** A function whose body is `statements`, as the printer spells one. */
const functionOf = (statements: string): string =>
	[
		'CREATE OR REPLACE FUNCTION "app"."f"() RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = "pg_catalog", "pg_temp"',
		"AS $$",
		'DECLARE "x" "pg_catalog"."text";',
		"BEGIN",
		`  ${statements}`,
		"END",
		"$$"
	].join("\n")

const columns = '("load_document" "pg_catalog"."int4" NOT NULL, "c1" "pg_catalog"."text" NOT NULL)'

const bodyOf: { readonly [S in Situation]: string } = {
	"a TEMP session table's column": `CREATE TEMP TABLE "pg_temp"."grizzle_s_x" ${columns} USING heap ON COMMIT DELETE ROWS;`,
	"a TEMPORARY session table's column": `CREATE TEMPORARY TABLE "pg_temp"."grizzle_s_x" ${columns} USING heap ON COMMIT DELETE ROWS;`,
	"a NULL test": 'IF "x" IS NOT NULL THEN "x" := \'\'::"pg_catalog"."text"; END IF;',
	"a temporary table outside pg_temp": 'CREATE TEMP TABLE "app"."x" ("c1" "pg_catalog"."text" NOT NULL);'
}

export const theAuditReadsASessionTablesNotNullAsGrammar = property.exhaust(
	finite((source) => source.draw(element(situations))),
	{
		needs: {},
		situations: situations satisfies ReadonlyArray<Reached<Situation>>,
		check: (_, c: Case<Situation>) => (situation) =>
			Effect.sync(() => {
				c.note(situation)
				const nulls = Arr.filter(auditTextViolations(functionOf(bodyOf[situation]), 0), (v) => v.rule === "null")
				const admitted =
					situation === "a TEMP session table's column" || situation === "a TEMPORARY session table's column"
				assert.equal(nulls.length > 0, !admitted, `${situation}: ${JSON.stringify(nulls)}`)
			}),
		oracle: { kind: "specification", name: "PostgreSQL 19 CREATE TABLE: TEMP is TEMPORARY, NOT NULL a column constraint" },
		box: "one function: a session table's NOT NULL columns under TEMP or TEMPORARY, a NULL test, a temporary table outside pg_temp",
		kept: [],
		kills: [
			{
				file: "test/support/oracle/verify/sql.ts",
				original: '(isWord(tokens[j - 5], "TEMPORARY") || isWord(tokens[j - 5], "TEMP"))',
				replacement: 'isWord(tokens[j - 5], "TEMPORARY")',
				why: "A load's open, which spells its session tables CREATE TEMP TABLE, refused for every NOT NULL its stage columns state."
			},
			{
				file: "test/support/oracle/verify/sql.ts",
				original: 'part(tokens[j - 3], "pg_temp") &&',
				replacement: "true &&",
				why: "A NOT NULL of a table outside the session's schema admitted as a session table's."
			}
		]
	}
)
