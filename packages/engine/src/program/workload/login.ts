import type { LoginRule } from "#compiler/core/causes.ts"
import { CompileError } from "#compiler/core/errors.ts"
import { hasProperties, isList, isPlainRecord } from "#compiler/core/record.ts"
import { type ParsedWorkload, parseWorkload } from "#compiler/program/workload/value.ts"
import { isLevelOf, sameRoleLevel } from "#compiler/schema/levels.ts"
import { builderLoc, malformed, ownedEntry } from "#compiler/schema/protocol.ts"
import { loginBuilder } from "#compiler/schema/world.ts"
import type { MembersTyped, Refusal } from "#compiler/types/core/phantom.ts"
import type { AnyWorkload } from "#compiler/types/db/workload.ts"
import type { AnySchema } from "#compiler/types/schema/schema.ts"
import type {
	AnyRole,
	Login,
	RolesNamedApart,
	RolesOver,
	SharedNames,
	WorkloadsOver
} from "#compiler/types/schema/world.ts"

/**
 * The workloads a login owns, admitted, each parsed (value.ts ParsedWorkload), in their order: none without options,
 * else `options.workload`, a list of workload values, each over the login's base, a level of it, or one of its roles,
 * one level with it (levels.ts sameRoleLevel, as a login's compile runs it, program/workload/roles.ts programsOn), and
 * no two of their programs of one name, since a Db of the login reaches each program by its name
 * (`db.workload.<name>`). A JavaScript caller's options are read here once: a value that is no options record, or a
 * workload no workload(...) built, is MalformedDescription; a workload over another schema, or a program name two
 * workloads share, is LoginRefused.
 */
const admitWorkloads = (
	base: unknown,
	name: unknown,
	roles: ReadonlyArray<unknown>,
	rest: ReadonlyArray<unknown>
): ReadonlyArray<ParsedWorkload> => {
	const baseEntry = ownedEntry(base, "schema")
	const label = `login ${baseEntry === undefined ? "?" : baseEntry.desc.name}.${typeof name === "string" ? name : "?"}`
	const [options, ...extra] = rest
	if (extra.length > 0) {
		throw malformed(label, "login(base, name, roles, options?): at most four arguments")
	}
	if (options === undefined) {
		return []
	}
	if (!isPlainRecord(options) || Object.keys(options).some((k) => k !== "workload")) {
		throw malformed(label, "options { workload }: the workloads the login owns")
	}
	const given = options["workload"]
	if (!isList(given)) {
		throw malformed(label, "options.workload: a list of workloads built by workload(...)")
	}
	const refused = (rule: LoginRule): CompileError =>
		CompileError.make({
			_tag: "LoginRefused",
			at: builderLoc(`${label} workload`, []),
			login: typeof name === "string" ? name : "?",
			rule
		})
	/** The level of each of the login's roles, which a workload over a role is over one of (levels.ts sameRoleLevel). */
	const levels = roles.flatMap((r) => {
		const role = ownedEntry(r, "role")
		return role === undefined ? [] : [role.content]
	})
	const seen = new Set<string>()
	const parsed: Array<ParsedWorkload> = []
	for (const [i, w] of given.entries()) {
		const state = parseWorkload(w)
		if (state === undefined) {
			throw malformed(`${label} workload ${i}`, "a workload built by workload(...)")
		}
		const over = state.schema
		const admitted =
			over.kind === "role"
				? levels.some((level) => sameRoleLevel(level, over.level))
				: baseEntry !== undefined && isLevelOf(over.content, baseEntry.content)
		if (!admitted) {
			throw refused({
				kind: "workloadOver",
				schema: over.desc.name,
				base: baseEntry === undefined ? "?" : baseEntry.desc.name
			})
		}
		const twice = state.programs.find((program) => seen.has(program.name))
		if (twice !== undefined) {
			throw refused({ kind: "programTwice", program: twice.name })
		}
		for (const program of state.programs) {
			seen.add(program.name)
		}
		parsed.push(state)
	}
	return parsed
}

/**
 * Each login login(...) built, with its workloads as it admitted them (admitWorkloads). A WeakMap holds nothing alive
 * and is never enumerated, so it is no cache.
 */
const admitted = new WeakMap<object, ReadonlyArray<ParsedWorkload>>()

/**
 * The workloads of a login login(...) built, as it admitted them, each parsed once (value.ts ParsedWorkload), in its
 * order; undefined for a value login(...) did not build: what a compile of the login reads where the login is given,
 * and nothing past it reads a workload value again.
 */
export const loginWorkloads = (value: unknown): ReadonlyArray<ParsedWorkload> | undefined =>
	hasProperties(value) ? admitted.get(value) : undefined

/**
 * One credential and one pool for roles over the base, and the workloads it owns: each role is in exactly one login,
 * the login's roles share its base, and each workload is over the base, a level of it, or one of its roles, no two
 * programs of one name among them. Each role is reached through the login by its name, `Web.roles.member`, with the
 * programs a Db of it runs, which Db.open takes.
 *
 * A role off the base, a role named as the login, and a workload over none of these each carry their refusal. The shared-name check reads the
 * whole list, so it is written against the options object beside its `workload`: the refusal it reaches is a
 * constituent of the options' own type, so the call's diagnostic names it, not a long tuple type that hides it. A
 * role or workload typed `any` is refused (MembersTyped).
 */
export const login = <
	Base extends AnySchema,
	const Name extends string,
	const Roles extends readonly [AnyRole, ...ReadonlyArray<AnyRole>],
	const Ws extends ReadonlyArray<AnyWorkload> = readonly []
>(
	base: Base,
	name: Name,
	roles: Roles &
		RolesOver<Base, Roles[number]> &
		RolesNamedApart<Name, Roles[number]["name"]> &
		MembersTyped<Roles>,
	...options:
		| readonly []
		| readonly [
				options: {
					readonly workload: Ws & WorkloadsOver<Base, Roles[number], Ws[number]> & MembersTyped<Ws>
				} & ([SharedNames<Ws, never>] extends [never]
					? unknown
					: Refusal<"two programs of one name across a login's workloads">)
		  ]
): Login<Base, Name, readonly [...Roles], Ws> => {
	const workloads = admitWorkloads(base, name, roles, options)
	const value = loginBuilder<Base, Name, Roles, Ws>(base, name, roles, options)
	admitted.set(value, Object.freeze(workloads))
	return value
}
