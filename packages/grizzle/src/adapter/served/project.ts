import { Array as Arr, Order, Record as Rec, Result } from "effect"
import type { ChangeVariants, WorkloadForm } from "#adapter/db/workload.ts"
import { toResult } from "#adapter/engine.ts"
import type { RowsForm } from "#adapter/reader/reader.ts"
import type { LayerRole } from "#adapter/served/login.ts"
import { refusalsOf as servedRefusals } from "#adapter/served/refusals.ts"
import { type LawsAbove, lawsAbove } from "#adapter/witness/keylaw.ts"
import {
	closedNamed,
	type ClosedRows,
	type ClosedTable,
	guardedRelations,
	projectWrite,
	type ReadCalled,
	type ServableWrite,
	writeAdvice
} from "#compiler/plan/change.ts"
import {
	type CompileError,
	defect,
	levelChain,
	type LoginDesc,
	loginStem,
	type CallerParamDecl,
	type ClockParamDecl,
	prepared,
	raisableOf,
	readGaps,
	type SchemaArtifacts,
	servedLiveOf,
	servedSession,
	writesOf,
	type Identifier
} from "#compiler/plan/common.ts"
import {
	memberWire,
	type ProgramFootprints,
	roleWire,
	servedMatchers,
	servedMembers,
	servedRosters,
	type UnservedMember
} from "#compiler/plan/migration.ts"
import {
	pageKey,
	type QueryTemplate,
	readAdvice,
	servedReadLive,
	servedRead,
	templateKey,
	type IndexResolver
} from "#compiler/plan/read.ts"
import {
	ledgerStatements,
	type ServedAbove,
	type ServedChange,
	type ServedContext,
	type ServedFile,
	type ServedKey,
	type ServedMember,
	type ServedMemberForm,
	type ServedRead,
	type ServedReadLive,
	type ServedRecords,
	type ServedRefusals,
	type ServedRoleForm,
	type ServedSnapshot,
	type ServedTable,
	type ServedTables,
	type ServedVariants,
	type SnapshotTables,
	type ServedLive,
	type UnsourcedLogin,
	type RefusedProgram,
	refusedProgram
} from "#compiler/plan/serve.ts"

/**
 * A login's compile as its served file holds it (packages/engine/src/served/forms.ts ServedFile): what `grizzle
 * generate` writes and `grizzle check` compares, from the one compile of the login's roles (served/login.ts loginRoles)
 * under the snapshot it serves. Compile time only: a layer reads the file, never this.
 *
 * What a login's compile is: its Description, the snapshot it compiles under, at its base's level, and its roles, each
 * with its programs compiled.
 */
export interface CompiledServed {
	readonly login: LoginDesc
	readonly snapshot: ServedSnapshot
	readonly roles: ReadonlyArray<LayerRole>
	/**
	 * The declared names of the relations its programs read and write (schema/reach.ts footprintOf, login.ts
	 * workloadReach).
	 */
	readonly footprint: ReadonlySet<string>
	/**
	 * Each query program's footprint, by name, as the workload plan read it (program/workload/compile.ts
	 * WorkloadFootprints), which its served read routes changes by on every role it runs on.
	 */
	readonly footprints: ProgramFootprints
	/** The records its base lists over its footprint (served/forms.ts ServedFile records). */
	readonly records: ReadonlyMap<string, ServedRecords>
}

/**
 * The relations whose tables a login's statements can read, over its footprint `footprint`: each relation of the
 * footprint, and each canonical relation of its installation (analysis/derived/canonical.ts) whose holders, the
 * ordinary relations its definition reads at any depth, all lie in the footprint. The lowering reads a stored canonical
 * relation's table wherever its form stands in a statement (ir/derived.ts servedDag), an anonymous import's and a
 * derived relation's definition spelled in place among them, and a form the statements hold reads only relations they
 * name, so its holders are the footprint's.
 */
const readableOf = (
	canonical: SchemaArtifacts["checked"]["canonical"],
	footprint: ReadonlySet<string>
): ReadonlySet<string> => {
	const out = new Set(footprint)
	for (const c of canonical.values()) {
		if (Arr.every(c.holders, (holder) => footprint.has(holder))) {
			out.add(c.subject.name)
		}
	}
	return out
}

