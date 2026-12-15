/**
 * A derived relation's computed head as the description holds it: a computed term whose type is a primitive the
 * description spells by its kind alone (a SHA-256 digest: metis's per-installation pseudonym, the key framed with the
 * learner) is described at that type; a constant (an enumeration's value, `Kind.value.open`) at its declared type,
 * the enumeration's; a computed term of any other type (a text, whose byte bound and patterns no term states) is
 * written `inferred`, typed by the engine from the term.
 *
 * Oracle: the specification, rule.ts projectionHeading over desc.ts's scalarKinds.
 */

import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import { repoRoot } from "#test/support/files.ts"

const Learner = g.relation("Learner", { id: g.str.bytes(64), blob: g.bytea.bytes(64) }, (l) => [
	l.id
])
const Key = g.relation("PseudonymKey", { key: g.bytea.bytes(32) }, (k) => [k.key])

/** The pseudonym: SHA-256 of the key framed with the learner's id, a primitive the description spells. */
const Pseudonyms = g.derivedRelationKeyed(
	"Pseudonyms",
	(r) => {
		const { l, k } = r.vars({ l: Learner, k: Key })
		return r
			.atom(Learner, { id: l.id })
			.atom(Key, { key: k.key })
			.project({ pseudonym: g.framedSha256(k.key, l.id) })
	},
	(h) => [h.pseudonym]
)

/** A computed text: its byte bound and patterns are no term's to state, so the engine infers its type. */
const Texts = g.derivedRelationKeyed(
	"Texts",
	(r) => {
		const { l } = r.vars({ l: Learner })
		return r.atom(Learner, { blob: l.blob }).project({ text: g.utf8Text(l.blob) })
	},
	(h) => [h.text]
)

/** A constant head: each learner's kind, one value of an enumeration, stated by the rule. */
const Kind = g.enumeration("Kind", ["open", "closed"])
const Kinds = g.derivedRelationKeyed(
	"Kinds",
	(r) => {
		const { l } = r.vars({ l: Learner })
		return r.atom(Learner, { id: l.id }).project({ id: l.id, kind: Kind.value.open })
	},
	(h) => [h.id]
)

const cases = [
	"a SHA-256 head is described",
	"a text head is inferred",
	"a constant head is its declared type"
] as const

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
const described = (relation: unknown) =>
=======
const described = (relation: g.Relation<string, g.Heading, g.Mode>) =>
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
const described = (relation: g.Relation<string, g.Heading, g.Mode>) =>
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
const described = (relation: g.Relation<string, g.Heading, g.Mode>) =>
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	descOf(repoRoot, [
		{
			module: "derived-heads.schema.ts",
			export: "L",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
			value: g.schema("Heads", [Learner, Key, relation as typeof Pseudonyms], [])
=======
			value: g.schema("Heads", [Learner, Key, relation], [])
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			value: g.schema("Heads", [Learner, Key, relation], [])
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			value: g.schema("Heads", [Learner, Key, relation], [])
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		},
		{ module: "derived-heads.schema.ts", export: "Kind", value: Kind }
	])

export const aComputedHeadIsDescribedAtAPrimitiveTypeAndRefusedAtAnyOther = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (c: (typeof cases)[number]) =>
			Effect.sync(() => {
				if (c === "a text head is inferred") {
					const texts = described(Texts)
					assert.ok(texts.kind !== "refused", "the computed text head is described, never refused")
					const input = Option.getOrElse(Arr.head(texts.inputs), () =>
						assert.fail("one installation")
					)
					const layer = Option.getOrElse(Arr.head(input.description.schemas), () =>
						assert.fail("the layer")
					)
					const relation = Option.getOrElse(
						Arr.findFirst(layer.relations, (r) => r.name === "Texts"),
						() => assert.fail("the derived relation")
					)
					assert.ok(relation.definition.kind === "derived", "a derived relation")
					assert.deepEqual(
						Arr.map(relation.definition.heading, (a) => [a.name, a.type]),
						[["text", { kind: "inferred" }]],
						"its text inferred by the engine"
					)
					return
				}
				if (c === "a constant head is its declared type") {
					const kinds = described(Kinds)
					assert.ok(kinds.kind !== "refused", "the constant head is described, never GZ0108")
					const input = Option.getOrElse(Arr.head(kinds.inputs), () =>
						assert.fail("one installation")
					)
					const layer = Option.getOrElse(Arr.head(input.description.schemas), () =>
						assert.fail("the layer")
					)
					const relation = Option.getOrElse(
						Arr.findFirst(layer.relations, (r) => r.name === "Kinds"),
						() => assert.fail("the derived relation")
					)
					assert.ok(relation.definition.kind === "derived", "a derived relation")
					assert.deepEqual(
						Arr.map(relation.definition.heading, (a) => [a.name, a.type]),
						[
							["id", { kind: "text", patterns: [], bytes: { kind: "atMost", bytes: 64 } }],
							["kind", { kind: "enum", name: "Kind", only: { kind: "every" } }]
						],
						"its id at the learner's type, its kind at the enumeration's"
					)
					return
				}
				const accepted = described(Pseudonyms)
				assert.ok(accepted.kind !== "refused", "the pseudonym relation is described")
				const input = Option.getOrElse(Arr.head(accepted.inputs), () =>
					assert.fail("one installation")
				)
				const layer = Option.getOrElse(Arr.head(input.description.schemas), () =>
					assert.fail("the layer")
				)
				const relation = Option.getOrElse(
					Arr.findFirst(layer.relations, (r) => r.name === "Pseudonyms"),
					() => assert.fail("the derived relation")
				)
				assert.ok(relation.definition.kind === "derived", "a derived relation")
				assert.deepEqual(
					Arr.map(relation.definition.heading, (a) => [a.name, a.type.kind]),
					[["pseudonym", "sha256"]],
					"its one attribute, a SHA-256 digest"
				)
			}),
		oracle: { kind: "specification", name: "rule.ts projectionHeading over desc.ts's scalarKinds" },
		box: "a derived relation's computed head: a SHA-256 digest described, a constant at its type, a text inferred",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/rule.ts",
				original: 'if (ty[0] === "prim" && isScalarKind(ty[1])) {',
				replacement: "if (false) {",
				why: "A digest head is written inferred: a type the description spells is left to inference."
			},
			{
				file: "packages/schema/src/rule.ts",
				original:
					'return [attribute, { ty: v.ty, refusals: [], type: () => ({ kind: "inferred" }) }]',
				replacement:
					'return [attribute, { ty: v.ty, refusals: [], type: () => ({ kind: "text", patterns: [], bytes: { kind: "unbounded" } }) }]',
				why: "A computed head is written at a type TS guessed, which the engine's inference may contradict."
			},
			{
				file: "packages/schema/src/rule.ts",
				original:
					"const isScalarKind = (kind: string): kind is D.ScalarKind => D.scalarKinds.some((k) => k === kind)",
				replacement: "const isScalarKind = (kind: string): kind is D.ScalarKind => true",
				why: "A computed text is described as a kind the description does not spell."
			}
		]
	}
)
