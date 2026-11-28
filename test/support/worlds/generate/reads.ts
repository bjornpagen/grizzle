import { defined } from "@bjornpagen/testing/assert"
import { constant, element, type Gen, int, map, oneOf, shuffled } from "@bjornpagen/testing/gen"
import { floorSeed } from "@bjornpagen/testing/random"
import { sample, type Source } from "@bjornpagen/testing/source"
import { Array as Arr, Option, Record as Rec, Result } from "effect"
import { directions } from "#compiler/core/order.ts"
import { projection } from "#test/support/laws/model.ts"
import { knownNonEmpty, pooled, sameDomain } from "#test/support/worlds/generate/domain.ts"
import { headingOf } from "#test/support/worlds/generate/entries.ts"
import { type BoundaryArms, type Variant } from "#test/support/worlds/invalid/kinds.ts"
import { classifyEntry, entryRows } from "#test/support/worlds/model/host.ts"
import { getCompiles } from "#test/support/worlds/model/reads.ts"
import { entryKeyed } from "#test/support/worlds/model/session/keys.ts"
import { isPageSize } from "#test/support/worlds/model/step.ts"
import type {
	BaseSpec,
	DeclaredRead,
	EntrySpec,
	FieldDomain,
	FieldSpec,
	HostFact,
	InvalidKind,
	ModelState,
	OrderKey,
	PageOrder,
	ReadVia,
	RoleSpec
} from "#test/support/worlds/model/types.ts"

/**
 * The key fields of an entry as `get` reads them: a writable entry's target primary key in its head's terms (a whole
 * entry's primary key), the fields its query fixes left out, when grizzle proves it a key of the entry, which for a
 * query entry needs it to determine every variable its filters bind (session/keys.ts); otherwise every field of its
 * heading, always a key.
 */
export const entryKey = (base: BaseSpec, spec: EntrySpec): ReadonlyArray<FieldSpec> => {
	const heading = headingOf(base, spec)
	const target = classifyEntry(base, spec)
	if (target.kind !== "writable") {
		return heading
	}
	const byTarget = new Map(
		Arr.map(Rec.toEntries(target.head), ([head, { field }]) => [field, head] as const)
	)
	return Option.match(
		Arr.findFirst(base.relations, (r) => r.name === target.target),
		{
			onNone: () => heading,
			onSome: (relation) => {
				const names = Arr.flatMap(relation.key, (k) => {
					const head = byTarget.get(k)
					return head === undefined ? [] : [head]
				})
				return names.length > 0 && entryKeyed(base, spec, names)
					? Arr.filter(heading, (f) => names.includes(f.name))
					: heading
			}
		}
	)
}

/** A fact's values at key fields. */
const keyOfFact = (fact: HostFact, key: ReadonlyArray<FieldSpec>): HostFact =>
	Rec.fromEntries(
		Arr.flatMap(key, (f) => {
			const v = fact[f.name]
			return v === undefined ? [] : [[f.name, v] as const]
		})
	)

/** Whether a key names one of the rows: equal at every key field. */
const keyHeld = (
	rows: ReadonlyArray<HostFact>,
	key: ReadonlyArray<FieldSpec>,
	at: HostFact
): boolean => {
	const fields = Arr.map(key, (f) => f.name)
	return (
		Arr.every(fields, (f) => at[f] !== undefined) &&
		Arr.some(rows, (r) => projection(r, fields) === projection(at, fields))
	)
}

/** The rows of a session's role relation, none when the role does not hold it. */
const rowsOf = (
	state: ModelState,
	role: RoleSpec,
	relation: string,
	facts: Readonly<Record<string, HostFact>>
): ReadonlyArray<HostFact> =>
	Rec.has(role.entries, relation) ? entryRows(state, role.name, relation, facts) : []

/** An offset into the pools: each field of a pool key takes the value of its own pool at the offset past its place. */
const poolOffset = int(0, 0xffff)

/**
 * Whether a read may equate two fields of a domain, as an attachment's child does with its parent: every domain but a
 * span, whose values a read compares by their points.
 */
const attachable = (domain: FieldDomain): boolean => domain.kind !== "span"

/**
 * Whether a recursive read may chain two fields of a domain: a uuid, a text or an integer, whose type the recursive
 * query's row states by its base type alone.
 */
