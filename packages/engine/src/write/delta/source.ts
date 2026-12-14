import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import { mapNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import { sameContent } from "#compiler/core/canonical.ts"
import { compareStrings } from "#compiler/core/order.ts"
import type { Made } from "#compiler/core/phantom.ts"
import { type DeleteStates, deleteHeading } from "#compiler/core/writings.ts"
import type { QueryDesc, RelationDesc, StatementDesc, Writing } from "#compiler/ir/desc.ts"
import type { DeltaSide } from "#compiler/ir/rel.ts"
import type { SchemaInfo } from "#compiler/query/build/scope.ts"
import { relationHeading, sourceInfo, sourceValue } from "#compiler/query/build/state.ts"
import { writableEntry } from "#compiler/schema/entry.ts"
import type { SchemaContent } from "#compiler/schema/levels.ts"
import { malformed } from "#compiler/schema/protocol.ts"
import { namedRelation, relationDescOf } from "#compiler/schema/relation.ts"
import { worldDraftOf } from "#compiler/schema/world.ts"
import type { Delta } from "#compiler/types/changeset/changeset.ts"
import type { Carriers, Headed } from "#compiler/types/core/phantom.ts"
import type { BuiltOver } from "#compiler/write/changeset/levels.ts"

/** The Delta as a JavaScript caller's read-back callback sees it: each side a source of any relation it names. */
export interface DeltaValue {
	readonly added: (relation: unknown) => Made
	readonly removed: (relation: unknown) => Made
	readonly met: (relation: unknown) => Made
}

/** The relation a member names, by its name: an ordinary relation of the schema or the fragment, or of a ChangeSet over a role a whole
 * ordinary entry or a query entry, whose writability the role's write list decides. */
export const memberRelation = (relation: unknown, over: BuiltOver, label: string): string => {
	if (over.kind !== "role") {
		return writableRelation(relation, over, label)
	}
	const world = worldDraftOf(relation)
	if (world === undefined) {
		return writableRelation(relation, over, label)
	}
	const entry = over.entries.get(world.name)
	if (entry?.kind !== "world") {
		throw malformed(
			label,
			`a relation of the ChangeSet's role ${over.desc.name}; ${world.name} is not one of its relations`
		)
	}
	return world.name
}

/** What a relation no ChangeSet writes is, by its kind: a roster or a closed relation, whose rows the schema fixes, or a
 * derived relation, a stored query. */
const unwritable = (kind: "closed" | "closedRelation" | "derived"): string =>
	kind === "derived" ? "a derived relation" : "a closed relation"

/** The ordinary relation a delta, a member or a ChangeSet method names, by declared name, refused when it is not one of
 * the schema's ordinary relations (WritableCheck), or of a role's whole ordinary entries. */
const writableRelation = (relation: unknown, over: BuiltOver, label: string): string => {
	const named = namedRelation(relation, label)
	if (named.kind !== "relation") {
		throw malformed(
			label,
			`an ordinary relation; ${named.name} is ${unwritable(named.kind)}, which no ChangeSet writes`
		)
	}
	const desc = relationDescOf(relation, label)
	const declared = over.relations.get(named.name)
	if (declared !== undefined && declared !== desc && !sameContent(declared, desc)) {
		throw malformed(
			label,
			`a relation of the ChangeSet's schema ${over.kind === "role" ? over.desc.base.name : over.desc.name}; ${named.name} is another relation of its name`
		)
	}
	return declaredWritable(named.name, over, label)
}

/** The ordinary relation the schema or the fragment, or a role's whole ordinary entries, declare under `name`, refused
 * when it is none. */
const declaredWritable = (name: string, over: BuiltOver, label: string): string => {
	const declared = over.relations.get(name)
	if (declared === undefined) {
		throw malformed(
			label,
			`a relation of the ChangeSet's schema ${over.kind === "role" ? over.desc.base.name : over.desc.name}; ${name} is not one of its relations`
		)
	}
	if (declared.kind !== "relation") {
		throw malformed(
			label,
			`an ordinary relation; ${name} is ${unwritable(declared.kind)}, which no ChangeSet writes`
		)
	}
	if (over.kind === "role" && over.entries.get(name)?.kind !== "whole") {
		throw malformed(
			label,
			`a relation of the ChangeSet's role ${over.desc.name}; ${name} is not one of its entries`
		)
	}
	return name
}

/** The relation a member names by its declared name alone, insertAll's key: of a ChangeSet over a role a query entry, or
 * an ordinary relation as `memberRelation` finds one. */
export const memberRelationNamed = (name: string, over: BuiltOver, label: string): string =>
	over.kind === "role" && over.entries.get(name)?.kind === "world"
		? name
		: declaredWritable(name, over, label)

/** A relation's field, or a query entry's, as a delete states its facts by it: its name and how it is written. */
interface StatedColumn {
	readonly name: string
	readonly writing: Writing
}

/** Every statement of `content` and of every level below it, in canonical form. */
const levelStatements = (content: SchemaContent): ReadonlyArray<StatementDesc> => [
	...content.canonical.map((c) => c.form),
	...content.bases.flatMap(levelStatements)
]

/** The content of the level a ChangeSet is built over: a schema's or a fragment's own, a role's base's. */
const builtContent = (over: BuiltOver): SchemaContent =>
	over.kind === "role" ? over.base : over.content

/** The fields of the ordinary relation `desc`, each with how it is written, in canonical field order. */
const relationColumns = (desc: RelationDesc): ReadonlyArray<StatedColumn> => {
	if (desc.kind !== "relation") {
		return defect(`a delete's relation is an ordinary relation; ${desc.name} is a ${desc.kind}`)
	}
	return Object.entries(desc.fields)
		.map(([name, decl]) => ({ name, writing: decl.writing }))
		.toSorted((a, b) => compareStrings(a.name, b.name))
}

/**
 * The fields a delete of `name` states its facts by (core/writings.ts deleteHeading), in canonical field order, where
 * `name` is a relation memberRelationNamed found on `over`: a query entry's head fields, each written as the field of
 * its target it writes (schema/entry.ts writableEntry); a tree's root fields (ir/desc.ts StatementDesc `tree`); any
 * other relation's fields a member writes. The write front end checks every delete's head against the same heading,
 * read off the checked schema, so a query built from these is a delete's query.
 */
export const deleteStatedOf = (
	name: string,
	over: BuiltOver,
	label: string
): ReadonlyArray<string> => {
	const states = over.kind === "role" ? roleStates(over, name, label) : relationStates(over, name)
	return deleteHeading(states)
		.map((c) => c.name)
		.toSorted(compareStrings)
}

/** The head fields of the query entry `name` of `over`'s role, defined by `query`, each written as the field of its
 * target it writes (schema/entry.ts writableEntry). */
const entryColumns = (
	over: Extract<BuiltOver, { readonly kind: "role" }>,
	name: string,
	query: QueryDesc,
	label: string
): ReadonlyArray<StatedColumn> => {
	const writable = writableEntry(over.desc.base, { name, query })
	if (!writable.ok) {
		throw malformed(
			label,
			`a query entry its role writes through; ${name} is not writable (${writable.error.reason.kind})`
		)
	}
	const target = relationColumns(
		defined(over.relations.get(writable.value.target), "a writable entry's target")
	)
	return [...writable.value.head].map(([head, { field }]) => ({
		name: head,
		writing: defined(
			target.find((c) => c.name === field),
			"the target's field an entry's head field writes"
		).writing
	}))
}

/** What a delete through the entry `name` of `over`'s role states its facts by: a query entry's head fields, a whole
 * entry's its relation's (`relationStates`). */
const roleStates = (
	over: Extract<BuiltOver, { readonly kind: "role" }>,
	name: string,
	label: string
): DeleteStates<StatedColumn> => {
	const entry = over.entries.get(name)
	return entry?.kind === "world"
		? { kind: "facts", heading: entryColumns(over, name, entry.query, label) }
		: relationStates(over, name)
}

/** What a delete of the relation `name` states its facts by: a tree's root fields, any other's fields. */
const relationStates = (over: BuiltOver, name: string): DeleteStates<StatedColumn> => {
	const columns = relationColumns(defined(over.relations.get(name), "a delete's relation"))
	const [root] = levelStatements(builtContent(over)).flatMap((s) =>
		s.kind === "tree" && s.member.relation === name ? [s.root] : []
	)
	return root === undefined
		? { kind: "facts", heading: columns }
		: {
				kind: "tree",
				root: mapNonEmpty(root, (field) =>
					defined(
						columns.find((c) => c.name === field),
						"a tree's root field"
					)
				)
			}
}

/**
 * One side of the delta of `relation`, a source of the relation's heading, its carriers' type C the relation's, which
 * the caller's type names.
 */
const deltaSource = <C extends Carriers>(
	over: BuiltOver,
	info: SchemaInfo,
	side: DeltaSide,
	relation: unknown
): Made & Headed<C> => {
	const label = `delta.${side}`
	const name = memberRelation(relation, over, label)
	const heading =
		worldDraftOf(relation) === undefined
			? relationHeading(relation, info.env, label)
			: sourceInfo(relation, label, info.env).heading
	return sourceValue<C>({ kind: "delta", side, relation: name }, heading, `delta.${side}(${name})`)
}

/** The Delta of a ChangeSet over `over`, at its public type Delta<S>: each source's carriers are its relation's own
 * heading, which the relation's type names. A JavaScript caller's callback receives the same value (`DeltaValue`).
 * `read(name, (delta) => query)` calls its callback once, with a Delta over the ChangeSet's schema. delta.added(R) and
 * delta.removed(R) are sources of R's heading, recorded in the read-back's Description as a delta source
 * ({ kind: "delta", side, relation }): the facts of R this application made present, R in the final state minus R in
 * the initial state, and the facts it made absent, the reverse. Both are netted across strata. delta.met(R), a source
 * of R's heading too, holds the stored facts of R the application's insertions met at their arbiter key and did not
 * refuse, each whole as stored (insert/protocol.ts writesMet), read where the one statement inserting R returns them.
 * R is an ordinary
 * relation of some level of the schema (`WritableOf`), or of a ChangeSet over a role a whole ordinary entry or a query
 * entry, a source of the entry's heading (`deltaEntries` says which entries' deltas a write can deliver): a closed or
 * derived relation changes only through its declaration or the judge's upkeep, never through a ChangeSet, so it has no
 * delta.
 * A read-back may name the delta of an ordinary relation the ChangeSet does not write, which is empty; the checker
 * admits it and the write program supplies the empty relation. A delta source is local to the read-back: it carries no
 * schema and no origin, so it is matched only through `v` and `match` inside the callback's rules, like a relation
 * parameter. */
export const delta = <S>(over: BuiltOver, info: SchemaInfo): Delta<S> => {
	const value: Delta<S> = {
		added: (relation) => deltaSource(over, info, "added", relation),
		removed: (relation) => deltaSource(over, info, "removed", relation),
		met: (relation) => deltaSource(over, info, "met", relation)
	}
	return Object.freeze(value)
}
