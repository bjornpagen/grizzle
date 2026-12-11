import { Array as Arr, Effect, Option, Record as Rec, Result } from "effect"
import { login } from "#compiler/program/workload/login.ts"
import { workload } from "#compiler/program/workload/value.ts"
import { Logic } from "#compiler/public/compute.ts"
import { closedId, range, bool, int2, int4, int8 } from "#compiler/public/fields.ts"
import {
	type AnyClosed,
	type AnyLogin,
	type AnyRelation,
	type AnySchema,
	check,
	contained,
	context,
	key,
	on,
	race,
	type RowScalars,
	schema,
	select,
	type Statement
} from "#compiler/public/schema.ts"
import { compute } from "#compiler/scalar/compute/builders.ts"
import { closedBuilder, relationBuilder } from "#compiler/schema/relation.ts"
import { contextDescOf, roleBuilder as role } from "#compiler/schema/world.ts"
import { regexField } from "#compiler/text/field.ts"
import type { Predicate } from "#compiler/types/core/phantom.ts"
import type { FieldBase } from "#compiler/types/fields/field.ts"
import type { Relation, Roster } from "#compiler/types/schema/relation.ts"
import type { AnyContext } from "#compiler/types/schema/world.ts"
import type { EntryValue, RoleWrites } from "#compiler/types/schema/world.ts"
import { domainDescriptor as domainField } from "#test/support/fixtures/descriptors.ts"
import { Id } from "#test/support/ids.ts"
import { nonEmptyArgumentsOf } from "#test/support/list.ts"
import { opened } from "#test/support/open.ts"
import { definitionOf, type RuleSources } from "#test/support/worlds/execute/describe.ts"
import { carrierOf, isWide } from "#test/support/worlds/execute/host.ts"
import { attempt, type RealizeRefused } from "#test/support/worlds/execute/refused.ts"
import { servedReads, servedWrites } from "#test/support/worlds/execute/session.ts"
import { contextsRead } from "#test/support/worlds/generate/entries.ts"
import { fieldDomain } from "#test/support/worlds/model/host.ts"
import { relationSpecOf } from "#test/support/worlds/model/session/state.ts"
import { writtenNamed } from "#test/support/worlds/model/session/writes.ts"
import type {
	BaseSpec,
	ContextSpec,
	FieldDomain,
	FieldSpec,
	InstallSpec,
	LawSpec,
	RelationSpec,
	RoleSpec,
	RowPredicate,
	SideSpec
} from "#test/support/worlds/model/types.ts"

/** A relation built from a spec: its name, fields and key are known only at run time. */
type BuiltRelation = Relation<
	string,
	Record<string, FieldBase>,
	readonly [string, ...Array<string>]
>
type BuiltClosed = Roster<string, readonly [string, ...Array<string>], "ordered">
/** A role built from a spec: its entries and lists are known only at run time, and its type reads no context. */
export type BuiltRole = ReturnType<
	typeof role<AnySchema, string, Readonly<Record<string, EntryValue>>, RoleWrites>
>

export type BuiltLogin = ReturnType<
	typeof login<AnySchema, string, readonly [BuiltRole, ...Array<BuiltRole>]>
>

/** The grizzle values of an installation, built under one declared schema name. */
export interface Built {
	readonly base: AnySchema
	readonly relations: Readonly<Record<string, BuiltRelation>>
	readonly closed: Readonly<Record<string, BuiltClosed>>
	readonly contexts: Readonly<Record<string, AnyContext>>
	/** The statement value of each `BaseSpec.laws` entry, in order. */
	readonly laws: ReadonlyArray<Statement>
	readonly roles: Readonly<Record<string, BuiltRole>>
	/** The logins a Db opens under, each serving no workload: each action serves its own program (session.ts). */
	readonly logins: Readonly<Record<string, BuiltLogin>>
	/**
	 * The logins as the installation is drafted with them (install-migrate.ts generatedDraft), each serving every read
	 * each of its roles serves (session.ts servedReads), so the installation holds every index a read action reads
	 * through, as generate plans an application's: an action compiles its read under the snapshot, which refuses a read
	 * through an index it does not hold (UninstalledIndex); and a ChangeSet of every op through every relation each
	 * writes (session.ts servedWrites), so each role that writes is an application's that writes through grizzle, its
	 * relations written by its ChangeSets, no direct writer's (program/isolation/borrows.ts installationWrites), and the
	 * snapshot's borrows, which a write action's served compile proves its member over, hold every write its ChangeSet
	 * states. Each of their roles is built again over the base, since a role value is in exactly one login.
	 */
	readonly drafting: ReadonlyArray<AnyLogin>
}

