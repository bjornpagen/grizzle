import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import { Array as Arr, Effect, Option, Path, Predicate, Result, String as Str } from "effect"
import { toResult } from "#adapter/engine.ts"
import {
	type BuiltLogin,
	builtLogin,
	ownLoginOver,
	type ServedInput
} from "#adapter/served/login.ts"
import type { Installation } from "#cli/committed.ts"
import { malformedSetting, type ResolvedConfig } from "#cli/config.ts"
import {
	type CliError,
	cliError,
	InstallationsUnloaded,
	LoginEntryRefused,
	SchemaEntryRefused,
	thrownOf
} from "#cli/errors.ts"
import {
	type BaseInput,
	type BuiltSchema,
	type CompileError,
	declaredAlike,
	identifierOf,
	isList,
	levelOrder,
	longestRoleBytes,
	maxIdentifierBytes,
	type Owned,
	parseBuiltSchema,
	type SchemaContent,
	type SchemaDesc,
	parseDeclaredName,
	type RolePrefixBound,
	type ParsedMcp,
	parseMcpLogin,
	sameLevel,
	schemaInstallation,
	SourceLoc,
	unrepresentableKeys
} from "#compiler/plan/common.ts"
import { type PlanAdvice, servedDirectory } from "#compiler/plan/migrate.ts"

/**
 * A configuration's installations: the module its `installations` imports, read by the commands that compile them,
 * generate, check and draft-key (config.ts). Its `schemas` are the installations to migrate, at least one, each listed
 * by its top level, a schema(...) or schema.extend(...) value: an installation is every level of it, each in its own
 * PostgreSQL schema, and its root's PostgreSQL schema names its directory `<migrations>/<root>/` holding its
 * snapshot.json and its folders. Each PostgreSQL schema is one installation's: two listed schemas any of whose levels
 * are installed in one PostgreSQL schema are refused, two over one root and one a level of the other among them, so an
 * installation's objects are its own and `grizzle uninstall` of one drops nothing of another.
 * Its `logins` are the login(...) values whose roles the migrations install, each over a level of a configured schema
 * (its base's content is that level's), every login and role of one installation under a name of its own, a login over a
 * schema no configured installation holds refused. A role is installed exactly with its login. Each login's workloads
 * (login(..., { workload })), which login(...) admitted, plan the schema's access paths; a schema whose logins own none
 * drafts no access path. The configuration's names, identifiers and directories are read from the values as built,
 * and only generate and check compile a schema and its logins (compileSchema).
 *
 * A configuration with its installations read: its settings, and its configured schemas, in configured order.
 */
export interface LoadedConfig extends ResolvedConfig {
	readonly schemas: Arr.NonEmptyReadonlyArray<ConfiguredSchema>
}

/** A login of the configuration: its index in `logins`, which a refusal names, and the login value, read. */
export interface ConfiguredLogin {
	readonly index: number
	readonly login: BuiltLogin
	readonly surface: LoginSurface
}

/**
 * How a configured login is served beyond its served file: plainly, or through an MCP door whose declaration
 * (mcp(login, declaration)) the configuration lists in place of the login.
 */
export type LoginSurface =
	| { readonly kind: "plain" }
	| { readonly kind: "mcp"; readonly mcp: ParsedMcp }

/**
 * A configured installation as the commands that compile it read it: the installation (committed.ts Installation), its
 * index in `schemas`, its top level's value, and the logins over its levels, in configured order.
 */
export interface ConfiguredSchema extends Installation {
	readonly index: number
	readonly built: BuiltSchema
	readonly logins: ReadonlyArray<ConfiguredLogin>
	/**
	 * The configuration file as its logins' served modules import its type (`import type config from "<specifier>"`):
	 * its path relative to the schema's served directory, `./` or `../` first, `/` between segments.
	 */
	readonly configModule: string
	/** Whether the configuration's database has pg_plan_advice (cli/config.ts ResolvedConfig `planAdvice`). */
	readonly planAdvice: PlanAdvice
}

