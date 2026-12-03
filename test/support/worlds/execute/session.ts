import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import { defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Option, Predicate, Record as Rec, type Ref, Result } from "effect"
import type { ServedDbContext } from "#adapter/db/context.ts"
import type { ReadError } from "#adapter/errors/execution.ts"
import { type ServedCompiler, servedCompiler, type ServedRefusal } from "#adapter/public/compile.ts"
import type { DecodedRow } from "#adapter/reader/stream.ts"
import type { LoadedMember } from "#adapter/served/load.ts"
import { type CompileError, isCompileError } from "#compiler/core/errors.ts"
import { type Anchor, type KeyFields, keyOf } from "#compiler/live/index.ts"
import { pagedMember, workload } from "#compiler/program/workload/value.ts"
import { int2, int4, int8 } from "#compiler/public/fields.ts"
import { queryOver, type QueryValue, varsOver } from "#compiler/query/build/query.ts"
import type { FinishedValue, RuleValue } from "#compiler/query/build/rule.ts"
import { compute } from "#compiler/scalar/compute/builders.ts"
import type { ServedFile } from "#compiler/served/forms.ts"
import { regexField } from "#compiler/text/field.ts"
import type { AnyLogin, LoginRole } from "#compiler/types/schema/world.ts"
import { changeSetOver, type ChangeSetValue } from "#compiler/write/changeset/value.ts"
import type { DeltaValue } from "#compiler/write/delta/source.ts"
import type { TestCompileOptions } from "#test/support/compile.ts"
import { Id } from "#test/support/ids.ts"
import { argumentsOf } from "#test/support/list.ts"
import { flown } from "#test/support/read-calls.ts"
import { answeredPrograms, applicationOf } from "#test/support/served-db.ts"
import {
	artifactsAgree,
	type Delivery,
	type MemberReader,
	onceAgrees,
	readerOf,
	servedMembers,
	sidedMembers
} from "#test/support/worlds/execute/artifacts.ts"
import type { BuiltRole } from "#test/support/worlds/execute/build.ts"
import { headDomains } from "#test/support/worlds/execute/describe.ts"
import { carrierOf, factOfRow } from "#test/support/worlds/execute/host.ts"
import { errorStory, errorTexts, type Found } from "#test/support/worlds/execute/leak.ts"
import {
	applied,
	applyFailed,
	type RefusalReader,
	readFailed
} from "#test/support/worlds/execute/observe.ts"
import { attempt, type RealizeRefused } from "#test/support/worlds/execute/refused.ts"
import { pooled } from "#test/support/worlds/generate/domain.ts"
import { headingOf } from "#test/support/worlds/generate/entries.ts"
import { entryKey, keyWithout } from "#test/support/worlds/generate/keys.ts"
import {
	attachedField,
	flattened,
	reachFields,
	readsAsUnion
} from "#test/support/worlds/model/reads.ts"
import { compileRefused } from "#test/support/worlds/model/session/apply.ts"
import { relationSpecOf } from "#test/support/worlds/model/session/state.ts"
import { deletable, writtenNamed } from "#test/support/worlds/model/session/writes.ts"
import { textDomain } from "#test/support/worlds/model/text.ts"
import type {
	BaseSpec,
	DeclaredRead,
	EntryOp,
	FieldDomain,
	HostFact,
	Observation,
	PageFrom,
	ReadBack,
	ReadVia,
	RoleSpec,
	HostValue
} from "#test/support/worlds/model/types.ts"

/** What an action did, with every text of the refusal behind it, for the leak scan. */
export interface Seen {
	readonly observation: Observation
	readonly found: ReadonlyArray<Found>
	/** What a report tells of the error behind the observation (leak.ts errorStory), none for an outcome no error carried. */
	readonly told: ReadonlyArray<string>
}

export const seen = (observation: Observation): Seen => ({ observation, found: [], told: [] })

export const refusedWith = (observation: Observation, error: unknown): Seen => ({
	observation,
	found: errorTexts(error),
	told: errorStory(error)
})

/**
 * A Db's session: its login and role, the base of the version it was opened at, whose snapshot it holds, with that
 * version's refusal reader, which its refusals' laws and refusing objects are read back by, and the Db's context, which
 * holds the pool of the layer it was opened on, the pool that serves it after a migration made another version current.
 * Each program an action runs is a member of the role's workload, compiled as generate compiles it into a served file
 * of the login under `snapshot`, the snapshot its layer's file was compiled under, each read answered
 * (served-db.ts answeredPrograms), then loaded as a layer loads it and run once on the Db's context
 * (adapter/db/handles.ts memberCalls); `compile` is the installation's allocation and codes, under which the read
 * differential compiles a read again (artifacts.ts). No action watches a read, and the installation was migrated
 * without the programs an action draws, so its snapshot's live source serves none of their watches.
 */
export interface DbSession {
	readonly kind: "db"
	readonly login: string
	readonly role: RoleSpec
	readonly base: BaseSpec
	readonly refusals: RefusalReader
	readonly value: BuiltRole
	/** The role reached through its login, whose served files the session's programs are compiled into. */
	readonly reached: LoginRole<BuiltRole, readonly []>
	readonly snapshot: unknown
	readonly compile: TestCompileOptions
	/** The Db's context, its pool's every lease recording the connection it holds in `backend` (pool.ts leaseRecording). */
	readonly ctx: ServedDbContext
	/**
	 * The backend of the connection this Db's lease holds, none between its leases: its own, never another Db's of the
	 * same login, whose pool serves both.
	 */
	readonly backend: Ref.Ref<Option.Option<number>>
}

