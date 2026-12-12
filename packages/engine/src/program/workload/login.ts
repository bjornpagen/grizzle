import * as Result from "@bjornpagen/grizzle-text/base/result"
import { builder, builderOfStatedArity } from "#compiler/core/builder.ts"
import { orThrow } from "#compiler/core/canonical.ts"
import type { LoginRule } from "#compiler/core/causes.ts"
import { mostConnections, type SessionsLimit } from "#compiler/core/connections.ts"
import { CompileError } from "#compiler/core/errors.ts"
import { hostRead } from "#compiler/core/host.ts"
import { hasProperties, isList, isPlainRecord } from "#compiler/core/record.ts"
import { mostSlaMillis, type Sla } from "#compiler/core/sla.ts"
import { type ParsedWorkload, parseWorkload } from "#compiler/program/workload/value.ts"
import { isLevelOf, sameRoleLevel } from "#compiler/schema/levels.ts"
import { builderLoc, malformed, ownedEntry } from "#compiler/schema/protocol.ts"
import { loginBuilder } from "#compiler/schema/world.ts"
import type { MembersTyped, Refusal } from "#compiler/types/core/phantom.ts"
import type { AnyMcpLogin } from "#compiler/types/db/mcp.ts"
import type { AnyWorkload } from "#compiler/types/db/workload.ts"
import type { AnySchema } from "#compiler/types/schema/schema.ts"
import type {
	AnyLogin,
	AnyRole,
	Login,
	RolesNamedApart,
	RolesOver,
	SharedNames,
	WorkloadsOver
} from "#compiler/types/schema/world.ts"

/** A login's options as login(...) admits them: its connection limit, its SLA, and its workloads, each parsed. */
interface AdmittedOptions {
	readonly connections: SessionsLimit
	readonly sla: Sla
	readonly workloads: ReadonlyArray<ParsedWorkload>
}

/** The members of a login's options, and of its SLA, each enumerable and no other (enumeratesExactly). */
const optionMembers = ["connections", "sla", "workload"] as const
const slaMembers = ["millis"] as const

/**
 * Whether `record`'s own enumerable members are exactly `members`: a member that is not enumerable, which a spread or a
 * JSON text of the record would drop, is none of them, and any other is one too many.
 */
const enumeratesExactly = (
	record: Readonly<Record<string, unknown>>,
	members: ReadonlyArray<string>
): boolean => {
	const own = Object.keys(record)
	return own.length === members.length && members.every((m) => own.includes(m))
}

/**
 * The options of a login, admitted: `options.connections`, a positive integer of at most mostConnections, its
 * CONNECTION LIMIT, `options.sla`, a record `{ millis }` of one positive integer of at most mostSlaMillis, the most any
 * one call of the login may take (core/sla.ts Sla), and `options.workload`, a list of workload values, each over the login's base, a level of it, or
 * one of its roles, one level with it (levels.ts sameRoleLevel, as a login's compile runs it, program/workload/roles.ts
 * programsOn), and no two of their programs of one name, since a Db of the login reaches each program by its name
 * (`db.workload.<name>`), each parsed (value.ts ParsedWorkload), in their order. The base and the name are read first,
 * so every refusal names them: a base no schema builder made, or a name that is no text, is MalformedDescription. A
 * JavaScript caller's options are read here once, under hostRead (core/host.ts), into a copy of their list: a value
 * that is no options record of exactly those three members, one whose reading throws, a count that is no positive
 * integer of at most mostConnections, an SLA that is no record of exactly its count of milliseconds, a positive integer
 * of at most mostSlaMillis, or a workload no workload(...) built, is MalformedDescription; a workload over
 * another schema, or a program name two workloads share, is LoginRefused.
 */
