import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	appendNonEmpty,
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import { refuseBreach, refuseNamed } from "#compiler/analysis/theory/build.ts"
import {
	type FamilyStated,
	familyStatement,
	ownSpelling,
	spelledSlots,
	type Spelling
} from "#compiler/analysis/theory/spelling.ts"
import { foldRule } from "#compiler/check/fold.ts"
import { refuse, sameContent } from "#compiler/core/canonical.ts"
import type { FamilyName, RunningValueName } from "#compiler/core/causes.ts"
import { type FamilySubject, familySubjectText, foldBreach } from "#compiler/core/errors.ts"
import {
	identifierOf,
	identity,
	type Identity,
	type LawColumnStatement
} from "#compiler/core/identity.ts"
import type { ColumnIdent, LawId } from "#compiler/core/ids.ts"
import { childLoc, type SourceLoc } from "#compiler/core/loc.ts"
import type { Refused } from "#compiler/core/refusals.ts"
import type { MonoidName } from "#compiler/core/writings.ts"
import {
	type ExprDesc,
	type SideDesc,
	type StatementDesc,
	type TermDesc,
	termText
} from "#compiler/ir/desc.ts"
import type { TypedLiteral } from "#compiler/ir/expr.ts"
import {
	type AxisKind,
	type AxisPair,
	type Family,
	type FamilyFold,
	type FoldCarrier,
	type FoldPlane,
	type MemberShape,
	type PairCarrier,
	orderOf,
	type TreeMembers,
	valuesCarried
} from "#compiler/ir/family.ts"
import {
	columnKey,
	type LawField,
	type NativeColumn,
	type RelationInfo,
	type TheoryRelation
} from "#compiler/ir/law.ts"
import { monoidSpecs } from "#compiler/ir/monoid.ts"
import { compatible } from "#compiler/scalar/compute/types.ts"
import { isNaturalDesc } from "#compiler/scalar/natural.ts"

/**
 * Families and their axes, as the theory resolves them.
 *
 * A family or tree statement resolves to its shape: its owner, count, member, group, index, ‹s› and members, every one
 * a handle the checked schema typed. Each family has three axes, foreign keys every lemma, fold copy and tree law
 * rides: owner (member to owner), predecessor (member to the member one slot before it) and last (owner to its last
 * member). A containment rides an axis when its sides are the axis's ends (`ridesOf`): its relation and selection
 * are the axis's source's and target's, and its terms begin with the axis's key terms, paired in order, a user's
 * pred(i) standing for the generated ‹p›. Its remaining pairs join the axis's carried pairs and its law joins the axis's
 * laws, so a tree, a fold or a merged copy adds no foreign key of its own. It is exact because an axis's target key
 * terms are a key of its target side: a source row meets at most one target row.
 *
 * Every drawn field is named by one family or tree statement, as its index, count, parent, start or end, and every
 * accumulated field by one statement that fills it: a fold, as an accumulator or an end, or one containment riding an
 * axis, as a carried source column. `Namings` holds both counts; the theory refuses a field named by none or two.
 */

/**
 * A family as its statement resolves it, before the containments it carries and the folds over it (ir/family.ts), its
 * owner and member the ordinary relations the checked schema typed.
 */
export interface FamilyShape extends Omit<Family, "axes" | "folds" | "owner" | "member"> {
	readonly owner: RelationInfo
	readonly member: RelationInfo
}

/** A tree's family shape: its members the tree's. */
export type TreeFamilyShape = FamilyShape & { readonly shape: TreeMembers }

/** A family statement as ownership admitted it. */
export type FamilyStatement = Extract<StatementDesc, { readonly kind: "family" }>
/** A tree statement as ownership admitted it. */
export type TreeStatement = Extract<StatementDesc, { readonly kind: "tree" }>
/** A fold statement as ownership admitted it. */
export type FoldStatement = Extract<StatementDesc, { readonly kind: "fold" }>

/** fin(O, n), as a refusal and a display spell a family. */
export const slotsText = (id: FamilyName): string => spelledSlots(id, ownSpelling)

/** A drawn law column of a family at the naming door: ‹s›, or a counted family's ‹i›, by the family's law. */
const drawnColumn = (
	kind: Extract<LawColumnStatement, { readonly owner: string }>["kind"] & ("next" | "index"),
	id: FamilyName,
	family: Identity<"law">
): ColumnIdent =>
	identifierOf(identity.lawColumn({ kind, owner: id.owner, count: id.count, family }))

/**
 * A fold's hidden accumulator at the naming door: the before or after of plane `plane` of the fold whose law is `fold`,
 * by that law's identity, which is no position among the family's folds, so removing another fold renames none of its
 * columns, and by its family's law.
 */
const accumulatorColumn = (
	kind: "before" | "after",
	f: FamilyShape,
	fold: Identity<"law">,
	plane: 0 | 1
): ColumnIdent =>
	identifierOf(
		identity.lawColumn({
			kind,
			owner: f.id.owner,
			count: f.id.count,
			family: f.law,
			fold,
			plane
		})
	)

/** What a family's or tree's law states of it (spelling.ts FamilyStated): its member's terms are its group's member
 * fields, then its index where the index is a field. */
export const familyStated = (
	f: Pick<Family, "id" | "member" | "group" | "shape">
): FamilyStated => ({
	id: f.id,
	member: f.member.name,
	terms: [
		...f.group.map((p) => p.member),
		...(f.shape.index.kind === "field" ? [f.shape.index.field] : [])
	],
	kind: f.shape.kind
})

/** A family's or tree's law, as the theory names the law (theory.ts lawIdentityOf). */
const familyLaw = (stated: FamilyStated): Identity<"law"> =>
	identity.law(familyStatement(stated, ownSpelling))

