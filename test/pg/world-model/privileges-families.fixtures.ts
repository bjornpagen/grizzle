/**
 * What privileges-families.test.ts reads: a fixed schema of families, a role held to a world by its claims and to a
 * filtered query entry beside them, its programs (one per family form), the installation as a template, the instance a
 * case draws, and the serial outcome of each program, the fill reference's (test/support/families/fill.ts).
 *
 * The schema is fill.ts's specification `spec`, laid out over the world (every key leads with `world`, one unit over it):
 * R0, an owner of an ordered family of R1 (family 0) and a counted family of R2 (family 1); R3, a tree (family 2); R4, a
 * plain relation; and R5, an owner of a counted family of R6 (family 3), keyed beside its primary key by (world, v), so a
 * put of its `v` may move a unique value, where R0's put is folded into its family's recount, which moves none. Every
 * relation is mutable.
 *
 * The role `editor` holds R0, R1, R2 and R3 whole and writes them, and holds R4 only through the query entry `W4`, the rows
 * of R4 whose `v` is at least 0, which it writes. Its scope binds the world unit to the claim `Session.world`. So a row is
 * outside the editor's world two ways: a row of another world (the claims), and a row of R4 in its own world whose `v` is
 * below 0 (W4's filter). `staff`, of its own login, holds and writes every relation whole and seeds both worlds.
 *
 * A case draws an instance of world A, the editor's, and states world B, a mirror of it (the same rows at the same ids,
 * keys and values), so every query the editor's programs read matches a row of B wherever it matches one of A, and every
 * R4 row of A outside W4 carries a value no other row holds (`outsideV`), so its leak is visible.
 */
import { defined } from "@bjornpagen/testing/assert"
import { type Gen, int } from "@bjornpagen/testing/gen"
import { Array as Arr, Option, Record as Rec } from "effect"
import { typeLabel } from "#compiler/ir/scalar.ts"
import { login } from "#compiler/program/workload/login.ts"
import { workload } from "#compiler/program/workload/value.ts"
import { int8 } from "#compiler/public/fields.ts"
import { param } from "#compiler/public/query.ts"
import {
	type AnySchema,
	context,
	schema,
	type Statement,
	wholeEntriesOf,
	wholeWritesOf
} from "#compiler/public/schema.ts"
import { logicValue } from "#compiler/query/build/logic.ts"
import { queryOver, varsOver } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import { describedField } from "#compiler/schema/protocol.ts"
import { keyBuilder, onBuilder } from "#compiler/schema/statements.ts"
import { roleBuilder as role } from "#compiler/schema/world.ts"
import type { AnyRelation } from "#compiler/types/schema/relation.ts"
import type { EntryValue, RoleWrites } from "#compiler/types/schema/world.ts"
import { changeSetOver as ChangeSet } from "#compiler/write/changeset/value.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import {
	buildFill,
	fieldsOf,
	type FillSpec,
	type InstanceRow,
	instanceFacts,
	insertedRelations,
	membershipIn,
	noGeneration,
	relationName,
	rootEntries,
	uuidOfRow,
	worldEntry,
	type WrittenRow,
	writtenRows
} from "#test/support/families/fill.ts"
import { Id } from "#test/support/ids.ts"
import { generatedTemplate } from "#test/support/install-migrate.ts"
import { leadingHeadings } from "#test/support/open.ts"

/** The schema's specification (see the module's header). */
export const spec: FillSpec = {
	relations: [
		{ generated: noGeneration, mutable: true },
		{ generated: noGeneration, mutable: true },
		{ generated: noGeneration, mutable: true },
		{ generated: noGeneration, mutable: true },
		{ generated: noGeneration, mutable: true },
		{ generated: noGeneration, mutable: true },
		{ generated: noGeneration, mutable: true }
	],
	families: [
		{ kind: "ordered", owner: 0, member: 1, fold: "none" },
		{ kind: "counted", owner: 0, member: 2, fold: "none" },
		{ kind: "tree", owner: 3, member: 3, fold: "none" },
		{ kind: "counted", owner: 5, member: 6, fold: "none" }
	],
	copies: [],
	steps: [],
	units: "world"
}