/**
 * A schema compiled, as generate and check draft it, nothing of it a value any step reads again: its declared name,
 * which a refusal of its draft names; the schema parsed (engine program/input.ts BaseInput), which its logins'
 * workloads are planned over; the schema owned once; and each of its logins, in configured order, owned over that Owned
 * or the Owned of the level below it is over. compileSchema compiles a configured schema's values to it; a schema and
 * logins read from their Descriptions are one as well, each login with no workload (LoginInput).
 */
export interface CompiledSchema {
	readonly declared: string
	readonly schema: BaseInput
	readonly owned: Owned
	readonly logins: ReadonlyArray<ServedInput>
	/**
	 * Whether the database it is deployed to has pg_plan_advice (core/advice.ts PlanAdvice), which its installation is
	 * compiled under (generate.ts installationUnder).
	 */
	readonly planAdvice: PlanAdvice
}

/** The root of a description's levels, the one schema(...) built. */
const rootOf = (desc: SchemaDesc): SchemaDesc => levelOrder(desc)[0]

/** Each level of a built schema, its declared name and its content, the schema itself first: a schema's content records
 * the level below it as its description does (schema/levels.ts SchemaContent). */
const levelsOf = (built: {
	readonly desc: SchemaDesc
	readonly content: SchemaContent
}): ReadonlyArray<{ readonly name: string; readonly content: SchemaContent }> => {
	const byName = new Map<string, SchemaContent>()
	const pair = (desc: SchemaDesc, content: SchemaContent): void => {
		if (!byName.has(desc.name)) {
			byName.set(desc.name, content)
			for (const [i, base] of desc.bases.entries()) {
				pair(base, defined(content.bases[i], "a content's base, at its description's base"))
			}
		}
	}
	pair(built.desc, built.content)
	return Arr.map([...byName], ([name, content]) => ({ name, content }))
}

/**
 * Whether two names logins and roles take are one PostgreSQL role, `<schema>__<name>`: both declared names whose
 * conversions agree (core/identity.ts declaredAlike). A name that is no declared name installs as no role, and the
 * compilation of its login refuses it.
 */
const takenAlike = (a: string, b: string): boolean => {
	const x = parseDeclaredName(a)
	const y = parseDeclaredName(b)
	return x.ok && y.ok && declaredAlike(x.value, y.value)
}

/**
 * The first of a login's names, its own and its roles', whose PostgreSQL role, the stem the value carries (core/stems.ts),
 * would pass PostgreSQL's longest identifier under a role prefix of `bound`'s bytes (core/identity.ts longestRoleBytes),
 * with what holds it and its bytes. A name whose stem the naming door refused has no PostgreSQL role, and its login's
 * compile refuses it.
 */
const roleTooLong = (
	read: BuiltLogin,
	bound: RolePrefixBound
): Option.Option<LoginEntryRefused["fault"]> =>
	Arr.findFirst(
		[
			{ stem: read.stem, holder: { kind: "login", name: read.desc.name } as const },
			...Arr.map(read.stems, (r) => ({
				stem: r.stem,
				holder: { kind: "role", name: r.name, login: read.desc.name } as const
			}))
		],
		({ stem, holder }) => {
			if (!stem.ok) {
				return Option.none()
			}
			const bytes = longestRoleBytes(bound, stem.value)
			return bytes > maxIdentifierBytes
				? Option.some({
						kind: "roleTooLong",
						login: read.desc.name,
						holder,
						role: stem.value,
						prefixBytes: bound,
						bytes,
						limit: maxIdentifierBytes
					} as const)
				: Option.none()
		}
	)

/** `schemas[index]` of the configuration file `file` parsed as a built schema, read once where it names it. */
const builtSchema = (
	value: unknown,
	index: number,
	file: string
): Result.Result<BuiltSchema, CliError> =>
	Result.mapError(toResult(parseBuiltSchema(value, SourceLoc(file, []))), () =>
		cliError(new SchemaEntryRefused({ index, fault: { kind: "notBuilt" } }))
	)

/** The configuration's refusal of `schemas[index]`, which does not compile, for `error`. */
const uncompiledSchema = (index: number) => (error: CompileError) =>
	cliError(new SchemaEntryRefused({ index, fault: { kind: "uncompiled", error } }))