/** The first element and the rest of a list the spec guarantees nonempty. */
const nonEmpty = (
	fields: ReadonlyArray<string>,
	what: string
): Effect.Effect<readonly [string, ...Array<string>]> => {
	const [first, ...rest] = fields
	return first === undefined
		? Effect.die(new Error(`${what} names no field`))
		: Effect.succeed([first, ...rest])
}

const found = <A>(
	record: Readonly<Record<string, A>>,
	name: string,
	what: string
): Effect.Effect<A> =>
	Option.match(Rec.get(record, name), {
		onNone: () =>
			Effect.die(
				new Error(`the installation names the ${what} ${name}, which it does not declare`)
			),
		onSome: Effect.succeed
	})

/** What a field's value is built over: the base's closed rosters, and its integer builtDomains, each built once by name. */
interface Kit {
	readonly rosters: Readonly<Record<string, BuiltClosed>>
	readonly builtDomains: Readonly<Record<string, FieldBase>>
}

const fieldOf = (domain: FieldDomain, kit: Kit): Effect.Effect<FieldBase> => {
	switch (domain.kind) {
		case "uuid":
			return Effect.succeed(Id)
		case "text":
			return Effect.succeed(regexField(domain.pattern, [domain.flags]))
		case "integer":
			return Effect.succeed(domain.bits === 16 ? int2 : domain.bits === 32 ? int4 : int8)
		case "boolean":
			return Effect.succeed(bool)
		case "handle":
			return Effect.map(found(kit.rosters, domain.closed, "closed roster"), (roster) =>
				closedId(roster)
			)
		case "range":
			return Effect.succeed(domain.bits === 32 ? range(int4) : range(int8))
		case "domain":
			return found(kit.builtDomains, domain.name, "domain")
	}
}

/**
 * An integer domain: a DOMAIN over the integer type whose CHECK keeps its values in [min, max], built on the domain
 * builder's runtime path, since its name is known only at run time.
 */
const builtDomainOf = (
	domain: Extract<FieldDomain, { readonly kind: "domain" }>
): Effect.Effect<FieldBase> =>
	Effect.sync(() => {
		const wide = domain.bits === 64
		const integer = domain.bits === 16 ? int2 : domain.bits === 32 ? int4 : int8
		const low = wide ? BigInt(domain.min) : domain.min
		const high = wide ? BigInt(domain.max) : domain.max
		return domainField(domain.name, integer, (v: unknown) => compute.between(v, low, high))
	})

/**
 * The base's integer builtDomains by name, each built once from its domain: a relation's field and a context's field of
 * one domain are the one domain, as two builtDomains of one name would be two DOMAINs of one name.
 */
const builtDomainsOf = (base: BaseSpec): Effect.Effect<Readonly<Record<string, FieldBase>>> =>
	Effect.gen(function* () {
		const domains = Arr.flatMap([...base.relations, ...base.contexts], (owner) =>
			Arr.filterMap(owner.fields, (f) =>
				f.domain.kind === "domain" ? Result.succeed(f.domain) : Result.failVoid
			)
		)
		const builtDomains: Record<string, FieldBase> = {}
		const declared = new Map<string, Extract<FieldDomain, { readonly kind: "domain" }>>()
		for (const domain of domains) {
			const first = Option.fromNullishOr(declared.get(domain.name))
			if (Option.isNone(first)) {
				declared.set(domain.name, domain)
				builtDomains[domain.name] = yield* builtDomainOf(domain)
			} else if (
				first.value.bits !== domain.bits ||
				first.value.min !== domain.min ||
				first.value.max !== domain.max
			) {
				return yield* Effect.die(
					new Error(`the base declares the domain ${domain.name} twice, differently`)
				)
			}
		}
		return builtDomains
	})

/**
 * A context field's value: a field of the domains a context admits (docs/access.md "Permissions": text, uuid, boolean, the integer
 * types, builtDomains over them and closed handles). A domain is built on the domain builder's runtime path, whose
 * value is no `ContextField` by its type, so a context is built as a JavaScript caller builds one (contextOf).
 */
