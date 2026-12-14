import { sameOrder } from "@bjornpagen/grizzle-text/base/array"
import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { builder as publicBuilder } from "#compiler/core/builder.ts"
import { orThrow, sameContent } from "#compiler/core/canonical.ts"
import type { LoginRule, RoleRule } from "#compiler/core/causes.ts"
import type { SessionsLimit } from "#compiler/core/connections.ts"
import { CompileError, ruleRefused } from "#compiler/core/errors.ts"
import { once } from "#compiler/core/lazy.ts"
import type { SourceLoc } from "#compiler/core/loc.ts"
import { compareStrings } from "#compiler/core/order.ts"
import { builtMark } from "#compiler/core/phantom.ts"
import { hasProperties, isList, isPlainRecord } from "#compiler/core/record.ts"
import type { Sla } from "#compiler/core/sla.ts"
import { recordLogin, recordRole } from "#compiler/core/stems.ts"
import {
	levelRelations,
	admitLoginRoles,
	type ContextDesc,
	contextFieldAdmits,
	contextOver,
	type ContextFactSourceKind,
	decodeRoleOver,
	type FieldDesc,
	heldRelation,
	type LoginDesc,
	levelOrder,
	type QueryDesc,
	type RelationDesc,
	type RoleDesc,
	type RoleEntryDesc,
	type RoleWriting,
	type SchemaDesc,
	type ScopeDesc,
	type StatementDesc,
	transitionLawRelations,
	type WriteMode,
	writtenNames
} from "#compiler/ir/desc.ts"
import { writableEntry } from "#compiler/schema/entry.ts"
import { levelsOfContent, levelsUnder } from "#compiler/schema/level-walk.ts"
import { refuseCrossing } from "#compiler/schema/level.ts"
import { emptyLevel, isLevelOf, type SchemaContent, sameLevel } from "#compiler/schema/levels.ts"
import { entryContextBreak, type OwnedRole, ownBuiltRole } from "#compiler/schema/own.ts"
import {
	builderLoc,
	frozenCopy,
	frozenTuple,
	malformed,
	ownedDesc,
	ownedEntry,
	ownedEntryOf,
	ownedKind,
	ownValue,
	queryDescOf,
	querySchemaOf,
	requireName
} from "#compiler/schema/protocol.ts"
import { record, roleRelations, wholeEntries } from "#compiler/schema/record.ts"
import { valueTypeOf } from "#compiler/schema/relation.ts"
import { ownersOf } from "#compiler/schema/scope.ts"
import { expansionDescOf, statementDescOf } from "#compiler/schema/statements.ts"
import { loginStem, theoryRole } from "#compiler/schema/stem.ts"
import { attachesHeading, inputTexts, queryUses } from "#compiler/schema/walk.ts"
import type { InsertableNameOf } from "#compiler/types/changeset/changeset.ts"
import type { AnyWorkload } from "#compiler/types/db/workload.ts"
import type { DefinitionQuery } from "#compiler/types/derived/derived.ts"
import type { AnyRelation, AnyRoster } from "#compiler/types/schema/relation.ts"
import type { AnySchema } from "#compiler/types/schema/schema.ts"
import type {
	AnyLogin,
	AnyLoginRole,
	AnyRole,
	Context,
	AnyContext,
	ContextField,
	EntryValue,
	KeptStatements,
	Login,
	Role,
	RoleDefinition,
	RoleRelations,
	RoleWrites,
	SourceOf,
	WholeEntriesOf,
	WholeWritesOf,
	World,
	WritableNameOf,
	WrittenAs,
	WrittenUnder
} from "#compiler/types/schema/world.ts"

export const contextDescOf = (value: unknown): ContextDesc | undefined =>
	ownedDesc(value, "context")
export const roleDescOf = (value: unknown): RoleDesc | undefined => ownedDesc(value, "role")

/**
 * A role as a level (write/changeset/levels.ts), read once, when role(...) builds the role: its Description; its base's
 * content (levels.ts SchemaContent), which beside the Description is its identity (levels.ts sameRoleLevel); the
 * highest level of its base it holds, every relation of that level and below it whole under its own name but the
 * closed and derived relations, which no role holds and every role reads (desc.ts heldRelation); every relation of
 * every level of its base by name (levelRelations); and its entries by name.
 */
export interface RoleLevel {
	readonly desc: RoleDesc
	readonly base: SchemaContent
	/**
	 * The highest levels of its base the role holds, an antichain, every relation of each and of every level below it
	 * whole under its own name but the closed and derived relations: programs over any of them and every level below it
	 * run on the role, each over the role's world (schema/scope.ts). Its base itself for a full role; each of two levels
	 * beside one another it holds both of, where it holds no level above them; the empty level (levels.ts emptyLevel),
	 * which every role holds whole, for a role that holds not every relation of its base's root so.
	 */
	readonly whole: NonEmptyReadonlyArray<SchemaContent>
	readonly relations: ReadonlyMap<string, RelationDesc>
	readonly entries: ReadonlyMap<string, RoleEntryDesc>
}

/**
 * A built role's level (role(...)): its RoleLevel, and the role owned once over its base's Owned, the one the base's
 * value carries (levels.ts BuiltSchemaContent), or the refusal its ownership met, which the value holds from its first
 * read. Every reader of a built role's OwnedRole reads this one: records(...) over the role, its artifacts and describe.
 */
export interface BuiltRoleLevel extends RoleLevel {
	readonly owned: () => Result.Result<OwnedRole, CompileError>
}

export const loginDescOf = (value: unknown): LoginDesc | undefined => ownedDesc(value, "login")

