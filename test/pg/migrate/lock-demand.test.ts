/**
 * The locks a drafted migration states (meta.json, deploy/locks/demand.ts fileLockSets) bound what PostgreSQL 19 holds
 * while the runner applies it, on generated migration paths.
 *
 * A path is a schema A, its successor B and B's successor C (the migration paths of test/pg/migrate-gen, renamed as a
 * user renames), each step drafted from the snapshot before and reviewed as migrate-gen reviews it, and applied by the
 * real runner, A's facts loaded after A so B and C migrate stored rows. Every transaction the runner sends runs as it
 * sends it, with a read of pg_locks after BEGIN and after each statement: the most distinct objects its backend held
 * locked between two statements, the session's own locks from before BEGIN (its apply lock) left out, a predicate lock
 * and the virtual transaction id not among them, since neither takes an entry of the shared lock table. For every file
 * of every folder, that peak is at most the count its meta records (RecordedStanding `asWritten`), and at most the
 * count of its transaction as the runner sent it, of the ledger's rows it recorded alone (fileLockSets `rows`): the
 * meta's count holds every row the runner may record, its folder's and a redraft's re-record among them, each of which
 * keeps the ledger's key locked, so the transaction of a later file of a folder, which records neither, holds one lock
 * fewer than its meta states, which would hide a miss of one lock elsewhere in it. For every folder the most its meta
 * records of a file is at most twice the most a transaction of it held: the count is an upper bound, never a guess, and
 * no more than twice what PostgreSQL takes. The report of a file held past its count names what the count missed, each
 * held object by its names against the targets the count holds.
 *
 * Oracle: PostgreSQL's pg_locks of the backend that runs each file's transaction.
 *
 * Features: a fresh install, a migration over stored rows, and one over a value stored out of line, whose write keeps
 * its table's TOAST relations locked, each required and each aimed at by a path that reaches it (lock-demand.fixtures.ts
 * pathSpace); a migration of an installed schema that holds no row is noted where a path draws no facts.
 *
 * Budget: a COMMENT of an object a migration creates or renames locks nothing past its catalog and, for a part of a
 * relation or a domain (a constraint, a trigger, a policy), the part itself, which get_object_address locks where a
 * rename locked only its relation. It runs in the transaction of the object's last creation or rename
 * (deploy/diff/plan.ts SlotsFile `comments`), which holds the object and its relation locked already, so each file's
 * count is at most its count without those comments, pg_description (with pg_shdescription for a role's) and the parts
 * it renamed: edullm's QTI install held 7,403 objects in 05-publish.sql, its comments locking again
 * 4,563 objects 01–04 created, where its views, grants and roles lock 2,840.
 *
 * Refusals: the probes a transaction runs between its statements leave a refusal at its statement among those the
 * runner staged, as every migration session states it, so a path the server refuses reports the server's refusal at its
 * stage, alone or first, between or last of three statements (aProbedRefusalStandsAtItsStatement).
 */

import { assert, assertVariant, failureOf } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, followed } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import type { StagedStatement } from "#adapter/migrate/session.ts"
import { oneShotStatement } from "#adapter/wire/batch.ts"
import { internalsSchema } from "#compiler/core/identity.ts"
import { sqlstates } from "#compiler/core/sqlstate.ts"
import { draftedStatements } from "#compiler/deploy/diff/plan.ts"
import { type RunnerRow, runnerRows } from "#compiler/deploy/ledger/ledger.ts"
import { fileLockSets, lockTargetText, migrationCatalog } from "#compiler/deploy/locks/demand.ts"
import { type DraftFile, planFiles } from "#compiler/deploy/phases/files.ts"
import { readMeta } from "#compiler/deploy/render/folder.ts"
import { emptySnapshot } from "#compiler/deploy/snapshot/read.ts"
import { installedState } from "#compiler/deploy/snapshot/read.ts"
import { levelsRoot } from "#compiler/deploy/snapshot/types.ts"
import { targetKey, touchedTargets } from "#compiler/physical/install/comments.ts"
import {
	type Feature,
	lockDifference,
	migrationOver,
	pathSpace,
	type ProbedTransaction,
	probingSession
} from "#test/pg/migrate/lock-demand.fixtures.ts"
import { succeeded } from "#test/support/assert.ts"
import { standingOfText } from "#test/support/migrate/review.ts"
import {
	heldBefore,
	renamedDrawGen,
	resolveRenamedDraw,
	versionsOf
} from "#test/support/pg/migrate-gen/support.ts"
import { apply, directory, drafted, noFurther } from "#test/support/pg/migrate/support.ts"
import { draftedWalk, fixturesAt, writeAt } from "#test/support/pg/migrate/walk.ts"
import { testSql } from "#test/support/sql.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"
import { tappedSession } from "#test/support/wire-tap.ts"

/**
 * The most a folder's count of a file's locks may exceed what a transaction of it held: twice. The count is an upper
 * bound of what each statement's every path locks (a CREATE OR REPLACE counted as a replacement, a table's TOAST
 * relations wherever a column may be stored out of line, every index of a table a query names), and a test's own
 * choice of how close an upper bound must come.
 */
const tightness = 2

