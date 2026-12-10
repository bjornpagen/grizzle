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
 * the refusals a server gives.
 *
 * Oracle: the documented domain restated. An interrupted apply ends as its interruption alone, nothing of it still runs
 * once the interruption has ended, every backend it opened ends, and its apply lock is free; a refused one is
 * StatementFailed at the stopped file, by the failing statement's SQLSTATE. Either leaves the ledger, read as the runner
 * reads it and its rows read strictly from its tables alike, as the files before the point left it, its latest target
 * unchanged: the folder unfinished once a file of it was recorded or a no-transaction file of it began, else no row of
 * it; and the snapshot guard refuses every Db while the folder is unfinished, else admits one at the latest target
 * alone, by one keyed read of the ledger's head. The same migration, unstopped, runs the folder from its first
 * unrecorded file, and ends as an unstopped migration does: the ledger records the target complete, the guard admits a
 * Db there alone, and the installation holds a fresh install's catalog of the step's version and the carry walk's rows
 * (walk.ts heldAtStep), and so does every later migration and the first install.
 *
 * Features: each stop, each kind of point, a resume of a partial folder, one past a recorded file, and of a folder no
 * file of which committed,
 * and a later migration after the resumed one.
 */

import type { Pending, Reached } from "@bjornpagen/testing/features"
import { followed, steered } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, type Option } from "effect"
import { applyCase, caseSteered, type Feature, stops } from "#test/pg/migrate/apply.fixtures.ts"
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
			situations: [...stops, "resumed past a recorded file"] satisfies ReadonlyArray<
				Reached<Feature>
			>,
			/** Each stop, and a resume past a recorded file, is aimed at by a case of it (apply.fixtures.ts caseSteered), so its
			 * steered phase is one case per situation, derived. */
			budget: { floor: 1, steered: stops.length + 1 },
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
				}
			]
		}
	)
