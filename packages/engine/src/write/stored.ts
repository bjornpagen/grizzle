/**
 * A write's one access to the stored relations its statements read and write.
 *
 * Every statement of a write runs inside its flight function as the writer, which holds no row security and sees and
 * writes every row of every table (physical/ddl/writer.ts). A role writes a relation T whole or through a query entry W,
 * and is held to its claims beside: the rows of T it may reach are those W's membership and the claims membership hold
 * (write/entry/precheck.ts), the rows its precheck judges its own facts by. So no write builder names a table: it holds a
 * `Reach` of the relation, made here and only here, whose every exit carries the membership over the stored row it
 * reaches, a scan's conditions over its alias, a DELETE's and an UPDATE's WHERE, a keyed probe's filter, and, for the
 * rows an insertion's arbitration meets, the outside condition its verdict refuses the arbiter key's law by
 * (write/insert/protocol.ts). The installed tables are held under a symbol this module alone reads (`StoredAccess`),
 * so a statement that reaches a stored row outside every exit does not compile.
 *
 * Two reaches, told apart by their type: an action's (`actionReach`), held to the entry it writes through and its
 * claims, which every builder of an action's own statements takes; and a law's (`lawReach`), which reads or writes the
 * rows a law derives from the action's (a family's counts, ends, successors and copies, a unit's members below its
 * root, a foreign key's target, the arbitration an insertion's verdict judges), held to nothing, since narrowing them
 * would miss a row the law holds. A whole write's action reach is held to nothing either: its exits are the law's.
 */
import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import type { CheckedSchema, ClaimsMembership, FilteredEntry } from "#compiler/analysis/schema.ts"
import { nominal } from "#compiler/core/brand.ts"
import { unwrap } from "#compiler/core/canonical.ts"
import type { LookupSite } from "#compiler/core/certificate.ts"
import type { EvidenceCatalog } from "#compiler/ir/evidence.ts"
import type { Family } from "#compiler/ir/family.ts"
import type { LawField, RelationInfo } from "#compiler/ir/law.ts"
import type { PhysicalNames } from "#compiler/ir/physical.ts"
import type {
	ConflictAction,
	Delete,
	Expr,
	FromSource,
	Insert,
	ObjectName,
	OnConflict,
	Update
} from "#compiler/sql/ast.ts"
import { and, cast, col, lit, not, qualifiedCall, table } from "#compiler/sql/build.ts"
import type { UnitBelow, UnitDelete } from "#compiler/write/delete/unit.ts"
import type { CheckNames, WriteWorld } from "#compiler/write/entry/precheck.ts"
import { composedBy, renderFilter } from "#compiler/write/entry/render.ts"
import type { AppendedMember } from "#compiler/write/family/additions.ts"
import type { CopyInto } from "#compiler/write/family/copies.ts"
import type { Flagged, Hop } from "#compiler/write/family/keyset.ts"
import type { EditedMember, MergedPrep } from "#compiler/write/family/removals.ts"
import {
	type ClaimsCheck,
	type NamedDelta,
	type Via,
	viaRows
} from "#compiler/write/frontend/compile.ts"
import type { KeyPart, WriteContext } from "#compiler/write/insert/statement.ts"

const tableOf: unique symbol = Symbol("the installed tables a write reaches")
const readsOf: unique symbol = Symbol("the lowering's names of the relations a write reads")

/**
 * What a write context reaches stored relations through (WriteContext `access`): the installed tables, behind a symbol
 * only this module reads, and what a membership is rendered against, the checked base and its catalog, and the world
 * the write compiles as, whose names name a filtered entry's filter function.
 */
export interface StoredAccess {
	readonly [tableOf]: PhysicalNames["relation"]
	/** The lowering's names, reality's own or the role's views (WriteContext `cx`), whose relation names only this
	 * module reads: a claims membership's owner read, a borrow's lookup, a delta's view. */
	readonly [readsOf]: PhysicalNames
	readonly base: CheckedSchema
	readonly catalog: EvidenceCatalog
	readonly world: WriteWorld
}

/** What a write context's access renders memberships against (`StoredAccess`). */
export type StoredBasis = Omit<StoredAccess, typeof tableOf | typeof readsOf>

/** The access of a write context over the installation's `names` (`StoredAccess`). */
export const storedAccess = (
	names: Pick<PhysicalNames, "relation">,
	reads: PhysicalNames,
	basis: StoredBasis
): StoredAccess => ({ [tableOf]: names.relation, [readsOf]: reads, ...basis })