/** The ordinary relation `name`: a family's owner and member are stored relations a ChangeSet writes. */
const ordinary = (
	relations: ReadonlyMap<string, TheoryRelation>,
	name: string,
	role: string,
	loc: SourceLoc
): RelationInfo => {
	const r = relations.get(name)
	if (r?.kind !== "relation") {
		return refuse(
			"MalformedDescription",
			loc,
			`a family's ${role} is an ordinary relation of the schema; ${name} is ${r === undefined ? "none" : "a closed relation"}`
		)
	}
	return r
}

/** The field `name` of `r`, refused as a malformed description where `r` has none. */
export const relationField = (r: TheoryRelation, name: string, loc: SourceLoc): LawField =>
	r.fields.find((f) => f.name === name) ??
	refuse("MalformedDescription", loc, `a field ${r.name}.${name}`)

/** The field a side's term reads, refused when it is a pred term: a family's sides name fields. */
const fieldTerm = (r: TheoryRelation, t: TermDesc, what: string, loc: SourceLoc): LawField =>
	t.kind === "field"
		? relationField(r, t.field, loc)
		: refuse("MalformedDescription", loc, `${what} names fields; ${termText(t)} is a pred term`)

/** The drawn field `f`, refused when it is written otherwise: what a family draws, the caller never writes. */
const drawnField = (r: TheoryRelation, f: LawField, role: string, loc: SourceLoc): LawField =>
	f.writing.kind === "drawn"
		? f
		: refuse(
				"MalformedDescription",
				loc,
				`a family's ${role} is a drawn field grizzle draws; ${r.name}.${f.name} is written by ${f.writing.kind}`
			)

/**
 * An ordered family's index, refused unless it is of its count's identity (scalar/compute/types.ts compatible), a rule
 * the types name too: the family's law pairs them, its last member's index its owner's pred(n), and draws them as one
 * count from 0, so a domain over an integer counts and indexes alike, its CHECK bounding both.
 */
const indexOfCount = (index: LawField, count: LawField, loc: SourceLoc): LawField =>
	compatible(index.type, count.type)
		? index
		: refuseNamed(loc, "an ordered family's index is of its count's type")

/**
 * Each member group field with the owner key field it pairs with, in key order: the member side's first terms. The
 * group key is how a member names its owner: a projection of the member's caller fields, one per owner
 * key field; a field grizzle draws or accumulates names no owner a caller chose. Each is of its key field's identity,
 * which the field classes hold (laws.ts Normalizer.familyPairings), refusing another at the family's statement.
 *
 * Over an owner's key generation (ir/law.ts FieldWriting keyGenerated) the group field holds the owner's digest in one
 * of two forms: a caller field, a plain copy of the owner's key as it is stored; or the member's own key generation
 * (`sameGeneration`), the member stating its reads itself. A nesting fills either from its owner, and the member's key's
 * CHECK proves a generation over its own reads, so rows equal at those reads hold one digest wherever they stand.
 */
const groupOf = (
	owner: RelationInfo,
	member: RelationInfo,
	terms: ReadonlyArray<TermDesc>,
	loc: SourceLoc,
	side: Refused
): FamilyShape["group"] =>
	mapNonEmpty(owner.primary.fields, (key, j) => {
		const t = terms[j]
		if (t === undefined) {
			return refuseNamed(loc, side)
		}
		const g = fieldTerm(member, t, "a family's group", loc)
		if (g.writing.kind === "keyGenerated" && !sameGeneration(g, key)) {
			return refuse(
				"MalformedDescription",
				loc,
				`a family's group field generated by its member is the owner's key generation over the member's own reads of the same names; ${member.name}.${g.name} is generated otherwise than ${owner.name}.${key.name}`
			)
		}
		if (g.writing.kind !== "caller" && g.writing.kind !== "keyGenerated") {
			return refuse(
				"MalformedDescription",
				loc,
				`a family's group key is caller fields of its member, which name its owner; ${member.name}.${g.name} is written by ${g.writing.kind}`
			)
		}
		return { member: g, owner: key }
	})

/**
 * Whether a member's key generation `member` is its owner's key generation `owner`: both key generations, one
 * expression over fields of the same names, source locations aside, so rows equal at those fields hold one digest.
 */
const sameGeneration = (member: LawField, owner: LawField): boolean =>
	member.writing.kind === "keyGenerated" &&
	owner.writing.kind === "keyGenerated" &&
	sameContent(member.writing.desc, owner.writing.desc)

/**
 * A family's member side reads every fact: its members are every fact of its relation, or a tree's every row but its
 * root. A selection breaks `rule`: a family's member side, or a tree's own shape.
 */
const everyMember = (side: SideDesc, loc: SourceLoc, rule: Refused): void => {
	if (side.selection.conjuncts.length > 0) {
		refuseNamed(loc, rule)
	}
}

/**
 * What each family statement refuses its member side for, a rule the types name too: a tree's shape, an ordered
 * family's side of its owner's key then its drawn index, or a counted family's of its owner's key.
 */
export const familySides: { readonly [K in MemberShape["kind"]]: Refused } = {
	ordered: "an ordered family's side is its owner's key, then its drawn index",
	counted: "a counted family's side is its owner's key",
	tree: "a tree is a family of T over itself, on(T, parent, at), keyed by its root fields then start, with drawn parent, start and end"
}

