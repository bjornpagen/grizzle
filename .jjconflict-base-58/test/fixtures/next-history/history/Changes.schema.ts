/**
 * The history project's root layer: one update program appending the caller's changes (each stamped by its document's
 * clock), its principal and the principal's login, the login contract an installation serves.
 */

import * as g from "@bjornpagen/grizzle/schema"
import { DocumentChange, History } from "./History.schema.ts"

export const Changes = g.layer("Changes", [History], [], [])

/** Appends the caller's changes; each row's `at` is its document's stamp. */
export const change = g.updateProgram(
	"change",
	Changes,
	g.call,
	g
		.transition(Changes)
		.params({ rows: g.tuplesOf(DocumentChange) })
		.changes((u, p) => [u.insert(DocumentChange, p.rows)]),
	[],
	[],
	() => []
)

export const historian = g.principal(
	"historian",
	Changes,
	[],
	[DocumentChange],
	[change],
	[],
	[],
	[g.policy(DocumentChange, g.allTuples)],
	[],
	[]
)

export const historian_app = g.loginRole("historian_app", Changes, [historian], 4, 10_000)
