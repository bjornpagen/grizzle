/**
 * The text audit (test/support/oracle/verify/sql.ts) admits an uncast string in a PL/pgSQL body at one place alone: a
 * handler's condition, `EXCEPTION WHEN SQLSTATE '<code>'`, where PL/pgSQL's grammar takes a string and no expression
 * (sql/ast.ts PlStatement `guarded`). Over a function guarding a write by a load's refusal state, the handler's
 * condition is admitted; the same function assigning an uncast string, or taking one after SQLSTATE in an expression's
 * place, is refused as an untyped literal, as every other uncast string is.
 *
 * Oracle: the specification: PostgreSQL 19's PL/pgSQL grammar (pl_gram.y proc_condition: SQLSTATE sconst).
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { auditTextViolations } from "#test/support/oracle/verify/sql.ts"

const situations = [
	"a handler's condition",
	"a handler's second condition",
	"an assigned string",
	"a string after SQLSTATE elsewhere"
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

const bodyOf: { readonly [S in Situation]: string } = {
	"a handler's condition":
		"BEGIN PERFORM 1; EXCEPTION WHEN SQLSTATE '23Z02' THEN \"x\" := ''::\"pg_catalog\".\"text\"; END;",
	"a handler's second condition":
		"BEGIN PERFORM 1; EXCEPTION WHEN division_by_zero OR SQLSTATE '23Z02' THEN \"x\" := ''::\"pg_catalog\".\"text\"; END;",
	"an assigned string": "\"x\" := 'refused';",
	"a string after SQLSTATE elsewhere": "\"x\" := SQLSTATE 'refused';"
}

export const theAuditAdmitsAnUncastStringOnlyAsAHandlersCondition = property.exhaust(
	finite((source) => source.draw(element(situations))),
	{
		needs: {},
		situations: situations satisfies ReadonlyArray<Reached<Situation>>,
		check: (_, c: Case<Situation>) => (situation) =>
			Effect.sync(() => {
				c.note(situation)
				const untyped = Arr.filter(
					auditTextViolations(functionOf(bodyOf[situation]), 0),
					(v) => v.rule === "untypedLiteral"
				)
				const admitted = situation === "a handler's condition" || situation === "a handler's second condition"
				assert.equal(untyped.length, admitted ? 0 : 1, `${situation}: ${JSON.stringify(untyped)}`)
			}),
		oracle: { kind: "specification", name: "PostgreSQL 19 pl_gram.y: a handler's SQLSTATE condition is a string constant" },
		box: "one function: a handler's condition, first or after OR, an assigned string, or a string after SQLSTATE in an expression",
		kept: [],
		kills: [
			{
				file: "test/support/oracle/verify/sql.ts",
				original: '\t\t\t\t\tisWord(prev, "SQLSTATE") &&\n\t\t\t\t\t(isWord(tokens[i - 2], "WHEN") || isWord(tokens[i - 2], "OR"))',
				replacement: '\t\t\t\t\tprev !== undefined',
				why: "Every uncast string of a PL/pgSQL body admitted: an assignment's text, which PostgreSQL types by its target, passes the audit unseen."
			},
			{
				file: "test/support/oracle/verify/sql.ts",
				original: '\t\t\t\t\t(isWord(tokens[i - 2], "WHEN") || isWord(tokens[i - 2], "OR"))',
				replacement: '\t\t\t\t\ttokens[i - 2] !== undefined',
				why: "An uncast string after SQLSTATE in an expression's place admitted, where only a handler's condition takes one."
			},
			{
				file: "test/support/oracle/verify/sql.ts",
				original: ' || isWord(tokens[i - 2], "OR"))',
				replacement: ")",
				why: "A handler's second condition, WHEN <condition> OR SQLSTATE '<code>', refused as an untyped literal where PL/pgSQL's grammar takes a string."
			}
		]
	}
)
