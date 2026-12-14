import * as Result from "effect/Result"
import { toResult } from "#adapter/engine.ts"
import type {
	DecoderLogin,
	DecoderOf,
	LoginNamed,
	ServedDecoder,
	ServedLogin,
	ServedLoginConstructor,
	ServedClock,
	ServedRole,
	ServedRoles
} from "#adapter/types/layer.ts"
import {
	type AnyLogin,
	type AnyRole,
	type InstallationKey,
	malformedDescription
} from "#compiler/plan/common.ts"
import {
	builtMark,
	CompileError,
	parseRolePrefix,
	roleInSpace,
	type RolePrefix,
	type RolePrefixFault,
	type RoleSpace,
	SourceLoc,
	servedFile,
	worldStemOf,
	trusted
} from "#compiler/plan/runtime.ts"
import type { ServedFile, ServedLive } from "#compiler/plan/serve.ts"

/**
 * A login's served workload, as an application holds it, and the tokens of its roles.
 *
 * `grizzle generate` writes each login's workload as `migrations/<schema>/served/<login>.json`, and beside it the
 * login's served module, `served/<login>.ts`, which imports the configuration's type (`import type`, so no schema module
 * is evaluated) and the file through its loader, `served/<login>.json.mjs`, whose declaration `served/<login>.json.d.mts`
 * TypeScript reads in its place (cli/generate.ts servedModuleText), so no program parses the file's JSON,
 * and builds the login from it (servedLogin): the application imports the module, `import Web from
 * "./migrations/blog/served/web.ts"`, never the file. The login's type is the configuration's login of the module's
 * name, looked up, never asserted; the name is the one the layer checks the file against when it is built
 * (ServedLoginRefused). grizzle trusts its own file and module: `grizzle check` holds every committed file and module to
 * the compile of the snapshot it was written under, and every Db's prologue guards the database with the file's
 * fingerprint. An application's test compiles one in process, typed by the login it was given (public/compile.ts
 * compileServed).
 *
 * The login is built from the file once, through the one reader of a served file's JSON value (served/json.ts
 * servedFile), which rebuilds every value JSON cannot hold and takes every other member as it is: no code reads the
 * file's JSON form but that reader. A value that reader refuses, one no `grizzle generate` wrote or one of another
 * format, is thrown as its CompileError (MalformedArtifact, ArtifactFormat), as every public builder throws its refusal.
 * The login holds the file read, whose roles' names are each a token Db.open takes, whose login's PostgreSQL role names its credential (roleNameOf), and whose live source names
 * the installation's decoder login; DbLayer.make loads the rest from it, once, when the layer is built.
 */

/** The token of the role `role` of the served login `login` over the base `base`, of a file of the clock `clock`. */
const servedRole = <R, P, C extends ServedClock>(
	base: string,
	login: string,
	role: string,
	clock: C
): ServedRole<R, P, C> =>
	Object.freeze({ ...builtMark, kind: "servedRole", base, login, role, clock })

/** The decoder of a served login that serves no read. */
const noDecoder: ServedDecoder = Object.freeze({ kind: "none" })

/**
 * The decoder login the file of the served login `login`, generated for the installation of key `key`, names: its live
 * source's stem, none where it holds none. It is
 * the decoder L's type proves (DecoderOf) through the one door, trusted: the file is L's, `grizzle check` holds it to
 * L's compile, and that compile gives the file a live source exactly where a member of L serves a read, which is what
 * L's type decides.
 */
const decoderOf = <L>(login: string, key: InstallationKey, live: ServedLive): DecoderOf<L> =>
	trusted<DecoderOf<L>>(servedDecoder(login, key, live))

/**
 * The record of tokens served builds, one under each of the file's role names, as L's roles (ServedRoles<L>, a mapped
 * type over them) through the one door, trusted: L has no runtime value, and a record built key by key is beyond what
 * TypeScript checks against a mapped type. The file is L's: the layer refuses one of another login
 * (ServedLoginRefused), `grizzle check` holds it to L's compile, and its reader refuses one whose roles repeat a name
 * (served/json.ts servedFile), so each of its roles is one token.
 */
const rolesOf = <L, C extends ServedClock>(
	tokens: Readonly<Record<string, ServedRole<unknown, unknown, C>>>
): ServedRoles<L, C> => trusted<ServedRoles<L, C>>(tokens)

