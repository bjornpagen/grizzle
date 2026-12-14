/**
 * What sealed-stored.test.ts reads: its schema, its scoped role's entries and programs, its login, its template, its
 * cases and its model of each read over the role's world.
 *
 * The base holds a package's content in a unit sealed at founding, Package(package) and its items Item(package, item,
 * adaptive, max), each learner's attempts at the items in the Learner unit, Attempt(child, package, item, n), and the
 * packages each signed-in user is granted, Grant(sub, package), in no unit. Graded, each item of a package with a
 * maximum of 0 or more, is stored in the package's unit, a member of it; ItemFlag, each item's adaptivity, copies Item
 * and is live (analysis/derived/storage.ts `copiedRelation`). The seven stored relations over the attempts are stored
 * in the learner's unit, each reading the content by reference (ir/unit.ts StoredUnit `references`): Credit, each
 * attempt with its item's maximum (a join); Open, each attempt at an item that is not adaptive (a negation of the
 * content); Tried, each learner's attempts at an item counted beside its maximum (a fold grouped by the item's key);
 * Scored, each attempt with its item's graded maximum (a join of Graded); Reached, each learner's item numbers and
 * their maxima, the package projected away; Copied, each attempt with its item's adaptivity (a join of ItemFlag, read
 * through its definition); and, a level above, Passed, each attempt at an item of a maximum of 11 or more (a filter of
 * Credit, a stored relation reading the content beneath it). The role `author` holds every table whole and two query
 * entries, Named over Credit and Opened over Open, and its scope binds the Package unit at the packages Grant gives the
 * session's user, so its world holds the content of those packages alone and every attempt. Its login's workload reads
 * each stored relation over the attempts by a program over the schema, and each entry by a program over the role.
 */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Order } from "effect"
import { Logic } from "#compiler/public/compute.ts"
import { bool, domain, int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	contained,
	context,
	derived,
	login,
	on,
	relation,
	role,
	schema,
	unit,
	wholeEntriesOf
} from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { workload } from "#compiler/public/workload.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { type Generated, generatedTemplate } from "#test/support/install-migrate.ts"
import type { SubstrateTemplate } from "#test/support/substrate/substrate.ts"

const childKey = Symbol("Child")
/** A learner, by a number of its own type, so no package's number leads a learner's key. */
const Child = domain(childKey, "Child", int4)
const packageNoKey = Symbol("PackageNo")
/** A package, by a number of its own type, so no learner's number leads a package's key. */
const PackageNo = domain(packageNoKey, "PackageNo", int4)
/** A signed-in user. */
const Sub = str.regex("^[a-z]{1,8}$")

const Package = relation("Package", { package: PackageNo }, ["package"])
const Item = relation("Item", { package: PackageNo, item: int4, adaptive: bool, max: int4 }, [
	"package",
	"item"
])
const Attempt = relation("Attempt", { child: Child, package: PackageNo, item: int4, n: int4 }, [
	"child",
	"package",
	"item",
	"n"
])
/** The packages a signed-in user is granted: keyed leading with the user, so in no unit, read whole. */
const Grant = relation("Grant", { sub: Sub, package: PackageNo }, ["sub", "package"])

/** The signed-in user. */
const Session = context.claims("Session", { sub: Sub })

