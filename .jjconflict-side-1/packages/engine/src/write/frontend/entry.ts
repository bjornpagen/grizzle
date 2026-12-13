import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import type { CheckedEntry, ClaimsMembership } from "#compiler/analysis/schema.ts"
import type { MemberRelation } from "#compiler/check/schema.ts"
import { statedFieldName } from "#compiler/core/field-name.ts"
import { EntryName, ParamId } from "#compiler/core/ids.ts"
import type { SourceLoc } from "#compiler/core/loc.ts"
import { compareStrings } from "#compiler/core/order.ts"
import type {
	ChangeSetDesc,
	ContextDesc,
	ExprDesc,
	FieldDesc,
	HeadTermDesc,
	MatchDesc,
	QueryDesc,
	VarDesc
} from "#compiler/ir/desc.ts"
import { columnsRenamed } from "#compiler/ir/expr.ts"
import type { LawField } from "#compiler/ir/law.ts"
import type { Heading } from "#compiler/ir/rel.ts"
import type { HostChecks, HostKeyField } from "#compiler/runtime/write/normalize.ts"
import type { EntryKey, WitnessEntry } from "#compiler/runtime/write/witness.ts"
import { fixedFields, type WritableEntry } from "#compiler/schema/entry.ts"
import type { SlotFacts } from "#compiler/write/frontend/compile.ts"
import { keyGenerations } from "#compiler/write/normalize/normalize.ts"

/** A fill's relation parameter, its declared name: the front end substitutes the sources that fill the fill for it
 * before the DAG is built (dag.ts substitute). */
export const entryRowsParam = ParamId("entryRows")

/** Which contexts a compilation's Db holds a fact of: every one, for a compilation that serves no Db (a workload, which
 * plans indexes for any claims), or those its claims hold. */
export type EntryClaims =
	| { readonly kind: "every" }
	| { readonly kind: "facts"; readonly present: ReadonlySet<string> }

/** The contexts an entry's fixed fields read, by name, each once. */
const fixedContexts = <Target, F, Literal>(
	entry: WritableEntry<Target, F, Literal>
): ReadonlyMap<string, ContextDesc> => {
	const out = new Map<string, ContextDesc>()
	for (const f of fixedFields(entry)) {
		if (f.value.kind === "context") {
			out.set(f.value.context.name, f.value.context)
		}
	}
	return out
}

/** The fields of an entry's target it fixes to a claim, which no fact of the entry states: its fill reads each from its
 * context as the statement writes the row, so no row the host fills holds one. */
export const claimedFields = (entry: CheckedEntry): ReadonlyArray<LawField> =>
	fixedFields(entry)
		.filter((f) => f.value.kind === "context")
		.map((f) => f.field)

/** Whether every context an entry's fixed fields read holds a fact under `claims`. */
export const entryFillable = (entry: CheckedEntry, claims: EntryClaims): boolean =>
	claims.kind === "every" ||
	[...fixedContexts(entry).keys()].every((name) => claims.present.has(name))

/** E's facts as a member relation: each head field typed and written as the field of T it writes, in E's field
 * order. */
export const entryRelation = (entry: CheckedEntry): MemberRelation => ({
	name: entry.entry,
	heading: [...entry.head].map(([head, { field }]) => ({
		name: statedFieldName(head),
		type: field.type,
		writing: field.writing
	}))
})

const varOf = (id: string): ExprDesc => ({ kind: "var", var: id })

/**
 * The fill of `entry` over a relation parameter carrying `input`, the head fields its source delivers, as a query
 * over the base (see `entryFacts`). An entry of no head field declares `entryRows` of no field, the unit relation. Its
 * variables are minted by position, never from a name: `entry_h<i>` the i-th head field's, `entry_b<n>` a column's the
 * source carries beside the head, `entry_c<n>` a context field's that its fixed fields read, n its variable's position,
 * so no two are one whatever their names hold; each context's bindings are kept by field in a Map, which no field's
 * name reads past.
 */
