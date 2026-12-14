/** What the property of computed-negation.test.ts reads: its box, each case's schema, and its judgement. */

import { assert } from "@bjornpagen/testing/assert"
import { boolean, element, type Gen } from "@bjornpagen/testing/gen"
import { installOptions } from "#compiler/physical/install/compile.ts"
import { Logic, Text, Type } from "#compiler/public/compute.ts"
import { domain, int8 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { contained, derived, mutable, on, relation, schema, unit } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { testKey } from "#test/support/kernel/key.ts"
import { owning } from "#test/support/policy.ts"

/**
 * How the derived source computes the fields its containment pairs from its variables: Type.base of each, as metis's
 * DemandedSitting finds its demands' child and stage; the greatest of the stage and one, an int8; a function of a text, the
 * child lowercased.
 */
const heads = ["base", "greatest", "lowercase"] as const

/**
 * The target each head's containment is into: an insert-only Key, or for the bases a mutable one too, its deletes held by
 * the judge's probes of Demand at a lost key. A mutable target under a computed head is no case: its lost probe reads
 * Demand at a computed key, which a law's index request states no form of (physical/ddl/rules.ts routineRequests).
 */
interface Case {
	readonly head: (typeof heads)[number]
	readonly mutable: boolean
}

export const caseGen: Gen<Case> = (s) => {
	const head = s.draw(element(heads))
	return { head, mutable: head === "base" && s.draw(boolean) }
}

export type Feature =
	| Case["head"]
	| "a mutable target"
	| "an insert-only target"
	| "metis's demanded sitting"

/** A name, a text of lowercase letters. */
const Name = str.regex("^[a-z]{1,8}$")
const learnerKey = Symbol("Learner")
/** A learner's name, a domain over text, as metis's child is. */
const Learner = domain(learnerKey, "Learner", Name, (s) => Text.startsWith(s, "l"))
const stageKey = Symbol("Stage")
/** A sitting's stage, a domain over int8, as qti-pie's SittingKey is. */
const Stage = domain(stageKey, "Stage", int8, (s) => Logic.ge(s, 0n))

const Demand = relation("Demand", { child: Learner, stage: Stage, item: int8 }, [
	"child",
	"stage",
	"item"
])
const Key = relation("Key", { child: Name, number: int8 }, ["child", "number"])

/**
 * The case's schema: the demanded sittings, each demand's child and stage computed by the case's head, contained in Key,
 * the containment whose violation query negates Key at the computed terms, and a mutable Key's probes.
 */
const schemaOf = (c: Case) => {
	const Base = schema(
		"computed_negation",
		[Demand, Key],
		c.mutable ? [unit("Child", { child: Name }, "keyed"), mutable(Key)] : []
	)
	const Demanded = derived(
		"Demanded",
		query(Base).rule((r) => {
			const { child, stage } = v(Demand, "demand")
			return r.match(Demand, { child, stage }).find(
				c.head === "base"
					? { child: Type.base(child), stage: Type.base(stage) }
					: c.head === "greatest"
						? {
								child: Type.base(child),
								stage: Logic.greatest(Type.base(stage), Type.literal(int8, 1n))
							}
						: { child: Text.lower(Type.base(child)), stage: Type.base(stage) }
			)
		})
	)
	return schema.extend(
		[Base],
		"computed_negation_1",
		[Demanded],
		[contained(on(Demanded, "child", "stage"), on(Key, "child", "number"))]
	)
}

/** One case: the schema compiles to its installation, the containment's violation query among it. */
export const judged = (c: Case, note: (f: Feature) => void): void => {
	const owned = owning(schemaOf(c))
	const installation = fixtureInstallation(owned, installOptions(owned, testKey, "pinned"))
	assert.ok(
		installation.ok,
		`a containment of a source computing its fields by ${c.head} into a${c.mutable ? " mutable" : "n insert-only"} target compiles: ${installation.ok ? "" : installation.error.message}`
	)
	note(c.head)
	note(c.mutable ? "a mutable target" : "an insert-only target")
	if (c.head === "base" && c.mutable) {
		note("metis's demanded sitting")
	}
}