/**
 * The highest levels of `content`, a base's levels, every relation of each and of every level below it a role holding
 * `holds`, its whole entries, holds under its own name, but the relations no role holds (desc.ts heldRelation): each
 * held level no other held level is over, so the levels held are every level below one of them; the empty level below
 * the root (levels.ts emptyLevel) when the root is not held so. `relations` is every relation of every level of the
 * base, by name.
 */
const wholeLevels = (
	content: SchemaContent,
	relations: ReadonlyMap<string, RelationDesc>,
	holds: ReadonlySet<string>
): NonEmptyReadonlyArray<SchemaContent> => {
	const ownHeld = (at: SchemaContent): boolean =>
		[...at.relations.keys()].every((name) => {
			const r = relations.get(name)
			return r === undefined || !heldRelation(r) || holds.has(name)
		})
	const held = levelsOfContent(content).filter((level) => levelsOfContent(level).every(ownHeld))
	const highest = held.filter(
		(level) => !held.some((other) => other !== level && levelsUnder(other.bases).includes(level))
	)
	return isNonEmpty(highest) ? highest : [emptyLevel]
}

/** The names of a role's whole entries, the relations of its base it holds under their own names. */
const wholeNames = (desc: RoleDesc): ReadonlySet<string> =>
	new Set(desc.relations.flatMap((e) => (e.kind === "whole" ? [e.name] : [])))

/**
 * The level of the role `desc` describes (BuiltRoleLevel), over its base of content `base`, `relations` every relation of
 * every level of that base by name (ir/desc.ts levelRelations), and the role owned by `owned` once, where it is first
 * read: what role(...) reads of the role it builds, over its base value's content, and what a role read from its
 * Description reads, over its base's content read from its description (program/input.ts roleOfDesc).
 */
export const roleLevelOver = (
	desc: RoleDesc,
	base: SchemaContent,
	relations: ReadonlyMap<string, RelationDesc>,
	owned: () => Result.Result<OwnedRole, CompileError>
): BuiltRoleLevel =>
	Object.freeze({
		desc,
		base,
		whole: wholeLevels(base, relations, wholeNames(desc)),
		relations,
		entries: new Map(desc.relations.map((e) => [e.name, e])),
		owned: once(owned)
	})

/** What a world relation value records: its name and definition, as its role's query entry. */
export interface WorldDraft {
	readonly name: string
	readonly query: QueryDesc
	readonly loc: SourceLoc
}
export const worldDraftOf = (value: unknown): WorldDraft | undefined => ownedDesc(value, "world")

/** The builders of a context, one per source of its fact, each by the signature a JavaScript caller's arguments meet. */
const contextBuilders = {
	"context.claims": "context.claims(name, fields): two arguments",
	"context.claim": "context.claim(name, claim, fields): three arguments",
	"context.attested": "context.attested(name, fields): two arguments"
} as const

type ContextBuilderName = keyof typeof contextBuilders

/**
 * The admission core of the context builders: a JavaScript caller's arguments checked and described, a declared name
 * and a record of field descriptors, each of a type a context admits (contextFieldAdmits), every other field
 * ContextRefused `claimType`, no argument past the builder's own, and the source `source` reads, its label given.
 */
export const admitContext = <S extends ContextFactSourceKind>(
	builder: ContextBuilderName,
	name: unknown,
	fields: unknown,
	extra: ReadonlyArray<unknown>,
	source: (label: string) => SourceOf<S>
): ContextDesc & { readonly source: SourceOf<S> } => {
	const label = `${builder} ${typeof name === "string" ? name : "?"}`
	const contextName = requireName(name, label, "a context name")
	if (!isPlainRecord(fields)) {
		throw malformed(label, "a record of field descriptors")
	}
	if (extra.length > 0) {
		throw malformed(label, contextBuilders[builder])
	}
	/** A field no claim is: one a field builder made, which no value type is (valueTypeOf), or one of a type no claim's
	 * is. */
	const noClaim: (field: string) => never = (field) => {
		throw CompileError.make({
			_tag: "ContextRefused",
			at: builderLoc(`${label} field ${field}`, []),
			context: contextName,
			rule: { kind: "claimType", field }
		})
	}
	const descs: Record<string, FieldDesc> = {}
	for (const [field, descriptor] of Object.entries(fields)) {
		const desc = valueTypeOf(descriptor, `${label} field ${field}`, () => noClaim(field)).desc
		if (!contextFieldAdmits(desc)) {
			noClaim(field)
		}
		descs[field] = desc
	}
	return orThrow(contextOver(contextName, descs, source(label)))
}

/** The source of a context whose fields are a token's top-level claims. */
const topLevelClaims: SourceOf<"token"> = Object.freeze({
	kind: "token",
	at: Object.freeze({ kind: "topLevel" as const })
})

/** The source of a context whose fact its server attests (ir/desc.ts ContextFactSource `attested`). */
const attestedSource: SourceOf<"attested"> = Object.freeze({ kind: "attested" })

/**
 * context.claims(name, fields): a context of a token's claims, its fields read from the verified payload's top level.
 * The value holds a frozen copy of the fields, its heading, and `fact`, the decoder of its one fact.
 */
export const contextClaimsBuilder = <
	const Name extends string,
	const Fields extends Readonly<Record<string, ContextField>>
>(
	name: Name,
	fields: Fields,
	...extra: ReadonlyArray<unknown>
): Context<Name, Fields> =>
	contextValue<Name, Fields, "token">(
		name,
		fields,
		admitContext("context.claims", name, fields, extra, () => topLevelClaims)
	)

/**
 * context.claim(name, claim, fields): a context of a token's claims, its fields read from the nested claim object
 * `claim` names, no fact where the token holds none. The value is a context's, as context.claims makes one.
 */