const admitOptions = (
	base: unknown,
	name: unknown,
	roles: ReadonlyArray<unknown>,
	rest: ReadonlyArray<unknown>
): AdmittedOptions => {
	const baseEntry = ownedEntry(base, "schema")
	if (baseEntry === undefined) {
		throw malformed(
			"login",
			"login(base, name, roles, options): a base built by schema(...) or schema.extend(...)"
		)
	}
	if (typeof name !== "string") {
		throw malformed(`login ${baseEntry.desc.name}`, "login(base, name, roles, options): a name")
	}
	const label = `login ${baseEntry.desc.name}.${name}`
	const [options, ...extra] = rest
	if (extra.length > 0) {
		throw malformed(label, "login(base, name, roles, options): exactly four arguments")
	}
	const shape =
		"options { connections, sla, workload }: the login's connection limit, the most any one call of it may take, and the workloads it owns"
	const unread = (): CompileError =>
		malformed(label, `${shape}, a record whose reading throws nothing`)
	const read = orThrow(
		hostRead(unread, () => {
			if (!isPlainRecord(options) || !enumeratesExactly(options, optionMembers)) {
				return Result.err(malformed(label, shape))
			}
			const count = options["connections"]
			if (
				typeof count !== "number" ||
				!Number.isSafeInteger(count) ||
				count < 1 ||
				count > mostConnections
			) {
				return Result.err(
					malformed(
						label,
						`options.connections: the most sessions of the login PostgreSQL admits at once, an integer from 1 to ${mostConnections}`
					)
				)
			}
			const sla = options["sla"]
			const millis =
				isPlainRecord(sla) && enumeratesExactly(sla, slaMembers) ? sla["millis"] : undefined
			if (
				typeof millis !== "number" ||
				!Number.isSafeInteger(millis) ||
				millis < 1 ||
				millis > mostSlaMillis
			) {
				return Result.err(
					malformed(
						label,
						`options.sla: { millis }, the most any one call of the login may take, a count of milliseconds from 1 to ${mostSlaMillis}`
					)
				)
			}
			const listed = options["workload"]
			return isList(listed)
				? Result.ok({ count, millis, listed: [...listed] })
				: Result.err(
						malformed(label, "options.workload: a list of workloads built by workload(...)")
					)
		})
	)
	const refused = (rule: LoginRule): CompileError =>
		CompileError.make({
			_tag: "LoginRefused",
			at: builderLoc(`${label} workload`, []),
			login: name,
			rule
		})
	/** The level of each of the login's roles, which a workload over a role is over one of (levels.ts sameRoleLevel). */
	const levels = roles.flatMap((r) => {
		const role = ownedEntry(r, "role")
		return role === undefined ? [] : [role.content]
	})
	const seen = new Set<string>()
	const parsed: Array<ParsedWorkload> = []
	for (const [i, w] of read.listed.entries()) {
		const state = parseWorkload(w)
		if (state === undefined) {
			throw malformed(`${label} workload ${i}`, "a workload built by workload(...)")
		}
		const over = state.schema
		const admitted =
			over.kind === "role"
				? levels.some((level) => sameRoleLevel(level, over.level))
				: isLevelOf(over.content, baseEntry.content)
		if (!admitted) {
			throw refused({
				kind: "workloadOver",
				schema: over.desc.name,
				base: baseEntry.desc.name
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
	return {
		connections: { kind: "sessions", count: read.count },
		sla: { millis: read.millis },
		workloads: parsed
	}
}

/**
 * A login's bounds as its caller states them, beside its workloads: `connections`, its CONNECTION LIMIT, and `sla`, the
 * most any one call of it may take, `{ millis }` (core/sla.ts Sla). One interface of no type parameter, so a call's
 * options type relates them once, never per instantiation of the login's signature.
 */
interface LoginBounds {
	readonly connections: number
	readonly sla: { readonly millis: number }
}

/**
 * Each login login(...) built, with its workloads as it admitted them (admitOptions). A WeakMap holds nothing alive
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
 * One credential and one pool for roles over the base, admitting at most `connections` sessions at once (its CONNECTION
 * LIMIT, core/connections.ts ConnectionLimit, a positive integer: no login is unbounded), taking at most `sla` for any
 * one call (`{ millis }`, core/sla.ts Sla, its role's transaction_timeout: no call of a login is unbounded either), and
 * the workloads it owns, `[]` for none: each role is in exactly one login, the login's roles share its base, and each workload is over the base, a
 * level of it, or one of its roles, no two programs of one name among them. Each role is reached through the login by its name, `Web.roles.member`, with the
 * programs a Db of it runs, which Db.open takes.
 *
 * A role off the base, a role named as the login, and a workload over none of these each carry their refusal. The shared-name check reads the
 * whole list, so it is written against the options object beside its `workload`: the refusal it reaches is a
 * constituent of the options' own type, so the call's diagnostic names it, not a long tuple type that hides it. A
 * role or workload typed `any` is refused (MembersTyped).
 */
export const login = builderOfStatedArity(
	"login",
	[4, 4],
	"Parameters of login is never: its options' checks read its roles",
	<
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
		...options: readonly [
			options: LoginBounds & {
				readonly workload: Ws & WorkloadsOver<Base, Roles[number], Ws[number]> & MembersTyped<Ws>
			} & ([SharedNames<Ws, never>] extends [never]
					? unknown
					: Refusal<"two programs of one name across a login's workloads">)
		]
	): Login<Base, Name, readonly [...Roles], Ws> => {
		const { connections, sla, workloads } = admitOptions(base, name, roles, options)
		const [{ workload }] = options
		const value = loginBuilder<Base, Name, Roles, Ws>(base, name, roles, {
			connections,
			sla,
			workload
		})
		admitted.set(value, Object.freeze(workloads))
		return value
	}
)

/**
 * The most sessions `logins` admit at once together, the sum of their connection limits (login(...)'s
 * `connections`): what the server's max_connections holds for them, beside every other service's sessions, the
 * migration's, a live source's decoder login's (whose limit is PostgreSQL's unbounded, one listening session in each
 * process that serves a live read) and the slots PostgreSQL reserves (superuser_reserved_connections and
 * reserved_connections). A pure function of the logins, so an application's test states its budget over the logins its
 * installations list: `loginConnections(logins) + others + reserve <= max_connections`, a login an MCP door serves
 * (mcp(...)) counted as its login.
 */
export const loginConnections = builder(
	"loginConnections",
	[1, 1],
	(logins: ReadonlyArray<AnyLogin | AnyMcpLogin>): number =>
		logins.reduce((sum, l) => sum + (l.kind === "mcp" ? l.login.connections : l.connections), 0)
)
