import {
	Array as Arr,
	Cause,
	Effect,
	Option,
	pipe,
	Predicate,
	Redacted,
	Result,
	String as Str
} from "effect"
import { Digest, SecureRandom, WebCrypto } from "effect/crypto"
import { Base64 } from "effect/encoding"
import { roleTooLong } from "#adapter/admission/drift.ts"
import { readHost } from "#adapter/engine.ts"
import {
	ConnectsUnrevoked,
	type LoginRight,
	type MigrateError,
	SignInFailed,
	type SignInFault,
	SignInRefused,
	SignInTracked,
	SignInUnalterable,
	SignInUnconnected,
	SignInUnread,
	stopped
} from "#adapter/migrate/errors.ts"
import {
	apartRow,
	apartRows,
	decidingFailure,
	type MigrationSession
} from "#adapter/migrate/session.ts"
import type { LoginSignIn, SignIn } from "#adapter/types/config.ts"
import { type ApartAnswer, oneShotStatement } from "#adapter/wire/batch.ts"
import { booleanCell, type CatalogQuery } from "#adapter/wire/statement.ts"
import type { CompileError } from "#compiler/plan/common.ts"
import {
	C,
	emitCatalog,
	installationRoleOf,
	manifestStatements,
	roleInSpace
} from "#compiler/plan/migrate.ts"
import type { RoleSpace } from "#compiler/plan/migration.ts"
import type { DeploySnapshot } from "#compiler/plan/serve.ts"

/**
 * How `grizzle migrate` signs in the logins of the snapshots it applies (adapter/types/config.ts SignIn), from its
 * connection's `signIn`, so the cluster holds exactly the sign-in its configuration states and no consumer writes a
 * credential into SQL.
 *
 * - Before any file runs, after the survey: every login the targets' snapshots create (snapshotLogins, the decoder login
 *   among them) is given its sign-in by `signIn`, each parsed once (parseSignIn); a password's SCRAM-SHA-256 verifier is
 *   computed here, on the client (scramVerifier), at the server's own scram_iterations, under a fresh salt, so the
 *   password never leaves the process. One read of the survey's flight (signInFactsRead) states what the server holds: its scram_iterations, whether
 *   it has Amazon RDS's rds_iam, and whether pg_stat_statements tracks nested utility statements. A sign-in the
 *   configuration cannot give, an IAM login on a cluster without rds_iam, or a server whose pg_stat_statements would
 *   record a nested ALTER ROLE's text (track = all and track_utility on), is refused with nothing run.
 * - After every file committed, before the replication right and the drift check: one transaction on a copying session
 *   of its own (wire/session.ts connectCopying): a temporary table, `pg_temp.__sign_in`, ON COMMIT DROP, filled by COPY
 *   FROM STDIN with each password login's role and verifier, then one DO block (sql/catalog.ts signInBlock) that
 *   revokes CONNECT and TEMPORARY on the database from PUBLIC and sets every login's sign-in and grants it CONNECT on
 *   the database, each concealed, then COMMIT.
 *
 * Why the verifier travels as COPY data, from PostgreSQL 19's source: ALTER ROLE is a utility statement and takes no
 * parameter; a bound parameter of any statement is logged in full beside it under log_statement = all and every
 * duration or sample log (src/backend/tcop/postgres.c errdetail_params) unless log_parameter_max_length is 0, a
 * superuser's setting, and auto_explain logs a planned statement's parameters; pg_stat_statements keeps a top-level
 * ALTER ROLE's text verbatim (its PASSWORD is a String node, src/backend/parser/gram.y, which no jumble normalizes).
 * COPY data is no statement's text: nothing logs it, and pg_stat_statements records the COPY's text alone. The DO block
 * reads each verifier into a variable and EXECUTEs the ALTER ROLE it formats, a nested statement, which log_statement,
 * the duration logs and pg_stat_statements at track = top never record; its error's CONTEXT, which quotes the nested
 * text, is never emitted, since each login's statements are concealed (DoStatement `concealing`): an error is raised
 * again with its code and message alone, and log_min_error_statement logs the top-level DO's text, which holds no
 * verifier. The carrier is the transaction's: ON COMMIT DROP at its commit, and rolled back with it, CREATE included,
 * when it fails, its session ending with the scope.
 */

