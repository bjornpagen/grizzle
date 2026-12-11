/** What the property of view-identity.test.ts reads: its space, the schema's versions and the stored tables they draft. */

import { defined } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Number as Num, Option, Order } from "effect"
import { readSnapshot } from "#adapter/boundary/snapshot.ts"
import { compareIdentities, type Identity, identity } from "#compiler/core/identity.ts"
import type { Slot, Step } from "#compiler/deploy/diff/plan.ts"
import { writeSnapshot } from "#compiler/deploy/snapshot/build.ts"
import type {
	DeploySnapshot,
	PriorSnapshot,
	InstallationState
} from "#compiler/deploy/snapshot/types.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { derived, key, on, relation, schema, unit } from "#compiler/public/schema.ts"
import type { CreateIndex, CreateStoredTable, Expr } from "#compiler/sql/ast.ts"
import { lit, types, rowCount } from "#compiler/sql/build.ts"
import { succeeded } from "#test/support/assert.ts"
import { servedOver } from "#test/support/compiled-served.ts"
import {
	asDrafted,
	type CompileOver,
	compile,
	draftChain,
	fromEmpty,
	fromSnapshot,
	noDeclarations
} from "#test/support/migrate/kit.ts"

/** A stored derived relation of the schema: Ones and Twos over T, at level 1, and Fives over Ones, at level 2. */
export const views = ["Ones", "Twos", "Fives"] as const
export type View = (typeof views)[number]

/** Each stored relation's derived level. */
const levels: Readonly<Record<View, number>> = { Ones: 1, Twos: 1, Fives: 2 }

/**
 * `some` in the install order of a version's stored tables (`identities`): level by level, the tables of one level in
 * the order of the identities their names are minted from, each its canonical form's (core/identity.ts view, its form's
 * digest), as the installation orders a hashed name (physical/obligations/graph.ts), never by the name's own digest,
 * which is no order: two of one level stand in an order no relation's name decides.
 */
export const inInstallOrder = (
	identities: ReadonlyMap<View, Identity<"view">>,
	some: ReadonlyArray<View>
): ReadonlyArray<View> => {
	const minted = (view: View): Identity<"view"> =>
		defined(identities.get(view), `${view}'s canonical identity`)
	return Arr.sort(
		some,
		Order.combine(
			Order.mapInput(Order.Number, (view: View) => levels[view]),
			Order.mapInput(
				(x: Identity<"view">, y: Identity<"view">) => Num.sign(compareIdentities(x, y)),
				minted
			)
		)
	)
}

/**
 * What the second version changes: nothing; how Ones is lowered alone, its installed definition another lowering's of
 * the same definition (`lowering`), or one that calls a function of its schema the target no longer holds, as an
 * earlier lowering's helper the new one does without (`gone`); a key of T's `b`, which Ones and Twos then hold too
 * (`key`); Ones' definition; Twos'; or Fives', the stored relation above Ones.
 */
const changes = ["none", "lowering", "gone", "key", "Ones", "Twos", "Fives"] as const
export type Change = (typeof changes)[number]

export const changeGen: Gen<Change> = (s) => s.draw(element(changes))

/** The stored tables a change creates again, by the schema's own reads, in install order: each whose meaning or primary
 * key it changes, or whose installed definition reads what the target no longer holds, and every one above one, whose
 * definition names it. A lowering alone changes neither; T's key of `b` yields no other row, and though it is a key of
 * Ones and Twos too, narrower than their (doc, at), a stored table's primary key is its narrowest proven key that holds
 * its unit, (doc, at), the unit's fields first (analysis/theory/theory.ts storedPrimaryKey), so theirs stays and they
 * gain b's unique index beside it. */
export const recreatedBy = (change: Change): ReadonlyArray<View> => {
	switch (change) {
		case "none":
		case "lowering":
		case "key":
			return []
		case "gone":
		case "Ones":
			return ["Ones", "Fives"]
		case "Twos":
			return ["Twos"]
		case "Fives":
			return ["Fives"]
	}
}

/**
 * The schema at `version`: T's facts by document and place, in the unit Document, keyed by the document; Ones, those
 * of T whose `a` is one, and Twos, whose `a` is two, each stored at level 1; Fives, those of Ones whose `b` is five,
 * stored at level 2. The second version holds the change of a definition, Ones' `a` three, Twos' four or Fives' `b`
 * six, or T's key of `b`. And the one served read of it, of T's facts at an `a` the call gives (`byA`), which asks the
 * installation for T's index on `a`: a data step asks no index of its own (physical/ddl/recheck.ts), so Ones' and Twos'
 * fills read T through that one, which the draft creates before them.
 */