/**
 * The compiles of each login under each snapshot, the JSON value of a snapshot.json (adapter/public/compile.ts
 * servedCompiler), by the login, then the snapshot: a template's world is planned once per worker (index.ts
 * versionPlanOf), so its logins' own files and every program each session of the worker's cases over it compiles
 * compile through one ServedCompiler, which makes each role's views and readers over the snapshot's installation once,
 * where each compile made every role's again. Held weakly, so a compiler goes with its login or its snapshot.
 */
const compilers = new WeakMap<AnyLogin, WeakMap<object, ServedCompiler>>()

/**
 * The compiles of `login` under `snapshot` (ServedCompiler), one for each login and snapshot (`compilers`); a snapshot
 * that is no object, which no compile reads as a snapshot.json, is compiled under by a compiler of its own.
 */
export const servedCompilerOf = (login: AnyLogin, snapshot: unknown): ServedCompiler =>
	typeof snapshot === "object" && snapshot !== null
		? compilers
				.getOrInsertComputed(login, () => new WeakMap())
				.getOrInsertComputed(snapshot, () => servedCompiler(login, snapshot))
		: servedCompiler(login, snapshot)

/**
 * The served file of the session's login whose role's workload holds exactly `programs`, under the snapshot its layer's
 * file was compiled under, each read answered (served-db.ts answeredPrograms), so its live is none
 * (adapter/public/compile.ts compileServed), through the login's compiler under the snapshot (servedCompilerOf); a
 * value workload(...) itself refuses is that refusal, as generate refuses it.
 */
const servedFileOf = (
	session: DbSession,
	programs: Readonly<Record<string, unknown>>
): Effect.Effect<ServedFile, ServedRefusal | CompileError> =>
	Effect.flatMap(
		Effect.mapError(
			attempt("the workload", () => workload(session.reached.role, answeredPrograms(programs))),
			(refused) => refused.refusal
		),
		(served) =>
			Effect.map(
				Effect.suspend(() =>
					servedCompilerOf(session.reached.login, session.snapshot).compileServed(
						session.reached.login,
						[served]
					)
				),
				(compiled) => compiled.file
			)
	)

/** A served refusal as the action observes it: a compile's refusal of the program, every text of its error. */
const servedRefused = (refusal: ServedRefusal | CompileError): Seen =>
	refusedWith({ kind: "compile-refused" }, "place" in refusal ? refusal.error : refusal)

/** The role a write or a read is built through: its spec, and its value as the builders made it. */
export type WritingRole = Pick<DbSession, "role" | "value">

/** The fields of a role relation, each with its domain: a whole entry's relation's, a query entry's head. */
export const entryFields = (
	base: BaseSpec,
	role: RoleSpec,
	relation: string
): Option.Option<ReadonlyArray<{ readonly field: string; readonly domain: FieldDomain }>> =>
	Option.flatMap(Rec.get(role.entries, relation), (entry) => {
		if (entry.kind === "query") {
			const domains = headDomains(base, entry.rules)
			return Option.some(
				Arr.map(Rec.toEntries(domains), ([field, domain]) => ({
					field,
					domain: Option.getOrElse(domain, () => literalDomain)
				}))
			)
		}
		const ofRelation = Option.map(
			Option.fromUndefinedOr(relationSpecOf(base, entry.relation)),
			(spec) => Arr.map(spec.fields, (f) => ({ field: f.name, domain: f.domain }))
		)
		const ofRoster = Option.map(
			Arr.findFirst(base.closed, (c) => c.name === entry.relation),
			(roster): ReadonlyArray<{ readonly field: string; readonly domain: FieldDomain }> => [
				{ field: "id", domain: { kind: "handle", closed: roster.name } }
			]
		)
		return Option.orElse(ofRelation, () => ofRoster)
	})

/** The domain a head literal reads as: PostgreSQL types an untyped literal as text. */
const literalDomain: FieldDomain = textDomain("^.*$", "su")

/** A call's input of no parameters and no facts: every read a session's action draws takes none. */
const noInput = { params: {}, facts: {} } as const

/** A paged read's window: no parameters, no facts, `size` rows from `anchor`. */
const windowInput = (anchor: Anchor, size: number) => ({
	params: {},
	facts: {},
	window: { anchor, size }
})

/**
 * How a paged read walks its windows from one end: its opening anchor, the anchor of the window beyond a window's far
 * row, none past an empty window, which says no row lies beyond, and its windows in the order that presents their rows
 * (a window from the end delivers its rows in the presentation order too).
 */
interface Walk {
	readonly open: Anchor
	readonly next: (rows: ReadonlyArray<DecodedRow>, fields: KeyFields) => Option.Option<Anchor>
	readonly presented: (
		windows: ReadonlyArray<ReadonlyArray<DecodedRow>>
	) => ReadonlyArray<ReadonlyArray<DecodedRow>>
}

/**
 * The walk from each end: from the start, each window after the last one's last row until a window is empty; from the
 * end, each window before the first one's first row until a window is empty, its windows presented last first.
 */
const walks: Readonly<Record<PageFrom, Walk>> = {
	first: {
		open: { kind: "start" },
		next: (rows, fields) =>
			Option.map(Arr.last(rows), (row): Anchor => ({ kind: "after", key: keyOf(fields, row) })),
		presented: (windows) => windows
	},
	last: {
		open: { kind: "end" },
		next: (rows, fields) =>
			Option.map(Arr.head(rows), (row): Anchor => ({ kind: "before", key: keyOf(fields, row) })),
		presented: Arr.reverse
	}
}

