/** What the property of literal-opposite.test.ts reads: each place a bare literal meets a column, and its compile. */

import * as Result from "@bjornpagen/grizzle-text/base/result"
import { String as Str } from "effect"
import { catchCompileError } from "#compiler/core/canonical.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import { identity } from "#compiler/core/identity.ts"
import { compileInstallation } from "#compiler/program/install.ts"
import { Logic } from "#compiler/public/compute.ts"
import { float4, int4, numeric } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { contained, derived, on, relation, schema, select } from "#compiler/public/schema.ts"
import {
	codebookFor,
	compileTemplate,
	type FixtureSchema,
	firstCodes,
	schemaInputOf,
	testCompile
} from "#test/support/compile.ts"
import { parsedSchemaName } from "#test/support/kernel/naming.ts"
import { planRealInstall } from "#test/support/oracle/install/real.ts"

/**
 * Where a bare literal meets a numeric(5, 1) column: a select() side's selection, as a containment reads it; a rule's
 * match binding, as a containment into the rule reads it, over a relation keyed by the column's id alone or by id and
 * the column, which a rule fixing the column lowers to a foreign key; a read's match binding, a negated match's binding,
 * and a read's predicate by `eq`, `between` and `in`. And where one meets a real column, the other type that rounds a
 * value into itself: a read's match binding and its `eq`.
 */
export const places = [
	"a selection a containment reads",
	"a match binding a containment reads, keyed by id",
	"a match binding a containment reads, keyed by id and x",
	"a read's match binding",
	"a read's negated match binding",
	"a read's eq",
	"a read's between",
	"a read's in",
	"a real's match binding",
	"a real's eq"
] as const
export type Place = (typeof places)[number]

/**
 * The literals: one its column's type holds as written; one of more fraction digits than it holds, which PostgreSQL's
 * coercion would round into the type and a comparison reads exactly; one past its precision, of more digits in all;
 * and one past its range, which no value of the type is.
 */
export const literals = [
	"as written",
	"more digits",
	"past its precision",
	"past its range"
] as const
export type LiteralForm = (typeof literals)[number]

/**
 * Each literal opposite numeric(5, 1): 1.3; 1.25, which its coercion rounds to 1.3; 99999.9, five integer digits where
 * it holds four; and Infinity, which no numeric(p, s) holds.
 */
const decimals = {
	"as written": "1.3",
	"more digits": "1.25",
	"past its precision": "99999.9",
	"past its range": "Infinity"
} as const

/**
 * Each literal opposite real: 0.5, a binary32 value; 0.1 and 16777217, which its coercion rounds to binary32's nearest;
 * and 1e40, past binary32's range.
 */
const reals = {
	"as written": 0.5,
	"more digits": 0.1,
	"past its precision": 16777217,
	"past its range": 1e40
} as const

/**
 * Whether a place is a real's predicate operand, which its builder holds to binary32's range as it builds the term
 * (scalar/compute/builders.ts literal); a real's match binding is judged as written.
 */
const atReal = (place: Place): boolean => place === "a real's eq"

/**
 * How each literal is refused where it is: none as written; past its type's range, numeric(5, 1)'s infinity as outside
 * it, and real's 1e40 as outside it at a match binding, and as no value of real at all at a predicate, whose builder
 * refuses it as it reads the operand (scalar/compute/
 * builders.ts literal); else for its digits.
 */
export const expectedOf = (c: Placed): Verdict["kind"] =>
	c.literal === "as written"
		? "compiled"
		: c.literal === "past its range"
			? atReal(c.place)
				? "refused as no value"
				: "refused as outside"
			: "refused for its digits"

/** What the refusal of a case's literal names: the literal as written and the type it is compared at. */
const refusedFor = (c: Placed): readonly [literal: string, type: string] =>
	c.place === "a real's match binding" || c.place === "a real's eq"
		? [`${reals[c.literal]}`, "real"]
		: [decimals[c.literal], "numeric(5,1)"]

/** One case: a place and a literal. */
export interface Placed {
	readonly place: Place
	readonly literal: LiteralForm
}

const B = relation("B", { id: int4, x: numeric(5, 1) }, ["id"])

/** B keyed by id and x, so a rule fixing x is keyed within B and lowers to a foreign key. */
const BKeyed = relation("BKeyed", { id: int4, x: numeric(5, 1) }, ["id", "x"])

const A = relation("A", { id: int4 }, ["id"])

const N = relation("N", { x: numeric(5, 1) }, ["x"])

const R = relation("R", { id: int4, y: float4 }, ["id"])

const Base = schema("LiteralOpposite", [B, BKeyed, A, N, R], [])

