/**
 * A query's regex read and translate of a text are held to the bytes PostgreSQL's regex engine reads, regexTextMaxBytes
 * (scalar/compute/lower.ts regexReadable, typing.ts translate, readBytes): a stored field of a regex-refined type whose
 * pattern bounds no length is within them, since its domain's CHECK read every stored value by `~`, which PostgreSQL
 * refuses past them, so a match or a translation of it compiles with no byte bound of its own; a text computed from it,
 * its ASCII lowercase, never passed that CHECK, and its reads are refused unless its type bounds it.
 *
 * Oracle: the specification, a read admitted exactly where its subject's every value is a stored one the CHECK read.
 *
 * Features: the stored field and its lowercase, each under a match and a translation.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Formatter } from "effect"
import {
	type StoredSubject,
	storedReadCompiles,
	storedReadGen
} from "#test/unit/compute/stored-read.fixtures.ts"

/**
 * A query's regex read or translate of a stored regex-refined text compiles with no byte bound, its CHECK's own, and
 * one of a text computed from it is refused.
 */
export const aQuerysRegexReadOfAStoredTextReadsItsChecksBytesAndOfAComputedTextItsOwn =
	property.exhaust(finite(storedReadGen), {
		box: "the stored field and its ASCII lowercase, each under a match and a translation",
		needs: {},
		situations: ["the stored field", "its ASCII lowercase"] satisfies ReadonlyArray<
			Reached<StoredSubject>
		>,
		check: (_, k: Case<StoredSubject>) => (c) =>
			Effect.sync(() => {
				k.note(c.subject)
				assert.equal(
					storedReadCompiles(c),
					c.subject === "the stored field",
					`${Formatter.format(c)}: compiles exactly where its subject is the stored field`
				)
			}),
		oracle: {
			kind: "specification",
			name: "a read admitted exactly where its subject's every value is a stored one its domain's CHECK read by `~`"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/check/checker.ts",
				original: '\t\t\to.source.kind === "Base" &&\n',
				replacement: '\t\t\to.source.kind === "Closed" &&\n',
				why: "No stored field is held checked, so a match or a translation of an unbounded regex-refined field is refused in a query as a text of no byte bound."
			},
			{
				file: "packages/engine/src/scalar/compute/typing.ts",
				original:
					'\t\t(h) => h.kind === "checked" && sameNode({ kind: "stated", spec: leafSpec(h.leaf) }, x.node)\n',
				replacement: '\t\t(h) => h.kind === "checked"\n',
				why: "A term computed from a checked field reads as the field does, so a match of its ASCII lowercase, which no CHECK read, is admitted."
			}
		]
	})