/**
 * A membership as a condition of a row, `holds` true exactly where the row whose fields `value` reads meets it, reading
 * `fields`, each once: none where it reads none of them, a filter of the row's context alone.
 */
export interface Condition {
	readonly fields: ReadonlyArray<LawField>
	readonly holds: (value: (field: LawField) => Expr) => Expr
}

/** What restricts the rows a write of a relation may reach: the entry it is written through and the claims it is held
 * to (write/frontend/compile.ts ActionInfo `entry`, `claims`). */
export interface Restricting {
	readonly entry: Via
	readonly claims: ClaimsCheck
}

declare const wholeBrand: unique symbol

/** A write's restricting proved to hold no membership (`restrictionOf`): a whole entry, or one whose filter is none, and
 * no claims. Only such a write's statements may reach its relation's rows held to nothing, an ON CONFLICT DO UPDATE's
 * arbitration among them (`wholeReach`). */
export type Whole = Restricting & { readonly [wholeBrand]: true }

const wholeMint = nominal<Restricting, Whole>()

/** Whether a write through `restricting` holds its rows to a membership (`held`) or to none (`whole`, `Whole`). */
export type Restriction =
	| { readonly kind: "whole"; readonly whole: Whole }
	| { readonly kind: "held" }

/** The restriction of a write through `restricting` (`Restriction`). */
export const restrictionOf = (restricting: Restricting): Restriction =>
	restricting.claims.kind === "none" && viaRows(restricting.entry).kind === "every"
		? { kind: "whole", whole: wholeMint(restricting) }
		: { kind: "held" }

/** The installed names a membership is rendered by: the write's, and the tables, which a filter lowers against. */
const installedNames = (w: WriteContext): PhysicalNames => ({
	...w.names,
	relation: w.access[tableOf]
})

/**
 * The claims membership of a write held to the role's claims as a condition of a row (analysis/schema.ts
 * ClaimsMembership): its filter inline, over the relations the role reads (its lowering's names), the owner's among
 * them, which the role holds whole (schema/own.ts ownRole), over the fields its claims filter reads.
 */
export const claimsCondition = (w: WriteContext, membership: ClaimsMembership): Condition => ({
	fields: membership.fields,
	holds: (value) =>
		unwrap(
			renderFilter(membership.filter, membership.fields, `claims ${membership.target.name}`, {
				schema: w.access.base,
				names: w.access[readsOf],
				catalog: w.access.catalog,
				row: value,
				composing: composedBy(w.cx.supply)
			})
		)
})

/**
 * A filtered entry's membership as a condition of a row: its filter's own predicate over the fields it reads, or, where
 * the filter reads another relation, the role's filter function over them, which runs as the owner.
 */
export const filterCondition = (w: WriteContext, entry: FilteredEntry): Condition => {
	const { filter } = entry
	const { fields } = filter
	return filter.readsOther
		? {
				fields,
				holds: (value) => {
					const fn = checkNames(w.access.world, entry.entry).filterFunction(
						entry.entry,
						fields.map((f) => w.cx.baseTypeRef(f.type))
					)
					return qualifiedCall(
						{ kind: "qualified", schema: fn.schema, name: fn.name, volatility: "STABLE" },
						fields.map((f) => cast(value(f), w.cx.baseTypeRef(f.type)))
					)
				}
			}
		: {
				fields,
				holds: (value) =>
					unwrap(
						renderFilter(filter.query, fields, `write ${entry.entry}`, {
							schema: w.access.base,
							names: installedNames(w),
							catalog: w.access.catalog,
							row: value,
							composing: composedBy(w.cx.supply)
						})
					)
			}
}

/**
 * The memberships a write through `restricting` holds each row to (see the header), each a condition of the row: the
 * claims membership (`claimsCondition`), then a filtered entry's (`filterCondition`); none for a write held to neither.
 */
const membershipsOf = (w: WriteContext, restricting: Restricting): ReadonlyArray<Condition> => {
	const claims = restricting.claims
	const claimed = claims.kind === "claimed" ? [claimsCondition(w, claims.membership)] : []
	const rows = viaRows(restricting.entry)
	switch (rows.kind) {
		case "every":
			return claimed
		case "filtered":
			return [...claimed, filterCondition(w, rows.entry)]
	}
}

/** The role's names a filtered entry's filter function and probes are named by: only a role writes through a filtered
 * entry. */
const checkNames = (world: WriteWorld, entry: string): CheckNames => {
	switch (world.kind) {
		case "reality":
			return defect(
				`the membership of ${entry} in reality's write: only a role writes through a query entry`
			)
		case "role":
			return world.names
	}
}