const reachable = (domain: FieldDomain): boolean =>
	domain.kind === "uuid" || domain.kind === "text" || domain.kind === "integer"

/**
 * A page's order: one to every field of the heading, in a drawn order, each ascending or descending: what a role
 * declares a page of an entry under (DeclaredRead `page`, drawnReads).
 */
export const pageOrderGen =
	(heading: Arr.NonEmptyReadonlyArray<FieldSpec>): Gen<PageOrder> =>
	(source) =>
		knownNonEmpty(
			Arr.map(source.draw(shuffled(heading, { min: 1, max: heading.length })), (f): OrderKey => ({
				field: f.name,
				direction: source.draw(element(directions))
			})),
			"a page's order"
		)

/**
 * The pages of a relation: pages of one to three rows under one of the orders its role declares a page of it under
 * (DeclaredRead `page`), which its login's workload declares, from the first page or from the last.
 */
const pageGen =
	(orders: Arr.NonEmptyReadonlyArray<PageOrder>): Gen<ReadVia> =>
	(source) => ({
		kind: "page",
		size: source.draw(int(1, 3)),
		order: source.draw(element(orders)),
		from: source.draw(element(["first", "last"] as const))
	})

/**
 * The attachments a role offers a read of a relation: each relation the role holds whose field shares a domain a read
 * equates (attachable) with a field of the relation's heading, attached by those two fields, where the child holds a
 * field besides, which its rows are delivered with.
 */
export const attachments = (
	base: BaseSpec,
	role: Pick<RoleSpec, "entries">,
	heading: ReadonlyArray<FieldSpec>
): ReadonlyArray<ReadVia> =>
	Arr.flatMap(Rec.toEntries(role.entries), ([child, spec]) => {
		const fields = headingOf(base, spec)
		return fields.length < 2
			? []
			: Arr.flatMap(heading, (parent) =>
					Arr.flatMap(fields, (field): ReadonlyArray<ReadVia> =>
						attachable(parent.domain) && sameDomain(parent.domain, field.domain)
							? [{ kind: "attach", relation: child, parent: parent.name, child: field.name }]
							: []
					)
				)
	})

/** The recursive reads a relation offers: each ordered pair of two of its heading's fields of one domain it chains. */
export const reaches = (heading: ReadonlyArray<FieldSpec>): ReadonlyArray<ReadVia> =>
	Arr.flatMap(heading, (from) =>
		Arr.flatMap(heading, (to): ReadonlyArray<ReadVia> =>
			from.name !== to.name && reachable(from.domain) && sameDomain(from.domain, to.domain)
				? [{ kind: "reach", from: from.name, to: to.name }]
				: []
		)
	)

/** A key's values with one of its fields, `field`, left out: a get by part of the key. */
export const keyWithout = (key: HostFact, field: string): HostFact =>
	Rec.fromEntries(Arr.filter(Rec.toEntries(key), ([name]) => name !== field))

/**
 * The reads a role declares (RoleSpec `reads`) besides a read of every row of each entry: of every kind of read the
 * role offers, one, of an entry it is drawn at: a get by the key, a get by
 * the key with one of its fields left out, an attachment the role offers (attachments), a recursive read (reaches), and
 * a page under an order pageOrderGen draws over the entry's heading. Each kind once bounds the work its login's workload
 * gives generate by the role's entries, whatever its relations offer; which read of a kind, by a draw, keeps every read
 * reachable across the installations drawn. From the role's own fixed stream, named by its base, its name and its
 * entries' headings, as a text domain draws its pool (model/text.ts textDomain): every process draws the same reads for
 * one role, a role's reads move with what its entries read, and drawing them takes no draw from a case's tape.
 */