/** The schema under `name`, its stored relations, the role and its programs, and the login serving them. */
export const builtOf = (name: string) => {
	const base = schema(
		name,
		[Package, Item, Attempt, Grant],
		[
			unit("Learner", { child: Child }, "keyed"),
			unit.sealed("Package", { package: PackageNo }, "keyed"),
			contained(on(Item, "package"), on(Package, "package")),
			contained(on(Attempt, "package", "item"), on(Item, "package", "item"))
		]
	)
	/** Each item with a maximum of 0 or more: the content alone, stored in the package's unit. */
	const Graded = derived(
		"Graded",
		query(base).rule((r) => {
			const { package: p, item: i, max } = v(Item, "i")
			return r
				.match(Item, { package: p, item: i, max })
				.where(Logic.ge(max, 0))
				.find({ package: p, item: i, max })
		})
	)
	/** Each item's adaptivity: a copy of Item's rows, live, read through its definition. */
	const ItemFlag = derived(
		"ItemFlag",
		query(base).rule((r) => {
			const { package: p, item: i, adaptive } = v(Item, "i")
			return r
				.match(Item, { package: p, item: i, adaptive })
				.find({ package: p, item: i, adaptive })
		})
	)
	const content = schema.extend([base], `${name}_1`, [Graded, ItemFlag], [])
	/** Each attempt with its item's maximum. */
	const Credit = derived(
		"Credit",
		query(base).rule((r) => {
			const { child, package: p, item: i, n } = v(Attempt, "a")
			const { max } = v(Item, "i")
			return r
				.match(Attempt, { child, package: p, item: i, n })
				.match(Item, { package: p, item: i, max })
				.find({ child, package: p, item: i, n, max })
		})
	)
	/** Each attempt at an item that is not adaptive: the content negated. */
	const Open = derived(
		"Open",
		query(base).rule((r) => {
			const { child, package: p, item: i, n } = v(Attempt, "a")
			return r
				.match(Attempt, { child, package: p, item: i, n })
				.where(r.not(Item, { package: p, item: i, adaptive: true }))
				.find({ child, package: p, item: i, n })
		})
	)
	/** Each learner's attempts at an item, counted, beside the item's maximum: a fold grouped by the item's key. */
	const Tried = derived(
		"Tried",
		query(base).rule((r) => {
			const { child, package: p, item: i, n } = v(Attempt, "a")
			const { max } = v(Item, "i")
			return r
				.match(Attempt, { child, package: p, item: i, n })
				.match(Item, { package: p, item: i, max })
				.find({ child, package: p, item: i, max, tries: r.count() })
		})
	)
	/** Each attempt with its item's graded maximum: the content's stored relation read by reference. */
	const Scored = derived(
		"Scored",
		query(content).rule((r) => {
			const { child, package: p, item: i, n } = v(Attempt, "a")
			const { max } = v(Graded, "g")
			return r
				.match(Attempt, { child, package: p, item: i, n })
				.match(Graded, { package: p, item: i, max })
				.find({ child, package: p, item: i, n, max })
		})
	)
	/** Each learner's item numbers and their maxima: the package projected away. */
	const Reached = derived(
		"Reached",
		query(base).rule((r) => {
			const { child, package: p, item: i, n } = v(Attempt, "a")
			const { max } = v(Item, "i")
			return r
				.match(Attempt, { child, package: p, item: i, n })
				.match(Item, { package: p, item: i, max })
				.find({ child, item: i, max })
		})
	)
	/** Each attempt with its item's adaptivity: the content's live relation read by reference, through its definition. */
	const Copied = derived(
		"Copied",
		query(content).rule((r) => {
			const { child, package: p, item: i, n } = v(Attempt, "a")
			const { adaptive } = v(ItemFlag, "f")
			return r
				.match(Attempt, { child, package: p, item: i, n })
				.match(ItemFlag, { package: p, item: i, adaptive })
				.find({ child, package: p, item: i, n, adaptive })
		})
	)
	const over = schema.extend(
		[content],
		`${name}_2`,
		[Credit, Open, Tried, Scored, Reached, Copied],
		[]
	)
	/** Each attempt at an item of a maximum of 11 or more: a stored relation reading the content read beneath it. */
	const Passed = derived(
		"Passed",
		query(over).rule((r) => {
			const { child, package: p, item: i, n, max } = v(Credit, "c")
			return r
				.match(Credit, { child, package: p, item: i, n, max })
				.where(Logic.ge(max, 11))
				.find({ child, package: p, item: i, n })
		})
	)
	const top = schema.extend([over], `${name}_3`, [Passed], [])
	/** The packages the session's user is granted: the Package unit's keys the token names. */
	const granted = query(top).rule((r) => {
		const { sub } = v(Session, "s")
		const { package: p } = v(Grant, "g")
		return r.match(Session, { sub }).match(Grant, { sub, package: p }).find({ package: p })
	})
	/** Every row of Credit: a query entry over a stored relation its world narrows. */
	const named = query(top).rule((r) => {
		const { child, package: p, item: i, n, max } = v(Credit, "c")
		return r
			.match(Credit, { child, package: p, item: i, n, max })
			.find({ child, package: p, item: i, n, max })
	})
	/** Every row of Open: a query entry over a stored relation its world reads through its definition. */
	const opened = query(top).rule((r) => {
		const { child, package: p, item: i, n } = v(Open, "o")
		return r.match(Open, { child, package: p, item: i, n }).find({ child, package: p, item: i, n })
	})
	const author = role(
		top,
		"author",
		{ ...wholeEntriesOf(top), Named: named, Opened: opened },
		{ writes: {}, contexts: [Session], scope: { Package: granted } }
	)
	const { Named, Opened } = author.relations
	const programs = {
		credit: query(top).rule((r) => {
			const { child, package: p, item: i, n, max } = v(Credit, "c")
			return r
				.match(Credit, { child, package: p, item: i, n, max })
				.find({ child, package: p, item: i, n, max })
		}),
		open: query(top).rule((r) => {
			const { child, package: p, item: i, n } = v(Open, "o")
			return r
				.match(Open, { child, package: p, item: i, n })
				.find({ child, package: p, item: i, n })
		}),
		tried: query(top).rule((r) => {
			const { child, package: p, item: i, max, tries } = v(Tried, "t")
			return r
				.match(Tried, { child, package: p, item: i, max, tries })
				.find({ child, package: p, item: i, max, tries })
		}),
		scored: query(top).rule((r) => {
			const { child, package: p, item: i, n, max } = v(Scored, "s")
			return r
				.match(Scored, { child, package: p, item: i, n, max })
				.find({ child, package: p, item: i, n, max })
		}),
		reached: query(top).rule((r) => {
			const { child, item: i, max } = v(Reached, "r")
			return r.match(Reached, { child, item: i, max }).find({ child, item: i, max })
		}),
		copied: query(top).rule((r) => {
			const { child, package: p, item: i, n, adaptive } = v(Copied, "c")
			return r
				.match(Copied, { child, package: p, item: i, n, adaptive })
				.find({ child, package: p, item: i, n, adaptive })
		}),
		passed: query(top).rule((r) => {
			const { child, package: p, item: i, n } = v(Passed, "p")
			return r
				.match(Passed, { child, package: p, item: i, n })
				.find({ child, package: p, item: i, n })
		}),
		named: query(author).rule((r) => {
			const { child, package: p, item: i, n, max } = v(Named, "c")
			return r
				.match(Named, { child, package: p, item: i, n, max })
				.find({ child, package: p, item: i, n, max })
		}),
		opened: query(author).rule((r) => {
			const { child, package: p, item: i, n } = v(Opened, "o")
			return r
				.match(Opened, { child, package: p, item: i, n })
				.find({ child, package: p, item: i, n })
		})
	}
	return {
		schema: top,
		Package,
		Item,
		Attempt,
		Grant,
		Credit,
		Open,
		Tried,
		Scored,
		Reached,
		Copied,
		Passed,
		programs,
		login: login(top, "desk", [author], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [workload(author, programs)]
		})
	}
}