const contextFieldOf = (domain: FieldDomain, kit: Kit): Effect.Effect<unknown> => {
	switch (domain.kind) {
		case "uuid":
		case "text":
		case "integer":
		case "boolean":
		case "handle":
		case "domain":
			return fieldOf(domain, kit)
		case "range":
			return Effect.die(
				new Error(`a context field of a ${domain.kind} domain, which no context admits`)
			)
	}
}

/** A context value, as the library recognizes one: what `context` built. */
const isContext = (value: unknown): value is AnyContext => contextDescOf(value) !== undefined

/** The domain of a field of a relation of the base. */
export const domainOf = (
	base: BaseSpec,
	relationName: string,
	field: string
): Effect.Effect<FieldDomain> => {
	const domain = fieldDomain(base, { kind: "ordinary", name: relationName }, field)
	return domain === undefined
		? Effect.die(new Error(`the base declares no field ${relationName}.${field}`))
		: Effect.succeed(domain)
}

const recordOf = <A>(
	fields: ReadonlyArray<FieldSpec>,
	build: (domain: FieldDomain) => Effect.Effect<A>
): Effect.Effect<Record<string, A>> =>
	Effect.map(
		Effect.forEach(fields, (f) => Effect.map(build(f.domain), (value) => [f.name, value] as const)),
		Rec.fromEntries
	)

const relationOf = (spec: RelationSpec, kit: Kit): Effect.Effect<BuiltRelation, RealizeRefused> =>
	Effect.gen(function* () {
		const fields = yield* recordOf(spec.fields, (domain) => fieldOf(domain, kit))
		const primary = yield* nonEmpty(spec.key, `the primary key of ${spec.name}`)
		return yield* attempt(`relation ${spec.name}`, () =>
			relationBuilder(spec.name, fields, primary, [])
		)
	})

/** A context of the spec, built by context.claims from its fields, or context.claim from its claim object's key and fields. */
const contextOf = (spec: ContextSpec, kit: Kit): Effect.Effect<AnyContext, RealizeRefused> =>
	Effect.gen(function* () {
		const fields = yield* recordOf(spec.fields, (domain) => contextFieldOf(domain, kit))
		const claim = spec.claim
		const value = yield* attempt<unknown>(`context ${spec.name}`, (): unknown =>
			claim.kind === "top-level"
				? Reflect.apply(context.claims, undefined, [spec.name, fields])
				: Reflect.apply(context.claim, undefined, [spec.name, claim.key, fields])
		)
		return isContext(value)
			? value
			: yield* Effect.die(new Error(`context ${spec.name} built no context`))
	})

interface Space {
	readonly base: BaseSpec
	readonly relations: Readonly<Record<string, BuiltRelation>>
	readonly closed: Readonly<Record<string, BuiltClosed>>
}

/**
 * A side of a law: its relation, selected by its selector's values when it fixes any (each field equal to its value,
 * carried as the field's domain stores it), on its paired fields.
 */
const sideOf = (space: Space, side: SideSpec) =>
	Effect.gen(function* () {
		const r = yield* found(space.relations, side.relation, "relation")
		const fields = yield* nonEmpty(side.fields, `a side of ${side.relation}`)
		const where = yield* Effect.forEach(Rec.toEntries(side.where), ([field, value]) =>
			Effect.map(
				domainOf(space.base, side.relation, field),
				(domain) => [field, carrierOf(domain, value)] as const
			)
		)
		const [first, ...rest] = where
		return first === undefined
			? on(r, ...nonEmptyArgumentsOf(fields))
			: on(
					select(r, (row) => selectorOf(row, [first, ...rest])),
					...nonEmptyArgumentsOf(fields)
				)
	})

/**
 * The statement of one law spec. A coverage is a containment between two sides each ending in its range field, the
 * spec's sides holding their scalars alone (docs/schema.md "Rules": `contained` between two `range` fields).
 */