/** Every window a paged read reaches walking from `from`, in the order it requested them, the empty last included. */
const reachedWindows = (
	reader: MemberReader,
	size: number,
	from: PageFrom
): Effect.Effect<ReadonlyArray<ReadonlyArray<DecodedRow>>, ReadError> => {
	const walk = walks[from]
	const windowsFrom = (
		anchor: Anchor
	): Effect.Effect<ReadonlyArray<ReadonlyArray<DecodedRow>>, ReadError> =>
		Effect.flatMap(reader.read(windowInput(anchor, size)), (rows) =>
			Option.match(walk.next(rows, reader.fields), {
				onNone: () => Effect.succeed([rows]),
				onSome: (next) => Effect.map(windowsFrom(next), (rest) => [rows, ...rest])
			})
		)
	return windowsFrom(walk.open)
}

/** Every row of a paged read's windows, in the order its windows present them. */
const pagedRows = (
	windows: ReadonlyArray<ReadonlyArray<DecodedRow>>,
	from: PageFrom
): ReadonlyArray<DecodedRow> => Arr.flatten(walks[from].presented(windows))

/** The anchors at a row a read reached: the window after it, and the window before it. */
const anchoredAt = (row: DecodedRow, fields: KeyFields): ReadonlyArray<Anchor> => [
	{ kind: "after", key: keyOf(fields, row) },
	{ kind: "before", key: keyOf(fields, row) }
]

/**
 * Every window a paged read delivers to the differential: each window it reaches from `from`, then the windows anchored
 * at every row those windows delivered (anchoredAt), each window's rows read as facts of exactly `fields`.
 */
const deliveredWindows = (
	reader: MemberReader,
	size: number,
	from: PageFrom,
	fields: ReadonlyArray<string>,
	what: string
): Effect.Effect<Delivery, ReadError> =>
	Effect.gen(function* () {
		const reached = yield* reachedWindows(reader, size, from)
		const anchored = yield* Effect.forEach(
			Arr.flatMap(reached, (rows) => Arr.flatMap(rows, (row) => anchoredAt(row, reader.fields))),
			(anchor) => reader.read(windowInput(anchor, size))
		)
		const windows = yield* Effect.forEach([...reached, ...anchored], (rows, i) =>
			Effect.forEach(rows, (row, j) => factOfRow(row, fields, `${what} window ${i} row ${j}`))
		)
		return { kind: "windows", windows }
	})

/** A key field's predicate at its value: a boolean field held or negated, any other equal to its literal. */
const keyed = (r: RuleValue, field: unknown, literal: unknown): unknown =>
	typeof literal === "boolean" ? (literal ? field : compute.not(field)) : r.eq(field, literal)

/**
 * A program over a session's role reading a source of one of its relations' heading, `of` the relation's value (the
 * relation itself, or a delta of it inside a read-back), at `key`: each key field equal to its value, a literal of the
 * field's type, and the whole heading in the head. It is built as an application writes one with query(S).rule(...),
 * so its rows decode through the builder's own decoder, which a query rebuilt from its Description alone never has.
 * Read whole, the key is empty; `db.get` takes it as any query proved to return at most one row, and compiles it only
 * when the relation proves the key's fields a key; a boolean key field is the predicate it is itself, held at true
 * and negated at false, never compared with a literal. The builder throws its refusal.
 */
const relationRead = (
	session: WritingRole,
	relation: string,
	of: (relation: unknown) => unknown,
	key: Readonly<Record<string, unknown>>
): QueryValue => {
	const value = relationValue(session, relation)
	return queryOver(session.value).rule((r: RuleValue): FinishedValue => {
		const vars = varsOver(value, "value")
		return Arr.reduce(Rec.toEntries(key), r.match(of(value), vars), (matched, [field, literal]) =>
			matched.where(keyed(r, vars[field], literal))
		).find(vars)
	})
}

const itself = (value: unknown): unknown => value

/** The program reading a role relation whole, or the builder's refusal of it. */
export const readProgramOf = (
	session: WritingRole,
	relation: string
): Effect.Effect<QueryValue, RealizeRefused> =>
	attempt(`the read of ${relation}`, () => relationRead(session, relation, itself, {}))

/**
 * A role relation read whole with another attached to each row as an array (docs/reads-and-writes.md "Queries": nest): the child's rows
 * whose field `child` equals the parent row's field `parent`, delivered without that field. The builder throws its
 * refusal.
 */
const attachedRead = (
	session: WritingRole,
	relation: string,
	via: Extract<ReadVia, { readonly kind: "attach" }>,
	attached: string
): QueryValue => {
	const value = relationValue(session, relation)
	const child = relationValue(session, via.relation)
	return queryOver(session.value)
		.rule((r: RuleValue): FinishedValue => {
			const vars = varsOver(value, "value")
			return r.match(value, vars).find(vars)
		})
		.attach(
			attached,
			(parent: Readonly<Record<string, unknown>>) =>
				queryOver(session.value).rule((r: RuleValue): FinishedValue => {
					const vars = varsOver(child, "child")
					return r
						.match(child, { ...vars, [via.child]: parent[via.parent] })
						.find(Rec.remove(vars, via.child))
				}),
			"array"
		)
}

/**
 * The field a value of a domain is carried by where a read states one, a recursive read's row for a domain it chains
 * (generate/reads.ts reachable) or a parameter a read fixes a field to: a uuid, a text of its pattern, or the integer
 * type of an integer; none for another, which no recursive read is drawn over.
 */
