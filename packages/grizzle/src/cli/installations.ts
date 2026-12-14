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
import { type ConfiguredKey, malformedSetting, type ResolvedConfig } from "#cli/config.ts"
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
	crossInstallation,
	declaredAlike,
	identifierOf,
	type InstallationKey,
	isList,
	levelOrder,
	longestRoleBytes,
	maxIdentifierBytes,
	type Owned,
	parseBuiltSchema,
	parseDeclaredName,
	type RolePrefixBound,
	sameLevel,
	type SchemaContent,
	type SchemaDesc,
	schemaInstallation,
	SourceLoc,
	unrepresentableKeys
} from "#compiler/plan/common.ts"
import { type PlanAdvice, servedDirectory } from "#compiler/plan/migrate.ts"

/**
 * A configuration's installations read: each installation's module (adapter/types/config.ts InstallationModule), read by
 * the commands that compile them, generate, check and draft-key (config.ts). Each installation is its key's, declared
 * in the configuration, and its `schema` is its top level, a schema(...) or schema.extend(...) value: the installation
 * is every level of it, each in its own PostgreSQL schema, `<key>_<level>` (core/identity.ts installedSchema), and its
 * key names its directory `<migrations>/<key>/` holding its snapshot.json and its folders. Each PostgreSQL schema is one
 * installation's: every level's whole rendered name is held against every other installation's, so two that render
 * one schema are refused, naming both keys and levels, and `grizzle uninstall` of one drops nothing of another.
 * Its `logins` are the login(...) values whose roles its migrations install, each over a level of its schema (its base's
 * content is that level's), every login and role of one installation under a name of its own, a login over no level of
 * the installation refused. A role is installed exactly with its login. Each login's workloads (login(..., { workload })),
 * which login(...) admitted, plan the schema's access paths; a schema whose logins own none drafts no access path. The
 * configuration's names, identifiers and directories are read from the values as built, and only generate and check
 * compile a schema and its logins (compileSchema).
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
}

/**
 * A configured installation as the commands that compile it read it: the installation (committed.ts Installation), its
 * top level's declared name and value, and the logins over its levels, in configured order.
 */
