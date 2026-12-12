/**
 * The classifier of a schema's instants (ir/instant.ts): every instant field a clock or a reference, read off the
 * theory's containments, built once when the schema compiles, its refusals a clock outside its primary key or first in
 * it.
 *
 * - A reference is an instant field a containment carries, from every row of its relation (a side with no selection
 *   and no pred term, which holds only where its field is above zero), term for term into an instant field of an
 *   ordinary relation. Each such containment is one of its `laws`.
 * - Every other instant field is a clock: it stands in its relation's primary key after at least one field, its child
 *   the key's fields before it, or it is refused as InstantRefused: `clockOutsideKey`, since no child would order it,
 *   or `childless`, first in its key, which would order its whole relation as one child that every writer meets.
 * - A clock's scope (ir/instant.ts ClockScope) is the unit its relation sits under (schema/own.ts UnitMember), whose
 *   heading leads its primary key and so its child, since a unit's field is a caller's and no instant; or, where no unit
 *   holds its relation, its own child. Every clock of one unit shares the unit's one head, keyed by the unit's heading,
 *   in its order, as the first of those clocks by relation name holds it; each clock's child holds the heading's fields
 *   by name, in whatever order its primary key states them, resolved once to their places in the child (ir/instant.ts
 *   Clock `scope`).
 *
 * A reference's stamp is the one clock its containments reach, each carrying it into an instant field that is that clock
 * or a reference stamped by it, at the child each carries its row to: every child field of the target's stamp paired,
 * field for field, with a field of the reference's row. Containments that reach no clock, a clock at a child one of them
 * does not carry, or two clocks or two children, stamp it with none: such a reference holds a stored instant whenever a
 * write states one, and no write may leave it out (write/frontend/instants.ts). A cycle of references through whole
 * relations reaches no clock either.
 *
 * The classifier reads each place too (ir/instant.ts PlaceHead): a field written as one stands last in its relation's
 * primary key after at least one field, its group, else it is refused as PlaceRefused, `outsideKey`, `groupless` or
 * `notLast`; a place ordered `by` a field, another field of its relation as its Description holds (ir/desc.ts
 * placesOrderedByOther), orders by a key of the relation that holds no field but the group's and the field's, else it is
 * refused as `byUnkeyed`, naming the key the group and the field would be. An unordered place states no order, so it has
 * no such rule.
 */
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	appendNonEmpty,
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import type { TheoryLaw } from "#compiler/analysis/theory/laws.ts"
import type { PlaceRule } from "#compiler/core/causes.ts"
import { CompileError } from "#compiler/core/errors.ts"
import type { LawId, StoredRelationName } from "#compiler/core/ids.ts"
import { compareStrings } from "#compiler/core/order.ts"
import {
	type Clock,
	type ClockHead,
	type ClockScope,
	type ClockStamp,
	type InstantRole,
	type Instants,
	type PlaceHead,
	type PlaceOrder,
	type PlaceReference,
	sameClockStamp
} from "#compiler/ir/instant.ts"
import {
	relationKeys,
	type LawField,
	type RelationInfo,
	type TheoryRelation
} from "#compiler/ir/law.ts"
import type { UnitMember } from "#compiler/schema/own.ts"

/**
 * A containment that carries an instant field into another relation's: its law, the target's relation and instant
 * field, and each field of the target the containment pairs term for term with a field of the carried row, by name.
 */
interface Carrier {
	readonly law: LawId
	readonly target: StoredRelationName
	readonly field: string
	readonly pairs: ReadonlyMap<string, LawField>
}

/** An instant field of an ordinary relation, by its relation's name and its own. */
const instantKey = (relation: string, field: string): string => `${relation}\u0000${field}`

/** Whether a field is an instant, as the checked schema resolved its writing (ir/law.ts FieldWriting). */
const isInstant = (field: LawField): boolean => field.writing.kind === "instant"

/**
 * Every containment of `laws` that carries a field of an ordinary relation that `carries` holds of, read from every row
 * of its relation, term for term into such a field of an ordinary relation, by the carried field (instantKey): an
 * instant into an instant, or a place into a place.
 */
