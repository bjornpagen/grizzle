import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { admitHostKey } from "#compiler/core/brand.ts"
import { orThrow } from "#compiler/core/canonical.ts"
import { type ClockUnit, isClockUnit } from "#compiler/core/clock.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import { hostRead } from "#compiler/core/host.ts"
import { ProgramName } from "#compiler/core/ids.ts"
import { deepFreeze, hasProperties, isPlainRecord } from "#compiler/core/record.ts"
import { type ClockBinding, noClock } from "#compiler/ir/clock.ts"
import {
	declaredNameAt,
	type ProgramDesc,
	type QueryDesc,
	type WorkloadDesc
} from "#compiler/ir/desc.ts"
import {
	type BuiltQuery,
	parseBuiltQuery,
	levelSchema,
	type Over,
	parseOver,
	parseWorkloadSchema,
	type WorkloadSchema
} from "#compiler/program/input.ts"
import { isKeyPosition, type KeyPosition, keyLookup } from "#compiler/query/build/key.ts"
import {
	isOrderedValue,
	isQueryValue,
	type OrderedValue,
	type QueryValue
} from "#compiler/query/build/query.ts"
import { builderLoc, builderRefusal, malformed } from "#compiler/schema/protocol.ts"
import type { Answered, Clocked, Loaded, Paged, Workload } from "#compiler/types/db/workload.ts"
import {
	type ChangeSetValue,
	isChangeSetValue,
	type ParsedChangeSet,
	parseChangeSet
} from "#compiler/write/changeset/value.ts"

/**
 * A read's Description as its member serves it, which reads no clock: live (`query`), or answered at its call's instant
 * alone (`answered`), where answered(...) made its member (answeredMember).
 */
type UnclockedReadDesc = Extract<ProgramDesc, { readonly kind: "query" | "answered" }>

/**
 * A query or ordered query's Description as its member serves it (UnclockedReadDesc), or, where its member binds
 * parameters to the database's clock (clocked), the answered read under that binding, never live, since time passing
 * is no change: the one place a read's liveness and its clock are stated.
 */
export type ReadDesc =
	| UnclockedReadDesc
	| {
			readonly kind: "clocked"
			readonly clock: ClockBinding
			readonly program: Extract<ProgramDesc, { readonly kind: "answered" }>
	  }

/**
 * How a read member is called: `live`, its watch woken by each change of its footprint, or `answered`, at its call's
 * instant alone, never live.
 */
export type ReadCalled = "live" | "answered"

/** How a read is called, read off its Description (ReadDesc): answered where its program is, a clocked read's too. */
export const readCalled = (desc: ReadDesc): ReadCalled => {
	const program = desc.kind === "clocked" ? desc.program : desc
	switch (program.kind) {
		case "query":
			return "live"
		case "answered":
			return "answered"
	}
}

/**
 * A read program value of a workload, by kind, as the builders made it, with its query parsed once where its workload
 * was built (`input`, program/input.ts BuiltQuery), which every compile of it reads, and its Description (ReadDesc): a
 * query, an ordered query read only, or one that pages (paged), whose Description is its ordered query's, which a clock
 * never reads.
 */
type ReadValue =
	| {
			readonly kind: "query"
			readonly value: QueryValue
			readonly input: BuiltQuery
			readonly desc: ReadDesc
	  }
	| {
			readonly kind: "ordered"
			readonly value: OrderedValue
			readonly input: BuiltQuery
			readonly desc: ReadDesc
	  }
	| {
			readonly kind: "paged"
			readonly value: OrderedValue
			readonly input: BuiltQuery
			readonly desc: UnclockedReadDesc
	  }

/**
 * A program value of a workload, by kind, as the builders made it, with its Description: a read or a ChangeSet, parsed
 * once where its workload was built (`change`, write/changeset/value.ts ParsedChangeSet), which every compile of it reads.
 */