const versionOf = (change: Change, version: "first" | "second") => {
	const changed = (c: Change): boolean => version === "second" && change === c
	const T = relation("T", { doc: int4, at: int4, a: int4, b: int4 }, ["doc", "at"])
	const Document = unit("Document", { doc: int4 }, "keyed")
	const Base = schema(
		"view_identity",
		[T],
		changed("key") ? [Document, key(on(T, "b"))] : [Document]
	)
	const byA = query(Base).rule((r) => {
		const { doc, at, a, b } = v(T, "t")
		return r
			.match(T, { doc, at, a, b })
			.where(Logic.eq(a, param("a", int4)))
			.find({ doc, at, b })
	})
	const selected = (a: number) =>
		query(Base).rule((r) => {
			const { doc, at, b } = v(T, "t")
			return r.match(T, { doc, at, a, b }).find({ doc, at, b })
		})
	const Ones = derived("Ones", selected(changed("Ones") ? 3 : 1))
	const Twos = derived("Twos", selected(changed("Twos") ? 4 : 2))
	const Level1 = schema.extend([Base], "view_identity_1", [Ones, Twos], [])
	const Fives = derived(
		"Fives",
		query(Level1).rule((r) => {
			const { doc, at } = v(Ones, "ones")
			return r.match(Ones, { doc, at, b: changed("Fives") ? 6 : 5 }).find({ doc, at })
		})
	)
	return { schema: schema.extend([Level1], "view_identity_2", [Fives], []), programs: { byA } }
}

/** The schema at `version` (versionOf). */
const schemaOf = (change: Change, version: "first" | "second") => versionOf(change, version).schema

/**
 * What a version's draft is compiled under: as generate drafts its schema serving its one read (versionOf `byA`),
 * through its full world's login (test/support/compiled-served.ts servedOver).
 */
const servingOf = (at: ReturnType<typeof versionOf>): CompileOver => ({
	...asDrafted,
	...servedOver(at.schema, at.programs)
})

/** The stored relation a stored table's name names, by the identifier its derived relation's record gives it. */
const viewNamed = (snapshot: Pick<InstallationState, "theory">, name: string): View =>
	defined(
		Option.getOrUndefined(
			Arr.findFirst(views, (view) => snapshot.theory.relations[view]?.ident === name)
		),
		`a view of the schema, not ${name}`
	)

/** Each stored relation's CREATE TABLE as `snapshot` records it. */
export const recordedViews = (
	snapshot: Pick<InstallationState, "manifest" | "theory">
): ReadonlyMap<View, CreateStoredTable> =>
	new Map(
		Arr.flatMap(snapshot.manifest.objects, (o) => {
			const [create] = o.ddl
			return create?.kind === "createStoredTable"
				? [[viewNamed(snapshot, create.name.name), create] as const]
				: []
		})
	)

/** How an earlier lowering installed Ones: under OFFSET 0, which keeps every row, or under an OFFSET a function of its
 * schema computes, which the target no longer holds. */
type Relowering = "lowering" | "gone"

/** The OFFSET of Ones' query in `schema`, as `relowering` installed it. */
const offsetOf = (relowering: Relowering, schema: string): Expr => {
	switch (relowering) {
		case "lowering":
			return lit.int(0, types.bigint)
		case "gone":
			return {
				kind: "call",
				fn: { kind: "qualified", schema, name: "earlier_helper", volatility: "IMMUTABLE" },
				args: [],
				star: false,
				distinct: false,
				orderBy: [],
				withinGroup: [],
				over: undefined
			}
	}
}

/** `snapshot` with Ones recorded as an earlier lowering of its definition installed it (Relowering). */
const relowered = (snapshot: DeploySnapshot, relowering: Relowering): DeploySnapshot => {
	const ident = defined(snapshot.theory.relations["Ones"], "Ones' record").ident
	return {
		...snapshot,
		manifest: {
			...snapshot.manifest,
			objects: Arr.map(snapshot.manifest.objects, (o) => {
				const [create, ...rest] = o.ddl
				return create?.kind === "createStoredTable" && create.name.name === ident
					? {
							...o,
							ddl: [
								{
									...create,
									query: {
										...create.query,
										offset: rowCount(offsetOf(relowering, create.name.schema))
									}
								},
								...rest
							]
						}
					: o
			})
		}
	}
}