const lawOf = (space: Space, law: LawSpec): Effect.Effect<Statement, RealizeRefused> =>
	Effect.gen(function* () {
		switch (law.kind) {
			case "key": {
				const r = yield* found(space.relations, law.relation, "relation")
				const fields = yield* nonEmpty(law.fields, `a key of ${law.relation}`)
				return yield* attempt(`key of ${law.relation}`, () =>
					key(on(r, ...nonEmptyArgumentsOf(fields)))
				)
			}
			case "rangeKey": {
				const r = yield* found(space.relations, law.relation, "relation")
				const fields = yield* nonEmpty(
					law.rangeAt === "first" ? [law.range, ...law.scalars] : [...law.scalars, law.range],
					`a range key of ${law.relation}`
				)
				return yield* attempt(`range key of ${law.relation}`, () =>
					key(on(r, ...nonEmptyArgumentsOf(fields)))
				)
			}
			case "check": {
				const r = yield* found(space.relations, law.relation, "relation")
				const domains = yield* Effect.map(
					Effect.forEach(fieldsOf(law.predicate), (field) =>
						Effect.map(
							domainOf(space.base, law.relation, field),
							(domain) => [field, domain] as const
						)
					),
					Rec.fromEntries
				)
				return yield* attempt(`check ${law.name}`, () =>
					check(law.name, r, (row) => predicateOf(row, law.predicate, domains))
				)
			}
			case "contained": {
				const source = yield* sideOf(space, law.source)
				const target = yield* sideOf(space, law.target)
				return yield* attempt(`containment of ${law.source.relation}`, () =>
					contained(source, target)
				)
			}
			case "covered": {
				const source = yield* sideOf(space, {
					...law.source,
					fields: Arr.append(law.source.fields, law.range.source)
				})
				const target = yield* sideOf(space, {
					...law.target,
					fields: Arr.append(law.target.fields, law.range.target)
				})
				return yield* attempt(`coverage of ${law.source.relation}`, () => contained(source, target))
			}
		}
	})

const fieldsOf = (predicate: RowPredicate): ReadonlyArray<string> =>
	predicate.kind === "compare" ? [predicate.field] : Arr.flatMap(predicate.parts, fieldsOf)

type Row = RowScalars<BuiltRelation>

type RowTerm = NonNullable<Row[string]>

const compared = (
	op: RowPredicate & { readonly kind: "compare" },
	term: RowTerm,
	literal: number
): Predicate => {
	switch (op.op) {
		case "<":
			return Logic.lt(term, literal)
		case "<=":
			return Logic.le(term, literal)
		case "=":
			return Logic.eq(term, literal)
		case "<>":
			return Logic.ne(term, literal)
		case ">=":
			return Logic.ge(term, literal)
		case ">":
			return Logic.gt(term, literal)
	}
}

const comparedWide = (
	op: RowPredicate & { readonly kind: "compare" },
	term: RowTerm,
	literal: bigint
): Predicate => {
	switch (op.op) {
		case "<":
			return Logic.lt(term, literal)
		case "<=":
			return Logic.le(term, literal)
		case "=":
			return Logic.eq(term, literal)
		case "<>":
			return Logic.ne(term, literal)
		case ">=":
			return Logic.ge(term, literal)
		case ">":
			return Logic.gt(term, literal)
	}
}

/**
 * A selection's predicate over the row of a relation built at run time: each selected field equal to its value,
 * conjoined, a boolean field the predicate it is itself, held for true and negated for false, never compared with a
 * literal. A field the relation does not hold is a defect of the caller's spec.
 */
export const selectorOf = (
	row: Row,
	where: Arr.NonEmptyReadonlyArray<readonly [string, unknown]>
): Predicate =>
	Logic.and(
		Arr.map(where, ([field, value]) => {
			const term = row[field]
			if (term === undefined) {
				throw new Error(`a selector reads ${field}, which its relation does not hold`)
			}
			if (typeof value === "boolean") {
				return value ? compute.and([term]) : compute.not(term)
			}
			return Logic.eq(term, value)
		})
	)

/** A row check's predicate over the row's scalars: each comparison's literal typed by its field. */
const predicateOf = (
	row: Row,
	predicate: RowPredicate,
	domains: Readonly<Record<string, FieldDomain>>
): Predicate => {
	if (predicate.kind === "and") {
		return Logic.and(Arr.map(predicate.parts, (part) => predicateOf(row, part, domains)))
	}
	const term = row[predicate.field]
	const domain = domains[predicate.field]
	if (term === undefined || domain === undefined) {
		throw new Error(`a row check reads ${predicate.field}, which its relation does not hold`)
	}
	return isWide(domain)
		? comparedWide(predicate, term, BigInt(predicate.value))
		: compared(predicate, term, predicate.value)
}

