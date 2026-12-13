/**
 * A custom migration's data step writes an immutable relation's rows, on PostgreSQL 19 (adapter/migrate/apply.ts
 * guardBracket, physical/ddl/immutable.ts dataStepBracket): the README's promise that a migration's data steps on a
 * guarded table run with its guard dropped and create it again in the same transaction, held for a data step written by
 * hand, which grizzle drafts no bracket into.
 *
 * Each case installs Sets, an immutable relation holding a set over a roster of two handles, one row holding both, and
 * migrates a custom migration (`grizzle generate --custom`) whose data step rewrites the row's set to the empty one:
 *
 * - **commits:** the step applies, the row holds the empty set, and the guard stands again, so the owner's own
 *   UPDATE of the row outside any migration is refused, 42501;
 * - **fails:** the step's later statement fails (22012), the migration stops at it, the row holds its set as before,
 *   and the guard stands, the owner's UPDATE refused 42501: the step's dropping rolled back with it;
 * - **alone:** a no-transaction file has no transaction to bracket, so the guard refuses its UPDATE and the migration
 *   is refused as a guarded table written unbracketed (GuardedTableUnbracketed), naming the table;
 * - **alone out of locks:** a no-transaction file's statement refused for want of shared memory (53200, a session
 *   standing in for the server's answer) is the lock table exhausted (LockTableExhausted), as every transaction's is;
 * - **alone recorded:** a no-transaction file whose statement runs is recorded in a transaction of its own that runs
 *   none of its statements and sets no plan advice: its rows under the ledger's lock alone;
 * - **at a draft's slot:** a draft whose Structure fills another immutable relation's new field by its placeholder holds
 *   a data-step slot, where the reviewer's step rewrites Sets' set: the draft brackets every table the installation
 *   guards and the next version keeps, so the folder applies and Sets' guard stands again after it;
 * - **just before a draft's slot:** the same step written after the draft lifted its guards and before its slot opens,
 *   which the draft brackets nowhere it re-checks: the runner brackets it inside the draft's bracket, each lifting
 *   recorded apart, and Sets' guard stands again after the folder;
 * - **in a stopped draft's file:** a draft that removes a handle, applied alone, stops at its VALIDATE over the row
 *   still holding the handle; the reviewer writes the UPDATE that clears the handle's bit at the top of the file it
 *   stopped at, a statement the draft brackets nowhere, and the folder applies, the runner bracketing it as a custom
 *   step: the README's "write the fix into the failing drafted file";
 * - **before a roster shrink:** a custom step clears a handle's bit from Sets, and the migration removing the handle,
 *   applied with it, finds no set holding it: the README's "change or delete those rows in a data step first";
 * - **refused lifting its guards:** the server refuses the bracket's lifting of the guards for want of shared memory
 *   (53200, a session standing in for the server's answer there, as lock-table.test.ts's does): the migration stops at
 *   the bracket (BracketFailed), never at the ledger's lock, its failure the lock table exhausted, the row as before;
 * - **refused setting its guards again:** the server refuses the bracket's setting of the guards again after the step
 *   (53200, as above): the migration stops at the bracket (BracketFailed), never at the step's laws, the row as before;
 * - **before a level drop:** Sets stands in a level above the root, and a custom step rewrites its row, applied with the
 *   draft that drops the level: the step runs at its own snapshot, whose levels hold Sets', so its bracket lifts Sets'
 *   guard and the migration applies, the level gone after it.
 *
 * Oracle: the README's statement of the guard and of data steps, read row by row. Features: each way a step runs.
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import { word } from "@bjornpagen/testing/dictionary"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import { sqlstates } from "#compiler/core/sqlstate.ts"
import { truncateTriggerName } from "#compiler/physical/ddl/immutable.ts"
import { dataSteps } from "#test/pg/migrate/custom-guard.dictionary.ts"
import {
	type DataStep,
	draftedSlot,
	guardedInstall,
	levelDropAfterDataStep,
	shrinkAfterDataStep,
	stoppedDraftRepaired
} from "#test/pg/migrate/custom-guard.fixtures.ts"
import { expectSqlstate } from "#test/support/substrate/expect.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** A custom data step writes a guarded table inside its transaction's bracket, its guard enabled again after it or after its failure, and a no-transaction one is refused as a guarded table written unbracketed, naming it. */
export const aCustomDataStepWritesAGuardedTableInsideItsTransactionsBracketItsGuardEnabledAgainAfterItOrItsFailureAndANoTransactionOneIsRefusedSayingWhy =
	property.exhaust(finite(word(dataSteps)), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: dataSteps satisfies ReadonlyArray<Reached<DataStep>>,
		check:
			({ substrate }, c: Case<DataStep>) =>
			(step) =>
				Effect.gen(function* () {
					c.note(step)
					if (step === "at a draft's slot" || step === "just before a draft's slot") {
						const d = yield* draftedSlot(step === "at a draft's slot" ? "at" : "before")
						const drafted = yield* Effect.result(d.migrate)
						assert.ok(
							drafted._tag === "Success",
							"the draft with the data step at its slot applies"
						)
						const emptied = yield* d.held
						assert.deepEqual(emptied, ["00000000"], "the row holds the empty set")
						yield* Effect.orDie(expectSqlstate(d.ownerUpdate, sqlstates.insufficientPrivilege))
						return
					}
					if (step === "truncating a table its draft adds") {
						const d = yield* draftedSlot("truncating")
						const drafted = yield* Effect.result(d.migrate)
						assert.ok(drafted._tag === "Failure", "the draft's data step truncating Added stops it")
						const reason = drafted.failure.reason
						assert.ok(
							reason._tag === "StatementFailed" &&
								reason.failure._tag === "ServerError" &&
								reason.failure.sqlstate === sqlstates.insufficientPrivilege &&
								reason.failure.constraint._tag === "Named" &&
								reason.failure.constraint.name === truncateTriggerName,
							`the TRUNCATE guard of the table the draft adds refuses it in the draft's own Structure: ${drafted.failure.message}`
						)
						const kept = yield* d.held
						assert.deepEqual(kept, ["11000000"], "the folder rolled back, Sets' row as before")
						return
					}
					if (step === "in a stopped draft's file") {
						const d = yield* stoppedDraftRepaired
						const repaired = yield* Effect.result(d.migrate)
						assert.ok(
							repaired._tag === "Success",
							`the stopped draft applies with the reviewer's step written into it: ${repaired._tag === "Failure" ? repaired.failure.message : ""}`
						)
						const right = yield* d.held
						assert.deepEqual(right, ["01000000"], "the row holds Right alone")
						yield* Effect.orDie(expectSqlstate(d.ownerUpdate, sqlstates.insufficientPrivilege))
						return
					}
					if (step === "before a roster shrink") {
						const d = yield* shrinkAfterDataStep
						const shrunk = yield* Effect.result(d.migrate)
						assert.ok(shrunk._tag === "Success", "the data step and the removal after it apply")
						const right = yield* d.held
						assert.deepEqual(right, ["01000000"], "the row holds Right alone")
						yield* Effect.orDie(expectSqlstate(d.ownerUpdate, sqlstates.insufficientPrivilege))
						return
					}
					if (step === "before a level drop") {
						const d = yield* levelDropAfterDataStep
						const dropped = yield* Effect.result(d.migrate)
						assert.ok(
							dropped._tag === "Success",
							`the data step on the level and the level's drop after it apply: ${dropped._tag === "Failure" ? dropped.failure.message : ""}`
						)
						const stands = yield* d.levelStands
						assert.ok(!stands, "the level is dropped")
						return
					}
					const s = yield* guardedInstall(step)
					const outcome = yield* Effect.result(s.migrate)
					switch (step) {
						case "commits": {
							assert.ok(outcome._tag === "Success", "the data step applies")
							const emptied = yield* s.held
							assert.deepEqual(emptied, ["00000000"], "the row holds the empty set")
							break
						}
						case "fails": {
							assert.ok(outcome._tag === "Failure", "the failing data step stops the migration")
							const reason = outcome.failure.reason
							assert.ok(
								reason._tag === "StatementFailed" && reason.statement === 2,
								"at the step's statement that failed"
							)
							const kept = yield* s.held
							assert.deepEqual(kept, ["11000000"], "the row holds its set as before")
							break
						}
						case "refused setting its guards again": {
							assert.ok(outcome._tag === "Failure", "the refused bracket stops the migration")
							const reason = outcome.failure.reason
							assert.ok(
								reason._tag === "BracketFailed" && reason.failure._tag === "LockTableExhausted",
								`the refusal is the bracket's, the lock table exhausted: ${outcome.failure.message}`
							)
							const kept = yield* s.held
							assert.deepEqual(kept, ["11000000"], "the row holds its set as before")
							break
						}
						case "alone out of locks": {
							assert.ok(outcome._tag === "Failure", "the refused statement stops the migration")
							const reason = outcome.failure.reason
							assert.ok(
								reason._tag === "StatementFailed" && reason.failure._tag === "LockTableExhausted",
								`the statement's refusal is the lock table exhausted: ${outcome.failure.message}`
							)
							break
						}
						case "alone recorded": {
							assert.ok(
								outcome._tag === "Success",
								`the no-transaction file applies: ${outcome._tag === "Failure" ? outcome.failure.message : ""}`
							)
							const recorded = defined(
								Arr.findLast(s.sent, (stages) => Arr.contains(stages, "record")).pipe(
									Option.getOrUndefined
								),
								"the file's rows"
							)
							assert.deepEqual(
								Arr.dedupe(recorded),
								["lock", "record"],
								"the file's rows are recorded under the ledger's lock, with no advice and none of its statements"
							)
							break
						}
						case "refused lifting its guards": {
							assert.ok(outcome._tag === "Failure", "the refused bracket stops the migration")
							const reason = outcome.failure.reason
							assert.ok(
								reason._tag === "BracketFailed" && reason.failure._tag === "LockTableExhausted",
								`the refusal is the bracket's, the lock table exhausted: ${outcome.failure.message}`
							)
							const kept = yield* s.held
							assert.deepEqual(kept, ["11000000"], "the row holds its set as before")
							break
						}
						case "truncated":
						case "truncated alone": {
							assert.ok(
								outcome._tag === "Failure",
								"the TRUNCATE guard refuses the data step's TRUNCATE"
							)
							const reason = outcome.failure.reason
							assert.ok(
								reason._tag === "StatementFailed" &&
									reason.failure._tag === "ServerError" &&
									reason.failure.sqlstate === sqlstates.insufficientPrivilege &&
									reason.failure.constraint._tag === "Named" &&
									reason.failure.constraint.name === truncateTriggerName,
								`the statement's refusal is the TRUNCATE guard's, which no bracket lifts, never a guarded table written unbracketed: ${outcome.failure.message}`
							)
							const kept = yield* s.held
							assert.deepEqual(kept, ["11000000"], "the row holds its set as before")
							break
						}
						case "alone": {
							assert.ok(outcome._tag === "Failure", "the guard refuses a statement run alone")
							const error = outcome.failure
							assert.ok(
								error.reason._tag === "GuardedTableUnbracketed" &&
									error.reason.table === `${s.table.schema}.${s.table.name}`,
								`the migration names the guarded table: ${error.message}`
							)
							const unwritten = yield* s.held
							assert.deepEqual(unwritten, ["11000000"], "the row holds its set as before")
							break
						}
					}
					yield* Effect.orDie(expectSqlstate(s.ownerUpdate, sqlstates.insufficientPrivilege))
				}).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "specification",
			name: "README: an immutable table's guard, and a migration's data steps run with it dropped and created again in their transaction"
		},
		box: "each way a custom data step runs",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/diff/diff.ts",
				original: '\t\t\t\tif (v.create.on === "truncate" && created !== undefined) {\n',
				replacement:
					'\t\t\t\tif (v.create.on === "truncate" && created !== undefined && false) {\n',
				why: "A table new in a migration takes its TRUNCATE guard in Validate, after every data step: the draft's own data step at its slot truncates the table it adds, unrefused."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/apply.ts",
				original: '\t\tfailure.constraint._tag === "Unnamed" &&\n',
				replacement: "",
				why: "A no-transaction file's TRUNCATE of a closed table, which its TRUNCATE guard refuses, is reported as a guarded table written unbracketed, telling the author to write it in a transactional file, where the guard refuses it again."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/apply.ts",
				original: '\t\tconst bracketed = origin === "reviewer"\n',
				replacement: "\t\tconst bracketed = false\n",
				why: "No person's statement is bracketed: the guard refuses a custom step's UPDATE, 42501, and the reviewer's UPDATE written into the stopped draft's file, so neither migration applies."
			},
			{
				file: "packages/engine/src/deploy/diff/diff.ts",
				original:
					'\t\t\t\t\tv.create.on === "rows" &&\n\t\t\t\t\tkept.has(nameKey(v.create.table))\n',
				replacement: '\t\t\t\t\tv.create.on === "rows" &&\n\t\t\t\t\tkept.has("")\n',
				why: "A draft brackets no guarded table at its data-step slot: the reviewer's UPDATE of Sets there is refused, 42501."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/apply.ts",
				original: "\treturn table !== undefined && guarded.has(table)\n",
				replacement: "\treturn false\n",
				why: "A no-transaction step's guard refusal is a bare StatementFailed that never says why."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/apply.ts",
				original: "\tconst levels = [internalsSchema(schema), ...folder.meta.laws.schemas]\n",
				replacement:
					"\tconst levels = [internalsSchema(schema), ...folder.meta.laws.schemas.slice(0, 1)]\n",
				why: "A custom folder brackets the root's level alone, as the apply's last target holds it: Sets' guard stands over the data step, which is refused 42501, and the level's drop never runs."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/apply.ts",
				original: "\t\t\t\t\t\t\t? sent(bracket.before, bracketStage)\n",
				replacement: "\t\t\t\t\t\t\t? sent(bracket.before, lockStage)\n",
				why: "The bracket's lifting of the guards is staged as the ledger's lock: its refusal is reported as LedgerUnlocked, the ledger could not be locked, never the bracket's."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/apply.ts",
				original: "...sent(bracket.after, bracketStage)]\n",
				replacement: "...sent(bracket.after, lawsChecked)]\n",
				why: "The bracket's setting of the guards again is staged as the step's laws: its refusal is reported as the file's COMMIT refused, never the bracket's."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/apply.ts",
				original: "\t\t\t\tconst refusal = yield* refusalOf(session, answer.failure)\n",
				replacement: "\t\t\t\tconst refusal = answer.failure\n",
				why: "A statement alone refused for want of locks is the server's bare 53200, never the lock table exhausted with its settings."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/apply.ts",
				original:
					'\t\tyield* recordAlone(session, schema, statements, of.at, of.recorded, "installed")\n',
				replacement:
					'\t\tyield* recordAlone(session, schema, statements, of.at, [{ stage: adviceStage, statement: adviceSet(statements, "") }, ...of.recorded], "installed")\n',
				why: "A no-transaction file's rows are recorded under an advice set, as a file's transaction is, though they run none of its statements."
			},
			{
				file: "packages/engine/src/sql/catalog.ts",
				original: '\tschemas: "grizzle.step_guards"\n',
				replacement: '\tschemas: "grizzle.guards"\n',
				why: "The runner's bracket inside the draft's records its lifting in the draft's setting: it finds the draft's guards gone and records none, so the draft's setting of them again creates none, and Sets stands unguarded after the folder: the owner's UPDATE is not refused."
			}
		]
	})