type ProgramValue =
	| ReadValue
	| {
			readonly kind: "changeSet"
			readonly value: ChangeSetValue
			readonly change: ParsedChangeSet
			readonly desc: Extract<ProgramDesc, { readonly kind: "changeSet" | "loaded" }>
			readonly clock: ClockBinding
	  }

/**
 * One program of a workload, by kind, as `grizzle generate` compiles it: a query or ordered query value, or a key,
 * which reads through its lookup query (query/build/key.ts keyQuery) at the key position the workload admitted, built
 * once over the workload's schema, the query every role the workload runs on compiles, each a read, answered where it
 * is answered(...) (answeredMember) or clocked, live otherwise (ReadCalled), each run as one statement READ COMMITTED
 * READ ONLY, and a ChangeSet value, each with the Description the migration generator plans (a key's is its lookup's).
 */
export type WorkloadProgram = { readonly name: ProgramName } & (
	| ReadValue
	| {
			readonly kind: "key"
			readonly target: KeyPosition
			readonly query: QueryValue
			readonly input: BuiltQuery
			readonly desc: UnclockedReadDesc
	  }
	| Extract<ProgramValue, { readonly kind: "changeSet" }>
)

/**
 * A workload value parsed, once, where workload(...) built it: the schema or role it is over (program/input.ts
 * WorkloadSchema), its Description, and its programs in its record's order, each parsed (WorkloadProgram). What a
 * login admits (program/workload/login.ts admitOptions) and every compile of the login's workloads reads; nothing
 * past it reads a workload value again.
 */
export interface ParsedWorkload {
	readonly schema: WorkloadSchema
	readonly desc: WorkloadDesc
	readonly programs: ReadonlyArray<WorkloadProgram>
}

const states = new WeakMap<object, ParsedWorkload>()

const label = "workload"

/** One program value with its Description, and the schema or fragment it was written over. */
interface ProgramFound {
	readonly program: ProgramValue
	readonly schema: Over
}

/**
 * A query or ordered query value, parsed (program/input.ts parseBuiltQuery), as `program` names it with its parse, and the
 * schema it was written over.
 */
const queryFound = (
	program: (input: BuiltQuery) => ProgramValue,
	value: QueryValue | OrderedValue
): ProgramFound => {
	const input = orThrow(parseBuiltQuery(value))
	return { program: program(input), schema: input.schema }
}

/** The ordered query each value paged(...) made pages (pagedMember). */
const pagedValues = new WeakMap<
	object,
	{ readonly value: OrderedValue; readonly input: BuiltQuery }
>()

/**
 * paged(ordered): the workload member that pages `ordered`, an ordered query, as well as reading it: its handle pages
 * (`db.workload.<name>.page`), and the layer compiles its page template once, at startup. A plain ordered member reads
 * only, and no page template is compiled for it. The ordered query is parsed here, once (program/input.ts
 * parseBuiltQuery), and its workload reads that parse. A value that is no ordered query, and one that spells a parent
 * variable of an attachment child, which no page reads, throw CompileError MalformedDescription synchronously, as
 * every builder refuses a value its signature forbids.
 */
export const pagedMember = <O>(ordered: O, ...extra: ReadonlyArray<unknown>): Paged<O> => {
	if (extra.length > 0) {
		throw malformed("paged", "paged(ordered): one argument")
	}
	if (!isOrderedValue(ordered)) {
		throw malformed("paged", "an ordered query, built by orderBy(...)")
	}
	const input = orThrow(parseBuiltQuery(ordered))
	const value: Paged<O> = Object.freeze({ paged: ordered })
	pagedValues.set(value, { value: ordered, input })
	return value
}

/** The program each value clocked(...) made serves, with the parameters it binds to the clock (clockedMember). */
const clockedValues = new WeakMap<
	object,
	{ readonly program: QueryValue | OrderedValue | ChangeSetValue; readonly clock: ClockBinding }
