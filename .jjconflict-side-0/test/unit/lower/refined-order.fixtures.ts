/** What the properties of refined-order.test.ts read: its spaces, models and helpers. */

import { defined } from "@bjornpagen/testing/assert"
import { Effect } from "effect"
import { builtLogin } from "#adapter/served/login.ts"
import { type Direction } from "#compiler/core/order.ts"
import { firstCodebook } from "#compiler/ir/codes.ts"

import { param, query, v } from "#compiler/public/query.ts"
import {
	derived,
	login,
	relation,
	role,
	schema,
	unit,
	wholeEntriesOf
} from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { workload } from "#compiler/public/workload.ts"
import { rostersOf } from "#compiler/schema/own.ts"
import type { Expr, OrderItem, SqlStatement, Target } from "#compiler/sql/ast.ts"
import { identityHooks, transformStatement } from "#compiler/sql/transform.ts"
import { compiledInstallation } from "#test/support/compiled-served.ts"
import { installedCatalog } from "#test/support/evidence.ts"
import { Id } from "#test/support/ids.ts"
import { owning } from "#test/support/policy.ts"

const Slug = str.regex("^[a-z][a-z0-9-]*$")

const Prose = str.regex("^.*$", "su")

const Article = relation("Article", { id: Id, slug: Slug, title: Prose }, ["id"])

/** The articles, each in a unit of its own, keyed by its id. */
const Stored = schema("RefinedOrder", [Article], [unit("Story", { id: Id }, "keyed")])

const Listed = derived(
	"Listed",
	query(Stored).rule((r) => {
		const { id, slug, title } = v(Article, "article")
		return r.match(Article, { id, slug, title }).find({ id, slug, title })
	})
)

export const Refined = schema.extend([Stored], "Refined", [Listed], [])

type Source = "a derived relation's column" | "a declared parameter"

type Shape =
	| "the tag alone"
	| "the title and the tag, by the tag"
	| "the title and the tag, by both"

/**
 * Each listed article's slug, a derived relation's column, alone or with its title, deduplicated and ordered as drawn.
 */
const listedTags = (shape: Shape, direction: Direction) => {
	if (shape === "the tag alone") {
		return query(Refined)
			.rule((r) => {
				const { slug } = v(Listed, "listed")
				return r.match(Listed, { slug }).find({ tag: slug })
			})
			.orderBy(["tag", direction])
	}
	const read = query(Refined).rule((r) => {
		const { slug, title } = v(Listed, "listed")
		return r.match(Listed, { slug, title }).find({ title, tag: slug })
	})
	return shape === "the title and the tag, by the tag"
		? read.orderBy(["tag", direction])
		: read.orderBy(["title", direction], ["tag", direction])
}

/**
 * The tag the caller passes, a declared parameter, alone or with each listed article's title, deduplicated and ordered
 * as drawn.
 */
const passedTags = (shape: Shape, direction: Direction) => {
	if (shape === "the tag alone") {
		return query(Refined)
			.rule((r) => {
				const { title } = v(Listed, "listed")
				return r.match(Listed, { title }).find({ tag: param("tag", Slug) })
			})
			.orderBy(["tag", direction])
	}
	const read = query(Refined).rule((r) => {
		const { title } = v(Listed, "listed")
		return r.match(Listed, { title }).find({ title, tag: param("tag", Slug) })
	})
	return shape === "the title and the tag, by the tag"
		? read.orderBy(["tag", direction])
		: read.orderBy(["title", direction], ["tag", direction])
}

/**
 * Each article's slug, a stored column of its refinement's domain, with its title, deduplicated and ordered by the slug:
 * a part whose rows deduplicate and are delivered in an order, which the statement holds in a CTE of its WITH and orders
 * as its part reads it (shapes/index.ts OptimizedDelivery #formed); alone, a statement of one part, or with each
 * article's id attached by its slug, a part of its own after it.
 */
export const heldTags = (parts: HeldParts, direction: Direction) => {
	const read = query(Refined).rule((r) => {
		const { slug, title } = v(Article, "article")
		return r.match(Article, { slug, title }).find({ title, tag: slug })
	})
	return parts === "one part"
		? read.orderBy(["tag", direction])
		: read
				.attach(
					"articles",
					(p) =>
						query(Refined).rule((r) => {
							const { id } = v(Article, "article")
							return r.match(Article, { id, slug: p.tag }).find({ id })
						}),
					"array"
				)
				.orderBy(["tag", direction])
}

/** How many parts a statement of the held tags delivers. */
type HeldParts = "one part" | "two parts"

/** Every cast to a named type, a domain of the installation, any query of `statement` holds. */
export const domainCasts = (statement: SqlStatement): ReadonlyArray<Expr> => {
	const found: Array<Expr> = []
	transformStatement(statement, {
		...identityHooks,
		expr: (e) => {
			if (e.kind === "cast" && e.type.kind === "named") {
				found.push(e)
			}
			return e
		}
	})
	return found
}

/** The query each source of the tag reads. */
export const tagged = Object.freeze({
	"a derived relation's column": listedTags,
	"a declared parameter": passedTags
} satisfies Record<Source, (shape: Shape, direction: Direction) => unknown>)

const owned = owning(Refined)

/** The reader of Refined whose login's workload serves the parameter's program. */
const reader = role(Refined, "reader", wholeEntriesOf(Refined), {
	writes: {},
	contexts: [],
	scope: {}
})

/**
 * The installation the queries are compiled over, as `grizzle generate` compiles it with a login whose workload serves
 * the parameter's program (test/support/compiled-served.ts compiledInstallation), so its pattern domain is installed
 * (physical/install/plan.ts ParamSource `planned`).
 */
export const installation = await compiledInstallation(
	defined(
		builtLogin(
			login(Refined, "server", [reader], {
				connections: 1000,
				sla: { millis: 600_000 },
				workload: [workload(reader, { passedTags: passedTags("the tag alone", "asc") })]
			})
		),
		"the reader's login"
	),
	owned,
	firstCodebook(rostersOf(owned))
).pipe(
	Effect.map((compiled) => compiled.installation),
	Effect.runPromise
)

export const catalog = installedCatalog(installation)

/** A query over a core: its ORDER BY, the core's targets, and whether the core is SELECT DISTINCT. */
interface OrderedCore {
	readonly orderBy: ReadonlyArray<OrderItem>
	readonly targets: ReadonlyArray<Target>
	readonly distinct: boolean
}

/** Every query of a statement, at any depth, whose body is a core. */
export const orderedCores = (statement: SqlStatement): ReadonlyArray<OrderedCore> => {
	const found: Array<OrderedCore> = []
	transformStatement(statement, {
		...identityHooks,
		select: (s) => {
			if (s.body.kind === "core") {
				found.push({
					orderBy: s.orderBy,
					targets: s.body.targets,
					distinct: s.body.distinct === true
				})
			}
			return s
		}
	})
	return found
}

export type Feature = "ordered by a cast output" | "ordered by two outputs" | "the tag alone"

export type HeldFeature = "a statement of one part" | "a statement of two parts"