export const fillQuery = (entry: CheckedEntry, input: Heading, loc: SourceLoc): QueryDesc => {
	const carried = new Set<string>(input.map((c) => c.name))
	const heading: Array<readonly [string, FieldDesc]> = []
	const rowBindings: Array<readonly [string, ExprDesc]> = []
	const vars: Array<VarDesc> = []
	const head: Array<readonly [string, HeadTermDesc]> = []
	for (const [at, [headField, { field }]] of [...entry.head].entries()) {
		if (!carried.has(headField)) {
			continue
		}
		const id = `entry_h${at}`
		heading.push([headField, field.desc])
		rowBindings.push([headField, varOf(id)])
		vars.push({ loc, id, origin: undefined })
		head.push([field.name, varOf(id)])
	}
	/** Each column the source carries beside the head, an owner's count or end its insert writes (write/frontend/compile.ts
	 * `owned`), written at its own field of T. */
	const beside = input.filter((c) => !entry.head.has(c.name))
	for (const c of beside) {
		const field = defined(
			entry.target.fields.find((f) => f.name === c.name),
			`the field ${entry.target.name}.${c.name} an entry's source carries beside its head`
		)
		const id = `entry_b${vars.length}`
		heading.push([c.name, field.desc])
		rowBindings.push([c.name, varOf(id)])
		vars.push({ loc, id, origin: undefined })
		head.push([field.name, varOf(id)])
	}
	/** Each context the fixed fields read, by name, with the variable each of its fields its match binds. */
	const contextBindings = new Map<
		string,
		{ readonly context: ContextDesc; readonly bindings: Map<string, string> }
	>()
	for (const fixed of fixedFields(entry)) {
		const value = fixed.value
		if (value.kind === "literal") {
			head.push([fixed.field.name, { kind: "literal", value: value.value.desc }])
			continue
		}
		const bindings = contextBindings.get(value.context.name)?.bindings ?? new Map<string, string>()
		const bound = bindings.get(value.field)
		const id = bound ?? `entry_c${vars.length}`
		if (bound === undefined) {
			bindings.set(value.field, id)
			vars.push({ loc, id, origin: undefined })
		}
		contextBindings.set(value.context.name, { context: value.context, bindings })
		head.push([fixed.field.name, varOf(id)])
	}
	const matches: Array<MatchDesc> = [
		{
			loc,
			source: { kind: "param", name: entryRowsParam, heading: Object.fromEntries(heading) },
			bindings: Object.fromEntries(rowBindings)
		},
		...[...contextBindings]
			.toSorted(([a], [b]) => compareStrings(a, b))
			.map(([, { context, bindings }]): MatchDesc => ({
				loc,
				source: { kind: "context", context },
				bindings: Object.fromEntries(
					[...bindings].map(([field, id]) => [field, varOf(id)] as const)
				)
			}))
	]
	return {
		stage: {
			kind: "rules",
			loc,
			arms: [
				{
					loc,
					vars,
					matches,
					where: [],
					head: Object.fromEntries(head),
					interiors: [],
					attach: []
				}
			]
		}
	}
}

/** A query entry's key in its own words (runtime/write/witness.ts EntryKey): its name, and each head field to the
 * target field it writes. */
export const entryKeyOf = (entry: CheckedEntry): EntryKey => ({
	entry: entry.entry,
	head: new Map([...entry.head].map(([head, { field }]) => [head, field.name] as const))
})

/**
 * The key a write held to its role's claims states its facts by (analysis/schema.ts ClaimsMembership): the relation's
 * own, under its name, each field its own, so a precheck's refusal names the relation and its witness the relation's
 * fields as the write stated them.
 */
export const claimsKeyOf = (membership: ClaimsMembership): EntryKey => ({
	entry: EntryName(membership.target.name),
	head: new Map(membership.target.heading.map((f) => [f.name, f.name] as const))
})

/** A query entry as the host reads its facts back into facts of its target (runtime/write/witness.ts WitnessEntry): its
 * key (`entryKeyOf`), and each literal-fixed target field with its literal, typed when the entry was checked. */
const witnessEntry = (entry: CheckedEntry): WitnessEntry => ({
	...entryKeyOf(entry),
	fixed: fixedFields(entry).flatMap((fixed) =>
		fixed.value.kind === "literal"
			? [{ field: fixed.field.name, type: fixed.field.type, literal: fixed.value.value.typed }]
			: []
	)
})

