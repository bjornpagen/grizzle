import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type { FieldName } from "#compiler/core/field-name.ts"
import type { LawId, NodeId, OccurrenceId } from "#compiler/core/ids.ts"
import { type EvidenceContext, lessDemanding, strongest } from "#compiler/ir/evidence.ts"
import { nativeEqualityKey, type ScalarExpr, type TypedLiteral } from "#compiler/ir/expr.ts"
import type { RowSource } from "#compiler/ir/keys.ts"
import type { EvidenceSide } from "#compiler/ir/law.ts"
import {
	type Delivered,
	edgesOf,
	type KindOver,
	type NodeOf,
	type OccurrenceOver,
	type RelNode,
	unionArms,
	type ValueRefs,
	type VarDecl
} from "#compiler/ir/rel.ts"
import {
	type Absence,
	type CompleteRead,
	completeRead,
	ownAbsence
} from "#compiler/logical/absence.ts"
import {
	fixedNames,
	type Props,
	type PropsScratch,
	type PropsView,
	type Provenance,
	provenanceOf,
	relativeProps,
	storedRelationOf,
	type ViewReading
} from "#compiler/logical/props.ts"
import { nativeOp } from "#compiler/scalar/compute/registry.ts"

/**
 * A containment as evidence: every `from` projection, selection applied, has a matching `to` fact, in `context`, on the
 * laws `laws` (the law that states it, or the declared containments a view's draw rides on). A range coverage law
 * (`coverage`) proves coverage, not scalar existence. Only a containment between sides of fields selected by literal
 * conjunctions gives evidence. The attachment rule and a Base's contained dependencies read it
 * (logical/props.ts containedDependencies).
 */
export interface ContainmentFact {
	readonly from: EvidenceSide
	readonly to: EvidenceSide
	readonly coverage: boolean
	readonly context: EvidenceContext
	readonly laws: NonEmptyReadonlyArray<LawId>
}

interface AttachEnv {
	readonly containments: ReadonlyArray<ContainmentFact>
	/** Where the analysis's searches work (logical/props.ts PropsScratch): the child is revised in it. */
	readonly scratch: PropsScratch
}

interface Delivery {
	readonly delivered: Delivered
	/** The child's properties relative to the parent's variables. */
	readonly relative: Props
}

/**
 * The parent's fact a set of parent columns was read from: a scan of `relation` whose `fields` the columns hold, in
 * order, every column read from that one scan.
 */
const commonScan = (
	parent: Props,
	columns: ReadonlyArray<FieldName>,
	relation: string,
	fields: ReadonlyArray<FieldName>
): ReadonlyArray<OccurrenceId> => {
	const [first, ...rest] = columns.map((c, i) =>
		provenanceOf(parent, c)
			.filter((p: Provenance) => storedRelationOf(p) === relation && p.field === fields[i])
			.map((p) => p.scan)
	)
	return first === undefined
		? []
		: rest.reduce((scans, here) => scans.filter((s) => here.includes(s)), first)
}

/**
 * The region whose occurrence `scan` is, with that occurrence, among the nodes `from` is computed from: a provenance a
 * node's properties carry names a scan of a region its rows were read through, so the walk down the views of the
 * analysis's readings (PropsView reading) meets it. Undefined where none of them holds the scan, such as a Base's own
 * occurrence.
 */
const scanOf = (
	from: PropsView,
	scan: OccurrenceId
):
	| {
			readonly region: PropsView
			readonly occurrence: OccurrenceOver<PropsView, ScalarExpr, VarDecl>
	  }
	| undefined => {
	const seen = new Set<PropsView>([from])
	const queue: Array<PropsView> = [from]
	for (const props of queue) {
		const reading: ViewReading = props.reading
		if (reading.kind === "MatchRegion") {
			const occurrence = reading.occurrences.find((o) => o.id === scan)
			if (occurrence !== undefined) {
				return { region: props, occurrence }
			}
		}
		for (const input of edgesOf<PropsView>(reading)) {
			if (!seen.has(input)) {
				seen.add(input)
				queue.push(input)
			}
		}
	}
	return undefined
}

