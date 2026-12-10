import * as Result from "@bjornpagen/grizzle-text/base/result"
import type { WritabilityReason } from "#compiler/core/causes.ts"
import { EntryName } from "#compiler/core/ids.ts"
import { compareStrings } from "#compiler/core/order.ts"
import {
	type BindingsDesc,
	type ContextDesc,
	candidateKeyFields,
	bindTerms,
	type ExprDesc,
	exprChildren,
	type FieldDesc,
	type LiteralDesc,
	levelOrder,
	levelRelations,
	type MatchDesc,
	type QueryDesc,
	type RelationDesc,
	type RuleDesc,
	type SchemaDesc,
	type SourceDesc,
	type StatementDesc,
	type Writing
} from "#compiler/ir/desc.ts"
import { queryUses, unnamed } from "#compiler/schema/walk.ts"

/** A query entry as the analysis reads it: its name in the role and its definition over the base. */
export interface EntryDefinition {
	readonly name: string
	readonly query: QueryDesc
}

/** What fills a fixed field of T: its literal, as `Literal` holds it, or the field of the context fact the definition
 * fixes it to. */
export type FixedValue<Literal> =
	| { readonly kind: "literal"; readonly value: Literal }
	| { readonly kind: "context"; readonly context: ContextDesc; readonly field: string }

/** A field of T outside the head, as `F` refers to it, and its fill, its literal as `Literal` holds it. */
export interface FixedField<F, Literal> {
	readonly field: F
	readonly value: FixedValue<Literal>
}

/**
 * Who writes a field of T, by its writing (ir/desc.ts Writing): its caller, through the facts a write through the entry
 * states (`caller`); grizzle's family, an owner's count or end or an accumulated copy, which grizzle writes on the host
 * and no fact states (`family`: drawn, accumulated); or the database, on the insert that adds its row (`database`:
 * generated, instant, place). A field its caller writes is in the head or fixed; any other is in the head or nowhere,
 * since neither a literal nor a context's field fills it.
 */
type FieldWriter = "caller" | "family" | "database"

const writerOf: Readonly<Record<Writing["kind"], FieldWriter>> = {
	caller: "caller",
	drawn: "family",
	accumulated: "family",
	generated: "database",
	instant: "database",
	place: "database"
}

/**
 * How an UPDATE in place of T's row stands toward a head field. `keyed`: a field of a key of T, its primary key or a
 * candidate key, the identity an UPDATE matches by and never sets. `written`: outside every key, a field its caller does
 * not write (FieldWriter): grizzle's family or the database writes it, and no fact of the entry states it, so no UPDATE
 * through the entry sets it. `claimFixed`: outside every key, its head variable bound by a field of a positive context match of
 * the rule (`owner: Session.sub`), so every fact of a Db's world holds the claim's value there and no UPDATE sets it; a
 * field bound to the claim only through a join is not. `free`: any other, which an UPDATE in place may set.
 */
export type HeadStanding = "free" | "written" | "claimFixed" | "keyed"

/** A head field of a writable entry: the field of T it writes, as `F` refers to it, and its standing. */
interface HeadField<F> {
	readonly field: F
	readonly kind: HeadStanding
}

/**
 * The filter of a filtered entry over T's row, `fixed ∧ w` (WritableEntry `filtered`): `query`, non-empty for a row
 * exactly when the row is in the entry. Its row source (ir/desc.ts RowSourceDesc) carries `fields`, the fields of T it
 * reads, as `F` refers to them, in T's canonical field order; a filter that reads none matches no row source at all,
 * since joining the unit row is the identity. `readsOther` holds when it reads a stored relation, an ordinary or
 * derived one: a role holds no privilege on it and sees it through its own policies, so the filter runs as the owner,
 * in the role's filter function.
 */
export interface EntryFilter<F> {
	readonly query: QueryDesc
	readonly fields: ReadonlyArray<F>
	readonly readsOther: boolean
}

