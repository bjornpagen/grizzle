/**
 * A migration stopped part way through is resumed to the end an unstopped one reaches, on PostgreSQL 19, over generated
 * walks of a populated schema whose writes are lawful along them (test/support/pg/migrate/walk.ts).
 *
 * Each case draws a walk of two to five migrations, the application writing before each, and stops one of the
 * migrations that draft a folder at a drawn point of its folder (test/support/pg/migrate/stops.ts): before a file, or
 * before, inside or after a no-transaction file's statements. The stop is an interruption, the caller's cancellation
 * of the apply while its statement there waits on a lock another session holds, or a statement there the server refuses
 * (22012); a walk none of whose migrations drafts a folder of a file has no point to stop at, and is migrated unstopped.
 * Crashed backends and killed servers are outside: grizzle answers for the cancellation a caller asks for and
 * the refusals a server gives. Before its first install the case applies a custom folder sorted before the first; and at
 * the stopped migration, before the stop, it makes one drawn apply that runs nothing (apply.fixtures.ts Refusal): the
 * directory as of an earlier step, the stopped migration's folder left out of its own directory or a later one's, that
 * folder sorted early, an applied folder edited by hand (a file's text, a file deleted, renamed or added, its meta.json
 * edited, the folder gone), the apply lock held, another role, a file ending its own transaction, or another schema's
 * snapshot.
 *
 * Oracle: the documented domain restated. An interrupted apply ends as its interruption alone, nothing of it still runs
 * once the interruption has ended, every backend it opened ends, and its apply lock is free; a refused one is
 * StatementFailed at the stopped file, by the failing statement's SQLSTATE. Either leaves the ledger, read as the runner
 * reads it and its rows read strictly from its tables alike, as the files before the point left it, its latest target
 * unchanged: the folder unfinished once a file of it was recorded or a no-transaction file of it began, else no row of
 * it; and the snapshot guard refuses every Db while the folder is unfinished, else admits one at the latest target
 * alone, by one keyed read of the ledger's head. A directory lacking the unfinished folder is then refused at `edited`,
 * naming it. The same migration, unstopped, runs the folder from its first unrecorded file, and ends as an unstopped
 * migration does: the ledger records the target complete, the guard admits a Db there alone, and the installation
 * holds a fresh install's catalog of the step's version and the carry walk's rows (walk.ts heldAtStep), and so does
 * every later migration and the first install. The early custom folder is refused at `record`, the schema its first
 * file created rolled back. Each drawn apply leaves the ledger, read strictly, and the catalog as they stood, and is
 * refused where the domain says, naming what it says: an earlier directory at `edited`, each applied folder it lacks
 * named missing, or, lacking none, up to date, running no folder; a pending folder left out at `order`, short of the
 * snapshot or a gap; a folder sorted before an applied one at `order`; a hand edit at `edited`, naming exactly its
 * edits, as a set; the lock held at `busy`; another role at `owner`; a file ending its transaction at `input`, at a
 * statement of that file; another schema's snapshot at `input`. Once its walk ends, a case applies a custom folder over
 * the last snapshot whose files take drawn ordinals, a reviewer's numbering, which may skip some, whole or stopped at its
 * last file: the head's rule restated, a folder is complete exactly when every file of it is recorded, so the ledger
 * reads it complete and the guard admits a Db at the target then, and while it is unfinished the ledger holds it
 * partial with its files before the last recorded and the guard refuses every Db.
 *
 * Features: each stop, each kind of point, a resume of a partial folder, one past a recorded file, and of a folder no
 * file of which committed, a later migration after the resumed one, the partial folder's absence refused, and each
 * drawn apply's outcome, and a custom folder whose ordinals run from 1 without a gap, recorded whole, one whose
 * ordinals skip some, recorded whole, and one stopped at its last file.
 */

import type { Pending, Reached } from "@bjornpagen/testing/features"
import { followed, steered } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, type Option } from "effect"
import {
	aimedSituations,
	applyCase,
	caseSteered,
	type Feature
} from "#test/pg/migrate/apply.fixtures.ts"
import { resolveRenamedDraw } from "#test/support/pg/migrate-gen/support.ts"
import { baseSubstrate, Substrate } from "#test/support/substrate/substrate.ts"

