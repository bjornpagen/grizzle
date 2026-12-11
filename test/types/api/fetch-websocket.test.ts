/**
 * fetchWebSocket's options (test/types/api/fetch-websocket.ts): a call compiles exactly where it states the headers its
 * upgrade request carries, a record of them or an empty one, and is refused where it leaves them out. Each is a cell of
 * the box, its call a line of the program a batch checks. Oracle: the specification, the headers a required field.
 */
import { word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { boxAgreement } from "#test/support/types/batch/agreement.ts"
import { fetchWebSocketBox } from "#test/types/api/fetch-websocket.dictionary.ts"
import { fetchWebSocketProgram } from "#test/types/api/fetch-websocket.ts"

/** A call of fetchWebSocket compiles exactly where it states its upgrade's headers. */
export const fetchWebSocketHeadersAreStated = boxAgreement(finite(word(fetchWebSocketBox)), {
	box: "fetchWebSocket's options with the upgrade's headers given, given as none, and left out",
	situations: [],
	notes: () => [],
	program: fetchWebSocketProgram,
	oracle: {
		kind: "specification",
		name: "the upgrade's headers, a required field of fetchWebSocket's options"
	},
	kept: [],
	kills: [
		{
			file: "packages/grizzle/src/adapter/wire/fetch-websocket.ts",
			original: "\treadonly headers: Readonly<Record<string, string>>\n",
			replacement: "\treadonly headers?: Readonly<Record<string, string>>\n",
			why: "A caller may leave the upgrade's headers out (`?`), a maybe its options name no state for: the call that leaves them out compiles and its refused directive goes unused."
		}
	]
})