/** The installation, a template each case clones. */
export const sealedStoredTemplate: SubstrateTemplate<Generated> = generatedTemplate({
	declaredIn: import.meta,
	name: "sealed_stored",
	content: {
		programs: [
			"copied",
			"credit",
			"named",
			"open",
			"opened",
			"passed",
			"reached",
			"scored",
			"tried"
		]
	},
	build: (name) => {
		const built = builtOf(name)
		return { schema: built.schema, logins: [built.login] }
	},
	ambient: ordinarySession
})

/** The packages every case founds, each with items 0, adaptive, and 1, not, item `i` of package `p` of maximum
 * 10p + i. */
const packages = [1, 2, 3] as const
const items = [0, 1] as const
const maxOf = (p: number, item: number): number => p * 10 + item

/** The attempts every case holds, each (child, package, item, n): each package's adaptive item and its other
 * attempted. */
const attempts: ReadonlyArray<readonly [number, number, number, number]> = [
	[1, 1, 0, 1],
	[1, 1, 1, 1],
	[1, 1, 1, 2],
	[1, 2, 0, 1],
	[1, 2, 1, 1],
	[2, 2, 1, 1],
	[2, 3, 0, 1],
	[2, 3, 0, 2],
	[2, 3, 1, 1]
]

/** The signed-in user, and another, granted every package, whose grants no read of the signed-in user's reads. */
export const signedIn = "ann"
const other = "bob"