/** The shape of `ordered(on(F, g…, i), fin(O, n))` or `counted(on(F, g…), fin(O, n))`. */
export const familyShape = (
	s: FamilyStatement,
	relations: ReadonlyMap<string, TheoryRelation>
): FamilyShape => {
	const loc = s.loc
	everyMember(
		s.member,
		loc,
		"a family's member side is a relation, never a selection: its members are every fact of the relation"
	)
	const id: FamilyName = { owner: s.slots.owner, count: s.slots.count }
	const owner = ordinary(relations, s.slots.owner, "owner", loc)
	const member = ordinary(relations, s.member.relation, "member", loc)
	const count = drawnField(owner, relationField(owner, s.slots.count, loc), "count", loc)
	const width = owner.primary.fields.length + (s.order === "ordered" ? 1 : 0)
	const side = familySides[s.order]
	if (s.member.terms.length !== width) {
		return refuseNamed(loc, side)
	}
	const group = groupOf(owner, member, s.member.terms, loc, side)
	const last = s.member.terms[width - 1]
	const indexField =
		s.order === "ordered" && last !== undefined
			? indexOfCount(
					drawnField(
						member,
						fieldTerm(member, last, "an ordered family's index", loc),
						"index",
						loc
					),
					count,
					loc
				)
			: undefined
	if (indexField === undefined && !isNaturalDesc(count.desc)) {
		return refuseNamed(loc, "a counted family's count is a drawn natural, as its hidden index is")
	}
	const law = familyLaw({
		id,
		member: member.name,
		terms: [...group.map((p) => p.member), ...(indexField === undefined ? [] : [indexField])],
		kind: indexField === undefined ? "counted" : "ordered"
	})
	const shape = Object.freeze<MemberShape>(
		indexField === undefined
			? { kind: "counted", index: { kind: "law", column: drawnColumn("index", id, law) } }
			: { kind: "ordered", index: { kind: "field", field: indexField } }
	)
	return Object.freeze({
		id,
		law,
		owner,
		count,
		member,
		group,
		shape,
		next: drawnColumn("next", id, law)
	})
}

/**
 * The shape of `tree(on(T, "parent", "at"), fin(T, n), { root: [r…] })`: the ordered family of T over itself whose
 * group is its root fields r…, then its drawn `parent`, paired with T's primary key, r… then its drawn `start`, so each
 * member names its parent in its own tree; whose members are every row but each root, with T's drawn `start` and `end`.
 */
export const treeShape = (
	s: TreeStatement,
	relations: ReadonlyMap<string, TheoryRelation>
): TreeFamilyShape => {
	const loc = s.loc
	everyMember(s.member, loc, familySides.tree)
	const t = ordinary(relations, s.member.relation, "member", loc)
	const [parentTerm, atTerm, ...extra] = s.member.terms
	if (s.slots.owner !== t.name || atTerm === undefined || extra.length > 0) {
		return refuseNamed(loc, familySides.tree)
	}
	/**
	 * A field grizzle draws for the tree, its parent, its index, its count or its interval, a drawn natural, refused as
	 * the tree's shape where it is none, as the types refuse it (types/schema/statements.ts SelfFamily): a tree's interval
	 * is natural's arithmetic, which its parent, index and count pair with.
	 */
	const drawnOfTree = (f: LawField | undefined): LawField =>
		f?.writing.kind === "drawn" && isNaturalDesc(f.desc) ? f : refuseNamed(loc, familySides.tree)
	/** A tree's interval field by its name, drawn by its one depth-first walk. */
	const interval = (name: "start" | "end"): LawField =>
		drawnOfTree(t.fields.find((g) => g.name === name))
	const start = interval("start")
	/** A root field is a caller field, or a key generation of the relation, the root's generated over the reads its
	 * caller states and every member's its parent's, its key's CHECK proving it the member's own reads' generation. */
	const root = mapNonEmpty(s.root, (name) => {
		const f = relationField(t, name, loc)
		return f.writing.kind === "caller" || f.writing.kind === "keyGenerated"
			? f
			: refuseNamed(loc, "a tree's root fields are distinct caller fields of its relation")
	})
	const key = [...root, start]
	if (
		t.primary.fields.length !== key.length ||
		!t.primary.fields.every((k, j) => k.name === key[j]?.name)
	) {
		return refuseNamed(loc, familySides.tree)
	}
	const parent = drawnOfTree(fieldTerm(t, parentTerm, "a tree's side", loc))
	const at = drawnOfTree(fieldTerm(t, atTerm, "a tree's side", loc))
	const id: FamilyName = { owner: t.name, count: s.slots.count }
	const count = drawnOfTree(drawnField(t, relationField(t, s.slots.count, loc), "count", loc))
	const group: TreeFamilyShape["group"] = appendNonEmpty(
		mapNonEmpty(root, (r) => ({ member: r, owner: r })),
		{ member: parent, owner: start }
	)
	const law = familyLaw({
		id,
		member: t.name,
		terms: [...group.map((p) => p.member), at],
		kind: "tree"
	})
	return Object.freeze({
		id,
		law,
		owner: t,
		count,
		member: t,
		group,
		shape: Object.freeze<TreeMembers>({
			kind: "tree",
			index: { kind: "field", field: at },
			root,
			parent,
			start,
			end: interval("end")
		}),
		next: drawnColumn("next", id, law)
	})
}

/** Whether a family's shape is a tree's. */
export const isTree = (f: FamilyShape): f is TreeFamilyShape => f.shape.kind === "tree"

/**
 * The predicate that selects a family's members: none for every fact, `start > 0` for a tree's every row but its root
 * (φ₀). A lemma and an axis read their member sides through it.
 */
export const membersSelection = (f: FamilyShape): ReadonlyArray<ExprDesc> =>
	f.shape.kind === "tree"
		? [
				{
					kind: "compare",
					op: "gt",
					left: { kind: "field", field: f.shape.start.name },
					right: { kind: "literal", value: 0n }
				}
			]
		: []

/** Whether a description literal is zero. */
const isZero = (e: ExprDesc): boolean => e.kind === "literal" && (e.value === 0n || e.value === 0)

/**
 * The rows of its relation an axis's end is: every fact, or a tree's every row but its roots, by the name of the tree's
 * start, whose value is 0 exactly at a root.
 */
type EndRows = { readonly kind: "every" } | { readonly kind: "nonRoots"; readonly start: string }