/**
 * The installed tables of the relations in `readable` (deploy/snapshot/types.ts SnapshotTables, readableOf), each with
 * the name of every index PostgreSQL holds on it, in code-unit order, by schema and name (ServedTables): what an explain
 * of the login's members names a plan by. The planner may scan any of a readable table's indexes, whatever level's law
 * or access asked for it, and no table outside them: a relation the statements name, read through a role's views,
 * stands for the base relations its entry reads, a derived one for what its definition reads (schema/reach.ts
 * footprintOf), and a stored canonical relation's table is read where its form stands. Each index's reasons stay in
 * snapshot.json, which generate reads and no layer loads.
 */
const tablesOf = (installed: SnapshotTables, readable: ReadonlySet<string>): ServedTables => {
	const out: Record<string, Readonly<Record<string, ServedTable>>> = {}
	for (const [schema, tables] of Rec.toEntries(installed)) {
		const kept = Arr.filterMap(Rec.toEntries(tables), ([name, table]) =>
			readable.has(table.relation)
				? Result.succeed([
						name,
						{ relation: table.relation, indexes: Arr.sort(Rec.keys(table.indexes), Order.String) }
					] as const)
				: Result.failVoid
		)
		if (Arr.isReadonlyArrayNonEmpty(kept)) {
			out[schema] = Rec.fromEntries(kept)
		}
	}
	return out
}

/**
 * A rows form's read, served: its template, its Description's spine, its decoder's form, the key its rows are delivered
 * under, its template's own (templateKey) unless a page's is given, and how it is called, `live` (served/forms.ts
 * ServedReadLive), refused as UninstalledIndex where its advice reads through an index the installation `resolve`
 * resolves by does not hold.
 */
const readOf = (
	form: RowsForm<unknown>,
	live: ServedReadLive,
	key: (template: QueryTemplate) => ServedKey,
	resolve: IndexResolver
): Result.Result<ServedRead, CompileError> => {
	const { compiled } = form.bound.compiled
	return Result.map(toResult(readAdvice(compiled.template, resolve)), (advice) =>
		servedRead(
			compiled.template,
			compiled.desc,
			form.decoder(),
			key(compiled.template),
			live,
			advice
		)
	)
}

/**
 * A ChangeSet's variants, served: each compiled change its program, projected at the level it was compiled for, its
 * role's (write/program/served.ts projectWrite), its read-backs, its reads decoder's form, the values its
 * declaration bound and the array members a call supplies (servedMembers), or every reason no call can serve it
 * (UnservedMember: a bound value with no canonical text, two array members of one relation), or UninstalledIndex where
 * its advice reads through an index the installation does not hold.
 */
const variantsOf = (
	variants: ChangeVariants,
	resolve: IndexResolver
): Result.Result<ServedVariants, UnservedMember | CompileError> => {
	switch (variants.kind) {
		case "form": {
			const { entry, decoder } = variants.form
			const compiled = entry.compiled
			return Result.gen(function* () {
				const members = yield* toResult(
					servedMembers(compiled.binding.members, entry.change.opaque)
				)
				const advice = yield* toResult(writeAdvice(compiled, resolve))
				const change: ServedChange = {
					program: projectWrite(compiled, advice),
					readBacks: compiled.readBacks,
					decoder: decoder.form,
					bound: entry.change.values,
					members
				}
				return { kind: "change", change }
			})
		}
		case "split":
			return Result.gen(function* () {
				const holding = yield* variantsOf(variants.holding, resolve)
				const lacking = yield* variantsOf(variants.lacking, resolve)
				return { kind: "split", context: variants.context, holding, lacking }
			})
	}
}

/**
 * One workload member of a role, served: a read's and a key's read, a paged read's read beside the page its runtime was
 * served from (served/forms.ts pageTemplateFor), its rows keyed by the page's order, and a ChangeSet's variants. A read
 * is called as its member is (liveOf): answered, with no footprint, since no change wakes it; or live, woken by its
 * footprint, the workload plan's for its program, among `footprints`, named as installed under `names`.
 */