export const rowField = (domain: FieldDomain): Option.Option<unknown> => {
	const integer = (bits: 16 | 32 | 64): unknown => (bits === 16 ? int2 : bits === 32 ? int4 : int8)
	switch (domain.kind) {
		case "uuid":
			return Option.some(Id)
		case "text":
			return Option.some(regexField(domain.pattern, [domain.flags]))
		case "integer":
			return Option.some(integer(domain.bits))
		case "boolean":
		case "handle":
		case "range":
		case "domain":
			return Option.none()
	}
}

/**
 * Every pair a role relation's rows chain from field `from` to field `to`, read by a recursive query over the role
 * (docs/reads-and-writes.md "Queries": recursion): its base each row's pair, its step a pair's origin with the value a row starting at
 * its reached value reaches. `field` is the row's type of both. The builder throws its refusal.
 */
const reachRead = (
	session: WritingRole,
	relation: string,
	via: Extract<ReadVia, { readonly kind: "reach" }>,
	field: unknown
): QueryValue => {
	const value = relationValue(session, relation)
	const reach = queryOver(session.value).recursive("Reach", {
		row: { [reachFields.origin]: field, [reachFields.reached]: field },
		base: [
			(r: RuleValue): FinishedValue => {
				const edge = varsOver(value, "edge")
				return r
					.match(value, edge)
					.find({ [reachFields.origin]: edge[via.from], [reachFields.reached]: edge[via.to] })
			}
		],
		rec: [
			(r: RuleValue, self: unknown): FinishedValue => {
				const at = varsOver(self, "at")
				const edge = varsOver(value, "edge")
				return r
					.match(self, at)
					.match(value, { ...edge, [via.from]: at[reachFields.reached] })
					.find({
						[reachFields.origin]: at[reachFields.origin],
						[reachFields.reached]: edge[via.to]
					})
			}
		]
	})
	return queryOver(session.value).rule((r: RuleValue): FinishedValue => {
		const vars = varsOver(reach, "reach")
		return r.match(reach, vars).find(vars)
	})
}

/**
 * A read of every row of each of a role's entries and every read it declares (RoleSpec `reads`), as its login's
 * workload declares them (build.ts buildInstall), each answered as the executor serves it (served-db.ts
 * answeredPrograms), so the installation holds every index and every world view instance a read action's compile under
 * the snapshot reads through (readVia): a read of every row; by the key
 * (generate/keys.ts entryKey), or by the key with one of its fields left out, every row agreeing at the rest, at a pool
 * value of each field, since a read compares a field with any literal of it alike; with another relation attached; as
 * the pairs two fields chain, but over a relation the role reads as a union, whose recursion grizzle refuses
 * (model/step.ts readCall), which no workload declares; or paged under its order. Named by the role and their place,
 * `<role>Read<n>`, apart from every other role's of its login. The builder throws its refusal.
 */
export const servedReads = (
	base: BaseSpec,
	role: RoleSpec,
	value: BuiltRole
): Effect.Effect<Readonly<Record<string, unknown>>, RealizeRefused> =>
	attempt(`the reads role ${role.name} serves`, () => {
		const session: WritingRole = { role, value }
		const programOf = ({ entry: relation, read }: DeclaredRead): ReadonlyArray<unknown> => {
			const spec = defined(role.entries[relation], "the entry a declared read reads")
			const fields = Option.getOrElse(entryFields(base, role, relation), () => [])
			const heading = headingOf(base, spec)
			const whole = relationRead(session, relation, itself, {})
			const atKey = Rec.fromEntries(
				Arr.map(entryKey(base, spec), (f, i) => [f.name, pooled(base, f.domain, i)] as const)
			)
			switch (read.kind) {
				case "get":
					return [relationRead(session, relation, itself, carriersOf(fields, atKey))]
				case "without":
					return [
						relationRead(
							session,
							relation,
							itself,
							carriersOf(fields, keyWithout(atKey, read.field))
						)
					]
				case "attach":
					return [
						attachedRead(session, relation, read, attachedField(Arr.map(fields, (f) => f.field)))
					]
				case "reach": {
					const from = read.from
					const field = Option.flatMap(
						Arr.findFirst(heading, (f) => f.name === from),
						(f) => rowField(f.domain)
					)
					return readsAsUnion(spec) || Option.isNone(field)
						? []
						: [reachRead(session, relation, read, field.value)]
				}
				case "page":
					return [
						pagedMember(
							whole.orderBy(
								...argumentsOf(Arr.map(read.order, (k) => [k.field, k.direction] as const))
							)
						)
					]
			}
		}
		const wholes = Arr.map(Rec.keys(role.entries), (relation) =>
			relationRead(session, relation, itself, {})
		)
		return answeredPrograms(
			Rec.fromEntries(
				Arr.map(
					[...wholes, ...Arr.flatMap(role.reads, programOf)],
					(program, at) => [`${role.name}Read${at}`, program] as const
				)
			)
		)
	})

/**
 * The ops a write action's ChangeSet states through a relation a role writes (EntryOp `kind`), as its live ops offer
 * them (invalid/facts.ts entryKinds): every op through an open relation, mutable inside its unit; through a closed
 * one its insertion alone, whose facts are inserted, never changed or deleted, a put or deletion of which grizzle
 * refuses when it compiles.
 */
