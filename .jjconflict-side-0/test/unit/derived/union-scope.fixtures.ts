/**
 * What union-scope.test.ts reads: a learner's attempts at the items of packages sealed at founding, a role whose claims
 * bind the Package unit at the packages a grant gives the session's user, and a stored relation of the learner's unit
 * that reads the content by reference (ir/unit.ts StoredUnit `references`), so the world restricts its table at the
 * package its definition carries the unit's key to (analysis/schema.ts worldTables): Credit, each attempt with its
 * item's maximum, one rule or a union of two, its attempts numbered below 5 and from 5 on, each arm reading the content
 * and carrying the package to the union's package column, or its second arm reading no content, a maximum of 0, so its
 * arms carry different restrictions.
 */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Logic } from "#compiler/public/compute.ts"
import { domain, int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	contained,
	context,
	derived,
	on,
	relation,
	role,
	schema,
	unit,
	wholeEntriesOf
} from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"

/** Credit's definition: one rule, a union of two arms each reading the content, or one whose second arm reads none. */
export type Shape = "one rule" | "two arms alike" | "two arms apart"

/** A case of the property. */
export const shapeGen: Gen<Shape> = (s) =>
	s.draw(element<Shape>(["one rule", "two arms alike", "two arms apart"]))

/** The stored relation's name. */
export const creditName = "Credit"

const childKey = Symbol("Child")
const Child = domain(childKey, "Child", int4)
const packageNoKey = Symbol("PackageNo")
const PackageNo = domain(packageNoKey, "PackageNo", int4)
const Sub = str.regex("^[a-z]{1,8}$")
const Package = relation("Package", { package: PackageNo }, ["package"])
const Item = relation("Item", { package: PackageNo, item: int4, max: int4 }, ["package", "item"])
const Attempt = relation("Attempt", { child: Child, package: PackageNo, item: int4, n: int4 }, [
	"child",
	"package",
	"item",
	"n"
])
const Grant = relation("Grant", { sub: Sub, package: PackageNo }, ["sub", "package"])
const Session = context.claims("Session", { sub: Sub })
const base = schema(
	"UnionScope",
	[Package, Item, Attempt, Grant],
	[
		unit("Learner", { child: Child }, "keyed"),
		unit.sealed("Package", { package: PackageNo }, "keyed"),
		contained(on(Item, "package"), on(Package, "package")),
		contained(on(Attempt, "package", "item"), on(Item, "package", "item"))
	]
)

/** Credit of the case's shape. */
const creditOf = (shape: Shape) => {
	switch (shape) {
		case "one rule":
			return derived(
				creditName,
				query(base).rule((r) => {
					const { child, package: p, item: i, n } = v(Attempt, "a")
					const { max } = v(Item, "i")
					return r
						.match(Attempt, { child, package: p, item: i, n })
						.match(Item, { package: p, item: i, max })
						.find({ child, package: p, item: i, n, max })
				})
			)
		case "two arms alike":
			return derived(
				creditName,
				query(base)
					.rule((r) => {
						const { child, package: p, item: i, n } = v(Attempt, "a")
						const { max } = v(Item, "i")
						return r
							.match(Attempt, { child, package: p, item: i, n })
							.match(Item, { package: p, item: i, max })
							.where(Logic.lt(n, 5))
							.find({ child, package: p, item: i, n, max })
					})
					.rule((r) => {
						const { child, package: p, item: i, n } = v(Attempt, "b")
						const { max } = v(Item, "j")
						return r
							.match(Attempt, { child, package: p, item: i, n })
							.match(Item, { package: p, item: i, max })
							.where(Logic.ge(n, 5))
							.find({ child, package: p, item: i, n, max })
					})
			)
		case "two arms apart":
			return derived(
				creditName,
				query(base)
					.rule((r) => {
						const { child, package: p, item: i, n } = v(Attempt, "a")
						const { max } = v(Item, "i")
						return r
							.match(Attempt, { child, package: p, item: i, n })
							.match(Item, { package: p, item: i, max })
							.where(Logic.lt(n, 5))
							.find({ child, package: p, item: i, n, max })
					})
					.rule((r) => {
						const { child, package: p, item: i, n } = v(Attempt, "b")
						return r
							.match(Attempt, { child, package: p, item: i, n })
							.where(Logic.ge(n, 5))
							.find({ child, package: p, item: i, n, max: 0 })
					})
			)
	}
}

/** The case's role, its scope binding Package at the granted packages, and its read of every row of Credit. */
export const unionCaseOf = (shape: Shape) => {
	const Credit = creditOf(shape)
	const top = schema.extend([base], "UnionScopeTop", [Credit], [])
	const granted = query(top).rule((r) => {
		const { sub } = v(Session, "s")
		const { package: p } = v(Grant, "g")
		return r.match(Session, { sub }).match(Grant, { sub, package: p }).find({ package: p })
	})
	const author = role(top, "author", wholeEntriesOf(top), {
		writes: {},
		contexts: [Session],
		scope: { Package: granted }
	})
	const read = query(top).rule((r) => {
		const { child, package: p, item: i, n, max } = v(Credit, "c")
		return r
			.match(Credit, { child, package: p, item: i, n, max })
			.find({ child, package: p, item: i, n, max })
	})
	return { author, read }
}
