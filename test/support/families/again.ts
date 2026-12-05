/**
 * A stored instance of a fill specification (fill.ts) inserted again, identically or with drawn differences, and the
 * README's set rule as the model of what that insert does ("Writes": "add these rows; a row already present is no
 * change", "A row holds the fields its caller writes", "A relation's rows are a set … Two rows of one relation that
 * share a key and differ elsewhere are invariant-rejected on that key"; "Families": "the insert states the owner's
 * members").
 *
 * What a fact states is fill.ts instanceFacts' fact: its caller's `v`, the owner of each counted family it is a member
 * of, and, for each sequence it owns, its members in order at the count field, each its own fact, nested; a nested
 * member's place, its owner and slot, is stated by where its owner nests it, and so is every value a sequence draws
 * from where its rows stand, an index, an interval, a copy along it and an owner's count and fold end of it
 * (write/family/nesting.ts "What a nested fact states"). A counted family's count and fold and a copy along it are
 * drawn by grizzle from its stored group, and a generated `g` by PostgreSQL, never stated (fill.ts factStates). So,
 * for an insert of `again` over the stored instance `stored`:
 *
 * - rows meet at their relation's primary key, a row's uuid `id`, or a tree node's root and start (fill.ts
 *   keyOfRelation), where `id` is one more field it states;
 * - a stated row at a key no stored row holds is added, a counted member under a stored mutable owner joining its
 *   family; a counted member there under a stored closed owner is refused `every` on its family's rule alone, witnessed
 *   by its key (`joined`), since a closed owner's family is fixed when the owner is inserted (docs/schema.md "A closed owner's
 *   family is fixed when the owner is inserted", the owner restated as the insert again states every relation);
 * - a stated row equal to the stored row at its key, at every field it states, is no change;
 * - a stated row that differs there at a field its fact states, as written, in its `v`, its id, its place in a family
 *   (its group, a counted owner's or a sequence owner's key, a tree owner's start among them, and a sequence's index),
 *   or a copy along a sequence of a row before it that differs, or as a sequence's owner
 *   whose members or any member's own fact below it differ from the stored ones, is invariant-rejected on its relation's
 *   primary key (`keyed`), and the write changes nothing; a stated row at a sequence's place (its group and index, a
 *   tree's root, parent and slot) that a stored row at another key holds breaks that family's key too (`placed`).
 *
 * The differences are drawn from the stored instance by construction, each leaving a valid instance: a row's payload
 * changed, a member added to a family under one of its owners, a row and everything nested under it or naming it as a
 * counted owner removed, a member moved to another place, a row renamed, and another instance beside it under fresh keys. A counted
 * member is added only under mutable owners; a counted member of a closed owner renamed is a new one joining its stored
 * owner's family, which the README refuses (`joined`).
 */
import { deepEquals, defined, nonEmpty } from "@bjornpagen/testing/assert"
import { element, type Gen, int } from "@bjornpagen/testing/gen"
import { type Swarm, swarmChoice } from "@bjornpagen/testing/swarm"
import { Array as Arr, Option, Order, Record as Rec } from "effect"
import {
	factStates,
	familyAt,
	type FamilyKind,
	type FillSpec,
	groupFieldsOf,
	indexName,
	type InstanceRow,
	instanceGen,
	isSequenceSpec,
	keyOfRelation,
	membershipIn,
	relationAt,
	treeOn,
	writtenRows
} from "#test/support/families/fill.ts"
import { upTo } from "#test/support/up-to.ts"

/** A row's membership of one family: its family, its owner, and its slot (0 in a counted family, whose order is hidden). */
type Membership = InstanceRow["memberOf"][number]

/** Where a row stands: a tree's node, a member of an ordered family, of a counted family alone, or of none. */
export type Standing = "tree node" | "ordered member" | "counted member" | "top row"

/**
 * One difference of a second insert from the stored instance:
 * - `payload`: row `id`'s `v` changed;
 * - `added`: a new row, a member of a family at the place its first membership names, every later member of each
 *   sequence it joins a slot further on;
 * - `removed`: row `id` and every row nested under it or naming it as a counted owner, each sequence closing up;
 * - `moved`: row `id` placed at `to` in `to`'s family, the sequence it leaves closing up and the one it joins opening;
 * - `beside`: another instance under fresh keys;
 * - `renamed`: row `id` stated under the fresh id `to`, every row naming it as an owner naming `to`: a new row where the
 *   id is its key, and a tree node's id changed at its place, where its key is its root and start; never a tree's root,
 *   whose id names its root fields (`renamedInPlace`).
 */