const writeOps = (
	base: BaseSpec,
	role: RoleSpec,
	relation: string
): ReadonlyArray<EntryOp["kind"]> => {
	const w = writtenNamed(base, role, relation)
	return w !== undefined && deletable(base, w) ? ["insert", "put", "delete"] : ["insert"]
}

/**
 * A ChangeSet of each op through each relation a role writes (RoleSpec `write`, writeOps), as its login's workload
 * declares them (build.ts buildInstall), one array member each, as a write action's stratum states one (stratumOf),
 * but those grizzle refuses when they compile (model/session/apply.ts compileRefused): so a role that writes is one of an application's
 * that writes through grizzle, whose relations its ChangeSets write, no direct writer's (program/isolation/borrows.ts
 * installationWrites), and the snapshot's borrows, which a write action's served compile proves its member over
 * (adapter/served/compile.ts), hold every write its ChangeSet states. Named by the role and their place,
 * `<role>Write<n>`, apart from its reads and every other role's of its login. The builder throws its refusal.
 */
export const servedWrites = (
	base: BaseSpec,
	role: RoleSpec,
	value: BuiltRole
): Effect.Effect<Readonly<Record<string, unknown>>, RealizeRefused> =>
	attempt(`the writes role ${role.name} serves`, () => {
		const session: WritingRole = { role, value }
		const ops = Arr.flatMap(role.write, (relation) =>
			Arr.filter(
				Arr.map(writeOps(base, role, relation), (kind): EntryOp => ({ relation, kind, facts: [] })),
				(op) => !compileRefused(base, role, [[op]], [])
			)
		)
		return Rec.fromEntries(
			Arr.map(
				ops,
				(op, at) =>
					[
						`${role.name}Write${at}`,
						changeSetOver.empty(value)[op.kind](relationValue(session, op.relation), [])
					] as const
			)
		)
	})

/** A program the builder built, or its refusal as the read's CompileError. */
const built = (what: string, build: () => QueryValue): Effect.Effect<QueryValue, CompileError> =>
	Effect.mapError(attempt(what, build), (refused) => refused.refusal)

/** Every row a read's member delivers. */
const executed = (reader: MemberReader): Effect.Effect<ReadonlyArray<DecodedRow>, ReadError> =>
	reader.read(noInput)

/** Rows a read delivered, each read as a fact of exactly `fields`. */
const factsOfRows = (
	rows: ReadonlyArray<unknown>,
	fields: ReadonlyArray<string>,
	what: string
): Effect.Effect<ReadonlyArray<HostFact>> =>
	Effect.forEach(rows, (row, i) => factOfRow(row, fields, `${what} row ${i}`))

/** The name of a read's one member in the role's workload. */
const readMember = "read"

/**
 * A read as a Db serves it: its query, the member of the role's workload that runs it (the query itself, or paged(...)
 * of it), how its facts are read through that member's operations, and what it delivers to the differential
 * (artifacts.ts Delivery) through them.
 */
interface SessionRead {
	readonly query: unknown
	readonly member: unknown
	readonly facts: (reader: MemberReader) => Effect.Effect<ReadonlyArray<HostFact>, ReadError>
	readonly delivered: (reader: MemberReader) => Effect.Effect<Delivery, ReadError>
}

/** A read whose member delivers its facts as one keyed set, to the Db and to the differential alike. */
const setRead = (
	query: unknown,
	facts: (reader: MemberReader) => Effect.Effect<ReadonlyArray<HostFact>, ReadError>
): SessionRead => ({
	query,
	member: query,
	facts,
	delivered: (reader) => Effect.map(facts(reader), (f): Delivery => ({ kind: "facts", facts: f }))
})

/**
 * The read of a role relation by the path `via` names: the program reading it whole, executed (a compiled handle is the
 * served member itself, so `compile` executes it too); ordered by the drawn order, which grizzle completes with a key of
 * the relation, served paged and read page by page from the first page or the last; a keyed query by get; the relation
 * with another attached, each row flattened with its children (model/reads.ts flattened); or the pairs a recursive
 * query chains. The builder's refusal of a program is the read's CompileError.
 */