/**
 * The writable-entry analysis: which query entries of a role a ChangeSet can write, and how.
 *
 * A query entry E listed in a role's `write` is a query over the role's base. It is writable exactly when:
 *
 * - its definition is a rules stage of exactly one arm, under any names `.named()` gives it;
 * - exactly one occurrence of an ordinary relation T supplies every head field, and each head term is a bare variable
 *   that occurrence binds to a field of its own;
 * - every field of T outside the head is fixed: bound to a literal, or to a variable a context match binds, which may
 *   fix several fields of T to one context field; but a field T's family draws, an owner's count or end (`family`),
 *   which grizzle writes and no fact states, so it is in the head or nowhere, and in no key of T, whose fields a write
 *   names (`keyHoldsFamily`);
 * - every other match, negation and predicate only filters, and reads no field T's family draws: the owner's
 *   membership would then move with member writes that no write through the entry states, and the policy's WITH CHECK
 *   could not judge an owner at its insert, before its family's count is written (`filterReadsFamily`);
 * - over a closed T that owns a family and is no family's member, no head field is named as one of T's counts or ends:
 *   T's insert through the entry carries them beside the head fields by their names (`headNamedAsOwnedField`).
 *
 * T's primary key is then in the head or fixed, since every field of T in a key is one or the other. Anything else listed in
 * `write` is refused, with the reason named (WritabilityRefused).
 *
 * A writable entry is read three ways. A write into E is DML on T: the head fields map to T's fields, and the fixed
 * fields are filled from their literals and claim reads. Its filter, `fixed ∧ w`, is the definition with T's occurrence
 * re-pointed at the row over T's read fields, one fact the membership's caller names, under the same bindings, and its
 * head emptied: non-empty for a row of T exactly when that row is in E. A literal-fixed field stays a literal binding
 * of the row, a context-fixed field a variable the context match shares, and a head variable no other term reads leaves
 * the row, so the row carries exactly the fields the filter reads. The policy of the role on T, its filter
 * function, and each write statement's precheck render that one query (write/entry/render.ts). Each head field carries
 * its standing (HeadField): the role holds column UPDATE on T's free head fields alone (physical/ddl/roles.ts).
 *
 * An entry is `unfiltered` where every row of T is in it, its filter `fixed ∧ w` true of each, and `filtered`
 * otherwise, the rows of T its filter holds (EntryFilter).
 *
 * T is `Target`, each of its fields `F` and each fixed field's literal `Literal`: ownership's analysis names them and
 * holds each literal as the definition states it (`writableEntry`), and a role's checked schema holds the base's handles
 * for them, each literal typed at its field (analysis/schema.ts CheckedEntry), which every write and the installation
 * read. A fixed field is in the filter, a literal's binding or a context's variable, so only a filtered entry fixes one.
 */
export type WritableEntry<Target, F, Literal> = {
	/** The entry's name in its role. */
	readonly entry: EntryName
	/** T, the ordinary relation of the base every write into the entry targets. */
	readonly target: Target
	/** Each head field of the entry, the field of T it writes and its standing, in the entry's canonical field order. */
	readonly head: ReadonlyMap<string, HeadField<F>>
	/** What a delete through the entry does (EntryDeletes). */
	readonly deletes: EntryDeletes
} & (
	| { readonly kind: "unfiltered" }
	| {
			readonly kind: "filtered"
			/** Every field of T outside the head its caller writes, with its fill, in T's canonical field order. */
			readonly fixed: ReadonlyArray<FixedField<F, Literal>>
			readonly filter: EntryFilter<F>
	  }
)

/**
 * What a delete through a writable entry does to T's rows: `rows`, it deletes the entry's rows of T; `none`, T owns a
 * family, and a delete of an owner removes every row nested under it, of relations its role holds whole, which only a
 * whole entry of T does, so the entry is put-only: its role holds no DELETE on T (physical/ddl/roles.ts
 * entryPrivileges), and a delete through it is refused when its ChangeSet compiles.
 */
export type EntryDeletes = "rows" | "none"

/** The fixed fields of a writable entry: a filtered entry's, and none of an unfiltered one, whose filter reads none. */
export const fixedFields = <Target, F, Literal>(
	entry: WritableEntry<Target, F, Literal>
): ReadonlyArray<FixedField<F, Literal>> => {
	switch (entry.kind) {
		case "unfiltered":
			return []
		case "filtered":
			return entry.fixed
	}
}

export interface WritabilityRefused {
	readonly entry: string
	readonly reason: WritabilityReason
}

const refused = (
	entry: string,
	reason: WritabilityReason
): Result.Result<never, WritabilityRefused> => Result.err({ entry, reason })

/**
 * A relation's keys, each its fields: its primary key and every candidate key a statement of any level declares on it,
 * a key over its whole relation's fields (ir/desc.ts candidateKeyFields).
 */
const keysOfRelation = (
	statements: ReadonlyArray<StatementDesc>,
	relation: OrdinaryDesc
): ReadonlyArray<ReadonlyArray<string>> => [
	relation.primaryKey,
	...statements.flatMap((s) => {
		const fields =
			s.kind === "key" && s.side.relation === relation.name ? candidateKeyFields(s.side) : undefined
		return fields === undefined ? [] : [fields]
	})
]