/**
 * The nodes every row of `parent` passes through on its way up from the scan's region: the parent, each node it reads
 * as its one input, down to the region holding `scan`, and that region, whose every row of the scan holds what it fixes.
 */
const throughScan = (parent: PropsView, region: PropsView): ReadonlyArray<PropsView> => {
	const chain: Array<PropsView> = [parent]
	for (let at = parent; at !== region;) {
		const [only, ...more] = edgesOf<PropsView>(at.reading)
		if (only === undefined || more.length > 0 || chain.includes(only)) {
			break
		}
		chain.push(only)
		at = only
	}
	return chain.includes(region) ? chain : [...chain, region]
}

/**
 * Whether a scan of the rows `parent` is read from fixes `column` of its source to `value`: a literal constant of the
 * occurrence, or a column read from that field of the scan which a node every row of the parent passes through fixes to
 * that literal, whether the scan's region fixes it or a filter above the region does (throughScan).
 */
const scanSelects = (
	parent: PropsView,
	scan: OccurrenceId,
	column: FieldName,
	value: TypedLiteral
): boolean => {
	const found = scanOf(parent, scan)
	if (found === undefined) {
		return false
	}
	const want = nativeEqualityKey(value)
	const constant = found.occurrence.constants.find((c) => c.column === column)
	if (constant !== undefined) {
		const e = constant.expr
		return e.kind === "literal" && nativeEqualityKey(e.value) === want
	}
	return throughScan(parent, found.region).some((props) =>
		props.node.heading.some(
			({ name: c }) =>
				provenanceOf(props, c).some((p) => p.scan === scan && p.field === column) &&
				fixedNames(props, c).some((v) => v.name.kind === "literal" && v.name.key === want)
		)
	)
}

/** Each of the distinct `fields` with what `of` maps it to, when `of` maps exactly those fields; undefined otherwise. */
const mappedExactly = (
	fields: ReadonlyArray<FieldName>,
	of: ReadonlyMap<FieldName, FieldName>
): ReadonlyArray<{ readonly field: FieldName; readonly to: FieldName }> | undefined => {
	if (fields.length !== of.size) {
		return undefined
	}
	const out: Array<{ readonly field: FieldName; readonly to: FieldName }> = []
	for (const field of fields) {
		const to = of.get(field)
		if (to === undefined) {
			return undefined
		}
		out.push({ field, to })
	}
	return out
}

/**
 * A complete read of a source at the parent's values (logical/absence.ts completeRead): every row of the read is a row
 * of its source, and at each field of `at` the read holds the parent column the attachment correlates with it, each
 * field once. So the read holds a row at a parent row exactly where its source holds a row at the parent's values there
 * and the read's literals.
 */
interface ParentRead {
	readonly read: CompleteRead
	readonly at: ReadonlyArray<{ readonly field: FieldName; readonly parent: FieldName }>
}

/**
 * The read `node` is of its source at the parent's values: every column the attachment correlates is one of the
 * source's fields, each field held by one column, so no read compares two parent columns. None for any other node.
 */
const parentRead = (attach: NodeOf<"Attach">, node: RelNode): ParentRead | undefined => {
	const read = completeRead(node)
	if (read === undefined) {
		return undefined
	}
	const at: Array<ParentRead["at"][number]> = []
	for (const pair of attach.correlation) {
		const field = read.fieldOf.get(pair.child)
		if (field === undefined || at.some((a) => a.field === field)) {
			return undefined
		}
		at.push({ field, parent: pair.parent })
	}
	return { read, at }
}

/**
 * An absence an arm states at the parent's values (logical/absence.ts Absence): no row of `source` holds, at each field
 * of `at`, the parent column there. Every column of the absence is one the attachment correlates.
 */
interface ParentAbsence {
	readonly source: RowSource
	readonly at: ReadonlyArray<{ readonly field: FieldName; readonly parent: FieldName }>
}

const parentAbsence = (attach: NodeOf<"Attach">, absence: Absence): ParentAbsence | undefined => {
	const at: Array<ParentAbsence["at"][number]> = []
	for (const entry of absence.at) {
		const pair = attach.correlation.find((p) => p.child === entry.column)
		if (pair === undefined) {
			return undefined
		}
		for (const field of entry.fields) {
			at.push({ field, parent: pair.parent })
		}
	}
	return { source: absence.source, at }
}