const readVia = (
	session: DbSession,
	relation: string,
	program: QueryValue,
	fields: ReadonlyArray<{ readonly field: string; readonly domain: FieldDomain }>,
	via: ReadVia
): Effect.Effect<SessionRead, CompileError> => {
	const names = Arr.map(fields, (f) => f.field)
	const asFacts = (rows: ReadonlyArray<unknown>) => factsOfRows(rows, names, relation)
	const executedRead = (query: QueryValue): SessionRead =>
		setRead(query, (reader) => Effect.flatMap(executed(reader), asFacts))
	switch (via.kind) {
		case "execute":
		case "compile":
			return Effect.succeed(executedRead(program))
		case "get":
			return Effect.map(
				built(`the get of ${relation}`, () =>
					relationRead(session, relation, itself, carriersOf(fields, via.key))
				),
				(query): SessionRead =>
					setRead(query, (reader) => Effect.flatMap(executed(reader), asFacts))
			)
		case "page":
			return Effect.mapBoth(
				attempt(`the page of ${relation}`, () => {
					const ordered = program.orderBy(
						...argumentsOf(Arr.map(via.order, (k) => [k.field, k.direction] as const))
					)
					return { ordered, paged: pagedMember(ordered) }
				}),
				{
					onFailure: (refused) => refused.refusal,
					onSuccess: ({ ordered, paged }): SessionRead => ({
						query: ordered,
						member: paged,
						facts: (reader) =>
							Effect.flatMap(reachedWindows(reader, via.size, via.from), (windows) =>
								asFacts(pagedRows(windows, via.from))
							),
						delivered: (reader) => deliveredWindows(reader, via.size, via.from, names, relation)
					})
				}
			)
		case "attach": {
			const attached = attachedField(names)
			const childFields = Arr.filter(
				Arr.map(
					Option.getOrElse(entryFields(session.base, session.role, via.relation), () => []),
					(f) => f.field
				),
				(f) => f !== via.child
			)
			return Effect.map(
				built(`the attachment of ${via.relation} to ${relation}`, () =>
					attachedRead(session, relation, via, attached)
				),
				(query): SessionRead =>
					setRead(query, (reader) =>
						Effect.flatMap(executed(reader), (rows) =>
							Effect.map(
								Effect.forEach(rows, (row, i) =>
									Effect.gen(function* () {
										const what = `${relation} row ${i}`
										const parent = yield* factOfRow(row, names, what)
										const nested: unknown = Predicate.hasProperty(row, attached)
											? row[attached]
											: undefined
										const children = Arr.isArray(nested)
											? yield* factsOfRows(nested, childFields, `${what}.${attached}`)
											: yield* Effect.die(new Error(`${what} delivers no array under ${attached}`))
										return flattened(parent, children, attached)
									})
								),
								Arr.flatten
							)
						)
					)
			)
		}
		case "reach": {
			const domain = Arr.findFirst(fields, (f) => f.field === via.from)
			const field = Option.flatMap(domain, (f) => rowField(f.domain))
			return Option.isNone(field)
				? Effect.die(
						new Error(`a recursive read of ${relation} over ${via.from}, which it chains no way`)
					)
				: Effect.map(
						built(`the recursive read of ${relation}`, () =>
							reachRead(session, relation, via, field.value)
						),
						(query): SessionRead =>
							setRead(query, (reader) =>
								Effect.flatMap(executed(reader), (rows) =>
									factsOfRows(rows, [reachFields.origin, reachFields.reached], relation)
								)
							)
					)
		}
	}
}

/**
 * A read of a role relation, through a program over the role, by the path `via` names, served as a member of the
 * role's workload (servedFileOf) and run on the Db's context, then held to its conservative artifact (artifacts.ts), and
 * read again through the member's public once, which must deliver what its flight did (artifacts.ts onceAgrees).
 */
export const readSession = (
	session: DbSession,
	relation: string,
	via: ReadVia
): Effect.Effect<Seen> =>
	Effect.gen(function* () {
		const base = session.base
		const fields = Option.getOrElse(entryFields(base, session.role, relation), () => [])
		const program = yield* Effect.result(readProgramOf(session, relation))
		if (Result.isFailure(program)) {
			return refusedWith({ kind: "compile-refused" }, program.failure.refusal)
		}
		const read = yield* Effect.result(readVia(session, relation, program.success, fields, via))
		if (Result.isFailure(read)) {
			return refusedWith({ kind: "compile-refused" }, read.failure)
		}
		const file = yield* Effect.result(servedFileOf(session, { [readMember]: read.success.member }))
		if (Result.isFailure(file)) {
			return servedRefused(file.failure)
		}
		const sided = sidedMembers(
			file.success,
			session.value.name,
			new Map([[readMember, read.success.query]]),
			session.value,
			session.compile
		)
		if (Result.isFailure(sided)) {
			return yield* Effect.die(
				new Error("a read the served compile admits is refused by its conservative compile", {
					cause: sided.failure
				})
			)
		}
		const optimized = defined(sided.success.optimized.get(readMember), "the read's served member")
		const served = readerOf(optimized, (statement, advice) => flown(session.ctx, statement, advice))
		const facts = yield* Effect.result(read.success.facts(served))
		if (Result.isFailure(facts)) {
			const error = facts.failure
			const failed = yield* readFailed(error)
			return refusedWith(failed, error)
		}
		const agree = yield* artifactsAgree(session.ctx, sided.success, (reader) =>
			read.success.delivered(reader(readMember))
		)
		const viaOnce = yield* onceAgrees(session.ctx, optimized, (reader) =>
			read.success.delivered(reader)
		)
		if (!viaOnce) {
			return yield* Effect.die(
				new Error("a read member's once delivers other rows than its flight", {
					cause: { relation, via }
				})
			)
		}
		return agree
			? seen({ kind: "rows", rows: facts.success })
			: seen({ kind: "artifacts-disagree" })
	})

/** A host fact as grizzle's carriers of a role relation's fields. */
const carriersOf = (
	fields: ReadonlyArray<{ readonly field: string; readonly domain: FieldDomain }>,
	fact: HostFact
): Readonly<Record<string, unknown>> =>
	Rec.map(fact, (value: HostValue, field) => {
		const domain = Arr.findFirst(fields, (f) => f.field === field)
		return Option.isSome(domain) ? carrierOf(domain.value.domain, value) : value
	})

/** A write's facts as its call states them: under each op, each written role relation's facts by its name. */
type FactsByOp = Record<EntryOp["kind"], Record<string, Array<unknown>>>

/** A call's facts: under each op of a change member's array members, the rows of each, under its relation's name. */
type CallFacts = Readonly<Record<string, Readonly<Record<string, ReadonlyArray<unknown>>>>>

/**
 * One stratum: the union of its writes, each through a role relation, as array members of a served ChangeSet, one per
 * op and relation, whose facts the call states (`facts`): a write of an op and relation the stratum already writes adds
 * its facts to that member's, so the stratum writes them together, as their union.
 */
