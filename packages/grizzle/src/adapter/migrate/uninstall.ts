import { Array as Arr, Effect, Order, Result, type Scope } from "effect"
import { applyLock, lockTaken, refusalOf } from "#adapter/migrate/apply.ts"
import {
	ApplyBusy,
	LockUnread,
	type MigrateError,
	NamespaceUnread,
	stopped,
	UninstallRefused
} from "#adapter/migrate/errors.ts"
import { type MigrationTarget, targetSchema } from "#adapter/migrate/input.ts"
import {
	apartRow,
	apartRows,
	decidingFailure,
	type MigrationConnection,
	type MigrationSession,
	type MigrationStage,
	openMigrationSession
} from "#adapter/migrate/session.ts"
import { type BatchStatement, oneShotStatement, sentAnswer } from "#adapter/wire/batch.ts"
import type { CatalogQuery } from "#adapter/wire/statement.ts"
import type { UninstallStatement } from "#compiler/plan/catalog.ts"
import {
	C,
	costChosen,
	databaseLock,
	defect,
	emit,
	emitCatalog,
	emptyNameMap,
	type Identifier,
	identifierOf,
	identity,
	installationRoleOf,
	liveSlotOf,
	textArrayParam
} from "#compiler/plan/migrate.ts"
import type { InstallationRole } from "#compiler/plan/migration.ts"

/**
 * `grizzle roles` and `grizzle uninstall`: an installation's roles in the cluster, and its removal from its database
 * and the cluster.
 *
 * An installation is its database and its role space (MigrationConnection: `database`, `rolePrefix`), and the levels of
 * the committed installations a command takes (`targets`, cli/migrate.ts chosenInstallations), each level's PostgreSQL
 * schema claimed by exactly one of them. What it holds is read from those levels' schemas, its targets' snapshots', and
 * the catalogs:
 *
 * - in its database, each of its levels' PostgreSQL schemas, each level's schema of whole views, `__<level>_<digest>`
 *   (core/identity.ts identity.wholeSchema), and its roles' schemas, each its role's stem's name, those the database
 *   holds;
 * - in the cluster, every role its migrations create under its role space, read from pg_roles by the one reading of an
 *   installation's roles (core/identity.ts installationRoleOf): a login's or a role's of any snapshot it was ever at,
 *   `<level>__<conversion>`, its live source's decoder login and its function owner, each minted from a level's schema;
 * - each publication of the database that publishes a relation of its schemas, its live source's, whatever its name;
 * - each replication slot of the database its live sources' leaders name as they make it, by each decoder login's
 *   source and the database (pool/live.ts, core/identity.ts liveSlotOf).
 *
 * No other role, schema, publication or slot is read as the installation's, so another committed installation's,
 * whose levels are others, is never among them, and the extension's schema, which the installation was given, is never
 * one of them.
 *
 * `roles` lists the installation's roles, by name, in code point order. `uninstall` takes each target's apply lock
 * first, as `grizzle migrate` does for its whole apply, and reads the installation under them, so it never
 * interleaves with a migrate (ApplyBusy, uninstallOnSession). It drops all of it in one READ COMMITTED transaction (sql/catalog.ts UninstallStatement): its publications, its schemas CASCADE, with every row they hold,
 * then its roles, after the migration identity takes on their privileges, every session holding a temporary object of
 * one of them ends (a write's carrier: sql/ast.ts EndHolders), and DROP OWNED revokes what they hold in the database
 * and on its shared objects, under the database lock (sql/catalog.ts databaseLock), as every writer of a row the
 * database's installations share takes it; then, last, its slots. A slot's drop is the one drop no rollback undoes
 * (PostgreSQL 19 src/backend/replication/slot.c ReplicationSlotDropPtr removes its directory at once), so it runs
 * after every drop that can fail, and PostgreSQL's refusal of it while a leader streams from the slot (55006) rolls
 * back everything before it. PostgreSQL refuses DROP ROLE (2BP01) while anything of another database depends on a
 * role, its DETAIL naming that database: the transaction rolls back whole, nothing is dropped, and the refusal carries
 * PostgreSQL's message and detail (UninstallRefused), a 53200 the lock table exhausted (apply.ts refusalOf). The
 * sessions it ended stay ended, the one effect no rollback undoes: DROP OWNED and DROP ROLE need them ended first. Each
 * role is named by the name pg_roles read, so the role dropped is the role listed.
 */

