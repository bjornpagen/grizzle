import type { FieldName } from "#compiler/core/field-name.ts"
/**
 * The unit a relation's rows are read at, one inference for every reader: how fixing some columns of a node reaches the
 * stored relations its rows read (`passageOf`, one entry a node kind), whether it holds them at one unit's rows
 * (`unitBound`), through every derivation, over the unit keys its relations state (rel.ts Base unit), and the unit key
 * a view's definition proves of its heading (`unitColumns`), which its Base states where it is read from its table, so
 * a stored derivation and a live one are read at one unit alike.
 */
import type { NodeOf, Occurrence, RelKind, RelNode } from "#compiler/ir/rel.ts"
import { regionVarClasses, unionArms } from "#compiler/ir/rel.ts"

/** A stored relation's fields a read holds (closedUnder): `bound` at the values it is read at, `constant` at others. */
export interface HeldFields {
	readonly bound: ReadonlySet<FieldName>
	readonly constant: ReadonlySet<FieldName>
}

/**
 * The fields of a stored relation `bound` and `constant` hold, each closed under the dependencies its fields hold
 * (ir/keys.ts ContainedDependency, rel.ts Base determined): an ordinary relation's, its declared containments give it,
 * and a view's, its definition draws its columns from a relation whose key determines them. A dependency whose `by` they
 * hold holds every field it determines, bound where `by` holds a bound field, a constant where it holds constants alone.
 */
export const closedUnder = (
	base: NodeOf<"Base">,
	bound: ReadonlySet<FieldName>,
	constant: ReadonlySet<FieldName>
): HeldFields => {
	const determined = base.determined
	const b = new Set(bound)
	const c = new Set(constant)
	for (let grew = true; grew;) {
		grew = false
		for (const d of determined) {
			if (!d.by.every((f) => b.has(f) || c.has(f))) {
				continue
			}
			const into = d.by.some((f) => b.has(f)) ? b : c
			for (const f of d.fields) {
				if (!b.has(f) && !c.has(f)) {
					into.add(f)
					grew = true
				}
			}
		}
	}
	return { bound: b, constant: c }
}

/**
 * Whether a relation's unit key (rel.ts Base unit) is held, each of its fields `bound` or `constant` (closedUnder): its
 * rows there are one unit's, a stored relation's by its declaration, a view's by what its definition proves of it
 * (ir/keys.ts ViewRead unit). A field one read holds at a constant holds one value as a bound one does, so a unit
 * keyed by a code beside a value is held where the read holds the code: Timeback's text unit (its digest and its extractor, a closed roster's
 * code) read at a head row's digest and extractor is that text's slots, one unit's, where the bound digest alone held
 * none and ranked the read a prefix below a package's files (cte-policy Rank `unit`).
 */
export const coversUnit = (base: NodeOf<"Base">, held: HeldFields): boolean =>
	base.unit.length > 0 && base.unit.every((f) => held.bound.has(f) || held.constant.has(f))

/**
 * A stored relation a node's rows read itself, as fixing some of the node's columns holds it: `bound`, its fields at
 * those columns' values; `constant`, its fields at a value the statement gives (a literal, a parameter); `fixed`, its
 * fields held equal to such a value or to another match's field, apart from the bound ones.
 */
export interface HeldRead {
	readonly base: NodeOf<"Base">
	readonly bound: ReadonlySet<FieldName>
	readonly constant: ReadonlySet<FieldName>
	readonly fixed: ReadonlySet<FieldName>
}

/**
 * How fixing some columns of a node reaches the stored relations its rows read: those it reads itself, each held at the
 * fields the columns fix (`held`), and the inputs it reads them through, each at its own columns the columns fix
 * (`through`), a union's every arm. A node whose rows carry no fixed column to a stored relation, one reading none or
 * deriving its rows past its input's (a difference's, a take's, a window's, a recursion's), reaches none.
 */
interface Passage {
	readonly held: ReadonlyArray<HeldRead>
	readonly through: ReadonlyArray<{
		readonly node: RelNode
		readonly columns: ReadonlyArray<FieldName>
	}>
}

/** The passage of a node that reaches no stored relation at the columns fixed. */
const none = (): Passage => ({ held: [], through: [] })

/** The passage of a node that reads its stored relations through `input` alone, at its `columns`. */
const into = (input: RelNode, columns: ReadonlyArray<FieldName>): Passage => ({
	held: [],
	through: [{ node: input, columns }]
})

/**
 * A region's passage: each occurrence of a stored relation, bound at its bindings in the classes the columns bind
 * (rel.ts regionVarClasses), its constants held at their values, fixed at them and at each other binding whose class
 * another binding shares, a field held equal to another match's.
 */
const regionPassage = (node: NodeOf<"MatchRegion">, columns: ReadonlyArray<FieldName>): Passage => {
	const classOf = regionVarClasses(node)
	const held = new Set(
		columns.flatMap((c) => node.vars.filter((v) => v.name === c).map((v) => classOf(v)))
	)
	const bindings = node.occurrences.flatMap((o) => o.bindings)
	const heldRead = (o: Occurrence): ReadonlyArray<HeldRead> => {
		const constant = o.constants.map((c) => c.column)
		const equated = o.bindings.filter(
			(b) =>
				!held.has(classOf(b.var)) &&
				bindings.some((c) => c !== b && classOf(c.var) === classOf(b.var))
		)
		return o.source.kind === "Base"
			? [
					{
						base: o.source,
						bound: new Set(o.bindings.flatMap((b) => (held.has(classOf(b.var)) ? [b.column] : []))),
						constant: new Set(constant),
						fixed: new Set([...constant, ...equated.map((b) => b.column)])
					}
				]
			: []
	}
	return { held: node.occurrences.flatMap(heldRead), through: [] }
}

