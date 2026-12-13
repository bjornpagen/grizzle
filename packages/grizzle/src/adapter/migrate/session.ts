import { Array as Arr, Effect, Result, type Scope } from "effect"
import {
	type BatchFailure,
	type CatalogRowRefused,
	ConnectionLost,
	type ConnectRefusal,
	type DriverFailure,
	type InputTooLarge,
	type ServerError,
	type StatementTooLarge
} from "#adapter/errors/failures.ts"
import type { LoginSignIn } from "#adapter/types/config.ts"

import {
	ConnectRefused,
	type ConnectTarget,
	type MigrateError,
	type StatementFailure,
	stopped
} from "#adapter/migrate/errors.ts"

import {
	type Alongside,
	type ApartAnswer,
	type ApartFailure,
	type BatchOutcome,
	type BatchStatement,
	controlTexts,
	runAlongside,
	runApart,
	runTransaction,
	type SecondFlight,
	type Transaction,
	type Uncommitting,
	unbounded
} from "#adapter/wire/batch.ts"

import type { MigrationConnection, ParsedTransport } from "#adapter/connection/config.ts"
import {
	type CopyingSession,
	connectCopying,
	connectSession,
	type Session
} from "#adapter/wire/session.ts"
import { type CatalogQuery, catalogRow, catalogRows } from "#adapter/wire/statement.ts"
import { servedSession } from "#compiler/plan/migrate.ts"
import type { InstallationNames } from "#compiler/plan/migration.ts"

/** The control texts every migration session sends, generate's own (servedSession), measured once. */
const migrationControls = controlTexts(servedSession)

/**
 * The migration identity's session.
 *
 * `grizzle migrate` runs as the migration identity, which owns the schema. It is no login of the application: it has
 * none of the logins' fixed defaults and enters no role, so it does not go through the pool. It opens one session over
 * the connection's driver and transport, with the adapter's verify-full TLS and per-attempt password over the network
 * or the operating-system account over a Unix socket, waiting for the
 * server's own answer with no connect timeout (../wire/session.ts), holds it for the whole apply, and sends every step itself. A step is a list of
 * statements sent together, in one flight (../wire/batch.ts): every statement of it is written before any answer is
 * read, so no statement of a step can wait on another's answer, and the session sends nothing else. A step is
 * statements apart, each its own implicit transaction (`apart`); statements apart in front of one transaction that
 * commits nothing, the drift check's, which is two steps, the second made of the first's answers (`alongside`); or a
 * transactional file's transaction, its statements and ledger rows ending with COMMIT (`transaction`). Statements are unnamed: a migration statement runs once. Nothing sets statement_timeout or
 * lock_timeout; an interruption cancels the flight in flight until the server has stopped it (../wire/batch.ts abandon),
 * so an open transaction has rolled back once it ends, and the session is never used again. A step longer than one write carries is refused before any byte of it is written, as
 * InputTooLarge (../wire/batch.ts send): nothing of it ran.
 */
export interface MigrationSession {
	/**
	 * What the session's installation names a statement's variables (compiler/deploy/render/variables.ts): the database it is
	 * connected to and the role space of its connection.
	 */
	readonly installation: InstallationNames
	/**
	 * One step of statements apart, each its own implicit transaction: each answers its outcome or the server's refusal
	 * of it, in order.
	 */
	readonly apart: (
		statements: Arr.NonEmptyReadonlyArray<BatchStatement>
	) => Effect.Effect<ReadonlyArray<ApartAnswer>, ApartFailure>
	/**
	 * Statements apart in front of one transaction that commits nothing, over two flights (batch.ts runAlongside): the
	 * statements apart and the transaction's `first`, then the statements `then` makes of their answers and the
	 * transaction's end; the answers of all of them.
	 */
	readonly alongside: <A, E>(
		apart: ReadonlyArray<BatchStatement>,
		first: ReadonlyArray<BatchStatement>,
		then: (
			apart: ReadonlyArray<ApartAnswer>,
			first: ReadonlyArray<BatchOutcome>
		) => Result.Result<SecondFlight<A>, E>,
		transaction: Uncommitting
	) => Effect.Effect<
		Alongside<A, E>,
		ConnectionLost | DriverFailure | InputTooLarge | StatementTooLarge
	>
	/**
	 * One step of statements in one transaction that ends with COMMIT, each at its stage: a transactional file with its
	 * ledger rows, a ledger record alone, the drift proofs, or an uninstall's drops. A failure's index is the index of
	 * the statement among `statements`.
	 */
	readonly transaction: (
		statements: ReadonlyArray<StagedStatement>
	) => Effect.Effect<void, BatchFailure | InputTooLarge | StatementTooLarge>
	/** How the installation's logins sign in, and the session their sign-in is set on (InstallationSignIns). */
	readonly signIns: InstallationSignIns
}