/** The names of the role a write through `entry`, a filtered entry, compiles as (`checkNames`). */
export const checkNamesOf = (w: WriteContext, entry: string): CheckNames =>
	checkNames(w.access.world, entry)

declare const reachBrand: unique symbol

/** Why a statement reaches a relation (see the header): an action's facts, held to its memberships (`held`) or to none
 * (`whole`, Whole), or a law's rows (`law`). */
export type ReachKind = "whole" | "held" | "law"

/** The reach of an action's own statements (`actionReach`). */
export type ActionReach = Reach<"whole" | "held">

/**
 * A stored relation as a write's statements may reach it (see the header): its name, and, behind this module's symbol,
 * its table and the memberships each row it reaches is held to, none for a law's reach or a whole write's.
 */
export interface Reach<K extends ReachKind = ReachKind> {
	readonly [reachBrand]: K
	readonly relation: string
	readonly [tableOf]: {
		readonly table: ObjectName
		readonly held: ReadonlyArray<Condition>
		/** What tells two reaches of the relation apart where a statement is shared (`reachKey`). */
		readonly key: ReadonlyArray<KeyPart>
	}
}

type Unbranded = Omit<Reach, typeof reachBrand>

const actionMint = nominal<Unbranded, ActionReach>()
const wholeReachMint = nominal<Unbranded, Reach<"whole">>()
const lawMint = nominal<Unbranded, Reach<"law">>()

const tableIn = (w: WriteContext, relation: string): ObjectName => {
	const name = w.access[tableOf](relation)
	return { schema: name.schema, name: name.name }
}

/** What a reach through `restricting` is keyed by where a statement is shared (`reachKey`): the name of the entry it is
 * written through and of the entry its claims refuse under, each a text, so two compiles of one write share alike. */
const restrictingKey = (restricting: Restricting): ReadonlyArray<KeyPart> => [
	restricting.entry.kind === "entry" ? `entry ${restricting.entry.entry.entry}` : "whole",
	restricting.claims.kind === "claimed" ? `claimed ${restricting.claims.entry}` : "unclaimed"
]

/** The reach of an action's own statements of `relation`, held to the entry it writes through and its claims. */
export const actionReach = (
	w: WriteContext,
	relation: string,
	restricting: Restricting
): ActionReach =>
	actionMint({
		relation,
		[tableOf]: {
			table: tableIn(w, relation),
			held: membershipsOf(w, restricting),
			key: restrictingKey(restricting)
		}
	})

/** The reach of an action's own statements of `relation` through a whole write (`Whole`), held to nothing. */
export const wholeReach = (w: WriteContext, relation: string, whole: Whole): Reach<"whole"> =>
	wholeReachMint({
		relation,
		[tableOf]: { table: tableIn(w, relation), held: [], key: restrictingKey(whole) }
	})

/**
 * The law a statement reaches a relation's rows for (see the header), each by the IR fact that states it, never by a
 * relation's name: a family's member rows (its appends, edits, redraws, seams and recounts) or owner rows (its counts,
 * ends and the copies its changes fire), the member a copy hop writes, a family statement's appended or edited member,
 * a merged write of a relation, a keyset's hop or flagged rows, a unit's root or a relation below it, and the unique
 * objects an insertion's probe arbitrates.
 */
export type Law =
	| { readonly kind: "member"; readonly family: Family }
	| { readonly kind: "owner"; readonly family: Family }
	| { readonly kind: "copy"; readonly into: CopyInto }
	| { readonly kind: "appended"; readonly member: AppendedMember }
	| { readonly kind: "edited"; readonly member: EditedMember }
	| { readonly kind: "merged"; readonly prep: MergedPrep }
	| { readonly kind: "hop"; readonly hop: Hop }
	| { readonly kind: "flagged"; readonly flagged: Flagged }
	| { readonly kind: "unit"; readonly unit: UnitDelete }
	| { readonly kind: "below"; readonly below: UnitBelow }
	| { readonly kind: "unique"; readonly relation: RelationInfo }

/** The relation whose rows `law` reaches. */
const lawRelation = (law: Law): string => {
	switch (law.kind) {
		case "member":
			return law.family.member.name
		case "owner":
			return law.family.owner.name
		case "copy":
			return law.into.fired.hop.family.member.name
		case "appended":
		case "edited":
			return law.member.relation.name
		case "merged":
			return law.prep.relation.name
		case "hop":
			return law.hop.kind === "group" ? law.hop.family.member.name : law.hop.relation.name
		case "flagged":
			return law.flagged.access.relation.name
		case "unit":
			return law.unit.relation.name
		case "below":
			return law.below.relation.name
		case "unique":
			return law.relation.name
	}
}