/** The decoder login a served file's live source names, of the installation of key `key`: none where it holds none. */
const servedDecoder = (login: string, key: InstallationKey, live: ServedLive): ServedDecoder => {
	switch (live.kind) {
		case "none":
			return noDecoder
		case "source":
			return Object.freeze({ ...builtMark, kind: "decoderLogin", login, key, stem: live.stem })
	}
}

/**
 * What a layer reads of a served login served built (servedLoginRead): its name, its base's, the clock its file is
 * compiled for and its file, as served read them.
 */
export interface ServedLoginRead {
	readonly name: string
	readonly base: string
	readonly clock: ServedClock
	readonly file: ServedFile
}

/**
 * Each ServedLogin served built, by the handle it returned: the registry a value handed a layer as a served login is
 * read by (servedLoginRead), so a value no served call built, a copy of one or a forgery whose file is any value, is none.
 */
const servedLoginReads = new WeakMap<object, ServedLoginRead>()

/**
 * The served login `value` is, as served built it: what a layer reads of a served login it is handed, none where served
 * built no such handle. A JavaScript caller may pass any value, and nothing of it is read: the handle is looked up.
 */
export const servedLoginRead = (value: unknown): ServedLoginRead | undefined =>
	typeof value === "object" && value !== null ? servedLoginReads.get(value) : undefined

/**
 * The served login L of the file `file`, under L's name `name`, compiled for the clock `clock`, or the CompileError the
 * file's one reader (served/json.ts servedFile) refuses it with (MalformedArtifact, ArtifactFormat): the one builder of
 * a ServedLogin, whose L its caller states, which a served module (servedLogin) looks up by name in its
 * configuration's type, of the transaction's clock, and compileServed and compileServedMoved read off the login they
 * compiled, each of the clock it compiled for, registered by its handle (servedLoginRead). No barrel exports it.
 */
export const served = <L extends AnyLogin, C extends ServedClock>(
	file: unknown,
	name: string,
	clock: C
): Result.Result<ServedLogin<L, C>, CompileError> =>
	Result.map(toResult(servedFile(file)), (read) => servedOf<L, C>(read, name, clock))

/**
 * The served login L of the served file `read`, under L's name `name`, of the clock `clock`, registered by its handle
 * (servedLoginRead).
 */
const servedOf = <L extends AnyLogin, C extends ServedClock>(
	read: ServedFile,
	name: string,
	clock: C
): ServedLogin<L, C> => {
	const tokens: Record<string, ServedRole<unknown, unknown, C>> = {}
	for (const role of read.roles) {
		tokens[role.name] = servedRole(read.base, name, role.name, clock)
	}
	const login: ServedLogin<L, C> = Object.freeze({
		...builtMark,
		kind: "servedLogin",
		name,
		base: read.base,
		clock,
		roles: rolesOf<L, C>(Object.freeze(tokens)),
		decoder: decoderOf<L>(name, read.key, read.live),
		file: read
	})
	servedLoginReads.set(login, { name, base: read.base, clock, file: read })
	return login
}

/**
 * servedLogin<C, N>(file, name): the login the configuration C lists under the name N, served from its committed file,
 * `migrations/<schema>/served/<login>.json`, or the CompileError the file is refused with (MalformedArtifact,
 * ArtifactFormat), a value no `grizzle generate` of this grizzle wrote: the call a login's generated served module makes
 * (`served/<login>.ts`, which throws its refusal as it is imported, its file grizzle's own), which gives C's login of the
 * name N (LoginNamed), C the type of the configuration's default export, `import type`, so no schema module is
 * evaluated; an application reading a served file at run time takes the Result. The public barrel (public/layer.ts)
 * re-exports it.
 */
export const servedLogin: ServedLoginConstructor = <C, const N extends string>(
	file: unknown,
	name: N
): Result.Result<ServedLogin<LoginNamed<C, N>, "transaction">, CompileError> =>
	served<LoginNamed<C, N>, "transaction">(file, name, "transaction")

/**
 * The refusal of a served login's or decoder login's file generated under the installation of key `file`, asked for its
 * role in the installation of key `asked`: its stem is its file's, generated under its own key, which names every role
 * it holds, so it names no role of another installation.
 */
const otherInstallation = (at: SourceLoc, file: InstallationKey, asked: InstallationKey) =>
	malformedDescription(
		at,
		`a served file of installation ${asked}, whose roles roleNameOf names; it was generated for installation ${file}`
	)

/** A value's stem, where its refusal is reported, and whether it is a login's or a role's (roleNameOf). */
interface Stemmed {
	readonly stem: string
	readonly at: SourceLoc
	readonly of: "login" | "role"
}