>()

/**
 * The binding `binding` states, read once at the boundary (core/host.ts hostRead) into a frozen copy of each parameter's
 * unit: a plain record of at least one declared parameter name, each to its entry (types/db/workload.ts ClockEntry), a
 * clock unit, or a plain record of a unit and a non-empty list of keys, each a value mintOf would take (core/brand.ts
 * admitHostKey), which a parameter of a consumer's domain needs, since the reading is cast to its domain at bind; or
 * the refusal of any other value. Whose each key is, and which parameter needs them, the types judge; the cast reads
 * none, so the copy holds each parameter's unit alone.
 */
const clockBinding = (binding: unknown): ClockBinding => {
	const refused = (): CompileError =>
		malformed(
			"clocked",
			'a binding of at least one declared parameter name to its entry: a clock unit, "micros" or "millis", or { unit, keys }, a consumer\'s domain\'s unit beside every key of its chain'
		)
	const read = hostRead(refused, () => {
		if (!isPlainRecord(binding)) {
			return Result.err(refused())
		}
		const copy: Record<string, ClockUnit> = {}
		const keys: Array<readonly [string, unknown]> = []
		for (const name of Object.keys(binding)) {
			const entry: unknown = binding[name]
			const unit = isPlainRecord(entry) ? entry["unit"] : entry
			const listed = isPlainRecord(entry) ? entry["keys"] : []
			if (
				!isClockUnit(unit) ||
				!declaredNameAt("workload", ["clock", name], name).ok ||
				(isPlainRecord(entry) &&
					(Object.keys(entry).length !== 2 || !Array.isArray(listed) || listed.length === 0))
			) {
				return Result.err(refused())
			}
			copy[name] = unit
			for (const key of Array.isArray(listed) ? listed : []) {
				keys.push([name, key])
			}
		}
		return Object.keys(copy).length > 0
			? Result.ok({ copy: Object.freeze(copy), keys })
			: Result.err(
					builderRefusal(
						"clocked",
						"clocked binds at least one parameter of the program to the database's clock"
					)
				)
	})
	const { copy, keys } = orThrow(read)
	for (const [name, key] of keys) {
		admitHostKey(key, `clocked key ${name}`)
	}
	return copy
}

/**
 * clocked(program, binding): the workload member that serves `program`, a query, an ordered query or a ChangeSet, with
 * each parameter `binding` names bound to the database's clock in its unit: the instant the call's transaction began,
 * transaction_timestamp(), one value in every statement of the call, which no call supplies, cast to the parameter's
 * type, a consumer's domain's under the keys its entry lists (clockBinding). A clocked read is an answered one
 * (answeredMember) with its clock, read at that instant and never live, since time passing is no change: its handle
 * answers `once` alone. Whether each name is a bigint parameter of the program is the compile's to judge (check/clock.ts
 * clockParams); a program that is none of the three, a paged one among them, and a binding of no parameter or of a
 * unit that is no clock unit throw CompileError MalformedDescription synchronously.
 */
export const clockedMember = <X, B>(
	program: X,
	binding: B,
	...extra: ReadonlyArray<unknown>
): Clocked<X, B> => {
	if (extra.length > 0) {
		throw malformed("clocked", "clocked(program, binding): two arguments")
	}
	const clock = clockBinding(binding)
	const served: unknown = program
	if (!isQueryValue(served) && !isOrderedValue(served) && !isChangeSetValue(served)) {
		throw malformed("clocked", "a query, an ordered query or a ChangeSet the builders made")
	}
	const value: Clocked<X, B> = Object.freeze({ clocked: program, clock: binding })
	clockedValues.set(value, { program: served, clock })
	return value
}

/** The ChangeSet each value loaded(...) made applies as a load (loadedMember). */
const loadedValues = new WeakMap<object, unknown>()