/** The reach of a law's statements (`Law`), held to nothing (see the header). */
export const lawReach = (w: WriteContext, law: Law): Reach<"law"> => {
	const relation = lawRelation(law)
	return lawMint({ relation, [tableOf]: { table: tableIn(w, relation), held: [], key: [] } })
}

/** What a statement shared by its inputs keys `reach` by (insert/input.ts inputSharing): the entry and the claims an
 * action's is held to, none for a law's, so two statements of one input share only where they reach alike. */
export const reachKey = (reach: Reach): ReadonlyArray<KeyPart> => reach[tableOf].key

/** The memberships of `reach` over the stored row under `alias`, each a conjunct: none where it is held to none. A
 * statement that reaches its rows through a law's join (write/family/keyset.ts) states them beside its own conditions. */
export const heldAt = (w: WriteContext, reach: Reach, alias: string): ReadonlyArray<Expr> =>
	reach[tableOf].held.map((c) => c.holds((f) => col(alias, w.names.column(reach.relation, f.name))))

/**
 * `conditions` over the stored row under `alias`, each evaluated only at a row `reach` holds: `CASE WHEN <every
 * membership> THEN <the conditions> ELSE false END`, PostgreSQL evaluating a CASE's result only where its condition
 * holds, so a condition that may raise (a filter's cast, a division) never runs at a row outside the reach and no error
 * shows that row; the conditions alone where it holds the row to none. A statement states it beside the reach's own
 * membership (storedDelete), whose conjuncts its planner orders freely.
 */
export const heldFirst = (
	w: WriteContext,
	reach: Reach,
	alias: string,
	conditions: ReadonlyArray<Expr>
): ReadonlyArray<Expr> => {
	const held = heldAt(w, reach, alias)
	return isNonEmpty(held) && isNonEmpty(conditions)
		? [
				{
					kind: "case",
					whens: [{ when: and(held), result: and(conditions) }],
					else: lit.bool(false)
				}
			]
		: conditions
}

/** A read of `reach`'s stored rows under `alias`: its FROM source, and the conditions every row it reads meets, which
 * its reader states beside its own in the WHERE or ON of the level it reads them in. */
export interface Scan {
	readonly source: FromSource
	readonly held: ReadonlyArray<Expr>
}

/** The rows of `reach` read under `alias` (`Scan`). */
export const scanOf = (w: WriteContext, reach: Reach, alias: string): Scan => {
	const { table: t } = reach[tableOf]
	return { source: table(t.schema, t.name, alias), held: heldAt(w, reach, alias) }
}

/**
 * The rows a borrow's lookup reads (write/borrow/plan.ts lookupIn) under `alias`: the site's relation's every row at the
 * lock's key, as the lock's law reads them, its table (`table`) or, where the member's queries read it through the
 * role's world, by the names they read it by (`member`), a view that holds every row of it (core/certificate.ts
 * KeySite).
 */
export const lookupScan = (
	w: WriteContext,
	site: LookupSite,
	held: "table" | "member",
	alias: string
): FromSource => {
	const t =
		held === "table" ? w.access[tableOf](site.relation) : w.access[readsOf].relation(site.relation)
	return table(t.schema, t.name, alias)
}

/**
 * A read-back's delta relation's facts as the role reads them (write/carriers/carriers.ts FactsSource): through the
 * entry it writes the relation by, its stored rows held to the entry (`actionReach`), or, read whole, through the
 * lowering's names, reality's table or the role's view of its whole entry, which holds its world.
 */
export const deltaScan = (
	w: WriteContext,
	delta: Extract<NamedDelta, { readonly kind: "relation" }>,
	alias: string
): Scan => {
	switch (delta.via.kind) {
		case "entry":
			return scanOf(
				w,
				actionReach(w, delta.relation.name, { entry: delta.via, claims: { kind: "none" } }),
				alias
			)
		case "whole": {
			const t = w.access[readsOf].relation(delta.relation.name)
			return { source: table(t.schema, t.name, alias), held: [] }
		}
	}
}

/** The rows of a law's relation read under `alias`: its FROM source alone, since a law's reach holds no condition. */
export const lawScan = (w: WriteContext, law: Law, alias: string): FromSource =>
	scanOf(w, lawReach(w, law), alias).source

/** A DELETE of `reach`'s rows, its WHERE also every membership over the target row. */
export const storedDelete = (
	w: WriteContext,
	reach: Reach,
	statement: Omit<Delete, "kind" | "table">
): Delete => ({
	kind: "delete",
	...statement,
	table: reach[tableOf].table,
	where: [...statement.where, ...heldAt(w, reach, statement.alias)]
})