/** An installation's namespace: its levels' PostgreSQL schemas, its targets'; and its connection. */
interface Namespace {
	readonly levels: ReadonlySet<Identifier<"schema">>
	readonly session: MigrationSession
}

/** A role of the installation, by its name in the cluster and what it is (installationRoleOf). */
interface HeldRole {
	readonly role: string
	readonly is: InstallationRole
}

/** What uninstall dropped: the installation's schemas in its database and its roles in the cluster, each by name. */
export interface UninstallReport {
	readonly schemas: ReadonlyArray<string>
	readonly roles: ReadonlyArray<string>
}

const clusterRoles = C.from("pg_roles", "r")

/** Every role of the cluster, by name. */
const roleNames: CatalogQuery<string> = {
	sql: emitCatalog(
		C.query([C.asText(clusterRoles.col("rolname"))], [clusterRoles.item], undefined)
	),
	what: "a role name",
	row: ([name]) => name
}

const namespaces = C.from("pg_namespace", "n")

/** The schemas of the database among the names $1. */
const schemasNamed: CatalogQuery<string> = {
	sql: emitCatalog(
		C.query(
			[C.asText(namespaces.col("nspname"))],
			[namespaces.item],
			C.any(C.asText(namespaces.col("nspname")), C.arrayParam(1, "text"))
		)
	),
	what: "a schema name",
	row: ([name]) => name
}

/** Every publication of the database that publishes a relation of the schemas $1, by name. */
const publicationsOf: CatalogQuery<string> = (() => {
	const p = C.from("pg_publication", "p")
	const r = C.from("pg_publication_rel", "pr")
	const c = C.from("pg_class", "c")
	const n = C.from("pg_namespace", "n")
	return {
		sql: emitCatalog(
			C.query(
				[C.asText(p.col("pubname"))],
				[
					C.inNamespace(
						C.join(
							C.join(p.item, r.item, C.eq(r.col("prpubid"), p.col("oid"))),
							c.item,
							C.eq(c.col("oid"), r.col("prrelid"))
						),
						n,
						c.col("relnamespace")
					)
				],
				C.any(C.asText(n.col("nspname")), C.arrayParam(1, "text"))
			)
		),
		what: "a publication name",
		row: ([name]) => name
	}
})()

/** The rows of `query`, read alone on the session, or the namespace unread. */
const readAlone = <Row>(
	session: MigrationSession,
	query: CatalogQuery<Row>,
	params: Parameters<typeof oneShotStatement>[1],
	what: NamespaceUnread["what"]
): Effect.Effect<ReadonlyArray<Row>, MigrateError> =>
	session.apart([oneShotStatement(query.sql, params)]).pipe(
		Effect.flatMap((answers) => Effect.fromResult(apartRows(query, sentAnswer(answers, 0)))),
		Effect.mapError((failure) => stopped(new NamespaceUnread({ what, failure })))
	)

/** The installation's roles among the cluster's roles `names` (see the header), each once, in code point order. */
const rolesHeld = (namespace: Namespace, names: ReadonlyArray<string>): ReadonlyArray<HeldRole> => {
	const roleOf = installationRoleOf(namespace.session.installation.roles, namespace.levels)
	const held = Arr.flatMap(Arr.dedupe(names), (role): ReadonlyArray<HeldRole> => {
		const is = roleOf(role)
		return is === undefined ? [] : [{ role, is }]
	})
	return Arr.sort(
		held,
		Order.mapInput(Order.String, (r: HeldRole) => r.role)
	)
}

/**
 * The roles among `names`, cluster roles by name, that are `targets`' installation's under the session's role space (see
 * the header), each once, in code point order: database.ts's reading of which of the roles no database depends on are
 * a dropped database's installations'.
 */
export const installationRolesAmong = (
	session: MigrationSession,
	targets: ReadonlyArray<MigrationTarget>,
	names: ReadonlyArray<string>
): ReadonlyArray<string> => Arr.map(rolesHeld(namespaceOf(session, targets), names), (r) => r.role)

/** A catalog statement as uninstall sends it, printed: every role in it named as pg_roles read it. */
const sent = (statement: UninstallStatement): BatchStatement =>
	oneShotStatement(emitCatalog(statement), [])

