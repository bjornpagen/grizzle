/**
 * The apply runner's ledger as a state machine, on PostgreSQL 19.
 *
 * The model is the documented domain: a migrations
 * directory of three drafted folders (Shop v1 to v3: the first drafted beside an abandoned schema, whose rows it leaves
 * behind, a loss only the reviewer decides; a placeholder, a law with its Validate files, a concurrent index in a
 * no-transaction file, a handle appended to a roster, a serial field, removed objects dropped in Publish), and a
 * database whose
 * ledger has recorded some folders, maybe one of them in part. Its state is two numbers: the folders recorded complete,
 * and the files recorded of the next one. Each command is an action a user or a deployment takes, and the model says
 * what it must do:
 *
 * - apply the directory as of folder k: the folders after the recorded ones run, the partial one resumed at its first
 *   unrecorded file; a directory missing an applied or partial folder is refused at `edited`, naming each;
 * - apply folders with a gap, folders that end before the snapshot, or a new folder sorted before an applied one:
 *   refused at `order`;
 * - apply the next folder unreviewed: refused at `marker`, naming exactly the markers its files hold, or, with no marker,
 *   at `decision`, naming exactly the losses of stored data meta.json records, each still commented;
 * - apply with a failing statement before a file, after a no-transaction file, or after a statement inside one:
 *   refused at `statement` at that file, the earlier files recorded, a rerun resuming there;
 * - apply, as `grizzle migrate` does on a session of its own, with a statement at such a point that waits on a lock
 *   another session holds, interrupted once the server reports it waiting there: the apply ends as its interruption
 *   alone, every backend it opened ends, its apply lock is free, and the ledger is as the same point's failure leaves
 *   it, a rerun resuming there;
 * - apply with an applied file edited, deleted, renamed or added, its meta.json edited, or its folder gone: refused at
 *   `edited`, naming each edit;
 * - apply while another apply holds the schema's lock (`busy`), as a role that does not own the schema (`identity`),
 *   with a file that controls its own transaction, or with one schema's folders against another schema's snapshot
 *   (`input`);
 * - a data step a deferred law refuses at COMMIT (`commit`), and a folder that would record before the ledger exists
 *   (`record`).
 *
 * After every command the real database is read back and must be in the state the model claims: the ledger's latest
 * target, its partial folder and the files it recorded, its rows read strictly from the table as the runner reads them;
 * the snapshot guard's verdict, as a Db's transaction calls it, at the latest target and at another, a call it admits
 * reading no page of the ledger and of the ledger's head no more pages than it holds, its one keyed read; and after
 * every refusal the model says ran nothing, the ledger and the whole catalog are unchanged. Each step draws a
 * command the model's state allows, and its parameters in that state, so every drawn program is a sequence of real
 * actions, and a shrunk one is still one.
 *
 * Oracle: the model, the documented domain as a second implementation, against the real database read back. A list a
 * refusal names is compared as what it is, never by its order: missing folders, markers and edits as sets, losses as a
 * multiset of places, since a file may record several.
 *
 * Features: every command kind, each reached by a generated program.
 *
 * A second property pins the head's rule over the ordinals a folder's files take. A reviewer's file may skip ordinals
 * (`NN-<words>.sql`, render/folder.ts), so a folder is complete once its last file is recorded, not once the ordinal
 * recorded reaches its file count. A case drafts a schema's first folder, then a custom folder over its snapshot whose
 * files take drawn ordinals, the two applied together, the custom folder whole or stopped at its last file; the ledger
 * and the guard at the target are read back. Oracle: the rule restated, a folder is complete exactly when every file
 * of it is recorded, so the ledger reads it complete and the guard admits a Db at its target then, and while it is
 * unfinished the ledger holds it partial and the guard refuses every Db. Features: a folder whose ordinals run from 1
 * without a gap, recorded whole; one whose ordinals skip some, recorded whole; and one stopped at its last file.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { aimed } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	commandKinds,
	type Feature,
	ledgerShape,
	ledgerSpace,
	ordinalsAims,
	ordinalsCase,
	type OrdinalsFeature,
	runOn,
	walkOrdinals
} from "#test/pg/migrate/ledger.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** The apply runner's ledger as a state machine, its programs drawn and aimed at every command kind: each command leaves the ledger the model claims, and a refusal runs nothing. */
export const ledgerMachine = property.explore(ledgerSpace(ledgerShape), {
	needs: { substrate: Substrate.fresh(baseSubstrate) },
	situations: commandKinds satisfies ReadonlyArray<Reached<Feature>>,
	/** Every command kind is aimed at by the program that reaches it (ledger.fixtures.ts ledgerSpace), so its steered
	 * phase is one case per command kind, derived, where its measured cap was 240. */
	budget: { floor: 1, steered: commandKinds.length },
	check:
		({ substrate }, c: Case<Feature>) =>
		(value) =>
			Effect.provideServiceEffect(
				runOn(ledgerShape)(value, c),
				Substrate,
				Effect.map(substrate, (taken) => taken.substrate)
			),
	oracle: {
		kind: "second-implementation",
		name: "the ledger model, the documented domain as a state machine, against the database read back"
	},
	kept: [],
	kills: [
		{
			file: "packages/grizzle/src/adapter/wire/batch.ts",
			original:
				"\t\t\t\t\t}).pipe(\n\t\t\t\t\t\tEffect.andThen(abandon(session, sent)),\n\t\t\t\t\t\tEffect.andThen(Effect.failCause(waited.cause))\n",
			replacement:
				"\t\t\t\t\t}).pipe(\n\t\t\t\t\t\tEffect.andThen(Effect.failCause(waited.cause))\n",
			why: "An interrupted flight retires its session and ends at once, never cancelling what it sent: the interrupted apply's statement still waits on the holder's lock once the interruption has ended, its backend running on after the apply closed its session."
		},
		{
			file: "packages/grizzle/src/adapter/migrate/plan.ts",
			original: '\t\t\t\truns.push({ kind: "resume", folder, files: filesOf(decision.run) })',
			replacement: '\t\t\t\truns.push({ kind: "resume", folder, files: folder.files })',
			why: "A partial folder resumes at its first file, running again the files the ledger recorded."
		},
		{
			file: "packages/engine/src/deploy/ledger/ledger.ts",
			original: 'file: "name", digest: "digest" }',
			replacement: 'file: "name", digest: "text" }',
			why: "The hex rendering restored in the ledger: a file's digest is stored as its 64 hex digits, a text, where the ledger stores its 32 bytes, so the ledger's rows read back strictly are no longer the runner's."
		},
		{
			file: "packages/grizzle/src/adapter/migrate/apply.ts",
			original: "\t\t\t...Arr.map(bracket.after, (sql) => ({\n\t\t\t\tstage: lawsChecked,\n",
			replacement: "\t\t\t...Arr.map(bracket.after, (sql) => ({\n\t\t\t\tstage: recordStage,\n",
			why: "The bracket's statements after a custom data step's, its deferred laws made immediate, staged as the ledger's rows: the data step that breaks a rule is refused as a record the ledger could not write, at stage record, where its laws refused it as its COMMIT would."
		},
		{
			file: "packages/engine/src/physical/ddl/ledger.ts",
			original: '\t\t\t\t\t{ kind: "assign", target: verdictName, value: read },\n',
			replacement:
				'\t\t\t\t\trefuseWhen(not(exists(simpleSelect([one], [table(schema, ledgerTableName, "r3")], undefined))), raiseAs("no folder", sqlstates.grizzleMigrated)),\n\t\t\t\t\t{ kind: "assign", target: verdictName, value: read },\n',
			why: "The guard reads the ledger's folders again beside its head, as the rule it stores did: its verdicts stand, and a call it admits reads a page of the ledger in every Db transaction, past its one keyed read of the head."
		},
		{
			file: "packages/grizzle/src/adapter/migrate/apply.ts",
			original:
				'\t\trecordOf("file", fileRecord(statements, folder, file)),\n\t\trecordOf("head", headRecord(statements, folder, filesBefore(folder, file) + 1))\n',
			replacement: '\t\trecordOf("file", fileRecord(statements, folder, file))\n',
			why: "A file's transaction records its row and leaves the ledger's head as it stood: a folder's files committed, the guard still reads its head unwritten or the folder before, so it refuses the Db at the target the ledger reached."
		}
	]
})