export const contextClaimBuilder = <
	const Name extends string,
	const Fields extends Readonly<Record<string, ContextField>>
>(
	name: Name,
	claim: string,
	fields: Fields,
	...extra: ReadonlyArray<unknown>
): Context<Name, Fields> =>
	contextValue<Name, Fields, "token">(
		name,
		fields,
		admitContext("context.claim", name, fields, extra, (label): SourceOf<"token"> =>
			Object.freeze({
				kind: "token",
				at: Object.freeze({
					kind: "claimObject" as const,
					claim: requireName(claim, label, "a claim object name")
				})
			})
		)
	)

/**
 * context.attested(name, fields): a context whose one fact its server attests where it opens a Db, never a token's
 * claim. The value is a context's, as context.claims makes one.
 */
export const attestedBuilder = <
	const Name extends string,
	const Fields extends Readonly<Record<string, ContextField>>
>(
	name: Name,
	fields: Fields,
	...extra: ReadonlyArray<unknown>
): Context<Name, Fields, "attested"> =>
	contextValue<Name, Fields, "attested">(
		name,
		fields,
		admitContext("context.attested", name, fields, extra, () => attestedSource)
	)

/** A context's value over its admitted Description: a frozen copy of its fields, its heading, its source and `fact`. */
const contextValue = <
	const Name extends string,
	const Fields extends Readonly<Record<string, ContextField>>,
	Source extends ContextFactSourceKind
>(
	name: Name,
	fields: Fields,
	desc: ContextDesc & { readonly source: SourceOf<Source> }
): Context<Name, Fields, Source> => {
	const copied = frozenCopy(fields)
	return ownValue({
		kind: "context",
		value: {
			...builtMark,
			kind: "context",
			name,
			fields: copied,
			source: desc.source,
			heading: copied,
			fact: record<[Fields]>(copied)
		},
		desc: desc
	})
}

/**
 * What admission read of a role's relation record: each entry's Description, and for a query entry its definition
 * value.
 */
interface AdmittedRole {
	readonly desc: RoleDesc
	/** The names of the whole entries, the relations it holds, which the kept statements name only. */
	readonly held: ReadonlySet<string>
	readonly level: BuiltRoleLevel
}

/** The names a statement's Descriptions name. */
const statementNames = (desc: StatementDesc): ReadonlyArray<string> => {
	switch (desc.kind) {
		case "key":
			return [desc.side.relation]
		case "mutable":
		case "race":
		case "series":
		case "check":
			return [desc.relation]
		case "unit":
			return []
		case "transition":
			return transitionLawRelations(desc.law)
		case "contained":
			return [desc.left.relation, desc.right.relation]
		case "family":
		case "tree":
			return [desc.member.relation, desc.slots.owner]
		case "fold":
			return [desc.step.relation, desc.end.relation]
	}
}

/** The relation names a statement value names: a mirrors' whole expansion, or its own. */
const namesOf = (value: unknown): ReadonlyArray<string> => {
	const expansion = expansionDescOf(value)
	if (expansion !== undefined) {
		return expansion.statements.flatMap(statementNames)
	}
	const desc = statementDescOf(value)
	return desc === undefined ? [] : statementNames(desc)
}

/**
 * A role's writing, as its caller's `writes` record states it: each role relation it writes by name to its mode, the
 * names of each mode in the record's order (ir/desc.ts RoleWriting).
 */
const roleWriting = (value: unknown, label: string): RoleWriting => {
	if (!isPlainRecord(value)) {
		throw malformed(label, 'a record of role relation names, each to "insert" or "write"')
	}
	const writes = Object.entries(value).map(([name, mode]) => {
		if (mode !== "insert" && mode !== "write") {
			throw malformed(`${label} ${name}`, '"insert" or "write"')
		}
		return { name, mode }
	})
	const under = (mode: WriteMode): ReadonlyArray<string> =>
		writes.flatMap((w) => (w.mode === mode ? [w.name] : []))
	return { insert: under("insert"), write: under("write") }
}

/**
 * The contexts a role declares, as its caller lists them: each a context a context builder built, in the list's order, a
 * context listed twice one declaration, two of one name that differ DuplicateIdentity.
 */
const declaredContexts = (value: unknown, label: string): ReadonlyArray<ContextDesc> => {
	if (!isList(value)) {
		throw malformed(
			label,
			"a list of contexts built by context.claims, context.claim or context.attested"
		)
	}
	const declared = new Map<string, ContextDesc>()
	for (const [i, item] of value.entries()) {
		const desc = contextDescOf(item)
		if (desc === undefined) {
			throw malformed(
				`${label} ${i}`,
				"a context built by context.claims, context.claim or context.attested"
			)
		}
		const prior = declared.get(desc.name)
		if (prior === undefined) {
			declared.set(desc.name, desc)
		} else if (!sameContent(prior, desc)) {
			throw CompileError.make({
				_tag: "DuplicateIdentity",
				at: builderLoc(`${label} ${i}`, []),
				duplicate: { kind: "context", name: desc.name, earlier: builderLoc(label, []) }
			})
		}
	}
	return [...declared.values()]
}

/**
 * The units a role's `scope` binds (schema/scope.ts), as its caller keys them: a record of each unit's owner by the
 * unit's name, each a query built over a level of the base, in unit name order, as ownersOf admits them, refused as
 * ScopeRefused for the rule its first broken owner breaks.
 */
