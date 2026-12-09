/**
 * Appends beside an owner inserted through a query entry, in the ChangeSet types (test/types/changeset/
 * entry-owner-append.ts): over every cell of the entry-owner-append box (test/support/families/entry-owner-append.ts),
 * each stratum built by successive inserts or by one insertAll, a workload's write typechecks exactly when the engine
 * compiles it: an insert through MyOwner is an insert of Owner in its stratum (types/changeset Stratum `inserts`,
 * WorldWrittenName), so the immutable Owner's families take appends beside it as beside Owner's own insert, and only an
 * append in a stratum that inserts no owner is refused, naming the refusal, a Line nested under a Sheet's insert among
 * them (types/changeset Stratum `needs`, FixedOwnerNamed). Before, the stratum's inserts were the names its facts are
 * stated in, so the insert through MyOwner inserted no Owner and every append beside it was refused, where the engine
 * compiles it; and its needs were the inserted relations' own owners, so a Sheet's insert nesting Lines into the
 * immutable Owner's family in a stratum that inserts no Owner typechecked, where the engine refuses it. Each cell is a
 * case; a batch's cells are one program, checked disarmed. Oracle: the box's rule, which the engine's compile meets
 * (test/unit/write/entry-owner-append.test.ts). Kills: an insert through a query entry counted as no insert of its
 * target, and a nested member's owners left out of the stratum's needs, each at insert and at insertAll.
 */
import { word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { boxAgreement } from "#test/support/types/batch/agreement.ts"
import { entryOwnerAppendBox } from "#test/types/changeset/entry-owner-append.dictionary.ts"
import { entryOwnerAppendProgram } from "#test/types/changeset/entry-owner-append.ts"

/** Admits every write the engine compiles, an immutable owner's appends beside its insert through a query entry
 * among them, and refuses every append in a stratum that inserts no owner. */
export const entryOwnerAppend = boxAgreement(finite(word(entryOwnerAppendBox)), {
	box: "Owner immutable or mutable, inserted whole or through MyOwner, Members or a Sheet's nested Lines appended in its stratum or the next, each stratum built by inserts or by insertAll",
	situations: [],
	notes: () => [],
	program: entryOwnerAppendProgram,
	oracle: {
		kind: "second-implementation",
		name: "the box's rule, which the engine's compile meets (test/unit/write/entry-owner-append.test.ts)"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/types/changeset/changeset.ts",
			original: '\t\tLast["inserts"] | NameOf<R> | WorldWrittenName<R> | NestedWrites<S, R>,\n',
			replacement: '\t\tLast["inserts"] | NameOf<R> | NestedWrites<S, R>,\n',
			why: "An insert through MyOwner is no insert of Owner in its stratum: the immutable Owner's appends beside it are refused, which the engine compiles; the program fails."
		},
		{
			file: "packages/engine/src/types/changeset/changeset.ts",
			original: "\t[K in keyof Rows]-?: WorldWrittenName<InsertedRelation<S, K>>\n",
			replacement: "\t[K in keyof Rows]-?: never\n",
			why: "An insertAll naming MyOwner inserts no Owner in its stratum: the immutable Owner's appends beside it are refused, which the engine compiles; the program fails."
		},
		{
			file: "packages/engine/src/types/changeset/changeset.ts",
			original: '\t\tLast["needs"] | FixedOwnerNamed<S, NameOf<R> | NestedWrites<S, R>>,\n',
			replacement: '\t\tLast["needs"] | FixedOwnerOf<S, R>,\n',
			why: "A Sheet's insert needs no owner of the Lines it nests: its Lines appended to the immutable Owner in a stratum after Owner's insert typecheck, which the engine refuses; the program fails."
		},
		{
			file: "packages/engine/src/types/changeset/changeset.ts",
			original: "type InsertedNeeds<S, Rows> = FixedOwnerNamed<S, InsertedWrites<S, Rows>>\n",
			replacement:
				"type InsertedNeeds<S, Rows> = { [K in keyof Rows]-?: FixedOwnerOf<S, InsertedRelation<S, K>> }[keyof Rows]\n",
			why: "An insertAll naming Sheet needs no owner of the Lines it nests: its Lines appended to the immutable Owner in a stratum after Owner's insert typecheck, which the engine refuses; the program fails."
		}
	]
})