export type Difference =
	| { readonly kind: "payload"; readonly id: number; readonly v: bigint }
	| { readonly kind: "added"; readonly row: InstanceRow }
	| { readonly kind: "removed"; readonly id: number }
	| { readonly kind: "moved"; readonly id: number; readonly to: Membership }
	| { readonly kind: "beside"; readonly rows: ReadonlyArray<InstanceRow> }
	| { readonly kind: "renamed"; readonly id: number; readonly to: number }

/** The kinds of difference, the first the one every instance admits. */
export const differenceKinds = [
	"beside",
	"payload",
	"added",
	"removed",
	"moved",
	"renamed"
] as const

type DifferenceKind = (typeof differenceKinds)[number]

/** A row's place: a tree's node, else an ordered member, else a counted member, else a top row. */
export const standingOf = (spec: FillSpec, row: InstanceRow): Standing => {
	if (Arr.some(spec.families, (f) => f.kind === "tree" && f.member === row.relation)) {
		return "tree node"
	}
	if (Arr.some(row.memberOf, (m) => familyAt(spec, m.family).kind === "ordered")) {
		return "ordered member"
	}
	return Arr.isReadonlyArrayNonEmpty(row.memberOf) ? "counted member" : "top row"
}

/** The members of family `f` under `owner`, in slot order. */
const membersUnder = (
	rows: ReadonlyArray<InstanceRow>,
	f: number,
	owner: number
): ReadonlyArray<InstanceRow> =>
	Arr.sort(
		Arr.filter(rows, (r) => membershipIn(r, f)?.owner === owner),
		Order.mapInput(Order.Number, (r: InstanceRow) => membershipIn(r, f)?.slot ?? 0)
	)

/** Every sequence's members renumbered 0 … n − 1 in their slot order, as a sequence closes up after a removal. */
const closedUp = (spec: FillSpec, rows: ReadonlyArray<InstanceRow>): ReadonlyArray<InstanceRow> =>
	Arr.map(rows, (r) => ({
		...r,
		memberOf: Arr.map(r.memberOf, (m) =>
			isSequenceSpec(familyAt(spec, m.family))
				? {
						...m,
						slot: Option.getOrElse(
							Arr.findFirstIndex(membersUnder(rows, m.family, m.owner), (x) => x.id === r.id),
							() => m.slot
						)
					}
				: m
		)
	}))

/** Row `r` with every sequence a newcomer joins at `places` opened: each member at or after a place a slot further on. */
const opened = (
	spec: FillSpec,
	r: InstanceRow,
	places: ReadonlyArray<Membership>
): InstanceRow => ({
	...r,
	memberOf: Arr.map(r.memberOf, (m) =>
		isSequenceSpec(familyAt(spec, m.family)) &&
		Arr.some(places, (p) => p.family === m.family && p.owner === m.owner && m.slot >= p.slot)
			? { ...m, slot: m.slot + 1 }
			: m
	)
})

/** The rows `ids` and every row of `rows` nested under one of them or naming one as its owner, through every family. */
const nestedUnder = (
	rows: ReadonlyArray<InstanceRow>,
	ids: Iterable<number>
): ReadonlySet<number> => {
	const gone = new Set(ids)
	let grew = true
	while (grew) {
		grew = false
		for (const r of rows) {
			if (!gone.has(r.id) && Arr.some(r.memberOf, (m) => gone.has(m.owner))) {
				gone.add(r.id)
				grew = true
			}
		}
	}
	return gone
}

/** The rows of `rows` left once row `id` is gone, with every row nested under one gone or naming one as its owner. */
const without = (rows: ReadonlyArray<InstanceRow>, id: number): ReadonlyArray<InstanceRow> => {
	const gone = nestedUnder(rows, [id])
	return Arr.filter(rows, (r) => !gone.has(r.id))
}

/**
 * The relations a ChangeSet may delete whole (docs/schema.md "Families": "A group is deleted whole, through its owner"), as
 * the generator draws them: each that owns a family and is no family's member but its own tree's, whose nested
 * relations, through every family, are members only of families owned within the unit, so its delete is one the README
 * admits (a delete whose nested rows include a member of a family whose owner it does not remove is refused when the
 * ChangeSet compiles; WHOLEDEL's suite searches those refusals), and every one of them open, mutable inside its unit,
 * since the delete removes them all and a closed relation's facts are never deleted.
 */