const scopeOwners = (
	base: { readonly desc: SchemaDesc; readonly content: SchemaContent },
	value: unknown,
	label: string,
	role: string
): ReadonlyArray<ScopeDesc> => {
	if (!isPlainRecord(value)) {
		throw malformed(
			label,
			"a record of owner queries by unit name, each over the base and finding its unit's keys"
		)
	}
	const scope = Object.entries(value)
		.toSorted(([a], [b]) => compareStrings(a, b))
		.map(([unit, item]): ScopeDesc => {
			const at = `${label} ${unit}`
			const owner = queryDescOf(item, at)
			const carried = querySchemaOf(item)
			const carriedOwner = carried === undefined ? undefined : ownedEntryOf(carried)
			const level =
				carriedOwner?.kind === "schema"
					? carriedOwner.content
					: carriedOwner?.kind === "fragment"
						? carriedOwner.content.level
						: undefined
			if (level === undefined || !isLevelOf(level, base.content)) {
				throw malformed(at, "an owner query over a level of the base")
			}
			return { unit, owner }
		})
	const owners = ownersOf(base.desc, scope)
	if (!owners.ok) {
		throw CompileError.make({
			_tag: "ScopeRefused",
			at: builderLoc(`${label} ${owners.error.unit}`, []),
			role,
			rule: owners.error.rule
		})
	}
	return scope
}

/**
 * The admission core of role(...): a JavaScript caller's arguments checked and described, the one path a role's
 * Description is built by.
 */
export const admitRole = (
	base: unknown,
	name: unknown,
	relations: unknown,
	definition: unknown,
	extra: ReadonlyArray<unknown>
): AdmittedRole => {
	const baseEntry = ownedEntry(base, "schema")
	if (baseEntry === undefined) {
		throw malformed("role", "a base schema built by schema(...) or schema.extend(...)")
	}
	const baseDesc = baseEntry.desc
	const label = `role ${baseDesc.name}.${typeof name === "string" ? name : "?"}`
	const roleName = requireName(name, label, "a role name")
	if (extra.length > 0) {
		throw malformed(
			label,
			"role(base, name, relations, { writes, contexts, scope }): four arguments"
		)
	}
	if (!isPlainRecord(relations)) {
		throw malformed(label, "a record of relations of the base and queries over it")
	}
	/** The role's refusal at `at` for breaking `rule`. */
	const roleRefused = (at: string, rule: RoleRule): CompileError =>
		CompileError.make({ _tag: "RoleRefused", at: builderLoc(at, []), role: roleName, rule })
	const below = levelRelations(baseDesc)
	const entries: Array<RoleEntryDesc> = []
	const kinds = new Map<string, "relation" | "closed" | "world">()
	for (const [key, value] of Object.entries(relations)) {
		const at = `${label} relation ${key}`
		const loc = builderLoc(at, [baseDesc.name, roleName, key])
		const owned = ownedEntryOf(value)
		if (owned?.kind === "derived") {
			throw ruleRefused(
				builderLoc(at, []),
				"a role holds no derived relation: it reads one through the relations its definition reads"
			)
		}
		if (owned?.kind === "closedRelation") {
			throw ruleRefused(
				builderLoc(at, []),
				"a role holds no closed relation: every role reads its rows"
			)
		}
		if (owned?.kind === "relation" || owned?.kind === "closed") {
			const held = Object.hasOwn(baseEntry.value.relations, key)
				? ownedEntryOf(baseEntry.value.relations[key])
				: undefined
			if (owned.desc.name !== key || held === undefined || !sameContent(held.desc, owned.desc)) {
				throw ruleRefused(
					builderLoc(at, []),
					"a whole entry is a relation of the base under its own name"
				)
			}
			entries.push({ kind: "whole", name: key, loc })
			kinds.set(key, owned.kind)
			continue
		}
		const query = queryDescOf(value, at)
		/**
		 * A query built over a schema or a fragment is over the base or one of its levels: a query over another schema or
		 * fragment, or over a role, would be read over the base's relations of the same names, which are not what it was
		 * built over.
		 */
		const carried = querySchemaOf(value)
		if (carried !== undefined) {
			const owner = ownedEntryOf(carried)
			const content =
				owner?.kind === "schema"
					? owner.content
					: owner?.kind === "fragment"
						? owner.content.level
						: undefined
			if (content === undefined || !isLevelOf(content, baseEntry.content)) {
				throw ruleRefused(builderLoc(at, []), "a query entry is a query over the role's base")
			}
		}
		if (query.stage.kind === "order") {
			throw roleRefused(at, { kind: "entryOrdered", entry: key })
		}
		const uses = queryUses(query)
		if (uses.inputs.length > 0) {
			throw roleRefused(at, {
				kind: "entryParameters",
				entry: key,
				parameters: inputTexts(uses.inputs)
			})
		}
		for (const read of uses.relations) {
			if (!below.has(read)) {
				throw roleRefused(at, { kind: "entryOutsideBase", entry: key, relation: read })
			}
		}
		if (attachesHeading(query)) {
			throw roleRefused(at, { kind: "entryAttaches", entry: key })
		}
		if (uses.approximates) {
			throw roleRefused(at, { kind: "entryApproximate", entry: key })
		}
		entries.push({ kind: "world", name: key, query, loc })
		kinds.set(key, "world")
	}
	if (
		!isPlainRecord(definition) ||
		!sameOrder(Object.keys(definition).toSorted(compareStrings), ["contexts", "scope", "writes"])
	) {
		throw malformed(
			label,
			"a definition { writes, contexts, scope }: its role relations written by name to insert or write, the contexts it declares, and the owners of the units its claims bind by unit name"
		)
	}
	const contexts = declaredContexts(definition["contexts"], `${label} contexts`)
	/** A query of the role, an entry's or an owner's, matching only the contexts the role declares, each by the declared
	 * Description: `undeclared` refused by the rule `rule` names, another Description as DuplicateIdentity. */
	const declaredBy = (
		query: QueryDesc,
		at: SourceLoc,
		undeclared: (context: string) => CompileError
	): void => {
		const contextBreak = entryContextBreak(contexts, queryUses(query).contexts)
		if (contextBreak?.kind === "undeclared") {
			throw undeclared(contextBreak.context)
		}
		if (contextBreak?.kind === "another") {
			throw CompileError.make({
				_tag: "DuplicateIdentity",
				at,
				duplicate: {
					kind: "context",
					name: contextBreak.context,
					earlier: builderLoc(`${label} contexts`, [])
				}
			})
		}
	}
	for (const e of entries) {
		if (e.kind === "whole") {
			continue
		}
		declaredBy(e.query, e.loc, (context) =>
			roleRefused(`${label} relation ${e.name}`, { kind: "entryContext", entry: e.name, context })
		)
	}
	const scope = scopeOwners(baseEntry, definition["scope"], `${label} scope`, roleName)
	for (const { unit, owner } of scope) {
		declaredBy(owner, builderLoc(`${label} scope ${unit}`, []), (context) =>
			CompileError.make({
				_tag: "OutsideRole",
				at: builderLoc(`${label} scope ${unit}`, []),
				role: roleName,
				access: { kind: "context", context, declared: contexts.map((c) => c.name) }
			})
		)
	}
	const writing = roleWriting(definition["writes"], `${label} writes`)
	const targets = new Map<string, string>()
	/** The base relation `relation` written by `entry` under `mode`, by one entry of the role's writes. */
	const target = (relation: string, entry: string, mode: WriteMode): void => {
		const prior = targets.get(relation)
		if (prior !== undefined) {
			throw roleRefused(`${label} ${mode}`, {
				kind: "writeTwice",
				relation,
				entries: [prior, entry]
			})
		}
		targets.set(relation, entry)
	}
	for (const { name: w, mode } of writtenNames(writing)) {
		const kind = kinds.get(w)
		if (kind === undefined) {
			throw roleRefused(`${label} ${mode}`, { kind: "writeOutside", name: w })
		}
		if (kind === "relation") {
			target(w, w, mode)
			continue
		}
		if (kind === "closed") {
			throw roleRefused(`${label} ${mode}`, { kind: "writeKind", name: w, entryKind: kind })
		}
		const entry = entries.find((e) => e.name === w)
		if (entry === undefined || entry.kind === "whole") {
			throw malformed(`${label} ${mode}`, `the query entry ${w}`)
		}
		const analyzed = writableEntry(baseDesc, entry)
		if (!analyzed.ok) {
			throw roleRefused(`${label} ${mode} ${w}`, {
				kind: "writeUnwritable",
				entry: w,
				why: analyzed.error.reason
			})
		}
		target(analyzed.value.target, w, mode)
	}

	const desc = orThrow(
		decodeRoleOver(baseDesc, {
			name: roleName,
			relations: entries,
			...writing,
			contexts,
			scope,
			loc: builderLoc(label, [baseDesc.name, roleName])
		})
	)
	const level = roleLevelOver(desc, baseEntry.content, below, () =>
		Result.flatMap(baseEntry.content.owned(), (owned) => ownBuiltRole(desc, owned))
	)
	return { desc, held: wholeNames(desc), level }
}