/**
 * One arm of a child, as a parent row reads it: a read of its source at the parent's values, beside the absences of
 * the anti-joins above it (logical/absence.ts ownAbsence), so the arm holds a row at a parent row exactly where the read
 * does and no absence's source does. None for an arm of any other shape, such as one under a filter or an anti-join of
 * no absence at the parent's values, whose rows no proof here reads.
 */
interface ParentArm {
	readonly read: ParentRead
	readonly absent: ReadonlyArray<ParentAbsence>
}

const parentArm = (attach: NodeOf<"Attach">, arm: RelNode): ParentArm | undefined => {
	if (arm.kind !== "AntiJoin") {
		const read = parentRead(attach, arm)
		return read === undefined ? undefined : { read, absent: [] }
	}
	const own = ownAbsence(arm)
	const absent = own === undefined ? undefined : parentAbsence(attach, own)
	const left = parentArm(attach, arm.left)
	return absent === undefined || left === undefined
		? undefined
		: { read: left.read, absent: [...left.absent, absent] }
}

/** Whether every field `small` holds at a parent column, `big` holds at the same one. */
const atWithin = (small: ParentRead["at"], big: ParentAbsence["at"]): boolean =>
	small.every((a) => big.some((b) => b.field === a.field && b.parent === a.parent))

/**
 * Whether a row of the absence's source at the parent's values is a row of `read`: one node's rows, or one stored
 * relation's whose literals the read fixes the absence fixes alike, at parent columns the absence holds too. So where
 * the absence's source holds a row, the read holds one.
 */
const absenceDraws = (absence: ParentAbsence, read: ParentRead): boolean => {
	const [a, r] = [absence.source, read.read.source]
	const sameRows =
		a.kind === "node"
			? r.kind === "node" && r.node === a.node
			: r.kind === "stored" &&
				r.relation === a.relation &&
				r.fixed.every((f) =>
					a.fixed.some(
						(g) =>
							g.field === f.field && nativeEqualityKey(g.literal) === nativeEqualityKey(f.literal)
					)
				)
	return sameRows && atWithin(read.at, absence.at)
}

/**
 * The relation a containment law may name as a read's: a stored relation read whole, or a closed relation's facts.
 */
const lawRelation = (read: CompleteRead): string | undefined =>
	read.source.kind === "stored"
		? read.source.fixed.length === 0
			? read.source.relation
			: undefined
		: read.of.kind === "Closed"
			? read.of.closed
			: undefined

/**
 * The containment proof that a read holds a row at every parent row: a declared `contained` whose target is the read's
 * relation, unselected, at exactly the fields the read holds at parent columns, and whose source the parent's columns
 * were read from, one fact of it, the fields in order, satisfying the source's selection. A range coverage law proves
 * coverage, not scalar existence. A deferred law is among them, since every delivery is decoded over committed facts: a
 * snapshot read's, and a read-back's only after its write's COMMIT succeeded over the state it read, the schedule
 * placing it after every write of that state (write/schedule/plan.ts placeReadBacks). The law's context, or none.
 */
const contained = (
	read: ParentRead,
	parent: Props,
	env: AttachEnv
): EvidenceContext | undefined => {
	const relation = lawRelation(read.read)
	if (relation === undefined) {
		return undefined
	}
	const parentOf = new Map(read.at.map((a) => [a.field, a.parent] as const))
	for (const fact of env.containments) {
		if (fact.coverage || fact.to.relation !== relation || fact.to.selection.length > 0) {
			continue
		}
		const correlated = mappedExactly(fact.to.fields, parentOf)
		if (correlated === undefined) {
			continue
		}
		const scans = commonScan(
			parent,
			correlated.map((c) => c.to),
			fact.from.relation,
			fact.from.fields
		)
		const selected = scans.some((s) =>
			fact.from.selection.every((sel) => scanSelects(parent.view, s, sel.column, sel.value))
		)
		if (selected) {
			return fact.context
		}
	}
	return undefined
}