const stratumOf = (
	base: BaseSpec,
	session: WritingRole,
	ops: ReadonlyArray<EntryOp>,
	facts: FactsByOp
): ChangeSetValue => {
	const members = new Set<string>()
	return Arr.reduce(ops, changeSetOver.empty(session.value), (changes: ChangeSetValue, op) => {
		const fields = Option.getOrElse(entryFields(base, session.role, op.relation), () => [])
		const carried = Arr.map(op.facts, (f) => carriersOf(fields, f))
		const held = facts[op.kind][op.relation]
		if (held === undefined) {
			facts[op.kind][op.relation] = carried
		} else {
			appendAll(held, carried)
		}
		const member = `${op.kind} ${op.relation}`
		if (members.has(member)) {
			return changes
		}
		members.add(member)
		return changes[op.kind](relationValue(session, op.relation), [])
	})
}

/**
 * The ChangeSet of a write, its strata in ChangeSet.sequence order, built on the builder's runtime path, and its call's
 * facts. An op and relation two strata write are two array members of one op and relation, which the served compile
 * refuses where the strata meet, as generate refuses them.
 */
const changesOf = (
	base: BaseSpec,
	session: WritingRole,
	strata: Arr.NonEmptyReadonlyArray<Arr.NonEmptyReadonlyArray<EntryOp>>
): Effect.Effect<
	Result.Result<{ readonly changes: ChangeSetValue; readonly facts: CallFacts }, unknown>
> =>
	Effect.sync(() =>
		Result.try({
			try: () => {
				const facts: FactsByOp = { insert: {}, put: {}, delete: {} }
				const [first, ...rest] = strata
				const changes = Arr.reduce(
					rest,
					stratumOf(base, session, first, facts),
					(changes: ChangeSetValue, stratum) =>
						changeSetOver.sequence(changes, stratumOf(base, session, stratum, facts))
				)
				return {
					changes,
					facts: Rec.filter(facts, (byRelation) => !Rec.isEmptyRecord(byRelation))
				}
			},
			catch: (cause) => cause
		})
	)

/** A ChangeSet the builder refuses is the write's refusal when it compiles; any other throw is a defect of the run. */
const builderRefused = (cause: unknown): Effect.Effect<Result.Result<never, CompileError>> =>
	isCompileError(cause) ? Effect.succeed(Result.fail(cause)) : Effect.die(cause)

/**
 * A write as the executor serves it: its ChangeSet with its read-backs, the member of the role's workload a call
 * applies with `facts`, and how each read-back is read.
 */
export interface PlannedWrite {
	readonly changes: ChangeSetValue
	readonly facts: CallFacts
	readonly planned: ReadonlyArray<ReadBackPlan>
}

/**
 * The ChangeSet of a write through a role's relations, built on the builder's runtime path as an application builds
 * one: each read-back's program reading its relation whole, the strata in ChangeSet.sequence order, then each
 * read-back's rows and, where its delta is read, its added and removed facts. A builder's CompileError is the write's
 * refusal when it compiles.
 */
export const plannedWrite = (
	base: BaseSpec,
	writer: WritingRole,
	strata: Arr.NonEmptyReadonlyArray<Arr.NonEmptyReadonlyArray<EntryOp>>,
	reads: ReadonlyArray<string>
): Effect.Effect<Result.Result<PlannedWrite, CompileError>> =>
	Effect.gen(function* () {
		const planned: Array<ReadBackPlan> = []
		for (const [i, relation] of reads.entries()) {
			const fields = Option.getOrElse(entryFields(base, writer.role, relation), () => [])
			const program = yield* Effect.result(readProgramOf(writer, relation))
			if (Result.isFailure(program)) {
				return Result.fail(program.failure.refusal)
			}
			planned.push({
				index: i,
				relation,
				fields,
				program: program.success,
				delta: deltaOf(base, writer.role, relation)
			})
		}
		const changes = yield* changesOf(base, writer, strata)
		if (Result.isFailure(changes)) {
			return yield* builderRefused(changes.failure)
		}
		const withReads = Result.try({
			try: () =>
				Arr.reduce(planned, changes.success.changes, (acc: ChangeSetValue, p) => {
					const rows = acc.read(`rows${String(p.index)}`, () => p.program)
					return p.delta === "unchanged"
						? rows
						: rows
								.read(`added${String(p.index)}`, (delta: DeltaValue) =>
									relationRead(writer, p.relation, delta.added, {})
								)
								.read(`removed${String(p.index)}`, (delta: DeltaValue) =>
									relationRead(writer, p.relation, delta.removed, {})
								)
				}),
			catch: (cause) => cause
		})
		if (Result.isFailure(withReads)) {
			return yield* builderRefused(withReads.failure)
		}
		return Result.succeed({
			changes: withReads.success,
			facts: changes.success.facts,
			planned
		})
	})

/** The name of a write's one member in the role's workload. */
const writeMember = "write"

/** The one member of `programs` served on the session's Db, loaded, or the served compile's refusal. */
const servedOn = (
	session: DbSession,
	programs: Readonly<Record<string, unknown>>,
	name: string
): Effect.Effect<LoadedMember, ServedRefusal | CompileError> =>
	Effect.map(servedFileOf(session, programs), (file) =>
		defined(servedMembers(file, session.value.name).get(name), `the served member ${name}`)
	)