const carriersOf = (
	laws: ReadonlyArray<TheoryLaw>,
	carries: (field: LawField) => boolean
): ReadonlyMap<string, NonEmptyReadonlyArray<Carrier>> => {
	const out = new Map<string, Array<Carrier>>()
	for (const law of laws) {
		const d = law.detail
		if (
			d.kind !== "containment" ||
			d.pairing.kind !== "scalar" ||
			d.from.rel.kind !== "relation" ||
			d.to.rel.kind !== "relation" ||
			d.from.selection.conjuncts.length > 0 ||
			d.from.terms.some((t) => t.kind === "pred")
		) {
			continue
		}
		const target = d.to.rel.name
		const pairs = new Map(
			d.pairs.flatMap((p): ReadonlyArray<readonly [string, LawField]> =>
				p.from.kind === "field" && p.to.kind === "field" ? [[p.to.column.name, p.from.column]] : []
			)
		)
		for (const p of d.pairs) {
			if (
				p.from.kind !== "field" ||
				p.to.kind !== "field" ||
				!carries(p.from.column) ||
				!carries(p.to.column)
			) {
				continue
			}
			const key = instantKey(d.from.rel.name, p.from.column.name)
			const carried = out.getOrInsertComputed(key, () => [])
			carried.push({ law: law.id, target, field: p.to.column.name, pairs })
		}
	}
	return new Map(
		[...out].flatMap(
			([key, carried]): ReadonlyArray<readonly [string, NonEmptyReadonlyArray<Carrier>]> =>
				isNonEmpty(carried) ? [[key, carried]] : []
		)
	)
}

/**
 * The roles of `relations`' instant fields, from the containments among `laws` and the unit each relation sits under,
 * `units`, by relation name (see the module's header), or the first clock outside its relation's primary key or first
 * in it, by relation name in code points and then field in declared order, refused there.
 */