/**
 * The reflexive proof that a read holds a row at every parent row: the read fixes no literal, and the parent's columns
 * it holds were read from one fact of its source, each at the field the read holds it at, a node's rows or a stored
 * relation's. The fact is then a row of the read at the parent's values. A literal the read fixes is no fact of the
 * parent's the types read (types/evidence/evidence.ts ReflexiveRead), so no read fixing one is proved so.
 */
const reflexive = (read: ParentRead, parent: Props): boolean => {
	const source = read.read.source
	const ofSource = (p: Provenance): boolean =>
		source.kind === "node"
			? p.source.kind === "node" && p.source.node === source.node
			: source.fixed.length === 0 && storedRelationOf(p) === source.relation
	const [first, ...rest] = read.at
	if (first === undefined) {
		return false
	}
	return provenanceOf(parent, first.parent).some(
		(f) =>
			ofSource(f) &&
			f.field === first.field &&
			rest.every((a) =>
				provenanceOf(parent, a.parent).some(
					(p) => p.scan === f.scan && ofSource(p) && p.field === a.field
				)
			)
	)
}

/** The context a read holding a row at every parent row rests on, the least demanding of its proofs, or none. */
const witnessed = (read: ParentRead, parent: Props, env: AttachEnv): EvidenceContext | undefined =>
	reflexive(read, parent) ? "queryLocal" : contained(read, parent, env)

/**
 * The proof that a child's arms hold a row at every parent row, and the context it rests on: a partition, its arms a
 * read of a source at the parent's values beside absences there (ParentArm).
 *
 * An absence is drawn where some arm holds a row wherever the absence's source does at the parent's values: an arm
 * whose read is a row wherever the absence's source is (absenceDraws), each of whose own absences is drawn. Drawn
 * absences grow to their fixed point, each arm read once a round. The arms cover the parent where some arm's read holds
 * a row at every parent row (witnessed) and each of its absences is drawn: at a parent row where a drawn absence's
 * source holds a row, the arm drawing it holds one (by induction on the round it was drawn in), and where none does,
 * that arm's every absence holds and its read gives the row.
 *
 * edullm's coding: the item's code, drawn from ItemCode at the item, beside the item where ItemCode holds none, its read
 * witnessed by the item's own fact; qti-pie's openness: ItemSessionOpen's row at the session, beside the session's
 * control where ItemSessionOpen holds none.
 */
const partitionCover = (
	attach: NodeOf<"Attach">,
	parent: Props,
	arms: ReadonlyArray<RelNode>,
	env: AttachEnv
): EvidenceContext | undefined => {
	const read = arms.flatMap((arm) => {
		const a = parentArm(attach, arm)
		return a === undefined ? [] : [a]
	})
	const drawing: Array<ParentArm> = []
	const drawn = (absence: ParentAbsence) => drawing.some((d) => absenceDraws(absence, d.read))
	for (let grew = true; grew;) {
		const next = read.filter((a) => !drawing.includes(a) && a.absent.every(drawn))
		for (const a of next) {
			drawing.push(a)
		}
		grew = next.length > 0
	}
	const contexts = drawing.flatMap((a) => {
		const context = witnessed(a.read, parent, env)
		return context === undefined ? [] : [context]
	})
	return contexts.reduce<EvidenceContext | undefined>(
		(least, c) => (least === undefined || lessDemanding(c, least) ? c : least),
		undefined
	)
}

/**
 * A symbolic value under the substitution of the parent's fact for the child's scan: a parent fact's field, or a
 * literal.
 */
type Sym =
	| { readonly kind: "field"; readonly scan: OccurrenceId; readonly field: FieldName }
	| { readonly kind: "literal"; readonly key: string }

const symKey = (s: Sym): string =>
	s.kind === "field" ? `f\u0000${s.scan}\u0000${s.field}` : `l\u0000${s.key}`

/**
 * Evaluates a predicate under a substitution of column symbols: true, false, or unknown (undefined).
 *
 * Any other operator's value is unknown here.
 */