/** The relations by their place in `spec`. */
export const owner = 0
export const ordered = 1
export const counted = 2
export const treeRel = 3
export const plain = 4
export const keyed = 5
export const keyedMember = 6

/** The families by their place in `spec`. */
const orderedFamily = 0
const countedFamily = 1
const treeFamily = 2
const keyedFamily = 3

/** World A, the editor's, the reference writer's own world (fill.ts worldEntry), and world B, a mirror of it outside. */
export const worldA: string = worldEntry[1]
export const worldB = "00000000-0000-4000-8000-0000000000bb"

/** The world unit's name, as fill.ts's layout opens it (test/support/open.ts leadingUnits). */
const unitName: string = defined(
	leadingHeadings(
		[{ name: relationName(owner), fields: { world: Id }, primaryKey: ["world"] }],
		(type, at) => typeLabel(describedField(type, at).scalar)
	)[0],
	"the world unit"
).name

/** A tree root's text, as fill.ts declares it on R3. */
const rootTextParam = defined(fieldsOf(spec, 3)["d2"], "R3's root text")

/** The claim of a world's editor. */
const Session = context.claims("Session", { world: Id })

/** The programs of the editor, one per family form the property requires (see the test's header). */
export type ProgramName =
	| "foldedPut"
	| "replace"
	| "recount"
	| "unitOwner"
	| "unitTree"
	| "anchored"
	| "collide"

export const programNames: Arr.NonEmptyReadonlyArray<ProgramName> = [
	"foldedPut",
	"replace",
	"recount",
	"unitOwner",
	"unitTree",
	"anchored",
	"collide"
]

/** The name of the editor's query entry over R4. */
export const w4 = "W4"

/** The schema under the declared name `name`, its roles, logins and programs. */
export const familiesAt = (name: string) => {
	const built = buildFill(spec)
	const rel = (r: number): AnyRelation => defined(built.relations[relationName(r)], `R${r}`)
	const statements: ReadonlyArray<Statement> = [
		...built.statements,
		keyBuilder(onBuilder(rel(keyed), ["world", "v"]), [])
	]
	const base: AnySchema = schema(name, Rec.values(built.relations), statements)
	/** The world the editor's claims name: the world unit's key. */
	const worlds = queryOver(base).rule((r: RuleValue) => {
		const s = varsOver(Session, "s")
		return r.match(Session, { world: s["world"] }).find({ world: s["world"] })
	})
	/** R4's rows whose `v` is at least 0. */
	const entry = queryOver(base).rule((r: RuleValue) => {
		const x = varsOver(rel(plain), "x")
		return r
			.match(rel(plain), { world: x["world"], id: x["id"], v: x["v"] })
			.where(logicValue.ge(x["v"], 0n))
			.find({ world: x["world"], id: x["id"], v: x["v"] })
	})
	const entries: Readonly<Record<string, EntryValue>> = {
		...Rec.remove(wholeEntriesOf(base), relationName(plain)),
		[w4]: entry
	}
	const writes: RoleWrites = {
		[relationName(owner)]: "write",
		[relationName(ordered)]: "write",
		[relationName(counted)]: "write",
		[relationName(treeRel)]: "write",
		[relationName(keyed)]: "write",
		[relationName(keyedMember)]: "write",
		[w4]: "write"
	}
	const editor = role(base, "editor", entries, {
		writes,
		contexts: [Session],
		scope: { [unitName]: worlds }
	})
	const relations: Readonly<Record<string, unknown>> = editor.relations
	const held = (r: number): unknown => defined(relations[relationName(r)], `the editor's R${r}`)
	const heldW4: unknown = defined(relations[w4], "the editor's W4")
	const empty = () => ChangeSet.empty(editor)
	/** The editor's rows of W4 whose `v` is at most a parameter. */
	void queryOver // A1WIT-TEMP
	const upTo0 = () =>
		queryOver(editor).rule((r: RuleValue) => {
			const x = varsOver(heldW4, "x")
			return r
				.match(Session, { world: x["world"] })
				.match(heldW4, { world: x["world"], id: x["id"], v: x["v"] })
				.where(logicValue.le(x["v"], param("most", int8)))
				.find({ world: x["world"], id: x["id"], v: x["v"] })
		})
	const programs: Readonly<Record<ProgramName, unknown>> = {
		foldedPut: empty().put(held(owner), []).insert(held(counted), []),
		replace: empty().put(held(keyed), []),
		recount: empty().delete(held(ordered), []).delete(heldW4, []),
		unitOwner: empty().deleteWhere({
			[relationName(owner)]: { world: param("world", Id), v: param("v", int8) }
		}),
		unitTree: empty().deleteWhere({
			[relationName(treeRel)]: {
				world: param("world", Id),
				d2: param("d2", rootTextParam),
				d2p: param("d2p", rootTextParam)
			}
		}),
		anchored: empty().delete(heldW4, []), // A1WIT-TEMP
		collide: empty().insert(heldW4, [])
	}
	const staff = role(base, "staff", wholeEntriesOf(base), {
		writes: wholeWritesOf(base),
		contexts: [],
		scope: {}
	})
	const staffRelations: Readonly<Record<string, unknown>> = staff.relations
	const seed = Arr.reduce(insertedRelations(spec), ChangeSet.empty(staff), (cs, r) =>
		cs.insert(defined(staffRelations[relationName(r)], `staff's R${r}`), [])
	)
	return {
		base,
		editor,
		staff,
		programs,
		lab: login(base, "lab", [editor], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [workload(editor, programs)]
		}),
		desk: login(base, "desk", [staff], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [workload(staff, { seed })]
		}),
		relation: rel
	}
}

