import { defined } from "@bjornpagen/grizzle-text/base/invariant"
/**
 * How a ChangeSet's writes meet the schema's instants (ir/instant.ts): each action's rows, as its source delivers them,
 * state some instant fields and leave the others out, and every refusal of how a write writes an instant is made here,
 * once, from the classifier's roles (analysis/theory/instants.ts):
 *
 * - an insert leaves a clock out, which it stamps, and states none (`clockStated`); a reference it leaves out is stamped
 *   by its clock's stamp source, and one with none is refused (`unstampable`); no stamp's child holds a field the same
 *   insert stamps (`childStamped`);
 * - a put states every instant of its rows, a clock never (`clockStated`), and a delete states every instant
 *   (`unstated`), each from a stored instant, which only a query's term of instant's type is (check/member.ts): no host
 *   row carries an instant (frontend/compile.ts carriedOf);
 * - an insert stamps in the one statement that writes its rows: its own, through a query entry too, whose precheck
 *   probes no key a stamp makes fresh (write/insert/unique.ts probesBesideStamps), or its relation's family statement,
 *   which stamps every row of its nesting (write/family/additions.ts);
 * - a ChangeSet stamps each clock in one stratum (`stampedApart`, strata), and a reference it stamps beside an insert of
 *   its clock in that stratum (`clockUnstamped`). A later stratum reads the stamped rows back as stored instants. Two
 *   clocks of one scope may stamp in two strata, or two statements: each stamps rows of its own relation, which the
 *   other's never meets at its key, and both take the call's one instant of the scope (write/insert/stamp.ts).
 *
 * A place (ir/instant.ts PlaceHead) is stamped as a clock is, by its own head at its group, and a place reference
 * (PlaceReference) as an instant reference is, by the place it is carried into, at the fields its containments pair
 * with that place's group, only beside an insert of the place's relation in its stratum (`placeUnstamped`); both are
 * refused as PlaceRefused:
 * no put writes its relation, and a delete only where it removes whole groups, a relation of a reference none
 * (`written`, Removal), its group holds no
 * field the same insert stamps (`groupStamped`), and one call stamps it in one statement (`stampedApart`). No member
 * head holds a place, as none holds a field grizzle writes (check/member.ts), so an insert's rows state none.
 *
 * What a stratum's statements stamp together is the plan's to keep in one statement (write/schedule/plan.ts).
 */
import { TupleMap } from "@bjornpagen/grizzle-text/base/tuple-map"
import { refuseWith } from "#compiler/core/canonical.ts"
import type { InstantRule, PlaceRule } from "#compiler/core/causes.ts"
import type { SourceLoc } from "#compiler/core/loc.ts"
import {
	type HeadStamped,
	headStamped,
	type Instants,
	type Stamped,
	stampText
} from "#compiler/ir/instant.ts"
import type { LawField, RelationInfo } from "#compiler/ir/law.ts"
import type { Heading } from "#compiler/ir/rel.ts"

/** The refusal of `relation`'s instant field `field` by `rule`, at `loc`. */
const refused = (loc: SourceLoc, relation: string, field: string, rule: InstantRule): never => {
	return refuseWith({ _tag: "InstantRefused", at: loc, relation, field, rule })
}

/** The refusal of `relation`'s place `field` by `rule`, at `loc`. */
const placeRefused = (loc: SourceLoc, relation: string, field: string, rule: PlaceRule): never => {
	return refuseWith({ _tag: "PlaceRefused", at: loc, relation, field, rule })
}

/**
 * What a delete removes of its relation's place groups: `groups`, where every field it states is a field of the
 * place's group (PlaceHead `child`), the fields a query that selects them equates (ir/desc.ts deleteSelectionOf) or every
 * field its rows state, so every group it reaches it removes whole and each group left stays gapless from 0; `rows`
 * otherwise, which may leave a gap, and for a relation with no place, where it decides nothing.
 */
export type Removal = "rows" | "groups"

/** What a delete of `relation` that states the fields `stated` removes of its place's groups (Removal). */
export const removalOf = (
	instants: Instants,
	relation: RelationInfo,
	stated: ReadonlyArray<string>
): Removal => {
	const place = instants.places.get(relation.name)
	return place !== undefined && stated.every((f) => place.child.some((c) => c.name === f))
		? "groups"
		: "rows"
}

/**
 * Refuses a delete of a tree's or a family owner's units, removing every row nested under the rows it names, of a
 * relation whose place it would leave a gap in: one that removes rows of its groups, not whole groups (Removal), as
 * stampsOf refuses any other delete of a place's relation.
 */
export const refuseUnitPlace = (
	instants: Instants,
	relation: RelationInfo,
	removes: Removal,
	loc: SourceLoc
): void => {
	const place = instants.places.get(relation.name)
	if (place !== undefined && removes === "rows") {
		placeRefused(loc, relation.name, place.field.name, { kind: "written", op: "delete" })
	}
}