export const drawnReads = (
	base: BaseSpec,
	role: Pick<RoleSpec, "name" | "entries">
): ReadonlyArray<DeclaredRead> => {
	const entries = Arr.map(Rec.toEntries(role.entries), ([entry, spec]) => ({
		entry,
		key: entryKey(base, spec),
		heading: headingOf(base, spec)
	}))
	const offered: ReadonlyArray<ReadonlyArray<DeclaredRead>> = [
		Arr.flatMap(entries, ({ entry, key }): ReadonlyArray<DeclaredRead> =>
			key.length === 0 ? [] : [{ entry, read: { kind: "get" } }]
		),
		Arr.flatMap(entries, ({ entry, key }) =>
			key.length < 2
				? []
				: Arr.map(key, (f): DeclaredRead => ({ entry, read: { kind: "without", field: f.name } }))
		),
		Arr.flatMap(entries, ({ entry, heading }) =>
			Arr.flatMap(attachments(base, role, heading), (via): ReadonlyArray<DeclaredRead> =>
				via.kind === "attach" ? [{ entry, read: via }] : []
			)
		),
		Arr.flatMap(entries, ({ entry, heading }) =>
			Arr.flatMap(reaches(heading), (via): ReadonlyArray<DeclaredRead> =>
				via.kind === "reach" ? [{ entry, read: via }] : []
			)
		)
	]
	const pageable = Arr.flatMap(entries, ({ entry, heading }) => {
		const [first, ...rest] = heading
		return first === undefined ? [] : [{ entry, heading: [first, ...rest] as const }]
	})
	const drawn: Gen<ReadonlyArray<DeclaredRead>> = (source) => [
		...Arr.flatMap(offered, (reads) =>
			Arr.match(reads, {
				onEmpty: (): ReadonlyArray<DeclaredRead> => [],
				onNonEmpty: (all) => [source.draw(element(all))]
			})
		),
		...Arr.match(pageable, {
			onEmpty: (): ReadonlyArray<DeclaredRead> => [],
			onNonEmpty: (all): ReadonlyArray<DeclaredRead> => {
				const { entry, heading } = source.draw(element(all))
				return [{ entry, read: { kind: "page", order: source.draw(pageOrderGen(heading)) } }]
			}
		})
	]
	const headings = Arr.join(
		Arr.map(
			entries,
			({ entry, heading }) =>
				`${entry}(${Arr.join(
					Arr.map(heading, (f) => f.name),
					","
				)})`
		),
		" "
	)
	return defined(
		sample(drawn, floorSeed(`worlds declared reads ${base.name} ${role.name} ${headings}`), 1)[0],
		"the role's reads, the fixed stream's first draw"
	)
}

/** The reads `role` declares of `relation` (RoleSpec `reads`), each by its kind. */
export const declaredOf = (role: RoleSpec, relation: string): ReadonlyArray<DeclaredRead["read"]> =>
	Arr.filterMap(role.reads, (d) =>
		d.entry === relation ? Result.succeed(d.read) : Result.failVoid
	)

/**
 * How a Db reads a role relation, under validity weights: live, a program executed, compiled, paged in pages of one to
 * three rows under an order of its fields, from the first page or the last, `get` by the key of one of its rows (by a
 * pool key when it has none) or by that key with one of its fields left out, a read of every row agreeing at the rest
 * (model/step.ts readCall), with another of the role's relations attached by two fields of one domain, or every pair
 * two of its fields of one domain chain; stale, `get` by a key no row of it holds (a fact outside the world, or none at
 * all); wild, `get` by a key holding a value its field refuses, or pages of no row, of a fraction, or of a negative
 * count.
 */