/** A containment into a rule binding x of B, keyed by id alone or by id and x, to `value`, which its law reads. */
const ruleBound = (keyed: boolean, value: (typeof decimals)[LiteralForm]): FixtureSchema => {
	const At = derived(
		"At",
		keyed
			? query(Base).rule((r) => {
					const { id } = v(BKeyed, "b")
					return r.match(BKeyed, { id, x: value }).find({ id })
				})
			: query(Base).rule((r) => {
					const { id } = v(B, "b")
					return r.match(B, { id, x: value }).find({ id })
				})
	)
	return schema.extend([Base], "LiteralOppositeRule", [At], [contained(on(A, "id"), on(At, "id"))])
}

/** The schema of a place a containment reads, or the read of a place a query reads. */
const compiled = (c: Placed): Result.Result<unknown, CompileError> => {
	const installed = (s: FixtureSchema) =>
		Result.flatMap(codebookFor(schemaInputOf(s), firstCodes), (codes) =>
			planRealInstall(s, {
				installation: identity.schema(parsedSchemaName("LiteralOpposite")),
				extensions: [],
				codes,
				compile: compileInstallation
			})
		)
	const read = (q: unknown) => compileTemplate(q, Base, testCompile)
	switch (c.place) {
		case "a selection a containment reads":
			return installed(
				schema(
					"LiteralOpposite",
					[B, A],
					[
						contained(
							on(A, "id"),
							on(
								select(B, (b) => Logic.eq(b.x, decimals[c.literal])),
								"id"
							)
						)
					]
				)
			)
		case "a match binding a containment reads, keyed by id":
			return installed(ruleBound(false, decimals[c.literal]))
		case "a match binding a containment reads, keyed by id and x":
			return installed(ruleBound(true, decimals[c.literal]))
		case "a read's match binding":
			return read(
				query(Base).rule((r) => {
					const { id } = v(B, "b")
					return r.match(B, { id, x: decimals[c.literal] }).find({ id })
				})
			)
		case "a read's negated match binding":
			return read(
				query(Base).rule((r) => {
					const { id } = v(A, "a")
					return r
						.match(A, { id })
						.where(r.not(N, { x: decimals[c.literal] }))
						.find({ id })
				})
			)
		case "a read's eq":
			return read(
				query(Base).rule((r) => {
					const { id, x } = v(B, "b")
					return r.match(B, { id, x }).where(Logic.eq(x, decimals[c.literal])).find({ id })
				})
			)
		case "a read's between":
			return read(
				query(Base).rule((r) => {
					const { id, x } = v(B, "b")
					return r
						.match(B, { id, x })
						.where(Logic.between(x, decimals[c.literal], "2.0"))
						.find({ id })
				})
			)
		case "a real's match binding":
			return read(
				query(Base).rule((r) => {
					const { id } = v(R, "r")
					return r.match(R, { id, y: reals[c.literal] }).find({ id })
				})
			)
		case "a real's eq":
			return read(
				query(Base).rule((r) => {
					const { id, y } = v(R, "r")
					return r.match(R, { id, y }).where(Logic.eq(y, reals[c.literal])).find({ id })
				})
			)
		case "a read's in":
			return read(
				query(Base).rule((r) => {
					const { id, x } = v(B, "b")
					return r
						.match(B, { id, x })
						.where(Logic.in(x, [decimals[c.literal]]))
						.find({ id })
				})
			)
	}
}

/**
 * The compile of a case: compiled, or refused for its literal, MalformedDescription's literalOutside naming the literal
 * and the type it is compared at, for its digits, whether the compile returns the refusal or a builder throws it as it types the predicate; any other
 * refusal is its own message.
 */
type Verdict =
	| { readonly kind: "compiled" }
	| { readonly kind: "refused for its digits" }
	| { readonly kind: "refused as outside" }
	| { readonly kind: "refused as no value" }
	| { readonly kind: "refused otherwise"; readonly message: string }

const verdictOfError = (c: Placed, error: CompileError): Verdict => {
	const { reason } = error
	const [literal, type] = refusedFor(c)
	if (
		reason._tag === "MalformedDescription" &&
		reason.what.kind !== "literalOutside" &&
		Str.includes("a number within real's binary32 range")(error.message)
	) {
		return { kind: "refused as no value" }
	}
	if (
		reason._tag !== "MalformedDescription" ||
		reason.what.kind !== "literalOutside" ||
		reason.what.outside.literal !== literal ||
		reason.what.outside.type !== type
	) {
		return { kind: "refused otherwise", message: error.message }
	}
	switch (reason.what.outside.fault) {
		case "digits":
			return { kind: "refused for its digits" }
		case "outside":
			return { kind: "refused as outside" }
	}
}

export const verdictOf = (c: Placed): Verdict => {
	const result = Result.flatMap(
		catchCompileError(() => compiled(c)),
		(r) => r
	)
	return result.ok ? { kind: "compiled" } : verdictOfError(c, result.error)
}