const everyRow: EndRows = { kind: "every" }

/** The rows a family's members are (EndRows): every fact of its member, or a tree's every row but its roots. */
const memberRows = (f: FamilyShape): EndRows =>
	f.shape.kind === "tree" ? { kind: "nonRoots", start: f.shape.start.name } : everyRow

/**
 * Whether a selection's conjuncts select exactly an end's rows: none for every fact; for a tree's non-roots, one
 * conjunct that is start above zero, spelled `start > 0`, `0 < start` or, since start is natural, `start <> 0`.
 */
const selectsRows = (rows: EndRows, conjuncts: ReadonlyArray<ExprDesc>): boolean => {
	if (rows.kind === "every") {
		return conjuncts.length === 0
	}
	const start = rows.start
	const [only, ...more] = conjuncts
	if (only?.kind !== "compare" || more.length > 0) {
		return false
	}
	const isStart = (e: ExprDesc): boolean => e.kind === "field" && e.field === start
	switch (only.op) {
		case "gt":
			return isStart(only.left) && isZero(only.right)
		case "lt":
			return isZero(only.left) && isStart(only.right)
		case "ne":
			return (
				(isStart(only.left) && isZero(only.right)) || (isZero(only.left) && isStart(only.right))
			)
		case "eq":
		case "ge":
		case "le":
			return false
	}
}

/** One end of an axis as a containment's side matches it: its relation, the rows of it the end is, its key terms. */
interface AxisEnd {
	readonly relation: string
	/** The family's members, or every fact of the owner. */
	readonly rows: EndRows
	readonly key: NonEmptyReadonlyArray<TermDesc>
}

/** An axis's two ends. */
export interface AxisShape {
	readonly axis: AxisKind
	readonly source: AxisEnd
	readonly target: AxisEnd
}

/** A field as a field term. */
export const fieldTermOf = (f: LawField): TermDesc => ({ kind: "field", field: f.name })

/**
 * A family's axes as a containment rides them: owner F(g…) → O(k…) always; predecessor F(g…, pred(i)) → F(g…, i) and
 * last O(k…, pred(n)) → F(g…, i) when the index is a field, which a user's side can name. A counted family's hidden
 * index is in no heading, so only its owner axis is ridden by a statement.
 */
const axisShapes = (f: FamilyShape): ReadonlyArray<AxisShape> => {
	const group = mapNonEmpty(f.group, (p) => fieldTermOf(p.member))
	const keys = mapNonEmpty(f.group, (p) => fieldTermOf(p.owner))
	const members = memberRows(f)
	const owner: AxisShape = {
		axis: "owner",
		source: { relation: f.member.name, rows: members, key: group },
		target: { relation: f.owner.name, rows: everyRow, key: keys }
	}
	if (f.shape.kind === "counted") {
		return [owner]
	}
	const i = f.shape.index.field.name
	return [
		owner,
		{
			axis: "predecessor",
			source: {
				relation: f.member.name,
				rows: members,
				key: appendNonEmpty(group, { kind: "pred", field: i })
			},
			target: {
				relation: f.member.name,
				rows: members,
				key: appendNonEmpty(group, { kind: "field", field: i })
			}
		},
		{
			axis: "last",
			source: {
				relation: f.owner.name,
				rows: everyRow,
				key: appendNonEmpty(keys, { kind: "pred", field: f.count.name })
			},
			target: {
				relation: f.member.name,
				rows: members,
				key: appendNonEmpty(group, { kind: "field", field: i })
			}
		}
	]
}

/** An end of an axis as `spell` names what it reads: its relation, its key terms' fields and a tree's start. */
const spelledEnd = (end: AxisEnd, spell: Pick<Spelling, "relation" | "field">): AxisEnd => ({
	relation: spell.relation(end.relation),
	rows:
		end.rows.kind === "every"
			? everyRow
			: { kind: "nonRoots", start: spell.field(end.relation, end.rows.start) },
	key: mapNonEmpty(end.key, (t) => ({ kind: t.kind, field: spell.field(end.relation, t.field) }))
})

/**
 * The axis `axis` of `f` as a containment rides it (`axisShapes`), every name it reads as `spell` spells it: as the
 * previous snapshot names them, a draft reads which of the laws it records rode that axis (deploy/diff/declared.ts). None
 * for an axis the family has not: a counted family's predecessor and last, which no statement rides.
 */
export const spelledAxis = (
	f: FamilyShape,
	axis: AxisKind,
	spell: Pick<Spelling, "relation" | "field">
): AxisShape | undefined => {
	const a = axisShapes(f).find((s) => s.axis === axis)
	return a === undefined
		? undefined
		: { axis, source: spelledEnd(a.source, spell), target: spelledEnd(a.target, spell) }
}

/** A side as a containment states it, for the riding rule: its relation and its selection's predicates. */
export interface RidingSide {
	readonly relation: string
	readonly selection: { readonly conjuncts: ReadonlyArray<{ readonly predicate: ExprDesc }> }
}

/** A containment's pair as the riding rule reads it: each term with its field's handle. */
export interface RidingPair {
	readonly from: TermDesc & { readonly column: LawField }
	readonly to: TermDesc & { readonly column: LawField }
}

/** The axis a containment rides, with the pairs it carries beyond the axis's key. */
export interface Ride {
	readonly family: FamilyName
	readonly axis: AxisKind
	/** The pairs after the key, every one a field term on both sides: the columns it adds to the axis. */
	readonly carried: ReadonlyArray<RidingPair>
}

const sameTerm = (a: TermDesc, b: TermDesc): boolean => a.kind === b.kind && a.field === b.field

/** Whether a side, its relation and its selection's predicates, is one end of an axis: its relation, and its selection
 * the end's rows. */