const memberOf = (
	member: WorkloadForm,
	footprints: ProgramFootprints,
	names: SchemaArtifacts["names"],
	resolve: IndexResolver
): Result.Result<ServedMemberForm, UnservedMember | CompileError> => {
	const { name } = member
	const liveOf = (called: ReadCalled): ServedReadLive => {
		switch (called) {
			case "answered":
				return { kind: "answered" }
			case "live": {
				const read = footprints.get(name)
				if (read === undefined) {
					defect(
						`the footprint of query program ${name}, a live query of its login's workload plan`
					)
				}
				return servedReadLive(read, names)
			}
		}
	}
	switch (member.kind) {
		case "read":
			return Result.map(
				readOf(member.form, liveOf(member.called), templateKey, resolve),
				(read): ServedMemberForm => ({ name, kind: "read", read })
			)
		case "key":
			return Result.map(
				readOf(member.form, liveOf(member.called), templateKey, resolve),
				(read): ServedMemberForm => ({ name, kind: "key", fields: member.fields, read })
			)
		case "paged": {
			const page = member.form.page.runtime.page
			return Result.map(
				readOf(member.form, liveOf(member.called), () => pageKey(page), resolve),
				(read): ServedMemberForm => ({ name, kind: "paged", read, page })
			)
		}
		case "change":
			return Result.map(variantsOf(member.variants, resolve), (variants): ServedMemberForm => ({
				name,
				kind: "change",
				variants
			}))
	}
}

/** A role's contexts, served: each one's name, source and typed fields. */
const contextsOf = (role: LayerRole): ReadonlyArray<ServedContext> =>
	Arr.map(role.contexts, (c) => ({
		name: c.name,
		source: c.source,
		fields: Arr.map(c.fields, (f) => ({ name: f.name, type: f.type }))
	}))

/** Each compiled write of a ChangeSet's variants. */
const variantsWrites = (variants: ChangeVariants): ReadonlyArray<ServableWrite> =>
	variants.kind === "form"
		? [variants.form.entry.compiled]
		: [...variantsWrites(variants.holding), ...variantsWrites(variants.lacking)]

/**
 * The closed relations a login's served writes evaluate, each once by name (served/forms.ts ServedFile closed): every
 * one a write's binding or witness names, drawn from the schema the write compiled over (runtime/write/fill.ts closedTableOf), in
 * the order the roles, their members and their variants first name it.
 */
const closedOfLogin = (roles: ReadonlyArray<LayerRole>): ClosedTable => {
	const table = new Map<string, ClosedRows>()
	for (const role of roles) {
		for (const member of role.workload) {
			if (member.kind === "change") {
				for (const write of variantsWrites(member.variants)) {
					const named = [
						...write.binding.evaluation.closed,
						...write.binding.witness.evaluation.closed
					]
					const missing = Arr.dedupe(Arr.filter(named, (name) => !table.has(name)))
					for (const [name, rows] of closedNamed(missing, write.frontend.schema.closedTable())) {
						table.set(name, rows)
					}
				}
			}
		}
	}
	return table
}

/**
 * The classifier of a role, as data (served/refusals.ts refusalsOf), cut to what its members' writes can raise
 * (program/schema.ts raisableOf) by what they judge (Judged): every relation its compiled writes write and every
 * relation those writes change besides them, a family's owner and members (schema/reach.ts writesOf), which
 * raisableOf reads with the stored derived relations the judge keeps from them at COMMIT; and for each
 * compiled write, the type of each claim of a context the role reads and of each scalar parameter it declares, which
 * its statements cast to it. Beside them, every relation a guard of its compiled writes reads held
 * (write/borrow/plan.ts guardedRelations), which its moved lookup's refusal names, written by the role or not. A role
 * whose members write nothing judges nothing and guards nothing, so it classifies nothing.
 */
const refusalsOf = (role: LayerRole): ServedRefusals => {
	const writes = Arr.flatMap(role.workload, (member) =>
		member.kind === "change" ? variantsWrites(member.variants) : []
	)
	const claims = Arr.flatMap(role.contexts, (context) =>
		Arr.map(context.fields, (field) => field.type)
	)
	const params = Arr.flatMap(role.workload, memberParams)
	const clocked = Arr.flatMap(role.workload, memberClocked)
	return servedRefusals(
		role.artifacts,
		raisableOf(role.artifacts, {
			written: writesOf(
				role.artifacts.owned,
				Arr.flatMap(writes, (write) => Arr.map(write.frontend.written, (r) => r.name))
			),
			cast: [
				...(writes.length === 0 ? [] : claims),
				...Arr.flatMap(params, (param) =>
					param.kind === "scalar" ? [param.type] : Arr.map(param.heading, (c) => c.type)
				),
				...Arr.map(clocked, (param) => param.type)
			]
		}),
		params,
		new Set(guardedRelations(Arr.flatMap(writes, (write) => write.locks.borrows)))
	)
}

/**
 * The parameters a member declares that a call supplies, each of whose values PostgreSQL checks against its
 * refinement's domain as it binds it: a read's, a key's, a page's, and every variant's of a ChangeSet.
 */
