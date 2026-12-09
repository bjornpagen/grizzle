/** What runner-advice.test.ts reads beside its schema (test/support/unit/deploy/schemas.ts runnerSchema): the
 * transactions the apply runner sends, and the runner's own rows' scope. */

import { assert, defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Option, String as Str } from "effect"
import type { ServerError } from "#adapter/errors/failures.ts"
import type { MigrationSession, StagedStatement } from "#adapter/migrate/session.ts"
import { type ApartFailure, oneShotStatement } from "#adapter/wire/batch.ts"
import { quoteIdent, quoteString } from "#compiler/core/text.ts"
import type { LedgerStatements } from "#compiler/deploy/ledger/ledger.ts"
import type { AdvisedFile } from "#compiler/deploy/render/advise.ts"
import { type SpelledFile, spellFile } from "#compiler/deploy/render/sql.ts"
import { statementParams } from "#compiler/sql/transform.ts"
import {
	advisedPlanOf,
	draftPlanned,
	type LawScope,
	lawPlanner,
	type MalformedAdvice,
	type PlannedScope,
	type ScopeStatement,
	type Supplied
} from "#test/support/advice.ts"
import { succeeded } from "#test/support/assert.ts"
import { testSql } from "#test/support/sql.ts"

/**
 * The migration whose data steps a case holds to their advice: a schema's first, which creates T, its index on `a` and
 * Ones' table and fills Ones over T in one migration; a later one, which adds Ones over T installed; or the first with
 * a reviewer's statement written at the end of its Structure file, after its recorded ones (`reviewerStatement`).
 */
export type Migration =
	| "the first migration"
	| "a later migration"
	| "a reviewer's statement among the recorded ones"

/** The migration of the case drawn `drawn`, 0 to 2 (Migration). */
export const migrationOf = (drawn: number): Migration =>
	drawn === 1
		? "a later migration"
		: drawn === 2
			? "a reviewer's statement among the recorded ones"
			: "the first migration"

/**
 * The reviewer's statement a case writes after a Structure file's recorded ones: a read of T under the alias `r1`, the
 * first a file's advice scope mints, which would meet every atom the file's data steps carry for r1 if the runner ran
 * it under their advice.
 */
export const reviewerStatement = (schema: string): string =>
	`SELECT pg_catalog.count(*) FROM ${quoteIdent(schema)}."t" AS "r1" WHERE "r1"."a" = 1`

/** A reviewer writing `statement` at the end of each Structure file, after its recorded statements, every other file
 * as drafted. */
export const writingAtStructure =
	(statement: string) =>
	(file: { readonly name: string; readonly text: string }): string =>
		Str.endsWith("-structure.sql")(file.name) ? `${file.text}\n\n${statement};\n` : file.text

/** The advice a statement of the runner's plan advice sets (MigrationStage `advice`, LedgerStatements `advise` $1). */
const adviceOf = (staged: StagedStatement): string => String(staged.statement.params[0])

/** The file a transaction the runner sent records (its file's row, MigrationStage `record`, $3), none for another. */
export const fileOf = (transaction: ReadonlyArray<StagedStatement>): string | undefined =>
	Option.getOrUndefined(
		Option.map(
			Arr.findFirst(transaction, (s) => s.stage.kind === "record" && s.stage.row === "file"),
			(s) => String(s.statement.params[2])
		)
	)

/**
 * The advice in force at the last statement of the file `transaction` runs (MigrationStage `statement`), by the sets of
 * it before it (MigrationStage `advice`), none where the transaction runs no statement of its file or no set comes
 * before it.
 */
export const adviceAtLastStatement = (
	transaction: ReadonlyArray<StagedStatement>
): string | undefined =>
	Option.getOrUndefined(
		Option.flatMap(
			Arr.findLastIndex(transaction, (s) => s.stage.kind === "statement"),
			(at) =>
				Option.map(
					Arr.findLast(transaction.slice(0, at), (s) => s.stage.kind === "advice"),
					adviceOf
				)
		)
	)

