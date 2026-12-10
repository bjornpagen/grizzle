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
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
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
			kept: [
				{
					token: ReplayToken(
						"test/pg/migrate/apply.test.ts#aMigrationStoppedPartWayThroughInterruptedOrRefusedIsResumedToTheEndAnUnstoppedOneReaches:-:7.0.2.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.2.0.0.0.3.0.3.0.0.1.0.0.0.0.1.2.0.2.1.2.2.0.2.f.t.0.0.1.2.3.3.q.0.2.7.h.1.1.1.1.8.0.1.1.4.8.0.1.6.1.0.0.1.7df.8o1.prf.0.0.0.1.1598.1.7.3.3.0.6.1.c.2.2.1.3.3.4.1.7.0.1.2.f.0.0.1.f.1.d.3.5.1.b.2.6.2.3.0.1.f.0.4.3.9.0.0.2.6.3.9.3.b.3.7.2.2.1.d.2.5.1.0.0.c.3.b.3.8.0.b.0.1.3.2.3.0.z91.al9.1eez.p.0.1.0.ga8.1e8m.11q8.f.1.k.1.2.gty.z8s.ar2.v.0.0.2.uvq.15v5.st1.l.0.1.3wa.4f1.1517.4.1.e.0.2.1.6mh.utr.1ekf.b.1.p.0.0.19bg.10sv.1ebf.h.1.s.1.0.1.2.0.2.6.3.c.3.2.0.9.0.7.1.e.3.f.3.f.3.7.e.0.e.2.d.1.6.3.4.2.1.1.6.2.9.2.6.0.2.2.52p.jw2.mvx.q.0.0.2.16nl.125l.wvf.h.1.0.0.2.vi9.10dl.2zj.7.2.p.u.1.igi.qbj.1adb.0.2.1.0.0.0.1.1.4.f.0.b.1.9.2.f.2.8.3.5.0.7.3.8.3.4.3.2.6.1.9.3.7.3.5.0.1.1.0.1.9.1.1.3.2.1.0.0.0.3.3.2.3.d.0.4.1.d.0.7.d.1.7.1.9.2.6.1.a.0.d.3.2.1.c.1.4.0.4.1.1.2.3.8.1.d.0.d.1.c.3.9.3.1.1.5.2.0.b.0.c.3.1.2.3.1.c.3.5.2.6.3.7.8.2.0.2.5.1.0.2.5.2.2.3.c.1.3.3.7.3.1.6.1.b.1.4.3.c.1.b.3.8.0.3.3.2.3.2.to0.3yl.y94.s.1.q.1.0.1egg.fma.17ea.d.0.0.0.6le.102l.1e8i.h.2.l.p.1.0.2.0.12zw.ovc.9jr.m.1.6.0.2.5t9.10ty.byf.6.0.1.1.1.1.0.3.2.1r.52.4.1.p.0.1.1.0"
					),
					reason:
						"Step 3 renames R0's b to c by a declared rename and adds a field b_, another spelling of b: the draft gives b_ the new field's value, as the declared rename took b away, but the carry walk (columnWas) paired b_ with A's b by spelling, so it expected b's values in both c and b_",
					since: "2026-12-10"
				}
			],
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
