/** What the property of accumulated-start.test.ts reads: a schema of one relation with an accumulated field. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import type { FieldDesc } from "#compiler/ir/desc.ts"
import { f, relation } from "#test/support/fixtures/ir/desc.ts"
import { accumulatedOf, schemaOf } from "#test/support/unit/analysis/theory/support.ts"

/** The accumulated field's type: bytes, or a search document under the english configuration. */
export type Accumulated = "bytes" | "a search document"

export const accumulatedGen: Gen<Accumulated> = element<Accumulated>(["bytes", "a search document"])

const types: Readonly<Record<Accumulated, FieldDesc>> = {
	bytes: { kind: "bytea" },
	"a search document": { kind: "search", configuration: "english" }
}

/** A schema of one relation, its field `total` accumulated from "", of the case's type. */
export const schemaWith = (type: Accumulated) =>
	schemaOf([relation("O", { id: f.id, total: accumulatedOf(types[type], "") }, ["id"])], [])
