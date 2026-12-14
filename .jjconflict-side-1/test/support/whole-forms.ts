import { defined } from "@bjornpagen/testing/assert"
import type { FlightForm, FlightStatement } from "#compiler/runtime/write/flight.ts"

/**
 * The form a loaded statement sends where its inputs give every part rows and bind every input (runtime/write/flight.ts):
 * a whole statement's one unit, and a single statement's every unit (runtime/write/parted.ts), its text the longest it
 * sends.
 */
export const wholeForm = (statement: FlightStatement): FlightForm =>
	defined(
		statement.form.sentFor(() => true, "bound"),
		"a statement sends every unit where its inputs give every part rows"
	)