/**
 * The world relation of a query entry: its definition under the entry's name, its heading the definition's, which v
 * mints variables over, and its `fact` the decoder of that heading.
 */
const world = <const K extends string, Q extends DefinitionQuery>(
	key: K,
	definition: Q,
	draft: WorldDraft
): World<K, Q> => {
	const heading: Q["heading"] = definition.heading
	return ownValue({
		kind: "world",
		value: { ...builtMark, kind: "world", name: key, definition, heading, fact: record(heading) },
		desc: draft
	})
}

/** Whether an admitted entry value is a relation of the base, whole: a value the relation builders made. */
const isWhole = (value: EntryValue): value is AnyRelation | AnyRoster => {
	const kind = ownedKind(value)
	return kind === "relation" || kind === "closed"
}

/** Whether an admitted entry value is a query entry: a value a query builder made. */
const isQueryEntry = (value: EntryValue): value is DefinitionQuery => ownedKind(value) === "query"

/**
 * context, role and login: the world builders.
 *
 * - `context.claims(name, fields)`, `context.claim(name, claim, fields)` and `context.attested(name, fields)`: the
 *   session's relation parameters, a source of at most one fact that a rule of a query over any schema matches, though
 *   a program on a Db of a role matches only the contexts the role declares, whose facts the Db's claims hold. Its
 *   fields are of scalar types (ir/desc.ts contextFieldAdmits), read from the token's top-level claims, from the nested
 *   claim object `claim` names, or from the facts its server attests.
 * - `role(base, name, relations, { writes, contexts, scope })`: relations defined over `base`. A whole entry is a
 *   relation of the base, itself, under its own name; a query entry is a query over the base, admitted as a
 *   definition: a Query built over the base or one of its levels, reading no parameter, attaching nothing,
 *   approximating nothing, and naming only the base's relations. A derived or a closed relation is no entry. The value
 *   holds each query entry as its world relation (World), which v mints variables over and a rule matches by its name.
 *   `writes` takes each role relation it writes, a whole ordinary relation or a query entry the writable-entry analysis
 *   (entry.ts) admits, to its mode (ir/desc.ts WriteMode), at most one entry per base relation (writeTwice): by
 *   `insert` the role only adds facts, holding INSERT and SELECT on what the entry writes and no DELETE or UPDATE, so a
 *   program of the role that deletes or updates there is refused (RoleAccess insert); by `write` it changes an open
 *   relation, one declared mutable inside a unit, holding DELETE and UPDATE there as well. A closed relation under
 *   `write` is ownership's to refuse (schema/own.ts ownRole, writeClosed), by the one closedness the owned base states
 *   (OwnedRelation `mutable`); the types refuse a whole entry of one (types/schema/world.ts WritesOpen). `contexts`
 *   names the contexts the role declares, the facts its Db's claims hold: each query entry matches only those
 *   (entryContext), and so does each program on the role (check/checker.ts, OutsideRole context); `scope` the owners of
 *   the units its claims bind. The role keeps the base's statements whose every relation is a whole entry.
 * - `login(base, name, roles, { connections: 1000, sla: { millis: 2000 }, workload: [] })`: one credential and one pool for roles over `base`, and the workloads it
 *   owns. Every role is in exactly one login, which the builder records (loginOfRole); role and login names are distinct
 *   within the login. Each role is reached through the login by its name, `Web.roles.member`, which Db.open takes.
 *
 * Each builder is the one implementation of its value: its admission core first, then the value, owned with its
 * Description (protocol.ts ownValue). Semantic checks that need the base's checked schema (a query entry's one heading,
 * its types, its operations all total) are the checker's (check/index.ts checkDefinition), which every
 * compilation of the role runs.
 *
 * role(base, name, relations, { writes, contexts, scope }). The value holds the base, the role relations (each query
 * entry as its world relation), the base's statements whose every relation is a whole entry, and frozen lists of the
 * names its writes take under insert and under write, each in the record's order.
 */