export const unitRelations = (spec: FillSpec): ReadonlyArray<number> =>
	Arr.filter(
		Arr.map(spec.relations, (_, r) => r),
		(r) => {
			const owns = Arr.some(spec.families, (f) => f.owner === r)
			const alone = Arr.every(
				spec.families,
				(f) => f.member !== r || (f.kind === "tree" && f.owner === r)
			)
			const nested = new Set([r])
			let grew = true
			while (grew) {
				grew = false
				for (const f of spec.families) {
					if (nested.has(f.owner) && !nested.has(f.member)) {
						nested.add(f.member)
						grew = true
					}
				}
			}
			return (
				owns &&
				alone &&
				Arr.every(spec.families, (f) => !nested.has(f.member) || nested.has(f.owner)) &&
				Arr.every([...nested], (n) => relationAt(spec, n).mutable)
			)
		}
	)

/** The rows a ChangeSet may delete whole of `rows`: each top row of a relation `unitRelations` admits. */
export const unitRowsOf = (
	spec: FillSpec,
	rows: ReadonlyArray<InstanceRow>
): ReadonlyArray<InstanceRow> => {
	const units = unitRelations(spec)
	return Arr.filter(
		rows,
		(r) => units.includes(r.relation) && !Arr.isReadonlyArrayNonEmpty(r.memberOf)
	)
}

/** A delete of stored units whole: the units it removes, those named and every unit of their components, and the
 * rows it leaves. */
export interface UnitDelete {
	readonly units: ReadonlyArray<number>
	readonly left: ReadonlyArray<InstanceRow>
}

/**
 * The delete of the units `ids` of `rows` whole, each with its component: every unit a row nested under it is nested
 * under too, transitively. A row nested under two units, a member of one's counted family and of the other's ordered
 * family, goes with either (docs/schema.md "Families": a unit "removes its rows and every row nested under them, through
 * every family"), and the other's group would be left partial, which its family's own law refuses, as WHOLEDEL's suite
 * (test/pg/write/whole) judges. So a unit names its component, the delete removes components whole, and the rows it
 * leaves are a valid instance whose every group is as stored.
 */
export const unitDelete = (
	spec: FillSpec,
	rows: ReadonlyArray<InstanceRow>,
	ids: ReadonlyArray<number>
): UnitDelete => {
	const nested = Arr.map(unitRowsOf(spec, rows), (u) => ({
		id: u.id,
		rows: nestedUnder(rows, [u.id])
	}))
	const units = new Set(ids)
	let gone = nestedUnder(rows, units)
	let grew = true
	while (grew) {
		grew = false
		for (const u of nested) {
			if (!units.has(u.id) && Arr.some([...u.rows], (id) => gone.has(id))) {
				units.add(u.id)
				grew = true
			}
		}
		gone = nestedUnder(rows, units)
	}
	return { units: [...units], left: Arr.filter(rows, (r) => !gone.has(r.id)) }
}

/** The instance a difference makes of `rows`. */
export const differed = (
	spec: FillSpec,
	rows: ReadonlyArray<InstanceRow>,
	d: Difference
): ReadonlyArray<InstanceRow> => {
	switch (d.kind) {
		case "payload":
			return Arr.map(rows, (r) => (r.id === d.id ? { ...r, v: d.v } : r))
		case "added":
			return [...Arr.map(rows, (r) => opened(spec, r, d.row.memberOf)), d.row]
		case "removed":
			return closedUp(spec, without(rows, d.id))
		case "moved": {
			const left = closedUp(
				spec,
				Arr.map(rows, (r) =>
					r.id === d.id
						? { ...r, memberOf: Arr.filter(r.memberOf, (m) => m.family !== d.to.family) }
						: r
				)
			)
			return Arr.map(left, (r) =>
				r.id === d.id ? { ...r, memberOf: [...r.memberOf, d.to] } : opened(spec, r, [d.to])
			)
		}
		case "beside":
			return [...rows, ...d.rows]
		case "renamed":
			return Arr.map(rows, (r) => ({
				...r,
				id: r.id === d.id ? d.to : r.id,
				memberOf: Arr.map(r.memberOf, (m) => (m.owner === d.id ? { ...m, owner: d.to } : m))
			}))
	}
}