/** A write through role relations, served as a member of the role's workload and applied with the write's facts. */
export const applySession = (
	session: DbSession,
	strata: Arr.NonEmptyReadonlyArray<Arr.NonEmptyReadonlyArray<EntryOp>>,
	reads: ReadonlyArray<string>
): Effect.Effect<Seen> =>
	Effect.gen(function* () {
		const write = yield* plannedWrite(session.base, session, strata, reads)
		if (Result.isFailure(write)) {
			return refusedWith({ kind: "compile-refused" }, write.failure)
		}
		const { changes, facts, planned } = write.success
		const served = yield* Effect.result(servedOn(session, { [writeMember]: changes }, writeMember))
		if (Result.isFailure(served)) {
			return servedRefused(served.failure)
		}
		const outcome = yield* Effect.result(
			applicationOf(session.ctx, served.success)({ params: {}, facts })
		)
		if (Result.isFailure(outcome)) {
			const failed = yield* applyFailed(outcome.failure)
			return refusedWith(failed, outcome.failure)
		}
		const answer = outcome.success
		if (answer.kind !== "accepted" && answer.kind !== "no-change") {
			const appliedAnswer = yield* applied(answer, session.refusals)
			return seen(appliedAnswer)
		}
		const readBacks = yield* Effect.forEach(planned, (p) => readBackOf(p, answer.reads))
		return seen({ kind: "applied", outcome: answer.kind, reads: readBacks })
	})

/**
 * How a read-back's delta is had: read through the change's delta of the relation; or `unchanged`, a whole entry over a
 * closed relation, whose facts are its declaration's. No ChangeSet changes it, so its delta is empty, and a delta of it
 * is refused as malformed when the ChangeSet is built: a delta is of an ordinary relation.
 */
type ReadBackDelta = "read" | "unchanged"

const deltaOf = (base: BaseSpec, role: RoleSpec, relation: string): ReadBackDelta =>
	Option.exists(
		Rec.get(role.entries, relation),
		(entry) => entry.kind === "whole" && relationSpecOf(base, entry.relation) === undefined
	)
		? "unchanged"
		: "read"

/** A read-back requested of a write: its role relation, its fields, the program reading it whole and how its delta is had. */
export interface ReadBackPlan {
	readonly index: number
	readonly relation: string
	readonly fields: ReadonlyArray<{ readonly field: string; readonly domain: FieldDomain }>
	readonly program: unknown
	readonly delta: ReadBackDelta
}

/** The rows a read-back delivered under one name, each a fact of the relation's fields. */
const readRows = (
	reads: unknown,
	name: string,
	plan: ReadBackPlan
): Effect.Effect<ReadonlyArray<HostFact>> => {
	const rows: unknown = Predicate.hasProperty(reads, name) ? reads[name] : undefined
	return Arr.isArray(rows)
		? Effect.forEach(rows, (row, i) =>
				factOfRow(
					row,
					Arr.map(plan.fields, (f) => f.field),
					`${plan.relation} read-back ${name} row ${String(i)}`
				)
			)
		: Effect.die(new Error(`the outcome holds no read-back ${name}`))
}

const readBackOf = (plan: ReadBackPlan, reads: unknown): Effect.Effect<ReadBack> =>
	Effect.gen(function* () {
		const i = String(plan.index)
		return {
			relation: plan.relation,
			rows: yield* readRows(reads, `rows${i}`, plan),
			delta:
				plan.delta === "unchanged"
					? { inserted: [], deleted: [] }
					: {
							inserted: yield* readRows(reads, `added${i}`, plan),
							deleted: yield* readRows(reads, `removed${i}`, plan)
						}
		}
	})

/**
 * A value served as a member of the role's workload, whatever it is, and applied with no facts: a ChangeSet's member,
 * as a JavaScript caller's workload(...) names it. The served compile's refusal is the action's.
 */
export const applyValue = (session: DbSession, changes: unknown): Effect.Effect<Seen> =>
	Effect.gen(function* () {
		const served = yield* Effect.result(servedOn(session, { [writeMember]: changes }, writeMember))
		if (Result.isFailure(served)) {
			return servedRefused(served.failure)
		}
		const outcome = yield* Effect.result(
			applicationOf(session.ctx, served.success)({ params: {}, facts: {} })
		)
		if (Result.isFailure(outcome)) {
			const failed = yield* applyFailed(outcome.failure)
			return refusedWith(failed, outcome.failure)
		}
		const appliedSuccess = yield* applied(outcome.success, session.refusals)
		return seen(appliedSuccess)
	})

/**
 * A value served as a read member of the role's workload, whatever it is, and executed: its rows are not compared,
 * only whether grizzle refuses it.
 */
export const executeValue = (session: DbSession, program: unknown): Effect.Effect<Seen> =>
	Effect.gen(function* () {
		const served = yield* Effect.result(servedOn(session, { [readMember]: program }, readMember))
		if (Result.isFailure(served)) {
			return servedRefused(served.failure)
		}
		const rows = yield* Effect.result(
			executed(
				readerOf(served.success, (statement, advice) => flown(session.ctx, statement, advice))
			)
		)
		if (Result.isFailure(rows)) {
			const failed = yield* readFailed(rows.failure)
			return refusedWith(failed, rows.failure)
		}
		return seen({ kind: "rows", rows: [] })
	})

/** The value of a role relation by its name, or undefined, as a JavaScript caller naming one would pass it. */
export const relationValue = (session: WritingRole, relation: string): unknown =>
	Predicate.hasProperty(session.value.relations, relation)
		? session.value.relations[relation]
		: undefined