/** A statement of the SQL AST as uninstall sends it, printed. */
const emitted = (statement: Parameters<typeof emit>[0]): BatchStatement => {
	const printed = emit(statement, emptyNameMap, costChosen)
	if (!printed.ok) {
		defect(`uninstall's ${statement.kind} prints`)
	}
	return oneShotStatement(printed.value.text, [])
}

/**
 * The drop of each replication slot of the database named as one of `slots`, the slots of the installation's live
 * sources in it (liveSlotOf), where its leader made one: PostgreSQL refuses it while a leader streams from the slot
 * (55006).
 */
const droppedSlots = (slots: ReadonlyArray<string>): BatchStatement => {
	const s = C.from("pg_replication_slots", "s")
	return oneShotStatement(
		emitCatalog(
			C.query(
				[C.catalogCall("pg_drop_replication_slot", [s.col("slot_name")])],
				[s.item],
				C.and([
					C.eq(s.col("database"), C.catalogCall("current_database", [])),
					C.any(C.asText(s.col("slot_name")), C.arrayParam(1, "text"))
				])
			)
		),
		[textArrayParam(slots)]
	)
}

/** The stage of every statement of the uninstall's transaction (MigrationStage `uninstall`). */
const uninstallStage: MigrationStage = { kind: "uninstall" }

/**
 * The statements of the transaction that drops `publications`, `schemas` and `roles`, then the slots in `database` of
 * the live sources whose decoder logins are among `roles`, wherever their leaders made one, in order (sql/catalog.ts
 * UninstallStatement; the slots last, see the header); none for an installation that holds none.
 */
const uninstallStatements = (
	publications: ReadonlyArray<string>,
	schemas: ReadonlyArray<string>,
	roles: ReadonlyArray<HeldRole>,
	database: string
): ReadonlyArray<BatchStatement> => {
	const slots = Arr.flatMap(roles, (r) =>
		r.is.kind === "liveSource"
			? [liveSlotOf(identifierOf(identity.liveSource(r.is.level)), database)]
			: []
	)
	const names = Arr.map(roles, (r) => r.role)
	return [
		...Arr.map(publications, (name) => emitted({ kind: "dropPublication", name })),
		...(Arr.isReadonlyArrayNonEmpty(schemas) ? [sent({ kind: "dropSchemas", schemas })] : []),
		...(Arr.isReadonlyArrayNonEmpty(names)
			? [
					sent({ kind: "adoptRoles", roles: names }),
					emitted(databaseLock),
					sent({ kind: "endHolders", roles: names }),
					sent({ kind: "dropOwned", roles: names }),
					sent({ kind: "dropRoles", roles: names })
				]
			: []),
		...(Arr.isReadonlyArrayNonEmpty(slots) ? [droppedSlots(slots)] : [])
	]
}

/** The namespace of the session's installation over `targets`' snapshots' levels. */
const namespaceOf = (
	session: MigrationSession,
	targets: ReadonlyArray<MigrationTarget>
): Namespace => ({
	levels: new Set(Arr.flatMap(targets, (t) => Arr.map(t.snapshot.levels, (l) => l.schema))),
	session
})

/** `grizzle roles`: connects as the migration identity and lists the installation's roles in the cluster. */
export const installationRoles = Effect.fn("installationRoles")(function* (input: {
	readonly connection: MigrationConnection
	readonly targets: ReadonlyArray<MigrationTarget>
}): Effect.fn.Return<ReadonlyArray<string>, MigrateError, Scope.Scope> {
	const session = yield* openMigrationSession(input.connection)
	const names = yield* readAlone(session, roleNames, [], "roles")
	return Arr.map(rolesHeld(namespaceOf(session, input.targets), names), (r) => r.role)
}, Effect.scoped)

/**
 * `grizzle uninstall`: connects as the migration identity and drops the installation's schemas in its database and its
 * roles in the cluster in one transaction, which PostgreSQL's refusal rolls back whole (see the header), under every
 * target's apply lock (uninstallOnSession).
 */
export const uninstallTargets = Effect.fn("uninstallTargets")(function* (input: {
	readonly connection: MigrationConnection
	readonly targets: ReadonlyArray<MigrationTarget>
}): Effect.fn.Return<UninstallReport, MigrateError, Scope.Scope> {
	const session = yield* openMigrationSession(input.connection)
	return yield* uninstallOnSession(session, input.targets)
}, Effect.scoped)