/**
 * The bytes of a SCRAM salt, PostgreSQL's own for every verifier it computes, which a client's verifier takes as its
 * libpq does.
 *
 * @limitKind published
 * @owner PostgreSQL 19 src/include/common/scram-common.h
 * @unit bytes
 * @scope the salt of one login's SCRAM-SHA-256 verifier, drawn fresh at each migrate
 * @constraint protocol constant
 * @source https://github.com/postgres/postgres/blob/REL_19_0/src/include/common/scram-common.h
 * @quote #define SCRAM_DEFAULT_SALT_LEN		16
 * @verified 2026-12-09
 */
const scramSaltBytes = 16

/** A login's sign-in parsed (parseSignIn): its password admitted, or none. */
type ParsedSignIn =
	| { readonly by: "password"; readonly password: Redacted.Redacted }
	| { readonly by: "iam" }
	| { readonly by: "peer" }

/** The code units of printable ASCII, U+0020 SPACE to U+007E TILDE, as one-unit texts compare. */
const printable = { least: " ", most: "~" } as const

/**
 * Whether `password` is printable ASCII (printable), and not empty: the alphabet over which SASLprep is the identity in
 * PostgreSQL's (src/common/saslprep.c, whose pure-ASCII input is returned as it is), libpq's and node-postgres's
 * (lib/crypto/sasl.js) alike, so every client derives the verifier's keys from the same bytes.
 */
const printableAscii = (password: string): boolean =>
	password !== "" &&
	Arr.every(Str.split("")(password), (unit) => unit >= printable.least && unit <= printable.most)

/**
 * What a login's `signIn` Effect yielded, read once at the boundary (core/host.ts readHost): a SignIn of one of its
 * three kinds, a password one holding a Redacted printable-ASCII text; anything else, a configuration written in
 * JavaScript passing it, refused.
 */
const parseSignIn = (value: SignIn): Result.Result<ParsedSignIn, SignInFault> => {
	const notSignIn: SignInFault = { kind: "notSignIn" }
	return readHost(notSignIn, (): Result.Result<ParsedSignIn, SignInFault> => {
		const passed: unknown = value
		if (!Predicate.isObject(passed) || !Predicate.hasProperty(passed, "kind")) {
			return Result.fail(notSignIn)
		}
		switch (passed.kind) {
			case "iam":
				return Result.succeed({ by: "iam" })
			case "peer":
				return Result.succeed({ by: "peer" })
			case "password": {
				const password: unknown = Predicate.hasProperty(passed, "password")
					? passed.password
					: undefined
				if (!Redacted.isRedacted(password)) {
					return Result.fail(notSignIn)
				}
				const text: unknown = Redacted.value(password)
				return typeof text === "string" && printableAscii(text)
					? Result.succeed({ by: "password", password: Redacted.make(text) })
					: Result.fail({ kind: "password" })
			}
			default:
				return Result.fail(notSignIn)
		}
	})
}

/** The bits of SHA-256's digest, SCRAM-SHA-256's key length (RFC 7677). */
const sha256Bits = Digest.sha256.outputLength * 8