export const roleBuilder = <
	Base extends AnySchema,
	const Name extends string,
	const Rs extends Readonly<Record<string, EntryValue>>,
	const W extends RoleWrites
>(
	base: Base,
	name: Name,
	relations: Rs,
	definition: RoleDefinition<W, ReadonlyArray<AnyContext>>,
	...extra: ReadonlyArray<unknown>
): Role<
	Base,
	Name,
	RoleRelations<Rs>,
	WrittenUnder<W, "insert">,
	WrittenUnder<W, "write">,
	never
> => {
	const admitted = admitRole(base, name, relations, definition, extra)
	const drafts = new Map(
		admitted.desc.relations.flatMap((e) =>
			e.kind === "world"
				? [[e.name, Object.freeze({ name: e.name, query: e.query, loc: e.loc })] as const]
				: []
		)
	)
	const relationsValue = roleRelations(relations, (key, value) => {
		if (isWhole(value)) {
			return value
		}
		const draft = drafts.get(key)
		if (draft === undefined || !isQueryEntry(value)) {
			throw malformed(`role ${name}`, `the query entry ${key}`)
		}
		return world(key, value, draft)
	})
	const kept = (
		s: Base["statements"][number] | Base["listed"][number]
	): s is KeptStatements<Base, RoleRelations<Rs>> => namesOf(s).every((n) => admitted.held.has(n))
	const value = ownValue({
		kind: "role",
		value: {
			...builtMark,
			kind: "role",
			name,
			base,
			relations: relationsValue,
			statements: Object.freeze([...base.statements, ...base.listed].filter(kept)),
			insert: writtenUnder(definition.writes, "insert"),
			write: writtenUnder(definition.writes, "write")
		},
		desc: admitted.desc,
		content: admitted.level
	})
	recordRole(value, (key) => theoryRole(admitted.desc, key))
	return value
}

/**
 * The names a role's writes take under `mode`, in the record's order: the one site of the fact "a name W maps to
 * `mode` is one WrittenUnder<W, mode> holds", which admitRole read the record by, a correlation no TypeScript type ties.
 */
const writtenUnder = <W extends RoleWrites, Mode extends WriteMode>(
	writes: W,
	mode: Mode
): ReadonlyArray<WrittenUnder<W, Mode>> => {
	const under = (name: string): name is WrittenUnder<W, Mode> => writes[name] === mode
	return Object.freeze(Object.keys(writes).filter(under))
}

/**
 * A schema's Description, as a caller hands the schema in: a value that is no schema is refused, as role refuses it.
 */
const schemaDesc = (base: AnySchema, label: string): SchemaDesc => {
	const entry = ownedEntry(base, "schema")
	if (entry === undefined) {
		throw malformed(label, "a base schema built by schema(...) or schema.extend(...)")
	}
	return entry.desc
}

/** A schema's record of relations, as a caller hands the schema in, refused as schemaDesc refuses it. */
const schemaRelations = <Base extends AnySchema>(base: Base, label: string): Base["relations"] => {
	schemaDesc(base, label)
	return base.relations
}

/** The names of the ordinary relations of a schema's record, in its order (writableNamesOf). */
const ordinaryNames = <Base extends AnySchema>(
	relations: Base["relations"]
): ReadonlyArray<WritableNameOf<Base>> => {
	const ordinary = (
		entry: [string, AnySchema["relations"][string]]
	): entry is [WritableNameOf<Base>, AnyRelation] => entry[1].kind === "relation"
	return Object.entries(relations)
		.filter(ordinary)
		.map(([name]) => name)
}

/**
 * wholeEntriesOf(base): the entries of a full role over `base`, every relation of every level of it under its own name,
 * whole, but the closed relations, which are no entry (every role reads their rows). `role(base, name,
 * wholeEntriesOf(base))` holds every relation of its base whole, so the base is among its levels and every program
 * over the base runs on it; spread beside query entries, they make a full role with entries of its own.
 */
export const wholeEntriesOf = publicBuilder(
	"wholeEntriesOf",
	[1, 1],
	<Base extends AnySchema>(base: Base): WholeEntriesOf<Base> =>
		wholeEntries(schemaRelations(base, "wholeEntriesOf"))
)