/**
 * loaded(changeSet): the workload member that applies the ChangeSet `changeSet` as a load (load/types.ts): many
 * documents' facts, each a call's facts of it, in one set-based apply under one lock per unit it writes, its laws checked
 * once over the apply. It is planned with its login's workload, in its role's world, and a login's Db has no handle of
 * it: only the installation's owner runs a load (@bjornpagen/grizzle/deploy apply). A value that is no ChangeSet, a
 * clocked one among them, throws CompileError MalformedDescription synchronously.
 */
export const loadedMember = <C>(changeSet: C, ...extra: ReadonlyArray<unknown>): Loaded<C> => {
	if (extra.length > 0) {
		throw malformed("loaded", "loaded(changeSet): one argument")
	}
	if (!isChangeSetValue(changeSet) || parseChangeSet(changeSet) === undefined) {
		throw malformed("loaded", "loaded takes a ChangeSet")
	}
	const value: Loaded<C> = Object.freeze({ loaded: changeSet })
	loadedValues.set(value, changeSet)
	return value
}

/** The read each value answered(...) made answers (answeredMember). */
const answeredValues = new WeakMap<object, unknown>()

/**
 * Whether `read` is a read answered(...) takes: a query, an ordered query, a paged(...) ordered query or a relation's
 * key, each known by what made it (its registration), so no property of the value is read and a caller's value, a
 * refusing proxy among them, runs none of its code.
 */
export const isAnswerableRead = (read: unknown): boolean =>
	(hasProperties(read) && pagedValues.has(read)) ||
	isQueryValue(read) ||
	isOrderedValue(read) ||
	isKeyPosition(read)

/**
 * answered(read): the workload member that answers `read`, a query, an ordered query, a paged(...) ordered query or a
 * relation's key, at its call's instant alone and never live: its handle holds `once`, its explains and no `watch`, and
 * over HTTP its answer is its reset, its upserts, its ready, then its end, since no change wakes it. Its workload plans
 * no footprint for it, so a login whose reads are all answered serves no live read and its layer needs no live source.
 * A clocked read is answered already, with its clock (clockedMember). A value that is no such read, a ChangeSet, a
 * clocked one and an answered member among them, throws CompileError MalformedDescription synchronously.
 */
export const answeredMember = <X>(read: X, ...extra: ReadonlyArray<unknown>): Answered<X> => {
	if (extra.length > 0) {
		throw malformed("answered", "answered(read): one argument")
	}
	if (!isAnswerableRead(read)) {
		throw malformed(
			"answered",
			"answered takes a read: a query, an ordered query, a paged one or a relation's key"
		)
	}
	const value: Answered<X> = Object.freeze({ answered: read })
	answeredValues.set(value, read)
	return value
}

/**
 * One program value, its Description and the schema it was written over, when it is a query, ordered query, paged
 * ordered query, clocked or ChangeSet value; undefined otherwise. A read's Description is `served` of its query's: live,
 * or answered where its member is answered(...); a clocked read's is its answered query under its clock.
 */
const programDescOf = (
	program: unknown,
	served: (query: QueryDesc) => UnclockedReadDesc
): ProgramFound | undefined => {
	const clocked = hasProperties(program) ? clockedValues.get(program) : undefined
	if (clocked !== undefined) {
		return clockedFound(clocked.program, clocked.clock)
	}
	const paged = hasProperties(program) ? pagedValues.get(program) : undefined
	if (paged !== undefined) {
		const { value, input } = paged
		return {
			program: { kind: "paged", value, input, desc: served(input.desc) },
			schema: input.schema
		}
	}
	return valueFound(program, served, noClock)
}

/**
 * A query, ordered query or ChangeSet value with its Description and the schema it was written over: a read's
 * Description `desc` of its query's, a ChangeSet's its own with its member binding `clock`; undefined for any other.
 */