/** The stem `named` carries in the installation of key `key`: a served login's, its file's; a decoder login's, the
 * file's live source's; a login's or a role's, as login(...) or role(...) records it under the key (core/stems.ts),
 * whose refusal it throws. */
const stemmed = <L>(
	named: AnyLogin | AnyRole | ServedLogin<L, ServedClock> | DecoderLogin,
	key: InstallationKey
): Stemmed => {
	if (named.kind === "servedLogin") {
		const at = SourceLoc(`login ${named.name}`, [])
		if (named.file.key !== key) {
			throw otherInstallation(at, named.file.key, key)
		}
		return { stem: named.file.role, at, of: "login" }
	}
	if (named.kind === "decoderLogin") {
		const at = SourceLoc(`the decoder login of login ${named.login}`, [])
		if (named.key !== key) {
			throw otherInstallation(at, named.key, key)
		}
		return { stem: named.stem, at, of: "login" }
	}
	const stem = worldStemOf(named, key)
	if (!stem.ok) {
		throw stem.error
	}
	return {
		stem: stem.value,
		at: SourceLoc(`${named.kind} ${named.name}`, []),
		of: named.kind
	}
}

/**
 * rolePrefixOf(text): `text` as an installation's role prefix, used verbatim, the one rule every prefix keeps
 * (core/identity.ts parseRolePrefix): words of lowercase letters and digits joined by single `_`s, led by a letter,
 * `[a-z][a-z0-9]*(_[a-z0-9]+)*`, so no `__` and no last `_`, leading no role with `pg_` and within maxRolePrefixBytes, so the installation's hashed roles fit
 * under it; or the RolePrefixFault it breaks the rule by, which rolePrefixFaultText states. A connection's prefixed
 * role space holds a prefix it admits, `{ kind: "prefixed", prefix }`, which migrate and the layer read by this rule.
 */
export const rolePrefixOf = (text: string): Result.Result<RolePrefix, RolePrefixFault> =>
	toResult(parseRolePrefix(text))

/**
 * readServedFile(json): the served file a login's served JSON value holds, read by the one reader of a served file
 * (served/json.ts servedFile), which `servedLogin` reads its file by; or the CompileError it refuses the value with
 * (MalformedArtifact, ArtifactFormat), a value no `grizzle generate` of this grizzle wrote.
 */
export const readServedFile = (json: unknown): Result.Result<ServedFile, CompileError> =>
	toResult(servedFile(json))

/**
 * roleNameOf(named, key, space): the PostgreSQL role the installation of key `key` installs for a login, a role, a served login or
 * the decoder login a served login names, the one function that names one: the stem the value carries (a login's or a
 * role's, computed as login(...) or role(...) built it; a served login's, its file's; a decoder login's, its file's live
 * source's), under the installation's role prefix (core/identity.ts roleInSpace), as migrate creates it and a layer's
 * pool logs in. A login's is the one that logs in: the role a password is set on, `rds_iam` is granted to and an IAM
 * signer names. A decoder login's, `roleNameOf(WebServed.decoder, key, connection.roleSpace)`, the decoder a login whose type proves
 * it reads names (DecoderOf), is the one LiveSource.layer logs in as, whose password is the layer's. A role's is the one a direct SQL writer's `SET ROLE`
 * names. The installation is its key, declared in its configuration (core/identity.ts InstallationKey), and its role
 * space, its connection's `roleSpace`, `{ kind: "stems" }` for one without a role prefix; a served login's and a
 * decoder login's stem is its file's, generated under the key. It reads the stem
 * and evaluates no schema, so the runtime entry loads none of the compiler. It throws CompileError for a login's or a
 * role's name the naming door refused (MalformedDescription, IdentifierTooLong), and for a role the prefix takes past
 * PostgreSQL's 63 bytes (IdentifierTooLong).
 */
export const roleNameOf = <L>(
	named: AnyLogin | AnyRole | ServedLogin<L, ServedClock> | DecoderLogin,
	key: InstallationKey,
	space: RoleSpace
): string => {
	const { stem, at, of } = stemmed(named, key)
	const role = roleInSpace(space, stem)
	if (!role.ok) {
		throw CompileError.make({
			_tag: "IdentifierTooLong",
			at,
			declaration: `${of} ${stem}`,
			identifier: role.error.role,
			bytes: role.error.bytes,
			limit: role.error.limit
		})
	}
	return role.value
}