/**
 * The installation as `grizzle generate` drafts and serves it, both logins, installed once per member, each case a
 * clone of its own.
 */
export const familiesTemplate = generatedTemplate({
	declaredIn: import.meta,
	name: "outside families",
	content: {
		schema: "families",
		logins: ["lab: an editor held to its world and to W4", "desk: staff, every relation whole"]
	},
	build: (name) => {
		const s = familiesAt(name)
		return { schema: s.base, logins: [s.lab, s.desk] }
	},
	ambient: ordinarySession
})

/** The value of R4's row `id` outside W4: below 0, and no other row's (see the module's header). */
export const outsideV = (id: number): bigint => BigInt(-1000 - id)

/** A drawn case: world A's instance and the drawn parts of each program's call (see `familiesCaseGen`). */
export interface FamiliesCase {
	readonly rows: ReadonlyArray<InstanceRow>
	/** foldedPut: the first owner's new `v`, and the counted members appended under it. */
	readonly fold: {
		readonly owner: number
		readonly v: bigint
		readonly appended: ReadonlyArray<InstanceRow>
	}
	/** replace: the two owners of R5 whose `v`s swap. */
	readonly swap: readonly [number, number]
	/** recount: the ordered member deleted, and the row of R4 outside W4 whose fact a delete through W4 states. */
	readonly recount: { readonly member: number; readonly outside: number }
	/** unitOwner: the owner deleted by its `v`, one of no other program's. */
	readonly unitOwner: number
	/** unitTree: the root deleted by its root fields. */
	readonly unitTree: number
	/** anchored: the greatest `v` of W4's rows deleted. */
	readonly most: bigint
	/** collide: a fact through W4 at the key of a row of R4 outside W4, with a `v` of its own inside it. */
	readonly collide: { readonly outside: number; readonly v: bigint }
}

/** An instance row of `relation` with no family. */
const plainRow = (relation: number, id: number, v: bigint): InstanceRow => ({
	relation,
	id,
	v,
	memberOf: []
})

/**
 * A case: three owners, their `v`s ten apart so a swap moves a unique value; ordered and counted members under them, the
 * first owner holding at least one of each; one or two trees of a root, children and grandchildren; R4's rows inside W4
 * (`v` 0 to 3) and outside it (`outsideV`), at least one of each.
 */