/** A folder is complete once its last file is recorded, whichever ordinals its files take: the ledger reads it so, and the snapshot guard admits a Db at its target then and refuses every Db while it is unfinished. */
export const aFolderIsCompleteOnceItsLastFileIsRecordedWhicheverOrdinalsItsFilesTake =
	property.explore(aimed(ordinalsCase, ordinalsAims), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		/** Every situation is aimed at by a case constructed to reach it (ordinalsAims), so its steered phase is one case
		 * per situation, derived. */
		budget: { floor: 3 },
		check:
			({ substrate }, cx: Case<OrdinalsFeature>) =>
			(c) =>
				walkOrdinals(c, cx.note).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "specification",
			name: "a folder is complete exactly when every file of it is recorded: the ledger reads it so, and the guard admits a Db at its target then and refuses every Db while it is unfinished"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/migrate/apply.ts",
				original: "headRecord(statements, folder, filesBefore(folder, file) + 1)",
				replacement: "headRecord(statements, folder, file.ordinal)",
				why: "The head counts a file's ordinal as the files the ledger records of its folder: a folder whose ordinals skip one, recorded whole, stays unfinished in the head, so the guard refuses every Db after it, the ledger reading it complete."
			},
			{
				file: "packages/engine/src/deploy/ledger/ledger.ts",
				original:
					'\tcomplete: eq(\n\t\tparam(headParam("recorded"), types.integer),\n\t\tparam(headParam("files"), types.integer)\n\t)\n',
				replacement: "\tcomplete: lit.bool(true)\n",
				why: "The head's folder complete at every file's transaction: a folder stopped past its first file reads complete in the head, so the guard admits a Db mid-migration, the ledger holding it partial."
			}
		]
	})