/** What a second insert does by the set rule: written, leaving `rows`, changed or not; or refused on its keys. */
export type AgainVerdict =
	| {
			readonly kind: "written"
			readonly rows: ReadonlyArray<InstanceRow>
			readonly added: ReadonlyArray<InstanceRow>
	  }
	| {
			readonly kind: "refused"
			/** The stated rows that differ from the stored row at their key, each refused on its primary key. */
			readonly keyed: ReadonlyArray<InstanceRow>
			/** The stated rows at a sequence's place a stored row at another key holds, each refused on that family's key. */
			readonly placed: ReadonlyArray<{ readonly row: InstanceRow; readonly family: number }>
			/**
			 * The stated counted members at a key no stored row holds under a stored closed owner, each refused on its
			 * family's rule alone, and whether its group holds a stored member (`occupied`), which a write draws it past
			 * (docs/schema.md "Families"). A refusal holds `keyed` or `joined` rows, or both.
			 */
			readonly joined: ReadonlyArray<{
				readonly row: InstanceRow
				readonly family: number
				readonly occupied: boolean
			}>
	  }

/**
 * The fields of a member's place in family `f`, as its row is written: its group, its owner's key (a tree owner's root
 * and start), and a sequence's index; a counted family's order is hidden.
 */
const placeFields = (spec: FillSpec, f: number): ReadonlyArray<string> => [
	...groupFieldsOf(spec, f),
	...(isSequenceSpec(familyAt(spec, f)) ? [indexName(f)] : [])
]

/**
 * The set rule's verdict on inserting `again` over the stored instance `stored` (see the module's header). Rows meet at
 * their relation's primary key as the reference writer fills it (fill.ts keyOfRelation): a row's id, or a tree node's
 * root and start, so a tree node at a stored node's place is that node again or a different fact at its key.
 */
export const againVerdict = (
	spec: FillSpec,
	stored: ReadonlyArray<InstanceRow>,
	again: ReadonlyArray<InstanceRow>
): AgainVerdict => {
	const storedRows = writtenRows(spec, stored)
	const againRows = writtenRows(spec, again)
	const valuesOf = (
		written: ReadonlyMap<number, Readonly<Record<string, string | bigint>>>,
		x: InstanceRow,
		fields: ReadonlyArray<string>
	): ReadonlyArray<string | bigint | undefined> => {
		const row = defined(written.get(x.id), "a written row")
		return Arr.map(fields, (f) => row[f])
	}
	const sameAt = (x: InstanceRow, z: InstanceRow, fields: ReadonlyArray<string>): boolean => {
		const a = valuesOf(againRows, x, fields)
		const b = valuesOf(storedRows, z, fields)
		return Arr.every(a, (value, i) => value === b[i])
	}
	/**
	 * Whether two rows hold one place in each family, as written: the same families, each at the same group and index, so
	 * a counted member whose tree owner's start a move shifts is at another place, as its fact states its owner's key.
	 */
	const samePlaces = (x: InstanceRow, z: InstanceRow): boolean =>
		x.memberOf.length === z.memberOf.length &&
		Arr.every(
			x.memberOf,
			(m) => membershipIn(z, m.family) !== undefined && sameAt(x, z, placeFields(spec, m.family))
		)
	const storedAt = (x: InstanceRow): Option.Option<InstanceRow> =>
		Arr.findFirst(
			stored,
			(z) => z.relation === x.relation && sameAt(x, z, keyOfRelation(spec, x.relation))
		)
	/**
	 * The fields of `x`'s row its fact states, as written (fill.ts factStates): its id and `v`, its places, and every
	 * value a sequence draws from where it stands.
	 */
	const statedOf = (x: InstanceRow): ReadonlyArray<string> =>
		Arr.filter(Rec.keys(defined(againRows.get(x.id), "a written row")), (field) =>
			factStates(spec, x.relation, field)
		)
	const collides = (x: InstanceRow): boolean =>
		Option.match(storedAt(x), {
			onNone: () => false,
			onSome: (z) =>
				!sameAt(x, z, statedOf(x)) ||
				!samePlaces(x, z) ||
				Arr.some(spec.families, (f, k) => {
					if (!isSequenceSpec(f) || f.owner !== x.relation) {
						return false
					}
					const now = membersUnder(again, k, x.id)
					const was = membersUnder(stored, k, z.id)
					return (
						now.length !== was.length || Arr.some(now, (y, i) => y.id !== was[i]?.id || collides(y))
					)
				})
		})
	const keyed = Arr.filter(again, collides)
	const joined = Arr.flatMap(again, (x) =>
		Option.isSome(storedAt(x))
			? []
			: Arr.flatMap(x.memberOf, (m) => {
					const f = familyAt(spec, m.family)
					return f.kind === "counted" &&
						!relationAt(spec, f.owner).mutable &&
						Arr.some(stored, (z) => z.relation === f.owner && z.id === m.owner)
						? [
								{
									row: x,
									family: m.family,
									occupied: Arr.isReadonlyArrayNonEmpty(membersUnder(stored, m.family, m.owner))
								}
							]
						: []
				})
	)
	if (!Arr.isReadonlyArrayNonEmpty(keyed) && !Arr.isReadonlyArrayNonEmpty(joined)) {
		const added = Arr.filter(again, (x) => Option.isNone(storedAt(x)))
		return { kind: "written", rows: [...stored, ...added], added }
	}
	const placed = Arr.flatMap(again, (y) =>
		Arr.flatMap(y.memberOf, (m) => {
			if (!isSequenceSpec(familyAt(spec, m.family))) {
				return []
			}
			const place = [...groupFieldsOf(spec, m.family), indexName(m.family)]
			return Arr.some(
				stored,
				(z) =>
					z.relation === y.relation &&
					membershipIn(z, m.family) !== undefined &&
					sameAt(y, z, place) &&
					!sameAt(y, z, keyOfRelation(spec, y.relation))
			)
				? [{ row: y, family: m.family }]
				: []
		})
	)
	return { kind: "refused", keyed, placed, joined }
}

