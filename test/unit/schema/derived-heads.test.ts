/**
 * A derived relation's computed head as the description holds it: a computed term whose type is a primitive the
 * description spells by its kind alone (a SHA-256 digest: metis's per-installation pseudonym, the key framed with the
 * learner) is described at that type; a computed term of any other type (a text, whose byte bound and patterns no
 * term states) is refused GZ0108.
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

const Learner = g.relation("Learner", { id: g.str.bytes(64), blob: g.bytea.bytes(64) }, (l) => [l.id])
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

/** A computed text: its byte bound and patterns are no term's to state. */
const Texts = g.derivedRelationKeyed(
	"Texts",
	(r) => {
		const { l } = r.vars({ l: Learner })
		return r.atom(Learner, { blob: l.blob }).project({ text: g.utf8Text(l.blob) })
	},
	(h) => [h.text]
)

const cases = ["a SHA-256 head is described", "a text head is refused"] as const

const described = (relation: unknown) =>
	descOf(repoRoot, [
		{
			module: "derived-heads.schema.ts",
			export: "L",
			value: g.schema("Heads", [Learner, Key, relation as typeof Pseudonyms], [])
		}
	])

export const aComputedHeadIsDescribedAtAPrimitiveTypeAndRefusedAtAnyOther = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (c: (typeof cases)[number]) =>
			Effect.sync(() => {
				if (c === "a text head is refused") {
					const refused = described(Texts)
					assert.ok(
						refused.kind === "refused" && Arr.some(refused.refusals, (r) => r.code === "GZ0108"),
						"the computed text head is refused GZ0108"
					)
					return
				}
				const accepted = described(Pseudonyms)
				assert.ok(accepted.kind !== "refused", "the pseudonym relation is described")
				const input = Option.getOrElse(Arr.head(accepted.inputs), () => assert.fail("one installation"))
				const layer = Option.getOrElse(Arr.head(input.description.schemas), () => assert.fail("the layer"))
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
		box: "a derived relation's computed head: a SHA-256 digest described, a text refused",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/rule.ts",
				original: 'if (ty[0] === "prim" && isScalarKind(ty[1])) {',
				replacement: "if (false) {",
				why: "Every computed head is refused: the pseudonym relation cannot be described."
			},
			{
				file: "packages/schema/src/rule.ts",
				original: "const isScalarKind = (kind: string): kind is D.ScalarKind => D.scalarKinds.some((k) => k === kind)",
				replacement: "const isScalarKind = (kind: string): kind is D.ScalarKind => true",
				why: "A computed text is described as a kind the description does not spell."
			}
		]
	}
)