const memberParams = (member: WorkloadForm): ReadonlyArray<CallerParamDecl> => {
	switch (member.kind) {
		case "read":
		case "key":
			return member.form.bound.compiled.compiled.template.params
		case "paged":
			return [
				...member.form.bound.compiled.compiled.template.params,
				...member.form.page.compiled.template.params
			]
		case "change":
			return Arr.flatMap(variantsWrites(member.variants), (write) => write.params)
	}
}

/**
 * The parameters a member binds to the database's clock, each of whose readings PostgreSQL checks against its
 * declared domain as its statement casts it: a read's, which binds some where its member is clocked, and every
 * variant's of a ChangeSet.
 */
const memberClocked = (member: WorkloadForm): ReadonlyArray<ClockParamDecl> => {
	switch (member.kind) {
		case "read":
		case "key":
		case "paged":
			return member.form.bound.compiled.compiled.template.clocked
		case "change":
			return Arr.flatMap(variantsWrites(member.variants), (write) => write.clocked)
	}
}

/**
 * One role of the login, served: its name, its PostgreSQL role, its level, its contexts, its classifier, its wire, read
 * off its classifier once (live/member.ts roleWire), and its members, each read with its footprint among the login's,
 * `footprints`, and each with its wire, read off its form once (live/member.ts memberWire), which a member whose shape
 * no wire spells refuses. Every refusal of a member's projection, a member no call can serve (UnservedMember), whose
 * advice reads through an index the snapshot does not hold (UninstalledIndex) or whose shape no wire spells, is refused
 * at its program (RefusedProgram).
 */
const roleOf = (
	role: LayerRole,
	footprints: ProgramFootprints
): Result.Result<ServedRoleForm, RefusedProgram> =>
	Result.gen(function* () {
		const name = role.role.name
		const forms = yield* Result.all(
			Arr.map(role.workload, (member) =>
				Result.mapError(
					memberOf(member, footprints, role.artifacts.names, role.resolve),
					refusedProgram(name, member.name)
				)
			)
		)
		const refusals = refusalsOf(role)
		const wire = roleWire({ refusals })
		const members = yield* Result.all(
			Arr.map(forms, (form) =>
				Result.mapError(
					Result.map(toResult(memberWire(form, name, wire)), (own): ServedMember => ({
						...form,
						wire: own
					})),
					refusedProgram(name, form.name)
				)
			)
		)
		return {
			name,
			installed: role.theory,
			contexts: contextsOf(role),
			refusals,
			wire,
			members
		}
	})

/** One kind of owner's constraints above as a served file holds them: each one serving a law of `laws`, with those of
 * its laws alone, under its owner, an owner none of whose constraints serves one left out. */
const reportingAbove = (
	owned: LawsAbove["constraints"]["tables"],
	laws: LawsAbove["laws"]
): LawsAbove["constraints"]["tables"] =>
	Rec.fromEntries(
		Arr.flatMap(Rec.toEntries(owned), ([owner, named]) => {
			const reporting = Arr.flatMap(Rec.toEntries(named), ([name, served]) => {
				const above = Arr.filter(served, (law) => laws.has(law))
				return Arr.isReadonlyArrayNonEmpty(above) ? [[name, above] as const] : []
			})
			return reporting.length === 0 ? [] : [[owner, Rec.fromEntries(reporting)] as const]
		})
	)

/**
 * The laws above a login's base as its served file holds them: every level schema, the laws of the levels above, and
 * the constraints above that report one of those laws. A violation reads the constraints above only where the role's
 * own tables name none, and names by them only a law of a level above (witness/keylaw.ts keyLawsOf lawsOf), so a
 * constraint reporting any other law is none a served Db reads.
 */
const servedAbove = (above: LawsAbove): ServedAbove => ({
	schemas: above.schemas,
	constraints: {
		tables: reportingAbove(above.constraints.tables, above.laws),
		domains: reportingAbove(above.constraints.domains, above.laws)
	},
	laws: above.laws
})

/** How a member's read is called (served/forms.ts ServedReadLive), where it is a read; none for a write. */
const readLiveOf = (member: ServedMemberForm): ServedReadLive | undefined => {
	switch (member.kind) {
		case "read":
		case "key":
		case "paged":
			return member.read.live
		case "change":
			return undefined
	}
}

/** A live read of a login, a read's, a key's or a paged read's that is no answered read: its role, its program, its watch. */
interface LiveRead {
	readonly role: string
	readonly program: string
	readonly live: Exclude<ServedReadLive, { readonly kind: "answered" }>
}