/** A text's UTF-8 bytes. */
const utf8 = (text: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(text)

/**
 * The SCRAM-SHA-256 verifier of `password` at `iterations`, under a fresh salt, as PostgreSQL stores one (RFC 5802
 * section 3, RFC 7677; src/common/scram-common.c scram_build_secret): `SCRAM-SHA-256$<iterations>:<salt>$<StoredKey>:
 * <ServerKey>`, each Base64, where SaltedPassword is PBKDF2-HMAC-SHA-256 of the password, ClientKey and ServerKey its
 * HMACs of "Client Key" and "Server Key", and StoredKey the SHA-256 of ClientKey. It holds no password: a server checks a
 * client's proof by it, and the ClientKey a client signs in with is not derivable from it. Derived on the runtime's Web
 * Crypto (effect/crypto WebCrypto), off the event loop where the runtime allows; its inputs are valid by construction (a
 * nonempty password, a positive iteration count the server reads), so a refusal of Web Crypto's is a defect.
 */
const scramVerifier = (
	password: Redacted.Redacted,
	iterations: number
): Effect.Effect<Redacted.Redacted> =>
	Effect.gen(function* () {
		const { subtle } = yield* WebCrypto.WebCrypto
		/** One promise of Web Crypto's, its refusal a defect (see above). */
		const run = <A>(promise: () => Promise<A>): Effect.Effect<A> => Effect.promise(promise)
		const salt = Uint8Array.from(SecureRandom.randomBytesUnsafe(scramSaltBytes))
		const base = yield* run(() =>
			subtle.importKey("raw", password.pipe(Redacted.value, utf8), "PBKDF2", false, ["deriveBits"])
		)
		const salted = yield* run(() =>
			subtle.deriveBits(
				{ name: "PBKDF2", hash: Digest.sha256.name, salt, iterations },
				base,
				sha256Bits
			)
		)
		const hmac = yield* run(() =>
			subtle.importKey("raw", salted, { name: "HMAC", hash: Digest.sha256.name }, false, ["sign"])
		)
		const clientKey = yield* run(() => subtle.sign("HMAC", hmac, utf8("Client Key")))
		const storedKey = yield* run(() => subtle.digest(Digest.sha256.name, clientKey))
		const serverKey = yield* run(() => subtle.sign("HMAC", hmac, utf8("Server Key")))
		return Redacted.make(
			`SCRAM-SHA-256$${iterations}:${Base64.encode(salt)}$${Base64.encode(new Uint8Array(storedKey))}:${Base64.encode(new Uint8Array(serverKey))}`
		)
	})

/**
 * The logins `snapshot` creates, each by its PostgreSQL role under the role space `roles`, in manifest order: every
 * role its manifest's last CREATE ROLE of it makes LOGIN, as the drift check reads a role's login (deploy/admission/
 * roles.ts roleExpectation), its decoder login among them; or a login past PostgreSQL's longest identifier under the
 * space, as the drift check refuses it (admission/drift.ts roleTooLong).
 */
export const snapshotLogins = (
	snapshot: DeploySnapshot,
	roles: RoleSpace
): Result.Result<ReadonlyArray<string>, CompileError> =>
	Result.gen(function* () {
		const { statements } = manifestStatements(snapshot)
		const login = new Map<string, boolean>()
		for (const s of statements) {
			if (s.kind === "createRole") {
				login.set(s.name, s.login)
			}
		}
		const logins: Array<string> = []
		for (const [stem, logsIn] of login) {
			if (!logsIn) {
				continue
			}
			const role = roleInSpace(roles, stem)
			if (!role.ok) {
				return yield* Result.fail(roleTooLong("login", stem, role.error))
			}
			logins.push(role.value)
		}
		return logins
	})

/** What the server holds that a sign-in reads (signInFactsRead), and the logins it may not alter (unalterableRead). */
export interface SignInFacts {
	readonly iterations: number
	readonly rdsIam: boolean
	readonly tracksNested: boolean
	readonly unalterable: ReadonlyArray<UnalterableLogin>
}

/** A setting of pg_stat_statements as the session reads it, NULL where the library is not loaded. */
const statementsSetting = (name: string): C.CatalogExpr =>
	C.catalogCall("current_setting", [C.text(`pg_stat_statements.${name}`), C.bool(true)])

const rdsIamRole = C.from("pg_roles", "r")

/**
 * The server's scram_iterations, the iteration count of the verifiers it computes, a positive integer; whether it has
 * Amazon RDS's rds_iam; and whether its pg_stat_statements records nested utility statements' texts (track = all with
 * track_utility on), false where the session loads no pg_stat_statements.
 */
export const signInFactsRead: CatalogQuery<Omit<SignInFacts, "unalterable">> = {
	sql: emitCatalog(
		C.query(
			[
				C.catalogCall("current_setting", [C.text("scram_iterations")]),
				C.asText(
					C.exists(
						C.query(
							[C.bool(true)],
							[rdsIamRole.item],
							C.eq(rdsIamRole.col("rolname"), C.literal("rds_iam", "name"))
						)
					)
				),
				C.asText(
					C.coalesce([
						C.and([
							C.eq(statementsSetting("track"), C.text("all")),
							C.eq(statementsSetting("track_utility"), C.text("on"))
						]),
						C.bool(false)
					])
				)
			],
			[],
			undefined
		)
	),
	what: "a positive integer and two Booleans",
	row: ([iterations, rdsIam, tracks]) => {
		const count = iterations === undefined ? Number.NaN : Number(iterations)
		const hasRdsIam = booleanCell(rdsIam)
		const tracksNested = booleanCell(tracks)
		return Number.isSafeInteger(count) &&
			count >= 1 &&
			hasRdsIam !== undefined &&
			tracksNested !== undefined
			? { iterations: count, rdsIam: hasRdsIam, tracksNested }
			: undefined
	}
}

/** A standing login the migration identity may not alter, and the right it lacks (unalterableRead). */
export interface UnalterableLogin {
	readonly role: string
	readonly right: LoginRight
}

/** Every right a login may lack (LoginRight). */
const loginRights: ReadonlyArray<LoginRight> = ["superuser", "admin"]

const standing = C.from("pg_roles", "r")
const migrator = C.from("pg_roles", "m")

/** Whether the migration identity is a superuser, which alters every role. */
const migratorSuper: C.CatalogExpr = C.exists(
	C.query(
		[C.bool(true)],
		[migrator.item],
		C.and([C.eq(migrator.col("rolname"), C.currentUser), migrator.col("rolsuper")])
	)
)

/**
 * The logins among $1, the logins the targets' snapshots create (snapshotLogins), that stand and that the migration
 * identity may not alter, as PostgreSQL 19's ALTER ROLE ... PASSWORD requires of it (src/backend/commands/user.c
 * AlterRole): one holding SUPERUSER where the identity is no superuser, and one the identity holds no ADMIN OPTION on
 * (pg_has_role's `USAGE WITH ADMIN OPTION`, is_admin_of_role, true for a superuser), each with that right. A login
 * that does not stand yet is one a pending folder creates, which the identity then holds ADMIN on.
 */
export const unalterableRead: CatalogQuery<UnalterableLogin> = {
	sql: emitCatalog(
		C.query(
			[
				C.asText(standing.col("rolname")),
				C.caseWhen(
					[
						{
							when: C.and([standing.col("rolsuper"), C.not(migratorSuper)]),
							result: C.text("superuser")
						}
					],
					C.text("admin")
				)
			],
			[standing.item],
			C.and([
				C.any(C.asText(standing.col("rolname")), C.arrayParam(1, "text")),
				C.or([
					C.and([standing.col("rolsuper"), C.not(migratorSuper)]),
					C.not(
						C.catalogCall("pg_has_role", [
							C.currentUser,
							standing.col("oid"),
							C.text("USAGE WITH ADMIN OPTION")
						])
					)
				])
			])
		)
	),
	what: "a role name and a right",
	row: ([role, right]) => {
		const held = Arr.findFirst(loginRights, (r) => r === right)
		return role === undefined || Option.isNone(held) ? undefined : { role, right: held.value }
	}
}

/**
 * The roles that hold CONNECT on the database the session is in by a grant of their own, but its owner, who holds every
 * privilege on it: each login a sign-in granted it to (signInBlock), and any role granted it by hand.
 */
export const connectHoldersRead: CatalogQuery<string> = (() => {
	const d = C.from("pg_database", "d")
	const x = C.fromFunction(
		C.catalogCall("aclexplode", [d.col("datacl")]),
		"x",
		["grantor", "grantee", "privilege_type", "is_grantable"],
		true
	)
	return {
		sql: emitCatalog(
			C.query(
				[C.asText(C.catalogCall("pg_get_userbyid", [x.col("grantee")]))],
				[C.crossJoin(d.item, x.item)],
				C.and([
					C.eq(d.col("datname"), C.catalogCall("current_database", [])),
					C.not(C.eq(x.col("grantee"), C.literal(0n, "oid"))),
					C.not(C.eq(x.col("grantee"), d.col("datdba"))),
					C.eq(C.asText(x.col("privilege_type")), C.text("CONNECT"))
				])
			)
		),
		what: "a role name",
		row: ([role]) => role
	}
})()

/**
 * The roles among `holders` (connectHoldersRead) whose CONNECT a migrate that runs a folder revokes before its first
 * file: every role of the targets' installation (core/identity.ts installationRoleOf over their levels) that holds one,
 * since a folder may drop any login, and its DROP ROLE refuses a role the database depends on (2BP01). The sign-in after
 * the files grants each login of the targets its CONNECT again (signInBlock), and while the files run no Db call runs
 * (the fence), so no login is kept out of a database it serves.
 */
export const installationConnects = (
	session: MigrationSession,
	targets: ReadonlyArray<{ readonly snapshot: DeploySnapshot }>,
	holders: ReadonlyArray<string>
): ReadonlyArray<string> => {
	const roleOf = installationRoleOf(
		session.installation.roles,
		new Set(Arr.flatMap(targets, (t) => Arr.map(t.snapshot.levels, (l) => l.schema)))
	)
	return Arr.filter(holders, (role) => roleOf(role) !== undefined)
}

/**
 * Revokes the CONNECT of each of `roles` (installationConnects) in one transaction of the session, before any file runs;
 * nothing where there is none; a refusal is ConnectsUnrevoked, nothing of any folder run.
 */
export const revokeConnects = (
	session: MigrationSession,
	roles: ReadonlyArray<string>
): Effect.Effect<void, MigrateError> =>
	Arr.isReadonlyArrayNonEmpty(roles)
		? session
				.transaction([
					{
						stage: { kind: "connects" },
						statement: oneShotStatement(emitCatalog(C.connectsRevokedBlock(roles)), [])
					}
				])
				.pipe(
					Effect.asVoid,
					Effect.mapError((failure) =>
						stopped(new ConnectsUnrevoked({ roles, failure: decidingFailure(failure) }))
					)
				)
		: Effect.void

/** A login's sign-in, resolved before any file runs: its role, and how it signs in, a password by its verifier. */
type Resolved =
	| { readonly role: string; readonly by: "password"; readonly verifier: Redacted.Redacted }
	| { readonly role: string; readonly by: "iam" | "peer" }

/** Every login's sign-in, resolved (resolveSignIns), and whether the cluster has rds_iam. */
export interface ResolvedSignIns {
	readonly logins: ReadonlyArray<Resolved>
	readonly rdsIam: boolean
}

/**
 * The sign-in `signIn` gives `role`, parsed (parseSignIn): its Effect run once, a failure or a defect its refusal, its
 * cause Redacted, an interruption kept.
 */
const signInOf = (signIn: LoginSignIn, role: string): Effect.Effect<ParsedSignIn, MigrateError> =>
	Effect.suspend(() => signIn(role)).pipe(
		Effect.catchCause((cause) =>
			Cause.hasInterruptsOnly(cause)
				? Effect.interrupt
				: Effect.fail<SignInFault>({
						kind: "credential",
						cause: cause.pipe(Cause.squash, Redacted.make)
					})
		),
		Effect.flatMap((value) => Effect.fromResult(parseSignIn(value))),
		Effect.mapError((fault) => stopped(new SignInRefused({ role, fault })))
	)

/**
 * What the server holds that a sign-in reads, from its reads' answers in the survey (signInFactsRead, unalterableRead).
 */
export const signInFactsOf = (
	facts: ApartAnswer,
	unalterable: ApartAnswer
): Result.Result<SignInFacts, MigrateError> =>
	Result.gen(function* () {
		const server = yield* apartRow(signInFactsRead, facts)
		const logins = yield* apartRows(unalterableRead, unalterable)
		return { ...server, unalterable: logins }
	}).pipe(Result.mapError((failure) => stopped(new SignInUnread({ failure }))))

/**
 * Every login of `logins`, each once, given its sign-in by the session's `signIn` and resolved against what the server
 * holds (`facts`, the survey's read of signInFactsRead): a password's verifier computed, an IAM login refused where the
 * cluster has no rds_iam. A server whose pg_stat_statements records nested utility statements is refused first,
 * whatever the logins.
 */
export const resolveSignIns = Effect.fn("resolveSignIns")(function* (
	session: MigrationSession,
	logins: ReadonlyArray<string>,
	facts: SignInFacts
): Effect.fn.Return<ResolvedSignIns, MigrateError> {
	if (facts.tracksNested) {
		return yield* stopped(new SignInTracked())
	}
	const [unalterable] = facts.unalterable
	if (unalterable !== undefined) {
		return yield* stopped(new SignInUnalterable(unalterable))
	}
	const resolved = yield* Effect.forEach(Arr.dedupe(logins), (role) =>
		Effect.flatMap(
			signInOf(session.signIns.signIn, role),
			(parsed): Effect.Effect<Resolved, MigrateError> => {
				switch (parsed.by) {
					case "password":
						return Effect.map(scramVerifier(parsed.password, facts.iterations), (verifier) => ({
							role,
							by: "password",
							verifier
						}))
					case "iam":
						return facts.rdsIam
							? Effect.succeed({ role, by: "iam" })
							: stopped(new SignInRefused({ role, fault: { kind: "iamUnavailable" } }))
					case "peer":
						return Effect.succeed({ role, by: "peer" })
				}
			}
		)
	)
	return { logins: resolved, rdsIam: facts.rdsIam }
})

/**
 * A field of COPY's text format: backslash, tab, newline and carriage return escaped (PostgreSQL 19 doc/src/sgml/ref/
 * copy.sgml, "File Formats"). A role is an identifier and a verifier Base64 and `$:`, which hold none of them; the
 * escape keeps the encoding total all the same.
 */
const copyField = (text: string): string =>
	pipe(
		text,
		Str.replaceAll("\\", "\\\\"),
		Str.replaceAll("\t", "\\t"),
		Str.replaceAll("\n", "\\n"),
		Str.replaceAll("\r", "\\r")
	)

/** The COPY data of the carrier: each password login's role and verifier, a line each. */
const carrierData = (logins: ReadonlyArray<Resolved>): Uint8Array =>
	new TextEncoder().encode(
		Arr.join(
			Arr.flatMap(logins, (login) =>
				login.by === "password"
					? [`${copyField(login.role)}\t${login.verifier.pipe(Redacted.value, copyField)}\n`]
					: []
			),
			""
		)
	)

/**
 * Sets every resolved login's sign-in (see the header): one transaction on a copying session of its own, the carrier
 * made, filled by COPY, read by the sign-in block, which first closes the database to PUBLIC and grants each login its
 * CONNECT, dropped at COMMIT.
 */
export const applySignIns = Effect.fn("applySignIns")(function* (
	session: MigrationSession,
	resolved: ResolvedSignIns
): Effect.fn.Return<void, MigrateError> {
	const steps = Arr.map(resolved.logins, (login): C.SignInStep => ({
		role: login.role,
		by: login.by
	}))
	yield* Effect.scoped(
		session.signIns.copying.pipe(
			Effect.mapError((refusal) => stopped(new SignInUnconnected({ refusal }))),
			Effect.flatMap((copying) =>
				copying
					.transaction([
						{ kind: "statement", text: emitCatalog({ kind: "createSignInCarrier" }) },
						{
							kind: "copy",
							text: emitCatalog({ kind: "copySignIns" }),
							data: carrierData(resolved.logins)
						},
						{ kind: "statement", text: emitCatalog(C.signInBlock(steps, resolved.rdsIam)) }
					])
					.pipe(Effect.mapError((failure) => stopped(new SignInFailed({ failure }))))
			)
		)
	)
})