const atEnd = (
	end: AxisEnd,
	side: { readonly relation: string; readonly predicates: ReadonlyArray<ExprDesc> }
): boolean => side.relation === end.relation && selectsRows(end.rows, side.predicates)

/**
 * The pairs a containment carries along the axis `a` when it rides it, and none when it does not: its source is the
 * axis's source and its target the axis's target, each side by its relation and its selection's predicates, the axis's
 * key terms begin its pairs in order, and every pair after them, each one it carries, is of two fields.
 */
export const carriedOn = <P extends { readonly from: TermDesc; readonly to: TermDesc }>(
	a: AxisShape,
	from: { readonly relation: string; readonly predicates: ReadonlyArray<ExprDesc> },
	to: { readonly relation: string; readonly predicates: ReadonlyArray<ExprDesc> },
	pairs: ReadonlyArray<P>
): ReadonlyArray<P> | undefined => {
	const width = a.source.key.length
	const carried = pairs.slice(width)
	return atEnd(a.source, from) &&
		atEnd(a.target, to) &&
		pairs.length >= width &&
		a.source.key.every((t, j) => {
			const p = pairs[j]
			const target = a.target.key[j]
			return (
				p !== undefined && target !== undefined && sameTerm(p.from, t) && sameTerm(p.to, target)
			)
		}) &&
		carried.every((p) => p.from.kind === "field" && p.to.kind === "field")
		? carried
		: undefined
}

/** A side as the riding rule reads it: its relation and its selection's predicates. */
const ridingEnd = (
	side: RidingSide
): { readonly relation: string; readonly predicates: ReadonlyArray<ExprDesc> } => ({
	relation: side.relation,
	predicates: side.selection.conjuncts.map((c) => c.predicate)
})

/** A family as a containment tries to ride it (`ridesOf`): its shape, and its axes as a containment rides them
 * (`axisShapes`), made once for every containment that tries it. */
export interface RiddenFamily {
	readonly shape: FamilyShape
	readonly ridden: ReadonlyArray<AxisShape>
}

/** `shape` as a containment tries to ride it (`RiddenFamily`). */
export const riddenFamily = (shape: FamilyShape): RiddenFamily => ({
	shape,
	ridden: axisShapes(shape)
})

/**
 * The axis a containment rides, or undefined when it rides none and keeps its own native: the first family, in
 * the order the families were stated, and its first axis, whose source is the containment's left side and whose target
 * its right, whose key terms begin the containment's pairs in order, and after which every pair is of two fields. Every
 * axis that admits it is exact, so the first is chosen for determinism.
 */
export const ridesOf = (
	families: Iterable<RiddenFamily>,
	from: RidingSide,
	to: RidingSide,
	pairs: NonEmptyReadonlyArray<RidingPair>
): Ride | undefined => {
	const source = ridingEnd(from)
	const target = ridingEnd(to)
	for (const { shape: f, ridden } of families) {
		for (const a of ridden) {
			const carried = carriedOn(a, source, target, pairs)
			if (carried !== undefined) {
				return { family: f.id, axis: a.axis, carried }
			}
		}
	}
	return undefined
}

/**
 * Where an axis's base is, for the copies it carries: the member's index at 0 on the predecessor axis, the owner's
 * count at 0 on the last, a tree's root, start 0, on its owner axis; a non-tree's owner axis has none, since every
 * member has an owner.
 */
export interface AxisBase {
	/** The relation the base rows are rows of: the axis's source. */
	readonly relation: RelationInfo
	/** The natural field that is 0 exactly at the base. */
	readonly at: LawField
}

export const axisBase = (f: FamilyShape, axis: AxisKind): AxisBase | undefined => {
	switch (axis) {
		case "predecessor":
			return f.shape.index.kind === "field"
				? { relation: f.member, at: f.shape.index.field }
				: undefined
		case "last":
			return { relation: f.owner, at: f.count }
		case "owner":
			return f.shape.kind === "tree" ? { relation: f.member, at: f.shape.start } : undefined
	}
}

/** One plane of a fold before lowering: its accumulators, each a `C`, its end and its identity (ir/family.ts FoldPlane). */
interface PlaneEntry<C> {
	readonly before: C
	readonly after: C
	readonly end: LawField
	readonly identity: TypedLiteral
}

/**
 * A fold's accumulators on each of its planes: `named`, the (before, after) fields its step side names, over its
 * sequence's index field, which their copies along the predecessor axis read, each plane with what its axes carry of
 * them (FoldCarrier); or `hidden`, the drawn law columns its law names, as a fold over a counted family's always are
 * (check/fold.ts foldRule), which its axes carry themselves.
 */
export type FoldAccumulators =
	| {
			readonly kind: "named"
			readonly index: LawField
			readonly planes: NonEmptyReadonlyArray<
				PlaneEntry<LawField> & { readonly carrier: FoldCarrier }
			>
	  }
	| { readonly kind: "hidden"; readonly planes: NonEmptyReadonlyArray<PlaneEntry<ColumnIdent>> }

/** A fold's planes as the family IR holds them, each accumulator a native column (ir/family.ts FoldPlane). */
export const foldPlanes = (a: FoldAccumulators): NonEmptyReadonlyArray<FoldPlane> => {
	switch (a.kind) {
		case "named":
			return mapNonEmpty(a.planes, (p) => ({
				before: { kind: "field", field: p.before },
				after: { kind: "field", field: p.after },
				end: p.end,
				identity: p.identity,
				carrier: p.carrier
			}))
		case "hidden":
			return mapNonEmpty(a.planes, (p) => ({
				before: { kind: "law", column: p.before },
				after: { kind: "law", column: p.after },
				end: p.end,
				identity: p.identity,
				carrier: valuesCarried
			}))
	}
}