/**
 * writableNamesOf(base): the names of the base's ordinary relations, every level's, in its record's order, which are
 * the whole entries a role writes, by its insert list or, an open one, by its write list (wholeWritesOf). A roster, a
 * closed relation and a derived relation are never among them.
 */
export const writableNamesOf = publicBuilder(
	"writableNamesOf",
	[1, 1],
	<Base extends AnySchema>(base: Base): ReadonlyArray<WritableNameOf<Base>> =>
		Object.freeze(ordinaryNames<Base>(schemaRelations(base, "writableNamesOf")))
)

/**
 * writesUnder(mode, names): the writes of a role writing each role relation of `names` by `mode`, typed by the names
 * themselves (WrittenAs): the record a role's `writes` takes for a list of names known as a type,
 * such as the relations of a records value, `writesUnder("insert", X.relations.map((r) => r.name))`, spread beside the
 * names a role writes otherwise. A name listed twice is one write. Its mode is insert or write, and each name a
 * declared name, as role(...) reads its writes.
 */
export const writesUnder = publicBuilder(
	"writesUnder",
	[2, 2],
	<const M extends WriteMode, const N extends string>(
		mode: M,
		names: ReadonlyArray<N>,
		...extra: readonly []
	): WrittenAs<N, M> => {
		const label = "writesUnder"
		/** What a JavaScript caller passed past the names, which the types admit none of. */
		const past: ReadonlyArray<unknown> = extra
		if (past.length > 0) {
			throw malformed(label, "writesUnder(mode, names): two arguments")
		}
		if (mode !== "insert" && mode !== "write") {
			throw malformed(label, '"insert" or "write"')
		}
		if (!isList(names)) {
			throw malformed(label, "a list of role relation names")
		}
		const writes: RoleWrites = Object.freeze(
			Object.fromEntries(
				names.map((name): readonly [string, WriteMode] => [
					requireName(name, label, "a role relation name"),
					mode
				])
			)
		)
		/** The one site of the fact "a record of each of `names` to `mode` is { [K in N]: M }": the names and the mode the
		 * record is built of are N and M, a correlation no TypeScript type ties. */
		const isWritesUnder = (given: RoleWrites): given is WrittenAs<N, M> => given === writes
		if (!isWritesUnder(writes)) {
			return defect("writesUnder: its record")
		}
		return writes
	}
)

/**
 * wholeWritesOf(base): the writes of a role that writes every whole entry it may as the base declares its relation,
 * each name of writableNamesOf(base) in its order: each closed relation by `insert`, whose facts are inserted and never
 * changed or deleted, and each open one, declared mutable inside a unit, by `write`. `role(base, name,
 * wholeEntriesOf(base), { writes: wholeWritesOf(base), contexts: [], scope: {} })` writes every relation of its base,
 * holding DELETE and UPDATE on the open ones alone.
 */
export const wholeWritesOf = publicBuilder(
	"wholeWritesOf",
	[1, 1],
	<Base extends AnySchema>(base: Base): WholeWritesOf<Base> => {
		/** The relations the base's mutable statements name, every level's, its listed fragments' among them, as
		 * MutableNameOf<Base> reads them off its statements' type: its open relations. */
		const open = new Set(
			levelOrder(schemaDesc(base, "wholeWritesOf")).flatMap((level) =>
				level.statements.flatMap((s) => (s.kind === "mutable" ? [s.relation] : []))
			)
		)
		const writes: RoleWrites = Object.freeze(
			Object.fromEntries(
				ordinaryNames<Base>(base.relations).map((name): readonly [string, WriteMode] => [
					name,
					open.has(name) ? "write" : "insert"
				])
			)
		)
		/** The one site of the fact "a name the base's mutable statements name is one MutableNameOf<Base> holds": the
		 * statements the value holds are the ones Base's type states, read at run time, a correlation no TypeScript type
		 * ties. */
		const isWholeWrites = (given: RoleWrites): given is WholeWritesOf<Base> => given === writes
		if (!isWholeWrites(writes)) {
			return defect("wholeWritesOf: its record")
		}
		return writes
	}
)

/**
 * The member relations of a schema's ordered families, every level's: each is written nested in order under its owner,
 * never inserted alone (write/frontend/compile.ts sequenceOf). A counted family's member and a tree's relation are
 * inserted as rows of their own.
 */
const orderedMembersOf = (schema: SchemaDesc): ReadonlySet<string> => {
	const members = new Set<string>()
	for (const level of levelOrder(schema)) {
		for (const statement of level.statements) {
			if (statement.kind === "family" && statement.order === "ordered") {
				members.add(statement.member.relation)
			}
		}
	}
	return members
}

/**
 * insertableNamesOf(base): the names of the relations a ChangeSet over the base inserts at its top level, in its
 * record's order: every one writableNamesOf names but an ordered family's member, which is written nested in order
 * under its owner. `ChangeSet.empty(base).insertAll(rows)` takes every one of them under its own name, its rows typed
 * by InsertAllRowsOf.
 */
export const insertableNamesOf = publicBuilder(
	"insertableNamesOf",
	[1, 1],
	<Base extends AnySchema>(base: Base): ReadonlyArray<InsertableNameOf<Base>> => {
		const nested = orderedMembersOf(schemaDesc(base, "insertableNamesOf"))
		const topLevel = (name: WritableNameOf<Base>): name is InsertableNameOf<Base> =>
			!nested.has(name)
		return Object.freeze(ordinaryNames<Base>(base.relations).filter(topLevel))
	}
)

/**
 * The login each role is in: the one login(...) that took it. A WeakMap holds nothing alive and is never enumerated.
 */
const logins = new WeakMap<object, AnyLogin>()