/**
 * A configured installation compiled, for generate and check (CompiledSchema): its top level owned, once, and each of
 * its logins owned over the Owned of the level it is over, the top's itself or a lower level's owned alone, which
 * login(...) held each login's roles to; a schema or login that does not compile is its configuration entry's refusal.
 * A schema's unrepresentable keys, which its Owned carries for the compile to refuse where it ends, come before a
 * login's refusal, met after them: the schema entry is refused for them in its place (engine core/canonical.ts
 * metFirst).
 */
export const compileSchema = (schema: ConfiguredSchema): Result.Result<CompiledSchema, CliError> =>
	toResult(schema.built.content.owned()).pipe(
		Result.mapError(uncompiledSchema(schema.index)),
		Result.flatMap((owned) =>
			Result.all(
				Arr.map(schema.logins, (l) =>
					(sameLevel(l.login.base.content, schema.built.content)
						? Result.succeed(owned)
						: toResult(l.login.base.content.owned())
					).pipe(
						Result.flatMap((base) => toResult(ownLoginOver(l.login, base))),
						Result.map((o) => ({ login: l.login, owned: o })),
						Result.mapError((error) =>
							cliError(
								new LoginEntryRefused({ index: l.index, fault: { kind: "uncompiled", error } })
							)
						)
					)
				)
			).pipe(
				Result.map((logins): CompiledSchema => ({
					declared: schema.declared,
					schema: schema.built,
					owned,
					logins,
					planAdvice: schema.planAdvice
				})),
				Result.mapError((refused) =>
					Arr.isReadonlyArrayNonEmpty(owned.unrepresentable)
						? uncompiledSchema(schema.index)(unrepresentableKeys(owned.unrepresentable))
						: refused
				)
			)
		)
	)

/** The specifier a module in `directory` imports the file `file` by: its relative path, `./` or `../` first, `/` between segments. */
const moduleSpecifier = (path: Path.Path, directory: string, file: string): string => {
	const relative = Arr.join(Str.split(path.relative(directory, file), path.sep), "/")
	return Str.startsWith("../")(relative) ? relative : `./${relative}`
}

/**
 * The installations module's exports `module`, of the configuration file `file`, read against `config`'s settings: the
 * read loadedConfig makes once its import has answered, a Result, so a caller that holds the module already reads it
 * with no asynchronous step.
 */