/** A fold of a family before its selection is lowered (ir/family.ts FamilyFold). */
export interface FoldEntry {
	readonly law: Identity<"law">
	readonly monoid: MonoidName
	/** The step side's conjuncts over the member's row, which the theory lowers into its DAG. */
	readonly where: ReadonlyArray<ExprDesc>
	readonly step: FamilyFold["step"]
	readonly accumulators: FoldAccumulators
	/** The accumulated fields the fold names, each with its relation: each before and after the step side names, and
	 * each end. */
	readonly named: ReadonlyArray<{ readonly relation: RelationInfo; readonly field: LawField }>
	/** The fold statement's location: where its selection's refusals point. */
	readonly loc: SourceLoc
}

/**
 * One family as the theory builds it: its shape, its law, the pairs each axis carries and the folds over it, filled as
 * the statements are normalized and frozen into a Family once every one is.
 */
export class FamilyEntry implements RiddenFamily {
	readonly shape: FamilyShape
	/** The family or tree statement's location: where a pairing its group makes is refused. */
	readonly loc: SourceLoc
	/** Its axes as a containment rides them (`axisShapes`), made once with the entry for every containment that tries
	 * them (`ridesOf`). */
	readonly ridden: ReadonlyArray<AxisShape>
	readonly #axes: {
		readonly [A in AxisKind]: Map<
			string,
			{
				from: NativeColumn
				to: NativeColumn
				rank: PairRank
				laws: Array<LawId>
				carrier: PairCarrier
			}
		>
	} = {
		owner: new Map(),
		predecessor: new Map(),
		last: new Map()
	}
	readonly #folds: Array<FoldEntry> = []

	constructor(shape: FamilyShape, loc: SourceLoc) {
		this.shape = shape
		this.loc = loc
		this.ridden = axisShapes(shape)
	}

	/** The folds over the family, by their position: a fold's number. */
	get folds(): ReadonlyArray<FoldEntry> {
		return this.#folds
	}

	/** Carries `from` → `to` on `axis` for `law`, at its place `rank` among the axis's pairs (PairRank): a pair two laws
	 * state is one pair stating both, at the place the first gave it. */
	carry(axis: AxisKind, from: NativeColumn, to: NativeColumn, rank: PairRank, law: LawId): void {
		const key = `${columnKey(from)}\u0001${columnKey(to)}`
		const pairs = this.#axes[axis]
		const carrier = rankCarrier(rank)
		const known = pairs.getOrInsertComputed(key, () => ({ from, to, rank, laws: [], carrier }))
		if (!known.laws.includes(law)) {
			known.laws.push(law)
		}
		if (carrier === "former") {
			known.carrier = carrier
		}
	}

	/** Adds a fold, kept as the law `law`, with its copies on the predecessor and last axes. Its number is its position. */
	fold(entry: FoldEntry, law: LawId): void {
		this.#folds.push(entry)
		for (const [plane, p] of foldPlanes(entry.accumulators).entries()) {
			const rank = foldRank(p.end, plane)
			this.carry("predecessor", p.before, p.after, rank, law)
			this.carry("last", { kind: "field", field: p.end }, p.after, rank, law)
		}
	}

	/** The pairs each axis carries, in the order of their ranks (PairRank). */
	axes(): Family["axes"] {
		const frozen = (axis: AxisKind): ReadonlyArray<AxisPair> =>
			Object.freeze(
				[...this.#axes[axis].values()].toSorted(byRank).map((p): AxisPair => {
					const [first, ...rest] = p.laws
					if (first === undefined) {
						defect("an axis pair states at least one law")
					}
					const laws: NonEmptyReadonlyArray<LawId> = Object.freeze([first, ...rest])
					return Object.freeze({ from: p.from, to: p.to, laws, carrier: p.carrier })
				})
			)
		return Object.freeze({
			owner: frozen("owner"),
			predecessor: frozen("predecessor"),
			last: frozen("last")
		})
	}
}

/**
 * A pair's place among its axis's pairs, which orders the columns of the axis's key and foreign key: its family's or
 * tree's own pairs first, in their fixed order; then each fold's, by its plane's end field's place in its relation's
 * declaration and the plane; then each pair a riding containment carries, by its target field's place and its source
 * field's. Each reads its target the same way on every axis, so two axes carrying one set of target columns reference
 * one UNIQUE; and a place reads no name, so a declared rename of a relation, a field or a handle keeps every axis's
 * columns in their order, and the migration renames its key and foreign key rather than building them again.
 */
export type PairRank = readonly [0 | 1 | 2, number, number]

/** The rank of a family's or tree's own `k`th pair on its axis. */
export const formerRank = (k: number): PairRank => [0, k, 0]

/** The rank of a fold's pair of plane `plane`, whose end is `end`. */
const foldRank = (end: LawField, plane: number): PairRank => [1, end.position, plane]

/** Whose pair a pair of rank `rank` is (PairCarrier): a former's or a fold's, or a riding containment's copy. */
const rankCarrier = (rank: PairRank): PairCarrier => (rank[0] === 2 ? "copy" : "former")

/** The rank of the pair a riding containment carries from `from` to `to`. */
export const carriedRank = (from: LawField, to: LawField): PairRank => [
	2,
	to.position,
	from.position
]

const byRank = (a: { readonly rank: PairRank }, b: { readonly rank: PairRank }): number =>
	a.rank[0] - b.rank[0] || a.rank[1] - b.rank[1] || a.rank[2] - b.rank[2]

/** The step side's terms after the group: the step value, then the accumulator pairs. */
const afterGroup = (f: FamilyShape, step: SideDesc, loc: SourceLoc): ReadonlyArray<TermDesc> => {
	if (step.relation !== f.member.name) {
		return refuse(
			"MalformedDescription",
			loc,
			`a fold's step side is over its family's member ${f.member.name}; it is over ${step.relation}`
		)
	}
	for (const [j, p] of f.group.entries()) {
		const t = step.terms[j]
		if (t?.kind !== "field" || t.field !== p.member.name) {
			return refuse(
				"MalformedDescription",
				loc,
				`a fold's step side begins with its family's group, ${f.group.map((g) => g.member.name).join(", ")}`
			)
		}
	}
	return step.terms.slice(f.group.length)
}