/** A stamp's spelling in a refusal: its clock's relation and field, or its place's. */
const clockText = (s: HeadStamped): string => stampText(s.stamp)

/** Whether a stamp is `relation`'s own: its own clock, or its own place, never a reference's clock. */
const ownStamp = (s: HeadStamped, relation: string): boolean => {
	const [of, field] =
		s.stamp.kind === "clock"
			? [s.stamp.clock.relation, s.stamp.clock.field.name]
			: [s.stamp.place.relation, s.stamp.place.field.name]
	return of === relation && field === s.field.name
}

/**
 * The refusal of `s`, a stamp of `relation`'s, as stamped apart: `apart` in two strata or in a stratum of several
 * statements, an instant's by its clock, a place's by itself.
 */
const refusedApart = (
	loc: SourceLoc,
	relation: string,
	s: HeadStamped,
	apart: "strata" | "statements"
): never =>
	s.stamp.kind === "clock"
		? refused(loc, relation, s.field.name, { kind: "stampedApart", clock: clockText(s), apart })
		: placeRefused(loc, relation, s.field.name, { kind: "stampedApart", apart })

/**
 * A write as what it stamps reads it: an insert, with `computed`, the fields it computes from the call (ir/instant.ts
 * Computed), each its value; a put; or a delete, with what it `removes` of its relation's place groups (Removal).
 */
export type StampedWrite =
	| { readonly op: "insert"; readonly computed: ReadonlyArray<Stamped> }
	| { readonly op: "put" }
	| { readonly op: "delete"; readonly removes: Removal }

/**
 * What `write` of `relation` stamps, its source delivering `heading`: an insert's, the instant fields its rows leave out,
 * each with its stamp source, its relation's place, which it always stamps, and the fields it computes, each its value;
 * none for a put or a delete, which state every instant and write a relation with a place only as a delete that removes
 * whole groups. A head's child may hold a computed field, which every row of the call holds alike, never a field a head
 * stamps. Refused as the module's header says.
 */
export const stampsOf = (
	instants: Instants,
	relation: RelationInfo,
	write: StampedWrite,
	heading: Heading,
	loc: SourceLoc
): ReadonlyArray<Stamped> => {
	const roles = instants.roles.get(relation.name)
	const place = instants.places.get(relation.name)
	const placeReferences = instants.placeReferences.get(relation.name)
	/** The relation's place references (ir/instant.ts PlaceReference), each stamped by an insert as its place is. */
	const references = relation.fields.filter((f) => placeReferences?.has(f.name) === true)
	const stated = (f: LawField): boolean => heading.some((c) => c.name === f.name)
	if (write.op !== "insert") {
		for (const field of relation.fields) {
			const role = roles?.get(field.name)
			if (role === undefined) {
				continue
			}
			if (role.kind === "clock" && write.op === "put" && stated(field)) {
				return refused(loc, relation.name, field.name, { kind: "clockStated", op: write.op })
			}
			if (!stated(field)) {
				return refused(loc, relation.name, field.name, { kind: "unstated", op: write.op })
			}
		}
		if (place !== undefined && !(write.op === "delete" && write.removes === "groups")) {
			return placeRefused(loc, relation.name, place.field.name, { kind: "written", op: write.op })
		}
		const [reference] = references
		if (reference !== undefined) {
			return placeRefused(loc, relation.name, reference.name, { kind: "written", op: write.op })
		}
		return []
	}
	const stamped: Array<HeadStamped> = []
	for (const field of relation.fields) {
		const role = roles?.get(field.name)
		if (role === undefined) {
			continue
		}
		if (stated(field)) {
			if (role.kind === "clock") {
				return refused(loc, relation.name, field.name, { kind: "clockStated", op: write.op })
			}
			continue
		}
		if (role.kind === "unstamped") {
			return refused(loc, relation.name, field.name, { kind: "unstampable" })
		}
		stamped.push({ field, stamp: { kind: "clock", ...role.stamp } })
	}
	if (place !== undefined) {
		stamped.push({ field: place.field, stamp: { kind: "place", place, child: place.child } })
	}
	for (const field of references) {
		const reference = defined(placeReferences?.get(field.name), "a place reference of the relation")
		stamped.push({
			field,
			stamp: { kind: "place", place: reference.place, child: reference.child }
		})
	}
	for (const s of stamped) {
		const inChild = s.stamp.child.find((f) => stamped.some((o) => o.field.name === f.name))
		if (inChild === undefined) {
			continue
		}
		const within = `${relation.name}.${inChild.name}`
		return s.stamp.kind === "clock"
			? refused(loc, relation.name, s.field.name, { kind: "childStamped", stamped: within })
			: placeRefused(loc, relation.name, s.field.name, { kind: "groupStamped", stamped: within })
	}
	return [...write.computed, ...stamped]
}