/** One statement's scope under the advice `set`, `sql` binding no parameter: what plans it, its atoms to read off its plan. */
export const statementScope = (label: string, sql: string, set: string): LawScope => ({
	label,
	sends: "sent",
	reading: "keyed",
	advice: set,
	targets: [],
	levels: [],
	reads: [],
	catalog: [],
	derived: [],
	statements: [{ label, sql, params: 0 }],
	vehicle: { kind: "flight", advice: set }
})

/** `m`, each transaction it sends kept in `sent`, in order, as the runner sends it. */
export const keepingSent = (
	m: MigrationSession,
	sent: Array<ReadonlyArray<StagedStatement>>
): MigrationSession => ({
	installation: m.installation,
	apart: m.apart,
	alongside: m.alongside,
	transaction: (statements) => {
		sent.push(statements)
		return m.transaction(statements)
	}
})

/** The advice a transaction the runner sent opens with (MigrationStage `advice`), none where it opens otherwise. */
export const openingAdvice = (transaction: ReadonlyArray<StagedStatement>): string | undefined => {
	const [first] = transaction
	return first?.stage.kind === "advice" ? adviceOf(first) : undefined
}

/**
 * The runner's own rows a file's transaction may send beside its data steps, under the advice the runner set (`set`):
 * the ledger's rows and its head, and a redraft's re-record of its folder (LedgerStatements), each cost-chosen, named by
 * its table's own name, so no atom of the advice names one of them.
 */
export const rowsScope = (
	ledger: Pick<LedgerStatements, "recordFolder" | "recordFile" | "recordHead" | "redraftFolder">,
	set: string
): LawScope => ({
	label: "the runner's rows",
	sends: "sent",
	reading: "keyed",
	advice: set,
	targets: [],
	levels: [],
	reads: [],
	catalog: [],
	derived: [],
	statements: Arr.map(
		[ledger.recordFolder, ledger.recordFile, ledger.recordHead, ledger.redraftFolder] as const,
		(e, at): ScopeStatement => ({
			label: `row ${at + 1}`,
			sql: String(e.text),
			params: statementParams(e.bound)
		})
	),
	vehicle: { kind: "flight", advice: set }
})

/** Each atom of a supplied advice PostgreSQL matched in one of `planned`'s statements: an atom a statement of them named. */
export const matchedIn = (planned: PlannedScope): ReadonlyArray<string> =>
	Arr.flatMap(planned.statements, ({ plan: p }) =>
		Arr.flatMap(Option.getOrElse(p.supplied, Arr.empty<Supplied>), (x) =>
			x.feedback.match === "not matched" ? [] : [x.atom.text]
		)
	)

/**
 * A data step of a migration file as the runner sends it (test/support/advice.ts draftPlanned): its file's name, its
 * ordinal among the file's data steps, the text its file holds of the draft (deploy/render/sql.ts spellFile), which
 * the runner sends as a statement of the file's transaction, and the query PostgreSQL plans of it.
 */
export interface DataStep {
	readonly file: string
	readonly at: number
	readonly text: string
	readonly planned: string
}

/** Each data step of `file`, in its order (DataStep). */
export const dataStepsOf = (file: AdvisedFile): ReadonlyArray<DataStep> => {
	const spelled: SpelledFile = succeeded(spellFile(file), `${file.file.name} spelled`)
	return Arr.map(
		Arr.flatMap(file.drafts, (draft, i) =>
			Option.match(draftPlanned(draft), {
				onNone: () => [],
				onSome: (p) => {
					const written = defined(spelled.drafts[i], `${file.file.name}: draft ${i} spelled`)
					return written.kind === "spelled" && written.statements.length === 1
						? [{ text: written.statements[0].text, planned: p.sql }]
						: assert.fail(`${file.file.name}: a data step its file writes as one statement`)
				}
			})
		),
		(s, at): DataStep => ({ file: file.file.name, at, ...s })
	)
}