/** The end side's fields after the owner's key: one per plane. */
const endFields = (f: FamilyShape, end: SideDesc, loc: SourceLoc): ReadonlyArray<LawField> => {
	if (end.relation !== f.owner.name || end.selection.conjuncts.length > 0) {
		return refuse(
			"MalformedDescription",
			loc,
			`a fold's end side is every fact of its family's owner ${f.owner.name}`
		)
	}
	for (const [j, p] of f.group.entries()) {
		const t = end.terms[j]
		if (t?.kind !== "field" || t.field !== p.owner.name) {
			return refuse(
				"MalformedDescription",
				loc,
				`a fold's end side begins with its owner's key, ${f.group.map((g) => g.owner.name).join(", ")}`
			)
		}
	}
	return end.terms.slice(f.group.length).map((t) => fieldTerm(f.owner, t, "a fold's end side", loc))
}

/**
 * A running value a fold's side names: the field itself, or, where the side names a generated field
 * `Crypto.sha256(row.v)` of the same row, the field v it digests, which the family's axes carry by that digest
 * (ir/family.ts FoldCarrier). Only a digest of the field alone stands for it: a digest is equal exactly where its text
 * is, short of a SHA-256 collision, and no other generation is.
 */
type RunningValue =
	| { readonly kind: "value"; readonly field: LawField }
	| { readonly kind: "digest"; readonly field: LawField; readonly digest: LawField }

/** The running value `named`, a field of `r` a fold's side names (RunningValue). */
const runningValue = (r: RelationInfo, named: LawField, loc: SourceLoc): RunningValue => {
	const text = [...r.digests].find(([, digest]) => digest === named.name)?.[0]
	return text === undefined
		? { kind: "value", field: named }
		: { kind: "digest", field: relationField(r, text, loc), digest: named }
}

/**
 * What a named plane's axes carry, from the running values its sides name: the values where each of its before, after
 * and end names its value, their digests where each names its digest, and refused where they are named unalike, since
 * each axis pairs a member's before or the owner's end with an after, a digest only with a digest.
 */
const carrierOf = (
	before: RunningValue,
	after: RunningValue,
	end: RunningValue,
	f: FamilyShape,
	loc: SourceLoc
): FoldCarrier => {
	if (before.kind === "digest" && after.kind === "digest" && end.kind === "digest") {
		return Object.freeze({
			kind: "digests",
			before: before.digest,
			after: after.digest,
			end: end.digest
		})
	}
	if (before.kind === "value" && after.kind === "value" && end.kind === "value") {
		return valuesCarried
	}
	const named = (v: RunningValue, r: RelationInfo): RunningValueName =>
		v.kind === "digest"
			? { kind: "digest", relation: r.name, field: v.field.name, digest: v.digest.name }
			: { kind: "value", relation: r.name, field: v.field.name }
	return refuseBreach(
		loc,
		foldBreach({
			kind: "unalike",
			before: named(before, f.member),
			after: named(after, f.member),
			end: named(end, f.owner)
		})
	)
}

/**
 * A fold statement over its family, resolved as the fold whose law is `law`: its step value, its accumulator pairs (the
 * fields the step side names, or hidden drawn law columns named by its law), its ends and each plane's identity. The
 * fold's typing is check/fold.ts foldRule's, refused here at the fold's statement: the step value, a commutative
 * monoid over a counted family, whose order is hidden, no accumulator pair over a counted family, the pair
 * and end counts, the accumulators' types and writings and their starts at the identity. A fold steps over its
 * family's member rows, each distinct by the member's primary key and by its (group, index) slot, never over a
 * projection of its step side, which names what each member contributes and not the set it ranges over: two members
 * of one step value are two steps.
 */
export const foldEntry = (s: FoldStatement, f: FamilyShape, law: Identity<"law">): FoldEntry => {
	const loc = s.loc
	const monoid = monoidSpecs[s.monoid]
	const rest = afterGroup(f, s.step, loc)
	const valueTerm = monoid.step === "value" ? rest[0] : undefined
	const accumulatorTerms = monoid.step === "value" ? rest.slice(1) : rest
	const x =
		valueTerm === undefined ? undefined : fieldTerm(f.member, valueTerm, "a fold's step side", loc)
	const running = accumulatorTerms.map((t) =>
		runningValue(f.member, fieldTerm(f.member, t, "a fold's step side", loc), loc)
	)
	const named = running.map((v) => v.field)
	const runningPairs = running.flatMap((before, j) => {
		if (j % 2 === 1) {
			return []
		}
		const after = running[j + 1]
		return after === undefined ? [] : [{ before, after }]
	})
	const pairs = runningPairs.map((p) => ({ before: p.before.field, after: p.after.field }))
	if (named.length % 2 === 1) {
		return refuse(
			"MalformedDescription",
			loc,
			`a fold's step side names its accumulators in (before, after) pairs; it names ${named.length}`
		)
	}
	const runningEnds = endFields(f, s.end, loc).map((e) => runningValue(f.owner, e, loc))
	const ends = runningEnds.map((e) => e.field)
	const admitted = foldRule(monoid, {
		order: orderOf(f),
		step: x,
		pairs,
		ends
	})
	if (!admitted.ok) {
		return refuseBreach(loc, admitted.error)
	}
	const identities = admitted.value
	const endAt = (p: number): LawField =>
		defined(ends[p], "foldRule admits a fold of one end per plane")
	const accumulators = ((): FoldAccumulators => {
		if (!isNonEmpty(pairs)) {
			if (runningEnds.some((e) => e.kind === "digest")) {
				defect(
					"foldRule admits a plane of a digest's value, a text or bytea, only with its (before, after) pair named"
				)
			}
			return {
				kind: "hidden",
				planes: mapNonEmpty(identities, (start, p) => {
					const plane: 0 | 1 = p === 0 ? 0 : 1
					return {
						before: accumulatorColumn("before", f, law, plane),
						after: accumulatorColumn("after", f, law, plane),
						end: endAt(p),
						identity: start
					}
				})
			}
		}
		if (f.shape.kind === "counted") {
			defect("foldRule admits no accumulator pair over a counted family")
		}
		return {
			kind: "named",
			index: f.shape.index.field,
			planes: mapNonEmpty(identities, (start, p) => {
				const pair = defined(
					runningPairs[p],
					"foldRule admits no accumulator or one pair per plane"
				)
				const end = defined(runningEnds[p], "foldRule admits a fold of one end per plane")
				return {
					before: pair.before.field,
					after: pair.after.field,
					end: end.field,
					identity: start,
					carrier: carrierOf(pair.before, pair.after, end, f, loc)
				}
			})
		}
	})()
	const step: FamilyFold["step"] = x === undefined ? { kind: "one" } : { kind: "value", field: x }
	return Object.freeze({
		law,
		monoid: s.monoid,
		where: s.step.selection.conjuncts,
		step,
		accumulators,
		named: [
			...named.map((field) => ({ relation: f.member, field })),
			...ends.map((field) => ({ relation: f.owner, field }))
		],
		loc
	})
}