const evaluate = (
	e: ScalarExpr,
	column: (name: FieldName) => Sym | undefined,
	node: NodeId
): boolean | undefined => {
	const sym = (a: ScalarExpr): Sym | undefined => {
		if (a.kind === "column" && a.column.node === node) {
			return column(a.column.name)
		}
		if (a.kind === "literal") {
			return { kind: "literal", key: nativeEqualityKey(a.value) }
		}
		return undefined
	}
	if (e.kind === "literal" && e.value.kind === "bool") {
		return e.value.value
	}
	if (e.kind !== "op") {
		return undefined
	}
	const fn = nativeOp(e.op)?.fn
	if (fn === "and") {
		const vs = e.args.map((a) => evaluate(a, column, node))
		if (vs.some((v) => v === false)) {
			return false
		}
		return vs.every((v) => v === true) ? true : undefined
	}
	if (fn === "or") {
		const vs = e.args.map((a) => evaluate(a, column, node))
		if (vs.some((v) => v === true)) {
			return true
		}
		return vs.every((v) => v === false) ? false : undefined
	}
	if (fn === "not") {
		const [arg] = e.args
		const v = arg === undefined ? undefined : evaluate(arg, column, node)
		return v === undefined ? undefined : !v
	}
	if (fn !== "eq" && fn !== "le" && fn !== "ge" && fn !== "ne" && fn !== "lt" && fn !== "gt") {
		return undefined
	}
	const [x, y] = e.args.map((a) => sym(a))
	if (x === undefined || y === undefined || symKey(x) !== symKey(y)) {
		return undefined
	}
	return fn === "eq" || fn === "le" || fn === "ge"
}

/**
 * The reflexive self-match proof of a nonempty aggregate group per parent.
 *
 * The correlation pairs exactly the group key, each key column once: a pair on an aggregate output filters the
 * group by its value, and a key paired twice by the agreement of two parent columns, either of which can leave the
 * child empty for a parent.
 *
 * The child's scan, read as the parent's own fact: every bound variable is that fact's field.
 *
 * Every variable read from the parent agrees with the substitution, or is that fact's field when unbound.
 */
const reflexiveOne = (attach: NodeOf<"Attach">, parent: Props, child: RelNode): boolean => {
	if (child.kind !== "Group") {
		return false
	}
	const correlatedChild = new Map(attach.correlation.map((p) => [p.child, p.parent]))
	if (correlatedChild.size !== attach.correlation.length) {
		return false
	}
	const keyParents = mappedExactly(child.keys, correlatedChild)
	if (keyParents === undefined) {
		return false
	}
	/** The filters between the group and its region. */
	const filters: Array<NodeOf<"Filter">> = []
	let at = child.input
	while (at.kind === "Filter") {
		filters.push(at)
		at = at.input
	}
	if (at.kind !== "MatchRegion" || at.equalities.length > 0) {
		return false
	}
	const region = at
	const [o, ...others] = region.occurrences
	if (o === undefined || others.length > 0) {
		return false
	}
	const source = o.source
	if (source.kind !== "Base") {
		return false
	}
	/**
	 * What the child's region reads from the parent: a correlated variable or constant naming a parent column, and a
	 * group key correlated with one.
	 */
	const parentColumnOf = (x: ScalarExpr): FieldName | undefined =>
		x.kind === "column" && x.column.node === attach.parent.id ? x.column.name : undefined
	const fromParent = new Map<FieldName, FieldName>()
	for (const c of region.correlated) {
		const pc = parentColumnOf(c.expr)
		if (pc === undefined) {
			return false
		}
		fromParent.set(c.var.name, pc)
	}
	for (const k of keyParents) {
		fromParent.set(k.field, k.to)
	}
	/** Each candidate parent fact of the source relation. */
	const candidates = new Set(
		[...fromParent.values()].flatMap((pc) =>
			provenanceOf(parent, pc)
				.filter((p) => storedRelationOf(p) === source.relation)
				.map((p) => p.scan)
		)
	)
	const fieldOfParent = (pc: FieldName, scan: OccurrenceId): FieldName | undefined =>
		provenanceOf(parent, pc).find((p) => p.scan === scan && storedRelationOf(p) === source.relation)
			?.field
	/** Each variable's parent field when `scan` is the parent fact, or none when the fact cannot be it. */
	const symsOf = (scan: OccurrenceId): ReadonlyMap<FieldName, Sym> | undefined => {
		const sym = new Map<FieldName, Sym>()
		const bind = (v: FieldName, s: Sym): boolean => {
			const prior = sym.get(v)
			sym.set(v, s)
			return prior === undefined || symKey(prior) === symKey(s)
		}
		for (const b of o.bindings) {
			if (!bind(b.var.name, { kind: "field", scan, field: b.column })) {
				return undefined
			}
		}
		const constantsHold = o.constants.every((c) => {
			const pc = parentColumnOf(c.expr)
			return pc !== undefined && fieldOfParent(pc, scan) === c.column
		})
		if (!constantsHold) {
			return undefined
		}
		for (const [v, pc] of fromParent) {
			const field = fieldOfParent(pc, scan)
			if (field === undefined || !bind(v, { kind: "field", scan, field })) {
				return undefined
			}
		}
		return sym
	}
	return [...candidates].some((scan) => {
		const sym = symsOf(scan)
		return (
			sym !== undefined &&
			filters.every((f) => evaluate(f.pred, (name) => sym.get(name), f.input.id) === true)
		)
	})
}