export const loadedWith = (
	path: Path.Path,
	config: ResolvedConfig,
	module: unknown
): Result.Result<LoadedConfig, CliError> => {
	const { file, migrations, rolePrefixBytes, planAdvice } = config
	const schemaValues = Predicate.hasProperty(module, "schemas") ? module.schemas : undefined
	const loginValues = Predicate.hasProperty(module, "logins") ? module.logins : undefined
	if (!isList(schemaValues)) {
		return malformedSetting("schemas")
	}
	/** Each configured schema as it is read; its logins are attached once the list is read. */
	const schemas: Array<Omit<ConfiguredSchema, "logins"> & { logins: Array<ConfiguredLogin> }> = []
	/**
	 * The PostgreSQL schema of every level of each configured schema read so far, with the configured schema that
	 * installs it: each PostgreSQL schema is one installation's, so a later one that claims it is refused.
	 */
	const claimed = new Map<string, string>()
	for (const [i, s] of schemaValues.entries()) {
		const built = builtSchema(s, i, file)
		if (Result.isFailure(built)) {
			return Result.fail(built.failure)
		}
		const desc = built.success.desc
		const root = rootOf(desc)
		const installed = Result.mapError(
			Result.all(Arr.map(levelOrder(desc), (l) => toResult(schemaInstallation(l.name, l.loc)))),
			uncompiledSchema(i)
		)
		if (Result.isFailure(installed)) {
			return Result.fail(installed.failure)
		}
		const levels = Arr.map(installed.success, identifierOf)
		const ident = identifierOf(Arr.headNonEmpty(installed.success))
		const clash = Arr.findFirst(levels, (level) =>
			Option.map(Option.fromUndefinedOr(claimed.get(level)), (other) => ({ other, level }))
		)
		if (Option.isSome(clash)) {
			return new SchemaEntryRefused({
				index: i,
				fault: {
					kind: "shared",
					name: desc.name,
					other: clash.value.other,
					ident: clash.value.level
				}
			}).pipe(cliError, Result.fail)
		}
		for (const level of levels) {
			claimed.set(level, desc.name)
		}
		schemas.push({
			index: i,
			built: built.success,
			declared: desc.name,
			root: root.name,
			ident,
			logins: [],
			directory: path.join(migrations, ident),
			configModule: moduleSpecifier(path, path.join(migrations, ident, servedDirectory), file),
			planAdvice
		})
	}
	if (!Arr.isArrayNonEmpty(schemas)) {
		return malformedSetting("schemas")
	}
	if (!isList(loginValues)) {
		return malformedSetting("logins")
	}
	for (const [i, l] of loginValues.entries()) {
		const refuseLogin = (fault: LoginEntryRefused["fault"]): CliError =>
			cliError(new LoginEntryRefused({ index: i, fault }))
		const door = parseMcpLogin(l)
		const read = builtLogin(door === undefined ? l : door.login)
		if (read === undefined) {
			return Result.fail(refuseLogin({ kind: "notBuilt" }))
		}
		const login = read.desc
		const listed = Arr.findFirst(schemas, (c) =>
			Arr.some(levelsOf(c.built), (level) => level.name === login.base.name)
		)
		if (Option.isNone(listed)) {
			return Result.fail(
				refuseLogin({ kind: "unlisted", login: login.name, declared: login.base.name })
			)
		}
		const entry = listed.value
		if (
			!Arr.some(
				levelsOf(entry.built),
				(level) => level.name === login.base.name && sameLevel(level.content, read.base.content)
			)
		) {
			return Result.fail(
				refuseLogin({ kind: "otherVersion", login: login.name, declared: login.base.name })
			)
		}
		/** Logins and roles are PostgreSQL roles of one namespace per schema (`<schema>__<name>`): no two names alike
		 * (core/identity.ts declaredAlike). */
		const taken = Arr.flatMap(entry.logins, ({ login: other }) => [
			{ name: other.desc.name, holder: { kind: "login", name: other.desc.name } as const },
			...Arr.map(other.desc.roles, (r) => ({
				name: r.name,
				holder: { kind: "role", name: r.name, login: other.desc.name } as const
			}))
		])
		/** The first of the login's names alike to one another login or role holds, with what holds it. */
		const clash = Arr.findFirst([login.name, ...Arr.map(login.roles, (r) => r.name)], (name) =>
			Option.map(
				Arr.findFirst(taken, (t) => takenAlike(t.name, name)),
				(t) => ({ name, holder: t.holder })
			)
		)
		if (Option.isSome(clash)) {
			return Result.fail(
				refuseLogin({
					kind: "nameTaken",
					login: login.name,
					name: clash.value.name,
					holder: clash.value.holder,
					declared: entry.declared
				})
			)
		}
		const tooLong = roleTooLong(read, rolePrefixBytes)
		if (Option.isSome(tooLong)) {
			return Result.fail(refuseLogin(tooLong.value))
		}
		entry.logins.push({
			index: i,
			login: read,
			surface: door === undefined ? { kind: "plain" } : { kind: "mcp", mcp: door.mcp }
		})
	}
	return Result.succeed({ ...config, schemas })
}

/**
 * The configuration `config` with its installations imported and read (LoadedConfig): an import that throws or
 * rejects is InstallationsUnloaded, naming what it threw.
 */
export const loadedConfig = Effect.fn("loadedConfig")(function* (
	config: ResolvedConfig
): Effect.fn.Return<LoadedConfig, CliError, Path.Path> {
	const path = yield* Path.Path
	const module = yield* Effect.tryPromise({
		try: () => config.installations(),
		catch: (thrown) =>
			cliError(new InstallationsUnloaded({ file: config.file, thrown: thrownOf(thrown) }))
	})
	return yield* Effect.fromResult(loadedWith(path, config, module))
})