/**
 * Each node kind's passage, one entry a kind, the table a mapped type over the kinds so a new kind states its own: a
 * stored relation holds its fields at the columns, fixing nothing beside them; a filter and a step pass their input
 * every column, a projection the columns it keeps as they are, a fold its grouping keys among them, an existence test
 * its left side, an attachment its parent, a union every arm; a region holds each occurrence of a stored relation
 * (`regionPassage`).
 */
const passages: {
	readonly [K in RelKind]: (node: NodeOf<K>, columns: ReadonlyArray<FieldName>) => Passage
} = {
	Base: (node, columns) => ({
		held: [{ base: node, bound: new Set(columns), constant: new Set(), fixed: new Set() }],
		through: []
	}),
	Closed: none,
	Context: none,
	InputSet: none,
	Delta: none,
	MatchRegion: regionPassage,
	Filter: (node, columns) => into(node.input, columns),
	ProjectSet: (node, columns) =>
		into(
			node.input,
			columns.flatMap((c) => {
				const e = node.out.find((o) => o.name === c)?.expr
				return e?.kind === "column" && e.column.node === node.input.id ? [e.column.name] : []
			})
		),
	SemiJoin: (node, columns) => into(node.left, columns),
	AntiJoin: (node, columns) => into(node.left, columns),
	MarkJoin: (node, columns) =>
		into(
			node.left,
			columns.filter((c) => c !== node.mark)
		),
	Union: (node, columns) => ({
		held: [],
		through: unionArms(node.groups).map((arm) => ({ node: arm, columns }))
	}),
	Intersect: none,
	Difference: none,
	Take: none,
	Group: (node, columns) =>
		into(
			node.input,
			columns.filter((c) => node.keys.includes(c))
		),
	Produce: none,
	Recursive: none,
	SelfRef: none,
	ApproximateNearest: none,
	OrderedResult: none,
	Attach: (node, columns) => into(node.parent, columns),
	Forbid: none,
	Window: none,
	OrderedSetAggregate: none,
	Step: (node, columns) => into(node.input, columns),
	Call: none
}

/**
 * How fixing `columns` of `node` reaches the stored relations its rows read (`passages`): the table is a mapped type over
 * the kinds, so its entry at a node's kind takes that kind's node.
 */
export const passageOf = <K extends RelKind>(
	node: NodeOf<K>,
	columns: ReadonlyArray<FieldName>
): Passage => {
	const pass: (node: NodeOf<K>, columns: ReadonlyArray<FieldName>) => Passage = passages[node.kind]
	return pass(node, columns)
}

/**
 * Whether fixing each of `columns` of `node` holds every stored relation its rows read at one unit's rows, as
 * cte-policy keyPrefixBound holds them at a key's, through its kind's passage (`passageOf`): a stored relation it reads
 * itself whose unit key the fields the columns bind determine, through the dependencies its containments give it
 * (closedUnder), or else every input it reads them through. A fold of a learner's attempts narrowed to their stage is one
 * learner's rows, as the learner's attempts are.
 */
export const unitBound = (node: RelNode, columns: ReadonlyArray<FieldName>): boolean =>
	columns.length > 0 && unitHeld(passageOf(node, columns))

/**
 * Whether a passage holds a stored relation at one unit's rows (`unitBound`): one it reads itself, or every input's. Its
 * bound fields alone count, never a constant: a passage's constants are each read's own, and a union's arms may hold a
 * unit's code at two values, a literal or a parameter apiece or a field each arm's relation fixes to its own value (a
 * dependency of no field), so at one value of its columns its rows may be two units'.
 */
const unitHeld = ({ held, through }: Passage): boolean =>
	held.some((r) =>
		coversUnit(r.base, {
			bound: closedUnder(r.base, r.bound, new Set()).bound,
			constant: new Set()
		})
	) ||
	(through.length > 0 && through.every((t) => unitBound(t.node, t.columns)))

/**
 * The unit key a view's definition, rooted at `root`, proves of its heading `columns`: the fewest of them that hold its
 * rows at one unit's (`unitBound`), each dropped in heading order where the rest still hold them; none where its whole
 * heading holds none, its rows no one unit's. A derived relation whose every rule delivers a learner's child where its
 * relations hold the learner's unit is the learner's rows at its child: edullm's AttemptValueAt, an answer's or a
 * submitted save's instant, read by an attempt is one learner's rows, as the learner's values are.
 */
export const unitColumns = (
	root: RelNode,
	columns: ReadonlyArray<FieldName>
): ReadonlyArray<FieldName> => {
	if (!unitBound(root, columns)) {
		return []
	}
	let kept = [...columns]
	for (const column of columns) {
		const rest = kept.filter((c) => c !== column)
		if (unitBound(root, rest)) {
			kept = rest
		}
	}
	return kept
}
