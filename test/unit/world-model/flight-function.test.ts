/**
 * A served write's flight as one PL/pgSQL function body (write/program/flight-function.ts), over the writes the worlds
 * suites draw: every write the served compile compiles for a drawn apply (the same writes compile.test.ts judges) is
 * printed as one body whose statements are the write's, each placeholder a read of the function's one input, each line
 * the line map names the line its statement starts at.
 *
 * Laws, no PostgreSQL: no statement of the body keeps a placeholder of its own (`$n::type`), so every value a statement
 * reads is an attribute of the input the host fills; every attribute of the input is read by some statement; the line map names, for each statement in order, a line that
 * starts that statement, never a line of the body's own frame (BEGIN, an IF, an END IF, RETURN); and the writer's
 * grants over the drafted installation (physical/ddl/writer.ts writerGrants) hold SELECT on every relation the
 * flight's statements name and each write they make, and no INSERT, UPDATE or DELETE but a write of the flight's.
 *
 * The oracle is the laws themselves: what the function must hold for a call of it to run the statements the compile
 * proved.
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import { type Case, property } from "@bjornpagen/testing/property"
import { regex } from "arkregex"
import { Array as Arr, Effect, Record as Rec, Result, String as Str } from "effect"
import { writerGrants } from "#compiler/physical/ddl/writer.ts"
import { printObjectName } from "#compiler/sql/print.ts"
import { servableWrite } from "#compiler/write/program/served.ts"
import { unitBracket } from "#test/support/bracket.ts"
import { draftedInstallation, draftedWrites } from "#test/support/worlds/execute/catalog.ts"
import { offlineServed, parsedChange } from "#test/support/worlds/execute/offline.ts"
import { plannedWrite } from "#test/support/worlds/execute/session.ts"
import { additionsOf } from "#test/support/worlds/features.ts"
import {
	type CompileCase,
	caseSpace,
	type CompileFeature
} from "#test/unit/world-model/compile.fixtures.ts"

/** A body's lines that frame its statements rather than start one. */
const frameLine = regex("^(BEGIN|END|END IF;|RETURN;|IF .* THEN)$")

/** The start of a statement of the flight, its rows returned or not. */
const statementStart = regex("^(RETURN QUERY )?(SELECT|WITH|INSERT|UPDATE|DELETE|MERGE)\\b")

/** A placeholder of a statement sent alone, `$n::type`. */
const ownPlaceholder = regex("\\$[0-9]+::")

/** The laws of the flight body of `c`'s write, where it compiles. */
const flightLaws =
	(c: Case<CompileFeature>) =>
	({ install, built, role, session, state, action }: CompileCase) =>
		Effect.gen(function* () {
			if (action.kind !== "apply") {
				return assert.fail(`an apply, not ${action.kind}`)
			}
			const drafted = yield* Effect.orDie(draftedWrites(built, install.base.name))
			const value = defined(built.roles[role.name], `the role ${role.name} as built`)
			const write = yield* plannedWrite(install.base, { role, value }, action.strata, action.reads)
			if (Result.isFailure(write)) {
				c.note("compile-refused")
				return
			}
			const compiled = offlineServed(
				value,
				parsedChange(write.success.changes),
				new Set(Rec.keys(session.facts)),
				drafted
			)
			if (!compiled.ok) {
				c.note("compile-refused")
				return
			}
			c.note("compiled")
			c.noteAll(additionsOf(state, action))
			const body = servableWrite(compiled.value, unitBracket).flight
			const installation = yield* Effect.orDie(draftedInstallation(built, install.base.name))
			const grants = writerGrants([body.reach], installation.statements)
			const held = (relation: string, privilege: string): boolean =>
				Arr.some(
					grants,
					(g) =>
						g.kind === "table" && g.privilege === privilege && printObjectName(g.table) === relation
				)
			for (const relation of body.reach.writer.relations) {
				assert.ok(
					held(relation, "SELECT"),
					`the writer holds SELECT on ${relation}, which the flight names`
				)
			}
			for (const w of body.reach.writer.writes) {
				const privilege = Str.toUpperCase(w.event.kind)
				assert.ok(
					held(w.relation, privilege),
					`the writer holds ${privilege} on ${w.relation}, which the flight writes`
				)
			}
			for (const g of grants) {
				if (g.kind === "table" && g.privilege !== "SELECT") {
					assert.ok(
						Arr.some(
							body.reach.writer.writes,
							(w) =>
								w.relation === printObjectName(g.table) &&
								Str.toUpperCase(w.event.kind) === g.privilege
						),
						`the writer's ${g.privilege} on ${printObjectName(g.table)} is a write of the flight's`
					)
				}
			}
			const lines = Str.split(body.text, "\n")
			assert.ok(
				!ownPlaceholder.test(body.text),
				`no statement of the flight keeps a placeholder of its own:\n${body.text}`
			)
			for (const input of body.inputs) {
				assert.ok(
					Str.includes(`."${input.attribute}"`)(body.text),
					`the input's attribute ${input.attribute} is read by the body:\n${body.text}`
				)
			}
			assert.deepEqual(
				Arr.map(body.lines, (l) => l.statement),
				Arr.map(body.lines, (_, i) => i),
				"the line map names every statement, in order"
			)
			for (const { line, statement } of body.lines) {
				const text = defined(lines[line - 1], `line ${String(line)} of the body`)
				assert.ok(
					statementStart.test(text),
					`statement ${String(statement)}'s line ${String(line)} starts the statement, not the body's frame: ${text}`
				)
				const previous = defined(lines[line - 2], `the line before line ${String(line)}`)
				assert.ok(
					frameLine.test(previous) || Str.endsWith(";")(previous),
					`statement ${String(statement)} starts at line ${String(line)}, after the end of what precedes it: ${previous}`
				)
			}
		})

/**
 * A served write's flight prints as one function body whose statements read only its input and whose line map names
 * each statement's first line.
 */
export const aServedWritesFlightPrintsAsOneFunctionBodyReadingOnlyItsInputItsLineMapNamingEachStatementsFirstLine =
	property.explore(caseSpace, {
		needs: {},
		check: (_, c: Case<CompileFeature>) => flightLaws(c),
		oracle: {
			kind: "specification",
			name: "a flight function's body reads only its input and maps each statement to its first line"
		},
		budget: { floor: 20 },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/program/flight-function.ts",
				original: "\t\t\ttext: spelledAsInputs(\n",
				replacement:
					"\t\t\ttext: ((cut: CutPrint, ..._rest: ReadonlyArray<unknown>) => spelledAgain(cut))(\n",
				why: "A statement whose placeholders stay `$n::type` reads the function's own arguments by number, not the input its slots fill: the body keeps a placeholder."
			},
			{
				file: "packages/engine/src/physical/ddl/writer.ts",
				original: "\tfor (const written of reach.writes) {\n",
				replacement: "\tfor (const written of reach.writes.slice(1)) {\n",
				why: "A writer missing the first write of a flight's: the flight's INSERT is refused 42501 as the writer."
			},
			{
				file: "packages/engine/src/write/program/flight-function.ts",
				original: "\t\tlines.push({ line: out.next, statement: p.index })\n",
				replacement: "\t\tlines.push({ line: out.next - 1, statement: p.index })\n",
				why: "A line map one line early names the body's frame or the statement before, so a failure's CONTEXT line is attributed to the wrong statement."
			}
		]
	})
