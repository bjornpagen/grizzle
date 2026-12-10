/**
 * A typed client's input (test/types/api/client-input.ts): over every kind of field a client's input holds, a domain
 * over an integer, a pattern and a range, and a set over a roster, at every position, a query's parameter, a variant's
 * arm, a ChangeSet's fact and a key read's key, a client's once takes a domain's base value, its mint's among them, and
 * a set of the roster's handles, and refuses a value of another type, an array of handles and a set of another text.
 * Each is a cell of its box; a batch's cells are one program, checked disarmed. Oracle: a client takes each field's
 * host type with every identity the browser cannot make stripped, a specification.
 */
import { word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { boxAgreement } from "#test/support/types/batch/agreement.ts"
import { clientInputBox } from "#test/types/api/client-input.dictionary.ts"
import { clientInputProgram } from "#test/types/api/client-input.ts"

/**
 * A client's once takes a domain's base value and a set of a roster's handles at every position its input holds a
 * field, and refuses every other shape.
 */
export const clientInput = boxAgreement(finite(word(clientInputBox)), {
	box: "every kind of field a client's input holds (a domain over an integer, over a pattern and over a range, and a set over a roster) at every position (a query's parameter, a variant's arm, a ChangeSet's fact and a key read's key) by every kind of value (a domain's base's, its mint's and another type's; a set of its roster's handles, an array of them and a set of another text)",
	situations: [],
	notes: () => [],
	program: clientInputProgram,
	oracle: {
		kind: "specification",
		name: "a client takes each field's host type with every identity the browser cannot make stripped: a domain's base, a roster's plain handles"
	},
	kept: [],
	kills: [
		{
			file: "packages/grizzle/src/client/client.ts",
			original:
				"\tClientInput<ServedInput<X>>,\n\tInputCheckOf<\n\t\tI,\n\t\tClientInput<ServedInput<X>>,\n\t\tClientArrays<ServedArrays<X>>,",
			replacement:
				"\tServedInput<X>,\n\tInputCheckOf<\n\t\tI,\n\t\tServedInput<X>,\n\t\tServedArrays<X>,",
			why: "The client takes the server's input, a domain's value its mint's alone and a set over a roster branded by the roster: every base value and every plain set of handles is refused, and the program fails."
		}
	]
})
