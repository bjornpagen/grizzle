/**
 * A migration that drops a login leaves every login it keeps able to connect at every point of its run, a run stopped
 * mid-folder included: no statement but a dropped login's own drop revokes a login's grants on the database
 * (deploy/diff/diff.ts dropRole, sql/ast.ts DatabaseGrants), in the transaction of its DROP ROLE, so the dropped
 * login connects exactly until that transaction commits; and the drop revokes every grant the sign-in gave it, CONNECT
 * and TEMPORARY (sql/catalog.ts loginDatabaseGrants), so its DROP ROLE finds no grant of it standing.
 *
 * A case installs a version whose logins `kept` and `gone` each hold a role of its own, then drafts the version that holds
 * `kept` alone, declaring the drop of `gone` (`--drop @gone`), whose folder drops it. It walks every statement boundary of the folder's files, in order (before a
 * file, after each of its statements, after it): at each, it applies the folder with a statement injected there
 * (test/support/pg/migrate/stops.ts), stopped as the case says. Interrupted, the statement waits on a lock a holder
 * holds; while the apply waits there, mid-transaction or between files, each login tries a new connection, and again
 * once the interruption has ended. Failed, the statement fails, and each login tries a new connection after. Each stop
 * leaves the files before its point recorded, so the walk's next stop resumes the folder there. Then the folder is
 * applied unstopped, and each login tries a new connection once more.
 *
 * Oracle: the specification, read off PostgreSQL's own sign-in: `kept` connects at every try; `gone` connects exactly
 * while its role stands (pg_roles), and the unstopped apply leaves it dropped.
 *
 * Box, exhausted: each stop (kept-logins.dictionary.ts) at every boundary of the folder. Features: each.
 */

import { indices } from "@bjornpagen/grizzle-text/base/array"
import { ChunkView } from "@bjornpagen/grizzle-text/chunks"
import { assert } from "@bjornpagen/testing/assert"
import { word } from "@bjornpagen/testing/dictionary"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import type { FolderTexts } from "#adapter/migrate/input.ts"
import { splitStatements } from "#compiler/deploy/render/markers.ts"
import { int4 } from "#compiler/public/fields.ts"
import { login, relation, role, schema } from "#compiler/public/schema.ts"
import { stops } from "#test/pg/migrate/kept-logins.dictionary.ts"
import type { Version } from "#test/support/install-migrate.ts"
import { parsedName } from "#test/support/kernel/naming.ts"
import { applyNext, draftNext, installFirst } from "#test/support/pg/closed/codes.fixtures.ts"
import {
	failingStatement,
	interruptedApply,
	type Point,
	stoppedFolder,
	waitingStatement
} from "#test/support/pg/migrate/stops.ts"
import {
	apply,
	noFurther,
	openMigrator,
	refusal,
	type TextTarget
} from "#test/support/pg/migrate/support.ts"
import type { Credentials } from "#test/support/substrate/session.ts"
import {
	ownerSession,
	roleSession,
	Substrate,
	baseSubstrate
} from "#test/support/substrate/substrate.ts"

/** How the migration is stopped at each boundary (kept-logins.dictionary.ts). */
type Stop = (typeof stops)[number]

const Note = relation("Note", { id: int4 }, ["id"])

/** The version under `name` whose logins are `kept`, and `gone` where it holds it, each holding a reader of Note of its own. */
const versionOf = (name: string, holdsGone: boolean) => {
	const base = schema(name, [Note], [])
	const reader = role(base, "reader", { Note }, { writes: {}, contexts: [], scope: {} })
	const leaver = role(base, "leaver", { Note }, { writes: {}, contexts: [], scope: {} })
	const kept = login(base, "kept", [reader], {
		connections: 1000,
		sla: { millis: 600_000 },
		workload: []
	})
	const gone = login(base, "gone", [leaver], {
		connections: 1000,
		sla: { millis: 600_000 },
		workload: []
	})
	return {
		version: { schema: base, logins: holdsGone ? [kept, gone] : [kept] } satisfies Version,
		kept,
		gone
	}
}

/**
 * Every statement boundary of `folder`'s files, in order: before each file, after each of its statements but its last
 * (the runner's own split, render/markers.ts splitStatements), and after it. A stop at a boundary of a transactional file
 * rolls the file back; one of a no-transaction file leaves the statements before it committed.
 */
const boundariesOf = (folder: FolderTexts): ReadonlyArray<Point> =>
	Arr.flatMap(folder.files, (f, i): ReadonlyArray<Point> => {
		const ordinal = i + 1
		const within = Arr.map(
			indices(splitStatements(new ChunkView(f.text)).length - 1),
			(k): Point => ({ at: "within", ordinal, statement: k + 1 })
		)
		return [{ at: "before", ordinal }, ...within, { at: "after", ordinal }]
	})