/**
 * How the installation's logins sign in: the connection's `signIn`, and a copying session of the migration identity's
 * own, opened for the scope, the one that sets them (sign-in.ts applySignIns), since the COPY that carries a
 * verifier cannot run on a pipelined session (wire/session.ts connectCopying).
 */
export interface InstallationSignIns {
	readonly signIn: LoginSignIn
	readonly copying: Effect.Effect<CopyingSession, ConnectRefusal, Scope.Scope>
}

/**
 * What a statement of a migration's transaction is, as the runner that builds it states it (apply.ts runFile,
 * recordAlone and recordProofs, uninstall.ts): what the server's refusal of it is, and what any reader of the
 * transaction reads it by, never its text.
 * - `advice`: the plan advice the file's statements run under (LedgerStatements `advise`), the record's set first and
 *   set again around a reviewer's statement;
 * - `lock`: the ledger's lock (LedgerStatements `exclusive`), a refusal the ledger left unlocked;
 * - `bracket`: a data step's bracket's own statements around a run of a person's statements, every guard of its folder's
 *   levels dropped before them and created again after them, each capture swapped for its twin and back
 *   (physical/ddl/immutable.ts dataStepBracket `before` and `after`), a refusal the bracket's;
 * - `statement`: the file's statement at `index`, which its laws can break;
 * - `laws`: the bracket's checks after a run of a person's statements, its deferred laws made immediate and its
 *   re-checks (physical/ddl/immutable.ts dataStepBracket `checks`), a refusal the file's laws' as its COMMIT's is;
 * - `record`: a row of the ledger, `row` the one it writes: its folder's, its file's, its head, or its folder's as the
 *   file enters (LedgerStatements `recordFolder`, `recordFile`, `recordHead`, `enterFile`);
 * - `proofs`: the drift check's proofs, cleared and recorded again (ProofStatements);
 * - `uninstall`: a statement of `grizzle uninstall`'s one transaction;
 * - `orphans`: the drop of an installation's roles nothing depends on (orphans.ts), after its database's drop or before
 *   the first file of an installation the database holds no ledger of.
 */
export type MigrationStage =
	| FileStage
	| { readonly kind: "proofs" }
	| { readonly kind: "uninstall" }
	| { readonly kind: "orphans" }

/**
 * Where a statement of a file's transaction stands (apply.ts runFile): every stage of MigrationStage but the drift
 * check's proofs and the uninstall's, which no file's transaction holds.
 */
export type FileStage =
	| { readonly kind: "advice" | "lock" | "bracket" | "laws" }
	| { readonly kind: "statement"; readonly index: number }
	| { readonly kind: "record"; readonly row: "folder" | "file" | "run" | "head" | "entry" }

/** The stage of the drift check's proofs, cleared and recorded again (MigrationStage `proofs`). */
export const proofsStage: MigrationStage = { kind: "proofs" }

/** A statement of a migration's transaction at its stage (MigrationStage). */
export interface StagedStatement {
	readonly stage: MigrationStage
	readonly statement: BatchStatement
}

/** The rows of a statement apart, each parsed by its query: its refusal, or a row the query refuses, fails. */
export const apartRows = <Row>(
	query: CatalogQuery<Row>,
	answer: ApartAnswer
): Result.Result<ReadonlyArray<Row>, ServerError | CatalogRowRefused> =>
	Result.flatMap(answer, (outcome) => catalogRows(query, outcome.rows))