export interface ConfiguredSchema extends Installation {
	readonly declared: string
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
	/** The key of its installation (core/identity.ts InstallationKey), which names every schema it installs. */
	readonly key: InstallationKey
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
	key: InstallationKey,
	bound: RolePrefixBound
): Option.Option<LoginEntryRefused["fault"]> =>
	Arr.findFirst(
		[
			{ stem: read.stem(key), holder: { kind: "login", name: read.desc.name } as const },
			...Arr.map(read.stems, (r) => ({
				stem: r.stem(key),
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

/** The schema of the installation of key `key` of the configuration file `file` parsed as a built schema, read once. */
const builtSchema = (
	value: unknown,
	key: InstallationKey,
	file: string
): Result.Result<BuiltSchema, CliError> =>
	Result.mapError(toResult(parseBuiltSchema(value, SourceLoc(file, []))), () =>
		cliError(new SchemaEntryRefused({ key, fault: { kind: "notBuilt" } }))
	)

/** The configuration's refusal of the schema of the installation of key `key`, which does not compile, for `error`. */
const uncompiledSchema = (key: InstallationKey) => (error: CompileError) =>
	cliError(new SchemaEntryRefused({ key, fault: { kind: "uncompiled", error } }))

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
		Result.mapError(uncompiledSchema(schema.key)),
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
								new LoginEntryRefused({
									key: schema.key,
									index: l.index,
									fault: { kind: "uncompiled", error }
								})
							)
						)
					)
				)
			).pipe(
				Result.map((logins): CompiledSchema => ({
					key: schema.key,
					declared: schema.declared,
					schema: schema.built,
					owned,
					logins,
					planAdvice: schema.planAdvice
				})),
				Result.mapError((refused) =>
					Arr.isReadonlyArrayNonEmpty(owned.unrepresentable)
						? uncompiledSchema(schema.key)(unrepresentableKeys(owned.unrepresentable))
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

/** An installation's module as its import answered, beside its key. */
export interface LoadedModule {
	readonly key: ConfiguredKey
	readonly module: unknown
}

/** The root `content` stands over: the level of no base its first bases reach (schema/levels.ts SchemaContent bases). */
const rootContent = (content: SchemaContent): SchemaContent => {
	let level = content
	for (let base = level.bases[0]; base !== undefined; base = level.bases[0]) {
		level = base
	}
	return level
}

/** Each installation's root value, its schema's root content, under its key: what CrossInstallation judges by. */
interface InstalledRoot {
	readonly key: InstallationKey
	readonly root: SchemaContent
}

/**
 * The first level a login of the installation of key `key` stands over that is another installation's root value and
 * not its own (CrossInstallation): its base, each role's base, each workload's schema or role base, by `by`, the
 * construct that places it. An installation is its key, and each value it is over is its own root's or none's, judged by
 * the value a module built, never by a level's name: two installations whose levels share names and content stay two.
 */
const crossedLogin = (
	key: InstallationKey,
	roots: ReadonlyArray<InstalledRoot>,
	login: BuiltLogin
): Option.Option<{ readonly read: InstallationKey; readonly by: "login" | "workload" }> => {
	const own = Arr.filter(roots, (r) => r.key === key)
	const placed: ReadonlyArray<{
		readonly content: SchemaContent
		readonly by: "login" | "workload"
	}> = [
		{ content: login.base.content, by: "login" },
		...Arr.map(login.roles, (r) => ({ content: r.level.base, by: "login" as const })),
		...Arr.map(login.workload, (w) => ({
			content: w.schema.kind === "role" ? w.schema.level.base : w.schema.content,
			by: "workload" as const
		}))
	]
	return Arr.findFirst(placed, ({ content, by }) => {
		const root = rootContent(content)
		return Arr.some(own, (r) => r.root === root)
			? Option.none()
			: Option.map(
					Arr.findFirst(roots, (r) => r.key !== key && r.root === root),
					(other) => ({ read: other.key, by })
				)
	})
}

/**
 * Each installation's module `modules`, of the configuration file `file`, read against `config`'s settings: the read
 * loadedConfig makes once every import has answered, a Result, so a caller that holds the modules already reads them
 * with no asynchronous step.
 */
export const loadedWith = (
	path: Path.Path,
	config: ResolvedConfig,
	modules: Arr.NonEmptyReadonlyArray<LoadedModule>
): Result.Result<LoadedConfig, CliError> => {
	const { file, rolePrefixBytes, planAdvice } = config
	/**
	 * Every PostgreSQL schema each installation read so far renders, its key's and its level's (core/identity.ts
	 * installedSchema), with the installation and level that render it: each PostgreSQL schema is one installation's,
	 * judged by its whole rendered name, so a later one that renders it is refused, naming both.
	 */
	const claimed = new Map<string, { readonly key: InstallationKey; readonly level: string }>()
	const schemas: Array<ConfiguredSchema> = []
	/** Each module's schema built, in configured order, before any login is read: a login is judged against every
	 * installation's root (crossedLogin). */
	const builts: Array<{
		readonly configured: ConfiguredKey
		readonly module: unknown
		readonly built: BuiltSchema
	}> = []
	for (const { key: configured, module } of modules) {
		const schemaValue = Predicate.hasProperty(module, "schema") ? module.schema : undefined
		if (schemaValue === undefined) {
			return malformedSetting("schema")
		}
		const built = builtSchema(schemaValue, configured.key, file)
		if (Result.isFailure(built)) {
			return Result.fail(built.failure)
		}
		builts.push({ configured, module, built: built.success })
	}
	const roots: ReadonlyArray<InstalledRoot> = Arr.map(builts, ({ configured, built }) => ({
		key: configured.key,
		root: rootContent(built.content)
	}))
	for (const { configured, module, built } of builts) {
		const key = configured.key
		const loginValues = Predicate.hasProperty(module, "logins") ? module.logins : undefined
		const desc = built.desc
		const installed = Result.mapError(
			Result.all(
				Arr.map(levelOrder(desc), (l) => toResult(schemaInstallation(key, l.name, l.loc)))
			),
			uncompiledSchema(key)
		)
		if (Result.isFailure(installed)) {
			return Result.fail(installed.failure)
		}
		const levels = Arr.zip(levelOrder(desc), Arr.map(installed.success, identifierOf))
		const clash = Arr.findFirst(levels, ([level, ident]) =>
			Option.map(Option.fromUndefinedOr(claimed.get(ident)), (other) => ({ other, level, ident }))
		)
		if (Option.isSome(clash)) {
			return new SchemaEntryRefused({
				key,
				fault: {
					kind: "shared",
					level: clash.value.level.name,
					other: clash.value.other.key,
					otherLevel: clash.value.other.level,
					ident: clash.value.ident
				}
			}).pipe(cliError, Result.fail)
		}
		for (const [level, ident] of levels) {
			claimed.set(ident, { key, level: level.name })
		}
		if (!isList(loginValues)) {
			return malformedSetting("logins")
		}
		const logins = loginsOf(key, built, loginValues, rolePrefixBytes, roots)
		if (Result.isFailure(logins)) {
			return Result.fail(logins.failure)
		}
		schemas.push({
			key,
			directory: configured.directory,
			built,
			declared: desc.name,
			logins: logins.success,
			configModule: moduleSpecifier(path, path.join(configured.directory, servedDirectory), file),
			planAdvice
		})
	}
	return Arr.isArrayNonEmpty(schemas)
		? Result.succeed({ ...config, schemas })
		: malformedSetting("installations")
}

/**
 * The logins `values` of the installation of key `key` and schema `schema`, each read (ConfiguredLogin) and held to the
 * installation: over one of its levels, at that level's version, its names and roles' alike to none another login of it
 * holds, and its roles within PostgreSQL's identifiers under the configuration's role prefix.
 */
const loginsOf = (
	key: InstallationKey,
	schema: BuiltSchema,
	values: ReadonlyArray<unknown>,
	rolePrefixBytes: RolePrefixBound,
	roots: ReadonlyArray<InstalledRoot>
): Result.Result<ReadonlyArray<ConfiguredLogin>, CliError> => {
	const logins: Array<ConfiguredLogin> = []
	const levels = levelsOf(schema)
	for (const [i, l] of values.entries()) {
		const refuseLogin = (fault: LoginEntryRefused["fault"]): CliError =>
			cliError(new LoginEntryRefused({ key, index: i, fault }))
		const read = builtLogin(l)
		if (read === undefined) {
			return Result.fail(refuseLogin({ kind: "notBuilt" }))
		}
		const login = read.desc
		const crossed = crossedLogin(key, roots, read)
		if (Option.isSome(crossed)) {
			return Result.fail(
				uncompiledSchema(key)(
					crossInstallation(SourceLoc(`login ${login.name}`, []), key, {
						kind: "installation",
						installation: crossed.value.read,
						by: crossed.value.by
					})
				)
			)
		}
		if (!Arr.some(levels, (level) => level.name === login.base.name)) {
			return Result.fail(
				refuseLogin({ kind: "unlisted", login: login.name, declared: login.base.name })
			)
		}
		if (
			!Arr.some(
				levels,
				(level) => level.name === login.base.name && sameLevel(level.content, read.base.content)
			)
		) {
			return Result.fail(
				refuseLogin({ kind: "otherVersion", login: login.name, declared: login.base.name })
			)
		}
		/** Logins and roles are PostgreSQL roles of one namespace per schema (`<schema>__<name>`): no two names alike
		 * (core/identity.ts declaredAlike). */
		const taken = Arr.flatMap(logins, ({ login: other }) => [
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
					declared: schema.desc.name
				})
			)
		}
		const tooLong = roleTooLong(read, key, rolePrefixBytes)
		if (Option.isSome(tooLong)) {
			return Result.fail(refuseLogin(tooLong.value))
		}
		logins.push({ index: i, login: read })
	}
	return Result.succeed(logins)
}

/**
 * The configuration `config` with its installations imported and read (LoadedConfig): an import that throws or
 * rejects is InstallationsUnloaded, naming what it threw.
 */
export const loadedConfig = Effect.fn("loadedConfig")(function* (
	config: ResolvedConfig
): Effect.fn.Return<LoadedConfig, CliError, Path.Path> {
	const path = yield* Path.Path
	const modules = yield* Effect.forEach(config.installations, (key) =>
		Effect.map(
			Effect.tryPromise({
				try: () => key.load(),
				catch: (thrown) =>
					cliError(new InstallationsUnloaded({ file: config.file, thrown: thrownOf(thrown) }))
			}),
			(module): LoadedModule => ({ key, module })
		)
	)
	return yield* Effect.fromResult(
		loadedWith(path, config, [Arr.headNonEmpty(modules), ...Arr.tailNonEmpty(modules)])
	)
})