/** The locks a drafted migration states bound what PostgreSQL holds while each of its files runs, within twice. */
export const statedLocksBoundTheHeld = property.explore(pathSpace, {
	needs: { substrate: Substrate.fresh(baseSubstrate) },
	budget: { floor: 1 },
	check:
		({ substrate }, notes: Case<Feature>) =>
		(p) =>
			Effect.gen(function* () {
				const sub = yield* Substrate
				const x = yield* sub.schema({ create: false, label: "lock_demand" })
				const tapped = yield* tappedSession({
					cluster: sub.cluster,
					database: sub.database,
					role: sub.owner.role,
					password: sub.owner.password
				})
				const ran: Array<ProbedTransaction> = []
				const m = probingSession(
					tapped.session,
					{ database: sub.database, roles: { kind: "stems" } },
					tapped.signIns,
					ran
				)
				const w = yield* draftedWalk(p, x)
				const steps = w.steps
				for (const [i, step] of steps.entries()) {
					/** The rows the installation holds as step i migrates: those its previous migration left, and those
					 * written at it since. */
					const holding = heldBefore(w.walk, i)
					if (i > 0) {
						yield* writeAt(w, i - 1)
					}
					if (step.generated.change === "none") {
						continue
					}
					ran.length = 0
					yield* apply(m, directory(steps, i), noFurther)
					yield* fixturesAt(w, i)
					notes.note(i === 0 ? "a fresh install" : migrationOver(holding))
					const meta = succeeded(readMeta(step.generated.folder.metaText), "the folder's meta")
					const previous = installedState(
						steps[i - 1]?.generated.snapshot ??
							emptySnapshot({
								schemaName: levelsRoot(step.generated.snapshot.levels).name,
								schema: levelsRoot(step.generated.snapshot.levels).schema
							})
					)
					const schema = levelsRoot(step.generated.snapshot.levels).schema
					const files = planFiles(step.generated.plan)
					/** The targets the count states of the transaction of the file `name` recording the ledger's rows `rows`
					 * (fileLockSets), the ledger in the installation's internals schema: every row the runner may record
					 * (runnerRows), as its meta states it, or those a run recorded. */
					const countedOf = (name: string, rows: ReadonlyArray<RunnerRow>) => {
						const set = Arr.findFirst(
							fileLockSets({
								schema: internalsSchema(schema),
								catalog: migrationCatalog(previous),
								files,
								rows
							}),
							(f) => f.file.name === name
						)
						return set._tag === "Some" ? Arr.map([...set.value.locks], lockTargetText) : []
					}
					let most = 0
					let held = 0
					let spare: ReadonlyArray<string> = []
					for (const file of step.files) {
						const standing = standingOfText(meta, file)
						assertVariant(standing, "kind", "asWritten", `${file.name} states its locks`)
						const stated = standing.locks
						most = Math.max(most, stated)
						const counted = countedOf(file.name, runnerRows)
						for (const t of Arr.filter(ran, (r) => r.file === file.name)) {
							held = Math.max(held, t.peak)
							const diff = lockDifference(t.names, t.before, counted)
							if (stated === most) {
								spare = diff.spare
							}
							assert.ok(
								t.peak <= stated,
								`${step.generated.folder.name}/${file.name} held ${t.peak} locks, past the ${stated} its meta states; the count missed ${Arr.join(diff.missed, ", ")}`
							)
							const sent = countedOf(file.name, t.rows)
							assert.ok(
								t.peak <= sent.length,
								`${step.generated.folder.name}/${file.name} held ${t.peak} locks, past the ${sent.length} its count states of its transaction as the runner sent it, recording the ledger's ${Arr.join(t.rows, ", ")} rows; the count missed ${Arr.join(lockDifference(t.names, t.before, sent).missed, ", ")}`
							)
						}
					}
					assert.ok(
						most <= tightness * held,
						`${step.generated.folder.name} states ${most} locks of a file, past ${tightness} times the ${held} a transaction of it held; that file's count states, past what it held, ${Arr.join(spare, ", ")}`
					)
				}
			}).pipe(
				Effect.scoped,
				Effect.provideServiceEffect(
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				)
			),
	oracle: {
		kind: "specification",
		name: "PostgreSQL's pg_locks of the backend each file's transaction runs on"
	},
	kept: [
		{
			token: ReplayToken(
				"test/pg/migrate/lock-demand.test.ts#statedLocksBoundTheHeld:-:1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.1.0.0.1.2.0.1.0.0.0.0.0.0.1.0.0.1.1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"step 2 changes a text column's type, so its publish drops the text domain of the type it had and the row function of that type its NFC CHECK called, which a function of the domain's values PostgreSQL refuses to outlive: the drop order put every constant after the domains, so DROP DOMAIN met the row function (2BP01); domains, row types and constants now drop at one rank in reverse install order, the row function first (deploy/diff/diff.ts dropOrder; main 6d18cbb5 after 5dd7840e, rotating seed 0xef647e94, case 106)",
			since: "2026-12-11"
		},
		{
			token: ReplayToken(
				"test/pg/migrate/lock-demand.test.ts#statedLocksBoundTheHeld:-:0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.1.1.0.0.0.0.0.0.0.1.0.0.1.1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"R0 renamed to Q0 beside an added column and a toggled read, then back to R0 beside another: step 2's publish drops the reader role, whose lock the transaction holds after DROP ROLE with no pg_roles row left, and the probe named it NULL ('role ' || NULL), a cell no session reads (main d9a51ea25 and fd2316a2, rotating seed 0x05b7b736)",
			since: "2026-11-25"
		},
		{
			token: ReplayToken(
				"test/pg/migrate/lock-demand.test.ts#statedLocksBoundTheHeld:-:0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.2.3.0.0.0.0.0.0.1.0.0.1.0.0.0.0.0.1.0.1.0.0.1.1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"step 3's publish comments R0's key and R1's foreign key after dropping Q0: each COMMENT keeps pg_description locked RowExclusive to the end, which the count left out, so the file held 25 locks past the 24 its meta stated (PIN 2 26760a21 and fd2316a2, rotating seed 0xa4d8eeef)",
			since: "2026-11-25"
		},
		{
			token: ReplayToken(
				"test/pg/migrate/lock-demand.test.ts#statedLocksBoundTheHeld:-:0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.1.0.0.2.1.0.2.0.0.0.0.0.1.0.0.0.0.0.1.0.1.0.0.1.1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"step 2's publish swaps R0's key to a column of its own and points R1's foreign key at it: dropping the foreign key deletes the four triggers PostgreSQL made for it, two on R1 and two on R0, each locked to the end, which the count left out, so the file held 17 locks past the 16 its meta stated, its report naming seven dropped objects transient (main's merged base, REPLAYFIX at VALUECELL's slice A)",
			since: "2026-11-26"
		},
		{
			token: ReplayToken(
				"test/pg/migrate/lock-demand.test.ts#statedLocksBoundTheHeld:-:0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.2.0.1.0.1.1.0.0.0.0.0.0.0.1.0.0.1.1.0.0.0.0.0.0.0.1.1.0.0.6bk.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"step 3's structure drops R0's view, adds a column at a placeholder and lifts R0's guards around it: the guard bracket reads pg_trigger, pg_class, pg_namespace and pg_proc with their indexes, fourteen catalogs its count states, which the names probe read after BEGIN held already, so the file measured 21 locks held and its stated 43 read as past twice that (the merged base and after, rotating seed 0x8afa3e1b); and step 2's structure adds a column of a domain a CHECK holds, which rewrites R0, its transient table and its schema counted by none, a miss the TOAST relations stated for the dropped view hid, 47 held past 45 once they went",
			since: "2026-11-26"
		},
		{
			token: ReplayToken(
				"test/pg/migrate/lock-demand.test.ts#statedLocksBoundTheHeld:-:0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.1.1.1.1.1.1.0.1.0.0.0.0.0.1.0.1.0.0.1.1.0.0.0.0.0.0.0.1.0.0.1.1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.6.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"step 2 renames K0's column's domain aside and its publish drops it: the drop deletes the domain's CHECK, which the count, its catalog knowing the CHECK under the domain's old name alone, left out, so the file held 28 locks past the 27 its meta stated once the count stated no TOAST relation no comment or drop takes (LOCKS-P3, rotating seed 0x2a4cde25)",
			since: "2026-11-26"
		},
		{
			token: ReplayToken(
				"test/pg/migrate/lock-demand.test.ts#statedLocksBoundTheHeld:-:0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.2.1.0.0.0.1.2.0.0.0.1.0.0.0.0.0.1.0.1.0.0.1.1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"step 2's validate checks R1's foreign key into R0: its query reads R0 beside R1, every index of each opened by the planner and kept, R0's key and its unique key among them, which the count left out of R0, so the file held 8 locks past the 7 its meta stated once the count came exact (LOCKS-P3, rotating seed 0x5aa006d1)",
			since: "2026-11-26"
		},
		{
			token: ReplayToken(
				"test/pg/migrate/lock-demand.test.ts#statedLocksBoundTheHeld:-:0.0.0.0.1.1.1.1.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.1.0.1.1.0.0.1.1.a.0.0.0.1.0.0.1.4.1.0.1.0.e.0.0.0.1.0.1.6.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"step 3's indexes declares R1's dependency of b on d: its restore reads each column's number by a query over pg_attribute, pg_class and pg_namespace, the three kept locked with their seven indexes, which the count left out and the names probe read after BEGIN had hidden, so the file held 18 locks past the 11 its meta stated (LOCKS-P3, seed 88888)",
			since: "2026-11-26"
		},
		{
			token: ReplayToken(
				"test/pg/migrate/lock-demand.test.ts#statedLocksBoundTheHeld:-:0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.1.0.0.1.0.0.0.0.1.0.0.2.1.0.0.0.0.1.0.0.1.0.0.0.0.0.1.0.1.0.0.1.1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.2.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"B aliases R0 as R0_, which keeps R0's table and names its key anew, beside an added field: Structure checks R1's containment in R0_ through the new key, which the draft built under a temporary and attached under its name only in Publish, an internal compiler error of the draft (TC18, rotating seed 0xe4c6cd46)",
			since: "2026-12-01"
		},
		{
			token: ReplayToken(
				"test/pg/migrate/lock-demand.test.ts#statedLocksBoundTheHeld:-:3.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.1.1.d.0.1.4.0.0.0.0.0.0.1.1.1.0.0.1.0.0.1.1.0.0.0.0.0.0.0.1.0.0.0.0.c.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.cn4.0.0.0.0.0.0.0.1"
			),
			reason:
				"step 3 retypes R0's b, c and d to ranges by aside columns and drops the three originals in one ALTER TABLE: each DROP COLUMN counted every index of R0 dropped and built again, though PostgreSQL drops only an index that reads the column and touches no other, and each a default it never had, so the structure stated 50 locks past twice the 24 it held (census X35, GREEN2's suite at 0ac7bde7, seed 0x1a4f6fa7)",
			since: "2026-12-01"
		},
		{
			token: ReplayToken(
				"test/pg/migrate/lock-demand.test.ts#statedLocksBoundTheHeld:-:0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.1.0.0.0.0.0.0.0.0.0.2.0.2.0.1.2.0.1.i.0.0.1.0.0.1.0.0.1.1.0.0.0.0.0.0.0.1.1.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.2.0.0.0.0.0.0.0.0.0.1"
			),
			reason:
				"step 2 renames R0 to Q0, its key's index and constraint with it, in its setup, then retypes a in its structure: the catalog kept the key under each name it had stood under, R0's, the aside one and Q0's, so the structure counted three keys where Q0 holds one, each dropped and built again by the DROP COLUMN, and stated 39 locks past twice the 18 it held (lane MIGRATE, seed 0x92fee2ee)",
			since: "2026-12-01"
		},
		{
			token: ReplayToken(
				"test/pg/migrate/lock-demand.test.ts#statedLocksBoundTheHeld:-:p.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.1.0.0.2.1.0.2.0.0.0.0.0.1.0.0.0.0.0.1.0.1.0.0.1.1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.pa8.0.0.0.0.0.0.0.0"
			),
			reason:
				"step 3's publish drops R0's and R1's keys and adds each again under its name USING INDEX in one ALTER TABLE each: the catalog took the drop after the add, so it held neither key, and the validate after it, whose foreign key's check reads R0 and R1 with every index, held 9 locks past the 8 its meta stated (lane MIGRATE, seed 0xad307150, once dropped columns stopped rebuilding every index)",
			since: "2026-12-01"
		},
		{
			token: ReplayToken(
				"test/pg/migrate/lock-demand.test.ts#statedLocksBoundTheHeld:-:5.0.0.0.1.0.1.0.1.1.0.0.1.1.0.1.0.0.0.0.0.0.0.0.0.1.1.0.1.0.0.0.0.0.0.1.0.1.0.0.2.2.0.1.0.0.1.j.0.0.0.2.0.0.0.0.0.0.0.0.1.0.0.1.1.0.0.0.0.0.0.0.1.7.0.0.0.0.0.0.1.2.0.0.0.0.0.0.0.0.0.0.0.0.0.1.2.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"step 2 renames K0 to Q0K and widens R0's key from a to (a, b) beside R1's new containment in R0: the structure drops R0's key, sets b aside and fills it, checks the containment, then adds the key under its old name over (a, b); the check was bound to read R0 through that key, which stands nowhere between its drop and its ADD CONSTRAINT, an internal compiler error of the draft once the standing indexes forgot a dropped one (lane MIGRATE's replay, DEPLOY-DRAFT2)",
			since: "2026-12-02"
		},
		{
			token: ReplayToken(
				"test/pg/migrate/lock-demand.test.ts#statedLocksBoundTheHeld:-:0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.2.0.1.0.2.1.0.0.0.0.0.0.0.2.1.0.0.0.0.0.1.0.1.0.0.1.1.0.0.0.0.0.0.0.1.1.0.0.6bk.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"B moves R1's containment in R0 from b to a, and step 2's publish drops R1's index of b alone, a DROP INDEX naming only the index: PostgreSQL locks the index's table first (tablecmds.c RangeVarCallbackForDropRelation), which the count left out, so the file held 7 locks past the 6 its meta stated (lane G-LOCKS, main 96476c2c's full suite, rotating seed 0x4272e02c)",
			since: "2026-12-07"
		},
		{
			token: ReplayToken(
				"test/pg/migrate/lock-demand.test.ts#statedLocksBoundTheHeld:-:0.0.0.1.1.1.1.1.1.1.1.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.1.0.0.0.0.0.1.0.0.2.1.0.0.2.1.0.0.0.0.0.0.0.1.1.0.0.0.1.0.0.1.0.0.1.1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.1.8.pa8.0.0.0.0.0.0.0.0.0.0.0.0.2.2.pa8.0.0.0.0.0.3.0.0.0.0.0.0.0.1.0.0"
			),
			reason:
				"step 2 retypes R0's a from text to integer by an aside column, and PostgreSQL keeps R0's TOAST table past the drop of the text column it was made for; step 3's publish drops R0 with that TOAST table and its index, which the count left out, its catalog learning R0 fresh from the snapshot's DDL of integer columns alone, so the file held 13 locks past the 11 its meta stated (lane S-PLAN, fuzz at main edf5944c)",
			since: "2026-12-07"
		},
		{
			token: ReplayToken(
				"test/pg/migrate/lock-demand.test.ts#statedLocksBoundTheHeld:-:0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.1.0.0.1.1.0.0.0.0.0.0.0.1.0.0.1.1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.1.1.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"a file of one CHECK held 7 locks and stated 15, past twice, once a write counted its table's TOAST relations: the runner's rows of the ledger and of its head, text names of no bound, counted both tables' TOAST relations, which a row of a file's name never reaches, and the CHECK pg_constraint's; the ledger's names typed by a domain of a file name's bytes keep every row of either within TOAST_TUPLE_THRESHOLD, and its write counts none (lane S-PLAN, LOCK-TOAST-WRITES)",
			since: "2026-12-07"
		},
		{
			token: ReplayToken(
				"test/pg/migrate/lock-demand.test.ts#statedLocksBoundTheHeld:-:0.0.0.1.1.1.1.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.1.0.0.0.0.0.0.0.0.3.1.f.0.2.0.0.1.0.0.2.2.6.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.1.0.0.1.1.6.0.0.0.0.1.0.2.3.0.0.0.0.0.0.5.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.2.0.guu.0.0.0.0.0.0.0.1"
			),
			reason:
				"step 2's publish adds R2's foreign key over a vector column to R1's key: its pg_constraint row names pgvector's `=` as its key's equality, which PostgreSQL 19 locks to the end, an extension's operator unpinned, and the count left out, so the file held 16 locks past the 15 its meta stated (main 21ce89d8 and 626e44e2's parent, lane S-PHYS)",
			since: "2026-12-08"
		},
		{
			token: ReplayToken(
				"test/pg/migrate/lock-demand.test.ts#statedLocksBoundTheHeld:-:h.0.0.2.0.0.0.2.3.0.2.0.0.0.3.0.3.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.6.2.3.6.2.3.1.2.b.2.d.2.8.1.5.9.1.2.1.f.3.4.3.1.1.1.c.5.3.1.2.2.1.2.c.0.1.5.1.1.1.2.5.1.g.1.1.t.1.1.3.2.5.7.1.0.1.7.5.0.1.3.4.7.2.8.1.0.1.0.1.1.0.9z2.1ti.wix.c.0.0.2.5.5pa.10jx.244.1.2.7.h.1.4.k9n.1b9e.0.i.2.b.7.1.1.l.1dur.17gd.j.1.e.1.1.l0.1.0.3nv.oen.1dg0.5.1.4.1.2.1.rm.93.li.4.1.5.1.0.13l8.14f7.138e.0.1.p.1.0.0.0.2.11hu.jx2.w4o.q.0.1.1ekc.7ah.13y2.l.0.0.0.1.1.1"
			),
			reason:
				"step 2's setup renames R0 to Q0 and R1 to Q1, and each key of theirs through its aside name to its target's, a RENAME CONSTRAINT that renames the key's index with it; its validate checks Q1's containment in Q0 over the stored rows again, reading Q0 and Q1 with every index of each, each key's under the name its last rename gave it, which a catalog leaving a renamed key's index under no name counts none of: the file held 26 locks past the 25 such a count stated (lane S-PHYS, a fuzz of that kill at main 07048682)",
			since: "2026-12-08"
		},
		{
			token: ReplayToken(
				"test/pg/migrate/lock-demand.test.ts#statedLocksBoundTheHeld:-:0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.1.0.1.1.0.0.0.1.0.0.3.1.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.1.0.0.0.0.0.1.3.1.0.0.1.1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.1.8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.2.xpn.0.0.0.0.1.0.0.0.0"
			),
			reason:
				"B respells R2's key a, contained in the mutable R1, to Bool, undeclared, so the draft drops a and adds Bool at the reviewer's value, 0: a containment into a mutable relation is held by its own row triggers' probes, no foreign key of it installed, and a migration carries a field over a foreign key alone (deploy/diff/diff.ts carryOf), where a carry model that carried over every containment held R2's row at Bool 1 and loaded it, and step 2's structure refused its law check (lane N-DIFF, rotating seed 0x37122e6e, case 81)",
			since: "2026-12-09"
		},
		{
			token: ReplayToken(
				"test/pg/migrate/lock-demand.test.ts#statedLocksBoundTheHeld:-:0.0.0.1.1.0.0.0.1.0.1.0.0.1.0.1.0.0.0.0.0.0.0.1.1.1.1.0.0.0.0.0.0.0.0.1.0.0.2.3.0.0.0.0.0.1.k.1.0.0.1.0.0.0.0.0.0.0.1.0.0.1.1.0.0.0.0.0.0.0.1.6.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.3.0.pa8.0.0.0.0.0.0.0.1"
			),
			reason:
				"B swaps R0's and R1's names and promotes R0's key of c to its primary key: step 2's setup renames each table through an aside name and each key of theirs with it, R1 holding A's R0's two keys under their aside names and R0 A's R1's key under R0's; its validate checks R0's containment in R1 over the stored rows, reading both with every index of each, which a catalog leaving a renamed key's index under no name counts none of: the file held 28 locks past the 27 such a count stated of its transaction as the runner sent it, recording its file's row and the head's, and no more than the 28 it stated of every row the runner may record, as its meta states them, at main c86913fb (lane N-DIFF, a fuzz of that kill at main 5d4b5d27, rotating seed 0xf1b12be7)",
			since: "2026-12-09"
		}
	],
	kills: [
		{
			file: "packages/engine/src/deploy/diff/diff.ts",
			original: "\tconstant: 15,\n",
			replacement: "\tconstant: 16,\n",
			why: "Every constant drops after the domains, a row function among them, so the kept case's step 2 drops the text domain its NFC CHECK's row function takes and PostgreSQL refuses it (2BP01)."
		},
		{
			file: "packages/engine/src/deploy/locks/demand.ts",
			original: "\t\tthis.add(tables.map(relation))\n",
			replacement: "",
			why: "A DROP INDEX counts none of the index's table, which PostgreSQL locks before the index: the kept case's publish, dropping R1's index of b alone, holds one lock past its count."
		},
		{
			file: "packages/engine/src/deploy/render/advise.ts",
			original: "\t\t\tconst standing = admitting(hosts, (i) => readable(i.ref.name))\n",
			replacement: "\t\t\tconst standing = hosts\n",
			why: "A data step seeks through an index of the target whether or not it stands where the step runs: the kept case's containment check reads R0 through the key the structure dropped and adds again only after it, and the draft dies an internal compiler error."
		},
		{
			file: "packages/engine/src/deploy/locks/demand.ts",
			original: "\t\t\t\taddAlteration(catalogOf, s.table, [a])\n",
			replacement: "",
			why: "An ALTER TABLE's removals are taken after every action it makes, so a key dropped and added again under its name in one statement stands in the catalog under none: the kept case's validate, reading R0 and R1 with their keys, holds past its count."
		},
		{
			file: "packages/engine/src/deploy/locks/demand.ts",
			original: "\t\t\t\t\tindexes.set(s.to, columns)\n",
			replacement: "",
			why: "A key renamed leaves its index under no name the catalog holds once its old one is taken, so a later statement reading the table counts none of it: the kept case's validate, checking R0's containment in R1 after its setup swapped the two and their keys through aside names, holds 28 locks past the 27 it counts of its transaction as the runner sent it."
		},
		{
			file: "packages/engine/src/deploy/locks/demand.ts",
			original: "\t\t\tlocks.add(bracketReads[s.side])\n",
			replacement: "",
			why: "A guard bracket counts none of the catalogs its DO blocks read, pg_trigger, pg_class, pg_namespace and pg_proc with every index of each the planner opens, which its transaction holds to the end: a drafted folder whose data steps lift the closed relations' guards holds past the count its meta states."
		},
		{
			file: "packages/engine/src/deploy/locks/demand.ts",
			original:
				"\t\tfor (const index of this.#catalog.indexes.get(named(table))?.keys() ?? []) {\n\t\t\tthis.add([indexOf(table, index)])\n\t\t}",
			replacement:
				"\t\tfor (const index of this.#catalog.indexes.get(named(table))?.keys() ?? []) {\n\t\t\tvoid index\n\t\t}",
			why: "A query or write counts no index of the tables it names, as if the planner and the executor opened none."
		},
		{
			file: "packages/engine/src/deploy/locks/demand.ts",
			original: "\treturn [catalog(name), ...(rowsMayPass(row) ? toastedCatalog(name) : [])]\n",
			replacement: "\treturn [...(rowsMayPass(row) ? toastedCatalog(name) : [])]\n",
			why: "A COMMENT counts no pg_description, which CreateComments keeps locked RowExclusive to the transaction's end: a file of comments holds one lock past its count."
		},
		{
			file: "packages/engine/src/deploy/locks/demand.ts",
			original: "\t\t\tthis.dropped([notNullOf(table, column)])\n",
			replacement: "",
			why: "A table's drop counts none of its columns' NOT NULL constraints, each a pg_constraint row of its own since PostgreSQL 18, which the drop locks and deletes with it: a publish that drops Q0 holds one lock past its count for each of Q0's columns (the kept case of pg_description's comments)."
		},
		{
			file: "packages/engine/src/deploy/locks/demand.ts",
			original: '\t\t\t...(kind === "foreignKey" ? foreignKeyTriggers(table, name) : []),\n',
			replacement: "",
			why: "A dropped foreign key counts none of the four triggers PostgreSQL made for it, which its drop locks and deletes with it: a publish that drops R1's foreign key to swap R0's key holds four locks past its count (the kept case)."
		},
		{
			file: "packages/engine/src/deploy/locks/demand.ts",
			original: "r.attnums - live.size",
			replacement: "0",
			why: "A table of the previous installation is learned as made fresh of its live columns, none of the columns it dropped asking TOAST: the kept case's publish, dropping R0 whose text column a retype dropped, holds R0's TOAST table and its index past its count."
		},
		{
			file: "packages/engine/src/deploy/locks/demand.ts",
			original: "\t\trowsMayPass(toast.made.map((c) => madeStorage(catalogOf, c).column))\n",
			replacement: "\t\ttrue\n",
			why: "A write counts its table's TOAST relations whatever the widths of its rows: the kept case's file of one CHECK, its runner's rows of the ledger and its head never passing TOAST_TUPLE_THRESHOLD, states 15 locks past twice the 7 it held."
		},
		{
			file: "packages/engine/src/physical/ddl/ledger.ts",
			original:
				"\tnamedType(installedTypes(schema), identifierOf(identity.ledgerFileName()), [])\n",
			replacement: "\ttypes.text\n",
			why: "The ledger's and its head's names are text of no bound, so a row of either may pass TOAST_TUPLE_THRESHOLD as far as its types say: the kept case's file of one CHECK counts both tables' TOAST relations for the runner's rows and states past twice what it held."
		},
		{
			file: "packages/engine/src/deploy/locks/demand.ts",
			original: '\t\t\t\t\tthis.add([operatorOf({ schema: base.schema, name: "=" })])\n',
			replacement: "",
			why: "A foreign key counts no equality operator of its key, which its pg_constraint row names and PostgreSQL 19 locks where an extension's type makes it unpinned: the kept case's publish, adding R2's foreign key over a vector column, holds pgvector's `=` past its count."
		}
	]
})

/** What a comment keeps locked of its own (deploy/locks/demand.ts commentCatalog): its catalog, with its TOAST relations
 * where its row passes TOAST_TUPLE_THRESHOLD; and the part of a relation or a domain it names (`commentParts`). */
const commentCatalogs: ReadonlySet<string> = new Set(
	Arr.flatMap(["pg_description", "pg_shdescription"], (c) => [
		`catalog "${c}"`,
		`toast "pg_catalog"."${c}"`,
		`toastIndex "pg_catalog"."${c}"`
	])
)

/** The kinds of lock target a comment of a part of a relation or a domain locks besides it (demand.ts commentLocks). */
const commentParts: ReadonlyArray<string> = [
	"constraint ",
	"domainConstraint ",
	"trigger ",
	"policy "
]

/** A comment of an object a migration creates or renames locks nothing past its catalog and its part, in every file of
 * every folder. */
export const aCommentLocksNothingPastItsCatalog = property.explore(
	followed(renamedDrawGen, resolveRenamedDraw),
	{
		needs: {},
		situations: ["a fresh install", "a migration"] satisfies ReadonlyArray<
			Reached<Exclude<Feature, "a migration over rows">>
		>,
		check:
			(_, notes: Case<Exclude<Feature, "a migration over rows">>) =>
			([, p]) =>
				Effect.gen(function* () {
					const steps = yield* Effect.fromResult(drafted(versionsOf(p), "comment_locks", p.choose))
					for (const [i, step] of steps.entries()) {
						if (step.generated.change === "none") {
							continue
						}
						notes.note(i === 0 ? "a fresh install" : "a migration")
						const files = planFiles(step.generated.plan)
						const touched = touchedTargets(
							Arr.flatMap(files, (f) => Arr.flatMap(f.drafts, draftedStatements))
						)
						const uncommented = Arr.map(files, (f): DraftFile => ({
							...f,
							drafts: Arr.filter(
								f.drafts,
								(d) =>
									!(
										d.kind === "statement" &&
										d.statement.kind === "comment" &&
										touched.has(targetKey(d.statement.on))
									)
							)
						}))
						const previous = installedState(
							steps[i - 1]?.generated.snapshot ??
								emptySnapshot({
									schemaName: levelsRoot(step.generated.snapshot.levels).name,
									schema: levelsRoot(step.generated.snapshot.levels).schema
								})
						)
						const counted = (of: ReadonlyArray<DraftFile>) =>
							fileLockSets({
								schema: levelsRoot(step.generated.snapshot.levels).schema,
								catalog: migrationCatalog(previous),
								files: of,
								rows: runnerRows
							})
						const without = counted(uncommented)
						for (const [j, f] of counted(files).entries()) {
							const bare = without[j]?.locks ?? new Set()
							const past = Arr.filter(
								Arr.map(
									Arr.filter([...f.locks], (t) => !bare.has(t)),
									lockTargetText
								),
								(t) =>
									!commentCatalogs.has(t) && !Arr.some(commentParts, (k) => Str.startsWith(k)(t))
							)
							assert.ok(
								past.length === 0,
								`${step.generated.folder.name}/${f.file.name}: its comments lock ${Arr.join(past, ", ")}, which the transaction holds for no other statement`
							)
						}
					}
				}),
		oracle: {
			kind: "specification",
			name: "a comment's locks, its object's and its catalog's, against the file's locks without it"
		},
		kept: [
			{
				token: ReplayToken(
					"test/pg/migrate/lock-demand.test.ts#aCommentLocksNothingPastItsCatalog:-:0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.1.0.0.0.1.0.0.0.0.1.0.0.2.1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.1.0.0.1.1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.pa8.0.0.0.0.0.1.0.0.0.0.0.1.0.0.0.1"
				),
				reason:
					"step 3 swaps R0 and R1 back, the chosen renames declared, where step 2 spelt R1's a as a_: the alias of R1's field paired B's R1 with C's R1 by name, so the declarations read C's R1.a as B's R1.a_ and dropped B's R0.a, which the swap carries into C's R1 as its a, and the draft refused the --drop as one of a field the schema keeps (lane PUBLISH-LOCKS' replay, DEPLOY-DRAFT2)",
				since: "2026-12-02"
			},
			{
				token: ReplayToken(
					"test/pg/migrate/lock-demand.test.ts#aCommentLocksNothingPastItsCatalog:-:0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.1.1.1.1.1.1.1.0.0.0.0.1.0.0.2.1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.1.0.0.1.1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.2.pa8.0.0.0.0.0.6.0.0.0.0.0.0.0.0.0.1"
				),
				reason:
					"step 2 swaps R0 and R1 and spells the swapped R1 as R1_; step 3 adds R0's c and swaps them back, the chosen renames declared: R0 is renamed to R1, where R1_, another spelling of R1, was the alias the declarations carried B's R1_ into, so they declared no drop of R1_, which the draft, the rename carried out first, reads as dropped and refused (lane DEPLOY-DRAFT2's rotating stream; paths.test.ts renamedPaths found it too)",
				since: "2026-12-02"
			},
			{
				token: ReplayToken(
					"test/pg/migrate/lock-demand.test.ts#aCommentLocksNothingPastItsCatalog:-:0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.1.1.0.0.0.1.1.1.1.1.0.0.0.1.0.1.0.0.1.1.0.0.0.0.0.0.0.1.0.0.1.1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.6.0.8ff.0.8.0.0.1.6.0.8ff.5ma.2.0.0.0.0.0"
				),
				reason:
					"step 2 renames the roster K0 to HTTPRoute and step 3 spells it HttpRoute, one identifier, which the draft holds as one roster: the declarations matched rosters by their exact name, beside the identity they gave relations and fields, and declared --drop HTTPRoute, which the draft refused as a drop of what the schema keeps (lane S-PLAN's fuzz round)",
				since: "2026-12-07"
			},
			{
				token: ReplayToken(
					"test/pg/migrate/lock-demand.test.ts#aCommentLocksNothingPastItsCatalog:-:0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.1.1.1.1.1.1.0.1.1.1.0.0.0.2.0.1.1.0.0.1.2.2.0.0.0.0.0.0.0.1.0.0.1.1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.8.0.pa8.0.0.0.1.3.0.guu.0.0.0.0.0.0.0.0"
				),
				reason:
					"L-CROSS3's census (rotating seed 0x563bfb2c, case 204): a dictionary name taken by a field, then a relation's retype making that field a closed id, whose decoded column, the name and _name, passed PostgreSQL's 63 bytes, so compile refused the generator's own version as DecodedColumnTooLong",
				since: "2026-12-09"
			}
		],
		kills: [
			{
				file: "test/support/pg/migrate-gen/support.ts",
				original: "\t\treturn decodedColumnsFit(y.schema) ? y : x\n",
				replacement: "\t\treturn y\n",
				why: "A rename edit may leave a closed-id field whose decoded column passes PostgreSQL's identifier, so compile refuses the generator's own version as DecodedColumnTooLong (the census case kept above, its field renamed from the dictionary and made a closed id by a relation's retype)."
			},
			{
				file: "test/support/pg/migrate-gen/support.ts",
				original: "\t\tArr.findFirst(into, (x) => Option.contains(renamed(x), name)),\n",
				replacement: "\t\tOption.none(),\n",
				why: "An object's counterpart is no longer first the one a declared rename takes it to: a swap of two relations, each renamed to the other's name, leaves each with no counterpart, since each name it is alike is a declared rename's, and the declarations drop both relations the swap keeps (the first and second kept cases' step 3 refused)."
			},
			{
				file: "test/support/pg/migrate-gen/support.ts",
				original:
					"\t\t\t\t(x) => Option.isNone(renamed(x)) && conversionOf(x.name) === conversionOf(name)\n",
				replacement: "\t\t\t\t(x) => conversionOf(x.name) === conversionOf(name)\n",
				why: "An object's counterpart by its identifier may be one a declared rename takes from another object: the declarations carry R1_, another spelling of R1, into the R1 a rename takes R0 to and declare no drop of it, which the draft, carrying out the rename first, reads as dropped (the second kept case's step 3 refused)."
			},
			{
				file: "test/support/pg/migrate-gen/support.ts",
				original: "\t\tconst bc = counterpart(ac.name, b.schema.closed, relationFrom)\n",
				replacement: "\t\tconst bc = Arr.findFirst(b.schema.closed, (c) => c.name === ac.name)\n",
				why: "A roster is matched by its exact name rather than by the one identity the declarations give relations and fields: a roster spelt otherwise, one identifier the draft holds as one roster, is declared dropped, and the draft refuses the drop of what the schema keeps (the third kept case's step 3 refused)."
			},
			{
				file: "packages/engine/src/deploy/diff/diff.ts",
				original: "\t\t\t\tthis.sql(slotFile(slot).comments, [c])\n",
				replacement: '\t\t\t\tthis.sql("publish.comments", [c])\n',
				why: "Every comment of an object the migration creates goes to Publish's last transaction, which locks each such object again where its creating transaction held it already: a fresh install's publish holds every table, constraint, index, type and function the folder created, edullm's QTI install 7,403 objects where its views, grants and roles hold 2,840."
			}
		]
	}
)

/** Where the statement the server refuses stands among those a probed transaction stages. */
const refusedPlaces = [
	"its only statement",
	"the first of three",
	"the second of three",
	"the last of three"
] as const

type RefusedPlace = (typeof refusedPlaces)[number]

/** How many statements a case stages, and the index among them of the one the server refuses. */
const stagingOf = (place: RefusedPlace): { readonly staged: number; readonly refused: number } => {
	switch (place) {
		case "its only statement":
			return { staged: 1, refused: 0 }
		case "the first of three":
			return { staged: 3, refused: 0 }
		case "the second of three":
			return { staged: 3, refused: 1 }
		case "the last of three":
			return { staged: 3, refused: 2 }
	}
}

/** A statement the server refuses: a read of a relation no schema holds, 42P01. */
const absentRead = testSql(`SELECT 1 FROM "pg_catalog"."grizzle_absent_relation"`)

/**
 * A probed transaction's refusal stands at its statement among those the runner staged, as a migration session states
 * it (adapter/migrate/session.ts MigrationSession `transaction`), whatever probes ran between them: the runner reads the
 * stage of a refusal off it (apply.ts runFile), so the refusal the server made is the one a migration reports.
 */
export const aProbedRefusalStandsAtItsStatement = property.exhaust(
	finite((source): RefusedPlace => source.draw(element(refusedPlaces))),
	{
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: refusedPlaces satisfies ReadonlyArray<Reached<RefusedPlace>>,
		check:
			({ substrate }, c: Case<RefusedPlace>) =>
			(place) =>
				Effect.gen(function* () {
					c.note(place)
					const sub = yield* Substrate
					const tapped = yield* tappedSession({
						cluster: sub.cluster,
						database: sub.database,
						role: sub.owner.role,
						password: sub.owner.password
					})
					const ran: Array<ProbedTransaction> = []
					const m = probingSession(
						tapped.session,
						{ database: sub.database, roles: { kind: "stems" } },
						tapped.signIns,
						ran
					)
					const { staged, refused } = stagingOf(place)
					const failure = yield* failureOf(
						m.transaction(
							Array.from({ length: staged }, (_, index): StagedStatement => ({
								stage: { kind: "statement", index },
								statement: oneShotStatement(
									index === refused ? absentRead : testSql("SELECT 1"),
									[]
								)
							}))
						)
					)
					assertVariant(failure, "_tag", "BatchRefused", "the server refused a statement")
					assert.equal(
						failure.index,
						refused,
						`the refusal stands at statement ${refused} of the ${staged} staged`
					)
					assert.equal(
						failure.failure.sqlstate,
						sqlstates.undefinedTable,
						"the refusal is the read's"
					)
					assert.deepEqual(ran, [], "a refused transaction is recorded as holding nothing")
				}).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "specification",
			name: "a migration session's index of a refusal, its statement's among those staged"
		},
		box: "a refused statement alone, and first, between and last of three",
		kept: [],
		kills: [
			{
				file: "test/pg/migrate/lock-demand.fixtures.ts",
				original:
					"\t\t? Effect.fail(new BatchRefused({ index: (refused.index - 1) / 2, failure: refused.failure }))\n",
				replacement: "\t\t? Effect.fail(refused)\n",
				why: "A refusal stands at its statement among the batch's, each count probe between them counted: the runner reads the stage of its index 2k + 1, another statement's or none, and dies past the last."
			}
		]
	}
)