/** The one row of a statement apart that answers exactly one, parsed by its query. */
export const apartRow = <Row>(
	query: CatalogQuery<Row>,
	answer: ApartAnswer
): Result.Result<Row, ServerError | CatalogRowRefused> =>
	Result.flatMap(answer, (outcome) => catalogRow(query, outcome.rows))

/**
 * A transaction's failure as one statement's: the server's refusal of the statement or COMMIT that decided it, of its
 * BEGIN or of its ROLLBACK, the session's failure, a COMMIT whose answer never came (CommitLost, which may have committed), or a transaction longer
 * than one write carries, refused unwritten.
 */
export const decidingFailure = (
	failure: BatchFailure | InputTooLarge | StatementTooLarge
): StatementFailure => {
	switch (failure._tag) {
		case "BatchRefused":
		case "CommitRefused":
			return failure.failure
		case "BeginRefused":
		case "RollbackRefused":
		case "CommitLost":
		case "ConnectionLost":
		case "DriverFailure":
		case "UnreadableAnswer":
		case "InputTooLarge":
		case "StatementTooLarge":
			return failure
	}
}

/**
 * A transactional file's transaction: READ COMMITTED, as every write grizzle runs, under the ledger's ACCESS EXCLUSIVE
 * lock its migration holds, which no Db transaction runs beside (deploy/ledger/ledger.ts fence).
 */
const fileTransaction: Transaction = {
	access: "readWrite",
	snapshot: "statement",
	end: "COMMIT"
}

/** The migration identity's view of a session it holds for the scope, connected into `installation`'s database. */
export const migrationSession = (
	session: Session,
	installation: InstallationNames,
	signIns: InstallationSignIns
): MigrationSession => ({
	installation,
	signIns,
	apart: (statements) => runApart(session, statements, unbounded),
	alongside: (apart, first, then, transaction) =>
		runAlongside(session, apart, first, then, transaction),
	transaction: (statements) =>
		Effect.asVoid(
			runTransaction(
				session,
				Arr.map(statements, (s) => s.statement),
				fileTransaction
			)
		)
})

export type { MigrationConnection } from "#adapter/connection/config.ts"

/** What a migration connection's installation names a statement's variables: its database, and its role space. */
export const connectionInstallation = (connection: MigrationConnection): InstallationNames => ({
	database: connection.database,
	roles: connection.roles
})

/** The server a parsed transport reaches for, as a refusal names it (errors.ts ConnectTarget). */
const targetOf = (transport: ParsedTransport): ConnectTarget => {
	switch (transport.kind) {
		case "directTls":
			return { kind: "directTls", host: transport.host, port: transport.port }
		case "unixSocket":
			return { kind: "unixSocket", directory: transport.directory, port: transport.port }
		case "webSocket":
			return { kind: "webSocket", url: transport.url }
	}
}

/**
 * Opens the migration identity's session, closed with the scope. A connection failure is a MigrateError whose reason,
 * ConnectRefused, carries the connection attempt's refusal (failures.ts ConnectRefusal), whose message states that
 * class, never the password.
 */
export const openMigrationSession = (
	spec: MigrationConnection
): Effect.Effect<MigrationSession, MigrateError<ConnectRefused>, Scope.Scope> =>
	Effect.map(connectMigration(spec), (session) =>
		migrationSession(session, connectionInstallation(spec), connectionSignIns(spec))
	)

/**
 * The migration identity's wire session, closed with the scope: what a migration's session (openMigrationSession) and a
 * load's (adapter/load/run.ts openLoad) run on. A connection failure is a MigrateError whose reason, ConnectRefused,
 * carries the connection attempt's refusal.
 */
export const connectMigration = (
	spec: MigrationConnection
): Effect.Effect<Session, MigrateError<ConnectRefused>, Scope.Scope> =>
	Effect.mapError(connectSession({ ...spec, controls: migrationControls }), (refusal) =>
		stopped(
			new ConnectRefused({
				role: spec.role,
				target: targetOf(spec.transport),
				refusal
			})
		)
	)

/** The sign-ins of a migration connection's installation: its `signIn`, and a copying session over it. */
export const connectionSignIns = (spec: MigrationConnection): InstallationSignIns => ({
	signIn: spec.signIn,
	copying: connectCopying({ ...spec, controls: migrationControls })
})