/** The planner function and the table each data step's plan at its place is kept in, made on the runner's session. */
const stepPlansMade: ReadonlyArray<string> = [
	lawPlanner,
	"CREATE TEMPORARY TABLE IF NOT EXISTS gz_step_plans (file text NOT NULL, n int4 NOT NULL, in_force text NOT NULL, plan json NOT NULL, PRIMARY KEY (file, n))"
]

/**
 * `m`, each data step of `steps` planned where the runner sends it, inside the file's transaction just before the step
 * runs, under the advice in force there (EXPLAIN (GENERIC_PLAN, COSTS OFF, PLAN_ADVICE, VERBOSE, RANGE_TABLE, FORMAT
 * JSON) through the planner function, `lawPlanner`): against the indexes standing at its place in the file, those the
 * statements before it built and not those after it, its plan and the advice in force kept on the session
 * (`stepPlansAt`). A step whose text the runner never sends fails the case.
 */
export const planningSteps = (
	m: MigrationSession,
	steps: ReadonlyArray<DataStep>,
	planned: Set<DataStep>
): MigrationSession => ({
	installation: m.installation,
	apart: m.apart,
	alongside: m.alongside,
	transaction: (statements) =>
		m.transaction([
			...Arr.map(stepPlansMade, (sql) => ({
				stage: { kind: "lock" } as const,
				statement: oneShotStatement(testSql(sql), [])
			})),
			...Arr.flatMap(statements, (s) => {
				const sent = s.statement._tag === "oneShot" ? s.statement.sql : s.statement.text.sql
				const at = Arr.filter(steps, (step) => step.text === sent)
				for (const step of at) {
					planned.add(step)
				}
				return [
					...Arr.map(at, (step) => ({
						stage: { kind: "lock" } as const,
						statement: oneShotStatement(
							testSql(
								`INSERT INTO pg_temp.gz_step_plans (file, n, in_force, plan) VALUES (${quoteString(step.file)}, ${step.at}, ${adviceInForceExpr}, pg_temp.gz_laws_plan(${quoteString(step.planned)}))`
							),
							[]
						)
					})),
					s
				]
			})
		])
})

/** The advice in force where it runs, the empty text where none is (test/support/advice.ts adviceInForce). */
const adviceInForceExpr = "COALESCE(pg_catalog.current_setting('pg_plan_advice.advice', true), '')"

/**
 * The scope of `file`'s data steps (fileScope) planned as `planningSteps` planned each where the runner sent it: the
 * advice in force at each step, one for every step of the file, and each step's plan, read off the runner's session.
 */
export const stepPlansAt = (
	m: MigrationSession,
	scope: LawScope,
	file: string
): Effect.Effect<PlannedScope, ApartFailure | ServerError | MalformedAdvice> =>
	Effect.gen(function* () {
		const [answer] = yield* m.apart([
			oneShotStatement(
				testSql(
					`SELECT n::text, in_force, plan::text FROM pg_temp.gz_step_plans WHERE file = ${quoteString(file)} ORDER BY n`
				),
				[]
			)
		])
		const rows = (yield* Effect.fromResult(defined(answer, `the plans of ${file}'s steps`))).rows
		const inForce = Arr.dedupe(Arr.map(rows, (row) => String(row[1])))
		assert.equal(
			inForce.length,
			1,
			`${file}'s data steps run under one advice: ${Arr.join(inForce, " | ")}`
		)
		const plans = new Map(Arr.map(rows, (row) => [Number(row[0]), row[2]] as const))
		const statements = yield* Effect.forEach(scope.statements, (statement, at) =>
			Effect.map(Effect.fromResult(advisedPlanOf(plans.get(at))), (plan) => ({ statement, plan }))
		)
		return { inForce: inForce[0] ?? "", statements }
	})