/**
 * The node whose rows a child delivers: an Attach delivers exactly its parent's rows under the same heading, so a
 * chain of attachments is read through to the node beneath it.
 */
const rowsNode = (node: RelNode): RelNode => (node.kind === "Attach" ? rowsNode(node.parent) : node)

/**
 * Whether a child is a total fold (ir/rel.ts FoldOver), through the projection that renames its columns: one row at
 * every evaluation, so at every parent row, by construction.
 */
const totalFold = (child: RelNode): boolean =>
	child.kind === "ProjectSet"
		? totalFold(child.input)
		: child.kind === "Group" && child.over.kind === "total"

/**
 * The proof that a child holds a row at every parent row, and the context it rests on: a total fold (totalFold); a reflexive self-match of an
 * aggregate (reflexiveOne), immediate where it holds; else its arms cover the parent (partitionCover), a union's arms
 * or the child alone.
 */
const coverOf = (
	attach: NodeOf<"Attach">,
	parent: Props,
	child: RelNode,
	env: AttachEnv
): EvidenceContext | undefined =>
	totalFold(child) || reflexiveOne(attach, parent, child)
		? "queryLocal"
		: partitionCover(
				attach,
				parent,
				child.kind === "Union" ? unionArms(child.groups) : [child],
				env
			)

/**
 * The delivered type of an attachment, and its child's properties relative to the parent.
 *
 * The child's evidence is judged relative to the parent's variables: every child column correlated with a parent
 * column is fixed per parent, so the child's keys are reduced by them. The delivered type is the widest sound one,
 * narrowed only by proof: the bare Child where the child is exactly one row per parent, by its relative cardinality,
 * or at most one by it and at least one by a proof that it holds a row at every parent row (coverOf):
 *
 * - its read is witnessed (witnessed): a declared `contained` maps the parent's fields onto the fields the read holds
 *   them at, or the parent's own fact is a row of the read (reflexive);
 * - a reflexive self-match: the child is an aggregate over one scan of the relation the parent's fact was read from,
 *   whose filter the parent's own fact satisfies, so its group is never empty;
 * - a partition: its arms, each a read beside absences at the parent's values, cover the parent (partitionCover).
 *
 * ReadonlyArray<Child> otherwise.
 */
export const delivery = (
	attach: NodeOf<"Attach">,
	reading: KindOver<"Attach", ValueRefs<Props>>,
	env: AttachEnv
): Delivery => {
	const relative = relativeProps(reading.child, attach, env.scratch)
	if (relative.card !== "atMostOne") {
		return { delivered: relative.card === "one" ? "one" : "array", relative }
	}
	const context = coverOf(attach, reading.parent, rowsNode(attach.child), env)
	return context === undefined
		? { delivered: "array", relative }
		: {
				delivered: "one",
				relative: { ...relative, card: "one", context: strongest([relative.context, context]) }
			}
}
