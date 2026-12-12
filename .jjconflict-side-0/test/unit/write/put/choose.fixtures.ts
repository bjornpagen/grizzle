/** What the properties of choose.test.ts read: its spaces, models and helpers. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param } from "#compiler/public/query.ts"
import { key, mutable, on, relation, schema, select, unit } from "#compiler/public/schema.ts"
import { logicValue } from "#compiler/query/build/logic.ts"
import { queryOver as query, type QueryValue, varsOver as v } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import { paramValue } from "#compiler/query/build/rule.ts"
import { changeSetOver as ChangeSet } from "#compiler/write/changeset/value.ts"
import type { PutChoice } from "#compiler/write/put/choose.ts"

/** The unique objects of R beside its primary key. */
type Uniques = "none" | "key(c)" | "key over a selected primary key" | "key(d)"

/** How the ChangeSet puts R, in one stratum. */
type Form =
	| "replace"
	| "replace beside an insert"
	| "own facts"
	| "own facts as they stand"
	| "own facts beside a deletion"
	| "own fact at a parameter key, a step"
	| "own fact filtered to a parameter key, a step"
	| "own fact after S's step"
	| "enumerated"
	| "enumerated after an insert in an earlier stratum"

/** The statement a put lowers to, and why. */
export interface Choice {
	readonly target: PutChoice["target"]
	readonly reason: PutChoice["reason"]
}

/** A choice's feature: its statement and its reason. */
export type ChoiceFeature = `${PutChoice["target"]} (${PutChoice["reason"]})`

export const featureOf = (c: Choice): ChoiceFeature => `${c.target} (${c.reason})`

const R = relation("R", { b: int4, c: int4, d: int4 }, ["b", "c"])

/** A closed relation of R's key, which a put of R joins at a parameter key, so the read is a navigation of two steps. */
const S = relation("S", { b: int4, c: int4, e: int4 }, ["b", "c"])

export const schemaOf = (uniques: Uniques) =>
	schema(
		"Put",
		[R, S],
		[
			unit("Bs", { b: int4 }, "keyed"),
			mutable(R),
			...(uniques === "key(c)"
				? [key(on(R, "c"))]
				: uniques === "key over a selected primary key"
					? [
							key(
								on(
									select(R, (r) => Logic.eq(r.b, 1)),
									"b",
									"c"
								)
							)
						]
					: uniques === "key(d)"
						? [key(on(R, "d"))]
						: [])
		]
	)

/** The facts of the relation parameter `rows`, put as they are. */
const fromRows = (s: ReturnType<typeof schemaOf>): QueryValue =>
	query(s).rule((r: RuleValue) => {
		const { b, c, d } = v(R, "row")
		return r.match(r.relation("rows", R.fields), { b, c, d }).find({ b, c, d })
	})

/** Every stored fact of R with d = $scope whose key the relation parameter `rows` lacks. */
const scopedOutside = (s: ReturnType<typeof schemaOf>): QueryValue =>
	query(s).rule((r: RuleValue) => {
		const { b, c, d } = v(R, "stored")
		return r
			.match(R, { b, c, d })
			.where(logicValue.eq(d, param("scope", int4)))
			.where(r.not(r.relation("rows", R.fields), { b, c }))
			.find({ b, c, d })
	})

/** Every stored fact of R as it stands, each field read from the fact itself: a put whose every key is a stored fact's,
 * and whose d is that fact's, so no value of a unique object over d moves. */
const factsAsTheyStand = (s: ReturnType<typeof schemaOf>): QueryValue =>
	query(s).rule((r: RuleValue) => {
		const { b, c, d } = v(R, "stored")
		return r.match(R, { b, c, d }).find({ b, c, d })
	})

/** Every stored fact of R, its d set to 1: a put whose every key is a stored fact's. */
const ownFacts = (s: ReturnType<typeof schemaOf>): QueryValue =>
	query(s).rule((r: RuleValue) => {
		const { b, c, d } = v(R, "stored")
		return r.match(R, { b, c, d }).find({ b, c, d: 1 })
	})

/**
 * R's stored fact at the parameter key ($b, $c) where S's fact at it has e < 5, its d set to 1: a read the navigation
 * lowers to a step a relation (ir/rel.ts Step), R's step reading R at the key the step's region fixes to the
 * parameters.
 */
const atParameterKey = (s: ReturnType<typeof schemaOf>): QueryValue =>
	query(s).rule((r: RuleValue) => {
		const { d } = v(R, "stored")
		const { e } = v(S, "beside")
		const b = paramValue("b", int4)
		const c = paramValue("c", int4)
		return r
			.match(R, { b, c, d })
			.match(S, { b, c, e })
			.where(logicValue.lt(e, 5))
			.find({ b, c, d: 1 })
	})

/**
 * atParameterKey with R's key read as variables filtered to the parameters, and the fact found at the parameters: R's
 * step reads R under a filter fixing its key, and each row carries the parameters, which the key's columns hold.
 */