/** A migration stopped part way through, interrupted or refused, is resumed to the end an unstopped one reaches. */
export const aMigrationStoppedPartWayThroughInterruptedOrRefusedIsResumedToTheEndAnUnstoppedOneReaches =
	property.explore(
		steered((steering: Option.Option<Pending<Feature>>) =>
			followed(caseSteered(steering), (c) => resolveRenamedDraw(c.draw))
		),
		{
			needs: { substrate: Substrate.fresh(baseSubstrate) },
			situations: aimedSituations satisfies ReadonlyArray<Reached<Feature>>,
			/** Each situation is aimed at by a case made to reach it (apply.fixtures.ts aims), so its steered phase is one case
			 * per situation, derived. */
			budget: { floor: 1, steered: aimedSituations.length },
			check:
				({ substrate }, notes: Case<Feature>) =>
				([c, p]) =>
					Effect.provideServiceEffect(
						applyCase(p, c, notes),
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					),
			oracle: {
				kind: "specification",
				name: "the apply's documented domain restated: an interruption ends as itself with nothing left running and the lock free, a refusal at its statement, the ledger as the files before the point left it, and the resumed end a fresh install's catalog and the carry walk's rows"
			},
			kept: [],
			kills: [
				{
					file: "packages/grizzle/src/adapter/migrate/plan.ts",
					original: '\t\t\t\truns.push({ kind: "resume", folder, files: filesOf(decision.run) })',
					replacement: '\t\t\t\truns.push({ kind: "resume", folder, files: folder.files })',
					why: "A partial folder resumes at its first file, running again the files the ledger recorded: the rerun runs the whole folder, where it runs it from its first unrecorded file."
				},
				{
					file: "packages/grizzle/src/adapter/wire/batch.ts",
					original:
						"\t\t\t\t\t}).pipe(\n\t\t\t\t\t\tEffect.andThen(abandon(session, sent)),\n\t\t\t\t\t\tEffect.andThen(Effect.failCause(waited.cause))\n",
					replacement:
						"\t\t\t\t\t}).pipe(\n\t\t\t\t\t\tEffect.andThen(Effect.failCause(waited.cause))\n",
					why: "An interrupted flight retires its session and ends at once, never cancelling what it sent: the interrupted apply's statement still waits on the holder's lock once the interruption has ended."
				},
				{
					file: "packages/engine/src/deploy/ledger/ledger.ts",
					original: 'file: "name", digest: "digest" }',
					replacement: 'file: "name", digest: "text" }',
					why: "The hex rendering restored in the ledger: a file's digest is stored as its 64 hex digits, a text, where the ledger stores its 32 bytes, so the ledger's rows read back strictly are no longer the runner's."
				},
				{
					file: "packages/grizzle/src/adapter/migrate/apply.ts",
					original:
						'\t\trecordOf("file", fileRecord(statements, folder, file)),\n\t\trecordOf("head", headRecord(statements, folder, filesBefore(folder, file) + 1))\n',
					replacement: '\t\trecordOf("file", fileRecord(statements, folder, file))\n',
					why: "A file's transaction records its row and leaves the ledger's head as it stood: a folder's files committed, the guard still reads its head unwritten or the folder before, so it refuses the Db at the target the ledger reached."
				},
				{
					file: "packages/grizzle/src/adapter/migrate/plan.ts",
					original: '\t\t...(state.kind === "partial" ? editsOf(state.partial, () => []) : [])',
					replacement: "",
					why: "The partial folder is never compared with the directory: a directory lacking it is not refused at `edited` naming it missing."
				},
				{
					file: "packages/grizzle/src/adapter/migrate/plan.ts",
					original:
						'\t\tif (Option.isNone(found)) {\n\t\t\treturn [{ folder: recorded.folder, file: "meta.json", kind: "missing" }]\n',
					replacement: "\t\tif (Option.isNone(found)) {\n\t\t\treturn []\n",
					why: "A recorded folder the directory no longer holds is no edit: the directory as of an earlier step, lacking an applied folder, is not refused at `edited` naming it."
				},
				{
					file: "packages/grizzle/src/adapter/migrate/apply-lock.ts",
					original:
						"\t\t\theld ? Result.void : new ApplyBusy({ schema: tried.schema }).pipe(stopped, Result.fail)",
					replacement: "\t\t\tResult.void",
					why: "The apply lock another session holds is taken as held: the apply runs beside it where it is refused at `busy`, running nothing."
				},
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
				},
				{
					file: "packages/engine/src/physical/ddl/ledger.ts",
					original: '\t\t\t\t\t{ kind: "assign", target: verdictName, value: read },\n',
					replacement:
						'\t\t\t\t\trefuseWhen(not(exists(simpleSelect([one], [table(schema, ledgerTableName, "r3")], []))), raiseAs("no folder", sqlstates.grizzleMigrated)),\n\t\t\t\t\t{ kind: "assign", target: verdictName, value: read },\n',
					why: "The guard reads the ledger's folders again beside its head, as the rule it stores did: its verdicts stand, and a call it admits reads a page of the ledger in every Db transaction, past its one keyed read of the head."
				}
			]
		}
	)
