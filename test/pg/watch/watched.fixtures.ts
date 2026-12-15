/**
 * The e2e fixture (compiler/core/test/desc-corpus/e2e-v1-0.desc) with a watch of itemsByTag in its layer Web (Tag
 * routed by its tag, Item whole), as the PostgreSQL 19 watch tests install it with the built engine: the generated
 * hub's polled scans are, in order, Tag by tag and Item whole.
 */

import type { CompileInput } from "@bjornpagen/grizzle-schema/desc"
import { decodeInput, encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { assert } from "@bjornpagen/testing/assert"
import { Array as Arr, String as Str } from "effect"

/** The e2e fixture's compile input (`corpus`, its text) with a watch of itemsByTag in its layer Web, as its canonical text. */
export const watchedInput = (corpus: string): string => {
	const decoded = decodeInput(Str.trim(corpus))
	assert.ok(decoded.kind === "decoded", "the e2e fixture reads")
	const input: CompileInput = decoded.input
	const watched: CompileInput = {
		...input,
		description: {
			...input.description,
			schemas: Arr.map(input.description.schemas, (s) =>
				s.name !== "Web"
					? s
					: {
							...s,
							watches: [{ freshnessMillis: 1000, name: "itemsByTagWatch", query: "itemsByTag" }]
						}
			)
		}
	}
	const written = encodeInput(watched)
	return written.kind === "text" ? written.text : assert.fail(written.refusal.message)
}

/** The e2e fixture's path in a checkout. */
export const e2eCorpus = (checkoutRoot: string): string =>
	`${checkoutRoot}/compiler/core/test/desc-corpus/e2e-v1-0.desc`
