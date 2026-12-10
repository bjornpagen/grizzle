/**
 * answered's argument (test/types/api/answered.ts): over every kind of value answered(read) may be handed, a call
 * typechecks exactly when the run time admits its value, and is refused under answered's one refusal otherwise. Each
 * call is a cell of the box; a batch's cells are one program, checked disarmed. Oracle: answered's own build of each
 * value at run time.
 */
import { word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { boxAgreement } from "#test/support/types/batch/agreement.ts"
import { answeredBox } from "#test/types/api/answered.dictionary.ts"
import { answeredProgram } from "#test/types/api/answered.ts"

/** Over every kind of value answered is handed, the types admit exactly what the run time admits. */
export const answeredArgument = boxAgreement(finite(word(answeredBox)), {
	box: "answered(read) handed a query, an ordered query, a paged one, a stored relation, a closed relation, a candidate key, a derived relation, a ChangeSet, a clocked query, an answered member, a schema, a role, an empty object and a number",
	situations: [],
	notes: () => [],
	program: answeredProgram,
	oracle: { kind: "second-implementation", name: "answered's own build of each value at run time" },
	kept: [],
	kills: [
		{
			file: "packages/engine/src/types/db/workload.ts",
			original: "\t| KeyOn<AnyRelation>\n\t? unknown",
			replacement: "\t| KeyOn<AnyRelation>\n\t| object\n\t? unknown",
			why: "answered admits any object (types/db/workload.ts AnsweredArgument), so a ChangeSet, a clocked query, an answered member, a schema, a role and an empty object typecheck and their directives are unused; the program fails."
		}
	]
})