const filteredToParameterKey = (s: ReturnType<typeof schemaOf>): QueryValue =>
	query(s).rule((r: RuleValue) => {
		const { b, c, d } = v(R, "stored")
		const { e } = v(S, "beside")
		const atB = param("b", int4)
		const atC = param("c", int4)
		return r
			.match(R, { b, c, d })
			.match(S, { b, c, e })
			.where(logicValue.eq(b, atB), logicValue.eq(c, atC), logicValue.lt(e, 5))
			.find({ b: atB, c: atC, d: 1 })
	})

/** S's fact at the parameter key, then R's at S's key: R's step reads R at the columns S's step bound, outer to it. */
const afterS = (s: ReturnType<typeof schemaOf>): QueryValue =>
	query(s).rule((r: RuleValue) => {
		const { b, c, d } = v(R, "stored")
		const { e } = v(S, "beside")
		return r
			.match(S, { b, c, e })
			.match(R, { b, c, d })
			.where(logicValue.eq(b, param("b", int4)), logicValue.eq(c, param("c", int4)))
			.find({ b, c, d: 1 })
	})

/** Every stored fact of R with d = 0. */
const zeroFacts = (s: ReturnType<typeof schemaOf>): QueryValue =>
	query(s).rule((r: RuleValue) => {
		const { b, c } = v(R, "stored")
		return r.match(R, { b, c, d: 0 }).find({ b, c, d: 0 })
	})

/** The ChangeSet of a form, R's first put first. */
export const changeSetOf = (s: ReturnType<typeof schemaOf>, form: Form) => {
	const empty = ChangeSet.empty(s)
	switch (form) {
		case "replace":
			return empty.put(R, fromRows(s)).delete(R, scopedOutside(s))
		case "replace beside an insert":
			return empty
				.put(R, fromRows(s))
				.delete(R, scopedOutside(s))
				.insert(R, [{ b: 9, c: 9, d: 9 }])
		case "own facts":
			return empty.put(R, ownFacts(s))
		case "own facts as they stand":
			return empty.put(R, factsAsTheyStand(s))
		case "own facts beside a deletion":
			return empty.put(R, ownFacts(s)).delete(R, zeroFacts(s))
		case "own fact at a parameter key, a step":
			return empty.put(R, atParameterKey(s))
		case "own fact filtered to a parameter key, a step":
			return empty.put(R, filteredToParameterKey(s))
		case "own fact after S's step":
			return empty.put(R, afterS(s))
		case "enumerated":
			return empty.put(R, [{ b: 1, c: 1, d: 1 }])
		case "enumerated after an insert in an earlier stratum":
			return ChangeSet.sequence(
				empty.insert(R, [{ b: 2, c: 2, d: 2 }]),
				empty.put(R, [{ b: 1, c: 1, d: 1 }])
			)
	}
}

/**
 * Whether a form puts R's own facts, each key a stored fact's, and writes nothing else of R: its input unique at R's
 * key by the key its member proves.
 */
export const ownFactsAlone = (form: Form): boolean => {
	switch (form) {
		case "own facts":
		case "own facts as they stand":
		case "own fact at a parameter key, a step":
		case "own fact filtered to a parameter key, a step":
		case "own fact after S's step":
			return true
		case "replace":
		case "replace beside an insert":
		case "own facts beside a deletion":
		case "enumerated":
		case "enumerated after an insert in an earlier stratum":
			return false
	}
}

/** The rules of the header, over the box's names: R's first put's statement and its reason. */
export const expectedOf = (uniques: Uniques, form: Form): Choice => {
	if (uniques === "key(d)" && form !== "own facts as they stand") {
		return { target: "uniqueSplit", reason: "candidateKey" }
	}
	switch (form) {
		case "own facts":
		case "own facts as they stand":
		case "own fact at a parameter key, a step":
		case "own fact filtered to a parameter key, a step":
		case "own fact after S's step":
			return { target: "updateFrom", reason: "existingKeys" }
		case "replace":
		case "replace beside an insert":
		case "own facts beside a deletion":
		case "enumerated":
		case "enumerated after an insert in an earlier stratum":
			return { target: "onConflictDoUpdate", reason: "scalarKey" }
	}
}

const uniquesList: Arr.NonEmptyReadonlyArray<Uniques> = [
	"none",
	"key(c)",
	"key over a selected primary key",
	"key(d)"
]

const forms: Arr.NonEmptyReadonlyArray<Form> = [
	"replace",
	"replace beside an insert",
	"own facts",
	"own facts as they stand",
	"own facts beside a deletion",
	"own fact at a parameter key, a step",
	"own fact filtered to a parameter key, a step",
	"own fact after S's step",
	"enumerated",
	"enumerated after an insert in an earlier stratum"
]

export const caseGen: Gen<readonly [Uniques, Form]> = (source) =>
	[source.draw(element(uniquesList)), source.draw(element(forms))] as const