/**
 * What a difference aims at: a payload at a place, a member added to a family of a kind under an owner standing at a
 * place, a member removed or moved in a family of a kind, a top row left out, or another instance beside.
 */
export type Target =
	| { readonly kind: "payload" | "renamed"; readonly place: Standing }
	| { readonly kind: "added"; readonly family: FamilyKind; readonly owner: Standing }
	| { readonly kind: "removed" | "moved"; readonly family: FamilyKind }
	| { readonly kind: "left out" }
	| { readonly kind: "beside" }

/** A target that names a member of a family. */
type MemberTarget = Extract<Target, { readonly family: FamilyKind }>

/** The ids handed out so far: a new row's key is the next, above every key the case has stored. */
export interface Keys {
	next: number
}

/** A fresh key. */
const freshKey = (keys: Keys): number => {
	keys.next += 1
	return keys.next
}

/** The `v`s a row is drawn with: small values around zero, as instanceGen draws them. */
const values: Arr.NonEmptyReadonlyArray<bigint> = [-2n, -1n, 0n, 1n, 2n, 3n]

/** A tree node's descendants in tree family `f`, itself among them. */
const subtree = (rows: ReadonlyArray<InstanceRow>, f: number, id: number): ReadonlySet<number> => {
	const out = new Set([id])
	let grew = true
	while (grew) {
		grew = false
		for (const r of rows) {
			const m = membershipIn(r, f)
			if (m !== undefined && out.has(m.owner) && !out.has(r.id)) {
				out.add(r.id)
				grew = true
			}
		}
	}
	return out
}

/**
 * A new member of family `f` under `owner`, at a drawn slot of a sequence; it names an owner of each other family its
 * relation is a member of, a mutable one for a counted family, nested under one for an ordered family and a root of
 * its own for a tree; none where some such family has no owner to name.
 */
const newMember = (
	spec: FillSpec,
	rows: ReadonlyArray<InstanceRow>,
	f: number,
	owner: InstanceRow,
	keys: Keys
): Option.Option<Gen<InstanceRow>> => {
	const family = familyAt(spec, f)
	const others = Arr.flatMap(spec.families, (g, k) =>
		k !== f && g.member === family.member && g.kind !== "tree"
			? [
					{
						family: k,
						kind: g.kind,
						owners: Arr.filter(
							rows,
							(r) =>
								r.relation === g.owner &&
								(g.kind !== "counted" || relationAt(spec, g.owner).mutable)
						)
					}
				]
			: []
	)
	if (Arr.some(others, (o) => !Arr.isReadonlyArrayNonEmpty(o.owners))) {
		return Option.none()
	}
	return Option.some((source) => {
		const at = (k: number, under: InstanceRow): Membership => ({
			family: k,
			owner: under.id,
			slot: isSequenceSpec(familyAt(spec, k))
				? source.draw(int(0, membersUnder(rows, k, under.id).length))
				: 0
		})
		return {
			relation: family.member,
			id: freshKey(keys),
			v: source.draw(element(values)),
			memberOf: [
				at(f, owner),
				...Arr.map(others, (o) => at(o.family, source.draw(element(nonEmpty(o.owners)))))
			]
		}
	})
}