/**
 * T's place among the base's families: `root`, it owns a family and is no family's member, so every field its families
 * write is one of its own counts or ends; `nested`, it owns a family and is another's member too; `none`, it owns none.
 */
type FamilyPlace = "root" | "nested" | "none"

const familyPlaceOf = (
	statements: ReadonlyArray<StatementDesc>,
	target: OrdinaryDesc
): FamilyPlace => {
	const owns = statements.some((s) => s.kind === "family" && s.slots.owner === target.name)
	const member = statements.some(
		(s) => (s.kind === "family" || s.kind === "tree") && s.member.relation === target.name
	)
	return owns ? (member ? "nested" : "root") : "none"
}

/** What a delete through an entry over T does, by T's place among the families (EntryDeletes): none where T owns one. */
const deletesOf: Readonly<Record<FamilyPlace, EntryDeletes>> = {
	root: "none",
	nested: "none",
	none: "rows"
}

/** The variables an expression reads in its own scope (ir/desc.ts exprChildren). */
const exprVars = (e: ExprDesc, into: Set<string>): void => {
	if (e.kind === "var") {
		into.add(e.var)
	}
	for (const c of exprChildren(e)) {
		exprVars(c.term, into)
	}
}

const bindingVars = (bindings: BindingsDesc, into: Set<string>): void => {
	for (const e of Object.values(bindings)) {
		exprVars(e, into)
	}
}

/** The variables of the enclosing rule a source reads: an import's bind map; every other source reads none itself. */
const sourceVars = (source: SourceDesc, into: Set<string>): void => {
	for (const [, b] of bindTerms(source)) {
		exprVars(b, into)
	}
}

/** Whether T's family writes a field of T: an owner's count or end, or a copy, which grizzle writes on the host. */
const family = (target: OrdinaryDesc, field: string): boolean => {
	const decl = target.fields[field]
	return decl !== undefined && writerOf[decl.writing.kind] === "family"
}

/** The variables a rule reads outside its head: its matches, its predicates and its interiors' arms. */
const ruleVars = (
	rule: Pick<RuleDesc, "matches" | "where" | "interiors">,
	into: Set<string>
): void => {
	for (const m of rule.matches) {
		sourceVars(m.source, into)
		bindingVars(m.bindings, into)
	}
	for (const w of rule.where) {
		exprVars(w, into)
	}
	for (const i of rule.interiors) {
		for (const arm of i.arms) {
			ruleVars(arm, into)
			for (const h of Object.values(arm.head)) {
				if (h.kind !== "aggregate" && h.kind !== "producer") {
					exprVars(h, into)
				}
			}
		}
	}
}

/** Whether T's caller writes a field of T (FieldWriter `caller`). */
const callerWrites = (target: OrdinaryDesc, field: string): boolean => {
	const decl = target.fields[field]
	return decl !== undefined && writerOf[decl.writing.kind] === "caller"
}

/**
 * A variable's fill where a context binds it: the context field `bound` holds for it, or none for a variable no context
 * binds.
 */
const contextFill = (
	bound: ReadonlyMap<string, { readonly context: ContextDesc; readonly field: string }>,
	variable: string
): FixedValue<LiteralDesc> | undefined => {
	const binding = bound.get(variable)
	return binding === undefined ? undefined : { kind: "context", ...binding }
}

/** The context a match reads, when its source is a context. */
const contextOf = (source: SourceDesc): ContextDesc | undefined => {
	switch (source.kind) {
		case "relation":
		case "query":
		case "step":
		case "param":
		case "call":
		case "callField":
		case "arm":
		case "split":
		case "series":
		case "interior":
		case "self":
		case "delta":
		case "row":
			return undefined
		case "context":
			return source.context
	}
}

/** An ordinary relation of the base. */
type OrdinaryDesc = Extract<RelationDesc, { readonly kind: "relation" }>

/** A head field of the entry and the variable it is, with the field of T the supplying occurrence binds it to. */
interface SuppliedHead {
	readonly head: string
	readonly variable: string
	readonly field: string
}

/**
 * An occurrence of an ordinary relation that binds every head variable to one of its declared fields: each head field
 * with the first field of T, in T's canonical field order, its variable is bound to.
 */
interface Supplier {
	readonly at: number
	readonly match: MatchDesc
	readonly target: OrdinaryDesc
	readonly heads: ReadonlyArray<SuppliedHead>
}

/**
 * Every occurrence of an ordinary relation that binds each head variable to a declared field of its own, `heads` each
 * head field with its variable, in the entry's field order.
 */
