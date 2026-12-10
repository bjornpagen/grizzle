/**
 * Every certificate is canonical, whichever pass makes it and whichever log records it (ir/certificate.ts
 * certificate): its premises ordered by their canonical text (ir/evidence.ts premiseText), each once, every other
 * set-valued field sorted and distinct, the whole frozen, so two certificates of one rewrite are byte-identical
 * whatever order a pass found their parts in. A local certificate (localCertificate) was a literal of its parts in
 * the order the pass found them, repeats kept, which a log that records a certificate as given (lower/optimize/
 * pipeline.ts factsOf, write/program/compile.ts writeFacts) recorded so: a share held at its keys
 * (write/program/compile.ts certifyRestriction) certified its copies and its key set's reads in discovery order.
 *
 * Oracle: the canonical form restated: one certificate of a part list and its reversal, encoded, are one text; its
 * premises are the distinct node premises in text order; each list is sorted and distinct; the certificate is frozen.
 * The box: one to six node labels of eight for each of the inputs, the outputs and the read nodes, repeats allowed,
 * and one to three heading names of four.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { array, type Gen, int } from "@bjornpagen/testing/gen"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Order } from "effect"
import { encode, everyProperty } from "#compiler/core/canonical.ts"
import { NodeId } from "#compiler/core/ids.ts"
import { localCertificate } from "#compiler/ir/certificate.ts"
import { premiseText } from "#compiler/ir/evidence.ts"

/** A node label of eight. */
const labelGen: Gen<NodeId> = (source) => NodeId(`n${source.draw(int(1, 8))}`)

/** A list of one to six labels, repeats allowed. */
const labelsGen = array(labelGen, { min: 1, max: 6 })

interface Parts {
	readonly inputs: ReadonlyArray<NodeId>
	readonly outputs: ReadonlyArray<NodeId>
	readonly read: ReadonlyArray<NodeId>
	readonly heading: ReadonlyArray<string>
}

const partsGen: Gen<Parts> = (source) => ({
	inputs: source.draw(labelsGen),
	outputs: source.draw(labelsGen),
	read: source.draw(labelsGen),
	heading: source.draw(array((s) => `c${s.draw(int(1, 4))}`, { min: 1, max: 3 }))
})

/**
 * That `list` holds the distinct members of `items`, each once, in ascending code-unit order: each member below the one
 * after it, and the members those of `items`.
 */
const assertCanonical = (
	list: ReadonlyArray<string>,
	items: ReadonlyArray<string>,
	what: string
): void => {
	assert.ok(
		Arr.every(
			list,
			(x, i) => i === 0 || Order.String(defined(list[i - 1], "a member before"), x) < 0
		),
		`${what}: ascending, each once`
	)
	assertThat(list, setOf(Arr.dedupe(items)))
}

type Repeat = "a part repeated" | "no part repeated"

/** A certificate is canonical whatever order its parts were found in. */
export const aCertificateIsCanonicalWhateverOrderItsPartsWereFoundIn = property.explore(partsGen, {
	needs: {},
	situations: ["a part repeated", "no part repeated"] satisfies ReadonlyArray<Reached<Repeat>>,
	check: (_, c: Case<Repeat>) => (p: Parts) =>
		Effect.sync(() => {
			const lists = [p.inputs, p.outputs, p.read, p.heading]
			c.note(
				Arr.some(lists, (l) => Arr.dedupe(l).length < l.length)
					? "a part repeated"
					: "no part repeated"
			)
			const found = localCertificate("share.restricted", p.inputs, p.outputs, p.read, p.heading)
			const reversed = localCertificate(
				"share.restricted",
				Arr.reverse(p.inputs),
				Arr.reverse(p.outputs),
				Arr.reverse(p.read),
				Arr.reverse(p.heading)
			)
			assert.deepEqual(
				encode(found, everyProperty),
				encode(reversed, everyProperty),
				"one certificate whatever order its parts were found in"
			)
			assertCanonical(
				Arr.map(found.premises, premiseText),
				Arr.map(p.read, (node) => premiseText({ kind: "node", node })),
				"its premises, the read nodes'"
			)
			assertCanonical(found.inputs, p.inputs, "its inputs")
			assertCanonical(found.outputs, p.outputs, "its outputs")
			assertCanonical(found.preservedHeading, p.heading, "its heading")
			assert.ok(Object.isFrozen(found), "the certificate is frozen")
		}),
	oracle: {
		kind: "specification",
		name: "ir/certificate.ts Certificate restated: construction canonicalizes every set-valued field, so two certificates of one rewrite are byte-identical"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/ir/certificate.ts",
			original: "\t\t.toSorted(([a], [b]) => compareStrings(a, b))\n",
			replacement: "",
			why: "A certificate's premises stay in the order a pass found them, so two certificates of one rewrite differ by that order."
		},
		{
			file: "packages/engine/src/ir/certificate.ts",
			original: "\t\tinputs: sortedUnique(input.inputs),\n",
			replacement: "\t\tinputs: input.inputs,\n",
			why: "A certificate's inputs stay in the order a pass found them, repeats kept."
		}
	]
})