const valueFound = (
	program: unknown,
	desc: (query: QueryDesc) => ReadDesc,
	clock: ClockBinding
): ProgramFound | undefined => {
	if (isQueryValue(program)) {
		return queryFound(
			(input) => ({ kind: "query", value: program, input, desc: desc(input.desc) }),
			program
		)
	}
	if (isOrderedValue(program)) {
		return queryFound(
			(input) => ({ kind: "ordered", value: program, input, desc: desc(input.desc) }),
			program
		)
	}
	return changeSetFound(program, clock, "changeSet")
}

/**
 * A ChangeSet value with its Description and the schema it was built over, its member binding `clock`, served as `served`
 * names: a ChangeSet called once a call, or one applied as a load (loadedMember).
 */
const changeSetFound = (
	program: unknown,
	clock: ClockBinding,
	served: "changeSet" | "loaded"
): ProgramFound | undefined => {
	const change = parseChangeSet(program)
	if (change === undefined || !isChangeSetValue(program)) {
		return undefined
	}
	const over = orThrow(parseOver(change.over.value))
	return {
		program: {
			kind: "changeSet",
			value: program,
			change,
			desc: { kind: served, changeSet: change.desc },
			clock
		},
		schema: over
	}
}

/**
 * The program a clocked member serves, with its Description and the schema it was written over: a query or ordered
 * query answered at its call's instant alone under its binding, or a ChangeSet with its binding.
 */
const clockedFound = (
	program: QueryValue | OrderedValue | ChangeSetValue,
	clock: ClockBinding
): ProgramFound | undefined =>
	valueFound(
		program,
		(query): ReadDesc => ({ kind: "clocked", clock, program: { kind: "answered", query } }),
		clock
	)

/**
 * The Description a workload records of a program: a read's as its member serves it (ReadDesc), and a ChangeSet's own,
 * or, where its member binds parameters to the clock, the ChangeSet under that binding (ir/desc.ts ProgramDesc clocked).
 */
const workloadDescOf = (program: WorkloadProgram): ProgramDesc => {
	switch (program.kind) {
		case "changeSet": {
			const desc = program.desc
			switch (desc.kind) {
				case "changeSet":
					return Object.keys(program.clock).length > 0
						? { kind: "clocked", clock: program.clock, program: desc }
						: desc
				case "loaded":
					return desc
			}
		}
		case "query":
		case "ordered":
		case "paged":
		case "key":
			return program.desc
	}
}

/**
 * One named program of a workload over `schema`, or the refusal of a value that is none: a query, ordered query or
 * ChangeSet over a level of the schema (program/input.ts levelSchema, whose refusal it throws as it stands, OutsideRole
 * among them), or a key of a relation of it, whose lookup query is built over the schema; a read answered where
 * answered(...) made it (answeredMember).
 */
const workloadProgram = (
	name: ProgramName,
	program: unknown,
	schema: unknown,
	built: WorkloadSchema
): WorkloadProgram => {
	const loaded = hasProperties(program) ? loadedValues.get(program) : undefined
	if (loaded !== undefined) {
		const found = defined(
			changeSetFound(loaded, noClock, "loaded"),
			"a ChangeSet loaded(...) admitted"
		)
		orThrow(levelSchema(found.schema, built, builderLoc(label, ["programs", name])))
		return { name, ...found.program }
	}
	const answered = hasProperties(program) ? answeredValues.get(program) : undefined
	const read = answered === undefined ? program : answered
	const served = (query: QueryDesc): UnclockedReadDesc =>
		answered === undefined ? { kind: "query", query } : { kind: "answered", query }
	const found = programDescOf(read, served)
	if (found !== undefined) {
		orThrow(levelSchema(found.schema, built, builderLoc(label, ["programs", name])))
		return { name, ...found.program }
	}
	const lookup = keyLookup(schema, read)
	if (lookup === undefined) {
		throw malformed(
			label,
			`program ${JSON.stringify(name)}: a query, an ordered query, a paged ordered query, a ChangeSet, a clocked one of them, a relation's key or an answered read the builders made`
		)
	}
	const input = orThrow(parseBuiltQuery(lookup.query))
	return {
		name,
		kind: "key",
		target: lookup.target,
		query: lookup.query,
		input,
		desc: served(input.desc)
	}
}

