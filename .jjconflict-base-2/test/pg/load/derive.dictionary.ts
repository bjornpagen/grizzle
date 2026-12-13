import { dictionary } from "@bjornpagen/testing/dictionary"

/**
 * Each session that writes a closed relation's row under the owner-apply marker or without it (derive.fixtures.ts
 * markerRun): the installation's owner or another superuser session, marked or not, updating or deleting a closed row, or inserting one its judge refuses at COMMIT.
 */
export const markerCases = dictionary([
	"owner marked update",
	"owner marked delete",
	"owner unmarked update",
	"owner unmarked delete",
	"other marked update",
	"other marked delete",
	"other unmarked update",
	"other unmarked delete",
	"owner marked insert",
	"owner unmarked insert",
	"other marked insert",
	"other unmarked insert"
])