/** The login a role value is in, undefined for a value no login took. */
const loginOfRole = (value: unknown): AnyLogin | undefined =>
	hasProperties(value) ? logins.get(value) : undefined

/**
 * The role handles login(...) made, by identity: `Web.roles.member` is recognised without reading a property of the
 * value, so a caller's arbitrary object, a proxy among them, is told apart from a handle without running its code.
 */
const loginRoles = new WeakMap<object, AnyLoginRole>()

/** The login role a value is, when login(...) made it; undefined for any other value, which is never inspected. */
export const loginRoleOf = (value: unknown): AnyLoginRole | undefined =>
	typeof value === "object" && value !== null ? loginRoles.get(value) : undefined

/** The admission core of login(...): a JavaScript caller's base, name and roles checked and described. */
const admitLogin = (
	base: unknown,
	name: unknown,
	roles: unknown,
	admitted: { readonly connections: SessionsLimit; readonly sla: Sla }
): LoginDesc => {
	const baseEntry = ownedEntry(base, "schema")
	if (baseEntry === undefined) {
		throw malformed("login", "a base schema built by schema(...) or schema.extend(...)")
	}
	const baseDesc = baseEntry.desc
	const label = `login ${baseDesc.name}.${typeof name === "string" ? name : "?"}`
	const loginName = requireName(name, label, "a login name")
	if (!isList(roles) || !isNonEmpty(roles)) {
		throw malformed(label, "a nonempty list of roles built by role(...)")
	}
	const descs = mapNonEmpty(roles, (r, i) => {
		const entry = ownedEntry(r, "role")
		if (entry === undefined) {
			throw malformed(`${label} role ${i}`, "a role built by role(...)")
		}
		const desc = entry.desc
		const loginRefused = (rule: LoginRule): CompileError =>
			CompileError.make({
				_tag: "LoginRefused",
				at: builderLoc(`${label} role ${desc.name}`, []),
				login: loginName,
				rule
			})
		if (desc.base.name !== baseDesc.name || !sameLevel(entry.content.base, baseEntry.content)) {
			refuseCrossing(
				[
					{ kind: "schema", desc: baseDesc },
					{ kind: "role", desc }
				],
				builderLoc(`${label} role ${desc.name}`, []),
				"login"
			)
			throw loginRefused({ kind: "roleBase", role: desc.name, base: baseDesc.name })
		}
		if (desc.name === loginName) {
			throw loginRefused({ kind: "roleName", role: desc.name })
		}
		const prior = loginOfRole(r)
		if (prior !== undefined) {
			throw loginRefused({ kind: "roleTwice", role: desc.name, login: prior.name })
		}
		return desc
	})
	return orThrow(
		admitLoginRoles(baseDesc, {
			name: loginName,
			roles: descs,
			connections: admitted.connections,
			sla: admitted.sla,
			loc: builderLoc(label, [baseDesc.name, loginName])
		})
	)
}

/**
 * Whether `value` is the login of `roles` and `workload` the builder below made: a login whose `roles` holds, under each
 * role's name, that role reached through the login, and nothing else, and whose `workload` holds the options'. Its
 * phantoms have no runtime value, so this is the whole of what its type states.
 */
const isLoginOf = <
	Base,
	Name extends string,
	Roles extends ReadonlyArray<AnyRole>,
	Ws extends ReadonlyArray<AnyWorkload>
>(
	value: AnyLogin,
	roles: Roles,
	options: { readonly workload: Ws }
): value is AnyLogin & Login<Base, Name, Roles, Ws> =>
	sameOrder(value.workload, options.workload) &&
	Object.keys(value.roles).length === roles.length &&
	roles.every((r) => {
		const reached = Object.hasOwn(value.roles, r.name) ? value.roles[r.name] : undefined
		return reached?.role === r && reached.login === value
	})

/**
 * login(base, name, roles, options): the core of the public login (program/workload/login.ts), which admits the
 * options first, its connection limit and its SLA among them. The value holds the base, each role by its name reached
 * through the login (`Web.roles.member`, what Db.open takes), the workloads and the connection limit's count; each
 * role is recorded as this login's.
 */
export const loginBuilder = <
	Base extends AnySchema,
	const Name extends string,
	const Roles extends readonly [AnyRole, ...ReadonlyArray<AnyRole>],
	const Ws extends ReadonlyArray<AnyWorkload>
>(
	base: Base,
	name: Name,
	roles: Roles,
	options: { readonly connections: SessionsLimit; readonly sla: Sla; readonly workload: Ws }
): Login<Base, Name, readonly [...Roles], Ws> => {
	const desc = admitLogin(base, name, roles, options)
	const workload: ReadonlyArray<AnyWorkload> = frozenTuple(options.workload)
	/** Role names are identifiers whose first character is no underscore, so none is an accessor of the prototype. */
	const reached: Record<string, AnyLoginRole> = {}
	const value = ownValue({
		kind: "login",
		value: {
			...builtMark,
			kind: "login",
			name,
			base,
			roles: reached,
			workload,
			connections: options.connections.count
		},
		desc: desc
	})
	recordLogin(value, (key) => loginStem(desc, key))
	for (const r of roles) {
		const loginRole: AnyLoginRole = Object.freeze({
			...builtMark,
			kind: "loginRole",
			role: r,
			login: value
		})
		reached[r.name] = loginRole
		loginRoles.set(loginRole, loginRole)
		logins.set(r, value)
	}
	Object.freeze(reached)
	const ordered: readonly [...Roles] = roles
	if (!isLoginOf<Base, Name, readonly [...Roles], Ws>(value, ordered, options)) {
		defect(`login ${desc.name}: each of its roles reached through it`)
	}
	return value
}