/** A stored table a draft's step creates or fills, with the step's slot. */
interface ViewStep {
	readonly view: View
	readonly slot: Slot
}

/**
 * What one draft does to the stored tables, in step order, the snapshot it continues and the one it leaves, the
 * identity each stored table of its version is named from (`inInstallOrder`), and the plan advice its meta.json records
 * of each file's transaction (deploy/render/advise.ts), in file order.
 */
export interface ViewDraft {
	readonly created: ReadonlyArray<ViewStep>
	readonly filled: ReadonlyArray<ViewStep>
	readonly steps: number
	readonly previous: PriorSnapshot
	readonly snapshot: DeploySnapshot
	readonly identities: ReadonlyMap<View, Identity<"view">>
	readonly advice: ReadonlyArray<string>
}

/**
 * The name of the index `snapshot` installs on T whose first key is `a`, the column each of Ones' and Twos' fills binds
 * at a constant: the index the served read asks (versionOf `byA`), which such a fill reads T through, a data step asking
 * none of its own.
 */
export const indexOfA = (snapshot: DeploySnapshot): string =>
	defined(
		Option.getOrUndefined(
			Arr.findFirst(
				Arr.flatMap(snapshot.manifest.objects, (o) => o.ddl),
				(s): s is CreateIndex =>
					s.kind === "createIndex" &&
					s.table.name === snapshot.theory.relations["T"]?.ident &&
					s.keys[0].key.kind === "column" &&
					s.keys[0].key.column === "a"
			)
		),
		"an index of T whose first key is a"
	).name

const viewDraft = (
	previous: PriorSnapshot,
	snapshot: DeploySnapshot,
	steps: ReadonlyArray<Step>,
	identities: ReadonlyMap<View, Identity<"view">>,
	advice: ReadonlyArray<string>
): ViewDraft => {
	const statements = Arr.flatMap(steps, (step) =>
		step.draft.kind === "statement" ? [{ slot: step.slot, statement: step.draft.statement }] : []
	)
	return {
		created: Arr.flatMap(statements, ({ slot, statement }) =>
			statement.kind === "createStoredTable"
				? [{ view: viewNamed(snapshot, statement.name.name), slot }]
				: []
		),
		filled: Arr.flatMap(statements, ({ slot, statement }) =>
			statement.kind === "fillStored"
				? [{ view: viewNamed(snapshot, statement.table.name), slot }]
				: []
		),
		steps: steps.length,
		previous,
		snapshot,
		identities,
		advice
	}
}

/** The identity each stored relation of `desc` is named from: its canonical form's (analysis/derived/canonical.ts). */
const identitiesOf = (desc: ReturnType<typeof schemaOf>): ReadonlyMap<View, Identity<"view">> => {
	const checked = compile(desc, asDrafted).checked
	return new Map(
		Arr.map(views, (view) => [view, identity.view(checked.canonicalOf(view).digest)] as const)
	)
}

/** The two drafts of `change`: the first version's from no installation, and the second's over the first's snapshot as
 * its committed files read, with Ones relowered (`relowered`) where the change is an earlier lowering's. */
export const viewDrafts = (
	change: Change
): { readonly first: ViewDraft; readonly second: ViewDraft } => {
	const firstVersion = versionOf(change, "first")
	const [first] = draftChain(
		[{ desc: firstVersion.schema, options: servingOf(firstVersion), declared: noDeclarations }],
		fromEmpty
	)
	const one = defined(first, "the first migration")
	/** The first snapshot as the next draft reads it, from the files generate wrote. */
	const committed = succeeded(readSnapshot(succeeded(writeSnapshot(one))))
	const previous =
		change === "lowering" || change === "gone"
			? relowered(committed.snapshot, change)
			: committed.snapshot
	const secondVersion = versionOf(change, "second")
	const [second] = draftChain(
		[{ desc: secondVersion.schema, options: servingOf(secondVersion), declared: noDeclarations }],
		fromSnapshot(previous)
	)
	const two = defined(second, "the second migration")
	return {
		first: viewDraft(
			one.snapshot,
			one.snapshot,
			one.plan.steps,
			identitiesOf(schemaOf(change, "first")),
			Arr.map(one.folder.meta.files, (f) => f.advice)
		),
		second: viewDraft(
			previous,
			two.snapshot,
			two.plan.steps,
			identitiesOf(schemaOf(change, "second")),
			Arr.map(two.folder.meta.files, (f) => f.advice)
		)
	}
}