/** Every live read of `roles`, in role and member order: an answered read registers no watch, and is none. */
const liveReadsOf = (roles: ReadonlyArray<ServedRoleForm>): ReadonlyArray<LiveRead> =>
	Arr.flatMap(roles, (role) =>
		Arr.flatMap(role.members, (member): ReadonlyArray<LiveRead> => {
			const live = readLiveOf(member)
			return live === undefined || live.kind === "answered"
				? []
				: [{ role: role.name, program: member.name, live }]
		})
	)

/**
 * The login's live source as its served file holds it, decided from its live reads (liveReadsOf) alone: none where it
 * has none; where it has one, the installation's source (engine program/live.ts servedLiveOf), whose version notice
 * ends each of its watches at a migration, a constant read's too, so an installation with no source is the login's
 * refusal (UnsourcedLogin); and a routed read's footprint the source does not decode, its tables and routing columns
 * (readGaps), the refusal of the first such read's program (RefusedProgram, UncoveredRead).
 */
const loginLive = (
	reads: ReadonlyArray<LiveRead>,
	root: Identifier<"schema">,
	source: ServedSnapshot["derived"]["live"]
): Result.Result<ServedLive, UnsourcedLogin | RefusedProgram> => {
	const [first] = reads
	if (first === undefined) {
		return Result.succeed({ kind: "none" })
	}
	if (source.kind === "none") {
		return Result.fail({ _tag: "UnsourcedLogin", read: { role: first.role, program: first.program } })
	}
	for (const read of reads) {
		const [gap, ...gaps] = read.live.kind === "routed" ? readGaps(source, read.live.footprint) : []
		if (gap !== undefined) {
			return Result.fail(
				refusedProgram(read.role, read.program)({ _tag: "UncoveredRead", gaps: [gap, ...gaps] })
			)
		}
	}
	return Result.succeed(servedLiveOf(root, source))
}

/**
 * The served file of a login's compile (see the header): the login, the snapshot fingerprint it compiled under, its
 * base and that level's index, its PostgreSQL role, its base's schema and the prologue's and session's texts, its live
 * source, the codes of exactly the rosters its roles read, the laws above its base, and its roles. A ledger or login
 * role the naming door refuses is its CompileError, at the login; a program whose projection is refused, a workload
 * ChangeSet no call can serve, a member read through an index the snapshot does not hold, a shape no wire spells, or a
 * live read the snapshot's live source does not serve, a watching login's over a snapshot with no source among them,
 * its RefusedProgram, at the program; a live read over an installation with no live source, UnsourcedLogin, at the
 * login. Its live source is decided from its live reads alone (loginLive): a login with no live read, every read of
 * it answered or none at all, holds none and needs none; every other holds the installation's source, whose version
 * notice ends each of its watches at a migration, a constant read's too.
 */
export const servedFileOf = (
	compiled: CompiledServed
): Result.Result<ServedFile, CompileError | RefusedProgram | UnsourcedLogin> =>
	Result.gen(function* () {
		const { login, snapshot } = compiled
		const [first, ...rest] = compiled.roles
		if (first === undefined) {
			defect("a compiled login holds a role")
		}
		const schema = first.artifacts.names.schema
		const [root] = snapshot.base
		const ledger = yield* toResult(ledgerStatements(schema))
		const role = yield* toResult(loginStem(login))
		const roles = yield* Result.all([
			roleOf(first, compiled.footprints),
			...Arr.map(rest, (layered) => roleOf(layered, compiled.footprints))
		])
		const used = servedRosters(roles)
		const live = yield* loginLive(liveReadsOf(roles), root, snapshot.derived.live)
		return {
			login: login.name,
			fingerprint: snapshot.fingerprint,
			base: login.base.name,
			level: levelChain(login.base).length - 1,
			role,
			schema,
			prologue: {
				seal: ledger.seal.text,
				fence: prepared(ledger.fence.text),
				enter: prepared(ledger.enter.text)
			},
			session: servedSession,
			live,
			rosters: new Map(
				Arr.map(
					Arr.filter([...snapshot.codes.rosters], ([name]) => used.has(name)),
					([name, codec]) => [name, codec.codes] as const
				)
			),
			matchers: servedMatchers(roles),
			closed: closedOfLogin(compiled.roles),
			above: servedAbove(lawsAbove(snapshot)),
			tables: tablesOf(
				snapshot.derived.tables,
				readableOf(first.artifacts.checked.canonical, compiled.footprint)
			),
			roles,
			records: compiled.records
		}
	})