/** Who names a drawn or accumulated field: a statement, spelled as a refusal names it. */
interface Naming {
	readonly field: LawField
	readonly relation: RelationInfo
	readonly by: Array<string>
}

/**
 * Who names each drawn and accumulated field: a family or tree statement each drawn field, and a fold or a riding
 * containment each accumulated one. `refuseMisnamed` refuses the first field, in relation and field order, named by
 * none or by two.
 */
export class Namings {
	readonly #names = new Map<string, Naming>()
	/** Containments that carry an accumulated field but ride no axis: what a field named by none is told. */
	readonly #unridden = new Map<string, string>()

	/** `by` names `field` of `relation`. */
	name(relation: RelationInfo, field: LawField, by: string): void {
		const key = `${relation.name}\u0000${field.name}`
		this.#names.getOrInsertComputed(key, () => ({ field, relation, by: [] })).by.push(by)
	}

	/** The containment `by` reads the accumulated `field` as a source column but rides no axis, so it fills nothing. */
	unridden(relation: string, field: string, by: string): void {
		const key = `${relation}\u0000${field}`
		this.#unridden.getOrInsert(key, by)
	}

	/** Refuses a drawn or accumulated field of `relations` that no statement names, or that two do. */
	refuseMisnamed(relations: Iterable<TheoryRelation>): void {
		for (const r of relations) {
			if (r.kind !== "relation") {
				continue
			}
			for (const f of r.fields) {
				const w = f.writing.kind
				if (w !== "drawn" && w !== "accumulated") {
					continue
				}
				const key = `${r.name}\u0000${f.name}`
				const by = this.#names.get(key)?.by ?? []
				const at = childLoc(r.loc, "fields", f.name)
				const [first, second] = by
				if (first === undefined) {
					const unridden = this.#unridden.get(key)
					refuse(
						"MalformedDescription",
						at,
						w === "drawn"
							? `a drawn field named by one family or tree, as its index, count, parent, start or end; ${r.name}.${f.name} is named by none`
							: unridden === undefined
								? `an accumulated field filled by one fold or one containment along a family axis; ${r.name}.${f.name} is filled by none`
								: `an accumulated field carried along a family axis; ${unridden} carries ${r.name}.${f.name} but rides no axis: its sides begin with no family axis's key`
					)
				}
				if (second !== undefined) {
					refuse(
						"MalformedDescription",
						at,
						w === "drawn"
							? `a drawn field named by one family or tree; ${r.name}.${f.name} is named by ${first} and ${second}`
							: `an accumulated field filled by one statement; ${r.name}.${f.name} is filled by ${first} and ${second}`
					)
				}
			}
		}
	}
}

/** The part a drawn field plays in the family or tree statement that names it: its count, a sequence's index, a tree's
 * parent, start or end. */
export type DrawnRole = "count" | "index" | "parent" | "start" | "end"

/** A drawn field a family or tree statement names, on its relation, with its role. */
export interface DrawnNamed {
	readonly relation: RelationInfo
	readonly field: LawField
	readonly role: DrawnRole
}

/**
 * The drawn fields a family or tree statement names, by its shape: its count, an ordered family's index, a tree's
 * index, parent, start and end.
 */
export const drawnNamed = (f: FamilyShape): ReadonlyArray<DrawnNamed> => {
	const count: DrawnNamed = { relation: f.owner, field: f.count, role: "count" }
	switch (f.shape.kind) {
		case "counted":
			return [count]
		case "ordered":
			return [count, { relation: f.member, field: f.shape.index.field, role: "index" }]
		case "tree":
			return [
				count,
				{ relation: f.member, field: f.shape.index.field, role: "index" },
				{ relation: f.member, field: f.shape.parent, role: "parent" },
				{ relation: f.member, field: f.shape.start, role: "start" },
				{ relation: f.member, field: f.shape.end, role: "end" }
			]
	}
}

/** A family statement or a tree as a refusal names it: a tree by its member, a family by its order and its slots. */
export const familySubject = (f: FamilyShape): FamilySubject =>
	f.shape.kind === "tree"
		? { kind: "tree", member: f.member.name }
		: { kind: "family", order: orderOf(f), id: f.id }

/** A family statement's or a tree's description in a refusal (`familySubject`). */
export const familyText = (f: FamilyShape): string => familySubjectText(familySubject(f))
