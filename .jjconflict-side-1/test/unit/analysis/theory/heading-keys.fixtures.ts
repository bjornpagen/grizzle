/** What the property of heading-keys.test.ts reads: its box, each case's schema and what its theory and view state. */

import * as Result from "@bjornpagen/grizzle-text/base/result"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import type { CompileError } from "#compiler/core/errors.ts"
import { identifierOf } from "#compiler/core/identity.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { derived, key, on, relation, schema, select, unit } from "#compiler/public/schema.ts"
import type { Carrier } from "#compiler/types/core/phantom.ts"
import type { RuleReadDerived } from "#compiler/types/derived/derived.ts"
import type { Showing } from "#compiler/types/schema/statements.ts"
import { testArtifacts, testCompile } from "#test/support/compile.ts"

/**
 * Start's definition: one arm over Own, two arms each delivering its own `at`, or two arms renaming their columns to
 * `at`, Own's `epoch` and Carried's `start`, as metis's RecordingStart does, each proving its whole heading its key; or
 * Own's facts aggregated by their number, each number's count as its `generation` and its greatest `at` as its own,
 * proving the number its key, its groups.
 */
type Arms = "one arm" | "two arms naming at" | "two arms renaming to at" | "an aggregate"

/**
 * The key's terms: Start's whole heading in its order or another, the number and the generation, the number alone, or
 * the generation alone.
 */
type Terms =
	| "number, generation, at"
	| "at, number, generation"
	| "number, generation"
	| "number"
	| "generation"

/**
 * Where Start's rows live: in its definition alone, read live, or in a table of its own, which the installation keeps
 * where every relation it reads sits in a unit sealed at founding, keyed by the number first (analysis/derived/storage.ts).
 */
type Holding = "live" | "stored"

/**
 * The name the key is stated over: Start, or Started, Start's definition under another name, which the schema declares
 * beside it in every case. Stored, the two are one relation (analysis/derived/canonical.ts), Start, first in name order,
 * its canonical relation's name and Started an alias of it, installed as Start's table.
 */
type Over = "Start" | "Started"

/**
 * A case: Start's definition, where its rows live, the key's terms, the name it is stated over, and whether the key
 * reads Start's facts whose `at` is not 0.
 */
interface HeadingCase {
	readonly arms: Arms
	readonly holding: Holding
	readonly terms: Terms
	readonly over: Over
	readonly selected: boolean
}

export const headingGen: Gen<HeadingCase> = (s) => ({
	arms: s.draw(
		element<Arms>(["one arm", "two arms naming at", "two arms renaming to at", "an aggregate"])
	),
	holding: s.draw(element<Holding>(["live", "stored"])),
	over: s.draw(element<Over>(["Start", "Started"])),
	terms: s.draw(
		element<Terms>([
			"number, generation, at",
			"at, number, generation",
			"number, generation",
			"number",
			"generation"
		])
	),
	selected: s.draw(element([false, true]))
})

export type HeadingFeature =
	| "a whole heading in its order"
	| "a whole heading in another order"
	| "a whole heading over renamed arms"
	| "an aggregate's groups"
	| "a proven key over a selection"
	| "a proven key of a stored relation"
	| "a key holding no proven key"
	| "a key holding no proven key over a stored relation's every fact"
	| "a key holding no proven key over a stored relation's selection, refused"
	| "a key holding no proven key over a stored relation's every fact, stated over Started"

const Own = relation("Own", { id: int4, number: int4, generation: int4, epoch: int4, at: int4 }, [
	"number",
	"id"
])
const Carried = relation(
	"Carried",
	{ id: int4, number: int4, generation: int4, start: int4, at: int4 },
	["number", "id"]
)

/** Own and Carried, in a unit of each number sealed at founding where Start is stored, in none where it is live. */
const baseOf = (holding: Holding) =>
	schema(
		"HeadingKeysBase",
		[Own, Carried],
		holding === "stored" ? [unit.sealed("Book", { number: int4 }, "keyed")] : []
	)

/** Start's heading: the columns every arm delivers, an int4 each, or an aggregate's count as its generation. */
interface StartHeading {
	readonly number: Carrier<number>
	readonly generation: Carrier<number | bigint>
	readonly at: Carrier<number>
}

/** The case's key over Start or Started: over its facts whose `at` is not 0 where the case selects, over every fact else. */
const keyOver = <S extends RuleReadDerived & Showing<Over, StartHeading>>(
	over: S,
	c: HeadingCase
) => {
	const side = c.selected ? select(over, (x) => Logic.not(Logic.eq(x.at, 0))) : over
	switch (c.terms) {
		case "number, generation, at":
			return key(on(side, "number", "generation", "at"))
		case "at, number, generation":
			return key(on(side, "at", "number", "generation"))
		case "number, generation":
			return key(on(side, "number", "generation"))
		case "number":
			return key(on(side, "number"))
		case "generation":
			return key(on(side, "generation"))
	}
}

/**
 * Start and Started, each of the case's arms over its Base, their heading (number, generation, at), and the case's key over
 * the one it names.
 */
