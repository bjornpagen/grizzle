/**
 * Cases constructed from a drawn case to reach a situation its drawn reads seldom reach, each a read written in the
 * program language (program.ts) over the drawn case's own schema and facts, as a suite's aim draws it (gen.ts aimed).
 */
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { ALLEN } from "#compiler/allen/mask.ts"
import type { TypedLiteral } from "#compiler/ir/expr.ts"
import { nextValue } from "#test/support/oracle/public/generate.ts"
import {
	type Attachment,
	type Column,
	type ProgramCase,
	type ProgramField,
	type ParentColumn,
	type ProgramRead,
	type Rule,
	type Stored,
	storedFactValues,
	type Var
} from "#test/support/oracle/public/program.ts"

/** A relation a membership beside an Allen read reads: its range field, and a field of it a fact holds a value of. */
interface AllenMembership {
	readonly stored: Stored
	readonly range: ProgramField
	readonly member: ProgramField
	readonly value: TypedLiteral
}

/**
 * The relation the read states between its two ranges: Allen's `intersects`, whose table entry is the one range operator
 * `&&` (allen/table.generated.ts), which a GiST index of the range drives (sql/bind.ts classified `allen`). A mask its
 * key arms unite to is a B-tree's seek of an endpoint, never an Allen access, `meets` among them.
 */
const intersects = ALLEN.intersects

/** The kinds a range field holds. */
const rangeKinds: ReadonlySet<string> = new Set(["range4", "range8"])

/**
 * The relations of `c` a membership beside an Allen read can read: each range field of a relation holding facts, with
 * each other field outside its primary key, the value its first fact holds there.
 */
const allenMemberships = (c: ProgramCase): ReadonlyArray<AllenMembership> =>
	Arr.flatMap(c.schema.relations, (stored) => {
		const [fact] = c.facts.get(stored.name) ?? []
		if (fact === undefined) {
			return []
		}
		const values = storedFactValues(fact)
		const keyed = new Set(Arr.map(stored.primaryKey, (f) => f.name))
		return Arr.flatMap(stored.fields, (range) =>
			rangeKinds.has(range.kind)
				? Arr.flatMap(stored.fields, (member, at): ReadonlyArray<AllenMembership> => {
						const value = values[at]
						return member !== range && !keyed.has(member.name) && value !== undefined
							? [{ stored, range, member, value }]
							: []
					})
				: []
		)
	})

/** A rule of no filter but its matches, of `head`'s variables. */
const plainRule = <P>(matches: Rule<P>["matches"], head: ReadonlyArray<Var>): Rule<P> => ({
	matches,
	where: [],
	between: [],
	inSets: [],
	allens: [],
	pointIns: [],
	connectives: [],
	negations: [],
	head: Arr.map(head, (v) => ({ kind: "var", name: v.field.name, var: v }))
})

/**
 * The read of a membership beside an Allen read over `m`: a root of the relation's every fact, its primary key's fields
 * and its range field in its heading, and an attachment of the relation's facts whose range intersects the parent
 * row's range and whose member field is in a set of the drawn value and the one after it among its type's (generate.ts nextValue), two
 * distinct values, as a set of one value is that value's equality and states no membership: the
 * child's first match reads the parent's own row at its primary key, so its range is the one the level fixes, and its
 * second reads the relation through the Allen relation to it beside the membership, which a GiST index of the range
 * holds by equality where it holds the member field (sql/bind.ts classified `allen`).
 */
const allenMembershipRead = (m: AllenMembership): ProgramRead => {
	const { stored, range, member, value } = m
	const vars = new Map(Arr.map(stored.fields, (field, id) => [field.name, { id, field }] as const))
	const varOf = (f: ProgramField): Var => vars.get(f.name) ?? { id: vars.size, field: f }
	const parentHead = [...Arr.map(stored.primaryKey, varOf), varOf(range)]
	const fixed: Var = { id: vars.size, field: range }
	const ranged: Var = { id: vars.size + 1, field: range }
	const held: Var = { id: vars.size + 2, field: member }
	const [k0, ...ks] = Arr.map(stored.primaryKey, (f) => ({
		field: f,
		operand: { kind: "parent", column: { name: f.name, type: f.type } } satisfies ParentColumn
	}))
	const child: Attachment["child"] = {
		heading: [{ name: member.name, type: member.type }],
		arms: [
			{
				...plainRule<ParentColumn>(
					[
						{
							source: stored,
							bindings: [k0, ...ks, { field: range, operand: { kind: "var", var: fixed } }]
						},
						{
							source: stored,
							bindings: [
								{ field: member, operand: { kind: "var", var: held } },
								{ field: range, operand: { kind: "var", var: ranged } }
							]
						}
					],
					[held]
				),
				inSets: [{ left: held, values: [value, nextValue(member.type, value)] }],
				allens: [{ left: ranged, mask: intersects, right: fixed }]
			}
		],
		bound: { kind: "set" },
		stage: { kind: "unnamed" },
		attachments: []
	}
	return {
		kind: "query",
		query: {
			heading: Arr.map(parentHead, (v): Column => ({ name: v.field.name, type: v.field.type })),
			arms: [
				plainRule<never>(
					[
						{
							source: stored,
							bindings: Arr.map(stored.fields, (f) => ({
								field: f,
								operand: { kind: "var", var: varOf(f) } as const
							}))
						}
					],
					parentHead
				)
			],
			bound: { kind: "set" },
			stage: { kind: "unnamed" },
			attachments: [{ name: "beside", child, delivery: { kind: "array" } }],
			delivery: { kind: "set" }
		},
		params: [],
		relations: [],
		probe: { kind: "none" }
	}
}

/**
 * The case's schema and facts read by one read constructed to reach a membership beside an Allen read
 * (`allenMembershipRead`), over a range field of a relation holding facts and another field outside its primary key,
 * drawn. Its case is one generate.ts allenSketchGen drew, which holds such a relation by construction: a case of none
 * is a defect of the aim, never a quiet return of the case as drawn, which could never reach its witness.
 */
export const allenMembershipCaseGen =
	(c: ProgramCase): Gen<ProgramCase> =>
	(source) => {
		const [first, ...rest] = allenMemberships(c)
		if (first === undefined) {
			throw new Error(
				"an Allen membership's case of no relation holding facts, a range field and a field outside its key"
			)
		}
		return { ...c, reads: [allenMembershipRead(source.draw(element([first, ...rest])))] }
	}