export const instantRoles = (
	relations: Readonly<Record<string, TheoryRelation>>,
	laws: ReadonlyArray<TheoryLaw>,
	units: ReadonlyMap<string, UnitMember>
): Result.Result<Instants, CompileError> => {
	const carriers = carriersOf(laws, isInstant)
	const ordinary = Object.values(relations)
		.flatMap((r): ReadonlyArray<RelationInfo> => (r.kind === "relation" ? [r] : []))
		.toSorted((a, b) => compareStrings(a.name, b.name))
	/** Each unit's head, by the unit's name, as the first of its clocks by relation name keys it. */
	const unitHeads = new Map<string, ClockHead>()
	/**
	 * The clock `field` of `r` at the child `child`: its scope's key, by name, the heading of the unit that holds `r`,
	 * else its child's own fields, each resolved once to its place in `child` (Clock `scope`), and its scope's head, keyed
	 * by those fields of `child` in the key's order, the unit's as the first of its clocks by relation name keys it.
	 */
	const clockOf = (
		r: RelationInfo,
		field: LawField,
		child: NonEmptyReadonlyArray<LawField>
	): Clock => {
		const headOver = (scope: ClockScope, key: NonEmptyReadonlyArray<LawField>): ClockHead => ({
			kind: "clock",
			scope,
			key,
			type: field.type,
			desc: field.desc
		})
		const member = units.get(r.name)
		const scoped: {
			readonly names: NonEmptyReadonlyArray<string>
			readonly head: (key: NonEmptyReadonlyArray<LawField>) => ClockHead
		} =
			member === undefined
				? {
						names: mapNonEmpty(child, (f) => f.name),
						head: (key) => headOver({ kind: "child", relation: r.name, field: field.name }, key)
					}
				: {
						names: member.fields,
						head: (key) =>
							unitHeads.getOrInsertComputed(member.unit, () =>
								headOver({ kind: "unit", unit: member.unit }, key)
							)
					}
		const placed = mapNonEmpty(scoped.names, (name) => {
			const at = child.findIndex((f) => f.name === name)
			const held = child[at]
			if (held === undefined) {
				defect(`the scope's key field ${name} stands in the child of ${r.name}.${field.name}`)
			}
			return { at, held }
		})
		return {
			kind: "clock",
			relation: r.name,
			field,
			child,
			scope: mapNonEmpty(placed, (p) => p.at),
			head: scoped.head(mapNonEmpty(placed, (p) => p.held))
		}
	}
	/** Each clock, by its field (instantKey), with its child and its scope's head. */
	const clocks = new Map<string, Clock>()
	for (const r of ordinary) {
		for (const field of r.fields) {
			if (!isInstant(field) || carriers.has(instantKey(r.name, field.name))) {
				continue
			}
			const at = r.primary.fields.findIndex((k) => k.name === field.name)
			const child = r.primary.fields.slice(0, at)
			if (at < 0 || !isNonEmpty(child)) {
				return Result.err(
					CompileError.make({
						_tag: "InstantRefused",
						at: r.loc,
						relation: r.name,
						field: field.name,
						rule: at < 0 ? { kind: "clockOutsideKey" } : { kind: "childless" }
					})
				)
			}
			clocks.set(instantKey(r.name, field.name), clockOf(r, field, child))
		}
	}
	/** Each reference's stamp once resolved, none where it has none. */
	const stamps = new Map<string, ClockStamp | undefined>()
	/**
	 * The stamp of `relation`'s instant field `field`: a clock's own, or a reference's through its carriers; none for a
	 * reference met again while its own stamp is resolved, a cycle no clock ends.
	 */
	const stampOf = (
		relation: StoredRelationName,
		field: string,
		resolving: ReadonlySet<string>
	): ClockStamp | undefined => {
		const key = instantKey(relation, field)
		const clock = clocks.get(key)
		if (clock !== undefined) {
			return { clock, child: clock.child }
		}
		if (stamps.has(key)) {
			return stamps.get(key)
		}
		const carried = carriers.get(key)
		if (carried === undefined || resolving.has(key)) {
			return undefined
		}
		const within = new Set([...resolving, key])
		const through = carried.map((c): ClockStamp | undefined => {
			const target = stampOf(c.target, c.field, within)
			if (target === undefined) {
				return undefined
			}
			const child = target.child.flatMap((f) => {
				const paired = c.pairs.get(f.name)
				return paired === undefined ? [] : [paired]
			})
			return isNonEmpty(child) && child.length === target.child.length
				? { clock: target.clock, child }
				: undefined
		})
		const [first, ...rest] = through
		const stamp =
			first !== undefined && rest.every((s) => s !== undefined && sameClockStamp(s, first))
				? first
				: undefined
		stamps.set(key, stamp)
		return stamp
	}
	const roles = new Map<StoredRelationName, ReadonlyMap<string, InstantRole>>()
	for (const r of ordinary) {
		const own = new Map<string, InstantRole>()
		for (const field of r.fields) {
			if (!isInstant(field)) {
				continue
			}
			const key = instantKey(r.name, field.name)
			const clock = clocks.get(key)
			const carried = carriers.get(key)
			if (clock !== undefined) {
				own.set(field.name, { kind: "clock", stamp: { clock, child: clock.child } })
			} else if (carried !== undefined) {
				const carriedLaws = mapNonEmpty(carried, (c) => c.law)
				const stamp = stampOf(r.name, field.name, new Set())
				own.set(
					field.name,
					stamp === undefined
						? { kind: "unstamped", laws: carriedLaws }
						: { kind: "reference", laws: carriedLaws, stamp }
				)
			}
		}
		if (own.size > 0) {
			roles.set(r.name, own)
		}
	}
	const placeCarriers = carriersOf(laws, isPlace)
	const places = new Map<StoredRelationName, PlaceHead>()
	for (const r of ordinary) {
		for (const field of r.fields) {
			if (placeCarriers.has(instantKey(r.name, field.name))) {
				continue
			}
			const placed = placeOf(r, field)
			if (placed === undefined) {
				continue
			}
			if (!placed.ok) {
				return placed
			}
			places.set(r.name, placed.value)
		}
	}
	const placeReferences = new Map<StoredRelationName, Map<string, PlaceReference>>()
	for (const r of ordinary) {
		for (const field of r.fields) {
			const carried = placeCarriers.get(instantKey(r.name, field.name))
			if (carried === undefined) {
				continue
			}
			const reference = placeReferenceOf(carried, places, r, field)
			if (!reference.ok) {
				return reference
			}
			placeReferences.getOrInsertComputed(r.name, () => new Map()).set(field.name, reference.value)
		}
	}
	return Result.ok({ roles, places, placeReferences })
}

