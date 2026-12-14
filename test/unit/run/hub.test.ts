/**
 * The live hub keys a change as the watch keys its rows (packages/run/src/live/handoff.ts Hub, LiveSpec.keyOf): the
 * key columns found by name in the relation's Relation message, their tuple texts read by the same readers and key
 * parts as the watch's own keyOf (kit.keyPart of wire's reader), never the tuple's text as it stands; and a change
 * that does not say the watch's old key invalidates Everything.
 *
 * Each case draws a change (an insert, an update that kept its replica identity key, one that moved it, a delete by its
 * key image, a delete by its whole old row), the watch's key (`at`, a timestamptz the replica identity holds, whose
 * server text "2026-12-13 10:00:00+00" differs from its key text, or `title`, a text outside the replica identity),
 * and the relation's column order (its key first or second), and publishes the change to a watch of that key.
 *
 * Property: the watch's pending invalidation is the specification's: the key texts of the rows the change touched,
 * each as kit.keyText of kit.keyPart of wire's reading of its server text, or Everything where the change does not
 * send a column of the watch's old key.
 *
 * Oracle: the specification, a table by change and key.
 *
 * Features: a timestamptz key, a key outside the replica identity, a relation whose key column is second.
 */
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { keyPart, keyText } from "#run/kit.ts"
import { type Change, Hub, type Invalidation, type RelationShape } from "#run/live/handoff.ts"
import type { Column, Tuple } from "#run/live/pgoutput.ts"
import * as wire from "#run/wire.ts"

type Feature =
	| "a timestamptz key"
	| "a key outside the replica identity"
	| "a relation whose key column is second"

type Kind = "insert" | "kept" | "moved" | "deleted by key" | "deleted whole"

interface Shape {
	readonly kind: Kind
	readonly key: "at" | "title"
	readonly keyFirst: boolean
}

const shapeGen: Gen<Shape> = (source) => ({
	kind: source.draw(
		element(["insert", "kept", "moved", "deleted by key", "deleted whole"] as const)
	),
	key: source.draw(element(["at", "title"] as const)),
	keyFirst: source.draw(element([true, false] as const))
})

/** The server's text of the old and the new row's `at`, and their titles. */
const oldAt = "2026-12-13 10:00:00+00"
const newAt = "2026-12-13 11:30:00+00"

/** A watch's key text of a timestamptz column's server text, as the generated keyOf composes it. */
const atKey = (text: string): string => keyText([keyPart.timestamp(wire.timestamp(text))])
const titleKey = (text: string): string => keyText([keyPart.text(wire.text(text))])

const cell = (text: string) => ({ kind: "text", text }) as const
const unsent = { kind: "null" } as const

/** The relation: `at`, its replica identity key, and `title`, in the chosen order. */
const relationOf = (keyFirst: boolean): RelationShape => {
	const at: Column = { name: "at", key: true }
	const title: Column = { name: "title", key: false }
	return { name: "s.t", columns: keyFirst ? [at, title] : [title, at] }
}

/** A tuple of `at` and `title` in the relation's order; a key image sends `at` alone. */
const tupleOf = (
	keyFirst: boolean,
	at: string,
	title: { readonly tag: "Sent"; readonly text: string } | { readonly tag: "Unsent" }
): Tuple => {
	const titleCell = title.tag === "Unsent" ? unsent : cell(title.text)
	return keyFirst ? [cell(at), titleCell] : [titleCell, cell(at)]
}

/** The change chosen, and what a watch of `key` must read again, by the specification. */
const caseOf = (
	d: Shape
): { readonly changes: ReadonlyArray<Change>; readonly expected: Invalidation } => {
	const relation = relationOf(d.keyFirst)
	const row = (at: string, title: string): Change => ({
		tag: "Row",
		relation,
		tuple: tupleOf(d.keyFirst, at, { tag: "Sent", text: title })
	})
	const keys = (...k: ReadonlyArray<string>): Invalidation => ({ tag: "Keys", keys: new Set(k) })
	const everything: Invalidation = { tag: "Everything" }
	const byKey = d.key === "at"
	switch (d.kind) {
		case "insert":
			return {
				changes: [row(newAt, "b")],
				expected: byKey ? keys(atKey(newAt)) : keys(titleKey("b"))
			}
		case "kept":
			return {
				changes: [
					{ tag: "Kept", relation, tuple: tupleOf(d.keyFirst, oldAt, { tag: "Sent", text: "b" }) }
				],
				expected: byKey ? keys(atKey(oldAt)) : everything
			}
		case "moved":
			return {
				changes: [
					{ tag: "KeyImage", relation, tuple: tupleOf(d.keyFirst, oldAt, { tag: "Unsent" }) },
					row(newAt, "b")
				],
				expected: byKey ? keys(atKey(oldAt), atKey(newAt)) : everything
			}
		case "deleted by key":
			return {
				changes: [
					{ tag: "KeyImage", relation, tuple: tupleOf(d.keyFirst, oldAt, { tag: "Unsent" }) }
				],
				expected: byKey ? keys(atKey(oldAt)) : everything
			}
		case "deleted whole":
			return {
				changes: [row(oldAt, "a")],
				expected: byKey ? keys(atKey(oldAt)) : keys(titleKey("a"))
			}
	}
}

/** A change invalidates exactly the watch's keys of the rows it touched, keyed as the watch keys them. */
export const aChangeInvalidatesTheWatchsKeysAsTheWatchKeysItsRows = property.exhaust(
	finite(shapeGen),
	{
		needs: {},
		box: "every change kind, watch key and column order: 20 cases",
		situations: [
			"a timestamptz key",
			"a key outside the replica identity",
			"a relation whose key column is second"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (d) =>
			Effect.sync(() => {
				c.note(d.key === "at" ? "a timestamptz key" : "a key outside the replica identity")
				if (!d.keyFirst) {
					c.note("a relation whose key column is second")
				}
				const { changes, expected } = caseOf(d)
				const hub = new Hub()
				const subscription = hub.subscribe(
					{
						relation: "s.t",
						key: [d.key],
						keyOf: (texts) => (d.key === "at" ? atKey(texts[0] ?? "") : titleKey(texts[0] ?? "")),
						holding: () => 10
					},
					() => {}
				)
				hub.publish(changes)
				const taken = subscription.take()
				assert.deepEqual(taken, expected, "the watch's pending invalidation")
			}),
		oracle: {
			kind: "specification",
			name: "the keys a change touched, keyed as the watch keys its rows"
		},
		kept: [],
		kills: [
			{
				file: "packages/run/src/live/handoff.ts",
				original: '\treturn { tag: "Key", key: interest.keyOf(texts) }',
				replacement: '	return { tag: "Key", key: Arr.join(texts, ",") }',
				why: "The hub keys a change by the tuple's server text, which a timestamptz key prints as 2026-12-13 10:00:00+00 while the watch holds 2026-12-13 10:00:00.000000: a delete or a key move never matches a held key, so the row is never removed (RED-TEAM against bc0afe8c74)."
			}
		]
	}
)