/** The host's view of a query entry's facts (`SlotFacts`): stated in the entry's words, each key generation of the
 * target its head writes, over the head fields its reads are written by, and each same-key check of the target over the
 * head fields that write it. A fixed field holds one value in every fact of one Db, so a key leaves it out
 * and still holds two facts apart exactly when the target's key does; a range check whose range field is fixed is left
 * to the statement, which probes it.
 *
 * A write into a writable query entry, as the write front end lowers it.
 *
 * A member of a role's query entry E writes E's facts, whose fields are E's head. The front end
 * lowers it to a described member of E's target T: the member's own source, E's facts, read through E's fill, the query
 * over a relation parameter of E's heading that maps each head field to the field of T it writes and fills each fixed
 * field of T from its literal or from the context field it is fixed to:
 *
 *   rule: match(entryRows, { <head field>: x, ... }), match(<Context>, { <field>: y, ... }), ...
 *         find({ <head-mapped field of T>: x, <literal-fixed field>: <literal>, <context-fixed field>: y, ... })
 *
 * The front end checks the fill against the base as a member of T, so the checker types every head term by T's field,
 * literals included, and then replaces its relation parameter with the source that fills it: the InputSet of the
 * member's enumerated slot, or the root of its described query, conformed to E's heading (`replace`). Every
 * statement downstream reads T's facts, exactly as a write of T's own.
 *
 * The fill joins the contexts its fixed fields read, so a context with no fact fills no row. A Db's claims are known
 * before its ChangeSet compiles, so the front end compiles for the contexts that hold a fact (EntryClaims): an addition
 * into an entry whose fixed fields read an absent context fills no fact, and every fact it requests is outside the
 * world, so it is no action at all but a refusal of its source, raised when the source holds any row; a deletion there is
 * a no-op and is dropped. With every context present, an addition is prechecked against the entry's membership before
 * it writes. */
export const entryFacts = (entry: CheckedEntry, target: HostChecks): SlotFacts => {
	const headOf = new Map<string, string>(
		[...entry.head].map(([head, { field }]) => [field.name, head])
	)
	/** Each field of the target its head writes, by the head field's name: every key generation's and every field it
	 * reads among them (schema/entry.ts `generationOutsideHead`). */
	const named = new Map([...headOf].map(([field, head]) => [field, statedFieldName(head)] as const))
	const mapped = (fields: ReadonlyArray<HostKeyField>): ReadonlyArray<HostKeyField> =>
		fields.flatMap((f) => {
			const head = headOf.get(f.field)
			return head === undefined ? [] : [{ field: head, type: f.type }]
		})
	return {
		stated: { kind: "entry", entry: witnessEntry(entry) },
		generations: keyGenerations(entry.target.fields).map((g) => ({
			...g,
			field: defined(headOf.get(g.field), `the head field writing ${g.field}`),
			generation: columnsRenamed(g.generation, named)
		})),
		host: {
			keys: target.keys.map((k) => ({
				law: k.law,
				fields: mapped(k.fields),
				called: [],
				compares: "every" as const
			})),
			ranges: target.ranges.flatMap((check) => {
				const range = headOf.get(check.range.field)
				return range === undefined
					? []
					: [
							{
								law: check.law,
								equal: mapped(check.equal),
								range: { field: range, type: check.range.type },
								called: [],
								compares: "every" as const
							}
						]
			})
		}
	}
}

/**
 * The contexts a ChangeSet's compilation depends on for a role: those the fixed fields of every query entry it writes
 * read, by name, each once in code point order (entryFillable reads exactly these); a whole entry fixes no field. A
 * ChangeSet compiled once, ahead of the Dbs it runs on (a workload's, at startup), is compiled for each set of them that
 * may hold a fact.
 */
export const fillContexts = <Target, F, Literal>(
	writes: ReadonlyMap<
		string,
		| { readonly kind: "whole" }
		| { readonly kind: "rows"; readonly writable: WritableEntry<Target, F, Literal> }
	>,
	changeSet: ChangeSetDesc
): ReadonlyArray<string> => {
	const names = changeSet.strata.flatMap((stratum) =>
		stratum.members.flatMap((member) => {
			const write = writes.get(member.relation)
			return write?.kind !== "rows" ? [] : [...fixedContexts(write.writable).keys()]
		})
	)
	return [...new Set(names)].toSorted(compareStrings)
}