/**
 * The base schema of a spec under `name`, with the values its rules match: what an installation's roles are built over, and what a test builds a rule set over (describe.ts definitionOf).
 */
export const buildBase = (
	spec: BaseSpec,
	name: string
): Effect.Effect<BuiltBase & { readonly laws: ReadonlyArray<Statement> }, RealizeRefused> =>
	Effect.gen(function* () {
		const rosters: Record<string, BuiltClosed> = {}
		for (const c of spec.closed) {
			rosters[c.name] = yield* attempt(`closed ${c.name}`, () =>
				closedBuilder(c.name, c.members, "ordered", [])
			)
		}
		const kit: Kit = { rosters, builtDomains: yield* builtDomainsOf(spec) }
		const relations: Record<string, BuiltRelation> = {}
		for (const r of spec.relations) {
			relations[r.name] = yield* relationOf(r, kit)
		}
		const space: Space = { base: spec, relations, closed: rosters }
		const open = yield* Effect.forEach(
			Arr.filter(spec.relations, (r) => r.mutability === "mutable"),
			(r) => found(relations, r.name, "relation")
		)
		const mutables = yield* attempt("the open relations", () => opened(open))
		const races = yield* Effect.forEach(
			Arr.filter(spec.relations, (r) => r.mutability === "raced"),
			(r) =>
				Effect.flatMap(found(relations, r.name, "relation"), (relation) =>
					attempt(`race(${r.name})`, () => race(relation))
				)
		)
		const laws = yield* Effect.forEach(spec.laws, (law) => lawOf(space, law))
		const contexts: Record<string, AnyContext> = {}
		for (const c of spec.contexts) {
			contexts[c.name] = yield* contextOf(c, kit)
		}
		const declared: Record<string, AnyRelation | AnyClosed> = { ...rosters, ...relations }
		const base: AnySchema = yield* attempt(`schema ${name}`, () =>
			schema(name, Rec.values(declared), [...mutables, ...races, ...laws])
		)
		return { base, relations, closed: rosters, contexts, laws }
	})

interface BuiltBase {
	readonly base: AnySchema
	readonly relations: Readonly<Record<string, BuiltRelation>>
	readonly closed: Readonly<Record<string, BuiltClosed>>
	readonly contexts: Readonly<Record<string, AnyContext>>
}

/** A whole entry's value: the base's relation or closed roster of that name. */
const wholeOf = (made: BuiltBase, name: string): Effect.Effect<EntryValue> => {
	const value = made.relations[name] ?? made.closed[name]
	return value === undefined
		? Effect.die(new Error(`a whole entry of ${name}, which the base does not declare`))
		: Effect.succeed(value)
}

/** The values a rule over a built base matches: its rosters and relations, and its contexts. */
export const sourcesOf = (made: BuiltBase): RuleSources => ({
	relations: { ...made.closed, ...made.relations },
	contexts: made.contexts
})

const roleOf = (spec: InstallSpec, made: BuiltBase, r: RoleSpec) =>
	Effect.gen(function* () {
		const entries: Record<string, EntryValue> = {}
		for (const [name, entry] of Rec.toEntries(r.entries)) {
			entries[name] =
				entry.kind === "whole"
					? yield* wholeOf(made, entry.relation)
					: yield* definitionOf(
							spec.base,
							sourcesOf(made),
							entry.rules,
							made.base,
							`entry ${r.name}.${name}`
						)
		}
		/** The contexts the role declares: the model's roles declare exactly the contexts their relations read. */
		const contexts: Array<AnyContext> = []
		for (const c of contextsRead(spec.base, r)) {
			const built = made.contexts[c.name]
			if (built === undefined) {
				return yield* Effect.die(new Error(`context ${c.name}, which the base does not declare`))
			}
			contexts.push(built)
		}
		/** Whether the role's entry writes an open relation, which its write list names; it inserts into every other
		 * relation it writes by its insert list, as the model's grants hold it (session/catalog.ts holdsTable). */
		const open = (entry: string): boolean => {
			const w = writtenNamed(spec.base, r, entry)
			return w !== undefined && relationSpecOf(spec.base, w.target)?.mutability === "mutable"
		}
		const value: BuiltRole = yield* attempt(`role ${r.name}`, () =>
			role(made.base, r.name, entries, {
				writes: Rec.fromEntries(
					Arr.map(r.write, (e) => [e, open(e) ? "write" : "insert"] as const)
				),
				contexts,
				scope: {}
			})
		)
		return value
	})

