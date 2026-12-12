import { Record as Rec } from "effect"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Logic } from "#compiler/public/compute.ts"
import { natural, int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { contained, login, on, relation, role, schema, unit } from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { Id } from "#test/support/ids.ts"

const Doc = relation("Doc", { doc: Id, n: int4 }, ["doc"])
const Pool = relation("Pool", { doc: Id, pool: int4, size: int4 }, ["doc", "pool"])
const Sitting = relation("Sitting", { doc: Id, id: Id, child: int4, pools: natural }, ["doc", "id"])
const Served = relation("Served", { doc: Id, sitting: Id, pool: int4, size: int4 }, [
	"doc",
	"sitting",
	"pool"
])

/**
 * The sitting shape under the name `name`, its learner's members `members`, with the importer's `extend` where
 * `extended`: a Pool added to a stored Doc in a call of its own. Every relation is keyed by its Doc first and sits under
 * the Doc's unit, so a start, which counts its Doc's Pools and then serves each, borrows the Doc whole: a Pool added to
 * it meanwhile waits for the start's commit, and the start is borrow-proven. The same shape outside every unit, its
 * count an absence no borrow seals, is the READ COMMITTED anomaly generate refuses
 * (test/unit/program/isolation/skew.test.ts).
 */
export const sittingShape = (name: string, members: "start" | "named", extended: boolean) => {
	const relations = { Doc, Pool, Sitting, Served } as const
	const base = schema(name, Rec.values(relations), [
		unit("Document", { doc: Id }, "keyed"),
		contained(on(Pool, "doc"), on(Doc, "doc")),
		contained(on(Sitting, "doc"), on(Doc, "doc")),
		contained(on(Served, "doc", "sitting"), on(Sitting, "doc", "id")),
		contained(on(Served, "doc", "pool", "size"), on(Pool, "doc", "pool", "size"))
	])
	const importer = role(base, "importer", relations, {
		writes: { Doc: "insert", Pool: "insert" },
		contexts: [],
		scope: {}
	})
	const learner = role(base, "learner", relations, {
		writes: { Sitting: "insert", Served: "insert" },
		contexts: [],
		scope: {}
	})
	const theirs = importer.relations
	const mine = learner.relations
	const docOf = (n: number) => query(importer).rule((r) => r.find({ doc: param("doc", Id), n }))
	const poolOf = (pool: number, size: "a" | "b") =>
		query(importer).rule((r) => r.find({ doc: param("doc", Id), pool, size: param(size, int4) }))
	const import1 = ChangeSet.empty(importer)
		.insert(theirs.Doc, docOf(1))
		.insert(theirs.Pool, poolOf(0, "a"))
	const import2 = ChangeSet.empty(importer)
		.insert(theirs.Doc, docOf(2))
		.insert(
			theirs.Pool,
			poolOf(0, "a").rule((r) => r.find({ doc: param("doc", Id), pool: 1, size: param("b", int4) }))
		)
	const extend = ChangeSet.empty(importer).insert(
		theirs.Pool,
		query(importer).rule((r) => {
			const { doc } = v(theirs.Doc, "doc")
			return r
				.match(theirs.Doc, { doc })
				.where(Logic.eq(doc, param("doc", Id)))
				.find({ doc, pool: param("pool", int4), size: param("a", int4) })
		})
	)
	const counted = query(learner).rule((r) => {
		const { pool } = v(mine.Pool, "pool")
		return r.match(mine.Pool, { doc: param("doc", Id), pool }).find({ pools: r.count() })
	})
	const start = ChangeSet.sequence(
		ChangeSet.empty(learner).insert(
			mine.Sitting,
			query(learner).rule((r) => {
				const count = counted.bind({ doc: param("doc", Id) })
				const { pools } = v(count, "count")
				return r
					.match(mine.Doc, { doc: param("doc", Id) })
					.match(count, { pools })
					.find({
						id: param("id", Id),
						doc: param("doc", Id),
						child: param("child", int4),
						pools
					})
			})
		),
		ChangeSet.empty(learner).insert(
			mine.Served,
			query(learner).rule((r) => {
				const { id, doc } = v(mine.Sitting, "sitting")
				const { pool, size } = v(mine.Pool, "pool")
				return r
					.match(mine.Sitting, { doc, id })
					.match(mine.Pool, { doc, pool, size })
					.where(Logic.and([Logic.eq(doc, param("doc", Id)), Logic.eq(id, param("id", Id))]))
					.find({ sitting: id, doc, pool, size })
			})
		)
	)
	const named = (pools: 1 | 2) => {
		const sitting = query(learner).rule((r) =>
			r.find({
				id: param("id", Id),
				doc: param("doc", Id),
				child: param("child", int4),
				pools: BigInt(pools)
			})
		)
		const first = query(learner).rule((r) =>
			r.find({
				sitting: param("id", Id),
				doc: param("doc", Id),
				pool: 0,
				size: param("a", int4)
			})
		)
		const served =
			pools === 1
				? first
				: first.rule((r) =>
						r.find({
							sitting: param("id", Id),
							doc: param("doc", Id),
							pool: 1,
							size: param("b", int4)
						})
					)
		return ChangeSet.empty(learner).insert(mine.Sitting, sitting).insert(mine.Served, served)
	}
	const workloads = [
		workload(importer, extended ? { import1, import2, extend } : { import1, import2 }),
		members === "start"
			? workload(learner, { start })
			: workload(learner, { begin1: named(1), begin2: named(2) })
	] as const
	return {
		schema: base,
		roles: { importer, learner },
		login: login(base, "app", [importer, learner], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: workloads
		})
	}
}
