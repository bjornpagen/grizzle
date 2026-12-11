/**
 * A compiled write's isolation facts (analysis/isolation/facts.ts MemberFacts), extracted from the statements its flight
 * may send before its borrows (extract.ts memberFacts), read back by its role's names (ExtractNames): what the borrow
 * rules prove its flight by (write/program/compile.ts LockPlan), extracted once, as its member compiles, so nothing
 * holds its statements' ASTs past its compile.
 */
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import { isNonEmpty, mapNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import {
	type ReadonlyTupleMap,
	type ReadonlyTupleSet,
	TupleMap,
	TupleSet
} from "@bjornpagen/grizzle-text/base/tuple-map"
import type { GeneratedLawColumn, MemberFacts } from "#compiler/analysis/isolation/facts.ts"
import { roleWriteRows } from "#compiler/analysis/schema.ts"
import { catchRefusal, unwrap } from "#compiler/core/canonical.ts"
import { inputField, type InputKey } from "#compiler/core/certificate.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import { identifierOf } from "#compiler/core/identity.ts"
import { headNameOf, headsOf } from "#compiler/ir/instant.ts"
import { evidenceCatalog } from "#compiler/laws/model/catalog.ts"
import type {
	ArrayPart,
	DeclaredValue,
	NestedRowsParamSlot,
	RelationColumn,
	WriteParamSlot
} from "#compiler/lower/conservative/types.ts"
import { fieldGeneration } from "#compiler/physical/ddl/expr.ts"
import { libraryRef, tablelessLibrary } from "#compiler/physical/ddl/library.ts"
import {
	anonymousTables,
	entryMembership,
	entryProbes,
	holdMembership,
	type Membership,
	type MembershipContext,
	narrowedOver,
	ownerHolds
} from "#compiler/physical/ddl/roles.ts"
import {
	argumentColumn,
	argumentsRow,
	type CallReads,
	type Definition,
	type ExtractNames,
	type Generation,
	type TableColumn,
	memberFacts,
	policyRow,
	type SlotFill
} from "#compiler/program/isolation/extract.ts"
import { generatedColumns } from "#compiler/program/isolation/input.ts"
import type { ArtifactsWorld, SchemaArtifacts } from "#compiler/program/schema.ts"
import type { Expr, Dml } from "#compiler/sql/ast.ts"
import { col } from "#compiler/sql/build.ts"
import { borrowFunction, escalatingBorrowFunction } from "#compiler/write/borrow/function.ts"
import { composedAlone, renderMembership } from "#compiler/write/entry/render.ts"
import type { SentFlight } from "#compiler/write/program/artifact.ts"
import { refusalFunction } from "#compiler/write/refusal.ts"

/** A statement as a flight sends it (SentStatement). */
const sentStatement = (statement: SentFlight["statements"][number]): SentStatement => ({
	ast: statement.ast,
	slots: statement.spec.paramSlots
})

/** A statement a flight may send: its AST, and what fills each of its placeholders, $n the slot n - 1. */
interface SentStatement {
	readonly ast: Dml
	readonly slots: ReadonlyArray<WriteParamSlot>
}

/**
 * Every statement a compiled write's flight may send beside its borrows, in the order it sends them
 * (adapter/apply/run.ts): its write statements (write/program/served.ts projectWrite), then its read-backs', which run
 * in the change's own transaction, each a statement of the flight's whose step is its read-back's: a read-back riding a
 * write statement is parts of that statement (write/program/artifact.ts ReadBackCarried), and sends nothing of its own.
 * The admission an own statement carries (write/program/admission.ts) reads the call's parameters alone, no relation.
 * A settled flight's borrow statement and its guard (runtime/write/steps.ts BorrowStep) are none: they are what the
 * borrow rules prove of the others, which they lead, and read only the keys the proof plans.
 */
const flightStatements = (flight: SentFlight): ReadonlyArray<SentStatement> => {
	const proved = flight.statements.filter((s) => s.step.kind !== "borrow")
	return [
		...proved.filter((s) => s.step.kind !== "readBack").map(sentStatement),
		...proved.filter((s) => s.step.kind === "readBack").map(sentStatement)
	]
}

/** What fills a declared parameter's placeholder (slotFill): a scalar's parameter, by its name, or a relation
 * parameter's array (`inputFill`). */
const declaredFill = (value: DeclaredValue): SlotFill => {
	switch (value.kind) {
		case "scalar":
			return { kind: "param", name: value.param }
		case "relation":
			return inputFill({ kind: "parameter", param: value.param }, value.columns, value.part)
	}
}

/**
 * What fills a placeholder, as the extractor reads it (extract.ts SlotFill): a declared scalar's parameter, by its
 * name; a relation parameter's or a member slot's array of one column, that field of its input's heading; an
 * admission's, the declared parameter's it admits; and any other array, a stratum's nested rows' or an input's count.
 */
const slotFill = (slot: WriteParamSlot): SlotFill => {
	switch (slot.kind) {
		case "scalar":
		case "relation":
			return declaredFill(slot)
		case "admission":
			return declaredFill(slot.admits)
		case "member":
			return inputFill(
				{ kind: "member", slot: slot.slot, relation: slot.relation },
				slot.columns,
				slot.part
			)
		case "nestedRows":
			return nestedFill(slot)
		case "lock":
		case "reserve":
			return defect(
				"a lock fact or a reserve, which only a borrow statement holds, among the statements whose facts are read"
			)
	}
}

/**
 * The fill of one array of a stratum's host-filled rows (ir/products.ts FilledRows), the walk's nested rows or a fresh
 * fill's members: that column of the rows as an input of the call's (core/certificate.ts InputKey `filled`), one value per row,
 * which a borrow keys by its arrays as a relation parameter's; none for their count.
 */
const nestedFill = (slot: NestedRowsParamSlot): SlotFill => {
	if (slot.part.kind === "count") {
		return { kind: "rows" }
	}
	const column = slot.columns[slot.part.index]
	if (column === undefined) {
		defect("a nested rows' array of a column their layout holds")
	}
	return inputField(
		{ kind: "filled", stratum: slot.stratum, relation: slot.relation, rows: slot.rows },
		column.name
	)
}

/** The fill of one array of a relation input: its column's field, or, for its count, none. */
const inputFill = (
	input: InputKey,
	columns: ReadonlyArray<RelationColumn>,
	part: ArrayPart
): SlotFill => {
	if (part.kind === "count") {
		return { kind: "rows" }
	}
	const column = columns[part.index]
	if (column === undefined) {
		defect("an input's array of a column its input holds")
	}
	return inputField(input, column.name)
}

/**
 * How the extractor reads a role's statements back (program/isolation/extract.ts ExtractNames), from the names its
 * artifacts give the installation's objects:
 *
 * - a stored relation's table and a stored derived relation's table are that relation, a table the role reads
 *   under a row policy of its own among them, a stored canonical relation of an import no declaration names
 *   (analysis/derived/canonical.ts) among them;
 * - each whole view the role is named (physical/ddl/names.ts NamedRole `views`, the one value its statements' view
 *   names are read off, worldNames) is the relation it names: a whole entry's, and each stored derived relation's the
 *   role reads in full though it holds no entry of it (schema/own.ts OwnedRole `wholeDerived`), in its level's schema
 *   of whole views, `__<level>_<digest>`; and the whole view of each canonical relation its base names nowhere that it reads
 *   (physical/ddl/roles.ts anonymousTables) is that relation; a view of a query entry is its definition (roleWorld);
 * - a place's head table is the relation the place numbers: each of its rows is one group's head, its columns the
 *   group's columns of that relation (write/insert/stamp.ts), so a statement's write of it, a delete's place release,
 *   writes that relation's rows' derived fact at those keys, under the unit their rows sit under;
 * - a column of a stored relation's table is its field, and none of a law column;
 * - the refusal function, the borrow function, which takes the advisory locks its keys name and reads no table
 *   (write/borrow/function.ts), each of the installation's constants (physical/ddl/names.ts InstallNames `constants`: a
 *   closed relation's, and a roster's names constant, which a role view's decoded column reads, and its live-codes
 *   constant, so a statement reads one wherever it stands, through a query entry's view among them), each library function whose
 *   definition reads no table (physical/ddl/library.ts tablelessLibrary, a text's digest among them), each declared function and each head's
 *   stamp function read no table: a declared function runs as the installation's function owner, which holds no
 *   privilege on any table or view, so a read of one fails its call with 42501 (physical/ddl/functions.ts); a stamp
 *   function writes and reads only its head's table, which no relation names, and returns each child's stamp, a value
 *   its call takes as it takes the clock's (physical/ddl/stamps.ts); a world function is what roleWorld reads it as;
 *   any other function may read any (extract.ts CallReads);
 * - the role's row policies are its own (roleWorld);
 * - the objects an ON CONFLICT with no target arbitrates on a relation's table are its primary key's, each UNIQUE's and
 *   each range key's natives, each by the columns of its fields.
 *
 * Every name the extractor meets that these do not name is a fault the borrow rules refuse (`facts`), never a pass. A role's world
 * is rendered as the installation renders it, which refuses it where its rendering does.
 */
export const extractNames = (
	artifacts: SchemaArtifacts
): Result.Result<ExtractNames, CompileError> => {
	const installed = installedOf(artifacts)
	const world = artifacts.world
	const read =
		world.kind === "role" ? catchRefusal(() => roleWorld(artifacts, world)) : Result.ok(noWorld)
	if (!read.ok) {
		return read
	}
	const { calls, policies, definitions } = read.value
	/** The role's whole views, each the relation it names: installed objects all, so none is named as a table is. */
	const viewed = new TupleMap<Qualified, string>()
	if (world.kind === "role") {
		const names = artifacts.names
		for (const view of world.named.views.values()) {
			if (view.kind === "whole" && installed.tabled.has(view.relation)) {
				viewed.set([identifierOf(view.schema), identifierOf(view.name)], view.relation)
			}
		}
		for (const { name } of anonymousTables(world.checked)) {
			const view = names.canonicalWholeView(name)
			viewed.set([identifierOf(view.schema), identifierOf(view.name)], view.relation)
		}
	}
	const { relations, columns, noTable, generations, lawColumns } = installed
	/** What each function a statement may call reads beside an opaque read: the installation's that read no table, and
	 * the role's world functions. */
	const called = new TupleMap<Qualified, CallReads>()
	for (const fn of noTable) {
		called.set(fn, readsNothing)
	}
	for (const [fn, reads] of calls) {
		called.set(fn, reads)
	}
	return Result.ok({
		relationOf: (table) =>
			relations.get([table.schema, table.name]) ?? viewed.get([table.schema, table.name]),
		columnOf: (relation, column) => columns.get([relation, column]),
		callOf: (fn) => called.get([fn.schema, fn.name]) ?? readsAny,
		policyOf: (table) => policies.get([table.schema, table.name]),
		definitionOf: (view) => definitions.get([view.schema, view.name]),
		generatedOf: (relation) => generations.get(relation) ?? [],
		generatedLawColumnsOf: (relation) => lawColumns.get(relation) ?? []
	})
}

/**
 * What extractNames reads off an installation, whatever world reads it (ExtractNames): its relations' tables, each the
 * relation it is (`relations`), no head's, which no served statement names (physical/ddl/stamps.ts), the stored relations among them (`tabled`), its relations'
 * columns each what it holds (extract.ts TableColumn, a field or a law column the law model adds), the functions that read no table, and each relation's generations and law columns
 * generated from a field (`lawColumns`), stated once per installation (installedOf). PostgreSQL names no table and no
 * view alike in one schema (pg_class's unique (relname, relnamespace)), so a world's views name none of these tables.
 */
interface InstalledNames {
	readonly tabled: ReadonlySet<string>
	readonly relations: ReadonlyTupleMap<Qualified, string>
	readonly columns: ReadonlyTupleMap<Qualified, TableColumn>
	readonly noTable: ReadonlyTupleSet<Qualified>
	readonly generations: ReadonlyMap<string, ReadonlyArray<Generation>>
	readonly lawColumns: ReadonlyMap<string, ReadonlyArray<GeneratedLawColumn>>
}

/** Each installation's InstalledNames, by the objects it is read from: its names, owned schema, laws and checked
 * schema, which every role over a base holds of the base's (program/schema.ts roleArtifacts). */
const installations = new WeakMap<
	SchemaArtifacts["names"],
	WeakMap<
		SchemaArtifacts["owned"],
		WeakMap<SchemaArtifacts["laws"], WeakMap<SchemaArtifacts["checked"], InstalledNames>>
	>
>()

/** An installation's InstalledNames, stated once (installations). */
const installedOf = (artifacts: SchemaArtifacts): InstalledNames =>
	installations
		.getOrInsertComputed(artifacts.names, () => new WeakMap())
		.getOrInsertComputed(artifacts.owned, () => new WeakMap())
		.getOrInsertComputed(artifacts.laws, () => new WeakMap())
		.getOrInsertComputed(artifacts.checked, () => installedNames(artifacts))

/** An installation's InstalledNames, read from its artifacts. */
const installedNames = (artifacts: SchemaArtifacts): InstalledNames => {
	const names = artifacts.names
	const tabled = new Set([
		...Object.values(artifacts.owned.relations).flatMap((r) =>
			r.kind === "relation" ? [r.name] : []
		),
		...artifacts.checked.derived.map((a) => a.name)
	])
	const relations = new TupleMap<Qualified, string>()
	for (const name of tabled) {
		const table = names.relation(name)
		relations.set([table.schema, table.name], name)
	}
	const columns = new TupleMap<Qualified, TableColumn>()
	const refuse = refusalFunction(names.schema)
	const borrow = borrowFunction(names.schema)
	const escalating = escalatingBorrowFunction(names.schema)
	const noTable = new TupleSet<readonly [string, string]>()
		.add([refuse.schema, refuse.name])
		.add([borrow.schema, borrow.name])
		.add([escalating.schema, escalating.name])
	for (const fn of tablelessLibrary) {
		const ref = libraryRef(names.schema, fn)
		noTable.add([ref.schema, ref.name])
	}
	for (const fn of Object.keys(artifacts.owned.functions)) {
		const { ref } = names.declaredFunction(fn)
		noTable.add([ref.schema, ref.name])
	}
	for (const [name, r] of Object.entries(artifacts.owned.relations)) {
		if (r.kind === "relation") {
			for (const field of Object.values(r.fields)) {
				columns.set([name, names.column(name, field.name)], { kind: "field", field: field.name })
			}
		}
	}
	for (const fn of names.constants) {
		noTable.add([fn.schema, fn.name])
	}
	/** What a generated field's expression is lowered over: no law column, since it reads the row's written fields
	 * alone, PostgreSQL refusing a generation that reads a generated column (42P17), a law column among them. */
	const generatedReads = { names, lawColumnsOf: () => new Map() }
	const generations = new Map<string, ReadonlyArray<Generation>>()
	for (const { relation } of artifacts.laws.relations.values()) {
		const fields = new Map(
			relation.fields.map((f) => [names.column(relation.name, f.name), f.name])
		)
		generations.set(
			relation.name,
			relation.fields.flatMap((field): ReadonlyArray<Generation> => {
				const generation = fieldGeneration(generatedReads, relation, field)
				return generation.kind === "stored"
					? [
							{
								relation: relation.name,
								field: field.name,
								column: names.column(relation.name, field.name),
								expr: generation.expr,
								fields
							}
						]
					: []
			})
		)
	}
	for (const a of artifacts.checked.derived) {
		for (const c of a.heading) {
			columns.set([a.name, names.column(a.name, c.name)], { kind: "field", field: c.name })
		}
	}
	for (const head of headsOf(artifacts.laws.theory.instants)) {
		const stamp = names.stamp(headNameOf(head))
		noTable.add([stamp.schema, stamp.name])
	}
	for (const n of artifacts.laws.natives) {
		if (n.namespace === "column") {
			columns.set([n.object.relation.name, n.object.column], {
				kind: "law",
				column: n.object.column
			})
		}
	}
	return {
		tabled,
		relations,
		columns,
		noTable,
		generations,
		lawColumns: generatedColumns(artifacts.laws, names)
	}
}

/** An installed object by its schema and its name. */
type Qualified = readonly [string, string]

/** A call of a function that reads no row a borrow holds (extract.ts CallReads `nothing`). */
const readsNothing: CallReads = { kind: "nothing" }

/** A call of a function that may read any table (extract.ts CallReads `opaque`). */
const readsAny: CallReads = { kind: "opaque" }

/**
 * What a role's statements read beyond their text (ExtractNames `callOf`, `policyOf`, `definitionOf`), each object by
 * its schema and its name: what each world function's call reads, each row policy's predicate and each query entry's
 * view's definition.
 */
interface RoleWorldReads {
	readonly calls: ReadonlyTupleMap<Qualified, CallReads>
	readonly policies: ReadonlyTupleMap<Qualified, Expr>
	readonly definitions: ReadonlyTupleMap<Qualified, Definition>
}

/** Reality's: no role, so no world function, row policy or role view. */
const noWorld: RoleWorldReads = {
	calls: new TupleMap(),
	policies: new TupleMap(),
	definitions: new TupleMap()
}

/**
 * What the role of the world `world` installs that its statements read beyond their text, rendered as the installation renders each
 * (physical/ddl/roles.ts addRole), over its base checked, its installed names and its catalog (laws/model/catalog.ts
 * evidenceCatalog), the installation's own:
 *
 * - each filtered entry's world functions (analysis/schema.ts HeldRows): its filter function where its filter reads
 *   another relation, read as its body, the entry's membership (write/entry/render.ts renderMembership), over its
 *   arguments (extract.ts argumentsRow) in its parameters' order; and each key and unique probe (physical/ddl/roles.ts
 *   entryProbes), read as nothing, the arbitration its addition's insert makes (extract.ts CallReads `nothing`);
 * - each table the role's row policy narrows, its own writable entry's target (physical/ddl/roles.ts entryMembership)
 *   and the owner of each family whose member it writes through no entry of the owner (holdMembership), with the
 *   policy's predicate over its row (extract.ts policyRow);
 * - each query entry's view, by its name in the role's schema, with its definition before the binding pass and its
 *   columns, the role's world view (physical/access/world-views.ts roleWorldViews, ArtifactsWorld `views`), the one
 *   derivation of it, whose binding the installation creates the view from: the view's every row is its definition's,
 *   the decoded name of a closed id beside its code read from a constant, which reads no table.
 */
const roleWorld = (
	artifacts: SchemaArtifacts,
	world: Extract<ArtifactsWorld, { readonly kind: "role" }>
): RoleWorldReads => {
	const names = artifacts.names
	const model = artifacts.laws
	const role = world.named.owned
	const cx: MembershipContext = {
		checked: world.checked.world.base,
		catalog: evidenceCatalog(artifacts)
	}
	const argument = (position: number): Expr => col(argumentsRow, argumentColumn(position))
	const calls = new TupleMap<Qualified, CallReads>()
	const policies = new TupleMap<Qualified, Expr>()
	const policed = (relation: string, membership: Membership): void => {
		if (membership.kind === "narrowed") {
			const table = names.relation(relation)
			policies.set(
				[table.schema, table.name],
				narrowedOver(membership.disjuncts, (f) => col(policyRow, names.column(relation, f.name)))
			)
		}
	}
	const written = [...world.checked.world.writes.values()]
	const writers = new Map<string, { readonly entry: string; readonly membership: Membership }>()
	for (const w of written) {
		const relation = w.target.name
		const membership = entryMembership(names, cx, world.named.theory, w)
		writers.set(relation, { entry: `${role.name}.${w.name}`, membership })
		policed(relation, membership)
		const rows = roleWriteRows(w)
		if (rows.kind === "every") {
			continue
		}
		const writable = rows.entry
		if (writable.filter.readsOther) {
			const fn = world.names.filterFunction(w.name, [])
			calls.set([fn.schema, fn.name], {
				kind: "inlined",
				body: unwrap(
					renderMembership(writable, {
						schema: cx.checked,
						names,
						catalog: cx.catalog,
						row: (_, position) => argument(position),
						composing: composedAlone
					})
				)
			})
		}
		for (const probe of entryProbes(model, writable)) {
			const fn = world.names.probe(w.name, probe, [])
			calls.set([fn.schema, fn.name], readsNothing)
		}
	}
	for (const hold of ownerHolds(model, written)) {
		if (!writers.has(hold.owner.name)) {
			policed(
				hold.owner.name,
				holdMembership(names, role, hold, (member) =>
					defined(writers.get(member), `the writer of ${member}, a member ${role.name} writes`)
				)
			)
		}
	}
	const definitions = new TupleMap<Qualified, Definition>()
	for (const view of world.views) {
		const viewName = world.names.view(view.entry)
		definitions.set([viewName.schema, viewName.name], {
			query: view.definition,
			columns: view.binding.columns
		})
	}
	return { calls, policies, definitions }
}

/**
 * The facts of `flight`, a compiled write's of change member `name` (extract.ts memberFacts), its artifact's or its
 * unsettled flight's (write/program/artifact.ts SentFlight), read back by `names`: one set, or none where its flight
 * sends no statement.
 */
export const compiledFacts = (
	name: string,
	flight: SentFlight,
	names: ExtractNames
): ReadonlyArray<MemberFacts> => {
	const sent = flightStatements(flight)
	return isNonEmpty(sent)
		? [
				memberFacts(
					name,
					mapNonEmpty(sent, (s) => s.ast),
					names,
					(statement, n) =>
						slotFill(
							defined(
								sent[statement]?.slots[n - 1],
								"a placeholder its statement allocates no slot for"
							)
						)
				)
			]
		: []
}