/**
 * An installation's base and its roles, built through the public builders under the declared schema name `name`, no
 * role in a login yet: a role is in exactly one login, so the logins are built by whoever states what they serve.
 */
export interface BuiltWorlds {
	readonly made: BuiltBase & { readonly laws: ReadonlyArray<Statement> }
	readonly roles: Readonly<Record<string, BuiltRole>>
}

/** The base and roles of an installation (BuiltWorlds). */
export const buildWorlds = (
	spec: InstallSpec,
	name: string
): Effect.Effect<BuiltWorlds, RealizeRefused> =>
	Effect.gen(function* () {
		const made = yield* buildBase(spec.base, name)
		const roles: Record<string, BuiltRole> = {}
		for (const r of spec.roles) {
			roles[r.name] = yield* roleOf(spec, made, r)
		}
		return { made, roles }
	})

/**
 * The builds of installations under their own base names, kept by the InstallSpec value each was built from: a suite's
 * fixed installations are the same values case after case, so each is built once per process and every later case
 * shares the build (the values the builders return are immutable); a generated installation is a value of its own,
 * built for its case alone. Keyed by the value's identity, so an entry goes with its value.
 */
const baseBuilds = new WeakMap<InstallSpec, Effect.Effect<Built, RealizeRefused>>()

/**
 * `spec` built under its base's own name (buildInstall), once per process for each InstallSpec value (baseBuilds): the
 * build every realization, naming and catalog check of an installation reads before it is installed under its case's
 * name.
 */
export const baseBuild = (spec: InstallSpec): Effect.Effect<Built, RealizeRefused> =>
	Effect.suspend(() =>
		Option.match(Option.fromUndefinedOr(baseBuilds.get(spec)), {
			onSome: (held) => held,
			onNone: () => {
				const held = buildInstall(spec, spec.base.name).pipe(Effect.cached, Effect.runSync)
				baseBuilds.set(spec, held)
				return held
			}
		})
	)

/**
 * Every value of an installation, built through the public builders under the declared schema name `name`: its base and
 * roles (buildWorlds), its logins, each serving no workload, and its logins as the installation is drafted with them
 * (Built `drafting`).
 */
export const buildInstall = (
	spec: InstallSpec,
	name: string
): Effect.Effect<Built, RealizeRefused> =>
	Effect.gen(function* () {
		const { made, roles } = yield* buildWorlds(spec, name)
		const specs = Rec.fromEntries(Arr.map(spec.roles, (r) => [r.name, r] as const))
		const logins: Record<string, BuiltLogin> = {}
		const drafting: Array<AnyLogin> = []
		for (const l of spec.logins) {
			const members = yield* Effect.forEach(l.roles, (r) => found(roles, r, "role"))
			logins[l.name] = yield* attempt(`login ${l.name}`, () =>
				login(made.base, l.name, members, {
					connections: 1000,
					sla: { millis: 600_000 },
					workload: []
				})
			)
			const serving = yield* Effect.forEach(l.roles, (r) =>
				Effect.gen(function* () {
					const role = yield* found(specs, r, "role spec")
					const value = yield* roleOf(spec, made, role)
					const reads = yield* servedReads(spec.base, role, value)
					const writes = yield* servedWrites(spec.base, role, value)
					const served = yield* attempt(`the programs of role ${r}`, () =>
						workload(value, { ...reads, ...writes })
					)
					return { value, served }
				})
			)
			const drafted = yield* attempt(`login ${l.name} as the installation is drafted`, () =>
				login(
					made.base,
					l.name,
					Arr.map(serving, (s) => s.value),
					{
						connections: 1000,
						sla: { millis: 600_000 },
						workload: Arr.map(serving, (s) => s.served)
					}
				)
			)
			drafting.push(drafted)
		}
		return {
			base: made.base,
			relations: made.relations,
			closed: made.closed,
			contexts: made.contexts,
			laws: made.laws,
			roles,
			logins,
			drafting
		}
	})