export const familiesCaseGen: Gen<FamiliesCase> = (source) => {
	let next = 0
	const fresh = (): number => {
		next += 1
		return next
	}
	const rows: Array<InstanceRow> = []
	const owners = Arr.map([0, 1, 2], (i) => {
		const row = plainRow(owner, fresh(), BigInt(10 * (i + 1) + source.draw(int(0, 5))))
		rows.push(row)
		return row.id
	})
	for (const [i, o] of owners.entries()) {
		const sequenced = source.draw(int(i === 0 ? 1 : 0, 2))
		for (let slot = 0; slot < sequenced; slot += 1) {
			rows.push({
				relation: ordered,
				id: fresh(),
				v: BigInt(source.draw(int(-2, 3))),
				memberOf: [{ family: orderedFamily, owner: o, slot }]
			})
		}
		const tallied = source.draw(int(i === 0 ? 1 : 0, 2))
		for (let n = 0; n < tallied; n += 1) {
			rows.push({
				relation: counted,
				id: fresh(),
				v: BigInt(source.draw(int(-2, 3))),
				memberOf: [{ family: countedFamily, owner: o, slot: 0 }]
			})
		}
	}
	const node = (parent: number | undefined, slot: number, depth: number): number => {
		const id = fresh()
		rows.push({
			relation: treeRel,
			id,
			v: BigInt(source.draw(int(-2, 3))),
			memberOf: parent === undefined ? [] : [{ family: treeFamily, owner: parent, slot }]
		})
		const children = depth >= 2 ? 0 : source.draw(int(0, 2 - depth))
		for (let s = 0; s < children; s += 1) {
			node(id, s, depth + 1)
		}
		return id
	}
	const roots = Array.from({ length: source.draw(int(1, 2)) }, () => node(undefined, 0, 0))
	const inside = source.draw(int(1, 3))
	for (let n = 0; n < inside; n += 1) {
		rows.push(plainRow(plain, fresh(), BigInt(source.draw(int(0, 3)))))
	}
	const outsides = Array.from({ length: source.draw(int(1, 2)) }, () => {
		const id = fresh()
		rows.push(plainRow(plain, id, outsideV(id)))
		return id
	})
	const swapped = Arr.map([0, 1], (i) => {
		const row = plainRow(keyed, fresh(), BigInt(10 * (i + 1) + source.draw(int(0, 5))))
		rows.push(row)
		const tallied = source.draw(int(0, 2))
		for (let n = 0; n < tallied; n += 1) {
			rows.push({
				relation: keyedMember,
				id: fresh(),
				v: BigInt(source.draw(int(-2, 3))),
				memberOf: [{ family: keyedFamily, owner: row.id, slot: 0 }]
			})
		}
		return row.id
	})
	const [o1, , o3] = owners
	const [k1, k2] = swapped
	const sequencedOf = Arr.filter(rows, (r) => r.relation === ordered)
	const pick = <A>(xs: ReadonlyArray<A>, what: string): A =>
		defined(xs[source.draw(int(0, xs.length - 1))], what)
	return {
		rows,
		fold: {
			owner: defined(o1, "the first owner"),
			v: BigInt(100 + source.draw(int(0, 5))),
			appended: Array.from({ length: source.draw(int(1, 2)) }, () => ({
				relation: counted,
				id: fresh(),
				v: BigInt(source.draw(int(-2, 3))),
				memberOf: [{ family: countedFamily, owner: defined(o1, "the first owner"), slot: 0 }]
			}))
		},
		swap: [defined(k1, "the first keyed owner"), defined(k2, "the second keyed owner")],
		recount: {
			member: pick(sequencedOf, "an ordered member").id,
			outside: pick(outsides, "a row outside W4")
		},
		unitOwner: defined(o3, "the third owner"),
		unitTree: pick(roots, "a root"),
		most: BigInt(source.draw(int(0, 3))),
		collide: { outside: pick(outsides, "a row outside W4"), v: BigInt(source.draw(int(0, 3))) }
	}
}

