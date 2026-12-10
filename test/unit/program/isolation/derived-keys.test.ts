/**
 * A stored derived relation states to the borrow rules every key its definition proves (program/isolation/input.ts
 * relationFacts, derivedKeys): its inherited keys, and each key a dependency its columns hold makes of another, a
 * member of a key's class standing for the field it equals (ViewKey `members`), a column cast injectively from a key
 * field among them (ir/injective.ts comparedValue, which peels a coercion into a domain), and a dependency a
 * containment gives (ViewRead `determined`). Before, the facts of a derived relation stated no key, so a read of it
 * bound no key and a chain of containments onto it learned no unit key there: metis's SittingTest, its stage its
 * assignment's number cast into the ledger's key, its child determined by the number, Assignment's key(number), was
 * keyed by neither stage nor number (lane MAT-NODE).
 *
 * The box: Assignment(child, number) keyed (number); Form(child, number, path) and Note(child, number, text), each
 * keyed (child, number), Form contained in Assignment at (child, number) or not; all under Learner at child; and S,
 * the join of Form and Note at (child, number), stored, delivering child, number, path, text and a stage of the
 * number: the number cast into Stage, a domain over int8, under its key, as metis writes it, or half the number,
 * which two numbers share. Two axes: 4 cases.
 *
 * Oracle: the specification. S's keys are its minimal keys alone, none within another (derivedKeys `kept`): (child,
 * number), with (child, stage) where stage is the number's injective image; where Form's containment in Assignment
 * makes the number determine the child, number alone, and stage alone where it is the number's image. Before, a key
 * found before one within it was kept beside it, so the contained cases stated (child, number) beside number (Neon
 * seals.2-r2 finding 1).
 */

import { assert } from "@bjornpagen/testing/assert"
import { boolean, element, finite, type Gen } from "@bjornpagen/testing/gen"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Order } from "effect"
import { relationFacts } from "#compiler/program/isolation/input.ts"
import { Logic, Num, Type } from "#compiler/public/compute.ts"
import { domain, int4, int8, natural } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { check, contained, derived, on, relation, schema, unit } from "#compiler/public/schema.ts"
import { succeeded } from "#test/support/assert.ts"
import { testArtifacts, testCompile } from "#test/support/compile.ts"

type Stage = "the number cast into Stage" | "half the number"

interface Case {
	readonly stage: Stage
	readonly contained: boolean
}

const caseGen: Gen<Case> = (s) => ({
	stage: s.draw(element(["the number cast into Stage", "half the number"] as const)),
	contained: s.draw(boolean)
})

const stageKey = Symbol("Stage")
/** A sitting's stage, a domain over int8, as qti-pie's SittingKey is. */
const Stage = domain(stageKey, "Stage", int8, (s) => Logic.ge(s, 0n))

const Assignment = relation("Assignment", { child: int4, number: natural }, ["number"])
const Form = relation("Form", { child: int4, number: natural, path: int4 }, ["child", "number"])
const Note = relation("Note", { child: int4, number: natural, text: int4 }, ["child", "number"])
const Session = relation("Session", { child: int4, stage: Stage }, ["child", "stage"])

const schemaOf = (c: Case) => {
	const base = schema(
		"derived_keys",
		[Assignment, Form, Note, Session],
		[
			unit("Learner", { child: int4 }),
			...(c.contained
				? [contained(on(Form, "child", "number"), on(Assignment, "child", "number"))]
				: [])
		]
	)
	const S = derived(
		"S",
		query(base).rule((r) => {
			const { child, number, path } = v(Form, "form")
			const { text } = v(Note, "note")
			return r
				.match(Form, { child, number, path })
				.match(Note, { child, number, text })
				.find({
					child,
					number,
					path,
					text,
					stage:
						c.stage === "the number cast into Stage"
							? Type.cast(Type.base(number), Session.fields.stage, stageKey)
							: Num.div(Type.base(number), 2n)
				})
		})
	)
	return schema.extend(
		[base],
		"derived_keys_1",
		[S],
		[check("Placed", S, (s) => Logic.ge(s.child, 0))]
	)
}

/** S's minimal keys, each with its fields sorted. */
const expected = (c: Case): ReadonlyArray<ReadonlyArray<string>> => {
	const image = c.stage !== "half the number"
	return c.contained
		? [["number"], ...(image ? [["stage"]] : [])]
		: [["child", "number"], ...(image ? [["child", "stage"]] : [])]
}

export const aStoredDerivedRelationStatesEveryKeyItsDefinitionProves = property.exhaust(
	finite(caseGen),
	{
		box: "S, the stored join of Form and Note at (child, number), Form contained in Assignment, keyed by number, or not, delivering a stage of the number: cast into a domain under its key, or halved",
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				const label = `${c.stage}, Form ${c.contained ? "contained in Assignment" : "contained nowhere"}`
				const artifacts = succeeded(testArtifacts(schemaOf(c), testCompile), label)
				const facts = relationFacts(artifacts.laws, artifacts.names, () => []).get("S")
				assert.ok(facts !== undefined, `${label}: S's facts are stated`)
				assertThat(
					Arr.map(facts.keys, (k) => Arr.sort(k, Order.String)),
					setOf(expected(c)),
					`${label}: S's keys, its minimal keys alone`
				)
			}),
		oracle: {
			kind: "specification",
			name: "S keyed by (child, number), and by number alone where Form's containment in Assignment, keyed by number, holds, each with stage for number where stage is the number's injective image"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/injective.ts",
				original: '\tif (e.kind === "domainCast") {\n\t\treturn comparedValue(e.args[0])\n\t}\n',
				replacement: "",
				why: "A coercion into a domain is no copy of its operand: the cast stage is no member of number's class, so S is keyed by stage in no case; the cast cases fail."
			},
			{
				file: "packages/engine/src/program/isolation/input.ts",
				original:
					"\t\t\t\t\t...k.members.flatMap((m) => [\n\t\t\t\t\t\t{ by: [m.column], fields: [m.of] },\n\t\t\t\t\t\t{ by: [m.of], fields: [m.column] }\n\t\t\t\t\t]),\n",
				replacement: "",
				why: "No member of a key's class stands for its field: S is keyed by no stage; the cast cases fail."
			},
			{
				file: "packages/engine/src/program/isolation/input.ts",
				original: "\t\t\t\t...d.read.determined\n",
				replacement: "",
				why: "No containment's dependency makes a key: Form's containment in Assignment, keyed by number, determines S's child for nothing, and the contained cases fail."
			},
			{
				file: "packages/engine/src/program/isolation/input.ts",
				original: "\t\t\t\t\tkept = [...kept.filter((k) => !within(sorted, k)), sorted]\n",
				replacement: "\t\t\t\t\tkept = [...kept, sorted]\n",
				why: "A key found within kept ones drops none, as before: the contained cases state (child, number) beside number, found first."
			},
			{
				file: "packages/engine/src/program/isolation/input.ts",
				original: "\t\t\tkeys: [...(keys.get(name) ?? []), ...(proven.get(name) ?? [])],\n",
				replacement: "\t\t\tkeys: keys.get(name) ?? [],\n",
				why: "A derived relation states its declared keys alone, as before MAT-NODE: S states none, and every case fails."
			}
		]
	}
)