const suppliers = (
	matches: ReadonlyArray<MatchDesc>,
	relations: ReadonlyMap<string, RelationDesc>,
	heads: ReadonlyArray<{ readonly head: string; readonly variable: string }>
): ReadonlyArray<Supplier> =>
	matches.flatMap((match, at): ReadonlyArray<Supplier> => {
		const source = match.source
		if (source.kind !== "relation") {
			return []
		}
		const target = relations.get(source.name)
		if (target?.kind !== "relation") {
			return []
		}
		const bound = new Map<string, string>()
		for (const field of Object.keys(target.fields).toSorted(compareStrings)) {
			const e = match.bindings[field]
			if (e?.kind === "var" && !bound.has(e.var)) {
				bound.set(e.var, field)
			}
		}
		const supplied = heads.flatMap(({ head, variable }) => {
			const field = bound.get(variable)
			return field === undefined ? [] : [{ head, variable, field }]
		})
		return supplied.length === heads.length ? [{ at, match, target, heads: supplied }] : []
	})

/**
 * The writable entry of `entry`, a query entry over the base `base` listed in its role's `write`, or why it is none;
 * its precheck probes every key of its target at its submitted values, so no key holds a field the target's family
 * draws (`keyHoldsFamily`).
 */
export const writableEntry = (
	base: SchemaDesc,
	entry: EntryDefinition
): Result.Result<WritableEntry<string, string, LiteralDesc>, WritabilityRefused> => {
	const name = EntryName(entry.name)
	const stage = unnamed(entry.query.stage)
	if (stage.kind !== "rules" || stage.arms.length !== 1) {
		return refused(name, { kind: "notOneArm" })
	}
	const [arm] = stage.arms

	/** The head: each field a bare variable, no variable named twice. */
	const headVars = new Map<string, string>()
	for (const [field, term] of Object.entries(arm.head).toSorted(([a], [b]) =>
		compareStrings(a, b)
	)) {
		if (term.kind !== "var") {
			return refused(name, { kind: "headNotBareVariable", field })
		}
		const seen = headVars.get(term.var)
		if (seen !== undefined) {
			return refused(name, { kind: "headFieldsShareAField", fields: [seen, field] })
		}
		headVars.set(term.var, field)
	}
	const heads = [...headVars].map(([variable, head]) => ({ head, variable }))

	const relations = levelRelations(base)
	const candidates = suppliers(arm.matches, relations, heads)
	const [supplying] = candidates
	if (supplying === undefined || candidates.length !== 1) {
		return refused(name, { kind: "noSupplyingOccurrence", candidates: candidates.length })
	}
	const { match: occurrence, target } = supplying
	const others = arm.matches.toSpliced(supplying.at, 1)

	/** A context match's variables: each variable a context field binds, with the first such field in match order. */
	const contextBound = new Map<string, { readonly context: ContextDesc; readonly field: string }>()
	for (const m of others) {
		const context = contextOf(m.source)
		if (context === undefined) {
			continue
		}
		for (const [field, e] of Object.entries(m.bindings).toSorted(([a], [b]) =>
			compareStrings(a, b)
		)) {
			if (e.kind === "var" && !contextBound.has(e.var)) {
				contextBound.set(e.var, { context, field })
			}
		}
	}

	/**
	 * A key's fields are the identity a write through the entry names and its precheck probes, so none is a field T's
	 * family draws, which no fact states.
	 */
	const statements = levelOrder(base).flatMap((level) => level.statements)
	const declaredKeys = keysOfRelation(statements, target)
	const keyed = new Set(declaredKeys.flat())
	const drawnKey = [...new Set(declaredKeys.flat())]
		.toSorted(compareStrings)
		.find((field) => family(target, field))
	if (drawnKey !== undefined) {
		return refused(name, { kind: "keyHoldsFamily", field: drawnKey })
	}
	/** A key generation (ir/law.ts FieldWriting keyGenerated), a generated field of T's primary key, is grizzle's to
	 * write from its reads, so no fact through an entry states it. */
	const generatedKey = target.primaryKey.find(
		(field) => target.fields[field]?.writing.kind === "generated"
	)
	if (generatedKey !== undefined) {
		return refused(name, { kind: "keyHoldsGeneration", field: generatedKey })
	}
	/**
	 * Every field of T, by who writes it (FieldWriter): written by a head variable, which binds no other field of T, or,
	 * for a field its caller writes, fixed, one context field fixing several; a field grizzle's family or the database
	 * writes is in the head or nowhere, never fixed, since no literal or context fills it. The filter below refuses one
	 * T's family writes that it reads.
	 */
	const bySupplied = new Map(supplying.heads.map((h) => [h.variable, h.field] as const))
	const fields = Object.entries(target.fields).toSorted(([a], [b]) => compareStrings(a, b))
	const fixed: Array<FixedField<string, LiteralDesc>> = []
	for (const [field, decl] of fields) {
		const writer = writerOf[decl.writing.kind]
		const binding = occurrence.bindings[field]
		if (binding === undefined) {
			if (writer === "caller") {
				return refused(name, { kind: "fieldNotFixed", field })
			}
			continue
		}
		if (binding.kind !== "var" && binding.kind !== "literal") {
			return refused(name, { kind: "bindingNotVariableOrLiteral", field })
		}
		const supplied = binding.kind === "var" ? bySupplied.get(binding.var) : undefined
		if (supplied !== undefined) {
			if (supplied !== field) {
				return refused(name, { kind: "headFieldsShareAField", fields: [supplied, field] })
			}
			continue
		}
		const fill: FixedValue<LiteralDesc> | undefined =
			binding.kind === "literal"
				? { kind: "literal", value: binding.value }
				: contextFill(contextBound, binding.var)
		if (fill === undefined) {
			if (writer === "caller") {
				return refused(name, { kind: "fieldNotFixed", field })
			}
			continue
		}
		if (writer !== "caller") {
			return refused(name, { kind: "fixesWrittenField", field })
		}
		fixed.push({ field, value: fill })
	}
	/**
	 * Each head field writes the field of T its supplier binds its variable to, in the entry's field order: keyed when
	 * that field is in a key of T, else written when its caller does not write it, else claim-fixed when a context match
	 * binds its variable.
	 */
	const head = new Map<string, HeadField<string>>()
	for (const { head: headField, variable, field } of supplying.heads) {
		head.set(headField, {
			field,
			kind: keyed.has(field)
				? "keyed"
				: !callerWrites(target, field)
					? "written"
					: contextBound.has(variable)
						? "claimFixed"
						: "free"
		})
	}

	/** The filter: the occurrence over the row, keeping the bindings some other term reads. */
	const read = new Set<string>()
	ruleVars({ matches: others, where: arm.where, interiors: arm.interiors }, read)
	const kept: Record<string, ExprDesc> = {}
	const heading: Record<string, FieldDesc> = {}
	const filterFields: Array<string> = []
	for (const [field, decl] of fields) {
		const binding = occurrence.bindings[field]
		if (binding === undefined) {
			continue
		}
		if (binding.kind === "var" && !read.has(binding.var)) {
			continue
		}
		if (family(target, field)) {
			return refused(name, { kind: "filterReadsFamily", field })
		}
		kept[field] = binding
		heading[field] = decl.type
		filterFields.push(field)
	}
	/**
	 * A closed root owner's insert through the entry carries its counts and ends beside the entry's head fields, every
	 * one by its name (write/frontend/compile.ts `owned`), so no head field of such an entry is named as a field its
	 * families write, its own counts and ends alone, whichever field of T the head field writes: the slot would hold two
	 * columns of one name. A nested owner's entry writes nothing (a family member's edit through a query entry is
	 * refused), and an open owner's insert carries none.
	 */
	const place = familyPlaceOf(statements, target)
	const closed = !statements.some((s) => s.kind === "mutable" && s.relation === target.name)
	const shadowing =
		place === "root" && closed
			? [...head.keys()].find((headField) => family(target, headField))
			: undefined
	if (shadowing !== undefined) {
		return refused(name, { kind: "headNamedAsOwnedField", field: shadowing })
	}
	const deletes = deletesOf[place]
	const filtersNothing = others.length === 0 && arm.where.length === 0 && arm.interiors.length === 0
	if (filterFields.length === 0 && filtersNothing) {
		return Result.ok({ kind: "unfiltered", entry: name, target: target.name, head, deletes })
	}
	const row: ReadonlyArray<MatchDesc> =
		filterFields.length === 0
			? []
			: [
					{
						loc: occurrence.loc,
						source: { kind: "row", heading },
						bindings: kept
					}
				]
	const matches = [...row, ...others]
	const live = new Set<string>()
	ruleVars({ matches, where: arm.where, interiors: arm.interiors }, live)
	const filterArm: RuleDesc = {
		...arm,
		vars: arm.vars.filter((v) => live.has(v.id)),
		matches,
		head: {}
	}
	const query: QueryDesc = { stage: { ...stage, arms: [filterArm] } }
	const readsOther = [...queryUses(query).relations].some(
		(r) => relations.get(r)?.kind !== "closed"
	)
	return Result.ok({
		kind: "filtered",
		entry: name,
		target: target.name,
		head,
		deletes,
		fixed,
		filter: { query, fields: filterFields, readsOther }
	})
}