/** A shallow copy of a record's own enumerable string-keyed members, in their order, as Object.keys lists them. */
const copyRecord = <P extends object>(record: P): P => {
	const copy = { ...record }
	for (const key of Object.getOwnPropertySymbols(copy)) {
		Reflect.deleteProperty(copy, key)
	}
	return copy
}

/**
 * workload(schema, programs): the exported query workload as a value.
 *
 * The workload is an application artifact naming, by name, the queries, ordered queries, ChangeSets and relation keys
 * the application runs, which a login owns (schema/world.ts loginBuilder): `grizzle generate` compiles each once, into
 * the login's served file, and a Db reaches it as `db.workload.<name>`. Its WorkloadDesc holds every program. Like
 * every builder, workload is pure and synchronous and records a
 * Description: the value is frozen, exposes `schema` and `programs` exactly as given, and carries its
 * WorkloadDesc privately, so the migration generator reads the schema and the workload together (program/workload/compile.ts).
 * A malformed argument the TypeScript signature already forbids, from a JavaScript caller, throws CompileError
 * MalformedDescription synchronously: a schema that schema(...), schema.extend(...) or role(...) did not build, a
 * programs argument that is not a plain object, an empty name, or a program that is not a query, ordered query or
 * ChangeSet over a level of the schema (program/schema.ts levelSchema: a full role's base among them), nor a key of a
 * relation of it (query/build/key.ts). Every semantic diagnostic is the workload compiler's.
 */
export const workload = <S, P extends object>(
	schema: S,
	programs: P,
	...extra: ReadonlyArray<unknown>
): Workload<S, P> => {
	if (extra.length > 0) {
		throw malformed(label, "workload(schema, programs): two arguments")
	}
	const built = orThrow(parseWorkloadSchema(schema, builderLoc(label, [])))
	/**
	 * The caller's record is read once at the boundary (core/host.ts hostRead), its prototype and then its members into
	 * the copy the value holds: a record whose reading throws is refused, never escaping as a defect.
	 */
	const read = orThrow(
		hostRead(
			() =>
				malformed(label, "programs: a plain object of named programs whose reading throws nothing"),
			() =>
				isPlainRecord(programs)
					? Result.ok(copyRecord(programs))
					: Result.err(malformed(label, "programs: a plain object of named programs"))
		)
	)
	const descs: Record<string, ProgramDesc> = {}
	const named = read
	const entries: Array<WorkloadProgram> = []
	for (const name of Object.keys(named)) {
		const program = workloadProgram(ProgramName(name), named[name], schema, built)
		entries.push(program)
		Object.defineProperty(descs, name, {
			value: workloadDescOf(program),
			enumerable: true,
			writable: true,
			configurable: true
		})
	}
	/** A role's workload is its base's: its programs plan the base's indexes. */
	const base = built.kind === "role" ? built.desc.base.name : built.desc.name
	for (const name of Object.keys(descs)) {
		orThrow(declaredNameAt("workload", ["programs", name], name))
	}
	const desc: WorkloadDesc = deepFreeze({ schema: base, programs: descs })
	const value: Workload<S, P> = Object.freeze({ schema, programs: Object.freeze(named) })
	states.set(value, { schema: built, desc, programs: entries })
	return value
}

/**
 * The parse of a workload value workload(...) built (ParsedWorkload), or undefined for any other value: the one door a
 * workload value passes, where a login admits it (program/workload/login.ts admitOptions).
 */
export const parseWorkload = (value: unknown): ParsedWorkload | undefined =>
	hasProperties(value) ? states.get(value) : undefined
