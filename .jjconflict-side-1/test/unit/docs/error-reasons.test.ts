/**
 * The reference names every error reason: docs/errors-and-concurrency.md "Errors and outcomes" holds a table of
 * CompileError's reasons and one of the reason classes a CallError is read from, and each reason the engine's
 * CompileReason holds, and each class adapter/live/call-error.ts reads, is named as code in its table. The rosters are
 * complete by their types (error-reasons.fixtures.ts), so a reason added to grizzle is a compile error there until it is
 * listed, and its table is held to name it.
 *
 * Oracle: the reference itself, its tables as the checkout holds them.
 */
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { property } from "@bjornpagen/testing/property"
import { Effect, FileSystem, Path } from "effect"
import { errorReasons } from "#test/unit/docs/error-reasons.dictionary.ts"
import { names, reference, tableRows } from "#test/unit/docs/error-reasons.fixtures.ts"

/** Every reason a CompileError holds and every class a CallError is read from is named in its table of the reference. */
export const everyErrorReasonIsNamedInItsTableOfTheReference = property.exhaust(errorReasons, {
	box: "every reason of CompileReason and every reason class adapter/live/call-error.ts reads",
	needs: { checkout: Checkout.dir },
	situations: [],
	check: (resources) => (reason) =>
		Effect.gen(function* () {
			const checkout = yield* resources.checkout
			const fs = yield* FileSystem.FileSystem
			const path = yield* Path.Path
			const doc = yield* fs.readFileString(path.join(checkout, reference))
			assert.ok(
				names(tableRows(doc, reason.table), reason.tag),
				`${reference}'s ${reason.table} table names ${reason.tag}`
			)
		}),
	oracle: {
		kind: "specification",
		name: "the reference's own reason tables, as the checkout holds them"
	},
	show: (reason) => `${reason.table} ${reason.tag}`,
	kept: [],
	kills: [
		{
			file: "docs/errors-and-concurrency.md",
			original: "| `UninstalledIndex`  ",
			replacement: "| `UninstalledIndices`",
			why: "A reason the CompileError table does not name: the reference falls behind the engine."
		}
	]
})