/** The row `id` of `rows`. */
export const rowOf = (rows: ReadonlyArray<InstanceRow>, id: number): InstanceRow =>
	defined(Option.getOrUndefined(Arr.findFirst(rows, (r) => r.id === id)), `the row ${id}`)

/** `rows` with row `id`'s `v` set to `v`. */
const withV = (
	rows: ReadonlyArray<InstanceRow>,
	id: number,
	v: bigint
): ReadonlyArray<InstanceRow> => Arr.map(rows, (r) => (r.id === id ? { ...r, v } : r))

/** `rows` without the ordered member `id`, each member after it in its group a slot down. */
const withoutMember = (
	rows: ReadonlyArray<InstanceRow>,
	id: number
): ReadonlyArray<InstanceRow> => {
	const m = defined(membershipIn(rowOf(rows, id), orderedFamily), `${id}'s membership`)
	return Arr.flatMap(rows, (r) => {
		if (r.id === id) {
			return []
		}
		return [
			{
				...r,
				memberOf: Arr.map(r.memberOf, (x) =>
					x.family === m.family && x.owner === m.owner && x.slot > m.slot
						? { ...x, slot: x.slot - 1 }
						: x
				)
			}
		]
	})
}

/** `rows` without the unit of row `root`: it and every row nested under it through the families, transitively. */
const withoutUnit = (
	rows: ReadonlyArray<InstanceRow>,
	root: number
): ReadonlyArray<InstanceRow> => {
	const gone = new Set([root])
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
	return Arr.filter(rows, (r) => !gone.has(r.id))
}

/**
 * What one program's call does to world A's instance, serially, its rows outside the editor's world as they were: the
 * instance after it, or its refusal, by the law it is refused on.
 */
export type Serial =
	| { readonly kind: "applied"; readonly rows: ReadonlyArray<InstanceRow> }
	| { readonly kind: "refused"; readonly law: "R4 key" }

/**
 * Each program's serial outcome over `rows`, world A's instance before it, as docs/access.md "Writing through a role" and
 * "The scope of a role" state it, the families' values the reference writer's (fill.ts writtenRows):
 * - foldedPut: the owner's `v` set, the counted members appended, which its count counts;
 * - replace: the two owners of R5's `v`s swapped, no third value meeting the key on (world, v) between them;
 * - recount: the ordered member removed, its group's later members a slot down; the delete through W4 of a fact of R4
 *   outside W4 does nothing, "for this role, that row does not exist";
 * - unitOwner: the owner of world A whose `v` the call names, with every member of its families; world B's owner of that
 *   `v` stands;
 * - unitTree: world A's tree at the root fields the call names, whole;
 * - anchored: W4's rows of world A whose `v` is at most `most`, never a row of R4 outside W4 nor of world B;
 * - collide: refused by R4's primary key, a row outside W4 holding the key.
 */
export const serialOf = (
	c: FamiliesCase,
	program: ProgramName,
	rows: ReadonlyArray<InstanceRow>
): Serial => {
	switch (program) {
		case "foldedPut":
			return { kind: "applied", rows: [...withV(rows, c.fold.owner, c.fold.v), ...c.fold.appended] }
		case "replace": {
			const [a, b] = c.swap
			return { kind: "applied", rows: withV(withV(rows, a, rowOf(rows, b).v), b, rowOf(rows, a).v) }
		}
		case "recount":
			return { kind: "applied", rows: withoutMember(rows, c.recount.member) }
		case "unitOwner":
			return { kind: "applied", rows: withoutUnit(rows, c.unitOwner) }
		case "unitTree":
			return { kind: "applied", rows: withoutUnit(rows, c.unitTree) }
		case "anchored":
			return {
				kind: "applied",
				rows: Arr.filter(rows, (r) => r.relation !== plain || r.v < 0n || r.v > c.most)
			}
		case "collide":
			return { kind: "refused", law: "R4 key" }
	}
}

