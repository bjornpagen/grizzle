/** What union-arm-types.test.ts reads: a role's read of a union of two relations' arms, and its installed view's casts. */

import { defined } from "@bjornpagen/testing/assert"
import { element, type FiniteSpace, finite } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect } from "effect"
import type { ServedRefusal } from "#adapter/served/compile.ts"
import { builtLogin } from "#adapter/served/login.ts"
import { firstCodebook } from "#compiler/ir/codes.ts"
import { natural } from "#compiler/public/fields.ts"
import { type AnySchema, login, role, schema } from "#compiler/public/schema.ts"
import { queryOver, varsOver } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import { rostersOf } from "#compiler/schema/own.ts"
import { relationBuilder } from "#compiler/schema/relation.ts"
import type { CreateView, Expr } from "#compiler/sql/ast.ts"
import { printObjectName, printType } from "#compiler/sql/print.ts"
import { inertVisitor, visitSelect } from "#compiler/sql/transform.ts"
import type { FieldBase } from "#compiler/types/fields/field.ts"
import type { EntryValue } from "#compiler/types/schema/world.ts"
import { compiledInstallation } from "#test/support/compiled-served.ts"
import { Id } from "#test/support/ids.ts"
import { owning } from "#test/support/policy.ts"

/**
 * A case: whether each arm of the union delivers its `n` by its relation's stored natural, or by the literal 0n, which
 * the union types at natural where the other arm reads one (check/checker.ts #positionedTypes) and at bigint where
 * neither does. Each arm delivers its `id` by its relation's stored Id.
 */
interface Shape {
	readonly first: "stored" | "literal"
	readonly second: "stored" | "literal"
}

export const shapeGen: FiniteSpace<Shape> = finite((source) => ({
	first: source.draw(element(["stored", "literal"] as const)),
	second: source.draw(element(["stored", "literal"] as const))
}))

/** One cast of the view's text: the type it casts to, printed, and whether its operand is a column it reads. */
interface ViewCast {
	readonly type: string
	readonly ofColumn: boolean
}

/** A domain the installation declares and its base, printed as a cast names each. */
interface Domain {
	readonly domain: string
	readonly base: string
}

/** The installed view of the case's read, the types its columns are declared at, printed, and every cast its text holds. */
export interface InstalledView {
	readonly view: CreateView
	/** Id's domain and natural's, each beside its base, printed as a cast names them. */
	readonly domains: { readonly id: Domain; readonly n: Domain }
	readonly casts: ReadonlyArray<ViewCast>
}

/** Every cast `view`'s query holds, outermost first. */
const castsOf = (view: CreateView): ReadonlyArray<ViewCast> => {
	const casts: Array<ViewCast> = []
	visitSelect(view.query, {
		...inertVisitor,
		expr: (e: Expr) => {
			if (e.kind === "cast") {
				casts.push({ type: printType(e.type), ofColumn: e.expr.kind === "column" })
			}
		}
	})
	return casts
}

/**
 * The relation `name` keyed by an Id `id` and holding a natural `n`, typed as widely as the relation builder gives, as
 * the oracle's drawn relations are (oracle/public/build.ts RelationValue): a union one arm of which delivers `n` by the
 * literal 0n is no query the typed facade takes, which refuses a union whose arms deliver a field at two types.
 */
const arming = (name: string) => {
	const fields: Readonly<Record<string, FieldBase>> = { id: Id, n: natural }
	const key: readonly [string, ...Array<string>] = ["id"]
	return relationBuilder(name, fields, key, [])
}

/**
 * The installation of the role `reader` of a login `server` reading W, the case's union of A's arm and B's, A and B
 * each keyed by an Id and holding a natural `n`: its view of W, the domains it installs for Id and natural, by their
 * bases, and every cast of the view's text.
 */
export const installedViewOf = (shape: Shape): Effect.Effect<InstalledView, ServedRefusal> => {
	const A = arming("A")
	const B = arming("B")
	/** The schema, as widely typed as the record of any entry its role reads, as startup/work.fixtures.ts's base is. */
	const Top: AnySchema = schema("U", [A, B], [])
	/** The arm of `R` the case states: its stored n, or the literal 0n. */
	const arm = (R: typeof A, delivers: Shape["first"]) => (r: RuleValue) => {
		const x = varsOver(R, "x")
		const id = defined(x["id"], "the arm's id")
		return delivers === "stored"
			? r
					.match(R, { id, n: defined(x["n"], "the arm's n") })
					.find({ id, n: defined(x["n"], "the arm's n") })
			: r.match(R, { id }).find({ id, n: 0n })
	}
	/** The role's one entry, W, typed as the record of any entry, as startup/work.fixtures.ts's roles' entries are. */
	const entries: Record<string, EntryValue> = {
		W: queryOver(Top).rule(arm(A, shape.first)).rule(arm(B, shape.second))
	}
	const owned = owning(Top)
	const reader = role(Top, "reader", entries, { writes: {}, contexts: [], scope: {} })
	const served = defined(
		builtLogin(
			login(Top, "server", [reader], { connections: 1000, sla: { millis: 600_000 }, workload: [] })
		),
		"login"
	)
	return Effect.map(
		compiledInstallation(served, owned, firstCodebook(rostersOf(owned))),
		({ installation }) => {
			const views = Arr.flatMap(installation.statements, (s) =>
				s.kind === "createView" ? [s] : []
			)
			const view = defined(
				views.length === 1 ? views[0] : undefined,
				"the installation's one view, W's"
			)
			/** The domain the installation declares over the builtin `base`, beside it. */
			const domainOver = (base: string): Domain => {
				const found = Arr.flatMap(installation.statements, (s) =>
					s.kind === "createDomain" && s.base.kind === "builtin" && s.base.name === base ? [s] : []
				)
				const domain = defined(
					found.length === 1 ? found[0] : undefined,
					`the one domain over ${base}`
				)
				return { domain: printObjectName(domain.name), base: printType(domain.base) }
			}
			return {
				view,
				domains: { id: domainOver("uuid"), n: domainOver("bigint") },
				casts: castsOf(view)
			}
		}
	)
}