export const viaArms = (
	state: ModelState,
	role: RoleSpec,
	facts: Readonly<Record<string, HostFact>>,
	relation: string
): BoundaryArms<ReadVia> => {
	const base = state.install.base
	const spec = Rec.has(role.entries, relation) ? role.entries[relation] : undefined
	const key = spec === undefined ? [] : entryKey(base, spec)
	const rows = spec === undefined ? [] : rowsOf(state, role, relation, facts)
	const poolKey = (n: number): HostFact =>
		Rec.fromEntries(Arr.map(key, (f, i) => [f.name, pooled(f.domain, n + i)] as const))
	const [firstRow, ...moreRows] = rows
	const keyed: Gen<HostFact> =
		firstRow === undefined
			? map(poolOffset, poolKey)
			: map(element([firstRow, ...moreRows]), (row) => keyOfFact(row, key))
	const declared = declaredOf(role, relation)
	const has = (kind: DeclaredRead["read"]["kind"]) => Arr.some(declared, (d) => d.kind === kind)
	const chained: ReadonlyArray<Gen<ReadVia>> = Arr.match(
		Arr.filter(
			declared,
			(d): d is Extract<ReadVia, { readonly kind: "attach" | "reach" }> =>
				d.kind === "attach" || d.kind === "reach"
		),
		{
			onEmpty: (): ReadonlyArray<Gen<ReadVia>> => [],
			onNonEmpty: (all) => [element<ReadVia>(all)]
		}
	)
	const [firstOrder, ...moreOrders] = Arr.flatMap(declared, (d) =>
		d.kind === "page" ? [d.order] : []
	)
	const paged: ReadonlyArray<Gen<ReadVia>> =
		firstOrder === undefined ? [] : [pageGen([firstOrder, ...moreOrders])]
	const [firstLeft, ...moreLeft] = Arr.flatMap(declared, (d) =>
		d.kind === "without" ? [d.field] : []
	)
	const partKeyed: ReadonlyArray<Gen<ReadVia>> =
		firstLeft === undefined
			? []
			: [
					(source: Source): ReadVia => {
						const k = source.draw(keyed)
						const left = source.draw(element([firstLeft, ...moreLeft]))
						return { kind: "get", key: keyWithout(k, left) }
					}
				]
	const gets: ReadonlyArray<Gen<ReadVia>> = has("get")
		? [map(keyed, (k): ReadVia => ({ kind: "get", key: k }))]
		: []
	const live: Gen<ReadVia> = oneOf([
		constant<ReadVia>({ kind: "execute" }),
		constant<ReadVia>({ kind: "compile" }),
		...gets,
		...partKeyed,
		...paged,
		...chained
	])
	const [firstField, ...moreFields] = key
	const [firstAbsent, ...moreAbsent] =
		key.length === 0
			? []
			: Arr.filter(
					Arr.makeBy(16, (n) => poolKey(n)),
					(k) => !keyHeld(rows, key, k)
				)
	const stale: ReadonlyArray<Variant<ReadVia>> =
		firstAbsent === undefined || !has("get")
			? []
			: [
					{
						invalid: "fact:deleted-reference",
						gen: map(element([firstAbsent, ...moreAbsent]), (k): ReadVia => ({
							kind: "get",
							key: k
						}))
					}
				]
	const wild: ReadonlyArray<Variant<ReadVia>> = [
		...(firstOrder === undefined
			? []
			: [
					{
						invalid: "handle:wild-js-value" as const,
						gen: map(
							element([0, -1, 1.5, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 2]),
							(size): ReadVia => ({ kind: "page", size, order: firstOrder, from: "first" })
						)
					}
				]),
		...(firstField === undefined || !has("get")
			? []
			: [
					{
						invalid: "handle:wild-js-value" as const,
						gen: (source: Source): ReadVia => {
							const f = source.draw(element([firstField, ...moreFields]))
							const k =
								firstRow === undefined ? poolKey(source.draw(poolOffset)) : keyOfFact(firstRow, key)
							return {
								kind: "get",
								key: { ...k, [f.name]: typeof k[f.name] === "string" ? 7 : "seven" }
							}
						}
					}
				])
	]
	return { live, stale, wild }
}

/**
 * The invalid kinds of a read's path: a page size no page has, a get the compile refuses (model/reads.ts getCompiles,
 * the model's own judgment of it), a get by a whole key no row holds; an attachment, a recursive read and a get by part
 * of a key carry none, since such a get is a read of every row agreeing at the fields it names.
 */
export const viaKinds = (
	state: ModelState,
	role: RoleSpec,
	facts: Readonly<Record<string, HostFact>>,
	relation: string,
	via: ReadVia
): ReadonlyArray<InvalidKind> => {
	switch (via.kind) {
		case "execute":
		case "compile":
		case "attach":
		case "reach":
			return []
		case "page":
			return isPageSize(via.size) ? [] : ["handle:wild-js-value"]
		case "get": {
			const spec = Rec.has(role.entries, relation) ? role.entries[relation] : undefined
			if (spec === undefined) {
				return []
			}
			if (!getCompiles(state.install.base, role, relation, via.key)) {
				return ["handle:wild-js-value"]
			}
			const key = entryKey(state.install.base, spec)
			return Arr.every(key, (f) => Rec.has(via.key, f.name)) &&
				!keyHeld(rowsOf(state, role, relation, facts), key, via.key)
				? ["fact:deleted-reference"]
				: []
		}
	}
}
