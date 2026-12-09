/** What the property of bounded-capture.test.ts reads: its programs, its bounds and the session it captures on. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Effect } from "effect"
import { capabilitySet, type ScalarType } from "#compiler/ir/scalar.ts"
import type { PartDivision } from "#compiler/lower/parts.ts"
import type { DeliveredPart } from "#compiler/lower/shapes/index.ts"
import type { StatementRoots } from "#compiler/runtime/lower/tree.ts"
import { nativeCapabilities, plainType } from "#compiler/scalar/native.ts"
import { everyRow, type QueryRunner, type RowBound } from "#test/support/oracle/install/capture.ts"

/** A one-part program delivering one column, an int4's or a bytes value's, under a bound of every row or a count. */
export interface BoundedCapture {
	readonly column: "int4" | "bytes"
	readonly bound: "every" | "atMost"
}

/** Every column under every bound. */
export const boundedCaptureGen: Gen<BoundedCapture> = (source) => ({
	column: source.draw(element(["int4", "bytes"])),
	bound: source.draw(element(["every", "atMost"]))
})

/** The type of a column: an int4, or a bytes value, of the storage capability alone. */
const columnType = (column: BoundedCapture["column"]): ScalarType => {
	switch (column) {
		case "int4":
			return plainType("int4")
		case "bytes":
			return { carrier: "bytes", caps: capabilitySet(nativeCapabilities.bytes), domain: undefined }
	}
}

/** Whether the capture ran its statement, and whether it was refused. */
export type CaptureSituation = "read" | "refused"

/** The program of one main part delivering `column`. */
export const programOf = (
	column: BoundedCapture["column"]
): { readonly parts: PartDivision; readonly roots: StatementRoots<DeliveredPart> } => ({
	parts: { kind: "one" },
	roots: [
		{
			statement: {
				role: { kind: "main" },
				heading: [{ name: "v", type: columnType(column) }],
				fused: [],
				answer: 0
			},
			attachments: []
		}
	]
})

/** The bound a case captures under: every row, or one past a reference's one row. */
export const boundOf = (bound: BoundedCapture["bound"]): RowBound => {
	switch (bound) {
		case "every":
			return everyRow
		case "atMost":
			return { kind: "atMost", rows: 2 }
	}
}

/** A session answering every query with no rows of one column, counting the queries it answered. */
export const emptySession = (): {
	readonly session: QueryRunner
	readonly queries: () => number
} => {
	let queries = 0
	return {
		session: {
			query: () =>
				Effect.sync(() => {
					queries += 1
					return {
						command: "SELECT",
						rowCount: 0,
						rows: [],
						fields: [{ name: "c1", dataTypeId: 25 }]
					}
				})
		},
		queries: () => queries
	}
}