const schemaOf = (c: HeadingCase) => {
	const Base = baseOf(c.holding)
	const ownAt = query(Base).rule((r) => {
		const { number, generation, at } = v(Own, "own")
		return r.match(Own, { number, generation, at }).find({ number, generation, at })
	})
	switch (c.arms) {
		case "one arm": {
			const Start = derived("Start", ownAt)
			const Started = derived("Started", ownAt)
			return schema.extend(
				[Base],
				"HeadingKeys",
				[Start, Started],
				[c.over === "Start" ? keyOver(Start, c) : keyOver(Started, c)]
			)
		}
		case "two arms naming at": {
			const definition = ownAt.rule((r) => {
				const { number, generation, at } = v(Carried, "carried")
				return r.match(Carried, { number, generation, at }).find({ number, generation, at })
			})
			const Start = derived("Start", definition)
			const Started = derived("Started", definition)
			return schema.extend(
				[Base],
				"HeadingKeys",
				[Start, Started],
				[c.over === "Start" ? keyOver(Start, c) : keyOver(Started, c)]
			)
		}
		case "two arms renaming to at": {
			const definition = query(Base)
				.rule((r) => {
					const { number, generation, epoch } = v(Own, "own")
					return r.match(Own, { number, generation, epoch }).find({ number, generation, at: epoch })
				})
				.rule((r) => {
					const { number, generation, start } = v(Carried, "carried")
					return r
						.match(Carried, { number, generation, start })
						.find({ number, generation, at: start })
				})
			const Start = derived("Start", definition)
			const Started = derived("Started", definition)
			return schema.extend(
				[Base],
				"HeadingKeys",
				[Start, Started],
				[c.over === "Start" ? keyOver(Start, c) : keyOver(Started, c)]
			)
		}
		case "an aggregate": {
			const definition = query(Base).rule((r) => {
				const { id, number, at } = v(Own, "own")
				return r
					.match(Own, { id, number, at })
					.find({ number, generation: r.count(), at: r.max(at) })
			})
			const Start = derived("Start", definition)
			const Started = derived("Started", definition)
			return schema.extend(
				[Base],
				"HeadingKeys",
				[Start, Started],
				[c.over === "Start" ? keyOver(Start, c) : keyOver(Started, c)]
			)
		}
	}
}

/**
 * What the case's compiled schema states of its key: where the relation it is stated over lives, the laws its theory
 * states of the key statement, the keys that relation's view as a query reads it holds beyond those its definition
 * proves, and the key evidence the theory states of the law; or the compile's refusal.
 */
interface Stated {
	readonly holding: string | undefined
	readonly laws: number
	readonly viewKeys: number
	/**
	 * Each key the theory states as evidence of the key statement's law: the relation it names, and whether the
	 * constraint it names is the UNIQUE the law model installs for that law, the constraint a key a query proves by it
	 * rests on (analysis/physical/evidence.ts theoryCatalog).
	 */
	readonly evidenced: ReadonlyArray<{ readonly relation: string; readonly installed: boolean }>
}

export const statedOf = (c: HeadingCase): Result.Result<Stated, CompileError> =>
	Result.map(testArtifacts(schemaOf(c), testCompile), (artifacts) => {
		const checked = artifacts.laws.checked
		const held = checked.relation(c.over, SourceLoc("heading-keys", []))
		const proven = checked.canonicalNamed(c.over)?.definition.read.keys.length ?? 0
		const keyLaws = Arr.filter(artifacts.laws.theory.laws, (law) => law.source.kind === "key")
		return {
			holding: checked.holding(c.over)?.kind,
			laws: keyLaws.length,
			viewKeys: held.kind === "derived" ? held.analysis.read.keys.length - proven : -1,
			evidenced: Arr.flatMap(artifacts.laws.theory.evidence.keys, (k) =>
				Arr.some(keyLaws, (law) => law.id === k.law)
					? [
							{
								relation: k.relation,
								installed: Arr.some(
									artifacts.laws.natives,
									(n) =>
										n.namespace === "constraint" &&
										n.object.kind === "Unique" &&
										n.object.lawIds.includes(k.law) &&
										identifierOf(n.named) === k.constraint
								)
							}
						]
					: []
			)
		}
	})

/** The fields of the case's key, as its terms name them. */
const fieldsOf = (terms: Terms): ReadonlyArray<string> => {
	switch (terms) {
		case "number, generation, at":
		case "at, number, generation":
			return ["number", "generation", "at"]
		case "number, generation":
			return ["number", "generation"]
		case "number":
			return ["number"]
		case "generation":
			return ["generation"]
	}
}

/**
 * The key Start's definition proves, the second implementation the theory's (analysis/derived/analyze.ts provesKey) is
 * held to, from its arms alone: an aggregate's groups, the number, which each group's one fact holds; else its whole
 * heading, its facts a set, where no arm delivers a key of the relation it reads.
 */
const provenKeyOf = (arms: Arms): ReadonlyArray<string> =>
	arms === "an aggregate" ? ["number"] : ["number", "generation", "at"]

/**
 * Whether the case's key holds the key Start's definition proves: then it holds of every database, over every fact and
 * any selection of them, live or stored, and states no law; else it states one.
 */
export const holdsProvenKey = (c: HeadingCase): boolean =>
	Arr.every(provenKeyOf(c.arms), (f) => Arr.contains(fieldsOf(c.terms), f))