/** A fact's or a row's world moved to `world`: its own `world` field, the one field a world fills (see fill.ts). */
const inWorld = <A extends Readonly<Record<string, unknown>>>(fact: A, world: string): A =>
	"world" in fact ? { ...fact, world } : fact

/** The reference writer's rows of world `world`'s instance `rows`, by relation. */
export const expectedTables = (
	rows: ReadonlyArray<InstanceRow>,
	world: string
): ReadonlyMap<number, ReadonlyArray<WrittenRow>> => {
	const written = writtenRows(spec, rows)
	return new Map(
		Arr.map(spec.relations, (_, r) => [
			r,
			Arr.flatMap(rows, (row) =>
				row.relation === r ? [inWorld(defined(written.get(row.id), `row ${row.id}`), world)] : []
			)
		])
	)
}

/** The seed's call facts of world `world`'s instance `rows`: every inserted relation's facts under its name. */
export const seedFacts = (
	rows: ReadonlyArray<InstanceRow>,
	world: string
): Readonly<Record<string, Readonly<Record<string, ReadonlyArray<unknown>>>>> => {
	const facts = instanceFacts(spec, rows)
	return {
		insert: Rec.fromEntries(
			Arr.map(insertedRelations(spec), (r) => [
				relationName(r),
				Arr.map(facts.get(r) ?? [], (f) => inWorld(f, world))
			])
		)
	}
}

/** A row's fact as a put or a delete states it: its world, id and `v`, and each family's group naming its owner. */
const factOf = (
	rows: ReadonlyArray<InstanceRow>,
	row: InstanceRow,
	v: bigint
): Readonly<Record<string, unknown>> => {
	const written = writtenRows(spec, rows)
	return Rec.fromEntries([
		worldEntry,
		["id", uuidOfRow(row.id)] as const,
		["v", v] as const,
		...Arr.flatMap(row.memberOf, (m) =>
			m.family === treeFamily
				? []
				: [[`o${m.family}`, defined(written.get(m.owner), `the owner ${m.owner}`)["id"]] as const]
		)
	])
}

/** A program's call input over world A's instance `rows` before it: its parameters and its facts. */
export const callOf = (
	c: FamiliesCase,
	program: ProgramName,
	rows: ReadonlyArray<InstanceRow>
): { readonly params: Readonly<Record<string, unknown>>; readonly facts: unknown } => {
	const relation = relationName
	switch (program) {
		case "foldedPut":
			return {
				params: {},
				facts: {
					put: { [relation(owner)]: [factOf(rows, rowOf(rows, c.fold.owner), c.fold.v)] },
					insert: {
						[relation(counted)]: Arr.map(c.fold.appended, (a) =>
							factOf([...rows, ...c.fold.appended], a, a.v)
						)
					}
				}
			}
		case "replace": {
			const [a, b] = c.swap
			const ra = rowOf(rows, a)
			const rb = rowOf(rows, b)
			return {
				params: {},
				facts: { put: { [relation(keyed)]: [factOf(rows, ra, rb.v), factOf(rows, rb, ra.v)] } }
			}
		}
		case "recount": {
			const m = rowOf(rows, c.recount.member)
			const o = rowOf(rows, c.recount.outside)
			return {
				params: {},
				facts: {
					delete: {
						[relation(ordered)]: [factOf(rows, m, m.v)],
						[w4]: [factOf(rows, o, o.v)]
					}
				}
			}
		}
		case "unitOwner":
			return { params: { world: worldA, v: rowOf(rows, c.unitOwner).v }, facts: {} }
		case "unitTree": {
			const [, d2, d2p] = Arr.map(rootEntries(treeFamily, c.unitTree), ([, value]) => value)
			return { params: { world: worldA, d2, d2p }, facts: {} }
		}
		case "anchored":
			return { params: { most: c.most }, facts: {} }
		case "collide":
			return {
				params: {},
				facts: {
					insert: {
						[w4]: [{ world: worldA, id: uuidOfRow(c.collide.outside), v: c.collide.v }]
					}
				}
			}
	}
}