/**
 * The uninstall of `targets`' installation on a session, under each target's apply lock (apply.ts ApplyLock), which
 * `grizzle migrate` holds for its whole apply, so an uninstall never interleaves with a migrate of the installation.
 * Its first step tries every lock, then reads the cluster's roles and the publications under them: a lock another
 * session holds refuses the uninstall (ApplyBusy) before anything is dropped, and each lock taken is released when the
 * scope ends, registered as soon as the step answered, as migrate's survey releases its own. Then it reads the schemas
 * the levels and the roles name, and the one transaction drops them all.
 */
export const uninstallOnSession = Effect.fn("uninstallOnSession")(function* (
	session: MigrationSession,
	targets: ReadonlyArray<MigrationTarget>
): Effect.fn.Return<UninstallReport, MigrateError, Scope.Scope> {
	const namespace = namespaceOf(session, targets)
	const locks = Arr.map(Arr.dedupe(Arr.map(targets, targetSchema)), (schema) => ({
		schema,
		lock: applyLock(schema)
	}))
	/** The reads after the locks, in this order, each answer at the locks' count plus its place here. */
	const reads: Arr.NonEmptyReadonlyArray<BatchStatement> = [
		oneShotStatement(roleNames.sql, []),
		oneShotStatement(publicationsOf.sql, [textArrayParam([...namespace.levels])])
	]
	const answers = yield* Effect.mapError(
		Effect.uninterruptibleMask((restore) =>
			Effect.tap(
				restore(
					session.apart(
						Arr.prependAll(
							reads,
							Arr.map(locks, (l) => oneShotStatement(l.lock.take.sql, []))
						)
					)
				),
				(read) => {
					const release = Arr.flatMap(locks, (l, i) =>
						lockTaken(l.lock, sentAnswer(read, i)) ? [oneShotStatement(l.lock.release, [])] : []
					)
					return Arr.isReadonlyArrayNonEmpty(release)
						? Effect.addFinalizer(() => Effect.ignore(session.apart(release)))
						: Effect.void
				}
			)
		),
		(failure) => stopped(new NamespaceUnread({ what: "roles", failure }))
	)
	for (const [i, { schema, lock }] of locks.entries()) {
		const taken = yield* apartRow(lock.take, sentAnswer(answers, i)).pipe(
			Result.mapError((failure) => stopped(new LockUnread({ schema, failure }))),
			Effect.fromResult
		)
		if (!taken) {
			return yield* stopped(new ApplyBusy({ schema }))
		}
	}
	/** The rows of the read at `at` among `reads`, or the namespace unread. */
	const readRows = <Row>(query: CatalogQuery<Row>, at: number, what: NamespaceUnread["what"]) =>
		apartRows(query, sentAnswer(answers, locks.length + at)).pipe(
			Result.mapError((failure) => stopped(new NamespaceUnread({ what, failure }))),
			Effect.fromResult
		)
	const names = yield* readRows(roleNames, 0, "roles")
	const publications = yield* readRows(publicationsOf, 1, "publications")
	const roles = rolesHeld(namespace, names)
	const published = Arr.dedupe(publications)
	const candidates = [
		...namespace.levels,
		...Arr.map([...namespace.levels], (level) => identifierOf(identity.wholeSchema(level))),
		...Arr.flatMap(roles, (r) => (r.is.kind === "stem" ? [r.is.stem] : []))
	]
	const schemas = yield* readAlone(session, schemasNamed, [textArrayParam(candidates)], "schemas")
	const statements = uninstallStatements(published, schemas, roles, session.installation.database)
	if (Arr.isReadonlyArrayNonEmpty(statements)) {
		yield* Effect.catch(
			session.transaction(
				Arr.map(statements, (statement) => ({ stage: uninstallStage, statement }))
			),
			(failure) =>
				Effect.flatMap(
					failure._tag === "BatchRefused"
						? refusalOf(session, failure.failure)
						: failure.pipe(decidingFailure, Effect.succeed),
					(refusal) => new UninstallRefused({ failure: refusal }).pipe(stopped, Effect.fail)
				)
		)
	}
	return { schemas: Arr.sort(schemas, Order.String), roles: Arr.map(roles, (r) => r.role) }
})