/** The places a stored row of `rows` may move to in family `f`: every other place of the family, none for a root. */
const movesOf = (
	spec: FillSpec,
	rows: ReadonlyArray<InstanceRow>,
	x: InstanceRow,
	f: number
): ReadonlyArray<Membership> => {
	const family = familyAt(spec, f)
	const from = membershipIn(x, f)
	if (from === undefined) {
		return []
	}
	const barred = family.kind === "tree" ? subtree(rows, f, x.id) : new Set<number>()
	return Arr.flatMap(
		Arr.filter(rows, (o) => o.relation === family.owner && !barred.has(o.id)),
		(o: InstanceRow): ReadonlyArray<Membership> => {
			if (family.kind === "counted") {
				return o.id === from.owner ? [] : [{ family: f, owner: o.id, slot: 0 }]
			}
			const room = Arr.filter(membersUnder(rows, f, o.id), (y) => y.id !== x.id).length
			return Arr.flatMap(
				upTo(room + 1, (slot) => slot),
				(slot): ReadonlyArray<Membership> =>
					o.id === from.owner && slot === from.slot ? [] : [{ family: f, owner: o.id, slot }]
			)
		}
	)
}

/**
 * Whether row `r` is renamed in place: any row but a tree's root, whose id names its tree's root fields (fill.ts
 * rootValuesOf), so a new id states its whole tree again under another root, every node at a new key, which `beside`
 * draws under fresh ids; the model's rows are their ids, so it cannot hold that tree beside the stored one.
 */
const renamedInPlace = (spec: FillSpec, r: InstanceRow): boolean =>
	Option.match(Option.fromUndefinedOr(treeOn(spec, r.relation)), {
		onNone: () => true,
		onSome: (f) => membershipIn(r, f) !== undefined
	})

/** Every target `rows` admits: a payload at each place a row stands, a row renamed at each place one is renamed in
 * place, a family's member added, removed or moved. */
export const targetsOf = (
	spec: FillSpec,
	rows: ReadonlyArray<InstanceRow>,
	keys: Keys
): Arr.NonEmptyReadonlyArray<Target> => [
	{ kind: "beside" },
	...Arr.map(Arr.dedupe(Arr.map(rows, (r) => standingOf(spec, r))), (place) => ({
		kind: "payload" as const,
		place
	})),
	...Arr.map(
		Arr.dedupe(Arr.flatMap(rows, (r) => (renamedInPlace(spec, r) ? [standingOf(spec, r)] : []))),
		(place) => ({ kind: "renamed" as const, place })
	),
	...(Arr.some(rows, (r) => standingOf(spec, r) === "top row")
		? [{ kind: "left out" as const }]
		: []),
	...Arr.dedupeWith(
		Arr.flatMap(spec.families, (f, k) => {
			const owners = Arr.dedupe(
				Arr.flatMap(rows, (o) => (o.relation === f.owner ? [standingOf(spec, o)] : []))
			)
			const targets: ReadonlyArray<MemberTarget> = [
				...Arr.map(owners, (owner): MemberTarget => ({ kind: "added", family: f.kind, owner })),
				{ kind: "removed", family: f.kind },
				{ kind: "moved", family: f.kind }
			]
			return Arr.filter(targets, (target) =>
				Arr.isReadonlyArrayNonEmpty(candidates(spec, rows, keys, target, k))
			)
		}),
		deepEquals
	)
]

/** The differences of family `k` aiming at a member target, each a generator of one: none where it is not of the target's
 * kind, or, for an added member, where no owner of it stands at the target's place. */