/**
 * One statement of a stratum that stamps: an insert statement of `relation`, with the `stamps` it writes, its action's
 * (write/schedule/plan.ts WriteOpStep `insert`). Every other statement of an action stamps nothing: a precheck or a
 * put's admission reads the action's rows before its insert, and a put or a delete states every instant (`stampsOf`).
 */
export interface StampingInsert {
	readonly relation: RelationInfo
	readonly stamps: ReadonlyArray<Stamped>
	readonly loc: SourceLoc
}

/**
 * Refuses a stratum realized one statement after another, `inserts` its insert statements, that stamps one clock in
 * more than one statement. Each statement would read the clock's head anew, the stamp of an earlier one among it, so
 * its rows would not share their child's instant. A stratum one statement realizes stamps every clock once
 * (write/schedule/plan.ts realizationOf).
 */
export const refuseStampedStatements = (inserts: ReadonlyArray<StampingInsert>): void => {
	const stamped = new Set<string>()
	for (const a of inserts) {
		/** Each clock the statement stamps, at its first head. */
		const clocks = new Map(
			headStamped(a.stamps)
				.toReversed()
				.map((s) => [clockText(s), s] as const)
		)
		for (const [clock, first] of clocks) {
			if (stamped.has(clock)) {
				return refusedApart(a.loc, a.relation.name, first, "statements")
			}
		}
		for (const clock of clocks.keys()) {
			stamped.add(clock)
		}
	}
}

/**
 * The statement that stamps an action's rows its stratum's `own`, one statement or several, which the
 * plan holds to one where they stamp a head (refuseStampedStatements), or its stratum's `family` statement that stamps
 * the head, which writes every member relation whose rows a nesting or an edit's slot stamps from it, a stamped
 * nesting's root among them, one statement for every head they stamp (write/frontend/compile.ts stampedTogether).
 */
export type StampingStatement = { readonly kind: "own" } | { readonly kind: "family" }

/**
 * One writer's stamps as the ChangeSet's check reads them: its stratum's position, its relation, its stamps, and the
 * statement that stamps them (StampingStatement), an action's own, or the family statement of a stamped nesting or of
 * a family member's edit (write/frontend/compile.ts familyWorkOf).
 */
export interface StampingAction {
	readonly stratum: number
	readonly relation: RelationInfo
	readonly stamps: ReadonlyArray<Stamped>
	readonly statement: StampingStatement
	readonly loc: SourceLoc
}

/**
 * Refuses a ChangeSet whose actions `actions` stamp a clock in two strata, a head in two statements of a stratum, or a
 * reference beside no insert of its clock in its stratum (see the module's header). A head is stamped by one statement
 * of its stratum: a family statement, or the stratum's own, refused at the later action, the family statements' read
 * first. A call's value reads no head, so it is stamped apart from nothing.
 */
export const refuseStampsApart = (actions: ReadonlyArray<StampingAction>): void => {
	/** The statement that stamps each head of each stratum, by the stratum's position and the head. */
	const statements = new TupleMap<readonly [number, string], StampingStatement>()
	for (const a of [
		...actions.filter((x) => x.statement.kind === "family"),
		...actions.filter((x) => x.statement.kind === "own")
	]) {
		for (const s of headStamped(a.stamps)) {
			const key = [a.stratum, clockText(s)] as const
			const known = statements.get(key)
			if (known === undefined) {
				statements.set(key, a.statement)
			} else if (known.kind !== a.statement.kind) {
				return refusedApart(a.loc, a.relation.name, s, "statements")
			}
		}
	}
	/** Each clock its own stamps stamp, by its relation and field, with the stratum that stamps it. */
	const clocks = new Map<string, number>()
	for (const a of actions) {
		for (const s of headStamped(a.stamps)) {
			if (!ownStamp(s, a.relation.name)) {
				continue
			}
			const key = clockText(s)
			const earlier = clocks.get(key)
			if (earlier !== undefined && earlier !== a.stratum) {
				return refusedApart(a.loc, a.relation.name, s, "strata")
			}
			clocks.set(key, a.stratum)
		}
	}
	for (const a of actions) {
		for (const s of headStamped(a.stamps)) {
			if (clocks.get(clockText(s)) !== a.stratum) {
				return s.stamp.kind === "clock"
					? refused(a.loc, a.relation.name, s.field.name, {
							kind: "clockUnstamped",
							clock: clockText(s)
						})
					: placeRefused(a.loc, a.relation.name, s.field.name, {
							kind: "placeUnstamped",
							place: clockText(s)
						})
			}
		}
	}
}