/** Whether a field is written as a place (ir/law.ts FieldWriting place): its relation's place, or a place reference. */
const isPlace = (field: LawField): boolean => field.writing.kind === "place"

/**
 * The place reference `field` of `r` is, carried by `carried` (ir/instant.ts PlaceReference): the one place every
 * carrier reaches, a relation's own place (`places`), at the fields of `r` each pairs with its group, every carrier at
 * the same fields. Refused as PlaceRefused `unreached` where one reaches no place, or pairs some field of its group with
 * none of `r`'s, or two reach two places or pair them with other fields.
 */
const placeReferenceOf = (
	carried: NonEmptyReadonlyArray<Carrier>,
	places: ReadonlyMap<StoredRelationName, PlaceHead>,
	r: RelationInfo,
	field: LawField
): Result.Result<PlaceReference, CompileError> => {
	const through = carried.map((c) => {
		const place = places.get(c.target)
		if (place === undefined || place.field.name !== c.field) {
			return undefined
		}
		const child = place.child.flatMap((f) => {
			const paired = c.pairs.get(f.name)
			return paired === undefined ? [] : [paired]
		})
		return isNonEmpty(child) && child.length === place.child.length ? { place, child } : undefined
	})
	const [first, ...rest] = through
	if (
		first === undefined ||
		!rest.every(
			(t) =>
				t !== undefined &&
				t.place.relation === first.place.relation &&
				t.child.every((f, i) => first.child[i]?.name === f.name)
		)
	) {
		return Result.err(
			CompileError.make({
				_tag: "PlaceRefused",
				at: r.loc,
				relation: r.name,
				field: field.name,
				rule: { kind: "unreached" }
			})
		)
	}
	return Result.ok({
		laws: mapNonEmpty(carried, (c) => c.law),
		place: first.place,
		child: first.child
	})
}

/**
 * The place `field` of `r` is (ir/instant.ts PlaceHead), none where it is no place: last in `r`'s primary key after at
 * least one field, its group, and, ordered by a field, ordered by another field of `r` where a key of `r` holds no field
 * but the group's and that field, so each group's stored rows are distinct by it and their order total. Refused as
 * PlaceRefused otherwise, the key a missing one named by the group and the field.
 */
const placeOf = (
	r: RelationInfo,
	field: LawField
): Result.Result<PlaceHead, CompileError> | undefined => {
	const w = field.writing
	if (w.kind !== "place") {
		return undefined
	}
	const refused = (rule: PlaceRule): Result.Result<PlaceHead, CompileError> =>
		Result.err(
			CompileError.make({
				_tag: "PlaceRefused",
				at: r.loc,
				relation: r.name,
				field: field.name,
				rule
			})
		)
	const at = r.primary.fields.findIndex((k) => k.name === field.name)
	const child = r.primary.fields.slice(0, at)
	if (at < 0) {
		return refused({ kind: "outsideKey" })
	}
	if (!isNonEmpty(child)) {
		return refused({ kind: "groupless" })
	}
	if (at !== r.primary.fields.length - 1) {
		return refused({ kind: "notLast" })
	}
	const placed = (order: PlaceOrder): Result.Result<PlaceHead, CompileError> =>
		Result.ok({ kind: "place", relation: r.name, field, child, order })
	switch (w.order.kind) {
		case "unordered":
			return placed({ kind: "unordered" })
		case "by": {
			const name = w.order.by
			const by = defined(
				r.fields.find((f) => f.name === name),
				"a place's Description orders it by another field of its relation"
			)
			const within = new Set([...child.map((f) => f.name), by.name])
			const keyed = relationKeys(r).some(({ fields: k }) => k.every((f) => within.has(f.name)))
			if (!keyed) {
				return refused({
					kind: "byUnkeyed",
					key: appendNonEmpty(
						mapNonEmpty(child, (f) => f.name),
						by.name
					)
				})
			}
			return placed({ kind: "by", field: by })
		}
	}
}