const candidates = (
	spec: FillSpec,
	rows: ReadonlyArray<InstanceRow>,
	keys: Keys,
	target: MemberTarget,
	k: number
): ReadonlyArray<Gen<Difference>> => {
	const family = familyAt(spec, k)
	if (family.kind !== target.family) {
		return []
	}
	switch (target.kind) {
		case "added":
			return Arr.flatMap(
				Arr.filter(
					rows,
					(o) =>
						o.relation === family.owner &&
						standingOf(spec, o) === target.owner &&
						(family.kind !== "counted" || relationAt(spec, family.owner).mutable)
				),
				(o: InstanceRow): ReadonlyArray<Gen<Difference>> =>
					Option.match(newMember(spec, rows, k, o, keys), {
						onNone: () => [],
						onSome: (row) => [(source): Difference => ({ kind: "added", row: source.draw(row) })]
					})
			)
		case "removed":
			return Arr.flatMap(rows, (x) =>
				membershipIn(x, k) === undefined ? [] : [(): Difference => ({ kind: "removed", id: x.id })]
			)
		case "moved":
			return Arr.flatMap(rows, (x) => {
				const to = movesOf(spec, rows, x, k)
				return Arr.isReadonlyArrayNonEmpty(to)
					? [(source): Difference => ({ kind: "moved", id: x.id, to: source.draw(element(to)) })]
					: []
			})
	}
}

/** Another instance of `spec` under fresh keys, every id it names past the case's. */
const besideGen =
	(spec: FillSpec, keys: Keys): Gen<Difference> =>
	(source) => {
		const base = keys.next
		const rows = Arr.map(source.draw(instanceGen(spec)), (r) => ({
			...r,
			id: r.id + base,
			memberOf: Arr.map(r.memberOf, (m) => ({ ...m, owner: m.owner + base }))
		}))
		keys.next = Arr.reduce(rows, base, (most, r) => Math.max(most, r.id))
		return { kind: "beside", rows }
	}

/** A difference of `rows` at `target`, which `targetsOf` gave for them. */
export const differenceAt =
	(spec: FillSpec, rows: ReadonlyArray<InstanceRow>, keys: Keys, target: Target): Gen<Difference> =>
	(source) => {
		switch (target.kind) {
			case "beside":
				return source.draw(besideGen(spec, keys))
			case "payload": {
				const x = source.draw(
					element(
						nonEmpty(
							Arr.filter(rows, (r) => standingOf(spec, r) === target.place),
							"a row at the target's place"
						)
					)
				)
				const v = source.draw(
					element(
						nonEmpty(
							Arr.filter(values, (value) => value !== x.v),
							"another value"
						)
					)
				)
				return { kind: "payload", id: x.id, v }
			}
			case "renamed":
				return {
					kind: "renamed",
					id: source.draw(
						element(
							nonEmpty(
								Arr.filter(
									rows,
									(r) => standingOf(spec, r) === target.place && renamedInPlace(spec, r)
								),
								"a row renamed in place at the target's place"
							)
						)
					).id,
					to: freshKey(keys)
				}
			case "left out":
				return {
					kind: "removed",
					id: source.draw(
						element(
							nonEmpty(
								Arr.filter(rows, (r) => standingOf(spec, r) === "top row"),
								"a top row"
							)
						)
					).id
				}
			case "added":
			case "removed":
			case "moved": {
				const all = nonEmpty(
					Arr.flatMap(spec.families, (_, k) => candidates(spec, rows, keys, target, k)),
					"a difference at the target"
				)
				return source.draw(source.draw(element(all)))
			}
		}
	}

/** A drawn difference of `rows`: its kind by the case's swarm among those `rows` admits, then a target of that kind. */
export const differenceGen =
	(
		spec: FillSpec,
		rows: ReadonlyArray<InstanceRow>,
		keys: Keys,
		kinds: Swarm<DifferenceKind>
	): Gen<Difference> =>
	(source) => {
		const targets = targetsOf(spec, rows, keys)
		const kindOf = (t: Target): DifferenceKind => (t.kind === "left out" ? "removed" : t.kind)
		const admitted = nonEmpty(
			Arr.filter(differenceKinds, (k) => Arr.some(targets, (t) => kindOf(t) === k)),
			"a kind of difference"
		)
		const kind = source.draw(swarmChoice(kinds, admitted))
		const target = source.draw(
			element(
				nonEmpty(
					Arr.filter(targets, (t) => kindOf(t) === kind),
					"a target of the kind"
				)
			)
		)
		return source.draw(differenceAt(spec, rows, keys, target))
	}