/** An UPDATE of `reach`'s rows, its WHERE also every membership over the target row. */
export const storedUpdate = (
	w: WriteContext,
	reach: Reach,
	statement: Omit<Update, "kind" | "table">
): Update => ({
	kind: "update",
	...statement,
	table: reach[tableOf].table,
	where: [...statement.where, ...heldAt(w, reach, statement.alias)]
})

/**
 * An INSERT into `reach`: its rows are facts a precheck held to every membership, so the INSERT states none. Its ON
 * CONFLICT, where it has one, selects or skips the rows it meets, which its verdict judges (`outsideOf`), and updates
 * none: an ON CONFLICT DO UPDATE is `storedUpsert`'s.
 */
export const storedInsert = (reach: Reach, statement: Untabled<Insert, InsertMeeting>): Insert => ({
	kind: "insert",
	...statement,
	table: reach[tableOf].table
})

/**
 * An INSERT ... ON CONFLICT DO UPDATE into `reach`, a whole write's (`wholeReach`): its arbitration updates every
 * occupant it meets at a key, holding none to a membership, so a reach held to one cannot take it.
 */
export const storedUpsert = (reach: Reach<"whole">, statement: Untabled<Insert>): Insert => ({
	kind: "insert",
	...statement,
	table: reach[tableOf].table
})

/** An ON CONFLICT that updates no row it meets: none, or a DO NOTHING or DO SELECT at its arbiter. */
export type InsertMeeting =
	| { readonly kind: "none" }
	| {
			readonly kind: "columns"
			readonly columns: NonEmptyReadonlyArray<string>
			readonly action: Exclude<ConflictAction, { readonly kind: "doUpdate" }>
	  }
	| {
			readonly kind: "constraint"
			readonly constraint: string
			readonly action: Exclude<ConflictAction, { readonly kind: "doUpdate" }>
	  }

/** A statement record without its kind and its table, each arm of a union apart, which an exit states; an INSERT's ON
 * CONFLICT held to `C`. */
type Untabled<T, C = OnConflict> = T extends unknown
	? Omit<T, "kind" | "table" | "onConflict"> &
			("onConflict" extends keyof T ? { readonly onConflict: C } : unknown)
	: never

/** A keyed probe of `reach`'s stored rows (sql/ast.ts FromSource `probe`): every membership over the probed row
 * among its filter, or none, for an arbitration (`arbiter`), whose every row met its verdict judges (`outsideOf`). */
export const probeOf = (
	w: WriteContext,
	reach: Reach,
	probe: Omit<Extract<FromSource, { readonly kind: "probe" }>, "kind" | "table">,
	reads: "held" | "arbiter"
): FromSource => ({
	kind: "probe",
	...probe,
	table: reach[tableOf].table,
	filter: reads === "held" ? [...probe.filter, ...heldAt(w, reach, probe.inner)] : probe.filter
})

/**
 * A stored row a write's arbitration met at a key it requested, as its verdict reads it (`outsideOf`): its fields, read
 * by `value`, and the fields at which it is its request, those its arbitration equates with the request's (the arbiter's
 * equal fields, a whole key's every field), each the value the request states there.
 */
export interface MetRow {
	readonly requested: ReadonlyArray<LawField>
	readonly value: (field: LawField) => Expr
}

/**
 * The condition a stored row `met`, which an arbitration met at a requested key, lies outside `reach`: one condition,
 * the negation of every membership that reads a field at which the row may differ from its request, under which its
 * verdict refuses the arbiter key's law; none where it is held to none, or where every membership reads only fields at
 * which the row is its request. Such a membership holds of the row exactly as it holds of the request, which the
 * action's precheck held to it over the same values before any statement of the action writes (write/entry/precheck.ts
 * buildEntryCheck, its admission's fill alike), so it is a provable check, which emits nothing. The condition stands in
 * a refusal arm's WHERE, under the arm's NOT and the guard's NOT EXISTS, so every read a membership makes reaches its
 * statement positive (write/entry/precheck.ts).
 */
export const outsideOf = (reach: Reach, met: MetRow): ReadonlyArray<Expr> => {
	const differing = reach[tableOf].held.filter((c) =>
		c.fields.some((f) => !met.requested.some((r) => r.name === f.name))
	)
	return isNonEmpty(differing) ? [not(and(mapNonEmpty(differing, (c) => c.holds(met.value))))] : []
}