/** A login keeps connecting at every point of a migration that drops another login, a stopped run included. */
export const aLoginTheTargetKeepsConnectsAtEveryPointOfAMigrationThatDropsAnotherLoginAStoppedRunIncluded =
	property.exhaust(finite(word(stops)), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: stops satisfies ReadonlyArray<Reached<Stop>>,
		check:
			({ substrate }, c: Case<Stop>) =>
			(stop) =>
				Effect.gen(function* () {
					c.note(stop)
					const { m, first } = yield* installFirst("kept_logins", (name) => versionOf(name, true))
					const s = yield* Substrate
					const kept = m.as(first.kept)
					const gone = m.as(first.gone)
					const dropping = yield* draftNext(
						m,
						m.snapshot,
						versionOf(m.declared, false).version,
						m.folders.length + 1,
						{ writes: [], renames: [], drops: [{ kind: "login", login: parsedName("gone") }] }
					)
					const target: TextTarget = {
						snapshot: dropping.snapshot,
						folders: [...m.folders, dropping.folder]
					}
					/** Whether `credentials` opens a new connection to the database and runs a statement there. */
					const connects = (credentials: Credentials) =>
						s.session(roleSession(credentials)).pipe(
							Effect.flatMap((session) => session.values("SELECT 1", [])),
							Effect.scoped,
							Effect.result,
							Effect.map((r) => r._tag === "Success")
						)
					/** Each login tries a new connection at `where`: kept connects, gone exactly while its role stands. */
					const held = (where: string) =>
						Effect.gen(function* () {
							const keptConnects = yield* connects(kept)
							assert.ok(keptConnects, `${kept.role} connects ${where}`)
							const stands = yield* s.roleExists(gone.role)
							const goneConnects = yield* connects(gone)
							assert.equal(
								goneConnects,
								stands,
								`${gone.role}, ${stands ? "standing" : "dropped"}, connects exactly while it stands ${where}`
							)
						})
					const holder = yield* s.session({ ...ownerSession(), label: "kept-logins lock holder" })
					const migrator = yield* openMigrator(s, m.ambientOwner.credentials)
					for (const point of boundariesOf(dropping.folder)) {
						const where = `at ${point.at} ${point.ordinal}${point.at === "within" ? `.${point.statement}` : ""}`
						const stopped = stoppedFolder(
							dropping.folder,
							point,
							stop === "interrupted" ? waitingStatement : failingStatement
						)
						const stopping: TextTarget = {
							...target,
							folders: [...m.folders, stopped.folder]
						}
						if (stop === "interrupted") {
							yield* interruptedApply(
								holder,
								m.ambientOwner.credentials,
								m.schema,
								stopping,
								held(`while the apply waits ${where}`)
							)
						} else {
							const e = yield* refusal(apply(migrator, stopping, noFurther))
							assert.ok(
								e.server.by === "server" && e.server.error.sqlstate === "22012",
								`refused by the failing statement ${where}: ${e.message}`
							)
						}
						yield* held(`after the apply stopped ${where}`)
					}
					const applied = yield* Effect.result(applyNext(m, [dropping]))
					assert.ok(
						applied._tag === "Success",
						`the unstopped apply drops ${gone.role}: ${applied._tag === "Failure" ? applied.failure.message : ""}`
					)
					const goneStands = yield* s.roleExists(gone.role)
					assert.equal(goneStands, false, `${gone.role} is dropped`)
					yield* held("after the unstopped apply")
				}).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "specification",
			name: "PostgreSQL's sign-in: the kept login connects at every point, the dropped one exactly while its role stands"
		},
		box: "each stop, interrupted or failed, at every statement boundary of the folder that drops a login",
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/migrate/apply.ts",
				original: "\tconst reports: Array<SchemaApplyReport> = []\n",
				replacement:
					"\tyield* Effect.orDie(session.apart([oneShotStatement(\"DO $$ DECLARE r text; BEGIN FOR r IN SELECT x.grantee::regrole::text FROM pg_catalog.pg_database AS d, pg_catalog.aclexplode(d.datacl) AS x WHERE d.datname = pg_catalog.current_database() AND x.privilege_type = 'CONNECT' AND x.grantee NOT IN (0, d.datdba, SESSION_USER::regrole, CURRENT_USER::regrole) LOOP EXECUTE pg_catalog.format('REVOKE CONNECT ON DATABASE %I FROM %s', pg_catalog.current_database(), r); END LOOP; END $$\", [])]))\n\tconst reports: Array<SchemaApplyReport> = []\n",
				why: "Migrate revokes every login's CONNECT before the files, as 7040962c did, and the sign-in after them grants it back: while the files run, and after a run stopped mid-folder, the kept login cannot connect."
			},
			{
				file: "packages/engine/src/deploy/diff/diff.ts",
				original: '\t\t\t\t\tv.create.attributes.kind === "login" ? loginDatabaseGrants : []\n',
				replacement: '\t\t\t\t\tv.create.attributes.kind === "login" ? (["CONNECT"] as const) : []\n',
				why: "A dropped login's drop revokes its CONNECT alone, as 3efc649f left it, and its TEMPORARY, which the sign-in grants every login, stands: its DROP ROLE is refused (2BP01) and the migration rolls back."
			}
		]
	})