/** A case: the packages the signed-in user is granted. */
export interface SealedCase {
	readonly kind:
		| "the claims bind no package"
		| "the claims bind one package of three"
		| "the claims bind two packages of three"
		| "the claims bind every package"
	readonly granted: ReadonlyArray<number>
}

export const sealedGen: Gen<SealedCase> = element<SealedCase>([
	{ kind: "the claims bind no package", granted: [] },
	{ kind: "the claims bind one package of three", granted: [2] },
	{ kind: "the claims bind two packages of three", granted: [1, 3] },
	{ kind: "the claims bind every package", granted: [1, 2, 3] }
])

/** Every case's facts, by relation: the packages founded with their items, the attempts, and both users' grants. */
export const factsOf = (c: SealedCase) => ({
	Package: Arr.map(packages, (p) => ({ package: p })),
	Item: Arr.flatMap(packages, (p) =>
		Arr.map(items, (item) => ({ package: p, item, adaptive: item === 0, max: maxOf(p, item) }))
	),
	Attempt: Arr.map(attempts, ([child, p, item, n]) => ({ child, package: p, item, n })),
	Grant: [
		...Arr.map(c.granted, (p) => ({ sub: signedIn, package: p })),
		...Arr.map(packages, (p) => ({ sub: other, package: p }))
	]
})

const sorted = (rows: ReadonlyArray<string>): ReadonlyArray<string> => Arr.sort(rows, Order.String)

/** Each read's rows over a world holding the content of the packages `held` passes and every attempt, as text, sorted:
 * each stored relation's definition read over that world. */
const rowsOver = (held: (p: number) => boolean) => {
	const reached = Arr.filter(attempts, ([, p]) => held(p))
	const credit = sorted(
		Arr.map(reached, ([child, p, item, n]) => `${child},${p},${item},${n},${maxOf(p, item)}`)
	)
	const open = sorted(
		Arr.flatMap(attempts, ([child, p, item, n]) =>
			held(p) && item === 0 ? [] : [`${child},${p},${item},${n}`]
		)
	)
	/** Each learner's attempts at an item, by the learner and the item. */
	const groups = new Map<
		string,
		{ readonly p: number; readonly item: number; readonly tries: number }
	>()
	for (const [child, p, item] of reached) {
		const key = `${child},${p},${item}`
		groups.set(key, { p, item, tries: (groups.get(key)?.tries ?? 0) + 1 })
	}
	const tried = sorted(
		Arr.map([...groups], ([key, g]) => `${key},${maxOf(g.p, g.item)},${g.tries}`)
	)
	return {
		credit,
		open,
		tried,
		scored: credit,
		reached: sorted(
			Arr.dedupe(Arr.map(reached, ([child, p, item]) => `${child},${item},${maxOf(p, item)}`))
		),
		/** Each adaptivity as Postgres writes a boolean as text. */
		copied: sorted(
			Arr.map(
				reached,
				([child, p, item, n]) => `${child},${p},${item},${n},${item === 0 ? "t" : "f"}`
			)
		),
		passed: sorted(
			Arr.flatMap(reached, ([child, p, item, n]) =>
				maxOf(p, item) >= 11 ? [`${child},${p},${item},${n}`] : []
			)
		),
		named: credit,
		opened: open
	}
}

/** Each read's rows over the role's world, the model: every attempt, and the content of the granted packages alone. */
export const worldRows = (c: SealedCase) => rowsOver((p) => Arr.contains(c.granted, p))

/** Each stored relation's table's rows, every row of the content held. */
export const tableRows = rowsOver(() => true)
